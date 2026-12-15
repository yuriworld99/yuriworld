-- Sin cambios en las políticas, el catálogo original ni el programador.
begin;
create function public.fanfic_lector(p_historia uuid, p_capitulo uuid default null,
  p_pagina integer default null, p_ultimo uuid default null)
returns jsonb language plpgsql stable security definer set search_path=''
as $lector$
declare
  resultado jsonb;
begin
  if auth.uid() is null or public.es_administrador() is not true then
    raise exception 'Acceso denegado' using errcode='42501';
  end if;
  if p_historia is null or coalesce(p_pagina,0) not between 0 and 1000000 then
    raise exception 'Solicitud inválida' using errcode='22023';
  end if;

  -- Mismos criterios que fanfic_catalogo. El índice nunca materializa contenido.
  with visibles as materialized (
    select c.id,c.titulo,row_number() over w numero,
      lag(c.id) over w anterior,lead(c.id) over w siguiente
    from public.fanfic_capitulos c join public.fanfic_historias h on h.id=c.historia_id
    where h.id=p_historia and h.visibilidad='publicada'
      and (h.publicada_el is null or h.publicada_el<=now())
      and h.ficha->'derivada'='true'::jsonb
      and c.estado='publicado' and not c.moderado and c.id is distinct from h.destino
      and (c.publicado_el is null or c.publicado_el<=now())
    window w as (order by c.orden)
  ), pagina as (
    select coalesce(p_pagina, (select ((numero-1)/30)::int from visibles where id=p_capitulo),0) n
  ), indice as (
    select v.id,v.titulo,v.numero from visibles v,pagina
    where v.numero between pagina.n*30+1 and pagina.n*30+30 order by v.numero
  )
  select jsonb_build_object(
    'indice',coalesce((select jsonb_agg(i order by i.numero) from indice i),'[]'::jsonb),
    'pagina',(select n from pagina),
    'total',(select count(*) from visibles),
    'ultimo',(select id from visibles where id=p_ultimo)
  ) || case
    -- Ficha del catálogo con enlaces, sin cambiar la API de etapa 5.
    when p_capitulo is null then public.fanfic_catalogo(jsonb_build_object(
        'modo','ficha','id',p_historia,'pagina',coalesce(p_pagina,0))) - 'capitulos'
    when p_pagina is not null then '{}'::jsonb
    else jsonb_build_object('capitulo',(
      select to_jsonb(v) || jsonb_build_object(
        'historia',h.titulo,'autor',coalesce(nullif(u.username,''),'Sin firma'),
        'avisos',h.ficha->>'avisos','edad',h.ficha->>'edad',
        'documento',c.documento,'contenido',case when c.documento is null then c.contenido end)
      from visibles v join public.fanfic_capitulos c on c.id=v.id
      join public.fanfic_historias h on h.id=c.historia_id
      left join public.profiles u on u.id=h.autor_id where v.id=p_capitulo
    ))
  end into resultado;
  if p_capitulo is not null and p_pagina is null and resultado->'capitulo'='null'::jsonb then
    return null;
  end if;
  return resultado;
end
$lector$;
revoke all on function public.fanfic_lector(uuid,uuid,integer,uuid) from public, anon, authenticated;
grant execute on function public.fanfic_lector(uuid,uuid,integer,uuid) to authenticated;
commit;
