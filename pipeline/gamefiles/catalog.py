"""What there is, where it is, and what makes it. The order is the order to make it in."""
from dataclasses import dataclass

from .steps import DATAMINE, MAPS, SCAN, Step, export, python, shell

OUT = "pipeline/datamine/out"
LOOT = "assets/loot"
MAP_IDS = ("BuriedCity_01", "FrozenTrail_01", "MountainCompound", "RivenTides_01", "Spaceport_01", "TheBlueGate_01", "TheDam_02")

# files of the game, as in pipeline/datamine/EXTRACTING.md
WEAPONS = (r"Items/(Firearms|Launchers|WeaponMod|Melee)/"
           r"(?!.*/(T_|SK_|SM_|MI_|M_|CntrlRig|WABP|ABP|A_|AS_|AM_|BS_|NS_|Skins/))[^.]*\.uasset$")
TRANSLATIONS = r"PioneerGame/Content/Localization/(Game|Shared)/[^/]+/(Game|Shared)\.locres$"
MACHINES = r"Content/Pioneer/Enemies/.*/(DA_Balancing_C_|DA_EnemyMetaData_|DA_EnemyType_|C_|CS_|CSSC_|CSSM_)[^/]*\.uasset$"
MACHINE_MODELS = r"Content/Pioneer/Enemies/(?!.*Enemies_Archive).*/SK_[^/]*(?<!_Skeleton)(?<!_PhysicsAsset)\.uasset$"
CELLS = rf"Pioneer/Maps/({'|'.join(MAP_IDS)})/[^/]+_P(/_Generated_/[^/]+)?\.umap$"
MAP_SQUARES = r"Pioneer/Maps/[^/]+/DA_[^/]*MapWidgetMetaData[^/]*\.uasset$"
CONTAINERS = (r"/(DA_LootContainer|BP_SocketContainer|BP_SalvageContainer|DA_PingInfo)_[^/]*\.uasset$"
              r"|Interactables/LootActivity/[^/]*\.uasset$")
PLACES = (r"Interactables/(Frigate|FlyingPlatforms|CollectorTransmitterPanel)/(.*/)?(BP|DA|LI)_[^/]*\.(uasset|umap)$"
          r"|Interactables/(Harvester_01|Extractor)/BP_[^/]*\.uasset$|Session/BP_WaveSpawnSequence_[^/]*\.uasset$"
          r"|EnemyGroupTables/.*EGT_[^/]*\.uasset$|MapConditions/.*DA_[^/]*\.uasset$"
          r"|POI/FrozenTrail/Walker_01/.*(LI_Walker|BP_|GE_)[^/]*\.(uasset|umap)$")
SHAPES = (r"/(LI_FrigateBlockout_Packed|LI_Walker_01_Int_04|LI_Walker_(Route_[123][AB]|Maze_0[123])"
          r"|11X09U0CD11KIH9CBHFDHDU9U|C48LQWXF8WBMY4V0K37ZMQD94)\.umap$"
          r"|/(BP_CollectorTransmitterPanel|BP_ARC_CargoShip|BP_ProbeCrashed_02|BP_Husk_BaronHead_WA|BP_DeforesterHusk"
          r"|BP_ARCHusk_Medium_WA|BP_ARCHusk_Small_WA)\.uasset$")
PROBE = r"/SK_Probe_02\.uasset$"
LOOT_TABLES = r"LootTables/(.*/)?StaticValueLootTable_[^/]*\.uasset$"
ITEM_WITH_TAGS = r"/DA_Item_Salvage_AdvancedElectricalComponents\.uasset$"  # the only one whose weight the encyclopedia knows


@dataclass(frozen=True)
class Place:
    """A folder or a file, from the root of the repository"""
    path: str
    only: str = ""  # pattern on the path; what else is in the folder was exported once to look at, and no script reads it


@dataclass(frozen=True)
class Part:
    name: str
    about: str
    places: tuple[Place, ...]
    steps: tuple[Step, ...] = ()
    needs: tuple[str, ...] = ()
    time: str = "under a minute"
    exact: bool = True  # the same input gives the same bytes


