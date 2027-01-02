"""One picture of a built spot, from the camera search to the file."""
import os
import sys

import bpy
from mathutils import Vector

import raycast

from . import env, spoiled
from .cut_geometry import CutGeometry
from .cutaway import Cutaway
from .cycles import set_up_render
from .eye_camera import find_eye
from .highlight import fit_hulls
from .indoors import look_for_building
from .lights import add_fill
from .log import PROF, clock, profile_cycles, say, say_timed
from .markers import reach_out_of_wrecks
from .meshes import Swaps
from .picture import OFF, render
from .rays import Rays
from .shot import Shot
from .sky import Sun
from .spot import Spot, View
from .top_camera import find_top
from .top_cut import plan_cut
from .unroof import TREES, hide_roofs, hide_trees
from .visibility import show
from .xray import XRay

SAVE_BLEND = env.text("SAVE_BLEND")


def show_view(spot: Spot, view: View) -> None:
    """The parts of the scene that belong to this view"""
    for other, objects in spot.view_only.items():
        for ob in objects:
            show(ob, other == view)
    for ob in spot.not_in_top:
        show(ob, view != "top")


def add_camera(field_of_view: float) -> bpy.types.Object:
    data = bpy.data.cameras.new("cam")
    data.sensor_fit = "VERTICAL"
    data.angle_y = field_of_view
    data.clip_start, data.clip_end = 0.1, 9000
    camera = bpy.data.objects.new("cam", data)
    bpy.context.scene.collection.objects.link(camera)
    bpy.context.scene.camera = camera
    return camera


def start_rays(shot: Shot) -> Rays:
    rays = Rays()
    clock.phase("depsgraph")
    rays.build()
    clock.phase("raycast_build")
    return rays


def aim_camera(shot: Shot, camera: bpy.types.Object, eye: Vector) -> bpy.types.Object | None:
    """Returns the fill light"""
    camera.location = eye
    camera.rotation_euler = (shot.look_at - eye).to_track_quat("-Z", "Y").to_euler()
    fit_hulls(shot.spot, eye)
    in_cut_room = shot.cut_z is not None
    return add_fill(shot.above(230) if in_cut_room else eye + Vector((0, 0, 0.5)), in_cut_room)


def save_blend() -> None:
    """SAVE_BLEND=<file>: the finished scene; with NORENDER that is all"""
    if SAVE_BLEND:
        bpy.ops.wm.save_as_mainfile(filepath=os.path.abspath(SAVE_BLEND))
        if OFF:
            sys.exit(0)


class Shooting:
    """Makes the picture and puts the scene back for the next one."""

    def __init__(self, spot: Spot, view: View, output: str, cutaway: Cutaway, sun: Sun):
        self.shot, self.cutaway, self.sun = Shot(spot, view, output), cutaway, sun
        self.land, self.xray = Swaps(), XRay()

    def find_camera(self, rays: Rays) -> tuple[Vector, bool, bool]:
        """(place, do trees cover the frame, are the points hidden)"""
        shot = self.shot
        if not shot.is_top:
            return find_eye(shot, rays, self.sun.towards), False, False
        plan_cut(shot, rays, self.land)
        hide_roofs(shot, rays)
        view = find_top(shot, rays)
        return view.eye, view.trees > 0.35, view.needs_xray

    def compose(self) -> None:
        """Everything but the render"""
        shot, spot = self.shot, self.shot.spot
        show_view(spot, shot.view)
        if shot.is_top:
            self.cutaway.insert(spot)
            clock.phase("cutaway_apply")
        rays = start_rays(shot)
        look_for_building(shot, rays)
        if not shot.is_indoors:
            reach_out_of_wrecks(spot, rays)
        clock.phase("indoor_test")
        say(f"indoor: {shot.is_indoors}")
        self.camera = add_camera(shot.field_of_view)
        eye, under_trees, is_hidden = self.find_camera(rays)
        shot.cut.store(bpy.context.scene)
        clock.phase("camera_search")
        self.fill = aim_camera(shot, self.camera, eye)
        bpy.context.view_layer.update()
        if spot.loot_hulls:  # their thickness follows the camera distance: new meshes
            raycast.forget(spot.loot_hulls)
            rays.rebuild()
        clock.phase("xray_update")
        if shot.is_top and not shot.is_indoors and TREES and under_trees:
            hide_trees(shot, rays, self.camera)
        self.xray.apply(shot, rays, self.camera, is_hidden)
        clock.phase("xray_fill")
        say_timed(f"camera {shot.view} at {tuple(round(v, 1) for v in eye)}")
        if spoiled.FOLDER:  # before the meshes are cut: the rays know the whole ones
            spoiled.measure(shot, rays, self.camera)
        self.geometry = CutGeometry(shot, self.cutaway)
        self.geometry.apply()

    def put_back(self) -> None:
        """Hidden roofs and trees, x-ray copies, cut meshes, fill light, camera"""
        self.geometry.undo()
        self.land.undo()
        for ob in self.shot.hidden:
            show(ob, True)
        self.xray.remove()
        if self.fill:
            bpy.data.lights.remove(self.fill.data)
        bpy.data.cameras.remove(self.camera.data)


def shoot(spot: Spot, view: View, output: str, samples: int, cutaway: Cutaway, sun: Sun) -> None:
    shooting = Shooting(spot, view, output, cutaway, sun)
    shooting.compose()
    if spoiled.FOLDER:
        shooting.put_back()
        return
    set_up_render(output, samples, shooting.shot.is_top, shooting.shot.is_indoors)
    save_blend()
    clock.phase("render_setup")
    if PROF:
        profile_cycles()
    render(shooting.shot)
    say_timed(f"saved {output}")
    shooting.put_back()
