"""Where an eye camera can stand: heights in UE cm."""
from collections.abc import Callable

import bpy
from mathutils.bvhtree import BVHTree

from blender.space import SCALE

from . import env
from .kinds import is_nature
from .rays import DOWN, Rays
from .shot import Shot
from .spot import to_blender

BUILT_FLOORS = env.switched("FLOOR_OUT")
# GROUND=terrain: rays that see only the terrain (changes some eye cameras). Without it a ray that hits a grass instance
# poking below the terrain continues from under the ground and misses the terrain, so the answer is the spot's height: part
# of the approved look; the true ground moves some eye cameras by 0.1–0.4 m (docs/RENDER_SPEEDUP.md, Phase 1)
TERRAIN_ONLY = env.text("GROUND") == "terrain"


class Footing:
    def __init__(self, shot: Shot, rays: Rays):
        self.shot, self.rays, self.level = shot, rays, shot.aim[2]
        # terrain vertices are in world space
        self.trees = [BVHTree.FromObject(ob, rays.graph) for ob in shot.spot.terrain] if TERRAIN_ONLY else []

    def first_below(self, x: float, y: float, start: float, reach: float, test: Callable[[bpy.types.Object], bool]):
        """Height of the first wanted thing under (x, y), looking from `start` cm above the spot for `reach` m; None: none"""
        origin = to_blender((x, y, self.level + start))
        return next((hit.location.z / SCALE for hit in self.rays.through(origin, DOWN, reach) if test(hit.object)), None)

    def terrain(self, x: float, y: float) -> float:
        if TERRAIN_ONLY:
            origin = to_blender((x, y, self.level + 5000))
            found = [tree.ray_cast(origin, DOWN, 200.0)[0] for tree in self.trees]
            height = max((place.z / SCALE for place in found if place), default=None)
        else:
            height = self.first_below(x, y, 5000, 200.0, self.shot.is_terrain)
        return self.level if height is None else max(height, self.level - 400)

    def floor(self, x: float, y: float) -> float:
        """Indoors: the floor near the spot's level (terrain lies floors below an underground complex, so terrain() would put
        the camera at the spot's feet)"""
        height = self.first_below(x, y, 200, 6.0, self.shot.is_solid)
        return self.level if height is None else min(max(height, self.level - 150), self.level + 150)

    def outdoors(self, x: float, y: float) -> float:
        """The terrain, or a built floor near the spot's level when the spot stands well above the terrain (dam crest, roofs,
        bridges): the terrain alone put the camera at the spot's feet, facing the parapet"""
        ground = max(self.terrain(x, y), self.level - 150)
        if not BUILT_FLOORS or ground > self.level - 100:
            return ground
        height = self.first_below(x, y, 200, 4.0, self.is_floor)
        return ground if height is None else max(ground, min(height, self.level + 150))

    def is_floor(self, ob: bpy.types.Object) -> bool:
        return self.shot.is_solid(ob) and not self.shot.is_terrain(ob) and not is_nature(ob)
