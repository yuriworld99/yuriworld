-- Piloto privado. Un solo bloque, sin activar extensiones ni tareas.
do $migration$
begin
set local lock_timeout='4s';
set local search_path=pg_catalog,public;
alter table public.fanfic_escritores add restriccion text,add restringido_el timestamptz;
alter table public.fanfic_historias add publicada_el timestamptz,add revision text,add motivo_revision text,
 add programada timestamptz, add destino uuid, add version_programada int, add error_programa text;
create index fanfic_cola on public.fanfic_historias(programada) where programada is not null;
alter table public.fanfic_capitulos add publicado_el timestamptz,add moderado boolean not null default false;
-- Piloto privado. Mantener la barrera administrativa incluso si cambia
-- la política de historias. La autoría solo amplía la lectura de borradores.
alter policy capitulos on public.fanfic_capitulos using (
 (select public.es_administrador()) is true
 and not moderado
 and exists (
  select from public.fanfic_historias h
  where h.id=fanfic_capitulos.historia_id and (
   (estado='borrador' and (
     h.visibilidad='pendiente'
     or (h.autor_id=(select auth.uid()) and h.visibilidad in ('borrador','publicada'))
   ))
   or (estado='publicado' and h.visibilidad='publicada')
  )
 )
);
create table public.fanfic_bitacora(
 id uuid primary key default gen_random_uuid(),fecha timestamptz not null default clock_timestamp(),
 actor uuid,autor uuid,accion text not null,historia uuid,capitulo uuid,motivo text,denuncia uuid);
create index fanfic_bitacora_fecha on public.fanfic_bitacora(fecha desc);
alter table public.fanfic_bitacora enable row level security;
revoke all on public.fanfic_bitacora from public,anon,authenticated;

alter table public.denuncias drop constraint denuncias_tipo_check,
 add constraint denuncias_tipo_check check(tipo in ('publicacion','comentario','perfil','recomendacion','fanfic_historia','fanfic_capitulo')),
 drop constraint denuncias_motivo_check,
 add constraint denuncias_motivo_check check(motivo in ('spam','acoso','contenido_inapropiado','otro')
 or (tipo in ('fanfic_historia','fanfic_capitulo') and motivo in ('no_yuri','edad','avisos','plagio','derechos')));
create index fanfic_denuncias on public.denuncias(estado,created_at desc) where tipo in ('fanfic_historia','fanfic_capitulo');
-- Evitar altas directas, cambios de tipo y decisiones fuera de la RPC.
create policy fanfic_alta on public.denuncias as restrictive for insert
 with check(tipo not in ('fanfic_historia','fanfic_capitulo'));
create policy fanfic_cambio on public.denuncias as restrictive for update
 using(tipo not in ('fanfic_historia','fanfic_capitulo')) with check(tipo not in ('fanfic_historia','fanfic_capitulo'));
create policy fanfic_baja on public.denuncias as restrictive for delete
 using(tipo not in ('fanfic_historia','fanfic_capitulo'));
create policy fanfic_reserva on public.denuncias as restrictive for select
 using(tipo not in ('fanfic_historia','fanfic_capitulo') or denunciante_id=(select auth.uid()));
alter table public.notificaciones drop constraint notificaciones_tipo_check,
 add constraint notificaciones_tipo_check check(tipo in ('me_gusta','comentario','respuesta','repost','seguidor','mencion','me_gusta_respuesta','cita',
 'ff_aprobar','ff_rechazar','ff_corregir','ff_programada','ff_error','ff_retirar','ff_sancionar','ff_revocar'));
-- Las políticas históricas permiten actualizar cualquier columna de los avisos propios.
-- Impedir convertir interacciones en decisiones de moderación o viceversa.
create function public.fanfic_proteger_aviso() returns trigger language plpgsql set search_path='' as $$
begin
 if (left(new.tipo,3)='ff_' or left(old.tipo,3)='ff_') and
    (to_jsonb(new)-'leida'-'push_enviada') is distinct from (to_jsonb(old)-'leida'-'push_enviada')
 then raise exception 'Aviso de Fanfiction protegido';end if;
 return new;
end $$;
revoke all on function public.fanfic_proteger_aviso() from public,anon,authenticated;
create trigger fanfic_aviso_inmutable before update on public.notificaciones
 for each row when (left(new.tipo,3)='ff_' or left(old.tipo,3)='ff_')
 execute function public.fanfic_proteger_aviso();

