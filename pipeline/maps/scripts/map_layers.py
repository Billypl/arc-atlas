#!/usr/bin/env python3
"""The game's own map-layer volumes: where the in-game map switches between its level images.

    python3 scripts/map_layers.py [path to the datamine's out/maps/PioneerGame/Content/Pioneer/Maps]
    (usually run by scripts/build_data.py)

Each PioneerMapLayerVolume actor in a map's World Partition cells is a brush volume with a `MapLayer`
(EMapLayer::UnderGround, the default when the property is absent, or EMapLayer::surface). While the player stands in
one, the in-game map shows that layer: UnderGround = the map material's `UndergroundTexture`, surface = its
`MapTexture` (on Stella Montis the "underground" texture is the upper floor, `MountainCompound_01`).
Output: cache/map-layer-volumes.json = {map: [{layer: "underground"|"map", loc, scale, axes, elems}]}, where elems
are convex pieces given as their face planes in the volume's local space; scripts/loot_data/levels.py tests the spots.
"""
import itertools
import json
import math
import subprocess
import sys
from pathlib import Path

import paths

OUT = paths.CACHE / "map-layer-volumes.json"
LAYER = {"EMapLayer::UnderGround": "underground", "EMapLayer::surface": "map"}


def rot_axes(r):
    """UE FRotator (degrees) → the rotated X, Y, Z axes (FRotationMatrix rows)"""
    p, y, ro = (math.radians(r.get(k, 0.0)) for k in ("Pitch", "Yaw", "Roll"))
    sp, cp, sy, cy, sr, cr = math.sin(p), math.cos(p), math.sin(y), math.cos(y), math.sin(ro), math.cos(ro)
    return [[cp * cy, cp * sy, sp],
            [sr * sp * cy - cr * sy, sr * sp * sy + cr * cy, -sr * cp],
            [-(cr * sp * cy + sr * sy), cy * sr - cr * sp * sy, cr * cp]]


def hull_planes(vs):
    """face planes [nx, ny, nz, d] (inside: n·x <= d) of the convex hull of a few points"""
    out = []
    for a, b, c in itertools.combinations(vs, 3):
        u = [b[i] - a[i] for i in range(3)]
        v = [c[i] - a[i] for i in range(3)]
        n = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]]
        ln = math.sqrt(sum(x * x for x in n))
        if ln < 1e-6:
            continue
        n = [x / ln for x in n]
        d = sum(n[i] * a[i] for i in range(3))
        side = [sum(n[i] * w[i] for i in range(3)) - d for w in vs]
        if all(s <= 1e-3 for s in side):
            pl = n + [d]
        elif all(s >= -1e-3 for s in side):
            pl = [-x for x in n] + [-d]
        else:
            continue
        if not any(abs(pl[3] - q[3]) < 1e-3 and sum(pl[i] * q[i] for i in range(3)) > 0.9999 for q in out):
            out.append([round(x, 6) for x in pl])
    return out


def volumes(mapdir):
    files = subprocess.run(["grep", "-l", "-r", "--include=*.json", "PioneerMapLayerVolume", str(mapdir)],
                           capture_output=True, text=True).stdout.split()
    vols = []
    for f in files:
        d = json.loads(Path(f).read_text(encoding="utf-8"))
        at = lambda ref: d[int(ref["ObjectPath"].rsplit(".", 1)[1])]  # noqa: E731 — export index in the package
        for e in d:
            if e.get("Type") != "PioneerMapLayerVolume":
                continue
            pr = e.get("Properties", {})
            bc = at(pr["BrushComponent"])["Properties"]
            loc, sc = bc.get("RelativeLocation", {}), bc.get("RelativeScale3D", {})
            elems = []
            for ce in at(bc["BrushBodySetup"])["Properties"]["AggGeom"].get("ConvexElems", []):
                t, q = ce["Transform"]["Translation"], ce["Transform"]["Rotation"]
                if abs(q["W"]) < 0.9999:
                    print(f"  {e['Name']}: rotated convex piece, skipped", file=sys.stderr)
                    continue
                elems.append(hull_planes([(v["X"] + t["X"], v["Y"] + t["Y"], v["Z"] + t["Z"]) for v in ce["VertexData"]]))
            vols.append({"layer": LAYER[pr.get("MapLayer", "EMapLayer::UnderGround")],
                         "loc": [loc.get(k, 0.0) for k in "XYZ"], "scale": [sc.get(k, 1.0) for k in "XYZ"],
                         "axes": rot_axes(bc.get("RelativeRotation", {})), "elems": elems, "name": e["Name"]})
    return vols


def inside(v, p):
    d = [p[i] - v["loc"][i] for i in range(3)]
    lp = [sum(d[i] * v["axes"][k][i] for i in range(3)) / v["scale"][k] for k in range(3)]
    return any(all(pl[0] * lp[0] + pl[1] * lp[1] + pl[2] * lp[2] <= pl[3] + 1e-3 for pl in el) for el in v["elems"])


def main():
    maps = Path(sys.argv[1]) if len(sys.argv) > 1 else paths.maps_dir()
    if not maps.is_dir():
        sys.exit(f"no map cells in {maps}: set ARC_DATAMINE_OUT or pass the path")
    res = {}
    for mapdir in sorted(p for p in maps.iterdir() if p.is_dir()):
        vols = volumes(mapdir)
        if vols:
            res[mapdir.name] = vols
            print(f"{mapdir.name}: {len(vols)} volumes "
                  f"({sum(v['layer'] == 'underground' for v in vols)} underground, {sum(v['layer'] == 'map' for v in vols)} map)")
    OUT.parent.mkdir(exist_ok=True)
    OUT.write_text(json.dumps(res, separators=(",", ":")), encoding="utf-8")


if __name__ == "__main__":
    main()
