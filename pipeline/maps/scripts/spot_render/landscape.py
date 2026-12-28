"""Landscape components (proxies) around a spot: their files and the ones a spot needs."""
import json
import math
import re
from collections import Counter
from pathlib import Path

import numpy as np

import ground_layers
from blender.assets import ASSETS, asset_id
from blender.space import POINT_SCALE, ue_matrix

from . import env
from .map_data import far_scene
from .spot import Spot

# Scene files list the proxies whose origin (a corner) is within 300 m, but a proxy is ~252 m wide, so a spot near a
# proxy's far edge missed its own tile (37 of 1099 TheDam scenes) or one next to it (501): the blurry far-background LOD
# showed instead. LAND_REACH (cm, 0 = the scene's list only) adds every proxy whose square lies within that distance
REACH = env.number("LAND_REACH", 8000)


class Component:
    def __init__(self, listed: dict, map_id: str):
        self.map, self.proxy, self.numbers = map_id, listed["proxy"], listed["matrix"]
        self.matrix = ue_matrix(self.numbers)
        self.id = asset_id(f"{listed['pkg']}|{listed['proxy']}")
        meta = self.file(".json")
        self.meta = json.loads(meta.read_text(encoding="utf-8")) if meta.exists() else {}
        self.layers: list[dict] = self.meta.get("layers") or []

    def file(self, extension: str) -> Path:
        return ASSETS / "l" / (self.id + extension)

    def to_world(self, local: np.ndarray) -> np.ndarray:
        """Vertices (x, y in quads) → Blender"""
        return ((self.matrix[:3, :3] @ local.T).T + self.matrix[:3, 3]) * POINT_SCALE

    def color_uv(self, local: np.ndarray) -> np.ndarray | None:
        """Place of the vertices on the component's tile of the colour map; None without one"""
        tile = re.search(r"_x(\d+)_y(\d+)", self.meta.get("color") or "")
        base = self.meta.get("sectionBase")
        if not tile or not base:
            return None
        origin = ground_layers.ORIGIN.get(self.map, (0, 0))
        size = ground_layers.TILE
        return np.stack([(base[i] + local[:, i] - (int(tile[i + 1]) + origin[i]) * size) / size for i in (0, 1)], 1)


class Weights:
    """How much of each paint layer lies on a component: one 0-255 picture per layer."""

    def __init__(self, component: Component):
        data = component.file(".w.bin").read_bytes()
        self.side, count = (int(n) for n in np.frombuffer(data, np.uint32, 2))  # samples along the edge
        self.names = [layer["name"] for layer in component.layers]
        planes = np.frombuffer(data, np.uint8, self.side**2 * count, 8).reshape(count, -1)
        if component.map != "TheDam_02":  # approved with the layers averaged; stacked, its river beds lose most stones
            planes = ground_layers.stack(self.names, planes)
        self.planes = planes
        self.hole = next((i for i, name in enumerate(self.names) if "Visibility" in name), -1)

    def sample_at(self, x: np.ndarray, y: np.ndarray, quads: int) -> np.ndarray:
        """Index of the nearest sample; x, y in quads"""
        column, row = (np.clip(np.round(v / quads * (self.side - 1)).astype(int), 0, self.side - 1) for v in (x, y))
        return row * self.side + column

    def strongest(self, count: int) -> list[int]:
        """The layers that cover most, without the holes"""
        sums = [-1 if i == self.hole else int(plane.sum()) for i, plane in enumerate(self.planes)]
        ranked = sorted(((total, i) for i, total in enumerate(sums)), reverse=True)
        return [i for total, i in ranked[:count] if total > 0]


def read_weights(component: Component) -> Weights | None:
    return Weights(component) if component.layers and component.file(".w.bin").exists() else None


def proxy_size(far: dict) -> float:
    """cm"""
    edges = sorted({c["matrix"][12] for c in far.get("landscape") or []})
    return min((b - a for a, b in zip(edges, edges[1:]) if b - a > 1), default=25200)


def near_components(spot: Spot) -> list[Component]:
    listed = list(spot.landscape)
    far = far_scene(spot.map)
    if REACH > 0 and far:
        have, size = {c["proxy"] for c in listed}, proxy_size(far)

        def gap(start: float, at: float) -> float:
            return max(start - at, 0, at - start - size)

        for c in far.get("landscape") or []:
            distance = math.hypot(gap(c["matrix"][12], spot.target[0]), gap(c["matrix"][13], spot.target[1]))
            if c["proxy"] not in have and distance <= REACH:
                listed.append(c)
    return [Component(c, spot.map) for c in listed]


def base_ground(components: list[Component]) -> str | None:
    """Texture for unpainted terrain: the most used fine/dirt layer of the spot's components"""
    used = Counter(layer["texture"] for c in components for layer in c.layers
                   if layer.get("texture") and re.search("Fine|Dirt_Layer", layer["name"]))
    return used.most_common(1)[0][0] if used else None
