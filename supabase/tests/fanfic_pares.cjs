// Genera SQL para dos sesiones independientes. No conecta ni ejecuta consultas.
const assert = require('node:assert/strict');
const fs = require('node:fs');
function generar(lote,i,first){
const {ids,tag,u}=lote,a=7922410+3*i,b=a+1,signal=b+1;
let act=[['guardar','revision'],['sancionar','aprobar'],['publicar','publicar'],['publicar_capitulo','publicar_capitulo']][i][first?0:1]
let call="perform public.fanfic_operar('"+act+"','"+ids[i]+"',"+(i===1?2:1)+",'"+ids[i===3?8:4+i]+"','"+tag+"-C1','GL editado','"+u+"',true);"
return `do $race$
declare partner int; t timestamptz:=clock_timestamp(); ready timestamptz; done_at timestamptz; msg text;
begin
set local lock_timeout='1500ms';
perform set_config('request.jwt.claim.sub','${u}',true);
if not pg_try_advisory_xact_lock(${first?a:b}) then raise exception 'ocupado';end if;
loop
 select pid into partner from pg_locks where locktype='advisory' and objid=${first?b:signal} and classid=0 and objsubid=1 and granted;
 exit when partner is not null;
 if clock_timestamp()-t>interval '20 seconds' then raise exception 'sin pareja';end if;
 perform pg_sleep(0.02);
end loop;
SET LOCAL ROLE authenticated;
ready:=clock_timestamp();
${first?call+`
done_at:=clock_timestamp();
perform pg_advisory_xact_lock(${signal});
loop
 exit when pg_backend_pid()=any(pg_blocking_pids(partner));
 if clock_timestamp()-done_at>interval '600 ms' then raise exception 'sin bloqueo';end if;
 perform pg_sleep(0.005);
end loop;
msg:='bloqueo confirmado';`:`begin
${call}
raise exception 'éxito inesperado';
exception when raise_exception then
 if sqlerrm not like '${i===1?'Escritor sancionado':'Versión desactualizada'}%' then raise;end if;
 msg:=sqlerrm;
end;
done_at:=clock_timestamp();`}
perform set_config('qa.result',json_build_object('pid',pg_backend_pid(),'peer',partner,'previo_ms',1000*extract(epoch from ready-t),'operacion_ms',1000*extract(epoch from done_at-ready),'deteccion_ms',1000*extract(epoch from clock_timestamp()-done_at),'resultado',msg)::text,true);
end $race$;
select current_setting('qa.result')::json as resultado;`}
if (require.main === module) {
  const lote = JSON.parse(fs.readFileSync(0,'utf8'));
  const {ids,tag,u} = lote;
  assert(Array.isArray(ids) && ids.length===9 && new Set(ids).size===9);
  for(const id of [...ids,u]) assert(typeof id==='string' && /^[a-f0-9]{8}(-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(id));
  assert(typeof tag==='string' && /^GL-QA-[a-f0-9]{8}$/.test(tag));
  const escenario = Number(process.argv[2]);
  assert([1,2,3,4].includes(escenario));
  assert(['A','B'].includes(process.argv[3]));
  process.stdout.write(generar(lote,escenario-1,process.argv[3]==='A'));
}
