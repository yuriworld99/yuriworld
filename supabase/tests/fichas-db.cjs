// Solo base aislada con las tres identidades ficticias de fanfic_fixture.sql.
const {Client}=require('pg');
const assert=require('node:assert/strict');
assert(process.env.PGHOST?.startsWith('/') && process.env.PGDATABASE==='etapa2');
const a=new Client(), b=new Client();
const uid=n=>String(n).padStart(32,'0');
const login=(c,n)=>c.query("set role authenticated; set statement_timeout='3s'; set test.uid='"+uid(n)+"'");
const datos={idioma:'Español',formato:'Serie',estado:'pausada',edad:'18+',canon:'Libre',
  fandom:'Sailor Moon',otros:'Bloom Into You',personajes:'Haruka, Michiru',parejas:'Haruka × Michiru',
  crossover:true,au:true,derivada:true,relacion:'Romántica',generos:'Drama',etiquetas:'Viaje, Verano',avisos:'Duelo'};
async function ficha(c,accion,id=null,v=null,d=datos,img=null){
  return (await c.query('select fanfic_ficha($1,$2,$3,$4,$5,true,$6,$7) as id',
    [accion,id,v,'Amar','Una carta',d,img])).rows[0].id;
}
const op=(accion,id,v)=>a.query("select fanfic_operar($1,$2,$3,null,'Luna','Texto',$4,true)",[accion,id,v,uid(2)]);
async function run(){
 await Promise.all([a.connect(),b.connect()]);
 await login(a,2);await login(b,3);
 await assert.rejects(ficha(b,'crear'),/Acceso/);
 await login(b,1);
 for(const cambio of [{derivada:false},{fandom:'Original'},{personajes:''},{otros:''},{edad:'?'},{admin:true}])
   await assert.rejects(ficha(a,'crear',null,null,{...datos,...cambio}));
 await assert.rejects(ficha(a,'crear',null,null,datos,'AAAA'),/inválida/);
 const id=await ficha(a,'crear');
 const leer=c=>c.query('select * from fanfic_historias where id=$1',[id]);
 const h=(await leer(a)).rows[0];
 assert(h.es_18 && h.ficha.crossover && h.ficha.au && h.estado_obra==='pausada');
 assert.deepEqual(h.etiquetas.sort(),['Verano','Viaje','Yuri/GL']);
 assert.equal((await leer(b)).rowCount,0);
 await assert.rejects(ficha(b,'editar',id,1),/elegible/);
 await assert.rejects(ficha(b,'eliminar',id,1),/eliminar/);
 await assert.rejects(a.query('update fanfic_historias set ficha=null where id=$1',[id]),/permission/);
 await login(b,2);
 await a.query('begin');
 await ficha(a,'editar',id,1);
 const carrera=assert.rejects(ficha(b,'eliminar',id,1),/eliminar/);
 let bloqueo=false;
 for(let i=0;i<100;i++){
   const r=await a.query('select pg_backend_pid()=any(pg_blocking_pids($1)) as espera',[b.processID]);
   if(r.rows[0].espera){bloqueo=true;break;}
 }
 await a.query('commit'); await carrera; assert(bloqueo);
 await assert.rejects(ficha(b,'editar',id,1),/desactualizada/);
 await op('agregar',id,2);
 await op('sancionar',null,null);
 await ficha(a,'editar',id,3);
 await assert.rejects(op('revision',id,4),/sancionado/);
 await op('revocar',null,null);
 await ficha(a,'eliminar',id,4);
 assert.equal((await leer(a)).rowCount,0);
 assert.equal((await a.query('select from fanfic_capitulos where historia_id=$1',[id])).rowCount,0);
 await a.query('begin');
 const vieja=(await op('crear',null,null)).rows[0].fanfic_operar;
 await op('agregar',vieja,1);
 await assert.rejects(op('revision',vieja,2),/Completá/);
 await a.query('rollback');
 console.log('OK validación, RLS, propiedad, versión, edición concurrente con borrado, sanción, cascada y API anterior');
}
run().catch(e=>{console.error(e);process.exitCode=1}).finally(()=>Promise.all([a.end(),b.end()]));
