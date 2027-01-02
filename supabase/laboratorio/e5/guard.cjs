'use strict'
// Coordinador interno. No hay ruta HTTP ni creación de cuentas ni permisos de baja.
// El pool de desarrollo está limitado al clúster Unix descartable.
const {createHash}=require('node:crypto')
const uuid=x=>typeof x==='string' && /^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/.test(x)
const check=(ok,code='DENEGADO')=>{ if(!ok) throw Error(code) }
const validVersion=x=>typeof x==='string' && x.length>0 && x.length<=256
const same=(r,m)=>r && r.uid===m.uid && r.id===m.op && r.clave===m.key && r.canal===m.canal
const sha=bytes=>createHash('sha256').update(bytes).digest('hex')

function validar(m){
 check(uuid(m.uid)&&uuid(m.op)&&['storage','r2'].includes(m.canal))
 check(typeof m.key==='string' && m.key.split('/')[1]===m.uid &&
  /^(avatares|banners|muro|portadas)\/[a-f0-9-]{36}\/\d{13}(-[a-z0-9]{1,16})?\.(jpg|webp|gif|png)$/.test(m.key))
 check(Number.isSafeInteger(m.size) && m.size>0 && m.size<=5242880 &&
  typeof m.sha256==='string' && /^[0-9a-f]{64}$/.test(m.sha256))
}

async function autenticar(auth,issuer,{bearer,uid}){
 check(typeof bearer==='string' && bearer.length<=8192 && /^Bearer [\w-]+\.[\w-]+\.[\w-]+$/.test(bearer))
 const token=bearer.slice(7)
 const user=await auth.getUser(token), u=user.data?.user
 check(!user.error && u?.id===uid && u.role==='authenticated' && u.aud==='authenticated' &&
       u.is_anonymous===false && !u.deleted_at)
 const verified=await auth.getClaims(token), c=verified.data?.claims, now=Date.now()/1000
 check(!verified.error && c?.iss===issuer && c.sub===uid && uuid(c.session_id) &&
  c.aud==='authenticated' && c.role==='authenticated' && c.is_anonymous===false &&
  Number.isFinite(c.exp) && c.exp>now && Number.isFinite(c.iat) && c.iat<=now &&
  (c.nbf===undefined || Number.isFinite(c.nbf) && c.nbf<=now) && ['aal1','aal2'].includes(c.aal))
 return c
}

