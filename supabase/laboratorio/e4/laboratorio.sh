#!/usr/bin/env bash
# Desde cualquier carpeta. Cluster nuevo, privado, sin TCP. No acepta URL, secretos ni bases externas.
set -euo pipefail
cd "$(dirname "$0")"
umask 077
unset PGHOST PGHOSTADDR PGPORT PGDATABASE PGUSER PGSERVICE PGSERVICEFILE PGPASSWORD PGOPTIONS DATABASE_URL PGDATA PGSSLMODE PGSSLCERT PGSSLKEY YW_CF_ACCOUNT YW_CF_READ_ONLY
tmp=$(mktemp -d /tmp/ff9.XXXXXXXX)
export PGHOST="$tmp" PGUSER=postgres PGDATABASE=etapa45 PGPORT=5432
stop(){
  if [[ -f "$tmp/db/postmaster.pid" ]]; then pg_ctl -D "$tmp/db" -m fast -w stop; fi
  if [[ "$tmp" == /tmp/ff9.???????? && ! -f "$tmp/db/postmaster.pid" ]]; then rm -rf -- "$tmp"; fi
}
trap stop EXIT
initdb -D "$tmp/db" -U postgres --auth-host=reject --auth-local=trust --encoding=UTF8 --locale=C.UTF-8 >/dev/null
pg_ctl -D "$tmp/db" -o "-k $tmp -c listen_addresses='' -c unix_socket_permissions=0700" -l "$tmp/postgres.log" -w start
node --test --test-concurrency=1 --test-name-pattern="${1:-^P}" pruebas-postgres.mjs
