"""The ground under a spot, and what grows on it."""
import bpy
import numpy as np

from blender.assets import read_geometry
from blender.meshes import build_mesh

from . import world_color
from .grass import Grass
from .ground import ground_material
from .landscape import Component, Weights, base_ground, read_weights
from .spot import Spot

SHOWN_LAYERS = 4  # their weights fit in one colour attribute


def without_holes(faces: np.ndarray, hole: np.ndarray) -> np.ndarray:
    """`hole` = 0-255 per vertex"""
    return faces[~np.all(hole[faces] > 127, axis=1)]


def add_component(spot: Spot, component: Component, base_texture: str | None, grass: Grass) -> None:
    world_color.locate(component.meta, component.numbers)
    local, _, _, faces = read_geometry(component.file(".bin"))
    quads = round(len(local) ** 0.5) - 1
    attributes = {"luv": ("FLOAT2", local[:, :2])}
    color_uv = component.color_uv(local)
    if color_uv is not None:
        attributes["cuv"] = ("FLOAT2", color_uv)
    weights, layers = read_weights(component), None
    if weights:
        sample = weights.sample_at(local[:, 0], local[:, 1], quads)
        if weights.hole >= 0:
            faces = without_holes(faces, weights.planes[weights.hole][sample])
        layers = weights.strongest(SHOWN_LAYERS)
        attributes["W"] = ("FLOAT_COLOR", weights_of(weights, layers, sample))
        grass.scatter(component, local, quads, weights)
    # mirror → reverse winding
    mesh = build_mesh("terrain_" + component.id, component.to_world(local), faces[:, ::-1], attributes=attributes)
    mesh.materials.append(ground_material(component, layers, base_texture, color_uv is not None))
    ob = bpy.data.objects.new(mesh.name, mesh)
    bpy.context.scene.collection.objects.link(ob)
    spot.terrain.append(ob)


def weights_of(weights: Weights, layers: list[int], sample: np.ndarray) -> np.ndarray:
    out = np.zeros((len(sample), SHOWN_LAYERS), np.float32)
    for column, layer in enumerate(layers):
        out[:, column] = weights.planes[layer][sample] / 255
    return out


def add_terrain(spot: Spot, components: list[Component]) -> Grass:
    """Returns the grass, scattered but not planted yet"""
    grass, base_texture = Grass(spot), base_ground(components)
    for component in components:
        if component.file(".bin").exists():
            add_component(spot, component, base_texture, grass)
    spot.solids += spot.terrain
    return grass
