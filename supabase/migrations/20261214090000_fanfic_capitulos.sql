-- Único bloque transaccional. No reescribe capítulos preexistentes.
do $m$
begin
set local lock_timeout='4s';
alter table public.fanfic_capitulos add column documento jsonb;

create table public.fanfic_versiones (
 id uuid primary key default gen_random_uuid(),
 capitulo uuid not null references public.fanfic_capitulos(id) on delete cascade,
 fecha timestamptz not null default clock_timestamp(),
 titulo text not null, contenido text not null, documento jsonb
);
create index fanfic_versiones_orden on public.fanfic_versiones(capitulo,fecha desc);
alter table public.fanfic_versiones enable row level security;
revoke all on public.fanfic_versiones from public,anon,authenticated;
grant select on public.fanfic_versiones to authenticated;
create policy versiones_propias on public.fanfic_versiones for select to authenticated using (
 (select public.es_administrador()) and exists(
   select from public.fanfic_capitulos c join public.fanfic_historias h on h.id=c.historia_id
   where c.id=capitulo and h.autor_id=(select auth.uid()) and c.estado='borrador'
     and h.visibilidad in ('borrador','publicada')));

-- Clave aleatoria por escritor, solo accesible mediante RPC autenticada.
create table public.fanfic_claves (
 usuario uuid primary key references public.fanfic_escritores(user_id) on delete cascade,
 secreto text not null default (gen_random_uuid()::text || gen_random_uuid()::text)
);
alter table public.fanfic_claves enable row level security;
revoke all on public.fanfic_claves from public,anon,authenticated;
create function public.fanfic_clave() returns text language plpgsql security definer set search_path='' as $$
begin
 if public.es_administrador() is not true or not exists(select from public.fanfic_escritores where user_id=auth.uid())
 then raise exception 'Acceso denegado'; end if;
 insert into public.fanfic_claves(usuario) values(auth.uid()) on conflict do nothing;
 return (select secreto from public.fanfic_claves where usuario=auth.uid());
end $$;

-- Conservar texto plano compatible. Una edición antigua no debe dejar formato obsoleto.
create function public.fanfic_texto_simple() returns trigger language plpgsql set search_path='' as $$
begin
 if new.contenido is distinct from old.contenido then new.documento:=null; end if;
 return new;
end $$;
create trigger fanfic_compatibilidad before update of contenido on public.fanfic_capitulos
 for each row execute function public.fanfic_texto_simple();

