#!/usr/bin/env python3
"""Modele 3D miejsc (#place-<id>): bryły poziomu albo blueprintu sklejone w jeden plik, z podziałem na to, co ważne.

Użycie (po `scene` i `skel` z EXTRACTING.md §9):  python3 place_models.py [id …]
Zapisuje:  ../../models/place-<id>.bin   geometria (poza repo, jak modele ARC)
           ../../place-models.json       opis modeli (w repo): [{id, parts:[{k,n,at?,by?}], model:{v,i,cm,size,groups}, vars?, rooms?}]
Format jak w enemies.py, ale indeksy są 32-bitowe, gdy wierzchołków jest ponad 65535.

Warianty: wnętrze cesarza gra składa z poziomów wymiennych (jedna z sześciu tras, jeden z trzech labiryntów). Każdy ma własny
plik models/place-<id>-<rodzaj>-<nazwa>.bin (np. place-emperor-route-1A.bin), w tym samym układzie i skali co model główny, a
`vars` to ich opis: [{k: "route:1A", v, i, groups}]. Strona pobiera tylko wybrane. `by` części to liczba sztuk i położenia
w danym wariancie (klucz: numer w `vars` od 1); `n` i `at` liczą tylko część stałą.

Pomieszczenia (ROOMS): `rooms` to [{k, box: [x0,y0,z0,x1,y1,z1], eye: [x,y,z], look: [x,y,z]}] w jednostkach modelu. Pudełko to
obrys brył pokoju, strona wycina nim resztę modelu; `eye` i `look` to miejsce i cel wzroku w widoku od środka.

`at` to położenia sztuk (jednostki modelu): na wielkich miejscach strona rysuje tam kropki, bo 2-metrowy rdzeń ginie na 400 metrach.

Część to rodzaj (rdzenie, pojemniki…), nie pojedyncza sztuka: jeden wiersz tabeli = jedna grupa na modelu. O rodzaju decyduje
klasa aktora albo nazwa bryły (PLACES, pierwszy pasujący wzorzec). To, co nie pasuje do żadnego, jest kadłubem ("hull").
"""
import json
import re
import struct
import sys
from array import array
from collections.abc import Callable
from pathlib import Path

