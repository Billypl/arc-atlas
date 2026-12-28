"""Roads: M_Tarmac_* without a base texture in the mesh (MI_Tarmac_01_D: they came out flat grey, 124/125).

The textures are world-aligned, tiled every 'Tiling 1|2' cm (or 1/WorldTileU), two sets blended by '4. Mask' tiled every
'Mask Tiling' cm, × '1. Tint'. Projected from above (roads are near level).
"""
import bpy

from blender.assets import Params, image
from blender.nodes import Nodes, Socket

from . import env

NORMAL = env.number("TARMAC_NORMAL", 1.0)
OCCLUSION = env.number("TARMAC_AO", 3.0)  # exponent on the crack occlusion (above 1 = stronger than the game data, for
# legibility from 25 m)
DEPTH = env.number("TARMAC_DEPTH", 0.7)  # how much the deepest cracks lose on top


def exported(params: Params, *names: str) -> str | None:
    """The first of the parameters whose colour texture is exported."""
    return next((params.textures[n] for n in names if params.textures.get(n) and image(params.textures[n])), None)


class Tarmac:
    def __init__(self, nt: Nodes, params: Params, first: str):
        self.nt, self.params = nt, params
        self.position = nt.geometry("Position")
        self.first = first
        self.second = exported(params, "0. CR 2", "Color World Space 2", "CR_Blend")
        self.mask = exported(params, "4. Mask")
        per_cm = params.scalars.get("WorldTileU")
        self.tiling = params.scalars.get("Tiling 1") or (1 / per_cm if per_cm else 300.0)
        self.second_tiling = params.scalars.get("Tiling 2") or self.tiling * 1.17

    def sample(self, texture: bpy.types.Image, centimetres: float) -> bpy.types.Node:
        """The texture seen from above, repeated every so many cm"""
        return self.nt.texture(texture, self.nt.scale(self.position, 100.0 / centimetres))

    def blend(self) -> Socket | float:
        """How much of the second set shows"""
        nt, scalars = self.nt, self.params.scalars
        if not self.mask:
            return 0.5
        red = nt.channel(self.sample(image(self.mask, False), scalars.get("Mask Tiling", 2048.0)).outputs["Color"], 0)
        return nt.map_range(red, scalars.get("4. Breakup Low", 0.05), scalars.get("4. Breakup High", 0.1), smooth=True)

    def color(self, blend: Socket | float | None) -> Socket:
        nt = self.nt
        out = self.sample(image(self.first), self.tiling).outputs["Color"]
        if self.second:
            out = nt.mix_color(blend, out, self.sample(image(self.second), self.second_tiling).outputs["Color"])
        tint = self.params.vectors.get("1. Tint")
        return nt.mix_color(1.0, out, tuple(tint[:3]), "MULTIPLY") if tint else out

    def relief(self, blend: Socket | float | None) -> tuple[Socket, Socket] | None:
        """(normal and occlusion, height) from the NOH textures: normal XY, occlusion (B), height (A)"""
        nt, first, second = self.nt, self.params.mask("0. NOH 1"), self.params.mask("0. NOH 2")
        if not first:
            return None
        sampled = self.sample(image(first, False), self.tiling)
        normal, height = sampled.outputs["Color"], sampled.outputs["Alpha"]
        if self.second and second:
            other = self.sample(image(second, False), self.second_tiling)
            normal = nt.mix_color(blend, normal, other.outputs["Color"])
            height = nt.mix_color(blend, height, other.outputs["Alpha"])
        return normal, height

    def cracks(self, normal: Socket, height: Socket) -> Socket:
        """Brightness: the colour sets are almost plain grey, the cracks are in the normal maps. The pattern is strongest
        in B and A; the normals alone leave a shaded road plain (124/125), so occlusion darkens the colour, and so do the
        deepest cracks"""
        nt = self.nt
        occlusion = nt.math("POWER", nt.channel(normal, 2), OCCLUSION)
        return nt.math("MULTIPLY", occlusion, nt.map_range(height, 0.25, 0.6, 1 - DEPTH, 1.0))

    def bend(self, normal: Socket) -> Socket:
        """Projected from above like the colour: texture X = world X, DirectX green (down) = world -Y after the flip"""
        nt = self.nt
        offset = nt.vector("MULTIPLY_ADD", normal, (2 * NORMAL, -2 * NORMAL, 0), (-NORMAL, NORMAL, 0))
        return nt.vector("NORMALIZE", nt.vector("ADD", nt.geometry("Normal"), offset))


def paint_tarmac(nt: Nodes, shader: bpy.types.Node, params: Params) -> bool:
    """False without a colour texture"""
    first = exported(params, "0. CR 1", "Color World Space", "CR", "Texture")
    if not first:
        return False
    road = Tarmac(nt, params, first)
    blend = road.blend() if road.second else None
    color = road.color(blend)
    shader.inputs["Roughness"].default_value = 0.8
    relief = road.relief(blend)
    if relief:
        color = nt.scale(color, road.cracks(*relief))
        nt.put(road.bend(relief[0]), shader.inputs["Normal"])
    nt.put(color, shader.inputs["Base Color"])
    return True
