-- Ejecutar el archivo completo en una transacción. No instalar por fragmentos.
set local lock_timeout='3s';
set local statement_timeout='30s';
create table public.fanfic_perfiles_literarios(
 usuario uuid primary key references public.profiles on delete cascade,
 alias text not null check(length(trim(alias)) between 1 and 60),
 bio text not null check(length(bio)<=2000),
 generos text[] not null check(cardinality(generos)<=10),
 especialidades text[] not null check(cardinality(especialidades)<=10),
 visible boolean not null default false, disponible boolean not null default false,
 estadisticas boolean not null default false, revision bigint not null default 1);
alter table public.fanfic_perfiles_literarios enable row level security;
revoke all on public.fanfic_perfiles_literarios from public,anon,authenticated;
create table public.fanfic_equipos(
 obra uuid primary key references public.fanfic_historias on delete restrict,
 abierto boolean not null default false, activo boolean not null default true,
 creado timestamptz not null default now());
alter table public.fanfic_equipos enable row level security;
revoke all on public.fanfic_equipos from public,anon,authenticated;
create table public.fanfic_integrantes(
 obra uuid references public.fanfic_equipos, usuario uuid references public.profiles on delete cascade,
 rol text not null check(rol in ('coautor','editor','corrector','beta','colaborador')),
 credito boolean not null default false, primary key(obra,usuario));
alter table public.fanfic_integrantes enable row level security;
revoke all on public.fanfic_integrantes from public,anon,authenticated;
create index ff10_mis_equipos on public.fanfic_integrantes(usuario);
-- La propiedad se deriva siempre de la obra. No hay segundo dueño en integrantes.
create function public.ff10_actor() returns uuid language plpgsql set search_path='' as $$
begin
 if auth.uid() is null or public.es_administrador() is not true or not exists(select from public.administradores where user_id=auth.uid() for key share) then raise exception 'Solo administración'; end if;
 return auth.uid();
end $$;
revoke all on function public.ff10_actor from public,anon,authenticated;
-- Misma elegibilidad que el catálogo y el módulo social.
create function public.ff10_visible(k uuid) returns boolean language sql stable set search_path='' as $$
 select exists(select from public.fanfic_historias h join public.fanfic_capitulos c on c.historia_id=h.id
  where h.id=k and h.visibilidad='publicada' and (h.publicada_el is null or h.publicada_el<=now())
  and h.ficha->'derivada'='true'::jsonb and c.estado='publicado' and not c.moderado
  and c.id is distinct from h.destino and (c.publicado_el is null or c.publicado_el<=now()))
$$;
revoke all on function public.ff10_visible from public,anon,authenticated;
create function public.ff10_rol(h uuid,u uuid) returns text language sql stable set search_path='' as $$
 select case when s.autor_id=u then 'propietario' else m.rol end
 from public.fanfic_equipos e join public.fanfic_historias s on s.id=e.obra
 left join public.fanfic_integrantes m on m.obra=h and m.usuario=u
 where e.obra=h and e.activo and exists(select from public.administradores where user_id=u) and not public.fanfic_social_bloqueo(s.autor_id,u)
$$;
revoke all on function public.ff10_rol from public,anon,authenticated;
create function public.ff10_acceso(h uuid,roles text default '*') returns text language plpgsql set search_path='' as $$
declare r text;
begin
 perform 1 from public.fanfic_historias where id=h for update;
 r:=public.ff10_rol(h,public.ff10_actor());
 if r is null or (roles<>'*' and not r=any(string_to_array(roles,','))) then raise exception 'Sin permiso de equipo';end if;
 return r;
end $$;
revoke all on function public.ff10_acceso from public,anon,authenticated;
create function public.fanfic_equipo_gestionar(p jsonb) returns void language plpgsql security definer set search_path='' as $$
declare h uuid:=p->>'obra'; u uuid:=public.ff10_actor();
begin
 perform 1 from public.profiles where id=u for update;

 if p->>'accion'='ficha' then
  perform public.ff10_acceso(h,'coautor');
  update public.fanfic_historias set sinopsis=p->>'sinopsis',version=version+1,updated_at=now() where id=h and version=(p->>'version')::int and visibilidad='borrador';
  if not found then raise exception 'Ficha no disponible o desactualizada';end if;
  perform public.ff10_evento(h,'Ficha');
  return;
 end if;
 if not exists(select from public.fanfic_historias where id=h and autor_id=u for update) then raise exception 'Solo propietario';end if;
 if p->>'accion'='crear' then
  perform pg_advisory_xact_lock(hashtextextended(u::text,10));
  if (select count(*) from public.fanfic_equipos e join public.fanfic_historias s on s.id=e.obra where s.autor_id=u and e.activo)>=10 then raise exception 'Máximo 10 equipos';end if;
  insert into public.fanfic_equipos(obra) values(h) on conflict(obra) do update set activo=true where not fanfic_equipos.activo;
  if not found then raise exception 'Equipo existente';end if;
 else
  perform public.ff10_acceso(h,'propietario');
  if p->>'accion'='solicitudes' then update public.fanfic_equipos set abierto=(p->>'abierto')::boolean where obra=h;
  else raise exception 'Acción inválida';end if;
 end if;
