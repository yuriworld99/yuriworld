// Ejecutar exclusivamente con social-local.sh --biblioteca.
const {setup,db,q,id,login,rpc}=require('./social.cjs');
const {Client}=require('pg'), assert=require('node:assert/strict'),fs=require('fs');
const sql=fs.readFileSync('supabase/migrations/20261218100000_fanfic_biblioteca.sql','utf8');
const tablas=['biblioteca','progreso','colecciones','coleccion_historias','preferencias_lectura'].map(t=>'fanfic_'+t);
const h=id(11),c=id(21),d=id(22),otro=new Client();
const scalar=async(s,a)=>(await q(s,a)).rows[0]?.r;
const call=async(client,n,...args)=>(await client.query('select fanfic_'+n+'('+args.map((_,i)=>'$'+(i+1)).join(',')+') r',args)).rows[0].r;
const ver=(...a)=>call(db,'biblioteca_consultar',...a);
const lista=async(...a)=>(await ver(...a)).items;
const b='biblioteca_gestionar',p='progreso_gestionar',k='coleccion_gestionar';
let v=0;
async function mut(n,...a){
 const r=await call(db,n,v,...a);
 assert.equal(Number(r.version??r),++v);return r.id;
}
const fail=(promise,exp)=>assert.rejects(promise,exp);
const firma=()=>scalar(`select md5(string_agg(x,'|' order by x)) r from (
 select pg_get_functiondef(oid) x from pg_proc where pronamespace='public'::regnamespace and prokind='f'
 union all select pg_get_triggerdef(oid) from pg_trigger where not tgisinternal
 union all select row_to_json(t)::text from pg_policies t where schemaname='public'
 union all select indexdef from pg_indexes where schemaname='public'
 union all select conname||pg_get_constraintdef(oid) from pg_constraint where connamespace='public'::regnamespace
 union all select row_to_json(t)::text from information_schema.table_privileges t where table_schema='public'
 union all select row_to_json(t)::text from information_schema.columns t where table_schema='public'
 ) t`);
