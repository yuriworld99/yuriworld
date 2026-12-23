if(!/^\/tmp\/ff9\.[A-Za-z0-9]{8}$/.test(process.env.PGHOST)||process.env.PGDATABASE!=="etapa45"||process.env.DATABASE_URL||process.env.PGHOSTADDR) throw Error("Sólo clúster descartable de estudio-local.sh");
// Sólo en estudio-local.sh. Sin TCP ni usuarios reales.
const {setup,db,q,id,login,rpc}=require('./social.cjs');
const assert=require('node:assert/strict'),fs=require('fs'),{Client}=require('pg');
const sql=fs.readFileSync('supabase/migrations/20261219210000_fanfic_estudio.sql','utf8');
const biblioteca=fs.readFileSync('supabase/migrations/20261218100000_fanfic_biblioteca.sql','utf8');
const h=id(11),c=id(21),b=id(23),otra=id(12),otro=new Client();
const val=async(s,args=[],client=db)=>(await client.query('select (select '+s+') as resultado',args)).rows[0].resultado;
const fn=(client,n,...args)=>val('fanfic_estudio_'+n+'('+args.map((_,i)=>'$'+(i+1)).join(',')+')',args,client);
const call=(...args)=>fn(db,...args);
const A='apuntes',O='objetivos',S='estadisticas',T='actividad',R='resumen',W='obras';
const nota=(titulo='Tema',cap=b)=>[A,h,'crear',null,null,'nota',titulo,'privado',{},cap];
const fecha=new Date(Date.now()+86400000).toISOString().slice(0,10);
const meta=[O,h,'crear',null,null,'palabras',50,fecha];
const fail=(p,re)=>assert.rejects(p,re);
const firma=async()=>{
 const res={};
 for(const {tablename:t} of (await q("select tablename from pg_tables where schemaname='public' order by 1")).rows){
  assert.match(t,/^\w+$/);
  res[t]=await val('md5(string_agg(to_jsonb(x)::text,chr(10) order by to_jsonb(x)::text)) from '+t+' x');
 }
 res.funciones=await val("md5(string_agg(pg_get_functiondef(oid),'' order by oid)) from pg_proc where pronamespace='public'::regnamespace and prokind='f'");
 return res;
};
async function instalar(){
 await setup();await q(biblioteca);await q('commit');
 const antes=await firma();
 for(const parte of [sql.slice(0,sql.indexOf('create table public.fanfic_objetivos')),sql]){
  await q('begin');await q(parte);
  await fail(q('select 1/0'),/division by zero/);await q('rollback');
  assert.deepEqual(await firma(),antes);
 }
 await q('begin');await q(sql);
 assert.equal(await val("current_setting('lock_timeout')"),'3s');
 assert.equal(await val("current_setting('statement_timeout')"),'30s');
 await q('commit');
 await q('begin');await fail(q(sql),/already exists/);await q('rollback');
 // Reversión estricta sin CASCADE sobre tablas de laboratorio vacías.
 await q('begin');
 for(const {f} of (await q("select oid::regprocedure::text f from pg_proc where pronamespace='public'::regnamespace and proname ~ '^fanfic_estudio_(resumen|obras|estadisticas|actividad|apuntes|objetivos)$'")).rows)
   await q('drop function '+f);
 for(const t of ['fanfic_apuntes','fanfic_objetivos']){
  assert.equal(await val('count(*) from '+t),'0');await q('drop table '+t);
 }
 for(const {f} of (await q("select oid::regprocedure::text f from pg_proc where pronamespace='public'::regnamespace and proname = any($1)",[['ff9_control','ff9_autor','ff9_palabras','ff9_totales','ff9_visibles','ff9_pagina']])).rows)
   await q('drop function '+f);
 await q('commit');assert.deepEqual(await firma(),antes);
 await q('begin');await q(sql);await q('commit');
 console.log('E69–72 instalación, fallos, duplicado, reversión y reinstalación OK',Object.keys(antes).length-1);
}
async function permisos(){
 for(const rol of ['anon','authenticated']){
  assert.equal(await val("count(*) from pg_class where oid in ('fanfic_apuntes'::regclass,'fanfic_objetivos'::regclass) and relrowsecurity and not has_table_privilege($1,oid,'select,insert,update,delete,truncate,references,trigger')",[rol]),'2');
  assert.equal(await val("count(*) from pg_proc where pronamespace='public'::regnamespace and proname ~ '^ff9_' and has_function_privilege($1,oid,'execute')",[rol]),'0');
 }
 await q("insert into fanfic_escritores(user_id) values($1);".trim(),[id(2)]);
 await q("insert into fanfic_historias(id,autor_id,titulo) values($1,$2,'Ajena')",[otra,id(2)]);
 await q("insert into fanfic_capitulos(id,historia_id,titulo,orden) values($1,$2,'Otro',1)",[id(24),otra]);
 for(const i of [0,3,1]){
  await login(i);
  for(const t of ['apuntes','objetivos'])await fail(q('select * from fanfic_'+t),/permission denied/);
  if(i!==1)for(const args of [[R],[S],[W],[A,h],[O],[T]]) await fail(call(...args),/permission denied|Acceso/);
 }
 for(const n of [A,S,T,O])await fail(call(n,otra),/Acceso/);
 assert.equal((await call(R)).obras,1);assert.equal((await call(W)).length,1);
 await q('begin');await q('reset role');await q("delete from fanfic_historias where id=$1",[otra]);
 await login(2);assert.deepEqual(await call(W),[]);assert.equal((await call(R)).obras,0);
 assert.equal((await call(S)).palabras,0);await q('rollback');
 assert.deepEqual(await call(W,2),[]);
 await fail(call(W,0),/Página/);await fail(call(W,1,'2026-01-01','2027-01-01'),/Intervalo/);
 await fail(call(...nota('Cruce',id(24))),/foreign key/);
 await fail(call(...nota('x'.repeat(121))),/constraint/);
 await fail(call(A,h,'crear',null,null,'lugar','Café','',{script:'x'}),/constraint/);
 await fail(call(A,h,'crear',null,null,'nota','idea','x'.repeat(16385)),/constraint/);
 await fail(call(O,h,'crear',null,null,'horas',1,fecha),/constraint/);
 await fail(call(O,h,'crear',null,null,'palabras',0,fecha),/constraint/);
 console.log('Permisos, identidad, aislamiento, validaciones, panel y páginas OK');
}
async function contenido(){
 const doc={tipo:'Capítulo',volumen:'',parte:'',inicio:'',fin:'',ops:[{insert:'A',attributes:{bold:true}},{insert:'na\u00a0y\n\tEva  \uFEFFvuelven.\n'}]};
 await q('reset role');
 for(const t of ['', 'a'.repeat(250000), ' a '.repeat(5000),'\t\u00a0Una  dos\n tres\r\n','a\u200bb\u2029c']){
  assert.equal(await val('ff9_palabras($1)',[t]),t.match(/\S+/gu)?.length??0);
 }
 const plano=await val('fanfic_validar_documento($1)',[doc]);
 assert.equal(await val('ff9_palabras($1)',[plano]),doc.ops.map(o=>o.insert).join('').slice(0,-1).match(/\S+/gu).length);
 await q("update fanfic_historias set programada='2027-02-01T00:00:00Z' where id=$1",[h]);
 await login(2);
 const m=await rpc('comentar',h,c,null,'Qué historia');
 const respuesta=await rpc('comentar',h,c,m.id,'Respuesta');
 await rpc('votar',h,id(22),null,null,1);
 await rpc('votar',h,c,null,null,1);await rpc('reaccionar',h,c,null,'❤️');
 await rpc('historia',h,null,null,null,1);await rpc('escritor',h,null,null,null,1);
 await q('reset role');
 await q("insert into fanfic_resenas(historia_id,usuario_id,texto,estrellas) values($1,$2,'Excelente',5)",[h,id(2)]);
 await q("insert into fanfic_versiones(capitulo,titulo,contenido) values($1,'Título','privado')",[b]);
 await login(1);
 assert.equal((await call(W,1,'2027-01-31T23:00Z','2027-02-01T02:00Z')).length,1);
 assert.deepEqual(await call(W,1,'2027-01-31','2027-02-01T00:00Z'),[]);
 const stats=await call(S,h);
 assert.deepEqual(stats,{obras:1,capitulos:3,publicados:2,palabras:12,comentarios:2,resenas:1,promedio:5,votos:2,reacciones:1,seguimientos_obras:1,seguidores_escritor:1});
 assert.deepEqual(await call(S),stats);
 assert.deepEqual((await call(T)).map(x=>x.id),[respuesta.id,m.id]);
 assert(!(await call(T)).some(x=>'usuario_id' in x));
 assert.equal((await call(T,h,'resena'))[0].estrellas,5);
 const v=await call(T,h,'version');assert.equal(v.length,1);assert(!('contenido' in v[0]));
 await q('reset role');await q('insert into bloqueos(bloqueador_id,bloqueado_id) values($1,$2)',[id(1),id(2)]);
 await login(1);assert.equal((await call(S)).votos,0);assert.deepEqual(await call(T),[]);
 await q('reset role');await q('delete from bloqueos where bloqueador_id=$1',[id(1)]);
 await q("update fanfic_comentarios set estado='moderado' where id=$1",[m.id]);
 await q('update fanfic_resenas set moderada=true where historia_id=$1',[h]);
 await login(1);assert.deepEqual(await call(T),[]);assert.equal((await call(S)).promedio,null);
 console.log('Quill, calendario UTC, estadísticas, bloqueos, moderación y versiones OK');
}