end $$;
revoke all on function public.fanfic_equipo_gestionar from public,anon,authenticated;
grant execute on function public.fanfic_equipo_gestionar to authenticated;
create table public.fanfic_invitaciones(
 id uuid primary key default gen_random_uuid(),obra uuid not null references public.fanfic_equipos,
 emisor uuid references public.profiles on delete set null,destino uuid references public.profiles on delete set null,
 clase text not null check(clase in ('invitar','solicitar','transferir')),
 rol text not null check(rol in ('coautor','editor','corrector','beta','colaborador')),
 estado text not null default 'pendiente' check(estado in ('pendiente','aceptar','rechazar','cancelar','vencida')),
 creado timestamptz not null default now(),vence timestamptz not null default now()+interval '7 days',check(emisor<>destino));
alter table public.fanfic_invitaciones enable row level security;
revoke all on public.fanfic_invitaciones from public,anon,authenticated;
create unique index ff10_pendiente on public.fanfic_invitaciones(obra,least(emisor,destino),greatest(emisor,destino)) where estado='pendiente';
create index ff10_envios on public.fanfic_invitaciones(emisor,creado desc);
create index ff10_bandeja on public.fanfic_invitaciones(destino,creado desc);
create function public.fanfic_invitacion_gestionar(p jsonb) returns uuid language plpgsql security definer set search_path='' as $$
declare u uuid:=public.ff10_actor(); h uuid:=p->>'obra'; v uuid:=p->>'usuario'; a text:=p->>'accion';
 i public.fanfic_invitaciones; o uuid; m uuid;
begin
 perform 1 from public.profiles where id=u for update;
 select autor_id into o from public.fanfic_historias where id=h for update;
 if not exists(select from public.fanfic_equipos where obra=h and activo) then raise exception 'Equipo no disponible';end if;
 if a in ('invitar','solicitar') then
  if (select count(*) from public.fanfic_invitaciones where obra=h)>=5000 then raise exception 'Revisá el archivo de invitaciones';end if;
  if a='invitar' then perform public.ff10_acceso(h,'propietario'); m:=v;
  else
   if not exists(select from public.fanfic_equipos e join public.fanfic_historias s on s.id=e.obra where obra=h and abierto and public.ff10_visible(h)) then raise exception 'Solicitudes cerradas';end if;
   v:=o;m:=u;
  end if;
  if not exists(select from public.administradores where user_id=v) or u=v or public.fanfic_social_bloqueo(u,v) or public.ff10_rol(h,m) is not null then raise exception 'Destino inválido';end if;
  if (select count(*) from public.fanfic_invitaciones where emisor=u and clase=a and creado>now()-interval '24 hours') >= (case a when 'invitar' then 10 else 5 end) then raise exception 'Límite diario';end if;
  update public.fanfic_invitaciones set estado='vencida' where obra=h and estado='pendiente' and vence<=now();
  if (select count(*) from public.fanfic_invitaciones where obra=h and estado='pendiente')>=15 then raise exception 'Límite pendiente';end if;
  insert into public.fanfic_invitaciones(obra,emisor,destino,clase,rol) values(h,u,v,a,p->>'rol') returning * into i;
 else
  select * into i from public.fanfic_invitaciones where obra=h and id=(p->>'id')::uuid and estado='pendiente' and vence>clock_timestamp() and clase<>'transferir' for update;
  if i.id is null or i.emisor is null or i.destino is null or (case when a='cancelar' then i.emisor else i.destino end)<>u or a not in ('aceptar','rechazar','cancelar') then raise exception 'Invitación no disponible';end if;
  if a='aceptar' then
   m:=case when i.clase='invitar' then i.destino else i.emisor end;
   perform pg_advisory_xact_lock(hashtextextended(m::text,11));
   if i.clase='solicitar' and (not public.ff10_visible(h) or not exists(select from public.fanfic_equipos where obra=h and abierto)) then raise exception 'Solicitudes cerradas';end if;
   if not exists(select from public.administradores where user_id=m) or m=o or o not in(i.emisor,i.destino) or public.fanfic_social_bloqueo(m,o) then raise exception 'Destino inválido';end if;
   if (select count(*) from public.fanfic_integrantes where obra=h)>=7 or (select count(*) from public.fanfic_integrantes where usuario=m)>=20 then raise exception 'Equipo completo';end if;
   insert into public.fanfic_integrantes values(h,m,i.rol,false);
  end if;
  update public.fanfic_invitaciones set estado=a where id=i.id;
 end if;
 return i.id;