async function run(){
 await setup();await q('commit');
 const antes=await firma();
 for(const prueba of [sql.slice(0,sql.indexOf('create table public.fanfic_colecciones')),sql]){
  await q('begin');await q(prueba);
  await fail(q('select 1/0'),/division by zero/);await q('rollback');assert.equal(await firma(),antes);
 }
 await q('begin');await q(sql);
 assert.equal(await scalar("select current_setting('lock_timeout')||current_setting('statement_timeout') r"),'3s30s');
 await q('commit');assert.notEqual(await firma(),antes);
 // Desinstalación solo en el clúster descartable, antes de insertar datos.
 await q('begin');
 for(const nombre of ['fanfic_biblioteca_consultar','fanfic_biblioteca_gestionar','fanfic_progreso_gestionar',
  'fanfic_coleccion_gestionar','ff8_reservar','fanfic_biblioteca_disponible'])await q('drop function public.'+nombre+' restrict');
 await q('drop table '+tablas.join(',')+' restrict');
 assert.equal(await firma(),antes);await q('commit');
 await q('begin');await q(sql);await q('commit');
 console.log('Recuperación tras commit y reinstalación OK');
 await q('begin');await fail(q(sql),/already exists/);await q('rollback');
 console.log('Instalación 1–8, fallos parcial/final, recuperación y duplicado OK');
 for(const t of tablas){
  assert(await scalar('select relrowsecurity r from pg_class where oid=$1::regclass',[t]));
  for(const rol of ['anon','authenticated'])
   assert.equal(await scalar("select has_table_privilege($1,$2,'select,insert,update,delete,truncate,references,trigger') r",[rol,t]),false);
 }
 for(const i of [0,3]){
  await login(i);
  for(const [n,...a] of [['biblioteca_consultar'],[b,0,'guardar',h],[p,0,'vaciar_historial'],[k,0,'crear',null,'X']])
   await fail(call(db,n,...a),{code:'42501'});
 }
 await login(2);
 await fail(q('select ff8_reservar(0)'),{code:'42501'});
 await fail(q('select fanfic_biblioteca_disponible(auth.uid(),null)'),{code:'42501'});
 assert.deepEqual(await lista(),[]);
 await mut(b,'guardar',h,'pausada',true,true);
 await mut(b,'guardar',h);
 assert.equal((await lista('favoritas'))[0].estado,'pausada');
 assert.equal((await lista('tarde')).length,1);
 for(const estado of ['pendiente','en_curso','completada','abandonada','pausada']){
  await mut(b,'guardar',h,estado);
  assert.equal((await lista('biblioteca',0,null,null,'ultima',estado)).length,1);
 }
 await fail(call(db,b,v,'guardar',h,'otro'),{code:'23514'});
 assert.equal((await lista('seguidas')).length,0);
 const rev=(await lista('capitulos',0,h))[0].revision;
 await fail(call(db,p,v,'guardar',h,c,1,null,rev),{code:'22023'});
 await mut(b,'preferencias',null,null,null,null,true,true);
 await mut(p,'visitar',h,c);
 await mut(p,'manual',h,c,10000,true,rev);
 await mut(p,'guardar',h,c,10,null,rev);
 await fail(call(db,p,v,'importar',h,c,100,false,rev),/Ya hay/);
 await fail(call(db,p,v,'guardar',h,c,10001,null,rev),{code:'23514'});
 await fail(call(db,p,v,'guardar',h,c,100,null,'2000-01-01'),{code:'22023'});
 await fail(call(db,p,v,'visitar',h,id(23)),{code:'42501'});
 await fail(call(db,p,v,'visitar',id(12),c),{code:'42501'});
 let item=(await lista())[0];
 assert.equal(item.porcentaje,50);assert.equal(item.pendientes,1);assert.equal(item.estado,'pausada');
 assert.equal((await lista('historial')).length,1);
 await q("begin;reset role;update fanfic_capitulos set updated_at=updated_at+interval '1 minute';set role authenticated");
 assert((await lista('capitulos',0,h))[0].editado);
 await fail(call(db,p,v,'guardar',h,c,50,null,rev),{code:'22023'});await q('rollback');
 await mut(p,'borrar_historial',h,c);
 await fail(call(db,p,v-1,'visitar',h,c),/desactualizada/);
 assert.equal((await lista('historial')).length,0);
 await mut(b,'preferencias',null,null,null,null,false,true);
 await fail(call(db,p,v,'visitar',h,c),{code:'22023'});
 const rev2=(await lista('capitulos',0,h))[1].revision;
 await mut(p,'importar',h,d,2000,false,rev2);
 assert.equal((await lista('continuar'))[0].ultimo,(await lista('capitulos',0,h))[1].id);
 assert.equal((await lista('historial')).length,0);
 await mut(b,'preferencias',null,null,null,null,true,true);
 await mut(p,'visitar',h,c);
 await mut(p,'borrar_progreso',h,c);
 assert.equal((await lista('historial'))[0].posicion,null);
 await mut(p,'vaciar_progreso');
 await fail(call(db,p,v-1,'guardar',h,d,3000,null,rev2),/desactualizada/);
 assert.equal((await lista('continuar')).length,0);
 await mut(p,'vaciar_historial');
 assert.equal((await lista('historial')).length,0);
 console.log('Permisos, estados, filtros, historial, sincronización, importación y borrado OK');
 const x=await mut(k,'crear',null,'Flores'),y=await mut(k,'crear',null,'Olas');
 await fail(call(db,k,v,'crear',null,' flores '),{code:'23505'});
 await mut(k,'editar',x,'Rosas','GL');
 for(let i=0;i<2;i++)await mut(k,'agregar',x,null,null,h);
 assert.equal((await lista('biblioteca',0,null,x)).length,1);
 await login(1);assert.deepEqual(await lista(),[]);assert.deepEqual(await lista('colecciones'),[]);
 await fail(call(db,k,0,'eliminar',x),{code:'P0002'});
 await login(2);
 await otro.connect();await login(2,otro);
 async function carrera(a,z){
  await q('begin');await mut(...a);
  const bloqueada=fail(call(otro,z[0],v-1,...z.slice(1)),/desactualizada/);
  try{
   let espera=false;
   for(let i=0;i<100&&!espera;i++)espera=await scalar('select pg_backend_pid()=any(pg_blocking_pids($1)) r',[otro.processID]);
   assert(espera);
  }finally{await q('commit');await bloqueada}
 }
 const save=[p,'guardar',h,c,42,null,rev];
 await carrera(save,save);
 await carrera([k,'intercambiar',x,null,null,null,y],[k,'intercambiar',y,null,null,null,x]);
 assert.equal((await lista('colecciones'))[0].id,y);
 await carrera([k,'eliminar',y],[k,'agregar',y,null,null,h]);
 await carrera([p,'vaciar_progreso'],save);
 console.log('4 carreras con bloqueo observado y rechazo de versión OK');
 for(const cambio of [
  "insert into bloqueos(bloqueador_id,bloqueado_id) values('"+id(1)+"','"+id(2)+"')",
  "insert into bloqueos(bloqueador_id,bloqueado_id) values('"+id(2)+"','"+id(1)+"')",
  "update fanfic_historias set visibilidad='retirada'",
  "update fanfic_historias set publicada_el=now()+interval '1 day'",
  "update fanfic_capitulos set moderado=true",
  "update fanfic_capitulos set publicado_el=now()+interval '1 day'"]){
  await q('begin;reset role;'+cambio+';set role authenticated');
  assert.deepEqual(await lista(),[]);assert.deepEqual(await lista('capitulos',0,h),[]);
  await call(db,b,v,'retirar',h);
  await fail(call(db,b,v+1,'guardar',h),{code:'42501'});await q('rollback');
 }
 await q('reset role');
 await q("insert into fanfic_seguimientos_historias(historia_id,usuario_id) values($1,$2)",[h,id(2)]);
 await login(2);
 await mut(k,'quitar',x,null,null,h);
 await mut(k,'agregar',x,null,null,h);
 await mut(b,'retirar',h);
 assert.equal((await lista('seguidas')).length,1);assert.equal((await lista('pendientes')).length,1);
 assert.equal(await scalar("select (fanfic_lector($1,$2)->>'total')::int r",[h,c]),2);
 assert(await scalar("select fanfic_catalogo('{}') is not null r"));
 await q('reset role');
 assert.equal(await scalar('select count(*)::int r from fanfic_coleccion_historias'),0);
 console.log('Aislamiento, bloqueos, moderación, retirada, lector, catálogo y seguimiento OK');
 await fail(q("insert into fanfic_progreso(usuario_id,capitulo_id,historia_id,ultima_visita,version) values($1,$2,$3,now(),1)",[id(1),c,id(99)]),{code:'23503'});
 await combinaciones();await carga();await limite();
}
run().catch(e=>{console.error(e,e.where);process.exitCode=1}).finally(()=>Promise.all([db.end(),otro.end()]));

