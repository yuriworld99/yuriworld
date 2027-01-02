#!/usr/bin/env bash
# Desde la raíz. Node con pg, PostgreSQL 17 y PostgREST. Chromium y Playwright para --regresion.
set -euo pipefail
sha256sum -c supabase/tests/estudio-historicas.sha256
echo '580ffc64485381f3f023fcaaf03af030a4dc8a902f514c568fdb6f5fddcadf42  supabase/migrations/20261219210000_fanfic_estudio.sql' | sha256sum -c -
unset PGPORT DATABASE_URL PGHOSTADDR PGSERVICE PGSERVICEFILE PGPASSWORD PGOPTIONS
tmp=$(mktemp -d /tmp/ff9.XXXXXXXX)
export PGPORT=5432 PGHOST="$tmp" PGDATABASE=etapa45 PGUSER=postgres
export CHROMIUM="${CHROMIUM:-/usr/bin/chromium}"
cleanup(){
  if [[ -n "${rest:-}" ]]; then kill "$rest" || true; fi
  if [[ -f "$tmp/db/postmaster.pid" ]]; then pg_ctl -D "$tmp/db" -m fast -w stop; fi
  if [[ "$tmp" == /tmp/ff9.???????? && ! -f "$tmp/db/postmaster.pid" ]]; then rm -rf -- "$tmp"; fi
}
trap cleanup EXIT
initdb -D "$tmp/db" -U postgres --auth-local=trust --auth-host=reject --encoding=UTF8 --locale=C.UTF-8
pg_ctl -D "$tmp/db" -o "-k $tmp -c listen_addresses='' -c unix_socket_permissions=0700" -l "$tmp/log" -w start
node <<'JS'
const {Client}=require('pg'),fs=require('fs'),path=require('path')
function read(p){return fs.readFileSync(p,'utf8').replace(/^\\set.*$/gm,'').replace(/^\\ir (.*)$/gm,(_,f)=>read(path.resolve(path.dirname(p),f)))}
;(async()=>{let c=new Client({database:'postgres'});await c.connect();await c.query('create database etapa45');await c.end();c=new Client();await c.connect();await c.query(read('supabase/tests/catalogo-ci.sql').replace(" 'etapa45'"," 'etapa45'"));await c.end()})().catch(e=>{console.error(e.message,e.where);process.exit(1)})
JS
if [[ ${1:-} == --baja ]]; then node supabase/tests/baja.cjs; exit; fi
if [[ ${1:-} == --regresion ]]; then
 node supabase/tests/estudio-historico.cjs
 for t in social social-pares catalogo lector; do node "supabase/tests/$t.cjs"; done
 node supabase/tests/social-acumulativo.cjs --biblioteca
 node supabase/tests/biblioteca.cjs
 exit
fi
if [[ ${1:-} == --ui ]]; then
  : "${SDK_FILE:?Indicá el SDK JS local de Supabase}"
export PGRST_SERVER_HOST=127.0.0.1 PGRST_SERVER_PORT=3456 PGRST_DB_ANON_ROLE=anon
export PGRST_DB_URI="postgres://postgres@/etapa45?host=${tmp//\//%2F}"
export PGRST_JWT_SECRET="$(openssl rand -hex 32)"
postgrest >"$tmp/rest.log" 2>&1 &
rest=$!
for i in {1..50}; do
  kill -0 "$rest"
  if curl -fsS -o /dev/null http://127.0.0.1:3456/ 2>/dev/null; then break; fi
  sleep .1
done
kill -0 "$rest"
  if [[ ${ESTUDIO_D:-} == general ]]; then node supabase/tests/estudio-general.cjs; else node supabase/tests/estudio-ui.cjs; fi
  exit
fi
if [[ ${1:-} == --fase-d ]]; then node supabase/tests/estudio-d.cjs; exit; fi
node supabase/tests/estudio.cjs
