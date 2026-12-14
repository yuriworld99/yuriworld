-- Solo para un clúster local vacío y descartable.
create role anon;
create role authenticated;
create schema auth;
create function auth.uid() returns uuid language sql as $$ select coalesce(current_setting('test.uid',true),current_setting('request.jwt.claims',true)::json->>'sub')::uuid $$;
grant usage on schema auth to authenticated;
create table profiles(id uuid primary key);
insert into profiles select lpad(i::text,32,'0')::uuid from generate_series(1,3) i;
create function es_administrador() returns boolean language sql as $$
  select auth.uid() in (select lpad(i::text,32,'0')::uuid from generate_series(1,2) i)
$$;
create table fanfic_escritores(user_id uuid not null, habilitado boolean default false not null, bloqueado boolean default false not null, created_at timestamp with time zone default now() not null, PRIMARY KEY (user_id), FOREIGN KEY (user_id) REFERENCES profiles(id) ON DELETE CASCADE);
create table fanfic_historias(id uuid default gen_random_uuid() not null, autor_id uuid not null, titulo text not null, sinopsis text default ''::text not null, fandom text default ''::text not null, etiquetas text[] default '{}'::text[] not null, portada_url text, es_18 boolean default false not null, visibilidad text default 'borrador'::text not null, estado_obra text default 'en_curso'::text not null, created_at timestamp with time zone default now() not null, updated_at timestamp with time zone default now() not null, FOREIGN KEY (autor_id) REFERENCES fanfic_escritores(user_id) ON DELETE CASCADE, CHECK ((estado_obra = ANY (ARRAY['en_curso'::text, 'completada'::text, 'pausada'::text, 'abandonada'::text]))), CHECK ((cardinality(etiquetas) <= 30)), CHECK ((char_length(fandom) <= 200)), PRIMARY KEY (id), CHECK ((char_length(sinopsis) <= 3000)), CHECK (((char_length(btrim(titulo)) >= 1) AND (char_length(btrim(titulo)) <= 150))), CHECK ((visibilidad = ANY (ARRAY['borrador'::text, 'pendiente'::text, 'publicada'::text, 'retirada'::text]))));
create table fanfic_capitulos(id uuid default gen_random_uuid() not null, historia_id uuid not null, titulo text not null, orden integer not null, contenido text default ''::text not null, estado text default 'borrador'::text not null, created_at timestamp with time zone default now() not null, updated_at timestamp with time zone default now() not null, CHECK (((estado <> 'publicado'::text) OR (btrim(contenido) <> ''::text))), CHECK ((char_length(contenido) <= 250000)), CHECK ((estado = ANY (ARRAY['borrador'::text, 'publicado'::text]))), FOREIGN KEY (historia_id) REFERENCES fanfic_historias(id) ON DELETE CASCADE, UNIQUE (historia_id, orden), CHECK ((orden >= 0)), PRIMARY KEY (id), CHECK (((char_length(btrim(titulo)) >= 1) AND (char_length(btrim(titulo)) <= 150))));
alter table fanfic_escritores enable row level security;
grant select on fanfic_escritores to authenticated;
alter table fanfic_historias enable row level security;
grant select on fanfic_historias to authenticated;
alter table fanfic_capitulos enable row level security;
grant select on fanfic_capitulos to authenticated;
create policy fanfic_escritores_lectura_admin on public.fanfic_escritores for SELECT to authenticated using (( SELECT es_administrador() AS es_administrador));
create policy fanfic_escritores_restriccion_admin on public.fanfic_escritores for UPDATE to authenticated using (( SELECT es_administrador() AS es_administrador)) with check (( SELECT es_administrador() AS es_administrador));
create policy fanfic_piloto_capitulos_crear on public.fanfic_capitulos for INSERT to authenticated with check ((es_administrador() AND (estado = 'borrador'::text) AND (EXISTS ( SELECT 1
   FROM fanfic_historias h
  WHERE ((h.id = fanfic_capitulos.historia_id) AND (h.autor_id = auth.uid()) AND (h.visibilidad = 'borrador'::text))))));
