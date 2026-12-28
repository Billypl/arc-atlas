"""Renders a shot and writes the picture."""
import os

import bpy
import numpy as np

from . import env, exposure
from .log import clock
from .shot import Shot

# NORENDER=1 without SAVE_BLEND: build, camera and x-ray only, no image (timing the CPU phases of a batch)
OFF = bool(env.text("NORENDER"))


def render(shot: Shot) -> None:
    if OFF:
        return
    scene, output = bpy.context.scene, os.path.abspath(shot.output)
    if exposure.ON and not exposure.AFTERWARDS:
        scene.view_settings.exposure += exposure.shift_for(shot, exposure.small_render(shot.output))
    clock.phase("ae_prerender")
    if exposure.ON and exposure.AFTERWARDS:
        # one render; exposure is a view setting, so it is chosen afterwards and applied when the result is saved
        bpy.ops.render.render()
        scene.view_settings.exposure += exposure.shift_for(shot, exposure.shrink_result(shot.output))
        bpy.data.images["Render Result"].save_render(output, scene=scene)
    else:
        bpy.ops.render.render(write_still=True)
    clock.phase("render")
    saturate(output, env.number("SAT_IN", 1.35) if shot.is_indoors else env.number("SAT", 1.1))
    clock.phase("grade")


def saturate(file: str, amount: float) -> None:
    """On the written image: AgX + the desaturated, dusty game textures read almost grey, interiors most"""
    if abs(amount - 1) <= 1e-3:
        return
    picture = bpy.data.images.load(file)
    pixels = np.array(picture.pixels[:], np.float32).reshape(-1, 4)
    grey = (pixels[:, :3] @ exposure.LUMINANCE)[:, None]
    pixels[:, :3] = np.clip(grey + (pixels[:, :3] - grey) * amount, 0, 1)
    picture.pixels[:] = pixels.ravel()
    picture.filepath_raw = file
    picture.file_format = bpy.context.scene.render.image_settings.file_format
    if file.endswith(".jpg"):
        picture.save(quality=88)
    else:
        picture.save()
