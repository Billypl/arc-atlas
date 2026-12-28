"""What the top view of an indoor spot cuts: the building, and the land only where it has to go.

With the land cut too, every hillside more than 2.5 m above the spot was sliced off and showed the void under the map
(124, 125, GameModeLocationMarker_200).
"""
import math
import re
from collections.abc import Callable

import bpy
import numpy as np
from mathutils import Vector

from . import env
from .kinds import bottom, is_marker_or_grass, is_rock, is_tree, material_names, top, width
from .log import clock, say
from .meshes import Swaps, read_all, without_faces
from .rays import DOWN, UP, Rays
from .shot import Shot

KEEP_LAND = env.switched("LAND_KEEP")
CLEAR_ROOFED = env.switched("LAND_ROOFED")
UNROOF = env.switched("TOP_UNROOF")
# roads and bridges over a point (a culvert, 124) are cut only around it: cut whole, the embankment they form opens onto the
# holes the terrain has under them (the game fills those with the road mesh)
ROADS = env.text("CUT_R_RE", "Highway|Bridge|Road|Overpass|Culvert")
ROAD_RADIUS = env.number("CUT_R", 10)
RADIUS = env.number("CUT_R_ALL", 0)  # experiment: every indoor cut local


def is_enclosing(shot: Shot, ob: bpy.types.Object, floor: float) -> bool:
    """A building that starts at the floor"""
    outdoor = shot.is_terrain(ob) or is_marker_or_grass(ob) or is_tree(ob)
    if outdoor or re.search("trees_|Wreck|Vehicle|Car_|Truck|Bus_|Heli", ob.name):
        return False
    return bottom(ob) < floor + 0.5 and width(ob) > 4.0


def look_inside_buildings(shot: Shot, rays: Rays) -> None:
    """A point inside a building that is one mesh (walls and roof together, the round tank of 143): hiding it would take the
    whole building away, so the top view cuts it like an indoor spot"""
    if shot.is_indoors or not UNROOF:
        return
    for point in shot.points:
        for hit in rays.through(point + Vector((0, 0, 0.5)), UP, 25.0):
            if is_enclosing(shot, hit.object, point.z):
                say(f"top: point inside {hit.object.name}: cut")
                shot.cut.on, shot.roof = True, hit.object
                return


def is_under(rays: Rays, point: Vector, test: Callable[[bpy.types.Object], bool]) -> bool:
    return any(test(hit.object) for hit in rays.through(point + Vector((0, 0, 0.5)), UP, 25.0))


def is_trunk(ob: bpy.types.Object) -> bool:
    return any("TreeTrunk" in name for name in material_names(ob))


def report_cut_trees(shot: Shot, rays: Rays) -> None:
    """For the search of spots a change of the rule touches"""
    cut = [ob for ob in shot.spot.solids if is_tree(ob) and top(ob) > shot.cut_z
           and (ob.matrix_world.translation - shot.center).to_2d().length < 40]
    kept_now = any(is_under(rays, p, is_trunk) for p in shot.points)
    say(f"top: {len(cut)} trees cut with their trunks{', land newly kept' if kept_now else ''}")


def keep_or_cut_land(shot: Shot, rays: Rays) -> None:
    """The land is cut where it covers a point or stands above the cut on most sides (a room sunk in the ground, 146). A
    rock over a point is cut, and the terrain has holes under rocks: cut both (96)"""
    around = [shot.look_at + Vector((math.cos(k * math.pi / 4) * d, math.sin(k * math.pi / 4) * d, 1.4))
              for k in range(8) for d in (8, 14)]
    high = sum(is_under(rays, p, shot.is_terrain) for p in around)
    over_point = high >= 7 or any(is_under(rays, p, lambda ob: shot.is_terrain(ob) or is_rock(ob)) for p in shot.points)
    shot.cut.land = shot.cut.rocks = over_point
    say(f"top: land above the cut on {high}/16: {'cut' if over_point else 'kept'}")
    if not over_point:
        report_cut_trees(shot, rays)


class RoofedLand:
    """The terrain runs on inside the neighbouring buildings, under their roofs; with those cut away it hung over the halls
    as torn strips (BP_SocketContainer_…_1197214704). Its faces above the cut that have a building both over and under them
    go (a floor below: no hole opens)."""

    def __init__(self, shot: Shot, rays: Rays):
        self.shot, self.rays = shot, rays
        self.known: dict[tuple[int, int], bool] = {}  # by whole metres

    def meets_building(self, start: Vector, direction: Vector) -> bool:
        shot = self.shot
        for hit in self.rays.through(start + direction * 0.1, direction, 40.0):
            ob = hit.object
            building = shot.is_solid(ob) and not shot.is_terrain(ob) and not is_rock(ob) and not is_tree(ob)
            if building and width(ob) > 4.0:
                return True
        return False

    def is_roofed(self, place: Vector) -> bool:
        key = (round(place.x), round(place.y))
        if key not in self.known:
            self.known[key] = self.meets_building(place, UP) and self.meets_building(place, DOWN)
        return self.known[key]

    def remove(self, swaps: Swaps) -> None:
        shot, center = self.shot, self.shot.center
        for ob in shot.spot.terrain:
            matrix = ob.matrix_world
            local = read_all(ob.data.polygons, "center", 3, np.float32).astype(np.float64)
            places = local @ np.array(matrix.to_3x3()).T + np.array(matrix.translation)
            near = np.hypot(places[:, 0] - center.x, places[:, 1] - center.y) < 50
            above = np.nonzero((places[:, 2] > shot.cut_z) & near)[0]
            roofed = [i for i in above.tolist() if self.is_roofed(Vector(places[i]))]
            if roofed:
                swaps.swap(ob, without_faces(ob.data, roofed))
                say(f"FIX top: {len(roofed)} of {len(above)} land faces above the cut are inside buildings")


def limit_radius(shot: Shot) -> None:
    if RADIUS > 0:
        shot.cut.radius = RADIUS
    elif shot.roof and re.search(ROADS, shot.roof.name):
        spread = max((p - shot.center).to_2d().length for p in shot.points)
        shot.cut.radius = max(ROAD_RADIUS, spread + 6.0)
        shot.cut.plants = shot.cut.land
        land = "cut" if shot.cut.land else "kept"
        say(f"top: cut within {shot.cut.radius:.0f} m ({shot.roof.name}), land {land}")


def plan_cut(shot: Shot, rays: Rays, swaps: Swaps) -> None:
    """For the top view, before its camera is chosen"""
    look_inside_buildings(shot, rays)
    if not shot.is_indoors:
        return
    if KEEP_LAND:
        keep_or_cut_land(shot, rays)
    if CLEAR_ROOFED and not shot.cut.land:
        RoofedLand(shot, rays).remove(swaps)
        if swaps.originals:
            rays.rebuild()
        clock.phase("land_roofed")
    limit_radius(shot)
