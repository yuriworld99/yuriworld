-- Etapa 9. El ejecutor debe envolver el archivo completo en una transacción.
set local lock_timeout='3s';
set local statement_timeout='30s';

create table public.fanfic_apuntes(
 id uuid primary key default gen_random_uuid(),
 autor_id uuid not null references public.profiles(id) on delete cascade,
 historia_id uuid not null references public.fanfic_historias(id) on delete restrict,
 capitulo_id uuid,
 foreign key(capitulo_id,historia_id) references public.fanfic_capitulos(id,historia_id)
   on delete set null (capitulo_id),
 tipo text not null check(tipo in ('personaje','lugar','hito','nota')),
 titulo text not null check(length(btrim(titulo)) between 1 and 120 and length(titulo)<=120 and titulo ~ '[^[:space:]]'),
 contenido text not null default '' check(octet_length(contenido)<=16384),
 datos jsonb not null default '{}' check(jsonb_typeof(datos)='object' and octet_length(datos::text)<=4096
   and not jsonb_path_exists(datos,'$.* ? (@.type() != "string")')
   and (datos - case tipo when 'personaje' then array['motivacion','relaciones','personalidad']
      when 'lugar' then array['contexto','ambientacion'] when 'hito' then array['fecha'] else array[]::text[] end)='{}'),
 orden int not null default 0 check(orden between 0 and 1000000),
 version bigint not null default 1 check(version>0),
 created_at timestamptz not null default now(), updated_at timestamptz not null default now()
);
alter table public.fanfic_apuntes enable row level security;
revoke all on public.fanfic_apuntes from public,anon,authenticated;
create index ff9_orden on public.fanfic_apuntes(autor_id,historia_id,tipo,orden,id);
create index ff9_vinculo on public.fanfic_apuntes(historia_id,capitulo_id);

create table public.fanfic_objetivos(
 id uuid primary key default gen_random_uuid(),
 autor_id uuid not null references public.profiles(id) on delete cascade,
 historia_id uuid references public.fanfic_historias(id) on delete restrict,
 unidad text not null check(unidad in ('palabras','capitulos')),
 meta int not null check(meta between 1 and 10000000),
 valor_inicial bigint not null check(valor_inicial>=0),
 inicio date not null default (now() at time zone 'UTC')::date,
 fin date not null check(fin between inicio and inicio+365),
 estado text not null default 'activo' check(estado in ('activo','completado','archivado')),
 version bigint not null default 1 check(version>0),
 created_at timestamptz not null default now(), updated_at timestamptz not null default now()
);
alter table public.fanfic_objetivos enable row level security;
revoke all on public.fanfic_objetivos from public,anon,authenticated;
create index ff9_metas on public.fanfic_objetivos(autor_id,historia_id,fin,id);
create index ff9_historia on public.fanfic_objetivos(historia_id) where historia_id is not null;

create function public.ff9_autor(h uuid) returns uuid language plpgsql stable security definer set search_path='' as $$
declare u uuid:=auth.uid();
begin
 if u is null or public.es_administrador() is not true or
   (h is not null and not exists(select from public.fanfic_historias where id=h and autor_id=u))
 then raise exception 'Acceso denegado' using errcode='42501'; end if;
 return u;
end $$;

