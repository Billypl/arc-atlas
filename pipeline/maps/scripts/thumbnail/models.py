"""The object to picture: its parts placed in the scene, with the points that must fit in the frame."""
from dataclasses import dataclass

import bpy
import numpy as np
from mathutils import Matrix

from blender.assets import MeshFile, read_mesh
from blender.meshes import build_mesh
from blender.space import POINT_SCALE, blender_matrix, ue_matrix

from .front import Part
from .materials import draws_nothing, material


@dataclass
class Model:
    mesh: bpy.types.Mesh
    outline: np.ndarray  # vertices of the visible sections, UE space


models: dict[str, Model | None] = {}


def outline_of(mesh: MeshFile) -> np.ndarray:
    hidden = [draws_nothing(s) for s in mesh.sections]
    if not any(hidden):
        return mesh.positions
    used = np.zeros(len(mesh.positions), bool)
    for section, skip in zip(mesh.sections, hidden):
        if not skip:
            used[mesh.faces[section.first:section.last].ravel()] = True
    return mesh.positions[used] if used.any() else mesh.positions


def load_model(path: str) -> Model | None:
    """None when the mesh is not exported.

    The exported order of the vertices is kept: after the y mirror it winds counter-clockwise seen from outside, so
    Blender's Backfacing (the culling in materials.one_sided) means the inside. blender_render.py reverses it, which is
    harmless without culling."""
    if path not in models:
        mesh = read_mesh(path)
        models[path] = None
        if mesh:
            built = build_mesh(path.rsplit("/", 1)[-1], mesh.positions * POINT_SCALE, mesh.faces, mesh.uv, mesh.section_of_face())
            for section in mesh.sections:
                built.materials.append(material(section))
            models[path] = Model(built, outline_of(mesh))
    return models[path]


@dataclass
class Subject:
    objects: list[bpy.types.Object]
    parts: list[Part]
    points: np.ndarray  # Blender space

    def remove(self) -> None:
        for ob in self.objects:
            bpy.data.objects.remove(ob)


def place(parts: list[dict], group: str) -> Subject | None:
    """Puts the parts [{mesh, matrix, comp}] in the scene; None when none of them is exported"""
    objects, found, points = [], [], []
    for part in parts:
        model = load_model(part["mesh"])
        if not model:
            print(f"  {group}: {part['mesh']} not exported", flush=True)
            continue
        matrix = blender_matrix(ue_matrix(part["matrix"]))
        ob = bpy.data.objects.new(model.mesh.name, model.mesh)
        ob.matrix_world = Matrix(matrix.tolist())
        bpy.context.scene.collection.objects.link(ob)
        placed = (model.outline * POINT_SCALE) @ matrix[:3, :3].T + matrix[:3, 3]
        objects.append(ob)
        points.append(placed)
        found.append(Part(part.get("comp") or "", len(placed), placed.min(0), placed.max(0)))
    return Subject(objects, found, np.concatenate(points)) if objects else None