create policy fanfic_piloto_capitulos_editar on public.fanfic_capitulos for UPDATE to authenticated using ((es_administrador() AND (estado = 'borrador'::text) AND (EXISTS ( SELECT 1
   FROM fanfic_historias h
  WHERE ((h.id = fanfic_capitulos.historia_id) AND (h.autor_id = auth.uid()) AND (h.visibilidad = 'borrador'::text)))))) with check ((es_administrador() AND (estado = 'borrador'::text) AND (EXISTS ( SELECT 1
   FROM fanfic_historias h
  WHERE ((h.id = fanfic_capitulos.historia_id) AND (h.autor_id = auth.uid()) AND (h.visibilidad = 'borrador'::text))))));
create policy fanfic_piloto_capitulos_lectura on public.fanfic_capitulos for SELECT to authenticated using (es_administrador());
create policy fanfic_piloto_historias_crear on public.fanfic_historias for INSERT to authenticated with check ((es_administrador() AND (autor_id = auth.uid()) AND (visibilidad = 'borrador'::text)));
create policy fanfic_piloto_historias_editar on public.fanfic_historias for UPDATE to authenticated using ((es_administrador() AND (autor_id = auth.uid()) AND (visibilidad = 'borrador'::text))) with check ((es_administrador() AND (autor_id = auth.uid()) AND (visibilidad = 'borrador'::text)));
create policy fanfic_piloto_historias_lectura on public.fanfic_historias for SELECT to authenticated using (es_administrador());
create policy fanfic_piloto_registro on public.fanfic_escritores for INSERT to authenticated with check (((user_id = auth.uid()) AND (NOT habilitado) AND (NOT bloqueado) AND es_administrador()));
grant insert (user_id) on public.fanfic_escritores to authenticated;
grant update (bloqueado) on public.fanfic_escritores to authenticated;
grant insert (autor_id, titulo, sinopsis, fandom, etiquetas, es_18, estado_obra) on public.fanfic_historias to authenticated;
grant update (titulo, sinopsis, fandom, etiquetas, es_18, estado_obra) on public.fanfic_historias to authenticated;
grant insert (historia_id, titulo, orden, contenido) on public.fanfic_capitulos to authenticated;
grant update (titulo, orden, contenido) on public.fanfic_capitulos to authenticated;
CREATE OR REPLACE FUNCTION public.fanfic_aprobar_primera_historia(p_historia uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare v_autor uuid; v_capitulo uuid;
begin
if auth.uid() is null or not coalesce(public.es_administrador(),false) then raise exception 'Acceso denegado'; end if;
select autor_id into v_autor from public.fanfic_historias where id=p_historia and visibilidad='pendiente' for update;
if not found then raise exception 'Historia no pendiente'; end if;
perform 1 from public.fanfic_escritores where user_id=v_autor and not bloqueado for update;
if not found then raise exception 'Escritor restringido'; end if;
select id into v_capitulo from public.fanfic_capitulos where historia_id=p_historia and btrim(contenido)<>'' order by orden limit 1 for update;
if not found then raise exception 'Capitulo requerido'; end if;
update public.fanfic_escritores set habilitado=true where user_id=v_autor;
update public.fanfic_capitulos set estado='publicado',updated_at=now() where id=v_capitulo;
update public.fanfic_historias set visibilidad='publicada',updated_at=now() where id=p_historia;
end; $function$
;
CREATE OR REPLACE FUNCTION public.fanfic_enviar_revision(p_historia uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
begin
if auth.uid() is null or not coalesce(public.es_administrador(),false) then raise exception 'Acceso denegado'; end if;
update public.fanfic_historias h set visibilidad='pendiente',updated_at=now() where h.id=p_historia and h.autor_id=auth.uid() and h.visibilidad='borrador' and exists(select 1 from public.fanfic_escritores e where e.user_id=h.autor_id and not e.bloqueado) and exists(select 1 from public.fanfic_capitulos c where c.historia_id=h.id and btrim(c.contenido)<>'');
if not found then raise exception 'Historia no elegible'; end if;
end; $function$
;
revoke execute on function fanfic_enviar_revision(uuid),fanfic_aprobar_primera_historia(uuid) from public;
grant execute on function fanfic_enviar_revision(uuid),fanfic_aprobar_primera_historia(uuid) to authenticated;