end $$;
revoke all on function public.fanfic_invitacion_gestionar from public,anon,authenticated;
grant execute on function public.fanfic_invitacion_gestionar to authenticated;
alter table public.fanfic_capitulos add revision_equipo bigint not null default 1;
create function public.ff10_incrementar() returns trigger language plpgsql set search_path='' as $$
begin new.revision_equipo:=old.revision_equipo+1;return new;end $$;
revoke all on function public.ff10_incrementar from public,anon,authenticated;
create trigger ff10_revision before update on public.fanfic_capitulos for each row execute function public.ff10_incrementar();
create table public.fanfic_asignaciones(
 obra uuid not null,usuario uuid not null,cap uuid not null,desde timestamptz not null default clock_timestamp(),
 primary key(obra,usuario,cap),foreign key(obra,usuario) references public.fanfic_integrantes on delete cascade,
 foreign key(cap,obra) references public.fanfic_capitulos(id,historia_id) on delete cascade);
alter table public.fanfic_asignaciones enable row level security;
revoke all on public.fanfic_asignaciones from public,anon,authenticated;
create index ff10_cap on public.fanfic_asignaciones(cap);
create table public.fanfic_contribuciones(
 id bigint generated always as identity primary key,obra uuid not null references public.fanfic_equipos,
 actor uuid references public.profiles on delete set null,evento text not null,cap uuid references public.fanfic_capitulos on delete set null,
 fecha timestamptz not null default clock_timestamp());
alter table public.fanfic_contribuciones enable row level security;
revoke all on public.fanfic_contribuciones from public,anon,authenticated;
create index ff10_historial on public.fanfic_contribuciones(obra,id desc);
create function public.ff10_evento(h uuid,e text,c uuid default null) returns void language plpgsql set search_path='' as $$
begin
 if e not in ('disolver','salir','expulsar','credito') and exists(select from public.fanfic_contribuciones where obra=h offset 49999) then raise exception 'Archivo completo';end if;
 insert into public.fanfic_contribuciones(obra,actor,evento,cap) values(h,public.ff10_actor(),e,c);
end $$;
revoke all on function public.ff10_evento from public,anon,authenticated;
create function public.fanfic_contribuciones_consultar(p jsonb) returns setof public.fanfic_contribuciones language plpgsql security definer set search_path='' as $$
declare h uuid:=p->>'obra';r text:=public.ff10_acceso(h);
begin
 return query select * from public.fanfic_contribuciones z where obra=h and
 (actor is null or not public.fanfic_social_bloqueo(auth.uid(),actor)) and
 (cap is null or r='propietario' or exists(select from public.fanfic_asignaciones a where a.cap=z.cap and a.usuario=auth.uid() and a.desde<=z.fecha))
 order by id desc limit 20 offset greatest(0,(p->>'desde')::int);
end $$;
revoke all on function public.fanfic_contribuciones_consultar from public,anon,authenticated;
grant execute on function public.fanfic_contribuciones_consultar to authenticated;
create function public.fanfic_asignacion_gestionar(p jsonb) returns void language plpgsql security definer set search_path='' as $$
declare h uuid:=p->>'obra';c uuid:=p->>'cap';v uuid:=p->>'usuario';
begin
 perform public.ff10_acceso(h,'propietario');
 if p->>'accion'='asignar' and public.ff10_rol(h,v) is not null then
  insert into public.fanfic_asignaciones(obra,usuario,cap) values(h,v,c);
 elsif p->>'accion'='quitar' then
  delete from public.fanfic_asignaciones where obra=h and usuario=v and cap=c;
  if not found then raise exception 'Asignación inexistente';end if;
 else raise exception 'Asignación inválida';end if;
 perform public.ff10_evento(h,p->>'accion',c);
end $$;
revoke all on function public.fanfic_asignacion_gestionar from public,anon,authenticated;
grant execute on function public.fanfic_asignacion_gestionar to authenticated;
create function public.ff10_cap(h uuid,k uuid) returns public.fanfic_capitulos language plpgsql set search_path='' as $$
declare r text:=public.ff10_acceso(h);c public.fanfic_capitulos;
begin
 select x.* into c from public.fanfic_capitulos x join public.fanfic_historias s on s.id=x.historia_id
 where x.id=k and s.id=h and x.estado='borrador' and not x.moderado and s.visibilidad in ('publicada','borrador') and s.programada is null
 and (r='propietario' or exists(select from public.fanfic_asignaciones where cap=k and usuario=auth.uid())) for update of x;
 if c.id is null then raise exception 'Capítulo no disponible';end if;
 return c;
end $$;
revoke all on function public.ff10_cap from public,anon,authenticated;
create function public.fanfic_editorial_capitulo(p jsonb) returns jsonb language plpgsql security definer set search_path='' as $$
declare h uuid:=p->>'obra';k uuid:=p->>'cap';r text:=public.ff10_acceso(h);c public.fanfic_capitulos;
 d jsonb:=p->'documento';a text:=p->>'accion'; plano text;
