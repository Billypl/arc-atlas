"""The top view's camera: the old fixed angle (from the north-west) unless another of 8 headings sees the points better or
looks through fewer tree crowns."""
import math
from dataclasses import dataclass

from mathutils import Vector

from . import env
from .log import debug, say
from .rays import Rays
from .shot import Shot
from .sight import Sight

HIDDEN = env.number("TOP_STEEP", 0.5)  # share of the points seen at or below which steeper views are tried (0 = off)
FIRST_HEADING = math.radians(135)
STEEPER = ((68, 22), (80, 22), (60, 13), (75, 13), (60, 8), (75, 8))  # (degrees, m)


@dataclass
class TopView:
    eye: Vector
    seen: float  # share of the points
    trees: float  # share of the frame behind tree crowns

    @property
    def is_hidden(self) -> bool:
        return self.seen <= HIDDEN

    @property
    def needs_xray(self) -> bool:
        return self.is_hidden and HIDDEN > 0


class TopCamera:
    def __init__(self, shot: Shot, rays: Rays):
        self.shot, self.sight = shot, Sight(shot, rays)

    def trees_at(self, eye: Vector) -> float:
        return 0.0 if self.shot.is_indoors else self.sight.tree_cover(eye)

    def usual(self) -> TopView:
        best, best_score = None, 0.0
        for k in range(8):
            heading = FIRST_HEADING + k / 8 * math.pi * 2
            eye = self.shot.look_at + Vector((math.cos(heading) * 12.73, math.sin(heading) * 12.73, 18))
            view = TopView(eye, self.sight.points_seen(eye), self.trees_at(eye))
            in_crown = self.sight.in_crown(eye)
            if in_crown:
                say(f"FIX? top heading {k} in a tree crown")
            score = view.seen * 100 - view.trees * 60 - in_crown * 10 - k * 0.01  # (80 lost a better view of the point)
            debug(f"  top heading {k}: vis {view.seen:.2f} trees {view.trees:.2f} crown {in_crown} score {score:.1f}")
            if best is None or score > best_score:
                best, best_score = view, score
            if k == 0 and view.seen == 1.0 and view.trees < 0.1:
                break  # the old angle is clear: keep it
        return best

    def steeper(self, best: TopView) -> TopView:
        """Every heading hidden (a roof edge, a pillar, a wall between: 86, 187): look down more steeply, then from nearer,
        below what hangs over the point"""
        for degrees, distance in STEEPER:
            if best.seen > 0.75:
                break
            up = math.radians(degrees)
            for k in range(8):
                heading = FIRST_HEADING + k / 8 * math.pi * 2
                away = Vector((math.cos(heading) * math.cos(up), math.sin(heading) * math.cos(up), math.sin(up)))
                eye = self.shot.look_at + away * distance
                seen = self.sight.points_seen(eye)
                if seen <= best.seen + 0.2 or (distance < 20 and self.sight.embedded(eye)) or self.sight.in_crown(eye):
                    continue
                best = TopView(eye, seen, self.trees_at(eye))
                say(f"FIX top: {degrees} deg, {distance} m (vis {seen:.2f})")
        return best


def find_top(shot: Shot, rays: Rays) -> TopView:
    camera = TopCamera(shot, rays)
    best = camera.usual()
    if best.is_hidden and camera.sight.beam_shows(best.eye):
        best.seen = 0.8  # the foot is hidden but the beam shows: good enough
    if best.is_hidden:
        best = camera.steeper(best)
    if best.is_hidden and shot.is_indoors and not shot.cut.land:  # a hill in front after all: cut it
        shot.cut.land = shot.cut.rocks = shot.cut.plants = True
    if best.needs_xray:
        say("FIX top: still hidden, x-ray")
    return best
