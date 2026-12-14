DO $atomic$
BEGIN
-- Ejecutar dentro de una transacción. Solo sobre el piloto vacío inspeccionado.
set local lock_timeout='5s';
lock table public.fanfic_escritores, public.fanfic_historias, public.fanfic_capitulos in access exclusive mode;
do $$
begin
  if exists(table public.fanfic_escritores) or exists(table public.fanfic_historias)
    or exists(table public.fanfic_capitulos) then
    raise exception 'Piloto con datos. Detener y revisar antes de continuar';
  end if;
end $$;
drop policy fanfic_escritores_lectura_admin on public.fanfic_escritores;
drop policy fanfic_escritores_restriccion_admin on public.fanfic_escritores;
drop policy fanfic_piloto_capitulos_crear on public.fanfic_capitulos;
drop policy fanfic_piloto_capitulos_editar on public.fanfic_capitulos;
drop policy fanfic_piloto_capitulos_lectura on public.fanfic_capitulos;
drop policy fanfic_piloto_historias_crear on public.fanfic_historias;
drop policy fanfic_piloto_historias_editar on public.fanfic_historias;
drop policy fanfic_piloto_historias_lectura on public.fanfic_historias;
drop policy fanfic_piloto_registro on public.fanfic_escritores;
revoke insert (user_id) on public.fanfic_escritores from authenticated;
revoke update (bloqueado) on public.fanfic_escritores from authenticated;
revoke insert (autor_id, titulo, sinopsis, fandom, etiquetas, es_18, estado_obra) on public.fanfic_historias from authenticated;
revoke update (titulo, sinopsis, fandom, etiquetas, es_18, estado_obra) on public.fanfic_historias from authenticated;
revoke insert (historia_id, titulo, orden, contenido) on public.fanfic_capitulos from authenticated;
revoke update (titulo, orden, contenido) on public.fanfic_capitulos from authenticated;

alter table public.fanfic_historias add column version integer not null default 1;
create unique index fanfic_una_revision on public.fanfic_historias(autor_id)
  where visibilidad='pendiente';

create policy escritores on public.fanfic_escritores for select to authenticated
  using ((select public.es_administrador()));
create policy historias on public.fanfic_historias for select to authenticated
  using ((select public.es_administrador()) and
    (autor_id=(select auth.uid()) or visibilidad in ('pendiente','publicada')));
create policy capitulos on public.fanfic_capitulos for select to authenticated
  using (exists(select from public.fanfic_historias h where h.id=historia_id
    and (h.autor_id=(select auth.uid()) or (h.visibilidad='pendiente' and orden=1) or estado='publicado')));

-- Una sola vía de escritura. La versión incluye los capítulos.
create function public.fanfic_operar(p_accion text, p_historia uuid default null,
  p_version integer default null, p_capitulo uuid default null,
  p_titulo text default null, p_texto text default null, p_autor uuid default null,
  p_yuri boolean default false)
returns uuid language plpgsql security definer set search_path='' as $$
declare
  u uuid := auth.uid();
  a uuid;
  e public.fanfic_escritores;
  h public.fanfic_historias;
  c public.fanfic_capitulos;
  publicar boolean := false;