begin
 if a<>'crear' then c:=public.ff10_cap(h,k);end if;
 if a='versiones' and r in ('editor','coautor','propietario') then
  return (select coalesce(jsonb_agg(v order by v.fecha desc),'[]') from public.fanfic_versiones v where v.capitulo=k
   and (r='propietario' or exists(select from public.fanfic_asignaciones l where l.cap=k and l.usuario=auth.uid() and l.desde<=v.fecha)));
 end if;
 if a='leer' then return jsonb_build_object('titulo',c.titulo,'contenido',c.contenido,'documento',c.documento,'version',c.revision_equipo);end if;
 if r not in ('propietario','coautor','editor') or p->>'yuri' is distinct from 'true' then raise exception 'Permiso o confirmación Yuri/GL pendiente';end if;
 plano:=public.fanfic_validar_documento(d);
 if a='crear' and r='coautor' and exists(select from public.fanfic_historias where id=h and visibilidad in ('publicada','borrador') and programada is null) then
  insert into public.fanfic_capitulos(historia_id,titulo,contenido,documento,orden)
  select h,p->>'titulo',plano,d,coalesce(max(orden),0)+1 from public.fanfic_capitulos where historia_id=h returning id into k;
  insert into public.fanfic_asignaciones(obra,usuario,cap) values(h,auth.uid(),k);
 elsif a='guardar' then
  if c.revision_equipo is distinct from (p->>'version')::bigint then raise exception 'Versión desactualizada. Revisá los cambios';end if;
  insert into public.fanfic_versiones(capitulo,titulo,contenido,documento) values(k,c.titulo,c.contenido,c.documento);
  delete from public.fanfic_versiones where id in(select id from public.fanfic_versiones where capitulo=k order by fecha desc offset 8);
  update public.fanfic_capitulos set titulo=p->>'titulo',contenido=plano,updated_at=clock_timestamp() where id=k;
  update public.fanfic_capitulos set documento=d where id=k;
 else raise exception 'Acción inválida';end if;
 update public.fanfic_historias set version=version+1,updated_at=clock_timestamp() where id=h;
 perform public.ff10_evento(h,a,k);
 return jsonb_build_object('cap',k,'version',(select revision_equipo from public.fanfic_capitulos where id=k));
end $$;
revoke all on function public.fanfic_editorial_capitulo from public,anon,authenticated;
grant execute on function public.fanfic_editorial_capitulo to authenticated;
create table public.fanfic_revisiones(
 id uuid primary key default gen_random_uuid(), obra uuid not null references public.fanfic_equipos,
 cap uuid not null, autor uuid references public.profiles on delete set null,
 texto text not null check(length(trim(texto)) between 1 and 2000),
 base bigint,estado text not null default 'pendiente',fecha timestamptz not null default clock_timestamp(),

 foreign key(cap,obra) references public.fanfic_capitulos(id,historia_id) on delete cascade);
alter table public.fanfic_revisiones enable row level security;
revoke all on public.fanfic_revisiones from public,anon,authenticated;
create index ff10_0 on public.fanfic_revisiones(obra,cap,fecha desc,id);
create table public.fanfic_propuestas(
 id uuid primary key default gen_random_uuid(), obra uuid not null references public.fanfic_equipos,
 cap uuid not null, autor uuid references public.profiles on delete set null,
 texto text not null check(length(trim(texto)) between 1 and 16384),
 base bigint,estado text not null default 'pendiente',fecha timestamptz not null default clock_timestamp(),
 check(octet_length(texto)<=16384),
 foreign key(cap,obra) references public.fanfic_capitulos(id,historia_id) on delete cascade);
alter table public.fanfic_propuestas enable row level security;
revoke all on public.fanfic_propuestas from public,anon,authenticated;
create index ff10_1 on public.fanfic_propuestas(obra,cap,fecha desc,id);
create table public.fanfic_comentarios_editoriales(
 id uuid primary key default gen_random_uuid(), obra uuid not null references public.fanfic_equipos,
 cap uuid not null, autor uuid references public.profiles on delete set null,
 texto text not null check(length(trim(texto)) between 1 and 2000),
 base bigint,estado text not null default 'pendiente',fecha timestamptz not null default clock_timestamp(),
 padre uuid references public.fanfic_comentarios_editoriales on delete cascade,
 foreign key(cap,obra) references public.fanfic_capitulos(id,historia_id) on delete cascade);
