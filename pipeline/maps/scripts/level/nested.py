"""Levels placed in a map (LI_*): rooms that the map file itself doesn't hold, such as the inside of the Emperor."""
from collections.abc import Iterator
from dataclasses import dataclass
from pathlib import Path

from maploot.files import asset_file
from maploot.level import BASE_LAYERS
from maploot.scan import sublevel
from maploot.world import World


@dataclass
class NestedLevel:
    name: str
    base: tuple  # its transform on the map
    data: dict
    files: list[Path]
    always: bool  # False: the game picks some of them for a round (the routes of the Emperor share one place)


def asset_of(record: dict) -> str | None:
    reference = record["p"].get("CookedWorldAsset") or record["p"].get("LevelInstance")
    return reference.get("AssetPathName") if isinstance(reference, dict) and not record["o"] else None


def nested_levels(data: dict, world: World) -> Iterator[NestedLevel]:
    """Without those of other rounds (the crashed frigate)"""
    for key, record in world.objs.items():
        asset = asset_of(record)
        layers = data["cell_layers"].get(record.get("f", ""), [])
        if not asset or not BASE_LAYERS.issuperset(layers):
            continue
        level = sublevel(asset, set())
        if level:
            yield NestedLevel(asset.rsplit(".", 1)[-1], world.actor_root(key), level, [asset_file(asset)],
                              record["t"] != "LevelInstanceSpawner")
