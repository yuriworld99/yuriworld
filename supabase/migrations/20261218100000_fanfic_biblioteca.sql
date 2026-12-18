-- Ejecutar en una única transacción administrada por el instalador.
set local lock_timeout='3s';
set local statement_timeout='30s';

create table public.fanfic_preferencias_lectura(
 usuario_id uuid primary key references public.profiles on delete cascade,
 historial_activo boolean not null default false,
 sincronizacion_activa boolean not null default false,
 generacion_historial bigint not null default 0,
 generacion_progreso bigint not null default 0,
 version bigint not null default 0 check(version>=0)
);
create table public.fanfic_biblioteca(
 usuario_id uuid references public.profiles on delete cascade,
 historia_id uuid references public.fanfic_historias on delete cascade,
 estado text not null default 'pendiente' check(estado in ('pendiente','en_curso','completada','pausada','abandonada')),
 favorita boolean not null default false,
 leer_mas_tarde boolean not null default false,
 incorporada_el timestamptz not null default clock_timestamp(),
 actualizada_el timestamptz not null default clock_timestamp(),
 version bigint not null check(version>0),
 primary key(usuario_id,historia_id)
);
create index ff8_obra on public.fanfic_biblioteca(historia_id);
create index ff8_fecha on public.fanfic_biblioteca(usuario_id,incorporada_el desc,historia_id);

create table public.fanfic_progreso(
 usuario_id uuid references public.profiles on delete cascade,
 historia_id uuid not null,
 capitulo_id uuid,
 posicion integer check(posicion between 0 and 10000),
 completado boolean not null default false,
 revision_contenido timestamptz,
 marca bigint,
 ultima_visita timestamptz,
 version bigint not null check(version>0),
 primary key(usuario_id,capitulo_id),
 foreign key(capitulo_id,historia_id) references public.fanfic_capitulos(id,historia_id) on delete cascade,
 check(posicion is not null or ultima_visita is not null),
 check(case when posicion is null then not completado and marca is null and revision_contenido is null
       else marca is not null and revision_contenido is not null end)
);
create index ff8_cap on public.fanfic_progreso(capitulo_id);
create index ff8_retomar on public.fanfic_progreso(usuario_id,historia_id,marca desc);
create index ff8_visitas on public.fanfic_progreso(usuario_id,ultima_visita desc,capitulo_id) where ultima_visita is not null;

create table public.fanfic_colecciones(
 usuario_id uuid references public.profiles on delete cascade,
 id uuid default gen_random_uuid(),
 nombre text not null check(length(btrim(nombre)) between 1 and 60),
 descripcion text not null default '' check(length(descripcion)<=300),
 orden bigint not null,
 version bigint not null check(version>0),
 primary key(usuario_id,id),
 unique(usuario_id,orden) deferrable initially immediate
);
create unique index ff8_nombre on public.fanfic_colecciones(usuario_id,lower(btrim(nombre)));
create table public.fanfic_coleccion_historias(
 usuario_id uuid, coleccion_id uuid, historia_id uuid,
 orden bigint not null,
 primary key(usuario_id,coleccion_id,historia_id),
 foreign key(usuario_id,coleccion_id) references public.fanfic_colecciones on delete cascade,
 foreign key(usuario_id,historia_id) references public.fanfic_biblioteca on delete cascade,
 unique(usuario_id,coleccion_id,orden) deferrable initially immediate
);
create index ff8_miembro on public.fanfic_coleccion_historias(usuario_id,historia_id);
do $$
declare t text;
begin
 foreach t in array array['preferencias_lectura','biblioteca','progreso','colecciones','coleccion_historias'] loop
  execute format('alter table public.fanfic_%s enable row level security',t);
  execute format('revoke all on public.fanfic_%s from public,anon,authenticated',t);
 end loop;
end $$;

-- Una barrera por lector para todas las mutaciones, incluso borrados sin filas.
create function public.ff8_reservar(v bigint) returns uuid language plpgsql set search_path='' as $$
declare u uuid:=auth.uid();
begin
 if u is null or public.es_administrador() is not true then raise insufficient_privilege; end if;
 insert into public.fanfic_preferencias_lectura(usuario_id) values(u) on conflict do nothing;
 update public.fanfic_preferencias_lectura set version=version+1 where usuario_id=u and version=v;
 if not found then raise exception 'Versión desactualizada. Volvé a consultar'; end if;
 return u;
