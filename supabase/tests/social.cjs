const {Client}=require('pg'),fs=require('fs'),assert=require('node:assert/strict');
const {PGHOST,PGDATABASE,DATABASE_URL}=process.env;
assert(PGHOST?.startsWith('/') && /^etapa4\d+$/.test(PGDATABASE)&&!DATABASE_URL);
const db=new Client(), q=(s,a)=>db.query(s,a), id=i=>String(i).padStart(32,'0');
const file=p=>fs.readFileSync('supabase/migrations/'+fs.readdirSync('supabase/migrations').find(f=>f.endsWith('_fanfic_'+p+'.sql')),'utf8').replace(/^begin;$/m,'').replace(/commit;\s*$/i,'');
async function login(i,client=db){
 await client.query('reset role');
 await client.query("select set_config('test.uid',$1,false)",[i?id(i):'']);
 await client.query('set role '+(i?'authenticated':'anon'));
}
const call=async(client,...args)=>(await client.query('select fanfic_social($1,$2,$3,$4,$5,$6,$7,$8) as r',Array.from({length:8},(_,i)=>args[i]??(i===7?0:null)))).rows[0].r;
const rpc=(...args)=>call(db,...args);
async function reject(fn,re){
 await q('savepoint intento');try{await assert.rejects(fn,re)}finally{await q('rollback to intento')}
}
async function setup(){
 await db.connect();
 assert((await q("select inet_server_addr() is null and current_setting('listen_addresses')='' and pg_get_functiondef('auth.uid()'::regprocedure) like '%test.uid%' ok")).rows[0].ok);
 await q('begin');
 for(const p of ['catalogo','lector'])await q(file(p));
 await q(`
 create table bloqueos(bloqueador_id uuid,bloqueado_id uuid,primary key(bloqueador_id,bloqueado_id));
 alter table notificaciones add push_enviada boolean default false;
 create table push_local(tipo text);
 create function avisar_push() returns trigger language plpgsql as $$begin insert into public.push_local values(new.tipo);return new;end$$;
 create trigger notificaciones_push after insert on notificaciones for each row execute function avisar_push();
 insert into fanfic_escritores(user_id) values ('${id(1)}');
 insert into fanfic_historias(id,autor_id,titulo,visibilidad,publicada_el,ficha,fandom,sinopsis)
 values ('${id(11)}','${id(1)}','La última carta','publicada',now(),'{"derivada":true,"edad":"16+"}','Luna','Dos mujeres en el andén.');
 insert into fanfic_capitulos(id,historia_id,titulo,orden,contenido,estado)
 select lpad(i::text,32,'0')::uuid,'${id(11)}','Andén '||i,i,'Ana miró a Eva.',case when i=23 then 'borrador' else 'publicado' end from generate_series(21,23)i;
 `);
 await q(fs.readFileSync('supabase/tests/social-fixture.sql','utf8'));
 if(require.main===module){await q('savepoint simular');await dbInstall();await q('rollback to simular');}
 await q('savepoint anterior');await q(file('social'));
 await q('savepoint vacio');
}
async function dbInstall(){
 const schema=async()=> (await q(`
 select
 (select jsonb_agg(pg_get_triggerdef(oid) order by tgname) from pg_trigger where not tgisinternal and tgrelid in ('notificaciones'::regclass,'denuncias'::regclass,'fanfic_historias'::regclass,'fanfic_capitulos'::regclass)) triggers,
 (select jsonb_agg(conname||pg_get_constraintdef(oid) order by conname,conrelid) from pg_constraint where conrelid in ('notificaciones'::regclass,'denuncias'::regclass)) checks,
 (select jsonb_agg(p order by policyname) from pg_policies p where schemaname='public') policies,
 (select jsonb_agg(indexdef order by indexname) from pg_indexes where schemaname='public') indexes,
 (select jsonb_agg(pg_get_functiondef(oid) order by oid) from pg_proc where pronamespace='public'::regnamespace and prokind='f') functions,
 (select jsonb_agg(table_name||column_name||udt_name order by table_name,ordinal_position) from information_schema.columns where table_schema='public') columns`)).rows[0];
 const data=async()=> (await q(`select
 (select md5(string_agg((to_jsonb(x)-'ff_historia'-'ff_capitulo'-'ff_objeto')::text,'' order by id)) from notificaciones x) a,
 (select md5(string_agg(to_jsonb(x)::text,'' order by id)) from denuncias x) b`)).rows[0];
 await q(`insert into notificaciones(destinatario_id,actor_id,tipo) select '${id(1)}','${id(2)}','comentario' from generate_series(1,6401);
 insert into denuncias(denunciante_id,tipo,objeto_id,motivo) select '${id(1)}','perfil',gen_random_uuid(),'spam' from generate_series(1,11);`);
 const old=await schema(),rows=await data();
 const up=file('social');
 await reject(()=>q(up+';select 1/0'),/division by zero/);
 assert.deepEqual(await schema(),old);assert.deepEqual(await data(),rows);
 const start=performance.now();await q(up);
 console.log('DDL local ms',(performance.now()-start).toFixed(2));
 assert.deepEqual(await data(),rows);
 await q(fs.readFileSync('supabase/tests/social-reversion.sql','utf8').replace(/^begin;$/m,'').replace(/commit;\s*$/i,''));
 assert.deepEqual(await schema(),old);assert.deepEqual(await data(),rows);
 console.log('Fallo final, definiciones y datos 6401/11 OK');
}
async function test(){
 await setup();
 const h=id(11),c=id(21);
 for(const i of [0,3,2]){
  await login(i);
  await reject(()=>q('select * from fanfic_comentarios'),/permission denied/);
  if(i!==2)await reject(()=>rpc('resumen',h,c),/permission denied|Acceso/);
 }
 assert.equal((await rpc('resumen',h,c)).propia,false);
 await reject(()=>rpc('resumen',h,id(23)),/disponible/);
 await reject(()=>rpc('resumen',id(55),c),/disponible/);
 await reject(()=>rpc('pendientes',null,null,null,null,null,null,-1),/inválida/);
 for(const stmt of [
  "update fanfic_capitulos set moderado=true",
  "update fanfic_capitulos set publicado_el=now()+interval '1 day'",
  "update fanfic_historias set destino='"+c+"'",
  "update fanfic_historias set visibilidad='retirada'",
  "update fanfic_historias set visibilidad='borrador'"
 ]){
  await q('savepoint oculto;reset role;'+stmt);
  await login(2);await reject(()=>rpc('comentar',h,c,null,'Prueba'),/disponible/);
  await q('rollback to oculto');
 }
 console.log('7.1 OK');
 await q('savepoint ficha;reset role;update fanfic_escritores set bloqueado=true');
 await login(1);
 const root=(await rpc('comentar',h,null,null,'Nota del escritor')).id;
 assert.equal((await rpc('comentarios',h)).items[0].es_autor,true);
 await login(2);
 await reject(()=>rpc('eliminar',h,null,root,null,null,1),/desactualizado/);
 await reject(()=>rpc('comentar',h,c,root,'Cruce'),/Hilo/);
 await reject(()=>rpc('reaccion_comentario',h,c,root,'😂'),/inválido/);
 const child=(await rpc('comentar',h,null,root,'Respuesta')).id;
 await reject(()=>rpc('comentar',h,null,child,'Anidada'),/Hilo/);
 assert.equal((await rpc('comentarios',h,null,root)).items[0].es_autor,false);
 for(const valor of ['😂','😂','😢',null,'❤️'])await rpc('reaccion_comentario',h,null,root,valor);
 assert.deepEqual((await rpc('comentarios',h)).items[0].emojis,{'❤️':1});
 await rpc('denunciar_comentario',h,null,root,'spam');
 const report=(await rpc('pendientes')).items[0];
 assert.equal(report.tipo,'fanfic_comentario');
 await rpc('moderar',null,null,report.id,null,null,report.version);
 await reject(()=>rpc('reaccion_comentario',h,null,child,'😮'),/inválido/);
 await q('reset role');
 assert.equal((await q("select from notificaciones where tipo='ff_social_reaccion_comentario' and ff_capitulo is null and push_enviada")).rowCount,1);
 assert.equal((await q('select from push_local')).rowCount,0);
 assert.equal((await q('select from notificaciones where actor_id=destinatario_id')).rowCount,0);
 const insert="insert into fanfic_comentarios(historia_id,capitulo_id,padre_id,usuario_id,texto) values ($1,$2,$3,$4,'Error')";
 await reject(()=>q(insert,[h,c,root,id(2)]),/foreign key/);
 await reject(()=>q(insert,[h,null,child,id(2)]),/foreign key/);
 await q("insert into fanfic_comentarios(historia_id,usuario_id,texto) select $1,$2,i::text from generate_series(1,41)i",[h,id(1)]);
 await login(2);
 const pages=[];
 for(let n=0;n<3;n++)pages.push((await rpc('comentarios',h,null,null,null,null,null,n)).items.slice(0,20));
 assert.deepEqual(pages.map(x=>x.length),[20,20,1]);
 assert.equal(new Set(pages.flat().map(x=>x.id)).size,41);
 await q('rollback to ficha');
 console.log('Ficha, autor sancionado, respuestas, reacciones, denuncias, FK y paginación OK');
 const m=(await rpc('comentar',h,c,null,'Luz')).id;
 assert.equal((await rpc('comentar',h,c,null,'Luz')).id,m);
 await reject(()=>rpc('comentar',h,id(22),m,'X'),/Hilo/);
 await login(1);
 await reject(()=>rpc('editar',h,c,m,'X',null,1),/desactualizado/);
 const resp=(await rpc('comentar',h,c,m,'Gracias')).id;
 await reject(()=>rpc('comentar',h,c,resp,'X'),/Hilo/);
 await login(2);
 await rpc('editar',h,c,m,'Nueva',null,1);
 await reject(()=>rpc('eliminar',h,c,m,null,null,1),/desactualizado/);
 await rpc('eliminar',h,c,m,null,null,2);
 assert.equal((await rpc('comentarios',h,c)).items[0].texto,null);
 assert.equal((await rpc('comentarios',h,c,m)).items[0].texto,'Gracias');
 console.log('7.2 OK');
 for(let i=0;i<2;i++)assert.equal((await rpc('votar',h,c,null,null,1)).votos,1);
 assert.equal((await rpc('votar',h,c,null,null,0)).votos,0);
 await rpc('reaccionar',h,c,null,'❤️');
 assert.deepEqual((await rpc('reaccionar',h,c,null,'😂')).emojis,{'😂':1});
 assert.deepEqual((await rpc('reaccionar',h,c)).emojis,{});
 await reject(()=>rpc('reaccionar',h,c,null,'x'),/constraint/);
 await login(1);await reject(()=>rpc('votar',h,c,null,null,1),/inválida/);await login(2);
 console.log('7.3 OK');
 await reject(()=>rpc('resenar',h,null,null,'X',6),/constraint/);
 let res=(await rpc('resenar',h,null,null,'Linda',5)).mia;
 await reject(()=>rpc('resenar',h,null,null,'X',4),/duplicate/);
 await q('savepoint editar_resena');
 assert.equal((await rpc('resenar',h,null,res.id,'Bien',4,1)).promedio,4);
 assert.equal((await rpc('borrar_resena',h,null,res.id,null,null,2)).total,0);
 await reject(()=>rpc('resenar',h,null,null,'X',4),/Límite/);
 await q('rollback to editar_resena');
 await rpc('borrar_resena',h,null,res.id,null,null,1);
 console.log('7.4 OK');
 for(const tipo of ['historia','escritor']){
  for(const n of [1,1,0,1])assert.equal((await rpc(tipo,h,null,null,null,n))[tipo],!!n);
 }
 await q("reset role;insert into bloqueos values ('"+id(1)+"','"+id(2)+"')");
 await login(2);await reject(()=>rpc('historia',h,null,null,null,1),/disponible/);
 await q('reset role;delete from bloqueos');await login(2);
 await q("savepoint inverso;reset role;insert into bloqueos values ('"+id(2)+"','"+id(1)+"')");
 await login(2);await reject(()=>rpc('comentarios',h,c),/disponible/);
 await q('rollback to inverso');
 console.log('7.5 OK');
 await rpc('denunciar',h,c,resp,'spam');
 await reject(()=>rpc('denunciar',h,c,resp,'spam'),/duplicada/);
 assert.equal((await q('select * from denuncias')).rowCount,0);
 let d=(await rpc('pendientes')).items[0];
 await reject(()=>rpc('moderar',null,null,d.id,null,null,99),/modificado/);
 await rpc('moderar',null,null,d.id,null,null,d.version);
 await reject(()=>rpc('descartar',null,null,d.id),/disponible/);
 assert.equal((await rpc('comentarios',h,c)).items.length,0);
 const general=['me_gusta','comentario','respuesta','repost','seguidor','mencion','me_gusta_respuesta','cita',
  'ff_aprobar','ff_rechazar','ff_corregir','ff_programada','ff_error','ff_retirar','ff_sancionar','ff_revocar'];
 await q('savepoint tradicionales;reset role');
 await q('insert into notificaciones(destinatario_id,actor_id,tipo) select $1,$2,unnest($3::text[])',[id(1),id(2),general]);
 assert.deepEqual((await q('select tipo from push_local')).rows.map(x=>x.tipo).sort(),general.sort());
 await q('rollback to tradicionales');
 console.log('7.6 OK, disparador local conserva los 16 tipos anteriores');
 await q(`reset role;
 update fanfic_capitulos set estado='publicado',publicado_el=now() where id='${id(23)}';
 insert into notificaciones(destinatario_id,actor_id,tipo) values ('${id(1)}','${id(2)}','seguidor');
 `);
 assert.deepEqual((await q('select tipo from push_local')).rows,[{tipo:'seguidor'}]);
 assert.equal((await q("select * from notificaciones where tipo='ff_social_historia'")).rowCount,1);
 assert.equal((await q("select * from notificaciones where actor_id=destinatario_id")).rowCount,0);
 await login(2);
 assert.deepEqual((await q('select tipo from notificaciones order by tipo')).rows.map(x=>x.tipo),['ff_social_capitulo','ff_social_respuesta']);
 await login(3);assert.equal((await q('select * from notificaciones')).rowCount,0);
 console.log('7.7 OK');
 await login(1);
 for(const col of ['push_enviada=false','push_enviada=null',"tipo='seguidor'","ff_objeto=gen_random_uuid()"]){
  await reject(()=>q("update notificaciones set "+col+" where tipo='ff_social_voto'"),/ff7_formato|protegido|not-null/);
 }
 assert.equal((await q("update notificaciones set leida=true where tipo='ff_social_voto'")).rowCount,1);
 assert.equal((await q("update notificaciones set push_enviada=true where tipo='seguidor'")).rowCount,1);
 assert.equal((await q("delete from notificaciones where tipo in ('ff_social_voto','ff_social_historia','ff_social_escritor','ff_social_reaccion','ff_social_resena')")).rowCount,5);
 await login(2);
 await reject(()=>q("delete from fanfic_entregas"),/permission denied/);
 assert.equal((await rpc('votar',h,c,null,null,1)).votos,1);
 await rpc('reaccionar',h,c,null,'🥹');
 for(const k of ['historia','escritor']){
  await rpc(k,h,null,null,null,0);
  await rpc(k,h,null,null,null,1);
 }

 await login(2);await rpc('resenar',h,null,null,'Otra',4);
 await q('reset role');
 assert.equal((await q("select from notificaciones where tipo in ('ff_social_voto','ff_social_historia','ff_social_escritor','ff_social_reaccion','ff_social_resena')")).rowCount,0);
 assert.equal((await q("select from notificaciones where left(tipo,10)='ff_social_' and not push_enviada")).rowCount,0);
 assert.equal((await q("select from push_local where left(tipo,10)='ff_social_'")).rowCount,0);
 assert.equal((await q("select from pg_proc where pronamespace='public'::regnamespace and proname like 'fanfic_social%' and (has_function_privilege('anon',oid,'execute') or (proname<>'fanfic_social' and has_function_privilege('authenticated',oid,'execute')) or not coalesce(proconfig @> array['search_path=\"\"'],false))")).rowCount,0);
 assert.equal((await q(`select from pg_class where relnamespace='public'::regnamespace and relkind='r'
  and relname ~ '^fanfic_(entregas|comentarios|resenas|votos|reacciones|seguimientos|limites)'
  and (not relrowsecurity or has_table_privilege('authenticated',oid,'select,insert,update,delete')
   or has_table_privilege('anon',oid,'select,insert,update,delete'))`)).rowCount,0);
 await q("delete from administradores where user_id='"+id(2)+"'");
 await login(2);
 assert.equal((await q('select * from notificaciones')).rowCount,0);
 await reject(()=>rpc('pendientes'),/Acceso/);
 console.log('C.2 OK: solo lectura del aviso, push protegido, cinco reintentos, permisos y revocación');
 await q('reset role');
 const revert=fs.readFileSync('supabase/tests/social-reversion.sql','utf8').replace(/^begin;$/m,'').replace(/commit;\s*$/i,'');
 await reject(()=>q(revert),/Hay datos/);
 await q('rollback to vacio');
 await q(revert);
 assert.equal((await q("select to_regprocedure('public.fanfic_social_limite(uuid,text,integer)') t")).rows[0].t,null);
 assert.equal((await q("select count(*) n from pg_trigger where tgname='notificaciones_push' and tgqual is null")).rows[0].n,'1');
 console.log('Reversión y rechazo con datos OK');
 await q('reset role;rollback to anterior');
 assert.equal((await q("select to_regclass('public.fanfic_comentarios') t")).rows[0].t,null);
}
if(require.main===module)test().catch(e=>{console.error(e.message,e.where,e.position,e.stack?.split('\n').slice(-3));process.exitCode=1}).finally(async()=>{await q('rollback');await db.end()});
module.exports={setup,db,q,login,rpc,id,call};
