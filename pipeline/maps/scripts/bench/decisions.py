#!/usr/bin/env python3
"""  scripts/bench/decisions.py <bench_dir_a> <bench_dir_b>

compare camera/x-ray/indoor decisions per spot+view between two bench output dirs (batch logs)"""
import sys, glob, re, collections
def load(d):
    out = collections.defaultdict(list)
    for f in glob.glob(f'{d}/log/batch*.txt'):
        spot = None
        for l in open(f):
            m = re.match(r'spot \d+/\d+ (\S+)', l)
            if m: spot = m.group(1); continue
            if re.match(r'(camera |x-ray:|indoor|roof|top:|indoor walls)', l):
                out[spot].append(re.sub(r'\s+[\d.]+s$', '', l.strip()))
    return out
a, b = load(sys.argv[1]), load(sys.argv[2])
same = diff = 0
for k in sorted(set(a) & set(b)):
    if a[k] == b[k]: same += 1; continue
    diff += 1
    print('==', k)
    for x, y in zip(a[k], b[k]):
        if x != y: print('  -', x, '\n  +', y)
    if len(a[k]) != len(b[k]): print('  len', len(a[k]), len(b[k]))
print(f'spots same {same}, differ {diff}, only in one: {len(set(a) ^ set(b))}')
