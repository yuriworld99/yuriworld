'use strict'
const {test,before,after}=require('node:test')
const a=require('node:assert/strict')
const {Client,Pool}=require('pg')
const {readFileSync}=require('node:fs')
const {join}=require('node:path')
const {randomBytes,randomUUID,createHmac,timingSafeEqual,createSecretKey}=require('node:crypto')
const {createClient}=require('@supabase/supabase-js')
const {crearGuard}=require('./guard.cjs')
const {montar,barreraRecuperacion}=require('./integracion.cjs')
const {exclusive}=require('../baja-pg.cjs')
const {vault,hash}=require('../baja-cifrado.cjs')
const {recuperar}=require('../baja.cjs')
const {providers,catalog}=require('../baja-proveedores.cjs')
const read=f=>readFileSync(join(__dirname,f),'utf8')
globalThis.fetch=async()=>{throw Error('Red no permitida')}
a.match(process.env.PGHOST||'',/^\/tmp\/ff9\.[a-zA-Z0-9]{8}$/)
a.equal(process.env.PGDATABASE,'etapa45')
for(const k of ['DATABASE_URL','PGHOSTADDR','PGOPTIONS','PGSERVICE'])a.ok(!process.env[k])
const pool=new Pool({max:12,connectionTimeoutMillis:3000})
const q=(...args)=>pool.query(...args)
const row=async(...args)=>(await q(...args)).rows[0]
const uid=()=>randomUUID()
let crearWorker,solicitud,img
before(async()=>{
 const c=new Client({database:'postgres'})
 await c.connect()
 try{
  a.equal((await c.query("select inet_server_addr() is null and current_setting('listen_addresses')='' ok")).rows[0].ok,true)
  await c.query('create database etapa45')
 }finally{await c.end()}
 console.log('PostgreSQL', (await row('show server_version')).server_version)
 await q("begin; create role anon nologin; create role authenticated nologin; create role service_role nologin;"+
  "create schema auth; create function auth.uid() returns uuid language sql as $$select null::uuid$$;"+
  "create table auth.users_ficticios(id uuid primary key); create table profiles(id uuid primary key);"+
  "create table administradores(user_id uuid); create table fanfic_escritores(user_id uuid);"+
  "create table fanfic_historias(autor_id uuid); create table fanfic_apuntes(autor_id uuid);create table fanfic_objetivos(autor_id uuid);"+
  `create schema storage;
   create table storage.objects(id uuid primary key,bucket_id text,name text,version text,
    owner uuid,owner_id text,metadata jsonb,user_metadata jsonb);
   alter table storage.objects enable row level security;
   grant usage on schema storage to authenticated;
   grant select on storage.objects to authenticated;`+
  read('../baja-fixture.sql')+read('guard-fixture.sql')+'commit;')
 ;({crearWorker}=await import('../e4/subir-img.mjs'))
 ;({solicitud,img}=await import('../e4/dobles.mjs'))
})
after(async()=>{await pool.end()})
const host='https://guard.invalid',issuer=host+'/auth/v1'
const secret=randomBytes(32)
const enc=obj=>Buffer.from(JSON.stringify(obj)).toString('base64url')
const sign=str=>createHmac('sha256',secret).update(str).digest()
function issue(u,sid,changes={}){
 const now=Math.floor(Date.now()/1000)
 const data=enc({alg:'HS256',typ:'JWT'})+'.'+enc({iss:issuer,aud:'authenticated',role:'authenticated',
  session_id:sid,sub:u,exp:now+600,iat:now,aal:'aal1',is_anonymous:false,...changes})
 return 'Bearer '+data+'.'+sign(data).toString('base64url')
}
// Transporte sintético. El SDK real consulta al verificador local de firmas.
async function local(url,init){
 const req=new Request(url,init)
 a.equal(req.url,issuer+'/user');a.equal(req.method,'GET')
 const denied=()=>Response.json({message:'denegado'},{status:403})
 const [h,p,s]=req.headers.get('Authorization').slice(7).split('.')
 const received=Buffer.from(s,'base64url')
 if(received.length!==32||!timingSafeEqual(received,sign(h+'.'+p)))return denied()
 const c=JSON.parse(Buffer.from(p,'base64url').toString())
 if(c.exp<=Date.now()/1000)return denied()
 return Response.json({id:c.sub,aud:c.aud,role:c.role,is_anonymous:c.is_anonymous})
}
const auth=createClient(host,'laboratorio',{auth:{autoRefreshToken:false,persistSession:false,detectSessionInUrl:false},global:{fetch:local}}).auth
const active=async u=>(await row('select count(*)::int n from laboratorio.en_vuelo where uid=$1',[u])).n
const journal=op=>row('select * from laboratorio.guard_cargas where id=$1',[op])
const expire=async op=>q("update laboratorio.guard_cargas set inicio=now()-interval '4 min',vence=now()-interval '1 min' where id=$1",[op])
async function fixture(){
 const u=uid(),sid=uid(),other=uid(),bytes=img('jpg')
 await q('insert into auth.users_ficticios values($1)',[u])
 await q('insert into profiles values($1)',[u])
 await q('insert into auth.sesiones_ficticias(id,user_id) values($1,$2)',[sid,u])
 const key='muro/'+u+'/1700000000001.jpg'
 const bearer=issue(u,sid), files={r2:new Map(),storage:new Map()}
 const s={u,sid,other,bytes,key,bearer,files,drained:true,live:true}
 const leer=async(c,k)=>{
  if(s.falloLectura)throw Error('LECTURA')
  const x=files[c].get(k)
  if(!x)return null
  if(s.perder)s.live=false
  return {owner:x.customMetadata.owner,key:k,version:x.version,op:x.customMetadata.operation,bytes:x.bytes}
 }
 const excluir=async(user,op,run)=>run({drained:s.drained,storage:true,r2:true,references:true,current:async()=>s.live&&user===u})
 const nuevo=()=>crearGuard({pool,auth,issuer,leer,excluir})
 const guard=nuevo()
 const intent=(opt={})=>({op:uid(),key,uid:u,sha256:hash(bytes),size:bytes.length,bearer,...opt})
 const obj=(m,body=bytes)=>({key:m.key,version:uid(),customMetadata:{owner:m.uid,operation:m.op,sha256:m.sha256},
  size:body.length,bytes:body,httpMetadata:{contentType:'image/jpeg'}})
 const bucket={put:async(k,b,opts)=>{
  a.equal(opts.onlyIf.get('If-None-Match'),'*')
  if(s.before)await s.before()
  if(files.r2.has(k))return null
  const x={...obj({key:k,uid:u,op:opts.customMetadata.operation,sha256:hash(b)},Buffer.from(b)),httpMetadata:opts.httpMetadata}
  files.r2.set(k,x)
  if(s.corte)throw Error('CORTE')
  return x
 }}
 const worker=crearWorker({verificar:async b=>{
   const r=await auth.getUser(b.slice(7));return r.data?.user?.id
  },coordinador:guard.worker,bucket})
 const send=(params={})=>worker.fetch(solicitud({path:key,auth:bearer,...params}))
 return Object.assign(s,{guard,nuevo,intent,obj,send,excluir})
}
const receipt=(m,x)=>({uid:m.uid,op:m.op,key:m.key,result:'stored',version:x.version})
test('G01 · restricciones directas de aplicación y del coordinador',async()=>{
 for(const r of ['anon','authenticated'])for(const t of ['guard_cargas','en_vuelo']){
  const p=await row("select has_table_privilege($1,$2,'SELECT,INSERT,UPDATE,DELETE,TRUNCATE') p,relrowsecurity r from pg_class where oid=$2::regclass",[r,'laboratorio.'+t])
  a.deepEqual(p,{p:false,r:true})
 }
 a.equal((await row("select has_table_privilege('guard_motor','laboratorio.bajas','select,insert,update,delete,truncate') p")).p,false)
 a.equal((await row('select laboratorio.disponible() ok')).ok,false)
})
test('G02 · SDK, identidad, firma local, audiencia, sesión, MFA, revocación',async()=>{
 const s=await fixture(),g=s.guard.worker
 for(const args of [{uid:s.other},{key:s.key.replace(s.u,s.other)},{size:0},{sha256:'x'},{bearer:s.bearer.split('.').slice(0,2).join('.')+'.falsa'},
  ...[{iss:'https://otro.invalid'},{role:'service_role'},{is_anonymous:true},{aud:'otra'},{sub:s.other},{exp:1},{session_id:uid()},{nbf:Date.now()}]
   .map(c=>({bearer:issue(s.u,s.sid,c)}))])a.equal(await g.abrir(s.intent(args)),null)
 await q('update auth.sesiones_ficticias set mfa=true where user_id=$1',[s.u])
 a.equal(await g.abrir(s.intent()),null)
 a.equal((await s.send({auth:issue(s.u,s.sid,{aal:'aal2'})})).status,200)
 await q("update auth.sesiones_ficticias set vence=now()-interval '1 second' where user_id=$1",[s.u])
 a.equal(await g.abrir(s.intent({bearer:issue(s.u,s.sid,{aal:'aal2'})})),null)
 a.equal(await active(s.u),0)
})
test('G03 · cliente anterior, contrato de éxito, colisión y cuenta administrativa',async()=>{
 const s=await fixture()
 await q('insert into administradores(user_id) values($1)',[s.u])
 const ok=await s.send()
 a.equal(ok.status,200);a.equal(ok.headers.get('X-YW-Upload'),'guard-v1')
 a.equal((await ok.json()).url,'https://pub-c643606c6a4545f18f9677fe2dca68ee.r2.dev/'+s.key)
 a.equal((await s.send()).status,409)
 a.equal((await s.send({path:s.key.replace(s.u,s.other)})).status,403)
 await a.rejects(()=>exclusive(s.u,t=>t.validate()),/DEPENDENCIAS/)
 a.equal(await active(s.u),0);a.equal(s.files.r2.size,1)
})
test('G04 · reserva duradera durante dos cargas y baja en otra conexión',async()=>{
 const s=await fixture(),arrived=Promise.withResolvers(),resume=Promise.withResolvers()
 s.before=()=>{arrived.resolve();return resume.promise}
 const first=s.send()
 try{
  await Promise.race([arrived.promise,first.then(r=>{throw Error('carga '+r.status)})])
  a.equal(await active(s.u),1)
  a.equal((await s.send()).status,423)
  a.equal(await s.guard.storage.abrir(s.intent()),null)
  await a.rejects(()=>exclusive(s.u,t=>t.validate()),/EN_CURSO/)
 }finally{resume.resolve()}
 a.equal((await first).status,200)
 a.equal(s.files.r2.size,1);a.equal(await active(s.u),0)
})
test('G05 · reserva de cuenta, otro titular y reanudación legítima',async()=>{
 const s=await fixture(),other=await fixture(),op=uid()
 await exclusive(s.u,async t=>{
  await t.validate();a.equal((await s.send()).status,423);await t.reserve(op)
 })
 a.equal((await s.send()).status,423)
 a.equal((await other.send()).status,200)
 await exclusive(s.u,t=>t.cancel(op))
 a.equal((await s.send()).status,200)
})
test('G06 · dos canales, cierre ligado al cuerpo, titular, operación y versión',async()=>{
 const s=await fixture(),m=s.intent(),g=s.guard.storage
 a.ok(await g.abrir(m))
 const x=s.obj(m),ack=receipt(m,x)
 s.files.storage.set(m.key,x)
 for(const changed of [{op:uid()},{uid:s.other},{version:'extra'},{key:'otra'}])
  await a.rejects(()=>g.cerrar({...ack,...changed}))
 await a.rejects(()=>s.guard.worker.cerrar(ack))
 x.bytes=Buffer.from('diferente');await a.rejects(()=>g.cerrar(ack),/INTEGRIDAD/)
 a.equal(await active(s.u),1)
 x.bytes=s.bytes;a.equal(await g.cerrar(ack),true);a.equal(await g.cerrar(ack),true)
 a.equal(await g.abrir(m),null)
 a.equal(await active(s.u),0)
 a.equal((await journal(m.op)).resultado,'stored')
})
test('G07 · corte de red, nueva instancia y conciliación de una escritura vencida',async()=>{
 const s=await fixture()
 s.corte=true;a.equal((await s.send()).status,503)
 const x=s.files.r2.get(s.key),op=x.customMetadata.operation
 const nuevo=s.nuevo()
 a.equal(await active(s.u),1)
 await a.rejects(()=>nuevo.reconciliar(s.u,op),/PLAZO/)
 await expire(op)
 await a.rejects(()=>exclusive(s.u,t=>t.validate()),/EN_CURSO/)
 s.drained=false;await a.rejects(()=>nuevo.reconciliar(s.u,op),/RESERVA/)
 s.drained=true;s.perder=true
 await a.rejects(()=>nuevo.reconciliar(s.u,op),/RESERVA/)
 s.perder=false;s.live=true;s.falloLectura=true
 await a.rejects(()=>nuevo.reconciliar(s.u,op),/LECTURA/)
 a.equal(await active(s.u),1);s.falloLectura=false
 a.equal(await nuevo.reconciliar(s.u,op),true)
 a.equal((await journal(op)).version,x.version);a.equal(await active(s.u),0)
 a.strictEqual(s.files.r2.get(s.key),x)
})
test('G08 · expiración sin archivo, estado ajeno y drenaje comprobado',async()=>{
 const s=await fixture(),m=s.intent(),g=s.guard
 a.ok(await g.worker.abrir(m));await expire(m.op)
 s.files.r2.set(m.key,s.obj(s.intent()))
 await a.rejects(()=>g.reconciliar(m.uid,m.op),/AMBIGUA/)
 a.equal(await active(s.u),1)
 s.files.r2.clear()
 await a.rejects(()=>g.worker.cerrar({...m,result:'absent'}),/PLAZO/)
 a.equal(await g.reconciliar(s.u,m.op),true)
 a.equal((await journal(m.op)).resultado,'absent')
 a.equal(await active(s.u),0)
})

