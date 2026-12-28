#!/usr/bin/env python3
"""Compares the camera/x-ray/indoor decisions per spot+view between two bench output dirs (batch logs).

  scripts/bench/decisions.py <bench_dir_a> <bench_dir_b>
"""
import collections
import glob
import re
import sys

DECISION = re.compile(r'(camera |x-ray:|indoor|roof|top:|indoor walls)')


def load(folder):
    """spot → its decisions, without the times at the end of the lines"""
    out = collections.defaultdict(list)
    for file in glob.glob(f'{folder}/log/batch*.txt'):
        spot = None
        for line in open(file):
            start = re.match(r'spot \d+/\d+ (\S+)', line)
            if start:
                spot = start.group(1)
            elif DECISION.match(line):
                out[spot].append(re.sub(r'\s+[\d.]+s$', '', line.strip()))
    return out


def show(spot, before, after):
    print('==', spot)
    for x, y in zip(before, after):
        if x != y:
            print('  -', x, '\n  +', y)
    if len(before) != len(after):
        print('  len', len(before), len(after))


a, b = load(sys.argv[1]), load(sys.argv[2])
both = sorted(set(a) & set(b))
different = [spot for spot in both if a[spot] != b[spot]]
for spot in different:
    show(spot, a[spot], b[spot])
print(f'spots same {len(both) - len(different)}, differ {len(different)}, only in one: {len(set(a) ^ set(b))}')
