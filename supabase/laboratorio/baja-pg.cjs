// Sólo para el clúster descartable sin TCP creado por equipo.sh.
// Conexión dedicada y otra independiente para dejar la copia confirmada antes de Storage.
const {Client}=require('pg')
const assert=require('node:assert/strict')
async function local(c){
 assert.match(process.env.PGHOST||'',/^\/tmp\/ff9\.[A-Za-z0-9]{8}$/)
 await c.connect()
 assert.equal((await c.query("select inet_server_addr() is null and current_setting('listen_addresses')='' and current_database()='etapa45' and to_regclass('auth.users_ficticios') is not null ok")).rows[0].ok,true)
}
async function exclusive(uid,fn){
 const c=new Client(),journal=new Client()
 const q=(s,a=[uid])=>c.query(s,a)
 try{
  await local(c);await local(journal)
  await c.query("begin;set local lock_timeout='1s';set local statement_timeout='4s';set local idle_in_transaction_session_timeout='20s'")
  if(!(await q('select pg_try_advisory_xact_lock(hashtextextended($1,81)) ok')).rows[0].ok)throw Error('EN_CURSO')
  const validate=async()=>{
   for(const table of ['auth.users_ficticios','public.profiles']){
    if(!(await q('select id from '+table+' where id=$1 for update')).rowCount)throw Error('CUENTA')
   }
   // Los escritores, obras y miembros no pueden aparecer por FK durante la baja.
   await q('select user_id from public.fanfic_escritores where user_id=$1 for update')
   if((await q(`select exists(select from public.administradores where user_id=$1)
    or exists(select from public.fanfic_historias where autor_id=$1)
    or exists(select from public.fanfic_apuntes where autor_id=$1)
    or exists(select from public.fanfic_objetivos where autor_id=$1)
    or exists(select from public.fanfic_integrantes where usuario=$1)
    or exists(select from public.fanfic_asignaciones where usuario=$1)
    or exists(select from public.fanfic_invitaciones where $1 in(emisor,destino) and estado='pendiente' and vence>now())
    or exists(select from public.fanfic_tareas where responsable=$1 and estado='pendiente') blocked`)).rows[0].blocked)throw Error('DEPENDENCIAS')
   // Seguir también las restricciones directas NO ACTION/RESTRICT no previstas.
   // Los nombres de los objetos vienen de pg_catalog y se citan en el servidor.
   const refs=await c.query(`select cardinality(f.conkey) as width,
     format('select 1 from %I.%I where %I=$1 limit 1',ns.nspname,t.relname,att.attname) as probe
    from pg_catalog.pg_constraint f
    join pg_catalog.pg_class t on t.oid=f.conrelid
    join pg_catalog.pg_namespace ns on ns.oid=t.relnamespace
    join pg_catalog.pg_attribute att on att.attrelid=t.oid and att.attnum=f.conkey[1]
    where f.contype='f' and f.confdeltype in ('a','r')
    and f.confrelid in ('public.profiles'::regclass,'auth.users_ficticios'::regclass,'public.fanfic_escritores'::regclass)`)
   for(const ref of refs.rows){
    if(ref.width!==1 || (await q(ref.probe)).rowCount)throw Error('DEPENDENCIAS')
   }
  }
  let committed=false
  const result=await fn({
   commit:async()=>{await c.query("commit");committed=true},
   validate,
   exists:async()=>!!(await q('select id from auth.users_ficticios where id=$1 for update')).rowCount,
   pending:async()=>(await q("select operation,files from laboratorio.bajas where uid=$1 and estado='pendiente'")).rows[0],
   done:async op=>!!(await q("select 1 from laboratorio.bajas where uid=$1 and operation=$2 and estado='confirmada'",[uid,op])).rowCount,
   prepare:(op,files)=>journal.query("insert into laboratorio.bajas values($1,$2,'pendiente',$3)",[uid,op,JSON.stringify(files)]),
   finish:async op=>{
    await validate()
    assert.equal((await q('delete from auth.users_ficticios where id=$1')).rowCount,1)
    assert.equal((await q('select id from public.profiles where id=$1')).rowCount,0)
    assert.equal((await q("update laboratorio.bajas set estado='confirmada',files=null where uid=$1 and operation=$2 and estado='pendiente'",[uid,op])).rowCount,1)
   },
   cancel:async op=>assert.equal((await q("update laboratorio.bajas set estado='restaurada',files=null where uid=$1 and operation=$2 and estado='pendiente'",[uid,op])).rowCount,1)
  })
  if(!committed)await c.query('commit')
  return result
 }catch(e){await c.query('rollback').catch(()=>{});throw e}
 finally{await Promise.allSettled([c.end(),journal.end()])}
}
module.exports={exclusive}
