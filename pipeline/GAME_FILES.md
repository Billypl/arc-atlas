# Game files: kept apart, made again by scripts

What comes straight from the files of ARC Raiders (models, map images, exports) and the pictures rendered from it is
**never in this repository**. The public page does show the 3D models and the loot map:
their files are copied straight to its server. The repository has the scripts that make the same files from your
own copy of the game, and checksums to tell whether they are the same.

Numbers and names taken from the game (health, damage, loot rules) are in `data/` and are committed.

## Where they are

In one folder outside the repository, `../arc-atlas-files`, with the same paths as here. The repository has links to it, so
no script has to know about it.

```bash
python3 pipeline/game_files.py link              # links to ../arc-atlas-files, or: link <folder>
python3 pipeline/game_files.py status            # what there is, what is missing
```

`link` never moves or deletes files: when a place holds some, it stops and says which. `data/local` is the one exception,
a plain folder in the repository, because the development server doesn't give files from outside.

## Make them again

You need the game's paks and the keys (`pipeline/datamine/EXTRACTING.md` §0), .NET 10, and for pictures Blender 5.3 and a
graphics card. The numbers here belong to build 26619995; another build gives other files.

```bash
python3 pipeline/game_files.py link ~/empty-folder   # next to the old files, not over them
python3 pipeline/game_files.py steps                 # every command, in order
python3 pipeline/game_files.py make weapons machines places maps loot-tables models loot-map
python3 pipeline/game_files.py check
```

| Part | Needs | Time | The same bytes again? |
|---|---|---|---|
| `keys` | by hand | | |
| `weapons`, `machines`, `places`, `loot-tables` | keys | under a minute each | yes |
| `maps` | weapons | minutes (the cells alone about 4), 8 GB | yes |
| `models` | all of the above | under a minute | yes |
| `loot-map` | weapons, maps | a minute | yes |
| `render-input` | maps, loot-map | long, not measured; 13 GB | meshes yes; a few textures and terrain tiles differ, see below |
| `thumbnails` | render-input | minutes, graphics card | the same objects, different noise |
| `encyclopedia` | loot-map, loot-tables, thumbnails | seconds | yes |
| `pictures` | render-input | hours per map, graphics card | the same scenes, different noise |

`make` refuses to write over files that are there; `--over` allows it.

**What was tried (2026-12-28).** In an empty folder with the keys, the map export and the thumbnails copied in, `weapons`,
`machines`, `places`, `loot-tables`, `models`, `loot-map` and `encyclopedia` were made again: all the same as the ones in use,
byte for byte, and so were the files they write to `data/`. Of `maps`, a sample was made again: 108 of 1355 cells, the scan of
one map and the result for all seven; the same. Of `render-input`, 120 meshes of 5992 and 6 terrain tiles of 114: every mesh and
all the terrain shapes the same, one tile's text file with the same content in other bytes, and of 101 of their textures 98 the
same. `thumbnails` and `pictures` were not made again.

**Known differences**
- Terrain tiles: the library that reads the game changes the order of paint layers now and then, so a tile can differ.
- Textures: a map's export packs them harder than the ones in use, so `textures_again.sh` has to follow it (it is among the
  steps). After it two kinds still differ. One that both terrain and objects use has the size of whichever was exported first,
  512 or 1024. Textures with the same name were mixed up in that comparison; since then they have files of their own
  (`exporter/Textures/TextureNames.cs`).
- The scans behind the floor numbers were made with an older renderer. New scans have other raw numbers; on the two spots
  tried the floor labels were the same.
- Pictures rendered before a fix of the renderer show the old state (issue #17).

## Checksums

`save` writes a list per part to `checksums/` next to the files (the format of `sha256sum`) and one fingerprint per part to
`pipeline/gamefiles/fingerprints.json`. `check` compares with both and says which files are missing, different or new. Nothing
about the keys is saved in the repository.

After a deliberate change, such as a new build or new pictures, run `save` for that part and commit the fingerprints.

## Backup

Rendered pictures took many hours of a graphics card and can't be made again byte for byte, so they need a copy:
`pipeline/maps/scripts/backup.sh` sends the whole folder to a restic repository.

## Adding a part

One entry in `pipeline/gamefiles/catalog.py`: where the files are and the commands that make them, after everything it needs.
A new place for files goes to `LINKS` there, and its path to `.gitignore` without a slash at the end (it is a link).