HERE = Path(__file__).parent
ROOT = HERE.parent.parent
SCENE = HERE / "out/scene"
# efekty, światła, naklejki, śnieg i bryły pomocnicze: w grze przezroczyste albo niewidoczne
SKIP = re.compile(r"^(Plane|Cube|1M_Cube|Cylinder|Sphere)$|Decal|LightBlock|Volume|Emissive|Beam$|HeatZone|Danger|TopSnow|Icicles|CableSims|_Light_|Lamp|VFX|(Outer|Inner)Laser_A$")
SKIP_MAT = re.compile(r"decal|emissive|glass|light", re.I)
DOTS_FROM = 10000  # cm: od takiego rozmiaru miejsca zapisywane są położenia sztuk
# id → (budżet trójkątów, [(scena, co z niej brać, układ odniesienia[, wariant[, przesunięcie w pionie, cm]])],
#        [(część, wzorzec „klasa|bryła”, kotwica: bryła licząca sztuki)])
# Układ odniesienia: bryła, której położenie w scenie jest początkiem wspólnego układu (None: scena już w nim jest).
# Warianty cesarza stoją na mapie w tym samym miejscu co wnętrze (LevelInstanceSpawner w FrozenTrail_01_P), labirynty 5 cm wyżej.
WALKER = r"\|SM_FZT_Walker_01_(Ext_(Addon|Body|Hatch|Vent)|Leg|Wpn)"
PLACES = {
    "frigate": (150000, [("LI_FrigateBlockout_Packed", r"", None)], [
        ("shield", r"^BP_FrigatePowerCoreShield_C", "SM_Arc_CoreShield_01_A"),
        ("yellow", r"^BP_FrigateWeakPoint_C", "SM_Harvester_01_Weakpoint_01"),
        ("loot", r"^BP_LootContainer_Frigate", "SM_Arc_ParasiticContainer_01_A"),
        ("latch", r"^BP_Frigate_Cargo(Latch|Ratchet)_C", "SM_Frigate_Interaction"),
        ("button", r"^BP_Frigate(BridgeInteraction|_BreachableCore)_C\|SM_Arc_InteractionPoint", "SM_Arc_InteractionPoint_01_Base_A"),
        ("cargo", r"\|SM_Frigate_InteriorCargo|^BP_Frigate_Cargo(Gate|SideDoor)", None)]),
    "emperor": (130000, [("C48LQWXF8WBMY4V0K37ZMQD94", WALKER, "SM_FZT_Walker_01_Ext_Body_A"), ("LI_Walker_01_Int_04", r"", None),
                         *((f"LI_Walker_Route_{r}", r"", None, f"route:{r}") for r in ("1A", "1B", "2A", "2B", "3A", "3B")),
                         *((f"LI_Walker_Maze_0{i}", r"", None, f"maze:{i}", 5) for i in "123")], [
        ("entrance", r"^BP_InteractiveDoor_Walker_02_C", "SM_FZT_WalkerInterior_Entrance_01_A"),
        ("trap", r"^BP_Collector_(Compactor|Electrofield)", None),
        ("cover", r"^BP_LaserBlocker_C", None),
        ("turret", r"\|SM_Turret_01_Platform_A", "SM_Turret_01_Platform_A"),
        ("signal", r"^BP_SignalWeakPoint_C", "SM_Harvester_01_Weakpoint_01"),
        ("unstable", r"^BP_WalkerPayload_Unstable_C", "SM_Arc_Payload_02_A"),
        ("loot", r"^BP_CarrierLootHatch_C", "SM_FZT_WalkerInterior_CarrierCoupler_01_Hatch_B"),
        ("final", r"\|SM_FZT_WalkerInterior_CarrierCoupler", None),
        ("inside", r"\|(?!SM_FZT_Walker_01_)", None)]),
    "harvester": (60000, [("11X09U0CD11KIH9CBHFDHDU9U", r"Harvester|\|SM_CoreBase_01_A", "SM_Harvester_01_A")], [
        ("yellow", r"^BP_HarvesterWeakPoint_C", "SM_Harvester_01_Weakpoint_01"),
        ("loot", r"^BP_HarvesterLocker", "SM_Harvester_01_Hatch"),
        ("slot", r"^BP_HarvesterPowerCell_C", "SM_Harvester_01_PowerCell_01_A"),
        ("pillar", r"^BP_HarvesterCore_C", None),
        ("lift", r"^BP_HarvesterPlatform_C", "SM_Harvester_01_Elevator_01")]),
    "harvester-payload": (14000, [("BP_CollectorTransmitterPanel", r"", None)], [("breach", r"_Lid_", "SM_CollectorTransmitterPanel_01_Lid_A")]),
    "assessor": (16000, "SK_Probe_02", [("breach", r"^Hatch_", None)]),
    "courier": (12000, [("BP_ARC_CargoShip", r"", None)], [("breach", r"Hatch", "SM_CargoDrop_Hatch_01_A")]),
    "probe": (14000, [("BP_ProbeCrashed_02", r"", None)], [("breach", r"Hatch", "SM_ProbeCrashed_01_Hatch_01_A")]),
    "baron-husk": (14000, [("BP_Husk_BaronHead_WA", r"", None)], [("breach", r"_(Hatch|Lid|Bolt)_", "SM_EnemyWreck_01_Lid_A")]),
    "deforester-husk": (24000, [("BP_DeforesterHusk", r"", None)], []),
    "rocketeer-husk": (12000, [("BP_ARCHusk_Medium_WA", r"", None)], [("breach", r"_Lid_", "SM_EnemyWreck_Lid_02")]),
    "wasp-husk": (10000, [("BP_ARCHusk_Small_WA", r"", None)], [("breach", r"_Lid_", "SM_EnemyWreck_Lid_03_A")]),
}

