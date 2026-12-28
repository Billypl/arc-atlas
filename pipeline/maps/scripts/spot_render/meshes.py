"""Changing meshes for one picture."""
import bmesh
import bpy
import numpy as np


def without_faces(mesh: bpy.types.Mesh, faces: list[int]) -> bpy.types.Mesh:
    """A copy"""
    shape = bmesh.new()
    shape.from_mesh(mesh)
    shape.faces.ensure_lookup_table()
    bmesh.ops.delete(shape, geom=[shape.faces[i] for i in faces], context="FACES_ONLY")
    out = mesh.copy()
    shape.to_mesh(out)
    shape.free()
    return out


def read_all(collection: bpy.types.bpy_prop_collection, name: str, size: int, kind: type) -> np.ndarray:
    """One property of all vertices, loops or faces: (count, size), or flat for size 1"""
    out = np.empty(len(collection) * size, kind)
    collection.foreach_get(name, out)
    return out if size == 1 else out.reshape(-1, size)


class Swaps:
    """Meshes replaced for one picture."""

    def __init__(self):
        self.originals: list[tuple[bpy.types.Object, bpy.types.Mesh]] = []

    def swap(self, ob: bpy.types.Object, mesh: bpy.types.Mesh) -> None:
        self.originals.append((ob, ob.data))
        ob.data = mesh

    def undo(self) -> None:
        replaced = {ob.data for ob, _ in self.originals}
        for ob, mesh in self.originals:
            ob.data = mesh
        for mesh in replaced:
            if mesh.users == 0:
                bpy.data.meshes.remove(mesh)
        self.originals.clear()
