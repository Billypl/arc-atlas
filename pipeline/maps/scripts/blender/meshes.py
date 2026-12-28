"""Blender meshes from arrays."""
import bpy
import numpy as np


Attributes = dict[str, tuple[str, np.ndarray]]  # name → (FLOAT2 | FLOAT_COLOR | FLOAT_VECTOR, values per vertex)


def add_attribute(me: bpy.types.Mesh, name: str, kind: str, values: np.ndarray) -> None:
    attribute = me.attributes.new(name, kind, "POINT")
    attribute.data.foreach_set("color" if kind == "FLOAT_COLOR" else "vector", values.astype(np.float32).ravel())


def build_mesh(name: str, positions: np.ndarray, faces: np.ndarray, uv: np.ndarray | None = None,
               section: np.ndarray | None = None, attributes: Attributes | None = None) -> bpy.types.Mesh:
    """Triangles in Blender space; `uv` per vertex, `section` = the material index of every face"""
    me = bpy.data.meshes.new(name)
    me.vertices.add(len(positions))
    me.vertices.foreach_set("co", positions.astype(np.float32).ravel())
    me.loops.add(faces.size)
    me.loops.foreach_set("vertex_index", faces.astype(np.int32).ravel())
    me.polygons.add(len(faces))
    me.polygons.foreach_set("loop_start", np.arange(0, faces.size, 3, dtype=np.int32))
    if uv is not None:
        layer = me.uv_layers.new(name="UVMap")
        layer.data.foreach_set("uv", uv[faces.ravel()].astype(np.float32).ravel())
    if section is not None:
        me.polygons.foreach_set("material_index", section.astype(np.int32))
    for key, (kind, values) in (attributes or {}).items():
        add_attribute(me, key, kind, values)
    me.update(calc_edges=True)
    me.shade_smooth()
    return me
