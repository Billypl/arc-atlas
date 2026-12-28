# Handoff: ARC Raiders loot map + path-traced spot renders

> Written in the former arc-maploot repo. Paths like `scripts/`, `public/` and `scenes/` are relative to
> `pipeline/maps/`; the viewer is now `site/src/features/loot-map/`.

State as of 2026-12-13. Read this file first, then:
- `docs/PIPELINE.md`: the full recipe, with every step, trick and dead end, plus a checklist for other UE games.
- `docs/RENDER_SPEEDUP.md`: render timing, measurements and what was tried.

## What this is

- The loot map is a Vite + Leaflet viewer of loot spots on ARC Raiders maps. The UI is in English.
- Each spot gets two renders, eye level and from above. They are rebuilt from the game files and path-traced in
  Blender Cycles. The loot object itself stands on each point, painted magenta, with a beam above it.
- Data extraction (map_loot, datamine) lives in `pipeline/datamine`.
- The C# exporter for meshes, landscape and JSON dumps is `../exporter/`, shared with the wiki data (`../datamine/`).

## Rules the user set (keep them)

1. **Never start a full export or render** until the user explicitly says so. That covers `scripts/render_map.sh`,
   `exporter meshes` over a whole map, and `shoot_blender.sh` or `bench/run.py` over all scenes. Sample runs are
   fine: `scripts/bench/sample74.txt` or a few spots.
2. **After every bigger renderer change,** render a sample and show it.
3. **Critical image changes get a before/after page.**
   - Holding an image swaps it with the other version.
   - Every image has a caption under it: what changed and what the change does not cover.
   - Images must open full screen with zoom. The user complained twice about pages without it.
4. **Commit as you go.** Tag approved looks (`look-vN`).
5. **Record what you learn:** steps and tricks in `docs/PIPELINE.md`, timings in `docs/RENDER_SPEEDUP.md`.
6. **Minimise render time.** Don't stop at "good enough"; go phase by phase and measure each change.
7. **Language:** replies to the user are in Polish; code, docs and UI are in English.

## Current state

### Renderer defaults

All of these can be overridden by env variables; see PIPELINE §6b.

- **Loot models are on** when `scenes/_thumbs/thumbs.json` exists. `LOOT=off` turns them off.
  - **Manifest source:** `scripts/thumb_list.py` builds it (PIPELINE §6c). `scenes/` is gitignored.
  - **Point rotations:** `scripts/spot_xforms.py <Map>` writes `scenes/<Map>/_xforms.json`. **It exists only for
    TheDam_02.** A map without it renders without models and prints a warning.
- **Highlight:** `HILITE=tint`, `HILITE_COLOR=ff2bd6` (magenta).
  - The glow is seen by the camera only, so it does not light the room.
  - `MARKERS=beam` drops the ring where a model stands. Points without a model keep the beam and the ring.
  - **Chosen by the user on 2026-12-12.** Rejected: the outline, the rim glow (depends on the view angle and blows
    out in sun) and ring-only.
- **Camera search:**
  - Each point scores 0 when out of the frame, ½ when in the frame but hidden, 1 when clearly visible.
  - `BLOCK_STRICT`; `HIT_W` 100.
  - The camera keeps 2 m from every point.
  - Spots spread over more than 12 m aim the eye view at the densest cluster.
- **X-ray:** 0.5 in the eye view, none in the top view.
- **Road cut:** a road or bridge roof is cut only within 10 m of the spot (`CUT_R`).
- **Unpainted terrain** uses the spot's most common dirt layer texture.
- **Render settings:** 64 spp, 3 jobs, batches of 8.

### Review status

- **Rounds 1–3 are done in code. The user has not approved round 3 yet.**
- **Round-3 review page** (not public):
  - Each item shows round 2 next to now, with captions on changes and limits.
  - A second section is a regression grid of the other 140 shots of the 74-spot sample.
  - The "now" images are that sample rendered with today's defaults on 2026-12-12.