create function public.fanfic_aviso(a uuid,evento text) returns void language sql set search_path='' as $$
 insert into public.notificaciones(destinatario_id,actor_id,tipo) values(a,a,'ff_'||evento)
$$;
revoke all on function public.fanfic_aviso(uuid,text) from public,anon,authenticated;

-- Bloqueos en orden escritor -> historia -> capítulo. No se suplanta al autor desde cron.
create function public.fanfic_salida_programada(p_id uuid,p_cap uuid,p_version int,ejecutar boolean)
returns void language plpgsql set search_path='' as $$
declare h public.fanfic_historias; c public.fanfic_capitulos; e public.fanfic_escritores;
begin
 select * into strict e from public.fanfic_escritores where user_id=(select autor_id from public.fanfic_historias where id=p_id) for update;
 select * into strict h from public.fanfic_historias where id=p_id for update;
 if e.bloqueado or not e.habilitado or not exists(select from public.administradores where user_id=e.user_id)
 then raise exception 'Publicación restringida';end if;
 if h.version is distinct from p_version then raise exception 'Versión desactualizada';end if;
 if h.visibilidad<>(case when p_cap is null then 'borrador' else 'publicada' end)
 or h.ficha is null or h.sinopsis !~ '[^[:space:]]' or h.titulo !~ '[^[:space:]]' then raise exception 'Historia incompleta o retirada';end if;
 select * into c from public.fanfic_capitulos where historia_id=h.id and (p_cap is null or id=p_cap) order by orden limit 1 for update;
 if not found or c.estado<>'borrador' or c.moderado or c.titulo !~ '[^[:space:]]' or c.contenido !~ '[^[:space:]]'
 or exists(select from public.fanfic_capitulos where historia_id=h.id and orden<c.orden and estado='borrador')
 then raise exception 'Revisá el contenido y orden del capítulo';end if;
 if ejecutar then
  update public.fanfic_capitulos set estado='publicado',publicado_el=now(),updated_at=now() where id=c.id;
  update public.fanfic_historias set visibilidad='publicada',publicada_el=case when p_cap is null then now() else publicada_el end,
   version=version+1,updated_at=now(),programada=null,destino=null,version_programada=null,error_programa=null where id=h.id;
 end if;
end $$;
revoke all on function public.fanfic_salida_programada(uuid,uuid,int,boolean) from public,anon,authenticated;

create function public.fanfic_despachar() returns int language plpgsql security definer set search_path='' as $$
declare fila record; h public.fanfic_historias; fallo text; n int:=0;
begin
 if not pg_try_advisory_xact_lock(14042026,4) then return 0;end if;
 for fila in select id,autor_id from public.fanfic_historias where programada<=now() order by programada limit 25 loop
  perform 1 from public.fanfic_escritores where user_id=fila.autor_id for update skip locked;
  if not found then continue;end if;
  select * into h from public.fanfic_historias where id=fila.id and programada<=now() for update skip locked;
  if not found then continue;end if;
  fallo:=null;
  begin
   perform public.fanfic_salida_programada(h.id,h.destino,h.version_programada,true);
  exception when others then
   fallo:=case when sqlstate='P0001' then sqlerrm else 'Error de ejecución. Revisá la programación.' end;
   update public.fanfic_historias set programada=null,destino=null,version_programada=null,error_programa=fallo,
    version=version+1,updated_at=now() where id=h.id;
  end;
  insert into public.fanfic_bitacora(autor,accion,historia,capitulo,motivo)
   values(h.autor_id,case when fallo is null then 'programada' else 'error' end,h.id,h.destino,fallo);
  perform public.fanfic_aviso(h.autor_id,case when fallo is null then 'programada' else 'error' end);
  n:=n+1;
 end loop;
 return n;
end $$;
revoke all on function public.fanfic_despachar() from public,anon,authenticated;

alter function public.fanfic_operar(text,uuid,int,uuid,text,text,uuid,boolean) rename to fanfic_base3;
revoke all on function public.fanfic_base3(text,uuid,int,uuid,text,text,uuid,boolean) from public,anon,authenticated;

create function public.fanfic_gestion(p_accion text,p_historia uuid default null,p_version int default null,
 p_capitulo uuid default null,p_autor uuid default null,p_fecha timestamptz default null,p_motivo text default null,
 p_detalle text default null,p_denuncia uuid default null)