end $$;

create function public.fanfic_biblioteca_disponible(u uuid,h uuid,c uuid default null)
returns boolean language sql stable set search_path='' as $$
 select exists(select from public.fanfic_historias a join public.fanfic_capitulos b on b.historia_id=a.id
 where a.id=h and (c is null or b.id=c) and a.visibilidad='publicada'
 and (a.publicada_el is null or a.publicada_el<=now()) and a.ficha->'derivada'='true'::jsonb
 and not public.fanfic_social_bloqueo(u,a.autor_id)
 and b.estado='publicado' and not b.moderado and b.id is distinct from a.destino
 and (b.publicado_el is null or b.publicado_el<=now()))
$$;

create function public.fanfic_biblioteca_gestionar(p_version bigint,p_accion text,p_historia uuid default null,
 p_estado text default null,p_favorita boolean default null,p_tarde boolean default null,
 p_historial boolean default null,p_sincronizar boolean default null)
returns bigint language plpgsql security definer set search_path='' as $$
declare u uuid:=public.ff8_reservar(p_version); v bigint:=p_version+1;
begin
 case p_accion
 when 'preferencias' then
  update public.fanfic_preferencias_lectura set historial_activo=coalesce(p_historial,historial_activo),
   sincronizacion_activa=coalesce(p_sincronizar,sincronizacion_activa) where usuario_id=u;
 when 'retirar' then
  delete from public.fanfic_biblioteca where usuario_id=u and historia_id=p_historia;
 when 'guardar' then
  if not public.fanfic_biblioteca_disponible(u,p_historia) then raise insufficient_privilege; end if;
  insert into public.fanfic_biblioteca as b(usuario_id,historia_id,estado,favorita,leer_mas_tarde,version)
   values(u,p_historia,coalesce(p_estado,'pendiente'),coalesce(p_favorita,false),coalesce(p_tarde,false),v)
   on conflict(usuario_id,historia_id) do update set estado=coalesce(p_estado,b.estado),
   favorita=coalesce(p_favorita,b.favorita),leer_mas_tarde=coalesce(p_tarde,b.leer_mas_tarde),
   actualizada_el=clock_timestamp(),version=v;
 else raise invalid_parameter_value;
 end case;
 return v;
end $$;

create function public.fanfic_progreso_gestionar(p_version bigint,p_accion text,p_historia uuid default null,
 p_capitulo uuid default null,p_posicion integer default null,p_completado boolean default null,
 p_revision timestamptz default null)
returns bigint language plpgsql security definer set search_path='' as $$
declare u uuid:=public.ff8_reservar(p_version); v bigint:=p_version+1;
 f public.fanfic_preferencias_lectura; rev timestamptz;
begin
 select * into strict f from public.fanfic_preferencias_lectura where usuario_id=u;
 if p_accion in ('borrar_historial','borrar_progreso','vaciar_historial','vaciar_progreso') then
  if (left(p_accion,6)='vaciar' and (p_historia is not null or p_capitulo is not null))
    or (left(p_accion,6)='borrar' and p_historia is null) then raise invalid_parameter_value; end if;
  if p_accion in ('borrar_historial','vaciar_historial') then
   delete from public.fanfic_progreso where usuario_id=u and posicion is null
    and (p_historia is null or historia_id=p_historia) and (p_capitulo is null or capitulo_id=p_capitulo);
   update public.fanfic_progreso set ultima_visita=null,version=v where usuario_id=u and ultima_visita is not null
    and (p_historia is null or historia_id=p_historia) and (p_capitulo is null or capitulo_id=p_capitulo);
   update public.fanfic_preferencias_lectura set generacion_historial=v where usuario_id=u;
  else
   delete from public.fanfic_progreso where usuario_id=u and ultima_visita is null
    and (p_historia is null or historia_id=p_historia) and (p_capitulo is null or capitulo_id=p_capitulo);
   update public.fanfic_progreso set posicion=null,completado=false,revision_contenido=null,marca=null,version=v
    where usuario_id=u and posicion is not null and (p_historia is null or historia_id=p_historia)
    and (p_capitulo is null or capitulo_id=p_capitulo);
   update public.fanfic_preferencias_lectura set generacion_progreso=v where usuario_id=u;
  end if;
 elsif p_capitulo is null or not public.fanfic_biblioteca_disponible(u,p_historia,p_capitulo) then
  raise insufficient_privilege;
 elsif p_accion='visitar' and f.historial_activo then
  insert into public.fanfic_progreso(usuario_id,historia_id,capitulo_id,ultima_visita,version)
   values(u,p_historia,p_capitulo,clock_timestamp(),v) on conflict(usuario_id,capitulo_id)
   do update set ultima_visita=excluded.ultima_visita,version=v;
 elsif p_accion in ('guardar','importar','manual') and f.sincronizacion_activa then
  select updated_at into strict rev from public.fanfic_capitulos where id=p_capitulo and historia_id=p_historia;
  if p_posicion is null or rev is distinct from p_revision or
    (p_accion='manual' and p_completado is null) or (p_accion='guardar' and p_completado is not null)
    then raise invalid_parameter_value; end if;
  insert into public.fanfic_progreso as g(usuario_id,historia_id,capitulo_id,posicion,completado,revision_contenido,marca,version)
   values(u,p_historia,p_capitulo,p_posicion,coalesce(p_completado,false),rev,v,v)
   on conflict(usuario_id,capitulo_id) do update set posicion=p_posicion,
    completado=coalesce(p_completado,g.completado),revision_contenido=rev,marca=v,version=v
   where p_accion<>'importar' or g.posicion is null;
  if not found then raise exception 'Ya hay progreso'; end if;
 else raise invalid_parameter_value;
 end if;
 return v;