-- Se serializan únicamente las altas del mismo escritor. Las FK también
-- pasan por el trigger al desvincular un capítulo borrado.
create function public.ff9_control() returns trigger language plpgsql set search_path='' as $$
declare total int; por_obra int; nota boolean:=tg_table_name='fanfic_apuntes';
begin
 if new.historia_id is not null then
   perform 1 from public.fanfic_historias where id=new.historia_id and autor_id=new.autor_id for share;
   if not found then raise exception 'Obra inválida'; end if;
 end if;
 if tg_op='UPDATE' then
   new.version:=old.version+1;
   new.updated_at:=clock_timestamp();
   return new;
 end if;
 if current_setting('transaction_isolation')<>'read committed' then raise exception 'Se requiere READ COMMITTED'; end if;
 perform pg_advisory_xact_lock(hashtextextended(new.autor_id::text,9));
 if nota then
   select count(*),count(*) filter(where historia_id=new.historia_id) into total,por_obra
   from public.fanfic_apuntes where autor_id=new.autor_id;
 else
   select count(*),count(*) filter(where historia_id is not distinct from new.historia_id) into total,por_obra
   from public.fanfic_objetivos where autor_id=new.autor_id;
 end if;
 if (nota and (total>=1000 or por_obra>=200)) or (not nota and (total>=100 or por_obra>=20))
 then raise exception 'Límite alcanzado'; end if;
 return new;
end $$;
create trigger ff9_control before insert or update on public.fanfic_apuntes for each row execute function public.ff9_control();
create trigger ff9_control before insert or update on public.fanfic_objetivos for each row execute function public.ff9_control();

-- Espacios ECMAScript, incluso NBSP y BOM. contenido ya concatena los fragmentos Quill.
create function public.ff9_palabras(t text) returns int language sql immutable strict set search_path='' as $$
 select regexp_count(t, U&'[^\0009-\000D\0020\00A0\1680\2000-\200A\2028\2029\202F\205F\3000\FEFF]+')
$$;
create function public.ff9_pagina(p int) returns int language plpgsql immutable set search_path='' as $$
begin
 if p is null or p not between 1 and 10000 then raise exception 'Página inválida'; end if;
 return (p-1)*20;
end $$;

create function public.fanfic_estudio_resumen() returns jsonb language plpgsql stable security definer set search_path='' as $$
declare u uuid:=public.ff9_autor(null);
begin
 return (with obras as (select id,titulo,programada,updated_at from public.fanfic_historias where autor_id=u)
 select jsonb_build_object('obras',count(*),'programadas',count(programada),
 'capitulos',(select count(*) from public.fanfic_capitulos join obras on historia_id=obras.id),
 'objetivos',(select count(*) from public.fanfic_objetivos where autor_id=u and estado='activo' and fin>=(now() at time zone 'UTC')::date),
 'recientes',coalesce((select jsonb_agg(x) from (select * from obras order by updated_at desc,id limit 5)x),'[]'))
 from obras);
end $$;

create function public.fanfic_estudio_obras(p_pagina int default 1,p_desde timestamptz default null,p_hasta timestamptz default null)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare u uuid:=public.ff9_autor(null); salto int:=public.ff9_pagina(p_pagina);
begin
 if not isfinite(p_desde) or not isfinite(p_hasta) or num_nonnulls(p_desde,p_hasta)=1 or p_hasta<=p_desde or p_hasta-p_desde>interval '93 days'
 then raise exception 'Intervalo inválido'; end if;
 return (select coalesce(jsonb_agg(x),'[]') from (
 select id,titulo,visibilidad,estado_obra,version,updated_at,programada,destino,publicada_el,error_programa is not null as error
 from public.fanfic_historias where autor_id=u and (p_desde is null or
 (programada>=p_desde and programada<p_hasta) or (publicada_el>=p_desde and publicada_el<p_hasta))
 order by case when p_desde is not null then coalesce(programada,publicada_el) end,updated_at desc,id
 limit 20 offset salto)x);
end $$;

-- Métricas comunes para el panel de estadísticas y las metas netas.
create function public.ff9_totales(u uuid,h uuid) returns table(historia uuid,capitulos bigint,palabras bigint,publicados bigint)
language sql stable set search_path='' as $$
 select a.id,count(c.id),coalesce(sum(public.ff9_palabras(c.contenido)),0),count(*) filter(where c.estado='publicado' and not c.moderado)
 from public.fanfic_historias a left join public.fanfic_capitulos c on c.historia_id=a.id
 where a.autor_id=u and (h is null or a.id=h) group by a.id
$$;