returns uuid language plpgsql security definer set search_path='' as $$
declare u uuid:=auth.uid(); a uuid; h public.fanfic_historias; e public.fanfic_escritores;
 c public.fanfic_capitulos; d public.denuncias; r uuid; f timestamptz;
begin
 if u is null or public.es_administrador() is not true then raise exception 'Acceso denegado';end if;
 if p_accion is null or length(p_motivo)>500 or length(p_detalle)>500 then raise exception 'Parámetros inválidos';end if;
 if p_accion in ('rechazar','corregir','retirar','sancionar') and coalesce(p_motivo,'') !~ '[^[:space:]]'
 then raise exception 'Indicá un motivo';end if;
 if p_accion in ('sancionar','revocar') then
  a:=p_autor;
  update public.fanfic_escritores set bloqueado=p_accion='sancionar',
   restriccion=case when p_accion='sancionar' then p_motivo end,
   restringido_el=case when p_accion='sancionar' then now() end
   where user_id=a and bloqueado=(p_accion='revocar');
  if not found then raise exception 'Restricción inexistente o duplicada';end if;
  p_historia:=null;p_capitulo:=null;
  if p_accion='sancionar' then
   for h in update public.fanfic_historias set programada=null,destino=null,version_programada=null,
    error_programa='Programación cancelada por restricción',version=version+1,updated_at=now()
    where autor_id=a and programada is not null returning * loop
    perform public.fanfic_aviso(a,'error');
   end loop;
  end if;
 elsif p_accion in ('revisada','descartada') then
  update public.denuncias set estado=p_accion where id=p_denuncia and estado='pendiente'
   and tipo in ('fanfic_historia','fanfic_capitulo') returning * into d;
  if not found then raise exception 'Denuncia ya resuelta o inexistente';end if;
  p_capitulo:=case when d.tipo='fanfic_capitulo' then d.objeto_id end;
  p_historia:=case when p_capitulo is null then d.objeto_id else (select historia_id from public.fanfic_capitulos where id=p_capitulo) end;
  select autor_id into a from public.fanfic_historias where id=p_historia;
 else
  select autor_id into a from public.fanfic_historias where id=p_historia;
  if not found then
   if p_accion='aprobar' then raise exception 'Historia no pendiente';end if;
   raise exception 'Historia no elegible';
  end if;
  select * into strict e from public.fanfic_escritores where user_id=a for update;
  select * into strict h from public.fanfic_historias where id=p_historia for update;
  if p_version is distinct from h.version then raise exception 'Versión desactualizada';end if;
  if p_capitulo is not null then
   select * into strict c from public.fanfic_capitulos where id=p_capitulo and historia_id=h.id for update;
  end if;
  if p_accion='denunciar' then
   if a=u or h.visibilidad<>'publicada' or (c.id is not null and (c.estado<>'publicado' or c.moderado))
    or p_motivo is null or (p_motivo='otro' and coalesce(p_detalle,'') !~ '[^[:space:]]') then raise exception 'Denuncia inválida';end if;
   insert into public.denuncias(denunciante_id,tipo,objeto_id,motivo,detalle)
    values(u,case when c.id is null then 'fanfic_historia' else 'fanfic_capitulo' end,coalesce(c.id,h.id),p_motivo,p_detalle)
    on conflict do nothing returning id into r;
   if r is null then raise exception 'Ya denunciaste este contenido';end if;
   return r;
  end if;
  if u<>a and p_accion not in ('aprobar','rechazar','corregir','retirar') then raise exception 'Acceso denegado';end if;
  if c.id is not null and p_accion not in ('retirar','recuperar','programar','publicar_capitulo') then raise exception 'Destino inválido';end if;
  if h.programada is not null and p_accion not in ('cancelar','programar','retirar','recuperar') then raise exception 'Cancelá la programación primero';end if;
  if p_accion='programar' then
   if h.programada is not null and h.destino is distinct from c.id and h.version=h.version_programada
    then raise exception 'Cancelá la programación anterior';end if;
   if p_fecha is null or not isfinite(p_fecha) or p_fecha<=clock_timestamp() then raise exception 'Elegí una fecha futura';end if;
   perform public.fanfic_salida_programada(h.id,c.id,h.version,false);
   f:=p_fecha;
  elsif p_accion='cancelar' and h.programada is not null then null;
  elsif p_accion in ('corregir','rechazar') and h.visibilidad='pendiente' then
   update public.fanfic_historias set visibilidad='borrador',revision=p_accion,motivo_revision=p_motivo where id=h.id;
  elsif p_accion in ('revision','aprobar') then
   if h.titulo !~ '[^[:space:]]' or h.sinopsis !~ '[^[:space:]]' or h.ficha is null or
    exists(select from public.fanfic_capitulos where historia_id=h.id and (titulo !~ '[^[:space:]]' or contenido !~ '[^[:space:]]' or moderado))
    then raise exception 'Completá la ficha y los capítulos';end if;
   perform public.fanfic_base3(p_accion,h.id,h.version);
   update public.fanfic_historias set revision=p_accion,motivo_revision=null,
    publicada_el=case when p_accion='aprobar' then now() end where id=h.id;
   if p_accion='aprobar' then
    update public.fanfic_capitulos set publicado_el=now() where historia_id=h.id and estado='publicado' and publicado_el is null;
   end if;
  elsif p_accion='publicar' or (p_accion='publicar_capitulo' and c.id is not null) then
   perform public.fanfic_salida_programada(h.id,c.id,h.version,true);
  elsif p_accion in ('retirar','recuperar') and h.visibilidad='publicada' then
   if c.id is null then
    if p_accion='recuperar' then
     if exists(select from public.fanfic_capitulos where historia_id=h.id and moderado) then raise exception 'Retirada administrativa vigente';end if;
     update public.fanfic_capitulos set estado='borrador',publicado_el=null,updated_at=now() where historia_id=h.id and estado='publicado';
    end if;
    update public.fanfic_historias set visibilidad=case when p_accion='retirar' then 'retirada' else 'borrador' end,publicada_el=null where id=h.id;
   elsif c.estado='publicado' and not c.moderado then
    if p_accion='recuperar' and (exists(select from public.fanfic_capitulos where historia_id=h.id and estado='publicado' and orden>c.orden)
     or not exists(select from public.fanfic_capitulos where historia_id=h.id and estado='publicado' and orden<c.orden and not moderado))
     then raise exception 'Retirá primero el último capítulo o la historia completa';end if;
    update public.fanfic_capitulos set estado=case when p_accion='recuperar' then 'borrador' else estado end,
     moderado=p_accion='retirar',publicado_el=null,updated_at=now() where id=c.id;
    if not exists(select from public.fanfic_capitulos where historia_id=h.id and estado='publicado' and not moderado) then
     update public.fanfic_historias set visibilidad='retirada' where id=h.id;
    end if;
   else raise exception 'Capítulo no publicado';end if;
  else raise exception 'Acción o estado inválido';end if;
  if p_accion not in ('revision','aprobar','publicar','publicar_capitulo') then
   update public.fanfic_historias set version=version+1,updated_at=now(),programada=f,
    destino=case when f is not null then c.id end,version_programada=case when f is not null then version+1 end,error_programa=null where id=h.id;
  end if;
 end if;
 if p_accion in ('aprobar','rechazar','corregir','retirar','sancionar','revocar') then
  perform public.fanfic_aviso(a,p_accion);
 end if;
 insert into public.fanfic_bitacora(actor,autor,accion,historia,capitulo,motivo,denuncia)
 values(u,a,p_accion,p_historia,p_capitulo,p_motivo,case when p_accion in ('revisada','descartada') then p_denuncia end);
 return coalesce(p_historia,p_denuncia,a);
