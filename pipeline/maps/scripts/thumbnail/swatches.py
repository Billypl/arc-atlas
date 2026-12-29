"""Prop tint swatches: every row of the curve atlas CA_Prop_Colors (scripts/prop_colors.json, dumped from the game).

Row = "Swatch Curve"; "Swatch Color" n samples the row's curves at time (n-1)/10 (row 0: 6 constant keys 0.1 apart).
"""
import bpy

import paths
from blender.assets import Params, image
from blender.nodes import Nodes
from blender.tint import Color, TintMask, paint

from .files import read_json

ROWS = read_json(paths.ROOT / "scripts/prop_colors.json")["rows"]


def curve_at(keys: list, time: float) -> float:
    """Value of a curve [(time, value, mode)]; mode "c" holds the value until the next key"""
    if not keys:
        return 0.0
    if time <= keys[0][0]:
        return keys[0][1]
    for (start, value, mode), (end, following, _) in zip(keys, keys[1:]):
        if time < end:
            return value if mode == "c" else value + (following - value) * (time - start) / (end - start)
    return keys[-1][1]


def swatch(row: int, number: int) -> Color | None:
    if not 0 <= row < len(ROWS):
        return None
    time = (max(number, 1) - 1) / 10
    return tuple(curve_at(ROWS[row][channel], time) for channel in "rgb")


def uses_swatches(params: Params) -> bool:
    """Said by the instance; when it doesn't say, a colour of its own without any swatch number means no"""
    said = params.switches.get("Use Swatch Colors")
    if said is not None:
        return said
    return "Tint" not in params.vectors or any(name.startswith("Swatch") for name in params.scalars)


def color_of(params: Params, suffix: str) -> Color | None:
    """The colour for one level of the mask: the instance's own one, else its swatch"""
    own = params.vectors.get("Tint" + suffix.replace(" ", ""))
    if params.switches.get(f"Override Swatch{suffix}") and own:
        return tuple(own[:3])
    if not uses_swatches(params):  # the instance's own Tint vector is the colour
        plain = own or params.vectors.get("Tint")
        return tuple(plain[:3]) if plain else None
    number = int(params.scalars.get(f"Swatch Color{suffix}", params.scalars.get("Swatch Color", 0)))
    return swatch(int(params.scalars.get("Swatch Curve", 0)), number)


def mask_of(params: Params) -> TintMask | None:
    """The "Mask" texture's R, else the packed mask's R (XEM / XAM: X = tint, E/A = emissive/AO, M = metal), else the
    NXX / NXM normal's B"""
    packed = bool(params.switches.get("Use Packed Tint Mask"))
    for name in ("Mask", "Packed Mask"):
        if params.mask(name):
            return TintMask(params.mask(name), 0, packed)
    normal = params.textures.get("Normal") or ""
    if normal.endswith(("NXX", "NXM")) and image(normal, False):
        return TintMask(normal, 2, packed)
    return None


def tint(nt: Nodes, shader: bpy.types.Node, params: Params) -> None:
    if not params.switches.get("Use Tinting") or not shader.inputs["Base Color"].links:
        return
    mask = mask_of(params)
    if mask:
        paint(nt, shader, mask, lambda suffix: color_of(params, suffix))
