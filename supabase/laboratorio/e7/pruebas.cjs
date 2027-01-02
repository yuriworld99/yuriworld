'use strict'
const a=require('node:assert/strict')
const {test}=require('node:test')
const {readFileSync}=require('node:fs')
const {createSecretKey,randomBytes}=require('node:crypto')
const {hash,vault}=require('../baja-cifrado.cjs')
const {exclusive}=require('../baja-pg.cjs')
const {preparar,verificar}=require('./privado.cjs')
const sql=n=>readFileSync(__dirname+'/'+n+'.sql','utf8')
const sha=s=>hash(Buffer.from(s,'utf8'))
module.exports=({pool,q,row,fixture,expire,journal,active,uid,auth,issuer,issue})=>{
test('T7 · servicio interno y transición asistida',async t=>{
 const s=await fixture()
 const paths=Array.from({length:51},(_,i)=>'muro/'+s.u+'/'+(1700000000100+i)+'.jpg')
 const ids=paths.map(sha),ancla=sha([...ids].sort().join('\n'))
 const grupos={compartidas:ids.slice(0,5),discrepanciaStorage:ids.slice(5,19),
  discrepanciaRuta:ids.slice(19,20),historicas:ids.slice(20,29),sinReferencia:ids.slice(29)}
 const c=await pool.connect(),legacy=await pool.connect()
 t.after(()=>{c.release(true);legacy.release(true)})
 const paso=async(n,err)=>{
  if(!err)return c.query(sql(n))
  try{await a.rejects(c.query(sql(n)),err)}finally{await c.query('rollback')}
 }
 await c.query(sql('transicion'))
 await q('insert into laboratorio.transicion(id,ancla) values(true,$1)',[ancla])
 await q(`create function public.urls_en_uso() returns int language sql security definer as 'select 1';
 revoke all on function public.urls_en_uso() from public;
 grant execute on function public.urls_en_uso() to anon,authenticated,service_role;
 grant insert,delete,update on storage.objects to authenticated;
 create policy antigua on storage.objects to authenticated using(true) with check(true);
 insert into storage.objects(id,bucket_id,name) values(gen_random_uuid(),'muro','sintetica')`)
 await legacy.query(`set role authenticated;
 prepare listar as select public.urls_en_uso();
 prepare retirar as delete from storage.objects where name='sintetica';
 prepare eliminar as select public.eliminar_mi_cuenta();
 prepare mover as update storage.objects set bucket_id='otro' where name='sintetica'`)
 const keyring=new Map([['a',createSecretKey(randomBytes(32))],['b',createSecretKey(randomBytes(32))]])
 const nuevo=(f,extra={},caja=vault('b',keyring))=>preparar({
  pool,auth,issuer,excluir:f.excluir,inspect:{},r2:{get:async k=>{
   const x=f.files.r2.get(k)
   return x?{...x,arrayBuffer:async()=>x.bytes}:null
  }},...extra},{grupos,ancla,caja})
 const service=await nuevo(s)
 await t.test('01 · la configuración incompleta o alterada no admite operaciones',async()=>{
  for(const m of [null,{}, {...grupos,compartidas:ids.slice(0,4)},{...grupos,historicas:ids.slice(1,10)}])
   a.throws(()=>verificar(m,ancla),/MANIFIESTO/)
  a.throws(()=>verificar(grupos,sha('otra')),/MANIFIESTO/)
  await a.rejects(service.GUARD.abrir(s.intent()),/PAUSA/)
  a.equal(await active(s.u),0)
 })
 await t.test('02 · sin asistencia o con intenciones pendientes no hay corte',async()=>{
  await paso('corte',/NO_APTO/)
  await q('update laboratorio.transicion set asistencia=true')
  const i=uid()
  await q("insert into laboratorio.en_vuelo values($1,$2,'referencia')",[i,s.u])
  await paso('corte',/NO_APTO/)
  await q('delete from laboratorio.en_vuelo where id=$1',[i])
  a.equal((await legacy.query('execute listar')).rowCount,1)
 })
 await t.test('03 · cortar también sesiones antiguas y conservar lectura ordinaria',async()=>{
  await legacy.query('begin')
  a.equal((await legacy.query('execute retirar')).rowCount,1)
  await legacy.query('rollback')
  await paso('corte')
  a.equal((await legacy.query('execute retirar')).rowCount,0)
  a.equal((await legacy.query('execute mover')).rowCount,0)
  await a.rejects(legacy.query('execute eliminar'),{code:'42501'})
  for(const b of ['muro','banners','avatares','portadas']){
   await a.rejects(legacy.query("insert into storage.objects(id,bucket_id) values(gen_random_uuid(),$1)",[b]),{code:'42501'})
  }
  a.equal((await legacy.query('select * from storage.objects')).rowCount,1)
  a.equal((await legacy.query('execute listar')).rowCount,1)
 })
 await t.test('04 · retirar limpieza antes del cambio de ACL y abortar si hay herencia',async()=>{
  await paso('retirar',/NO_APTO/)
  await q('update laboratorio.transicion set retiro=true')
  await q('create role legado; grant execute on function public.urls_en_uso() to legado; grant legado to authenticated')
  await paso('retirar',/ACCESO_RESIDUAL/)
  a.equal((await legacy.query('execute listar')).rowCount,1)
  a.equal((await row('select modo from laboratorio.transicion')).modo,'pausa')
  await q('revoke legado from authenticated; revoke execute on function public.urls_en_uso() from legado')
  await paso('retirar')
  await a.rejects(legacy.query('execute listar'),{code:'42501'})
  a.equal((await row("select has_function_privilege('anon','public.urls_en_uso()','EXECUTE') p")).p,false)
  a.equal((await row("select has_function_privilege('service_role','public.urls_en_uso()','EXECUTE') p")).p,true)
 })
 await t.test('05 · 51 rutas sintéticas bloqueadas en ambos canales antes de reservar',async()=>{
  for(const k of paths)for(const canal of [service.GUARD,service.storage]){
   await a.rejects(canal.abrir(s.intent({key:k})),/PROTEGIDA/)
   await a.rejects(canal.cerrar({key:k,result:'stored'}),/PROTEGIDA/)
  }
  await a.rejects(service.GUARD.abrir(s.intent({key:paths[0].replace('/','%2F')})),/RUTA/)
  a.equal(await active(s.u),0)
  a.equal((await row('select count(*)::int n from laboratorio.guard_cargas')).n,0)
 })
 await t.test('06 · capacidades mínimas, suplantación, MFA y rechazo del coordinador viejo',async()=>{
  a.deepEqual(Object.keys(service.GUARD).sort(),['abrir','cerrar'])
  a.equal(await service.GUARD.abrir(s.intent({bearer:issue(s.other,s.sid)})),null)
  a.equal(await service.GUARD.abrir(s.intent({bearer:issue(s.u,uid())})),null)
  await q('update auth.sesiones_ficticias set mfa=true where user_id=$1',[s.u])
  a.equal(await service.storage.abrir(s.intent()),null)
  const m=s.intent({bearer:issue(s.u,s.sid,{aal:'aal2'})})
  await a.rejects(s.guard.worker.abrir(m),/PAUSA/)
  a.ok(await service.GUARD.abrir(m))
  await a.rejects(service.GUARD.cerrar({...m,result:'absent'}),/ACUSE/)
  await a.rejects(service.storage.cerrar({...m,result:'stored'}),/DENEGADO/)
  a.equal(await active(s.u),1)
  await expire(m.op)
  await service.operador.reconciliar(s.u,m.op)
  a.equal((await journal(m.op)).resultado,'absent')
 })
 await t.test('07 · doce reservas cruzadas, un destino, reinicio y drenaje durante pausa',async()=>{
  const f=await fixture(),g=await nuevo(f)
  const intentos=Array.from({length:12},(_,i)=>({m:f.intent(),canal:i%2?'storage':'GUARD'}))
  const res=await Promise.all(intentos.map(o=>g[o.canal].abrir(o.m)))
  a.equal(res.filter(Boolean).length,1)
  const {m}=intentos[res.findIndex(Boolean)]
  a.equal(await active(f.u),1)
  await a.rejects(exclusive(f.u,j=>j.validate()),/EN_CURSO/)
  await q("update laboratorio.transicion set modo='pausa'")
  await a.rejects(g.GUARD.abrir(f.intent({key:f.key.replace('muro','portadas')})),/PAUSA/)
  await expire(m.op)
  f.drained=false
  const reinicio=await nuevo(f,{inspect:{storageOne:async()=>null}})
  await a.rejects(reinicio.operador.reconciliar(f.u,m.op),/RESERVA/)
  a.equal(await active(f.u),1)
  f.drained=true
  a.equal(await reinicio.operador.reconciliar(f.u,m.op),true)
  a.equal(await active(f.u),0)
  await a.rejects(legacy.query('execute listar'),{code:'42501'})
  await a.rejects(legacy.query('execute eliminar'),{code:'42501'})
  a.equal((await legacy.query('execute retirar')).rowCount,0)
  await q("update laboratorio.transicion set modo='cargas'")
 })
 await t.test('08 · Worker candidato sin limpieza y con acuse posterior a lectura privada',async()=>{
  const f=await fixture(),g=await nuevo(f)
  const {crearWorker}=await import('../e4/subir-img.mjs')
  const {solicitud}=await import('../e4/dobles.mjs')
  let puts=0
  const worker=crearWorker({verificar:async()=>f.u,coordinador:g.GUARD,bucket:{
   async put(k,b,opts){
    puts++
    a.equal(opts.onlyIf.get('If-None-Match'),'*')
    const item={key:k,size:b.length,bytes:Buffer.from(b),version:uid(),customMetadata:opts.customMetadata}
    f.files.r2.set(k,item)
    return item
   }
  }})
  for(const method of ['GET','DELETE','POST']){
   a.equal((await worker.fetch(new Request('https://lab.invalid/limpiar',{method}))).status,405)
  }
  a.equal(puts,0)
  const r=await worker.fetch(solicitud({path:f.key,auth:f.bearer}))
  a.equal(r.status,200)
  a.equal(r.headers.get('X-YW-Upload'),'guard-v1')
  a.equal(puts,1)
  a.equal(await active(f.u),0)
 })
 async function copia(f,protectedKey){
  const op=uid(),files=[],objects=new Map(),events=[],refs=[]
  for(const [i,p] of ['storage','r2'].entries()){
   const key=i===0?f.key.replace('muro','avatares'):protectedKey||f.key
   const bytes=Buffer.from('archivo sintetico '+uid()),name=key.slice(key.indexOf('/')+1)
   files.push({provider:p,bucket:key.split('/')[0],owner:f.u,name,mime:'image/jpeg',version:uid(),
    bytes,sha:hash(bytes),size:bytes.length,attributes:i===0?{cacheControl:'60',custom:{operation:op}}:
    {http:{contentType:'image/jpeg'},custom:{owner:f.u,operation:op}}})
  }
  await exclusive(f.u,async ses=>{
   await ses.validate()
   const r=await ses.reserve(op)
   await ses.prepare(op,vault('a',keyring).encrypt(f.u,op,files,r.until))
   const box=(await ses.pending()).files
   for(const x of files)a.equal(box.includes(x.bytes),false)
  })
  const data={corte:false}
  const st=files[0],r=files[1],clave=r.bucket+'/'+r.name
  const entry=()=>({id:op,owner_id:f.u,bucket_id:st.bucket,name:st.name,version:st.version,
   metadata:{size:st.size,mimetype:st.mime,cacheControl:'60'},user_metadata:st.attributes.custom})
  const config={
   origins:new Map([['https://cdn.invalid','/']]),
   inspect:{storagePage:async()=>objects.has('storage')?[entry()]:[],storageOne:async()=>entry(),references:async()=>refs},
   storage:{from:()=>({download:async()=>({data:new Blob([objects.get('storage')])})})},
   restoreAsOwner:async(u,x,b,o)=>{
    a.equal(o.upsert,false);a.equal(u,f.u);a.equal(objects.has('storage'),false)
    objects.set('storage',Buffer.from(b));events.push('storage')
    return {data:{path:x.name}}
   },
   r2:{
    list:async()=>({objects:objects.has('r2')?[objects.get('r2')]:[],truncated:false}),
    head:async()=>objects.get('r2'),get:async()=>objects.get('r2'),
    put:async(k,b,opts)=>{
     a.equal(k,clave);a.equal(opts.onlyIf.get('If-None-Match'),'*')
     if(objects.has('r2'))return null
     const bytes=Buffer.from(b),o={key:k,etag:'ficticio',size:bytes.length,version:uid(),
      customMetadata:opts.customMetadata,httpMetadata:opts.httpMetadata,arrayBuffer:async()=>bytes}
     events.push('r2');objects.set('r2',o)
     if(data.corte)throw Error('CORTE')
     return o
    }
   }
  }
  const restore=async caja=>(await nuevo(f,config,caja)).operador.restaurar(f.u,op)
  const estado=()=>row('select estado,files is not null copia from laboratorio.bajas where operation=$1',[op])
  return {files,objects,data,events,refs,restore,estado,clave}
 }
 await t.test('09 · destino protegido al final del respaldo impide toda restitución',async()=>{
  const x=await copia(s,paths[50])
  await a.rejects(x.restore(),/PROTEGIDA/)
  a.deepEqual(x.events,[])
  a.deepEqual(await x.estado(),{estado:'pendiente',copia:true})
 })
 await t.test('10 · rotación, referencia compartida y recuperación tras perder acuse R2',async()=>{
  const f=await fixture(),x=await copia(f)
  await a.rejects(x.restore(vault('b',new Map([['b',keyring.get('b')]]))),/COPIA_INVALIDA/)
  x.refs.push({user_id:f.other,link:'https://cdn.invalid/'+x.clave})
  await a.rejects(x.restore(),/OBJETO_NO_VERIFICADO/)
  a.deepEqual(x.events,[])
  x.refs.length=0
  x.data.corte=true
  await a.rejects(x.restore(),/CORTE/)
  a.deepEqual(await x.estado(),{estado:'pendiente',copia:true})
  x.data.corte=false
  a.equal(await x.restore(),'RESTAURADA')
  a.deepEqual(x.events,['storage','r2'])
  a.equal(hash(x.objects.get('storage')),x.files[0].sha)
  a.equal(hash(await x.objects.get('r2').arrayBuffer()),x.files[1].sha)
  a.deepEqual(await x.estado(),{estado:'restaurada',copia:false})
 })
 await t.test('11 · el modo asistido sigue cerrado a bajas automáticas y transferencias',async()=>{
  a.deepEqual(Object.keys(service.operador).sort(),['reconciliar','restaurar'])
  a.equal((await row('select laboratorio.disponible() ok')).ok,false)
  a.equal((await row("select count(*)::int n from laboratorio.bajas where estado in ('autorizada','confirmada')")).n,0)
  a.equal((await row("select count(*)::int n from laboratorio.en_vuelo")).n,0)
 })
})
}
