-- Piloto administrativo. Sin cambios en datos ni tareas programadas.
begin;
set local lock_timeout='3s';
set local statement_timeout='30s';
-- Solo identificadores. Un borrado en la bandeja no reinicia la entrega.
create table public.fanfic_entregas(
 destinatario uuid not null references public.profiles on delete cascade,
 actor uuid not null references public.profiles on delete cascade,
 evento text not null, objeto uuid not null,
 check(actor<>destinatario), primary key(destinatario,actor,evento,objeto)
);
create index ff7_entregas_actor on public.fanfic_entregas(actor);
alter table public.fanfic_entregas enable row level security;
revoke all on public.fanfic_entregas from public,anon,authenticated;

create unique index ff7_cap_historia on public.fanfic_capitulos(id,historia_id);
create table public.fanfic_comentarios(
 id uuid primary key default gen_random_uuid(),
 historia_id uuid not null references public.fanfic_historias on delete cascade,
 capitulo_id uuid,
 foreign key(capitulo_id,historia_id) references public.fanfic_capitulos(id,historia_id) on delete cascade,
 -- Un ámbito no nulo evita que MATCH SIMPLE omita el control de hilos de ficha.
 ambito text generated always as (coalesce(capitulo_id::text,'ficha')) stored,
 raiz boolean generated always as (padre_id is null) stored,
 requiere_raiz boolean generated always as (true) stored,
 usuario_id uuid not null references public.profiles on delete cascade,
 padre_id uuid, texto text, version int not null default 1,
 estado text not null default 'visible' check(estado in ('visible','eliminado','moderado')),
 created_at timestamptz not null default clock_timestamp(),
 updated_at timestamptz not null default clock_timestamp(),
 unique(id,historia_id,ambito,raiz),
 foreign key(padre_id,historia_id,ambito,requiere_raiz)
 references public.fanfic_comentarios(id,historia_id,ambito,raiz) on delete cascade,
 check(case when estado='eliminado' then texto is null else texto is not null and length(texto)<=1000 and texto ~ '[^[:space:]]' end)
);
create index ff7_hilo on public.fanfic_comentarios(historia_id,ambito,padre_id,created_at desc,id desc);
create index ff7_raices on public.fanfic_comentarios(historia_id,ambito,created_at desc,id desc) where padre_id is null;
create index ff7_padre on public.fanfic_comentarios(padre_id) where padre_id is not null;
create index ff7_comentarista on public.fanfic_comentarios(usuario_id,created_at desc);

create table public.fanfic_resenas(
 id uuid primary key default gen_random_uuid(),
 historia_id uuid not null references public.fanfic_historias on delete cascade,
 usuario_id uuid not null references public.profiles on delete cascade,
 texto text not null check(length(texto)<=2000 and texto ~ '[^[:space:]]'),
 estrellas smallint not null check(estrellas between 1 and 5),
 version int not null default 1, moderada boolean not null default false,
 created_at timestamptz not null default clock_timestamp(),
 updated_at timestamptz not null default clock_timestamp(),
 unique(historia_id,usuario_id)
);
create index ff7_resenas on public.fanfic_resenas(historia_id,created_at desc,id desc) where not moderada;
create index ff7_critico on public.fanfic_resenas(usuario_id);
create table public.fanfic_votos(
 capitulo_id uuid not null references public.fanfic_capitulos on delete cascade,
 usuario_id uuid not null references public.profiles on delete cascade,
 created_at timestamptz not null default clock_timestamp(),

 primary key(capitulo_id,usuario_id)
);
create index ff7_votos on public.fanfic_votos(usuario_id,capitulo_id);
create table public.fanfic_reacciones(
 capitulo_id uuid references public.fanfic_capitulos on delete cascade,
 comentario_id uuid references public.fanfic_comentarios on delete cascade,
 usuario_id uuid not null references public.profiles on delete cascade,
 created_at timestamptz not null default clock_timestamp(),
 reaccion text not null check(reaccion in ('❤️','😍','🥹','😂','😮','😢')),
 check(num_nonnulls(capitulo_id,comentario_id)=1),
 unique(capitulo_id,usuario_id), unique(comentario_id,usuario_id)
);
create index ff7_reacciones on public.fanfic_reacciones(usuario_id,capitulo_id);
create table public.fanfic_seguimientos_historias(
 historia_id uuid not null references public.fanfic_historias on delete cascade,
 usuario_id uuid not null references public.profiles on delete cascade,
 created_at timestamptz not null default clock_timestamp(),

 primary key(historia_id,usuario_id)
);
create index ff7_seguimientos_historias on public.fanfic_seguimientos_historias(usuario_id,historia_id);
create table public.fanfic_seguimientos_escritores(
 escritor_id uuid not null references public.fanfic_escritores on delete cascade,
 usuario_id uuid not null references public.profiles on delete cascade,
 created_at timestamptz not null default clock_timestamp(),
 check(escritor_id<>usuario_id),
 primary key(escritor_id,usuario_id)
);
create index ff7_seguimientos_escritores on public.fanfic_seguimientos_escritores(usuario_id,escritor_id);
-- Una fila acotada por cuenta y categoría. Retirar una acción no reinicia la ventana.
create table public.fanfic_limites(
 usuario uuid references public.profiles on delete cascade, grupo text,
 marcas timestamptz[] not null, primary key(usuario,grupo)
);
do $$
declare t text;
begin
 foreach t in array array['comentarios','resenas','votos','reacciones','seguimientos_historias','seguimientos_escritores','limites'] loop
  execute format('alter table public.%I enable row level security','fanfic_'||t);
  execute format('revoke all on public.%I from public,anon,authenticated','fanfic_'||t);
 end loop;
