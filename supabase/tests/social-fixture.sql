-- Exclusivo del clúster local de social.cjs. Reproduce contratos de C.1 sin datos reales ni HTTP.
alter table administradores add primary key(user_id),add foreign key(user_id) references profiles on delete cascade,add created_at timestamptz not null default now();
alter table administradores enable row level security;
create policy admin_lectura on administradores for select using(user_id=auth.uid());
create or replace function es_administrador() returns boolean language sql stable security definer set search_path=public as $$select exists(select from public.administradores where user_id=auth.uid())$$;
alter table bloqueos add created_at timestamptz not null default now(),add foreign key(bloqueador_id) references profiles on delete cascade,add foreign key(bloqueado_id) references profiles on delete cascade,add check(bloqueador_id<>bloqueado_id);
alter table bloqueos enable row level security;
create table publicaciones(id uuid primary key);
create table respuestas(id uuid primary key);
alter table notificaciones alter destinatario_id set not null,alter actor_id set not null,alter tipo set not null,alter leida set not null,alter created_at set not null,alter push_enviada set not null,add foreign key(publicacion_id) references publicaciones on delete cascade,add foreign key(respuesta_id) references respuestas on delete cascade;
CREATE INDEX notificaciones_destinatario_idx ON public.notificaciones USING btree (destinatario_id, leida, created_at DESC);CREATE UNIQUE INDEX notificaciones_unica_idx ON public.notificaciones USING btree (destinatario_id, actor_id, tipo, publicacion_id) WHERE (tipo = ANY (ARRAY['me_gusta'::text, 'repost'::text]));CREATE UNIQUE INDEX notificaciones_seguidor_idx ON public.notificaciones USING btree (destinatario_id, actor_id) WHERE (tipo = 'seguidor'::text);
grant select,insert,update,delete on notificaciones to authenticated;
create policy actualiza on notificaciones for update using(destinatario_id=auth.uid()) with check(destinatario_id=auth.uid());
create policy borra on notificaciones for delete using(destinatario_id=auth.uid());
create policy borra on denuncias for delete using(es_administrador());
alter table denuncias alter denunciante_id set not null,alter tipo set not null,alter objeto_id set not null,alter motivo set not null,alter estado set not null,alter created_at set not null;
alter function avisar_push() security definer;
alter function avisar_push() set search_path=public,extensions;
