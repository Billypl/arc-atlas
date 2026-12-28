"""Cesarz (FZT Walker): kadłub, wnętrze z wymiennymi trasami i labiryntami, pokoje, ruchome maszyny, lasery i stałe maszyny."""
from ..definition import Lasers, Machines, Move, Part, Place, Room, Slide, Source, Spin, Squad

MAP_CELL = "C48LQWXF8WBMY4V0K37ZMQD94"  # komórka mapy z kadłubem
BODY = "SM_FZT_Walker_01_Ext_Body_A"
INTERIOR = "LI_Walker_01_Int_04"
LEVELS = "PioneerGame/Content/Pioneer/Environment/POI/FrozenTrail/Walker_01"
IN = "SM_FZT_WalkerInterior_"

# Warianty stoją na mapie w tym samym miejscu co wnętrze (LevelInstanceSpawner w FrozenTrail_01_P), labirynty 5 cm wyżej.
SOURCES = (
    Source(MAP_CELL, r"\|SM_FZT_Walker_01_(Ext_(Addon|Body|Hatch|Vent)|Leg|Wpn)", BODY),
    Source(INTERIOR),
    *(Source(f"LI_Walker_Route_{r}", variant=f"route:{r}") for r in ("1A", "1B", "2A", "2B", "3A", "3B")),
    *(Source(f"LI_Walker_Maze_0{i}", variant=f"maze:{i}", lift=5) for i in "123"),
)

PARTS = (
    Part("entrance", r"^BP_InteractiveDoor_Walker_02_C", IN + "Entrance_01_A"),
    Part("hydra", None),
    Part("turret", None),
    Part("fireball", None),
    Part("pop", None),
    Part("shredder", None),
    Part("press", r"^BP_Collector_Compactor", IN + "Press_01_A"),
    Part("magnet", r"^BP_Collector_Electrofield"),
    Part("piston", r"^BP_Collector_Piston"),
    Part("carrier", r"^BP_Collector_PayloadMagazine", "SM_Arc_Payload_01_A"),
    Part("tower", r"^BP_CoolingApparatusPlatform", IN + "CoolingTower_02_A"),
    Part("cover", r"^BP_LaserBlocker_C"),
    Part("signal", r"^BP_SignalWeakPoint_C", "SM_Harvester_01_Weakpoint_01"),
    Part("unstable", r"^BP_WalkerPayload_Unstable_C", "SM_Arc_Payload_02_A"),
    Part("loot", r"^BP_CarrierLootHatch_C", IN + "CarrierCoupler_01_Hatch_B"),
    Part("final", r"\|" + IN + "CarrierCoupler"),
    Part("inside", r"\|(?!SM_FZT_Walker_01_)", least=150),  # oglądane z bliska, więc próg jest niski
)

ROOMS = (
    Room("corridor", IN + "TransmissionAnnex_01_A$", (-4.6, -1.1, -63.1), (5.4, -1.1, -64.1)),
    Room("piston", IN + "ProcessingCenter_01$", (-33.3, -9.7, -65.1), (-33.3, 0.3, -66.1)),
    Room("shaft", IN + "ProcessingCenter_02$", (-35, 6.5, -26), (-35, -3, -31)),
    Room("maze", IN + "SortingMatrix_01_Trims$", (-70, 12.1, -45), (-60, 12.1, -46)),
    Room("right", IN + "RightWing_01_A$", (-32.4, 31.5, -3), (-22.4, 31.5, -4)),
    Room("left", IN + "LeftWing_01_A$", (-36.5, -31.1, 4.5), (-26.5, -31.1, 3.5)),
    Room("storage", IN + "(PayloadStorage|Press)_01_A$", (-91.8, -3.2, -0.9), (-83.1, 1.8, -1.9)),
    Room("tunnels", IN + "Tunnels_01_A$", (-31.9, -33.4, 43.2), (-40.6, -38.4, 42.2), floor=22),  # niżej to już lewe skrzydło
    Room("lasers", IN + "UvIrradiation_01_A$", (-77.7, -61.1, 43.2), (-69, -66.1, 42.2)),
    Room("final", IN + "CarrierCoupler_01_A$", (-11.2, 3.5, -16.5), (-19.8, -1.5, -17.5)),
)