end $$;

create function public.fanfic_coleccion_gestionar(p_version bigint,p_accion text,p_id uuid default null,
 p_nombre text default null,p_descripcion text default null,p_historia uuid default null,p_otro uuid default null)
returns jsonb language plpgsql security definer set search_path='' as $$
declare u uuid:=public.ff8_reservar(p_version); v bigint:=p_version+1; k uuid:=p_id; a bigint; b bigint;
begin
 if p_accion='crear' then
  if (select count(*) from public.fanfic_colecciones where usuario_id=u)>=50 then raise exception 'Máximo de colecciones'; end if;
  insert into public.fanfic_colecciones(usuario_id,nombre,descripcion,orden,version)
   values(u,btrim(p_nombre),coalesce(p_descripcion,''),v,v) returning id into k;
 else
  select orden into strict a from public.fanfic_colecciones where usuario_id=u and id=k;
  case p_accion
  when 'eliminar' then delete from public.fanfic_colecciones where usuario_id=u and id=k;
  when 'editar' then update public.fanfic_colecciones set nombre=coalesce(btrim(p_nombre),nombre),
    descripcion=coalesce(p_descripcion,descripcion),version=v where usuario_id=u and id=k;
  when 'intercambiar' then
   select orden into strict b from public.fanfic_colecciones where usuario_id=u and id=p_otro;
   update public.fanfic_colecciones set orden=case when id=k then b else a end,version=v
    where usuario_id=u and id in (k,p_otro);
  when 'quitar' then
   delete from public.fanfic_coleccion_historias where usuario_id=u and coleccion_id=k and historia_id=p_historia;
  when 'agregar' then
   if not public.fanfic_biblioteca_disponible(u,p_historia) then raise insufficient_privilege; end if;
   insert into public.fanfic_coleccion_historias values(u,k,p_historia,v)
    on conflict(usuario_id,coleccion_id,historia_id) do nothing;
   if (select count(*) from public.fanfic_coleccion_historias where usuario_id=u and coleccion_id=k)>500
    then raise exception 'Máximo de historias'; end if;
  when 'ordenar' then
   if not public.fanfic_biblioteca_disponible(u,p_historia) or not public.fanfic_biblioteca_disponible(u,p_otro)
    then raise insufficient_privilege; end if;
   select orden into strict a from public.fanfic_coleccion_historias where usuario_id=u and coleccion_id=k and historia_id=p_historia;
   select orden into strict b from public.fanfic_coleccion_historias where usuario_id=u and coleccion_id=k and historia_id=p_otro;
   update public.fanfic_coleccion_historias set orden=case when historia_id=p_historia then b else a end
    where usuario_id=u and coleccion_id=k and historia_id in (p_historia,p_otro);
  else raise invalid_parameter_value;
  end case;
  if p_accion in ('agregar','quitar','ordenar') then
   update public.fanfic_colecciones set version=v where usuario_id=u and id=k;
  end if;
 end if;
 return jsonb_build_object('id',k,'version',v);
