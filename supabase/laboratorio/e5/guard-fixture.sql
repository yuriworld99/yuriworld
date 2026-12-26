-- Solo desarrollo. Se evalúa dentro de la transacción del laboratorio.
do $$begin
 if inet_server_addr() is not null or current_setting('listen_addresses')<>''
    or current_database()<>'etapa45' or to_regclass('auth.users_ficticios') is null
    or laboratorio.disponible() then raise exception 'Se requiere el laboratorio de bajas desactivadas'; end if;
end$$;

create table laboratorio.guard_cargas(
 id uuid primary key, uid uuid not null, sid uuid not null,
 canal text not null check(canal in ('r2','storage')),
 clave text not null check(split_part(clave,'/',2)=uid::text and length(clave)<=200),
 huella text not null check(huella ~ '^[0-9a-f]{64}$'),
 tamano integer not null check(tamano between 1 and 5242880),
 inicio timestamptz not null default clock_timestamp(),
 vence timestamptz not null,
 resultado text check(resultado in ('stored','collision','absent')),
 version text, cierre timestamptz,
 check(vence>inicio),
 check((resultado is null)=(cierre is null)),
 check((resultado is not distinct from 'stored')=(version is not null)));
create unique index guard_destino on laboratorio.guard_cargas(clave) where resultado is null;
create index guard_vencimiento on laboratorio.guard_cargas(vence) where resultado is null;
alter table laboratorio.guard_cargas enable row level security;
revoke all on laboratorio.guard_cargas from public,anon,authenticated;

-- El rol de la prueba carece de privilegios de baja y de administración de sesiones.
create role guard_motor nologin noinherit;
grant usage on schema laboratorio,auth to guard_motor;
grant select,insert,update(resultado,version,cierre) on laboratorio.guard_cargas to guard_motor;
grant select,insert,delete on laboratorio.en_vuelo to guard_motor;
grant select(id,user_id,mfa,inicio,vence) on auth.sesiones_ficticias to guard_motor;
create policy motor_guard on laboratorio.guard_cargas to guard_motor using(true) with check(true);
create policy motor_vuelo on laboratorio.en_vuelo to guard_motor
 using(canal in ('storage','r2')) with check(canal in ('storage','r2'));
