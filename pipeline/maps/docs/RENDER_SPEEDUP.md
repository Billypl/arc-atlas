# Render speed-up plan (before the full TheDam_02 run)

Status: done. The latest timings are in the last section; the plan is kept for its measurements.

Function names here are those of the one-file `blender_render.py` of that time; its code is now in `scripts/spot_render/`
(PIPELINE.md §6b has a table of what is where).

## Goal and constraints

- **Today:** measured 34–35 s per shot (Phase 0; the earlier "70 s" figure was wrong), 2 shots per spot,
  1097 scenes on TheDam_02 → about 21 h.
- **Target:** about 15–20 h for TheDam_02 (≤ ~30 s per shot on average). This is an estimate to be checked by
  measurement, not a promise.
- **The approved look (`look-v2`) must not change** unless the user approves a change on the sample sheets.
  Phases 1–3 must be output-neutral (within the noise floor, see Phase 0). Only Phase 4 trades quality for time,
  and only with explicit approval.
- **No full export or full render** at any point of this plan. All measurement runs use the 11 look-dev spots
  and one small benchmark cluster (Phase 0.4).
- Hardware: RTX 5070 Ti 16 GB (CUDA; OptiX fails under WSL2), 32 CPU threads, 30 GB RAM.

## What the code does today (facts the plan relies on)

- `shoot_blender.sh` starts one Blender process per shot: scene build → camera → AE pre-render → render →
  saturation grade. Eye and top of the same spot are two processes that build the same scene twice.
- **Per process, single-threaded Python:** read factory settings, build materials and node trees, load `.webp`
  textures, build meshes from `.bin`, place near meshes (`place`), terrain and grass scatter, far landscape,
  far meshes and tree ring (geometry-node instancers), markers, lights, the depsgraph update, the ray-cast camera
  search (eye: up to 36 candidates × occlusion rays + 16-ray "embedded" test indoors) and the x-ray occluder
  search.
- **Cycles syncs the scene twice per shot:** once for the 160×90 AE pre-render, again for the real render
  (no `use_persistent_data`). Each sync re-uploads textures and rebuilds the BVH.
- **The GPU idles while Python builds** (99 % only during the render).
- **Spots are dense:** median 17 other spots within 60 m (= the scene radius), p10 6, p90 37. Neighbouring
  spots share most of their meshes and textures.

### What differs between the eye and the top build (must be reproduced exactly)

| Where | Eye | Top |
|---|---|---|
| `keep_near` | box within R | box within R **and** `lo.z ≤ T.z + 2.5 m` |
| `cutaway()` in every material | no nodes | transparency above `T.z + 2.5 m` for camera rays, gated by view-layer attr `cut` |
| Grass scatter radius | `min(end_cull, 150 m)` | also `≤ R + 10 m`; the random window depends on the radius, so the points differ, not only their count |
| Tree ring | `d ≤ TREE_RANGE` | also `d ≤ 1.5 R` |
| Indoor test (`scene['cut']`) | ray up through the eye scene | ray up through the top scene (roof meshes above 2.5 m are missing there) |
| Camera, FOV, fill light | search, 70° | fixed offset, 50°, indoor fill under the cut |
| X-ray occluders | from the eye camera | from the top camera |

### Per-spot state (must be reset between spots in one process)

`placed`, `solids`, `terrain`, `n_inst`, `grass_inst`, `scene['cut']`, x-ray material copies and their
`slot.link = 'OBJECT'` overrides, markers, lights, camera, fill light, `view_settings.exposure` (AE adds to it),
`look`, the per-spot collections `near` / `far` / `grass`. Spot-independent and safe to keep: `images`,
`mesh_cache`, materials, `gn_cache`, `GRASS`, `LIDAR` (one per map), sun and world.

## Phase 0 — Measure before changing anything

0.1 **Baseline images.** Render the 11 look-dev spots × eye/top at HEAD with the current code into
`$S/bl/base` and `$S/bl/base2` (two identical runs). Also save PNG copies (`OUT=*.png`) so JPEG noise does not
hide differences.

0.2 **Noise floor and comparison tool.** `scripts/bench/compare.py <dirA> <dirB>`: per image PSNR, SSIM (numpy,
no new deps), max abs diff, and a diff heat-map montage. `base` vs `base2` gives the run-to-run floor (Cycles with
a fixed seed on one GPU should be near-identical; OIDN may add tiny differences). The acceptance threshold for
"output unchanged" in Phases 1–3 = worse than the floor by no more than a small margin, plus a visual check of
the sheets.

0.3 **Phase timing in the renderer.** `PROF=1` prints `PROF <phase> <seconds>` lines: startup, materials+textures,
near meshes, terrain, grass, far landscape, far meshes, trees, lights, depsgraph update, camera search, x-ray,
AE sync+render, main sync (BVH, textures), path tracing, denoise, grade, exit. Cycles' own log gives the
sync/render split. Plus one `cProfile` run of the build part to find Python hotspots (e.g. `scene.ray_cast`
over thousands of objects, per-material node building, `bmesh` markers).

