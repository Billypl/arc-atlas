"""Top view of an indoor spot: everything higher than the cut is transparent (roofs, upper floors of big buildings whose
bounds reach below the spot)."""
import re

import bpy

from blender.nodes import Nodes, Socket

from . import env
from .kinds import ROCK
from .log import PROF, say
from .outputs import Output, outputs
from .spot import Spot, to_blender

# section colour on the inside of cut walls (strength; 0 = off, the default): tried at 1, but the game's meshes don't share
# one winding (a pipe in 113 turned grey from the front) and leaf cards turned white
SECTION = env.number("CAP", 0)
# the cut also lets light in (sun and sky reach the room like the ground around it: rooms read, one exposure fits the room
# and the ground, 113 / 102 / 112); 0 = camera only, the old look: the roof still shades the room, far darker than outside
LETS_LIGHT_IN = env.switched("CUT_LIGHT")
# no section colour on thin cards: their back side is no cut wall
THIN = re.compile("Grass|Weed|Foliage|Leaf|Leaves|Bush|Fern|Plant|Flower|Ivy|Cobweb|Cable|Wire|Decal|Nature|Vegetation|Glass"
                  "|Fence|Grate|Grating", re.I)
LAND_SWITCHES = {"land": "cut_land", "rock": "cut_rock", "veg": "cut_veg"}


def kind_of(name: str) -> str:
    """Of a material: what the cut can leave whole (land, rock, veg), thin cards, and walls"""
    if name.startswith("terrain_"):
        return "land"
    if ROCK.search(name):
        return "rock"
    if re.search(r"\|M_(Vegetation|Nature)", name):
        return "veg"
    return "thin" if THIN.search(name) else "wall"


def add_section(nt: Nodes, surface: Socket) -> Socket:
    """Below the cut, a back face seen by the camera is the inside of a cut wall or slab. Meshes come in mirrored (UE →
    Blender flips Y), so their winding is reversed: Blender's "Backfacing" is 1 on the faces the game shows. The inside of
    a cut wall is where it reads 0"""
    inside = nt.math("SUBTRACT", 1.0, nt.geometry("Backfacing"))
    seen = nt.math("MULTIPLY", nt.math("MULTIPLY", inside, nt.camera_ray()), nt.switch("cut"))
    return nt.mix_shader(seen, surface, nt.emission((0.30, 0.30, 0.31), SECTION))


def cut_shader(nt: Nodes, surface: Socket, spot: Spot, kind: str) -> Socket:
    """Switched on per shot, after the indoor test, by the numbers on the scene (shot.Cut)"""
    x, y, z = nt.xyz(nt.geometry("Position"))
    cut = nt.math("GREATER_THAN", z, spot.cut_z)
    if not LETS_LIGHT_IN:
        cut = nt.math("MULTIPLY", cut, nt.camera_ray())
    cut = nt.math("MULTIPLY", cut, nt.switch("cut"))
    # cut_r > 0: cut only within that many metres of the spot (a road or bridge over a culvert, 124: cut whole, its
    # embankment opened onto the holes in the terrain where it sits)
    radius, center = nt.switch("cut_r"), to_blender(spot.target)
    distance = nt.add("ShaderNodeVectorMath", {0: nt.combine(x, y), 1: (center.x, center.y, 0)}, operation="DISTANCE")
    within = nt.math("LESS_THAN", distance.outputs["Value"], radius)
    cut = nt.math("MULTIPLY", cut, nt.math("MAXIMUM", within, nt.math("LESS_THAN", radius, 0.001)))
    if kind in LAND_SWITCHES:  # left whole where the cut would open a hill
        cut = nt.math("MULTIPLY", cut, nt.switch(LAND_SWITCHES[kind]))
    if SECTION > 0 and kind == "wall":
        surface = add_section(nt, surface)
    return nt.mix_shader(cut, surface, nt.transparent())


def new_group(spot: Spot, kind: str) -> bpy.types.NodeTree:
    group = bpy.data.node_groups.new("cutaway_" + kind, "ShaderNodeTree")
    for direction in ("INPUT", "OUTPUT"):
        group.interface.new_socket("Surface", in_out=direction, socket_type="NodeSocketShader")
    nt = Nodes(group)
    surface = nt.add("NodeGroupInput").outputs[0]
    nt.add("NodeGroupOutput", {0: cut_shader(nt, surface, spot, kind)})
    return group


def used_materials(objects: list[bpy.types.Object]) -> set[bpy.types.Material]:
    """That the objects render with, instanced source meshes included"""
    out = set()
    for ob in objects:
        out.update(slot.material for slot in ob.material_slots if slot.material)
        for modifier in ob.modifiers:
            if modifier.type == "NODES" and modifier.node_group:
                infos = [node for node in modifier.node_group.nodes if node.type == "OBJECT_INFO"]
                sources = [node.inputs["Object"].default_value for node in infos]
                out |= used_materials([source for source in sources if source])
    return out


class Cutaway:
    """In the materials of one spot. The nodes live in shader groups built once per spot; each material gets one group node
    (building ~25 nodes in every material took ~8 ms each, 3–5 s per spot)."""

    def __init__(self):
        self.added: list[tuple[Output, Socket, bpy.types.Node]] = []  # (output, its surface, the node put between them)
        self.kinds: dict[bpy.types.Material, str] = {}  # of the materials it is in

    def insert(self, spot: Spot) -> None:
        """Before the top shot (the eye view renders without it). Only into the materials this spot uses: `outputs` also
        holds the ones kept from earlier spots of a batch, and cutting (then uncutting) all of them grew the top depsgraph
        step from 4 to 15 s and the end of a spot from 2 to 9 s by the 8th spot"""
        if self.added:
            return
        used, groups = used_materials(list(bpy.context.scene.objects)), {}
        for out in outputs:
            if out.material not in used:
                continue
            kind = self.kinds[out.material] = kind_of(out.material.name)
            if kind not in groups:
                groups[kind] = new_group(spot, kind)
            self.put_between(out, groups[kind])
        if PROF:
            say(f"cutaway: {len(self.added)} of {len(outputs)} materials")

    def put_between(self, out: Output, group: bpy.types.NodeTree) -> None:
        end = out.node.inputs["Surface"]
        surface = end.links[0].from_socket
        node = out.tree.nodes.new("ShaderNodeGroup")
        node.node_tree = group
        out.tree.links.new(surface, node.inputs[0])
        out.tree.links.new(node.outputs[0], end)
        self.added.append((out, surface, node))

    def remove(self) -> None:
        for out, surface, node in self.added:
            out.tree.links.new(surface, out.node.inputs["Surface"])
            out.tree.nodes.remove(node)
