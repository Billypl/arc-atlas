#!/usr/bin/env python3
"""Full transforms (rotation, not only position) of every loot point, for placing the loot model in spot renders.

    python3 scripts/spot_xforms.py [Map …]     → scenes/<Map>/_xforms.json

map_loot's build keeps positions only. This reruns its build for the map with a `place` that remembers, for each
rounded point, the 3×3 matrix it came from, then writes {"x,y,z": [9 floats, row-major UE]} for every
spawner point (and spawner root) and every group point. The renderer looks points up by their rounded position.
"""
import json
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
DATAMINE = ROOT.parent / "datamine"
sys.path.insert(0, str(DATAMINE))
from maploot.assets import loot_container_das  # noqa: E402
from maploot.build import build_map  # noqa: E402
from maploot.files import CACHE  # noqa: E402
from maploot.names import load_i18n  # noqa: E402
from maploot.transforms import rounded_point  # noqa: E402


class Turned(list):
    """A point that knows the matrix (rotation with scale) it was placed with."""

    def __init__(self, point, matrix):
        super().__init__(point)
        self.matrix = matrix


def place(xf, p):
    return Turned(rounded_point(xf, p), xf[0])


def main():
    maps = sys.argv[1:] or ["TheDam_02"]
    das, i18n, missing = loot_container_das(), load_i18n(), set()
    for mid in maps:
        data = json.loads((CACHE / f"{mid}.json").read_text(encoding="utf-8"))
        res = build_map(mid, data, das, i18n, missing, place)
        out = {}

        def put(p):
            out[','.join(map(str, p))] = [round(v, 5) for row in p.matrix for v in row]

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
