"""Prop tinting (M_PropPreset): swatch colours painted through the tint mask.

MF_Prop_TintMask is cooked out of the game's files, so the blend is a guess: where the mask is set, the base colour is
swatch colour × texture luminance / 0.5.
"""
from collections.abc import Callable
from dataclasses import dataclass

import bpy

from .assets import image
from .nodes import Nodes

# (parameter suffix, mask from, mask to): a packed mask picks one of three swatches by its level
WHOLE = (("", 0.17, 1.01),)
PACKED = ((" (0.33)", 0.17, 0.5), (" (0.66)", 0.5, 0.83), (" (1)", 0.83, 1.01))

Color = tuple[float, ...]


@dataclass
class TintMask:
    texture: str
    channel: int  # 0 red, 2 blue
    packed: bool


def paint(nt: Nodes, shader: bpy.types.Node, mask: TintMask, color_of: Callable[[str], Color | None]) -> None:
    """Paints the base colour of a principled shader; `color_of` gives the colour for a parameter suffix, or None."""
    target = shader.inputs["Base Color"]
    base = target.links[0].from_socket
    luminance = nt.add("ShaderNodeRGBToBW", {0: base}).outputs[0]
    brightness = nt.math("MINIMUM", nt.math("MULTIPLY", luminance, 2.0), 1.0)
    level = nt.channel(nt.texture(image(mask.texture, False), nt.image_uv()).outputs["Color"], mask.channel)
    painted = base
    for suffix, low, high in PACKED if mask.packed else WHOLE:
        color = color_of(suffix)
        if color is not None:
            here = nt.math("MULTIPLY", nt.math("GREATER_THAN", level, low), nt.math("LESS_THAN", level, high))
            painted = nt.mix_color(here, painted, nt.scale(color, brightness))
    if painted is not base:
        nt.put(painted, target)
