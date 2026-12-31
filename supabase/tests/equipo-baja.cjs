// Sólo clúster Unix descartable, sin TCP. Simulamos la FK de Auth, nunca el servicio.
const {setup,db,q,id}=require('./social.cjs')
const {Client}=require('pg'),fs=require('node:fs'),a=require('node:assert/strict')
const obra=id(11)
const invitar="insert into fanfic_invitaciones(obra,emisor,destino,rol,clase) values($1,$2,$3,'beta','invitar')"
const baja='delete from auth.users where id=$1'
const bloquear=(i,code,constraint)=>a.rejects(()=>q(baja,[id(i)]),e=>
 e.code===code && (!constraint || e.constraint===constraint))
const permitir=async i=>a.equal((await q(baja,[id(i)])).rowCount,1)
const una=async(sql,args=[])=>a.equal((await q(sql,args)).rowCount,1,sql)

async function carrera(primera,segunda,codigo){
 const otro=new Client()
 await otro.connect()
 try{
  await otro.query("set statement_timeout='5s'")
  await q('begin')
  await q(...primera)
  const resultado=otro.query(...segunda).then(()=>null,e=>e.code)
  const limite=Date.now()+3000
  while(!(await q('select pg_backend_pid()=any(pg_blocking_pids($1)) espera',[otro.processID])).rows[0].espera){
   a.ok(Date.now()<limite,'No se observó el bloqueo de la segunda conexión')
   await new Promise(r=>setTimeout(r,10))
  }
  await q('commit')
  a.equal(await resultado,codigo)
 }catch(e){await q('rollback');throw e}
 finally{await otro.end()}
}
async function run(){
 await setup()
 const dir='supabase/migrations/'
 for(const m of ['biblioteca','estudio','colaboraciones']){
  await q(fs.readFileSync(dir+fs.readdirSync(dir).find(s=>s.endsWith('_fanfic_'+m+'.sql')),'utf8'))
 }
 await q(`create table auth.users(id uuid primary key);
 insert into profiles select lpad(i::text,32,'0')::uuid from generate_series(4,11)i;
 insert into auth.users select id from profiles;
 alter table profiles add foreign key(id) references auth.users on delete cascade;
 insert into fanfic_equipos(obra,historia) values('${obra}','${obra}');
 insert into fanfic_integrantes values('${obra}','${id(2)}','editor',true);
 insert into fanfic_asignaciones(obra,usuario,cap) values('${obra}','${id(2)}','${id(23)}');
 delete from administradores;
 commit`)
 for(const role of ['anon','authenticated']){
  await una(`select 1 where not has_function_privilege($1,'public.fanfic_transferencia_gestionar(jsonb)','execute')
   and not has_function_privilege($1,'public.ff10_vencer_invitacion()','execute')`,[role])
 }
 await bloquear(1,'23503','fanfic_equipos_historia_fkey')
 await bloquear(2,'23503','fanfic_integrantes_usuario_fkey')
 await a.rejects(()=>q('delete from profiles where id=$1',[id(2)]),{code:'23503'})
 await una("select from fanfic_asignaciones where usuario=$1 and cap=$2",[id(2),id(23)])
 await una("select from fanfic_capitulos where id=$1 and estado='borrador' and contenido='Ana miró a Eva.'",[id(23)])
 await permitir(3)
 console.log('OK · propietario, integrante, asignación, borrador y cuenta independiente sin privilegios de piloto')
 await q("insert into fanfic_tareas(obra,autor,responsable,texto,vence) values($1,$2,$3,'Revisión',now())",[obra,id(1),id(4)])
 await bloquear(4,'23514','ff10_tareas_pendientes')
 await q("update fanfic_tareas set estado='archivada' where responsable=$1",[id(4)])
 await permitir(4)
 await una("select from fanfic_tareas where responsable is null and texto='Revisión'")
 for(const tabla of ['propuestas','revisiones']){
  await q("insert into fanfic_"+tabla+"(obra,autor,texto) values($1,$2,'Aporte')",[obra,id(5)])
  await bloquear(5,'23514','ff10_'+tabla+'_pendientes')
  await q("update fanfic_"+tabla+" set estado='aceptada' where autor=$1",[id(5)])
 }
 await q("insert into fanfic_contribuciones(obra,actor,evento) values($1,$2,'Crédito al cierre')",[obra,id(5)])
 await q("insert into fanfic_comentarios_editoriales(obra,cap,autor,texto) values($1,$2,$3,'Sugerencia')",[obra,id(23),id(5)])
 await permitir(5)
 await una("select from fanfic_comentarios_editoriales where autor is null and cap=$1 and texto='Sugerencia'",[id(23)])
 for(const tabla of ['propuestas','revisiones']){
  await una("select from fanfic_"+tabla+" where autor is null and texto='Aporte' and estado='aceptada'")
 }
 await una("select from fanfic_contribuciones where actor is null and evento='Crédito al cierre'")
 console.log('OK · dependencias pendientes bloquean la baja, créditos y aportes resueltos sobreviven')
 await q(invitar,[obra,id(6),id(7)])
 for(const i of [6,7])await bloquear(i,'23514','ff10_invitacion_con_partes')
 await q("update fanfic_invitaciones set vence=now()-interval '1 second' where emisor=$1",[id(6)])
 for(const i of [6,7])await permitir(i)
 await una("select from fanfic_invitaciones where emisor is null and destino is null and estado='vencida'")
 console.log('OK · ambas partes protegidas durante la vigencia, vencimiento sin tarea programada')
 await carrera([invitar,[obra,id(1),id(8)]],[baja,[id(8)]],'23514')
 await una('select from auth.users where id=$1',[id(8)])
 await una("select from fanfic_invitaciones where destino=$1 and estado='pendiente'",[id(8)])
 await carrera([baja,[id(9)]],[invitar,[obra,id(1),id(9)]],'23503')
 await una('select 1 where not exists(select from auth.users where id=$1) and not exists(select from fanfic_invitaciones where destino=$1)',[id(9)])
 const alta="insert into fanfic_integrantes(obra,usuario,rol) values($1,$2,'beta')"
 await carrera([alta,[obra,id(10)]],[baja,[id(10)]],'23503')
 await una('select from profiles p join fanfic_integrantes m on m.usuario=p.id where p.id=$1',[id(10)])
 await carrera([baja,[id(11)]],[alta,[obra,id(11)]],'23503')
 await una('select 1 where not exists(select from profiles where id=$1) and not exists(select from fanfic_integrantes where usuario=$1)',[id(11)])
 console.log('OK · cuatro carreras, bloqueo observado en ambos órdenes para invitación y membresía')
}
run().catch(e=>{console.error(e);process.exitCode=1}).finally(()=>db.end())