SMALL = {"inside": 150}  # cm: części, z których drobiazgi odpadają (oglądane z bliska, więc próg jest niski)
IN = "SM_FZT_WalkerInterior_"
# id → [(pokój, wzorzec brył wyznaczających obrys, oko, cel wzroku[, najniższe z])], metry w układzie wspólnym (UE: z w górę)
ROOMS = {"emperor": [
    ("corridor", IN + "TransmissionAnnex_01_A$", (-4.6, -1.1, -63.1), (5.4, -1.1, -64.1)),
    ("piston", IN + "ProcessingCenter_01$", (-33.3, -9.7, -65.1), (-33.3, 0.3, -66.1)),
    ("shaft", IN + "ProcessingCenter_02$", (-35, 6.5, -26), (-35, -3, -31)),
    ("maze", IN + "SortingMatrix_01_Trims$", (-70, 12.1, -45), (-60, 12.1, -46)),
    ("right", IN + "RightWing_01_A$", (-32.4, 31.5, -3), (-22.4, 31.5, -4)),
    ("left", IN + "LeftWing_01_A$", (-36.5, -31.1, 4.5), (-26.5, -31.1, 3.5)),
    ("storage", IN + "(PayloadStorage|Press)_01_A$", (-91.8, -3.2, -0.9), (-83.1, 1.8, -1.9)),
    ("tunnels", IN + "Tunnels_01_A$", (-31.9, -33.4, 43.2), (-40.6, -38.4, 42.2), 22),  # niżej to już lewe skrzydło
    ("lasers", IN + "UvIrradiation_01_A$", (-77.7, -61.1, 43.2), (-69, -66.1, 42.2)),
    ("final", IN + "CarrierCoupler_01_A$", (-11.2, 3.5, -16.5), (-19.8, -1.5, -17.5))]}

# Trasy cesarza z drzewa ActivityArea_FrozenTrail → CollectorRoutes (StaticSpawnActivityContainer i LevelInstanceSpawnerActivityContainer):
# labirynty do wylosowania, liczba hydr, liczba pozostałych stałych maszyn (rodzaju pliki klienta nie podają), układ osłon w sali laserów.
# path: pokoje między szybem a ostatnią salą, z drzwi (bAllowTriggerFromSideA/B) i przejść zastawionych ładunkami; opis w EXTRACTING.md.
ROUTES = {"emperor": {
    "route:1A": {"mazes": [], "hydra": 3, "other": 10, "cover": 1, "path": "left tunnels lasers maze storage right".split()},
    "route:1B": {"mazes": ["maze:1", "maze:2", "maze:3"], "hydra": 4, "other": 10, "cover": 1, "path": "left tunnels lasers storage maze".split()},
    "route:2A": {"mazes": ["maze:2", "maze:3"], "hydra": 4, "other": 10, "cover": 1, "path": "maze left tunnels lasers storage".split()},
    "route:2B": {"mazes": [], "hydra": 3, "other": 9, "cover": 2, "path": "maze storage lasers tunnels left".split()},
    "route:3A": {"mazes": ["maze:1", "maze:2", "maze:3"], "hydra": 3, "other": 8, "cover": 2, "path": "storage lasers tunnels left maze right".split()},
    "route:3B": {"mazes": ["maze:1", "maze:2", "maze:3"], "hydra": 3, "other": 9, "cover": 2, "path": "storage maze lasers tunnels left".split()}}}
# Lasery: id → (scena, pokój). Ruch z C_Collector_Laser_02 (zewnętrzne: 360° w 25 s) i C_Collector_Laser_01 (wewnętrzne: 5,8 m w 3 s, powrót do 8 s).
LASERS = {"emperor": ("LI_Walker_01_Int_04", "lasers")}
SPIN, SLIDE, SLIDE_AT = 25, 580, [0, 3, 8]


class Mesh:
    def __init__(self, name: str):
        self.lods = json.loads((SCENE / "mesh" / f"{name}.json").read_text())["lods"]
        self.raw = (SCENE / "mesh" / f"{name}.bin").read_bytes()
        self.size = self._extent()

    def _extent(self) -> float:
        p, _ = self.read(min(range(len(self.lods)), key=lambda i: self.lods[i]["tris"]))
        return max(max(p[a::3]) - min(p[a::3]) for a in range(3))

    def read(self, i: int) -> tuple[array, list]:
        lod = self.lods[i]
        at, n = lod["at"], lod["verts"]
        pos = array("f", self.raw[at:at + n * 12])
        idx = array("I", self.raw[at + n * 12:at + n * 12 + lod["tris"] * 12])
        return pos, [idx[k:k + 3] for s in lod["sections"] if not SKIP_MAT.search(s["mat"] or "")
                     for k in range(s["first"], s["first"] + s["faces"] * 3, 3)]