-- Solo interacciones visibles. No se devuelven identidades de lectores.
create function public.ff9_visibles(u uuid,h uuid)
returns table(tipo text,id uuid,obra uuid,capitulo uuid,fecha timestamptz,texto text,estrellas int)
language sql stable set search_path='' as $$
 with obras as (select a.id,a.destino from public.fanfic_historias a where a.autor_id=u and (h is null or a.id=h)
   and a.visibilidad='publicada' and (a.publicada_el is null or a.publicada_el<=now()) and a.ficha->'derivada'='true'::jsonb),
 caps as (select c.id,c.historia_id from public.fanfic_capitulos c join obras a on a.id=c.historia_id
   where c.estado='publicado' and not c.moderado and c.id is distinct from a.destino and (c.publicado_el is null or c.publicado_el<=now())),
 disponibles as (select distinct historia_id from caps)
 select 'comentario',m.id,m.historia_id,m.capitulo_id,m.created_at,m.texto,null::int
 from public.fanfic_comentarios m join disponibles d using(historia_id)
 left join public.fanfic_comentarios padre on padre.id=m.padre_id
 where m.estado='visible' and (m.capitulo_id is null or m.capitulo_id in (select id from caps))
 and not public.fanfic_social_bloqueo(u,m.usuario_id)
 and (m.padre_id is null or (padre.estado<>'moderado' and not public.fanfic_social_bloqueo(u,padre.usuario_id)))
 union all
 select 'resena',r.id,r.historia_id,null,r.created_at,r.texto,r.estrellas::int
 from public.fanfic_resenas r join disponibles using(historia_id)
 where not r.moderada and not public.fanfic_social_bloqueo(u,r.usuario_id)
 union all
 select 'capitulo',id,historia_id,id,null,null,null from caps
$$;

create function public.fanfic_estudio_estadisticas(p_historia uuid default null)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare u uuid:=public.ff9_autor(p_historia);
begin
 return (with s as (select tipo,id,obra,estrellas from public.ff9_visibles(u,p_historia)),
 caps as (select id from s where tipo='capitulo')
 select jsonb_build_object('obras',count(*),'capitulos',coalesce(sum(capitulos),0),
 'publicados',coalesce(sum(publicados),0),'palabras',coalesce(sum(palabras),0),
 'comentarios',(select count(*) from s where tipo='comentario'),
 'resenas',(select count(estrellas) from s),'promedio',(select round(avg(estrellas),2) from s),
 'votos',(select count(*) from public.fanfic_votos where capitulo_id in (select id from caps) and not public.fanfic_social_bloqueo(u,usuario_id)),
 'reacciones',(select count(*) from public.fanfic_reacciones where
 (capitulo_id in (select id from caps) or comentario_id in (select id from s where tipo='comentario'))
 and not public.fanfic_social_bloqueo(u,usuario_id)),
 'seguimientos_obras',(select count(*) from public.fanfic_seguimientos_historias where historia_id in (select obra from s)
 and not public.fanfic_social_bloqueo(u,usuario_id)),
 'seguidores_escritor',(select count(*) from public.fanfic_seguimientos_escritores where escritor_id=u and not public.fanfic_social_bloqueo(u,usuario_id)))
 from public.ff9_totales(u,p_historia));
end $$;

create function public.fanfic_estudio_actividad(p_historia uuid default null,p_tipo text default 'comentario',p_pagina int default 1)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare u uuid:=public.ff9_autor(p_historia); salto int:=public.ff9_pagina(p_pagina);
begin
 if p_tipo='version' then
 return (select coalesce(jsonb_agg(x),'[]') from (
 select v.id,v.capitulo,c.historia_id as obra,v.fecha,v.titulo from public.fanfic_versiones v
 join public.fanfic_capitulos c on c.id=v.capitulo join public.fanfic_historias a on a.id=c.historia_id
 where c.estado='borrador' and a.visibilidad in ('borrador','publicada') and a.autor_id=u and (p_historia is null or a.id=p_historia)
 order by v.fecha desc,v.id limit 20 offset salto)x);
 elsif p_tipo in ('comentario','resena') then
 return (select coalesce(jsonb_agg(x),'[]') from (select * from public.ff9_visibles(u,p_historia)
 where tipo=p_tipo order by fecha desc,id limit 20 offset salto)x);
 end if;
 raise exception 'Tipo inválido';
