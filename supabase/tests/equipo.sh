#!/usr/bin/env bash
# Desde la raíz. Node con pg, PostgreSQL 17 y PostgREST. Chromium y Playwright para --ui.
set -euo pipefail
sha256sum -c supabase/tests/estudio-historicas.sha256
echo '580ffc64485381f3f023fcaaf03af030a4dc8a902f514c568fdb6f5fddcadf42  supabase/migrations/20261219210000_fanfic_estudio.sql' | sha256sum -c -
if [[ ${1:-} == --restore ]];then
  export FF10_BACKUP="$(mktemp -d /tmp/ff10.XXXXXXXX)/fixture.json"
  trap 'rm -f -- "$FF10_BACKUP"; rmdir -- "$(dirname "$FF10_BACKUP")"' EXIT
  COPY=save bash "$0"
  COPY=restore bash "$0"
  exit
fi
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
if [[ ${1:-} == --baja ]];then node supabase/tests/equipo-baja.cjs;exit;fi
if [[ ${1:-} == --ui || ${1:-} == --general || ${1:-} == --eventos ]]; then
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
  if [[ $1 == --eventos ]]; then node supabase/tests/eventos.cjs; exit; fi
  if [[ $1 == --general ]];then node supabase/tests/equipo-general.cjs;else node supabase/tests/equipo.cjs --ui;fi
  exit
fi
node supabase/tests/equipo.cjs