begin
  if u is null or public.es_administrador() is not true then
    raise exception 'Acceso denegado';
  end if;

  if p_accion in ('crear','editar','agregar','guardar') then
    if p_yuri is not true then raise exception 'Confirmá contenido Yuri/GL'; end if;
    if coalesce(p_titulo,'') !~ '[^[:space:]]' then raise exception 'Título requerido'; end if;
  end if;
  if p_accion='crear' then
    insert into public.fanfic_escritores(user_id) values(u) on conflict do nothing;
    insert into public.fanfic_historias(autor_id,titulo,sinopsis,etiquetas)
      values(u,p_titulo,coalesce(p_texto,''),array['Yuri/GL']) returning id into p_historia;
    return p_historia;
  end if;

  -- Siempre escritor antes de historia. El autor no puede cambiar.
  if p_accion in ('sancionar','revocar') then
    update public.fanfic_escritores set bloqueado=(p_accion='sancionar') where user_id=p_autor;
    if not found then raise exception 'Escritor inexistente'; end if;
    return p_autor;
  end if;
  select autor_id into a from public.fanfic_historias where id=p_historia;
  if a is null or (a<>u and p_accion not in ('aprobar','retirar')) then
    if p_accion='aprobar' then raise exception 'Historia no pendiente'; end if;
    raise exception 'Historia no elegible';
  end if;
  select * into strict e from public.fanfic_escritores where user_id=a for update;
  select * into strict h from public.fanfic_historias where id=p_historia and autor_id=a for update;
  if p_version is distinct from h.version then raise exception 'Versión desactualizada. Actualizá la lista'; end if;

  if p_accion in ('revision','aprobar','publicar','publicar_capitulo') and e.bloqueado then
    raise exception 'Escritor sancionado';
  end if;
  if p_accion='retirar' and h.visibilidad='publicada' then
    h.visibilidad := 'retirada';
  elsif p_accion='editar' and h.visibilidad='borrador' then
    h.titulo := p_titulo;
    h.sinopsis := coalesce(p_texto,'');
  elsif p_accion in ('agregar','guardar','publicar_capitulo')
        and h.visibilidad in ('borrador','publicada') then
    if p_accion='agregar' then
      insert into public.fanfic_capitulos(historia_id,orden,titulo,contenido)
        select h.id,coalesce(max(orden),0)+1,p_titulo,coalesce(p_texto,'')
        from public.fanfic_capitulos where historia_id=h.id;
    else
      select * into c from public.fanfic_capitulos
        where historia_id=h.id and id=p_capitulo and estado='borrador' for update;
      if not found then raise exception 'Borrador inexistente'; end if;
      if p_accion='guardar' then
        update public.fanfic_capitulos set titulo=p_titulo,contenido=coalesce(p_texto,''),updated_at=clock_timestamp()
          where id=c.id;
      elsif h.visibilidad='publicada' and e.habilitado and not exists
        (select from public.fanfic_capitulos where historia_id=h.id and orden<c.orden and estado='borrador') then
        publicar := true;
      else raise exception 'Publicá en orden desde el primer capítulo';
      end if;
    end if;
  elsif (p_accion='aprobar' and h.visibilidad='pendiente' and not e.habilitado)
     or (p_accion='revision' and h.visibilidad='borrador' and not e.habilitado)
     or (p_accion='publicar' and h.visibilidad='borrador' and e.habilitado) then
    select * into c from public.fanfic_capitulos where historia_id=h.id order by orden limit 1 for update;
    if p_accion='revision' then
      if exists(select from public.fanfic_historias where autor_id=a and visibilidad='pendiente')
        then raise exception 'Ya hay una historia en revisión'; end if;
      h.visibilidad := 'pendiente';
    else
      if p_accion='aprobar' then
        update public.fanfic_escritores set habilitado=true where user_id=a;
      end if;
      h.visibilidad := 'publicada';
      publicar := true;
    end if;
  else raise exception 'Historia no elegible';
  end if;

  if publicar or p_accion='revision' then
    if c.estado is distinct from 'borrador' or coalesce(c.contenido,'') !~ '[^[:space:]]' then
      raise exception 'Capítulo con contenido requerido';
    end if;
    if publicar then
      update public.fanfic_capitulos set estado='publicado',updated_at=clock_timestamp() where id=c.id;
    end if;
  end if;
  update public.fanfic_historias set titulo=h.titulo,sinopsis=h.sinopsis,visibilidad=h.visibilidad,
    version=h.version+1,updated_at=clock_timestamp() where id=h.id;
  return h.id;
end $$;

-- Compatibilidad con los dos puntos de entrada originales.
create or replace function public.fanfic_enviar_revision(p_historia uuid)
returns void language plpgsql security invoker set search_path='' as $$
begin
  perform public.fanfic_operar('revision',p_historia,
    (select version from public.fanfic_historias where id=p_historia));
end $$;

create or replace function public.fanfic_aprobar_primera_historia(p_historia uuid)
returns void language plpgsql security invoker set search_path='' as $$
begin
  perform public.fanfic_operar('aprobar',p_historia,
    (select version from public.fanfic_historias where id=p_historia));
end $$;

revoke all on function public.fanfic_operar(text,uuid,integer,uuid,text,text,uuid,boolean),
  public.fanfic_enviar_revision(uuid),public.fanfic_aprobar_primera_historia(uuid)
  from public,anon,authenticated;
grant execute on function public.fanfic_operar(text,uuid,integer,uuid,text,text,uuid,boolean),
  public.fanfic_enviar_revision(uuid),public.fanfic_aprobar_primera_historia(uuid)
  to authenticated;

END;
$atomic$;