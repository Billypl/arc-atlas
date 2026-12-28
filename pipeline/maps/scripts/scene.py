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
import json
import math
import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
DATAMINE = ROOT.parent / "datamine"
sys.path.insert(0, str(DATAMINE))
from maploot.files import CACHE, map_files  # noqa: E402
from maploot.transforms import IDENT, mul, xform  # noqa: E402
from maploot.world import MESH_COMPONENTS, World  # noqa: E402


WATER_PLANE = "/Game/Pioneer/Environment/Toolkit/RiverTool/Assets/SM_WaterPlane_32x32.SM_WaterPlane_32x32"
TREE_RX = re.compile(r"_(Tree|Pine|AleppoPine|StonePine|Cypress|Palm|Oak|Eucalyptus)[_A-Z]|/Trees?/", re.I)
LIGHT_TYPES = {"PointLightComponent": "POINT", "SpotLightComponent": "SPOT", "RectLightComponent": "AREA"}


AIM_GAP = 600  # cm


def shot_id(ref: str) -> str:
    """file-safe id; the viewer derives the same name (fileName in site/src/features/loot-map/card/shots.ts)"""
    return "".join(c if c.isalnum() or c in "_-." else "_" for c in ref)


def mat16(xf):
    R, t = xf
    return [R[0][0], R[1][0], R[2][0], 0, R[0][1], R[1][1], R[2][1], 0, R[0][2], R[1][2], R[2][2], 0, t[0], t[1], t[2], 1]


def spline_tag(p) -> str:
    """bend of a SplineMeshComponent, appended to its mesh path ("…/SM_Road#sp=<20 numbers>"; the renderer bends the
    mesh along it): start pos, start tangent, end pos, end tangent, start/end scale, start/end offset, start/end roll.
    Drawn unbent, a road was a staircase of straight slabs with black holes between them."""
    v = lambda k, ax, d=0.0: [(p.get(k) or {}).get(a, d) for a in ax]
    n = (v("StartPos", "XYZ") + v("StartTangent", "XYZ") + v("EndPos", "XYZ") + v("EndTangent", "XYZ")
         + v("StartScale", "XY", 1.0) + v("EndScale", "XY", 1.0) + v("StartOffset", "XY") + v("EndOffset", "XY")
         + [p.get("StartRoll", 0.0), p.get("EndRoll", 0.0)])
    return "#sp=" + ",".join(f"{round(x, 3) + 0.0:g}" if abs(x) < 1000 else f"{x:.1f}" for x in n)


def raw_splines(mid: str) -> dict:
    """(cell, actor, component) → properties of every SplineMeshComponent (the scan cache drops SplineParams)"""
    out = {}
    for f in map_files(mid):
        try:
            text = f.read_text(encoding="utf-8")
            arr = json.loads(text) if "SplineMeshComponent" in text else []
        except (OSError, ValueError):
            continue
        for e in arr:
            actor = re.search(r"PersistentLevel\.([^'.]+)", (e.get("Outer") or {}).get("ObjectName", "")) \
                if e.get("Type") == "SplineMeshComponent" else None
            if actor:
                for k in (f"{actor[1]}.{e['Name']}", f"{actor[1]}@{f.stem}.{e['Name']}"):
                    out.setdefault(k, e["Properties"])
    return out


