"""Rays into the scene as the current shot shows it: the camera search, the indoor test and the x-ray are made of them."""
from collections.abc import Iterator
from dataclasses import dataclass

import bpy
from mathutils import Vector

import raycast

from . import env
from .log import say
from .visibility import show

# RAYCAST=scene: Blender's own scene.ray_cast (~70× slower here: it walks all ~70 000 instances per ray);
# check: both, reporting where they differ
RAYCAST = env.text("RAYCAST")

UP, DOWN = Vector((0, 0, 1)), Vector((0, 0, -1))


@dataclass
class Hit:
    location: Vector
    normal: Vector
    object: bpy.types.Object
    left: float  # of the ray's length behind this hit
    face: int = -1


class Rays:
    def __init__(self):
        self.graph = bpy.context.evaluated_depsgraph_get()
        self.graph.update()

    def build(self) -> None:
        self.caster = None if RAYCAST == "scene" else raycast.Caster(self.graph)

    def rebuild(self) -> None:
        """Meshes or materials of the scene were swapped."""
        bpy.context.view_layer.update()
        self.graph = bpy.context.evaluated_depsgraph_get()
        if self.caster:
            self.caster = raycast.Caster(self.graph)

    def hide(self, ob: bpy.types.Object) -> None:
        """Hides an object in the picture and for the rays."""
        show(ob, False)
        if self.caster:  # masks it out at once; the depsgraph is updated later
            self.caster.hide(ob)
        if RAYCAST:
            bpy.context.view_layer.update()
            self.graph = bpy.context.evaluated_depsgraph_get()

    def cast(self, origin: Vector, direction: Vector, distance: float) -> Hit | None:
        if RAYCAST == "check":
            result = self.checked(origin, direction, distance)
        elif self.caster:
            result = self.caster.ray_cast(origin, direction, distance)
        else:
            result = bpy.context.scene.ray_cast(self.graph, origin, direction, distance=distance)
        found, location, normal, face, ob, _ = result
        return Hit(location, normal, ob.original, distance - (location - origin).length, face) if found else None

    def checked(self, origin: Vector, direction: Vector, distance: float) -> tuple:
        slow = bpy.context.scene.ray_cast(self.graph, origin, direction, distance=distance)
        fast = self.caster.ray_cast(origin, direction, distance)

        def describe(result: tuple) -> str:
            return f"{result[4].original.name}@{(result[1] - origin).length:.4f}" if result[0] else "None@0.0000"

        if slow[0] != fast[0] or (slow[0] and slow[4].original != fast[4]):
            say(f"RCDIFF o={tuple(origin)} d={tuple(direction)} dist={distance:.3f} scene={describe(slow)} fast={describe(fast)}")
        return slow

    def through(self, origin: Vector, direction: Vector, distance: float, step: float = 0.05) -> Iterator[Hit]:
        """Everything the ray meets, one surface after another; it goes on `step` m behind each hit. Where the caller
        hides the object it got, the ray looks again from the same place."""
        at, left = origin.copy(), distance
        while left > 0:
            hit = self.cast(at, direction, left)
            if not hit:
                return
            hit.left -= step
            yield hit
            if not hit.object.hide_viewport:
                left = hit.left
                at = hit.location + direction * step