end $$;

create function public.fanfic_biblioteca_consultar(p_vista text default 'biblioteca',p_pagina int default 0,
 p_historia uuid default null,p_coleccion uuid default null,p_buscar text default '',p_estado text default null,
 p_genero text default null,p_etiqueta text default null,p_orden text default 'fecha',p_version bigint default null,
 p_capitulo uuid default null)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare u uuid:=auth.uid(); f public.fanfic_preferencias_lectura; r jsonb; salto int;
begin
 if u is null or public.es_administrador() is not true then raise insufficient_privilege; end if;
 if p_pagina is null or p_pagina not between 0 and 100000 or length(p_buscar)>150
 or length(p_genero)>100 or length(p_etiqueta)>100 or p_orden is null or
 p_orden not in ('fecha','titulo','lectura','actualizacion','manual') then raise invalid_parameter_value; end if;
 salto:=20*p_pagina;
 select * into f from public.fanfic_preferencias_lectura where usuario_id=u;
 if p_version is not null and p_version<>coalesce(f.version,0) then raise exception 'Versión desactualizada'; end if;
 if p_vista='colecciones' then
  select jsonb_agg(t order by orden) into r from (
   select id,nombre,descripcion,orden,version from public.fanfic_colecciones where usuario_id=u order by orden limit 20 offset salto
  ) t;
 elsif p_vista in ('capitulos','historial') then
  if p_vista='capitulos' and p_historia is null then raise invalid_parameter_value; end if;
  select jsonb_agg(t order by visita desc,case when p_vista='capitulos' then orden end,id) into r from (
   select c.id,c.historia_id,c.titulo,h.titulo historia,c.orden,c.updated_at revision,
    g.posicion,g.completado,g.revision_contenido<>c.updated_at editado,
    case when p_vista='historial' then g.ultima_visita end visita
   from public.fanfic_capitulos c join public.fanfic_historias h on h.id=c.historia_id
   left join public.fanfic_progreso g on g.usuario_id=u and g.capitulo_id=c.id
   where (p_historia is null or h.id=p_historia) and (p_capitulo is null or c.id=p_capitulo)
    and (p_vista='capitulos' or g.ultima_visita is not null)
    and h.visibilidad='publicada' and (h.publicada_el is null or h.publicada_el<=now())
    and h.ficha->'derivada'='true'::jsonb and not exists(select from public.bloqueos bl where bl.bloqueador_id=u and bl.bloqueado_id=h.autor_id)
    and not exists(select from public.bloqueos bl where bl.bloqueado_id=u and bl.bloqueador_id=h.autor_id)
    and c.estado='publicado' and not c.moderado and c.id is distinct from h.destino
    and (c.publicado_el is null or c.publicado_el<=now())
   order by visita desc,case when p_vista='capitulos' then c.orden end,c.id limit 20 offset salto
  ) t;
 elsif p_vista in ('biblioteca','favoritas','tarde','seguidas','pendientes','continuar','ficha') then
  if p_vista='ficha' and p_historia is null then raise invalid_parameter_value; end if;
  with candidatas as (
   select historia_id id from public.fanfic_biblioteca where usuario_id=u and p_vista in ('biblioteca','favoritas','tarde','pendientes')
   union select historia_id from public.fanfic_seguimientos_historias where usuario_id=u and p_vista in ('seguidas','pendientes')
   union select historia_id from public.fanfic_progreso where usuario_id=u and marca is not null and p_vista='continuar'
   union select p_historia where p_vista='ficha'
  ), obras as materialized (
   select h.id,h.titulo,h.estado_obra,h.destino,h.updated_at,b.estado,b.favorita,b.leer_mas_tarde,b.incorporada_el,
    s.usuario_id is not null seguida,m.orden
   from candidatas x join public.fanfic_historias h on h.id=x.id
   left join public.fanfic_biblioteca b on b.usuario_id=u and b.historia_id=h.id
   left join public.fanfic_seguimientos_historias s on s.usuario_id=u and s.historia_id=h.id
   left join public.fanfic_coleccion_historias m on m.usuario_id=u and m.coleccion_id=p_coleccion and m.historia_id=h.id
   where (p_historia is null or h.id=p_historia) and h.visibilidad='publicada'
    and (h.publicada_el is null or h.publicada_el<=now()) and h.ficha->'derivada'='true'::jsonb
    and not exists(select from public.bloqueos bl where bl.bloqueador_id=u and bl.bloqueado_id=h.autor_id)
    and not exists(select from public.bloqueos bl where bl.bloqueado_id=u and bl.bloqueador_id=h.autor_id)
    and (p_coleccion is null or m.orden is not null) and (p_estado is null or b.estado=p_estado)
    and (p_vista<>'favoritas' or b.favorita) and (p_vista<>'tarde' or b.leer_mas_tarde)
    and (coalesce(p_buscar,'')='' or strpos(public.fanfic_normalizar(h.titulo),public.fanfic_normalizar(p_buscar))>0)
    and (p_genero is null or exists(select from unnest(string_to_array(h.ficha->>'generos',',')) z
      where public.fanfic_normalizar(btrim(z))=public.fanfic_normalizar(p_genero)))
    and (p_etiqueta is null or exists(select from unnest(h.etiquetas) z
      where public.fanfic_normalizar(z)=public.fanfic_normalizar(p_etiqueta)))
  ), resumen as (
   select c.historia_id,count(*) total,count(*) filter(where not coalesce(g.completado,false)) pendientes,
    round(avg(case when g.completado then 10000 else least(coalesce(g.posicion,0),9999) end)/100,2) porcentaje,
    (array_agg(c.id order by c.orden) filter(where not coalesce(g.completado,false)))[1] siguiente,
    (array_agg(c.id order by g.marca desc) filter(where g.marca is not null))[1] ultimo,
    max(g.marca) lectura,max(c.publicado_el) publicacion
   from obras o join public.fanfic_capitulos c on c.historia_id=o.id
   left join public.fanfic_progreso g on g.usuario_id=u and g.capitulo_id=c.id
   where c.estado='publicado' and not c.moderado and c.id is distinct from o.destino
    and (c.publicado_el is null or c.publicado_el<=now()) group by c.historia_id
  ), pagina as (
   select o.id,o.titulo,o.estado_obra,o.estado,o.favorita,o.leer_mas_tarde,o.incorporada_el,o.seguida,
    d.total,d.pendientes,d.porcentaje,d.siguiente,d.ultimo,d.publicacion,
    row_number() over(order by
     case when p_orden='manual' then o.orden end,
     case when p_orden='titulo' then public.fanfic_normalizar(o.titulo) end,
     case when p_orden='lectura' then d.lectura end desc nulls last,
     case when p_orden='actualizacion' then greatest(d.publicacion,o.updated_at) end desc,
     case when p_orden='fecha' then o.incorporada_el end desc nulls last,o.id) n
   from obras o join resumen d on o.id=d.historia_id
   where (p_vista<>'pendientes' or d.pendientes>0) and (p_vista<>'continuar' or d.ultimo is not null)
   order by n limit 20 offset salto
  ) select jsonb_agg(to_jsonb(pagina)-'n' order by n) into r from pagina;
 else raise invalid_parameter_value;
 end if;
 return jsonb_build_object('version',coalesce(f.version,0),'historial',coalesce(f.historial_activo,false),
  'sincronizar',coalesce(f.sincronizacion_activa,false),'generacion_historial',coalesce(f.generacion_historial,0),
  'generacion_progreso',coalesce(f.generacion_progreso,0),'items',coalesce(r,'[]'::jsonb));
end $$;

do $$
declare fn regprocedure;
begin
 foreach fn in array array[
 'public.ff8_reservar(bigint)'::regprocedure,
 'public.fanfic_biblioteca_disponible(uuid,uuid,uuid)'::regprocedure,
 'public.fanfic_biblioteca_gestionar(bigint,text,uuid,text,boolean,boolean,boolean,boolean)'::regprocedure,
 'public.fanfic_coleccion_gestionar(bigint,text,uuid,text,text,uuid,uuid)'::regprocedure,
 'public.fanfic_progreso_gestionar(bigint,text,uuid,uuid,integer,boolean,timestamptz)'::regprocedure,
 'public.fanfic_biblioteca_consultar(text,integer,uuid,uuid,text,text,text,text,text,bigint,uuid)'::regprocedure] loop
  execute format('revoke all on function %s from public,anon,authenticated',fn);
  if (select prosecdef from pg_proc where oid=fn) then
   execute format('grant execute on function %s to authenticated',fn);
  end if;
 end loop;
end $$;
