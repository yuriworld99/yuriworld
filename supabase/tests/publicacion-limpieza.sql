-- Plantilla cerrada. NO ejecutar en remoto sin revisar y autorizar el bloque
-- completo. Sustituir {} por el mapa de UUID y SHA-256 de las filas respaldadas.
-- Lote futuro sin abrir el editor ni generar claves. Con claves se cancela.
do $limpieza$
declare
 manifiesto constant jsonb := '{}'::jsonb;
 tabla text; clave text; filas int; total int; esperadas int; reales jsonb;
begin
 set local lock_timeout='3s';
 set local timezone='UTC';
 if jsonb_typeof(manifiesto)<>'object' or (select count(*) from jsonb_object_keys(manifiesto))<>8 then raise exception 'Falta manifiesto';end if;
 lock table public.fanfic_escritores,public.fanfic_historias,public.fanfic_capitulos,
 public.fanfic_versiones,public.fanfic_claves,public.fanfic_bitacora,public.denuncias,public.notificaciones
 in share row exclusive mode;
 if exists(table public.fanfic_claves) then raise exception 'Hay claves que conservar';end if;
 foreach tabla in array array['denuncias','notificaciones','fanfic_bitacora','fanfic_versiones','fanfic_capitulos','fanfic_historias','fanfic_escritores','fanfic_claves'] loop
  if jsonb_typeof(manifiesto->tabla) is distinct from 'object' then raise exception 'Falta %',tabla;end if;
  clave:=case when tabla='fanfic_escritores' then 'user_id' when tabla='fanfic_claves' then 'usuario' else 'id' end;
  select count(*) into esperadas from jsonb_object_keys(manifiesto->tabla);
  if tabla in ('fanfic_historias','fanfic_escritores','fanfic_capitulos') and esperadas=0 then raise exception 'Sin lote';end if;
  execute format('select count(*),coalesce(jsonb_object_agg(t.%I,encode(sha256(convert_to(to_jsonb(t)::text,''UTF8'')),''hex'')),''{}''::jsonb) from public.%I t where %s',
   clave,tabla,case tabla when 'denuncias' then 'tipo in (''fanfic_historia'',''fanfic_capitulo'')'
    when 'notificaciones' then 'left(tipo,3)=''ff_''' else 'true' end) into total,reales;
  if total<>esperadas or reales is distinct from manifiesto->tabla then raise exception 'Discrepancia en %',tabla;end if;
  if esperadas>0 then
   execute format('delete from public.%I where %I in (select jsonb_object_keys($1)::uuid)',tabla,clave) using manifiesto->tabla;
   get diagnostics filas=row_count;
   if filas<>esperadas then raise exception 'Recuento incorrecto en %',tabla;end if;
  end if;
 end loop;
 if exists(table public.fanfic_historias) or exists(table public.fanfic_escritores)
 or exists(table public.fanfic_capitulos) or exists(table public.fanfic_versiones)
 or exists(table public.fanfic_bitacora) or exists(table public.fanfic_claves)
 or exists(select from public.denuncias where tipo in ('fanfic_historia','fanfic_capitulo'))
 or exists(select from public.notificaciones where left(tipo,3)='ff_') then raise exception 'Quedan filas';end if;
end $limpieza$;
