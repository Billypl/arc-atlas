#!/usr/bin/env python3
"""The whole data pipeline in one go (python3 pipeline/maps/scripts/build_data.py): game files → public/data.

    python3 scripts/build_data.py [--game] [--force]

Steps, each skipped when its output is newer than its inputs (--force runs them all):
  1. textures  exporter `textures`: in-game map images → public/maps/*.webp + materials.json. Needs the game paks and
               keys (ARC_PAKS, ARC_KEYS); only with --game or when public/maps/materials.json is missing.
  2. items     exporter `items`: items, the socket containers they can appear in, icons → cache/items-raw.json,
               public/icons. Needs the paks too; only with --game or when the export is missing.
  3. masks     exporter `masks`: where each level image has a drawn plan → cache/level-masks.json (level fallback).
  4. volumes   scripts/map_layers.py: the game's map-layer volumes → cache/map-layer-volumes.json.
  5. import    scripts/import_data.py: <datamine out>/maploot/*.json + the above → public/data.
The datamine output comes from pipeline/datamine (`map_loot.py build`, see its EXTRACTING.md); scripts/paths.py finds it,
or set ARC_DATAMINE_OUT.
"""
import argparse
import shutil
import subprocess
import sys
from pathlib import Path

import paths

ROOT = paths.ROOT
MAPS_PUB = ROOT / "public/maps"


def newest(*ps):
    ts = [p.stat().st_mtime for p in ps if p.exists()]
    return max(ts) if ts else 0


def stale(out, *inputs):
    return not out.exists() or out.stat().st_mtime < newest(*inputs)


def run(name, cmd):
    print(f"== {name}: {' '.join(str(c) for c in cmd)}", flush=True)
    subprocess.run([str(c) for c in cmd], cwd=ROOT, check=True)


def dotnet():
    d = shutil.which("dotnet") or Path.home() / ".dotnet/dotnet"
    if not Path(d).exists():
        sys.exit("dotnet not found (needed by the exporter): install it or put it on PATH")
    return d


def main():
    ap = argparse.ArgumentParser(description=__doc__.split("\n")[0])
    ap.add_argument("--game", "--textures", action="store_true",
                    help="re-export from the game paks: map images and items (after a game update)")
    ap.add_argument("--force", action="store_true", help="run every step even when its output is up to date")
    a = ap.parse_args()

    mats = MAPS_PUB / "materials.json"
    if a.game or not mats.exists():
        run("textures", [dotnet(), "run", "--project", "../exporter", "--", "textures"])
    else:
        print("== textures: kept (public/maps exists; --game re-exports)")

    items = paths.CACHE / "items-raw.json"
    if a.game or not items.exists():
        run("items", [dotnet(), "run", "--project", "../exporter", "--", "items"])
    else:
        print("== items: kept (cache/items-raw.json exists; --game re-exports)")

    masks = paths.CACHE / "level-masks.json"
    if a.force or stale(masks, mats, *MAPS_PUB.glob("*.webp")):
        run("masks", [dotnet(), "run", "--project", "../exporter", "--", "masks"])
    else:
        print("== masks: up to date")

    maps = paths.maps_dir()
    vols = paths.CACHE / "map-layer-volumes.json"
    if not maps.is_dir():
        sys.exit(f"no map cells in {maps}: run the export in pipeline/datamine, or set ARC_DATAMINE_OUT")
    # a re-export rewrites the map cells in place (no directory mtime change), and map_loot.py build runs with it:
    # the maploot files stand in for them
    if a.force or stale(vols, *maps.iterdir(), *paths.maploot_dir().glob("*.json"), ROOT / "scripts/map_layers.py"):
        run("volumes", [sys.executable, "scripts/map_layers.py", maps])
    else:
        print("== volumes: up to date")

    run("import", [sys.executable, "scripts/import_data.py", paths.maploot_dir()])


if __name__ == "__main__":
    main()