def pick_lod(tris: list[int], budget: float) -> int:
    """Najdokładniejszy LOD w budżecie, a gdy żaden się nie mieści: najlżejszy."""
    fit = [i for i, t in enumerate(tris) if t <= budget]
    return max(fit, key=lambda i: tris[i]) if fit else min(range(len(tris)), key=lambda i: tris[i])


def inverse(m: list[float]) -> list[float]:
    """Odwrotność przekształcenia bez skalowania (wektory wierszowe): transpozycja obrotu i cofnięte przesunięcie."""
    r = [[m[c * 4 + a] for c in range(3)] for a in range(3)]
    t = [-sum(m[12 + k] * r[k][c] for k in range(3)) for c in range(3)]
    return [*r[0], 0, *r[1], 0, *r[2], 0, *t, 1]


def mul(a: list[float], b: list[float]) -> list[float]:
    return [sum(a[r * 4 + k] * b[k * 4 + c] for k in range(4)) for r in range(4) for c in range(4)]


def variants(sources: list | str) -> list[str]:
    return [] if isinstance(sources, str) else [s[3] for s in sources if len(s) > 3]


def scene_parts(sources: list) -> list[dict]:
    """Bryły ze wszystkich scen; "v" to numer wariantu (0: część stała)."""
    out, names = [], variants(sources)
    for scene, want, origin, *var in sources:
        parts = json.loads((SCENE / f"{scene}.json").read_text())["parts"]
        back = inverse(next(p["m"] for p in parts if p["mesh"] == origin)) if origin else None
        v, dz = (names.index(var[0]) + 1, var[1] if len(var) > 1 else 0) if var else (0, 0)
        for p in parts:
            if re.search(want, f"{p['cls']}|{p['mesh']}") and not SKIP.search(p["mesh"]):
                m = mul(p["m"], back) if back else list(p["m"])
                m[14] += dz
                out.append({**p, "m": m, "v": v})
    return out


def kind_of(key: str, rules: list) -> int:
    return next((i + 1 for i, r in enumerate(rules) if re.search(r[1], key)), 0)


def assemble(sources: list, rules: list, budget: int) -> tuple[dict[tuple, list], dict[tuple, int], dict[tuple, list]]:
    """Trójkąty (trójki punktów), liczba sztuk i ich środki, wszystko po (część, wariant). Część 0 to kadłub, wariant 0 to część stała."""
    parts, cache = scene_parts(sources), {}
    for p in parts:
        cache.setdefault(p["mesh"], None)
    for n in cache:
        cache[n] = Mesh(n)
    scale = lambda p: max(sum(p["m"][r * 4 + c] ** 2 for c in range(3)) ** .5 for r in range(3))
    size = [cache[p["mesh"]].size * scale(p) for p in parts]
    whole = max(size)
    # budżet dzielony według rozmiaru: kadłub dostaje dokładny LOD, drobiazgi najlżejszy; co mniejsze niż 0,8% całości i nieważne, odpada
    kinds = [kind_of(f"{p['cls']}|{p['mesh']}", rules) for p in parts]
    least = [.008 * whole] + [SMALL.get(r[0], 0) for r in rules]
    keep = [i for i in range(len(parts)) if size[i] > least[kinds[i]]]
    # na ekranie jest naraz jeden wariant z rodzaju, więc tyle waży w budżecie
    names = variants(sources)
    share = [1.0] + [1 / sum(n.split(":")[0] == v.split(":")[0] for n in names) for v in names]
    weight = sum(size[i] * share[parts[i]["v"]] for i in keep)
    tris: dict[tuple, list] = {}
    at: dict[tuple, list] = {}
    for i in keep:
        key = (kinds[i], parts[i]["v"])
        mesh, m = cache[parts[i]["mesh"]], parts[i]["m"]
        pos, idx = mesh.read(pick_lod([x["tris"] for x in mesh.lods], max(60, budget * size[i] / weight)))
        pts = [tuple(pos[v] * m[c] + pos[v + 1] * m[4 + c] + pos[v + 2] * m[8 + c] + m[12 + c] for c in range(3)) for v in range(0, len(pos), 3)]
        rule = rules[kinds[i] - 1] if kinds[i] else None
        if rule and rule[2] and parts[i]["mesh"].startswith(rule[2]):
            at.setdefault(key, []).append([(min(p[a] for p in pts) + max(p[a] for p in pts)) / 2 for a in range(3)])
        flip = det(m) < 0  # odbita bryła (skala ujemna) ma odwrócone ściany
        tris.setdefault(key, []).extend((pts[a], pts[c], pts[b]) if flip else (pts[a], pts[b], pts[c]) for a, b, c in idx)
    # bez kotwicy część liczy się jako jedna (kadłub, wnętrze); w wariancie wtedy nic nie dokłada
    count = {(k, v): sum(p["mesh"].startswith(rules[k - 1][2]) and kinds[i] == k and p["v"] == v for i, p in enumerate(parts))
             if k and rules[k - 1][2] else int(v == 0) for k, v in tris}
    return tris, count, at


