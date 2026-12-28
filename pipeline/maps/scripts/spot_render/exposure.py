"""Auto exposure (the game adapts too): log-average luminance of the picture → EV shift.

Calibrated so that sunlit outdoor shots stay at ~0 EV; dark interiors brighten by up to +AE_MAX EV.
"""
import math
import os
from contextlib import contextmanager

import bpy
import numpy as np
from bpy_extras.object_utils import world_to_camera_view

from . import env
from .log import say
from .shot import Shot
from .spot import to_blender

ON = env.switched("AUTOEXPOSURE")
AFTERWARDS = env.text("AE_MODE", "pre") == "post"  # pre: 160×90 8 spp pre-render; post: from the main render itself
POST_GAIN = env.number("AE_POST_GAIN", 1.0) if AFTERWARDS else 1.0
# top view of an interior: meter around the marker (the room), not the whole frame (bright ground outside the building pulled
# the exposure down and left the room dark). Gaussian weight, sigma in image heights; 0 = off
CENTER = env.number("AE_CENTER", 0.35)
WIDTH, HEIGHT = 160, 90
LUMINANCE = np.array([0.2126, 0.7152, 0.0722], np.float32)


@contextmanager
def changed(target, **values):
    """Settings changed for a while"""
    before = {name: getattr(target, name) for name in values}
    for name, value in values.items():
        setattr(target, name, value)
    try:
        yield
    finally:
        for name, value in before.items():
            setattr(target, name, value)


def read_pixels(file: str) -> np.ndarray:
    """(pixels, 3), rows from the bottom. With OpenImageIO: loading the probe as a Blender image made the main render sync
    the scene again (~1.5 s)"""
    try:
        import OpenImageIO
    except ImportError:
        return read_with_blender(file).reshape(-1, 3)
    source = OpenImageIO.ImageInput.open(file)
    pixels = source.read_image("float")
    source.close()
    return np.ascontiguousarray(pixels[::-1, :, :3], np.float32).reshape(-1, 3)


def read_with_blender(file: str) -> np.ndarray:
    """(rows from the bottom, columns, 3)"""
    picture = bpy.data.images.load(file)
    columns, rows = picture.size
    pixels = np.array(picture.pixels[:], np.float32).reshape(rows, columns, 4)[:, :, :3]
    bpy.data.images.remove(picture)
    return pixels


def small_render(output: str) -> np.ndarray:
    """A tiny, quick render of the scene"""
    scene, probe = bpy.context.scene, os.path.abspath(output) + ".ae.exr"
    with changed(scene.render, resolution_x=WIDTH, resolution_y=HEIGHT, filepath=probe), \
            changed(scene.cycles, samples=8, use_denoising=False), \
            changed(scene.render.image_settings, file_format="OPEN_EXR"):
        bpy.ops.render.render(write_still=True)
    pixels = read_pixels(probe)
    os.remove(probe)
    return pixels


def shrink_result(output: str) -> np.ndarray:
    """The finished render, linear, averaged down to the size of the small render"""
    scene, linear = bpy.context.scene, os.path.abspath(output) + ".lin.exr"
    with changed(scene.render.image_settings, file_format="OPEN_EXR", color_depth="32"):
        bpy.data.images["Render Result"].save_render(linear, scene=scene)
    pixels = read_with_blender(linear)
    os.remove(linear)
    rows, columns = pixels.shape[0] // HEIGHT, pixels.shape[1] // WIDTH
    blocks = pixels[:HEIGHT * rows, :WIDTH * columns].reshape(HEIGHT, rows, WIDTH, columns, 3)
    return blocks.mean((1, 3)).reshape(-1, 3)


def weights_around_spot(shot: Shot) -> np.ndarray:
    scene = bpy.context.scene
    center = world_to_camera_view(scene, scene.camera, to_blender(shot.spot.target))
    x, y = np.meshgrid((np.arange(WIDTH) + 0.5) / WIDTH, (np.arange(HEIGHT) + 0.5) / HEIGHT)
    away = ((x - center.x) * 16 / 9) ** 2 + (y - center.y) ** 2
    return np.exp(-away / (2 * CENTER**2)).ravel()


def shift_for(shot: Shot, pixels: np.ndarray) -> float:
    """Partial adaptation, like the game's eye adaptation: dark scenes get brighter, not fully normalised. Under a roof it
    adapts more fully, which makes rooms readable"""
    if shot.is_indoors:
        target, most, strength = env.number("AE_TARGET_IN", 0.04), env.number("AE_MAX_IN", 5.5), env.number("AE_STRENGTH_IN", 0.75)
    else:
        target, most, strength = env.number("AE_TARGET", 0.03), env.number("AE_MAX", 4.0), env.number("AE_STRENGTH", 0.7)
    light = np.log(np.clip(pixels @ LUMINANCE, 1e-4, None))
    if shot.is_top and shot.is_indoors and CENTER > 0 and len(light) == WIDTH * HEIGHT:
        weights = weights_around_spot(shot)
        average = float(np.exp(np.sum(weights * light) / np.sum(weights)))
    else:
        average = float(np.exp(np.mean(light)))
    shift = min(most, max(-1.0, strength * math.log2(target * POST_GAIN / average)))
    say(f"auto exposure: log-avg {average:.4f} → {shift:+.2f} EV  (AE_EV {shift!r})")
    return shift
