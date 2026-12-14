// Ejecutar tras --preparar y la creación de un capítulo borrador.
const assert=require('node:assert/strict');
const {Client}=require('pg');
assert(process.env.PGHOST?.startsWith('/') && process.env.PGDATABASE==='etapa3');
const db=new Client();
async function run(){
 await db.connect();
 await db.query("begin;set local role authenticated; set local test.uid='00000000000000000000000000000001'");
 const clave=async()=> (await db.query("select fanfic_clave() k")).rows[0].k;
 const k=await clave();
 const {rows:[c]}=await db.query("select h.id,h.version,c.id cap,c.documento from fanfic_historias h join fanfic_capitulos c on h.id=c.historia_id where c.estado='borrador' limit 1");
 const versiones=async()=> (await db.query("select id from fanfic_versiones where capitulo=$1 order by fecha desc",[c.cap])).rows;
 const guardar=async(n,revision=null)=>{
   const r=await db.query("select fanfic_capitulo($1,$2,$3,$4,$5,$6,true,$7) r",[revision?'restaurar':'guardar',c.id,c.version,c.cap,'Límite '+n,c.documento,revision]);
   c.version=r.rows[0].r.version;
 };
 await guardar(1);
 const antes=await versiones();
 await guardar(2);await guardar(3);
 assert.equal((await versiones()).length,antes.length);
 for(let i=0;i<10;i++)await guardar(i,(await versiones())[0].id);
 assert.equal((await versiones()).length,8);
 await db.query("set local test.uid='00000000000000000000000000000002'");
 await db.query("select fanfic_operar('crear',p_titulo=>'Prueba de aislamiento',p_yuri=>true)");
 assert.notEqual(await clave(),k);
 assert.equal((await versiones()).length,0);
 console.log("OK límite de 8, intervalo mínimo, aislamiento de claves y versiones");
}
run().catch(e=>{console.error(e.message);process.exitCode=1}).finally(async()=>{await db.query('rollback');await db.end();});
