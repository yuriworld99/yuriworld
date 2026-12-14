-- Solo antes de uso real y sin tareas activas. Nunca purga registros.
do $rollback$
declare activo boolean;
begin
 set local lock_timeout='4s';
 set local search_path=pg_catalog,public;
 if to_regclass('cron.job') is not null then
  execute 'select exists(select from cron.job where command ilike ''%fanfic_despachar%'')' into activo;
  if activo then raise exception 'Desprogramar primero';end if;
 end if;
 lock table public.fanfic_escritores,public.fanfic_historias,public.fanfic_capitulos,
  public.fanfic_bitacora,public.denuncias,public.notificaciones in access exclusive mode;
 if exists(table public.fanfic_bitacora) or exists(table public.fanfic_historias)
 or exists(table public.fanfic_escritores) or exists(table public.fanfic_capitulos)
 or exists(select from public.denuncias where tipo in ('fanfic_historia','fanfic_capitulo'))
 or exists(select from public.notificaciones where left(tipo,3)='ff_') then
  raise exception 'Datos presentes. Detener y conservar el esquema';end if;
 drop function public.fanfic_panel(text,text,text,text,timestamptz,timestamptz,int);
 drop function public.fanfic_operar(text,uuid,int,uuid,text,text,uuid,boolean);
 alter function public.fanfic_base3(text,uuid,int,uuid,text,text,uuid,boolean) rename to fanfic_operar;
 grant execute on function public.fanfic_operar(text,uuid,int,uuid,text,text,uuid,boolean) to authenticated;
 drop function public.fanfic_gestion(text,uuid,int,uuid,uuid,timestamptz,text,text,uuid);
 drop function public.fanfic_despachar();
 drop function public.fanfic_salida_programada(uuid,uuid,int,boolean);
 drop trigger fanfic_aviso_inmutable on public.notificaciones;
 drop function public.fanfic_proteger_aviso();
 drop function public.fanfic_aviso(uuid,text);
 drop policy fanfic_alta on public.denuncias;
 drop policy fanfic_cambio on public.denuncias;
 drop policy fanfic_baja on public.denuncias;
 drop policy fanfic_reserva on public.denuncias;
 drop index public.fanfic_denuncias;
 alter table public.denuncias drop constraint denuncias_tipo_check,
 add constraint denuncias_tipo_check check(tipo in ('publicacion','comentario','perfil','recomendacion')),
 drop constraint denuncias_motivo_check,
 add constraint denuncias_motivo_check check(motivo in ('spam','acoso','contenido_inapropiado','otro'));
 alter table public.notificaciones drop constraint notificaciones_tipo_check,
 add constraint notificaciones_tipo_check check(tipo in ('me_gusta','comentario','respuesta','repost','seguidor','mencion','me_gusta_respuesta','cita'));
 alter policy capitulos on public.fanfic_capitulos using(exists(select from public.fanfic_historias h where h.id=historia_id
  and (h.autor_id=(select auth.uid()) or (h.visibilidad='pendiente' and orden=1) or estado='publicado')));
 drop table public.fanfic_bitacora;
 drop index public.fanfic_cola;
 alter table public.fanfic_capitulos drop publicado_el,drop moderado;
 alter table public.fanfic_historias drop publicada_el,drop revision,drop motivo_revision,drop programada,drop destino,drop version_programada,drop error_programa;
 alter table public.fanfic_escritores drop restriccion,drop restringido_el;
end $rollback$;
