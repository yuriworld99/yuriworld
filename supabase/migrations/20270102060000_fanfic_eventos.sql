-- Etapa 11. Instalar en una transacción. Sólo objetos nuevos y sin procesos en segundo plano.
set local lock_timeout = '3s';
set local statement_timeout = '30s';

create table public.fanfic_eventos (
  id uuid primary key default gen_random_uuid(),
  creador uuid references public.profiles(id) on delete set null,
  clase text not null check (clase in ('reto','convocatoria')),
  titulo text not null check (length(titulo) between 1 and 100 and titulo ~ '[^[:space:]]'),
  consigna text not null check (length(consigna) between 1 and 1500 and consigna ~ '[^[:space:]]'),
  reglas text not null check (length(reglas) between 1 and 2500 and reglas ~ '[^[:space:]]'),
  inicio timestamptz not null,
  fin timestamptz not null,
  estado text not null default 'borrador' check (estado in ('borrador','publicado','cancelado','finalizado')),
  cierre text check (length(cierre) between 1 and 500 and cierre ~ '[^[:space:]]'),
  revision integer not null default 1 check (revision > 0),
  check (isfinite(inicio) and isfinite(fin) and inicio < fin),
  check ((estado in ('cancelado','finalizado')) = (cierre is not null))
);
create index ff11_agenda on public.fanfic_eventos (estado,fin,id);
create index ff11_creador on public.fanfic_eventos (creador,inicio,id);

create table public.fanfic_inscripciones (
  id uuid primary key default gen_random_uuid(),
  evento uuid not null references public.fanfic_eventos(id) on delete restrict,
  autor uuid not null references public.fanfic_escritores(user_id) on delete cascade,
  obra uuid not null references public.fanfic_historias(id) on delete cascade,
  estado text not null default 'pendiente' check (estado in ('pendiente','aceptada','rechazada','retirada')),
  motivo text check (length(motivo) between 1 and 500 and motivo ~ '[^[:space:]]'),
  revision integer not null default 1 check (revision > 0),
  fecha timestamptz not null default clock_timestamp(),
  unique (evento,autor),
  unique (evento,obra),
  check ((estado='rechazada') = (motivo is not null))
);
create index ff11_autor on public.fanfic_inscripciones (autor,evento);
create index ff11_obra on public.fanfic_inscripciones (obra);
create index ff11_revision on public.fanfic_inscripciones (evento,estado,fecha,id);
alter table public.fanfic_eventos enable row level security;
alter table public.fanfic_inscripciones enable row level security;
revoke all on public.fanfic_eventos, public.fanfic_inscripciones from public,anon,authenticated;

-- No se confía en el reloj del navegador. La ventana es [inicio,fin).
create function public.ff11_etapa(e public.fanfic_eventos, instante timestamptz)
returns text language sql immutable set search_path='' as $$
  select case when e.estado <> 'publicado' then e.estado
    when instante < e.inicio then 'proximo' when instante < e.fin then 'abierto'
    else 'en_revision' end
$$;
revoke all on function public.ff11_etapa from public,anon,authenticated;

-- Obra publicada, autor actual y sin bloqueos. Jamás devolver borradores ni créditos privados.
create function public.ff11_visible(i public.fanfic_inscripciones, u uuid)
returns boolean language sql stable set search_path='' as $$
  select exists(select from public.fanfic_historias h
      join public.administradores a on a.user_id=h.autor_id
      where h.id=i.obra and h.autor_id=i.autor and public.ff10_visible(h.id))
    and not public.fanfic_social_bloqueo(i.autor,u)
$$;
revoke all on function public.ff11_visible from public,anon,authenticated;

create function public.fanfic_evento_gestionar(p jsonb)
returns jsonb language plpgsql security definer set search_path='' as $$
declare
  u uuid := public.ff10_actor();
  a text := p->>'accion';
  e public.fanfic_eventos;
