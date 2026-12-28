"""Builds the spots one after another and takes their pictures."""
import os
from dataclasses import dataclass
from pathlib import Path

import bpy

import floors_scan
import raycast
from blender.assets import images

from . import env, instancing, materials, models
from .cutaway import Cutaway
from .far import add_far
from .landscape import near_components
from .lights import add_level_lights
from .log import clock, say, say_timed
from .loot import add_loot
from .markers import add_markers
from .near import add_near_meshes
from .outputs import forget_dropped
from .placing import Placer
from .shoot import shoot, show_view
from .sky import Sun, set_up_sky
from .spot import Spot, to_blender
from .terrain import add_terrain

FLOORS = env.text("FLOORS")  # <folder>: a vertical scan for the floor labels instead of the shots (floors_scan.py)


@dataclass
class Job:
    scene: Path  # relative to pipeline/maps
    view: str  # eye | top | both
    output: str  # "{view}" in it becomes eye / top

    @property
    def views(self) -> list[str]:
        return ["eye", "top"] if self.view == "both" else [self.view]


def build(spot: Spot) -> None:
    components = near_components(spot)
    grass = add_terrain(spot, components)
    clock.phase("terrain_grass_scatter")
    grass.plant()
    clock.phase("grass_instancers")
    placer = Placer(spot)
    add_near_meshes(spot, placer)
    add_loot(spot, placer)
    say_timed(f"near meshes: {placer.count} instances, {len(models.models)} meshes")
    say_timed(f"terrain: {len(spot.terrain)}")
    add_far(spot, placer, components)
    say_timed(f"far done, total instances {placer.count}")
    add_markers(spot)
    clock.phase("markers")
    add_level_lights(spot)
    clock.phase("lights")


def scan_floors(spot: Spot) -> None:
    show_view(spot, "eye")
    graph = bpy.context.evaluated_depsgraph_get()
    graph.update()
    terrain, solids = {ob.name for ob in spot.terrain}, {ob.name for ob in spot.solids}
    file = os.path.join(FLOORS, spot.name + ".json")
    floors_scan.scan(raycast.Caster(graph).ray_cast, to_blender, spot.points, terrain, solids, file)


def keep_for_next_spot() -> None:
    """Meshes, materials, images and node groups get a fake user, which saves them from the purge"""
    for model in models.models.values():
        if model:
            model.mesh.use_fake_user = True
    for item in [*materials.materials.values(), *filter(None, images.values())]:
        item.use_fake_user = True
    for group in instancing.groups.values():
        group.use_fake_user = True
        group.nodes["Object Info"].inputs["Object"].default_value.use_fake_user = True


def clear_spot(sun: Sun, cutaway: Cutaway) -> None:
    """Drops everything of the spot but the caches"""
    if cutaway.added:
        cutaway.remove()
        clock.phase("cutaway_remove")
    # one batch_remove: removing objects one by one re-scans the ID users each time (~30 s for ~7000 objects)
    objects = [ob for ob in bpy.context.scene.objects if ob != sun.lamp]
    bpy.data.batch_remove(objects + list(bpy.data.collections))
    clock.phase("end_spot_remove")
    keep_for_next_spot()
    forget_dropped()
    bpy.data.orphans_purge(do_local_ids=True, do_linked_ids=True, do_recursive=True)
    raycast.drop_cache()  # purged meshes' addresses can be reused by the next spot's
    clock.phase("end_spot_purge")


def run(jobs: list[Job], samples: int) -> None:
    """All of one map: the lighting is set up once"""
    bpy.ops.wm.read_factory_settings(use_empty=True)
    clock.phase("startup")
    sun, cutaway = set_up_sky(Spot(jobs[0].scene, jobs[0].views).map), None
    clock.phase("sun_world")
    for i, job in enumerate(jobs):
        if cutaway:
            clear_spot(sun, cutaway)
            clock.restart()
        spot, cutaway = Spot(job.scene, job.views), Cutaway()
        say(f"spot {i + 1}/{len(jobs)} {spot.name} {job.view}")
        build(spot)
        if FLOORS:
            scan_floors(spot)
            continue
        for view in job.views:
            shoot(spot, view, job.output.replace("{view}", view), samples, cutaway, sun)