def route(path: str, cover: int, mazes: str = "") -> dict:
    return {"mazes": [f"maze:{i}" for i in mazes], "cover": cover, "path": path.split()}


# Trasy z drzewa ActivityArea_FrozenTrail → CollectorRoutes (StaticSpawnActivityContainer i LevelInstanceSpawnerActivityContainer):
# labirynty do wylosowania i układ osłon w sali laserów. Maszyny tras są w emperor-spawns.json.
# path: pokoje między szybem a ostatnią salą, z drzwi (bAllowTriggerFromSideA/B) i przejść zastawionych ładunkami; opis w EXTRACTING.md.
ROUTES = {
    "route:1A": route("left tunnels lasers maze storage right", cover=1),
    "route:1B": route("left tunnels lasers storage maze", cover=1, mazes="123"),
    "route:2A": route("maze left tunnels lasers storage", cover=1, mazes="23"),
    "route:2B": route("maze storage lasers tunnels left", cover=2),
    "route:3A": route("storage lasers tunnels left maze right", cover=2, mazes="123"),
    "route:3B": route("storage maze lasers tunnels left", cover=2, mazes="123"),
}


def shuttle(leave: float, arrive: float, back: float, home: float, period: float) -> list:
    """Tam i z powrotem: czasy ruszenia, dojazdu, powrotu, postoju w domu i całego okresu."""
    return [[0, 0], [leave, 0], [arrive, 1], [back, 1], [home, 0], [period, 0]]


# Krzywe C_Collector_*: między kluczami sześcienna z zerową prędkością na końcach.
# Prasy i tłok mają w grze tylko ruch w jedną stronę; model stoi 3 s na końcu i zaczyna od nowa.
MOVES = {
    "press": (Move(Slide(0, 945, [[0, 0], [30, 1], [33, 1]])),),
    "magnet": (Move(Spin(2)),),
    "piston": (Move(Slide(2, -1800, [[0, 0], [8, 1], [11, 1]])),),
    "tower": (Move(Slide(2, -2500, [[0, 0], [20, 1], [25, 1], [42, 0], [45, 0]])),),
    # wózki: każdy ma własną krzywą (numer C_Collector_PayloadMagazine_*), rozpoznawany po położeniu
    "carrier": (
        Move(Slide(0, 2000, shuttle(1, 11, 13, 23, 24)), at=(-9918, 701, 1988)),
        Move(Slide(0, 1600, shuttle(1, 7, 8, 14, 15)), at=(-9095, -700, 2712)),
        Move(Slide(0, 2000, shuttle(1, 11, 13, 23, 24)), at=(-1480, -969, 1105)),
        Move(Slide(0, 2500, shuttle(1, 11, 13, 23, 24)), at=(-1479, -2581, 1539)),
        Move(Slide(0, -2650, shuttle(1, 6, 7, 12, 13)), at=(-4542, -3117, 4907)),
        Move(Slide(0, 800, shuttle(1, 6, 7, 12, 13)), at=(-8484, -699, 3471)),
    ),
}

# Skład grup z tabel EGT_StaticWorld_*.
SQUADS = {
    "hydra": Squad([["hydra", 1, 1]], cell=14),
    "turret": Squad([["turret", 1, 1]], cell=8),
    "shredder": Squad([["shredder", 1, 1]], cell=6),
    "fireball": Squad([["fireball", 1, 2], ["pop", 0, 1]], cell=6),
    "pop": Squad([["pop", 2, 3], ["fireball", 0, 1]], cell=6),
}

EMPEROR = Place(
    id="emperor",
    budget=130000,
    sources=SOURCES,
    parts=PARTS,
    rooms=ROOMS,
    routes=ROUTES,
    moves=MOVES,
    machines=Machines("emperor-spawns.json", MAP_CELL, BODY, SQUADS),
    # układ osłon 1 i 2, jak „cover” w ROUTES
    lasers=Lasers(INTERIOR, "lasers", (f"{LEVELS}/LI_Walker_Route_1A", f"{LEVELS}/LI_Walker_Route_2B")),
)
