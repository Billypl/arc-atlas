"""Top view of an outdoor spot: takes away what covers it (indoors the cut-away does)."""
import bpy
from mathutils import Vector

from . import env
from .kinds import WRECK, bottom, is_marker_or_grass, is_nature, is_scattered, is_tree
from .log import say
from .rays import UP, Rays
from .shot import Shot
from .top_cut import UNROOF

TREES = env.switched("TOP_TREES")
CORNER_COUNT = (7, 5)  # camera rays over the frame


def is_cover(shot: Shot, ob: bpy.types.Object, point: Vector) -> bool:
    """A roof, not the building around the point. Wrecks and vehicles stay: you see the wreck, the marker shows through"""
    if shot.is_terrain(ob) or is_marker_or_grass(ob) or is_tree(ob) or is_nature(ob) or WRECK.search(ob.name):
        return False
    return bottom(ob) > point.z + 0.5


def hide_roofs(shot: Shot, rays: Rays) -> None:
    """A shed, a canopy, a lean-to over a point: hides every object over a point instead of punching x-ray squares into it"""
    if shot.is_indoors or not UNROOF:
        return
    for point in shot.points:
        for hit in rays.through(point + Vector((0, 0, 0.5)), UP, 25.0):
            if is_cover(shot, hit.object, point):
                rays.hide(hit.object)
                shot.hidden.append(hit.object)
    if shot.hidden:
        say(f"top: unroofed {len(shot.hidden)}: {[ob.name for ob in shot.hidden][:5]}")


def is_whole_tree(ob: bpy.types.Object) -> bool:
    x, y, z = ob.dimensions
    return is_tree(ob) and not is_scattered(ob) and z > 4.0 and z > max(x, y) * 0.6


def frame_rays(camera: bpy.types.Object) -> list[Vector]:
    columns, rows = CORNER_COUNT
    top_right, bottom_right, bottom_left, top_left = (
        camera.matrix_world @ c for c in camera.data.view_frame(scene=bpy.context.scene))
    out = []
    for column in range(columns):
        for row in range(rows):
            u, v = (column + 0.5) / columns, (row + 0.5) / rows
            place = top_left.lerp(top_right, u).lerp(bottom_left.lerp(bottom_right, u), v)
            out.append((place - camera.location).normalized())
    return out


def hide_trees(shot: Shot, rays: Rays, camera: bpy.types.Object) -> None:
    """A tree crown above the spot can fill the whole frame (x-ray only clears the marker's rectangle): hides the trees that
    camera rays meet more than 2 m above the spot (TOP_TREES=0: off). Scattered instancers are left alone"""
    lowest = shot.center.z + 2.0
    for direction in frame_rays(camera):
        for hit in rays.through(camera.location, direction, 60.0, 0.02):
            if hit.location.z < lowest:
                break
            if is_whole_tree(hit.object):
                rays.hide(hit.object)
                shot.hidden.append(hit.object)
    if shot.hidden:
        bpy.context.view_layer.update()
        say(f"top: hid {len(shot.hidden)} trees above the spot: {[ob.name for ob in shot.hidden][:4]}")
