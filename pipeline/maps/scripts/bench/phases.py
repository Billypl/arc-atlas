#!/usr/bin/env python3
"""  scripts/bench/phases.py <bench_dir> [<bench_dir> …]

sum PROF phases over batch logs of bench dirs → process s/shot per phase, side by side"""
import sys, glob, collections, json, os
cols = []
for d in sys.argv[1:]:
    s = collections.Counter()
    for f in glob.glob(f'{d}/log/batch*.txt'):
        for l in open(f):
            if l.startswith('PROF '):
                _, k, v = l.split()
                s[k] += float(v)
    n = json.load(open(f'{d}/run.json'))['shots']
    cols.append((os.path.basename(d.rstrip('/')), {k: v / n for k, v in s.items()}, n))
keys = sorted(set().union(*[c[1] for c in cols]), key=lambda k: -max(c[1].get(k, 0) for c in cols))
print(f"{'phase':24}" + ''.join(f'{c[0]:>12}' for c in cols))
for k in keys:
    print(f'{k:24}' + ''.join(f'{c[1].get(k, 0):12.2f}' for c in cols))
print(f"{'TOTAL':24}" + ''.join(f'{sum(c[1].values()):12.2f}' for c in cols))