// Cada prueba crea una cuenta sintética distinta. Las únicas pérdidas de
// archivos se reproducen en Map. El motor de bajas permanece deshabilitado.
async function mixta(){
 const s=await fixture(),op=uid(),first='avatares/'+s.u+'/1700000000001.jpg'
 const keys=new Map([['primera',createSecretKey(randomBytes(32))],['nueva',createSecretKey(randomBytes(32))]])
 const uno=s.intent({key:first}),dos=s.intent()
 for(const [canal,m] of [['storage',uno],['r2',dos]]){
  const g=canal==='storage'?s.guard.storage:s.guard.worker
  a.ok(await g.abrir(m))
  const item={...s.obj(m),storageId:uid(),etag:'ficticio'}
  s.files[canal].set(m.key,item)
  a.equal(await g.cerrar(receipt(m,item)),true)
 }
 const refs=[],eventos=[]
 const local=s.files.storage,cloud=s.files.r2
 const entry=(k,x)=>({id:x.storageId,bucket_id:k.split('/')[0],name:k.slice(k.indexOf('/')+1),owner_id:s.u,
  version:x.version,user_metadata:x.customMetadata,metadata:{size:x.size,mimetype:'image/jpeg',cacheControl:'3600'}})
 const guard=barreraRecuperacion({query:q,excluir:s.excluir})
 const store=providers({origins:new Map([['https://cdn.invalid','/'],['https://storage.invalid','/storage/v1/object/public/']]),
  guard,inspect:{references:async()=>refs,storagePage:async()=>[...local].map(([k,x])=>entry(k,x)),
   storageOne:async(b,n)=>entry(b+'/'+n,local.get(b+'/'+n))},
  storage:{from:b=>({download:async n=>({data:new Blob([local.get(b+'/'+n).bytes])})})},
  restoreAsOwner:async(u,x,bytes,opts)=>{
   a.equal(u,s.u);a.equal(opts.upsert,false);a.equal(x.owner,u)
   eventos.push('storage')
   if(s.wrongStorage||local.has(first))return {error:'No disponible'}
   local.set(first,{...s.obj(uno,Buffer.from(bytes)),storageId:uid(),customMetadata:x.attributes.custom})
   return {data:{path:x.name}}
  },r2:{
   list:async()=>({objects:[...cloud.values()],truncated:false}),
   head:async k=>cloud.get(k),
   get:async k=>({...cloud.get(k),arrayBuffer:async()=>cloud.get(k).bytes}),
   put:async(k,b,options)=>{
    a.equal(options.onlyIf.get('If-None-Match'),'*')
    if(cloud.has(k))return null
    eventos.push('r2')
    const x={...s.obj(dos,Buffer.from(b)),etag:'nuevo',customMetadata:options.customMetadata,httpMetadata:options.httpMetadata}
    cloud.set(k,x)
    if(s.corte)throw Error('SIN_ACUSE')
    return x
   }
  }})
 const hashes=[]
 await exclusive(s.u,async t=>{
  await t.validate()
  const r=await t.reserve(op)
  await store.exclusive(s.u,async io=>{
   const datos=(await io.inventory(s.u)).data.objects
   a.equal(datos.length,2)
   const items=[]
   for(const x of datos){
    const {data}=await io.download(x)
    hashes.push(hash(data));items.push({...x,bytes:data,sha:hash(data)})
   }
   const cipher=vault('primera',keys)
   await t.prepare(op,cipher.encrypt(s.u,op,items,r.until))
   const saved=await t.pending()
   a.equal(saved.files.includes(s.bytes),false)
   a.equal(saved.files.includes(Buffer.from(s.u)),false)
   const files=cipher.decrypt(s.u,op,{...saved,box:saved.files})
   a.deepEqual(files.map(x=>x.sha),hashes)
  },op)
 })
 local.clear();cloud.clear()
 const restore=(llaves=keys)=>recuperar({uid:s.u,operation:op,db:{exclusive},store,vault:vault('nueva',llaves)})
 const pending=async()=>!!(await row("select 1 from laboratorio.bajas where operation=$1 and estado='pendiente' and files is not null",[op]))
 return Object.assign(s,{restore,first,op,keys,local,cloud,refs,eventos,pending})
}
test('S01 · dos proveedores, interrupción, nueva clave y reanudación sin duplicar',async()=>{
 const s=await mixta()
 a.equal(await s.guard.storage.abrir(s.intent({key:s.first})),null)
 a.equal((await s.send()).status,423)
 s.corte=true;await a.rejects(s.restore(),/SIN_ACUSE/)
 a.ok(await s.pending());a.deepEqual(s.eventos,['storage','r2'])
 const first=s.local.get(s.first),second=s.cloud.get(s.key)
 s.corte=false
 a.equal(await s.restore(),'RESTAURADA')
 a.strictEqual(first,s.local.get(s.first));a.strictEqual(second,s.cloud.get(s.key))
 a.deepEqual(s.eventos,['storage','r2']);a.equal(await s.pending(),false)
 for(const x of [first,second]){
  a.equal(hash(x.bytes),hash(s.bytes));a.equal(x.customMetadata.owner,s.u)
 }
 a.equal(await active(s.u),0)
})
test('S02 · referencia ajena y error de Storage conservan el respaldo antes de tocar R2',async()=>{
 const s=await mixta()
 s.refs.push({user_id:s.other,link:'https://cdn.invalid/'+s.key+'?v=2'})
 await a.rejects(s.restore(),/OBJETO_NO_VERIFICADO/)
 a.deepEqual(s.eventos,[]);s.refs.length=0;s.wrongStorage=true
 await a.rejects(s.restore(),/RESTAURACION/)
 a.ok(await s.pending());a.equal(s.cloud.size+s.local.size,0)
 s.wrongStorage=false;a.equal(await s.restore(),'RESTAURADA')
 a.deepEqual(s.eventos,['storage','storage','r2'])
})
test('S03 · falta de clave, alteración de la copia y archivo más reciente',async()=>{
 const s=await mixta()
 await a.rejects(s.restore(new Map([['nueva',s.keys.get('nueva')]])),/COPIA_INVALIDA/)
 const box=(await row('select files from laboratorio.bajas where operation=$1',[s.op])).files
 const bad=Buffer.from(box);bad[92]^=1
 const replace=b=>q('update laboratorio.bajas set files=$1 where operation=$2',[b,s.op])
 await replace(bad);await a.rejects(s.restore(),/COPIA_INVALIDA/)
 await replace(box)
 const newObject={...s.obj(s.intent(),Buffer.from('nuevo')),etag:'reemplazo'}
 s.cloud.set(s.key,newObject)
 await a.rejects(s.restore(),/CAMBIO_EXTERNO/)
 a.strictEqual(s.cloud.get(s.key),newObject);a.equal(s.local.size,0)
 a.deepEqual(s.eventos,[]);a.ok(await s.pending())
})
test('S04 · drenaje incompleto rechaza la restauración, asistencia sí recupera al reabrir',async()=>{
 const s=await mixta()
 s.drained=false;await a.rejects(s.restore(),/RESERVA/)
 a.deepEqual(s.eventos,[]);a.ok(await s.pending())
 s.drained=true;a.equal(await s.restore(),'RESTAURADA')
 a.equal((await row('select laboratorio.disponible() ok')).ok,false)
})
test('A01 · retirar sólo EXECUTE directo en réplica y revertir con el mismo ACL',async()=>{
 const c=await pool.connect()
 try{
  await c.query("create function public.urls_en_uso() returns table(url text) language sql stable security definer set search_path=public as $$select 'https://ficticio.invalid/'::text$$;"+
   'revoke all on function public.urls_en_uso() from public; grant execute on function public.urls_en_uso() to anon,authenticated,service_role')
  const permisos=async()=>(await c.query("select r,has_function_privilege(r,'public.urls_en_uso()','execute') ok from unnest(array['anon','authenticated','service_role','postgres']) r")).rows.map(x=>x.ok)
  const acl=async()=>(await c.query("select proacl::text from pg_proc where oid='public.urls_en_uso()'::regprocedure")).rows[0].proacl
  const prev=await acl()
  a.deepEqual(await permisos(),[true,true,true,true])
  await c.query('begin')
  await c.query('revoke execute on function public.urls_en_uso() from anon, authenticated')
  a.deepEqual(await permisos(),[false,false,true,true])
  for(const role of ['anon','authenticated']){
   await c.query('savepoint intento');await c.query('set local role '+role)
   await a.rejects(c.query('select * from public.urls_en_uso()'),{code:'42501'})
   await c.query('rollback to intento')
  }
  await c.query('set local role service_role')
  a.equal((await c.query('select * from public.urls_en_uso()')).rowCount,1)
  await c.query('rollback')
  a.equal(await acl(),prev)
  a.deepEqual(await permisos(),[true,true,true,true])
 }finally{await c.query('rollback').catch(()=>{});c.release()}
})

