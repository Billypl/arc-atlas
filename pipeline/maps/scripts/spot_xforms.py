#!/usr/bin/env python3
"""Full transforms (rotation, not only position) of every loot point, for placing the loot model in spot renders.

    python3 scripts/spot_xforms.py [Map …]     → scenes/<Map>/_xforms.json

map_loot's build keeps positions only. This reruns its build for the map with `apply` / `rnd` wrapped so each
rounded point remembers the 3×3 matrix it came from, then writes {"x,y,z": [9 floats, row-major UE]} for every
spawner point (and spawner root) and every group point. The renderer looks points up by their rounded position.
"""
import json
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
DATAMINE = ROOT.parent / "datamine"
sys.path.insert(0, str(DATAMINE))
import map_loot as ml  # noqa: E402


class P(list):
    R = None


_apply = ml.apply


def apply(a, p):
    out = P(_apply(a, p))
    out.R = a[0]
    return out


def rnd(p):
    out = P(round(c) for c in p)
    out.R = getattr(p, 'R', None)
    return out


ml.apply, ml.rnd = apply, rnd


def main():
    maps = sys.argv[1:] or ["TheDam_02"]
    das, i18n, missing = ml.loot_container_das(), ml.load_i18n(), set()
    for mid in maps:
        res = ml.build_map(mid, json.loads((ml.CACHE / f"{mid}.json").read_text(encoding="utf-8")), das, i18n, missing)
        out = {}

        def put(p):
            if getattr(p, 'R', None) is not None:
                out[','.join(map(str, p))] = [round(v, 5) for row in p.R for v in row]

        for s in res["spawners"]:
            put(s["pos"])
            for p in s["points"]:
                put(p)
        for g in res["groups"]:
            for p in g["points"]:
                put(p)
        dst = ROOT / "scenes" / mid / "_xforms.json"
        dst.write_text(json.dumps(out))
        print(f"{mid}: {len(out)} points → {dst}")


if __name__ == "__main__":
    main()
