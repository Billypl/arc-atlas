# Rebuilding a UE5 game's loot map and spot renders — the full recipe

How this project went from encrypted game paks to an interactive loot map with 3D renders of every loot
spot. Written so the same thing can be repeated for another Unreal Engine game. Each step lists the files
involved, what worked, and what was tried and dropped.

Game: ARC Raiders (UE5, World Partition, Embark Studios). Tooling: CUE4Parse (C#), Python 3, three.js,
headless Chromium. Extraction lives in `pipeline/datamine`; `pipeline/maps` holds the
viewer, exporters for render assets, and the renderer.

---

## 0. File types you will meet

| File | What it is | How we read it |
|---|---|---|
| `.pak` / `.utoc` / `.ucas` | game archives (IoStore) | CUE4Parse `TheiaFileProvider` (game-specific provider) |
| AES key | decrypts the archives | from the community repo `ARC-Data-Raiders/DataRaiders`, refresh after patches |
| `.usmap` | unversioned property mappings (names/types of every property) | `FileUsmapTypeMappingsProvider` — without it most properties do not deserialize |
| `.uasset` / `.uexp` / `.ubulk` | packages (data assets, meshes, textures, materials) | `provider.LoadPackage(path).GetExports()` |
| `.umap` | levels: main `<Map>_P.umap` + World Partition cells `<Map>_P/_Generated_/*.umap` | same; serialized to JSON with Newtonsoft |
| `.locres` | localisation tables | `FTextLocalizationResource` → JSON per language |
| Oodle / Zlib native libs | decompression | `OodleHelper` / `ZlibHelper`, DLLs next to the keys |
| our `.bin` (meshes) | `[u32 nVerts][u32 nIdx][f32 pos×3][f32 nrm×3][f32 uv×2][u32 idx]` | renderer `geometry()` |
| our `.w.bin` | landscape paint-layer weights `[u32 n][u32 L][u8 n×n per layer]` | renderer `terrainMaterial()` |
| our `.lo.bin` | decimated landscape `[u32 n][f32 xyz × n×n]` | renderer `loadFar()` |
| `.webp` | all exported textures (PNG from CUE4Parse is ~30 MB at 4096², WebP ~1–8 MB) | browser |

## 1. Access and raw extraction (`pipeline/datamine`)

1. `Program.cs` modes: `list <regex>`, `json <regex|@listfile> <out>` (packages incl. `.umap` → JSON),
   `raw` (non-package files byte for byte), `locres` (translations).
2. `@listfile` = exact paths, one per line. Needed for iterative "export whatever the scan says is missing".
3. Maps: export the main `_P.umap` and every `_Generated_/*.umap` cell (~6.5 GB JSON for 7 maps, ~4 min).
4. Localisation: `locres` → `locres_split.py` merges languages and splits namespaces into categories by regex.

Lesson: bytecode/blueprint data in assets is the source of truth; precomputed "baked" tables can be stale.
Some game logic lives in an encrypted AngelScript cache we cannot read — note gaps instead of guessing.

## 2. Loot positions (`map_loot.py scan` → `build`)

World Partition facts that matter:

- Actors live in cells; a cell lists its **DataLayers** in the main umap
  (`WorldPartitionRuntimeLevelStreamingCell.DataLayers`), mapped via `DataLayerInstanceWithAsset` → asset names
  like `RoundConfiguration_Coldsnap` or `TheDam_01_Lighting_PinkSunrise`. Data layers = round variants, weather.
- **Bug we hit:** actors with generic names (`MergedScatterActor_0`, `Model_0`, …) exist in many cells. Keying
  objects by `Actor.Component` without the cell made them overwrite each other, giving components the wrong root
  and dropping thousands of instances. Fix: detect names used in >1 cell and key them `Name@cell` (rewrite the
  references inside that cell's JSON before parsing). Dam loot points went 7 865 → 11 708.
- Level instances (`LevelInstance.CookedWorldAsset`, `LevelInstanceSpawner.LevelInstance`) point to separate
  `LI_*.umap`; expand recursively and compose transforms.
- Transforms: UE rotator → matrix (FRotationMatrix rows, transposed), quaternions standard, `world = parent ∘ local`
  through `AttachParent`; component properties = class template (`*_GEN_VARIABLE`, `Default__`) merged with the
  level's overrides; HISM/ISM instances in `PerInstanceSMData[].TransformData`.

Three loot sources:

1. **Sockets** — static meshes carry `StaticMeshGameplayTagSocket` tags `Socket.LootContainer.<Cat>.<Obj>`;
   `DA_LootContainer_*` maps tag → container class.
2. **Placed** actors with loot components (`LootInteractionComponent`, `ItemContainerComponent`, …).
3. **Spawners** (`WeightedActorTypes`) driven by the activity tree:
   `ActivityNode` (`ContentTags` = round variant, `SubnodesMin/Max` = k-of-n branch choice,
   `bUseWeightingForChildNodeSelection` + `Weight`) → `ActorSpawnerActivityContainer` (`SpawnersMin/Max` of its
   `SpawnerConfigs` = a pool). A spawner with several `PlacementPointList` points uses exactly one of them.
   The list counts only when the component's `PlacementMethod` is `PointList`; otherwise it is a leftover.
   Exported as `pools[]` and per-spawner `activities[].{pool, choices, p}`.

The in-game map square comes from `DA_*_MapWidgetMetaData` (`WorldPosition`, `WorldSize`):
`u = (x − pos.x)/size.x`, `v = (y − pos.y)/size.y` (X right, Y down, verified by overlaying points).

## 2b. What the client build leaves out (server-only data)

The player's build is cooked without some classes, so their assets exist only on Embark's servers. The list is in
`PioneerGame/Config/DefaultEngine.ini`, `[/Script/UnrealEd.CookerSettings]`. Read it with
`dotnet run --project ../exporter -- file PioneerGame/Config/DefaultEngine.ini <out>`; the file is UTF-8 with BOM and
CRLF line ends, so use `grep -a`. Checked in builds 26619995 (frozen) and 27111993 (live), which are identical here.

`+ClassesExcludedOnDedicatedClient` (stripped from the client):

| Class | Origin | What it is / what we lose |
|---|---|---|
| `WidgetBlueprint`, `GroupActor`, `MetaData`, `ObjectRedirector`, `InterpCurveEdSetup`, `MatineeActorCameraAnim` | UE engine defaults | editor-only objects; nothing of interest |
| **`DynamicLootTableDataAsset`** | Embark | contents of the "dynamic" containers. The `ItemContainerComponent.DynamicLootType` tag (`Loot.Container.AmmoBox`, `.MedicalBag`, `.RaiderBackpack`, `.WeaponCase`, `.GrenadeContainer`, `.FruitBasket`, `.WeaponsRack`, `.BlizzardEmergencyBox`, `Loot.Activity.Frigate.*`, `Loot.Activity.Collector.*`) is matched against a table's `Key`. **No item lists or odds for raider containers in client data.** |
| **`StaticLootTableDataAsset`** | Embark | static loot tables (the `StaticValueLootTableDataAsset` subclass *does* ship: 74 under `Pioneer/LootTables/`, rows without weights) |
| **`LootPlacementHandler`** | Embark | per-map actor that chooses which value tables fill socket containers and with what value budget (`SpawnValue`, weight multipliers): **the odds for socket containers** |
| **`StaticSpawnerBase`** | Embark | a spawner base class; the `ActorSpawner`s the map uses do ship |
| `AIVisibilityBlockerBoxComponent`, `AIVisibilityBlockerSphereComponent` | Embark | AI line-of-sight blockers; not loot |

`+ClassesExcludedOnDedicatedServer` holds only UE's defaults: fonts, particles, sound nodes, widgets and the like.
Other cook rules leave out only editor, test and debug content:
- `DefaultGame.ini` `DirectoriesToNeverCook`: `/Game/Editor`, `/Game/Pioneer/Editor`, `/Game/Testing`,
  `Maps/IntegrationTest`, `Maps/ActorPalettes`, MetaHuman plugins and the like;
- primary asset types with `CookRule=DevelopmentAlwaysProductionNeverCook`: perf tests, the debug interface, the
  development spawnables.

The asset registry (`AssetRegistry.bin`, 147,803 assets) does not list the excluded assets at all.

The schema still ships in the `.usmap` type mappings, but with no instances:
- `DynamicLootTableDataAsset { Key: GameplayTag; Entries: DynamicLootConfigEntry[] }`
- `DynamicLootConfigEntry { MatchQuery, bStopIfMatches, Entries: DynamicLootTableEntry[] }`
- `DynamicLootTableEntry { Item, ItemQuery, QualityLevel, StackSize, DurabilityConfig, Distribution{bUseRange, Quantity, QuantityMin, QuantityMax, Weight} }`

Backend data the client downloads is cached in `%LOCALAPPDATA%\PioneerGame\Saved\PersistentDownloadDir\GameDataCache\GameDataCache.json`. It is a Windows DPAPI blob (current-user scope, no extra entropy), so a program running as that Windows user opens it with `[Security.Cryptography.ProtectedData]::Unprotect(bytes, $null, 'CurrentUser')` (PowerShell; works from WSL via `powershell.exe`). Inside: `{ManifestId, SchemaVersion, Signature, GameData}`, where `GameData` is a JSON string with battle pass, codex, community events, items (5,012: tags, recycle/scrap outputs, upgrades), level groups, mastery objectives (weighted reward pools), store offers, projects, quests, ranks, seasons and skill trees. **No loot tables:** no `DynamicLoot`, `LootTable`, `Loot.*` tag or container type anywhere (checked 2026-12-13). Items are referred to by `gameAssetId` (int32); each `DA_Item_*` has a `PersistenceDataAsset` → `DA_Persistence_*` with the same number in `AssetId` and a readable `Identifier` tag (`Online.Item.…`), so every id maps back to an item and its name. Crafting recipes are the offers with `offerType: "Crafting"` (`ownerGameAssetId` = the bench). Read it offline with the game closed, keep the output out of the repo, and do not publish it.

What client data does give: **which items can appear in socket containers** (`DA_Item_*.StaticLootPlacement[].SocketTag`, 145 of 152 socket tags), without odds (issue #12). Community maps and wikis have no more: MetaForge says its data is gathered by its team and the community, and arcraiders.wiki lists uncited category pools per container.

## 3. Viewer (this repo)

- `exporter textures` → `T_InGameMap_*` as WebP + `materials.json`. Underground/second-floor layers come from the
  map material `MI_UI_InGameMap_*`: vector params `MapOuter` / `UndergroundOuter` are a rectangle (x, y, w, h) in
  the world square (aspect ratios matched the textures exactly).
- Levels do not cover the same area. On Stella Montis the lower level (`_Bottom`, rect y 0.23–0.82) reaches
  further south than the upper image (`MountainCompound_01`, y 0.17–0.72): 9 spots of 421 lie outside the upper
  image, all at z ≈ 21–22 m, i.e. on the lower level (issue #7; checked by projecting every spot into each level's
  rect). The viewer draws the other levels dimmed under the current one, so such spots sit on their own level's
  image instead of in black.
- **Which level a spot is on** (`lv` on spawners, a `lv` list parallel to a group's points) = the level the in-game
  map shows when the player stands there. Loot spots carry no level (World Partition actors, no sublevel per
  floor), and absolute heights overlap between floors (Stella Montis: both floors span 12–48 m), but the maps
  have **`PioneerMapLayerVolume`** actors: brush volumes with `MapLayer` = `EMapLayer::UnderGround` (the default,
  property absent) or `EMapLayer::surface`. UnderGround shows the map material's `UndergroundTexture`, surface its
  `MapTexture`. On Stella Montis the "underground" texture is the **upper** floor (`MountainCompound_01`); the
  heights confirm it: spots in UnderGround volumes have a median of 34 m, in surface ones 20 m.
  - `scripts/map_layers.py` reads them from the datamine's map cells (`out/maps/.../Maps/<Map>`) into
    `cache/map-layer-volumes.json`: BrushComponent location / rotation / scale plus the BodySetup's convex pieces
    as face planes. Resolve object references by the export index after the last `.` of `ObjectPath`; names like
    `BrushComponent0` repeat within a cell.
  - Counts: Stella Montis 96 UnderGround + 68 surface; Spaceport 12 and Blue Gate 53, all UnderGround (outside
    them the surface map shows).
  - Rules in `scripts/loot_data/levels.py`: inside an UnderGround volume → that layer. It wins where both kinds
    overlap: 488 of 489 such spots on Stella Montis have a plan drawn only on the upper image. Inside a surface
    volume → the map layer. On maps with UnderGround volumes only, outside them → the map layer.
  - Result: Stella Montis 2195 upper / 953 lower, Spaceport 247 underground, Blue Gate 1212 underground.
  - Where the plan is drawn on one level image only, the volumes agree with it for 97% of spots. The rest are
    spots on the outside of Stella Montis, mezzanines and the like, where the volume is what the game shows.
  - **Fallback** (`guess_levels`): spots outside every volume on a map with both kinds (18 on Stella Montis), or no
    volume data. It uses `cache/level-masks.json` (exporter `masks`, run by `build_data.py`: per level image, the cells that have a drawn
    plan, i.e. a third of the pixels neither transparent nor near black) and heights, in three steps:
    1. a plan under the spot on one image only → that level;
    2. on underground maps, more than 5 m below the 8 nearest surface spots → underground, at most 3 m below →
       surface;
    3. otherwise, the level of the nearby decided spot with the closest height.
  - The fallback agrees with step 1 on 99% of spots (leave-one-out), but only with about 80% of the volumes on
    Stella Montis, because the floors interleave in height. Where they disagree, the heights side with the
    volumes, so do not use the fallback for whole maps.
  - The viewer draws spots of other levels as dashed outlines in the item's colour, under the current level's
    spots. Dashed means only that: an event-only spot gets a light ring, and a rival branch a thin yellow outline.
    Selecting a spot (click, search result, link) switches to its level. The card and the search results name
    the level.
- **`build_data.py`** (`scripts/build_data.py`) runs the whole data side, skipping steps whose output is newer than
  their inputs:
  1. map textures and items (exporter `items`, see "Search by item" below; both only on the first run or with
     `--game`, because they need the paks);
  2. level masks;
  3. map-layer volumes;
  4. `scripts/import_data.py` (code in `loot_data/`), which slims `out/maploot/*.json` into `public/data`.

  `--force` reruns every step. `scripts/paths.py` finds the datamine output next to the checkout or next to the
  main checkout when run from a git worktree; `ARC_DATAMINE_OUT` overrides it.
- **Search by item** (#12). The client has no odds (§2b), so the viewer shows where an item *can* appear.
  - **Export:** `exporter items` reads every `DA_Item_*`: its `StaticLootPlacement[] {SocketTag, ExcludeTags}` and,
    from the `DA_UIMetaData_*` beside it, the name key, `QualityLevel` (1–5 = Common…Legendary) and icon. The
    result is 986 items; the 274 that can be placed get 96 px WebP icons in `public/icons`.
  - **Import:** `loot_data/items.py` names them from `<datamine out>/i18n/items.json`; the string-table namespace has to
    be matched case-insensitively. Items with the same English name are merged, leaving 243 entries in
    `data/items.json`.
  - **Matching:** a socket group gets `can` = the items whose SocketTag is its tag or a parent of it, with no
    ExcludeTag matching, both compared case-insensitively. 236 of the items occur on the maps.
  - **Viewer:** typing a name offers items above the results. Picking one (`i=` in the URL) shows only the
    containers that can hold it, whatever the category switches say, and lists their kinds and spots. A socket
    card lists "Can contain …", and each item there picks that item.
  - Raider containers are not covered, and the UI says so.
- URL state: `#<map>/@<x>,<y>,<zoom>/l=<level>&s=<spawner>|p=<group>.<i>&f=<items on>&q=<search>&i=<item>` (view centre in
  game metres; `f` = indices into the map's sidebar rows in base 36, only when they differ from the defaults, so a
  data re-import that reorders rows changes what old `f` links show).
- Vite + Leaflet (`CRS.Simple`), canvas renderer; clicking a spawner highlights its pool and rival branches.
- Object pictures (`public/thumbs`, §6c) in the sidebar row popover, the marker tooltips and the spot card.
- Phone access: `tailscale serve --bg --http 5180 http://127.0.0.1:5180` (WSL2 NAT hides the port otherwise) and
  `server.allowedHosts` in `vite.config.js`.

## 4. Spot renders — asset export (`exporter meshes|landscape`)

`scripts/scene.py <Map> spawn|placed|far|<id>` collects, per spot, every static mesh instance within 150 m
(origin distance; the renderer culls exactly by bounds at 60 m) and nearby landscape proxies. It loads the scan
cache once and buckets instances on a 100 m grid (753 Dam scenes in ~45 s).

**Meshes** (`../exporter/Meshes/`): `sm.TryConvert(out StaticMeshDto, EMeshQuality.Highest)` → LOD0 vertices,
indices, sections. CUE4Parse API notes (v1.2.2): DTO types are `StaticMeshDto` / `MeshLodDto<MeshVertex>`;
`MeshVertex.Position/Normal(FVector4)/Uv`; materials via `cm.Materials[section.MaterialIndex].Material`
(`FPackageIndex.Load<UMaterialInterface>()`). Texture decode: `UTexture2D.Decode(new ExportOptions())` →
`.Encode(opts, out ext)` (PNG) → SkiaSharp → WebP. SkiaSharp native assets must match the managed version
(2.88.9); the 4.x natives throw "type initializer for SKObject".

**Material heuristics (Embark naming)** — walk the instance → parent chain:

| Param / suffix | Meaning | Use |
|---|---|---|
| `CR` (`CR Texture`, `Base_Material_CR`, `1. Material CR`) | colour + roughness in alpha | base colour, ignore alpha |
| `_CA` | colour + alpha | alpha-test **only for vegetation roots** (`M_Vegetation*`); rocks also use `_CA` with alpha = AO |
| `_NA/_NHA/_NOA` of `M_PropPreset_Masked*` | packed normal + **opacity mask in the alpha** | param `NA`, tiled by `NA Tile` / `NA Tiling Amount`, clip from the material (default 0.3333); chain-link, steel grates, flat scrap. Ignored until 2026-12-16: fences rendered as solid walls (100, 143, 149), scrap as a black checker (156). `PROPMASK=0` turns it off |
| `_CH` | colour + height | landscape layer textures; drop alpha |
| `NOH` / `NR` / `NXX/NMX` / `Normal` | normal XY in RG (+occlusion/height/roughness) | rebuild Z, flip G (DirectX → OpenGL) → `<tex>_n.webp` |
| `Mesh Lidar Color` | world colour map | see §6 |
| roots `M_BrokenGlassSDF`, `*Decal*`, `M_SplineThicken`, `M_Wires*`, `M_Cables*` | glass, decals, shader-thickened cables | glass translucent, cables dark, decals hidden |

First pass found base colour for only 42 % of slots; logging the parameter names of misses (`misses` in the
metadata) showed the `CR` convention and pushed it to ~90 %.
Materials with no colour parameter anywhere in the chain sample their texture directly in the base material
(`M_Road_Dirt_02_B` → `T_Road_Dirt_02_B_CR`, the grey dirt roads behind 105). Fallback: the base `UMaterial`'s
`ReferencedTextures` (a list of `FPackageIndex`), only when exactly one of them has a colour suffix (`_CR/_C/_CS/
_CA/_CH/_BC`) and the root is no decal, glass, light or FX material (those reference noise, gradient and atlas
textures that are no base colour; a first, looser try put noise on glass and gradients on glows). `Color Base`
is now a colour parameter too (`M_ArchitecturePreset_ConcreteDamage_01`). 85 slots of the Dam gained a texture.
To refresh only the misses: delete their `m/<hash>.json` and rerun `exporter meshes` on their paths (cached
meshes are skipped by the presence of the metadata).

**Landscape** — use CUE4Parse's converter, not your own heightmap decode:
`MeshConverter.TryConvert(ALandscapeProxy, ULandscapeComponent[], ELandscapeFlags.Mesh | Weightmap, out dto,
out heightMaps, out weightMaps)`. Vertices are in proxy-local quads; world = proxy root transform (scale e.g.
100, 100, 250). Decoding `HeightmapTexture` by hand (R<<8|G) produced spikes — the decoded texture's low byte
is noisy; the converter is smooth.
Per proxy we also store `SectionBase` and the component's `OverrideMaterial` "Color" texture.

## 5. Spot renders — renderer (three.js; replaced by Blender, §6, and not carried over from the arc-maploot repo)

Coordinates: UE is left-handed Z-up (cm). A root group with matrix swapping Y and Z maps UE → three. Because
that matrix (and mirrored instances with negative scale) flips handedness:

- two-sided materials turned lit faces black (three flips normals on back faces) → patch the shader so
  `faceDirection = 1.0` (this also fixes normal-map tangent frames);
- normal maps need `normalScale = (1, −1)`.

Landscape surface: four heaviest paint layers per proxy packed into an RGBA weight texture; layer textures
tiled every 4 m; multiplied by the tile's baked colour-variation map `T_<Landscape>_Color_x<i>_y<j>` (one per
1008 × 1008-quad tile; tile index = SectionBase // 1008). The colour map alone is near-white (mean ≈ 0.85) — it
is a multiplier, not albedo. Layer → texture mapping is by name (the landscape material graph is too complex to
evaluate): e.g. `South_VolcanicRed_Coarse` → `T_South_VolcanicRed_Coarse_01_CH`, `Forest_Needle` →
`T_South_Forest_GroundSoil_01_CH`; grass layers → flat green; `LandscapeVisibilityLayerInfo` → cut holes;
unpainted areas (under buildings) → neutral dirt instead of black.

Lighting: each weather is a `Pioneer_Sky` actor in a cell tagged with a lighting data layer (`scripts/lighting.py`
→ `<Map>.lighting.json`): `Sun` (DirectionalLight `RelativeRotation`, `Intensity` lux, `Temperature`),
`Capture Based Sky Light` (colour, intensity), `SkyAtmosphere` (Rayleigh colour/scale). Renderer: sun direction
from the rotator; colour = Kelvin × atmospheric transmittance (Rayleigh optical depth × air mass, scaled by the
preset's `RayleighScatteringScale`) — a low sun goes orange like UE; three `Sky` as background + PMREM
environment (IBL) at low intensity + warm hemisphere bounce; PCF soft shadows (4096², frustum ±60 m);
ACES tone mapping, exposure 0.9; a light saturation/contrast grade.

Far background (`scene.py <Map> far` → `scenes/<Map>/_far.json`): every landscape proxy as a decimated grid
(`scripts/landscape_lod.py`, every 4th vertex, colour map only) plus instances of meshes ≥ 25 m (buildings,
cliffs, the dam) within 4.5 km. Needs `logarithmicDepthBuffer` and a 9 km far plane; fog thinned to
`FogExp2(0.0000042)` so the horizon stays visible.

Camera: eye view at 1.7 m above terrain (downward ray), from the direction (12 headings × 3 distances) with the
clearest line of sight to the spot; top view 45° from ~25 m with geometry above spot + 2.5 m removed (roof
cut-away shows interiors). Markers: a beam + ring on every point the spawner may use.

Batch: `scripts/shoot.mjs` drives `chrome-headless-shell` (playwright-core) with
`--use-angle=swiftshader --enable-unsafe-swiftshader`, 3 pages in parallel, waits for `window.renderState`.
~6 s per image. Images go to `public/shots/<Map>/<id>.<eye|top>.jpg`; the viewer's info card shows them.
`scripts/render_map.sh <Map>` runs everything for a map (only on explicit request — it takes hours).

## 6. World colour ("lidar") projection — how the mapping was found

Nature materials (`M_Nature_01_South`) have a texture param `Mesh Lidar Color` = `T_TheDam_01_Color_Meshes`
(2048², a satellite-like colour map of the whole region) and scalar `World Scale` = 4033. No parameter
collection held the bounds. Guessing "4033 m from the landscape corner" did not match. What worked:
template-match a known landscape colour tile against the lidar texture with FFT normalized cross-correlation
(numpy), trying scales and the 8 orientations → peak 0.87 at 256 px per tile, no rotation, tile x4,y6 at
pixel (1024, 1536). So the texture is an 8 × 8 grid of 1008-quad tiles: `uv = (world − landscapeQuad0) / (8 × 1008 × quadSize)`
where `landscapeQuad0 = proxyOrigin − SectionBase × quadSize`. (`World Scale` ≈ half of the 8064 m extent.)
The renderer multiplies nature materials by `lidar / 0.46` at 75 % strength.

## 6b. Path-traced renderer: Blender Cycles (`scripts/blender_render.py`)

Same inputs as `render.html` (scene json, `_far.json`, `public/assets3d`, lighting presets); Blender 5.3 official
tarball in `~/opt`, run headless:
`blender -b --factory-startup -P scripts/blender_render.py -- scenes/<Map>/<id>.json eye|top|both out.jpg [samples]`
(with `both`, `{view}` in the output path is replaced by `eye` / `top`), or
`… -- @batch.txt [samples]` with lines `<scene> <eye|top|both> <out>`: one process renders several spots.
Env knobs: `SUN` (5), `SKY` (0.1), `EXPOSURE` (0), `FILL` (60 W camera fill), `PRESET`, `NOFAR=1`, `W/H`,
`SAVE_BLEND=x.blend` (+ `NORENDER=1`) to inspect the scene in the Blender UI. `NORENDER=1` alone builds,
places the camera and x-rays every shot of a batch without rendering (times the CPU phases in ~5 s per shot).
`RAYCAST=scene` uses Blender's `scene.ray_cast` instead of `scripts/raycast.py`; `RAYCAST=check` runs both and
prints `RCDIFF` lines where they disagree (the run then follows `scene.ray_cast`).

The code is in `scripts/spot_render/`; `scripts/blender/` holds what the thumbnails use too (reading meshes and textures,
node trees, decals, the tint blend). Each knob is read and explained in the module that uses it.

| Modules of `spot_render/` | What they do |
|---|---|
| `batch.py`, `spot.py`, `map_data.py` | builds the spots one after another; one spot's scene file and objects; files shared by a map |
| `landscape.py`, `terrain.py`, `ground.py`, `grass.py` | landscape components near the spot, their mesh, paint layers and scattered grass |
| `near.py`, `far.py`, `placing.py`, `models.py`, `spline.py`, `instancing.py` | meshes around the spot, the background, each instance once |
| `loot.py`, `highlight.py`, `markers.py`, `lights.py`, `sky.py` | the loot model and how it stands out, beam and ring, lamps, sun and haze |
| `materials.py`, `outputs.py`, `plants.py`, `detail.py`, `tarmac.py`, `lamps.py`, `swatches.py`, `world_color.py` | materials |
| `shoot.py`, `shot.py`, `rays.py`, `kinds.py`, `indoors.py` | one picture step by step; what is known about its surroundings |
| `sight.py`, `footing.py`, `eye_camera.py`, `top_camera.py` | choosing the camera |
| `cutaway.py`, `top_cut.py`, `cut_geometry.py`, `unroof.py`, `xray.py` | what is cut, hidden or made see-through |
| `cycles.py`, `exposure.py`, `picture.py` | render settings, auto exposure, the render and its grade |

- **GPU in WSL2**: CUDA works on the RTX card; OptiX fails to initialise (error 7804) — use `DEVICE=CUDA`.
  Default 64 samples + OIDN denoise (was 128 until 2026-12-09, see `docs/RENDER_SPEEDUP.md` Phase 4).
- **Axes**: UE → Blender is (x, −y, z)/100. Mirror applied to vertex data (flip y, reverse triangle winding) and to
  instances as F·M·F, so negative-scale instances need no special casing and normal maps need no extra G flip.
  UVs: UE v points down → sample at (u, 1 − v).
- **Instances**: linked duplicates (one mesh datablock per asset, one object per instance) — 7–8k objects build in
  a few seconds.
- **Textures**: set every image to `alpha_mode = 'CHANNEL_PACKED'`. Embark's alpha holds masks/roughness/height;
  with the default (straight) alpha Cycles un-premultiplies colour by it → black blotches, missing rust panels.
- **Game vertex normals dropped**: with `normals_split_custom_set_from_vertices` foliage rendered black from every
  side; Blender's own smooth normals are fine (UE meshes already split vertices on hard edges). `MESH_NORMALS=1`
  re-enables them.
- **Foliage**: `_CA` alpha → hard cut (>0.4) via a Transparent mix, 35 % Translucent BSDF so backlit leaves glow;
  `transparent_max_bounces` 128 (dense cards exhaust the default).
- **Sky**: `ShaderNodeTexSky` `MULTIPLE_SCATTERING`, sun disc off, sun lamp separately. Sky rotation convention
  (probed by rendering): `sun_rotation = atan2(x, y)` of the to-sun vector. The physical sky is very bright: strength
  0.1 against a sun lamp of 5 — at 0.45+ the blue sky drowns the sun and everything turns cold.
- **Far background must not cast shadows**: with PinkSunrise's 15° sun the far mountains shadowed the whole scene
  (looked like "the sun does nothing"). `visible_shadow = False` on the far collection.
- **Aerial perspective**: per-material mix towards an emission of the *same sky node sampled in the view direction*
  (z clamped ≥ 0.02), factor 1 − exp(−(d·0.00042/m)²), camera rays only — fog blends exactly into the sky.
- **World colour (lidar)**: same projection as §6; the `_Color_Meshes` texture's alpha is empty, so the "inside the
  map" mask is an explicit bounds test, not the texture alpha.
- **Level lights** (`scene.py` → `"lights"` in the scene json): Point/Spot/RectLightComponents read straight from
  the raw umap/cell JSON (the loot cache keeps positions only). ~830 on The Dam, almost all blueprint lamps (ceiling
  fixtures, street lights) whose components are serialised in the level with overrides only — missing values use UE
  defaults (Intensity 5000 unitless, cone 44°, rect 64×64 cm). Units → candela: unitless/625, lumens/(4π or spot
  solid angle), nits × area; legacy non-inverse-squared lights ×16. Blender W = cd·4π·`LIGHT_GAIN` (0.6). Cells in
  alternative data layers (Night lighting, Harvester, `_Open` doors, ColdSnap) are skipped.
- **Auto exposure** (`AUTOEXPOSURE`, on): 160×90 / 8-sample pre-render → log-average luminance →
  EV = 0.7·log2(0.03 / avg), clamped −1…+4. Sunlit outdoor shots land at ≈0 EV, interiors +2…+4 EV — like the
  game's eye adaptation.
- **Big meshes near the spot**: buildings and the dam have origins far from the spot, so the per-spot mesh list
  (instances by origin within 150 m) missed them and interiors lost their floors. The map-wide big-mesh list
  (`_far.json`) is also checked against the spot radius — but only for bounds < 600 m: `SM_StaticCloudsSphere`
  (the cloud dome) and backdrop islands have bounds around the whole map and shadowed everything.
- **Top-view cut-away**: when a ray straight up from the spot hits architecture (indoors), every non-nature material
  becomes transparent to camera rays above spot + 2.5 m (still casting shadows); switched per shot through a
  view-layer attribute (`scene['cut']`). The camera fill light then moves under the cut, above the spot.
- **Water** (`|M_Water*` roots, no base texture in the game material): dark green, roughness 0.06, IOR 1.33,
  noise bump. Water planes in `BP_WaterPlane*` without a mesh override get `SM_WaterPlane_32x32` (BP default).
  Note: the dark gap below the walkway in the "railing" sample is not water — it is a landscape hole over the
  underground research complex.
- **Ground anti-tiling** (`ANTITILE=0` to compare): each paint layer is sampled twice — as is, and rotated 37°+,
  scaled ×0.63 and shifted — blended by a soft low-frequency noise mask, then × a 0.78…1.18 large-scale brightness
  noise; all in landscape-quad space so it is seamless across proxies. Breaks the visible 4 m stone grid.

### Vegetation the level data does not contain

- **Landscape grass** (`scripts/grass.py` → `public/data/<Map>.grass.json`): bushes, grass tufts, gravel, twigs and
  needles are `LandscapeGrassType` varieties that UE spawns at runtime from the landscape material's Grass output —
  they are in no umap. The cooked material keeps `CachedExpressionData.GrassTypes` (the list) but not the graph
  that binds each type to a paint layer, so `LAYER_GRASS` maps layers to types by name (Forest_Needle →
  LG_Forest_Needles_01, …; Forest_Bark → twigs + LG_Generic_Bushes_Medium is a guess). Each variety: mesh,
  `GrassDensity` = instances per 10×10 m (UE: area cm² / 1e6), scale ranges + scaling mode, `EndCullDistance`.
  The renderer scatters them per landscape proxy: uniform random points within min(cull, 150 m) of the spot, kept
  with probability = layer weight, not on visibility holes or slopes > ~41°, aligned to the ground normal with a
  random yaw; then instanced with geometry nodes (one point cloud + Instance on Points per mesh — 55k instances
  build in 0.5 s). Ground clutter gets the world-colour tint (in the game it blends with the ground via RVT).
  Inspect assets with `exporter show <package>` (raw export JSON).
- **Mid/far tree ring**: the near scene stops at 60 m and the far list only had meshes ≥ 25 m, so the distance had
  no trees. `scene.py far` now also lists every tree instance on the map (`TREE_RX`, ≥ 4 m; 14k on The Dam) under
  `"trees"`; the renderer instances those within 1.5 km (`TREE_RANGE`).
- **Ground brightness**: the paint-layer textures are dark (~30 % sRGB ≈ 0.07 linear albedo); multiplying by the
  normalised colour map left the ground near-black and the (correctly coloured) scattered stones popped out.
  Ground = layers × colour map × `GROUND_GAIN` (2.5) / 0.68.

### Camera, rock detail, blueprint lamps

- **Sun behind the camera** (`SUNBACK`, off by default): the eye-level search (12 directions × 800/500/300 cm) can
  add −cos(view, to-sun)·SUNBACK in the horizontal plane, so front-lit faces win over backlit ones. Tried at 450:
  fewer backlit silhouettes, but the user judged the views no better and sometimes worse (it trades the clearest view
  for lighting) — reverted to 0, kept as a knob.
- **Rock detail** (`DETAIL=0` to compare): `M_Nature_01_South` has "-Detail Mapping" on with "Detail Tile - U/V"
  15; the texture is the parent material's default `T_South_Base_Detail_CloseUp_01` (packed: RG normal, B albedo,
  A roughness; found in the parent's `CachedExpressionData.ReferencedTextures`). The renderer tiles it 15× over UV0:
  albedo overlay around its mean 0.48 (35 %), RG added to the base normal (G flipped, DirectX → OpenGL). The
  `TA_South_Base_Detail_01` texture array next to it decodes with `ta.DecodeTextureArray` (`exporter texarray`,
  writes `t/<name>_<i>.webp`): slice 0 is the close-up texture again at 2048 px, slice 1 a coarser rock detail.
  `DETAIL2` (default 1, chosen over 0.5 in review) blends slice 1 tiled `DETAIL2_TILE` 4× as a second layer: albedo overlay around
  its mean 0.44, normals mixed by weight. No measurable render cost.
- **Blueprint templates for lamps**: level entries of BP lamps hold overrides only; `World.templates()` (`maploot/world.py`,
  class chain from the exported BP JSON) gives the component template — intensity, `IntensityUnits` (most are
  Lumens, median 50 lm), colour, cone. Positions already came through `KEEP`. 7.7k of 9.2k BP actors on The Dam
  have templates; 29 BP assets (audio, AI) are not exported.
- **Emissive light geometry** (`scripts/emissive.py` → `public/data/emissive.json`; `EMIT=0` to compare): bulbs,
  tubes, screens and glow props use master materials `M_MasterLight_Lightbulb_01`, `M_MasterLight_Emissive_01`,
  `M_BlockoutPreset_Glow`, `M_SoundTrap_IndicatorLight`, `M_LightGeo_*`. The script finds those MIs in the exported
  mesh metadata, resolves their packages from the datamine file list and keeps `LightColor`/`LightIntensity`
  (`EmissiveColor`/`EmissiveIntensity`). Many MIs store intensity 0, because the lamp blueprint drives it at
  runtime, so 0 means the `EMIT_DEFAULT` of 60. `_off` instances stay dark. The renderer uses
  emission = colour × intensity × `EMIT_GAIN` 0.15 over a light diffuse base. Screens multiply in their texture.
  `M_LightGeo` helper cards emit, but are invisible to camera rays. Cycles samples emissive triangles as lights, so
  visible fixtures also light the room. The prop presets with an emissive mask (`M_PropPreset_*+XEM`, with
  `EmissiveIntensity` 0, set at runtime through the mask channels): `exporter matparams` writes
  `m/<hash>.params.json` (per-section textures, scalars, vectors, static switches, blend mode, clip) for meshes
  whose materials match `Decal|Mural|Sticker|XEM`. Only ~10 of 128 XEM MIs on The Dam switch `Use Emissive` on
  (green door frames, floodlights, a light pole, a construction lamp, a battery). `EMIT_XEM` (default off since review: it only turned door frames green and lit nothing useful; `EMIT_XEM=1` on) adds
  emission = `EMIT_GAIN` × `EMIT_XEM_GAIN` 0.3 × intensity × `EmissiveColor` × the packed mask's **B** channel
  (R grime, G edges, B lit parts; G was tried first and lit every edge). No measurable render cost.
- **Decals** (`DECALS`, default on): from the same params files. Atlas cell from Columns/Rows/Position, colour from
  CA/ColorAlpha/BaseColor/CR × Color Multiply, alpha from the colour texture alpha, the mask's R or the NA alpha,
  × Opacity Amount / Mask Global Opacity, clipped for masked blend modes, mixed with transparent. No measurable
  render cost.
- **Brighter interiors, without the site-plan look**: `LIGHT_GAIN` 0.6 → 1.0. Under a roof, auto exposure adapts
  more than outdoors: `AE_TARGET_IN` 0.04, `AE_STRENGTH_IN` 0.75, max +3.5 EV (outdoors 0.03 / 0.7 / +4). A first
  pass at 0.06 / 0.85 / +5 together with the top-view fill at ×4 lit everything evenly and white, like a building
  plan. Now the top-view fill under the cut is ×1.5 (`FILL_TOP_IN`), so the lamps make the light pools.
- **Saturation grade** (`SAT` 1.1 outdoors, `SAT_IN` 1.35 indoors): applied to the written image as
  luminance-preserving saturation. AgX plus the dusty, desaturated game textures came out almost grey indoors. The
  `AgX - Punchy` look was tried and dropped: darker, not more colourful.
- **X-ray around the marker** (`XRAY` 0.75; 0 = off): after the camera is placed, rays from the eye to 28 points
  on the marker (ring + lower 1.6 m of the beam) collect every object in between. Only those objects get copies of
  their materials with a see-through mask for camera rays. The mask is active inside the marker's screen
  rectangle (`Window` texture coordinate, feather 0.06), nearer than the marker (`Camera` coordinate −z), and
  above floor level (2 cm over the spot, so the floor under the ring stays solid). Shadows and bounce light are
  unchanged. The first version put the mask on every material, driven by view-layer attributes. It worked, but
  every shot took about 3× longer (about 1.5–2 min instead of about 30 s). Per-occluder copies cost nothing
  measurable.
- **Indoor camera height from the room floor** (`Footing.floor`): `Footing.terrain` only accepts terrain. Under an
  underground complex the terrain is floors below, so the eye clamped to spot − 1.5 m + 1.7 m and ended up about
  20 cm above the floor, looking into a wall. Indoors the eye height now comes from the first solid hit going down
  from 2 m above the spot. Higher eyes exposed two more bugs:
  - A whole building counted as non-solid for the visibility test when any one of its materials matched
    `Glass|Decal`; a single leak decal on `SM_POI16_FloodedPowerhouse_01_A_West` did it. The camera then stood
    behind its wall. A mesh is now non-solid only if all its materials are glass or decals.
  - Indoors, a candidate is rejected (`embedded`) if it is within 0.2 m of something, or if at least 12 of 16
    probe rays first hit a back face. That means it is inside a closed mesh. A single back face is normal: game
    interiors are full of one-sided panels.
- **Indoor cut-away cuts everything** (trees and terrain over an interior hid it); it only turns on when a ray up
  from the spot hits a roof.
- **Fixes from the 74-spot review** (each with a switch to get the old behaviour):
  - *Missing terrain tiles* (`LAND_REACH` 8000 cm): scenes listed proxies whose **corner** was within 300 m, so a
    spot near the far corner of its own 252 m tile lost it (37 of 1099 scenes; 501 lacked a neighbour). The
    camera then stood on the grey void under the map and props seemed to float (136, 125). The renderer adds every
    proxy whose square is within 80 m, and `scene.py landscape()` now tests the square too.
  - *Wrecks are not roofs* (`CUT_PROPS=1`: old): a roof hit on a mesh named `Wreck|Vehicle|Car_|Truck|Bus_|Heli|Tank`
    with only `M_Prop*` materials is skipped, otherwise the 2.5 m cut slices the wreck (136). All props were
    skipped at first: spots under a shelf in a glass dome (148) or a substation (114) lost their good cut view.
  - *A roof also needs walls* (`INDOOR_WALLS` 5 of 8 rays at 1.2 m, `WALL_REACH` 40 m; 0 = roof only). 15 m missed
    the walls of big halls (162, 102), which then rendered black from above.
  - *Trees over top views* (`TOP_TREES=0`: off): outdoors, 7×5 rays through the top frame hide tree objects hit more
    than 2 m above the spot; x-ray only cleared the marker's rectangle and a crown filled the frame (136, 155).
  - *Outdoor ground on structures* (`FLOOR_OUT`): when terrain is > 1 m below the spot, the eye candidate stands on
    the first solid non-terrain hit within 4 m below. The dam crest walkway (130) had the camera low against the
    wall.
  - *X-ray every marker in view* (`XRAY_TARGET=1`: old): up to 6 markers, nearest first, one rectangle each. With
    several points the target is their centre, where no marker stands (126).
  - *Top exposure around the marker* (`AE_CENTER` 0.35, top view indoors): Gaussian-weighted log average around
    the projected target. Barely helps when sunlit ground and a dark room share a frame (113); a stronger room
    light (`FILL_TOP_IN` 3–5) does more.
- **Second review: scored cameras, unroofing, light through the cut** (old behaviour behind a switch each):
  - *Light through the cut* (`CUT_LIGHT`, default on): the cut used to hide the roof from camera rays only, so the
    roof still shaded the room and indoor top views were black next to sunlit ground; no exposure or fill (×3, ×5)
    fixed that (113, 102, 112). Hiding it from all rays lets sun and sky in. Rooms read and one exposure fits room
    and ground. This was the real fix; `FILL_TOP_IN` is now 3.
  - *Geometry cut* (`CUT_GEO`, default `gn`; `mesh` = bmesh copy, `0` = shader only): for indoor tops with the light
    cut, objects wholly above the cut get `hide_render` and objects crossing it a `cut_geo` Geometry Nodes Delete
    Geometry modifier (point-domain selection, so a face goes only when all its points are above). Only objects whose
    every material got the cut-away, within `CUT_GEO_R` m (default 60) of the spot: a modified mesh is not instanced
    any more, and cutting the whole map raised a batch process from 6.6 to 9.7 GB. Restored after the render.
    Blender 5: modifier inputs are set with `md.properties.inputs.<Socket_N>.value` (`md['Socket_N']` fails).
    The modifiers are then evaluated once into real meshes (`meshes.new_from_object`), shared by the objects that
    cut one mesh at the same local plane, and every mesh the cut leaves with a single rendered user gets an invisible
    second user (`cut_twin`, all ray visibility off). Cycles bakes the transform into single-user meshes, and then a
    cut box over a room (114, `SM_Substation_01_ConcreteBase`) rendered black inside; with two users it is right.
    Not float precision (shifting the scene to the origin did not help). Found by bisecting the cut objects on the
    room's brightness, then toggling visibility per ray type in the saved .blend (`SAVE_BLEND`).
  - *Eye camera score* (`CAM_OLD=1`: old): the old search took the farthest candidate with a clear ray to the
    target, the centre of the points. It ignored a wall or trunk filling the frame (130, 131, 156), points other
    than the centre, and candidates hanging in the air. Now: rings of 12 candidates (8, 5, 3 m; outdoors under a
    roof or wreck 12, 8, 5 m and 3 m high, to show the context, 136). The old score ranks a ring, and the best 4
    get the full score:
    - visible share of up to 4 points (foot and middle);
    - a 3×3 grid of view rays, penalising a solid hit closer than 2.5 m or a tree within 6 m;
    - no ground under the camera: −800, because `Footing.outdoors` clamps to 1.5 m under the spot, so a candidate beside
      the dam crest floated in the air looking at the parapet's outer face (130);
    - more than 1.5 m below the spot;
    - a tree as the first thing in front of the target.

    A closer ring is tried only when this one has no good view. Every `scene.ray_cast` costs about 1–3 ms with a
    few thousand objects. A full score for all 36 candidates took 17 s per shot (the old search 2 s), the ring
    order about 5 s. That is still +3 s per shot: the next speed task.
  - *Top camera heading*: 8 headings at the old offset (12.7 m out, 18 m up). Score: visible points minus the
    tree-crown share of a 3×3 grid of frame rays; the old north-west heading wins ties and is kept when clear.
    Hiding trees was confusing: a trunk with nothing above it. They are hidden only when every heading is at least
    35 % crowns, and only standing ones (height > 4 m and > 0.6 × the width): lying logs were hidden too (131).
  - *Unroof instead of x-ray squares* (`TOP_UNROOF=0`: off): in an outdoor top view, objects over a point that start
    0.5 m or more above it are hidden (sheds, catwalks, corrugated roofs). Wrecks and vehicles stay. A point inside
    a one-mesh building (walls and roof in one mesh, wider than 4 m, starting below the point: the round tank of
    143 / 149) switches the shot to the indoor cut instead.
  - *X-ray skips what the marker leans on* (`XRAY_NEAR` 0.9 m; 0 = old): hits within 0.9 m of a marker's axis are
    the floor, wall or shelf it stands on. They darkened the dam parapet (130) and turned transformer tops
    see-through and black (152).
  - *Section colour* (`CAP`, default 0): emission on the inside of cut walls (back faces). Dropped: game meshes don't
    share one winding, so a pipe in 113 turned grey from the front, and leaf cards turned white. Kept: `VOID` — below
    the cut, camera rays that leave the scene see dark grey instead of the sky (101 is deep under the terrain).
  - *Prop tint* (`TINT`): `M_PropPreset_*` MIs with `Use Tinting` pick colours from the curve atlas `CA_Prop_Colors`,
    row `Swatch Curve` (0 = `CC_Prop_Colors`: 6 constant keys, 0.1 apart). `Swatch Color (0.33|0.66|1)` are 1-based
    indices: lockers "_Red" use 2, checked against each MI's `RT Base Color`. The packed tint mask is the `Mask`
    texture's R, else the NXX normal's B (levels 0.33 / 0.66 / 1, 0 = untinted rust). `MF_Prop_TintMask` is cooked
    out, so the blend is a guess: swatch × texture luminance × 2. Red lockers and green consoles appear. Only row 0
    is handled; other rows (cars, containers) stay untinted. `exporter matparams` now also covers `M_PropPreset`
    (1397 meshes, 5 min).
  - *Decals*: only 18 mesh decals are rendered. The ~660 projected decals (`BP_Decal_CrackTarmac_01` 492, drains,
    wall damage, 15 `DecalActor`s) are not exported, which is why decals barely change a shot.
- **Third review** (switches in brackets restore the round-2 behaviour):
  - *Loot model on the points* (`LOOT=scenes/_thumbs/thumbs.json`, off by default): the object the spawner spawns
    (the thumbnail manifest from `scripts/thumb_list.py`, §6c) is placed on every point with the point's own
    rotation. map_loot keeps positions only; `scripts/spot_xforms.py <Map>` reruns its build with
    its own `place` function, so each rounded point remembers its 3×3 matrix → `scenes/<Map>/_xforms.json` (14 k points, 6 s).
    Loot objects are named `loot_*` and are not solid: the camera search, roof test and x-ray ignore them (the roof
    test hit the backpack on 71 and called the spot indoors), except the near-cover grid (156 put the camera right
    behind a weapon case). The beam starts 0.25 m above the model and the ring goes around it. The model also
    answers "is the marker on the stairs?" (WeaponsRack): the rack stands in front of them.
  - *Highlight variants* (with `LOOT`): `MARKERS=full|ring|beam|off` drops the beam (ring only), the ring (beam only)
    or the whole marker where a model stands on the point. `HILITE=tint` paints the model one bright colour (`HILITE_COLOR`, hex), `rim` keeps
    its texture with a glowing fresnel edge, `outline` adds an inverted-hull contour (a Solidify copy with flipped
    normals, emissive on its back faces, transparent on the front; width `HULL_W` × camera distance, set per shot).
    Their glow is multiplied by *Is Camera Ray*: as real emission it lit the floor around the model and blew it out
    to white after auto exposure. `HULL_FLIP=1` inverts the face test (wrong here: the hull covers the model).
  - *Chosen default* (review 2026-12-12): loot models on (`LOOT` defaults to `scenes/_thumbs/thumbs.json`,
    `LOOT=off` disables; a map without `_xforms.json` renders without models), `HILITE=tint`, `HILITE_COLOR=ff2bd6`
    (magenta), `MARKERS=beam`. The rim glow lost to the flat colour: it depends on the view angle, so a flat side
    seen nearly head-on (the second WeaponsRack cabinet) gets no colour, and in sunlight it blows out. Without the
    beam a model behind a wall (126) has nothing pointing at it; the ring is redundant next to a coloured model.
  - *Points out of the frame* (`VIS_FRAME=0`): marker visibility ignored the frame, so a view of one of 126's two
    points scored like a view of both. Now a point out of the frame counts 0, in the frame but hidden `VIS_IN` 0.5
    (x-ray brings it back), clear 1.
  - *Walls in front*: a wall between camera and marker within 0.9 m of the marker no longer counts as "what it
    leans on" (`BLOCK_STRICT=0`; only the floor under it, or a hit within 0.4 m of the tested point); the near-cover
    grid counts hits up to 0.45 × the distance to the spot (`NEAR_FRAC=0`: fixed 2.5 m); a solid between camera
    and spot centre costs 100, not 20 (`HIT_W`). 126 had picked a view from the corridor through a closed window.
  - *Scattered spots, eye view* (`AIM_CLUSTER=0`): points spread over more than 12 m (156, 152: 15–17 points over
    30 m) are aimed at their densest cluster (most points within 10 m); the centre of 156 fell between two
    spillway walls, so every candidate faced a wall. The top view keeps the centre and shows all points.
  - *X-ray weaker, none in the top view* (`XRAY` 0.5, was 0.75; `XRAY_TOP=1`): at 0.75 the stairs in front of the
    WeaponsRack marker vanished and the marker read as standing on them; in the top view x-ray only blackened the
    transformer tops next to the points (152). Unroofing and the cut show the points there.
  - *Road over a culvert* (`CUT_R_RE`, `CUT_R` 10 m): when the roof is a highway, bridge or road mesh (124), the cut
    is limited to a cylinder around the spot (radius ≥ spread + 6 m, view-layer attribute `cut_r`). Cut whole, the
    road's embankment vanished and the camera saw through the terrain's visibility holes (where the game fills in
    the road mesh) into the void.
  - *Unpainted terrain* (`GROUND_DEFAULT_TEX=0`): some landscape components carry only the visibility layer (the
    town of 114). Their zero layer weight fell back to a flat dark brown × colour map: a brown mass. Now the
    spot's most used `Fine`/`Dirt` layer texture fills unpainted ground, tinted by the colour map as usual.
    Superseded for most of them: the weights do exist. Some components are cooked with an empty
    `WeightmapLayerAllocations` (2 of the Dam's 176 proxies, the town of 114 among them), which is all the CUE4Parse
    converter reads. The component's `MaterialInstances[0]` names the textures (`Weightmap0..n`) and each layer's
    channel (`LayerMask_<layer>`); `MobileWeightmapLayerAllocations` gives the texture index (its channels are
    repacked: don't use them). Decode unpremultiplied: alpha is a layer too, and a premultiplied decode zeroes RGB
    where it is 0. `LAND_MATW=all` runs the method on every component: byte-identical to the converter on 12 of 12.
    With the weights, 114 also gets its rocks, bushes and grass. The default texture is still the guess for the 2
    components whose instance has one texture in two slots (ground weights dropped by the cook).
  - *Tree trunks* (`M_Nature_01_TreeTrunk`, `_CX` textures): the `_CX` texture is a colour layer with coverage in
    alpha; where alpha is 0 the RGB is compression garbage (black/white blocks: the checker trunk in 137). It is
    composited over a bark base: `TrunkBaseColor` tiled by `TrunkTileU/V` when `EnableTrunkBlend`, else the flat
    `TRUNK_BASE` colour (guessed pale bark, `178,170,156`), mixed by a smoothstep of alpha (±`BlendRange`); the
    trunk normal follows the same mask. Needs `matparams` for those meshes (`MATPARAMS_WANT` includes `TreeTrunk`).
  - *Tarmac* (`M_Tarmac*` without a base texture, the highway segments of 124/125): world-projected like the game:
    two colour sets (`0. CR 1` / `0. CR 2`, or `Color World Space` / `… 2`) at `Tiling 1` / `Tiling 2` cm, blended
    by the R channel of `4. Mask` at `Mask Tiling`, times `1. Tint`. The colour sets are almost plain grey in the
    game files too; the cracks are in `0. NOH 1|2`,
    strongest in B (occlusion) and A (height): with only the RG normals connected a shaded road stayed plain.
    Both now darken the colour; `TARMAC_AO` 3 and `TARMAC_DEPTH` 0.7 are stronger than physical, so the cracks
    read from 25 m. The two sets blend by `4. Mask` with the game's `4. Breakup Low|High`. Not reproduced: the
    large-scale tint (which mask drives it is not known). Needs `matparams` (`M_Tarmac` in the list).
  - *Void colour* (`VOID_RGB`, default dark soil `46,40,34`): what camera rays see below the map under the top cut.
  - *Land under a local road cut* (`cut_land`): the hole beside the road in 124/125 was our own cut. The 10 m cylinder
    sliced the slope next to the culvert (and hollowed the boulder); the terrain there has no hole. With a road cut
    (`cut_r` > 0), terrain, rocks and plants now stay whole unless terrain covers a point. (A first reading, "a
    landscape hole the game fills with the road", was wrong: rendering with `scene['cut'] = 0` and terrain only
    showed it.)
  - *Light blockers* (`SM_LightBlockBox_*`): invisible in game, they keep sunlight out of interiors. Rendered,
    the 76 × 45 m boxes over the spillway (132) were flat grey walls and roofs. Now shadow-only (no camera,
    diffuse, glossy or transmission rays), not solids, and the ray caster skips every object hidden from the
    camera (these and the cut twins).
  - *Never drawn* (`spot_render/hidden.py`): `1M_Cube`, the invisible quest volumes (up to 145 m long, grey walls on
    Blue Gate), the fog and light volumes `SM_LightGeo_*`, and decal planes that still have their placeholder material.
    Pictures rendered before this still show them.

### Viewer integration

- `scripts/shoot_blender.sh <scene.json …>` writes `public/shots/<Map>/<id>.<eye|top>.jpg`. These are the same
  names the three.js `shoot.mjs` used, so the viewer's info card needs no change (it shows a shot when the
  file loads).
- The script can resume: finished shots are listed in `public/shots/<Map>/blender.txt` and skipped
  (`FORCE=1` re-renders them). A failed shot leaves `<id>.<view>.fail.log`.
- It is a wrapper around `scripts/shoot_blender.py`: duplicate scenes (same JSON apart from `id`) are rendered
  once and copied; `JOBS` Blender processes run in parallel (default 3, the GPU is saturated at 3);
  `SHOTS_DIR` changes the output root (tests).
- One process renders both views of a spot, and `BATCH` nearby spots in a row (default 8, greedy spatial groups
  per map). A process that dies is retried: the spot it died on alone, the rest of its batch in a new process.
  A shot counts as done only when the renderer logged `saved <file>`.
- Stop and resume: Ctrl-C or SIGTERM stops the driver and its Blender processes; at the next start the batch lists
  (`.run.<pid>.<k>.txt`) and logs a stopped run left in the shots dir are read, and every shot logged as saved is
  kept, so only the shot each process was in the middle of is redone. Blender runs in its own session: a Blender
  that gets SIGINT itself cancels the render and the script would save the half-finished image. After `kill -9`
  of the driver, also `pkill -x blender`. Renderer changes do not invalidate `blender.txt`: use `FORCE=1`.
- `scripts/render_map.sh <Map>` is the whole chain: lighting → far background (twice, so newly exported meshes
  get bounds) → grass → spot scenes + export → `emissive.py` → `shoot_blender.sh`.
- Dev-only `window.__select({type:'spawner', id})` opens a spot's card in a headless browser, for checking
  shots without clicking the map.
- Placed-container shots use the id `<group>#<i>` → `<group>_<i>`. Scenes made by hand from a bare group id
  do not match it.

### Look-dev loop and timings

- **Reference set:** `scripts/lookdev/sample.txt` has 6 outdoor spots; `indoor.txt` has 5 interiors.
  - `S=<dir> scripts/lookdev/sheet_bl.sh <tag>` writes `sheet_bl_<tag>_{eye,top}.jpg` (3×2).
  - `scripts/lookdev/sheet_in.sh <tag>` writes `sheet_in_<tag>.jpg`: rows are spots, eye on the left, top on
    the right.
  - Re-render both after every renderer change and compare with the approved sheets in `docs/lookdev/`.
- **Approved looks are git tags:** `look-v1` (emissive lamps, calm indoor exposure, saturation) and `look-v2`
  (x-ray around the marker, indoor camera fixes).
- **Measured cost now (2026-12-13):** 64 spp, 3 jobs, batches of 8, loot models: 11.2 s per shot throughput on
  the 74-spot sample, TheDam_02 (1652 shots) ≈ 5.1 h. The GPU is busy 92 % of the time, so the CPU side is
  hidden; what is left is GPU work.
- **Diagnosing a wrong-looking surface** (the 2026-12-14 round: 105, 114, 124, 125, 132, 137). Steps:
  1. Save the scene: `SAVE_BLEND=s.blend NORENDER=1 python3 scripts/bench/run.py one.txt out --views top`.
  2. Ask what the pixel shows: `blender -b s.blend --python scripts/lookdev/probe_hits.py -- x,y …`. It prints
     object, material and textures along the camera ray.
  3. Read the result:
     - *A material with no image texture* means the grey fallback in `material()`. Check the mesh JSON:
       `materials[i]` is null and `misses` lists the parameter names. Then dump the material:
       `Exporter list "<regex>"` finds the package path, `Exporter json PioneerGame/Content/…` (without
       `.uasset`) shows its parameters and `TextureStreamingData`. Seen: tarmac (world-projected, no base
       parameter), dirt roads (texture only in the base material).
     - *An object that should not be visible* (`SM_LightBlockBox`, 76 × 45 m) is a game helper. Look for
       `Toolkit/ProcStructures` and invisible-in-game helpers before blaming the cut.
     - *A flat area in the void colour* is the world seen under the map. An edge that is a circular arc is our own
       cut: render the saved .blend with `scene['cut'] = 0` before blaming the data.
     - *A newly textured `_CA` material with a checker* needs the alpha test (`ConcreteWeeds` in 114 after the
       base-material fallback).
     - *A texture that is right but shows blocks or a checker* (`_CX`) means RGB is garbage where alpha is 0. View
       the channels separately before changing UVs or tiling (the UV path in 137 was a dead end).
  4. Validate any exporter fallback on the whole list before rendering. The first referenced-texture fallback
     "fixed" 692 slots, and the list showed noise on glass, gradients on glows and decal atlases. It was narrowed
     to 85 slots.
  5. Back up `public/assets3d` files before re-exporting (they are not in git), and compare the old and new
     metadata. A full before/after on the sample uses the old metadata plus a frozen HEAD renderer.
- **Benchmark from a frozen copy:** `run.py` starts a new Blender per batch, and each reads the renderer anew.
  Editing it during a 30-minute run mixes versions (it happened once). Copy the whole `scripts/` folder next to it,
  `cp -r scripts _scripts_<tag>` (listed in `.git/info/exclude`; the scripts find their files from the folder above
  them), and pass `--script _scripts_<tag>/blender_render.py`.
- **Historical cost** (RTX 5070 Ti, CUDA, 1280×720, 128 spp + OIDN, one shot per process): 34–35 s per shot on average with
  `scripts/bench/run.py` (an earlier "70 s, 22 shots in 26 min" was wrong; see `docs/RENDER_SPEEDUP.md`). Outdoor shots with grass and the tree ring take longest. About half of each shot is single-threaded
  Python scene building on the CPU (mesh load, instancers, ray-cast camera search); the GPU is at 99 % only
  during the render. The Dam's ~1100 scenes × 2 views come to about 43 h, so batching (one build for both views,
  shared meshes across nearby spots) comes before any full run.
- **Both views and batches in one process** (`docs/RENDER_SPEEDUP.md`, Phases 2–3) give the same pixels as
  one process per shot (min PSNR 76.8 dB over 40 cluster shots, noise floor ~77–80 dB). Things that had to be
  reproduced per view, because a single-view process built them differently:
  - near meshes more than 2.5 m above the spot are hidden in top (`top_skip`), and the far-tree ring of top also
    gets the trees that top skipped;
  - grass is scattered once per view (different radius and random points), two collections;
  - **grass tint per view:** a mesh scattered as grass is loaded tinted, and so are its near/far placements. The
    eye's grass set is larger, so a bush that is grass only in eye gets an untinted copy for top
    (`Placer.grass_view`). Without it, foliage in 3 of 20 cluster tops changed by up to 30/255;
  - the cut-away nodes are inserted for top and removed after it; the indoor test runs per view (they disagree
    on some spots, e.g. 76, and that is kept). The cut-away goes only into the materials the spot's objects use,
    as shared node groups per spot (`cutaway.py`): cutting every cached material of the batch made the top
    view and the end of a spot slower with each spot (4 → 15 s and 2 → 9 s by the 8th spot).
  - Between spots `clear_spot()` removes the spot's objects with one `bpy.data.batch_remove` (removing ~7000
    objects one by one took ~35 s per spot) and purges orphans; meshes, materials, images and node groups
    stay cached with fake users. A spot rendered after others matches it rendered alone (≥ 94 dB).
- **Ray casts** (camera search, indoor test, unroofing, tree hiding, x-ray) go through `scripts/raycast.py`
  (`Caster`): bounding spheres of all mesh instances on a 16 m grid in numpy, then local-space `BVHTree`s of the
  meshes a ray passes, nearest first. `scene.ray_cast` walks all ~70 000 instances (grass, trees) per ray:
  ~18 ms each vs ~0.26 ms. Same objects and normals; float32 differences of a millimetre can flip a near tie
  (a grass blade vs a rock under the camera), which moves the camera by under a millimetre and changes the
  noise pattern (PSNR ~35–50 dB vs the old path, same framing). An object hidden during the search is masked
  in the caster (`rc_hide`); there is no need to re-evaluate the depsgraph per hidden object.
  - Do not call `bpy.context.evaluated_depsgraph_get()` in a loop after hiding objects: it re-evaluates every
    time (the top tree hiding spent 2 s on that).
  - **AE probe via OpenImageIO:** loading the 160×90 probe with `bpy.data.images.load/remove` made the main
    render rebuild the whole Cycles scene although persistent data was on (~1.5 s per shot). `OpenImageIO`
    reads the same pixels (bit for bit; rows flipped to bpy's bottom-up order).
- **Killing a run:** `pkill -f` with a pattern that also appears in your own shell command kills that shell
  (exit 144). Use `pkill -x blender`, then kill the `sheet_*.sh` loops / the `shoot_blender.py` driver by PID.

## 6c. Object thumbnails for the tooltips (`scripts/thumbs.sh`)

A picture of each sidebar group's game model, alone, so a player knows what "Wall Junction Box" or "Tape Drive"
looks like. ~205 objects over all 7 maps; the whole chain takes ~2.5 min, the render itself ~70 s.

```sh
dotnet build ../exporter            # once: the `sockets` mode is new
scripts/thumbs.sh                # resolve → export missing meshes → render; FORCE=1 to redo existing pictures
scripts/thumbs.sh BP_RaiderCache_WA BP_SocketContainer_Gvt_BinTrash_01_A   # just these (overwrites)
```

**Steps** (`scripts/thumbs.sh` runs them in order):

1. `scripts/thumb_list.py scenes/_thumbs` → `thumbs.json` (group id → parts `{mesh, comp, matrix}`, column-major UE
   transforms like the scene files) and `meshes.txt`. Groups come from `public/data/<Map>.json`, class paths from
   the map_loot build (`out/maploot/<Map>.json`; `public/data` drops them), blueprints and meshes from the raw dumps
   (`out/assets`).
2. `exporter meshes` + `exporter matparams` on `meshes.txt` (only missing meshes are exported; tint swatches need
   the params).
3. `exporter sockets meshes.txt scenes/_thumbs/sockets.json`: every `StaticMeshSocket` of those meshes.
4. `thumb_list.py` again, now placing parts on their sockets.
5. `scripts/thumbs.py` (Blender, one process for all objects) → `public/thumbs/<group id>.webp` (256 px, alpha) and
   `public/thumbs/index.json` (ids that have a picture; the viewer reads it instead of probing, so no 404s).

**How a model is resolved:**

- **Socket groups** (environment containers): the static mesh whose `StaticMeshGameplayTagSocket` carries the
  group's tag (a grep over the dumped `SM_*.json`; every tag on the 7 maps has one). Where several meshes carry the
  tag (Lockers, Agave, Resin trees …) the one referenced most often in the scan caches wins. Then **every** loot
  socket of that host gets its container blueprint (`DA_LootContainer_*`: tag → class) at the socket transform:
  with only the group's own lid, a locker bank showed open compartments and a kitchen counter holes where the
  other lids go.
- **Blueprints** (placed, spawned, and the socket containers): components from the class chain (child first;
  `*_GEN_VARIABLE` templates and the `Default__` object's native components, later classes override earlier ones).
  Parents come from `AttachParent` (native) and the SCS tree (`ChildNodes`, `ParentComponentOrVariableName` for
  roots that hang under a native component). World = parent world ∘ relative transform.
- **Attach sockets matter:** a Raider Ammo Box's lid is an SCS node with `AttachToName: "Lid"` on the box mesh;
  placed at the box origin it sank into the box (the box looked open). The socket transforms are not in the
  datamine dumps of these meshes, hence the exporter's `sockets` mode.
- **Left out:** components with `bVisible: false` or `bHiddenInGame` (and their children: the Raider Cache's
  open crate hides under the closed one), and dressing by mesh name — `Scatter|Grass|Twigs|Leaves|Decal|Puddle|
  Dirt|Signage|Dune|Debris|_Volume_` (grass and twigs around a cache, the snow dune that swallowed the winter
  cache, the Harvester's damage volume). The base cache keeps its crate only, without the sign on a stick.
- **Skeletal meshes** (`BP_ARCBeacon_01`) go through `exporter meshes` like static ones. **Materials the blueprint puts on
  a mesh** follow its path: `/Game/…/SM_X#1=/Game/…/MI_Red` (slot 1). The three `BP_TubeDeliveryStation_*` differ only
  by them, and get their mesh from a parent blueprint: `class_chain(…, blueprints=True)`, for the pictures only (in the
  loot data most containers would take the parent's name, "Container"). The parent has to be dumped (`exporter json`).
  About 45 more objects have such materials (snowy versions mostly); their pictures were made before and don't show them.
- **Tint without a swatch:** an instance with its own `Tint` and no `Swatch…` number means that colour
  (`thumbnail/swatches.py`). 11 older pictures were made without this rule.
- Nature sockets show the host plant or tree (resin →
  pine, moss → fallen log): the tag's host *is* what the player looks for.

**Rendering (`scripts/thumbs.py`, code in `scripts/thumbnail/`):**

- Materials (`materials.py`): base colour, prop tint swatches, decals, glass, glowing bulbs; no lidar tint, fog or
  cut-away. Reading meshes and textures, node trees, decals and the tint blend are in `scripts/blender/`, shared
  by the scripts that run in Blender.
- **Prop tint, all rows** (`swatches.py`; thumbs only so far; `spot_render/swatches.py` still knows row 0 alone): most props have a
  neutral grey `CR` texture and get their colour from the tint, so a missed tint means a grey thumbnail. Three gaps
  in the old copy, which left 42 of 205 objects grey (red tool trolley, blue suitcase, beige fridges):
  - *Other atlas rows*: `CA_Prop_Colors` has 31 `CurveLinearColor` rows (`CC_Prop_Colors`, `CC_Blue_Colors_01`,
    `CC_OffWhite_Colors_01`, car / bus / container palettes, …); `Swatch Curve` is the row index (suitcase 14 =
    blue). Dumped once with `exporter show` per curve into `scripts/prop_colors.json` (keys per channel; most are
    constant 0.1 apart, a few rows use other spacing and linear keys). Caveat: the JSON dump of a fixed array
    writes `FloatCurves`, `FloatCurves[1]`, `FloatCurves[2]` as separate keys.
  - *Packed mask*: XEM / XAM-materials have no `Mask` texture; the tint mask is the `Packed Mask` R (X = tint,
    G = emissive or AO, B = metal), measured on the trolley / freezer / closet textures.
  - *`Use Swatch Colors` = false*: the instance's `Tint` vector is the colour itself (suitcase, fridge).
- **Studio** (`studio.py`): grey world (ambient 0.9) + three sun lamps aimed relative to the camera (key upper left, fill right,
  rim behind) — suns, so a 30 cm medkit and a 10 m bus are lit alike. AgX Medium High Contrast, exposure −0.5
  (the prop textures are pale), transparent film, 32 spp + OIDN.
- **Framing:** three-quarter view (38° off the front, 24° up), 28° lens; the camera distance is solved from the
  actual vertices (not bounding boxes) so the object fills 92 % of the frame, then centred with lens shift.
- **Which side is the front** (`front.py`, `probe.py`): props are axis-aligned, so the choice is ±X/±Y. A geometric guess (the group's
  lid/door/drawer flush with a face; else the thin side of a panel; else the pivot, which sits at the back of
  wall props) gets a 15 % bonus, then four 64 px / 4 spp probe renders score each side by the mean luminance
  gradient inside the silhouette × √coverage, and the busiest side wins. Plain back panels and edge-on views lose.
  The guess alone picked the back of ~10 cabinets (a drawer spanning the full depth is flush with front and back;
  console lids sit near a side); the probes fixed all of them for +0.2 s per object.
- Measured (RTX 5070 Ti, CUDA): 205 objects in 68 s total, 0.3 s each including the probes (0.1 s without).

**Pitfalls hit:**

- **Pure black faces** (a crate side, switchgear fronts): props close walls with two coincident, opposite-facing
  planes; in Cycles each shadows the other. Fix: back faces are transparent to every ray (`Backfacing` → mix with
  Transparent), like UE's one-sided materials. That needs the exported triangle order kept as is: after the y
  mirror it is already counter-clockwise from outside. The spot renderer reverses it ("mirror → reverse
  winding"), which flips every face to back-facing — harmless there because it never culls.
- **Shader-thickened cables** (`M_SplineThicken`) are flat cards in the mesh: a black slab across a panel. Hidden,
  and left out of the framing (as are decals and `M_LightGeo/Portal` helper cards).
- **Normal maps off** (`NMAP=1` to compare): the rebuilt `NOX` normals give dark camouflage-like blotches up close
  (ammo box, husks). At spot-render distance they never showed.
- `public/data/*.json` has no class paths; read them from the map_loot build output.
- In the viewer, merged rows show the base version's picture (Raider Cache, not winter / self-destruct / First
  Wave); markers and cards show their own group's picture (the winter cache in Cold Snap).

## 7. Tried and dropped

- **Modifying the main datamine tool for viewer needs** (adding a texture package there) — the user wanted the
  viewer separate; the viewer got its own exporter project instead.
- **Claude in Chrome for screenshots** — extension not connected; headless Chromium via playwright-core instead.
- **Hand-decoded landscape heightmaps** — noisy (see §4).
- **Landscape colour map as albedo** — washed out white (it is a multiplier).
- **GTAO ambient occlusion** — bright seams where rock shells and decal layers overlap; disabled (kept behind `?ao=1`).
- **AgX tone mapping + strong sky IBL** — grey-blue, flat; ACES + weaker IBL + warm bounce + grade instead.
- **Sky dome mesh as background** — clipped by the camera far plane; use the PMREM environment as background.
- **HLOD proxies as horizon** (suggested by research) — the game ships no HLOD actors; `<Map>_P_EHEOutput` holds
  baked cable meshes, not HLODs.
- **Lazy-loading the render `<img>` in a hidden card** — never loads; load eagerly and reveal on `load`.

## 8. Research notes (what others did)

Searched GitHub / datamining forums. Closest prior art is Blender-side: BlenderUmap2, umodel_tools (per-game
"game profiles" for materials), UEFormat, FortnitePorting. Nothing public for ARC Raiders/Embark materials or
browser re-rendering of UE levels. Most useful tip for later: headless WebGL via Mesa llvmpipe
(`--use-angle=gl`, Xvfb, `LIBGL_ALWAYS_SOFTWARE=1`) was ~4× faster than SwiftShader in Microlink's benchmark.

Second pass (Dec 2026):
- **FModel Summer 2026 update** (Aug 2026) added *Views → Export Session → World*: a whole level (SM, ISM, SK,
  landscape, lights, streaming levels) in one go, **USD only** (`.usda`); sockets/attachments may be misplaced.
  FModel is built on CUE4Parse, so this is the same data we read directly — useful as a cross-check of our
  placement, or as a shortcut into Blender/UE if the renderer is ever swapped. Materials still come as textures +
  parameters only (cooked builds have no material graphs), so the §4 naming table is needed either way.
- **Alternative renderers**: Blender (Eevee/Cycles, `blender -b` scriptable) gives real GI/AO/volumetrics;
  Unreal Editor (USD import or JsonAsAsset's experimental level placement) gives Lumen + the same sky/fog model,
  closest to the game but heaviest to set up. Both still need hand-rebuilt shaders.
- Not useful for us: UEFormat/AutoMat (we write our own `.bin` + read MI params directly); RenderDoc/Ninja Ripper
  (injects into the live game — never with Easy Anti-Cheat).
- Other engines: Unity → AssetRipper (rebuilds a Unity project incl. scenes); Source → BSPSource (`.bsp` → `.vmf`)
  + Blender Plumber. Keep one adapter per engine (extract + axis/unit/offset transform) and one shared renderer.

## 9. Checklist for another UE game

1. Keys + `.usmap` + correct `EGame`/provider; verify with `list`.
2. Export main umap + cells to JSON; build a key → object index **including the cell** for duplicate names.
3. Find the game's loot vocabulary: socket tags, loot components, spawner classes, activity/round systems.
4. Find the minimap data asset (world square) and texture; verify axes by overlaying points.
5. For renders: dump material parameter names of misses and write the game's naming table (§4).
6. Landscape via the converter; colour maps may be multipliers; find world-projected maps by template matching.
7. Lighting from the level's sky actor per weather data layer; attenuate a low sun by atmosphere.
8. Iterate looks on a fixed sample set (we used 6 spots × 2 views) before any full-map run.

## Floor labels ("Floor 2 of 3")

The game has no floor numbers, so they are measured from the level geometry, per spot. `scripts/floors.sh <Map>` runs
all of it, with the section pictures below; step by step:

1. `FLOORS=<dir> blender -b --factory-startup -P scripts/blender_render.py -- @list 64` builds each spot's scene and,
   instead of rendering, stores vertical ray hits around every point (`scripts/floors_scan.py`; the list lines are
   `<scene.json> eye x.jpg`).
2. `python3 scripts/floors.py <dir> <map> -v` turns them into `public/data/<map>.floors.json`. It overwrites the
   file, so keep all scans of a map in one directory.
   Known weak spots: an open yard with walls and gear (152, transformers) reads as a roofed level; mezzanines
   change the count between neighbours in one hall (102, 139, 145, 162).
   **Neighbours have to agree** (2026-12-29). Where the ground around gives no clear level, a spot takes it from the nearest
   one in the building that knows it (`share_ground`): by a floor at the same height, or all the floors when it sees
   too little of the building. What still disagrees with neighbours on the same height gets no label (`contradicted`,
   outliers first). `public/data` has the labels to show, `cache/<map>.floors.json` all of them, for the sections.
   Measured as pairs of spots within 15 m and 0.6 m in height with different numbers: Dam 4 of 152 before, 0 now
   (3 groups without a label). This says the numbers are consistent, not that they are right: look at section pictures.
   A spot counted from its lowest floor also loses the label when a neighbour within 10 m stands on a floor below that one
   (`undercut`): 11 of 83 such labels on Stella Montis, 15 of 315 on the other six maps.
   All seven maps, pairs with different numbers: Dam 0 of 151, Riven Tides 0 of 39, Buried City 0 of 55, Blue Gate 0 of 30,
   Frozen Trail 2 of 120, Spaceport 1 of 53, Stella Montis 1 of 74 (measured before `undercut`).
3. The viewer shows the label and a small section of the building in the spot card (`floorBox` in `site/src/features/loot-map/main.js`).

**Section pictures ("Cut open" in the spot card):** `python3 scripts/sections.py <Map>` renders one per indoor spot (all
points under a roof) to `public/shots/<Map>/<id>.section.jpg` and lists them in `public/data/<Map>.sections.json`, which
the viewer reads. Resumable; `--index` only rewrites the list; lines `<Map>/<id>` in `scripts/sections_skip.txt` are left out
(with the map, because maps use the same ids for different spots). Run it
after `floors.py`. The frame is 10–20 m high (`HMIN`, `HMAX`): with the whole dam in view the marker was lost. With
scattered points the cut goes through one on the floor the label names.

How it came about: `scripts/lookdev/section.py` renders a saved scene from the
side with everything in front of the spot cut away (213, 121, 134; ~27 s each on top of the scene build). They showed
that 121 (and 120, 141 next to it) lies under ground: its "floor 2" is the yard above, so the floor label is wrong there.
Lighting, 2026-12-21: the first trial lit everything with a shadowless sun from the viewer (flat). Now the level's own
light (sun, sky, lamps) and auto exposure from a 12 % pre-render (log-average without sky and cut fill). With only the
camera clipped, the cut walls still stopped the light and most rooms rendered black; `OPEN=1` (default) also drops
everything in front of the cut plane for light (objects wholly in front hidden, the rest transparent there through a
position test in every material), so daylight enters each room from the open side like a doll's house, with shadows
and falloff into the room. The cut fill is a dark charcoal scaled against the exposure. 1600 × 900, 128 samples:
timings in RENDER_SPEEDUP. `SUN_OPEN=1 AE_TARGET=0.08` turns a sun
that is more than 30° off the view to 15° off it (height kept): buildings cut from the shaded side were lit by blue sky
only. Not the game's hour of day; approved 2026-12-24, both are the defaults now. Outdoor spots (149, 152) give useless sections.

**Full Dam render of 2026-12-16, what the review found:**

- *Stale scenes.* Only `shoot_blender.sh` was run, on scene files of 2026-12-07: 568 of 1099 had no lamps, 538 lacked
  terrain tiles (black ground), 93 lacked water planes. `shoot_blender.py` now refuses scenes older than `scene.py`.
- *Spline meshes.* `SplineMeshComponent` (2148 on the Dam: roads, highway, pipes, cables, river) was drawn unbent: a
  staircase of slabs. `scene.py` appends the bend to the mesh path (`.../SM_Road#sp=<20 numbers>`), `bend()` in the
  renderer follows Unreal's slice transform. 606 of 658 road pieces meet the next one within 20 cm.
- *Far-apart points.* The camera aimed at the mean of a spawner's points, which can be inside a wall or between two
  towers. Beyond 6 m (`AIM_GAP`) it aims at the point nearest to the mean (102 spawners).
- *Second run, 2026-12-19* (fresh scenes, 1648 shots in 18621 s = 11.3 s/shot, no failures) had the faults above gone,
  but the lamps showed another one: `bUseInverseSquaredFalloff=false` lights were treated as intensity x 16 cd with 1/d^2,
  so the red 2 m spots of the supply stations lit the ground for tens of metres. Now a node tree gives them Unreal's
  legacy falloff, intensity x (1 - (d/radius)^2)^8 with the default exponent. The 164 spots near such lamps were rendered again.
- *Small faults fixed the same day* (only the spots they touch were rendered again):
  - The "flat grey plates" in the flooded hall were water lilies: `M_South_Swamp_WaterLilyCluster_01` samples its texture in
    the base material, so the exporter finds none. `BASE_TEXTURES` in `spot_render/materials.py` names such textures by root material.
  - The "brown void beyond the terrain edge" was mostly our own cut: at 2.5 m above the spot it sliced off every hillside
    too. Terrain and rocks are now cut only when they cover a point or stand above the cut on 7 of 16 samples around the
    spot (a room sunk in the ground, 146, 101: there the void is right, keeping the land hid the room). `LAND_KEEP=0`: old.
  - Top view with the point and its beam hidden from all 8 headings (86, 187): steeper (68, 80 deg), then nearer cameras.
    Where nothing helps, the x-ray works in the top view as well. `TOP_STEEP=0`: old.
  - Wrecks that hide their marker (`BP_Husk_BaronHead_WA_*`): the beam grows until it stands 2.5 m out of the wreck.
  - Eye camera inside a bush (`GameModeLocationMarker_200`): candidates with a plant within 1.5 m on 5 of 9 rays lose.
  - `BP_HarvesterCore_0` eye was almost black: the indoor exposure hit its cap. `AE_MAX_IN` 3.5 -> 5.5 EV; this also
    brightens the flooded hall, darker since the lamp fix.
  - To find every shot a change touches without rendering: `NORENDER=1 python3 scripts/bench/run.py all.list out --views
    both --batch 8 --jobs 3` and grep the logs for the `FIX` and `land above the cut` lines (824 spots in 36 min).

### Top views: trunks, land inside buildings, tree crowns (2026-12-24)

Three top views had come out worse with the 2026-12-19 rules (`ActorSpawner_106`,
`BP_SocketContainer_Raider_FruitBasket_…_1197214704`, `GameModeLocationMarker_…_1188171090`). Causes and fixes:

- Tree trunks and bush stems are `M_Nature_01_TreeTrunk`, so `\|M_Nature` took them for rocks: kept with the land they stood
  as bare branches without leaves, and a trunk over a point cut all land and rocks open. `ROCK` in `kinds.py` leaves them out; they are
  cut with their leaves. `TRUNK_ROCK=1`: old.
- The terrain runs on inside buildings, under their roofs. Its faces above the cut (within 50 m) with a building over **and**
  under them are deleted from a copy of the mesh. `LAND_ROOFED=0`: old. ~2 s where there is much land above the cut.
- The steeper and nearer cameras tried for a hidden point skip places in a tree crown: 3 of 9 view rays meet a tree within
  6 m (`TOP_CROWN`, 0: old). For the 8 normal headings a crown only breaks ties (-10; -80 lost a better view of the point).

Dam: found with a `NORENDER=1` scan (826 scenes, 35 min), 233 distinct top views rendered (40 min), eye views unchanged.
**Known exception:** `BP_SalvageContainer_Snowpile_152`: the new heading looks through a scattered bush (these do not count
as occluders); its previous shot is kept, a new render brings the fault back.

## Stella Montis (`MountainCompound`): what differs from the Dam (sample of 4 spots, 2026-12-24)

- 210 spots (183 spawners, 27 tube stations). No landscape, no landscape grass, no trees: `grass.py` and the landscape
  export have nothing to do. 1189 meshes to export; the building is so dense that 12 spots at 60 m need almost all of them.
- Lighting presets: NightSM, SnowyDay, DefaultDay, EmergencyEve. The renderer falls back to `DefaultDay`.
- Snow piles (`M_SnowPile_01/02`) have no colour texture: `FLAT_COLORS` in `spot_render/materials.py`. The indoor sand
  (`M_MeshTerrain`) has `Layer01_Color/Normal`, tiled 10 times and tinted: `TILED`, and two names added in the exporter's `Materials/`.
  Before that both were flat grey.
- A sample exported with a small mesh radius lacks floors: their origins lie 32-45 m from the spot.

Found on the 12-spot check (2026-12-24), all in the renderer:

- Doubled objects: the per-spot list and the big-mesh list name the same instance, and x.5 rounded to two different
  centimetres, so floors were built twice; coincident faces render as black saw teeth. `Placer.is_repeat()` compares with a
  tolerance, and the same place with another rotation is no longer dropped. The Dam was rendered before this fix.
- The top view hides near meshes (`not_in_top`) above the spot before the roof test of the top view; where nothing else hung over the spot
  (tube stations) it counted as outdoors and the walls hid it. The roof found by the eye view is now used (`eye_roof`).
- `SM_Occluders_X_*`, `SM_MCP_Lightblocker*`, `SM_MCP_Assembly_Occluder*` block light but are not seen (removed entirely,
  blue skylight leaked through the walls). `SM_StaticCloudsSphere` is left out (no sky otherwise), except on the Dam.
- Dust sheets of debris piles (`*GroundPlane`) are clear: their mask is in the base material and they hid the floor.
- `scripts/mat_colors.json`: colours of materials without any texture (floor guide lines, ladders, pipes, trims).
- `exporter matparams` was not part of `render_map.sh`: without it a new map has no signs or lettering. Added.

Full render 2026-12-24: 420 shots in 40 min (5.7 s each, 3 jobs), 0 failed. All looked at on contact sheets; 71 spots
were rendered again after these fixes (switched off for the Dam, which was approved without them: `LOW_CUT`):

- Ceilings and long shelves lower than the 2.5 m cut stayed and hid the spot: the top view now cuts right under them
  (`CUT_H`; not under cargo containers, whose frames then stay as a grid).
- Halls over 25 m high counted as outdoors and came out black: roof search 80 m (`ROOF_REACH`), walls 80 m.
- Floors of two different meshes in one plane shade each other black: each mesh is moved by up to 3 mm (by its hash).
- A marker wholly behind the wall it leans on had no see-through patch: near hits count when nothing else does (also Dam).
- `M_MedicalFacility_Floors_01_A` keeps masks in its colour channels: shown as grey.

Floor labels are shown since 2026-12-29. Before the neighbours were compared, 24 of 82 close pairs had different numbers. No
spot here knows the ground, so floors count from the lowest one seen. The 70 labels "lowest floor" were checked on the section
pictures: one is doubtful (`BP_SocketContainer_Rsr_WeaponsRack_01_Dynamic_C_UAID_BCFCE753915F0DB302_1161745870`). Weak eye views left:
130 and 136 (vent spaces, seen through the slab).

Stella Montis sections 2026-12-24: 193 spots, 0 failed; looked at on contact sheets, 163 shown, 30 left out in
`scripts/sections_skip.txt` (13 without a visible marker, 17 almost only cut fill or bare walls).

### The other five maps (2026-12-25)

What the 16-spot check of Riven Tides turned up; all of it is in the pipeline now:

- **Weather preset**: each map uses its own clear daylight one (`DAY` in `spot_render/sky.py`); the first in the file is a night.
- **Black shade everywhere**: the lighthouse glow is -321985540 in the game files, a light sink that ate the sky light of the
  whole map. `emissive.py` replaces values outside 0–1000. To find such a thing: hide halves of the objects, measure.
- **Cloud spheres** (`SM_StaticCloudsSphere`, one per weather) are left out of the background too.
- **Terrain tiles** are 252 m on the Dam, 508 m on Riven Tides, 504 m on Frozen Trail: read from the proxy name
  (`scene.py`). Before, spots hung in the air over the sea.
- **Paint layers lie on each other** (dirt is at 100 % under the dunes): `ground_layers.py` keeps what is visible.
- **Ground textures** of the new layers are matched by name (the exporter's `Landscape/LayerTextures.cs`); their brightness comes from the
  in-game map image (`ground_albedo.py`), because the material graph that tints them is not in the cook. Grass types: `grass.py`.
- **Textures were multiplied by their alpha** (found on Spaceport: black stones). The game keeps height, roughness or metal in the
  alpha of colour and normal maps; `SKBitmap.Decode(bytes)` premultiplies, and the WebP encoder drops the colour where alpha is 0.
  It caused black stones, coloured dots and black blocks on rocks, 150 normal maps that were plain green (props shaded wrong) and
  ground textures several times too dark. `../exporter/Textures/Pixels.cs` reads and shrinks the raw channels; `Exporter retex <t> <out> <part>
  <parts>` exports every texture again (5 parts at once: 4 min; `scripts/textures_again.sh` does it in place). The Dam, Stella Montis and Riven Tides pictures of
  before 2026-12-25 05:00 were made with the old textures.
- **Textures with the same name** (fixed 2026-12-29): the game uses some names twice, in different folders, and the exporter kept
  the first one for both. 23 textures were the wrong one, on 482 meshes (concrete wall 05 on 453 of them, a warehouse container,
  a cart shelf, chairs, turnstiles). Such a texture now has the hash of its path in front of its name (`TextureNames.cs`); in
  front, because the renderer reads the end of the name. `Exporter meshes` makes descriptions with a bare shared name again,
  `matparams` has to be run by hand for them. Pictures of before show the old textures (issue #17).
- **Ground gain** is measured for every layer of every map now (`ground_albedo.py`), the Dam included.
- Blue Gate's terrain colour map starts at section (-2016, -2016) (`ORIGIN` in `ground_layers.py`).
- Frozen Trail: its rocks name their textures `0. CS` / `0. NOH`; snow lies on faces that look up (slope mask, a guess); snow
  piles and clumps have no texture, only a colour.
- **Sections of the other five maps** (2026-12-29): all looked at on contact sheets, 95 left out in `scripts/sections_skip.txt`.
  About 11 s each with 2 or 3 jobs on the graphics card (30 s on the CPU, which `section.py` used by mistake before). Two of
  975 failed with "Illegal address in cuMemFree" of the graphics driver and worked the second time: run the script again.
- Backdrop meshes without a texture of their own take the parent material's one (`Meshes/MeshExport.cs`, Blue Gate's western mountains).

### Flat decals, the Emperor, top views cut by plants (2026-12-30)

- **Flat decals** (`SM_DecalMesh_*`, `SM_DecalSplinePlane`, raider marks: leaks, road stripes, moss, graffiti, signs). Their material is
  an override in the level, so the mesh alone is a grey plate. `scripts/level/meshes.py` puts it into the scene as
  `<mesh>#0=<material>`, the exporter makes that variant (slot 0 repainted), `blender/decals.py` and `blender/stencils.py` draw it: every
  channel of a stencil is a shape of its own with its own colour. Not drawn, because the shader is not understood: tarmac patches,
  dirt edges, snow skirts, wax, metro street signs (`ground_decals.py`). For new variants run `Exporter meshes` on the lists of the scenes
  and `matparams` with `MATPARAMS_WANT=.`. Other meshes with an override material still show their own one.
- **Inside the Emperor** (Frozen Trail): the interior `LI_Walker_01_Int_04` and the route levels `LI_Walker_Route_*` were in no scene.
  The routes are alternatives, so a route level is added only to the spots that belong to it (`optional` in `scene.py`).
- **Camera in the void** (Blue Gate 858, 872): a place with nothing under it is behind the wall. `eye_camera.py` takes one only
  when nothing else is left.
- **Black next to a hill or meadow in top views**: grass over a spot counted as a roof (`indoors.py`), and a winter beech, maple or
  cactus as a building (`TREE` in `kinds.py`). Both cut the land above the spot off. At the edge of Buried City (222, 531) the black is
  right: the terrain has no ground there.
- **Rendering a part again**: `SHOTS_DIR` writes to another folder, so the old pictures stay until the new ones have been looked at.
- **Triangles stored twice** (`blender/doubled.py`): 242 of 6507 meshes have more than 1 m² of triangles that lie exactly on each other,
  one per side (all of `SM_MCP_Assembly_Walls_03_A`, parts of the Buried City buildings, the Frozen Trail observatory). The game draws
  the side it faces, Cycles both, and they shadow each other: black walls or black triangles. The first of them is kept.
- **Copies of one mesh in the same plane** (`spot_render/apart.py`): overlapping sheets of snow in the atrium of Stella Montis (126) shaded
  each other black. Meshes were already kept up to 3 mm apart from other meshes; overlapping copies of one mesh are too now, also on the Dam.
- **The queue reads the code of its checkout** at every batch: change the renderer in another worktree while a render runs.

### Loot points that are not in the game, and the camera they misled (2027-01-02)

What happened, with the wrong turns, because the same trap can come back:

1. **Seen:** the eye view of Frozen Trail 889 stood behind the wall of another room.
2. **First guess, wrong:** the camera is inside a hollow block. Measured: it is not.
3. **Half right:** the camera aims at the average of a spot's points, and two of the four were behind the wall. A rule that picks the
   room with most points helped (local branch `fix/camera-room`), but treated the symptom. Its first version also made 3 of 7
   outside views worse; of 320 spots the final one changes 9.
4. **Second guess, wrong:** the game's designers copied the racks with their points, so the points themselves are odd. The copies are real,
   but the game does not use them.
5. **Cause:** `PlacementMethod` was read from the actor instead of its component, came out empty for every spawner, and that was taken for
   "the game does not say". Without `PointList` a list is a leftover (EXTRACTING.md §6, rule 4). 19 racks on Frozen Trail (875-893), a
   backpack at the Spaceport (218) and a spot on Blue Gate without visible effect (122).

How the positions were checked, worth repeating when a place looks wrong:

- **Another way of computing:** quaternions instead of our matrices, 17,696 points, at most 0.5 cm apart (rounding). A check that
  only turned by the yaw "failed" on 886: that rack is tilted. Compare with the full rotation.
- **The ground under them:** of 188 points of turned spawners, 164 are within 12 cm of a surface; without the rotation 66, with the
  opposite one 71.

To repeat the affected spots only: `map_loot.py build` (all maps, or `summary.md` loses the others), `import_data.py`, the scenes of the
spots, `spot_xforms.py`, the pictures into another `SHOTS_DIR`. A spot's floor label and cut-open picture depend on its points too.
**Keep the floor scans:** `cache/floors_scan` was gone, so the neighbours had to be scanned again to label 20 spots.

Found while looking at the new pictures:

- **Indoors, a view through a wall could win** (886, from the street): the beam above the roof made the spot "seen". It now costs
  `OTHER_ROOM_COST`, and such a view does not end the search (`good_view.py`). Of these 20 spots only 886 changed; not measured on others.
- **Floor labels beside a wall are weak:** half of the columns around the point are in the street, so a rack in a room is called
  outdoors. Set by hand for 876 and 885 (floor 1), taken out for 877, 878 and 884. `floors.py` would bring the wrong ones back.
- Temporary files in `/tmp` are gone after a restart: keep the lists and scripts of a longer job in `cache/`.

### Concrete walls: what was tried (2026-12-31, not on the page yet)

Local branch `feat/concrete-stains`, `CONCRETE=1 CONCRETE_CONTRAST=0.28`. Parameters: EXTRACTING.md §12.

- **Stains at full strength:** far too strong. A limit on their contrast (0.28) looks right.
- **One neutral colour for all stains** (`CONCRETE_NEUTRAL`): dropped, the average of each stain texture is better.
- **Stains on the plain UV:** the same patch came back every 2.33 m, and the user saw the pattern at once. They follow the wall's `Tiling` now.
- **42 random spots and 6 cut-open buildings:** nearly the same or better where concrete shows. One fault: the chessboard floor from `T_Concrete_Color_Var_11`.
- A full render with it would take about 17 h and up to 4 h for the cut-open pictures. Not approved.
