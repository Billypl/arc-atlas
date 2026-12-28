"""Landscape grass: foliage the game scatters while it runs.

Scattered here like UE does: random points, kept with probability = layer weight, not on holes or slopes steeper than
~40°, aligned to the ground, random yaw.
"""
import math

import numpy as np

from . import env
from .instancing import add_instances
from .landscape import Component, Weights
from .log import say_timed
from .map_data import grass_types
from .models import load_model
from .spot import Spot, View, new_collection

ON = env.switched("GRASS")
RANGE = env.number("GRASS_RANGE", 150)  # m, cap on the cull distance
MOST = 60000  # of one variety on one component

Transforms = tuple[np.ndarray, np.ndarray, np.ndarray]  # locations, Euler rotations, scales


class Patch:
    """A component's surface and paint, to scatter on."""

    def __init__(self, component: Component, local: np.ndarray, quads: int, weights: Weights, spot: Spot):
        self.quads, self.weights = quads, weights
        self.quad_size = np.linalg.norm(component.matrix[:3, 0]) / 100  # m
        self.center = np.linalg.inv(component.matrix) @ np.array([*spot.target, 1.0])  # of the spot, in quads
        self.grid = np.zeros((quads + 1, quads + 1, 3))  # Blender positions, for height and normal
        column, row = (np.clip(np.round(local[:, i]).astype(int), 0, quads) for i in (0, 1))
        self.grid[row, column] = component.to_world(local)

    def scatter(self, plane: np.ndarray, density: float, reach: float, random) -> tuple[np.ndarray, np.ndarray] | None:
        """(locations, normals) of plants within `reach` m of the spot; `density` per 10×10 m"""
        reach /= self.quad_size
        x0, y0 = (max(0, c - reach) for c in self.center[:2])
        x1, y1 = (min(self.quads - 1e-3, c + reach) for c in self.center[:2])
        if x0 >= x1 or y0 >= y1:
            return None
        count = min(int(density / 100 * (x1 - x0) * (y1 - y0) * self.quad_size * self.quad_size), MOST)
        if count <= 0:
            return None
        x, y = random.uniform(x0, x1, count), random.uniform(y0, y1, count)
        sample = self.weights.sample_at(x, y, self.quads)
        keep = np.hypot(x - self.center[0], y - self.center[1]) <= reach
        keep &= random.random(count) < plane[sample] / 255
        if self.weights.hole >= 0:
            keep &= self.weights.planes[self.weights.hole][sample] < 128
        return self.on_surface(x[keep], y[keep])

    def on_surface(self, x: np.ndarray, y: np.ndarray) -> tuple[np.ndarray, np.ndarray]:
        column, row = np.floor(x).astype(int), np.floor(y).astype(int)
        fx, fy = (x - column)[:, None], (y - row)[:, None]
        grid = self.grid
        p00, p10, p01, p11 = grid[row, column], grid[row, column + 1], grid[row + 1, column], grid[row + 1, column + 1]
        locations = p00 * (1 - fx) * (1 - fy) + p10 * fx * (1 - fy) + p01 * (1 - fx) * fy + p11 * fx * fy
        normals = np.cross(p10 - p00, p01 - p00)
        normals /= np.linalg.norm(normals, axis=1, keepdims=True) + 1e-9
        normals *= np.sign(normals[:, 2:3] + 1e-9)
        good = (normals[:, 2] > 0.75) & (np.abs(p00[:, 2]) > 0)  # slope < ~41°, inside the grid
        return locations[good], normals[good]


def scales(variety: dict, count: int, random) -> np.ndarray:
    x = random.uniform(*variety["scale_x"], count)
    if variety["scaling"] == "Free":
        return np.stack([x, random.uniform(*variety["scale_y"], count), random.uniform(*variety["scale_z"], count)], 1)
    if variety["scaling"] == "LockXY":
        return np.stack([x, x, random.uniform(*variety["scale_z"], count)], 1)
    return np.stack([x, x, x], 1)


def rotations(variety: dict, normals: np.ndarray, random) -> np.ndarray:
    """Tilt towards the ground normal (Euler XY from the normal), then yaw"""
    count = len(normals)
    yaw = random.uniform(0, 2 * math.pi, count) if variety["random_rotation"] else np.zeros(count)
    if not variety["align"]:
        return np.stack([np.zeros(count), np.zeros(count), yaw], 1)
    tilt_x = -np.arcsin(np.clip(normals[:, 1], -1, 1))
    tilt_y = np.arctan2(normals[:, 0], normals[:, 2])
    return np.stack([tilt_x, tilt_y, yaw], 1)


class Grass:
    def __init__(self, spot: Spot):
        self.spot = spot
        self.found: dict[View, dict[str, list[Transforms]]] = {view: {} for view in spot.views}  # by mesh

    def scatter(self, component: Component, local: np.ndarray, quads: int, weights: Weights) -> None:
        """The top view scatters over a smaller window: other points, not a subset"""
        types = grass_types(self.spot.map)
        if not ON or not types:
            return
        patch = Patch(component, local, quads, weights, self.spot)
        for view in self.spot.views:
            for i, name in enumerate(weights.names):
                if weights.planes[i].max() > 0:
                    for k, variety in enumerate(types.get(name.replace("_LayerInfo", "")) or []):
                        seed = int(component.id[:8], 16) ^ (i * 7919 + k * 104729)
                        self.add(view, variety, patch, weights.planes[i], np.random.default_rng(seed))

    def add(self, view: View, variety: dict, patch: Patch, plane: np.ndarray, random) -> None:
        reach = min(variety["end_cull"] / 100, RANGE)
        if view == "top":
            reach = min(reach, self.spot.radius / 100 + 10)
        plants = patch.scatter(plane, variety["density"], reach, random)
        if plants is None or not len(plants[0]):
            return
        locations, normals = plants
        size = scales(variety, len(locations), random)
        self.found[view].setdefault(variety["mesh"], []).append((locations, rotations(variety, normals, random), size))

    def plant(self) -> None:
        spot = self.spot
        for view, meshes in self.found.items():
            for path in meshes:
                spot.grass_users.setdefault(path, set()).add(view)
        for view, meshes in self.found.items():
            if not meshes:
                continue
            collection, count = new_collection("grass_" + view), 0
            for path, parts in meshes.items():
                # ground clutter takes the ground's colour in the game (runtime virtual texture blend)
                load_model(path, tinted=True)
                transforms = tuple(np.concatenate(values) for values in zip(*parts))
                count += add_instances(spot, "grass", path, transforms, collection)
            spot.view_only[view] += list(collection.objects)
            say_timed(f"grass {view}: {count} instances of {len(meshes)} meshes")
