#!/usr/bin/env bash
# Dos clústeres nuevos. La prueba nunca acepta un host o una clave del operador.
set -euo pipefail
umask 077
cd "$(dirname "$0")"
dir=$(mktemp -d /tmp/ywe8.XXXXXXXX)
export PGUSER=postgres PGPORT=5432 PGDATABASE=postgres
unset PGHOST PGHOSTADDR PGSERVICE PGSERVICEFILE PGPASSWORD PGOPTIONS DATABASE_URL PGDATA PGSSLMODE PGSSLCERT PGSSLKEY
finish() {
  for n in a b; do
    if [[ -f "$dir/$n/db/postmaster.pid" ]]; then pg_ctl -D "$dir/$n/db" -m fast -w stop; fi
  done
  if [[ "$dir" == /tmp/ywe8.???????? && ! -f "$dir/a/db/postmaster.pid" && ! -f "$dir/b/db/postmaster.pid" ]]; then
    rm -rf -- "$dir"
  fi
}
trap finish EXIT
for n in a b; do
  mkdir "$dir/$n"
  initdb -D "$dir/$n/db" -U postgres --auth-host=reject --auth-local=trust --encoding=UTF8 --locale=C.UTF-8 >/dev/null
  pg_ctl -D "$dir/$n/db" -o "-k $dir/$n -c listen_addresses='' -c unix_socket_permissions=0700" -l "$dir/$n/log" -w start
done
PGHOST="$dir/a" node respaldo.cjs guardar
pg_ctl -D "$dir/a/db" -m fast -w stop
PGHOST="$dir/b" node respaldo.cjs recuperar
