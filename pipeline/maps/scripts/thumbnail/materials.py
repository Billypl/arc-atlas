"""Materials of the pictured objects: base colour, tint, decals, glass, glowing bulbs, foliage.

No world colour (lidar) tint, fog or cut-away: those belong to a place on the map, a thumbnail has none.
"""
import json
import os
import re

import bpy

import paths
from blender.assets import Params, Section, image
from blender.colors import srgb
from blender.decals import decal_shader
from blender.nodes import Nodes, Socket, material_nodes

from .files import read_json
from .swatches import tint

# Cables the game thickens in the shader are flat cards here (a black slab across a panel); light-only helper cards.
# Drawn transparent and left out of the framing
HIDDEN = r"SplineThicken|\|M_Light(Geo|Portal)"
FOLIAGE = "Vegetation|Foliage|Leaves|Grass|Bush|Tree"
NORMAL_MAPS = os.environ.get("NMAP") == "1"
CULL = os.environ.get("CULL", "1") == "1"

LAMPS_FILE = paths.ROOT / "public/data/emissive.json"  # scripts/emissive.py: bulbs, tubes, screens
LAMPS = read_json(LAMPS_FILE) if LAMPS_FILE.exists() else {}

materials: dict[tuple, bpy.types.Material] = {}


def glass(nt: Nodes) -> Socket:
    return nt.principled(Roughness=0.05, IOR=1.45, Base_Color=(0.72, 0.8, 0.85), Transmission_Weight=0.9).outputs[0]


def cable(nt: Nodes) -> Socket:
    return nt.principled(Roughness=0.6, Base_Color=(0.012, 0.013, 0.016)).outputs[0]


def glow(nt: Nodes, lamp: dict) -> Socket:
    """Self-lit geometry glows softly; a thumbnail has no exposure to balance a full-strength lamp against."""
    color = lamp["color"] if max(lamp["color"]) > 0.01 else [1, 1, 1]
    return nt.add("ShaderNodeEmission", {"Color": [v / max(color) for v in color], "Strength": 3.0}).outputs[0]


def special(nt: Nodes, name: str, params: Params | None) -> Socket | None:
    """Surfaces that are not a plain textured material, told by the material's name; None for the plain ones"""
    if re.search("Glass", name, re.I):
        return glass(nt)
    if re.search(HIDDEN, name):
        return nt.transparent()
    if re.search("Wires|Cables", name, re.I):
        return cable(nt)
    decal = decal_shader(nt, params) if params and re.search("Decal|Mural|Sticker", name, re.I) else None
    if decal:
        return decal
    if re.search("Decal", name, re.I):  # without parameters there is nothing to draw
        return nt.transparent()
    lamp = LAMPS.get(name.split("|")[0])
    return glow(nt, lamp) if lamp and not lamp["off"] else None


def is_foliage(section: Section) -> bool:
    texture = section.texture or ""
    return bool(re.search("_CA$", texture, re.I) and re.search(FOLIAGE, section.name, re.I) and image(texture))


def leaves(nt: Nodes, texture: str) -> Socket:
    """Foliage cards: alpha cut, as in the spot renders."""
    picture = nt.texture(image(texture), nt.image_uv())
    leaf = plain_shader(nt, picture.outputs["Color"])
    return nt.mix_shader(nt.math("GREATER_THAN", picture.outputs["Alpha"], 0.4), nt.transparent(), leaf.outputs[0])


def plain_shader(nt: Nodes, color) -> bpy.types.Node:
    return nt.principled(Roughness=0.7, Specular_IOR_Level=0.4, Base_Color=color)


def solid(nt: Nodes, section: Section, params: Params | None) -> Socket:
    picture = image(section.texture) if section.texture else None
    if picture:
        uv = nt.image_uv()
        shader = plain_shader(nt, nt.texture(picture, uv).outputs["Color"])
        if NORMAL_MAPS and section.normal and image(section.normal, False):
            bumps = nt.texture(image(section.normal, False), uv).outputs["Color"]
            nt.put(nt.add("ShaderNodeNormalMap", {"Color": bumps, "Strength": 1.0}).outputs[0], shader.inputs["Normal"])
    else:
        shader = plain_shader(nt, srgb([0x8A, 0x85, 0x80]))
    if params:
        tint(nt, shader, params)
    return shader.outputs[0]


def one_sided(nt: Nodes, surface: Socket) -> Socket:
    """Back faces let every ray through, like UE's one-sided materials: props close their walls with two coincident
    opposite-facing planes, which Cycles otherwise renders pure black (each shadows the other)."""
    if not CULL:
        return surface
    return nt.mix_shader(nt.add("ShaderNodeNewGeometry").outputs["Backfacing"], surface, nt.transparent())


def surface_of(nt: Nodes, section: Section) -> Socket:
    params = Params(section.params) if section.params else None
    found = special(nt, section.name, params)
    if found:
        return one_sided(nt, found)
    if is_foliage(section):
        return leaves(nt, section.texture)  # leaf cards are two-sided
    return one_sided(nt, solid(nt, section, params))


def material(section: Section) -> bpy.types.Material:
    params_key = json.dumps(section.params, sort_keys=True) if section.params else None
    key = (section.texture, section.name, section.normal, params_key)
    if key not in materials:
        out = materials[key] = bpy.data.materials.new(section.name or "mat")
        nt = material_nodes(out)
        nt.add("ShaderNodeOutputMaterial", {"Surface": surface_of(nt, section)}, target="ALL")
    return materials[key]


def draws_nothing(section: Section) -> bool:
    """Sections that are not part of the object's outline."""
    return bool(re.search(HIDDEN + "|Decal", section.name))
