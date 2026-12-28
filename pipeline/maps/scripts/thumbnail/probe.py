"""Small test renders from all four sides: the one with the most detail becomes the picture."""
import math
import os
from pathlib import Path

import bpy
import numpy as np

from .front import Side
from .studio import Quality, Studio

SIZE = int(os.environ.get("PROBE", 64))  # px (0 = trust the guess)
AROUND: tuple[Side, ...] = ((1.0, 0.0), (0.0, 1.0), (-1.0, 0.0), (0.0, -1.0))
HEAD_START = 1.15  # for the side guessed from the shape


def read_pixels(file: Path) -> np.ndarray:
    im = bpy.data.images.load(str(file), check_existing=False)
    width, height = im.size
    pixels = np.empty(width * height * 4, np.float32)
    im.pixels.foreach_get(pixels)
    bpy.data.images.remove(im)
    return pixels.reshape(height, width, 4)


def detail(pixels: np.ndarray) -> float:
    """How much is going on inside the object's outline: mean luminance gradient over the opaque pixels × √coverage.
    A plain back panel or an edge-on view scores low, the front with doors and handles high."""
    luminance, opaque = pixels[..., :3] @ [0.2126, 0.7152, 0.0722], pixels[..., 3] > 0.99
    inside = opaque[1:, 1:] & opaque[:-1, 1:] & opaque[1:, :-1]  # not across the silhouette
    if inside.sum() < 10:
        return 0.0
    here = luminance[1:, 1:]
    gradient = np.abs(here - luminance[:-1, 1:]) + np.abs(here - luminance[1:, :-1])
    return float(gradient[inside].mean() * math.sqrt(inside.mean()))


def pick_front(studio: Studio, points: np.ndarray, guess: Side, folder: Path) -> tuple[Side, dict[Side, float]]:
    """(the side whose three-quarter view shows the most detail, scores of all of them)"""
    if SIZE <= 0:
        return guess, {}
    file, scores = folder / "_probe.png", {}
    for side in AROUND:
        studio.look_at(points, side)
        studio.shoot(file, Quality(SIZE, samples=4, denoise=False, file_format="PNG"))
        scores[side] = detail(read_pixels(file)) * (HEAD_START if side == guess else 1.0)
    file.unlink()
    return max(scores, key=scores.get), {side: round(score, 3) for side, score in scores.items()}