def det(m: list[float]) -> float:
    a, b, c = m[0:3], m[4:7], m[8:11]
    return a[0] * (b[1] * c[2] - b[2] * c[1]) - a[1] * (b[0] * c[2] - b[2] * c[0]) + a[2] * (b[0] * c[1] - b[1] * c[0])


def skeletal(name: str, rules: list) -> tuple[dict[tuple, list], dict[tuple, int]]:
    meta = json.loads((SCENE / "skel" / f"{name}.json").read_text())
    raw, n = (SCENE / "skel" / f"{name}.bin").read_bytes(), meta["verts"]
    pos, bone, idx = array("f", raw[:n * 12]), array("H", raw[n * 12:n * 14]), array("I", raw[n * 14:])
    kind = [kind_of(b["name"], rules) for b in meta["bones"]]
    tris: dict[int, list] = {}
    for s in meta["sections"]:
        if SKIP_MAT.search(s["mat"] or ""):
            continue
        for k in range(s["first"], s["first"] + s["faces"] * 3, 3):
            t = idx[k:k + 3]
            tris.setdefault((kind[bone[t[0]]], 0), []).append(tuple(tuple(pos[v * 3:v * 3 + 3]) for v in t))
    return tris, {(i, 0): 1 if not i else sum(k == i for k in kind) for i in range(len(rules) + 1)}


def pack(tris: dict[tuple, list], at: dict[tuple, list] | None = None) -> tuple[dict[int, bytes], dict, dict[int, dict], dict[tuple, list], Callable]:
    """Skleja wierzchołki w obrębie części i kwantuje do 16 bitów, wspólnie dla wszystkich wariantów. Osie three.js: UE (x, y, z) → (x, z, y).
    Wynik: plik na wariant (0: model główny), opis modelu głównego, opisy wariantów {v, i, groups}, położenia sztuk i przelicznik punktu (cm) na jednostki."""
    flat = [p for ts in tris.values() for t in ts for p in t]
    lo, hi = ([f(p[a] for p in flat) for a in range(3)] for f in (min, max))
    q = 65535 / max(hi[a] - lo[a] for a in range(3))
    raws, chunks = {}, {}
    for var in sorted({v for _, v in tris}):
        verts, index, groups = [], [], []
        for kind in sorted(k for k, v in tris if v == var):
            seen: dict = {}
            start = len(index)
            for t in tris[kind, var]:
                face = []
                for p in t:
                    key = tuple(round((p[a] - lo[a]) * q) for a in (0, 2, 1))
                    if key not in seen:
                        seen[key] = len(verts)
                        verts.append(key)
                    face.append(seen[key])
                if len(set(face)) == 3:
                    index += face
            groups.append([kind, start, len(index) - start])
        if len(verts) % 2 and len(verts) > 65535:
            verts.append(verts[-1])  # indeksy u32 muszą zaczynać się od wielokrotności 4 bajtów
        raws[var] = struct.pack(f"<{len(verts) * 3}H", *(c for v in verts for c in v)) + array("I" if len(verts) > 65535 else "H", index).tobytes()
        chunks[var] = {"v": len(verts), "i": len(index), "groups": groups}
    model = {**chunks.pop(0), "cm": round(65535 / q, 1), "size": [round(hi[a] - lo[a]) for a in (0, 2, 1)]}
    to_model = lambda p: [round((p[a] - lo[a]) * q) for a in (0, 2, 1)]
    return raws, {k: model[k] for k in ("v", "i", "cm", "size", "groups")}, chunks, {k: [to_model(p) for p in ps] for k, ps in (at or {}).items()}, to_model


