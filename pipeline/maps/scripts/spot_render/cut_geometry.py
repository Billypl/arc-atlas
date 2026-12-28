"""Top view of an indoor spot: drops the geometry above the cut for the render.

The cut-away makes everything above the cut transparent to all rays, but the geometry stays in the BVH: each camera and sun
shadow ray then walks every cut floor and roof, evaluating the shader at each layer (indoor tops took ~2× the eye render).
So objects wholly above the cut are hidden, and faces wholly above it are deleted from a copy of the mesh (faces crossing
the cut stay, the shader still cuts them). Not the same image (accepted, see docs/RENDER_SPEEDUP.md).
"""
from collections import defaultdict

import bpy
import numpy as np

from . import env
from .cutaway import LETS_LIGHT_IN, Cutaway
from .kinds import MARKER, corners
from .log import clock, say
from .meshes import Swaps, read_all, without_faces
from .placing import box_distance
from .shot import Shot
from .visibility import only_cast_shadow

WAY = env.text("CUT_GEO", "gn")  # gn: a modifier, evaluated in C, threaded | mesh: in Python (kept for comparison: ~5–9 s
# per top) | 0: shader only
# m from the spot (horizontal, to the bounds); 0 = everywhere. Cut meshes are copies: cutting all of them took the batch RSS
# from 6.6 to 9.7 GB. Farther away the shader cut stays
REACH = env.number("CUT_GEO_R", 60)
GROUP = "cut_geo"


def cut_group() -> bpy.types.NodeTree:
    """Deletes the faces whose corners all lie above a plane (dot(position, R) > D, per-modifier inputs)"""
    group = bpy.data.node_groups.get(GROUP)
    if group:
        return group
    group = bpy.data.node_groups.new(GROUP, "GeometryNodeTree")
    for name, direction, kind in (("Geometry", "INPUT", "Geometry"), ("R", "INPUT", "Vector"), ("D", "INPUT", "Float"),
                                  ("Geometry", "OUTPUT", "Geometry")):
        group.interface.new_socket(name, in_out=direction, socket_type="NodeSocket" + kind)
    add, link = group.nodes.new, group.links.new
    start, end = add("NodeGroupInput"), add("NodeGroupOutput")
    height = add("ShaderNodeVectorMath")
    height.operation = "DOT_PRODUCT"
    above = add("FunctionNodeCompare")
    above.data_type, above.operation = "FLOAT", "GREATER_THAN"
    link(add("GeometryNodeInputPosition").outputs[0], height.inputs[0])
    link(start.outputs[1], height.inputs[1])
    link(height.outputs["Value"], above.inputs[0])
    link(start.outputs[2], above.inputs[1])
    # evaluated on the points, then point → face (a face is selected only when all its points are). Without this the field
    # runs on the faces and Position is the face centre: walls crossing the cut lost their whole quad
    on_points = add("GeometryNodeFieldOnDomain")
    on_points.domain, on_points.data_type = "POINT", "BOOLEAN"
    link(above.outputs[0], on_points.inputs[0])
    delete = add("GeometryNodeDeleteGeometry")
    delete.domain = "FACE"
    link(start.outputs[0], delete.inputs["Geometry"])
    link(on_points.outputs[0], delete.inputs["Selection"])
    link(delete.outputs[0], end.inputs[0])
    group.use_fake_user = True
    return group


def faces_above(ob: bpy.types.Object, height: float) -> list[int]:
    mesh, to_z = ob.data, ob.matrix_world.row[2]
    z = read_all(mesh.vertices, "co", 3, np.float32).astype(np.float64) @ np.array(to_z.xyz) + to_z[3]
    corner = read_all(mesh.loops, "vertex_index", 1, np.int32)
    first = read_all(mesh.polygons, "loop_start", 1, np.int32)
    return np.nonzero(np.minimum.reduceat((z > height)[corner], first))[0].tolist()