class MapIndex:
    """all static mesh instances and landscape proxies of a map, bucketed on a 100 m grid"""
    CELL = 10000

    def __init__(self, mid: str):
        data = json.loads((CACHE / f"{mid}.json").read_text(encoding="utf-8"))
        w = World(data, set())
        self.grid: dict[tuple, list] = {}
        bends = raw_splines(mid)
        lost = 0
        for k, r in w.objs.items():
            if r["t"] not in MESH_COMPONENTS and r["t"] != "EmbarkStaticMeshComponent":
                continue
            sm = w.props(k).get("StaticMesh")
            if sm is None and r["o"].startswith("BP_WaterPlane") and k.endswith(".StaticMeshComponent0"):
                sm = {"ObjectPath": WATER_PLANE}  # mesh comes from the blueprint default
            if not isinstance(sm, dict) or not sm.get("ObjectPath", "").startswith("/Game/"):
                continue
            path = sm["ObjectPath"].rsplit(".", 1)[0]
            if r["t"] == "SplineMeshComponent":
                if k in bends and bends[k].get("SplineParams"):
                    path += spline_tag(bends[k]["SplineParams"])
                else:
                    lost += 1
            cw = w.world(k)
            for it in [xform(t) for t in r.get("inst", [])] or [IDENT]:
                xf = mul(cw, it)
                key = (int(xf[1][0] // self.CELL), int(xf[1][1] // self.CELL))
                self.grid.setdefault(key, []).append((path, xf))
        if lost:
            print(f"{mid}: {lost} spline meshes without parameters (left straight)")
        main_umap = map_files(mid)[-1].parent.parent.name  # e.g. TheDam_02_P (cells live in <main>/_Generated_)
        self.proxies = {}
        for k, r in w.objs.items():
            if r["t"] != "LandscapeComponent" or r["o"] in self.proxies:
                continue
            proxy = w.objs.get(r["o"], {})
            if proxy.get("f"):
                root = w.actor_root(r["o"])
                self.proxies[r["o"]] = {"pkg": f"/Game/Pioneer/Maps/{mid}/{main_umap}/_Generated_/{proxy['f']}",
                                        "proxy": r["o"], "matrix": [round(v, 5) for v in mat16(root)], "at": root[1]}

        self.lights = self._lights(mid, data, w)

    @staticmethod
    def _lights(mid, data, w):
        """point / spot / rect light components with their level overrides (most are blueprint lamps: ceiling
        lights, street lights). Missing values fall back to UE defaults; cells in alternative data layers
        (night lighting, round variants other than the standard one) are skipped."""
        out = []
        for f in map_files(mid):
            try:
                arr = json.loads(f.read_text(encoding="utf-8"))
            except (OSError, ValueError):
                continue
            layers = data["cell_layers"].get(f.stem, [])
            if any(re.search(r"Night|Harvester|_Open$|ColdSnap", l) for l in layers):
                continue
            for e in arr:
                kind = LIGHT_TYPES.get(e.get("Type"))
                if not kind:
                    continue
                actor = re.search(r"PersistentLevel\.([^'.]+)", e["Outer"]["ObjectName"])
                if not actor:
                    continue
                k = next((c for c in (f"{actor[1]}.{e['Name']}", f"{actor[1]}@{f.stem}.{e['Name']}") if c in w.objs), None)
                if not k:
                    continue
                # level entries of blueprint lamps carry overrides only: the rest (intensity, units, colour, cone)
                # comes from the blueprint's component template (class chain, child overrides parent)
                tpl = w.templates(w.objs[k]["o"]).get(e["Name"], {}) if w.objs[k].get("o") else {}
                p = {kk: v for kk, v in tpl.items() if kk != "t"}
                p.update(e.get("Properties") or {})
                if p.get("bAffectsWorld") is False or p.get("bVisible") is False:
                    continue
                R, t = w.world(k)
                c = p.get("LightColor") or {}
                out.append({
                    "type": kind, "pos": [round(v, 1) for v in t], "dir": [round(R[i][0], 4) for i in range(3)],
                    "intensity": p.get("Intensity", 5000.0 if kind != "AREA" else 15.0),
                    "units": p.get("IntensityUnits", "Unitless" if kind != "AREA" else "Nits"),
                    "inverse_squared": p.get("bUseInverseSquaredFalloff", True),
                    "color": [c.get("R", 255), c.get("G", 255), c.get("B", 255)],
                    "temperature": p.get("Temperature") if p.get("bUseTemperature") else None,
                    "radius": p.get("AttenuationRadius", 1000.0), "source": p.get("SourceRadius", 0.0),
                    "outer": p.get("OuterConeAngle", 44.0), "inner": p.get("InnerConeAngle", 0.0),
                    "width": p.get("SourceWidth", 64.0), "height": p.get("SourceHeight", 64.0),
                    "shadows": p.get("CastShadows", True), "actor": actor[1],
                })
        return out

    def lights_near(self, target, reach_cm: float = 6000):
        return [l for l in self.lights if math.dist(l["pos"], target) <= reach_cm + l["radius"] * 0.5]

    def meshes(self, target, reach_cm: float = 15000):
        """instances whose origin is within reach (big meshes have far origins; the renderer culls by bounds)"""
        out: dict[str, list] = {}
        n = int(reach_cm // self.CELL) + 1
        cx, cy = int(target[0] // self.CELL), int(target[1] // self.CELL)
        for gx in range(cx - n, cx + n + 1):
            for gy in range(cy - n, cy + n + 1):
                for path, xf in self.grid.get((gx, gy), []):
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
    meshes = idx.meshes(target)
    land = idx.landscape(target)
    dst = ROOT / f"scenes/{mid}/{sid}.json"
    dst.parent.mkdir(parents=True, exist_ok=True)
    dst.write_text(json.dumps({"map": mid, "id": ref, "target": target, "points": points, "radius": radius_m * 100,
                               "meshes": meshes, "landscape": land, "lights": idx.lights_near(target)}))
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
                if not (meta_dir / (hashlib.sha1(path.split("#")[0].lower().encode()).hexdigest()[:16] + ".json")).exists():
                    missing.add(path.split("#")[0])
                c = [float(x) for x in path.split("=")[1].split(",")]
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
        meshes |= {p.split('#')[0] for p in m}
        lands |= {f"{l['pkg']}|{l['proxy']}" for l in land}
    base = ROOT / f"scenes/{mid}"
    (base / "meshes.txt").write_text("\n".join(sorted(meshes)) + "\n")
    (base / "landscape.txt").write_text("\n".join(sorted(lands)) + "\n")
    print(f"{mid}: {len(todo)} scenes, {len(meshes)} distinct meshes, {len(lands)} landscape proxies")


if __name__ == "__main__":
    main()