begin
  if p ? 'sesion' and (p->>'sesion')::uuid is distinct from u then
    raise exception 'La sesión cambió' using errcode='42501';
  end if;
  if jsonb_typeof(p) is distinct from 'object' or octet_length(p::text)>24000
      or a is null or a not in ('crear','editar','publicar','cancelar','finalizar') then
    raise exception 'Acción de evento inválida';
  end if;
  if a <> 'crear' then
    select * into e from public.fanfic_eventos where id=(p->>'evento')::uuid for update;
    if not found or (e.creador is distinct from u and (e.estado='borrador' or exists(
        select from public.administradores where user_id=e.creador))) then
      raise exception 'Evento no disponible';
    end if;
    if e.revision is distinct from (p->>'revision')::integer then
      raise exception 'Versión desactualizada. Volvé a consultar';
    end if;
  end if;
  if a in ('crear','editar') then
    if a='editar' and e.estado <> 'borrador' then raise exception 'Las bases ya están publicadas'; end if;
    if p->'yuri' is distinct from 'true'::jsonb or exists(
      select from unnest(array['clase','titulo','consigna','reglas','inicio','fin']) k
      where jsonb_typeof(p->k) is distinct from 'string' or p->>k !~ '[^[:space:]]'
    ) then raise exception 'Completá las bases y confirmá la temática Yuri/GL'; end if;
    if a='crear' then
      insert into public.fanfic_eventos(creador,clase,titulo,consigna,reglas,inicio,fin)
        values(u,p->>'clase',trim(p->>'titulo'),trim(p->>'consigna'),trim(p->>'reglas'),
               (p->>'inicio')::timestamptz,(p->>'fin')::timestamptz) returning * into e;
    else
      update public.fanfic_eventos set clase=p->>'clase',titulo=trim(p->>'titulo'),
        consigna=trim(p->>'consigna'),reglas=trim(p->>'reglas'),inicio=(p->>'inicio')::timestamptz,
        fin=(p->>'fin')::timestamptz,revision=revision+1 where id=e.id returning * into e;
    end if;
  else
    if a='publicar' then
      if e.estado<>'borrador' or e.fin<=clock_timestamp() then raise exception 'Publicación no disponible'; end if;
    else
      if e.estado<>'publicado' or jsonb_typeof(p->'cierre') is distinct from 'string'
        or p->>'cierre' !~ '[^[:space:]]' then raise exception 'Se requiere un mensaje de cierre'; end if;
      if a='finalizar' then
        if clock_timestamp()<e.fin then raise exception 'El plazo aún no terminó'; end if;
        if exists(select from public.fanfic_inscripciones i where i.evento=e.id
            and i.estado='pendiente' and exists(select from public.fanfic_historias h
                join public.administradores ad on ad.user_id=h.autor_id
                where h.id=i.obra and h.autor_id=i.autor and public.ff10_visible(h.id))) then
          raise exception 'Todavía hay inscripciones por revisar';
        end if;
      end if;
    end if;
    update public.fanfic_eventos set
      estado=case a when 'publicar' then 'publicado' when 'cancelar' then 'cancelado' else 'finalizado' end,
      cierre=case when a<>'publicar' then trim(p->>'cierre') end,revision=revision+1
      where id=e.id returning * into e;
  end if;
  return jsonb_build_object('id',e.id,'revision',e.revision);
end $$;
revoke all on function public.fanfic_evento_gestionar from public,anon,authenticated;
grant execute on function public.fanfic_evento_gestionar to authenticated;

-- Toda mutación toma primero el evento. Para inscribir o admitir, después escritor, obra y ficha.
create function public.fanfic_evento_participar(p jsonb)
returns jsonb language plpgsql security definer set search_path='' as $$
declare
  u uuid := public.ff10_actor();
  a text := p->>'accion';
  e public.fanfic_eventos;
  i public.fanfic_inscripciones;
  h uuid;
  titular uuid;
  v integer := (p->>'revision')::integer;