const edit=(n,v=1)=>[A,h,'editar',n.id,v,null,'Editado','Conservado',{},null,2];
const orden=(n,v=1)=>[A,h,'ordenar',n.id,v,null,null,null,null,null,4];
const eliminar=(n,v=1)=>[A,h,'eliminar',n.id,v];
const cambiar=(n,v=1)=>[O,h,'editar',n.id,v,null,100,fecha,'archivado'];

// La segunda sesión debe estar bloqueada realmente, no sólo programada por JS.
async function carrera(primera,segunda,esperado){
 await q('begin');
 try{
  const uno=await primera();
  const pendiente=segunda().then(r=>({r}),error=>({error}));
  const limite=Date.now()+3000;
  while(!await val('pg_backend_pid()=any(pg_blocking_pids($1))',[otro.processID])){
   assert(Date.now()<limite,'No se observó el bloqueo');
   await new Promise(r=>setTimeout(r,10));
  }
  await q('commit');
  const dos=await pendiente;
  assert.match(dos.error?.message??'',esperado);
  return uno;
 }catch(e){await q('rollback');throw e}
}
async function concurrencia(){
 await otro.connect();await login(1,otro);
 await otro.query("set statement_timeout='6s'");
 const n=await call(...nota()),o=await call(...nota('Otra')),g=await call(...meta);
 await login(2);
 await fail(call(A,h,'ver',n.id),/Acceso/);
 await fail(call(A,otra,'ver',n.id),/inexistente/);
 await fail(call(O,otra,'eliminar',g.id,1),/inexistente/);
 assert.deepEqual(await call(O),[]);
 await login(1);
 const dos=(...args)=>fn(otro,...args);
 for(let v=1;v<=3;v++){
  const guardado=await carrera(()=>call(...edit(n,v)),()=>dos(...edit(n,v)),/desactualizada/);
  assert.equal(guardado.version,v+1);
 }
 await q('begin');
 assert.equal((await call(...orden(n,4))).version,5);
 assert.equal((await dos(...edit(o))).version,2);
 await q('commit');
 assert.equal((await call(A,h,'ver',n.id)).orden,4);
 await carrera(()=>call(...orden(n,5)),()=>dos(...eliminar(n,5)),/desactualizada/);
 await carrera(()=>call(...eliminar(n,6)),()=>dos(...edit(n,6)),/desactualizada/);
 await carrera(()=>call(...eliminar(o,2)),()=>dos(...eliminar(o,2)),/desactualizada/);
 await carrera(()=>call(...cambiar(g)),()=>dos(...cambiar(g)),/desactualizada/);
 await carrera(()=>call(O,h,'eliminar',g.id,2),()=>dos(...cambiar(g,2)),/desactualizada/);
 assert.deepEqual(await call(O,h),[]);
 for(const [tipo,datos] of [['personaje',{motivacion:'Viajar'}],['lugar',{contexto:'Isla'}],['hito',{fecha:'Año 1'}],['nota',{}]]){
  const a=await call(A,h,'crear',null,null,tipo,'Idea','Texto',datos);
  assert.deepEqual((await call(A,h,'ver',a.id)).datos,datos);
  assert.equal((await call(A,h,'listar',null,null,tipo)).length,1);
  assert.equal(a.capitulo_id,null);
  const modificar=(v,cap)=>call(A,h,'editar',a.id,v,tipo,a.titulo,a.contenido,datos,cap,7);
  const quitar=[A,h,'desvincular',a.id,4];
  const inicial=await modificar(1,b);assert(inicial.capitulo_id);
  const cambiado=await modificar(2,c);
  assert.notEqual(cambiado.capitulo_id,inicial.capitulo_id);
  const previo=await modificar(3,null);
  assert.equal(previo.capitulo_id,cambiado.capitulo_id);
  await fail(modificar(4,id(24)),/foreign key/);
  await login(2);await fail(call(...quitar),/Acceso/);await login(1);
  await fail(call(A,h,'desvincular',a.id,3),/desactualizada/);
  const libre=await carrera(()=>call(...quitar),()=>dos(...quitar),/desactualizada/);
  assert.deepEqual(libre,{...previo,capitulo_id:null,version:5,updated_at:libre.updated_at});
  assert.equal((await modificar(5,c)).capitulo_id,previo.capitulo_id);
  await carrera(()=>call(A,h,'eliminar',a.id,6),()=>dos(A,h,'desvincular',a.id,6),/desactualizada/);
 }
 console.log('D.1 cuatro tipos, vínculo, conservación, cruce y ocho carreras OK');
 console.log('E35–40/E49–53 CRUD, cuenta ajena, 8 bloqueos observados y edición independiente OK');
}
async function borrado(){
 const d=id(13),cap=id(25);
 await q('reset role');
 await q("insert into fanfic_historias(id,autor_id,titulo) values($1,$2,'Descartable')",[d,id(1)]);
 await q("insert into fanfic_capitulos(id,historia_id,titulo,orden,contenido) values($1,$2,'Temporal',1,'Dos palabras')",[cap,d]);
 await q('update fanfic_escritores set habilitado=true,bloqueado=true where user_id=$1',[id(1)]);
 await login(1);
 const borrar=v=>val("fanfic_ficha('eliminar',$1,$2)",[d,v]);
 await fail(val("fanfic_gestion('programar',$1,1,null,$2,now()+interval '1 day')",[d,id(1)]),/restringida/);
 const n=await call(A,d,'crear',null,null,'personaje','Ana','Viaje',{motivacion:'Escribir'},cap);
 await q("reset role");
 await q("insert into fanfic_capitulos(id,historia_id,titulo,orden,contenido) values($1,$2,'Carrera',2,'Ensayo')",[id(26),d]);
 await login(1);
 const ficha=await call(A,d,'crear',null,null,'nota','Capítulo','Texto',{},id(26));
 await carrera(async()=>{await q('reset role');return q('delete from fanfic_capitulos where id=$1',[id(26)])},
  ()=>fn(otro,A,d,'desvincular',ficha.id,1),/desactualizada/);
 await login(1);
 assert.equal((await call(A,d,'ver',ficha.id)).capitulo_id,null);
 await call(A,d,'eliminar',ficha.id,2);
 const g=await call(O,d,...meta.slice(2));
 assert.equal(g.valor_inicial,2);
 await fail(borrar(1),/foreign key/);
 const leer=()=>call(A,d,'ver',n.id);
 assert.deepEqual(await leer(),n);
 await carrera(()=>val("fanfic_capitulo('eliminar',$1,1,$2)",[d,cap]),
   ()=>fn(otro,A,d,'editar',n.id,1,null,'tarde','tarde',{},null,0),/desactualizada/);
 assert.deepEqual(await leer(),{...n,capitulo_id:null,version:2,updated_at:(await leer()).updated_at});
 assert.equal((await call(O,d))[0].cambio_neto_actual,-2);
 await call(A,d,'eliminar',n.id,2);
 await fail(borrar(2),/foreign key/);
 await call(O,d,'eliminar',g.id,1);
 await carrera(()=>borrar(2),()=>fn(otro,A,d,'crear',null,null,'nota','Tardía'),/inválida|denegado/);
 await fail(call(A,d),/Acceso/);
 await q('reset role');
 await q('update fanfic_escritores set bloqueado=false where user_id=$1',[id(1)]);
 await login(1);
 console.log('Sanción, borrado restringido, desvinculación, meta neta negativa y dos carreras por FK OK');
}
async function limites(){
 const segundo=(...args)=>fn(otro,...args);
 await q('reset role');
 await q("insert into fanfic_apuntes(autor_id,historia_id,tipo,titulo) select $1,$2,'nota',i::text from generate_series(1,199)i",[id(1),h]);
 await q("insert into fanfic_objetivos(autor_id,historia_id,unidad,meta,valor_inicial,fin) select $1,$2,'palabras',100,12,$3 from generate_series(1,19)",[id(1),h,fecha]);
 await login(1);
 await carrera(()=>call(...nota()),()=>segundo(...nota()),/Límite/);
 await carrera(()=>call(...meta),()=>segundo(...meta),/Límite/);
 const ids=new Set();
 for(let i=1;i<=10;i++){
  const pagina=await call(A,h,'listar',null,null,null,null,null,null,null,null,i);
  assert.equal(pagina.length,20);for(const x of pagina){assert(!('contenido' in x));ids.add(x.id)}
 }
 assert.equal(ids.size,200);
 assert.equal((await call(O,h)).length,20);
 await q('reset role');
 await q("insert into fanfic_historias(id,autor_id,titulo) select lpad(i::text,32,'0')::uuid,$1,'Obra '||i from generate_series(31,35)i",[id(1)]);
 await q("insert into fanfic_apuntes(autor_id,historia_id,tipo,titulo) select $1,lpad((31+(i-1)/200)::text,32,'0')::uuid,'nota',i::text from generate_series(1,799)i",[id(1)]);
 await q("insert into fanfic_objetivos(autor_id,historia_id,unidad,meta,valor_inicial,fin) select $1,lpad((31+(i-1)/20)::text,32,'0')::uuid,'capitulos',2,0,$2 from generate_series(1,79)i",[id(1),fecha]);
 await login(1);
 const a=[A,id(35),'crear',null,null,'nota','Último'],m=[O,null,...meta.slice(2)];
 await carrera(()=>call(...a),()=>segundo(...a),/Límite/);
 await carrera(()=>call(...m),()=>segundo(...m),/Límite/);
 assert.equal((await call(O))[0].cambio_neto_actual,0);
 console.log('Topes concurrentes por obra 200/20 y por autor 1000/100, paginación sin repetidos OK');
}
async function acumulativo(){
 await q('begin');
 try{
  const scalar=val;
 await login(2);
 const ficha={idioma:'Español',formato:'Serie',estado:'en_curso',edad:'16+',canon:'Fiel',
   fandom:'Luna',otros:'',personajes:'Ana, Eva',parejas:'Ana y Eva',crossover:false,
   au:false,derivada:true,relacion:'Romántica',generos:'Drama',etiquetas:'',avisos:'Duelo'};
 const h=await scalar("fanfic_ficha('crear',null,null,'Mar de abril','Ana y Eva se reencuentran en la costa.',true,$1)",[ficha]);
 await scalar("fanfic_ficha('editar',$1,1,'Mar de mayo','Ana y Eva se reencuentran en la costa.',true,$2)",[h,ficha]);
 const doc={tipo:'Capítulo',volumen:'',parte:'',inicio:'',fin:'',ops:[{insert:'Ana y Eva caminaron hacia el faro.\n'}]};
 const {id:c}=await scalar("fanfic_capitulo('agregar',$1,2,null,'El faro',$2,true)",[h,doc]);
 const gestionar=(a,v)=>scalar('fanfic_gestion($1,$2,$3,null,$4,null,null,null,null)',[a,h,v,id(2)]);
 await scalar("fanfic_capitulo('guardar',$1,3,$2,'El faro',$3,true)",[h,c,{...doc,ops:[{insert:'Eva regresa.\n'}]}]);
 const anterior=(await call(T,h,'version'))[0];
 assert.equal(anterior.capitulo,c);
 await scalar("fanfic_capitulo('restaurar',$1,4,$2,null,null,true,$3)",[h,c,anterior.id]);
 assert.equal((await call(S,h)).palabras,7);
 await gestionar('revision',5);
 await login(1);
 await gestionar('aprobar',6);
 assert((await scalar('fanfic_catalogo($1)',[{modo:'lista'}])).lista.includes(h));
 assert.equal((await scalar('fanfic_lector($1,$2)',[h,c])).total,1);
 const m=await rpc('comentar',h,c,null,'Gran comienzo');
 assert.equal((await rpc('votar',h,c,null,null,1)).votos,1);
 await rpc('reaccionar',h,c,null,'❤️');
 await rpc('historia',h,null,null,null,1);
 await rpc('escritor',h,null,null,null,1);
 await login(2);
 const row=(await rpc('comentarios',h,c)).items[0];
 assert.equal(row.nombre,'luna');
 assert.equal(row.id,m.id);
 await rpc('denunciar_comentario',h,c,m.id,'spam');
 await rpc('moderar',null,null,(await rpc('pendientes')).items[0].id,null,null,row.version);
 assert.equal((await rpc('comentarios',h,c)).items.length,0);
 assert.equal((await q("select from notificaciones where ff_historia=$1 and tipo='ff_social_comentario'",[h])).rowCount,1);
 await login(3);
 assert.equal((await q('select from notificaciones where ff_historia=$1',[h])).rowCount,0);
 await q('savepoint denegado');
 await assert.rejects(rpc('resumen',h,c),/Acceso/);
 await q('rollback to denegado');
 await login(1);
 await scalar("fanfic_biblioteca_gestionar(0,'guardar',$1)",[h]);
 assert.equal((await call(R)).obras,1);
 await q("savepoint otra");await fail(call(S,h),/Acceso/);await q("rollback to otra");
 await login(2);
 assert.equal((await call(S,h)).votos,1);
 assert.equal((await scalar("fanfic_biblioteca_consultar()")).items.length,0);
 console.log('E73–80 flujo acumulativo 1–8 con etapa 9 instalado OK');
 }finally{await q('rollback')}
}
async function rest(){
 const {spawn}=require('node:child_process'),http=require('node:http'),crypto=require('node:crypto');
 await q('reset role');
 // Adaptador exclusivo del fixture de autenticación. El secreto es efímero.
 await q(`create or replace function auth.uid() returns uuid language sql stable as $$
 select coalesce(nullif(current_setting('test.uid',true),'')::uuid,
 (nullif(current_setting('request.jwt.claims',true),'')::jsonb->>'sub')::uuid)
 $$`);
 const secret=crypto.randomBytes(32).toString('hex'),socketPath=process.env.PGHOST+'/api.sock';
 const server=spawn('postgrest',[],{stdio:['ignore','ignore','inherit'],env:{
  PATH:process.env.PATH,PGRST_SERVER_UNIX_SOCKET:socketPath,PGRST_DB_ANON_ROLE:'anon',
  PGRST_DB_URI:'postgres://postgres@/etapa45?host='+encodeURIComponent(process.env.PGHOST),
  PGRST_JWT_SECRET:secret,PGRST_DB_POOL:'2'}});
 const enc=x=>Buffer.from(JSON.stringify(x)).toString('base64url');
 function request(n,who=1,data={},expired=false){
  const header=enc({alg:'HS256',typ:'JWT'})+'.'+enc({role:'authenticated',sub:id(who),exp:Math.floor(Date.now()/1000)+(expired?-3600:600)});
  const jwt=header+'.'+crypto.createHmac('sha256',secret).update(header).digest('base64url');
  return new Promise((resolve,reject)=>{
   const req=http.request({socketPath,path:'/rpc/fanfic_estudio_'+n,method:'POST',
    headers:{'Content-Type':'application/json',...(who?{Authorization:'Bearer '+jwt}:{})}},res=>{
    let body='';res.on('data',d=>body+=d);res.on('end',()=>resolve({status:res.statusCode,body}));
   });
   req.setTimeout(5000,()=>req.destroy(new Error('Tiempo HTTP')));req.on('error',reject);req.end(JSON.stringify(data));
  });
 }
 try{
  let ok=false;
  for(let i=0;i<100 && !ok;i++){
   if(server.exitCode!==null)throw Error('PostgREST detenido');
   if(fs.existsSync(socketPath))ok=(await request(R)).status===200;
   if(!ok)await new Promise(r=>setTimeout(r,50));
  }
  assert(ok);
  for(const n of [A,O,W,R,S,T]){
   const data=n===A?{p_historia:h}:{};
   assert.equal((await request(n,1,data)).status,200);
   assert.equal((await request(n,3,data)).status,403);
   assert([401,403,404].includes((await request(n,0,data)).status));
  }
  assert.equal((await request(R,1,{},true)).status,401);
  assert.equal((await request(A,2,{p_historia:h})).status,403);
  assert.equal((await request(W,1,{p_autor:id(2)})).status,404);
  const data={p_historia:h,p_accion:'crear',p_tipo:'nota',p_titulo:'REST'};
  const response=await request(A,1,data);assert.equal(response.status,200);
  const row=JSON.parse(response.body);
  assert.equal((await request(A,1,{p_historia:h,p_accion:'eliminar',p_id:row.id,p_version:1})).status,200);
  console.log('PostgREST 6 RPC, anónimo, JWT caducado, común, administrador, suplantación y escritura OK');
 }finally{server.kill()}
}

