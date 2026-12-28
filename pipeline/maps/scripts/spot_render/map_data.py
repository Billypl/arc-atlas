"""What all spots of a map share: files of scripts/ in public/data and scenes/<Map>, each read once."""
import json
from functools import lru_cache

import paths


def read(name: str, default):
    file = paths.ROOT / name
    return json.loads(file.read_text(encoding="utf-8")) if file.exists() else default


@lru_cache(maxsize=None)
def far_scene(map_id: str) -> dict:
    """Landscape, big meshes and trees of the whole map; empty when it isn't made"""
    return read(f"scenes/{map_id}/_far.json", {})


@lru_cache(maxsize=None)
def grass_types(map_id: str) -> dict[str, list[dict]]:
    """Paint layer → its LandscapeGrassType varieties: mesh, density per 10×10 m, scale ranges, cull distance (grass.py)"""
    return read(f"public/data/{map_id}.grass.json", {})


@lru_cache(maxsize=None)
def ground_brightness(map_id: str) -> dict[str, float]:
    """Paint layer → brightness from the in-game map image (ground_albedo.py)"""
    return read(f"public/data/{map_id}.ground.json", {})


@lru_cache(maxsize=None)
def spawners(map_id: str) -> dict[str, dict]:
    return {s["id"]: s for s in read(f"public/data/{map_id}.json", {})["spawners"]}


@lru_cache(maxsize=None)
def point_rotations(map_id: str) -> dict[str, list[float]]:
    """"x,y,z" → row-major 3×3 UE rotation of that point (spot_xforms.py)"""
    name = f"scenes/{map_id}/_xforms.json"
    if not (paths.ROOT / name).exists():
        print(f"loot: no {paths.ROOT / name} (run scripts/spot_xforms.py), no models on this map", flush=True)
    return read(name, {})