0.4 **Benchmark cluster.** The 11 samples are spread over the map, so they cannot show the gain of batching
neighbours. Pick one cluster of ~15–20 neighbouring spots (one dense area, outdoor + some indoor) that already
has its meshes exported. If none does, export meshes for that cluster only (a few hundred meshes, not the map;
ask the user first).

0.5 **Benchmark harness.** `scripts/bench/run.sh <list> <tag>`: runs the shots, records wall time per shot,
`/usr/bin/time -v` peak RSS, and `nvidia-smi --query-gpu=utilization.gpu,memory.used -lms 500` into a CSV.
Output: one summary line (s/shot, GPU busy %, peak VRAM, peak RAM) + the per-phase table.

**Exit of Phase 0:** a table of where the 70 s go (CPU build / sync / path tracing / denoise / overhead), the
noise floor, and the GPU-only floor = path-tracing + denoise time per shot. That floor decides which later
phases are worth doing: with 2200 shots, every 1 s per shot is ~37 min on The Dam.

## Phase 0 results (2026-12-08)

Tools: `scripts/bench/run.py` (runs a list with `PROF=1`, GPU/RSS sampling), `summary.py` (per-phase table),
`compare.py` (PSNR/SSIM/diff heat-map; run with Blender's Python, it has numpy), `cprof.py` (cProfile wrapper).
Lists: `scripts/bench/samples.txt` (the 11 look-dev spots), `cluster.txt` (20 nearest spots around
BP_ARCHusk_Small_WA_85, the densest area: 69 spots within 60 m). The renderer prints `PROF <phase> <s>` and
`PROFR <t> <cycles-status>` lines with `PROF=1` (print-only, output unchanged).

**Mean seconds per shot (128 spp, 1280×720, one process at a time):**

| Set | build | AE pre-render | sync | path trace + denoise | post | Blender start/exit | **total** |
|---|---|---|---|---|---|---|---|
| samples run 1 (22 shots) | 10.1 | 3.4 | 2.6 | 17.4 | 0.9 | 0.8 | **35.3** |
| samples run 2 (22 shots) | 9.7 | 3.4 | 2.7 | 17.0 | 0.8 | 0.7 | **34.3** |
| cluster (40 shots) | 7.5 | 2.8 | 2.2 | 19.7 | 0.8 | 0.6 | **33.6** |

- Range 20–59 s per shot; outdoor tops with lots of grass are the slowest.
- **GPU busy ~50 % of the time** (only during path tracing). Peak VRAM 5.8 GB, peak RSS 5.9 GB per process →
  2 parallel workers fit easily, 3 are borderline on VRAM (16 GB).
- **Build detail (samples):** near meshes 2.7, big meshes 2.2, camera search 1.5, x-ray 1.3, far 1.2, grass
  0.6, depsgraph 0.4. cProfile (slowest spot): mesh creation (`build_mesh`/`foreach_set`) ~2.2 s, material
  node trees ~2.2 s, `ground_at` ray casts ~1.2 s (12 calls, `scene.ray_cast` over the whole scene),
  `count_hits` 0.5 s. Mesh + material creation is the part that sharing across views/spots removes.
- **Noise floor:** two identical runs differ by PSNR ≥ 79.7 dB (mean 87.3), max 6/255, 0 % of pixels > 8/255.
  Cycles is effectively deterministic here. **"Output unchanged" = min PSNR ≥ 70 dB and ≤ 0.01 % of pixels
  off by > 8/255** (plus the sheets).
- **WSL2 wall clock jumps back by seconds** (the old `time.time() - t0` prints went negative); all timing now
  uses `time.monotonic()`.
- **Duplicate scenes:** 1097 scenes have only 826 distinct contents (scene JSON minus `id`), e.g. a husk and
  the spawner on it. 271 scenes (25 %) can be rendered once and copied — output-neutral, added as step 1.0.
- **All meshes for all 1097 TheDam scenes are already exported** (1686 distinct meshes, all with `.bin`); the
  HANDOFF note about ~68 spots was outdated. No export was needed for the cluster.

**What it means for the later phases:**
- GPU-only floor ≈ 17–20 s per shot (path trace + denoise). Everything else (~15 s) is CPU work that 2 parallel
  workers can hide behind the other worker's render.
- Projection: 826 distinct scenes × 2 = 1652 shots. At today's 34 s → ~15.6 h; with 2 workers near the GPU
  floor (~20 s) → ~9 h. The 15–20 h target is already within reach with dedup + parallel workers; Phase 2/3
  then become optional and only worth it if the GPU still idles.

## Phase 1 — Cheap, output-neutral wins

1.0 **Render each distinct scene once** and copy its shots to the duplicate ids (25 % of TheDam scenes).

1.1 **Run 2–3 Blender processes in parallel** (`JOBS=N` in `shoot_blender.sh`, `xargs -P`). While one process
builds on the CPU, another renders on the GPU. With 32 threads the CPU has room; limits are VRAM (16 GB) and
RAM (30 GB). Measure N = 1, 2, 3, 4 on the cluster: throughput, peak VRAM, peak RAM, OOM/driver errors under
WSL2. Output is unchanged by construction (each shot is still one independent process).

1.2 **Persistent data** (`scene.render.use_persistent_data = True`): the AE pre-render and the main render then
share one sync. Check that changing resolution/samples between the two does not force a full re-sync.

1.3 **Denoiser on the GPU** (`denoising_use_gpu`), if not already the default for this build.

1.4 **Python hotspots** from the cProfile run, only where they are clearly output-neutral (e.g. a BVHTree of the
solids near the spot for the camera search instead of `scene.ray_cast` over the whole scene — this must give
the same camera position on all samples; check with `DEBUGCAM=1`).

**Decision gate after Phase 1:** if parallel workers already keep the GPU busy most of the time, the CPU build is
hidden and Phase 3 (batching) gains little; skip or shrink it and go to Phase 2 + 4. If the GPU still idles or
VRAM/RAM do not allow 2+ workers, Phase 3 is the main lever.

## Phase 1 results (2026-12-08)

All runs at 128 spp; "s/shot" is throughput (run time / shots), cluster = `scripts/bench/cluster.txt` (40 shots).

| Configuration | cluster s/shot | samples s/shot | GPU busy | peak VRAM | vs baseline |
|---|---|---|---|---|---|
| baseline (1 process) | 33.6 | 35.3 | 50–57 % | 5.8 GB | — |
| + persistent data + GPU denoise (1 process) | 31.9 | 32.5 | 49–59 % | 5.5 GB | PSNR ~60 dB (denoiser) |
| + 2 processes | 24.7 | 22.9 | 74–83 % | 8.2 GB | same |
| + 3 processes | 21.9 | – | 95 % | 10.6 GB | same |
| 3 processes, CPU denoise (**chosen default**) | 22.4 | – | – | – | **identical** (PSNR ≥ 80 dB) |
| 4 processes, CPU denoise | 22.4 | – | – | – | identical |

- **1.0 Duplicates:** `scripts/shoot_blender.py` groups scenes by content (JSON minus `id`) and renders each group
  once; copies go to the other ids (TheDam: 1097 → 826 scenes). Tested with a fake Blender (failures, resume,
  copies) and for real on 3 scenes.
- **1.1 Parallel processes:** `JOBS` (default 3). At 3 the GPU is ~95 % busy; 4 gives nothing more. 3 × ~6 GB RAM
  fits in 30 GB; VRAM peaks at ~11 GB of 16.
- **1.2 Persistent data:** on by default (`PERSIST=0` turns it off). Saves the second sync (~1.3 s per shot),
  output identical (PSNR 84–87 dB, = noise floor).
- **1.3 GPU denoiser:** saves ~0.7 s per shot with 1 process, but changes pixels by up to 4/255 (PSNR ~60 dB,
  invisible, 0 % of pixels > 8/255). With 3 processes the GPU is the bottleneck and the CPU denoiser costs only
  ~2 %, so the default stays on the CPU (`DENOISE_GPU=1` turns the GPU one on). A Phase 4 candidate.
- **1.4 Terrain BVH for `ground_at`: tried and reverted.** A BVH of the terrain only gives the true ground height,
  but the old walk through `scene.ray_cast` has a quirk: a grass/scatter instance poking below the terrain makes the
  ray continue under the ground, miss the terrain and return the spot height. Fixing it moves some eye cameras by
  0.1–0.4 m (PSNR 16–29 dB on 4 cluster shots). The gain was ~0.4 s per shot. A Phase 4 candidate (it is a bug fix
  that changes the look), noted in `ground_at`.
- `scripts/bench/summary.py`: with persistent data Cycles reports "finished" before the denoiser runs, so read
  pathtrace + post together.

**Projection for TheDam_02:** 826 distinct scenes × 2 = 1652 shots × ~22 s ≈ **10 h** (was 43 h by the old
estimate, 21 h measured in Phase 0).

**Decision gate result:** the GPU is now saturated (95 %) with 3 processes, so the CPU build is hidden. Phases 2
and 3 save CPU time and process start-up, which no longer limits throughput; they matter only if they also save GPU
work (texture upload and BVH sync per shot are small). The remaining big lever is GPU work per shot: Phase 4
(samples, adaptive sampling, bounces, resolution) plus the AE pre-render (~3 s per shot, partly GPU). Next
steps in order of expected gain: Phase 4 options measured and shown as sheets → AE pre-render made cheaper →
Phase 2 only if measurements show the GPU waiting on sync.

## Phase 2 — One process per spot, both views

Build the scene once as the union of eye and top, render eye, switch to top, render top.

2.1 Refactor `blender_render.py` into functions: `build_scene(sc)`, `setup_view(view)`, `render_view(view, out)`,
`teardown_view()`. The CLI keeps working: `-- <scene> eye|top|both <out-prefix> [samples]`.

2.2 Reproduce the top-only differences (table above) by **hiding**, not by not building:
- near meshes with `lo.z > T.z + 2.5 m` → in a `top_skip` set, `hide_render` + `hide_viewport` for top;
- tree ring: split into two instancers (≤ 1.5 R and beyond), hide the outer one for top;
- grass: scatter twice (eye radius and top radius), two collections, show one — keeps today's exact points;
- `cutaway()`: always built, gated by view-layer attributes `cut` (= indoor and top) and `cut_z` (the height),
  so eye pays nothing (factor 0) — verify that the extra nodes do not slow the eye render (Phase 0 timing);
- indoor test: run once per view with the hidden set applied, as today. Log when eye and top disagree; if they
  never do on the samples and the cluster, propose to the user to use one value per spot.

2.3 Per-view state: camera, FOV, fill light, x-ray copies (remove copies, restore `slot.link`), exposure reset
to the base before AE, `look`, `SAT`.

2.4 `shoot_blender.sh` calls `both` once per spot and still writes `blender.txt` per shot (resumable). A failure
in the top view must not lose the eye shot.

2.5 **Test:** 11 samples × 2 → `compare.py` vs `base` within the floor; sheets rendered and shown to the user.
Timing on the cluster vs Phase 1.

## Phase 3 — Batch nearby spots in one process (only if the Phase 1 gate says so)

3.1 **Grouping.** `scripts/batch_spots.py <Map>` splits the scene list into batches of K spots (K ≈ 8–20) by
greedy spatial clustering (start at an unassigned spot, add the nearest ones whose union of meshes stays under a
budget). Output: one list per batch.

3.2 **Shared vs per-spot.** Keep across spots: `images`, `mesh_cache` (mesh datablocks with materials),
`gn_cache`, terrain meshes per landscape proxy (visibility holes are spot-independent), far-landscape meshes,
sun, world. Rebuild per spot: objects (instances) of `near`/`far`/`grass`/trees, markers, lights, camera,
x-ray. Phase 0 timing decides whether object creation is cheap enough to rebuild, or whether a union of objects
with per-spot visibility toggles is needed.

3.3 **Reset** all per-spot state listed above; `bpy.data.orphans_purge()` after each spot; restart the process
every K spots anyway, so leaks cannot grow without bound.

3.4 **Robustness:** one spot crashing must not cost the batch. The driver records each finished shot; on a
crash it starts a new process with the remaining spots.

3.5 **Leak test:** spot A alone vs A rendered after B and C in the same process → identical within the floor.
Run for an outdoor and an indoor spot (x-ray and cut-away state are the riskiest).

3.6 **Test:** cluster × 2 → `compare.py` vs single-spot renders of the same cluster; timing vs Phase 2.

## Phase 4 — Render settings (changes the output: needs the user's approval)

Each option gets a sheet next to the approved one plus a diff heat-map, and the user decides.

- **Top view at 64 spp** (maybe eye at 96) with adaptive sampling and OIDN.
- **Adaptive sampling threshold** (`adaptive_threshold`, `adaptive_min_samples`).
- **`transparent_max_bounces` 128 → lower** (grass alpha cards); check grass and x-ray areas closely.
- **Top view resolution** only if the zoom lightbox does not need 1280×720 (it opens the full image).
- A 512 spp render of 3 spots as a "ground truth" helps judge whether lower samples are actually worse or
  only different.

## Phase 2–4 results (2026-12-09)

**Phases 2 and 3 (committed, output-neutral).** `blender_render.py … both` and `-- @list`; `shoot_blender.py`
`BATCH` (default 8). 40 cluster shots vs Phase 1 (CPU denoiser): min PSNR 76.8 dB, 0 % of pixels > 8/255; 22
sample shots: min 70.4 dB. Two bugs found only on the cluster, both fixed:
- **Grass tint leaked across views.** A mesh scattered as grass is loaded tinted, and so are its near/far
  placements. Eye scatters more meshes than top, so in the union scene a bush that is grass only in eye was
  tinted in top too (3 of 20 tops, foliage off by up to 30/255). Now `spot_grass` maps path → views and a
  split mesh gets an untinted copy for the other view. (Object names were suspected first: Cycles hashes them
  into the object random value, but renaming the instancers changed nothing.)
- **`end_spot()` took ~35 s per spot:** `bpy.data.objects.remove` per object re-scans ID users (~7000
  objects). One `bpy.data.batch_remove` takes well under a second.

Throughput on the cluster, 3 jobs, 128 spp: Phase 1 21.9 s/shot, both views 21.8, batches of 7 21.5. The GPU
is 95 % busy, so saving CPU work barely shows. At 64 spp + adaptive 0.02: 12.0 per shot without batches, 11.5
with batches of 7 (steady state over per-process time: 11.8 vs 10.7); with less GPU work per shot the CPU
build matters again, so batching stays on by default.

**Phase 4 (needs the user's decision).** 11 samples × 2, 3 jobs, one process per shot; PSNR is against a
512 spp render (mean / worst):

| Variant | s/shot | vs 128 | PSNR vs 512 | Note |
|---|---|---|---|---|
| 128 spp (today) | 18.8 | — | 40.9 / 34.3 | |
| 96 spp | 15.2 | −19 % | 40.3 / 33.9 | |
| adaptive 0.02 | 15.5 | −18 % | 40.5 / 33.7 | |
| top 64 spp | 13.8 | −27 % | 40.2 / 33.2 | eye unchanged |
| top 64 + adaptive 0.02 | 13.1 | −30 % | 40.0 / 33.2 | recommended |
| 64 spp | 11.2 | −40 % | 39.5 / 33.2 | adaptive 0.02 on top adds nothing |
| adaptive 0.05 | 11.1 | −41 % | 38.9 / 32.6 | blotchy in dark rooms |
| top 960×540 | 15.6 | −17 % | 38.8 / 31.2 | rejected: softer and slower than top 64 |
| transparent bounces 32 / 16 | 16.8 / 14.4 | | 23 / 14 dB worst vs today | rejected: black holes in tree crowns |
| AE from final image | 18.1 | −4 % | | interiors −0.8…−1.6 EV darker: a look change |
| ground from terrain BVH | 22.1 (cluster) | none | | some eye cameras reframe a lot |

Differences between sample counts are denoiser blotches in dark areas and on foliage edges, visible at 1:1
only; the denoised 128 spp image is itself 40.9 dB from the reference. Projected TheDam_02 (1652 shots,
batched): 128 spp ~10 h, top 64 + adaptive 0.02 ~7 h, 64 spp ~5 h.

**Decision (user, 2026-12-09): 64 spp in both views** is the default now (`blender_render.py`,
`shoot_blender.py` `SAMPLES`, `bench/run.py`). AE post and the ground fix stay off.

## Phase 5 — Roll-out and final measurement

5.1 Final pipeline on the 11 samples (sheets shown, compared with `docs/lookdev/`) and the cluster.

5.2 **Projection:** measured s/shot on the cluster (it represents a dense area; the samples represent spread
spots) × ~2200 shots → hours for TheDam_02. Compare with the 15–20 h target.

5.3 With the user's OK: re-render the ~60 spots that already have exported meshes as a real-world run
(today ~2 h); compare its measured time with the projection.

5.4 Docs: update `PIPELINE.md` (timings, new CLI, `JOBS`, batch mode, how to kill a run), the HANDOFF, and
commit each phase separately. Tag the renderer once the sheets are approved (e.g. `look-v2-fast`).

## Phase 5 result (2026-12-09)

Real run with the defaults (64 spp, 3 jobs, batches of 8): the 74 TheDam_02 spots that already had shots,
148 shots, `FORCE=1`. 1624 s wall = **11.0 s per shot**, 0 failures, GPU 80 % busy on average (the first
batches build their caches before the GPU fills up). Projection for TheDam_02: 1652 shots × 11.0 s ≈ **5.0 h**
(43 h by the first estimate, 21 h measured in Phase 0). The old shots are backed up in
`~/.cache/arc-maploot/shots-TheDam_02-before-20261209/`. Progress lines appear per finished batch, so the first
one comes after ~7 minutes.

## Expected effect (to be replaced by measurements)

Assumed split today: ~35 s CPU build + ~35 s GPU (two syncs, AE, path tracing, denoise) per shot.

| Step | Rough s/shot | TheDam_02 |
|---|---|---|
| Today | 70 | ~43 h |
| + both views in one process | ~52 | ~32 h |
| + persistent data (one sync per view) | ~45 | ~28 h |
| + 2–3 parallel workers (build hidden behind GPU) | ~30–35 | ~18–21 h |
| + batching (if the GPU still idles) | ~28 | ~17 h |
| + top at 64 spp (if approved) | ~22–25 | ~14–15 h |

The hard floor is the GPU path-tracing time per shot at the chosen sample count; Phase 0 measures it.

## Risks

- **VRAM/RAM with parallel workers** under WSL2 (CUDA OOM, or WSL memory limit in `.wslconfig`).
- **Hidden state in one process** changing a shot (x-ray copies, exposure, `placed` dedup) — covered by the
  leak test.
- **Indoor test differing between views** — reproduced exactly first, simplified only with approval.
- **Grass points** depend on the scatter window: batching must not "improve" this silently, or every shot
  changes a little.
- **Persistent data bugs** in Cycles (stale objects/materials after edits) — compare against fresh processes.

## Measurement after the round-3 fixes (2026-12-12)

Same 74 spots / 148 shots, defaults (64 spp, 3 jobs, batches of 8, loot models, magenta tint, beam only):
2242 s wall = **15.1 s per shot** (Phase 5: 11.0, round 2: 13.8). TheDam_02 at 1652 shots ≈ **6.9 h**.
GPU busy 65 % of the time, peak VRAM 11.3 GB, peak RSS 7.8 GB per process (30 GB RAM: a 4th job does not fit).
Process seconds per shot (3 processes in parallel, so wall ≈ process / 2.8), from the `PROF`/`PROFR` lines:

| Phase | s/shot | share |
|---|---|---|
| path trace + denoise | 18.2 | 43 % |
| depsgraph update (top view: cut-away shader insert) | 5.3 | 12.5 % |
| camera search (ray casts) | 4.4 | 10.4 % |
| AE pre-render (its own sync + trace) | 3.8 | 8.9 % |
| x-ray occluder search | 3.0 | 7.2 % |
| end of spot (object removal) | 2.4 | 5.6 % |
| main render sync (BVH, upload) | 2.3 | 5.5 % |
| meshes, terrain, far, trees, grade, setup | ~3 | ~7 % |

- **Leak across spots in a batch.** The top-view depsgraph update takes 3.9 s for a spot rendered alone but
  grows with each spot of a batch to 10–15 s (round 2 also grew, 1.3 → 5 s); `end_spot_remove` grows from
  2 to 9 s. Something stays behind between spots (node trees, materials or images not purged). Fixing it
  should save ~1.5 s per shot of wall time and is output-neutral. Biggest cheap win.
- The camera search and x-ray are CPU Python ray casts over the whole scene (`scene.ray_cast`); a
  `mathutils.bvhtree` over the near meshes or batching would cut them.
- The AE pre-render costs a full sync for a 160×90 image.
- GPU floor ≈ 15.1 × 0.65 ≈ 9.8 s per shot. OptiX would lower it but fails under WSL2 (error 7804); native
  Windows Blender is the only way to try it.

Rest of the pipeline per map (TheDam_02), for scale: mesh export 0.58 s per mesh (40 meshes in 25 s incl. 2 s
start; 1686 meshes ≈ 16 min, done once, new maps reuse shared meshes), landscape ~5 s per proxy (24 ≈ 2 min),
`scene.py` ~45 s, `spot_xforms.py` 6 s, datamine map JSON ~4 min for all 7 maps. The render is ~97 % of it.

## Batch leak, ray caster, AE probe (2026-12-13)

Three changes after the round-3 measurement, same 74 spots / 148 shots, same defaults, run from a frozen copy of
the renderer (`--script scripts/_bench_final.py`, see PIPELINE §6b):

**1654 s wall = 11.2 s per shot** (was 15.1), 0 failures, GPU busy 92 % (was 65 %), peak VRAM 11.5 GB, peak RSS
7.0 GB per process (was 8.0). TheDam_02 at 1652 shots ≈ **5.1 h** (was 6.9 h).

| Phase (process s/shot) | round 3 | now |
|---|---|---|
| path trace + denoise (`render`) | 20.5 | 24.1 |
| depsgraph (top: cut-away insert) | 5.3 | 0.45 + `cutaway_apply` 0.37 |
| camera search | 4.4 | 0.07 |
| AE pre-render | 3.8 | 3.9 |
| x-ray (incl. depsgraph update) | 3.0 | 0.18 + `xray_update` 0.33 |
| end of spot | 2.4 | 0.44 + `cutaway_remove` 0.12 |
| indoor test | 0.27 | 0.03 |
| ray caster build | – | 0.20 |
| CPU phases together | ~21.8 | ~5.0 |

`render` grew because three processes now wait on the GPU at the same time more often; the CPU no longer limits
throughput. GPU floor ≈ 11.2 × 0.92 ≈ 10.3 s per shot.

1. **Batch leak (output identical, 0–1 px vs round 3).** `apply_cutaway` went through `cut_outputs`, which holds
   every material cached in the batch, and built ~25 nodes in Python in each (~8 ms per material); `end_spot`
   then removed them all. Now only the materials the spot's objects use (slots + instanced source meshes) get one
   node of a shared group built once per spot. 5-spot batch, 1 job: top depsgraph step 7–11 s → 0.3–1.4 s,
   end of spot 4–6 s → 0.6–1.0 s, flat over the batch.
2. **Ray caster (`scripts/raycast.py`).** `scene.ray_cast` costs ~18 ms per ray in a spot scene (it walks ~70 000
   instances); the caster ~0.26 ms (numpy bounding spheres on a 16 m grid + lazy local-space BVHTrees). Same hit
   objects on 450 test rays, locations within 1.7 cm (mostly < 1 mm, float32 at ~5 km coordinates). Hidden
   roofs/trees are masked instead of re-evaluating the depsgraph, and the top-view tree loop no longer calls
   `evaluated_depsgraph_get()` per ray (2.3 → 0.3 s on forest spot 136).
   **Output:** 72 of 74 spots make the same decisions (camera to 0.1 m, x-ray occluders, indoor, unroofing). 133
   eye x-rays 8 occluders instead of 9 (one scatter rock instance at the end of a ray), 155 eye camera 0.1 m lower.
   Sub-millimetre camera shifts from near ties (a ray down onto a grass blade vs a rock 0.6 mm below) change the
   noise pattern: 21 shots under 60 dB vs round 3, worst 119 eye 33.7 dB (the edge of a prop ~1 m from the camera
   moves a few pixels), the rest 38–59 dB; same framing, nothing visible side by side. `RAYCAST=scene` restores
   the old path (gives round 3 exactly). X-ray material copies are now made in name order.
3. **AE probe via OpenImageIO.** Loading the 160×90 probe as a Blender image forced the main render to rebuild
   the Cycles scene (persistent data on): main render started tracing 1.8 s after the call instead of 0.3 s.
   OIIO gives the same pixels bit for bit. 5-spot batch: `render` phase −1.3 s per shot of process time.

Tried and not pursued:
- AE pre-render itself (2.6 s process per shot) is now mostly the one Cycles scene sync the main render reuses;
  making it cheaper means not syncing, i.e. AE from the final image, which the user rejected (a look change).
- The x-ray material copies (Python node building) cost < 0.2 s per shot: not worth a node group.

Next levers (all GPU now): OptiX via native Windows Blender (fails under WSL2), lower samples or adaptive
sampling on top (Phase 4 options, need the user's approval), 4th job does not fit RAM before (8 GB RSS) but peak
RSS is 7.0 GB now — still 4 × 7 = 28 of 30 GB, too tight.

## Why indoor tops cost ~2× the eye render (2026-12-13)

Path tracing per spot in `s2_final` (3 jobs): outdoor tops cost about the same as their eye shot or less; indoor tops
(cut-away on) 2–5× more. Six indoor tops (107, 119, 123, 140, 213, 71), top only, 1 job:

| Variant | path tracing (6 shots) | image vs today |
|---|---|---|
| A today (shader cut, 128 transparent bounces) | 110 s | — |
| B `TBOUNCE=16` | 59 s | rejected: sun shadow rays run out of bounces in the cut floors, rooms go dark (PSNR 14–23) |
| C `CUT_LIGHT=0` (cut for camera rays only) | 94 s | rejected: roofs shade the rooms again (PSNR 10–17) |
| D `CUT_GEO=1` (drop objects/faces wholly above the cut for the render) | 73 s | different (PSNR 25–40): long shadows of cut buildings disappear, AE −0.1…−0.4 EV |
| E `CUT_R_ALL=40` (cut only within 40 m) | 104 s | different (PSNR 16–27): buildings beyond 40 m keep their roofs and cast their full shadows |

Cause: the cut-away makes everything above spot + 2.5 m transparent, everywhere on the map, but the geometry stays.
Camera and sun shadow rays walk through every cut layer (low sunrise sun: long rays through many buildings) and
evaluate the shader at each hit. Some sun rays exceed the 128 transparent bounces and count as blocked, so today's
indoor tops carry partial "accidental" shadows from cut buildings; no faster variant can reproduce them exactly,
so every speed-up here is a look change and needs the user's choice. D also costs 6–17 s of CPU per top in its
current form (Python loop over ~5–12 M faces); a numpy face selection would be needed before using it.

### Outcome: geometry cut on by default, transparent bounces measured (2026-12-13)

D was chosen (the look is as good as A). It now runs as a Geometry Nodes modifier instead of a Python face loop:
objects wholly above the cut get `hide_render`, objects crossing it get a `cut_geo` Delete Geometry modifier (faces
whose points are all above the cut; selection evaluated on the point domain so walls crossing the cut keep their
quads). Cost 0.2–0.7 s CPU per top. Only objects whose every material got the cut-away, and only within
`CUT_GEO_R` = 60 m of the spot: a modified mesh is no longer instanced, and cutting everywhere grew a batch process
from 6.6 to 9.7 GB (3 jobs no longer fit the 30 GB WSL). At 60 m RSS is back to 6.6 GB with the same speed.

Full sample 74 (148 shots, batch 8, 3 jobs), path-trace seconds of the final renders:

| Variant | run | s/shot | vs before | indoor tops | outdoor tops | eyes | shots < 40 dB vs Cut·128 |
|---|---|---|---|---|---|---|---|
| before (`s2_final`, shader cut, 128) | 1654 s | 11.18 | — | 1530 | 661 | 1283 | 46 (indoor tops: the cut changes the light) |
| **Cut · 128 (default)** | 1382 s | 9.34 | −16 % | 950 | 579 | 1236 | reference |
| Cut · `TBOUNCE=64` | 1312 s | 8.87 | −21 % | 879 | 499 | 1201 | 3 (worst 35.8 dB, slight foliage shift) |
| Cut · `TBOUNCE=32` | 1185 s | 8.01 | −28 % | 727 | 467 | 1021 | 12 (worst 27.5 dB, darker foliage) |
| Cut · `TBOUNCE=16` | 1117 s | 7.55 | −32 % | 632 | 384 | 948 | 53 (worst 16 dB: dark foliage and rooms) |

With the cut the transparent-bounce limit no longer darkens rooms; what remains is alpha foliage (tree crowns,
grass, fences), so the limit now trades foliage brightness for time across all views. 128 stays the default until
the look of 64/32 is approved.

Fix for black rooms under the cut (single-user cut meshes, see PIPELINE "Geometry cut"), full sample 74:
1417 s, 9.57 s/shot (Cut · 128 before the fix: 1382 s, 9.34; path tracing lower: eyes 1177 s, indoor tops 917 s,
outdoor tops 527 s). Indoor tops that the bug darkened against `s2_final` (106, 107, 114, 149) no longer are.

**Visual fixes, 2026-12-14** (tarmac, tree trunks, void colour, shadow-only light blockers, 85 materials textured
from the base material; full sample74, both views, batch 8, 3 jobs): before (HEAD renderer, old metadata)
1412 s = 9.5 s/shot, after 1382 s = 9.3 s/shot. No cost: the blockers leave camera rays, and the textures are
small. 69 of 148 shots changed visibly. Cameras in 104, 110 and 150 moved because the camera search now skips
camera-invisible objects (blockers in windows, cut twins).

**Ground weights, road cut, weeds alpha, 2026-12-16** (b644164): the full sample74 run took 4198 s, but that number is
not valid: the game itself was running on Windows and held 5.5 GB of VRAM and part of the GPU (path tracing of an
unchanged shot: 79 s instead of 15 s). Three unchanged spots, 1 job, old and new renderer alternating: 103 / 98 s
(old), 98 / 174 s (new; the last one hit a busy moment in the game). So no cost was found, but a clean full-sample
time is still missing. Before timing anything: `nvidia-smi` must show about 3 GB or less used with Blender closed.

Clean run the same night (game closed; weights, road cut, opacity masks of fences and grates, tarmac cracks all in):
**1410 s = 9.5 s/shot** against 1382 s before, although a 48 s CPU scan ran alongside. The fixes cost nothing
measurable; the 4198 s above was the game.

**Small-fault repair, 2026-12-19** (348a30e; only the spots the change touches: 201 distinct scenes, 402 shots, copied
to 538 files; batch 8, 3 jobs): 4389 s = 10.9 s/shot, no failures. Finding those spots took a dry run of all 824
(`NORENDER=1`, 2183 s).

**Section pictures, 2026-12-22** (`scripts/lookdev/section.py`, one process per picture, idle machine). Nearly all of
the time is path tracing; loading and the exposure pre-render take about 5 s. Building 213, 1600 × 900:

| Variant | s |
|---|---|
| 128 samples | 125 |
| same, plane test only in the 333 objects the plane cuts | 117 |
| that, 64 samples | 64 |
| that, 64 samples, 1280 × 720 | 41 |
| 64 samples, `ADAPT_T=0.03` (plane test everywhere) | 63 |
| **32 samples (default)**, 37.6 dB against 128, no difference by eye | 37 |

The transparent plane test was suspected and is worth 6 % only, so it was not adopted. 11 buildings at 32 samples:
18–44 s each (mean 30 s), plus 6–15 s to build the scene.

**All of the Dam, 2026-12-24:** 235 indoor spots, 214 different scenes, 3 processes: 209 pictures in 7241 s (34.6 s each,
scene build included), no failures. Reviewed by eye; the useless ones are in `scripts/sections_skip.txt`.

## Stella Montis, 2026-12-24

| step | pictures | time | each |
| --- | --- | --- | --- |
| eye + top, 3 jobs | 420 | 2382 s | 5.7 s |
| repair of 71 spots, 3 jobs | 142 | 846 s | 6.0 s |
| sections, 3 jobs | 193 | 5121 s | 26.5 s |

## Eight thousand pictures again, 2026-12-30

Seven maps after the texture and decal fixes, both views, one batch after the other. Times include building the scenes and
everything else that ran on the computer meanwhile.

| map | spots | time | per picture |
| --- | --- | --- | --- |
| Stella Montis | 210 | 71 min | 10.1 s |
| Riven Tides | 437 | 97 min | 6.7 s |
| Buried City (part) | 588 | 103 min | 5.3 s |
| The Dam | 1097 | 276 min | 7.5 s |
| Frozen Trail (part) | 650 | 172 min | 7.9 s |
| Spaceport (part) | 349 | 50 min | 4.3 s |
| Blue Gate (part) | 707 | 148 min | 6.3 s |

Together 4038 spots in 15.3 h, 6.8 s per picture. Repeats after the fixes found on the way took another 4 h.

Sections (cut-open pictures) after that, 3 jobs, only those near changed textures on the last four maps:

| map | pictures | time | each |
| --- | --- | --- | --- |
| Stella Montis | 162 | 26 min | 9.7 s |
| Riven Tides | 100 | 19 min | 11.1 s |
| The Dam | 162 | 36 min | 13.5 s |
| Buried City (part) | 214 | 37 min | 10.4 s |
| Frozen Trail (part) | 180 | 40 min | 13.4 s |
| Spaceport (part) | 111 | 18 min | 9.6 s |
| Blue Gate (part) | 87 | 17 min | 11.9 s |

The computer went down in the middle: the three pictures written last were empty files, and the script takes a picture that
exists for a finished one. After such a stop delete empty pictures first, then run the script again.
