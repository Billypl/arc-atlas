"""How the loot model stands out of the picture (HILITE)."""
import bpy
from mathutils import Vector

from blender.colors import srgb
from blender.nodes import Nodes, Socket, material_nodes

from . import env
from .spot import Spot
from .visibility import only_for_camera

# tint: flat bright colour, glowing a little so it reads in dark rooms; rim: its own texture with a glowing fresnel edge;
# outline: an inverted-hull glowing contour, width scaled with the camera distance (HULL_W × distance); none: as it is
STYLE = env.text("HILITE", "tint")
HEX = env.text("HILITE_COLOR", "ff2bd6")
COLOR = srgb([int(HEX[i:i + 2], 16) for i in (0, 2, 4)])
STRENGTH = env.number("HILITE_EMIT", {"tint": 0.15, "rim": 2.0}.get(STYLE, 3.0))
HULL_WIDTH = env.number("HULL_W", 0.006)
HULL_OFFSET = env.number("HULL_OFF", 1.0)
HULL_FLIPPED = env.switched("HULL_FLIP", False)


def use_material(ob: bpy.types.Object, slot: bpy.types.MaterialSlot, material: bpy.types.Material) -> None:
    """In this object only, not in the others with the same mesh"""
    slot.link = "OBJECT"
    slot.material = material


def glow(nt: Nodes, factor: Socket) -> Socket:
    """Light where `factor` is 1. Only for the camera: as a light it lit the floor and walls around (and blew the model
    out to white)"""
    return nt.mix_shader(factor, nt.emission((1, 1, 1), 0.0), nt.emission(COLOR, STRENGTH))


def tint_material() -> bpy.types.Material:
    material = bpy.data.materials.new("hilite_tint")
    nt = material_nodes(material)
    paint = nt.principled(Roughness=0.45, Base_Color=COLOR).outputs[0]
    nt.add("ShaderNodeOutputMaterial", {0: nt.add_shader(paint, glow(nt, nt.camera_ray()))})
    return material


def with_rim(material: bpy.types.Material) -> bpy.types.Material:
    """A copy with fresnel × emission on top"""
    out = material.copy()
    nt = Nodes(out.node_tree)
    end = next(node for node in out.node_tree.nodes if node.type == "OUTPUT_MATERIAL")
    facing = nt.add("ShaderNodeLayerWeight", {"Blend": 0.35}).outputs["Facing"]
    edge = nt.math("MULTIPLY", nt.math("POWER", facing, 2.0), nt.camera_ray())
    surface = end.inputs["Surface"]
    nt.put(nt.add_shader(surface.links[0].from_socket, glow(nt, edge)), surface)
    return out


def hull_material() -> bpy.types.Material:
    material = bpy.data.materials.new("hilite_hull")
    nt = material_nodes(material)
    back = nt.geometry("Backfacing")
    if HULL_FLIPPED:
        back = nt.math("SUBTRACT", 1.0, back)
    nt.add("ShaderNodeOutputMaterial", {0: nt.mix_shader(back, nt.emission(COLOR, STRENGTH), nt.transparent())})
    return material


def add_hull(ob: bpy.types.Object, material: bpy.types.Material, collection: bpy.types.Collection) -> bpy.types.Object:
    hull = bpy.data.objects.new("loot_hull", ob.data)
    hull.matrix_world = ob.matrix_world
    collection.objects.link(hull)
    shell = hull.modifiers.new("hull", "SOLIDIFY")
    shell.thickness = 0.03
    shell.offset = HULL_OFFSET
    shell.use_flip_normals = True
    shell.use_rim = False
    shell.material_offset = 0
    for slot in hull.material_slots:
        use_material(hull, slot, material)
    only_for_camera(hull)
    return hull


def highlight(spot: Spot, objects: list[bpy.types.Object], collection: bpy.types.Collection) -> None:
    if STYLE == "tint":
        material = tint_material()
        for ob in objects:
            for slot in ob.material_slots:
                use_material(ob, slot, material)
    elif STYLE == "rim":
        copies: dict[str, bpy.types.Material] = {}
        for ob in objects:
            for slot in ob.material_slots:
                if slot.material:
                    name = slot.material.name
                    copies[name] = copies.get(name) or with_rim(slot.material)
                    use_material(ob, slot, copies[name])
    elif STYLE == "outline":
        material = hull_material()
        spot.loot_hulls += [add_hull(ob, material, collection) for ob in objects]


def fit_hulls(spot: Spot, camera: Vector) -> None:
    """The same width in the picture from any distance"""
    for hull in spot.loot_hulls:
        hull.modifiers["hull"].thickness = HULL_WIDTH * (camera - hull.matrix_world.translation).length
