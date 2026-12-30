"""The static meshes of a level: the path of each one, with what its component changes, and where it stands."""
import re
from collections.abc import Iterator
from pathlib import Path

from maploot.transforms import IDENT, mul, xform
from maploot.world import MESH_COMPONENTS, World

from .components import raw_components

WATER_PLANE = "/Game/Pioneer/Environment/Toolkit/RiverTool/Assets/SM_WaterPlane_32x32.SM_WaterPlane_32x32"
DECAL_PLANE = re.compile(r"/SM_(DecalMesh_|DecalSplinePlane|POI16_Auxiliary_Spillway_Decal)")
SPLINE = "SplineMeshComponent"


def spline_tag(p: dict) -> str:
    """bend of a SplineMeshComponent, appended to its mesh path ("…/SM_Road#sp=<20 numbers>"; the renderer bends the
    mesh along it): start pos, start tangent, end pos, end tangent, start/end scale, start/end offset, start/end roll.
    Drawn unbent, a road was a staircase of straight slabs with black holes between them."""
    def values(name: str, axes: str, default: float = 0.0) -> list[float]:
        return [(p.get(name) or {}).get(axis, default) for axis in axes]

    numbers = (values("StartPos", "XYZ") + values("StartTangent", "XYZ") + values("EndPos", "XYZ") + values("EndTangent", "XYZ")
               + values("StartScale", "XY", 1.0) + values("EndScale", "XY", 1.0) + values("StartOffset", "XY")
               + values("EndOffset", "XY") + [p.get("StartRoll", 0.0), p.get("EndRoll", 0.0)])
    return "#sp=" + ",".join(f"{round(x, 3) + 0.0:g}" if abs(x) < 1000 else f"{x:.1f}" for x in numbers)


def material_tag(p: dict) -> str:
    """The material that the level puts on a flat decal, appended to its mesh path the way the exporter reads it
    (MeshSource.cs): "…/SM_DecalMesh_01#0=/Game/…/MI_Leak". The plane itself has only the engine's placeholder"""
    material = next(iter(p.get("OverrideMaterials") or []), None)
    path = (material or {}).get("ObjectPath", "").rsplit(".", 1)[0]
    return f"#0={path}" if path.startswith("/Game/") else ""


class LevelMeshes:
    """Of one level: the map itself or a level placed in it. `files` are its raw exports, `base` puts it on the map"""

    def __init__(self, world: World, files: list[Path], base=IDENT):
        self.world, self.base = world, base
        self.bends = raw_components(files, SPLINE, lambda export: export.get("Type") == SPLINE)
        self.painted = raw_components(files, "OverrideMaterials", lambda e: "OverrideMaterials" in (e.get("Properties") or {}))
        self.straight = 0  # spline meshes without parameters

    def path(self, key: str, record: dict) -> str | None:
        """None: not a mesh of the game"""
        mesh = self.world.props(key).get("StaticMesh")
        if mesh is None and record["o"].startswith("BP_WaterPlane") and key.endswith(".StaticMeshComponent0"):
            mesh = {"ObjectPath": WATER_PLANE}  # mesh comes from the blueprint default
        if not isinstance(mesh, dict) or not mesh.get("ObjectPath", "").startswith("/Game/"):
            return None
        path = mesh["ObjectPath"].rsplit(".", 1)[0]
        if DECAL_PLANE.search(path):
            path += material_tag(self.painted.get(key) or self.template(key, record))
        return path + self.bend(key) if record["t"] == SPLINE else path

    def template(self, key: str, record: dict) -> dict:
        """The component in its blueprint, for what the level leaves as it is"""
        return self.world.templates(record["o"]).get(key.rsplit(".", 1)[-1], {})

    def bend(self, key: str) -> str:
        if self.bends.get(key, {}).get("SplineParams"):
            return spline_tag(self.bends[key]["SplineParams"])
        self.straight += 1
        return ""

    def instances(self) -> Iterator[tuple[str, tuple]]:
        """(path, transform on the map)"""
        for key, record in self.world.objs.items():
            if record["t"] not in MESH_COMPONENTS and record["t"] != "EmbarkStaticMeshComponent":
                continue
            path = self.path(key, record)
            if not path:
                continue
            component = mul(self.base, self.world.world(key))
            for instance in [xform(t) for t in record.get("inst", [])] or [IDENT]:
                yield path, mul(component, instance)
