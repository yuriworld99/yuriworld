// Sólo en el esquema acumulativo. El núcleo de bajas funciona sin estos objetos.
const fs=require('node:fs'),a=require('node:assert/strict')
require('./baja.cjs')({
 install:q=>q(fs.readFileSync('supabase/migrations/20261224010000_fanfic_colaboraciones.sql','utf8')),
 async check({q,uid,fixture,id}){
  await q(`begin;
  create or replace function laboratorio.dependencias_adicionales(u uuid) returns boolean language sql
   set search_path='' as $$ select false
 or exists(select from public.fanfic_integrantes where usuario=u)
 or exists(select from public.fanfic_asignaciones where usuario=u)
 or exists(select from public.fanfic_invitaciones where u in(emisor,destino) and estado='pendiente' and vence>now())
 or exists(select from public.fanfic_tareas where responsable=u and estado='pendiente')
 or exists(select from public.fanfic_propuestas where autor=u and estado='pendiente')
 or exists(select from public.fanfic_revisiones where autor=u and estado='pendiente')
$$;
  do $$
  declare t record;
  begin
   for t in select * from (values
   ('public.fanfic_integrantes','usuario'),
 ('public.fanfic_asignaciones','usuario'),('public.fanfic_tareas','responsable'),
 ('public.fanfic_propuestas','autor'),('public.fanfic_revisiones','autor'),
 ('public.fanfic_invitaciones','emisor'),('public.fanfic_invitaciones','destino')) as v(tab,col)
   loop
    execute format('create trigger %I before insert or update on %s for each row execute function laboratorio.proteger(%L)',
     'reservar_'||t.col,t.tab::regclass,t.col);
   end loop;
  end$$;
 insert into fanfic_equipos(obra,historia) values('${id(11)}','${id(11)}');
 insert into fanfic_integrantes values('${id(11)}','${id(5)}','editor',true);
 insert into fanfic_tareas(obra,autor,responsable,texto,vence) values('${id(11)}','${id(1)}','${id(7)}','Pendiente',now());
 insert into fanfic_invitaciones(obra,emisor,destino,rol,clase) values('${id(11)}','${id(1)}','${id(8)}','beta','invitar');
 insert into fanfic_contribuciones(obra,actor,evento) values('${id(11)}','${id(9)}','Crédito autorizado al cierre · editor');
  commit`)
  for(const i of [5,7,8]){
   const f=fixture(i)
   await a.rejects(f.run,/DEPENDENCIAS/)
   a.equal(f.store.calls,0)
   a.equal((await q('select from profiles where id=$1',[uid(i)])).rowCount,1)
  }
 for(const table of ['fanfic_propuestas','fanfic_revisiones']){
  await q("insert into "+table+"(obra,autor,texto) values($1,$2,'Aporte')",[uid(11),uid(32)])
  await a.rejects(fixture(32).run,/DEPENDENCIAS/)
  await q("update "+table+" set estado='aceptada' where autor=$1",[uid(32)])
 }
 await fixture(32).run()
 for(const table of ['fanfic_propuestas','fanfic_revisiones'])
  a.equal((await q("select from "+table+" where autor is null and texto='Aporte'")).rowCount,1)

 },
 async credit(q){
  a.equal((await q('select * from fanfic_contribuciones where actor is null')).rowCount,1)
  console.log('E.3 · equipos, tareas, invitaciones, propuestas y créditos protegidos OK')
 }
})
