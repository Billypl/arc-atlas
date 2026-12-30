"""Meshes that are in the map data but that nobody sees in the game."""
import re

# 1M_Cube: invisible quest volumes (BP_Quest_*, up to 145 m long), rendered as grey walls on Blue Gate.
# SM_DecalMesh_01*: flat decals (leaks, road stripes, moss). Their material is an override in the level, which the scenes
# don't carry: with the engine's placeholder material they were plain grey plates over walls and roads
HIDDEN = re.compile(r"/(1M_Cube|SM_DecalMesh_01(_[A-Z])?)(#|$)")


HIDDEN_NAME = re.compile(r"1M_Cube|SM_DecalMesh_01(_[A-Z])?(\W|$)")


def is_hidden_name(name: str) -> bool:
    """The same for the name of an object"""
    return bool(HIDDEN_NAME.match(name))


def is_hidden(path: str) -> bool:
    return bool(HIDDEN.search(path))
