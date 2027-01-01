const {setup,db,q,id,login}=require('./social.cjs'),fs=require('fs'),a=require('assert/strict')
const sql=fs.readFileSync('supabase/migrations/20261224010000_fanfic_colaboraciones.sql','utf8')
const obra=id(11),rpc=async (n,p={},c=db)=>(await c.query('select fanfic_'+n+'($1) r',[{obra,...p}])).rows[0].r
const deny=(n,p,re)=>a.rejects(()=>rpc(n,p),re)
async function verificarSecuencia(){
 const seq='public.fanfic_contribuciones_id_seq'
 a.equal((await q("select pg_get_serial_sequence('public.fanfic_contribuciones','id') s")).rows[0].s,seq)
 const puede=async(role,name,permiso)=>(await q("select has_sequence_privilege($1,$2,$3) ok",[role,name,permiso])).rows[0].ok
 // El control, creado después de instalar, debe seguir recibiendo las concesiones.
 await q('create sequence public.control_secuencia')
 for(const role of ['anon','authenticated','service_role']){
  for(const permiso of ['SELECT','USAGE','UPDATE']){
   a.equal(await puede(role,'public.control_secuencia',permiso),true)
   a.equal(await puede(role,seq,permiso),role==='service_role',role+' '+permiso+' en '+seq)
  }
 }
 for(const role of ['anon','authenticated']){
  await q('set role '+role)
  try{
   for(const expr of ['last_value from '+seq,"nextval('"+seq+"')","setval('"+seq+"',2)"]){
    await a.rejects(()=>q('select '+expr),{code:'42501'})
   }
  }finally{await q('reset role')}
 }
 a.equal((await q('select is_called from '+seq)).rows[0].is_called,false)
 console.log('Secuencia privada OK · seis rechazos reales, service_role y permisos predeterminados intactos')
}
async function run(){
 await setup()
 for(const m of ['biblioteca','estudio'])await q(fs.readFileSync('supabase/migrations/'+fs.readdirSync('supabase/migrations').find(s=>s.endsWith('_fanfic_'+m+'.sql')),'utf8'))
 // Sólo en el clúster efímero validado por setup(). Reproducir los permisos del proyecto.
 await q(`create role service_role nologin;
 alter default privileges in schema public grant select,usage,update on sequences to anon,authenticated,service_role`)
 await q('commit'); await q('begin');await q(sql);await q('rollback')
 await q('begin');await a.rejects(()=>q(sql+'select 1/0;'),/division by zero/);await q('rollback');a.equal((await q("select to_regclass('public.fanfic_equipos') t")).rows[0].t,null)
 await q('begin');await q(sql);await q('commit')
 await q('begin');await a.rejects(()=>q(sql),/already exists/);await q('rollback')
 await verificarSecuencia()
 if(process.env.COPY==='restore'){
  const {tables,rows,seq}=JSON.parse(fs.readFileSync(process.env.FF10_BACKUP,'utf8'))
  a.equal(rows.flat().length,59)
  a.deepEqual(tables,sql.match(/create table public\.\w+/g).map(s=>s.split('.')[1]))
  await q('begin')
  await q('insert into fanfic_perfiles_literarios select * from jsonb_populate_recordset(null::fanfic_perfiles_literarios,$1::jsonb)',[JSON.stringify(rows[0])])
  await a.rejects(()=>q("insert into fanfic_equipos(obra,historia) select k,k from gen_random_uuid() k"),/foreign key/)
  await q('rollback')
  a.equal((await q('select * from fanfic_perfiles_literarios')).rowCount,0)
  await q('begin')
  await q("insert into profiles select lpad(i::text,32,'0')::uuid from generate_series(4,11)i;insert into administradores(user_id) select lpad(i::text,32,'0')::uuid from generate_series(4,11)i")
  await q("insert into fanfic_escritores(user_id,habilitado) values('"+id(4)+"',true);update fanfic_escritores set habilitado=true;insert into fanfic_historias(id,autor_id,titulo,visibilidad) values('"+id(13)+"','"+id(4)+"','Control','publicada')")
  for(const [i,t] of tables.entries()){
   a.ok((await q("select relrowsecurity and not has_table_privilege('authenticated',oid,'select,insert,update,delete,truncate') and not has_table_privilege('anon',oid,'select,insert,update,delete,truncate') ok from pg_class where oid=$1::regclass",[t])).rows[0].ok)
   a.match(t,/^fanfic_[a-z_]+$/)
   await q('insert into '+t+' overriding system value select * from jsonb_populate_recordset(null::'+t+',$1::jsonb)',[JSON.stringify(rows[i])])
   const result=(await q("select coalesce(jsonb_agg(to_jsonb(x) order by to_jsonb(x)::text),'[]') datos from "+t+" x")).rows[0].datos
   a.deepEqual(result,rows[i]);console.log(t,result.length)
  }
  await q("select setval('fanfic_contribuciones_id_seq',$1,true)",[seq])
  await q('commit');await login(1)
  a.equal((await rpc('equipo_consultar')).rol,'propietario')
  await rpc('editorial_comentar',{accion:'crear',cap:id(23),texto:'Después de recuperar'})
  await q('reset role')
  a.ok(Number((await q('select max(id) m from fanfic_contribuciones')).rows[0].m)>Number(seq))
  console.log('Segundo clúster: recuperación, secuencia y operación posterior OK');return
 }
 const team='equipo_gestionar',crear={accion:'crear'}
 for(const i of [0,3,2]){await login(i);await deny(team,crear,/permission denied|Solo/)}
 await login(1);await rpc(team,crear);await deny(team,crear,/existente/)
 await deny(team,{obra:id(12),usuario:id(1)},/Solo/)
 a.equal((await q("select has_function_privilege('ff10_actor()','execute') b")).rows[0].b,false)
 console.log('B1 OK')
 const inv='invitacion_gestionar',offer={accion:'invitar',usuario:id(2),rol:'editor'}
 await deny(inv,{...offer,usuario:id(1)},/inválido/)
 const ask={accion:'solicitar',rol:'beta'}
 await login(2);await deny(inv,ask,/cerradas/);await login(1)
 await rpc(team,{accion:'solicitudes',abierto:true});await login(2)
 await rpc(inv,{id:await rpc(inv,ask),accion:'cancelar'})
 await login(1);const ticket=await rpc(inv,offer);await deny(inv,offer,/unique/)
 await login(2);await rpc(inv,{accion:'rechazar',id:ticket});await login(1)
 const old=await rpc(inv,offer);await q("reset role;update fanfic_invitaciones set vence=now()");await login(2)
 await deny(inv,{accion:'aceptar',id:old},/disponible/)
 await login(1);const accept={accion:'aceptar',id:await rpc(inv,offer)}
 await login(2);await rpc(inv,accept);await deny(inv,accept,/disponible/)
 console.log('B2 OK')
 const cap=id(23),asig='asignacion_gestionar',editor='editorial_capitulo',link={accion:'asignar',cap,usuario:id(2)},read={accion:'leer',cap}
 await deny(editor,read,/disponible/);await deny(asig,link,/permiso/)
 await login(1);await rpc(asig,link);await deny(editor,{...read,cap:id(21)},/disponible/)
 const documento={tipo:'Capítulo',volumen:'',parte:'',inicio:'',fin:'',ops:[{insert:'Luz y Ana\n'}]}
 const save={cap,documento,titulo:'Luz',accion:'guardar',version:1,yuri:true}
 const hist=(await q("select version from fanfic_historias where id=$1",[obra])).rows[0].version
 await login(2);a.equal((await rpc(editor,read)).version,1)
 const saved=await rpc(editor,save);await deny(editor,save,/Versión/)
 await login(1);await a.rejects(()=>q("select fanfic_capitulo('guardar',$1,$2,$3,'Más',$4,true)",[obra,hist,cap,documento]),/desactualizada/)
 await rpc(asig,{...link,accion:'quitar'});await login(2);await deny(editor,read,/disponible/);await login(1);await rpc(asig,link)
 console.log('B3 OK')
 const rev='revision_gestionar',prop='propuesta_gestionar',com='editorial_comentar',task='tarea_gestionar'
 const msg={cap,accion:'crear',texto:'Una escena',version:saved.version}
 const approve={cap,id:await rpc(rev,msg),accion:'aprobar'}
 await deny(rev,approve,/independiente/);await login(2);await rpc(rev,approve)
 const reply=await rpc(com,msg);await rpc(com,{...msg,padre:reply});await rpc(com,{id:reply,accion:'resolver',cap})
 const due={...msg,usuario:id(1),vence:'2030-01-01T10:00:00-03:00'}
 await rpc(task,{id:await rpc(task,due),accion:'completar'})
 const stale=await rpc(prop,msg)
 for(const accion of ['retirar','rechazar','aceptar'])await rpc(prop,{id:await rpc(prop,msg),cap,accion,yuri:true})
 await deny(prop,{id:stale,cap,accion:'aceptar',yuri:true},/desactualizada/)
 a.match((await rpc(editor,read)).contenido,/Una escena/)
 console.log('B4 OK')
 const profile='perfil_literario',panel='equipo_consultar',me={accion:'guardar',revision:0,alias:'Nube <img onerror=alert(1)>'}
 a.equal((await rpc(profile,me)).visible,false)
 await login(1);a.equal(await rpc(profile,{usuario:id(2)}),null)
 await login(2);a.equal((await rpc(profile,{...me,revision:1,visible:true})).total,null)
 a.equal((await rpc(panel)).capitulos.length,1);a.equal((await rpc(panel,{obra:null})).equipos.length,1)
 await login(1);a.equal((await rpc(profile,{usuario:id(2)})).alias,me.alias)
 await q("reset role;insert into bloqueos values('"+id(2)+"','"+id(1)+"')");await login(1)
 a.equal(await rpc(profile,{usuario:id(2)}),null)
 await q('reset role;delete from bloqueos');await login(1)
 console.log('B5 OK')
 const member='integrante_gestionar',transfer='transferencia_gestionar'
 const move={accion:'transferir',usuario:id(2)}
 await deny(transfer,move,/permission denied/)
 // Únicamente en el clúster sin TCP. La migración queda cerrada.
 await q('reset role')
 const rpcGrants=(await q("select proname,prosecdef,has_function_privilege('authenticated',oid,'execute') allowed,has_function_privilege('anon',oid,'execute') exposed from pg_proc where pronamespace='public'::regnamespace and proname=any($1::text[])",[[...sql.matchAll(/create function public\.(fanfic_\w+)\(/g)].map(m=>m[1])])).rows
 a.equal(rpcGrants.length,14)
 for(const f of rpcGrants){a.ok(f.prosecdef&&!f.exposed);a.equal(f.allowed,f.proname!=='fanfic_transferencia_gestionar')}
 await q('grant execute on function fanfic_transferencia_gestionar to authenticated')
 await login(1);await deny(transfer,move,/sesión/)
 await q('reset role;begin')
 await a.rejects(()=>q("delete from profiles where id=$1",[id(1)]),/foreign key/);await q('rollback')
 await q('begin');await login(1)
 await rpc(member,{...move,accion:'rol',rol:'coautor'})
 async function fresh(i){await login(i);await q("select set_config('request.jwt.claims',json_build_object('sub',auth.uid(),'role','authenticated','exp',floor(extract(epoch from now()))+3600,'amr',json_build_array(json_build_object('method','password','timestamp',extract(epoch from now()))))::text,true)")}
 await fresh(1);await q('savepoint dep');await deny(transfer,move,/dependencias/);await q('rollback to dep')
 await q("reset role;insert into fanfic_escritores(user_id) values('"+id(2)+"');update fanfic_escritores set habilitado=true;delete from fanfic_capitulos where estado='borrador'")
 await fresh(1);const tr=await rpc(transfer,move);await fresh(2);await rpc(transfer,{accion:'aceptar',id:tr})
 a.equal((await rpc(panel)).rol,'propietario');await q('rollback')
 console.log('B6 OK')
 await q('reset role')
 const tables=sql.match(/create table public\.\w+/g).map(s=>s.split('.')[1])
 a.equal(tables.length,10)
 for(const t of tables){
  const next=sql.slice(sql.indexOf('create table public.'+t+'(')).split(';').slice(1,3).map(s=>s.trim())
  a.deepEqual(next,['alter table public.'+t+' enable row level security','revoke all on public.'+t+' from public,anon,authenticated'])
  const row=(await q("select relrowsecurity,has_table_privilege('anon',oid,'select,insert,update,delete,truncate') or has_table_privilege('authenticated',oid,'select,insert,update,delete,truncate') exposed from pg_class where relname=$1",[t])).rows[0]
  a.deepEqual(row,{relrowsecurity:true,exposed:false})
 }
 a.equal((await q("select count(*)::int n from pg_proc where pronamespace='public'::regnamespace and left(proname,5)='ff10_' and not has_function_privilege('anon',oid,'execute') and not has_function_privilege('authenticated',oid,'execute')")).rows[0].n,9)
 const methods=[...sql.matchAll(/create function public\.(fanfic_\w+)\(/g)]
 a.equal(methods.length,14)
 for(const [,m] of methods){
  for(const i of [0,3]){await login(i);await deny(m.slice(7),{accion:'lista'},/permission denied|Solo administración/)}
 }
 await q('reset role')
 a.equal((await q("select count(*)::int n from pg_proc where left(proname,5)='ff10_' and has_function_privilege('authenticated',oid,'execute')")).rows[0].n,0)
 await q('begin')
 await q("insert into fanfic_historias(id,autor_id,titulo) values('"+id(12)+"','"+id(1)+"','Segunda');insert into fanfic_capitulos(id,historia_id,titulo,orden) values('"+id(24)+"','"+id(12)+"','Extra',1)")
 await login(1);await q('savepoint foreign_cap');await deny(asig,{...link,cap:id(24)},/foreign key/);await q('rollback to foreign_cap')
 await q("reset role;update fanfic_capitulos set moderado=true where orden=23;savepoint moderado")
 await login(2);await deny(editor,read,/disponible/);await q('rollback')
 for(const rol of ['coautor','editor','beta','corrector','colaborador']){
  await q('begin');await login(1);await rpc(member,{...move,accion:'rol',rol});await rpc(asig,link)
  await login(2);const version=(await rpc(editor,read)).version
  await rpc(com,msg)
  if(rol!=='beta')await rpc(prop,{...msg,version})
  if(rol==='coautor')await rpc(editor,{...save,accion:'crear',cap:null})
  if(['coautor','editor'].includes(rol))await rpc(editor,{...save,version})
  else {await q('savepoint rights');await deny(editor,{...save,version},/Permiso/);await q('rollback to rights')}
  await deny(member,{...move,accion:'rol',rol:'coautor'},/permiso/)
  await q('rollback')
 }
 await q('reset role;begin')
 await login(2);await rpc(member,{accion:'credito',credito:true});a.equal((await rpc(profile)).creditos.length,1)
 await rpc(member,{accion:'salir'});await deny(editor,read,/permiso/);await q('rollback')
 await q('reset role;begin');await login(1);await rpc(member,{accion:'disolver'})
 a.equal((await q('select id from fanfic_historias')).rowCount,1);await q('rollback')
 await q('reset role;begin;savepoint miembro')
 await a.rejects(()=>q('delete from profiles where id=$1',[id(2)]),e=>e.code==='23503')
 await q('rollback to miembro')
 await login(1);await rpc(member,{accion:'disolver'})
 await q("reset role;delete from profiles where id='"+id(2)+"'")
 a.ok((await q('select * from fanfic_contribuciones where actor is null')).rowCount>0);await q('rollback')
 console.log('ACL, cruces, roles, créditos, salida, disolución y bajas OK')
 const {Client}=require('pg'),peer=new Client();await peer.connect()
 await login(2,peer);await login(1)
 const pair=async (x,y,n)=>{const rs=await Promise.allSettled([x,y]);a.equal(rs.filter(r=>r.status==='fulfilled').length,n,JSON.stringify(rs));return rs}
 const v=(await rpc(editor,read)).version
 const first=await pair(rpc(editor,{...save,version:v}),rpc(editor,{...save,version:v},peer),1)
 a.match(first.find(r=>r.reason).reason.message,/desactualizada/)
 const hversion=(await q("select version from fanfic_historias where id=$1",[obra])).rows[0].version
 const staleSave={...save,version:(await rpc(editor,read)).version}
 await q("select fanfic_capitulo('guardar',$1,$2,$3,'Histórico',$4,true)",[obra,hversion,cap,documento])
 await deny(editor,staleSave,/desactualizada/)
 await q("reset role;insert into fanfic_capitulos(id,historia_id,titulo,orden) values('"+id(25)+"','"+obra+"','B',25)")
 await login(1);await rpc(asig,{...link,cap:id(25)})
 await pair(rpc(editor,{...save,version:(await rpc(editor,read)).version}),rpc(editor,{...save,cap:id(25)},peer),2)
 async function blocked(lock,re,k=cap){
  const p={...save,cap:k,version:(await rpc(editor,{...read,cap:k})).version}
  await q('reset role;begin');await lock()
  const result=a.rejects(()=>rpc(editor,p,peer),re)
  let ok=false
  for(let i=0;i<1000;i++)if((await q('select cardinality(pg_blocking_pids($1)) n',[peer.processID])).rows[0].n){ok=true;break}
  await q('commit');await result;a.ok(ok);await login(1)
 }
 await blocked(()=>q("delete from administradores where user_id='"+id(2)+"'"),/administración/)
 await q("reset role;insert into administradores(user_id) values('"+id(2)+"')");await login(1)
 await blocked(async()=>{await login(1);await rpc(member,{accion:'expulsar',usuario:id(2)})},/permiso/)
 const next={id:await rpc(inv,offer),accion:'aceptar'}
 await login(2);await pair(rpc(inv,next),rpc(inv,next,peer),1)
 await login(1);await rpc(asig,link)
 await blocked(async()=>{await login(1);await rpc(asig,{...link,accion:'quitar'})},/disponible/)
 await rpc(asig,link)
 await q("reset role;insert into profiles select lpad(i::text,32,'0')::uuid from generate_series(4,11)i;insert into administradores(user_id) select lpad(i::text,32,'0')::uuid from generate_series(4,11)i")
 const other=id(13)
 await q("insert into fanfic_historias(id,autor_id,titulo,visibilidad) values('"+other+"','"+id(1)+"','Control','publicada');insert into fanfic_capitulos(id,historia_id,titulo,orden,estado,contenido) values('"+id(26)+"','"+other+"','Final',1,'publicado','Final')")
 await login(1);await rpc(team,{...crear,obra:other})
 await q("reset role;insert into fanfic_integrantes select '"+other+"',lpad(i::text,32,'0')::uuid,'coautor',false from generate_series(4,9)i")
 await login(1)
 const offer2=async i=>({obra:other,accion:'aceptar',id:await rpc(inv,{...offer,obra:other,usuario:id(i)})})
 const p10=await offer2(10),p11=await offer2(11)
 await login(10);await login(11,peer)
 const limit=await pair(rpc(inv,p10),rpc(inv,p11,peer),1)
 a.match(limit.find(r=>r.reason).reason.message,/completo/)
 await q("reset role;insert into fanfic_escritores(user_id,habilitado) values('"+id(4)+"',true);update fanfic_escritores set habilitado=true")
 const auth=async(i,c=db)=>{await login(i,c);await c.query("select set_config('request.jwt.claims',json_build_object('sub',auth.uid(),'role','authenticated','exp',floor(extract(epoch from now()))+3600,'amr',json_build_array(json_build_object('method','password','timestamp',extract(epoch from now()))))::text,false)")}
 await auth(1)
 const send={...move,obra:other,usuario:id(4)}
 const take={accion:'aceptar',obra:other,id:await rpc(transfer,send)}
 await q("reset role;update fanfic_invitaciones set vence=now() where clase='transferir'")
 await auth(4);await deny(transfer,take,/disponible/)
 await auth(1);take.id=await rpc(transfer,send)
 await auth(4);await auth(4,peer)
 await pair(rpc(transfer,take),rpc(transfer,take,peer),1)
 a.equal((await rpc(panel,{obra:other})).rol,'propietario')
 await login(1);await login(2,peer)
 await blocked(async()=>{await q("select 1 from fanfic_historias where id=$1 for update",[obra]);await q("delete from fanfic_capitulos where id=$1",[id(25)])},/disponible/,id(25))
 console.log('Límite 8, transferencia en carrera, caducidad y borrado concurrente OK')
 await peer.end()
 await q('reset role;begin')
 await login(1)
 const secondary={...msg,version:(await rpc(editor,read)).version}
 const task2=await rpc(task,{...due,usuario:id(2)})
 await login(2);await rpc(task,{accion:'completar',id:task2})
 await login(1);await rpc(member,{accion:'rol',rol:'beta',usuario:id(2)});await rpc(asig,link)
 await login(2);await q('savepoint beta');await deny(prop,secondary,/permiso/);await q('rollback to beta')
 await deny(transfer,move,/permiso/);await q('rollback')
 await q('reset role;begin')
 await login(1)
 await q("savepoint forbid");await deny(rev,{...secondary,accion:'publicar'},/disponible/);await q('rollback to forbid')
 await login(2);a.equal((await rpc(rev,{cap,accion:'lista'}))[0].estado,'aprobar')
 await q('reset role');a.equal((await q('select count(*)::int n from fanfic_comentarios')).rows[0].n,0)
 a.equal((await q('select count(*)::int n from notificaciones')).rows[0].n,0)
 await q('rollback')
 await q("reset role;begin;insert into profiles select lpad(i::text,32,'0')::uuid from generate_series(101,125)i;insert into fanfic_perfiles_literarios(usuario,alias,bio,generos,especialidades,visible) select lpad(i::text,32,'0')::uuid,'Test'||i,'','{}','{}',true from generate_series(101,125)i")
 await login(1)
 for(const [offset,total] of [[0,20],[20,5]])a.equal((await q("select * from fanfic_escritores_buscar(jsonb_build_object('q','Test','desde',$1::int))",[offset])).rowCount,total)
 await q('rollback')
 await q("reset role;begin;update fanfic_capitulos set moderado=true where estado='publicado'")
 await login(1)
 const hidden=await rpc(profile,{...me,visible:true,estadisticas:true})
 a.equal(hidden.obras,null);a.equal(hidden.total,0)
 await login(2);await rpc(member,{accion:'credito',credito:true})
 a.equal((await rpc(profile)).creditos,null)
 await q("reset role;update fanfic_capitulos set moderado=false,publicado_el=now()+interval '1 day' where estado='publicado'")
 await login(5);a.equal((await rpc(panel,{obra:null})).equipos.length,1)
 await deny(inv,ask,/cerradas/);await q('rollback')
 await q('reset role;begin')
 await login(1)
 await rpc(profile,{...me,visible:true,estadisticas:true})
 await login(2)
 await q("select fanfic_social('escritor',$1,null,null,null,1)",[obra])
 a.equal((await rpc(profile,{usuario:id(1)})).sigo,true)
 await q('rollback')
 await q('reset role;begin')
 await login(1);await rpc(asig,{...link,accion:'quitar'})
 await login(2);await deny(editor,{...read,accion:'versiones'},/disponible/);await q('rollback')
 await q("reset role;begin;insert into fanfic_invitaciones(obra,emisor,destino,clase,rol,estado) select '"+obra+"','"+id(1)+"','"+id(4)+"','invitar','editor','cancelar' from generate_series(1,5000)")
 await login(1);await deny(inv,{...offer,usuario:id(5)},/archivo/);await q('rollback')
 await q("reset role;begin;insert into fanfic_contribuciones(obra,actor,evento) select '"+obra+"','"+id(1)+"','Revisión' from generate_series(1,50000)")
 await login(1);await deny(com,msg,/Archivo completo/);await q('rollback')
 console.log('Históricos 5k/50k, exclusiones del catálogo y seguimiento OK')
 await q("reset role;begin")
 await login(2)
 a.deepEqual(await rpc(editor,{...read,accion:'versiones'}),[])
 a.equal((await q("select * from fanfic_versiones where capitulo=$1",[cap])).rowCount,0)
 for(const t of ['fanfic_apuntes','fanfic_objetivos','fanfic_claves']){
  if((await q("select to_regclass($1) t",[t])).rows[0].t){
   await q('savepoint privado');await a.rejects(()=>q('select * from '+t),/permission denied/);await q('rollback to privado')
  }
 }
 const version=(await rpc(editor,read)).version
 const fix=await rpc(rev,{...msg,version})
 await login(1);await rpc(rev,{cap,id:fix,accion:'corregir'})
 a.equal((await rpc(editor,read)).version,version)
 a.equal((await rpc(com,{cap,accion:'lista'})).length,2)
 a.equal((await rpc(task,{accion:'lista'}))[0].vence.slice(11,16),'13:00')
 const ownTask=await rpc(task,due)
 a.equal((await rpc(panel,{obra:null})).tareas,null);await rpc(task,{...due,usuario:id(2)});await login(2);a.equal((await rpc(panel,{obra:null})).tareas.length,1);await login(1)
 await rpc(member,{accion:'rol',rol:'beta',usuario:id(2)})
 await login(2);await deny(task,{accion:'completar',id:ownTask},/permiso/);await q('rollback')
 await q("reset role;begin")
 await login(1)
 const prof=await rpc(profile,{...me,visible:true,estadisticas:true,alias:'Mora'})
 a.equal(prof.total,1);a.equal(prof.obras.length,1)
 a.equal((await q("select alias from fanfic_escritores_buscar(jsonb_build_object('q','mORa'))")).rows[0].alias,'Mora')
 await q("reset role;insert into fanfic_historias(id,autor_id,titulo) values('"+id(28)+"','"+id(1)+"','Privada')")
 await login(1);a.equal((await rpc(profile)).obras.length,1)
 await rpc(team,{...crear,obra:id(28)})
 await q("reset role;insert into fanfic_integrantes values('"+id(28)+"','"+id(2)+"','coautor',false)")
 await login(2)
 const ficha=(await rpc(panel,{obra:id(28)})).ficha
 await rpc(team,{obra:id(28),accion:'ficha',version:ficha.version,sinopsis:'Yuri'})
 await q('rollback')
 await q('reset role;begin')
 await auth(4);await q("reset role;update fanfic_escritores set bloqueado=true where user_id='"+id(1)+"'")
 await auth(4);await deny(transfer,{...send,usuario:id(1)},/dependencias/);await q('rollback')
 await q("reset role;begin;insert into fanfic_apuntes(autor_id,historia_id,tipo,titulo) values('"+id(4)+"','"+other+"','nota','Privada')")
 await auth(4);await deny(transfer,{...send,usuario:id(1)},/dependencias/);await q('rollback')
 await q('reset role;begin')
 await auth(2);await deny(transfer,move,/permiso/);await q('rollback')
 await q("reset role;begin;insert into fanfic_propuestas(obra,cap,autor,texto,base) select '"+obra+"','"+cap+"','"+id(1)+"','Idea',1 from generate_series(1,29)")
 await login(1);await deny(prop,{...msg,version},/Máximo/);await q('rollback')
 console.log('Versiones, metas, perfil, ficha, privacidad y dependencias OK')
 console.log('Dos conexiones: versiones, edición histórica, permisos en espera y aceptación OK')
 await q('reset role;begin')
 await q("insert into fanfic_comentarios_editoriales(obra,cap,autor,texto) select '"+obra+"','"+cap+"','"+id(1)+"',repeat('x',512) from generate_series(1,9998)")
 await login(1)
 const start=performance.now()
 for(let i=0;i<50;i++)a.equal((await rpc(com,{accion:'lista',cap})).length,20)
 console.log('10k comentarios ms/página',(performance.now()-start)/50,(await q("select pg_total_relation_size('fanfic_comentarios_editoriales') bytes")).rows[0])
 await deny(com,msg,/Archivo completo/);await q('rollback')
 await q('reset role');a.equal((await q('select * from push_local')).rowCount,0)
 // Copia lógica en memoria. Las diez tablas se recargan en orden de FK dentro del clúster aislado.
 await q('reset role')
 // El propietario es 1. El actor 2 cambia de rol en transacciones independientes.
 for(const rol of ['propietario','coautor','editor','beta','corrector','colaborador']){
  await q('reset role;begin')
  const owner=rol==='propietario',writer=['propietario','coautor','editor'].includes(rol),reviewer=owner||rol==='editor'
  const actor=owner?1:2
  await login(1)
  if(!owner){await rpc(member,{...move,accion:'rol',rol});await rpc(asig,link)}
  await login(owner?2:1)
  const base={...msg,version:(await rpc(editor,read)).version}
  const revId=await rpc(rev,base),propId=await rpc(prop,base),comment=await rpc(com,msg)
  const taskId=await rpc(task,{...due,usuario:id(actor)})
  await login(actor)
  async function check(allowed,n,p){
   await q('savepoint permission')
   if(allowed)await rpc(n,p)
   else await deny(n,p,/permiso|independiente|inválid|Acción|inexistente|propietario/i)
   await q('rollback to permission')
  }
  await check(true,editor,read)
  await check(writer,editor,{...read,accion:'versiones'})
  await check(writer,editor,{...save,version:base.version})
  await check(rol==='coautor',editor,{...save,accion:'crear',cap:null})
  await check(writer,rev,base)
  for(const accion of ['aprobar','corregir'])await check(reviewer,rev,{id:revId,cap,accion})
  await check(rol!=='beta',prop,base)
  for(const accion of ['aceptar','rechazar'])await check(writer,prop,{id:propId,cap,accion,yuri:true})
  await check(true,com,{...msg,padre:comment})
  await check(writer,com,{id:comment,cap,accion:'resolver'})
  await check(writer,task,due)
  await check(true,task,{id:taskId,accion:'completar'})
  await check(owner,asig,{...link,accion:'quitar'})
  await check(owner,member,{accion:'expulsar',usuario:id(2)})
  await check(owner,team,{accion:'solicitudes',abierto:false})
  await check(owner,member,{accion:'disolver'})
  await check(!owner,member,{accion:'credito',credito:true})
  await check(!owner,member,{accion:'salir'})
  const fake=await rpc(com,{...msg,autor:id(3),usuario:id(3),rol:'propietario'})
  a.equal((await rpc(com,{cap,accion:'lista'})).find(x=>x.id===fake).autor.replaceAll('-',''),id(actor))
  await q('rollback')
  console.log('Permisos efectivos',rol,'OK')
 }
 await q("reset role;begin;update fanfic_historias set programada=now()+interval '1 day' where id='"+other+"'")
 await auth(4);await deny(transfer,{...send,usuario:id(1)},/dependencias/);await q('rollback')
 await q('reset role;begin');await login(2)
 for(const credito of [true,false]){
  await rpc(member,{accion:'credito',credito})
  a.equal((await rpc(profile)).creditos?.length||0,Number(credito))
 }
 await q('rollback')
 await q('reset role;begin');await login(1)
 await deny(editor,{...save,version,documento:{...documento,ops:[{insert:'Texto',attributes:{link:'javascript:alert(1)'}}]}},/enlace|inválid|formato/i)
 await q('rollback')
 await q("reset role;begin;insert into fanfic_propuestas(obra,cap,autor,texto,estado) select '"+obra+"','"+cap+"','"+id(1)+"',repeat('a',512),'rechazar' from generate_series(1,10000)")
 await login(1);a.equal((await rpc(prop,{accion:'lista',cap})).length,20)
 await deny(prop,{...msg,version},/Archivo completo/);await q('rollback')
 await q('reset role;begin')
 await login(1)
 for(const [vence,utc] of [['2030-03-31T01:30:00+01:00','00:30'],['2030-03-31T03:30:00+02:00','01:30']]){
  const t=await rpc(task,{...due,vence})
  a.equal((await rpc(task,{accion:'lista'})).find(x=>x.id===t).vence.slice(11,16),utc)
 }
 await q('rollback')
 console.log('10k propuestas y transición horaria OK')
 await require("./equipo-d1.cjs")({q,id,login,rpc,deny,auth,obra,cap})
 const snapshot=async t=>(await q("select coalesce(jsonb_agg(to_jsonb(x) order by to_jsonb(x)::text),'[]') datos from "+t+" x")).rows[0].datos
 const rows=[];for(const t of tables)rows.push(await snapshot(t))
 a.equal(rows.flat().length,59)
 if(process.env.FF10_BACKUP)fs.writeFileSync(process.env.FF10_BACKUP,JSON.stringify({tables,rows,seq:(await q('select last_value from fanfic_contribuciones_id_seq')).rows[0].last_value}),{mode:0o600,flag:'wx'})
 await q('begin')
 for(const t of [...tables].reverse())await q('delete from '+t)
 for(const [i,t] of tables.entries()){
  await q('insert into '+t+' overriding system value select * from jsonb_populate_recordset(null::'+t+',$1::jsonb)',[JSON.stringify(rows[i])])
  a.deepEqual(await snapshot(t),rows[i])
 }
 await q('rollback')
 console.log('Recuperación de filas en diez tablas, comparación JSON OK')
 await q('reset role;revoke execute on function fanfic_transferencia_gestionar from authenticated')
 if(process.argv.includes("--ui"))await require("./equipo-ui.cjs")(q)
 // next
}
run().then(()=>db.end()).catch(e=>{console.error(e.message,e.where,e.detail);process.exit(1)})
