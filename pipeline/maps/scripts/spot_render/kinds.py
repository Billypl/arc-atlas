"""What an object is, told by its name and its materials' "instance|root material" names."""
import re

import bpy
from mathutils import Vector

from . import env

# tree meshes: 'Tree' alone missed the pines (SM_South_Forest_AleppoPine_01_B, StonePine): the top view took them for a
# building over the point and cut them (118, 161); so was the winter beech (Frozen Trail 12, 963): the hill around was cut off
TREE = re.compile("Tree|Pine|Palm|Oak|Cypress|Eucalyptus|Birch|Spruce|Fir_|Willow|Bush|Shrub|Beech|Maple|Cactus|Agave", re.I)
# rocks and cliffs; tree trunks and bush stems are M_Nature too (M_Nature_01_TreeTrunk) but go with their leaves: kept with
# the land they stood as bare branches in front of the spot (106). TRUNK_ROCK=1: old
ROCK = re.compile(r"\|M_Nature" if env.switched("TRUNK_ROCK", False) else r"\|M_Nature(?!\w*TreeTrunk)")
NATURE = re.compile(r"\|M_(Nature|Vegetation)")
NOT_BUILT = re.compile(r"\|M_(Nature|Vegetation)|beam|ring|marker|loot_")
WRECK = re.compile("Wreck|Husk|DebrisPile|Vehicle|Car_|Truck|Bus_|Heli|Tank")
MARKER = re.compile("(beam|ring|marker|loot_)")
MARKER_OR_GRASS = re.compile("(beam|ring|marker|grass|src_|loot_)")
SCATTERED = ("grass", "trees", "src_")  # by instancing.py


def material_names(ob: bpy.types.Object) -> list[str]:
    return [m.name for m in ob.data.materials if m] if ob.type == "MESH" else []


def is_tree(ob: bpy.types.Object) -> bool:
    return bool(TREE.search(ob.name))


def is_rock(ob: bpy.types.Object) -> bool:
    return any(ROCK.search(name) for name in material_names(ob))


def is_nature(ob: bpy.types.Object) -> bool:
    return bool(NATURE.search(",".join(material_names(ob))))


def is_built(ob: bpy.types.Object) -> bool:
    """Not a plant, a rock, a marker or the loot"""
    return not NOT_BUILT.search(",".join(material_names(ob)) + ob.name)


def is_marker(ob: bpy.types.Object) -> bool:
    """Or the loot"""
    return bool(MARKER.match(ob.name))


def is_marker_or_grass(ob: bpy.types.Object) -> bool:
    return bool(MARKER_OR_GRASS.match(ob.name))


def is_scattered(ob: bpy.types.Object) -> bool:
    return ob.name.startswith(SCATTERED)


def corners(ob: bpy.types.Object) -> list[Vector]:
    """Of its bounds, in the world"""
    return [ob.matrix_world @ Vector(c) for c in ob.bound_box]


def bottom(ob: bpy.types.Object) -> float:
    return min(c.z for c in corners(ob))


def top(ob: bpy.types.Object) -> float:
    return max(c.z for c in corners(ob))


def width(ob: bpy.types.Object) -> float:
    """The longer horizontal side"""
    return max(ob.dimensions.x, ob.dimensions.y)
