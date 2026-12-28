"""Beam and ring on every point the spawner can use."""
import math
import re

import bmesh
import bpy
from mathutils import Vector

from blender.colors import srgb
from blender.nodes import material_nodes

from . import env
from .log import say
from .rays import UP, Rays
from .spot import Spot, to_blender
from .visibility import only_for_camera

STYLE = env.text("MARKERS", "beam")  # full | ring | beam | off (where a loot model stands on the point)
TALL = env.switched("BEAM_TALL")
COLOR = srgb([0xFF, 0xC8, 0x3D])
BEAM_HEIGHT = 4.5  # m


def ring_material() -> bpy.types.Material:
    material = bpy.data.materials.new("marker")
    nt = material_nodes(material)
    nt.add("ShaderNodeOutputMaterial", {0: nt.emission(COLOR, 1.6)})
    return material


def beam_material() -> bpy.types.Material:
    material = bpy.data.materials.new("beam")
    nt = material_nodes(material)
    nt.add("ShaderNodeOutputMaterial", {0: nt.mix_shader(0.55, nt.transparent(), nt.emission(COLOR, 1.2))})
    return material


def mesh_from(shape: bmesh.types.BMesh, name: str, material: bpy.types.Material) -> bpy.types.Mesh:
    mesh = bpy.data.meshes.new(name)
    shape.to_mesh(mesh)
    shape.free()
    mesh.materials.append(material)
    return mesh


def beam_mesh(material: bpy.types.Material) -> bpy.types.Mesh:
    shape = bmesh.new()
    bmesh.ops.create_cone(shape, cap_ends=False, segments=16, radius1=0.12, radius2=0.12, depth=BEAM_HEIGHT)
    return mesh_from(shape, "beam", material)


def ring_mesh(radius: float, material: bpy.types.Material) -> bpy.types.Mesh:
    segments, sides, tube = 48, 8, 0.07
    shape = bmesh.new()

    def circle(turn: float) -> list[bmesh.types.BMVert]:
        out = []
        for side in range(sides):
            angle = side / sides * 2 * math.pi
            away = radius + tube * math.cos(angle)
            out.append(shape.verts.new((math.cos(turn) * away, math.sin(turn) * away, tube * math.sin(angle))))
        return out

    circles = [circle(i / segments * 2 * math.pi) for i in range(segments)]
    for this, following in zip(circles, circles[1:] + circles[:1]):
        for side in range(sides):
            other = (side + 1) % sides
            shape.faces.new((this[side], following[side], following[other], this[other]))
    return mesh_from(shape, "ring", material)


def add_marker(mesh: bpy.types.Mesh, location: Vector) -> bpy.types.Object:
    ob = bpy.data.objects.new(mesh.name.split(".")[0], mesh)
    ob.location = location
    only_for_camera(ob)
    bpy.context.scene.collection.objects.link(ob)
    return ob


def boxes_at(spot: Spot, point: Vector) -> list[tuple]:
    """The loot model standing on the point"""
    margin = 0.3
    return [box for box in spot.loot_boxes
            if box[0] - margin < point.x < box[1] + margin and box[2] - margin < point.y < box[3] + margin]


def add_markers(spot: Spot) -> None:
    """With the loot model on a point the beam starts above it and the ring goes around it, not through it"""
    ring_look, beam_look = ring_material(), beam_material()
    for listed in spot.points:
        point = to_blender(listed)
        boxes = boxes_at(spot, point)
        if not boxes or STYLE not in ("ring", "off"):
            lift = max([0.0] + [box[4] - point.z + 0.25 for box in boxes])
            foot = point + Vector((0, 0, lift))
            beam = add_marker(beam_mesh(beam_look), point + Vector((0, 0, BEAM_HEIGHT / 2 + lift)))
            beam["foot"] = tuple(foot)
            spot.beams.append(beam)
        if not boxes or STYLE not in ("beam", "off"):
            reach = max([0] + [abs(edge) for x0, x1, y0, y1, _ in boxes
                               for edge in (x0 - point.x, x1 - point.x, y0 - point.y, y1 - point.y)])
            radius = max(0.7, min(reach + 0.2, 2.0))
            add_marker(ring_mesh(radius, ring_look), point + Vector((0, 0, 0.08)))


def reach_out_of_wrecks(spot: Spot, rays: Rays) -> None:
    """A point inside a wreck (BP_Husk_BaronHead): the beam reaches out of it, or no view shows where the point is"""
    for beam in spot.beams if TALL else []:
        foot, top = Vector(beam["foot"]), 0.0
        for hit in rays.through(foot, UP, 12.0):
            name = hit.object.name
            if re.search("Wreck|Husk|Heli", name) and not name.startswith("loot_"):
                top = hit.location.z - foot.z
        if top > 3.0:
            height = top + 2.5
            say(f"FIX beam: {height:.1f} m, out of the wreck")
            beam.scale.z = height / BEAM_HEIGHT
            beam.location.z = foot.z + height / 2
