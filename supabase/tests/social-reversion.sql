-- Solo para ensayo en clúster local sin TCP. Revierte exclusivamente una instalación vacía.
begin;
do $$begin
 if inet_server_addr() is not null or current_setting('listen_addresses')<>'' or current_database() !~ '^etapa4[0-9]+$'
 then raise exception 'Solo fixture local';end if;
end$$;
lock table public.fanfic_historias,public.fanfic_capitulos,
 public.fanfic_comentarios,public.fanfic_votos,public.fanfic_reacciones,public.fanfic_resenas,
 public.fanfic_seguimientos_escritores,public.fanfic_seguimientos_historias,public.fanfic_limites,public.fanfic_entregas,
 public.denuncias,public.notificaciones in access exclusive mode nowait;
do $$begin
 if exists(select from public.fanfic_comentarios) or exists(select from public.fanfic_votos)
 or exists(select from public.fanfic_reacciones) or exists(select from public.fanfic_resenas)
 or exists(select from public.fanfic_seguimientos_escritores) or exists(select from public.fanfic_seguimientos_historias)
 or exists(select from public.fanfic_entregas) or exists(select from public.fanfic_limites) or exists(select from public.notificaciones where ff_historia is not null)
 or exists(select from public.denuncias where tipo in ('fanfic_comentario','fanfic_resena'))
 then raise exception 'Hay datos sociales. Conservar y revisar';end if;
end$$;
drop trigger ff7_historia on public.fanfic_historias;
drop trigger ff7_capitulo on public.fanfic_capitulos;
drop function public.fanfic_social;
drop function public.fanfic_social_publicado;
drop function public.fanfic_social_bloqueo;
drop function public.fanfic_social_limite;
drop table public.fanfic_comentarios,public.fanfic_votos,public.fanfic_reacciones,public.fanfic_resenas,
 public.fanfic_seguimientos_escritores,public.fanfic_seguimientos_historias,public.fanfic_limites,public.fanfic_entregas;
drop policy ff7_denuncias on public.denuncias;
drop index public.ff7_cola;
alter table public.denuncias drop constraint denuncias_tipo_check,
 add constraint denuncias_tipo_check check(tipo in ('publicacion','comentario','perfil','recomendacion','fanfic_historia','fanfic_capitulo'));
drop policy ff7_privado on public.notificaciones;
drop policy ff7_no_inventar on public.notificaciones;
drop index public.ff7_avisos;
alter table public.notificaciones drop constraint ff7_formato,drop column ff_historia,drop column ff_capitulo,
 drop column ff_objeto,drop constraint notificaciones_tipo_check,
 add constraint notificaciones_tipo_check check(tipo in ('me_gusta','comentario','respuesta','repost','seguidor','mencion','me_gusta_respuesta','cita',
 'ff_aprobar','ff_rechazar','ff_corregir','ff_programada','ff_error','ff_retirar','ff_sancionar','ff_revocar'));
create or replace trigger notificaciones_push after insert on public.notificaciones
 for each row execute function public.avisar_push();
drop index public.ff7_cap_historia;
commit;
