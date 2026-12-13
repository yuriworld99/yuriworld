// node con pg, solo socket local. Cargar fixture y migración en un clúster desechable.
const {Client}=require('pg');
const assert=require('node:assert/strict');
assert(process.env.PGHOST?.startsWith('/'));
const a=new Client(), b=new Client();
const uid=n=>String(n).padStart(32,'0');
const login=(d,n)=>d.query("set role authenticated; set test.uid='"+uid(n)+"'");
const one=async(d,q,args)=>(await d.query(q,args)).rows[0];
const op=async(d,action,id=null,v=null,c=null,body='Texto',confirm=true)=>
  (await one(d,'select fanfic_operar($1,$2,$3,$4,$5,$6,$7,$8) id',
    [action,id,v,c,'GL',body,uid(1),confirm])).id;
const chapter=(id,n)=>one(a,'select * from fanfic_capitulos where historia_id=$1 and orden=$2',[id,n]);
async function race(first,second,error){
  await a.query('begin');
  await first();
  const pending=assert.rejects(second(),error);
  const {blocked}=await one(a,'select $1::int=any(pg_blocking_pids($2)) blocked from pg_sleep(0.1)',[a.processID,b.processID]);
  await a.query('commit');
  await pending;
  assert(blocked);
}
async function test(){
  await Promise.all([a.connect(),b.connect()]);
  await a.query('set role anon');
  await assert.rejects(op(a,'crear'),/permission denied/);
  await assert.rejects(a.query('select * from fanfic_historias'),/permission denied/);
  await login(a,1);
  await login(b,3);
  await assert.rejects(op(b,'crear'),/Acceso/);
  await assert.rejects(op(b,'sancionar'),/Acceso/);
  await assert.rejects(op(a,'crear',null,null,null,'',false),/Yuri/);
  const h=await op(a,'crear');
  await assert.rejects(a.query('update fanfic_escritores set habilitado=true'),/permission denied/);
  await login(b,2);
  assert.equal(await one(b,'select * from fanfic_historias'),undefined);
  await assert.rejects(op(b,'editar',h,1),/elegible/);
  await op(a,'agregar',h,1,null,'  \n');
  const c=(await chapter(h,1)).id;
  assert.equal(await one(b,'select * from fanfic_capitulos'),undefined);
  await assert.rejects(op(a,'publicar',h,2),/elegible/);
  await assert.rejects(op(a,'revision',h,2),/contenido/);
  await login(b,1);
  await race(()=>op(a,'guardar',h,2,c),()=>op(b,'revision',h,2),/Versión/);
  await a.query('select fanfic_enviar_revision($1)',[h]);
  await assert.rejects(op(a,'guardar',h,4,c),/elegible/);
  await login(b,2);
  await race(()=>op(a,'sancionar'),()=>op(b,'aprobar',h,4),/sancionado/);
  await op(b,'revocar');
  await b.query('select fanfic_aprobar_primera_historia($1)',[h]);
  assert.equal((await chapter(h,1)).estado,'publicado');
  const j=await op(a,'crear');
  await op(a,'agregar',j,1);
  await login(b,1);
  await race(()=>op(a,'publicar',j,2),()=>op(b,'publicar',j,2),/Versión/);
  await op(a,'sancionar');
  await op(a,'agregar',j,3);
  await op(a,'agregar',j,4);
  const k=(await chapter(j,2)).id;
  await op(a,'guardar',j,5,k,'Editado');
  await assert.rejects(op(a,'guardar',j,6,c),/inexistente/);
  await assert.rejects(op(a,'publicar_capitulo',j,6,k),/sancionado/);
  await login(b,2);
  assert.equal((await b.query('select * from fanfic_capitulos')).rowCount,2);
  await op(b,'revocar');
  await assert.rejects(op(a,'publicar_capitulo',j,6,(await chapter(j,3)).id),/orden/);
  await login(b,1);
  await race(()=>op(a,'publicar_capitulo',j,6,k),()=>op(b,'guardar',j,6,k),/Versión/);
  assert.equal((await chapter(j,2)).contenido,'Editado');
  await login(b,2);
  await op(b,'retirar',j,7);
  assert.equal((await b.query('select * from fanfic_capitulos')).rowCount,1);
  await assert.rejects(op(a,'agregar',j,8),/elegible/);
  console.log('OK permisos, revisión, publicación, sanción, capítulos, retirada y 4 bloqueos verificados');
}
test().catch(e=>{console.error(e);process.exitCode=1}).finally(()=>Promise.all([a.end(),b.end()]));
