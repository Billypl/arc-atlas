"""Meshes around the spot."""
import re

import numpy as np

from .log import clock
from .map_data import far_scene
from .placing import Placer, box_distance
from .spot import Spot, new_collection

BIGGEST = 60000  # cm, building size: the cloud dome and backdrop islands have bounds around the whole map


def is_sky_dome(spot: Spot, path: str) -> bool:
    """A closed grey sphere, one per weather: no sky, and the shade went black (the Dam was approved with it)"""
    return "StaticClouds" in path and not spot.is_dam


def add_near_meshes(spot: Spot, placer: Placer) -> None:
    near = new_collection("near")
    highest = spot.target[2] + 250

    def in_reach(low: np.ndarray, high: np.ndarray, _) -> bool:
        return box_distance(low, high, spot.target) <= spot.radius

    def for_top_only(low: np.ndarray, high: np.ndarray, _) -> bool:
        """The top view leaves out near meshes starting more than 2.5 m above the spot; with both views they are built,
        and hidden for the top shot"""
        return in_reach(low, high, _) and low[2] <= highest

    keep = for_top_only if spot.views == ["top"] else in_reach
    for path, matrices in spot.meshes.items():
        if not is_sky_dome(spot, path):
            placer.place(path, matrices, keep, near)
    clock.phase("near_meshes")
    # big meshes (buildings, the dam) have origins far from the spot, so the per-spot list misses them even when their
    # bounds reach it (interiors lost their floors); take those from the map-wide big-mesh list
    for path, matrices in far_scene(spot.map).get("meshes", {}).items():
        if not re.search("StaticClouds|Backdrop", path):
            placer.place(path, matrices, lambda low, high, m: keep(low, high, m) and max(high - low) < BIGGEST, near)
    clock.phase("big_meshes")
