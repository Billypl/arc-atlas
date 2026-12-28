"""See-through occluders: objects between the camera and a marker get copies of their materials, partly transparent for
camera rays inside the marker's rectangle on the screen.

Only copies, only of what occludes: in every material it made every shot ~3× slower.
"""
import math
from dataclasses import dataclass

import bpy
from bpy_extras.object_utils import world_to_camera_view
from mathutils import Vector

from blender.nodes import Nodes, Socket

from . import env
from .kinds import is_marker, material_names
from .log import DEBUG, clock, debug, say
from .rays import Rays
from .shot import Shot
from .spot import to_blender

STRENGTH = env.number("XRAY", 0.5)  # how transparent occluders get (0 = off; 0.75 read as the marker standing on the stairs
# in front of it, WeaponsRack)
NEAR = env.number("XRAY_NEAR", 0.9)  # m around a marker's axis where hits don't count as occluders (0 = old)
IN_TOP_VIEW = env.switched("XRAY_TOP", False)  # unroofing and the cut show the points; x-ray only darkened the props next to
# them (the transformer tops of 152)
ONLY_TARGET = env.switched("XRAY_TARGET", False)  # the old single rectangle around the target
MOST_MARKERS = 6
SOFT_EDGE = 0.06  # of the screen
RING = [(math.cos(i / 12 * math.pi * 2) * 0.8, math.sin(i / 12 * math.pi * 2) * 0.8, z) for i in range(12) for z in (0.05, 0.2)]
AXIS = [(0, 0, z) for z in (0.1, 0.5, 1.0, 1.6)]


@dataclass
class Mark:
    """A marker in the frame: its foot, and its rectangle on the screen."""
    foot: Vector
    left: float
    right: float
    bottom: float
    top: float
    depth: float  # m from the camera

    def ring(self) -> list[Vector]:
        return [self.foot + Vector(p) for p in RING]

    def axis(self) -> list[Vector]:
        return [self.foot + Vector(p) for p in AXIS]


def mark_at(camera: bpy.types.Object, foot: Vector) -> Mark | None:
    """None outside the frame"""
    seen = [world_to_camera_view(bpy.context.scene, camera, foot + Vector(p)) for p in RING + AXIS]
    xs, ys, depths = zip(*seen)
    if min(depths) <= 0 or max(xs) < 0 or min(xs) > 1 or max(ys) < 0 or min(ys) > 1:
        return None
    return Mark(foot, min(xs) - 0.01, max(xs) + 0.01, min(ys) - 0.01, max(ys) + 0.01, min(depths) - 0.3)


def marks_in_view(shot: Shot, camera: bpy.types.Object) -> list[Mark]:
    """Every marker in view, nearest first, not only the spot's target (with several points the target is their centre, where
    no marker stands)"""
    found = [mark_at(camera, foot) for foot in feet(shot, camera.location)]
    return [mark for mark in found if mark][:MOST_MARKERS]


def feet(shot: Shot, eye: Vector) -> list[Vector]:
    if ONLY_TARGET:
        return [to_blender(shot.spot.target)]
    return sorted(shot.all_points, key=lambda p: (p - eye).length)


class Occluders:
    """What stands between the camera and the markers."""

    def __init__(self, shot: Shot, rays: Rays, eye: Vector, marks: list[Mark], near: float):
        self.shot, self.rays, self.eye, self.near = shot, rays, eye, near
        self.feet = feet(shot, eye)
        self.objects: set[bpy.types.Object] = set()
        self.any_clear = False  # some marker's axis is seen from the camera
        land: set[bpy.types.Object] = set()
        behind_land, main = 0, min(marks, key=lambda mark: (mark.axis()[0] - shot.center).length)
        for mark in marks:
            for point in mark.ring():
                land |= self.look_at(point)[0]
            for point in mark.axis():
                terrain, clear = self.look_at(point)
                land |= terrain
                behind_land += bool(terrain) and mark is main
                self.any_clear |= clear
        # terrain gets see-through only when it hides the main marker's whole axis: through a dune or a snowdrift one sees the
        # dark underground, a dark square on the sand (Buried City 734)
        if behind_land >= len(AXIS):
            self.objects |= land
        elif land:
            say(f"x-ray: terrain left whole ({behind_land}/4 of the main marker behind it)")

    def look_at(self, point: Vector) -> tuple[set[bpy.types.Object], bool]:
        """Collects the occluders in front of a marker's point. Returns (the terrain in front of it, is nothing there)"""
        shot, path, clear = self.shot, point - self.eye, True
        foot = min(self.feet, key=lambda f: (f - point).to_2d().length)
        for hit in self.rays.through(self.eye, path.normalized(), path.length - 0.03, 0.02):
            place = hit.location
            if is_marker(hit.object) or (shot.cut_z is not None and place.z > shot.cut_z):
                continue
            clear = False
            if self.near == NEAR and hit.left < 0.25:
                continue
            if self.near > 0 and (place - foot).to_2d().length < self.near and place.z < foot.z + 2.0:
                continue  # the floor, wall or shelf the marker stands on or leans on (130, 152)
            if shot.is_terrain(hit.object):
                return {hit.object}, clear
            self.objects.add(hit.object)
        return set(), clear


