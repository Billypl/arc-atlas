# ARC Atlas

A fan-made reference for ARC Raiders: what an item is needed for, how to get it, what to keep, sell or recycle, ARC machine
weak points, the big places (ARC Frigate, Fallen Emperor, Harvester), and a loot map.

It joins two earlier repositories: `arc-crafting` (with its history) and `arc-maploot` (the loot map, as a snapshot).
The rules for changing the code are in [CLAUDE.md](CLAUDE.md).

## Layout

| Folder | What is in it |
|---|---|
| `site/` | the website: Vite + TypeScript, no framework, English and Polish |
| `data/` | the JSON files the site reads, written by the pipeline and committed |
| `pipeline/wiki/` | recipes, items and icons from [arcraiders.wiki](https://arcraiders.wiki/) |
| `pipeline/datamine/` | weapon stats, ARC machines and places from the game files ([how](pipeline/datamine/EXTRACTING.md)) |
| `pipeline/exporter/` | the C# program that reads the packed game files, for both of the others ([commands](pipeline/exporter/Program.cs)) |
| `pipeline/maps/` | loot map data, map images and spot renders ([README](pipeline/maps/README.md)) |
| `pipeline/game_files.py` | the files that are not committed: where they are and how to make them again ([how](pipeline/GAME_FILES.md)) |
| `assets/` | icons, 3D models, map images and renders: links to a folder outside the repository |
| `docs/` | [details of the crafting part](docs/atlas.md) (in Polish) |

## Run it

Needs Node 20.19+ or 22.12+.

```sh
cd site
npm install
npm run dev          # the atlas at /, the loot map at /loot/
npm test             # Vitest, including the import rules
npm run build        # static site in site/dist/, without the loot map
npm run build:loot   # the same with the loot map
```

A fresh clone has no `assets/`, so it runs without icons, 3D models and map images. `python3 pipeline/wiki/fetch_data.py`
downloads the icons; the rest needs the game files.

```sh
python3 -m unittest discover pipeline/tests   # Python tests, from the repository root
```

The files that are not committed live in a folder of their own, `../arc-atlas-files`. In a new clone or git worktree run
`python3 pipeline/game_files.py link <that folder>`, and copy `data/local` from the main checkout if you need it.

## What stays out of git

- **Game assets:** map images, icons, 3D models, renders, and the raw exports they come from. They are never committed;
  [pipeline/GAME_FILES.md](pipeline/GAME_FILES.md) says how to make the same files from your own copy of the game.
- **Keys:** everything in `pipeline/datamine/keys/`, including the seed that `decrypt_cache.py` needs.
- **Positions of the Emperor's fixed machines:** they come from a GPL-3.0 repository. The full `place-models.json` lives in
  `data/local/` and only the dev server uses it; the committed one leaves the positions out.

ARC Raiders is a trademark of Embark Studios. This project is not affiliated with them.
