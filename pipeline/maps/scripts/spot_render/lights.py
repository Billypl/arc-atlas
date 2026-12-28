"""Lamps, street lights and ceiling fixtures of the level, and the fill light at the camera.

UE → candela, then a single artistic gain to Blender watts: UE scenes rely on auto exposure for interiors, and so do we
(exposure.py).
"""
import math

import bpy
import numpy as np
from mathutils import Vector

from blender.colors import kelvin, srgb
from blender.nodes import Nodes

from . import env
from .log import say
from .spot import Spot, to_blender

GAIN = env.number("LIGHT_GAIN", 1.0)
# soft fill at the camera (screenshot-style): interiors have no exported lamps, so without it they render black
FILL = env.number("FILL", 25)
FILL_TOP_INDOORS = env.number("FILL_TOP_IN", 3)  # ×4: flat "site plan" look; ×1.5: rooms too dark (113)


def outer_angle(light: dict) -> float:
    return math.radians(min(max(light["outer"], 1), 89))


def candela(light: dict) -> float:
    intensity, unit = float(light["intensity"]), str(light["units"]).split("::")[-1]
    if not light["inverse_squared"]:
        return intensity  # legacy falloff: brightness × (1 - (d/radius)²)⁸, no 1/d²; legacy_falloff shapes it
    if unit == "Unitless":
        return intensity / 625
    if unit == "Lumens":
        spread = 2 * math.pi * (1 - math.cos(outer_angle(light))) if light["type"] == "SPOT" else 4 * math.pi
        return intensity / spread
    if unit == "Nits":
        return intensity * (light["width"] / 100) * (light["height"] / 100)
    return intensity


def legacy_falloff(lamp: bpy.types.Light, radius: float) -> None:
    """strength = d² × (1 - (d/radius)²)⁸ cancels Cycles' 1/d² and ends the light at its radius (UE: the default
    LightFalloffExponent 8). Without it the 2 m red lamps of the supply stations lit the ground for tens of metres."""
    lamp.use_nodes = True
    nt = Nodes(lamp.node_tree)
    squared = nt.math("POWER", nt.add("ShaderNodeLightPath").outputs["Ray Length"], 2.0)
    left = nt.math("MAXIMUM", nt.math("SUBTRACT", 1.0, nt.math("DIVIDE", squared, radius**2)), 0.0)
    emission = next(node for node in lamp.node_tree.nodes if node.type == "EMISSION")
    nt.put(nt.math("MULTIPLY", squared, nt.math("POWER", left, 8.0)), emission.inputs["Strength"])


def shape_lamp(lamp: bpy.types.Light, light: dict) -> None:
    if light["type"] == "SPOT":
        outer = outer_angle(light)
        lamp.spot_size = 2 * outer
        lamp.spot_blend = max(0.05, 1 - math.radians(light["inner"]) / outer) if light["inner"] else 0.3
        lamp.shadow_soft_size = max(0.03, light["source"] / 100)
    elif light["type"] == "POINT":
        lamp.shadow_soft_size = max(0.05, light["source"] / 100)
    else:
        lamp.shape = "RECTANGLE"
        lamp.size, lamp.size_y = light["width"] / 100, light["height"] / 100


def add_level_lights(spot: Spot) -> None:
    count = 0
    for light in spot.lights:
        strength = candela(light)
        if strength <= 0:
            continue
        lamp = bpy.data.lights.new("lamp", light["type"])
        lamp.energy = strength * 4 * math.pi * GAIN
        color = np.array(srgb(light["color"]))
        if light.get("temperature"):
            color = color * np.array(kelvin(light["temperature"]))
        lamp.color = tuple(color / max(color.max(), 1e-6))
        lamp.use_shadow = bool(light["shadows"])
        shape_lamp(lamp, light)
        if not light["inverse_squared"]:
            legacy_falloff(lamp, light["radius"] / 100)
        ob = bpy.data.objects.new("lamp", lamp)
        ob.location = to_blender(light["pos"])
        x, y, z = light["dir"]
        towards = Vector((x, -y, z))
        if towards.length > 0:
            ob.rotation_euler = towards.to_track_quat("-Z", "Y").to_euler()
        bpy.context.scene.collection.objects.link(ob)
        count += 1
    say(f"lights: {count}")


def add_fill(location: Vector, in_cut_room: bool) -> bpy.types.Object | None:
    """`in_cut_room`: the camera is above the cut-away roof; the light stands in the room, just below the cut"""
    if FILL <= 0:
        return None
    light = bpy.data.lights.new("fill", "POINT")
    light.energy = FILL * FILL_TOP_INDOORS if in_cut_room else FILL
    light.shadow_soft_size = 3.0 if in_cut_room else 1.5
    light.color = (1.0, 0.92, 0.82)
    light.use_shadow = True
    ob = bpy.data.objects.new("fill", light)
    ob.location = location
    bpy.context.scene.collection.objects.link(ob)
    return ob
