#!/usr/bin/env python3
"""Collects the static meshes around a spot from the map-loot scan cache.

    python3 scripts/scene.py <Map> <spawner-id | x,y,z | spawn | placed> [radius_m=60]

"far" writes scenes/<Map>/_far.json — the shared background (whole landscape + big meshes).
"spawn" / "placed" writes a scene for every spawner / always-placed object of the map, plus
scenes/<Map>/meshes.txt and landscape.txt (asset lists for `exporter meshes|landscape`).

Output (scenes/<Map>/<id>.json):
  {map, id, target: [x,y,z] (cm, UE world), meshes: {"/Game/...Mesh.Mesh": [[16 floats column-major], ...]}}
Matrices are UE world transforms (cm, Z up, left-handed); the renderer converts them.
"""
import itertools
import json
import math
import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
DATAMINE = ROOT.parent / "datamine"
sys.path.insert(0, str(DATAMINE))
from maploot.files import CACHE, map_files  # noqa: E402
from maploot.world import World  # noqa: E402

from level.lights import level_lights  # noqa: E402
from level.meshes import LevelMeshes  # noqa: E402
from level.nested import NestedLevel, nested_levels  # noqa: E402


TREE_RX = re.compile(r"_(Tree|Pine|AleppoPine|StonePine|Cypress|Palm|Oak|Eucalyptus)[_A-Z]|/Trees?/", re.I)


AIM_GAP = 600  # cm


def shot_id(ref: str) -> str:
    """file-safe id; the viewer derives the same name (fileName in site/src/features/loot-map/card/shots.ts)"""
    return "".join(c if c.isalnum() or c in "_-." else "_" for c in ref)


def mat16(xf):
    R, t = xf
    return [R[0][0], R[1][0], R[2][0], 0, R[0][1], R[1][1], R[2][1], 0, R[0][2], R[1][2], R[2][2], 0, t[0], t[1], t[2], 1]