alter table public.fanfic_comentarios_editoriales enable row level security;
revoke all on public.fanfic_comentarios_editoriales from public,anon,authenticated;
create index ff10_2 on public.fanfic_comentarios_editoriales(obra,cap,fecha desc,id);
create table public.fanfic_tareas(
 id uuid primary key default gen_random_uuid(), obra uuid not null references public.fanfic_equipos,
 cap uuid , autor uuid references public.profiles on delete set null,
 texto text not null check(length(trim(texto)) between 1 and 2000),
 base bigint,estado text not null default 'pendiente',fecha timestamptz not null default clock_timestamp(),
 responsable uuid references public.profiles on delete set null,vence timestamptz not null,
 foreign key(cap,obra) references public.fanfic_capitulos(id,historia_id) on delete cascade);
alter table public.fanfic_tareas enable row level security;
revoke all on public.fanfic_tareas from public,anon,authenticated;
create index ff10_pendientes on public.fanfic_tareas(responsable,vence,id) where estado='pendiente';
create index ff10_3 on public.fanfic_tareas(obra,cap,fecha desc,id);

create function public.ff10_flujo(p jsonb,t text) returns jsonb language plpgsql set search_path='' as $$
declare h uuid:=p->>'obra';k uuid:=p->>'cap';u uuid:=public.ff10_actor();r text:=public.ff10_acceso(h);
 a text:=p->>'accion';v uuid:=p->>'usuario';x uuid:=p->>'id';b uuid:=p->>'padre';z record;
 c public.fanfic_capitulos; n int;res jsonb; manager boolean:=r in ('coautor','editor','propietario');
begin
 if t<>'tareas' then c:=public.ff10_cap(h,k);else k:=null;end if;
 if a='lista' then
  execute format('select coalesce(jsonb_agg(s),''[]'') from (select * from public.fanfic_%I where obra=$1 and %s and (autor is null or not public.fanfic_social_bloqueo(auth.uid(),autor)) order by fecha desc,id limit 20 offset greatest(0,$3)) s',t,case when k is null then 'cap is null' else 'cap=$2' end)
  into res using h,k,(p->>'desde')::int;return res;
 end if;
 if a='crear' then
  execute format('select count(*) from public.fanfic_%I where obra=$1',t) into n using h;
  if n>=10000 then raise exception 'Archivo completo. Revisá antes de continuar';end if;
  if t='tareas' then
   if not manager or public.ff10_rol(h,v) is null or public.fanfic_social_bloqueo(u,v) then raise exception 'Responsable inválido';end if;
   if (select count(*) from public.fanfic_tareas where obra=h and estado='pendiente')>=100 then raise exception 'Máximo 100 tareas';end if;
   insert into public.fanfic_tareas(obra,autor,texto,responsable,vence) values(h,u,p->>'texto',v,(p->>'vence')::timestamptz) returning id into x;
  elsif t='comentarios_editoriales' then
   if b is not null and not exists(select from public.fanfic_comentarios_editoriales where id=b and cap=k and padre is null and not public.fanfic_social_bloqueo(u,autor)) then raise exception 'Hilo inválido';end if;
   insert into public.fanfic_comentarios_editoriales(obra,cap,autor,texto,padre) values(h,k,u,p->>'texto',b) returning id into x;
  else
   if c.revision_equipo is distinct from (p->>'version')::bigint then raise exception 'Versión desactualizada';end if;
   if t='revisiones' and not manager or r='beta' then raise exception 'Sin permiso';end if;
   execute format('select count(*) from public.fanfic_%I where cap=$1 and estado=''pendiente''',t) into n using k;
   if n>=30 then raise exception 'Máximo 30 pendientes';end if;
   execute format('insert into public.fanfic_%I(obra,cap,autor,texto,base) values($1,$2,$3,$4,$5) returning id',t) into x using h,k,u,p->>'texto',c.revision_equipo;
  end if;
 else
  execute format('select * from public.fanfic_%I where obra=$1 and cap is not distinct from $2 and id=$3 and estado=''pendiente'' for update',t) into z using h,k,x;
  if z.id is null or public.fanfic_social_bloqueo(u,z.autor) then raise exception 'Elemento no disponible';end if;
  if t='tareas' then
   if a is distinct from 'completar' or (not manager and z.responsable is distinct from u) then raise exception 'Sin permiso';end if;
  elsif t='comentarios_editoriales' then
   if a is distinct from 'resolver' or (not manager and z.autor is distinct from u) then raise exception 'Sin permiso';end if;
  elsif t='revisiones' then
   if a is null or a not in ('aprobar','corregir') or r not in ('propietario','editor') or z.autor=u then raise exception 'Revisión independiente requerida';end if;
   if z.base<>c.revision_equipo then raise exception 'Versión desactualizada';end if;
  elsif a='retirar' and z.autor=u then null;
  elsif a in ('aceptar','rechazar') and manager then
   if a='aceptar' then
    if z.base<>c.revision_equipo then raise exception 'Versión desactualizada';end if;
    -- La propuesta se incorpora como párrafo, sin interpretar HTML.
    res:=jsonb_set(coalesce(c.documento,jsonb_build_object('tipo','Capítulo','volumen','','parte','','inicio','','fin','','ops',jsonb_build_array(jsonb_build_object('insert',c.contenido||chr(10))))),
     '{ops}',coalesce(c.documento->'ops',jsonb_build_array(jsonb_build_object('insert',c.contenido||chr(10))))||jsonb_build_array(jsonb_build_object('insert',z.texto||chr(10))));
    perform public.fanfic_editorial_capitulo(jsonb_build_object('obra',h,'cap',k,'accion','guardar','titulo',c.titulo,'version',z.base,'documento',res,'yuri',p->'yuri'));
   end if;
  else raise exception 'Sin permiso';end if;
  execute format('update public.fanfic_%I set estado=$1 where id=$2',t) using a,x;
 end if;
 perform public.ff10_evento(h,t||' · '||a,k);
 return to_jsonb(x);
