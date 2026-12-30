"""Verificar las pruebas individuales. Un proceso sin fallos pero sin casos falla."""
from collections import Counter
from pathlib import Path
import re
import sys

def check(path, expected):
    lines = Path(path).read_text().splitlines()
    names = []
    for line in lines:
        line = re.sub(r'\x1b\[[0-9;]*m', '', line).strip()
        if re.search(r'^(not ok |✖)|^ok .*# (SKIP|TODO)\b', line, re.I):
            raise ValueError('Caso fallido u omitido en '+str(path))
        m = re.match(r'^(?:(?:ok \d+ - |✔ )([A-Z]?\d{2})|([C]\d{2})) · ', line)
        if m:
            names.append(m.group(1) or m.group(2))
    if Counter(names) != Counter(expected):
        raise ValueError(f'Cobertura inesperada en {path}: {names}')
    return names

def codes(prefix, n):
    return [f'{prefix}{i:02}' for i in range(1,n+1)]

def main(folder):
    guard = check(folder/'e5.log',codes('G',19)+codes('S',5)+['A01','X01'])
    g = [k for k in guard if k in 'G01 G04 G07 G09 G10 G12 G14 G16'.split()]
    t = check(folder/'t7.log',codes('',11))
    c = check(folder/'cruce.log',codes('C',6))
    w = check(folder/'binding.log',codes('W',5))
    if len(g+t+c+w) != 30:
        raise ValueError('No se cubrieron los 30 casos')
    print('E.7 · 30/30 escenarios de laboratorio. Los ocho G se cuentan una sola vez.')
    print('G ·',*sorted(g))
    print('T7 ·',*sorted(t))
    print('C ·',*sorted(c))
    print('W ·',*sorted(w))

if __name__ == '__main__':
    main(Path(sys.argv[1]))
