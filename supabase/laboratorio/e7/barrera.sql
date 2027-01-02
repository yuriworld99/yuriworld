-- Capa de laboratorio adicional sobre transicion.sql, antes del corte.
begin;
set local lock_timeout='1s';
set local statement_timeout='4s';
do $$begin
 if inet_server_addr() is not null or current_setting('listen_addresses')<>'' or
    current_database()<>'etapa45' or to_regclass('auth.users_ficticios') is null or
    not exists(select from laboratorio.control where id and not activo for update)
 then raise exception 'SOLO_LAB';end if;
end$$;
-- Un interruptor de bajas previamente armado podría quedar activo al retirar
-- los permisos anteriores. La fase de cargas nunca debe armarlo.
alter table laboratorio.control add constraint e7_solo_asistencia check(not activo);
create function laboratorio.comprobar_cierre() returns trigger
language plpgsql security definer set search_path='' as $$
begin
 if exists(select from unnest(array['anon','authenticated']) r where
   has_function_privilege(r,'public.eliminar_mi_cuenta()','execute') or
   has_function_privilege(r,'public.urls_en_uso()','execute') or
   has_table_privilege(r,'public.archivos_simulados','insert,update,delete') or
   has_table_privilege(r,'storage.objects','truncate') or
   exists(select from pg_roles where rolname=r and (rolsuper or rolbypassrls)))
 or not exists(select from pg_class where oid='storage.objects'::regclass and relrowsecurity)
 or (select count(*) from pg_policy p where p.polrelid='storage.objects'::regclass
   and not p.polpermissive and (p.polname,p.polcmd) in (('e7_i','a'),('e7_u','w'),('e7_d','d'))
   and p.polroles @> array['anon'::regrole::oid,'authenticated'::regrole::oid]
   and (p.polcmd='a' or p.polqual is not null) and (p.polcmd='d' or p.polwithcheck is not null))<>3
 then raise exception 'CIERRE_INCOMPLETO';end if;
 return new;
end$$;
revoke all on function laboratorio.comprobar_cierre() from public,anon,authenticated,guard_motor;
create trigger e7_habilitar before insert or update on laboratorio.transicion
 for each row when (new.modo='cargas') execute function laboratorio.comprobar_cierre();
-- No impedir el acuse de operaciones ya en curso durante una pausa.
create trigger e7_verificar before insert on laboratorio.guard_cargas
 for each row execute function laboratorio.comprobar_cierre();
commit;
