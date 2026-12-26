-- Único SELECT. Resultado privado con huellas de rutas. Mantener fuera de Git.
-- Las tres primeras fuentes corresponden a la definición observada de urls_en_uso.
with enlaces(actor,url,adicional) as (
 select id,unnest(array[avatar_url,banner_url]),false from public.profiles
 union all select user_id,unnest(array[imagen_url,rec_portada_url]||imagenes),false from public.publicaciones
 union all select user_id,portada_url,false from public.recomendaciones
 union all select user_id,gif_url,true from public.respuestas
 union all select autor_id,portada_url,true from public.fanfic_historias
), claves as (
 select actor,adicional,url ~* '^https://pub-c643606c6a4545f18f9677fe2dca68ee\.r2\.dev/' directo,
 regexp_replace(regexp_replace(url,'^https://(img\.yuriworld\.org|pub-c643606c6a4545f18f9677fe2dca68ee\.r2\.dev)/','','i'),'[?#].*$','') k
 from enlaces where url ~* '^https://(img\.yuriworld\.org|pub-c643606c6a4545f18f9677fe2dca68ee\.r2\.dev)/'
), rutas as (
 select encode(sha256(convert_to(k,'UTF8')),'hex') huella,count(distinct actor) actores,
   count(*) referencias, count(*) filter(where directo) alias_r2,
   bool_and(adicional) solo_extra,
   coalesce(bool_or(actor::text=split_part(k,'/',2)),false) coincide_carpeta,
   bool_or(actor is null) or k='' or k ~ '%|//|[\\]|[[:cntrl:]]|[[:space:]]|(^|/)\.{1,2}(/|$)' or k like '/%' or k like '%/' dudosa
 from claves group by k
)
select jsonb_build_object('origen','yw-img-r2-v2','momento',now(),
 'total',count(*),'dudosas',count(*) filter(where dudosa),
 'referencias',coalesce(sum(referencias),0),'directasR2',coalesce(sum(alias_r2),0),
 'soloFuentesAdicionales',count(*) filter(where solo_extra),
 'sinActorDeCarpeta',count(*) filter(where not coincide_carpeta),
 'compartidas',count(*) filter(where actores>1),
 'huella',encode(sha256(convert_to(string_agg(huella,chr(10) order by huella collate "C"),'UTF8')),'hex'),
 'rutas',jsonb_agg(jsonb_build_object('huella',huella,'actores',actores))) corte
from rutas;
