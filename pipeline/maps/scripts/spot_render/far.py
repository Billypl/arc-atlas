"""Background: low-detail landscape, big meshes and trees of the whole map."""
import math

import bpy
import numpy as np

from blender.meshes import build_mesh
from blender.space import blender_matrix, ue_matrix

from . import env, world_color
from .ground import far_ground_material
from .instancing import add_instances
from .landscape import Component
from .log import clock, say
from .map_data import far_scene
from .near import is_sky_dome
from .placing import Placer, box_distance, signature
from .spot import Spot, View, new_collection

from mathutils import Matrix

OFF = env.switched("NOFAR", False)
RANGE = 450000  # cm
TREE_RANGE = env.number("TREE_RANGE", 1500) * 100  # the near scene stops at 60 m; far meshes are ≥ 25 m only


def flat_distance(spot: Spot, x: float, y: float) -> float:
    return math.hypot(x - spot.target[0], y - spot.target[1])


def read_grid(component: Component) -> tuple[np.ndarray, np.ndarray]:
    """(vertices, faces) of the low-detail square grid"""
    data = component.file(".lo.bin").read_bytes()
    side = int(np.frombuffer(data, np.uint32, 1)[0])
    vertices = np.frombuffer(data, np.float32, side * side * 3, 4).reshape(-1, 3)
    corner = (np.arange(side - 1)[:, None] * side + np.arange(side - 1)[None, :]).ravel()
    halves = ((corner, corner + side, corner + 1), (corner + 1, corner + side, corner + side + 1))
    return vertices, np.concatenate([np.stack(half, 1) for half in halves])


def add_landscape(spot: Spot, far: dict, near: set[str], collection: bpy.types.Collection) -> None:
    materials: dict[str | None, bpy.types.Material] = {}
    for listed in far["landscape"]:
        distant = flat_distance(spot, listed["matrix"][12], listed["matrix"][13]) > RANGE
        component = None if distant or listed["proxy"] in near else Component(listed, spot.map)
        if not component or not component.file(".lo.bin").exists():
            continue
        world_color.locate(component.meta, component.numbers)
        vertices, faces = read_grid(component)
        color_uv = component.color_uv(vertices)
        name = component.meta.get("color") or None
        if name not in materials:
            materials[name] = far_ground_material(name, color_uv is not None)
        attributes = {} if color_uv is None else {"cuv": ("FLOAT2", color_uv)}
        mesh = build_mesh("far_" + component.id, component.to_world(vertices), faces[:, ::-1], attributes=attributes)
        mesh.materials.append(materials[name])
        collection.objects.link(bpy.data.objects.new(mesh.name, mesh))


def add_meshes(spot: Spot, far: dict, placer: Placer, collection: bpy.types.Collection) -> None:
    def keep(low: np.ndarray, high: np.ndarray, matrix: np.ndarray) -> bool:
        return flat_distance(spot, *matrix[:2, 3]) <= RANGE and box_distance(low, high, spot.target) > spot.radius

    for path, matrices in far["meshes"].items():
        if not is_sky_dome(spot, path):
            placer.place(path, matrices, keep, collection, solid=False)


def add_trees(spot: Spot, far: dict, placer: Placer, view: View, parent: bpy.types.Collection) -> None:
    """Between the near radius and TREE_RANGE; top: only within 1.5 radius, and also where a near tree was left out"""
    placed = placer.placed - placer.above_spot if view == "top" else placer.placed
    reach = min(TREE_RANGE, spot.radius * 1.5) if view == "top" else TREE_RANGE
    collection, count = new_collection("trees_" + view, parent), 0
    for path, matrices in (far.get("trees") or {}).items():
        placings = []
        for numbers in matrices:
            matrix = ue_matrix(numbers)
            if flat_distance(spot, *matrix[:2, 3]) > reach or signature(path, matrix) in placed:
                continue
            location, turn, scale = Matrix(blender_matrix(matrix).tolist()).decompose()
            placings.append((tuple(location), tuple(turn.to_euler()), tuple(scale)))
        if placings:
            count += add_instances(spot, "trees", path, tuple(zip(*placings)), collection, view)
    spot.view_only[view] += list(collection.objects)
    say(f"far trees {view}: {count}")


def add_far(spot: Spot, placer: Placer, near: list[Component]) -> None:
    far = far_scene(spot.map)
    if not far or OFF:
        return
    collection = new_collection("far")
    add_landscape(spot, far, {c.proxy for c in near}, collection)
    clock.phase("far_landscape")
    add_meshes(spot, far, placer, collection)
    clock.phase("far_meshes")
    # the far background must not shadow the spot: with a 15° sunrise sun the mountains would put the whole scene in shade
    # (the game's shadow cascades only cover the near area too)
    for ob in collection.objects:
        ob.visible_shadow = False
    for view in spot.views:
        add_trees(spot, far, placer, view, collection)
    clock.phase("far_trees")