- **Partly fixed or regressed** (tell the user; they may want fixes):

  | Shot | Problem |
  |---|---|
  | 156 eye | Shows only the cluster of 5 of 15 points; a prop near the camera covers the lower middle. |
  | 124 top | A pale sliver where the 10 m cut crosses the road embankment. |
  | 126 eye | Both points are in the frame, but the right container is behind cabinets (beam only). |
  | 155 eye | **Worse than round 2:** a trunk fills half the frame and one beam is visible instead of six. Caused by the cluster aim. |
  | 52 of the other 140 shots | The camera moved. Mostly better in a spot check. |

- **Still open from earlier rounds:**
  - 131 eye: thicket in front of the camera.
  - 160 top: full canopy.
  - ~660 projected decals (cracks, drains, wall damage) are not exported. Only 18 mesh decals render.

### Speed (measured 2026-12-13; details in the last section of RENDER_SPEEDUP.md)

- **11.2 s per shot** on the 74-spot sample, so TheDam_02 at 1652 shots ≈ 5.1 h. For comparison, round 3 was
  15.1, Phase 5 was 11.0 (without loot models).
- Done on 2026-12-13, each measured:
  - the batch leak (cut-away into every cached material) → output identical;
  - `scripts/raycast.py` instead of `scene.ray_cast` (~70× faster rays) → same decisions on 72 of 74 spots,
    noise-level changes elsewhere (worst PSNR 33.7 dB, same framing); `RAYCAST=scene` gives the old path;
  - AE probe read with OpenImageIO (no second Cycles sync).
- CPU work per shot fell from ~22 to ~5 s of process time. The GPU is now busy 92 % of the time. Its floor is
  ≈ 10.3 s per shot, so further gains need less GPU work:
  - OptiX: fails under WSL2 (error 7804), would need native Windows Blender. Not tested.
  - Phase 4 options (samples, adaptive threshold): change the look, need the user's approval.
  - A 4th job: 7.0 GB RSS per process now, 4 × 7 of 30 GB is too tight.
- **Benchmark from a frozen copy** of the renderer (`--script scripts/_bench_<tag>.py`), see PIPELINE §6b.

### Viewer and data

- **Viewer shots:** the info card shows `public/shots/<Map>/<id>.<eye|top>.jpg`.
  - The 74 TheDam_02 shots there predate rounds 2 and 3 (`public/shots/TheDam_02/blender.txt`).
  - Refresh them with `FORCE=1` once round 3 is approved.
- **Dev server:** `npm run dev` in `site/`, then `/loot/`.
- **Only TheDam_02 is prepared:** lighting, far background, grass, ~1100 scenes, all meshes, `_xforms.json`.
- **The other 6 maps** (Spaceport, Buried City, Blue Gate, Riven Tides, Frozen Trail, Stella Montis) have no 3D
  data yet. Each needs:
  - the `render_map.sh` steps;
  - `spot_xforms.py`;
  - checks of lighting presets, grass layer names and map-specific details.

## How to run things

```sh
cd pipeline/maps
B=~/opt/blender-5.3.0-linux-x64/blender          # Blender 5.3 tarball; CUDA (OptiX fails under WSL2, error 7804)

# one shot of one scene
$B -b --factory-startup -P scripts/blender_render.py -- scenes/TheDam_02/ActorSpawner_71.json eye /tmp/x.jpg [samples]

# sample run with timing (run.py sets PROF=1; renderer env knobs pass through)
python3 scripts/bench/run.py scripts/bench/sample74.txt /tmp/out --views both --batch 8 --jobs 3 --ext jpg
#   ~37 min for 148 shots. For variants in zsh write  env ${=e} python3 …  (zsh does not word-split $e)

# point rotations for loot models (per map, seconds)
python3 scripts/spot_xforms.py TheDam_02

# viewer shots (resumable; FORCE=1 to redo)
scripts/shoot_blender.sh scenes/TheDam_02/ActorSpawner_71.json …

# whole map (ASK FIRST — hours)
scripts/render_map.sh TheDam_02
```

