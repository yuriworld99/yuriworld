-- Sólo para el clúster sin TCP del laboratorio. No es una migración.
do $$begin
 if inet_server_addr() is not null or current_setting('listen_addresses')<>'' or
 current_database()<>'etapa45' or to_regclass('auth.users_ficticios') is null then
  raise exception 'Se requiere el laboratorio aislado';
 end if;
end$$;
create schema laboratorio;
revoke all on schema laboratorio from public,anon,authenticated;
create table auth.sesiones_ficticias(
 id uuid primary key,user_id uuid not null references auth.users_ficticios on delete cascade,
 inicio timestamptz not null default now(),vence timestamptz not null default now()+interval '1 hour',
 mfa boolean not null default false);
insert into auth.sesiones_ficticias(id,user_id) select id,id from auth.users_ficticios;

create table laboratorio.bajas(
 uid uuid not null,operation uuid primary key,estado text not null
 check(estado in ('reservada','pendiente','autorizada','confirmada','restaurada')),
 kid text,files bytea,vence timestamptz not null default clock_timestamp()+interval '24 hours',
 limite timestamptz,fecha timestamptz not null default clock_timestamp(),
 check((estado in ('pendiente','autorizada'))=(files is not null)),
 check((files is null)=(kid is null)),
 check((estado='autorizada')=(limite is not null)));
alter table laboratorio.bajas enable row level security;
revoke all on laboratorio.bajas from public,anon,authenticated;
create unique index unica on laboratorio.bajas(uid) where estado in ('reservada','pendiente','autorizada');

-- El precontrol es independiente del navegador y de módulos futuros.
create function laboratorio.dependencias_adicionales(u uuid) returns boolean language sql
 set search_path='' as $$ select false $$;
create function laboratorio.dependencias(u uuid) returns boolean language sql
 set search_path='' as $$
 select exists(select from public.administradores where user_id=u)
 or exists(select from public.fanfic_historias where autor_id=u)
 or exists(select from public.fanfic_apuntes where autor_id=u)
 or exists(select from public.fanfic_objetivos where autor_id=u)
 or laboratorio.dependencias_adicionales(u)
$$;

-- Serializa con la reserva antes de aceptar altas. No conserva bloqueos de fila
-- ni una transacción abierta durante E/S externa.
-- El invocador no puede leer el diario. El dueño del disparador sólo ve uid y estado.
create role lector_reservas nologin noinherit;
grant usage,create on schema laboratorio to lector_reservas;
grant select(uid,estado) on laboratorio.bajas to lector_reservas;
create policy reserva_control on laboratorio.bajas for select to lector_reservas using(true);
create function laboratorio.proteger() returns trigger language plpgsql security definer set search_path='' as $$
declare col text; u uuid;
begin
 foreach col in array tg_argv loop
  u:=(to_jsonb(new)->>col)::uuid;
  if u is null then continue;end if;
  if not pg_try_advisory_xact_lock(hashtextextended(u::text,81)) or
     exists(select from laboratorio.bajas where uid=u and estado in ('reservada','pendiente','autorizada','confirmada')) then
   raise exception 'Cuenta reservada';
  end if;
 end loop;
 return new;
end$$;
alter function laboratorio.proteger() owner to lector_reservas;
revoke create on schema laboratorio from lector_reservas;
revoke all on function laboratorio.proteger() from public,anon,authenticated;
do $$
declare t record;
begin
 for t in select * from (values
 ('public.administradores','user_id'),('public.fanfic_escritores','user_id'),
 ('public.fanfic_historias','autor_id'),('public.fanfic_apuntes','autor_id'),
 ('public.fanfic_objetivos','autor_id'),
 ('auth.sesiones_ficticias','user_id')) as v(tab,col)
 loop
  execute format('create trigger %I before insert or update of %I on %s for each row execute function laboratorio.proteger(%L)',
   'reservar_'||t.col,t.col,t.tab::regclass,t.col);
 end loop;
end$$;

-- Estado previo reproducido sin tocar Auth, Storage ni la función originales.
create function public.eliminar_mi_cuenta() returns void language plpgsql as
$$begin raise exception 'Marcador inofensivo';end$$;
revoke all on function public.eliminar_mi_cuenta() from public,anon;
grant execute on function public.eliminar_mi_cuenta() to authenticated;
create table public.archivos_simulados(uid uuid not null, clave text primary key);
alter table public.archivos_simulados enable row level security;
create trigger validar_alta before insert or update on public.archivos_simulados
 for each row execute function laboratorio.proteger('uid');
grant select,insert,delete on public.archivos_simulados to authenticated;
create policy legada on public.archivos_simulados for all to authenticated
 using(uid=auth.uid()) with check(uid=auth.uid());
create table laboratorio.control(id boolean primary key check(id),activo boolean not null);
insert into laboratorio.control values(true,false);
alter table laboratorio.control enable row level security;
revoke all on laboratorio.control from public,anon,authenticated;
create function laboratorio.disponible() returns boolean language sql volatile set search_path='' as $$
 select exists(select from laboratorio.control where activo) and not exists(
  select from unnest(array['anon','authenticated']) r
   where has_function_privilege(r,'public.eliminar_mi_cuenta()','execute')
    or has_table_privilege(r,'public.archivos_simulados','delete'))
$$;

-- La autorización se consume dentro de la transacción del proveedor Auth ficticio.
create function laboratorio.recibo() returns trigger language plpgsql set search_path='' as $$
begin
 if tg_when='BEFORE' then
  perform 1 from laboratorio.bajas where uid=old.id and estado='autorizada'
    and limite>clock_timestamp() and vence>clock_timestamp() for update;
  if not found or not laboratorio.disponible() or laboratorio.dependencias(old.id) or
     exists(select from auth.sesiones_ficticias where user_id=old.id) then
   raise exception 'Baja no autorizada';
  end if;
 else
  update laboratorio.bajas set estado='confirmada',limite=null,files=null,kid=null
   where uid=old.id and estado='autorizada';
  if not found then raise exception 'Sin recibo';end if;
 end if;
 return old;
end$$;
create trigger baja_verificar before delete on auth.users_ficticios for each row execute function laboratorio.recibo();
create trigger baja_confirmar after delete on auth.users_ficticios for each row execute function laboratorio.recibo();
revoke all on all functions in schema laboratorio from public,anon,authenticated;

-- Protocolo para las altas externas. Registrar la intención ANTES de empezar la
-- E/S. No liberar una operación de resultado desconocido sólo porque venció.
create table laboratorio.en_vuelo(
 id uuid primary key,uid uuid not null,canal text not null check(canal in ('storage','r2','referencia')));
alter table laboratorio.en_vuelo enable row level security;
revoke all on laboratorio.en_vuelo from public,anon,authenticated;
create index operaciones_por_cuenta on laboratorio.en_vuelo(uid);
create trigger cercar before insert or update on laboratorio.en_vuelo for each row
 execute function laboratorio.proteger('uid');
