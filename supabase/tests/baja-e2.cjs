// SDK auténtico, transporte .invalid, firmas locales e identidades ficticias.
const a=require('node:assert/strict')
const {randomUUID,randomBytes,createSecretKey,createHmac}=require('node:crypto')
const {vault}=require('../laboratorio/baja-cifrado.cjs')
const {catalog,providers}=require('../laboratorio/baja-proveedores.cjs')
const servicio=require('../laboratorio/baja-segura.cjs')
const {recuperar}=require('../laboratorio/baja.cjs')

module.exports=async function tests({q,uid,fixture,caja,keys}){
 const one=async(...args)=>(await q(...args)).rows[0]
 const journal=op=>one('select * from laboratorio.bajas where operation=$1',[op])
 const exists=async u=>!!await one('select from auth.users_ficticios where id=$1',[u])
 const sessions=async u=>(await q('select from auth.sesiones_ficticias where user_id=$1',[u])).rowCount
 const session=async(u)=>q('insert into auth.sesiones_ficticias(id,user_id) values(gen_random_uuid(),$1)',[u])
 const f=fixture(30),u=uid(30),op=f.args.operation
 f.store.removeR2=async()=>{throw Error('R2')}
 await a.rejects(f.run,/R2/)
 const row=await journal(op)
 a.equal(row.estado,'pendiente');a.ok(Buffer.isBuffer(row.files))
 a.ok(!row.files.includes(u)&&!row.files.includes('avatares')&&!row.files.includes('portadas'))
 const encrypted={kid:row.kid,until:+row.vence,box:row.files}
 const files=caja.decrypt(u,op,encrypted)
 a.ok(!caja.encrypt(u,op,files,+row.vence).box.equals(row.files))
 for(const [id,operation,bundle] of [[uid(31),op,encrypted],[u,randomUUID(),encrypted],[u,op,{...encrypted,until:0}]]){
  a.throws(()=>caja.decrypt(id,operation,bundle),/COPIA_INVALIDA/)
 }
 for(const i of [0,20,60,75,row.files.length-1]){
  const box=Buffer.from(row.files);box[i]^=1
  a.throws(()=>caja.decrypt(u,op,{...encrypted,box}),/COPIA_INVALIDA/)
 }
 const wrong=vault('test',new Map([['test',createSecretKey(randomBytes(32))]]))
 await a.rejects(()=>recuperar({...f.args,vault:wrong}),/COPIA_INVALIDA/)
 a.equal(f.store.files.size,1)
 const rotated=vault('siguiente',new Map([...keys,['siguiente',createSecretKey(randomBytes(32))]]))
 await a.rejects(()=>session(u),/Cuenta reservada/)
 await a.rejects(()=>q('insert into fanfic_escritores(user_id) values($1)',[u]),/Cuenta reservada/)
 a.equal(await recuperar({...f.args,vault:rotated}),'RESTAURADA')
 a.equal((await journal(op)).files,null)
 console.log('E15–17 cifrado, manipulación, rotación, reserva persistente y recuperación OK')

 const replay=fixture(31)
 const alter=fn=>async()=>{const c=await claims();fn(c.data.claims);return c}
 const claims=replay.auth.getClaims
 for(const change of [c=>c.amr[0].timestamp-=301,c=>c.amr[0].method='otp',c=>c.aud='otra',
  c=>c.session_id=uid(32),c=>c.is_anonymous=true,c=>c.iss='https://ajeno.invalid',c=>c.exp=1]){
  replay.auth.getClaims=alter(change)
  await a.rejects(replay.run,/REAUTENTICAR|SESION/)
 }
 replay.auth.getClaims=claims
 await q('update auth.sesiones_ficticias set mfa=true where user_id=$1',[uid(31)])
 await a.rejects(replay.run,/SESION/)
 await q("update auth.sesiones_ficticias set mfa=false,inicio=now()-interval '10 minutes' where user_id=$1",[uid(31)])
 await a.rejects(replay.run,/SESION/)
 a.equal(replay.store.calls,0)
 for(const table of ['fanfic_propuestas','fanfic_revisiones']){
  await q("insert into "+table+"(obra,autor,texto) values($1,$2,'Aporte')",[uid(11),uid(32)])
  await a.rejects(fixture(32).run,/DEPENDENCIAS/)
  await q("update "+table+" set estado='aceptada' where autor=$1",[uid(32)])
 }
 await fixture(32).run()
 for(const table of ['fanfic_propuestas','fanfic_revisiones'])
  a.ok(await one("select from "+table+" where autor is null and texto='Aporte'"))
 await a.rejects(()=>q('delete from auth.users_ficticios where id=$1',[uid(33)]),/Baja no autorizada/)
 for(const [i,mode] of ['signout','revocacion-parcial','sin-recibo','respuesta-perdida'].entries()){
  const z=fixture(i+34),admin=z.auth.admin,del=admin.deleteUser
  await session(z.args.uid)
  if(i===0)admin.signOut=async()=>({error:true})
  if(i===1)admin.signOut=async()=>({error:null})
  if(i===2)admin.deleteUser=async()=>({data:{user:{id:z.args.uid}}})
  if(i===3)admin.deleteUser=async(...args)=>{await del(...args);throw Error(mode)}
  await a.rejects(z.run,/REVOCACION|ESTADO|CONFIRMACION|respuesta-perdida/)
  a.equal(await exists(z.args.uid),i!==3)
  a.equal(await sessions(z.args.uid),i<2?2:0)
  a.equal(await z.restore(),i===3?'CONFIRMADA':'RESTAURADA')
  a.equal(z.store.files.size,i===3?0:2)
 }
 console.log('E18–21 AMR, MFA, sesión, crédito, revocación global, baja tardía y recibo ambiguo OK')

 await q(`alter table profiles add avatar_url text,add banner_url text;
 alter table publicaciones add user_id uuid,add imagen_url text,add rec_portada_url text,add imagenes text[];
 alter table respuestas add user_id uuid,add gif_url text;
 create table recomendaciones(user_id uuid,portada_url text);
 create schema storage;
 grant usage on schema storage to anon,authenticated;
 create table laboratorio.catalogo(datos jsonb);
 insert into laboratorio.catalogo values('[]');
 create view storage.objects as select x.* from laboratorio.catalogo c,
 lateral jsonb_to_recordset(c.datos) x(id uuid,owner uuid,owner_id text,version text,bucket_id text,
 name text,metadata jsonb,user_metadata jsonb);
 revoke all on storage.objects from anon,authenticated,public;
 create function public.eliminar_mi_cuenta() returns void language plpgsql as
 $$begin raise exception 'Ruta obsoleta invocada';end$$;
 revoke all on function public.eliminar_mi_cuenta() from public,authenticated,anon;`)
 for(const role of ['anon','authenticated']){
  await q('set role '+role)
  await a.rejects(()=>q('select public.eliminar_mi_cuenta()'),/permission denied/)
  a.equal((await one("select has_table_privilege(current_user,'storage.objects','delete') b")).b,false)
  await q('reset role')
 }

 // El selector recorre páginas por clave incluso si el último objeto está desplazado.
 const rows=Array.from({length:101},(_,i)=>({
  id:randomUUID(),name:uid(61)+'/'+i+'.jpg',owner_id:uid(61),owner:uid(61),
  bucket_id:'muro',version:randomUUID(),metadata:{mimetype:'image/jpeg',size:1}
 }))
 await q('update laboratorio.catalogo set datos=$1',[JSON.stringify(rows)])
 const read=catalog(q)
 const first=await read.storagePage(uid(61),null),second=await read.storagePage(uid(61),first.at(-1).id)
 a.equal(first.length,100);a.equal(second.length,1)
 const pages=providers({inspect:read,guard:async(u,op,run)=>run({
  drained:true,r2:true,storage:true,references:true,current:async()=>true}),
  origins:new Map(),r2:{list:async()=>({truncated:false,objects:[]})}})
 const enumerate=()=>pages.exclusive(uid(61),async s=>(await s.inventory()).data.objects)
 a.equal((await enumerate()).length,101)
 const badPage=rows.find(x=>x.id===second[0].id)
 badPage.owner_id=null
 await q('update laboratorio.catalogo set datos=$1',[JSON.stringify(rows)])
 await a.rejects(enumerate,/TITULAR/)
 for(const canal of ['storage','r2','referencia']){
  const write=randomUUID()
  await q('insert into laboratorio.en_vuelo values($1,$2,$3)',[write,uid(62),canal])
  const blocked=fixture(62)
  await a.rejects(blocked.run,/EN_CURSO/)
  a.equal(blocked.store.calls,0)
  await q('delete from laboratorio.en_vuelo where id=$1',[write])
 }
 const fence=fixture(63)
 const oldRemove=fence.store.remove.bind(fence.store)
 fence.store.remove=async file=>{
  await a.rejects(()=>q("insert into laboratorio.en_vuelo values(gen_random_uuid(),$1,'r2')",[uid(63)]),/Cuenta reservada/)
  return oldRemove(file)
 }
 await fence.run()
 await a.rejects(()=>session(uid(63)),/Cuenta reservada/)
 const crash=fixture(64)
 crash.store.removeR2=async()=>{throw Error('corte')}
 await a.rejects(crash.run,/corte/)
 const raw=await journal(crash.args.operation)
 a.ok(raw.vence-raw.fecha<=86400000 && raw.vence-raw.fecha>86390000)
 const sweep=()=>crash.args.db.vencidas(q,crash.restore)
 a.equal((await sweep()).restauradas,0)
 await q("update laboratorio.bajas set fecha=now()-interval '16 minutes' where uid=$1",[uid(64)])
 a.equal((await sweep()).restauradas,1)
 a.equal((await journal(crash.args.operation)).files,null)
 a.equal(crash.store.files.size,2)
 const stale=fixture(65)
 stale.store.removeR2=async()=>{throw Error('corte')}
 await a.rejects(stale.run,/corte/)
 const original=await journal(stale.args.operation)
 await q("update laboratorio.bajas set vence=now()-interval '1 minute' where uid=$1",[uid(65)])
 const review=await stale.args.db.vencidas(q,stale.restore)
 a.equal(review.incidencias,1);a.equal(review.vencidas,1)
 a.ok((await journal(stale.args.operation)).files)
 await q('update laboratorio.bajas set vence=$1 where uid=$2',[original.vence,uid(65)])
 await stale.restore()
 console.log('E31–34 paginación, cargas en vuelo, exclusión y reconciliación por antigüedad OK')
 const secret=randomBytes(32)
 const encode=value=>Buffer.from(JSON.stringify(value)).toString('base64url')
 const issue=user=>{
  const jwt=encode({alg:'HS256',typ:'JWT'})+'.'+encode({
   iss:'https://baja.invalid/auth/v1',session_id:user,amr:[{method:'password',timestamp:Math.floor(Date.now()/1000)}],
   aud:'authenticated',role:'authenticated',exp:Math.floor(Date.now()/1000)+300,aal:'aal1',sub:user})
  return jwt+'.'+createHmac('sha256',secret).update(jwt).digest('base64url')
 }
 async function scenario(index,mode){
  const user=uid(index),operation=randomUUID(),token=issue(user),log=[]
  const name=user+'/a.jpg',remote='muro/'+user+'/b.jpg',other='muro/'+uid(90)+'/otro.jpg'
  const content=Buffer.from('privado-'+index)
  const obj=()=>({id:randomUUID(),bucket_id:'avatares',name,owner:user,owner_id:user,
   metadata:{size:content.length,mimetype:'image/jpeg',cacheControl:'3600'},user_metadata:{origen:'archivo'},version:randomUUID()})
  let local=obj()
  const save=async()=>q('update laboratorio.catalogo set datos=$1',[JSON.stringify(local?[local]:[])])
  const attributes={httpMetadata:{contentType:'image/jpeg'},customMetadata:{owner:user}}
  const head=()=>({key:remote,size:content.length,version:randomUUID(),etag:randomUUID(),...attributes})
  let cloud=head(),fault=true,busy=false
  if(mode==='sin-owner')local.owner_id=null
  if(mode==='r2-ajeno')cloud.customMetadata.owner=uid(90)
  if(mode==='compartido')await q('insert into publicaciones(id,user_id,imagenes) values(gen_random_uuid(),$1,$2)',[uid(90),['https://cdn.invalid/'+remote+'?v=1']])
  await save()
  const fetchLocal=async request=>{
   const {pathname,search}=new URL(request.url)
   const method=request.method
   const bad=()=>Response.json({message:'rechazo ficticio'},{status:403})
   if(pathname==='/auth/v1/user' || pathname==='/auth/v1/logout'){
    if(request.headers.get('authorization')!=='Bearer '+token || !await sessions(user))return bad()
    if(pathname.endsWith('/user'))return Response.json({id:user})
    a.equal(method,'POST');a.equal(search,'?scope=global')
    log.push('salida')
    await q('delete from auth.sesiones_ficticias where user_id=$1',[user])
    return new Response(null,{status:204})
   }
   if(pathname==='/auth/v1/admin/users/'+user){
    a.equal(method,'DELETE');a.equal((await request.json()).should_soft_delete,false)
    log.push('auth')
    await q('delete from auth.users_ficticios where id=$1',[user])
    return Response.json({id:user})
   }
   if(pathname==='/storage/v1/object/avatares/'+name && method==='GET' && local)return new Response(content)
   if(pathname==='/storage/v1/object/avatares' && method==='DELETE'){
    a.deepEqual((await request.json()).prefixes,[name])
    log.push('storage')
    if(mode==='storage-error'&&fault)return bad()
    local=null;await save()
    return Response.json([{name}])
   }
   throw Error('Petición inesperada en transporte local')
  }
  const r2={
   async list({cursor}){
    if(!cursor)return {objects:[{key:other}],cursor:'dos',truncated:true}
    a.equal(cursor,'dos')
    if(mode==='cursor')return {objects:[],truncated:true,cursor}
    return {objects:cloud?[cloud]:[],truncated:false}
   },
   async head(k){a.equal(k,remote);return cloud},
   async get(k){a.equal(k,remote);return {...cloud,arrayBuffer:async()=>content}},
   async delete(k){
    log.push('r2');a.equal(k,remote)
    if(mode==='r2-error'&&fault)throw Error('R2')
    cloud=null
    if(mode==='corte'&&fault)throw Error('interrumpido')
   },
   async put(k,bytes,opt){
    a.equal(k,remote);a.equal(cloud,null);a.deepEqual(bytes,content)
    a.equal(opt.onlyIf.etagDoesNotMatch,'*');a.deepEqual(opt.customMetadata,attributes.customMetadata)
    cloud=head();return cloud
   }
  }
  const restoreAsOwner=async(id,x,bytes,opts)=>{
   a.equal(id,user);a.equal(x.name,name);a.equal(opts.upsert,false)
   a.equal(local,null);a.deepEqual(bytes,content)
   local=obj();await save()
   return {data:{path:name}}
  }
  const guard=async(id,op,fn)=>{
   a.equal(id,user);a.equal(op,operation);a.ok(!busy);busy=true
   try{return await fn({drained:mode!=='sin-reserva',storage:true,r2:true,references:true,
    current:async()=>busy && !(fault&&mode==='reserva-perdida'&&log.includes('storage')) && ['reservada','pendiente','autorizada'].includes((await journal(op)).estado)})}
   finally{busy=false}
  }
  const config={fetchLocal,r2,query:q,guard,restoreAsOwner,kid:'test',keys}
  const client=servicio(config)
  const invoke=(data,auth=token)=>client.request(new Request('https://baja.invalid/baja-segura',
   {method:'POST',headers:{authorization:'Bearer '+auth},body:JSON.stringify(data)}))
  const input={operation,expected:user}
  a.equal((await invoke({...input,admin:true})).status,400)
  a.equal((await invoke({...input,operation:'a'.repeat(1100)})).status,413)
  a.equal((await invoke(input,token+'x')).status,409)
  a.equal((await invoke({...input,expected:uid(90)})).status,409)
  a.deepEqual(log,[])
  const res=await invoke(input),body=await res.json()
  a.equal(body.operation,operation);a.equal(res.headers.get('cache-control'),'no-store')
  if(mode==='ok'){
   a.equal(body.status,'deleted');a.equal(await exists(user),false)
   a.deepEqual(log,['storage','r2','salida','auth'])
   a.equal(await servicio(config).reconcile(user,operation),'CONFIRMADA')
   a.equal(local,null);a.equal(cloud,null)
  }else{
   a.equal(res.status,409);a.equal(body.status,'review')
   a.equal(await exists(user),true)
   const changes=['storage-error','r2-error','corte','reserva-perdida'].includes(mode)
   a.deepEqual(log,changes?(['storage-error','reserva-perdida'].includes(mode)?['storage']:['storage','r2']):[])
   if(changes){
    fault=false
    if(mode==='corte'){
     await q("update laboratorio.bajas set fecha=now()-interval '16 minutes' where operation=$1",[operation])
     a.equal((await servicio(config).reconcileDue()).restauradas,1)
    }else a.equal(await servicio(config).reconcile(user,operation),'RESTAURADA')
   }
   a.ok(local&&cloud)
  }
  a.equal((await journal(operation)).files,null)
  console.log('E.2 · SDK, PostgreSQL y R2 ficticio',mode,'OK')
 }
 for(const [i,m] of ['ok','sin-owner','r2-ajeno','compartido','cursor','sin-reserva','storage-error','r2-error','corte','reserva-perdida'].entries())
  await scenario(i+40,m)
 a.equal((await q('select from laboratorio.bajas where files is not null')).rowCount,0)
 a.equal((await q('select from push_local')).rowCount,0)
 console.log('E22–30 y E35 catálogo, rutas antiguas, SDK, pérdida de reserva y reinicio OK')
}
