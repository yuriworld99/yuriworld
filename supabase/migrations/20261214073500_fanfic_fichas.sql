-- Un único bloque atómico. Sin cambios de RLS ni de datos existentes.
do $m$
begin
set local lock_timeout='4s';
alter table public.fanfic_historias add column ficha jsonb,
  add column portada_webp text;

-- La API histórica puede guardar borradores incompletos, nunca publicarlos.
create function public.fanfic_validar_salida() returns trigger
language plpgsql set search_path='' as $$
begin
  if new.visibilidad in ('pendiente','publicada') and new.visibilidad<>old.visibilidad
     and (new.ficha is null or new.sinopsis !~ '[^[:space:]]') then
    raise exception 'Completá la ficha de Fanfiction antes de publicar';
  end if;
  return new;
end $$;
revoke all on function public.fanfic_validar_salida() from public,anon,authenticated;
create trigger fanfic_salida before update of visibilidad on public.fanfic_historias
  for each row execute function public.fanfic_validar_salida();

create function public.fanfic_ficha(p_accion text, p_historia uuid default null,
 p_version int default null, p_titulo text default null, p_texto text default null,
 p_yuri boolean default false, p_datos jsonb default null, p_portada text default null)
returns uuid language plpgsql security definer set search_path='' as $$
declare
 u uuid:=auth.uid();
 h public.fanfic_historias;
 k text;
 b bytea;
 tags text[];
begin
 if u is null or public.es_administrador() is not true then raise exception 'Acceso denegado'; end if;
 if p_accion='eliminar' then
   perform 1 from public.fanfic_escritores where user_id=u for update;
   select * into h from public.fanfic_historias where id=p_historia and autor_id=u for update;
   if not found or h.visibilidad<>'borrador' or h.version is distinct from p_version
      or exists(select from public.fanfic_capitulos where historia_id=h.id and estado<>'borrador')
      then raise exception 'No se puede eliminar. Verificá propiedad, versión y estado'; end if;
   -- FK ON DELETE CASCADE solo para los capítulos del borrador validado.
   delete from public.fanfic_historias where id=h.id and autor_id=u and version=p_version;
   return h.id;
 end if;
 if p_accion is null or p_accion not in ('crear','editar') or p_yuri is not true
    or coalesce(p_texto,'') !~ '[^[:space:]]' or length(p_texto)>3000
    or length(p_titulo)>150 or jsonb_typeof(p_datos) is distinct from 'object'
    or octet_length(p_datos::text)>16000 then raise exception 'Ficha incompleta o demasiado extensa'; end if;
 if p_datos - array['idioma','formato','estado','fandom','otros','personajes','parejas',
   'canon','relacion','generos','etiquetas','edad','avisos','au','crossover','derivada'] <> '{}'::jsonb
   or p_datos->'derivada' is distinct from 'true'::jsonb
   or jsonb_typeof(p_datos->'au') is distinct from 'boolean'
   or jsonb_typeof(p_datos->'crossover') is distinct from 'boolean'
   then raise exception 'Confirmá que se basa en una obra existente'; end if;
 foreach k in array array['idioma','formato','estado','fandom','otros','personajes','parejas',
   'canon','relacion','generos','etiquetas','edad','avisos'] loop
   if jsonb_typeof(p_datos->k) is distinct from 'string' or length(p_datos->>k)>500
     or (k not in ('otros','parejas','etiquetas','avisos') and (p_datos->>k) !~ '[^,[:space:]]')
     then raise exception 'Campo inválido: %',k; end if;
 end loop;
 if p_datos->>'formato' not in ('One-shot','Serie','Relato corto','Novela')
   or p_datos->>'estado' not in ('en_curso','pausada','completada','abandonada')
   or p_datos->>'edad' not in ('ATP','13+','16+','18+')
   or p_datos->>'canon' not in ('Fiel','Divergente','Libre')
   or length(p_datos->>'fandom')>200
   or lower(trim(p_datos->>'fandom')) in ('original','obra original','original work')
   or (p_datos->>'crossover'='true' and (p_datos->>'otros') !~ '[^,[:space:]]')
   then raise exception 'Revisá la clasificación y los fandoms'; end if;
 tags:=array['Yuri/GL'] || array(select distinct trim(t) from
    unnest(string_to_array(p_datos->>'etiquetas',',')) t where trim(t) not in ('','Yuri/GL'));
 if cardinality(tags)>30 then raise exception 'Máximo 29 etiquetas personalizadas'; end if;

 -- Solo WebP simple VP8, sin metadatos, 480 x 720. Vacío quita, NULL conserva.
 if coalesce(p_portada,'')<>'' then
   if length(p_portada)>240000 then raise exception 'Portada demasiado grande'; end if;
   b:=decode(p_portada,'base64');
   if length(b)<32 or substring(b,1,4)<>decode('52494646','hex')
     or substring(b,9,8)<>decode('5745425056503820','hex')
     or substring(b,24,7)<>decode('9d012ae001d002','hex')
     or (get_byte(b,20)&1)<>0
     or get_byte(b,4)+256*get_byte(b,5)+65536*get_byte(b,6)<>length(b)-8 or get_byte(b,7)<>0
     or get_byte(b,16)+256*get_byte(b,17)+65536*get_byte(b,18)+(get_byte(b,16)&1)<>length(b)-20
     or get_byte(b,19)<>0 then raise exception 'Portada WebP inválida'; end if;
 end if;
 p_historia:=public.fanfic_operar(p_accion,p_historia,p_version,null,p_titulo,p_texto,null,p_yuri);
 update public.fanfic_historias set ficha=p_datos - 'fandom' - 'estado' - 'etiquetas',
   estado_obra=p_datos->>'estado',fandom=p_datos->>'fandom',etiquetas=tags,
   es_18=p_datos->>'edad'='18+',
   portada_webp=case when p_portada is null then portada_webp else nullif(p_portada,'') end
   where id=p_historia and autor_id=u;
 return p_historia;
end $$;
revoke all on function public.fanfic_ficha(text,uuid,int,text,text,boolean,jsonb,text) from public,anon,authenticated;
grant execute on function public.fanfic_ficha(text,uuid,int,text,text,boolean,jsonb,text) to authenticated;
end $m$;