def find_occluders(shot: Shot, rays: Rays, eye: Vector, marks: list[Mark]) -> set[bpy.types.Object]:
    """A marker wholly behind the wall it leans on (Stella 6): nothing counted as an occluder and no marker showed; then the
    hits near the marker count too"""
    for near in (NEAR, 0.05):
        found = Occluders(shot, rays, eye, marks, near)
        if found.objects or found.any_clear:
            break
    return found.objects


def in_mark(nt: Nodes, mark: Mark) -> Socket:
    """1 for surfaces the camera sees in front of the marker: inside its rectangle, nearer than it, above its floor"""
    coordinates = nt.add("ShaderNodeTexCoord")
    x, y, _ = nt.xyz(coordinates.outputs["Window"])
    depth = nt.math("MULTIPLY", nt.xyz(coordinates.outputs["Camera"])[2], -1.0)
    height, floor = nt.xyz(nt.geometry("Position"))[2], mark.foot.z + 0.02
    parts = (
        nt.map_range(x, mark.left - SOFT_EDGE, mark.left, smooth=True),
        nt.map_range(x, mark.right, mark.right + SOFT_EDGE, 1, 0, smooth=True),
        nt.map_range(y, mark.bottom - SOFT_EDGE, mark.bottom, smooth=True),
        nt.map_range(y, mark.top, mark.top + SOFT_EDGE, 1, 0, smooth=True),
        nt.map_range(depth, mark.depth - 0.4, mark.depth, 1, 0, smooth=True),
        nt.map_range(height, floor, floor + 0.05, smooth=True))
    out = parts[0]
    for part in parts[1:]:
        out = nt.math("MULTIPLY", out, part)
    return out


def see_through(material: bpy.types.Material, marks: list[Mark]) -> bpy.types.Material:
    """A copy; a pixel takes the strongest of the rectangles"""
    out = material.copy()
    nt = Nodes(out.node_tree)
    end = next(node for node in out.node_tree.nodes if node.type == "OUTPUT_MATERIAL").inputs["Surface"]
    amount = None
    for mark in marks:
        inside = in_mark(nt, mark)
        amount = inside if amount is None else nt.math("MAXIMUM", amount, inside)
    amount = nt.math("MULTIPLY", nt.math("MULTIPLY", amount, nt.camera_ray()), STRENGTH)
    nt.put(nt.mix_shader(amount, end.links[0].from_socket, nt.transparent()), end)
    return out


class XRay:
    """In the materials of one shot."""

    def __init__(self):
        self.objects: list[bpy.types.Object] = []
        self.copies: dict[str, bpy.types.Material] = {}

    def apply(self, shot: Shot, rays: Rays, camera: bpy.types.Object, is_hidden: bool) -> None:
        """`is_hidden`: the top view found no camera that sees the points"""
        marks = marks_in_view(shot, camera)
        clock.phase("xray_trees")
        if STRENGTH <= 0 or not marks or (shot.is_top and not IN_TOP_VIEW and not is_hidden):
            return
        # by name: the copies' order (their .001 names) changes Cycles' noise pattern; a set's order does not hold
        self.objects = sorted(find_occluders(shot, rays, camera.location, marks), key=lambda ob: ob.name)
        clock.phase("xray_rays")
        for ob in self.objects:
            for slot in ob.material_slots:
                if slot.material:
                    name = slot.material.name
                    if name not in self.copies:
                        self.copies[name] = see_through(slot.material, marks)
                    slot.link = "OBJECT"
                    slot.material = self.copies[name]
        say(f"x-ray: {len(self.objects)} occluders, {len(self.copies)} materials")
        for ob in self.objects if DEBUG else []:
            debug(f"  occ {ob.name} solid={shot.is_solid(ob)} mats={[name[:40] for name in material_names(ob)][:3]}")

    def remove(self) -> None:
        for ob in self.objects:
            for slot in ob.material_slots:
                if slot.link == "OBJECT":
                    slot.material = None
                    slot.link = "DATA"
        for material in self.copies.values():
            bpy.data.materials.remove(material)
