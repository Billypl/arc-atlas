"""Sun, sky and the haze between the camera and far things, from the map's lighting (scripts/lighting.py)."""
import json
import math
from dataclasses import dataclass

import bpy
import numpy as np
from mathutils import Vector

import paths
from blender.colors import kelvin, srgb
from blender.nodes import Nodes, Socket

from . import env

# each map's own weather preset with the clear, high sun (the first in the file is a night on most maps)
DAY = {"TheDam_02": "PinkSunrise", "MountainCompound": "DefaultDay", "RivenTides_01": "BuriedDay", "FrozenTrail_01": "FrozenDay",
       "TheBlueGate_01": "ColdDay", "BuriedCity_01": "BuriedDay", "Spaceport_01": "BrightDay"}
PRESET = env.text("PRESET")
SKY_STRENGTH = env.number("SKY", 0.1)
SUN_STRENGTH = env.number("SUN", 5.0)
FOG_GAIN = env.number("FOGGAIN", 1.0)
FOG_K = 0.00042  # per metre (three: 0.0000042 per cm)
# under the top-view cut, camera rays that leave the scene downwards see flat dark ground instead of the sky (101). Dark
# soil, not grey: seen through terrain holes opened by the cut (the road over the culvert in 124/125) a light grey read
# as a white slab after the indoor exposure
VOID = env.number("VOID", 1.0)
VOID_RGB = env.numbers("VOID_RGB", "46,40,34")

model: dict[str, float] = {}  # settings of the sky texture, the same for the world and the haze


@dataclass
class Sun:
    lamp: bpy.types.Object
    towards: Vector


def direction_to_sun(pitch: float, yaw: float) -> Vector:
    pitch, yaw = math.radians(pitch), math.radians(yaw)
    towards = -np.array([math.cos(pitch) * math.cos(yaw), math.cos(pitch) * math.sin(yaw), math.sin(pitch)])
    towards[2] = max(towards[2], 0.05)
    towards /= np.linalg.norm(towards)
    return Vector((towards[0], -towards[1], towards[2]))


def sky_texture(nt: Nodes, vector: Socket | None = None) -> Socket:
    inputs = {} if vector is None else {"Vector": vector}
    return nt.add("ShaderNodeTexSky", inputs, sky_type="MULTIPLE_SCATTERING", sun_disc=False, **model).outputs[0]


def fog(nt: Nodes, surface: Socket) -> Socket:
    """Aerial perspective: blend each surface towards the sky colour seen behind it (same sky model as the world),
    1 − exp(−(d·k)²) like three's FogExp2. Only for what the camera sees directly."""
    distance = nt.math("MULTIPLY", nt.add("ShaderNodeCameraData").outputs["View Distance"], FOG_K)
    amount = nt.math("SUBTRACT", 1.0, nt.math("EXPONENT", nt.math("MULTIPLY", nt.math("POWER", distance, 2.0), -1.0)))
    x, y, z = nt.xyz(nt.scale(nt.geometry("Incoming"), -1))
    # keep the horizon colour for slightly-below-horizon views (the sky model is dark below 0°)
    behind = nt.emission(sky_texture(nt, nt.combine(x, y, nt.math("MAXIMUM", z, 0.02))), SKY_STRENGTH * FOG_GAIN)
    return nt.mix_shader(nt.math("MULTIPLY", amount, nt.camera_ray()), surface, behind)


def add_world() -> None:
    world = bpy.context.scene.world = bpy.data.worlds.new("sky")
    world.use_nodes = True
    world.node_tree.nodes.clear()
    nt = Nodes(world.node_tree)
    surface = nt.add("ShaderNodeBackground", {0: sky_texture(nt), "Strength": SKY_STRENGTH}).outputs[0]
    if VOID > 0:
        void = nt.add("ShaderNodeBackground", {"Color": srgb(VOID_RGB), "Strength": VOID}).outputs[0]
        downwards = nt.math("GREATER_THAN", nt.xyz(nt.geometry("Incoming"))[2], 0.0)  # incoming points back at the camera
        through_cut = nt.math("MULTIPLY", nt.math("MULTIPLY", nt.switch("cut"), nt.camera_ray()), downwards)
        surface = nt.mix_shader(through_cut, surface, void)
    nt.add("ShaderNodeOutputWorld", {0: surface})


def sun_color(lighting: dict, height: float) -> np.ndarray:
    """Kelvin × atmospheric transmittance; `height` = z of the direction to the sun"""
    sun, air = lighting["sun"], lighting.get("atmosphere") or {}
    color = np.array(kelvin(sun.get("temperature") or 6500)) * np.array(sun["color"])
    elevation = max(1.0, math.degrees(math.asin(max(0.02, height))))
    airmass = 1 / (math.sin(math.radians(elevation)) + 0.50572 * (elevation + 6.07995) ** -1.6364)
    earth = [0.175, 0.409, 1.0]
    rayleigh = air.get("rayleigh") or earth
    amount = (air.get("rayleighScale") or 0.0331) / 0.0331
    beta = [b * (rayleigh[i] / earth[i]) ** 0.25 for i, b in enumerate([5.8e-6, 13.5e-6, 33.1e-6])]
    passed = np.array([math.exp(-b * 8000 * airmass * amount * 0.35) for b in beta])
    color = color * passed / passed.max()
    return color / color.max()


def set_up_sky(map_id: str) -> Sun:
    """The world and the sun lamp, for all spots of the map"""
    presets = json.loads((paths.ROOT / f"public/data/{map_id}.lighting.json").read_text(encoding="utf-8"))
    lighting = presets[PRESET or DAY[map_id]]
    towards = direction_to_sun(lighting["sun"]["pitch"], lighting["sun"]["yaw"])
    model.update(
        sun_elevation=math.asin(towards.z), altitude=env.number("ALT", 300), air_density=1.0,
        aerosol_density=env.number("AEROSOL", 1.5), ozone_density=1.0,
        sun_rotation=math.atan2(towards.x, towards.y) + env.number("SUNROT", 0))
    add_world()
    light = bpy.data.lights.new("sun", "SUN")
    light.energy = SUN_STRENGTH
    light.color = tuple(sun_color(lighting, towards.z))
    light.angle = math.radians(0.8)
    lamp = bpy.data.objects.new("sun", light)
    lamp.rotation_euler = (-towards).to_track_quat("-Z", "Y").to_euler()
    bpy.context.scene.collection.objects.link(lamp)
    return Sun(lamp, towards)
