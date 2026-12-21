if(!/^\/tmp\/ff9\.[A-Za-z0-9]{8}$/.test(process.env.PGHOST)||process.env.PGDATABASE!=="etapa45"||process.env.DATABASE_URL||process.env.PGHOSTADDR) throw Error("Sólo clúster descartable de estudio-local.sh");
const {setup,q,id,login,db}=require('./social.cjs');
const assert=require('node:assert/strict'),fs=require('fs'),{Client}=require('pg');
const sql=fs.readFileSync('supabase/migrations/20261219210000_fanfic_estudio.sql','utf8');
const clients=[new Client(),new Client()];
async function run(){
 await setup();await q(fs.readFileSync('supabase/migrations/20261218100000_fanfic_biblioteca.sql','utf8'));
 await q('commit');
 const [a,b]=clients;
 await Promise.all(clients.map(c=>c.connect()));
 await a.query('begin;lock table fanfic_historias in access exclusive mode');
 const start=Date.now();
 await q('begin');
 await assert.rejects(q(sql),{code:'55P03'});
 await q('rollback');await a.query('rollback');
 console.log('Bloqueo ms',Date.now()-start);
 assert.equal((await q("select to_regclass('fanfic_apuntes') x")).rows[0].x,null);
 await q('begin');await q(sql);await q('commit');
 await q('begin');await assert.rejects(q(sql),{code:'42P07'});await q('rollback');
 await q(`create table auth.users(id uuid primary key);
 insert into auth.users select id from profiles;
 alter table profiles add foreign key(id) references auth.users on delete cascade;
 insert into fanfic_apuntes(autor_id,historia_id,capitulo_id,titulo,tipo,contenido)
 values('${id(1)}','${id(11)}','${id(23)}','Idea','nota','conservar');
 insert into fanfic_objetivos(autor_id,historia_id,unidad,meta,valor_inicial,fin)
 values('${id(1)}','${id(11)}','palabras',50,1,current_date+1)`);
 for(const [tabla,col,n] of [['fanfic_capitulos','id',23],['fanfic_historias','id',11],['fanfic_escritores','user_id',1],['profiles','id',1],['auth.users','id',1]]){
  await q('begin');
  try{
   assert.equal((await q('delete from '+tabla+' where '+col+'=$1',[id(n)])).rowCount,1);
   assert(!["fanfic_historias","fanfic_escritores"].includes(tabla));
   const notas=(await q('select capitulo_id,contenido from fanfic_apuntes')).rows;
   assert.deepEqual(notas,n===23?[{capitulo_id:null,contenido:'conservar'}]:[]);
   assert.equal((await q('select * from fanfic_objetivos')).rowCount,n===23?1:0);
   console.log(tabla,'eliminado, apuntes',notas.length);
  }catch(e){console.log(tabla,e.code,e.constraint);assert.equal(e.code,'23503');assert(["fanfic_historias","fanfic_escritores"].includes(tabla))}
  finally{await q('rollback')}
 }
 await q("insert into fanfic_escritores(user_id) values($1)",[id(2)]);
 await q("insert into fanfic_historias(id,autor_id,titulo) values($1,$2,'Carga')",[id(12),id(2)]);
 for(let i=0;i<40;i++){
  const body=require('crypto').randomBytes(165000).toString('base64').replace(/.{24}/g,'$& ');
  await q("insert into fanfic_capitulos(historia_id,titulo,orden,contenido) values($1,'Prueba',$2,$3)",[id(11+i%2),100+i,body]);
 }
 await Promise.all(clients.map(async(c,i)=>{
  await login(i+1,c);
  const t=performance.now();
  const {rows}=await c.query('select fanfic_estudio_estadisticas($1) stats',[id(11+i)]);
  console.log('Autor',i+1,Math.round(performance.now()-t),'ms',Buffer.byteLength(JSON.stringify(rows)),'bytes',JSON.stringify(rows).slice(0,140));
 }));
 console.log((await q("select pg_total_relation_size('fanfic_capitulos') total,pg_indexes_size('fanfic_capitulos') indices")).rows);
}
run().catch(e=>{console.error(e);process.exitCode=1}).finally(()=>Promise.all([db,...clients].map(c=>c.end())));
