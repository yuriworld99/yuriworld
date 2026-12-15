-- Una única instalación transaccional. No cambia datos, políticas ni Cron.
begin;
create index fanfic_catalogo_caps on public.fanfic_capitulos(historia_id,orden)
 include (publicado_el) where estado='publicado' and not moderado;

create function public.fanfic_normalizar(text) returns text
language sql immutable parallel safe set search_path=pg_catalog as $$
 select translate(lower(trim(coalesce($1,''))),'ÁÉÍÓÚÜÑáéíóúüñ','aeiouunaeiouun')
$$;
revoke all on function public.fanfic_normalizar(text) from public,anon,authenticated;

create function public.fanfic_catalogo(p jsonb default '{}') returns jsonb
language plpgsql stable security definer set search_path=pg_catalog,public as $$
declare
 modo text:=coalesce(p->>'modo','inicio');
 resultado jsonb;
 pagina int;
 actual uuid;
 ordenamiento text:=p->>'orden';
begin
 if auth.uid() is null or public.es_administrador() is not true then
   raise exception 'Acceso denegado' using errcode='42501';
 end if;
 if modo not in ('inicio','lista','ficha') or jsonb_typeof(p)<>'object'
   or octet_length(p::text)>18000 then raise exception 'Consulta inválida'; end if;
 pagina:=coalesce((p->>'pagina')::int,0);
 if pagina not between 0 and 1000000 then raise exception 'Página inválida'; end if;
 if modo='ficha' then actual:=(p->>'id')::uuid; end if;

 with visibles as not materialized (
   select c.historia_id,c.titulo,c.orden,c.publicado_el
   from public.fanfic_capitulos c join public.fanfic_historias h on h.id=c.historia_id
   where c.estado='publicado' and not c.moderado and (c.publicado_el is null or c.publicado_el<=now())
     and c.id is distinct from h.destino and h.visibilidad='publicada'
     and (h.publicada_el is null or h.publicada_el<=now())
     and h.ficha->'derivada'='true'::jsonb
 ), obras as materialized (
   select h.id,h.titulo,h.sinopsis,h.estado_obra,h.fandom,h.etiquetas,
     coalesce(nullif(u.username,''),'Sin firma') autor,
     coalesce(h.publicada_el,h.created_at) publicada,
     coalesce(c.ultima,h.publicada_el,h.created_at) actualizada,c.cantidad,
     (select jsonb_object_agg(k,v) from jsonb_each(h.ficha) e(k,v)
       where k in ('edad','formato','idioma','canon','otros','personajes','parejas','generos',
                   'avisos','au','crossover','relacion')) ficha
   from public.fanfic_historias h
   join (select historia_id,count(*) cantidad,max(publicado_el) ultima from visibles group by historia_id) c
     on c.historia_id=h.id
   left join public.profiles u on u.id=h.autor_id
 ), claves as materialized (
   select o.id,k,trim(v) valor,fanfic_normalizar(v) clave
   from obras o cross join lateral (values
     ('fandom',concat_ws(',',fandom,ficha->>'otros')),('generos',ficha->>'generos'),
     ('parejas',ficha->>'parejas'),('avisos',ficha->>'avisos'),
     ('etiquetas',array_to_string(etiquetas,','))) t(k,s)
   cross join lateral unnest(string_to_array(s,',')) a(v) where trim(v)<>''
 ), grupos as (
   select k,min(valor) valor,count(distinct id) n from claves
   where modo='inicio' and k in ('fandom','generos','parejas') group by k,clave
 ), explorar as (
   select k,jsonb_agg(valor order by n desc,valor) valores from
    (select *,row_number() over(partition by k order by n desc,valor) rn from grupos) g
   where rn<=10 group by k
 ), inicio as (
   select s.seccion,x.id,x.pos from (values ('nuevas'),('recientes'),('completada'),('en_curso')) s(seccion)
   cross join lateral (
     select id,row_number() over(order by case when seccion='nuevas' then publicada else actualizada end desc,id) pos
     from obras where modo='inicio' and (seccion in ('nuevas','recientes') or estado_obra=seccion)
     order by pos limit 3
   ) x
 ), lista as (
   select id,row_number() over(order by
     case when ordenamiento='az' then fanfic_normalizar(titulo) end,
     case when ordenamiento='za' then fanfic_normalizar(titulo) end desc,
     case when ordenamiento='mas' then cantidad end desc,
     case when ordenamiento='menos' then cantidad end,
     case when ordenamiento='actualizada' then actualizada end desc,
     publicada desc,id) pos
   from obras o where modo='lista'
     and strpos(fanfic_normalizar(concat_ws(' ',titulo,autor,fandom,sinopsis,ficha->>'otros',
       ficha->>'personajes',ficha->>'parejas',ficha->>'generos',array_to_string(etiquetas,' '))),
       fanfic_normalizar(p->>'q'))>0
     and (nullif(p->>'estado','') is null or estado_obra=p->>'estado')
     and cantidad between coalesce(nullif(p->>'min','')::int,1) and coalesce(nullif(p->>'max','')::int,2147483647)
     and not exists(select from unnest(array['idioma','edad','formato','au','crossover']) f
       where nullif(p->>f,'') is not null and fanfic_normalizar(ficha->>f)<>fanfic_normalizar(p->>f))
     and not exists(select from unnest(array['fandom','generos','parejas','avisos']) f
       where nullif(p->>f,'') is not null and not exists(
         select from claves a where a.id=o.id and a.k=f and a.clave=fanfic_normalizar(p->>f)))
   order by pos limit 10 offset pagina*9
 ), afines as (
   select a.id,count(distinct a.k) puntos from claves a join claves b using(k,clave)
   where modo='ficha' and b.id=actual and a.id<>actual and a.k<>'avisos'
   group by a.id order by puntos desc,a.id limit 3
 ), seleccion as (
   select id from inicio union select id from lista where pos<=pagina*9+9
   union select actual union select id from afines
 ), caps as (
   select titulo,orden from visibles where historia_id=actual order by orden limit 30 offset pagina*30
 )
 select jsonb_build_object(
   'obras',coalesce((select jsonb_object_agg(o.id,to_jsonb(o)||jsonb_build_object(
     'sinopsis',case when o.id=actual then o.sinopsis else left(o.sinopsis,220) end,
     'portada_webp',h.portada_webp))
     from seleccion s join obras o using(id) join public.fanfic_historias h using(id)),'{}'),
   'inicio',(select jsonb_object_agg(seccion,ids) from
     (select seccion,jsonb_agg(id order by pos) ids from inicio group by seccion) g),
   'explorar',(select jsonb_object_agg(k,valores) from explorar),
   'lista',(select jsonb_agg(id order by pos) from lista where pos<=pagina*9+9),
   'mas',(select count(*)>9 from lista),
   'afines',(select jsonb_agg(id order by puntos desc,id) from afines),
   'capitulos',(select jsonb_agg(titulo order by orden) from caps)
 ) into resultado;
 return resultado;
end $$;
revoke all on function public.fanfic_catalogo(jsonb) from public,anon,authenticated;
grant execute on function public.fanfic_catalogo(jsonb) to authenticated;
commit;
