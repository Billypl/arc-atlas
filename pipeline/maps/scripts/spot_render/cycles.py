"""Render settings."""
import os

import bpy

from . import env

WIDTH, HEIGHT = env.whole("W", 1280), env.whole("H", 720)
USUAL_LOOK = "AgX - Medium High Contrast"


def use_gpu() -> None:
    """The card is a preference of the Blender process and is not saved in a .blend: call this in every process that renders."""
    preferences = bpy.context.preferences.addons["cycles"].preferences
    preferences.compute_device_type = env.text("DEVICE", "CUDA")
    preferences.get_devices()
    for device in preferences.devices:
        device.use = device.type != "CPU"
    if not any(device.use for device in preferences.devices):
        raise RuntimeError("no graphics card found: Cycles would silently render on the CPU")
    bpy.context.scene.cycles.device = "GPU"


def set_up_sampling(samples: int) -> None:
    cycles = bpy.context.scene.cycles
    cycles.samples = samples
    cycles.use_denoising = True
    # adaptive sampling (Blender default: on, threshold 0.01, min samples auto)
    if env.text("ADAPT_T"):
        cycles.adaptive_threshold = env.number("ADAPT_T", 0)
    if env.text("ADAPT_MIN"):
        cycles.adaptive_min_samples = env.whole("ADAPT_MIN", 0)
    # OIDN on the CPU (Blender's default): with 3 workers the GPU is saturated, so the GPU denoiser is only ~2 % faster and
    # changes pixels by up to 4/255; DENOISE_GPU=1 switches it on
    cycles.denoising_use_gpu = env.switched("DENOISE_GPU", False)
    cycles.max_bounces = 6
    cycles.diffuse_bounces = 3
    cycles.glossy_bounces = 2
    cycles.transparent_max_bounces = env.whole("TBOUNCE", 128)
    cycles.sample_clamp_indirect = 8


def set_up_picture(output: str, is_top: bool, is_indoors: bool) -> None:
    scene = bpy.context.scene
    render, view = scene.render, scene.view_settings
    render.resolution_x = env.whole("W_TOP", WIDTH) if is_top else WIDTH
    render.resolution_y = env.whole("H_TOP", HEIGHT) if is_top else HEIGHT
    render.resolution_percentage = 100
    view.view_transform = "AgX"
    try:
        view.look = env.text("LOOK_IN" if is_indoors else "LOOK", USUAL_LOOK)
    except TypeError:  # no such look
        pass
    view.exposure = env.number("EXPOSURE", 0.0)
    render.image_settings.file_format = "JPEG" if output.endswith(".jpg") else "PNG"
    render.image_settings.quality = 88
    render.filepath = os.path.abspath(output)


def set_up_render(output: str, samples: int, is_top: bool, is_indoors: bool) -> None:
    scene = bpy.context.scene
    scene.render.engine = "CYCLES"
    use_gpu()
    set_up_sampling(env.whole("SAMPLES_TOP", samples) if is_top else samples)
    # keep the synced scene (BVH, images, shaders) between the exposure's pre-render and the main render
    scene.render.use_persistent_data = env.switched("PERSIST")
    set_up_picture(output, is_top, is_indoors)
