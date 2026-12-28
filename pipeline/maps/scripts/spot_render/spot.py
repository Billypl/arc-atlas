"""One loot spot being rendered: its scene file and what has been built for it."""
import json
from pathlib import Path

import bpy
import numpy as np

import paths
from blender.space import POINT_SCALE

from mathutils import Vector

View = str  # eye | top


def to_blender(point) -> Vector:
    """UE point → Blender"""
    return Vector([float(v) * s for v, s in zip(point, POINT_SCALE)])


def new_collection(name: str, parent: bpy.types.Collection | None = None) -> bpy.types.Collection:
    out = bpy.data.collections.new(name)
    (parent or bpy.context.scene.collection).children.link(out)
    return out


class Spot:
    def __init__(self, scene_file: Path, views: list[View]):
        data = json.loads((paths.ROOT / scene_file).read_text(encoding="utf-8"))
        self.name, self.views = scene_file.stem, views
        self.id, self.map = data["id"], data["map"]
        self.target, self.radius = np.array(data["target"], float), data["radius"]  # UE, cm
        self.points = data.get("points") or [data["target"]]  # every place the loot can be
        self.meshes, self.lights = data["meshes"], data.get("lights") or []
        self.landscape = data.get("landscape") or []
        # The Dam was approved without some later rules. Stella Montis has halls over 25 m high (their spots counted as
        # outdoors, and the roof kept the light out), ceilings under 2.5 m, and floors of two meshes in one plane
        self.is_dam = self.map == "TheDam_02"
        # objects
        self.terrain: list[bpy.types.Object] = []
        self.solids: list[bpy.types.Object] = []  # what hides a point or holds a camera: terrain and near meshes
        self.beams: list[bpy.types.Object] = []
        self.loot_hulls: list[bpy.types.Object] = []
        self.loot_boxes: list[tuple] = []  # (x0, x1, y0, y1, top) of each placed loot part, Blender metres
        self.view_only: dict[View, list[bpy.types.Object]] = {v: [] for v in views}  # shown only in that view
        self.not_in_top: list[bpy.types.Object] = []  # near meshes above the spot, hidden in the top view
        # meshes scattered as grass → views that scatter them: loaded tinted, also where placed as near/far meshes
        self.grass_users: dict[str, set[View]] = {}
        # how the top view cuts the building open; the eye view comes first and can lower it
        self.cut_height = 250.0  # cm above the spot
        self.eye_roof: bpy.types.Object | None = None  # the roof the eye view found

    @property
    def cut_z(self) -> float:
        """Height of the cut in Blender"""
        return (self.target[2] + self.cut_height) * float(POINT_SCALE[2])
