"""Meshes that older pictures show as plain grey plates and that are left out, or drawn with their own material, by now."""
import re

FIRST = re.compile(r"(1M_Cube|SM_DecalMesh_01(_[A-Z])?)(\W|$)")  # fixed on 2026-12-28
LATER = re.compile(  # fixed on 2026-12-30
    r"(SM_DecalMesh_(02(_[A-Z])?|\d_1_\w+)|SM_DecalSplinePlane\w*|SM_POI16_Auxiliary_Spillway_Decal_01)(\W|$)"
    r"|SM_LightGeo_(Cube|Plane)_"
)


def old_plate(name: str) -> str | None:
    """The fix that this mesh (or object) was waiting for: grey, plates or none"""
    if FIRST.match(name):
        return "grey"
    return "plates" if LATER.match(name) else None


def without_level_material(path: str) -> str:
    """Older scenes did not say which material the level gives a plate (#0=…)"""
    plain = path.partition("#")[0]
    return plain if old_plate(plain.rsplit("/", 1)[-1]) else path
