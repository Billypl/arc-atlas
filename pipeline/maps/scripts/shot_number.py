#!/usr/bin/env python3
"""Picture numbers used on contact sheets and in the visual problems issue: a spot's place in its map's scene list.

    python3 scripts/shot_number.py <Map> <number | spot id> …   → "number id link" per line

The list is scenes/<Map>/*.json in ls order (C locale would differ, so it is sorted the way the sheets were), so the
numbers hold until the map's scenes are written again after a game update.
"""
import subprocess
import sys

MAP, *want = sys.argv[1:]
ls = subprocess.run(f"ls scenes/{MAP}/*.json", shell=True, capture_output=True, text=True, check=True).stdout.split()
ids = [f.rsplit("/", 1)[1][:-5] for f in ls]
ids = [i for i in ids if not (i.startswith("_") or "meshes" in i or "landscape" in i)]
for w in want or [str(n + 1) for n in range(len(ids))]:
    n = int(w) if w.isdigit() else ids.index(w) + 1
    print(n, ids[n - 1], f"#{MAP}/s={ids[n - 1]}")
