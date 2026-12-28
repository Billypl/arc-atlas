"""Leaves and tree trunks."""
import re
from dataclasses import dataclass

import bpy

from blender.assets import Params, Section, image
from blender.colors import srgb
from blender.nodes import Nodes, Socket

from . import env

LEAVES = re.compile(
    "Vegetation|Foliage|Leaves|Grass|Bush|Tree|Weed|Butterfly|PeeledPaint|CableSimplePlane|WaterLily", re.I)
LEAF_LIGHT = env.number("LEAFT", 0.35)  # share of light let through
# tree trunks (M_Nature_01_TreeTrunk): bark colour under the _CX layers' alpha (cooked out of the graph: a guess)
TRUNK_BASE = env.numbers("TRUNK_BASE", "178,170,156")


def is_leaf_card(section: Section) -> bool:
    return bool(re.search(r"_CA(_\d+)?$", section.texture or "", re.I) and LEAVES.search(section.name))


def leaf_shader(nt: Nodes, shader: bpy.types.Node, picture: bpy.types.Node) -> Socket:
    """Alpha cut, and leaves let light through: backlit foliage glows instead of going black"""
    solid = nt.math("GREATER_THAN", picture.outputs["Alpha"], 0.4)
    nt.put(solid, shader.inputs["Alpha"])
    through = nt.add("ShaderNodeBsdfTranslucent", {"Color": picture.outputs["Color"]}).outputs[0]
    leaf = nt.mix_shader(LEAF_LIGHT, shader.outputs[0], through)
    return nt.mix_shader(solid, nt.transparent(), leaf)


@dataclass
class Bark:
    """The tiled bark above the trunk's foot."""
    uv: Socket | None  # None when the material has no tiled bark
    foot: Socket  # 1 where the foot's own texture shows


def is_layered_trunk(section: Section) -> bool:
    return bool(re.search(r"\|M_Nature_01_TreeTrunk$", section.name) and re.search("_CX$", section.texture or ""))


def trunk_color(nt: Nodes, picture: bpy.types.Node, uv: Socket, params: Params) -> tuple[Socket, Bark]:
    """The _CX textures are colour layers with coverage in the alpha, and where the alpha is 0 their RGB is compression
    garbage (black/white blocks: the "pixelated" trunk in 137). Layers over a pale bark base: TrunkBaseColor (bark
    shreds, tiled TrunkTileU × TrunkTileV) when EnableTrunkBlend, then BaseColor (the trunk's unique foot: roots, moss).
    The graph is cooked out: the base colour is a guess, the foot's alpha is softened by BlendRange"""
    color, scalars, bark_uv = tuple(srgb(TRUNK_BASE)), params.scalars, None
    if params.switches.get("EnableTrunkBlend") and image(params.textures.get("TrunkBaseColor", "")):
        bark_uv = nt.vector("MULTIPLY", uv, (scalars.get("TrunkTileU", 1.0), scalars.get("TrunkTileV", 1.0), 1.0))
        bark = nt.texture(image(params.textures["TrunkBaseColor"]), bark_uv)
        color = nt.mix_color(bark.outputs["Alpha"], color, bark.outputs["Color"])
    softness = scalars.get("BlendRange", 0.2)
    foot = nt.map_range(picture.outputs["Alpha"], 0.5 - softness, 0.5 + softness, smooth=True)
    return nt.mix_color(foot, color, picture.outputs["Color"]), Bark(bark_uv, foot)


def add_bark_normal(nt: Nodes, normal: Socket, bark: Bark | None, params: Params) -> Socket:
    """Tree trunk: the tiled bark normal above the foot, as for the colour"""
    name = params.textures.get("TrunkNormal", "") if bark and bark.uv else ""
    found = next((n for n in (name + "_n", name) if image(n, False)), None) if name else None
    if not found:
        return normal
    return nt.mix_color(bark.foot, nt.texture(image(found, False), bark.uv).outputs["Color"], normal)
