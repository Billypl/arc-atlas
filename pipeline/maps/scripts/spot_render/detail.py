"""M_Nature_01 "-Detail Mapping": packed close-up detail (RG normal, B albedo, A roughness) tiled over UV0.

The cooked instance only sets the tiling, the texture is the parent's default.
"""
import re

import bpy

from blender.assets import Section, image
from blender.nodes import Nodes, Socket

from . import env

ON = env.switched("DETAIL")
TEXTURE = "T_South_Base_Detail_CloseUp_01"
TILES = env.number("DETAIL_TILE", 15)
ALBEDO = env.number("DETAIL_ALBEDO", 0.35)  # 0 = none, 0.5 = full ×2 overlay
NORMAL = env.number("DETAIL_NORMAL", 0.6)
# second, coarser detail layer: slice 1 of the TA_South_Base_Detail_01 texture array (exporter texarray; slice 0 is the
# close-up texture above). DETAIL2=0 turns it off
COARSE_TEXTURE = "TA_South_Base_Detail_01_1"
COARSE = env.number("DETAIL2", 1.0)  # strength relative to the close-up layer
COARSE_TILES = env.number("DETAIL2_TILE", 4)


def has_detail(section: Section) -> bool:
    return ON and bool(re.search(r"\|M_Nature_01(_South|_Forest|_Props)?$", section.name)) and bool(image(TEXTURE, False))


def overlay(nt: Nodes, color: Socket, detail: Socket, strength: float, mean: float) -> Socket:
    """The detail's albedo (blue) laid over the colour around the texture's mean"""
    factor = nt.math("MULTIPLY_ADD", nt.channel(detail, 2), 2.0 * strength / mean, 1 - 2.0 * strength)
    return nt.scale(color, factor)


def paint_detail(nt: Nodes, shader: bpy.types.Node, uv: Socket) -> Socket:
    """Puts the detail into the base colour; returns its normals"""
    target = shader.inputs["Base Color"]
    close = nt.texture(image(TEXTURE, False), nt.scale(uv, TILES)).outputs["Color"]
    color = overlay(nt, target.links[0].from_socket, close, ALBEDO, 0.48)
    normals = close
    if COARSE > 0 and image(COARSE_TEXTURE, False):
        coarse = nt.texture(image(COARSE_TEXTURE, False), nt.scale(uv, COARSE_TILES)).outputs["Color"]
        color = overlay(nt, color, coarse, ALBEDO * COARSE, 0.44)
        # the two layers' XY around 0.5 averaged by weight
        normals = nt.vector("ADD", nt.scale(close, 1 / (1 + COARSE)), nt.scale(coarse, COARSE / (1 + COARSE)))
    nt.put(color, target)
    return normals


def add_detail_normal(nt: Nodes, normal: Socket, detail: Socket) -> Socket:
    """Whiteout-style blend: add the detail's XY (G flipped: DirectX → OpenGL)"""
    return nt.vector("ADD", normal, nt.vector("MULTIPLY_ADD", detail, (2 * NORMAL, -2 * NORMAL, 0), (-NORMAL, NORMAL, 0)))
