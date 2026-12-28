"""The studio: soft grey light from all sides, three lamps and a camera, both aimed at each object anew."""
import math
import os
from dataclasses import dataclass
from pathlib import Path

import bpy
import numpy as np
from mathutils import Vector

from .front import Side

YAW = math.radians(float(os.environ.get("YAW", 38)))      # camera azimuth off the object's front
PITCH = math.radians(float(os.environ.get("PITCH", 24)))  # camera elevation
EXPOSURE = float(os.environ.get("EXPOSURE", -0.5))  # pale prop textures under three lamps
AMBIENT = float(os.environ.get("AMBIENT", 0.9))
FOV = math.radians(28)
MARGIN = 0.92  # share of the frame the object may fill
HALF_VIEW = math.tan(FOV / 2)
# Sun lamps (direction only), so that the same rig lights a 30 cm medkit and a 10 m bus alike:
# name → (energy, angular size, azimuth from the camera, elevation), degrees
LAMPS = {"key": (3.2, 12, 40, 50), "fill": (0.9, 30, -70, 20), "rim": (2.2, 8, 170, 45)}


@dataclass
class Quality:
    size: int  # px
    samples: int
    denoise: bool = True
    file_format: str = "WEBP"


def towards(azimuth: float, elevation: float) -> np.ndarray:
    return np.array([math.cos(azimuth) * math.cos(elevation), math.sin(azimuth) * math.cos(elevation), math.sin(elevation)])


def aim(ob: bpy.types.Object, direction: np.ndarray) -> None:
    """Points the object's -Z along the direction."""
    ob.rotation_euler = Vector(direction).to_track_quat("-Z", "Y").to_euler()


class InView:
    """Points relative to the middle of an object, seen along `view` (from the object towards the camera)."""

    def __init__(self, points: np.ndarray, view: np.ndarray):
        right = np.cross([0, 0, 1], view)
        right /= np.linalg.norm(right)
        self.x, self.y, self.z = points @ right, points @ np.cross(view, right), points @ view

    def box(self, distance: float) -> tuple[float, float, float]:
        """(centre u, centre v, half of the larger side) in the image, as tangents of the angle"""
        depth = distance - self.z
        u, v = self.x / depth, self.y / depth
        return (u.max() + u.min()) / 2, (v.max() + v.min()) / 2, max(u.max() - u.min(), v.max() - v.min()) / 2

    def fit(self) -> tuple[float, float, float]:
        """(distance, centre u, centre v) at which the larger side just fits; the lens shift centres the picture"""
        room = HALF_VIEW * MARGIN
        distance = float(np.max(self.z + np.maximum(np.abs(self.x), np.abs(self.y)) / room))  # keeps every point inside
        u, v, half = self.box(distance)
        for _ in range(4):  # moving closer changes the perspective a little; a few rounds settle it
            if half > 0:
                distance = distance * half / room
            u, v, half = self.box(distance)
        return distance, u, v


class Studio:
    def __init__(self):
        self.scene = bpy.context.scene
        self.set_up_cycles()
        self.set_up_picture()
        self.add_ambient_light()
        self.lamps = {name: self.add_lamp(name, energy, angle) for name, (energy, angle, _, _) in LAMPS.items()}
        self.camera = self.add("cam", bpy.data.cameras.new("cam"))
        self.camera.data.angle = FOV
        self.scene.camera = self.camera

    def add(self, name: str, data) -> bpy.types.Object:
        ob = bpy.data.objects.new(name, data)
        self.scene.collection.objects.link(ob)
        return ob

    def set_up_cycles(self) -> None:
        self.scene.render.engine = "CYCLES"
        prefs = bpy.context.preferences.addons["cycles"].preferences
        prefs.compute_device_type = os.environ.get("DEVICE", "CUDA")
        prefs.get_devices()
        for device in prefs.devices:
            device.use = device.type != "CPU"
        cycles = self.scene.cycles
        cycles.device = "GPU"
        cycles.max_bounces = 6
        cycles.diffuse_bounces = 3
        cycles.glossy_bounces = 2
        cycles.transparent_max_bounces = 32
        cycles.sample_clamp_indirect = 8

    def set_up_picture(self) -> None:
        render, view = self.scene.render, self.scene.view_settings
        render.use_persistent_data = True
        render.film_transparent = True
        render.resolution_percentage = 100
        render.image_settings.color_mode = "RGBA"
        render.image_settings.quality = 88
        view.view_transform = "AgX"
        try:
            view.look = "AgX - Medium High Contrast"
        except TypeError:  # another Blender version may not have it
            pass
        view.exposure = EXPOSURE

    def add_ambient_light(self) -> None:
        world = self.scene.world = bpy.data.worlds.new("studio")
        world.use_nodes = True
        background = world.node_tree.nodes["Background"].inputs
        background["Color"].default_value = (0.55, 0.57, 0.6, 1)
        background["Strength"].default_value = AMBIENT

    def add_lamp(self, name: str, energy: float, angle: float) -> bpy.types.Object:
        light = bpy.data.lights.new(name, "SUN")
        light.energy = energy
        light.angle = math.radians(angle)
        return self.add(name, light)

    def look_at(self, points: np.ndarray, front: Side) -> None:
        """Camera on a three-quarter view of the points from the side `front`, lamps around it"""
        middle = (points.min(0) + points.max(0)) / 2
        yaw = math.atan2(front[1], front[0]) + YAW
        view = towards(yaw, PITCH)
        seen = InView(points - middle, view)
        distance, u, v = seen.fit()
        self.camera.location = Vector(middle + view * distance)
        aim(self.camera, -view)
        lens = self.camera.data
        lens.shift_x, lens.shift_y = u / (2 * HALF_VIEW), v / (2 * HALF_VIEW)
        lens.clip_start = max(0.01, (distance - float(seen.z.max())) * 0.5)
        lens.clip_end = distance + float(np.abs(seen.z).max()) * 2 + 10
        for name, (_, _, azimuth, elevation) in LAMPS.items():
            aim(self.lamps[name], -towards(yaw + math.radians(azimuth), math.radians(elevation)))

    def shoot(self, file: Path, quality: Quality) -> None:
        render, cycles = self.scene.render, self.scene.cycles
        render.resolution_x = render.resolution_y = quality.size
        cycles.samples, cycles.use_denoising = quality.samples, quality.denoise
        render.image_settings.file_format = quality.file_format
        render.filepath = str(file)
        bpy.ops.render.render(write_still=True)
