"""Prop tint swatches of the spot renderer: CA_Prop_Colors row 0 (CC_Prop_Colors) only; thumbnail/swatches.py has all rows."""
import bpy

from blender.assets import Params, image
from blender.nodes import Nodes
from blender.tint import Color, TintMask, paint

from . import env

ON = env.switched("TINT")
# linear RGB; "Swatch Color" n is key n-1 (1-based: lockers "_Red" use 2, the "_Yellow" compressor 1 and 5; checked
# against each instance's "RT Base Color")
SWATCHES = ((0.891, 0.683, 0.445), (0.469, 0.151, 0.122), (0.279, 0.400, 0.204), (0.232, 0.410, 0.661),
            (1.000, 0.941, 0.844), (0.300, 0.295, 0.290))


def color_of(params: Params, suffix: str) -> Color | None:
    own = params.vectors.get("Tint" + suffix.replace(" ", ""))
    if params.switches.get(f"Override Swatch{suffix}") and own:
        return tuple(own[:3])
    number = int(params.scalars.get(f"Swatch Color{suffix}", params.scalars.get("Swatch Color", 0)))
    known = params.switches.get("Use Swatch Colors", True) and 1 <= number <= len(SWATCHES)
    return SWATCHES[number - 1] if known else None


def mask_of(params: Params) -> TintMask | None:
    """The "Mask" texture's R, else the NXX normal's B"""
    packed = bool(params.switches.get("Use Packed Tint Mask"))
    mask = params.mask("Mask")
    if mask:
        return TintMask(mask, 0, packed)
    normal = params.textures.get("Normal", "")
    return TintMask(normal, 2, packed) if normal.endswith("NXX") and image(normal, False) else None


def tint(nt: Nodes, shader: bpy.types.Node, params: Params) -> None:
    wanted = ON and params.switches.get("Use Tinting") and params.scalars.get("Swatch Curve", 0) == 0
    if not wanted or not shader.inputs["Base Color"].links:
        return
    mask = mask_of(params)
    if mask:
        paint(nt, shader, mask, lambda suffix: color_of(params, suffix))