create function public.fanfic_validar_documento(d jsonb) returns text
language plpgsql set search_path='' as $$
declare op jsonb; a jsonb; k text; b bytea; imagenes int:=0; plano text;
begin
 if jsonb_typeof(d) is distinct from 'object' or octet_length(d::text)>1200000
 or d-array['ops','tipo','volumen','parte','inicio','fin']<>'{}'::jsonb
 or jsonb_typeof(d->'ops') is distinct from 'array' then raise exception 'Documento inválido o demasiado grande'; end if;
 if jsonb_array_length(d->'ops') not between 1 and 12000
 or d->>'tipo' not in ('Capítulo','Prólogo','Epílogo','Especial') then raise exception 'Formato inválido'; end if;
 foreach k in array array['tipo','volumen','parte','inicio','fin'] loop
   if jsonb_typeof(d->k) is distinct from 'string' or length(d->>k)> (case when k in ('inicio','fin') then 3000 else 100 end)
   then raise exception 'Revisá las notas y la organización'; end if;
 end loop;
 for op in select value from jsonb_array_elements(d->'ops') loop
   a:=coalesce(op->'attributes','{}'::jsonb);
   if jsonb_typeof(op)<>'object' or op-array['insert','attributes']<>'{}'::jsonb
    or jsonb_typeof(a)<>'object' or a-array['bold','italic','strike','underline','link','align','list','header','blockquote','alt']<>'{}'::jsonb
    then raise exception 'Operación no permitida'; end if;
   foreach k in array array['bold','italic','strike','underline','blockquote'] loop
    if a?k and a->k<>'true'::jsonb then raise exception 'Marca inválida'; end if;
   end loop;
   if (a?'link' and ((a->>'link') !~ '^https?://[^[:space:]<>"]+$' or a->>'link' is null or length(a->>'link')>2048))
    or (a?'header' and a->'header' not in ('2'::jsonb,'3'::jsonb))
    or (a?'align' and coalesce(a->>'align','') not in ('center','right','justify'))
    or (a?'list' and coalesce(a->>'list','') not in ('ordered','bullet'))
    then raise exception 'Enlace o formato inválido'; end if;
   if jsonb_typeof(op->'insert')='string' and not a?'alt' then continue; end if;
   if op->'insert'='{"escena":true}'::jsonb and a='{}'::jsonb then continue;end if;
   imagenes:=imagenes+1;
   if imagenes>4 or jsonb_typeof(op#>'{insert,image}') is distinct from 'string'
     or (op->'insert')-'image'<>'{}'::jsonb or a-'alt'<>'{}'::jsonb
     or jsonb_typeof(a->'alt') is distinct from 'string' or length(trim(a->>'alt')) not between 1 and 200
     or (op#>>'{insert,image}') !~ '^data:image/webp;base64,[A-Za-z0-9+/]+=*$'
     then raise exception 'Imagen o descripción inválida (máximo 4)'; end if;
   b:=decode(substr(op#>>'{insert,image}',24),'base64');
   if length(b) not between 32 and 150000 or substring(b,1,4)<>decode('52494646','hex')
    or substring(b,9,8)<>decode('5745425056503820','hex') or substring(b,24,3)<>decode('9d012a','hex')
    or get_byte(b,26)+256*get_byte(b,27) not between 1 and 1280
    or get_byte(b,28)+256*get_byte(b,29) not between 1 and 1280
    or get_byte(b,4)+256*get_byte(b,5)+65536*get_byte(b,6)<>length(b)-8 or get_byte(b,7)<>0
    or get_byte(b,16)+256*get_byte(b,17)+65536*get_byte(b,18)+(get_byte(b,16)&1)<>length(b)-20
    or get_byte(b,19)<>0 then raise exception 'WebP inválido';end if;
 end loop;
 select string_agg(value->>'insert','' order by n) into plano
 from jsonb_array_elements(d->'ops') with ordinality t(value,n) where jsonb_typeof(value->'insert')='string';
 plano:=regexp_replace(coalesce(plano,''),E'\n$','');
 if length(plano)>250000 then raise exception 'Máximo 250000 caracteres'; end if;
 return plano;
end $$;

create function public.fanfic_capitulo(p_accion text,p_historia uuid,p_version integer,
 p_capitulo uuid default null,p_titulo text default null,p_documento jsonb default null,
 p_yuri boolean default false,p_revision uuid default null)
returns jsonb language plpgsql security definer set search_path='' as $$
declare
 u uuid:=auth.uid(); h public.fanfic_historias; c public.fanfic_capitulos;
 r public.fanfic_versiones; vecino public.fanfic_capitulos; plano text; nuevo uuid;
begin
 if u is null or public.es_administrador() is not true then raise exception 'Acceso denegado';end if;
 perform 1 from public.fanfic_escritores where user_id=u for update;
 select * into h from public.fanfic_historias where id=p_historia and autor_id=u and visibilidad in ('borrador','publicada') for update;
 if not found then raise exception 'Historia no elegible';end if;
 if h.version is distinct from p_version then raise exception 'Versión desactualizada. Recargá antes de continuar';end if;
 if p_accion<>'agregar' then
   select * into c from public.fanfic_capitulos where historia_id=h.id and id=p_capitulo for update;
   if not found or (c.estado<>'borrador' and p_accion<>'duplicar') then raise exception 'Capítulo no editable';end if;
 end if;
 if p_accion in ('agregar','guardar','restaurar','duplicar') then
   if p_yuri is not true then raise exception 'Confirmá contenido Yuri/GL';end if;
   if p_accion='restaurar' then
    select * into strict r from public.fanfic_versiones where id=p_revision and capitulo=c.id;
    p_documento:=r.documento; p_titulo:=r.titulo; plano:=r.contenido;
   elsif p_accion='duplicar' then
    p_documento:=c.documento; p_titulo:=left(c.titulo,141)||' · Copia'; plano:=c.contenido;
   else
    plano:=public.fanfic_validar_documento(p_documento);
   end if;
   if p_accion in ('agregar','duplicar') then
    perform public.fanfic_operar('agregar',h.id,h.version,null,p_titulo,plano,null,true);
    select id into strict nuevo from public.fanfic_capitulos where historia_id=h.id order by orden desc limit 1;
   else
    nuevo:=c.id;
    if (c.titulo,c.contenido,c.documento) is not distinct from (p_titulo,plano,p_documento) then
     return jsonb_build_object('id',c.id,'version',h.version);end if;
    if p_accion='restaurar' or not exists(select from public.fanfic_versiones where capitulo=c.id and fecha>clock_timestamp()-interval '5 minutes') then
     insert into public.fanfic_versiones(capitulo,titulo,contenido,documento) values(c.id,c.titulo,c.contenido,c.documento);
     delete from public.fanfic_versiones where id in (select id from public.fanfic_versiones where capitulo=c.id order by fecha desc offset 8);
    end if;
    perform public.fanfic_operar('guardar',h.id,h.version,c.id,p_titulo,plano,null,true);
   end if;
   update public.fanfic_capitulos set documento=p_documento where id=nuevo;
 else
   if p_accion='eliminar' then
    delete from public.fanfic_capitulos where id=c.id;
    for vecino in select * from public.fanfic_capitulos where historia_id=h.id and orden>c.orden order by orden loop
      if vecino.estado<>'borrador' then raise exception 'Orden protegido';end if;
      update public.fanfic_capitulos set orden=orden-1 where id=vecino.id;
    end loop;
   elsif p_accion in ('subir','bajar') then
    select * into vecino from public.fanfic_capitulos where historia_id=h.id and estado='borrador'
      and orden=c.orden+(case when p_accion='subir' then -1 else 1 end) for update;
    if not found then raise exception 'Orden protegido';end if;
    -- Con la historia bloqueada, entre 0 y N hay al menos un hueco para N capítulos.
    update public.fanfic_capitulos set orden=(
      select pos from generate_series(0,(select count(*) from public.fanfic_capitulos where historia_id=h.id)) as g(pos)
      where not exists (select from public.fanfic_capitulos where historia_id=h.id and orden=g.pos)
      limit 1
    ) where id=c.id;
    update public.fanfic_capitulos set orden=c.orden where id=vecino.id;
    update public.fanfic_capitulos set orden=vecino.orden where id=c.id;
   else raise exception 'Acción inválida';end if;
   update public.fanfic_historias set version=version+1,updated_at=clock_timestamp() where id=h.id;
 end if;
 return jsonb_build_object('id',nuevo,'version',h.version+1);
end $$;
revoke all on function public.fanfic_texto_simple(),public.fanfic_validar_documento(jsonb),public.fanfic_clave(),
 public.fanfic_capitulo(text,uuid,int,uuid,text,jsonb,boolean,uuid) from public,anon,authenticated;
grant execute on function public.fanfic_clave(),public.fanfic_capitulo(text,uuid,int,uuid,text,jsonb,boolean,uuid) to authenticated;
end $m$;
