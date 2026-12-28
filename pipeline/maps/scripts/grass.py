#!/usr/bin/env python3
"""Landscape grass (runtime-generated foliage: bushes, gravel, twigs, needles) for the spot renders.

    python3 scripts/grass.py <Map>

UE spawns LandscapeGrassType varieties at runtime from the landscape material's Grass output, so they are not in
the level data. The cooked material keeps only the list of grass types (CachedExpressionData.GrassTypes), not the
graph that ties each type to a paint layer — that mapping is reconstructed from names (LAYER_GRASS below).

Writes public/data/<Map>.grass.json  {layer: [{mesh, density (per 10×10 m), scale_x/y/z [min,max], scaling,
end_cull (cm), random_rotation, align}]} and scenes/<Map>/grass_meshes.txt (for `exporter meshes`).
"""
import json
import re
import subprocess
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
DATAMINE = ROOT.parent / "datamine"
sys.path.insert(0, str(DATAMINE))
from maploot.files import map_files  # noqa: E402

EXPORTER = [str(Path.home() / ".dotnet/dotnet"), str(ROOT.parent / "exporter/bin/Debug/net10.0/Exporter.dll"), "show"]

# paint layer (LayerInfo name without suffix) → grass type; Embark's names, matched by hand
LAYER_GRASS = {
    "South_Dirt": ["LG_Generic_Gravel_Dirt"],
    "South_Coarse": ["LG_Generic_Gravel_Coarse"],
    "South_Fine": ["LG_Generic_Gravel_Coarse_Small"],
    "South_VolcanicRed_Coarse": ["LG_VolcanicRed_Coarse"],
    "South_VolcanicRed_Fine": ["LG_VolcanicRed_Fine"],
    "Forest_Needle": ["LG_Forest_Needles_01"],
    # guess: the forest floor's medium bushes (no layer name matches LG_Generic_Bushes_Medium)
    "Forest_Bark": ["LG_Generic_Twigs", "LG_Generic_Bushes_Medium"],
    "South_Dirt_Gravel": ["LG_South_Dirt_Gravel"],
    "South_Generic_Grass": ["LG_South_GenericGrass_01"],
    "North_Grass": ["LG_North_Grass_Swamp"],
    "South_Dunes": ["LG_South_Dunes"],
    "South_Sulfur": ["LG_SaltFlats"],
    # Riven Tides (its own copies of the layers end in _1 / _2)
    "South_Dirt_2": ["LG_RIT_Grass_Edge_01"],
    "South_Fine_2": ["LG_RIT_Bushes_Medium"],
    "South_Dunes_2": ["LG_South_Dunes"],
    "Beach_Grass": ["LG_RIT_Grass_01", "LG_RIT_Sand_Grass_02"],
    "Beach_01": ["LG_RIT_Pebbles_01"],
    "Ocean_Floor_01": ["LG_RIT_OceanFloor_01"],
    # Frozen Trail
    "Grass_01": ["LG_FZT_Grass_01"],
    "Dirt_01_1": ["LG_FZT_DirtBase_01"],
    "Snow_01": ["LG_FZT_SnowClusters_01"],
    # Blue Gate
    "BaseMeadow": ["LG_TBG_BaseMeadow_01"],
    "Grass": ["LG_TBG_Grass_01"],
    "ForestLeaves": ["LG_TBG_ForestLeaves_01"],
    "ForestTwigs": ["LG_TBG_DeforestBase_01"],
    "GravelSoil": ["LG_TBG_Gravel_Soil_01"],
    "GravelRough": ["LG_TBG_GravelRough_01"],
    "GravelFine": ["LG_TBG_Pebbles_01"],
}


def dump(path: str):
    out = subprocess.run(EXPORTER + [path], capture_output=True, text=True, cwd=ROOT).stdout
    return json.loads(out) if out.strip().startswith("[") else []


def rng(v):
    return [v.get("min", 1.0), v.get("max", 1.0)] if isinstance(v, dict) else [1.0, 1.0]


def main():
    mid = sys.argv[1]
    mats = set()
    for f in map_files(mid):
        mats |= set(re.findall(r'"LandscapeMaterial": \{\s*"ObjectName": "[^"]*",\s*"ObjectPath": "([^"]+)"',
                               f.read_text(encoding="utf-8")))
    types = {}
    todo, seen = sorted(mats), set()
    while todo:
        m = todo.pop(0)
        if m in seen:
            continue
        seen.add(m)
        for e in dump(m.rsplit(".", 1)[0]):
            up = ((e.get("Properties") or {}).get("Parent") or {}).get("ObjectPath")
            if up:  # an instance: the grass list is in its parent
                todo.append(up)
            for g in ((e.get("Properties") or {}).get("CachedExpressionData") or e.get("CachedExpressionData") or {}).get("GrassTypes", []):
                if not (g and g.get("ObjectPath")):
                    continue
                types[g["ObjectName"].split("'")[1]] = g["ObjectPath"].rsplit(".", 1)[0]
    print(f"{len(mats)} landscape materials, grass types: {sorted(types)}")
    out, meshes = {}, set()
    for layer, gnames in LAYER_GRASS.items():
      vs = []
      for gname in gnames:
        if gname not in types:
            continue
        ex = dump(types[gname])
        props = ex[0].get("Properties", {}) if ex else {}
        for v in props.get("GrassVarieties", []):
            mesh = (v.get("GrassMesh") or {}).get("ObjectPath", "").rsplit(".", 1)[0]
            if not mesh:
                continue
            meshes.add(mesh)
            vs.append({"mesh": mesh, "density": (v.get("GrassDensity") or {}).get("Value", 1.0),
                       "scale_x": rng(v.get("ScaleX")), "scale_y": rng(v.get("ScaleY")), "scale_z": rng(v.get("ScaleZ")),
                       "scaling": str(v.get("Scaling", "Uniform")).split("::")[-1],
                       "end_cull": (v.get("EndCullDistance") or {}).get("Value", 10000),
                       "random_rotation": v.get("RandomRotation", True), "align": v.get("AlignToSurface", True)})
      out[layer] = vs
      print(f"  {layer:28s} → {', '.join(gnames)}: {len(vs)} varieties")
    (ROOT / f"public/data/{mid}.grass.json").write_text(json.dumps(out, indent=1))
    dst = ROOT / f"scenes/{mid}/grass_meshes.txt"
    dst.parent.mkdir(parents=True, exist_ok=True)
    dst.write_text("\n".join(sorted(meshes)) + "\n")
    print(f"{len(meshes)} meshes → {dst.relative_to(ROOT)}")


if __name__ == "__main__":
    main()