begin
  if p ? 'sesion' and (p->>'sesion')::uuid is distinct from u then
    raise exception 'La sesión cambió' using errcode='42501';
  end if;
  if jsonb_typeof(p) is distinct from 'object' or octet_length(p::text)>5000
     or a is null or a not in ('inscribir','retirar','aceptar','rechazar') then
    raise exception 'Acción de inscripción inválida';
  end if;
  select * into e from public.fanfic_eventos where id=(p->>'evento')::uuid for update;
  if not found or e.estado='borrador' or (a<>'retirar' and e.estado<>'publicado') then
    raise exception 'Evento no disponible';
  end if;
  if a in ('inscribir','retirar') then
    select * into i from public.fanfic_inscripciones where evento=e.id and autor=u;
  else
    select * into i from public.fanfic_inscripciones where evento=e.id and id=(p->>'inscripcion')::uuid;
    if i.id is null or i.autor=u or not public.ff11_visible(i,u) then
      raise exception 'Inscripción no disponible para revisión';
    end if;
  end if;
  if i.id is null then
    if a<>'inscribir' or v is distinct from 0 or p->>'inscripcion' is not null then
      raise exception 'Inscripción no disponible';
    end if;
  elsif i.revision is distinct from v or i.id is distinct from (p->>'inscripcion')::uuid then
    raise exception 'Versión desactualizada. Volvé a consultar';
  end if;
  if a in ('inscribir','aceptar') then
    titular:=case when a='inscribir' then u else i.autor end;
    h:=case when a='inscribir' then (p->>'obra')::uuid else i.obra end;
    perform 1 from public.fanfic_escritores where user_id=titular and habilitado and not bloqueado for update;
    if not found then raise exception 'Escritor sin permiso para participar'; end if;
    perform 1 from public.fanfic_historias where id=h and autor_id=titular for update;
    if not found or not public.ff10_visible(h) or public.fanfic_social_bloqueo(titular,e.creador) then
      raise exception 'Obra no disponible';
    end if;
  end if;
  if a='inscribir' then
    if p->'bases' is distinct from 'true'::jsonb or (p->>'evento_revision')::integer is distinct from e.revision
       or public.ff11_etapa(e,clock_timestamp())<>'abierto' then
      raise exception 'Revisá las bases y el plazo de inscripción';
    end if;
    if i.id is null then
      insert into public.fanfic_inscripciones(evento,autor,obra) values(e.id,u,h) returning * into i;
    elsif i.estado='retirada' then
      update public.fanfic_inscripciones set obra=h,estado='pendiente',motivo=null,fecha=clock_timestamp(),
        revision=revision+1 where id=i.id and revision=v returning * into i;
    else raise exception 'Ya se registró una obra en este evento';
    end if;
  else
    if a='retirar' then
      if i.estado not in ('aceptada','pendiente') then raise exception 'No hay participación activa'; end if;
    elsif a='aceptar' and i.estado<>'pendiente' then raise exception 'La inscripción ya fue revisada';
    elsif a='rechazar' and (i.estado not in ('pendiente','aceptada')
        or jsonb_typeof(p->'motivo') is distinct from 'string' or p->>'motivo' !~ '[^[:space:]]') then
      raise exception 'Indicá el motivo de la moderación';
    end if;
    update public.fanfic_inscripciones set revision=revision+1,
      estado=case a when 'retirar' then 'retirada' when 'aceptar' then 'aceptada' else 'rechazada' end,
      motivo=case when a='rechazar' then trim(p->>'motivo') end
      where id=i.id and revision=v returning * into i;
  end if;
  if i.id is null then raise exception 'Inscripción no disponible'; end if;
  return jsonb_build_object('id',i.id,'estado',i.estado,'revision',i.revision);
end $$;
revoke all on function public.fanfic_evento_participar from public,anon,authenticated;
grant execute on function public.fanfic_evento_participar to authenticated;

-- Una página o un detalle por petición. El límite 21 permite indicar si quedan más resultados.
create function public.fanfic_eventos_consultar(p jsonb default '{}')
returns jsonb language plpgsql security definer set search_path='' as $$
declare
  u uuid := public.ff10_actor();
  instante timestamptz := statement_timestamp();
  pagina integer := coalesce((p->>'pagina')::integer,0);
  vista text := coalesce(p->>'vista','agenda');
  filas jsonb;
  detalle jsonb := '{}'::jsonb;
  e public.fanfic_eventos;
  propia public.fanfic_inscripciones;
  etapa text;
  gestor boolean;
  elegible boolean;
