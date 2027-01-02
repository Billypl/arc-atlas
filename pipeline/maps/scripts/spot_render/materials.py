"""Materials of the meshes on a spot, told apart by "instance|root material" names; kept between the spots of a batch."""
import json
import re
from dataclasses import replace

import bpy

import paths
from blender.assets import Params, Section, image
from blender.colors import srgb
from blender.decals import decal_shader
from blender.nodes import Nodes, Socket

from . import env, world_color
from .detail import add_detail_normal, has_detail, paint_detail
from .ground_decals import SOLID, ground_decal
from .lamps import add_preset_glow, lamp_of, lamp_shader
from .outputs import finish, new_material
from .plants import add_bark_normal, is_layered_trunk, is_leaf_card, leaf_shader, trunk_color
from .swatches import tint
from .tarmac import paint_tarmac

DECALS = env.switched("DECALS")  # decal meshes from their exported parameters (0 = hidden, the old look)
NORMAL_MAPS = env.text("NMAP", "1")  # 0: off, flip: the green channel turned round
CUT_OUT = env.switched("PROPMASK")
# textures the exporter cannot tell from the material (sampled in the base material next to others)
BASE_TEXTURES = {"M_South_Swamp_WaterLilyCluster_01": "T_South_Swamp_WaterLily_01_CA"}  # were flat grey plates on the water
# Stella Montis: snow piles have no colour texture, only ColorA/ColorB (0.76); the indoor sand (MI_SanboxTerrain_01) is
# its first layer tiled UV_tiling times and tinted (GlobalColorTint). By root material: linear colour / (tiles, tint)
FLAT_COLORS = {"M_SnowPile_01": (0.76, 0.76, 0.76), "M_SnowPile_02": (0.76, 0.76, 0.78),
               "M_FZT_Snow_01": (0.76, 0.76, 0.78), "M_FZT_SnowPiles_01": (0.76, 0.76, 0.78)}
TILED = {"M_MeshTerrain": (10.0, (1.0, 0.73, 0.45))}
# linear colours of materials without any texture, from their colour parameters (floor lines, ladders, trims, pipes)
INSTANCE_COLORS = json.loads((paths.ROOT / "scripts/mat_colors.json").read_text(encoding="utf-8"))

materials: dict[tuple, bpy.types.Material] = {}


def glass(nt: Nodes) -> Socket:
    return nt.principled(Roughness=0.05, IOR=1.45, Base_Color=(0.72, 0.8, 0.85), Transmission_Weight=0.9).outputs[0]


def cable(nt: Nodes) -> Socket:
    return nt.principled(Roughness=0.6, Base_Color=(0.012, 0.013, 0.016)).outputs[0]


def water(nt: Nodes) -> Socket:
    """Water planes (M_Water_01 has no base texture): dark, glossy, light ripple bump → reflects the sky"""
    ripples = nt.noise(nt.add("ShaderNodeTexCoord").outputs["Object"], 0.6, 6.0)
    bump = nt.add("ShaderNodeBump", {"Height": ripples, "Strength": 0.08, "Distance": 0.02}).outputs[0]
    return nt.principled(Roughness=0.06, IOR=1.33, Specular_IOR_Level=0.6, Base_Color=srgb([38, 50, 42]), Normal=bump).outputs[0]


def special(nt: Nodes, section: Section, params: Params) -> Socket | None:
    """Surfaces that are not a plain textured material; None for the plain ones"""
    name = section.name
    if re.search("Glass", name, re.I):
        return glass(nt)
    if re.search("Wires|Cables|SplineThicken", name, re.I):
        return cable(nt)
    if re.search(r"\|M_(Water|Ocean)", name):
        return water(nt)
    if SOLID.search(name):
        return None
    decal = ground_decal(nt, section, params)
    if not decal and DECALS and re.search(r"Decal|Mural|Sticker|RaiderMark|\|M_Graphic_Atlas", name, re.I):
        decal = decal_shader(nt, params)
    if decal:
        return decal
    # (the dust sheet under a debris pile has its mask in the base material: opaque, it hid the floor)
    if re.search("Decal", name, re.I) or re.search(r"GroundPlane|\|M_FX_", name):
        return nt.transparent()
    lamp = lamp_of(name)
    return lamp_shader(nt, lamp, section.texture) if lamp else None