end $$;
revoke all on function public.ff10_flujo from public,anon,authenticated;
create function public.fanfic_revision_gestionar(p jsonb) returns jsonb language sql security definer set search_path='' as $$select public.ff10_flujo(p,'revisiones')$$;
revoke all on function public.fanfic_revision_gestionar from public,anon,authenticated;
grant execute on function public.fanfic_revision_gestionar to authenticated;
create function public.fanfic_propuesta_gestionar(p jsonb) returns jsonb language sql security definer set search_path='' as $$select public.ff10_flujo(p,'propuestas')$$;
revoke all on function public.fanfic_propuesta_gestionar from public,anon,authenticated;
grant execute on function public.fanfic_propuesta_gestionar to authenticated;
create function public.fanfic_editorial_comentar(p jsonb) returns jsonb language sql security definer set search_path='' as $$select public.ff10_flujo(p,'comentarios_editoriales')$$;
revoke all on function public.fanfic_editorial_comentar from public,anon,authenticated;
grant execute on function public.fanfic_editorial_comentar to authenticated;
create function public.fanfic_tarea_gestionar(p jsonb) returns jsonb language sql security definer set search_path='' as $$select public.ff10_flujo(p,'tareas')$$;
revoke all on function public.fanfic_tarea_gestionar from public,anon,authenticated;
grant execute on function public.fanfic_tarea_gestionar to authenticated;
create function public.fanfic_perfil_literario(p jsonb) returns jsonb language plpgsql security definer set search_path='' as $$
declare u uuid:=public.ff10_actor();v uuid:=coalesce((p->>'usuario')::uuid,u);z public.fanfic_perfiles_literarios;
begin
 if p->>'accion'='guardar' then
  if v<>u or octet_length(p::text)>16384 then raise exception 'Perfil inválido';end if;
  perform 1 from public.profiles where id=u for update;
  if coalesce((select revision from public.fanfic_perfiles_literarios where usuario=u),0) is distinct from (p->>'revision')::bigint then raise exception 'Versión desactualizada';end if;
  insert into public.fanfic_perfiles_literarios values(u,p->>'alias',coalesce(p->>'bio',''),
   array(select jsonb_array_elements_text(p->'generos')),array(select jsonb_array_elements_text(p->'especialidades')),
   coalesce((p->>'visible')::boolean,false),coalesce((p->>'disponible')::boolean,false),coalesce((p->>'estadisticas')::boolean,false),1)
  on conflict(usuario) do update set alias=excluded.alias,bio=excluded.bio,generos=excluded.generos,especialidades=excluded.especialidades,
   visible=excluded.visible,disponible=excluded.disponible,estadisticas=excluded.estadisticas,revision=fanfic_perfiles_literarios.revision+1;
 end if;
 select * into z from public.fanfic_perfiles_literarios where usuario=v and (v=u or visible and not public.fanfic_social_bloqueo(u,v));
 if not found then return null;end if;
 return to_jsonb(z)||jsonb_build_object('obras',(select jsonb_agg(s) from
 (select id,titulo from public.fanfic_historias where autor_id=v and public.ff10_visible(id) order by id limit 20 offset greatest(0,(p->>'desde')::int)) s),
 'total',case when z.estadisticas then (select count(*) from public.fanfic_historias where autor_id=v and public.ff10_visible(id)) end,
 'creditos',(select jsonb_agg(w) from (select s.id,s.titulo,m.rol from public.fanfic_integrantes m join public.fanfic_historias s on s.id=m.obra
 where m.usuario=v and m.credito and public.ff10_visible(s.id) and not public.fanfic_social_bloqueo(s.autor_id,u) order by s.id limit 20 offset greatest(0,(p->>'desde')::int))w),
 'sigo',exists(select from public.fanfic_seguimientos_escritores where usuario_id=u and escritor_id=v));
