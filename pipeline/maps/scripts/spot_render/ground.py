"""The terrain's material: paint layers blended by their weights, times the colour map."""
import math
import re

import bpy

import ground_layers
from blender.assets import image
from blender.colors import srgb
from blender.nodes import Nodes, Socket

from . import env
from .landscape import Component
from .map_data import ground_brightness
from .outputs import finish, new_material

LAYER_QUADS = 4  # a layer's texture repeats every 4 quads
SNOW = (0.70, 0.73, 0.78)
ANTITILE = env.switched("ANTITILE")
# the detail layers are dark (~0.07 linear albedo); the game brightens them with the colour map: calibrated so the ground
# sits near the world colour map's brightness
GAIN = env.number("GROUND_GAIN", 2.5) / 0.68
# unpainted ground (no layer weight; whole components carry only the visibility layer, 114): the game shows its base
# ground there, not a flat colour. GROUND_DEFAULT_TEX=0: the old flat dark brown
BASE_TEXTURE = env.switched("GROUND_DEFAULT_TEX")


def without_repeats(nt: Nodes, picture: bpy.types.Image, at: Socket, seed: int) -> Socket:
    """Break the 4 m repeat of a ground layer: a second sample rotated 37°, scaled ×0.63 and shifted, blended by a soft
    noise mask, times a large-scale brightness variation (all in landscape-quad space, so seamless across proxies)"""
    first = nt.texture(picture, at).outputs["Color"]
    if not ANTITILE:
        return first
    angle = math.radians(37 + 23 * seed)
    turned = nt.add("ShaderNodeVectorRotate", {"Vector": at, "Angle": angle}, rotation_type="Z_AXIS").outputs[0]
    moved = nt.vector("MULTIPLY_ADD", turned, (0.63, 0.63, 1), (0.37 + seed * 0.21, 0.71 - seed * 0.13, 0))
    second = nt.texture(picture, moved).outputs["Color"]
    mixed = nt.mix_color(nt.map_range(nt.noise(at, 0.35, 2.0), 0.4, 0.6), first, second)
    return nt.scale(mixed, nt.map_range(nt.noise(at, 0.045, 3.0), 0.3, 0.7, 0.78, 1.18))


class Ground:
    def __init__(self, nt: Nodes, component: Component, has_color_map: bool):
        self.nt, self.component = nt, component
        self.at = nt.scale(nt.mesh_attribute("luv"), 1 / LAYER_QUADS)
        self.brightness = ground_brightness(component.map)
        self.usual_brightness = 0.4 if has_color_map else 1.0

    def layer_color(self, layer: dict, seed: int):
        """Colour of a paint layer: a socket or a plain colour"""
        name, texture = layer["name"], layer.get("texture")
        if re.match("Snow_", name) and not texture:  # Frozen Trail: its snow layers have no colour texture
            return SNOW
        if re.search("Grass", name) and not texture:
            return [self.brightness.get(name, 0.5) * v for v in srgb(ground_layers.GRASS_TINT)]
        if texture and image(texture):
            picture = without_repeats(self.nt, image(texture), self.at, seed)
            return self.nt.scale(picture, self.brightness.get(name, self.usual_brightness))
        return srgb([128, 116, 96])

    def base_color(self, texture: str | None):
        """Of unpainted ground"""
        if not texture or not BASE_TEXTURE or not image(texture):
            return srgb([56, 48, 38])
        known = (self.brightness[layer["name"]] for layer in self.component.layers
                 if layer.get("texture") == texture and layer["name"] in self.brightness)
        return self.nt.scale(without_repeats(self.nt, image(texture), self.at, 7), next(known, self.usual_brightness))

    def painted(self, layers: list[int], base_texture: str | None):
        """The layers by the weights in the mesh attribute W, normalised, over the base ground"""
        nt = self.nt
        red, green, blue = nt.channels(nt.mesh_attribute("W", "Color"))
        weights = [red, green, blue, nt.mesh_attribute("W", "Alpha")]
        total = None
        for seed, (weight, i) in enumerate(zip(weights, layers)):
            part = nt.mix_color(weight, (0, 0, 0), self.layer_color(self.component.layers[i], seed))
            total = part if total is None else nt.mix_color(1.0, total, part, "ADD")
        base = self.base_color(base_texture)
        if total is None:
            return base
        weight = nt.math("ADD", nt.math("ADD", red, green), nt.math("ADD", blue, weights[3]))
        divisor = nt.math("MAXIMUM", weight, 1e-3)
        average = nt.vector("DIVIDE", total, nt.combine(divisor, divisor, divisor))
        return nt.mix_color(nt.math("MINIMUM", nt.math("MULTIPLY", weight, 3.0), 1.0), base, average)


def color_map(nt: Nodes, name: str, factor: float) -> Socket:
    picture = nt.texture(image(name), nt.flip_v(nt.mesh_attribute("cuv")), extension="EXTEND")
    return nt.scale(picture.outputs["Color"], factor)


def ground_material(component: Component, layers: list[int] | None, base_texture: str | None, has_color_map: bool):
    """`layers`: the ones in the mesh attribute W, None without weights"""
    material, nt = new_material("terrain_" + component.id)
    color = None
    if layers is not None:
        color = Ground(nt, component, has_color_map).painted(layers, base_texture)
    if has_color_map:
        over = color_map(nt, component.meta["color"], GAIN)
        color = over if color is None else nt.mix_color(1.0, color, over, "MULTIPLY")
    if color is None:
        color = srgb([0x7D, 0x73, 0x5F])
    finish(material, nt, nt.principled(Roughness=1.0, Specular_IOR_Level=0.25, Base_Color=color).outputs[0])
    return material


def far_ground_material(name: str | None, has_color_map: bool) -> bpy.types.Material:
    """Far components: the colour map only"""
    material, nt = new_material("far_" + (name or "none"))
    color = color_map(nt, name, 0.62) if has_color_map and image(name) else srgb([0x8A, 0x7A, 0x66])
    finish(material, nt, nt.principled(Roughness=1.0, Specular_IOR_Level=0.2, Base_Color=color).outputs[0])
    return material
