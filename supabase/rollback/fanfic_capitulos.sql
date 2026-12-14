-- Solo para una reversión autorizada sin datos de la etapa 3.
-- Si hay documentos, claves o versiones, abortar. Volver al frontend anterior
-- y conservar la estructura aditiva hasta exportar y aprobar otra intervención.
do $revertir$
begin
set local lock_timeout='4s';
lock table public.fanfic_capitulos, public.fanfic_versiones, public.fanfic_claves in access exclusive mode;
if exists(select from public.fanfic_capitulos where documento is not null)
 or exists(table public.fanfic_versiones) or exists(table public.fanfic_claves)
 then raise exception 'Hay datos de etapa 3. Reversión cancelada';end if;
drop function public.fanfic_capitulo(text,uuid,int,uuid,text,jsonb,boolean,uuid);
drop function public.fanfic_validar_documento(jsonb);
drop function public.fanfic_clave();
drop trigger fanfic_compatibilidad on public.fanfic_capitulos;
drop function public.fanfic_texto_simple();
drop table public.fanfic_claves,public.fanfic_versiones;
alter table public.fanfic_capitulos drop column documento;
end $revertir$;