end $$;
revoke all on function public.fanfic_perfil_literario from public,anon,authenticated;
grant execute on function public.fanfic_perfil_literario to authenticated;
create function public.fanfic_escritores_buscar(p jsonb) returns table(usuario uuid,alias text,disponible boolean) language plpgsql security definer set search_path='' as $$
declare u uuid:=public.ff10_actor();
begin
 return query select f.usuario,f.alias,f.disponible from public.fanfic_perfiles_literarios f
 where visible and not public.fanfic_social_bloqueo(u,f.usuario) and strpos(lower(f.alias||' '||array_to_string(generos||especialidades,' ')),lower(coalesce(p->>'q','')))>0
 order by f.alias,f.usuario limit 20 offset greatest(0,(p->>'desde')::int);
end $$;
revoke all on function public.fanfic_escritores_buscar from public,anon,authenticated;
grant execute on function public.fanfic_escritores_buscar to authenticated;
create function public.fanfic_equipo_consultar(p jsonb) returns jsonb language plpgsql security definer set search_path='' as $$
declare u uuid:=public.ff10_actor();h uuid:=p->>'obra'; r text; d int:=greatest(0,(p->>'desde')::int);
begin
 if h is null then
 return jsonb_build_object('equipos',(select jsonb_agg(x) from (
 select s.id,s.titulo,e.activo,e.abierto,case when s.autor_id=u then 'propietario' else m.rol end rol
 from public.fanfic_historias s left join public.fanfic_equipos e on e.obra=s.id left join public.fanfic_integrantes m on m.obra=s.id and m.usuario=u
 where (s.autor_id=u or m.usuario=u or e.abierto and e.activo and public.ff10_visible(s.id)) and not public.fanfic_social_bloqueo(u,s.autor_id)
 order by (s.autor_id=u or m.usuario is not null) desc,s.id limit 20 offset d)x),
 'tareas',(select jsonb_agg(y) from (select t.id,t.obra,t.texto,t.vence from public.fanfic_tareas t
 where t.responsable=u and t.autor<>u and t.estado='pendiente' and public.ff10_rol(t.obra,u) is not null
 and not public.fanfic_social_bloqueo(t.autor,u) order by t.vence,t.id limit 20 offset d)y),
 'avisos',(select jsonb_agg(x) from (select i.*,s.titulo from public.fanfic_invitaciones i join public.fanfic_historias s on s.id=i.obra
 where (i.clase<>'solicitar' or s.autor_id=u or public.ff10_visible(i.obra)) and u in(emisor,i.destino) and emisor is not null and i.destino is not null and not public.fanfic_social_bloqueo(emisor,i.destino)
 and estado='pendiente' and vence>now() order by creado desc limit 20 offset d)x));
 end if;
 r:=public.ff10_acceso(h);
 return jsonb_build_object('rol',r,'ficha',(select jsonb_build_object('sinopsis',sinopsis,'version',version) from public.fanfic_historias where id=h and visibilidad='borrador' and r='coautor'),'equipo',(select to_jsonb(e) from public.fanfic_equipos e where obra=h),
 'miembros',(select jsonb_agg(x) from (select m.*,f.alias from (
 select autor_id usuario,'propietario' rol,false credito from public.fanfic_historias where id=h
 union all select usuario,rol,credito from public.fanfic_integrantes where obra=h)m left join public.fanfic_perfiles_literarios f on f.usuario=m.usuario and f.visible
 where not public.fanfic_social_bloqueo(u,m.usuario))x),
 'capitulos',(select jsonb_agg(x) from (select c.id,c.titulo,c.orden,array_agg(a.usuario) asignados from public.fanfic_capitulos c
 left join public.fanfic_asignaciones a on a.cap=c.id and (r='propietario' or a.usuario=u)
 where c.historia_id=h and c.estado='borrador' and not c.moderado and (r='propietario' or a.usuario=u)
 group by c.id order by c.orden limit 20 offset d)x));
end $$;
revoke all on function public.fanfic_equipo_consultar from public,anon,authenticated;
grant execute on function public.fanfic_equipo_consultar to authenticated;
create function public.fanfic_integrante_gestionar(p jsonb) returns void language plpgsql security definer set search_path='' as $$
declare h uuid:=p->>'obra';v uuid:=p->>'usuario';u uuid:=public.ff10_actor();a text:=p->>'accion';
begin
 perform 1 from public.fanfic_historias where id=h for update;
 perform public.ff10_actor();
 if a in ('salir','credito') then
  if a='salir' then delete from public.fanfic_integrantes where obra=h and usuario=u;
  else update public.fanfic_integrantes set credito=(p->>'credito')::boolean where obra=h and usuario=u;end if;
  if not found then raise exception 'Integrante inexistente';end if;
  v:=u;
 else
  perform public.ff10_acceso(h,'propietario');
  if a='disolver' then
   update public.fanfic_equipos set abierto=false,activo=false where obra=h;
   delete from public.fanfic_integrantes where obra=h;
  elsif a='expulsar' then delete from public.fanfic_integrantes where obra=h and usuario=v;
  elsif a='rol' then
   update public.fanfic_integrantes set rol=p->>'rol',credito=false where obra=h and usuario=v;
   delete from public.fanfic_asignaciones where obra=h and usuario=v;
  else raise exception 'Acción inválida';end if;
 end if;
 update public.fanfic_invitaciones set estado='cancelar' where obra=h and estado='pendiente' and (a='disolver' or v in(emisor,destino));
 perform public.ff10_evento(h,a);