async function carga(){
 await q('reset role');
 for(const n of [2,20,100]){
  await q('begin');
  try{
   // n autores adicionales. 10 obras de 5 capítulos, 20 apuntes y 2 metas por obra.
   await q("insert into profiles(id,username) select lpad(i::text,32,'0')::uuid,'fixture'||i from generate_series(101,100+$1::int)i",[n]);
   await q("insert into fanfic_escritores(user_id) select id from profiles where username like 'fixture%'");
   await q("insert into administradores(user_id) select id from profiles where username='fixture101'");
   await q("insert into fanfic_historias(autor_id,titulo) select id,'Carga '||i from profiles cross join generate_series(1,10)i where username like 'fixture%'");
   await q("insert into fanfic_capitulos(historia_id,orden,titulo,contenido) select id,i,'Cap '||i,repeat('Ana y Eva escriben. ',250) from fanfic_historias cross join generate_series(1,5)i where titulo like 'Carga %'");
   await q("insert into fanfic_apuntes(autor_id,historia_id,titulo,tipo,contenido,orden) select autor_id,id,'Idea '||i,'nota',repeat(md5(id::text),64),i from fanfic_historias cross join generate_series(1,20)i where titulo like 'Carga %'");
   await q("insert into fanfic_objetivos(autor_id,historia_id,unidad,meta,valor_inicial,fin) select autor_id,id,'palabras',i,5000,current_date from fanfic_historias cross join generate_series(1,2)i where titulo like 'Carga %'");
   await q('analyze fanfic_apuntes,fanfic_objetivos,fanfic_historias,fanfic_capitulos');
   const obra=await val('id from fanfic_historias where autor_id=$1 limit 1',[id(101)]);
   const size=await val("jsonb_build_object('total',sum(pg_total_relation_size(oid)),'indices',sum(pg_indexes_size(oid))) from pg_class where oid in ('fanfic_apuntes'::regclass,'fanfic_objetivos'::regclass)");
   const plans=[];
   for(const s of ["select id,titulo from fanfic_apuntes where autor_id=$1 and historia_id=$2 and tipo='nota' order by orden,id limit 20","select id from fanfic_objetivos where autor_id=$1 and historia_id=$2 order by fin,id limit 20","select * from ff9_totales($1,$2)"]){
    const plan=(await q('explain (analyze,buffers,format json) '+s,[id(101),obra])).rows[0]['QUERY PLAN'][0];
    plans.push([plan['Execution Time'],[...JSON.stringify(plan).matchAll(/"Index Name":"([^"]+)"/g)].map(x=>x[1])]);
   }
   await login(101);
   const stats=await call(S);
   assert.equal(stats.palabras,50000);assert.equal(stats.capitulos,50);
   const medianas={};
   for(const args of [[R],[W],[A,obra],[O,obra],[T],[S]]){
    const tiempos=[];
    for(let i=0;i<7;i++){
     const start=performance.now(),data=await call(...args);
     tiempos.push(performance.now()-start);
     assert(JSON.stringify(data).length<30000);
    }
    medianas[args[0]]=+tiempos.sort((a,b)=>a-b)[3].toFixed(2);
   }
   console.log('CARGA',JSON.stringify({n,size,medianas,plans}));
  }finally{await q('rollback')}
 }
}
async function bordes(){
 await login(1);
 await fail(call(O,h,'crear',null,null,'capitulos',1,fecha,'archivado'),/inválida/);
 await fail(call(A,h,'crear',null,null,'hito','x','',{fecha:{mal:true}}),/constraint/);
 await fail(call(A,h,'crear',null,null,'hito','x','',{fecha:'x'.repeat(4096)}),/constraint/);
 await fail(call(O,h,'crear',null,null,'capitulos',1,'2000-01-01'),/constraint/);
 await fail(call(O,h,'crear',null,null,'capitulos',1,'2100-01-01'),/constraint/);
 await fail(call(W,1,'-infinity','infinity'),/Intervalo/);
 await fail(call(T,h,'biblioteca'),/Tipo/);
 const n=await call(A,h,'crear',null,null,'nota','a'.repeat(120),'b'.repeat(16384));
 await fail(call(A,h,'editar',n.id,1,null,'Incompleto'),/inválida/);
 await fail(call(A,h,'ordenar',n.id,1,null,null,null,null,null,-1),/constraint/);
 assert.equal((await call(A,h,'ver',n.id)).contenido.length,16384);
 await call(...eliminar(n));
 await q('reset role');
 assert.equal(await val("count(*) from pg_proc where pronamespace='public'::regnamespace and proname ~ '^fanfic_estudio_(resumen|obras|estadisticas|actividad|apuntes|objetivos)$' and prosecdef and proconfig is not null and has_function_privilege('authenticated',oid,'execute') and not has_function_privilege('anon',oid,'execute')"),'6');
 console.log('Bordes de bytes, tipos, intervalo, edición incompleta, orden y grants OK');
}

async function recuperar(){
 await login(1);
 await q('begin');
 try{
  const n=await call(...nota('Recuperable'));
  const g=await call(...meta);
  await call(...edit(n));await call(...cambiar(g));
  await q('reset role');
  const antes=await firma();
  for(const [tabla,row] of [['fanfic_apuntes',n],['fanfic_objetivos',g]]){
   const copia=await val('to_jsonb(t)::text from '+tabla+' t where id=$1',[row.id]);
   assert.equal((await q('delete from '+tabla+' where id=$1',[row.id])).rowCount,1);
   assert.equal((await q('insert into '+tabla+' select * from jsonb_populate_record(null::'+tabla+',$1::jsonb)',[copia])).rowCount,1);
  }
  assert.deepEqual(await firma(),antes);
  await login(1);assert.equal((await call(A,h,'ver',n.id)).version,2);
  assert.equal((await call(O,h))[0].estado,'archivado');
  console.log('Recuperación lógica de dos registros versionados, huellas idénticas OK');
 }finally{await q('rollback')}
}
async function adicionales(){
 await login(1);await q('begin');
 try{
  await q('reset role');
  await q("update fanfic_historias set error_programa='interno',programada=null where id=$1",[h]);
  await q("insert into fanfic_objetivos(autor_id,unidad,meta,valor_inicial,inicio,fin) values($1,'capitulos',10,1,current_date-4,current_date-2)",[id(1)]);
  await login(1);
  assert.equal((await call(R)).objetivos,0);
  assert.equal((await call(O))[0].cambio_neto_actual,2);
  const [obra]=await call(W);
  assert(obra.error && !JSON.stringify(obra).includes('interno'));
  const n=await call(...nota('Referencia'));
  const x=await call(A,h,'editar',n.id,1,null,'Edición','texto',{},null,0);
  assert.equal(x.capitulo_id,n.capitulo_id);
  await q('reset role');
  await q("update fanfic_escritores set bloqueado=true where user_id=$1",[id(1)]);
  await login(1);
  await call(...orden(n,2));
  await login(2);
  assert.deepEqual(await call(O),[]);
  await q('reset role');await q('delete from administradores where user_id=$1',[id(1)]);
  await login(1);
  await fail(call(R),/Acceso/);
 }finally{await q('rollback')}
 console.log('Metas vencidas, indicador de error, edición, sanción y revocación OK');
}
async function run(){await instalar();await permisos();await acumulativo();await contenido();await rest();await concurrencia();await borrado();await adicionales();await recuperar();await bordes();await limites();await carga()}
run().catch(e=>{console.error(e);process.exitCode=1}).finally(async()=>{await otro.end();await db.end()})