class CutGeometry:
    def __init__(self, shot: Shot, cutaway: Cutaway):
        self.shot, self.cutaway = shot, cutaway
        self.swaps = Swaps()
        self.hidden: list[bpy.types.Object] = []
        self.twins: list[bpy.types.Object] = []

    def is_cut(self, ob: bpy.types.Object) -> bool:
        """An object the cut-away goes through: an own mesh whose materials all have it"""
        if ob.type != "MESH" or ob.hide_render or ob.modifiers or not ob.data or not len(ob.data.polygons):
            return False
        if MARKER.match(ob.name) or ob.name.startswith("src_") or not ob.material_slots:
            return False
        kinds = [self.cutaway.kinds.get(slot.material) if slot.material else None for slot in ob.material_slots]
        return None not in kinds and (self.shot.cut.rocks or "rock" not in kinds)

    def is_near(self, ob: bpy.types.Object) -> bool:
        flat = np.array([c.xy for c in corners(ob)], float)
        return REACH <= 0 or box_distance(flat.min(0), flat.max(0), np.array(self.shot.center.xy)) <= REACH

    def apply(self) -> None:
        height = self.shot.cut_z
        if height is None or not LETS_LIGHT_IN or self.shot.cut.radius or WAY == "0":
            return
        crossing, far = [], 0
        for ob in list(bpy.context.scene.objects):
            heights = [c.z for c in corners(ob)] if self.is_cut(ob) else [height]
            if max(heights) <= height:
                continue
            if min(heights) > height:
                ob.hide_render = True
                self.hidden.append(ob)
            elif self.is_near(ob):
                crossing.append(ob)
            else:
                far += 1
        if WAY == "mesh":
            crossing = self.cut_in_python(crossing, height)
            say(f"cut meshes: 0 objects → 0 meshes, {self.add_twins()} twins")
        else:
            made = self.cut_with_modifiers(crossing, height)
            say(f"cut meshes: {len(crossing)} objects → {made} meshes, {self.add_twins()} twins")
        say(f"cut geometry: {len(self.hidden)} objects hidden, {len(crossing)} cut ({WAY}), {far} beyond {REACH:.0f} m")
        clock.phase("cut_geo")

    def cut_in_python(self, objects: list[bpy.types.Object], height: float) -> list[bpy.types.Object]:
        """Returns the ones that lost faces"""
        out = []
        for ob in objects:
            faces = faces_above(ob, height)
            if faces:
                self.swaps.swap(ob, without_faces(ob.data, faces))
                out.append(ob)
        return out

    def cut_with_modifiers(self, objects: list[bpy.types.Object], height: float) -> int:
        """The modifiers are evaluated here once into real meshes, shared by the objects that cut one mesh at the same local
        plane. Returns how many meshes were made"""
        planes = {}
        for ob in objects:
            modifier = ob.modifiers.new(GROUP, "NODES")
            modifier.node_group = cut_group()
            sockets = {item.name: item.identifier for item in modifier.node_group.interface.items_tree if item.in_out == "INPUT"}
            to_z = ob.matrix_world.row[2]  # world z of a local point p: to_z · p + to_z[3]
            level = height - to_z[3]
            getattr(modifier.properties.inputs, sockets["R"]).value = tuple(to_z.xyz)
            getattr(modifier.properties.inputs, sockets["D"]).value = level
            planes[ob] = (ob.data, tuple(round(v, 4) for v in to_z.xyz), round(level, 3))
        if not planes:
            return 0
        graph, made = bpy.context.evaluated_depsgraph_get(), {}
        graph.update()
        for ob, plane in planes.items():
            if plane not in made:
                made[plane] = bpy.data.meshes.new_from_object(
                    ob.evaluated_get(graph), preserve_all_data_layers=True, depsgraph=graph)
            ob.modifiers.remove(ob.modifiers[GROUP])
            self.swaps.swap(ob, made[plane])
        return len(made)

    def add_twins(self) -> int:
        """Every mesh the cut touches must stay instanced in Cycles. Cycles bakes the transform into a mesh with a single
        rendered user, and then the cut box over the room in 114 (SM_Substation_01_ConcreteBase) came out black inside: the
        same object with the same mesh renders right as soon as the mesh has a second user (a Cycles quirk; not float
        precision, moving the scene to the origin did not help). So a mesh left with one rendered user (a cut copy, or an
        original whose other users were cut or hidden) gets an invisible second user"""
        touched = {ob.data for ob in self.hidden}
        for ob, original in self.swaps.originals:
            touched |= {ob.data, original}
        users = defaultdict(list)
        for ob in bpy.context.scene.objects:
            if ob.type == "MESH" and ob.data in touched and not ob.hide_render:
                users[ob.data].append(ob)
        for mesh, (first, *others) in users.items():
            if not others:
                self.twins.append(self.invisible_twin(mesh, first))
        return len(self.twins)

    def invisible_twin(self, mesh: bpy.types.Mesh, ob: bpy.types.Object) -> bpy.types.Object:
        twin = bpy.data.objects.new("cut_twin", mesh)
        twin.matrix_world = ob.matrix_world
        only_cast_shadow(twin)
        twin.visible_shadow = False
        bpy.context.scene.collection.objects.link(twin)
        return twin

    def undo(self) -> None:
        for twin in self.twins:
            bpy.data.objects.remove(twin)
        for ob in self.hidden:
            ob.hide_render = False
        self.swaps.undo()