end $$;
revoke all on function public.fanfic_integrante_gestionar from public,anon,authenticated;
grant execute on function public.fanfic_integrante_gestionar to authenticated;
create unique index ff10_traspaso on public.fanfic_invitaciones(obra) where clase='transferir' and estado='pendiente';
create function public.fanfic_transferencia_gestionar(p jsonb) returns uuid language plpgsql security definer set search_path='' as $$
declare h uuid:=p->>'obra';u uuid:=public.ff10_actor();v uuid:=p->>'usuario';a text:=p->>'accion';
 i public.fanfic_invitaciones;s public.fanfic_historias; token jsonb:=nullif(current_setting('request.jwt.claims',true),'')::jsonb;
begin
 select * into s from public.fanfic_historias where id=h for update;
 if a in ('cancelar','rechazar','aceptar') then
  select * into i from public.fanfic_invitaciones where obra=h and clase='transferir' and estado='pendiente' and id=(p->>'id')::uuid and emisor=s.autor_id and vence>clock_timestamp() for update;
  if i.id is null or u is distinct from (case when a='cancelar' then i.emisor else i.destino end) then raise exception 'Transferencia no disponible';end if;
  if a<>'aceptar' then update public.fanfic_invitaciones set estado=a where id=i.id;return i.id;end if;
  v:=u;
 elsif a='transferir' then perform public.ff10_acceso(h,'propietario');
 else raise exception 'Acción inválida';end if;
 if token->>'sub' is distinct from u::text or not exists(select from jsonb_array_elements(token->'amr') x where x->>'method' in ('password','totp')
 and to_timestamp((x->>'timestamp')::double precision) between clock_timestamp()-interval '5 minutes' and clock_timestamp()) then raise exception 'Iniciá sesión nuevamente para confirmar';end if;
 perform pg_advisory_xact_lock(hashtextextended(v::text,10));
 if public.ff10_rol(h,v) is distinct from 'coautor' or s.programada is not null or s.visibilidad<>'publicada'
 or (select count(*) from public.administradores where user_id in(v,s.autor_id))<>2
 or (select count(*) from public.fanfic_escritores where user_id in(v,s.autor_id) and habilitado and not bloqueado)<>2
 or exists(select from public.fanfic_capitulos c where historia_id=h and (estado<>'publicado' or moderado or exists(select from public.fanfic_versiones where capitulo=c.id)))
 or exists(select from public.fanfic_apuntes where historia_id=h) or exists(select from public.fanfic_objetivos where historia_id=h)
 or (select count(*) from public.fanfic_equipos e join public.fanfic_historias z on z.id=e.obra where z.autor_id=v and activo)>=10
 or (select count(*) from public.fanfic_integrantes where usuario=s.autor_id)>=20 then raise exception 'Transferencia protegida por dependencias o permisos';end if;
 if a='transferir' then
  if (select count(*) from public.fanfic_invitaciones where obra=h and estado='pendiente' and vence>now())>=15 then raise exception 'Límite pendiente';end if;
  if (select count(*) from public.fanfic_invitaciones where obra=h)>=5000 then raise exception 'Archivo completo';end if;
  update public.fanfic_invitaciones set estado='vencida' where obra=h and estado='pendiente' and vence<=now();
  insert into public.fanfic_invitaciones(obra,emisor,destino,clase,rol,vence) values(h,u,v,a,'coautor',now()+interval '72 hours') returning * into i;
 else
  perform pg_advisory_xact_lock(hashtextextended(s.autor_id::text,11));
  if (select count(*) from public.fanfic_integrantes where usuario=s.autor_id)>=20 then raise exception 'Límite de equipos';end if;
  update public.fanfic_invitaciones set estado=case when id=i.id then 'aceptar' else 'cancelar' end where obra=h and estado='pendiente';
  delete from public.fanfic_integrantes where obra=h and usuario=v;
  insert into public.fanfic_integrantes values(h,s.autor_id,'coautor',false);
  update public.fanfic_historias set autor_id=v,version=version+1 where id=h;
 end if;
 perform public.ff10_evento(h,'Transferencia · '||a);
 return i.id;
end $$;
revoke all on function public.fanfic_transferencia_gestionar from public,anon,authenticated;
grant execute on function public.fanfic_transferencia_gestionar to authenticated;
