"""Meshes that are in the map data but that nobody sees in the game."""
import re

# 1M_Cube: invisible quest volumes (BP_Quest_*, up to 145 m long), rendered as grey walls on Blue Gate.
# SM_DecalMesh_* and similar: flat decals (leaks, road stripes, moss). scene.py adds the material of the level to their path (#0=…);
# without one they have the engine's placeholder and were plain grey plates over walls and roads.
# SM_LightGeo_Cube, _Plane: volumes of fog and light. Rendered, they were bare walls around the spots in the Emperor
PLANES = r"SM_(DecalMesh_(0[12](_[A-Z])?|\d_1_\w+)|DecalSplinePlane\w*|POI16_Auxiliary_Spillway_Decal_01)"
HIDDEN = re.compile(rf"/(1M_Cube(#|$)|{PLANES}(#(?!0=)|$)|SM_LightGeo_(Cube|Plane)_)")


def is_hidden(path: str) -> bool:
    return bool(HIDDEN.search(path))