async function carga(){
 // 20 bibliotecas de 500 obras con diez capítulos cada una.
 await q(`
 insert into profiles select lpad(i::text,32,'0')::uuid from generate_series(101,120)i;
 insert into administradores(user_id) select id from profiles where id>='${id(101)}';
 insert into fanfic_historias(id,autor_id,titulo,visibilidad,publicada_el,ficha,etiquetas)
 select lpad(i::text,32,'0')::uuid,'${id(1)}','Luna '||i,'publicada',now(),
 '{"derivada":true,"generos":"Drama,Romance"}',array['Yuri'] from generate_series(1001,1500)i;
 insert into fanfic_capitulos(historia_id,titulo,orden,contenido,estado)
 select id,'Sol',j,'Texto ficticio','publicado' from fanfic_historias,generate_series(1,10)j where id<>'${h}';
 insert into fanfic_preferencias_lectura(usuario_id,version,historial_activo,sincronizacion_activa)
 select id,10000,true,true from profiles where id>='${id(101)}';
 insert into fanfic_biblioteca(usuario_id,historia_id,version,incorporada_el)
 select usuario_id,id,1,now() from fanfic_preferencias_lectura,fanfic_historias where fanfic_preferencias_lectura.version=10000 and id<>'${h}';
 insert into fanfic_progreso(usuario_id,historia_id,capitulo_id,posicion,revision_contenido,marca,version,ultima_visita)
 select usuario_id,c.historia_id,c.id,5000,c.updated_at,row_number() over(partition by usuario_id order by c.id),1,now()
 from fanfic_biblioteca b join fanfic_capitulos c using(historia_id);
 delete from fanfic_colecciones where usuario_id='${id(2)}';
 insert into fanfic_colecciones(usuario_id,nombre,orden,version)
 select usuario_id,'Lista '||i,i,1 from fanfic_preferencias_lectura,generate_series(1,50)i where version=10000;
 insert into fanfic_coleccion_historias select usuario_id,id,historia_id,n from fanfic_colecciones join
 (select usuario_id,historia_id,row_number() over(partition by usuario_id order by historia_id)n from fanfic_biblioteca)b
 using(usuario_id) where n<=20;
 analyze;`);
 for(const [i,t] of tablas.entries()){
  const {rows:[r]}=await q('select count(*)::int filas,pg_total_relation_size($1) bytes,pg_indexes_size($1) indices from '+t,[t]);
  assert.equal(r.filas,[10000,100000,1000,20000,21][i]);console.log(t,r);
 }
 await login(101);
 const all=new Set();
 for(let i=0;i<25;i++){
  const page=await lista('biblioteca',i);assert.equal(page.length,20);
  for(const row of page)all.add(row.id);
 }
 assert.equal(all.size,500);
 assert.deepEqual(await lista('biblioteca',25),[]);
 assert.equal((await lista('biblioteca',0,null,null,'luna',null,'romance','yuri')).length,20);
 v=10000;
 const col=(await lista('colecciones'))[0].id;
 const manual=()=>lista('biblioteca',0,null,col,'',null,null,null,'manual');
 const [a,z]=await manual();
 await mut(k,'ordenar',col,null,null,a.id,z.id);
 assert.equal((await manual())[0].id,z.id);
 await fail(call(db,k,v,'crear',null,'51'),/Máximo/);
 await fail(ver('biblioteca',1,null,null,'',null,null,null,'fecha',10000),/desactualizada/);
 for(const modo of ['biblioteca','historial','continuar','pendientes','colecciones']){
  const tiempos=[];
  for(let i=0;i<11;i++){
   const start=performance.now();assert.equal((await lista(modo)).length,20);
   if(i)tiempos.push(performance.now()-start);
  }
  tiempos.sort((a,b)=>a-b);console.log(modo,'ms n=10 mediana',((tiempos[4]+tiempos[5])/2).toFixed(2),'max',tiempos[9].toFixed(2));
 }
 await q('reset role');
 // Plan del SELECT completo de la vista predeterminada con los parámetros de prueba.
 const select=sql.slice(sql.indexOf('with candidatas'),sql.indexOf('from pagina;')+11)
  .replace('into r from pagina','from pagina')
  .replace(/\bu\b/g,"'"+id(101)+"'::uuid").replaceAll('p_vista',"'biblioteca'").replaceAll('p_orden',"'fecha'")
  .replace(/\bp_\w+\b/g,'null').replace('offset salto','offset 0');
 const plan=(await q('explain(analyze,buffers) '+select)).rows.map(r=>r['QUERY PLAN']).join('\n');
 console.log(plan);
 for(const s of ['select * from fanfic_biblioteca where usuario_id=$1 order by incorporada_el desc,historia_id limit 20',
 'select capitulo_id from fanfic_progreso where usuario_id=$1 and ultima_visita is not null order by ultima_visita desc,capitulo_id limit 20',
 'select historia_id from fanfic_coleccion_historias where usuario_id=$1 and coleccion_id=$2 order by orden limit 20']){
  console.log((await q('explain(analyze,buffers) '+s,s.includes('$2')?[id(101),col]:[id(101)])).rows.map(r=>r['QUERY PLAN']).join('\n'));
 }
}
// B17: producto de los filtros de la interfaz, con un oráculo independiente.
async function combinaciones(){
 await q('begin');
 try{
  const estados=['pendiente','en_curso','completada','pausada','abandonada'];
  const obras=Array.from({length:18},(_,i)=>({
   i,id:'00000000-0000-0000-0000-000000000'+(300+i),estado:estados[i%5],
   titulo:(i%3?'Luna ':'Sol ')+(99-i),fecha:i,lectura:(i*7)%19,
   actualizacion:(i*5)%19,manual:18-i,co:i!==0,fav:i%2===0,tarde:i%3===0,
   romance:i%4!==0,yuri:i%5!==0,seguida:i%3!==1,completa:i%4===2
  }));
  const u=id(1),col=id(998);
  await q("insert into fanfic_colecciones(usuario_id,id,nombre,orden,version) values($1,$2,'B17',1,1)",[u,col]);
  for(const x of obras){
   await q(`insert into fanfic_historias(id,autor_id,titulo,visibilidad,ficha,etiquetas,updated_at)
    values($1,$2,$3,'publicada',jsonb_build_object('derivada',true,'generos',$4::text),array[$5::text],to_timestamp($6))`,
    [x.id,u,x.titulo,x.romance?'Drama, Romance':'Drama',x.yuri?'Yuri':'GL',x.actualizacion]);
   const cap=await scalar("insert into fanfic_capitulos(historia_id,titulo,orden,contenido,estado,publicado_el) values($1,'Capítulo',1,'Prueba','publicado',to_timestamp(0)) returning id r",[x.id]);
   await q('insert into fanfic_biblioteca(usuario_id,historia_id,estado,favorita,leer_mas_tarde,incorporada_el,version) values($1,$2,$3,$4,$5,to_timestamp($6),1)',[u,x.id,x.estado,x.fav,x.tarde,x.i]);
   if(x.co)await q('insert into fanfic_coleccion_historias values($1,$2,$3,$4)',[u,col,x.id,x.manual]);
   if(x.seguida)await q('insert into fanfic_seguimientos_historias(usuario_id,historia_id) values($1,$2)',[u,x.id]);
   await q('insert into fanfic_progreso(usuario_id,historia_id,capitulo_id,posicion,completado,revision_contenido,marca,version) values($1,$2,$3,30,$4,now(),$5,1)',[u,x.id,cap,x.completa,x.lectura+1]);
  }
  await login(1);
  let n=0;
  const vistas={biblioteca:()=>true,continuar:()=>true,favoritas:x=>x.fav,tarde:x=>x.tarde,seguidas:x=>x.seguida,pendientes:x=>!x.completa};
  for(const [vista,visible] of Object.entries(vistas))
   for(const coleccion of vista==='biblioteca'?[null,col]:[null])
   for(const orden of ['fecha','lectura','titulo','actualizacion',...(coleccion?['manual']:[])])
   for(const estado of [null,...estados])
   for(const buscar of ['','lUnA'])
   for(const genero of [null,'Romance'])
   for(const tag of [null,'Yuri']){
    const quiero=obras.filter(x=>visible(x)&&(!coleccion||x.co)&&(!estado||estado===x.estado)&&
      (!buscar||x.titulo.startsWith('Luna'))&&(!genero||x.romance)&&(!tag||x.yuri))
      .sort((a,b)=>orden==='titulo'?a.titulo.localeCompare(b.titulo):orden==='manual'?a.manual-b.manual:b[orden]-a[orden]);
    const args=[vista,0,null,coleccion,buscar,estado,genero,tag,orden];
    assert.deepEqual((await lista(...args)).map(x=>x.id),quiero.map(x=>x.id),JSON.stringify(args));n++;
   }
  assert.equal(n,1392);console.log('B17 OK',n);
 }finally{await q('rollback')}
}

