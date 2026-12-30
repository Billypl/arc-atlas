"""Would an older picture of this spot be wrong? Measured with rays from its camera, without rendering (find_spoiled.py)."""
import json
import math
import os
from pathlib import Path

import bpy
from mathutils import Vector

from . import env
from .kinds import is_marker
from .old_plates import old_plate
from .rays import Hit, Rays
from .shot import Shot

FOLDER = env.text("SPOILED")  # <folder>: <spot>.<view>.json there instead of the pictures
COLUMNS, ROWS = 64, 36
LIST = Path(__file__).resolve().parent.parent / "spoiled_textures.txt"
FAR = 3000.0  # m
MARKER_HEIGHTS = (0.2, 1.0)

textures: set[str] = set()
known: dict[str, bool] = {}  # material name → does it use one of the textures


def wrong_textures() -> set[str]:
    if not textures:
        lines = LIST.read_text(encoding="utf-8").splitlines()
        textures.update(line for line in lines if line and not line.startswith("#"))
    return textures


def uses_wrong_texture(material: bpy.types.Material) -> bool:
    if material.name not in known:
        nodes = material.node_tree.nodes if material.node_tree else []
        files = [Path(node.image.filepath).stem for node in nodes if node.type == "TEX_IMAGE" and node.image]
        known[material.name] = not wrong_textures().isdisjoint(files)
    return known[material.name]


def seen(shot: Shot, rays: Rays, origin: Vector, direction: Vector) -> Hit | None:
    """The first thing on the ray that is neither cut away in this picture nor a marker"""
    for hit in rays.through(origin, direction, FAR):
        if not is_marker(hit.object) and not shot.is_cut_away(hit.object, hit.location.z):
            return hit
    return None


def material_of(hit: Hit) -> bpy.types.Material | None:
    slots = hit.object.material_slots
    if not slots or hit.face < 0:
        return None
    return slots[hit.object.data.polygons[hit.face].material_index].material


def frame(camera: bpy.types.Object, field_of_view: float) -> list[Vector]:
    """A direction for every cell of a grid over the picture"""
    turn = camera.rotation_euler.to_quaternion()
    high = math.tan(field_of_view / 2)
    wide = high * 16 / 9
    across = [(2 * (i + 0.5) / COLUMNS - 1) * wide for i in range(COLUMNS)]
    down = [(2 * (i + 0.5) / ROWS - 1) * high for i in range(ROWS)]
    return [(turn @ Vector((x, y, -1))).normalized() for y in down for x in across]


def is_behind_land(shot: Shot, rays: Rays, eye: Vector) -> bool:
    """Terrain before a marker was made see-through and showed the underground as dark squares"""
    for foot in shot.points:
        for height in MARKER_HEIGHTS:
            path = foot + Vector((0, 0, height)) - eye
            hits = rays.through(eye, path.normalized(), path.length - 0.25)
            if any(shot.is_terrain(hit.object) for hit in hits):
                return True
    return False


def measure(shot: Shot, rays: Rays, camera: bpy.types.Object) -> None:
    known.clear()  # x-ray copies get the same names again in the next picture
    eye = camera.location.copy()
    wrong = 0
    plates = {"grey": 0, "plates": 0}
    for direction in frame(camera, shot.field_of_view):
        hit = seen(shot, rays, eye, direction)
        if not hit:
            continue
        if kind := old_plate(hit.object.name):
            plates[kind] += 1
        elif (material := material_of(hit)) and uses_wrong_texture(material):
            wrong += 1
    cells = COLUMNS * ROWS
    shares = {kind: round(count / cells, 4) for kind, count in {"textures": wrong, **plates}.items()}
    found = {**shares, "land": is_behind_land(shot, rays, eye)}
    file = Path(FOLDER) / f"{shot.spot.name}.{shot.view}.json"
    part = file.with_suffix(f".{os.getpid()}")
    part.write_text(json.dumps(found), encoding="utf-8")
    part.replace(file)
