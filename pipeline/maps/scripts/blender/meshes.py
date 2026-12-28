"""Blender meshes from arrays."""
import bpy
import numpy as np


def build_mesh(name: str, positions: np.ndarray, faces: np.ndarray, uv: np.ndarray, section: np.ndarray) -> bpy.types.Mesh:
    """Triangles in Blender space; `uv` per vertex, `section` = the material index of every face"""
    me = bpy.data.meshes.new(name)
    me.vertices.add(len(positions))
    me.vertices.foreach_set("co", positions.astype(np.float32).ravel())
    me.loops.add(faces.size)
    me.loops.foreach_set("vertex_index", faces.astype(np.int32).ravel())
    me.polygons.add(len(faces))
    me.polygons.foreach_set("loop_start", np.arange(0, faces.size, 3, dtype=np.int32))
    layer = me.uv_layers.new(name="UVMap")
    layer.data.foreach_set("uv", uv[faces.ravel()].astype(np.float32).ravel())
    me.polygons.foreach_set("material_index", section.astype(np.int32))
    me.update(calc_edges=True)
    me.shade_smooth()
    return me
