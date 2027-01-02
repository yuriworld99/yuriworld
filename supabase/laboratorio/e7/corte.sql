-- Ensayo. Nunca enviar a un proyecto real. Transición a modo asistido sin
-- habilitar bajas automáticas. El operador privado es el único que autoriza.
begin;
set local lock_timeout='1s';
set local statement_timeout='4s';
do $$begin
 if inet_server_addr() is not null or current_setting('listen_addresses')<>'' or
    current_database()<>'etapa45' or to_regclass('auth.users_ficticios') is null or
    laboratorio.disponible() or not exists(select from laboratorio.transicion where id
       and asistencia and modo='pausa' for update)
    or exists(select from laboratorio.en_vuelo)
    or exists(select from laboratorio.bajas where estado in ('pendiente','reservada','autorizada'))
 then raise exception 'NO_APTO'; end if;
end$$;
revoke execute on function public.eliminar_mi_cuenta() from anon,authenticated restrict;
revoke insert,update,delete on public.archivos_simulados from anon,authenticated restrict;
-- Reglas adicionales restrictivas. Dejar intactas las políticas de lectura.
create policy e7_i on storage.objects as restrictive for insert to anon,authenticated
 with check(bucket_id not in ('muro','portadas','avatares','banners'));
create policy e7_u on storage.objects as restrictive for update to anon,authenticated
 using(bucket_id not in ('muro','portadas','avatares','banners'))
 with check(bucket_id not in ('muro','portadas','avatares','banners'));
create policy e7_d on storage.objects as restrictive for delete to anon,authenticated
 using(bucket_id not in ('muro','portadas','avatares','banners'));
do $$begin
 if exists(select from unnest(array['anon','authenticated']) r where
     has_function_privilege(r,'public.eliminar_mi_cuenta()','execute') or
     has_table_privilege(r,'public.archivos_simulados','insert,update,delete'))
 then raise exception 'ACCESO_RESIDUAL';end if;
end$$;
commit;