class MapIndex:
    """all static mesh instances and landscape proxies of a map, bucketed on a 100 m grid"""
    CELL = 10000

    def __init__(self, mid: str):
        data = json.loads((CACHE / f"{mid}.json").read_text(encoding="utf-8"))
        w = World(data, set())
        files = map_files(mid)
        self.grid = self.read_meshes(LevelMeshes(w, files), mid)
        self.lights = level_lights(w, files, data["cell_layers"])
        self.optional: dict[str, tuple[dict, list]] = {}  # level the game may leave out → (grid, lights)
        for level in nested_levels(data, w):
            self.add_level(level)
        self.proxies = self.landscape_proxies(mid, w, files[-1].parent.parent.name)

    def read_meshes(self, level: LevelMeshes, name: str) -> dict[tuple, list]:
        grid: dict[tuple, list] = {}
        for path, xf in level.instances():
            grid.setdefault((int(xf[1][0] // self.CELL), int(xf[1][1] // self.CELL)), []).append((path, xf))
        if level.straight:
            print(f"{name}: {level.straight} spline meshes without parameters (left straight)")
        return grid

    def add_level(self, level: NestedLevel) -> None:
        w = World(level.data, set())
        grid = self.read_meshes(LevelMeshes(w, level.files, level.base), level.name)
        lights = level_lights(w, level.files, level.data["cell_layers"], level.base)
        if not level.always:
            self.optional[level.name] = grid, lights
            return
        self.lights += lights
        for cell, meshes in grid.items():
            self.grid.setdefault(cell, []).extend(meshes)

    @staticmethod
    def landscape_proxies(mid: str, w: World, main_umap: str) -> dict[str, dict]:
        """main_umap: e.g. TheDam_02_P (cells live in <main>/_Generated_)"""
        proxies = {}
        for r in w.objs.values():
            if r["t"] != "LandscapeComponent" or r["o"] in proxies:
                continue
            proxy = w.objs.get(r["o"], {})
            if proxy.get("f"):
                root = w.actor_root(r["o"])
                proxies[r["o"]] = {"pkg": f"/Game/Pioneer/Maps/{mid}/{main_umap}/_Generated_/{proxy['f']}",
                                   "proxy": r["o"], "matrix": [round(v, 5) for v in mat16(root)], "at": root[1]}
        return proxies

    def around(self, ref: str) -> tuple[list[dict], list[dict]]:
        """(grids, lights) for a spot; the id of one in a placed level starts with the level's name"""
        grid, lights = self.optional.get(ref.split(":")[0], ({}, []))
        return [self.grid, grid], self.lights + lights

    def lights_near(self, ref: str, target, reach_cm: float = 6000):
        return [l for l in self.around(ref)[1] if math.dist(l["pos"], target) <= reach_cm + l["radius"] * 0.5]

    def meshes(self, ref: str, target, reach_cm: float = 15000):
        """instances whose origin is within reach (big meshes have far origins; the renderer culls by bounds)"""
        out: dict[str, list] = {}
        n = int(reach_cm // self.CELL) + 1
        grids = self.around(ref)[0]
        cx, cy = int(target[0] // self.CELL), int(target[1] // self.CELL)
        for gx in range(cx - n, cx + n + 1):
            for gy in range(cy - n, cy + n + 1):
                for path, xf in itertools.chain.from_iterable(grid.get((gx, gy), []) for grid in grids):
                    if math.dist(xf[1], target) <= reach_cm:
                        out.setdefault(path, []).append([round(v, 4) for v in mat16(xf)])
        return out

    def landscape(self, target, reach_cm: float = 8000):
        """proxies whose square (origin = min corner; its side in quads is in the name: …_252_x_y_0 on the Dam,
        508 on Riven Tides, 504 on Frozen Trail) lies within reach_cm of the target.
        The old corner-distance test (≤ 300 m) missed the spot's own tile when it stood near the far corner."""
        def gap(a, t, size_cm):
            return max(a - t, 0, t - a - size_cm)
        return [{k: v for k, v in p.items() if k != "at"} for p in self.proxies.values()
                for size in [int(re.search(r"_(\d+)_-?\d+_-?\d+_\d+(@.*)?$", p["proxy"])[1]) * p["matrix"][0]]
                if math.hypot(gap(p["at"][0], target[0], size), gap(p["at"][1], target[1], size)) <= reach_cm]


def write_scene(idx: MapIndex, mid: str, ref: str, target, points, radius_m: float):
    sid = shot_id(ref)
    meshes = idx.meshes(ref, target)
    land = idx.landscape(target)
    dst = ROOT / f"scenes/{mid}/{sid}.json"
    dst.parent.mkdir(parents=True, exist_ok=True)
    dst.write_text(json.dumps({"map": mid, "id": ref, "target": target, "points": points, "radius": radius_m * 100,
                               "meshes": meshes, "landscape": land, "lights": idx.lights_near(ref, target)}))
    return dst, meshes, land


def far_scene(idx: MapIndex, mid: str, min_size_cm: float = 2500):
    """Shared background for every spot of a map: all landscape proxies (rendered from the decimated .lo.bin)
    and instances of big meshes (bounds ≥ min_size, e.g. buildings, cliffs, the dam). Mesh size comes from the
    exported metadata, so meshes never exported are listed in far_meshes.txt for `exporter meshes`."""
    import hashlib
    meta_dir = ROOT / "public/assets3d/m"
    size: dict[str, float | None] = {}
    big: dict[str, list] = {}
    trees: dict[str, list] = {}
    missing = set()
    for cell in idx.grid.values():
        for path, xf in cell:
            if "#sp=" in path and path not in size:  # bent: as long as its curve
                if not (meta_dir / (hashlib.sha1(path.split("#sp=")[0].lower().encode()).hexdigest()[:16] + ".json")).exists():
                    missing.add(path.split("#sp=")[0])
                c = [float(x) for x in path.split("#sp=")[1].split(",")]
                size[path] = math.dist(c[:3], c[6:9])
            if path not in size:
                m = meta_dir / (hashlib.sha1(path.lower().encode()).hexdigest()[:16] + ".json")
                if not m.exists():
                    size[path] = None
                    missing.add(path)
                else:
                    b = json.loads(m.read_text()).get("bounds")
                    size[path] = max(b["max"][i] - b["min"][i] for i in range(3)) if b else 0
            sc = max(math.dist([0, 0, 0], [xf[0][r][c] for r in range(3)]) for c in range(3))  # largest axis scale
            if size[path] and size[path] * sc >= min_size_cm:
                big.setdefault(path, []).append([round(v, 3) for v in mat16(xf)])
            elif TREE_RX.search(path) and (size[path] is None or size[path] * sc >= 400):
                # trees for the mid/far ring (the near scene only reaches 60 m around the spot)
                trees.setdefault(path, []).append([round(v, 2) for v in mat16(xf)])
                if size[path] is None:
                    missing.add(path)
    land = [{k: v for k, v in p.items() if k != "at"} for p in idx.proxies.values()]
    dst = ROOT / f"scenes/{mid}/_far.json"
    dst.parent.mkdir(parents=True, exist_ok=True)
    dst.write_text(json.dumps({"map": mid, "meshes": big, "trees": trees, "landscape": land}))
    (ROOT / f"scenes/{mid}/far_meshes.txt").write_text("\n".join(sorted(missing)) + "\n")
    (ROOT / f"scenes/{mid}/far_landscape.txt").write_text("\n".join(f"{p['pkg']}|{p['proxy']}" for p in land) + "\n")
    print(f"{mid} far: {len(big)} big meshes, {sum(map(len, big.values()))} instances, {len(land)} proxies, "
          f"{sum(map(len, trees.values()))} trees ({len(trees)} meshes), {len(missing)} meshes without metadata (export them and rerun)")


def spots(mid: str, kind: str):
    """(id, target, points) for every spawner (kind=spawn) or always-placed object (kind=placed)"""
    d = json.loads((ROOT / f"public/data/{mid}.json").read_text(encoding="utf-8"))
    if kind == "spawn":
        for s in d["spawners"]:
            pts = s["points"] or [s["pos"]]
            mid_ = [sum(p[k] for p in pts) / len(pts) for k in range(3)]
            near = min(pts, key=lambda p: math.dist(p[:3], mid_))
            # points far apart: their middle is an empty place (inside a wall, between two towers), so aim at the
            # point nearest to it
            yield s["id"], list(near[:3]) if math.dist(near[:3], mid_) > AIM_GAP else mid_, pts
    else:
        for g in d["groups"]:
            if g["kind"] == "placed":
                for i, p in enumerate(g["points"]):
                    yield f"{g['id']}#{i}", p[:3], [p[:3]]


def main():
    mid, ref = sys.argv[1], sys.argv[2]
    radius = float(sys.argv[3]) if len(sys.argv) > 3 else 60
    idx = MapIndex(mid)
    if ref == "far":
        far_scene(idx, mid)
        return
    if ref in ("spawn", "placed"):
        todo = list(spots(mid, ref))
    elif "," in ref:
        p = [float(v) for v in ref.split(",")]
        todo = [(ref, p, [p])]
    else:
        todo = [t for t in spots(mid, "spawn") if t[0] == ref] or [t for t in spots(mid, "placed") if t[0] == ref]
    meshes, lands = set(), set()
    for sid, target, points in todo:
        dst, m, land = write_scene(idx, mid, sid, target, points, radius)
        meshes |= {p.split("#sp=")[0] for p in m}
        lands |= {f"{l['pkg']}|{l['proxy']}" for l in land}
    base = ROOT / f"scenes/{mid}"
    (base / "meshes.txt").write_text("\n".join(sorted(meshes)) + "\n")
    (base / "landscape.txt").write_text("\n".join(sorted(lands)) + "\n")
    print(f"{mid}: {len(todo)} scenes, {len(meshes)} distinct meshes, {len(lands)} landscape proxies")


if __name__ == "__main__":
    main()
