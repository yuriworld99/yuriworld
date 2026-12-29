#!/usr/bin/env bash
# Cruce opcional. Nunca escribe en otra rama. Requiere los dos commits locales.
set -euo pipefail
cd "$(dirname "$0")/../../.."
umask 077
p10=3cfba8bd06923f415827bcc7ff1b4388eafec403
p12=43fba3d9b0dbdd76d3b3b2541fad34590376902d
base=$(git merge-base "$p10" "$p12")
test "$base" = 75001b242ea234cabaac6b78ff53adccba728d0b
export NODE_PATH="$(node -p "require('path').dirname(require('path').dirname(require.resolve('pg/package.json')))")${NODE_PATH:+:$NODE_PATH}"
unset PGHOST PGHOSTADDR PGPORT PGDATABASE PGUSER PGSERVICE PGSERVICEFILE PGPASSWORD PGOPTIONS DATABASE_URL PGDATA PGSSLMODE PGSSLCERT PGSSLKEY YW_CF_ACCOUNT YW_CF_READ_ONLY
tmp=$(mktemp -d /tmp/ff9.XXXXXXXX)
trap 'if [[ -f "$tmp/db/postmaster.pid" ]]; then pg_ctl -D "$tmp/db" -m fast -w stop; fi
 if [[ "$tmp" == /tmp/ff9.???????? && ! -f "$tmp/db/postmaster.pid" ]]; then rm -rf -- "$tmp"; fi' EXIT
mkdir "$tmp/src"
git archive "$p12" | tar xf - -C "$tmp/src"
python3 - "$p10" "$p12" "$base" "$tmp/src" <<'PY'
from pathlib import Path
from subprocess import check_output
import sys,hashlib
_,p,q,base,path=sys.argv
git=lambda *args:check_output(['git',*args])
changed=lambda commit:set(git('diff','--name-only',base,commit).decode().splitlines())
a,b=changed(p),changed(q)
shared={f for f in a&b if git('show',p+':'+f)!=git('show',q+':'+f)}
assert shared=={'supabase/laboratorio/'+n+'.cjs' for n in ['baja-proveedores','baja-segura','baja']}
dst=Path(path)
for f in a-b:
 file=dst/f
 file.parent.mkdir(exist_ok=True,parents=True)
 file.write_bytes(git('show',p+':'+f))
orig=dst/'supabase/tests/equipo-baja.sha256'
lines=[]
for item in orig.read_text().splitlines():
 sha,f=item.split('  ')
 assert hashlib.sha256(git('show',p+':'+f)).hexdigest()==sha
 actual=hashlib.sha256((dst/f).read_bytes()).hexdigest()
 assert (actual!=sha)==(f in shared)
 lines.append(actual+'  '+f)
result=('\n'.join(lines)+'\n').encode()
assert len(lines)==18 and hashlib.sha256(result).hexdigest()=='be1830786001e3432bf8a16b4da1f0f01d1f7843fa84767f2db7857d8c4f6d76'
(dst/'propuesta.sha256').write_bytes(result)
PY
cp -R supabase/laboratorio/e{5,7} "$tmp/src/supabase/laboratorio/"
cd "$tmp/src"
sha256sum -c propuesta.sha256 --quiet
sha256sum -c supabase/tests/estudio-historicas.sha256 --quiet
sha256sum -c --quiet <<'SHA'
580ffc64485381f3f023fcaaf03af030a4dc8a902f514c568fdb6f5fddcadf42  supabase/migrations/20261219210000_fanfic_estudio.sql
a5c85166fc145c01a8d9be12556a15fdab9858f2ff386164f2d25b25c4b74314  supabase/migrations/20261224010000_fanfic_colaboraciones.sql
872ddfe23e654a1dbf7356d33f43a0d8e6feec07fc9aaaea9fcdd6270d0431b3  supabase/tests/equipo-baja.cjs
SHA
echo 'Cruce temporal · 3 diferencias previstas, propuesta 18/18, migraciones 14/14'
if [[ ${1:-} == --regresion ]]; then bash supabase/tests/equipo.sh --baja; exit;fi
export PGHOST="$tmp" PGUSER=postgres PGDATABASE=etapa45 PGPORT=5432
initdb -D "$tmp/db" -U postgres --auth-host=reject --auth-local=trust --encoding=UTF8 --locale=C.UTF-8 >/dev/null
pg_ctl -D "$tmp/db" -o "-k $tmp -c listen_addresses='' -c unix_socket_permissions=0700" -l "$tmp/log" -w start
node supabase/laboratorio/e7/cruce.cjs