end $$;

create function public.fanfic_social_limite(u uuid,g text,maximo int) returns void
language plpgsql set search_path='' as $$
declare ahora timestamptz:=clock_timestamp(); m timestamptz[];
begin
 insert into public.fanfic_limites values(u,g,'{}') on conflict do nothing;
 select marcas into strict m from public.fanfic_limites where usuario=u and grupo=g for update;
 m:=array(select x from unnest(m) x where x>ahora-interval '1 minute');
 if cardinality(m)>=maximo then raise exception 'Límite alcanzado. Esperá un minuto.';end if;
 update public.fanfic_limites set marcas=m||ahora where usuario=u and grupo=g;
end $$;
revoke all on function public.fanfic_social_limite(uuid,text,int) from public,anon,authenticated;

create function public.fanfic_social_bloqueo(u uuid,v uuid) returns boolean
language sql stable set search_path='' as $$
 select exists(select from public.bloqueos where (bloqueador_id,bloqueado_id) in ((u,v),(v,u)))
$$;
revoke all on function public.fanfic_social_bloqueo(uuid,uuid) from public,anon,authenticated;

alter table public.denuncias drop constraint denuncias_tipo_check,
 add constraint denuncias_tipo_check check(tipo in ('publicacion','comentario','perfil','recomendacion','fanfic_historia','fanfic_capitulo','fanfic_comentario','fanfic_resena'));
create policy ff7_denuncias on public.denuncias as restrictive for all
 using(tipo not in ('fanfic_comentario','fanfic_resena'))
 with check(tipo not in ('fanfic_comentario','fanfic_resena'));
create index ff7_cola on public.denuncias(created_at,id) where estado='pendiente' and tipo in ('fanfic_comentario','fanfic_resena');
-- Los eventos del piloto nunca llaman al servicio push.
do $$begin
 if not exists(select from pg_trigger where tgrelid='public.notificaciones'::regclass
  and tgname='notificaciones_push' and tgfoid='public.avisar_push()'::regprocedure
  and tgtype=5 and tgqual is null and tgenabled='O' and tgnargs=0)
 then raise exception 'Revisar contrato del push';end if;
end$$;
create or replace trigger notificaciones_push after insert on public.notificaciones
 for each row when (left(new.tipo,10) is distinct from 'ff_social_') execute function public.avisar_push();
alter table public.notificaciones add column ff_historia uuid,add column ff_capitulo uuid,add column ff_objeto uuid,
 drop constraint notificaciones_tipo_check,
 add constraint notificaciones_tipo_check check(tipo in ('me_gusta','comentario','respuesta','repost','seguidor','mencion','me_gusta_respuesta','cita',
 'ff_aprobar','ff_rechazar','ff_corregir','ff_programada','ff_error','ff_retirar','ff_sancionar','ff_revocar',
 'ff_social_comentario','ff_social_respuesta','ff_social_voto','ff_social_reaccion','ff_social_reaccion_comentario','ff_social_resena',
 'ff_social_historia','ff_social_escritor','ff_social_nueva','ff_social_capitulo')),
 add constraint ff7_formato check(case when left(tipo,10)='ff_social_' then
  push_enviada is true and ff_historia is not null and ff_objeto is not null and actor_id<>destinatario_id
  else ff_historia is null and ff_capitulo is null and ff_objeto is null end);
