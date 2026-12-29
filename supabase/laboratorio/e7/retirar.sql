-- Segundo paso, separado de la clausura de clientes anteriores.
-- Requiere evidencia externa del retiro de TODOS los consumidores de limpieza.
begin;
set local lock_timeout='1s';
set local statement_timeout='4s';
do $$declare f regprocedure:=to_regprocedure('public.urls_en_uso()');
begin
 if inet_server_addr() is not null or current_setting('listen_addresses')<>'' or
    current_database()<>'etapa45' or to_regclass('auth.users_ficticios') is null or
    laboratorio.disponible() or not exists(select from laboratorio.transicion where id
      and asistencia and retiro and modo='pausa' for update)
    or exists(select from laboratorio.en_vuelo) or exists(select from laboratorio.bajas where estado in ('reservada','pendiente','autorizada'))
    or (select count(*) from pg_policies where schemaname='storage' and tablename='objects'
        and policyname in ('e7_i','e7_d','e7_u') and permissive='RESTRICTIVE')<>3
    or f is null or (select count(*) from pg_proc where proname='urls_en_uso' and pronamespace='public'::regnamespace)<>1
    or not exists(select from pg_proc where oid=f and prosecdef and prosrc='select 1')
    or exists(select from unnest(array['anon','authenticated']) r where
     has_function_privilege(r,'public.eliminar_mi_cuenta()','execute') or not has_function_privilege(r,f,'execute'))
 then raise exception 'NO_APTO';end if;
 revoke execute on function public.urls_en_uso() from anon,authenticated restrict;
 if has_function_privilege('anon',f,'execute') or has_function_privilege('authenticated',f,'execute')
    or not has_function_privilege('service_role',f,'execute') then raise exception 'ACCESO_RESIDUAL';end if;
 update laboratorio.transicion set modo='cargas' where id;
end$$;
commit;
