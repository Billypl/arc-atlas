#!/usr/bin/env python3
"""Copies the `map_loot.py build` output (pipeline/datamine) into public/data, slimmed down.

    python3 scripts/import_data.py [path to out/maploot]
    (usually run by scripts/build_data.py, which first refreshes the cache/ inputs below)

Input:  <maploot>/<Map>.json (default: <datamine out>/maploot, see scripts/paths.py)
        public/maps/materials.json (from the exporter: textures and their rectangles)
        cache/map-layer-volumes.json (scripts/map_layers.py: the game's volumes that switch the map level)
        cache/level-masks.json (exporter `masks`: where each level image has a drawn plan; fallback)
        cache/items-raw.json (exporter `items`: items and the socket containers they can appear in)
        <datamine out>/i18n/items.json (item names in every language)
        <repo>/data/data.json (item names of the Crafting Atlas; optional: without it nothing links to the atlas)
Output: public/data/index.json, public/data/<Map>.json, public/data/items.json,
        public/data/spots.json (for the atlas: item page → possible spots on each map, see spots_for_atlas)
The code is in loot_data/.
"""
import json
import sys
from pathlib import Path

import paths
from loot_data.items import link_to_atlas, load_items, spots_for_atlas
from loot_data.levels import Levels
from loot_data.maps import slim_map

DST = paths.ROOT / "public/data"
ORDER = ["TheDam_02", "Spaceport_01", "BuriedCity_01", "TheBlueGate_01", "RivenTides_01", "FrozenTrail_01", "MountainCompound"]


def atlas_map_names() -> dict[str, dict]:
    """Map names as the atlas shows them (places.json), so a link opens a map with the same name. map_loot.py
    calls FrozenTrail_01 "Frozen Trail"; the atlas, like the item names ("Pendola Pass Observatory Key"), Pendola Pass."""
    f = paths.DATA / "places.json"
    return json.loads(f.read_text(encoding="utf-8")).get("maps", {}) if f.exists() else {}


def write(name: str, data, **how) -> None:
    (DST / name).write_text(json.dumps(data, ensure_ascii=False, **how), encoding="utf-8")


def write_small(name: str, data) -> None:
    write(name, data, separators=(",", ":"))


def count_spots(out: dict, counts: list[dict[str, int]]) -> None:
    """Adds the map's points to item → map → possible spots."""
    for g in out["groups"]:
        for k in g.get("can", []):
            counts[k][out["map"]] = counts[k].get(out["map"], 0) + len(g["points"])


def index_entry(out: dict) -> dict:
    return {"map": out["map"], "name": out["name"], "points": sum(len(g["points"]) for g in out["groups"]),
            "spawners": len(out["spawners"])}


def import_maps(src: Path, place: list[list[dict]], counts: list[dict[str, int]]) -> list[dict]:
    """Writes every map found in `src`; returns the entries of index.json."""
    index, names, levels = [], atlas_map_names(), Levels()
    for mid in ORDER:
        f = src / f"{mid}.json"
        if not f.exists():
            print(f"missing {f}", file=sys.stderr)
            continue
        data = json.loads(f.read_text(encoding="utf-8"))
        out = slim_map(data, names.get(mid, data["name"]), place, levels)
        count_spots(out, counts)
        write_small(f"{mid}.json", out)
        index.append(index_entry(out))
        print(f"{mid}: {index[-1]['points']} points, {len(out['spawners'])} spawners, {len(out['pools'])} pools, layers "
              f"{[l['texture'] for l in out['layers']]}")
    return index


def main(src: Path) -> None:
    DST.mkdir(parents=True, exist_ok=True)
    items, place = load_items()
    link_to_atlas(items)
    counts: list[dict[str, int]] = [{} for _ in items]
    index = import_maps(src, place, counts)
    if not index:
        sys.exit(f"no map data in {src}: pass the path to map_loot.py's output")
    spots = spots_for_atlas(items, counts)
    write("index.json", index, indent=1)
    write_small("items.json", items)
    write_small("spots.json", spots)
    if items:
        print(f"items: {len(items)} that can appear in socket containers, {sum(map(bool, counts))} of them on the maps, "
              f"{len(spots)} linked with the Crafting Atlas")


if __name__ == "__main__":
    main(Path(sys.argv[1]) if len(sys.argv) > 1 else paths.maploot_dir())
