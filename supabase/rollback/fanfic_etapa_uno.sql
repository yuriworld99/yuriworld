-- Restaurar el piloto original solo si sigue vacío. Sin CASCADE.
begin;
set local lock_timeout='5s';
lock table public.fanfic_escritores, public.fanfic_historias, public.fanfic_capitulos in access exclusive mode;
do $$
begin
  if exists(table public.fanfic_escritores) or exists(table public.fanfic_historias)
    or exists(table public.fanfic_capitulos) then
    raise exception 'Piloto con datos. Detener y revisar antes de continuar';
  end if;
end $$;
drop policy escritores on public.fanfic_escritores;
drop policy historias on public.fanfic_historias;
drop policy capitulos on public.fanfic_capitulos;
create policy fanfic_escritores_lectura_admin on public.fanfic_escritores for SELECT to authenticated using (( SELECT es_administrador() AS es_administrador));
create policy fanfic_escritores_restriccion_admin on public.fanfic_escritores for UPDATE to authenticated using (( SELECT es_administrador() AS es_administrador)) with check (( SELECT es_administrador() AS es_administrador));
create policy fanfic_piloto_capitulos_crear on public.fanfic_capitulos for INSERT to authenticated with check ((es_administrador() AND (estado = 'borrador'::text) AND (EXISTS ( SELECT 1
   FROM fanfic_historias h
  WHERE ((h.id = fanfic_capitulos.historia_id) AND (h.autor_id = auth.uid()) AND (h.visibilidad = 'borrador'::text))))));
create policy fanfic_piloto_capitulos_editar on public.fanfic_capitulos for UPDATE to authenticated using ((es_administrador() AND (estado = 'borrador'::text) AND (EXISTS ( SELECT 1
   FROM fanfic_historias h
  WHERE ((h.id = fanfic_capitulos.historia_id) AND (h.autor_id = auth.uid()) AND (h.visibilidad = 'borrador'::text)))))) with check ((es_administrador() AND (estado = 'borrador'::text) AND (EXISTS ( SELECT 1
   FROM fanfic_historias h
  WHERE ((h.id = fanfic_capitulos.historia_id) AND (h.autor_id = auth.uid()) AND (h.visibilidad = 'borrador'::text))))));
create policy fanfic_piloto_capitulos_lectura on public.fanfic_capitulos for SELECT to authenticated using (es_administrador());
create policy fanfic_piloto_historias_crear on public.fanfic_historias for INSERT to authenticated with check ((es_administrador() AND (autor_id = auth.uid()) AND (visibilidad = 'borrador'::text)));
create policy fanfic_piloto_historias_editar on public.fanfic_historias for UPDATE to authenticated using ((es_administrador() AND (autor_id = auth.uid()) AND (visibilidad = 'borrador'::text))) with check ((es_administrador() AND (autor_id = auth.uid()) AND (visibilidad = 'borrador'::text)));
create policy fanfic_piloto_historias_lectura on public.fanfic_historias for SELECT to authenticated using (es_administrador());
create policy fanfic_piloto_registro on public.fanfic_escritores for INSERT to authenticated with check (((user_id = auth.uid()) AND (NOT habilitado) AND (NOT bloqueado) AND es_administrador()));
grant insert (user_id) on public.fanfic_escritores to authenticated;
grant update (bloqueado) on public.fanfic_escritores to authenticated;
grant insert (autor_id, titulo, sinopsis, fandom, etiquetas, es_18, estado_obra) on public.fanfic_historias to authenticated;
grant update (titulo, sinopsis, fandom, etiquetas, es_18, estado_obra) on public.fanfic_historias to authenticated;
grant insert (historia_id, titulo, orden, contenido) on public.fanfic_capitulos to authenticated;
grant update (titulo, orden, contenido) on public.fanfic_capitulos to authenticated;
CREATE OR REPLACE FUNCTION public.fanfic_aprobar_primera_historia(p_historia uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare v_autor uuid; v_capitulo uuid;
begin
if auth.uid() is null or not coalesce(public.es_administrador(),false) then raise exception 'Acceso denegado'; end if;
select autor_id into v_autor from public.fanfic_historias where id=p_historia and visibilidad='pendiente' for update;
if not found then raise exception 'Historia no pendiente'; end if;
perform 1 from public.fanfic_escritores where user_id=v_autor and not bloqueado for update;
if not found then raise exception 'Escritor restringido'; end if;
select id into v_capitulo from public.fanfic_capitulos where historia_id=p_historia and btrim(contenido)<>'' order by orden limit 1 for update;
if not found then raise exception 'Capitulo requerido'; end if;
update public.fanfic_escritores set habilitado=true where user_id=v_autor;
update public.fanfic_capitulos set estado='publicado',updated_at=now() where id=v_capitulo;
update public.fanfic_historias set visibilidad='publicada',updated_at=now() where id=p_historia;
end; $function$
;
CREATE OR REPLACE FUNCTION public.fanfic_enviar_revision(p_historia uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
begin
if auth.uid() is null or not coalesce(public.es_administrador(),false) then raise exception 'Acceso denegado'; end if;
update public.fanfic_historias h set visibilidad='pendiente',updated_at=now() where h.id=p_historia and h.autor_id=auth.uid() and h.visibilidad='borrador' and exists(select 1 from public.fanfic_escritores e where e.user_id=h.autor_id and not e.bloqueado) and exists(select 1 from public.fanfic_capitulos c where c.historia_id=h.id and btrim(c.contenido)<>'');
if not found then raise exception 'Historia no elegible'; end if;
end; $function$
;
drop function public.fanfic_operar(text,uuid,integer,uuid,text,text,uuid,boolean);
drop index public.fanfic_una_revision;
alter table public.fanfic_historias drop column version;
commit;
