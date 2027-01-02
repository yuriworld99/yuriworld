-- Exclusivo para el laboratorio creado por el ejecutor de E.5.
do $$begin
 if inet_server_addr() is not null or current_setting('listen_addresses')<>'' or
    current_database()<>'etapa45' or to_regclass('auth.users_ficticios') is null or
    laboratorio.disponible() then raise exception 'SOLO_LAB';end if;
end$$;
create table laboratorio.transicion(
 id bool primary key check(id),ancla text not null check(ancla ~ '^[a-f0-9]{64}$'),
 modo text not null default 'pausa' check(modo in ('pausa','cargas')),
 retiro bool not null default false,asistencia bool not null default false);
alter table laboratorio.transicion enable row level security;
revoke all on laboratorio.transicion from public,anon,authenticated,guard_motor;
-- Bloqueo compartido hasta confirmar la reserva. Pausar no impide los acuses
-- ni entrega derechos sobre la tabla de control a los roles de aplicación.
create function laboratorio.admitir() returns trigger language plpgsql security definer set search_path='' as $$
begin
 perform 1 from laboratorio.transicion where id and modo='cargas' and asistencia and retiro
  and ancla=current_setting('yw.ancla_privada',true) for share;
 if not found or laboratorio.disponible() then raise exception 'PAUSA';end if;
 return new;
end$$;
revoke all on function laboratorio.admitir() from public,anon,authenticated;
create trigger control_e7 before insert on laboratorio.guard_cargas for each row execute function laboratorio.admitir();
