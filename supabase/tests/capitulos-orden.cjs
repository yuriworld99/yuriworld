// Desde la raíz, con el entorno local descrito en FANFIC-ETAPA-3.md:
// node supabase/tests/capitulos-orden.cjs [--instalada]
// Por defecto prueba solo la función del archivo. Todo termina en ROLLBACK.
const {Client}=require("pg");
const assert=require("node:assert/strict");
const fs=require("node:fs");
assert(process.env.PGHOST?.startsWith("/") && process.env.PGDATABASE==="etapa3");
const db=new Client();
const sql=(s,args)=>db.query(s,args);
const uid="00000000-0000-0000-0000-000000000001";
async function probar(inicio,publicado){
  const {rows:[{id}]}=await sql("insert into fanfic_historias(autor_id,titulo,visibilidad) values($1,'Orden',$2) returning id",
    [uid,publicado?"publicada":"borrador"]);
  const ids={};
  for(const [i,t] of [..."ABCD"].entries()){
    ids[t]=(await sql("insert into fanfic_capitulos(historia_id,titulo,orden,estado,contenido) values($1,$2,$3,$4,'Texto') returning id",
      [id,t,inicio+i,publicado && !i?"publicado":"borrador"])).rows[0].id;
  }
  await sql("set local role authenticated");
  let version=1;
  async function verificar(orden){
    const {rows}=await sql("select c.id,c.orden,c.estado,h.version from fanfic_capitulos c join fanfic_historias h on h.id=c.historia_id where h.id=$1 order by c.orden",[id]);
    assert.deepEqual(rows,[...orden].map((t,i)=>({id:ids[t],orden:i+inicio,estado:publicado&&t==="A"?"publicado":"borrador",version})));
  }
  async function mover(accion,t,esperado,rechazo,v=version){
    await sql("savepoint paso");
    const op=()=>sql("select fanfic_capitulo($1,$2,$3,$4) r",[accion,id,v,ids[t]]);
    if(rechazo){
      await assert.rejects(op,rechazo);
      await sql("rollback to paso");
    }else{
      const {rows}=await op();
      assert.equal(rows[0].r.version,++version);
    }
    await verificar(esperado);
    await sql("release paso");
  }
  if(publicado){
    await mover("bajar","A","ABCD",/no editable/);
    await mover("subir","B","ABCD",/Orden protegido/);
  }else{
    await mover("subir","A","ABCD",/Orden protegido/);
    await mover("bajar","A","BACD");
    await mover("subir","A","ABCD");
  }
  // Provocar un error en el segundo UPDATE, tras mover D a la posición auxiliar.
  await sql("select set_config('test.fallar',$1,true)",[ids.C]);
  await mover("subir","D","ABCD",/Fallo inducido/);
  await sql("select set_config('test.fallar','',true)");
  await mover("subir","D","ABDC");
  await mover("bajar","B","ABDC",/desactualizada/,version-1);
  await mover("subir","D","ADBC");
  await mover("bajar","D","ABDC");
  await mover("bajar","D","ABCD");
  await mover("bajar","D","ABCD",/Orden protegido/);
  await sql("reset role");
  console.log("OK inicio",inicio,"publicado",publicado,"versión",version);
}
(async()=>{
 await db.connect();
 try{
   await sql("begin");
   await sql("set local statement_timeout='3s'");
   if(!process.argv.includes("--instalada")){
     const src=fs.readFileSync("supabase/migrations/20261214090000_fanfic_capitulos.sql","utf8");
     const fn=src.match(/create function public\.fanfic_capitulo\([\s\S]*?end \$\$;/)[0];
     await sql(fn.replace("create function","create or replace function"));
   }
   await sql("select set_config('test.uid',$1,true)",[uid]);
   await sql("insert into fanfic_escritores(user_id) values($1) on conflict do nothing",[uid]);
   await sql(`create function pg_temp.fallo_orden() returns trigger language plpgsql as $$
     begin
       if old.id::text=current_setting('test.fallar',true) then raise exception 'Fallo inducido'; end if;
       return new;
     end $$;
     create trigger prueba_orden before update of orden on fanfic_capitulos
       for each row execute function pg_temp.fallo_orden()`);
   for(const inicio of [1,0])for(const publicado of [false,true])await probar(inicio,publicado);
 }finally{await sql("rollback");await db.end();}
})().catch(e=>{console.error(e.code,e.message,e.detail,e.where);process.exitCode=1;});