end $$;

create function public.fanfic_estudio_apuntes(p_historia uuid,p_accion text default 'listar',p_id uuid default null,
 p_version bigint default null,p_tipo text default null,p_titulo text default null,p_contenido text default null,
 p_datos jsonb default null,p_capitulo uuid default null,p_orden int default null,p_pagina int default 1)
returns jsonb language plpgsql security definer set search_path='' as $$
declare u uuid:=public.ff9_autor(p_historia); salto int:=public.ff9_pagina(p_pagina); r public.fanfic_apuntes;
begin
 if p_historia is null or p_tipo not in ('personaje','lugar','hito','nota') then raise exception 'Parámetros inválidos'; end if;
 if p_accion not in ('listar','ver') then
   perform 1 from public.fanfic_historias where id=p_historia and autor_id=u for share;
   if not found then raise exception 'Obra inválida'; end if;
 end if;
 if p_accion='listar' then
 return (select coalesce(jsonb_agg(x),'[]') from (
 select id,capitulo_id,tipo,titulo,orden,version,updated_at from public.fanfic_apuntes
 where autor_id=u and historia_id=p_historia and (p_tipo is null or tipo=p_tipo)
 order by tipo,orden,id limit 20 offset salto)x);
 elsif p_accion='ver' then
 select * into r from public.fanfic_apuntes where id=p_id and autor_id=u and historia_id=p_historia;
 elsif p_accion='crear' and p_id is null and p_version is null then
 insert into public.fanfic_apuntes(autor_id,historia_id,capitulo_id,tipo,titulo,contenido,datos,orden)
 values(u,p_historia,p_capitulo,p_tipo,p_titulo,coalesce(p_contenido,''),coalesce(p_datos,'{}'),coalesce(p_orden,0)) returning * into r;
 elsif p_accion='editar' and p_titulo is not null and p_contenido is not null and p_datos is not null and p_orden is not null then
 update public.fanfic_apuntes set titulo=p_titulo,contenido=p_contenido,datos=p_datos,capitulo_id=coalesce(p_capitulo,capitulo_id),orden=p_orden
 where id=p_id and autor_id=u and historia_id=p_historia and version=p_version and (p_tipo is null or tipo=p_tipo) returning * into r;
 -- El cliente anterior conserva el vínculo con editar + NULL.
 elsif p_accion='desvincular' and p_capitulo is null then
 update public.fanfic_apuntes set capitulo_id=null,
   titulo=coalesce(p_titulo,titulo),contenido=coalesce(p_contenido,contenido),
   datos=coalesce(p_datos,datos),orden=coalesce(p_orden,orden)
 where id=p_id and autor_id=u and historia_id=p_historia and version=p_version
   and capitulo_id is not null and (p_tipo is null or tipo=p_tipo) returning * into r;
 elsif p_accion='ordenar' then
 update public.fanfic_apuntes set orden=p_orden where id=p_id and autor_id=u and historia_id=p_historia and version=p_version returning * into r;
 elsif p_accion='eliminar' then
 delete from public.fanfic_apuntes where id=p_id and autor_id=u and historia_id=p_historia and version=p_version returning * into r;
 else raise exception 'Acción inválida'; end if;
 if r.id is null then raise exception 'Registro inexistente o versión desactualizada'; end if;
 return to_jsonb(r)-'autor_id';
end $$;

create function public.fanfic_estudio_objetivos(p_historia uuid default null,p_accion text default 'listar',
 p_id uuid default null,p_version bigint default null,p_unidad text default null,p_meta int default null,
 p_fin date default null,p_estado text default null,p_pagina int default 1)
