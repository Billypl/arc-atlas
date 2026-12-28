"""Files written by the exporter into public/assets3d: textures (t), meshes (m) and their material parameters."""
import hashlib
import json
from dataclasses import dataclass
from pathlib import Path

import bpy
import numpy as np

import paths

ASSETS = paths.ROOT / "public/assets3d"

images: dict[str, bpy.types.Image | None] = {}


def asset_id(path: str) -> str:
    """File name of a game path."""
    return hashlib.sha1(path.lower().encode()).hexdigest()[:16]


def image(name: str, color: bool = True) -> bpy.types.Image | None:
    """An exported texture; None when there is none with this name"""
    if name not in images:
        file = ASSETS / "t" / f"{name}.webp"
        images[name] = load_image(file, color) if file.exists() else None
    return images[name]


def load_image(file: Path, color: bool) -> bpy.types.Image:
    im = bpy.data.images.load(str(file), check_existing=True)
    im.colorspace_settings.name = "sRGB" if color else "Non-Color"
    im.alpha_mode = "CHANNEL_PACKED"  # alpha holds masks/roughness/height, never premultiply colour by it
    return im


class Params:
    """Parameters of a mesh section's material (exporter `matparams`)."""

    def __init__(self, raw: dict):
        self.name, self.blend, self.clip = raw.get("name") or "", raw.get("blend") or "", raw.get("clip") or 0.3333
        self.textures: dict[str, str] = raw.get("textures") or {}
        self.scalars: dict[str, float] = raw.get("scalars") or {}
        self.vectors: dict[str, list[float]] = raw.get("vectors") or {}
        self.switches: dict[str, bool] = raw.get("switches") or {}

    def texture(self, names: tuple[str, ...]) -> str | None:
        """The first of the parameters that is set."""
        return next((self.textures[name] for name in names if self.textures.get(name)), None)

    def mask(self, name: str) -> str | None:
        """A mask or normal texture that is set and exported."""
        texture = self.textures.get(name)
        return texture if texture and image(texture, False) else None


@dataclass
class Section:
    """Triangles of a mesh with one material."""
    first: int  # triangle
    last: int  # the one after
    texture: str | None
    name: str  # material instance|root material
    normal: str | None
    lidar: str | None
    params: dict | None


@dataclass
class MeshFile:
    positions: np.ndarray  # UE space
    normals: np.ndarray
    uv: np.ndarray
    faces: np.ndarray
    meta: dict
    sections: list[Section]

    def section_of_face(self) -> np.ndarray:
        out = np.zeros(len(self.faces), np.int32)
        for i, s in enumerate(self.sections):
            out[s.first:s.last] = i
        return out


def read_geometry(file: Path) -> tuple[np.ndarray, np.ndarray, np.ndarray, np.ndarray]:
    """(positions, normals, uv, faces); the file: 2 counts, then the arrays one after another"""
    data = file.read_bytes()
    vertices, indices = (int(n) for n in np.frombuffer(data, np.uint32, 2))
    at = 8

    def floats(per_vertex: int) -> np.ndarray:
        nonlocal at
        out = np.frombuffer(data, np.float32, vertices * per_vertex, at).reshape(-1, per_vertex)
        at += out.nbytes
        return out

    positions, normals, uv = floats(3), floats(3), floats(2)
    return positions, normals, uv, np.frombuffer(data, np.uint32, indices, at).reshape(-1, 3)


def read_params(file: Path) -> list[dict]:
    try:
        return json.loads(file.read_text(encoding="utf-8"))["sections"]
    except (FileNotFoundError, KeyError):
        return []


def read_mesh(path: str) -> MeshFile | None:
    """An exported mesh; None when it isn't exported or the export failed"""
    base = ASSETS / "m" / asset_id(path)
    meta_file, geometry_file = base.with_suffix(".json"), base.with_suffix(".bin")
    if not meta_file.exists() or not geometry_file.exists():
        return None
    meta = json.loads(meta_file.read_text(encoding="utf-8"))
    if meta.get("error"):
        return None
    params = read_params(base.with_suffix(".params.json"))

    def of_section(key: str, i: int):
        return meta[key][i] if meta.get(key) else None

    sections = [
        Section(s["first"] // 3, (s["first"] + s["count"]) // 3, of_section("materials", i), of_section("matNames", i) or "",
                of_section("normals", i), of_section("lidar", i), params[i] if i < len(params) else None)
        for i, s in enumerate(meta["sections"])]
    return MeshFile(*read_geometry(geometry_file), meta, sections)