test('G09 · acuse por lectura de ambos adaptadores y discrepancia de versión en Storage',async()=>{
 const s=await fixture(),m=s.intent(),st=s.intent({key:s.key.replace('muro','portadas')})
 let changed=true,reads=0,denied=true
 const x=s.obj(m),y=s.obj(st)
 const adapter=montar({pool,auth,issuer,excluir:s.excluir,
  r2:{get:async key=>{a.equal(key,m.key);return {...x,arrayBuffer:async()=>x.bytes}}},
  storage:{from:bucket=>({download:async name=>{
    a.equal(bucket+'/'+name,st.key)
    if(denied)return {error:'denegado'}
    return {data:new Blob([s.bytes])}
  }})},
  inspect:{storageOne:async(bucket,name)=>({id:st.op,name,bucket_id:bucket,owner_id:s.u,
   version:changed&&++reads===2?uid():y.version,metadata:{size:s.bytes.length},user_metadata:y.customMetadata})}})
 a.deepEqual(Object.keys(adapter.GUARD).sort(),['abrir','cerrar'])
 a.ok(await adapter.GUARD.abrir(m));a.equal(await adapter.GUARD.cerrar(receipt(m,x)),true)
 a.ok(await adapter.storage.abrir(st))
 await a.rejects(adapter.storage.cerrar(receipt(st,y)),/LECTURA_NO_VERIFICADA/)
 denied=false;reads=0
 await a.rejects(adapter.storage.cerrar(receipt(st,y)),/LECTURA_NO_VERIFICADA/)
 a.equal(await active(s.u),1)
 changed=false;a.equal(await adapter.storage.cerrar(receipt(st,y)),true)
 a.equal(await active(s.u),0)
})
test('G10 · doce competidores simultáneos por el mismo destino, reserva única',async()=>{
 const s=await fixture()
 const ops=Array.from({length:12},()=>s.intent())
 const granted=(await Promise.all(ops.map(m=>s.guard.worker.abrir(m)))).filter(Boolean)
 a.equal(granted.length,1);a.equal(await active(s.u),1)
 const m=ops.find(x=>x.op===granted[0].op),x=s.obj(m)
 s.files.r2.set(m.key,x)
 a.equal(await s.guard.worker.cerrar(receipt(m,x)),true)
 a.equal(await active(s.u),0)
})
test('G11 · Auth devuelto pero sesión local invalidada antes de reservar',async()=>{
 const s=await fixture()
 const guard=crearGuard({pool,auth:{
  getUser:t=>auth.getUser(t),getClaims:async t=>{
   const verified=await auth.getClaims(t)
   await q("update auth.sesiones_ficticias set vence=now()-interval '1 second' where id=$1",[s.sid])
   return verified
  }},issuer,leer:async()=>null,excluir:s.excluir})
 a.equal(await guard.worker.abrir(s.intent()),null)
 a.equal(await active(s.u),0)
})
// E.6.1. Conectar el catálogo SQL real al adaptador de GUARD. Auth y las descargas
// se simulan. La tabla ficticia permite duplicados para probar la ambigüedad.
async function conCatalogo(t){
 const s=await fixture(),m=s.intent(),x=s.obj(m)
 const [bucket,...ruta]=m.key.split('/'),name=ruta.join('/')
 const c=await pool.connect()
 t.after(async()=>{try{await c.query('rollback')}finally{c.release()}})
 await c.query('begin')
 const consulta=c.query.bind(c)
 const alta=(ejecutar=consulta)=>ejecutar(`insert into storage.objects(id,bucket_id,name,version,owner,owner_id,metadata,user_metadata)
  values ($1,$2,$3,$4,$5::uuid,$5::text,$6,$7)`,
  [uid(),bucket,name,x.version,s.u,{size:s.bytes.length},x.customMetadata])
 let descargas=0
 const montarCon=(query=consulta,durante=async()=>{})=>montar({
  pool,auth,issuer,excluir:s.excluir,inspect:catalog(query),
  storage:{from:b=>({download:async n=>{
   a.equal(b+'/'+n,m.key)
   descargas++
   await durante()
   return {data:new Blob([s.bytes])}
  }})}
 })
 const adapter=montarCon()
 a.ok(await adapter.storage.abrir(m))
 const confirmar=(a=adapter)=>a.storage.cerrar(receipt(m,x))
 const conciliar=(a=adapter)=>a.reconciliar(s.u,m.op)
 const pendiente=async()=>{
  a.equal(await active(s.u),1)
  a.equal((await journal(m.op)).resultado,null)
 }
 return {s,m,x,alta,consulta,montarCon,confirmar,conciliar,pendiente,name,descargas:()=>descargas}
}
test('G12 · catálogo SQL y GUARD confirman el mismo objeto y recibo',async t=>{
 const f=await conCatalogo(t)
 await f.alta()
 a.equal(await f.confirmar(),true)
 a.equal(f.descargas(),1)
 a.equal((await journal(f.m.op)).version,f.x.version)
 a.equal(await active(f.s.u),0)
})
test('G13 · sólo el operador concilia la ausencia confirmada sin descargar',async t=>{
 const f=await conCatalogo(t)
 await a.rejects(f.confirmar(),/INTEGRIDAD/)
 await f.pendiente()
 await expire(f.m.op)
 a.equal(await f.conciliar(),true)
 a.equal(f.descargas(),0)
 a.equal((await journal(f.m.op)).resultado,'absent')
 a.equal(await active(f.s.u),0)
})
test('G14 · la invisibilidad por RLS conserva la reserva vencida',async t=>{
 const f=await conCatalogo(t)
 await f.alta()
 await expire(f.m.op)
 await f.consulta('set local role authenticated')
 a.equal((await f.consulta('select id from storage.objects')).rowCount,0)
 await a.rejects(f.conciliar(),/CATALOGO_INCIERTO/)
 a.equal(f.descargas(),0)
 await f.pendiente()
})
test('G15 · no conciliar sobre una instantánea potencialmente desactualizada',async t=>{
 const f=await conCatalogo(t)
 await f.consulta('set transaction isolation level repeatable read')
 await expire(f.m.op)
 await a.rejects(f.conciliar(),/CATALOGO_INCIERTO/)
 await f.pendiente()
})
test('G16 · corte de conexión y respuestas incompletas no liberan la reserva',async t=>{
 const f=await conCatalogo(t)
 await expire(f.m.op)
 await a.rejects(f.conciliar(f.montarCon(async()=>{throw Error('CORTE')})),/CORTE/)
 for(const r of [null,{rowCount:0,rows:[]},{rowCount:1,rows:[{scope_ok:true,id:null}]}]){
  await a.rejects(f.conciliar(f.montarCon(async()=>r)),/CATALOGO_INCIERTO/)
 }
 await f.pendiente()
})
for(const [caso,campo] of [['G17','version'],['G18','user_metadata']]){
 test(caso+' · cambio de '+campo+' durante la descarga impide el acuse',async t=>{
  const f=await conCatalogo(t)
  // Una segunda conexión confirma el cambio entre las dos consultas del lector.
  await f.alta(q)
  const cambiar=async()=>{
   const cambio=campo==='version' ? "version='otra'" : "user_metadata='{}'"
   const r=await q("update storage.objects set "+cambio+" where bucket_id='muro' and name=$1",[f.name])
   a.equal(r.rowCount,1)
  }
  await a.rejects(f.confirmar(f.montarCon(f.consulta,cambiar)),/LECTURA_NO_VERIFICADA/)
  a.equal(f.descargas(),1)
  await f.pendiente()
 })
}
test('G19 · dos filas de catálogo para la misma ruta bloquean el cierre',async t=>{
 const f=await conCatalogo(t)
 await f.alta()
 await f.alta()
 await a.rejects(f.confirmar(),/CATALOGO_INCIERTO/)
 a.equal(f.descargas(),0)
 await f.pendiente()
})
test('S05 · barrera interna ligada a la operación exacta, sin acceso cruzado',async()=>{
 const s=await fixture(),op=uid()
 const guard=barreraRecuperacion({query:q,excluir:s.excluir})
 const run=async x=>x.current()
 await a.rejects(guard(s.u,op,run),/RESERVA/)
 await exclusive(s.u,async t=>{await t.validate();await t.reserve(op)})
 await a.rejects(guard(s.u,uid(),run),/RESERVA/)
 await a.rejects(guard(s.other,op,run),/RESERVA/)
 a.equal(await guard(s.u,op,run),true)
 await exclusive(s.u,t=>t.cancel(op))
 await a.rejects(guard(s.u,op,run),/RESERVA/)
})