- **Timing breakdown:** `scripts/bench/phases.py <dir> [<dir> …]` sums the `PROF` phases of batch runs into
  process seconds per shot, side by side; `scripts/bench/decisions.py <a> <b>` lists spots whose camera, x-ray,
  indoor or unroofing decisions differ. `scripts/bench/summary.py` does not parse batch logs. Read the `PROF` and `PROFR` lines
  in `<out>/log/batch*.txt` instead.
  - Path-trace time is the span from a `PROFR … pathtrace` line to the next `finished` line.
  - `PROFR` timestamps are relative to the process start.
  - Cumulative `PROF` sums drift in batches. Pair each `render` and `ae_prerender` phase with its own
    pathtrace/finished interval, in order.
- **Image comparison:**
  - `scripts/bench/compare.py` gives PSNR/SSIM. Run it with Blender's Python, which has numpy.
  - For a quick check: `compare -metric AE -fuzz 20% a.jpg b.jpg null:`. More than ~10 % of pixels differing
    means the camera moved.
- **Debug a camera choice:** `DEBUGCAM=1 NORENDER=1 SAVE_BLEND=/tmp/x.blend …` prints the candidates and the
  visibility of each point.
- **Pitfall:** piping into `montage` with `xargs` puts the output file first. Once it overwrote an input render.
  Pass the file list explicitly.

## Key files

| File | Role |
|---|---|
| `scripts/blender_render.py`, `spot_render/` | the renderer (scene build, loot models, materials, lights, camera, x-ray, AE, grade); its modules: PIPELINE §6b |
| `scripts/spot_xforms.py` | per-point 3×3 rotations for loot models (`_xforms.json`) |
| `scripts/scene.py` | spot scenes (`<Map> spawn|placed|far|<id>|x,y,z`), lights from umap + BP templates |
| `scripts/lighting.py`, `grass.py`, `emissive.py` | map lighting preset, grass types per paint layer, emissive MI table |
| `scripts/bench/` | `run.py` (timed sample runs), `compare.py`, `summary.py`, `cprof.py`, `sample74.txt`, `samples.txt`, `cluster.txt` |
| `scripts/shoot_blender.sh`, `render_map.sh` | viewer shots, full per-map chain |
| `scripts/lookdev/` | sample sheet scripts and spot lists |
| `scripts/thumbs.sh`, `thumb_list.py`, `thumbs.py` | tooltip pictures of each object (PIPELINE §6c) |
| `../exporter/Program.cs` | `meshes`, `landscape`, `matparams`, `texarray`, `show <package>`, `sockets` modes (CUE4Parse) |
| `site/src/features/loot-map/main.js` | viewer; `shots()` builds the render card |
| `docs/PIPELINE.md`, `docs/RENDER_SPEEDUP.md` | full recipe; timing plan and measurements |

## Next steps (proposed order)

1. **The user reviews round 3** on the page above. Ask whether the beam stays yellow or turns magenta.
2. **Speed:** the CPU side is done (2026-12-13). What is left is GPU work: OptiX on native Windows, or Phase 4
   options with the user's approval.
3. **Optional quality fixes, if the user asks:** 155/156 cluster aim, the 124 sliver, 131/160, projected decals.
4. **Full render of TheDam_02,** only when the user says so. Then refresh `public/shots`.
5. **The other 6 maps.**

## Known gaps (none block)

- **Grass:** the paint-layer → grass-type mapping in `grass.py` (`LAYER_GRASS`) is guessed from names.
- **Emissive masks:** `M_PropPreset_*+XEM` lamp housings mostly do not glow.
- **Rock detail:** CUE4Parse cannot decode the `TA_South_Base_Detail_01` texture array.
- **Interiors:** underground rooms without lamps can be dark.
- **Placed-container shot ids:** the viewer looks for `<group>_<i>`. The two hand-made sample scenes named after
  the bare group id do not show in the viewer.
- **Sun behind the camera:** the user rejected `SUNBACK=450`, so the default stays 0.