returns jsonb language plpgsql security definer set search_path='' as $$
declare u uuid:=public.ff9_autor(p_historia); salto int:=public.ff9_pagina(p_pagina); r public.fanfic_objetivos;
 base bigint;
begin
 if p_historia is not null and p_accion<>'listar' then
   perform 1 from public.fanfic_historias where id=p_historia and autor_id=u for share;
   if not found then raise exception 'Obra inválida'; end if;
 end if;
 if p_accion='listar' or (p_accion='crear' and p_id is null and p_version is null and coalesce(p_estado,'activo')='activo') then
   if p_accion='listar' then
    return (with total as (select coalesce(sum(palabras),0) palabras,coalesce(sum(capitulos),0) capitulos from public.ff9_totales(u,p_historia))
    select coalesce(jsonb_agg(x),'[]') from (
    select o.id,unidad,meta,valor_inicial,inicio,fin,estado,version,
    (case unidad when 'palabras' then palabras else capitulos end)-valor_inicial as cambio_neto_actual
    from public.fanfic_objetivos o cross join total where autor_id=u and historia_id is not distinct from p_historia
    order by fin,id limit 20 offset salto)x);
   end if;
   select coalesce(sum(case p_unidad when 'palabras' then palabras else capitulos end),0)
   into base from public.ff9_totales(u,p_historia);
   insert into public.fanfic_objetivos(autor_id,historia_id,unidad,meta,fin,valor_inicial)
   values(u,p_historia,p_unidad,p_meta,p_fin,base) returning * into r;
 elsif p_accion='editar' then
   update public.fanfic_objetivos set meta=p_meta,fin=p_fin,estado=coalesce(p_estado,estado)
   where (p_unidad is null or unidad=p_unidad) and id=p_id and autor_id=u and historia_id is not distinct from p_historia and version=p_version returning * into r;
 elsif p_accion='eliminar' then
   delete from public.fanfic_objetivos where id=p_id and autor_id=u and historia_id is not distinct from p_historia and version=p_version returning * into r;
 else raise exception 'Acción inválida'; end if;
 if r.id is null then raise exception 'Registro inexistente o versión desactualizada'; end if;
 return to_jsonb(r)-'autor_id';
end $$;

revoke all on function public.ff9_autor(uuid),public.ff9_control(),public.ff9_palabras(text),
 public.ff9_pagina(int),public.ff9_totales(uuid,uuid),public.ff9_visibles(uuid,uuid) from public,anon,authenticated;
revoke all on function public.fanfic_estudio_resumen() from public,anon,authenticated;
grant execute on function public.fanfic_estudio_resumen() to authenticated;
revoke all on function public.fanfic_estudio_obras(int,timestamptz,timestamptz) from public,anon,authenticated;
grant execute on function public.fanfic_estudio_obras(int,timestamptz,timestamptz) to authenticated;
revoke all on function public.fanfic_estudio_estadisticas(uuid) from public,anon,authenticated;
grant execute on function public.fanfic_estudio_estadisticas(uuid) to authenticated;
revoke all on function public.fanfic_estudio_actividad(uuid,text,int) from public,anon,authenticated;
grant execute on function public.fanfic_estudio_actividad(uuid,text,int) to authenticated;
revoke all on function public.fanfic_estudio_apuntes(uuid,text,uuid,bigint,text,text,text,jsonb,uuid,int,int) from public,anon,authenticated;
grant execute on function public.fanfic_estudio_apuntes(uuid,text,uuid,bigint,text,text,text,jsonb,uuid,int,int) to authenticated;
revoke all on function public.fanfic_estudio_objetivos(uuid,text,uuid,bigint,text,int,date,text,int) from public,anon,authenticated;
grant execute on function public.fanfic_estudio_objetivos(uuid,text,uuid,bigint,text,int,date,text,int) to authenticated;
