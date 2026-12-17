// Copia efímera del fixture local de etapa 4, para poder compartir commits entre conexiones.
const {Client}=require('pg'),assert=require('node:assert/strict');
const source=process.env.PGDATABASE;
assert(/^etapa4\d+$/.test(source)&&process.env.PGHOST?.startsWith('/')&&!process.env.DATABASE_URL);
const database='etapa47'+process.pid;
const root=new Client({database:'postgres'});
process.env.PGDATABASE=database;
const {setup,q,db,login,rpc,id,call}=require('./social.cjs');
const b=new Client();let created=false;
async function test(){
 await root.connect();
 assert((await root.query("select inet_server_addr() is null and current_setting('listen_addresses')='' ok")).rows[0].ok);
 await root.query('create database '+database+' template '+source);created=true;
 await setup();
 // En esta copia, simular la transacción del cliente. El historial se prueba aparte con la CLI.
 await q('rollback to anterior;commit');
 const fs=require('node:fs');
 const up=fs.readFileSync('supabase/migrations/20261216010000_fanfic_social.sql','utf8');
 const down=fs.readFileSync('supabase/tests/social-reversion.sql','utf8');
 const original=async()=> (await q("select pg_get_triggerdef(oid) t,to_regclass('public.fanfic_entregas') e from pg_trigger where tgname='notificaciones_push'")).rows;
 const base=await original();
 await assert.rejects(q('begin;\n'+up+'\nselect 1/0;commit;'),e=>e.code==='22012');
 await q('rollback');assert.deepEqual(await original(),base);
 await q('begin;\n'+up+'\ncommit;');await q(down);assert.deepEqual(await original(),base);
 await q('begin;\n'+up+'\ncommit;');await q('begin');
 console.log('Archivo completo, aborto al final y recuperación OK');
 const h=id(11),c=id(21);
 await q("update fanfic_escritores set habilitado=true;commit;set statement_timeout='4s'");
 await b.connect();await b.query("set statement_timeout='4s'");
 await login(2);await login(2,b);
 async function race(args,errors,second=args){
  await q('begin');
  await rpc(...args);
  const result=call(b,...second).then(()=>null,e=>e);
  let seen=false;
  try{
   const end=Date.now()+1500;
   while(Date.now()<end){
    if((await root.query('select $1=any(pg_blocking_pids($2)) ok',[db.processID,b.processID])).rows[0].ok){seen=true;break}
    await new Promise(resolve=>setTimeout(resolve,10));
   }
  }finally{await q('commit')}
  const error=await result;
  assert(seen);
  if(errors)assert.match(error?.message||'',errors);else assert.equal(error,null);
  console.log('Dos conexiones OK',args[0]);
 }
 await race(['votar',h,c,null,null,1]);
 await race(['reaccionar',h,c,null,'🥹']);
 await race(['historia',h,null,null,null,1]);
 await race(['escritor',h,null,null,null,1]);
 await race(['resenar',h,null,null,'Maravillosa',5],/duplicate/);
 const comment=(await rpc('comentar',h,c,null,'Primero')).id;
 await race(['editar',h,c,comment,'Segundo',null,1],/desactualizado/);
 const summary=await rpc('resumen',h,c);
 assert.equal(summary.votos,1);assert.deepEqual(summary.emojis,{'🥹':1});
 await login(1);
 const review=(await rpc('resenas',h)).items[0];
 await rpc('denunciar',h,null,review.id,'acoso');
 await login(1,b);
 await race(['reaccion_comentario',h,c,comment,'😢']);
 assert.deepEqual((await rpc('comentarios',h,c)).items[0].emojis,{'😢':1});
 await race(['moderar',null,null,(await rpc('pendientes')).items[0].id,null,null,review.version],/disponible/);
 assert.equal((await rpc('resenas',h)).total,0);
 await rpc('denunciar_comentario',h,c,comment,'spam');
 const report=(await rpc('pendientes')).items[0];
 await login(2,b);
 await race(['moderar',null,null,report.id,null,null,report.version],/desactualizado/,
   ['editar',h,c,comment,'Edición tardía',null,report.version]);
 assert.equal((await rpc('comentarios',h,c)).items.length,0);
 console.log('Moderación concurrente con edición OK');
 await q(`reset role;
 update fanfic_historias set programada=now()-interval '1 minute',destino='${id(23)}',version_programada=version;
 select fanfic_despachar();
 insert into fanfic_historias(id,autor_id,titulo,ficha,sinopsis,fandom)
 select '${id(12)}',autor_id,titulo,ficha,sinopsis,fandom from fanfic_historias;
 insert into fanfic_capitulos(historia_id,orden,titulo,contenido) values ('${id(12)}',1,'Tren','Viaje');
 select fanfic_salida_programada(id,null,version,true) from fanfic_historias where id='${id(12)}';
 `);
 const types=(await q("select tipo from notificaciones where left(tipo,10)='ff_social_'")).rows.map(x=>x.tipo);
 for(const evt of ['reaccion_comentario','capitulo','nueva','historia','escritor','comentario','reaccion','voto','resena'])
  assert.equal(types.filter(t=>t==='ff_social_'+evt).length,1,evt);
 assert.equal((await q("select * from push_local where tipo like 'ff%' and tipo<>'ff_programada'")).rowCount,0);
 console.log('Publicaciones, deduplicación y moderación OK');
 await login(1);
 await q("delete from notificaciones where tipo='ff_social_voto'");
 await login(2);await login(2,b);
 await rpc('votar',h,c,null,null,0);
 await race(['votar',h,c,null,null,1]);
 await q('reset role');
 assert.equal((await q("select from notificaciones where tipo='ff_social_voto'")).rowCount,0);
 await q(`insert into fanfic_comentarios(historia_id,capitulo_id,usuario_id,texto)
 select '${h}','${c}','${id(1)}',repeat('Mariposas ',25) from generate_series(1,10000);
 insert into profiles(id) select lpad(i::text,32,'0')::uuid from generate_series(100,50099)i;
 insert into fanfic_votos(capitulo_id,usuario_id) select '${c}',id from profiles where username is null;
 insert into fanfic_reacciones(capitulo_id,usuario_id,reaccion) select '${c}',id,'❤️' from profiles where username is null limit 30000;
 insert into fanfic_resenas(historia_id,usuario_id,texto,estrellas) select '${h}',id,repeat('Historia ',40),4 from profiles where username is null limit 2000;
 insert into fanfic_seguimientos_historias(historia_id,usuario_id) select '${h}',id from profiles where username is null limit 10000;
 analyze`);
 // Distribución sintética: 5000 administradores, otros 5000 seguidores sin autorización.
 await q(`insert into administradores(user_id) select usuario_id from fanfic_seguimientos_historias where usuario_id<>'${id(2)}' limit 5000;
 insert into fanfic_capitulos(id,historia_id,titulo,orden,contenido) values ('${id(24)}','${h}','Final',24,'GL')`);
 const t0=performance.now();
 await q(`update fanfic_capitulos set estado='publicado' where id='${id(24)}'`);
 console.log('Distribución local ms',(performance.now()-t0).toFixed(2));
 const recipients=await q(`select count(*)::int n,count(distinct destinatario_id)::int distintos,
 bool_and(push_enviada and a.user_id is not null) privados from notificaciones left join administradores a on a.user_id=destinatario_id where ff_capitulo='${id(24)}'`);
 assert.deepEqual(recipients.rows[0],{n:5001,distintos:5001,privados:true});
 assert.equal((await q("select from push_local where left(tipo,10)='ff_social_'")).rowCount,0);
 await login(2);
 await q("delete from notificaciones where tipo='ff_social_capitulo'");
 await q(`reset role;update fanfic_capitulos set estado='borrador' where id='${id(24)}';
 update fanfic_capitulos set estado='publicado' where id='${id(24)}'`);
 assert.equal((await q(`select from notificaciones where ff_capitulo='${id(24)}'`)).rowCount,5000);
 console.log('Distribución, privacidad y republicación OK');
 console.log('Bytes con índices', (await q("select sum(pg_total_relation_size(oid)) n from pg_class where relnamespace='public'::regnamespace and relkind='r' and relname ~ '^fanfic_(comentarios|votos|reacciones|resenas|seguimientos|limites|entregas)'")).rows[0].n);
 await login(2);
 for(const [action,chapter] of [['resumen',c],['comentarios',c],['resenas',null]]){
  const times=[];
  for(let i=0;i<10;i++){
   const start=performance.now(),data=await rpc(action,h,chapter);
   times.push(performance.now()-start);
   if(action==='resumen')assert(data.votos>=50000);
   else assert.equal(data.items.length,21);
  }
  console.log(action,'mediana local ms',times.sort((x,y)=>x-y)[5].toFixed(2));
 }
}
test().catch(e=>{console.error(e.message,e.where,e.stack);process.exitCode=1}).finally(async()=>{
 await Promise.all([db.end(),b.end()]);
 if(created)await root.query('drop database '+database);
 await root.end();
});
