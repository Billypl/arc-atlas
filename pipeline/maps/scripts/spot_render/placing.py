"""Puts the meshes of a spot in the scene, each instance once."""
import itertools
import re
from collections.abc import Callable

import bpy
import numpy as np
from mathutils import Matrix, Vector

from blender.assets import asset_id
from blender.space import blender_matrix, ue_matrix

from . import spoiled
from .apart import Apart
from .hidden import is_hidden
from .models import Model, model_for
from .old_plates import without_level_material
from .spot import Spot, View
from .visibility import only_cast_shadow

Signature = tuple[str, tuple]  # mesh path and rounded position
Keep = Callable[[np.ndarray, np.ndarray, np.ndarray], bool]  # bounds low, bounds high, UE matrix

# SM_LightBlockBox_*: invisible in game. Rendered, the 76 × 45 m boxes over the spillway (132) read as flat grey walls;
# SM_TunnelMain_01_LightBlockingVol_*: a plain brown floor in the tunnel of Blue Gate
BLOCKER = re.compile("/SM_(LightBlockBox|MCP_Lightblocker|Occluders_X_|MCP_Assembly_Occluder|LightGeo_ShadowCube|"
                     r"\w+_LightBlockingVol)")


def box_distance(low: np.ndarray, high: np.ndarray, point: np.ndarray) -> float:
    return float(np.linalg.norm(np.maximum(0, np.maximum(low - point, point - high))))


def signature(path: str, matrix: np.ndarray) -> Signature:
    return path, tuple(np.round(matrix[:3, 3], 0))


class Placer:
    def __init__(self, spot: Spot):
        self.spot = spot
        self.apart = Apart()
        self.count = 0
        self.placed: set[Signature] = set()
        self.above_spot: set[Signature] = set()  # left out of the top view
        self.near_cells: dict[tuple, list[np.ndarray]] = {}

    def is_repeat(self, path: str, matrix: np.ndarray) -> bool:
        """The per-spot list and the map-wide big-mesh list both name the same instance, the latter rounded to 0.001:
        comparing positions rounded to 1 cm took x.5 for two objects, and the doubled floor rendered as black saw teeth.
        Same place but turned (pieces around a shared pivot) is another object"""
        position = matrix[:3, 3]
        for other in self.near_cells.get((path, *np.round(position / 4).astype(int)), ()):
            moved, turned = np.abs(other[:3, 3] - position).max(), np.abs(other[:3, :3] - matrix[:3, :3]).max()
            if moved < 0.5 and turned < 0.02:
                return True
        corners = itertools.product((-0.6, 0.6), repeat=3)
        for cell in {(*np.round((position + np.array(d)) / 4).astype(int),) for d in corners}:
            self.near_cells.setdefault((path, *cell), []).append(matrix)
        return False

    def grass_view(self, path: str) -> View | None:
        """The only one of the built views that scatters this mesh as grass (there are at most two)"""
        users = self.spot.grass_users.get(path, set())
        return next(iter(users)) if 0 < len(users) < len(self.spot.views) else None

    def add(self, model: Model, matrix: Matrix, collection: bpy.types.Collection) -> bpy.types.Object:
        ob = bpy.data.objects.new(model.mesh.name, model.mesh)
        ob.matrix_world = matrix
        collection.objects.link(ob)
        return ob

    def place(self, path: str, matrices: list, keep: Keep, collection: bpy.types.Collection, solid: bool = True) -> None:
        spot = self.spot
        if spoiled.FOLDER:
            path = without_level_material(path)
        is_left_out = is_hidden(path) and not spoiled.FOLDER  # older pictures had them
        model = None if is_left_out else model_for(spot, path)
        if not model:
            return
        tinted_in = self.grass_view(path)
        plain = {v: model_for(spot, path, v) for v in spot.views if v != tinted_in} if tinted_in else {}
        blocker = bool(BLOCKER.search(path))
        solid = solid and not blocker and not model.is_see_through()
        for numbers in matrices:
            matrix = ue_matrix(numbers)
            low, high = model.world_box(matrix)
            if not keep(low, high, matrix) or self.is_repeat(path, matrix):
                continue
            self.placed.add(signature(path, matrix))
            self.count += 1
            ob = self.add(model, Matrix(blender_matrix(matrix).tolist()), collection)
            ob.location += Vector((1, 1, 1)) * self.apart.shift(asset_id(path), low, high)
            if blocker:  # the game hides these boxes and uses them to keep sunlight out of interiors
                only_cast_shadow(ob)
            is_near = collection.name.startswith("near")
            above = is_near and "top" in spot.views and low[2] > spot.target[2] + 250
            if above:
                spot.not_in_top.append(ob)
                self.above_spot.add(signature(path, matrix))
            if tinted_in:  # grass in one view only: the object is tinted for that view, the other one shows a plain copy
                spot.view_only[tinted_in].append(ob)
                for view, copy in plain.items():
                    if not (view == "top" and above):
                        spot.view_only[view].append(self.add(copy, ob.matrix_world, collection))
            if solid:
                spot.solids.append(ob)