PARTS = (
    Part("keys", "key, mappings and libraries that open the game's files, the script seed, positions of the Emperor's machines: "
         "by hand, see pipeline/datamine/EXTRACTING.md §0, §8 and §11",
         (Place("pipeline/datamine/keys"), Place("pipeline/datamine/emperor-spawns.json"))),
    Part("weapons", "weapons, mods and translations",
         (Place(f"{OUT}/PioneerGame/Content", rf"{WEAPONS}|{TRANSLATIONS}"), Place(f"{OUT}/i18n")),
         (export("json", WEAPONS), export("locres", TRANSLATIONS), python(DATAMINE, "locres_split.py"))),
    Part("machines", "machines: balance and models",
         (Place(f"{OUT}/enemies", MACHINES), Place(f"{OUT}/skel")),
         (export("json", MACHINES, "out/enemies"), export("skel", MACHINE_MODELS, "out/skel"))),
    Part("places", "places: blueprints, levels and their shapes",
         (Place(f"{OUT}/places"), Place(f"{OUT}/scene", rf"scene/[^/]+$|/mesh/|/skel/")),
         (export("json", PLACES, "out/places"), export("scene", SHAPES, "out/scene"), export("skel", PROBE, "out/scene/skel"))),
    Part("maps", "every cell of the seven maps, what stands in them, and the loot found there",
         (Place(f"{OUT}/maps", rf"{CELLS}|{MAP_SQUARES}"), Place(f"{OUT}/assets"), Place(f"{OUT}/maploot", r"maploot/[^/]+$")),
         (export("json", CELLS, "out/maps"), export("json", MAP_SQUARES, "out/maps"), export("json", CONTAINERS, "out/assets"),
          SCAN, python(DATAMINE, "map_loot.py", "build")),
         needs=("weapons",), time="minutes (the cells alone about 4), 8 GB"),
    Part("loot-tables", "loot tables",
         (Place(f"{OUT}/loot", LOOT_TABLES), Place(f"{OUT}/loot_test", ITEM_WITH_TAGS)),
         (export("json", LOOT_TABLES, "out/loot"), export("json", ITEM_WITH_TAGS, "out/loot_test"))),
    Part("models", "3D models of machines and places, with the numbers that go with them in data/",
         (Place("assets/models"), Place("data/local")),
         (python(DATAMINE, "enemies.py"), python(DATAMINE, "places.py"), python(DATAMINE, "place_models.py")),
         needs=("keys", "weapons", "machines", "places", "maps")),
    Part("loot-map", "the loot map: images of the maps, icons, spots",
         (Place(f"{LOOT}/maps"), Place(f"{LOOT}/icons"), Place(f"{LOOT}/data", r"/data/(?!emissive|encyclopedia)[^./]+\.json$"),
          Place("pipeline/maps/cache", r"cache/(items-raw|level-masks|map-layer-volumes)\.json$")),
         (python(MAPS, "scripts/build_data.py", "--game", "--force"),),
         needs=("weapons", "maps"), time="a few minutes"),
    Part("render-input", "meshes, textures, terrain and a scene per spot, for the renderer",
         (Place(f"{LOOT}/assets3d"), Place("pipeline/maps/scenes"),
          Place(f"{LOOT}/data", r"/data/([^/]+\.(lighting|grass|ground)|emissive)\.json$")),
         (export("list", ".*", output="out-all.txt"), *(shell(MAPS, "scripts/render_map.sh", m, PREP="1") for m in MAP_IDS),
          shell(MAPS, "scripts/textures_again.sh")),
         needs=("maps", "loot-map"), time="long, not measured; 13 GB"),
    Part("thumbnails", "pictures of the objects on the map",
         (Place(f"{LOOT}/thumbs"),), (shell(MAPS, "scripts/thumbs.sh"),),
         needs=("render-input",), time="a few minutes on a graphics card", exact=False),
    Part("encyclopedia", "items, containers and loot tables for their page",
         (Place(f"{LOOT}/data/encyclopedia.json"),), (python(MAPS, "scripts/export_encyclopedia.py"),),
         needs=("weapons", "maps", "loot-tables", "loot-map", "thumbnails")),
    Part("pictures", "pictures of every spot, floor numbers and cut-open buildings",
         (Place(f"{LOOT}/shots", r"\.jpg$"), Place(f"{LOOT}/data", r"\.(floors|sections)\.json$"),
          Place("pipeline/maps/cache/MountainCompound.floors.json")),
         (*(shell(MAPS, "scripts/render_map.sh", m) for m in MAP_IDS),
          *(shell(MAPS, "scripts/floors.sh", m) for m in ("TheDam_02", "MountainCompound"))),
         needs=("render-input",), time="hours per map on a graphics card", exact=False),
)

# Kept in a folder of their own; the repository has links to them. data/local is not a link: the development server gives
# only files that are inside the repository.
LINKS = ("assets/icons", "assets/models", *(f"{LOOT}/{d}" for d in ("assets3d", "data", "icons", "maps", "shots", "thumbs")),
         OUT, "pipeline/datamine/keys", "pipeline/datamine/emperor-spawns.json", "pipeline/maps/cache", "pipeline/maps/scenes")


def part(name: str) -> Part:
    found = next((p for p in PARTS if p.name == name), None)
    if not found:
        raise SystemExit(f"no part {name}; there are: {', '.join(p.name for p in PARTS)}")
    return found
