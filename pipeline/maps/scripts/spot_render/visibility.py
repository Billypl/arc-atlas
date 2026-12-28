"""Which rays see an object."""
import bpy


def ignore_bounces(ob: bpy.types.Object) -> None:
    ob.visible_diffuse = ob.visible_glossy = ob.visible_transmission = ob.visible_volume_scatter = False


def only_cast_shadow(ob: bpy.types.Object) -> None:
    ignore_bounces(ob)
    ob.visible_camera = False


def only_for_camera(ob: bpy.types.Object) -> None:
    """Markers and outlines: no light on the room, no shadow"""
    ignore_bounces(ob)
    ob.visible_shadow = False


def show(ob: bpy.types.Object, visible: bool) -> None:
    ob.hide_render = ob.hide_viewport = not visible