class Plain:
    """A textured material: colour, detail and normals go one by one into a principled shader."""

    def __init__(self, nt: Nodes, section: Section, params: Params, world_tint: bool):
        self.nt, self.section, self.params, self.world_tint = nt, section, params, world_tint
        self.shader = nt.principled(Roughness=0.85, Specular_IOR_Level=0.35)
        self.picture = image(section.texture) if section.texture else None

    def color(self, value) -> None:
        self.nt.put(value, self.shader.inputs["Base Color"])

    def world_tinted(self, color: Socket) -> Socket:
        return world_color.tint(self.nt, color) if self.world_tint else color

    def surface(self) -> Socket:
        nt, params = self.nt, self.params
        if self.picture and is_leaf_card(self.section):
            return leaf_shader(nt, self.shader, self.paint_picture(self.uv()))
        if self.picture:
            self.paint_textures()
        elif not (re.search(r"\|M_Tarmac", self.section.name) and paint_tarmac(nt, self.shader, params)):
            self.paint_flat()
        if self.section.name.endswith("|M_FZT_Nature_01") and self.shader.inputs["Base Color"].links:
            self.add_snow()
        tint(nt, self.shader, params)
        glowing = add_preset_glow(nt, self.shader.outputs[0], self.section, params, self.picture)
        return self.cut_out(glowing)

    def tiles(self) -> tuple[float, tuple] | None:
        """(repeats, tint) of the root materials that repeat their texture"""
        return TILED.get(self.section.name.split("|")[-1])

    def uv(self) -> Socket:
        uv = self.nt.image_uv()
        tiles = self.tiles()
        return self.nt.vector("MULTIPLY", uv, (tiles[0], tiles[0], 1.0)) if tiles else uv

    def paint_picture(self, uv: Socket) -> bpy.types.Node:
        """The colour texture; returns its node"""
        nt, name = self.nt, self.section.name
        picture = nt.texture(self.picture, uv)
        color = picture.outputs["Color"]
        if self.tiles():
            self.color(nt.vector("MULTIPLY", color, self.tiles()[1]))
        elif name.endswith("|M_MedicalFacility_Floors_01_A"):  # masks packed in the colours; the game's ray tracing colour is grey
            self.color(nt.add("ShaderNodeRGBToBW", {0: color}).outputs[0])
        else:
            self.color(self.world_tinted(color))
        return picture

    def paint_textures(self) -> None:
        nt, section, bark = self.nt, self.section, None
        uv = self.uv()
        picture = self.paint_picture(uv)
        if is_layered_trunk(section):
            color, bark = trunk_color(nt, picture, uv, self.params)
            self.color(self.world_tinted(color))
        detail = paint_detail(nt, self.shader, uv) if has_detail(section) else None
        if section.normal and image(section.normal, False) and NORMAL_MAPS != "0":
            normal = add_bark_normal(nt, nt.texture(image(section.normal, False), uv).outputs["Color"], bark, self.params)
            if NORMAL_MAPS == "flip":
                normal = nt.vector("MULTIPLY_ADD", normal, (1, -1, 1), (0, 1, 0))
            if detail:
                normal = add_detail_normal(nt, normal, detail)
            bumps = nt.add("ShaderNodeNormalMap", {"Color": normal, "Strength": 1.0}).outputs[0]
            nt.put(bumps, self.shader.inputs["Normal"])

    def paint_flat(self) -> None:
        """No texture: the colour from the instance's or the root material's parameters, else grass green or grey"""
        instance, root = self.section.name.split("|")[0], self.section.name.split("|")[-1]
        guess = [0x6D, 0x7A, 0x45] if re.search("Grass|Weeds", self.section.name, re.I) else [0x8A, 0x85, 0x80]
        self.color(INSTANCE_COLORS.get(instance) or FLAT_COLORS.get(root, srgb(guess)))
        self.shader.inputs["Roughness"].default_value = 0.9

    def add_snow(self) -> None:
        """Frozen Trail rocks: snow on the faces that look up ('1. SnowMask_Low/High'; mask from the slope, a guess)"""
        nt = self.nt
        up = nt.xyz(nt.geometry("Normal"))[2]
        uneven = nt.math("SUBTRACT", nt.noise(nt.geometry("Position"), 1.5, 4.0), 0.5)
        mask = nt.map_range(nt.math("MULTIPLY_ADD", uneven, 0.5, up), 0.62, 0.82, smooth=True)
        self.color(nt.mix_color(mask, self.shader.inputs["Base Color"].links[0].from_socket, (0.70, 0.73, 0.78)))

    def cut_out(self, surface: Socket) -> Socket:
        """M_PropPreset_Masked+N(H|O)A: chain-link, steel grates, flat scrap. The opacity mask is the alpha of the packed
        normal "NA" with its own tiling; without it the holes show the colour texture's garbage (156)"""
        nt, params = self.nt, self.params
        masked = CUT_OUT and re.search(r"\|M_PropPreset_Masked", self.section.name)
        if not masked or not params.mask("NA"):
            return surface
        tiles = params.scalars.get("NA Tile", params.scalars.get("NA Tiling Amount", 1.0))
        uv = nt.flip_v(nt.vector("MULTIPLY", nt.uv(), (tiles, tiles, 1.0)))
        holes = nt.texture(image(params.mask("NA"), False), uv).outputs["Alpha"]
        return nt.mix_shader(nt.math("GREATER_THAN", holes, params.clip), nt.transparent(), surface)


def material(section: Section, tinted: bool) -> bpy.types.Material:
    """`tinted`: ground clutter takes the ground's colour in the game, so it gets the world colour like rocks do"""
    from_ground = bool(section.lidar) or tinted
    key = (section.texture, section.name, section.normal, from_ground)
    if key not in materials:
        section = replace(section, texture=section.texture or BASE_TEXTURES.get(section.name.split("|")[-1]))
        out, nt = new_material(section.name or "mat")
        materials[key] = out
        params = Params(section.params or {})
        world_tint = from_ground or bool(re.search(r"\|M_Nature_01_(South|Props)$", section.name))
        surface = special(nt, section, params)
        finish(out, nt, surface or Plain(nt, section, params, world_tint).surface())
    return materials[key]
