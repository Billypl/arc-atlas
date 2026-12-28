"""One picture of a spot: what it looks at and what was found out about its surroundings."""
import math
from dataclasses import dataclass

import bpy
import numpy as np
from mathutils import Vector

from . import env
from .kinds import is_rock
from .log import say
from .spot import Spot, View, to_blender

AIM_AT_CLUSTER = env.switched("AIM_CLUSTER")


@dataclass
class Cut:
    """What the cut-away removes above the cut height."""
    on: bool = False
    radius: float = 0.0  # m around the spot, 0 = everywhere
    land: bool = True
    rocks: bool = True
    plants: bool = True

    def store(self) -> None:
        """The materials read the numbers kept on the scene (nt.switch)"""
        scene = bpy.context.scene
        scene["cut"], scene["cut_r"] = float(self.on), float(self.radius)
        scene["cut_land"], scene["cut_rock"], scene["cut_veg"] = float(self.land), float(self.rocks), float(self.plants)


class Shot:
    def __init__(self, spot: Spot, view: View, output: str):
        self.spot, self.view, self.output = spot, view, output
        self.is_top = view == "top"
        self.field_of_view = math.radians(50 if self.is_top else 70)
        self.aim = aim_at_cluster(spot) if view == "eye" else spot.target  # UE
        self.center = to_blender(self.aim)
        self.look_at = self.above(60)
        self.all_points = [to_blender(p) for p in spot.points]
        self.points = self.all_points
        if view == "eye":  # aimed at a cluster of a scattered spot: score the points of that cluster
            near = [p for p in self.points if (p - self.center).to_2d().length < 15]
            self.points = near or self.points
        self.terrain, self.solids = {o.name for o in spot.terrain}, {o.name for o in spot.solids}
        # found out on the way
        self.cut = Cut()
        self.covered = False  # something over the spot (a roof, a wreck)
        self.roof: bpy.types.Object | None = None
        self.hidden: list[bpy.types.Object] = []  # roofs and trees taken out of this picture

    def above(self, height: float) -> Vector:
        """The point `height` cm over the aim"""
        x, y, z = self.aim
        return to_blender((x, y, z + height))

    @property
    def is_indoors(self) -> bool:
        return self.cut.on

    @property
    def cut_z(self) -> float | None:
        """Everything above this height is cut away; None in a view without the cut"""
        return self.spot.cut_z if self.is_top and self.cut.on else None

    def is_terrain(self, ob: bpy.types.Object) -> bool:
        return ob.name in self.terrain

    def is_solid(self, ob: bpy.types.Object) -> bool:
        return ob.name in self.solids

    def is_kept_land(self, ob: bpy.types.Object) -> bool:
        """Land that the cut leaves whole: it can hide a point"""
        if self.is_terrain(ob):
            return not self.cut.land
        return not self.cut.rocks and is_rock(ob)

    def is_cut_away(self, ob: bpy.types.Object, z: float) -> bool:
        """The part of the object at this height"""
        return self.cut_z is not None and z > self.cut_z and not self.is_kept_land(ob)


def aim_at_cluster(spot: Spot) -> np.ndarray:
    """Eye view of a scattered spot (points over 25+ m, 156): the centre of the points can fall inside a wall or a block,
    and no eye camera frames them all; aim at the densest cluster instead (AIM_CLUSTER=0: the centre)"""
    points = np.array(spot.points, float)
    if len(points) < 3 or not AIM_AT_CLUSTER or np.max(np.hypot(*(points[:, :2] - spot.target[:2]).T)) <= 1200:
        return spot.target
    gaps = np.hypot(*(points[:, None, :2] - points[None, :, :2]).transpose(2, 0, 1))
    near = (gaps < 1000).sum(1)
    best = min(range(len(points)), key=lambda i: (-near[i], gaps[i].sum()))
    say(f"eye: scattered points, aim at the cluster around point {best} ({near[best]} within 10 m)")
    return points[best]
