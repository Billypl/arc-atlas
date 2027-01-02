"""Decal textures that hold masks, not a picture: every channel is painted with its own colour from the parameters."""
from dataclasses import dataclass

Color = tuple[float, float, float]
CHANNELS = (("Color Red", "R"), ("Color Green", "G"), ("Color Blue", "B"))


@dataclass(frozen=True)
class Stencil:
    texture: str
    colors: tuple[Color | None, Color | None, Color | None]  # of the red, green and blue channel
    fourth: Color | None  # of the alpha channel
    cut_out: bool = False  # the alpha channel is the shape of the sign


def stencil_of(textures: dict, vectors: dict, switches: dict) -> Stencil | None:
    """Murals ("Color Red"…) and signs ("R"…). None for a plain mask with one colour and for a picture (…_CR) in the slot"""
    texture = textures.get("Mask") or textures.get("X")
    colors = tuple(next((tuple(vectors[name][:3]) for name in names if name in vectors), None) for names in CHANNELS)
    if not texture or texture.endswith("_CR") or not any(colors):
        return None
    fourth = vectors.get("Color Alpha") if switches.get("UseAlpha") else None
    return Stencil(texture, colors, tuple(fourth[:3]) if fourth else None, cut_out=not textures.get("Mask"))
