// Únicamente el clúster descartable sin TCP del laboratorio. Una conexión dedicada
// por operación. El bloqueo de sesión se libera al desconectar y la reserva persiste.
const {Client}=require('pg')
const assert=require('node:assert/strict')
const fail=code=>{throw Error(code)}
async function exclusive(uid,fn){
 const c=new Client()
 const q=(s,a=[uid])=>c.query(s,a)
 const one=async(...args)=>{
  const result=await q(...args)
  if(result.rowCount!==1)fail('ESTADO')
  return result.rows[0]
 }
 try{
  assert.match(process.env.PGHOST||'',/^\/tmp\/ff9\.[A-Za-z0-9]{8}$/)
  await c.connect()
  assert.equal((await c.query("select inet_server_addr() is null and current_setting('listen_addresses')='' and current_database()='etapa45' and to_regclass('auth.users_ficticios') is not null ok")).rows[0].ok,true)
  await c.query("set lock_timeout='1s';set statement_timeout='4s';set idle_in_transaction_session_timeout='5s'")
  if(!(await one('select pg_try_advisory_lock(hashtextextended($1,81)) ok')).ok)fail('EN_CURSO')
  const transaction=async work=>{
   await c.query('begin')
   try{const value=await work();await c.query('commit');return value}
   catch(e){await c.query('rollback').catch(()=>{});throw e}
  }
  const validate=()=>transaction(async()=>{
   for(const table of ['auth.users_ficticios','public.profiles']){
    if(!(await q('select id from '+table+' where id=$1 for update')).rowCount)fail('CUENTA')
   }
   await q('select user_id from public.fanfic_escritores where user_id=$1 for update')
   if((await one('select laboratorio.dependencias($1) blocked')).blocked)fail('DEPENDENCIAS')
   if((await q('select from laboratorio.en_vuelo where uid=$1')).rowCount)fail('EN_CURSO')
   const refs=await c.query(`select cardinality(f.conkey) as width,
     format('select 1 from %I.%I where %I=$1 limit 1',ns.nspname,t.relname,att.attname) as probe
    from pg_catalog.pg_constraint f
    join pg_catalog.pg_class t on t.oid=f.conrelid
    join pg_catalog.pg_namespace ns on ns.oid=t.relnamespace
    join pg_catalog.pg_attribute att on att.attrelid=t.oid and att.attnum=f.conkey[1]
    where f.contype='f' and f.confdeltype in ('a','r')
    and f.confrelid in ('public.profiles'::regclass,'auth.users_ficticios'::regclass,'public.fanfic_escritores'::regclass)`)
   for(const ref of refs.rows){
    if(ref.width!==1 || (await q(ref.probe)).rowCount)fail('DEPENDENCIAS')
   }
  })
  const row="operation,estado,files,kid,floor(extract(epoch from vence)*1000)::float8 as until"
  return await fn({
   validate,
   enabled:async()=>(await c.query('select laboratorio.disponible() ok')).rows[0].ok,
   active:async(sid,aal)=>!!(await q(`select from auth.sesiones_ficticias where user_id=$1 and id=$2
     and vence>clock_timestamp() and inicio>clock_timestamp()-interval '5 minutes'
     and (not mfa or $3='aal2')`,[uid,sid,aal])).rowCount,
   pending:async()=>(await q(`select ${row} from laboratorio.bajas where uid=$1 and estado in ('reservada','pendiente','autorizada')`)).rows[0],
   done:async op=>!!(await q(`select from laboratorio.bajas where uid=$1 and operation=$2 and estado='confirmada'
    and files is null and not exists(select from auth.users_ficticios where id=$1)
    and not exists(select from public.profiles where id=$1)
    and not exists(select from auth.sesiones_ficticias where user_id=$1)`,[uid,op])).rowCount,
   reserve:op=>one(`insert into laboratorio.bajas(uid,operation,estado) values($1,$2,'reservada') returning ${row}`,[uid,op]),
   prepare:(op,{kid,box})=>one(`update laboratorio.bajas set estado='pendiente',kid=$3,files=$4
    where uid=$1 and operation=$2 and estado='reservada' and vence>clock_timestamp()+interval '5 minutes'`,[uid,op,kid,box]),
   live:op=>one(`select 1 from laboratorio.bajas where uid=$1 and operation=$2 and estado='pendiente'
    and laboratorio.disponible() and vence>clock_timestamp()+interval '5 minutes'`,[uid,op]),
   arm:op=>one(`update laboratorio.bajas set estado='autorizada',limite=clock_timestamp()+interval '15 seconds'
    where uid=$1 and operation=$2 and estado='pendiente' and vence>clock_timestamp()
    and laboratorio.disponible() and not laboratorio.dependencias($1) and not exists(select from auth.sesiones_ficticias where user_id=$1)`,[uid,op]),
   disarm:op=>transaction(async()=>{
    // Si Auth sigue confirmando su transacción, este bloqueo espera su resultado.
    await one('select from auth.users_ficticios where id=$1 for update')
    await one('select from public.profiles where id=$1 for update')
    return one(`update laboratorio.bajas set estado=case when files is null then 'reservada' else 'pendiente' end,limite=null
      where uid=$1 and operation=$2 and estado in ('reservada','pendiente','autorizada') returning ${row}`,[uid,op])
   }),
   cancel:op=>one(`update laboratorio.bajas set estado='restaurada',kid=null,files=null
    where uid=$1 and operation=$2 and estado in ('reservada','pendiente')`,[uid,op])
  })
 }finally{await c.end()}
}
// El operador reconcilia únicamente trabajos inactivos. Una operación que aún
// posee el bloqueo de sesión no puede ser retomada. No se reenvía ninguna baja.
async function vencidas(query,reconcile){
 const jobs=await query(`select uid,operation,vence<=clock_timestamp() vencida
  from laboratorio.bajas where estado in ('reservada','pendiente','autorizada')
   and (fecha<clock_timestamp()-interval '15 minutes' or vence<=clock_timestamp()+interval '1 hour')
  order by vence limit 20`)
 const stats={restauradas:0,confirmadas:0,incidencias:0,vencidas:0}
 for(const job of jobs.rows){
  if(job.vencida)stats.vencidas++
  try{
   const result=await reconcile(job.uid,job.operation)
   if(result==='RESTAURADA')stats.restauradas++
   else if(result==='CONFIRMADA')stats.confirmadas++
   else stats.incidencias++
  }catch{stats.incidencias++}
 }
 return stats
}
module.exports={exclusive,vencidas}
