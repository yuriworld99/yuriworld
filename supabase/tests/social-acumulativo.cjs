// Usa el mismo clúster privado y la misma transacción para las siete etapas.
const {setup,db,q,login,rpc,id}=require('./social.cjs');
const assert=require('node:assert/strict');
async function test(){
 await setup();
 if(process.argv[2]==="--biblioteca") await q(require("fs").readFileSync("supabase/migrations/20261218100000_fanfic_biblioteca.sql","utf8"));
 const scalar=async(sql,args)=>(await q('select '+sql+' r',args)).rows[0].r;
 await login(2);
 const ficha={idioma:'Español',formato:'Serie',estado:'en_curso',edad:'16+',canon:'Fiel',
   fandom:'Luna',otros:'',personajes:'Ana, Eva',parejas:'Ana y Eva',crossover:false,
   au:false,derivada:true,relacion:'Romántica',generos:'Drama',etiquetas:'',avisos:'Duelo'};
 const h=await scalar("fanfic_ficha('crear',null,null,'Mar de abril','Ana y Eva se reencuentran en la costa.',true,$1)",[ficha]);
 const doc={tipo:'Capítulo',volumen:'',parte:'',inicio:'',fin:'',ops:[{insert:'Ana y Eva caminaron hacia el faro.\n'}]};
 const {id:c}=await scalar("fanfic_capitulo('agregar',$1,1,null,'El faro',$2,true)",[h,doc]);
 const gestionar=(a,v)=>scalar('fanfic_gestion($1,$2,$3,null,$4,null,null,null,null)',[a,h,v,id(2)]);
 await gestionar('revision',2);
 await login(1);
 await gestionar('aprobar',3);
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
 await assert.rejects(rpc('resumen',h,c),/Acceso/);
 console.log(process.argv[2]==='--biblioteca'?'Regresión 1–7 sobre esquema 8 OK':'Esquema acumulativo 1–7 OK');
}
test().catch(e=>{console.error(e);process.exitCode=1}).finally(async()=>{await q('rollback');await db.end()});