function crearGuard({pool,auth,issuer,leer,excluir,ttl=120,ancla}){
 check(/^https:\/\/[a-z0-9.-]+\/auth\/v1$/.test(issuer) && Number.isInteger(ttl) && ttl>=10 && ttl<=600)
 check(typeof leer==='function' && typeof excluir==='function')
 const tx=async(uid,fn)=>{
  check(uuid(uid))
  const c=await pool.connect()
  const q=(sql,args=[])=>c.query(sql,args)
  try{
   check(/^\/tmp\/ff9\.[A-Za-z0-9]{8}$/.test(c.host) && c.database==='etapa45','SOLO_LAB')
   await q('begin isolation level read committed')
   await q("set local lock_timeout='1s'; set local statement_timeout='4s'; set local idle_in_transaction_session_timeout='5s'")
   check((await q("select inet_server_addr() is null and current_setting('listen_addresses')='' and current_database()='etapa45' and to_regclass('auth.users_ficticios') is not null and not laboratorio.disponible() ok")).rows[0].ok,'SOLO_LAB')
   if(ancla!==undefined)await q("select set_config('yw.ancla_privada',$1,true)",[ancla])
   await q('set local role guard_motor')
   // Misma clave que baja-pg. Consultar la reserva en una sentencia posterior al bloqueo.
   check((await q('select pg_try_advisory_xact_lock(hashtextextended($1,81)) ok',[uid])).rows[0].ok,'OCUPADO')
   const value=await fn(q)
   await q('commit')
   return value
  }catch(e){await q('rollback').catch(()=>{});throw e}
  finally{c.release()}
 }
 async function abrir(m){
  try{
   validar(m)
   const c=await autenticar(auth,issuer,m)
   return await tx(m.uid,async q=>{
    const args=[m.op,m.uid,m.canal,m.key,m.sha256,m.size,c.session_id,c.aal,c.exp,ttl]
    // El disparador cercar también comprueba la reserva duradera del titular.
    const r=await q(
     "insert into laboratorio.guard_cargas(id,uid,canal,clave,huella,tamano,sid,vence) "+
     "select $1,$2,$3,$4,$5,$6,id,least(vence,to_timestamp($9),clock_timestamp()+$10*interval '1 second') "+
     "from auth.sesiones_ficticias where id=$7 and user_id=$2 and inicio<=clock_timestamp() "+
     "and vence>clock_timestamp() and to_timestamp($9)>clock_timestamp() and (not mfa or $8='aal2') "+
     "on conflict do nothing returning vence",args)
    check(r.rowCount===1)
    await q('insert into laboratorio.en_vuelo(id,uid,canal) values($1,$2,$3)',args.slice(0,3))
    return {active:true,op:m.op,uid:m.uid,key:m.key,until:r.rows[0].vence.getTime()}
   })
  }catch(e){
   if(['DENEGADO','OCUPADO','Cuenta reservada'].includes(e.message))return null
   throw e
  }
 }
 const buscar=(q,m,lock=false)=>q('select *,vence<=clock_timestamp() vencida from laboratorio.guard_cargas where id=$1 and uid=$2'+(lock?' for update':''),[m.op,m.uid]).then(r=>r.rows[0])
 function coincide(r,m){
  return same(r,m) && r.resultado===m.result && r.version===(m.version??null)
 }
 async function finalizar(m,lease=null){
  const operador=!!lease
  check(uuid(m.op)&&uuid(m.uid)&&['storage','r2'].includes(m.canal))
  const anterior=await tx(m.uid,q=>buscar(q,m))
  check(same(anterior,m))
  if(anterior.resultado)return !operador && coincide(anterior,m)
  check(operador?anterior.vencida:!anterior.vencida,'PLAZO')
  // Lectura privada independiente del emisor del acuse. Nunca se expone al cliente.
  const obj=await leer(m.canal,m.key)
  if(operador){
   // Una versión ajena a la operación queda en revisión, aunque coincida el contenido.
   check(obj===null || obj?.op===m.op,'AMBIGUA')
   m={...m,result:obj===null?'absent':'stored',version:obj?.version}
  }
  if(m.result==='stored'){
   check(obj?.key===m.key && obj.op===m.op && obj.owner===m.uid &&
    validVersion(m.version) && m.version===obj.version && Buffer.isBuffer(obj.bytes) &&
    obj.bytes.length===anterior.tamano && sha(obj.bytes)===anterior.huella,'INTEGRIDAD')
  }else if(m.result==='collision'){
   check(!m.version && obj?.key===m.key && validVersion(obj.version) && obj.op!==m.op,'COLISION')
  }else check(operador && m.result==='absent' && obj===null)
  if(operador)check(await lease.current()===true,'RESERVA')
  return tx(m.uid,async q=>{
   const r=await buscar(q,m,true)
   check(same(r,m))
   if(r.resultado)return coincide(r,m)
   check(operador?r.vencida:!r.vencida,'PLAZO')
   check((await q('delete from laboratorio.en_vuelo where id=$1 and uid=$2 and canal=$3 returning id',[m.op,m.uid,m.canal])).rowCount===1,'ESTADO')
   check((await q('update laboratorio.guard_cargas set cierre=clock_timestamp(),resultado=$2,version=$3 where id=$1 and resultado is null returning id',[m.op,m.result,m.version??null])).rowCount===1,'ESTADO')
   return true
  })
 }
 function canal(nombre){
  return Object.freeze({
   abrir:datos=>abrir({...datos,canal:nombre}),
   cerrar:datos=>finalizar({...datos,canal:nombre})
  })
 }
 // Sólo el operador interno puede conciliar una operación vencida. Un reloj no
 // demuestra que el proveedor haya terminado. Mantener el drenaje hasta el COMMIT.
 async function reconciliar(uid,op){
  check(uuid(op)&&uuid(uid))
  const r=await tx(uid,q=>buscar(q,{uid,op}))
  check(r && !r.resultado && r.vencida,'PLAZO')
  return excluir(uid,op,async lease=>{
   check(lease?.drained===true && lease.r2===true && lease.storage===true && lease.references===true &&
    await lease.current()===true,'RESERVA')
   return finalizar({uid,op,key:r.clave,canal:r.canal},lease)
  })
 }
 return Object.freeze({worker:canal('r2'),storage:canal('storage'),reconciliar})
}
module.exports={crearGuard}