test('X01 · dos recorridos, tres cortes, compartidos, faltantes y rutas sin atribución',async()=>{
 const {conciliar}=await import('./conciliacion.mjs')
 const u=uid(),v=uid(),k='muro/'+u+'/1700000000123.jpg'
 const digest=x=>hash(Buffer.from(x))
 const rutas=[{huella:digest(k),actores:2},{huella:digest('sin-objeto'),actores:1}]
 const pg={origen:'yw-img-r2-v2',momento:'2026-01-02T00:00:00Z',dudosas:0,total:2,referencias:3,
  directasR2:1,soloFuentesAdicionales:1,sinActorDeCarpeta:1,compartidas:1,
  huella:digest(rutas.map(x=>x.huella).sort().join('\n')),rutas}
 const obj={key:k,etag:'simulado',size:37,last_modified:pg.momento,custom_metadata:{owner:v}}
 const orden=[]
 const list=async c=>{
  orden.push(c?'B':'A')
  return {success:true,errors:[],result:[c?{...obj,key:'fuera',custom_metadata:{}}:obj],
   result_info:{cursor:c?null:'p2',count:1}}
 }
 const out=await conciliar(list,async()=>{orden.push('SQL');return pg})
 a.deepEqual(orden,['SQL','A','B','SQL','A','B','SQL'])
 a.equal(out.cruce.compartidasPresentes,1)
 a.equal(out.cruce.soloEnReferencias,1)
 a.equal(out.cruce.sinReferenciaEnEsteCorte,1)
 a.equal(out.declaranteDifiereRuta,1)
 a.equal(out.sinTitularDeclarado,1)
 a.equal(out.autorizaBorrado,false)
 for(const privateText of [k,u,v,digest(k)])a.equal(JSON.stringify(out).includes(privateText),false)
 for(const pos of [2,3]){
  let n=0
  await a.rejects(conciliar(list,async()=>++n===pos?{...pg,referencias:4}:pg),/CORTE_INCONSISTENTE/)
 }
})

// E.7 reutiliza la base descartable y los dobles sin abrir conexiones externas.
if(process.env.YW_LAB_E7==='1')require('../e7/pruebas.cjs')({
 pool,q,row,fixture,expire,journal,active,uid,auth,issuer,issue
})
if(process.env.YW_LAB_E7==='rpc')require('../e7/runtime.cjs')({pool,q,fixture,active,uid,auth,issuer})
