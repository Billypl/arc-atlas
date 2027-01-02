"""The eye view's camera: candidates on 3 rings around the spot, 12 headings each.

Score: all points visible (beam not hidden behind something in front of it), then no wall or trunk filling the frame up
close, then distance.
"""
import math
from dataclasses import dataclass

from mathutils import Vector

from . import env
from .footing import Footing
from .good_view import is_clear
from .kinds import is_tree
from .log import debug, say
from .rays import DOWN, Rays
from .shot import Shot
from .sight import Sight
from .spot import to_blender

SUN_BEHIND = env.number("SUNBACK", 0)  # score bonus for the sun behind the camera (0 = off; 450 tried, not better)
OLD_SCORE = env.switched("CAM_OLD", False)
# walls between the camera and the spot's centre (with several points: the space between them). 20 let a view from the
# corridor through a closed window win in 126
WALL_COST = env.number("HIT_W", 100)
OTHER_ROOM_COST = 200  # indoors, once for any wall: a clear view from the room wins over the street (Frozen Trail 886)
CROWDED_SHARE = env.number("NEAR_FRAC", 0.45)  # of the way to the spot; 0: the old fixed 2.5 m
AVOID_BUSHES = env.switched("BUSH")


@dataclass
class Place:
    eye: Vector
    ring: int  # cm from the spot
    walls: int
    floats: bool  # nothing under it: beside the dam crest or a roof edge (130), or in the void behind a wall
    rough_score: float


class EyeCamera:
    def __init__(self, shot: Shot, rays: Rays, towards_sun: Vector):
        self.shot, self.rays, self.towards_sun = shot, rays, towards_sun
        self.sight, self.footing = Sight(shot, rays), Footing(shot, rays)
        # outdoors under a roof or a wreck the camera stands farther and higher, to show where the spot is
        self.from_afar = shot.covered and not shot.is_indoors
        self.lift = 300 if self.from_afar else 170

    def count_walls(self, eye: Vector) -> int:
        """Solid surfaces between the eye and the spot, up to 20"""
        path, count = self.shot.look_at - eye, 0
        for hit in self.rays.through(eye, path.normalized(), path.length - 0.4):
            count += self.shot.is_solid(hit.object)
            if count == 20:
                break
        return count

    def place(self, ring: int, heading: float) -> Place:
        shot = self.shot
        x, y = shot.aim[0] + math.cos(heading) * ring, shot.aim[1] + math.sin(heading) * ring
        ground = self.footing.floor(x, y) if shot.is_indoors else self.footing.outdoors(x, y)
        eye = to_blender((x, y, ground + self.lift))
        walls = self.count_walls(eye)
        score = (0 if walls else 1000) + ring - walls * 50
        if SUN_BEHIND:
            look, sun = shot.look_at - eye, self.towards_sun
            facing = Vector((look.x, look.y, 0)).normalized().dot(Vector((sun.x, sun.y, 0)).normalized())
            score -= facing * SUN_BEHIND
        # the best 4 of a ring all stood behind the wall of an underground room, over nothing (Blue Gate 858, 872)
        floats = not self.rays.cast(eye, DOWN, self.lift / 100 + 1.0)
        return Place(eye, ring, walls, floats, score - floats * 1000)

    def full_score(self, place: Place) -> tuple[float, bool]:
        """(score, is it a good view)"""
        shot, sight, eye = self.shot, self.sight, place.eye
        look = shot.look_at - eye
        # a wall filling the frame halfway to the spot hides the room as much as one at arm's length (126: a corridor wall
        # 3–4 m in front of the camera, both markers x-rayed through it)
        seen, crowded = sight.points_seen(eye), sight.crowded(eye, look, max(2.5, CROWDED_SHARE * look.length))
        # a camera well below the spot (in a ditch under the dam crest, 130) looks up at a wall; > 0 when the ground is more
        # than 1.5 m below the spot (eye at 1.7 m)
        low = max(0.0, (shot.look_at.z - 0.4) - eye.z)
        # the spot hidden behind a tree trunk or crown (131): x-ray through a wall reads, through a tree not
        blocker = sight.blocked(eye, shot.look_at, shot.center, near=0.5)
        behind_tree = bool(blocker) and is_tree(blocker)
        # standing on another spawn point of the spot (156: the loot model there fills the lower frame)
        on_point = any((eye - p).to_2d().length < 2.0 for p in shot.all_points)
        other_room = shot.is_indoors and place.walls > 0
        in_bush = AVOID_BUSHES and sight.in_bush(eye, look)
        if in_bush:
            say("FIX? eye candidate in a bush")
        score = seen * 1000 - in_bush * 500 - crowded * 600 + place.ring * 0.5 - min(place.walls, 6) * WALL_COST \
            - low * 150 - place.floats * 800 - behind_tree * 400 - on_point * 500 - other_room * OTHER_ROOM_COST
        debug(f"  eye {place.ring} {tuple(round(v, 1) for v in eye)}: vis {seen:.2f} near {crowded:.2f} hits {place.walls} "
              f"low {low:.1f} air {place.floats} tree {behind_tree} onpt {on_point} score {score:.0f}")
        clear = is_clear(seen, crowded, place.walls, shot.is_indoors)
        good = clear and low == 0 and not (place.floats or behind_tree or in_bush)
        return score, good

    def is_in_wall(self, eye: Vector) -> bool:
        return self.shot.is_indoors and self.sight.embedded(eye)

    def ring(self, distance: int) -> list[Place]:
        places = [self.place(distance, k / 12 * math.pi * 2) for k in range(12)]
        return sorted(places, key=lambda place: -place.rough_score)

    def find(self) -> Vector:
        """The full score for a ring's best 4. The next (closer) ring only when this one has no good view"""
        distances, best = (1200, 800, 500) if self.from_afar else (800, 500, 300), None
        for distance in distances:
            places, good_enough = self.ring(distance), False
            for place in places[:4]:
                if self.is_in_wall(place.eye):
                    continue
                score, good = self.full_score(place)
                good_enough |= good
                if best is None or score > best[0]:
                    best = (score, place.eye)
            if good_enough:
                break
        return best[1] if best else places[0].eye  # every candidate inside a wall

    def find_by_old_score(self) -> Vector:
        distances, best = (1200, 800, 500) if self.from_afar else (800, 500, 300), None
        for distance in distances:
            for place in self.ring(distance):
                score = place.rough_score - (5000 if self.is_in_wall(place.eye) else 0)
                if best is None or score > best[0]:
                    best = (score, place.eye)
            if best[0] >= 1000:
                break
        return best[1]


def find_eye(shot: Shot, rays: Rays, towards_sun: Vector) -> Vector:
    camera = EyeCamera(shot, rays, towards_sun)
    return camera.find_by_old_score() if OLD_SCORE else camera.find()