end $$;

-- Compatibilidad: las funciones de fichas y capítulos siguen delegando los borradores.
create function public.fanfic_operar(p_accion text,p_historia uuid default null,p_version integer default null,
 p_capitulo uuid default null,p_titulo text default null,p_texto text default null,p_autor uuid default null,p_yuri boolean default false)
returns uuid language plpgsql security definer set search_path='' as $$
begin
 if p_accion in ('crear','editar','agregar','guardar') then
  return public.fanfic_base3(p_accion,p_historia,p_version,p_capitulo,p_titulo,p_texto,p_autor,p_yuri);
 end if;
 if p_accion not in ('aprobar','revision','publicar','publicar_capitulo','retirar','sancionar','revocar') then raise exception 'Acción inválida';end if;
 return public.fanfic_gestion(p_accion,p_historia,p_version,p_capitulo,p_autor,null,p_texto);
end $$;

create function public.fanfic_panel(seccion text,buscar text default '',estado_f text default '',motivo_f text default '',
 desde timestamptz default null,hasta timestamptz default null,pagina int default 0)
returns setof jsonb language plpgsql stable security definer set search_path='' as $$
begin
 if auth.uid() is null or public.es_administrador() is not true then raise exception 'Acceso denegado';end if;
 if pagina is null or pagina not between 0 and 10000 or length(buscar)>120 then raise exception 'Filtro inválido';end if;
 return query
 with datos as (
 select h.id historia,h.autor_id autor,case when h.autor_id=auth.uid() or h.visibilidad in ('pendiente','publicada') then h.titulo else 'Borrador privado' end titulo,h.version,null::uuid capitulo,null::text cap,
  h.updated_at fecha,coalesce(h.revision,h.visibilidad) estado,h.motivo_revision motivo,null::text detalle,null::uuid denuncia,null::uuid actor
 from public.fanfic_historias h where seccion='revision' and (h.visibilidad='pendiente' or h.revision is not null)
 union all
 select h.id,h.autor_id,case when h.autor_id=auth.uid() or h.visibilidad='publicada' then h.titulo else 'Borrador privado' end,h.version,c.id,case when h.autor_id=auth.uid() then c.titulo end,h.programada,'programada',null,null,null,null
 from public.fanfic_historias h left join public.fanfic_capitulos c on c.id=h.destino where seccion='cola' and h.programada is not null
 union all
 select h.id,h.autor_id,case when h.visibilidad='publicada' then h.titulo end,h.version,c.id,case when c.estado='publicado' then c.titulo end,d.created_at,d.estado,d.motivo,d.detalle,d.id,null
 from public.denuncias d left join public.fanfic_capitulos c on d.tipo='fanfic_capitulo' and c.id=d.objeto_id
 left join public.fanfic_historias h on h.id=coalesce(c.historia_id,d.objeto_id)
 where seccion='denuncias' and d.tipo in ('fanfic_historia','fanfic_capitulo')
 union all
 select null,user_id,null,null,null,null,restringido_el,case when bloqueado then 'restringido' else 'activo' end,restriccion,null,null,null
 from public.fanfic_escritores where seccion='escritores'
 union all
 select b.historia,b.autor,case when h.autor_id=auth.uid() or h.visibilidad in ('pendiente','publicada') then h.titulo end,null,b.capitulo,case when h.autor_id=auth.uid() or c.estado='publicado' then c.titulo end,b.fecha,b.accion,b.motivo,null,b.denuncia,b.actor
 from public.fanfic_bitacora b left join public.fanfic_historias h on h.id=b.historia
 left join public.fanfic_capitulos c on c.id=b.capitulo where seccion='registro'
 )
 select to_jsonb(d)||jsonb_build_object('nombre',p.username,'bloqueado',e.bloqueado,'habilitado',e.habilitado)
 from datos d left join public.profiles p on p.id=d.autor left join public.fanfic_escritores e on e.user_id=d.autor
 where (estado_f='' or d.estado=estado_f or (estado_f='revision' and d.estado='pendiente'))
 and (motivo_f='' or d.motivo=motivo_f) and (desde is null or d.fecha>=desde) and (hasta is null or d.fecha<hasta)
 and (buscar='' or concat_ws(' ',p.username,d.autor,d.titulo,d.cap) ilike '%'||buscar||'%')
 order by d.fecha desc nulls last,d.autor,d.historia,d.denuncia,d.estado,d.actor limit 21 offset pagina*20;
end $$;
revoke all on function public.fanfic_operar(text,uuid,int,uuid,text,text,uuid,boolean),
 public.fanfic_gestion(text,uuid,int,uuid,uuid,timestamptz,text,text,uuid),
 public.fanfic_panel(text,text,text,text,timestamptz,timestamptz,int) from public,anon,authenticated;
grant execute on function public.fanfic_operar(text,uuid,int,uuid,text,text,uuid,boolean),
 public.fanfic_gestion(text,uuid,int,uuid,uuid,timestamptz,text,text,uuid),
 public.fanfic_panel(text,text,text,text,timestamptz,timestamptz,int) to authenticated;
end $migration$;
