-- Exclusivo del clúster efímero creado por el workflow del PR 5.
\set ON_ERROR_STOP on
do $$
begin
 if current_database() <> 'etapa45' or inet_server_addr() is not null
    or current_setting('listen_addresses') <> '' or to_regnamespace('auth') is not null
 then raise exception 'Se requiere un clúster local vacío, sin TCP'; end if;
end $$;
create role anon nologin;
create role authenticated nologin;
create schema auth;
create table public.profiles(id uuid primary key);
insert into public.profiles select lpad(i::text,32,'0')::uuid from generate_series(1,3) i;
create function auth.uid() returns uuid language sql stable as $$
 select nullif(current_setting('test.uid',true),'')::uuid
$$;
grant usage on schema auth,public to anon,authenticated;
create function public.es_administrador() returns boolean language sql stable as $$
 select auth.uid() in (select lpad(i::text,32,'0')::uuid from generate_series(1,2) i)
$$;

\ir ../migrations/20261213115737_fanfiction_base_privada.sql
\ir ../migrations/20261213115822_fanfiction_permisos_administrativos.sql
\ir ../migrations/20261213120118_fanfiction_borradores_piloto.sql
\ir ../migrations/20261213120323_fanfiction_aprobacion_piloto.sql
\ir ../migrations/20261213234418_fanfic_etapa_uno.sql
\ir ../migrations/20261214073500_fanfic_fichas.sql
\ir ../migrations/20261214090000_fanfic_capitulos.sql
\ir publicacion-fixture.sql
\ir ../migrations/20261214213500_fanfic_publicacion.sql
-- catalogo.cjs instala la etapa 5 dentro de su propia transacción reversible.