create unique index ff7_avisos on public.notificaciones(destinatario_id,actor_id,tipo,ff_objeto)
 where left(tipo,10)='ff_social_';
create policy ff7_privado on public.notificaciones as restrictive for all
 using(left(tipo,10) is distinct from 'ff_social_' or ((select public.es_administrador()) is true and destinatario_id=(select auth.uid())))
 with check(left(tipo,10) is distinct from 'ff_social_' or ((select public.es_administrador()) is true and destinatario_id=(select auth.uid())));
create policy ff7_no_inventar on public.notificaciones as restrictive for insert with check(left(tipo,10) is distinct from 'ff_social_');

-- La publicación de un capítulo sucede antes de limpiar destino en etapa 4.
-- El aviso y la publicación se confirman o revierten en la misma transacción.
create function public.fanfic_social_publicado() returns trigger language plpgsql security definer set search_path='' as $$
declare h public.fanfic_historias; cap uuid;
begin
 if tg_table_name='fanfic_historias' then
  h:=new;
 else
  cap:=new.id;
  select * into h from public.fanfic_historias where id=new.historia_id;
  if new.moderado or new.publicado_el>now() then return new;end if;
 end if;
 if h.visibilidad<>'publicada' or h.publicada_el>now() or h.ficha->'derivada' is distinct from 'true'::jsonb
 or not exists(select from public.administradores where user_id=h.autor_id) then return new;end if;
 with nuevas as (
 insert into public.fanfic_entregas(destinatario,actor,evento,objeto)
 select f.usuario_id,h.autor_id,case when cap is null then 'ff_social_nueva' else 'ff_social_capitulo' end,
 coalesce(cap,h.id) from (
   select usuario_id from public.fanfic_seguimientos_escritores where cap is null and escritor_id=h.autor_id
   union all select usuario_id from public.fanfic_seguimientos_historias where cap is not null and historia_id=h.id
 ) f join public.administradores a on a.user_id=f.usuario_id
 where f.usuario_id<>h.autor_id and not public.fanfic_social_bloqueo(h.autor_id,f.usuario_id)
 order by f.usuario_id
 on conflict do nothing returning *
 )
 insert into public.notificaciones(destinatario_id,actor_id,tipo,ff_historia,ff_capitulo,ff_objeto,push_enviada)
 select destinatario,actor,evento,h.id,cap,objeto,true from nuevas;
 return new;
end $$;
revoke all on function public.fanfic_social_publicado() from public,anon,authenticated;
create trigger ff7_historia after update of visibilidad on public.fanfic_historias
 for each row when (old.visibilidad<>'publicada' and new.visibilidad='publicada') execute function public.fanfic_social_publicado();
create trigger ff7_capitulo after update of estado on public.fanfic_capitulos
 for each row when (old.estado<>'publicado' and new.estado='publicado') execute function public.fanfic_social_publicado();
-- Un punto de entrada. Solo los destinos validados pueden recibir cambios.
create function public.fanfic_social(accion text,h uuid default null,c uuid default null,
 objeto uuid default null,valor text default null,numero int default null,
 revision int default null,pagina int default 0) returns jsonb
language plpgsql security definer set search_path='' as $$
declare
 u uuid:=auth.uid(); autor uuid; destino uuid; r jsonb:='{}'; nuevo uuid;
 padre public.fanfic_comentarios; comentario public.fanfic_comentarios;
 critica public.fanfic_resenas; denuncia public.denuncias;
 evento text; receptor uuid; clave uuid;
