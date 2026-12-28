# Loot map data

Data, map images and spot renders for the loot map (`site/src/features/loot-map/`, served at `/loot/`): raider caches, baskets, backpacks, husks and containers in the environment,
with positions and spawn rules extracted from the game files.

```bash
python3 pipeline/maps/scripts/build_data.py   # the whole data pipeline: game files → assets/loot/data
```

It runs every step whose output is older than its inputs:
1. Map textures → `public/maps`, and 2. items (which socket containers each can appear in, icons) → `cache/`,
   `public/icons`. Only on the first run, or after a game update with `--game`, because they need
   the game paks and keys.
3. Level masks → `cache/`.
4. The game's map-layer volumes → `cache/`.
5. The import of `map_loot.py`'s output → `public/data`.

Paths are relative to `pipeline/maps/`; `public/` there is a link to `assets/loot/`. The datamine output is
`pipeline/datamine/out`, or set `ARC_DATAMINE_OUT`. `--force` reruns every step.

Sources:

- **Points and spawn rules** — `map_loot.py` in `pipeline/datamine` (code in `maploot/`; section 6 of `EXTRACTING.md`).
- **Textures** — `../exporter/` (CUE4Parse). The AES key, `.usmap` and Oodle/Zlib libraries come from `ARC_KEYS`,
  the paks from `ARC_PAKS`; both default to the frozen copy of build 26619995 (`/mnt/d/ArcRaiders-backup/build-26619995`).
- **Layer placement** — `MapOuter` / `UndergroundOuter` in `MI_UI_InGameMap_*` is a rectangle (x, y, width, height)
  inside the `DA_*_MapWidgetMetaData` square; a world point (X, Y) → `u = (X − pos.x) / size.x`, `v = (Y − pos.y) / size.y`.

`public/maps` and `public/data` are game assets — generated locally, not committed.

## Reading the map

- **Shape = family, colour = item.** Caches ◆, raider containers ■, ARC machines ▲, ARC husks ▼, buried and snow
  piles ●, stations and lockers ✚, environment containers as small dots. Item colours are fixed across maps.
  The first visit shows only caches and raider containers; each category row has an *only* action, the summary a
  *reset* back to that default. The **?** button holds the legend.
- **Rolled each round** — spawners. Marker brightness = the chance something spawns there in the selected round variant.
  Clicking one highlights its whole pool (the game rolls min–max spawners from it); a thin yellow outline marks
  spawners in competing branches of a k-of-n node (e.g. Extractor clusters: 7–8 of 13). A light ring = only
  during a map condition.
- **Fan of dots joined by lines** — one spawner with several points: the object appears at exactly one of them.
  Fans are drawn from zoom 1 up, or for the selected spawner and its pool.
- **Always placed** — Baron husks, field depots, snow piles (only in their round variant).
- **Containers in the environment** — sockets in furniture and equipment; these are possible spots, the
  `LootPlacementLimiter` caps are not modelled yet.

- **Levels** (Stella Montis floors, Spaceport and Blue Gate undergrounds): each spot belongs to the level the
  in-game map shows there (the game's map-layer volumes). Spots on other levels are **dashed outlines**; dashed
  means nothing else. Selecting one switches to its level.

## Links with the rest of the atlas

- **Item page → map:** `assets/loot/data/spots.json` lists how many possible spots each item has on each map; the item
  page shows them and links to `loot/#<map>/i=<item>`.
- **Map → item page:** a picked item links to its atlas page. `items.json` carries `atlas` only for items the atlas has.

Items are matched by the slug of their English name.
