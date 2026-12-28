"""The object a spawner spawns, on every point with the point's rotation, so the shot shows what to look for.

Not solid: the camera search and the x-ray ignore it.
"""
import json
import os
from functools import lru_cache

import bpy
import numpy as np
from mathutils import Vector

import paths
from blender.space import ue_matrix

from . import env
from .highlight import highlight
from .log import say
from .map_data import point_rotations, spawners
from .placing import Placer
from .spot import Spot, new_collection

# LOOT=<thumbs.json> (thumb_list.py resolves the models). On by default when it exists; LOOT=off turns it off
MODELS = env.text("LOOT", str(paths.ROOT / "scenes/_thumbs/thumbs.json"))
ON = MODELS != "off" and os.path.exists(MODELS)


@lru_cache(maxsize=None)
def loot_models() -> dict[str, dict]:
    with open(MODELS, encoding="utf-8") as file:
        return json.load(file)


def model_of(spot: Spot) -> dict | None:
    """Of the likeliest thing the spawner makes"""
    spawner = spawners(spot.map).get(spot.id)
    if not spawner:
        return None
    return loot_models().get(max(spawner["types"], key=lambda t: t["w"])["group"])


def standing_at(point: list[float], rotation: list[float]) -> np.ndarray:
    out = np.eye(4)
    out[:3, :3] = np.array(rotation, float).reshape(3, 3)
    out[:3, 3] = point
    return out


def footprint(ob: bpy.types.Object) -> tuple[float, float, float, float, float]:
    """(x0, x1, y0, y1, top): the markers stand around it"""
    corners = [ob.matrix_world @ Vector(c) for c in ob.bound_box]
    xs, ys, zs = zip(*corners)
    return min(xs), max(xs), min(ys), max(ys), max(zs)


def add_loot(spot: Spot, placer: Placer) -> None:
    model = model_of(spot) if ON else None
    if not model:
        return
    rotations, collection, count = point_rotations(spot.map), new_collection("loot"), 0
    for point in spot.points:
        rotation = rotations.get(",".join(str(round(v)) for v in point))
        if rotation is None:
            continue
        for part in model["parts"]:
            matrix = standing_at(point, rotation) @ ue_matrix(part["matrix"])
            placer.place(part["mesh"], [matrix.T.flatten()], lambda *_: True, collection, solid=False)
            count += 1
    for ob in collection.objects:
        ob.name = "loot_" + ob.name
        spot.loot_boxes.append(footprint(ob))
    say(f"loot: {model['class'].rsplit('/', 1)[-1]} × {count} parts")
    highlight(spot, list(collection.objects), collection)
