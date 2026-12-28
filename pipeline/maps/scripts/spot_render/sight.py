"""What a camera at a given place would see."""
import math
from collections.abc import Callable

import bpy
from mathutils import Vector

from . import env
from .kinds import is_marker_or_grass, is_rock, is_tree, material_names
from .log import debug
from .rays import Hit, Rays
from .shot import Shot

ASPECT = 16 / 9
HIDDEN_VALUE = env.number("VIS_IN", 0.5)  # a point in the frame but hidden counts this much (x-ray shows it; 0.25 left 126
# with one of its two points)
FRAME_MATTERS = env.switched("VIS_FRAME")  # 0: the old test
STRICT = env.switched("BLOCK_STRICT")
CROWN_REACH = env.number("TOP_CROWN", 6.0)  # m; 0: old


def view_rays(look: Vector, field_of_view: float) -> list[Vector]:
    """3×3 directions spread over the frame"""
    turn, half = look.to_track_quat("-Z", "Y"), math.tan(field_of_view / 2) * 0.8
    return [(turn @ Vector((x * half * ASPECT, y * half, -1))).normalized() for y in (-1, 0, 1) for x in (-1, 0, 1)]


class Sight:
    def __init__(self, shot: Shot, rays: Rays):
        self.shot, self.rays = shot, rays
        # up to 4 points, spread over the list
        points = shot.points
        self.points = points if len(points) <= 4 else [points[round(i * (len(points) - 1) / 3)] for i in range(4)]

    def blocked(self, eye: Vector, at: Vector, foot: Vector, near: float = 0.9) -> bpy.types.Object | None:
        """What a ray from the eye meets clearly in front of `at` on the marker standing at `foot`. Hits within `near` m of
        the marker's axis are the floor or shelf it stands on: no occluders. But only that, or what the point itself
        touches: a wall between the camera and a marker standing next to it hides the marker (126: seen from the corridor
        through the wall)"""
        path = at - eye
        for hit in self.rays.through(eye, path.normalized(), path.length - 0.05, 0.02):
            place = hit.location
            if is_marker_or_grass(hit.object) or self.shot.is_cut_away(hit.object, place.z):
                continue
            on_axis = (place - foot).to_2d().length < near and place.z < foot.z + 2.0
            if on_axis and (not STRICT or place.z < foot.z + 0.3 or (at - place).length < 0.4):
                continue
            return hit.object
        return None

    def in_frame(self, eye: Vector, point: Vector) -> bool:
        """Of a camera at `eye` aimed at the spot (8 % margin)"""
        x, y, z = (self.shot.look_at - eye).to_track_quat("-Z", "Y").inverted() @ (point - eye)
        half = math.tan(self.shot.field_of_view / 2) * 0.92
        return z <= -0.1 and abs(y / -z) < half and abs(x / -z) < half * ASPECT

    def marker(self, eye: Vector, foot: Vector, heights: tuple[float, float]) -> list[bpy.types.Object | None]:
        """What hides the marker at these heights"""
        return [self.blocked(eye, foot + Vector((0, 0, z)), foot) for z in heights]

    def points_seen(self, eye: Vector) -> float:
        """Share of the points seen: a point out of the frame counts 0 (x-ray cannot bring it back, 126); in the frame
        HIDDEN_VALUE, plus the rest × its marker's foot and middle clear from the eye"""
        total, notes, heights = 0.0, [], (0.2, 1.0)
        for foot in self.points:
            if FRAME_MATTERS and not all(self.in_frame(eye, foot + Vector((0, 0, z))) for z in heights):
                notes.append("out")
                continue
            blockers = self.marker(eye, foot, heights)
            clear = blockers.count(None) / 2
            total += HIDDEN_VALUE + (1 - HIDDEN_VALUE) * clear if FRAME_MATTERS else clear
            notes.append("/".join(ob.name[:18] if ob else "ok" for ob in blockers))
        if FRAME_MATTERS:
            debug("    points: " + ", ".join(notes))
        return total / len(self.points)

    def beam_shows(self, eye: Vector) -> bool:
        """A point whose beam is seen above what hides its foot"""
        return any(self.in_frame(eye, foot + Vector((0, 0, z))) and not self.marker(eye, foot, (z,))[0]
                   for foot in self.points for z in (2.5, 4.0))

    def share(self, eye: Vector, look: Vector, reach: float, test: Callable[[Hit], bool | None]) -> float:
        """Of the view rays that meet what the test looks for: True found, False end of the ray, None go on"""
        found = 0
        for direction in view_rays(look, self.shot.field_of_view):
            answers = (test(hit) for hit in self.rays.through(eye, direction, reach, 0.02))
            found += next((answer for answer in answers if answer is not None), False)
        return found / 9

    def crowded(self, eye: Vector, look: Vector, reach: float) -> float:
        """Share of the frame filled by something closer than `reach` m, a wall or a trunk"""
        def fills(hit: Hit) -> bool | None:
            ob = hit.object
            if ob.name.startswith(("grass", "src_")) or (is_marker_or_grass(ob) and not ob.name.startswith("loot_")):
                return None
            return (hit.location - eye).length < reach or is_tree(ob)  # a trunk or crown up to 6 m away also fills it

        return self.share(eye, look, 6.0, fills)

    def tree_cover(self, eye: Vector) -> float:
        """Top view: share of the frame that looks through a tree crown more than 2 m above the spot"""
        lowest = self.shot.center.z + 2.0

        def crown(hit: Hit) -> bool | None:
            if hit.location.z < lowest:
                return False
            return True if is_tree(hit.object) or hit.object.name.startswith("trees") else None

        return self.share(eye, self.shot.look_at - eye, 80.0, crown)

    def in_crown(self, eye: Vector) -> bool:
        """Top view: at least 3 of 9 view rays meet a tree less than CROWN_REACH m away (the camera sits in a crown or
        behind a trunk, GameModeLocationMarker_…_1188171090)"""
        shot = self.shot

        def crown(hit: Hit) -> bool | None:
            cut = shot.cut_z is not None and shot.cut.plants and hit.location.z > shot.cut_z
            tree = is_tree(hit.object) or hit.object.name.startswith("trees")
            return True if tree and not cut else None

        return CROWN_REACH > 0 and round(self.share(eye, shot.look_at - eye, CROWN_REACH, crown) * 9) >= 3

    def in_bush(self, eye: Vector, look: Vector) -> bool:
        """At least 5 of 9 view rays meet a plant less than 1.5 m away"""
        count = 0
        for direction in view_rays(look, self.shot.field_of_view):
            hit = self.rays.cast(eye, direction, 1.5)
            if hit and not is_rock(hit.object):
                plant = any("|M_Vegetation" in name for name in material_names(hit.object))
                count += plant or hit.object.name.startswith(("grass", "src_"))
        return count >= 5

    def embedded(self, eye: Vector) -> bool:
        """The camera inside a closed wall or prop: most rays' first hits are back faces (a single back face only means a
        one-sided game panel seen from behind), or pressed against something (< 0.2 m)"""
        backs = 0
        for k in range(8):
            angle = k / 8 * math.pi * 2
            for up in (0.0, 0.7):
                direction = Vector((math.cos(angle), math.sin(angle), up)).normalized()
                hit = self.rays.cast(eye, direction, 3.0)
                if hit and self.shot.is_solid(hit.object):
                    if (hit.location - eye).length < 0.2:
                        return True
                    backs += hit.normal.dot(direction) > 0
        debug(f"  cand {tuple(round(v, 1) for v in eye)} back={backs}")
        return backs >= 12