def rooms(pid: str, sources: list | str, to_model) -> list[dict]:
    """Obrysy pokoi z najlżejszych LOD-ów ich brył; to_model przelicza punkt (cm) na jednostki modelu."""
    out, parts = [], scene_parts(sources) if pid in ROOMS else []
    for k, want, eye, look, *floor in ROOMS.get(pid, []):
        pts = []
        for p in parts:
            if re.search(want, p["mesh"]) and not p["v"]:
                mesh, m = Mesh(p["mesh"]), p["m"]
                pos, _ = mesh.read(min(range(len(mesh.lods)), key=lambda i: mesh.lods[i]["tris"]))
                pts += [[pos[v] * m[c] + pos[v + 1] * m[4 + c] + pos[v + 2] * m[8 + c] + m[12 + c] for c in range(3)] for v in range(0, len(pos), 3)]
        if not pts:
            raise ValueError(f"{pid}: no meshes for room {k}")
        lo, hi = ([f(q[a] for q in pts) for a in range(3)] for f in (min, max))
        lo[2] = max(lo[2], floor[0] * 100) if floor else lo[2]
        out.append({"k": k, "box": to_model(lo) + to_model(hi), "eye": to_model([v * 100 for v in eye]), "look": to_model([v * 100 for v in look])})
    return out


def lasers(pid: str, to_model) -> tuple[dict, bytes]:
    """Lasery jako ruchome zespoły: 0 to obracany pierścień, dalej po jednym na promień wewnętrzny. Promień to odcinek, tor liczy strona."""
    scene, room = LASERS[pid]
    parts = [p for p in json.loads((SCENE / f"{scene}.json").read_text())["parts"] if p["cls"].startswith("BP_Collector_Laser_0")]
    ring = [p for p in parts if p["cls"] == "BP_Collector_Laser_01_C"]
    inner = [p for p in parts if p["cls"] == "BP_Collector_Laser_02_C"]
    is_beam = lambda p: p["mesh"] == "SM_FZT_CollectorBeam"  # walec 1 m wzdłuż własnej osi z
    ends = lambda m: [[m[12 + c] + s * 50 * m[8 + c] for c in range(3)] for s in (-1, 1)]
    unit = lambda v: [x / sum(y * y for y in v) ** .5 for x in v]
    delta = lambda v: [b - a for a, b in zip(to_model([0, 0, 0]), to_model(v))]
    rays = [p for p in ring if is_beam(p)]
    axis = unit(rays[0]["m"][8:11])
    movers = [{"spin": SPIN, "at": to_model([sum(p["m"][12 + c] for p in rays) / len(rays) for c in range(3)]), "axis": [round(axis[a], 4) for a in (0, 2, 1)]}]
    beams = [[0, *(to_model(e) for e in ends(p["m"]))] for p in rays]
    groups = [[p for p in ring if not is_beam(p)]]
    for p in (p for p in inner if is_beam(p)):
        # obudowy na obu końcach leżą na tej samej osi co promień
        ax, o = unit(p["m"][8:11]), p["m"][12:15]
        def off(q):
            d = [q["m"][12 + c] - o[c] for c in range(3)]
            along = sum(d[c] * ax[c] for c in range(3))
            return sum((d[c] - along * ax[c]) ** 2 for c in range(3)) ** .5
        rig = [q for q in inner if not is_beam(q) and off(q) < 1]
        if len(rig) != 2:
            raise ValueError(f"{pid}: {len(rig)} housings on a laser, expected 2")
        beams.append([len(movers), *(to_model(e) for e in ends(p["m"]))])
        movers.append({"slide": delta([v * SLIDE for v in unit(p["m"][0:3])]), "keys": SLIDE_AT})
        groups.append(rig)
    verts, index, out = [], [], []
    for i, rig in enumerate(groups):
        start, seen = len(index), {}
        for p in rig:
            mesh, m = Mesh(p["mesh"]), p["m"]
            pos, idx = mesh.read(pick_lod([x["tris"] for x in mesh.lods], 600))
            pts = [tuple(to_model([pos[v] * m[c] + pos[v + 1] * m[4 + c] + pos[v + 2] * m[8 + c] + m[12 + c] for c in range(3)])) for v in range(0, len(pos), 3)]
            for a, b, c in idx:
                for q in ((pts[a], pts[c], pts[b]) if det(m) < 0 else (pts[a], pts[b], pts[c])):
                    if q not in seen:
                        seen[q] = len(verts)
                        verts.append(q)
                    index.append(seen[q])
        out.append([i, start, len(index) - start])
    raw = struct.pack(f"<{len(verts) * 3}H", *(c for v in verts for c in v)) + array("H", index).tobytes()
    return {"room": room, "v": len(verts), "i": len(index), "groups": out, "movers": movers, "beams": beams}, raw


