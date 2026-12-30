"""Decals whose base material is not one of the common decal presets: moss, peeled paint, manhole covers, asphalt patches."""
import re

from blender.assets import Params, Section, image
from blender.nodes import Nodes, Socket

SOLID = re.compile(r"Decal.*\|M_ArchitecturePreset_Trim")  # manhole covers, wall vents: a picture without holes
# not drawn: the mask is in the base material, or (names of streets in the metro) we don't know which cell of the atlas it is
UNKNOWN = re.compile(r"\|(M_TarmacPatches|M_BlockoutPreset)|^MI_Subway_01_DecalSigns")
MOSS_COLORS = ((0.27, 0.2, 0.09), (0.22, 0.22, 0.08))


def moss(nt: Nodes, params: Params) -> Socket | None:
    """Two colours in patches; the texture's alpha is how much of it grows"""
    texture = image(params.textures.get("Texture") or "T_Moss_01", False)
    if not texture:
        return None
    first, second = (tuple(params.vectors.get(name, default)[:3]) for name, default in zip(("Color 1", "Color 2"), MOSS_COLORS))
    picture = nt.texture(texture, nt.image_uv())
    patches = nt.map_range(nt.noise(nt.geometry("Position"), 2.0, 3.0), 0.35, 0.65)
    shader = nt.principled(Roughness=0.95, Specular_IOR_Level=0.2, Base_Color=nt.mix_color(patches, first, second))
    grown = nt.map_range(picture.outputs["Alpha"], 0.08, 0.4, smooth=True)
    return nt.mix_shader(grown, nt.transparent(), shader.outputs[0])


def peeled_paint(nt: Nodes, section: Section) -> Socket | None:
    texture = image(section.texture) if section.texture else None
    if not texture:
        return None
    picture = nt.texture(texture, nt.image_uv())
    shader = nt.principled(Roughness=0.8, Base_Color=picture.outputs["Color"])
    return nt.mix_shader(picture.outputs["Alpha"], nt.transparent(), shader.outputs[0])


def ground_decal(nt: Nodes, section: Section, params: Params) -> Socket | None:
    """None: not one of these, or its texture is missing"""
    if "|M_Moss_01" in section.name or section.name == "M_Moss_01":
        return moss(nt, params)
    if "|M_PeeledPaint" in section.name:
        return peeled_paint(nt, section)
    return nt.transparent() if UNKNOWN.search(section.name) else None