begin
  if p ? 'sesion' and (p->>'sesion')::uuid is distinct from u then
    raise exception 'La sesión cambió' using errcode='42501';
  end if;
  if jsonb_typeof(p) is distinct from 'object' or octet_length(p::text)>1024
    or pagina not between 0 and 100000 then raise exception 'Consulta inválida'; end if;
  if vista in ('agenda','abierto','proximo','archivo','mis','borradores') then
    select coalesce(jsonb_agg(r),'[]') into filas from (
      select x.id,x.titulo,x.clase,left(x.consigna,180) as resumen,x.inicio,x.fin,
        public.ff11_etapa(x,instante) as etapa,i.estado as participacion
      from public.fanfic_eventos x
      left join public.fanfic_inscripciones i on i.evento=x.id and i.autor=u
      where case vista
        when 'agenda' then x.estado='publicado' and x.fin>instante
        when 'abierto' then x.estado='publicado' and instante>=x.inicio and instante<x.fin
        when 'proximo' then x.estado='publicado' and x.inicio>instante
        when 'borradores' then x.estado='borrador' and x.creador=u
        when 'mis' then i.id is not null and x.estado<>'borrador'
        when 'archivo' then x.estado in ('cancelado','finalizado') or x.estado='publicado' and x.fin<=instante
      end
      order by case when vista='archivo' then x.fin end desc,x.inicio>instante,x.fin,x.id
      limit 21 offset pagina*20
    ) r;
  elsif vista in ('obras','revision','elegir') then
    select * into e from public.fanfic_eventos where id=(p->>'evento')::uuid;
    gestor:=e.creador is not distinct from u or (e.estado<>'borrador' and not exists(
      select from public.administradores where user_id=e.creador));
    if e.id is null or (e.estado='borrador' and not gestor) then raise exception 'Evento no disponible'; end if;
    etapa:=public.ff11_etapa(e,instante);
    select * into propia from public.fanfic_inscripciones where evento=e.id and autor=u;
    elegible:=etapa='abierto' and (propia.id is null or propia.estado='retirada')
      and exists(select from public.fanfic_escritores where user_id=u and habilitado and not bloqueado)
      and not public.fanfic_social_bloqueo(u,e.creador);
    detalle:=jsonb_build_object('evento',(to_jsonb(e)-'creador'-'estado') ||
      jsonb_build_object('gestor',gestor,'etapa',etapa,'elegible',elegible),
      'propia',case when propia.id is not null then jsonb_build_object('id',propia.id,
        'revision',propia.revision,'estado',propia.estado,'motivo',propia.motivo,
        'titulo',(select h.titulo from public.fanfic_historias h where h.id=propia.obra
          and h.autor_id=u and public.ff10_visible(h.id))) end);
    if vista='elegir' then
      if not elegible then raise exception 'Inscripción no disponible'; end if;
      select coalesce(jsonb_agg(r),'[]') into filas from (
        select h.id as obra,h.titulo from public.fanfic_historias h
        where h.autor_id=u and public.ff10_visible(h.id)
        order by h.titulo,h.id limit 21 offset pagina*20
      ) r;
    elsif e.estado in ('cancelado','borrador') then filas:='[]';
    elsif vista='revision' and e.estado<>'publicado' then raise exception 'Revisión cerrada';
    else
      select coalesce(jsonb_agg(r),'[]') into filas from (
        select i.obra,h.titulo,coalesce(nullif(pr.username,''),'Sin firma') as firma,
          case when i.autor<>u and e.estado='publicado' then i.id end as inscripcion,
          case when i.autor<>u and e.estado='publicado' then i.revision end as revision
        from public.fanfic_inscripciones i
        join public.fanfic_historias h on h.id=i.obra
        join public.profiles pr on pr.id=h.autor_id
        where i.evento=e.id and i.estado=case vista when 'revision' then 'pendiente' else 'aceptada' end
          and (vista<>'revision' or i.autor<>u) and public.ff11_visible(i,u)
        order by i.fecha,i.id limit 21 offset pagina*20
      ) r;
    end if;
  else raise exception 'Vista inválida';
  end if;
  return detalle || jsonb_build_object('items',filas-20,'mas',jsonb_array_length(filas)>20);
end $$;
revoke all on function public.fanfic_eventos_consultar from public,anon,authenticated;
grant execute on function public.fanfic_eventos_consultar to authenticated;