def var_file(pid: str, name: str) -> str:
    return f"place-{pid}-{name.replace(':', '-')}"


def part(i: int, k: str, count: dict, at: dict, nvars: int) -> dict:
    by = {str(v): {"n": count[i, v], **({"at": at[i, v]} if (i, v) in at else {})} for v in range(1, nvars + 1) if count.get((i, v))}
    return {"k": k, "n": count.get((i, 0), 0), **({"at": at[i, 0]} if (i, 0) in at else {}), **({"by": by} if by else {})}


def main(only: list[str]) -> None:
    out = ROOT / "place-models.json"
    old = {p["id"]: p for p in json.loads(out.read_text())} if out.exists() else {}
    for pid, (budget, src, rules) in PLACES.items():
        if only and pid not in only:
            continue
        tris, count, at = (*skeletal(src, rules), {}) if isinstance(src, str) else assemble(src, rules, budget)
        missing = [r[0] for i, r in enumerate(rules) if not any(k == i + 1 for k, _ in tris)]
        if missing:
            raise ValueError(f"{pid}: no geometry for {missing}")
        raws, model, chunks, at, to_model = pack(tris, at)
        if max(model["size"]) < DOTS_FROM:
            at = {}
        names = variants(src)
        for v, raw in raws.items():
            (ROOT / f"models/{var_file(pid, names[v - 1]) if v else f'place-{pid}'}.bin").write_bytes(raw)
        old[pid] = {"id": pid, "parts": [part(i, k, count, at, len(names)) for i, k in enumerate(["hull", *(r[0] for r in rules)])], "model": model,
                    **({"vars": [{"k": n, **chunks[v + 1]} for v, n in enumerate(names)]} if names else {}), **({"rooms": rooms(pid, src, to_model)} if pid in ROOMS else {})}
        if pid in ROUTES:
            old[pid]["routes"] = ROUTES[pid]
        if pid in LASERS:
            old[pid]["lasers"], raw = lasers(pid, to_model)
            (ROOT / f"models/place-{pid}-lasers.bin").write_bytes(raw)
        for v, n in enumerate(names):
            print(f"  {n:16} {chunks[v + 1]['i'] // 3:7} tris {len(raws[v + 1]) // 1024:5} KB")
        print(f"{pid:18} {model['i'] // 3:7} tris {len(raws[0]) // 1024:5} KB  {[round(s / 100, 1) for s in model['size']]} m  "
              + ", ".join(f"{p['k']} {p['n']}" + (f" (+{'/'.join(str(b['n']) for b in p['by'].values())})" if "by" in p else "") for p in old[pid]["parts"]))
    out.write_text("[\n" + ",\n".join(json.dumps(old[p]) for p in PLACES if p in old) + "\n]\n")


if __name__ == "__main__":
    main(sys.argv[1:])
