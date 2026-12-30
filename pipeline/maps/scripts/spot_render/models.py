"""Exported meshes with the spot renderer's materials; kept between the spots of a batch."""
import re

import bpy
import numpy as np

from blender.assets import MeshFile, read_mesh
from blender.doubled import single_faces
from blender.meshes import build_mesh
from blender.space import POINT_SCALE

from . import env
from .materials import material
from .spline import bend
from .spot import Spot, View

GAME_NORMALS = bool(env.text("MESH_NORMALS"))  # game normals break foliage shading here; Blender's are fine
SPLINE = "#sp="  # scene.py adds the numbers of a spline mesh to its path (spline_tag)


class Model:
    def __init__(self, mesh: bpy.types.Mesh, file: MeshFile, low: np.ndarray, high: np.ndarray):
        self.mesh, self.low, self.high = mesh, low, high  # bounds in UE space
        self.material_names = file.meta.get("matNames") or ["x"]

    def world_box(self, matrix: np.ndarray) -> tuple[np.ndarray, np.ndarray]:
        """Bounds of the mesh placed with a UE matrix"""
        (x0, y0, z0), (x1, y1, z1) = self.low, self.high
        corners = np.array([[x, y, z, 1] for x in (x0, x1) for y in (y0, y1) for z in (z0, z1)])
        placed = (matrix @ corners.T).T[:, :3]
        return placed.min(0), placed.max(0)

    def is_see_through(self) -> bool:
        """Only glass and decals (one leak decal on a whole building used to make it see-through for the camera search)"""
        return all(re.search("Glass|Decal", name or "") for name in self.material_names)


models: dict[tuple[str, bool], Model | None] = {}


def build_model(path: str, tinted: bool) -> Model | None:
    path, _, spline = path.partition(SPLINE)
    file = read_mesh(path)
    if not file:
        return None
    bounds = file.meta["bounds"]
    low, high = np.array(bounds["min"]), np.array(bounds["max"])
    if spline:
        numbers = [float(x) for x in spline.split(",")]
        file.positions, file.normals = bend(file.positions, file.normals, bounds["min"][0], bounds["max"][0], numbers)
        low, high = np.array(file.positions.min(0).tolist()), np.array(file.positions.max(0).tolist())
    name = path.split("#")[0].rsplit("/", 1)[-1]
    # mirror → reverse winding
    sections = file.section_of_face()
    kept = single_faces(file.positions, file.faces, sections)
    mesh = build_mesh(name, file.positions * POINT_SCALE, file.faces[kept][:, ::-1], file.uv, sections[kept])
    if GAME_NORMALS:
        mesh.normals_split_custom_set_from_vertices((file.normals * [1, -1, 1]).astype(np.float32))
    for section in file.sections:
        mesh.materials.append(material(section, tinted))
    return Model(mesh, file, low, high)


def load_model(path: str, tinted: bool) -> Model | None:
    """None when the mesh is not exported"""
    key = (path, tinted)
    if key not in models:
        models[key] = build_model(path, tinted)
    return models[key]


def model_for(spot: Spot, path: str, view: View | None = None) -> Model | None:
    """The mesh as the view shows it: tinted when it scatters it as grass. One view alone loads its grass meshes before
    anything else, so any later use of the same mesh gets the tinted one; view=None: tinted if any view scatters it"""
    users = spot.grass_users.get(path, set())
    return load_model(path, bool(users) if view is None else view in users)
