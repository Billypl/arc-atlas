"""Which level of the in-game map each spot is on.

The game's map-layer volumes decide (scripts/map_layers.py); where they don't, the level images and heights do.
"""
import base64
import heapq
import json
import sys
from pathlib import Path

import map_layers
import paths

VOLUMES_FILE = paths.CACHE / "map-layer-volumes.json"
MASKS_FILE = paths.CACHE / "level-masks.json"
# Spots outside every volume whose guessed level is wrong: map → [(x, y, z in cm, level id)].
# Stella Montis fuse box: on the same floor (40.5 m) as the backpack and salvage container 10-16 m away, both upper.
LEVEL_FIXES = {"MountainCompound": [((-2060, -10240, 4150), "underground")]}
FIX_REACH = 50  # cm
# m against the surface around: deeper than the first is underground, less deep than the second is on the surface
UNDERGROUND_FROM, SURFACE_TO = -5, -3


def read_if_there(path: Path) -> dict:
    return json.loads(path.read_text(encoding="utf-8")) if path.exists() else {}


class PlanMasks:
    """Where each level image has a drawn plan and not empty background (exporter `masks`)."""

    def __init__(self, masks: dict):
        self.masks = masks
        self.bits = {texture: base64.b64decode(m["bits"]) for texture, m in masks.items()}

    def cover(self, layers: list[dict]) -> bool:
        return all(layer["texture"] in self.masks for layer in layers)

    def has_plan(self, widget: dict, layer: dict, p: list) -> bool:
        """True when a third of the 3×3 cells around the spot are drawn"""
        m, bits, rect = self.masks[layer["texture"]], self.bits[layer["texture"]], layer["rect"]
        u = ((p[0] - widget["pos"][0]) / widget["size"][0] - rect[0]) / rect[2]
        v = ((p[1] - widget["pos"][1]) / widget["size"][1] - rect[1]) / rect[3]
        if not (0 <= u <= 1 and 0 <= v <= 1):
            return False
        cx, cy = min(m["w"] - 1, int(u * m["w"])), min(m["h"] - 1, int(v * m["h"]))
        drawn = 0
        for y in range(max(0, cy - 1), min(m["h"], cy + 2)):
            for x in range(max(0, cx - 1), min(m["w"], cx + 2)):
                i = y * m["w"] + x
                drawn += (bits[i >> 3] >> (7 - (i & 7))) & 1
        return drawn >= 3


def nearest(spots: list, among: list[int], p: list, count: int) -> list[int]:
    return heapq.nsmallest(count, among, key=lambda j: (spots[j][0] - p[0]) ** 2 + (spots[j][1] - p[1]) ** 2)


def by_depth(spots: list, plans: list[list[bool]], levels: list, underground: int) -> None:
    """Fills in the levels a map with an underground can tell from its plan and from the depth under the surface."""
    surface = 1 - underground
    for i, plan in enumerate(plans):
        if not plan[underground]:
            levels[i] = surface  # the underground plan is complete: no plan there, not underground
    on_surface = [i for i, level in enumerate(levels) if level == surface]
    for i, p in enumerate(spots):
        if levels[i] is not None:
            continue
        heights = sorted(spots[j][2] for j in nearest(spots, on_surface, p, 8))
        depth = (p[2] - heights[len(heights) // 2]) / 100
        if depth < UNDERGROUND_FROM:
            levels[i] = underground
        elif depth > SURFACE_TO:
            levels[i] = surface


def by_neighbours(spots: list, levels: list) -> list[int]:
    """The rest take the level of the nearby decided spot whose height is closest."""
    decided = [i for i, level in enumerate(levels) if level is not None]
    out = []
    for p, level in zip(spots, levels):
        if level is None:
            gaps: dict[int, float] = {}
            for j in nearest(spots, decided, p, 12):
                gaps[levels[j]] = min(gaps.get(levels[j], 1e12), abs(spots[j][2] - p[2]))
            level = min(gaps, key=gaps.get) if gaps else 0
        out.append(level)
    return out


def guess_levels(masks: PlanMasks, widget: dict, layers: list[dict], spots: list) -> list[int]:
    """Fallback when the game's volumes do not decide: worked out from the level images and heights.
    1. the plan is drawn under the spot on one level image only: that level;
    2. maps with an underground: a spot more than 5 m below the surface spots around it is underground, one at most
       3 m below is on the surface (the underground plans sit under drawn surface, so 1. rarely decides there);
    3. the rest: the level of the nearby decided spot whose height is closest.
    Against the volumes this gets about 80% right on Stella Montis (floors interleave in height). See docs/PIPELINE.md."""
    if not masks.cover(layers):
        print("  no level masks (run: build_data.py): every spot on the first level", file=sys.stderr)
        return [0] * len(spots)
    plans = [[masks.has_plan(widget, layer, p) for layer in layers] for p in spots]
    levels = [plan.index(True) if sum(plan) == 1 else None for plan in plans]
    underground = next((k for k, layer in enumerate(layers)
                        if layer["id"] == "underground" and layer["texture"].lower().endswith("underground")), None)
    if underground is not None:
        by_depth(spots, plans, levels, underground)
    return by_neighbours(spots, levels)


def fixed_level(mid: str, p: list) -> str | None:
    return next((level for at, level in LEVEL_FIXES.get(mid, []) if max(abs(a - b) for a, b in zip(p, at)) < FIX_REACH), None)


class Levels:
    def __init__(self):
        self.volumes, self.masks = read_if_there(VOLUMES_FILE), PlanMasks(read_if_there(MASKS_FILE))

    def from_volumes(self, volumes: list[dict], p: list) -> str | None:
        """The layer the in-game map shows to a player standing there: underground wins where both kinds overlap; on
        maps with underground volumes only, outside them is the "map" layer. None: outside, on a map with both kinds."""
        inside = {v["layer"] for v in volumes if map_layers.inside(v, p)}
        if "underground" in inside:
            return "underground"
        both = {v["layer"] for v in volumes} == {"underground", "map"}
        return "map" if inside or not both else None

    def assign(self, mid: str, widget: dict, layers: list[dict], spots: list) -> list[int]:
        """Index into `layers` for every spot. Spots outside every volume on a map with both kinds (18 on Stella
        Montis) and maps without volume data fall back to guess_levels()."""
        if len(layers) < 2:
            return [0] * len(spots)
        volumes = self.volumes.get(mid)
        if not volumes:
            print("  no map-layer volumes (run: build_data.py): levels guessed", file=sys.stderr)
            return guess_levels(self.masks, widget, layers, spots)
        index = {layer["id"]: k for k, layer in enumerate(layers)}
        known = [self.from_volumes(volumes, p) for p in spots]
        if None not in known:
            return [index[level] for level in known]
        guessed = guess_levels(self.masks, widget, layers, spots)
        print(f"  {known.count(None)} spots outside every map-layer volume: levels guessed", file=sys.stderr)
        named = [level or fixed_level(mid, p) for level, p in zip(known, spots)]
        return [guess if level is None else index[level] for level, guess in zip(named, guessed)]
