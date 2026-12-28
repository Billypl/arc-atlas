"""Which side of an object the camera should face, guessed from its shape.

Props are modelled axis-aligned, so the answer is one of ±X / ±Y. All in Blender space.
"""
import re
from dataclasses import dataclass

import numpy as np

Side = tuple[float, float]  # horizontal unit vector
SIDES: dict[int, tuple[Side, Side]] = {0: ((1.0, 0.0), (-1.0, 0.0)), 1: ((0.0, 1.0), (0.0, -1.0))}  # axis → towards +, towards −
OPENING = re.compile("Lid|Door|Drawer|Hatch|Socket|Panel", re.I)
FLUSH = 0.08   # of the object's size: how far an opening may be from the face it belongs to
CLEARLY = 0.3  # of the half size: an offset that says something
THIN = 0.35    # of the other side


@dataclass
class Part:
    component: str
    vertices: int
    low: np.ndarray
    high: np.ndarray


class Shape:
    def __init__(self, points: np.ndarray, parts: list[Part]):
        self.low, self.high = points.min(0), points.max(0)
        self.centre, self.half = (self.low + self.high) / 2, np.maximum((self.high - self.low) / 2, 1e-3)
        body = max(range(len(parts)), key=lambda i: parts[i].vertices)
        self.openings = [p for i, p in enumerate(parts) if i != body and OPENING.search(p.component)]

    def flush_side(self) -> Side | None:
        """The face most of the group's own openings (lid, door, drawer front) are flush with; None: none, or the top"""
        votes: dict[Side | None, int] = {}
        for p in self.openings:
            gaps = [(SIDES[0][0], self.high[0] - p.high[0]), (SIDES[0][1], p.low[0] - self.low[0]),
                    (SIDES[1][0], self.high[1] - p.high[1]), (SIDES[1][1], p.low[1] - self.low[1]),
                    (None, self.high[2] - p.high[2])]
            side, gap = min(gaps, key=lambda g: g[1])
            if gap < FLUSH * float(self.half.max()):
                votes[side] = votes.get(side, 0) + 1
        return max(votes, key=votes.get) if votes else None

    def side_of(self, offset: np.ndarray, axis: int | None = None) -> tuple[float, Side]:
        """(how far relative to the size, side) of an offset, along its dominant horizontal axis unless one is given"""
        relative = offset[:2] / self.half[:2]
        if axis is None:
            axis = int(abs(relative[1]) > abs(relative[0]))
        return abs(relative[axis]), SIDES[axis][0 if relative[axis] >= 0 else 1]

    def thin_axis(self) -> int | None:
        if self.half[0] < THIN * self.half[1]:
            return 0
        return 1 if self.half[1] < THIN * self.half[0] else None


def guess_front(points: np.ndarray, parts: list[Part]) -> tuple[Side, str]:
    """(side, why)"""
    shape = Shape(points, parts)
    side = shape.flush_side()
    if side:
        return side, "flush opening"
    if shape.openings:  # otherwise the side the openings lie towards, unless they sit on top
        middle = np.mean([(p.low + p.high) / 2 for p in shape.openings], axis=0)
        offset, side = shape.side_of(middle - shape.centre)
        if offset > CLEARLY:
            return side, "opening offset"
    # flat things (wall panels, signs) face along their thin side; props stand with their pivot at the back (against the
    # wall), so the bulk lies in front of the origin
    thin = shape.thin_axis()
    offset, side = shape.side_of(shape.centre, thin)
    if thin is not None:
        return (side if offset > 0.1 else SIDES[thin][0]), "thin side"
    if offset > CLEARLY:
        return side, "pivot at the back"
    return SIDES[0][0], "default +X"  # UE +X, the usual forward of an actor
