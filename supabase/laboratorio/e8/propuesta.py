"""Ensayar la composición en un directorio desechable. Ninguna operación sobre refs."""
import difflib
import hashlib
from pathlib import Path
import subprocess
import sys
import tempfile

P10 = '3cfba8bd06923f415827bcc7ff1b4388eafec403'
P12 = 'a3e17721730efa48aed536e7aeb963cf70a1be03'
BASE = '75001b242ea234cabaac6b78ff53adccba728d0b'
LAB = 'supabase/laboratorio/'
FILES = [LAB+n+'.cjs' for n in ['baja-proveedores', 'baja-segura', 'baja']]
MANIFEST = 'supabase/tests/equipo-baja.sha256'
ROOT = Path(__file__).resolve().parents[3]


def check(ok, error):
    if not ok:
        raise SystemExit(error)


def git(*args):
    return subprocess.check_output(['git', *args], cwd=ROOT)


def sha(data):
    return hashlib.sha256(data).hexdigest()


def read(ref, path):
    return git('show', ref+':'+path)


def changes(ref):
    return set(git('diff', '--name-only', BASE, ref).decode().splitlines())


def prepare():
    check(git('merge-base', P10, P12).decode().strip() == BASE, 'Base distinta')
    check(subprocess.run(['git', 'merge-base', '--is-ancestor', P12, 'HEAD'], cwd=ROOT).returncode == 0,
          'Revisión de seguridad inesperada')
    shared = changes(P10) & changes('HEAD')
    check({p for p in shared if read(P10, p) != read('HEAD', p)} == set(FILES),
          'Cambió el conjunto de archivos divergentes')
    for f in FILES + [LAB+'e5/integracion.cjs', LAB+'e5/guard.cjs']:
        check(read(P12, f) == (ROOT/f).read_bytes() == read('HEAD', f), 'Revisar dependencia '+f)
    original = read(P10, MANIFEST)
    check(sha(original) == '9b3c52c01dc2fb9155587758ad8cef7f9c9a9d54a8620373abff92041ab8ca9e',
          'Cambió el manifiesto original')
    proposed = original
    for f in FILES:
        old, new = sha(read(P10, f)), sha(read(P12, f))
        check(original.count((old+'  '+f+'\n').encode()) == 1, 'Huella previa inesperada')
        proposed = proposed.replace(old.encode(), new.encode())
    check(sha(proposed) == 'be1830786001e3432bf8a16b4da1f0f01d1f7843fa84767f2db7857d8c4f6d76',
          'El manifiesto propuesto difiere de E.7')
    diff = git('diff', '--no-ext-diff', '--no-textconv', '--full-index', P10, P12, '--', *FILES)
    diff += b''.join(difflib.diff_bytes(difflib.unified_diff, original.splitlines(True),
                     proposed.splitlines(True), fromfile=('a/'+MANIFEST).encode(),
                     tofile=('b/'+MANIFEST).encode()))
    with tempfile.TemporaryDirectory(prefix='yw-e8-') as tmp:
        dst = Path(tmp)
        records = [line.split('  ') for line in proposed.decode().splitlines()]
        check(len(records) == len(set(p for _, p in records)) == 18, 'Cantidad inesperada')
        for f in [MANIFEST]+[p for _, p in records]:
            (dst/f).parent.mkdir(exist_ok=True, parents=True)
            (dst/f).write_bytes(read(P10, f))
        for flags in [['--check'], []]:
            subprocess.run(['git', 'apply', '--no-index', '--whitespace=error', *flags, '-'],
                           check=True, cwd=dst, input=diff)
        check((dst/MANIFEST).read_bytes() == proposed, 'Error de aplicación')
        for digest, f in records:
            check(sha((dst/f).read_bytes()) == digest, 'Fallo de integridad '+f)
    return diff


if __name__ == '__main__':
    check(sys.argv[1:] in ([], ['--patch']), 'Usar sin opciones o con --patch')
    patch = prepare()
    if len(sys.argv) == 2:
        sys.stdout.buffer.write(patch)
    else:
        print('PR 10 + PR 12 · 3 resoluciones y 18/18 huellas en copia aislada')
        print('SHA-256 propuesta de integración', sha(patch))
