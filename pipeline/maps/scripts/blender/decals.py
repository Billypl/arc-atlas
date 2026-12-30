"""Decal meshes: a UE deferred decal material on geometry, drawn from its exported parameters."""
import re

from .assets import Params, image
from .nodes import Nodes, Socket
from .stencils import Stencil, stencil_of

COLOR_AND_ALPHA = ("CA", "ColorAlpha", "ColorAlpa", "BaseColor", "CA Texture", "Graphic Atlas", "X")
COLOR = (*COLOR_AND_ALPHA, "CR")
GREY = (0.6, 0.6, 0.6)


ATLASES = (("Columns", "Rows", "Position"), ("Number of columns", "Number of rows", "AtlasPosition"))


def atlas_cell(nt: Nodes, uv: Socket, scalars: dict[str, float]) -> Socket:
    """The cell `Position` of an atlas with Columns × Rows pictures."""
    names = next((names for names in ATLASES if names[0] in scalars), ATLASES[0])
    columns, rows = max(1, int(scalars.get(names[0], 1))), max(1, int(scalars.get(names[1], 1)))
    if columns * rows == 1:
        return uv
    cell = int(scalars.get(names[2], 0))
    corner = ((cell % columns) / columns, (cell // columns % rows) / rows, 0)
    return nt.vector("MULTIPLY_ADD", uv, (1 / columns, 1 / rows, 1), corner)


def flat_color(vectors: dict[str, list[float]]) -> tuple:
    found = next((value for name, value in vectors.items()
                  if re.search("colou?r", name, re.I) and not re.search("Overlay|Grunge|Var", name)), GREY)
    return tuple(found[:3])


def opacity(nt: Nodes, alpha: Socket, params: Params) -> Socket:
    amount = params.scalars.get("Opacity Amount", params.scalars.get("Mask Global Opacity", 1.0))
    out = nt.math("MULTIPLY", alpha, amount)
    masked = params.blend.endswith("Masked") or "Masked" in params.name
    return nt.math("GREATER_THAN", out, params.clip) if masked else out


def stencil_shader(nt: Nodes, stencil: Stencil, params: Params) -> Socket:
    """Only the red channel used to be drawn: murals lacked two of their three colours"""
    picture = nt.texture(image(stencil.texture, False), nt.flip_v(atlas_cell(nt, nt.uv(), params.scalars)))
    masks = [*nt.channels(picture.outputs["Color"]), picture.outputs["Alpha"]]
    color, alpha = (0.0, 0.0, 0.0), 0.0
    for mask, paint in zip(masks, (*stencil.colors, stencil.fourth)):
        if paint:
            color, alpha = nt.mix_color(mask, color, paint), nt.math("MAXIMUM", alpha, mask)
    # the edge of the paint is half transparent: its colour would be mixed with the black beside it
    shader = nt.principled(Roughness=0.8, Specular_IOR_Level=0.3)
    nt.put(nt.vector("DIVIDE", color, nt.combine(*[nt.math("MAXIMUM", alpha, 0.01)] * 3)), shader.inputs["Base Color"])
    alpha = masks[3] if stencil.cut_out else alpha
    strength = min(1.0, params.scalars.get("Opacity", params.scalars.get("Opacity Amount", 1.0)))
    return nt.mix_shader(nt.math("MULTIPLY", alpha, max(0.5, strength)), nt.transparent(), shader.outputs[0])


def decal_shader(nt: Nodes, params: Params) -> Socket | None:
    """Colour and opacity from the parameters; None when there is nothing to draw (no colour or mask texture)."""
    stencil = stencil_of(params.textures, params.vectors, params.switches)
    if stencil and image(stencil.texture, False):
        return stencil_shader(nt, stencil, params)
    color = params.texture(COLOR)
    if color and not image(color):
        color = None
    own_alpha = color is not None and color == params.texture(COLOR_AND_ALPHA)
    # only when needed: the first use of a texture decides whether it is loaded as colour or as data
    mask = None if own_alpha else params.texture(("Mask", "NA", "Raider Mark Texture", "Alpha Mask"))
    if not own_alpha and not (mask and image(mask, False)):
        return None
    uv = nt.flip_v(atlas_cell(nt, nt.uv(), params.scalars))
    shader = nt.principled(Roughness=0.8, Specular_IOR_Level=0.3, Base_Color=flat_color(params.vectors))
    if color:
        picture = nt.texture(image(color), uv)
        nt.put(nt.scale(picture.outputs["Color"], params.scalars.get("Color Multiply", 1.0)), shader.inputs["Base Color"])
    if own_alpha:
        alpha = picture.outputs["Alpha"]
    else:
        stencil = nt.texture(image(mask, False), uv)
        packed = mask == params.textures.get("NA")  # a normal with the mask in its alpha
        alpha = stencil.outputs["Alpha"] if packed else nt.channel(stencil.outputs["Color"], 0)
    return nt.mix_shader(opacity(nt, alpha, params), nt.transparent(), shader.outputs[0])
