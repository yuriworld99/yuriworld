create function public.fanfic_aprobar_primera_historia(p_historia uuid) returns void language plpgsql security definer set search_path = '' as $$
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
end; $$;
revoke all on function public.fanfic_aprobar_primera_historia(uuid) from public,anon,authenticated;
grant execute on function public.fanfic_aprobar_primera_historia(uuid) to authenticated;
create function public.fanfic_enviar_revision(p_historia uuid) returns void language plpgsql security definer set search_path='' as $$
begin
if auth.uid() is null or not coalesce(public.es_administrador(),false) then raise exception 'Acceso denegado'; end if;
update public.fanfic_historias h set visibilidad='pendiente',updated_at=now() where h.id=p_historia and h.autor_id=auth.uid() and h.visibilidad='borrador' and exists(select 1 from public.fanfic_escritores e where e.user_id=h.autor_id and not e.bloqueado) and exists(select 1 from public.fanfic_capitulos c where c.historia_id=h.id and btrim(c.contenido)<>'');
if not found then raise exception 'Historia no elegible'; end if;
end; $$;
revoke all on function public.fanfic_enviar_revision(uuid) from public,anon,authenticated;
grant execute on function public.fanfic_enviar_revision(uuid) to authenticated;