// B25: dos sesiones compiten por el último lugar con versiones iguales.
async function limite(){
 const u=id(101);
 await q(`insert into fanfic_historias(id,autor_id,titulo,visibilidad,ficha)
 values('${id(1501)}','${id(1)}','Extra','publicada','{"derivada":true}');
 insert into fanfic_capitulos(historia_id,titulo,orden,contenido,estado) values('${id(1501)}','Fin',1,'Fin','publicado');
 insert into fanfic_biblioteca(usuario_id,historia_id,version) values('${u}','${id(1501)}',1);`);
 // Usar una de las 50 colecciones sin exceder el límite por lector.
 const key=await scalar('select id r from fanfic_colecciones where usuario_id=$1 order by orden limit 1',[u]);
 await q(`insert into fanfic_coleccion_historias select usuario_id,$2,historia_id,row_number() over(order by historia_id)+100
 from fanfic_biblioteca where usuario_id=$1 and historia_id not in (select historia_id from fanfic_coleccion_historias where usuario_id=$1 and coleccion_id=$2)
 order by historia_id limit 479`,[u,key]);
 const count=()=>scalar('select count(*)::int r from fanfic_coleccion_historias where usuario_id=$1 and coleccion_id=$2',[u,key]);
 assert.equal(await count(),499);
 const [uno,dos]=(await q('select historia_id from fanfic_biblioteca where usuario_id=$1 except select historia_id from fanfic_coleccion_historias where usuario_id=$1 and coleccion_id=$2',[u,key])).rows.map(x=>x.historia_id);
 await login(101);await login(101,otro);
 const add=(cliente,version,obra)=>call(cliente,k,version,'agregar',key,null,null,obra);
 const version=(await ver()).version;
 await q('begin');
 try{
  await add(db,version,uno);
  const otra=fail(add(otro,version,dos),/desactualizada/);
  let espera=false;
  for(let i=0;i<100&&!espera;i++)espera=await scalar('select pg_backend_pid()=any(pg_blocking_pids($1)) r',[otro.processID]);
  assert(espera);await q('commit');await otra;
 }catch(e){await q('rollback');throw e}
 await fail(add(otro,version+1,dos),/Máximo de historias/);
 assert.equal((await ver()).version,version+1);
 await add(db,version+1,uno);
 await q('reset role');assert.equal(await count(),500);
 console.log('B25 OK 499 → 500, simultánea obsoleta, 501 rechazada, duplicado inocuo');
}
