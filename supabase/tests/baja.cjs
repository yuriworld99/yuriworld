// Identidades y archivos de laboratorio. Nunca ejecuta un cliente remoto.
const {setup,q,db,id}=require('./social.cjs')
const {baja,recuperar}=require('../laboratorio/baja.cjs')
const pg=require('../laboratorio/baja-pg.cjs')
const {randomUUID,randomBytes,createSecretKey}=require('node:crypto')
const {vault}=require('../laboratorio/baja-cifrado.cjs')
const keys=new Map([['test',createSecretKey(randomBytes(32))]])
const caja=vault('test',keys),issuer='https://auth.example.invalid/auth/v1'
const a=require('node:assert/strict'),fs=require('fs')
const uid=i=>'00000000-0000-0000-0000-'+String(i).padStart(12,'0')
function fixture(i){
 const user=uid(i),operation=randomUUID(),files=new Map()
 for(const [provider,bucket] of [['storage','avatares'],['r2','portadas']]){
  const name=user+'/'+bucket+'.jpg',bytes=Buffer.from(bucket)
  files.set(name,{provider,bucket,owner:user,shared:false,name,version:1,mime:'image/jpeg',size:bytes.length,bytes})
 }
 const auth={
  getUser:async()=>({data:{user:{id:user}}}),
  getClaims:async()=>({data:{claims:{iss:issuer,session_id:user,aal:'aal1',aud:'authenticated',sub:user,role:'authenticated',exp:Date.now()/1000+600,amr:[{method:'password',timestamp:Date.now()/1000-2}]}}})
 }
 auth.admin={
  async signOut(token,scope){
   a.equal(token,'ficticio');a.equal(scope,'global')
   await q('delete from auth.sesiones_ficticias where user_id=$1',[user])
   return {error:null}
  },
  async deleteUser(u,soft){
   a.equal(u,user);a.equal(soft,false)
   const row=await q('delete from auth.users_ficticios where id=$1 returning id',[u])
   return {data:{user:row.rows[0]},error:null}
  }
 }
 const store={
  calls:0,busy:false,files,
  async exclusive(u,fn){
   a.equal(u,user);a.equal(this.busy,false);this.busy=true
   try{return await fn(this)}finally{this.busy=false}
  },
  async assertExclusive(){a.equal(this.busy,true)},
  async inventory(){return {data:{storageComplete:true,r2Complete:true,objects:[...files.values()]}}},
  async download(x){return {data:files.get(x.name).bytes}},
  async assertVersion(x){
   if(!this.busy || files.get(x.name)?.version!==x.version)throw Error('VERSION')
  },
  storage:{from:bucket=>({remove:async names=>{
   a.equal(names.length,1)
   const file=files.get(names[0])
   a.equal(file.bucket,bucket);a.equal(file.provider,'storage')
   return store.remove({...file})
  }})},
  async removeR2(x){a.equal(x.provider,'r2');return this.remove(x)},
  async remove(x){
   a.ok(this.busy);this.calls++
   if(files.get(x.name)?.version!==x.version)return {error:{code:'version'}}
   files.delete(x.name);return {data:[{name:x.name}]}
  },
  async upload(x,bytes,opts){
   a.equal(opts.upsert,false);a.ok(!files.has(x.name))
   files.set(x.name,{...x,version:x.version+1,shared:false,bytes:Buffer.from(bytes)});return {data:{path:x.name}}
  }
 }
 const args={db:pg,auth,vault:caja,issuer,expected:user,uid:user,operation,token:'ficticio',store}
 return {args,store,auth,run:()=>baja(args),restore:()=>recuperar(args)}
}
async function main(){
 await setup()
 for(const name of ['biblioteca','estudio','colaboraciones']){
  const path='supabase/migrations/'
  await q(fs.readFileSync(path+fs.readdirSync(path).find(x=>x.endsWith('_fanfic_'+name+'.sql')),'utf8'))
 }
 await q(`create table auth.users_ficticios(id uuid primary key);
 insert into profiles(id) select lpad(i::text,32,'0')::uuid from generate_series(4,99)i;
 insert into auth.users_ficticios select id from profiles;
 alter table profiles add foreign key(id) references auth.users_ficticios on delete cascade;
 ${fs.readFileSync('supabase/laboratorio/baja-fixture.sql','utf8')}
 insert into fanfic_equipos(obra,historia) values('${id(11)}','${id(11)}');
 insert into fanfic_escritores(user_id) values('${id(4)}');
 insert into fanfic_historias(autor_id,titulo) values('${id(4)}','Privada');
 insert into fanfic_integrantes values('${id(11)}','${id(5)}','editor',true);
 insert into fanfic_objetivos(autor_id,unidad,meta,valor_inicial,fin) values('${id(6)}','palabras',100,0,current_date+10);
 insert into fanfic_tareas(obra,autor,responsable,texto,vence) values('${id(11)}','${id(1)}','${id(7)}','Pendiente',now());
 insert into fanfic_invitaciones(obra,emisor,destino,rol,clase) values('${id(11)}','${id(1)}','${id(8)}','beta','invitar');
 insert into fanfic_contribuciones(obra,actor,evento) values('${id(11)}','${id(9)}','Crédito autorizado al cierre · editor');
 insert into fanfic_apuntes(autor_id,historia_id,titulo,tipo) values('${id(4)}',(select id from fanfic_historias where autor_id='${id(4)}'),'Privado','nota');
 commit`)
 for(const role of ['anon','authenticated']){
  a.equal((await q("select has_table_privilege($1,'laboratorio.bajas','select,insert,update,delete,truncate') b",[role])).rows[0].b,false)
  await q('set role '+role);await a.rejects(()=>q('select * from laboratorio.bajas'),/permission denied/);await q('reset role')
 }
 const exists=async i=>(await q('select 1 from profiles where id=$1',[uid(i)])).rowCount===1
 for(const i of [1,2,4,5,6,7,8]){
  const f=fixture(i);await a.rejects(f.run,/DEPENDENCIAS/);a.ok(await exists(i));a.equal(f.store.calls,0)
 }
 await q('delete from administradores where user_id=$1',[uid(1)])
 await a.rejects(fixture(1).run,/DEPENDENCIAS/)
 const bad=fixture(3);bad.args.expected=uid(9);await a.rejects(bad.run,/IDENTIDAD/)
 bad.args.expected=uid(3);bad.auth.getClaims=async()=>({error:true});await a.rejects(bad.run,/REAUTENTICAR/)
 a.equal(bad.store.calls,0)
 console.log('E01–03 privilegios, titular, borrador, administración, planificación, membresía, invitación y sesión OK')
 const success=fixture(9)
 a.equal((await success.run()).status,'deleted');a.equal(await exists(9),false);a.equal(success.store.files.size,0)
 a.equal((await q('select * from fanfic_contribuciones where actor is null')).rowCount,1)
 a.equal((await q('select * from fanfic_historias')).rowCount,2)
 a.equal(await success.restore(),'CONFIRMADA')
 await a.rejects(success.run,/SESION/)
 for(const mutation of [x=>x.owner=uid(1),x=>x.shared=true,x=>x.name=uid(11)+'/../x.jpg',x=>x.bucket='ajeno']){
  const f=fixture(11);mutation([...f.store.files.values()][1])
  await a.rejects(f.run,/OBJETO/);a.equal(f.store.calls,0)
 }
 const missing=fixture(11);missing.store.inventory=async()=>({data:{storageComplete:true,objects:[]}})
 await a.rejects(missing.run,/INVENTARIO/)
 const unreadable=fixture(11);unreadable.store.download=async()=>({error:true})
 await a.rejects(unreadable.run,/LECTURA/);a.equal(unreadable.store.calls,0)
 console.log('E04–06 conservación de crédito, confirmación perdida, propietario, rutas y proveedores OK')
 for(const [i,mode] of ['error','partial','timeout','version','silent'].entries()){
  const f=fixture(i+12),s=f.store,normal=s.remove.bind(s)
  s.remove=async x=>{
   if(s.calls===0)return normal(x)
   if(mode==='error')return {error:{message:'Storage'}}
   if(mode==='silent')return {data:[{name:x.name}]}
   if(mode==='version'){s.files.get(x.name).version++;return normal(x)}
   await normal(x)
   if(mode==='timeout')throw Error('interrupción')
   return {data:[]}
  }
  await a.rejects(f.run,/STORAGE|RESTOS|interrupción/)
  a.ok(await exists(i+12));await a.rejects(f.run,/PENDIENTE/)
  if(mode==='timeout'){
   const upload=s.upload;s.upload=async()=>({error:true})
   await a.rejects(f.restore,/RESTAURACION/);s.upload=upload
  }
  a.equal(await f.restore(),'RESTAURADA');a.equal(s.files.size,2)
  for(const x of s.files.values())a.equal(x.bytes.toString(),x.bucket)
 }
 console.log('E07–09 error devuelto, respuesta parcial, pérdida de respuesta, versión, inventario y recuperación OK')
 const conflict=fixture(17)
 conflict.store.remove=async()=>({error:true})
 await a.rejects(conflict.run,/STORAGE/)
 const changed=[...conflict.store.files.values()][0];changed.bytes=Buffer.alloc(changed.size)
 await a.rejects(conflict.restore,/CAMBIO_EXTERNO/)
 changed.bytes=Buffer.from(changed.bucket);await conflict.restore()
 await q(`create table laboratorio.referencia(uid uuid references profiles on delete restrict);
 insert into laboratorio.referencia values('${id(18)}')`)
 const late=fixture(18)
 await a.rejects(late.run,/DEPENDENCIAS/);a.equal(late.store.calls,0)
 await q(`create function laboratorio.fallo() returns trigger language plpgsql as $$
 begin raise exception 'Fallo tardío';end $$;
 create trigger interrupcion before delete on auth.users_ficticios for each row
 when(old.id='${id(20)}') execute function laboratorio.fallo()`)
 const failed=fixture(20);await a.rejects(failed.run,/Fallo tardío/);a.ok(await exists(20))
 a.equal(failed.store.files.size,0)
 await failed.restore();a.equal(failed.store.files.size,2)
 const f=fixture(19)
 let signal,release
 const entered=new Promise(r=>signal=r),resume=new Promise(r=>release=r)
 const download=f.store.download.bind(f.store)
 f.store.download=async x=>{signal();await resume;return download(x)}
 const running=f.run();await entered
 await a.rejects(fixture(19).run,/EN_CURSO/)
 await q("set lock_timeout='250ms'")
 await a.rejects(()=>q('insert into administradores(user_id) values($1)',[uid(19)]),/Cuenta reservada/)
 await a.rejects(()=>q('insert into fanfic_escritores(user_id) values($1)',[uid(19)]),/Cuenta reservada/)
 release();await running;a.equal(await exists(19),false)
 a.equal((await q('select * from laboratorio.bajas where files is not null')).rowCount,0)
 a.equal((await q('select * from push_local')).rowCount,0)
 const sdk=fixture(27)
 sdk.store.storage.from=()=>({remove:async()=>({data:null,error:{message:'Storage rechazó la operación'}})})
 await a.rejects(sdk.run,/STORAGE/)
 a.ok(await exists(27));a.equal(sdk.store.files.size,2);await sdk.restore()
 const changedSession=fixture(28)
 let calls=0
 const valid=changedSession.auth.getUser
 changedSession.auth.getUser=async()=>++calls===3?{error:'expirada'}:valid()
 await a.rejects(changedSession.run,/IDENTIDAD/)
 a.ok(await exists(28));a.equal(changedSession.store.files.size,0)
 await changedSession.restore();a.equal(changedSession.store.files.size,2)
 a.equal((await q('select * from laboratorio.bajas where files is not null')).rowCount,0)
 console.log('E13 error SDK y E14 sesión expirada antes de confirmar OK')
 console.log('E10–12 sin sobrescritura, fallo SQL tardío y concurrencia OK')
 await require('./baja-ui.cjs')(fixture)
 await require('./baja-e2.cjs')({q,uid,fixture,caja,keys})
}
main().then(()=>db.end()).catch(e=>{console.error(e.stack,e.where);process.exit(1)})