begin
 if u is null or public.es_administrador() is not true then
  raise exception 'Acceso denegado' using errcode='42501';
 end if;
 if pagina is null or pagina not between 0 and 10000 or length(valor)>2000 then raise exception 'Solicitud inválida';end if;
 if accion='pendientes' then
  select jsonb_build_object('items',coalesce(jsonb_agg(t),'[]')) into r from (
   select d.id,d.tipo,d.motivo,coalesce(m.version,s.version) version,coalesce(m.texto,s.texto,'Contenido retirado') texto
   from public.denuncias d
   left join public.fanfic_comentarios m on d.tipo='fanfic_comentario' and m.id=d.objeto_id
   left join public.fanfic_resenas s on d.tipo='fanfic_resena' and s.id=d.objeto_id
   where d.estado='pendiente' and d.tipo in ('fanfic_comentario','fanfic_resena')
   order by d.created_at,d.id limit 21 offset pagina*20
  ) t;
  return r;
 elsif accion in ('moderar','descartar') then
  update public.denuncias set estado=case when accion='moderar' then 'revisada' else 'descartada' end
   where id=objeto and tipo in ('fanfic_comentario','fanfic_resena') and estado='pendiente' returning * into denuncia;
  if not found then raise exception 'Denuncia no disponible';end if;
  if denuncia.tipo='fanfic_comentario' then
   select * into comentario from public.fanfic_comentarios where id=denuncia.objeto_id for update;
   c:=comentario.capitulo_id; autor:=comentario.usuario_id;
   h:=comentario.historia_id;
   if accion='moderar' then
    update public.fanfic_comentarios set estado='moderado',version=version+1 where id=comentario.id and version=revision and estado='visible';
    if not found then raise exception 'Contenido retirado o modificado';end if;
   end if;
  else
   select * into critica from public.fanfic_resenas where id=denuncia.objeto_id for update;
   h:=critica.historia_id;c:=null;autor:=critica.usuario_id;
   if accion='moderar' then
    update public.fanfic_resenas set moderada=true,version=version+1 where id=critica.id and version=revision and not moderada;
    if not found then raise exception 'Contenido retirado o modificado';end if;
   end if;
  end if;
  insert into public.fanfic_bitacora(actor,autor,accion,historia,capitulo,motivo,denuncia)
   values(u,autor,accion||'_'||denuncia.tipo,h,c,denuncia.motivo,denuncia.id);
  return r;
 end if;
 select hh.autor_id,hh.destino into autor,destino from public.fanfic_historias hh
 where id=h and visibilidad='publicada' and (publicada_el is null or publicada_el<=now())
 and ficha->'derivada'='true'::jsonb for share;
 if autor is null or public.fanfic_social_bloqueo(u,autor) or not exists(
  select from public.fanfic_capitulos where historia_id=h and (c is null or id=c)
  and estado='publicado' and not moderado and id is distinct from destino
  and (publicado_el is null or publicado_el<=now()) order by orden limit 1 for share
 ) then raise exception 'Contenido no disponible';end if;
 if accion='resumen' then
  r:=jsonb_build_object('propia',autor=u);
 elsif accion in ('comentarios','comentar','editar','eliminar') then
  if accion<>'comentarios' then perform public.fanfic_social_limite(u,'comentarios',5);end if;
  if accion in ('comentarios','comentar') and objeto is not null then
   select * into padre from public.fanfic_comentarios where id=objeto and historia_id=h and capitulo_id is not distinct from c and padre_id is null
    and (estado='visible' or (accion='comentarios' and estado='eliminado')) for share;
   if padre.id is null or public.fanfic_social_bloqueo(u,padre.usuario_id) then raise exception 'Hilo no disponible';end if;
  end if;
  if accion='comentarios' then
   select jsonb_build_object('items',coalesce(jsonb_agg(t),'[]')) into r from (
    select m.id,m.version,m.estado,m.texto,m.version>1 editado,
     case when m.estado='visible' then p.username end nombre,m.usuario_id=u propio,
     m.estado='visible' and m.usuario_id=autor es_autor,
     case when m.estado='visible' then (select jsonb_object_agg(e.reaccion,e.n) from
       (select reaccion,count(*) n from public.fanfic_reacciones where comentario_id=m.id group by reaccion) e) end emojis,
     (select reaccion from public.fanfic_reacciones where comentario_id=m.id and usuario_id=u) reaccion,
     exists(select from public.fanfic_comentarios z where z.padre_id=m.id and z.estado='visible'
      and not public.fanfic_social_bloqueo(u,z.usuario_id)) respuestas
    from public.fanfic_comentarios m join public.profiles p on p.id=m.usuario_id
    where m.historia_id=h and m.ambito=coalesce(c::text,'ficha') and (m.padre_id=objeto or (objeto is null and m.padre_id is null))
    and not public.fanfic_social_bloqueo(u,m.usuario_id)
    and (m.estado='visible' or (m.estado='eliminado' and exists(select from public.fanfic_comentarios z
      where z.padre_id=m.id and z.estado='visible' and not public.fanfic_social_bloqueo(u,z.usuario_id))))
    order by m.created_at desc,m.id desc limit 21 offset pagina*20
   ) t;
  else

   if accion='comentar' then
    -- El límite ya serializó a este usuario. Reintentos cercanos no duplican el hilo.
    select id into nuevo from public.fanfic_comentarios
     where usuario_id=u and historia_id=h and capitulo_id is not distinct from c and padre_id is not distinct from objeto
     and texto=btrim(valor) and estado='visible' and created_at>clock_timestamp()-interval '1 minute'
     order by created_at desc limit 1;
    if found then return jsonb_build_object('id',nuevo);end if;
    insert into public.fanfic_comentarios(historia_id,capitulo_id,usuario_id,padre_id,texto)
    values(h,c,u,objeto,btrim(valor)) returning id into nuevo;
    receptor:=coalesce(padre.usuario_id,autor);clave:=nuevo;
    evento:=case when objeto is null then 'comentario' else 'respuesta' end;
    r:=jsonb_build_object('id',nuevo);
   else
    update public.fanfic_comentarios m set texto=case when accion='editar' then btrim(valor) end,
     estado=case when accion='editar' then 'visible' else 'eliminado' end,
     version=version+1,updated_at=clock_timestamp()
    where m.historia_id=h and m.capitulo_id is not distinct from c and m.id=objeto and usuario_id=u and estado='visible' and version=revision
     and (m.padre_id is null or exists(select from public.fanfic_comentarios z where z.id=m.padre_id
       and z.estado<>'moderado' and not public.fanfic_social_bloqueo(u,z.usuario_id)));
    if not found then raise exception 'Comentario no disponible o desactualizado';end if;
   end if;
  end if;
 elsif accion in ('votar','reaccionar') and c is not null and autor<>u then
  perform public.fanfic_social_limite(u,'apoyo',30);
  receptor:=autor; clave:=c;
  if accion='votar' then
   if numero=1 then
    insert into public.fanfic_votos(capitulo_id,usuario_id) values(c,u) on conflict do nothing;
    if found then evento:='voto';end if;
   elsif numero=0 then delete from public.fanfic_votos where capitulo_id=c and usuario_id=u;
   else raise exception 'Voto inválido';end if;
  elsif valor is null then
   delete from public.fanfic_reacciones where capitulo_id=c and usuario_id=u;
  else
   insert into public.fanfic_reacciones(capitulo_id,usuario_id,reaccion) values(c,u,valor)
    on conflict do nothing;
   if found then evento:='reaccion';
   else update public.fanfic_reacciones set reaccion=valor where capitulo_id=c and usuario_id=u and reaccion<>valor;end if;
  end if;
 elsif accion='resenas' and c is null then
  select jsonb_build_object('items',coalesce(jsonb_agg(t),'[]')) into r from (
   select m.id,m.version,m.texto,m.estrellas,m.usuario_id=u propio,p.username nombre
   from public.fanfic_resenas m join public.profiles p on p.id=m.usuario_id
   where historia_id=h and not moderada and not public.fanfic_social_bloqueo(u,m.usuario_id)
   order by m.created_at desc,m.id desc limit 21 offset pagina*20
  ) t;
 elsif accion in ('resenar','borrar_resena') and c is null and u<>autor then
  perform public.fanfic_social_limite(u,'resenas',3);
  if accion='borrar_resena' then
   delete from public.fanfic_resenas where historia_id=h and usuario_id=u and id=objeto and version=revision and not moderada;
  elsif objeto is null then
   insert into public.fanfic_resenas(historia_id,usuario_id,texto,estrellas) values(h,u,btrim(valor),numero);
   evento:='resena';receptor:=autor;clave:=h;
  else
   update public.fanfic_resenas set estrellas=numero,texto=btrim(valor),updated_at=clock_timestamp(),version=version+1
    where historia_id=h and usuario_id=u and id=objeto and version=revision and not moderada;
  end if;
  if not found then raise exception 'Reseña no disponible o desactualizada';end if;
 elsif accion in ('historia','escritor') and u<>autor and numero in (0,1) then
  perform public.fanfic_social_limite(u,'seguir',20);
  receptor:=autor;
  if accion='historia' then
   if numero=1 then
    insert into public.fanfic_seguimientos_historias(historia_id,usuario_id) values(h,u) on conflict do nothing;
    if found then evento:='historia';clave:=h;end if;
   else delete from public.fanfic_seguimientos_historias where historia_id=h and usuario_id=u;end if;
  else
   if numero=1 then
    insert into public.fanfic_seguimientos_escritores(escritor_id,usuario_id) values(autor,u) on conflict do nothing;
    if found then evento:='escritor';clave:=autor;end if;
   else delete from public.fanfic_seguimientos_escritores where escritor_id=autor and usuario_id=u;end if;
  end if;
 elsif accion in ('denunciar','denunciar_comentario','reaccion_comentario') then
  if accion<>'reaccion_comentario' then
   if valor is null or valor not in ('spam','acoso','contenido_inapropiado') then raise exception 'Motivo inválido';end if;
   perform public.fanfic_social_limite(u,'denuncia',5);
  else
   perform public.fanfic_social_limite(u,'apoyo',30);
  end if;
  if c is null and accion='denunciar' then
   select usuario_id into receptor from public.fanfic_resenas where id=objeto and historia_id=h and not moderada for share;
  else
   select usuario_id into receptor from public.fanfic_comentarios m where id=objeto and historia_id=h and capitulo_id is not distinct from c and estado='visible'
    and (padre_id is null or exists(select from public.fanfic_comentarios z where z.id=m.padre_id and z.estado<>'moderado'
      and not public.fanfic_social_bloqueo(u,z.usuario_id))) for share;
  end if;
  if receptor is null or receptor=u or public.fanfic_social_bloqueo(u,receptor) then raise exception 'Objeto inválido';end if;
  if accion='reaccion_comentario' then
   if valor is null then
    delete from public.fanfic_reacciones where comentario_id=objeto and usuario_id=u;
   else
    insert into public.fanfic_reacciones(comentario_id,usuario_id,reaccion) values(objeto,u,valor)
     on conflict(comentario_id,usuario_id) do update set reaccion=excluded.reaccion
     where fanfic_reacciones.reaccion<>excluded.reaccion;
    if found then evento:='reaccion_comentario';clave:=objeto;end if;
   end if;
  else
  insert into public.denuncias(denunciante_id,tipo,objeto_id,motivo)
   values(u,case when c is null and accion='denunciar' then 'fanfic_resena' else 'fanfic_comentario' end,objeto,valor)
   on conflict do nothing;
  if not found then raise exception 'Denuncia duplicada';end if;
  end if;
 else raise exception 'Acción inválida';end if;
 if accion in ('resumen','votar','reaccionar') and c is not null then
  r:=r||jsonb_build_object('votos',(select count(*) from public.fanfic_votos where capitulo_id=c),
   'voto',exists(select from public.fanfic_votos where capitulo_id=c and usuario_id=u),
   'reaccion',(select reaccion from public.fanfic_reacciones where capitulo_id=c and usuario_id=u),
   'emojis',(select coalesce(jsonb_object_agg(reaccion,n),'{}') from
    (select reaccion,count(*) n from public.fanfic_reacciones where capitulo_id=c group by reaccion) e));
 end if;
 if accion='resenas' then r:=r||jsonb_build_object('propia',autor=u);end if;
 if accion in ('resumen','resenas','resenar','borrar_resena') and c is null then
  select r||jsonb_build_object('promedio',round(avg(estrellas),1),'total',count(*),
   'mia',(select jsonb_build_object('id',id,'texto',texto,'version',version,'estrellas',estrellas)
    from public.fanfic_resenas where historia_id=h and usuario_id=u and not moderada))
   into r from public.fanfic_resenas where historia_id=h and not moderada and not public.fanfic_social_bloqueo(u,usuario_id);
 end if;
 if accion in ('resumen','resenas','historia','escritor') then
  r:=r||jsonb_build_object('historia',exists(select from public.fanfic_seguimientos_historias where historia_id=h and usuario_id=u),
   'escritor',exists(select from public.fanfic_seguimientos_escritores where escritor_id=autor and usuario_id=u));
 end if;
 if evento is not null and receptor<>u and exists(select from public.administradores where user_id=receptor)
  and not public.fanfic_social_bloqueo(u,receptor) then
  -- Comentarios y respuestas ya tienen identidad irreversible y solo notifican al crear.
  if evento not in ('comentario','respuesta') then
   insert into public.fanfic_entregas values(receptor,u,'ff_social_'||evento,clave)
    on conflict do nothing;
   if not found then return r;end if;
  end if;
  insert into public.notificaciones(destinatario_id,actor_id,tipo,ff_historia,ff_capitulo,ff_objeto,push_enviada)
   values(receptor,u,'ff_social_'||evento,h,case when evento not in ('historia','escritor') then c end,clave,true);
 end if;
 return r;
end $$;
revoke all on function public.fanfic_social from public,anon,authenticated;
grant execute on function public.fanfic_social to authenticated;
commit;
