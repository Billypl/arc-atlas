"""Is the spot in a building: a roof over it and walls around it."""
import math

import bpy
from mathutils import Vector

from blender.space import SCALE

from . import env
from .kinds import WRECK, is_built, is_scattered, material_names, width
from .log import debug, say
from .rays import UP, Hit, Rays
from .shot import Shot

SPLIT_PROPS = env.switched("CUT_PROPS", False)  # 1: the old test
# a roof alone (a wreck or a bridge overhead, an open shed) is still outdoors: this many of 8 horizontal rays 1.2 m above
# the spot must hit something (0 = roof only, the old test)
WALLS_NEEDED = env.whole("INDOOR_WALLS", 5)


def is_wreck(ob: bpy.types.Object) -> bool:
    """A wreck or vehicle over the spot is not a roof: the cut would slice it in half (spot 136). Other props stay roofs:
    under a shelf in a glass dome or a substation the cut shows the spot best (148, 114)"""
    materials = material_names(ob)
    return not SPLIT_PROPS and bool(materials and WRECK.search(ob.name)) and all("|M_Prop" in name for name in materials)


def lower_cut(shot: Shot, hit: Hit) -> None:
    """A ceiling or a long shelf lower than the cut stayed and hid the spot: cut right under it"""
    spot = shot.spot
    if shot.is_top or spot.is_dam or width(hit.object) <= 4 or "Container" in hit.object.name:
        return
    spot.cut_height = min(250.0, max(50.0, (hit.location.z / SCALE - shot.aim[2]) - 4))
    if spot.cut_height < 250:
        say(f"low roof: cut at {spot.cut_height / 100:.2f} m")


def find_roof(shot: Shot, rays: Rays) -> None:
    """Something (not a tree, not terrain) above the spot. A blade of grass over it once cut a meadow open like a room,
    with a black hole for the land above the cut (Blue Gate 289)"""
    for hit in rays.through(shot.above(50), UP, 25.0 if shot.spot.is_dam else 80.0):
        ob, wreck = hit.object, is_wreck(hit.object)
        if not wreck and not shot.is_terrain(ob) and is_built(ob) and not is_scattered(ob):
            shot.cut.on = shot.covered = True
            shot.roof = ob
            say(f"roof: {ob.name} {','.join(material_names(ob))[:80]}")
            lower_cut(shot, hit)
            return
        if wreck:
            shot.covered = True
            say(f"roof skip (prop): {ob.name} {(hit.location - shot.center).z:.1f} m above")


def count_walls(shot: Shot, rays: Rays) -> int:
    reach = env.number("WALL_REACH", 40 if shot.spot.is_dam else 80)  # m; 15 missed the walls of big halls
    start, count = shot.above(120), 0
    for k in range(8):
        angle = k / 8 * math.pi * 2
        for hit in rays.through(start, Vector((math.cos(angle), math.sin(angle), 0)), reach):
            if is_built(hit.object) and not is_scattered(hit.object):
                count += 1
                debug(f"  wall {k}: {hit.object.name} at {(hit.location - start).length:.1f} m")
                break
    return count


def look_for_building(shot: Shot, rays: Rays) -> None:
    spot = shot.spot
    find_roof(shot, rays)
    if shot.is_top and not shot.roof and spot.eye_roof:
        # the roof is one of the near meshes left out of the top view, and nothing else hangs over the spot: without the
        # cut the walls and upper floors next to it hid it (tube stations on Stella Montis)
        shot.cut.on = shot.covered = True
        shot.roof = spot.eye_roof
        say(f"roof (from the eye view): {shot.roof.name}")
    if not shot.is_top:
        spot.eye_roof = shot.roof
    if shot.cut.on and WALLS_NEEDED:
        walls = count_walls(shot, rays)
        say(f"indoor walls: {walls}/8")
        shot.cut.on = walls >= WALLS_NEEDED
