begin;
do $$begin
 if current_database() !~ '^etapa4[0-9]*$' or inet_server_addr() is not null then raise exception 'Solo base local de etapa 4 sobre socket';end if;
end$$;
-- Desde una copia local descartable de etapa 3, sin usuarios reales.
alter table profiles add column username text;
update profiles set username=case when id::text like '%1' then 'luna' else 'iris' end;
create table administradores as select id user_id from profiles where id::text not like '%3';
grant select on administradores,profiles to authenticated;
create table denuncias(id uuid primary key default gen_random_uuid(),denunciante_id uuid default auth.uid() references profiles,
 tipo text check(tipo in ('publicacion','comentario','perfil','recomendacion')), objeto_id uuid,motivo text check(motivo in ('spam','acoso','contenido_inapropiado','otro')),
 detalle text check(length(detalle)<=500),estado text default 'pendiente' check(estado in ('pendiente','revisada','descartada')),created_at timestamptz default now(),unique(denunciante_id,tipo,objeto_id));
alter table denuncias enable row level security;
create policy leer on denuncias for select using(denunciante_id=auth.uid() or es_administrador());
create policy insertar on denuncias for insert with check(denunciante_id=auth.uid() and estado='pendiente');
create policy decidir on denuncias for update using(es_administrador());
grant select,insert,update,delete on denuncias to authenticated;
create table notificaciones(id uuid primary key default gen_random_uuid(),destinatario_id uuid references profiles,actor_id uuid references profiles,
 tipo text check(tipo in ('me_gusta','comentario','respuesta','repost','seguidor','mencion','me_gusta_respuesta','cita')),leida boolean default false,created_at timestamptz default now(),publicacion_id uuid,respuesta_id uuid);
alter table notificaciones enable row level security;
create policy leer on notificaciones for select using(destinatario_id=auth.uid());
grant select on notificaciones to authenticated;

commit;
