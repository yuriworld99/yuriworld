#!/usr/bin/env bash
# Desde la raíz. Requiere Node con pg/playwright, Chromium, PostgreSQL y PostgREST locales.
set -euo pipefail
: "${SDK_FILE:?Indicá el archivo local del SDK JS de Supabase}"
unset DATABASE_URL PGHOSTADDR PGSERVICE PGSERVICEFILE PGPASSWORD PGOPTIONS
tmp=$(mktemp -d /tmp/ff7.XXXXXXXX)
export PGHOST="$tmp" PGDATABASE=etapa45 PGUSER=postgres
export CHROMIUM="${CHROMIUM:-/usr/bin/chromium}"
cleanup(){
  if [[ -n "${rest:-}" ]]; then kill "$rest" || true; fi
  if [[ -f "$tmp/db/postmaster.pid" ]]; then pg_ctl -D "$tmp/db" -m fast -w stop; fi
  if [[ "$tmp" == /tmp/ff7.???????? && ! -f "$tmp/db/postmaster.pid" ]]; then rm -rf -- "$tmp"; fi
}
trap cleanup EXIT
opts=()
if [[ ${1:-} == --cli ]]; then
  LABPASS=$(openssl rand -hex 20)
  export LABPASS
  printf '%s\n' "$LABPASS" > "$tmp/pass"
  opts+=(--pwfile="$tmp/pass")
fi
initdb "${opts[@]}" -D "$tmp/db" -U postgres --auth-local=trust --auth-host=reject --encoding=UTF8 --locale=C.UTF-8
pg_ctl -D "$tmp/db" -o "-k $tmp -c listen_addresses='' -c unix_socket_permissions=0700" -l "$tmp/log" -w start
node <<'JS'
const {Client}=require('pg'),fs=require('fs'),path=require('path')
function read(p){return fs.readFileSync(p,'utf8').replace(/^\\set.*$/gm,'').replace(/^\\ir (.*)$/gm,(_,f)=>read(path.resolve(path.dirname(p),f)))}
;(async()=>{let c=new Client({database:'postgres'});await c.connect();await c.query('create database etapa45');await c.end();c=new Client();await c.connect();await c.query(read('supabase/tests/catalogo-ci.sql').replace(" 'etapa45'"," 'etapa45'"));await c.end()})().catch(e=>{console.error(e.message,e.where);process.exit(1)})
JS
if [[ ${1:-} == --cli ]]; then
  export HOME="$tmp" SUPABASE_TELEMETRY_DISABLED=1
  [[ $(supabase --version) == 3.6.0 ]]
  node supabase/tests/social-cli.cjs prepare
  pg_ctl -D "$tmp/db" -m fast -w stop
  export PGPORT=57432
  echo 'host all postgres 127.0.0.1/32 scram-sha-256' >"$tmp/hba"
  cat "$tmp/db/pg_hba.conf" >>"$tmp/hba"
  pg_ctl -D "$tmp/db" -o "-p $PGPORT -k $tmp -c listen_addresses=127.0.0.1 -c hba_file=$tmp/hba -c unix_socket_permissions=0700" -l "$tmp/log" -w start
  node supabase/tests/social-cli.cjs
  exit 0
fi
if [[ ${1:-} == --biblioteca ]]; then
  node supabase/tests/social-acumulativo.cjs --biblioteca
  node supabase/tests/biblioteca.cjs
  exit 0
fi
if [[ ${1:-} != --ui8 ]]; then
node supabase/tests/social-historico.cjs
for t in social social-acumulativo social-pares social-browser catalogo-rutas catalogo lector; do
  node "supabase/tests/$t.cjs"
done
fi
# La última prueba confirma DDL y datos únicamente en el clúster que se descarta al salir.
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
if [[ ${1:-} == --ui8 ]]; then node supabase/tests/biblioteca-ui.cjs; else node supabase/tests/social-integracion.cjs; fi
