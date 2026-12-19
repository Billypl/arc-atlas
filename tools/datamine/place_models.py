#!/usr/bin/env python3
"""Modele 3D miejsc (#place-<id>): bryły poziomu albo blueprintu sklejone w jeden plik, z podziałem na to, co ważne.

Użycie (po `scene` i `skel` z EXTRACTING.md §9):  python3 place_models.py [id …]
Zapisuje:  ../../models/place-<id>.bin   geometria (poza repo, jak modele ARC)
           ../../place-models.json       opis modeli (w repo): [{id, parts:[{k,n,at?}], model:{v,i,cm,size,groups}}]
Format jak w enemies.py, ale indeksy są 32-bitowe, gdy wierzchołków jest ponad 65535.

`at` to położenia sztuk (jednostki modelu): na wielkich miejscach strona rysuje tam kropki, bo 2-metrowy rdzeń ginie na 400 metrach.

Część to rodzaj (rdzenie, pojemniki…), nie pojedyncza sztuka: jeden wiersz tabeli = jedna grupa na modelu. O rodzaju decyduje
klasa aktora albo nazwa bryły (PLACES, pierwszy pasujący wzorzec). To, co nie pasuje do żadnego, jest kadłubem ("hull").
"""
import json
import re
import struct
import sys
from array import array
from pathlib import Path

HERE = Path(__file__).parent
ROOT = HERE.parent.parent
SCENE = HERE / "out/scene"
# efekty, światła, naklejki, śnieg i bryły pomocnicze: w grze przezroczyste albo niewidoczne
SKIP = re.compile(r"^(Plane|Cube|1M_Cube|Cylinder|Sphere)$|Decal|LightBlock|Volume|Emissive|Beam$|HeatZone|Danger|TopSnow|Icicles|CableSims|_Light_|Lamp|VFX")
SKIP_MAT = re.compile(r"decal|emissive|glass|light", re.I)
DOTS_FROM = 10000  # cm: od takiego rozmiaru miejsca zapisywane są położenia sztuk
# id → (budżet trójkątów, [(scena, co z niej brać, układ odniesienia)], [(część, wzorzec „klasa|bryła”, kotwica: bryła licząca sztuki)])
# Układ odniesienia: bryła, której położenie w scenie jest początkiem wspólnego układu (None: scena już w nim jest).
WALKER = r"\|SM_FZT_Walker_01_(Ext_(Addon|Body|Hatch|Vent)|Leg|Wpn)"
PLACES = {
    "frigate": (150000, [("LI_FrigateBlockout_Packed", r"", None)], [
        ("shield", r"^BP_FrigatePowerCoreShield_C", "SM_Arc_CoreShield_01_A"),
        ("yellow", r"^BP_FrigateWeakPoint_C", "SM_Harvester_01_Weakpoint_01"),
        ("loot", r"^BP_LootContainer_Frigate", "SM_Arc_ParasiticContainer_01_A"),
        ("latch", r"^BP_Frigate_Cargo(Latch|Ratchet)_C", "SM_Frigate_Interaction"),
        ("button", r"^BP_Frigate(BridgeInteraction|_BreachableCore)_C\|SM_Arc_InteractionPoint", "SM_Arc_InteractionPoint_01_Base_A"),
        ("cargo", r"\|SM_Frigate_InteriorCargo|^BP_Frigate_Cargo(Gate|SideDoor)", None)]),
    "emperor": (130000, [("C48LQWXF8WBMY4V0K37ZMQD94", WALKER, "SM_FZT_Walker_01_Ext_Body_A"), ("LI_Walker_01_Int_04", r"", None)], [
        ("entrance", r"^BP_InteractiveDoor_Walker_02_C", "SM_FZT_WalkerInterior_Entrance_01_A"),
        ("trap", r"^BP_Collector_(Laser|Compactor|Electrofield)", None),
        ("loot", r"^BP_CarrierLootHatch_C", "SM_FZT_WalkerInterior_CarrierCoupler_01_Hatch_B"),
        ("final", r"\|SM_FZT_WalkerInterior_CarrierCoupler", None),
        ("inside", r"\|SM_(FZT_WalkerInterior|Arc_Walker)", None)]),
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


def scene_parts(sources: list) -> list[dict]:
    out = []
    for scene, want, origin in sources:
        parts = json.loads((SCENE / f"{scene}.json").read_text())["parts"]
        back = inverse(next(p["m"] for p in parts if p["mesh"] == origin)) if origin else None
        for p in parts:
            if re.search(want, f"{p['cls']}|{p['mesh']}") and not SKIP.search(p["mesh"]):
                out.append({**p, "m": mul(p["m"], back) if back else p["m"]})
    return out


def kind_of(key: str, rules: list) -> int:
    return next((i + 1 for i, r in enumerate(rules) if re.search(r[1], key)), 0)


def assemble(sources: list, rules: list, budget: int) -> tuple[dict[int, list], list[int], dict[int, list]]:
    """Trójkąty (trójki punktów) po częściach, liczba sztuk każdej części i ich środki. 0 to kadłub."""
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
    keep = [i for i in range(len(parts)) if kinds[i] or size[i] > .008 * whole]
    weight = sum(size[i] for i in keep)
    tris: dict[int, list] = {}
    at: dict[int, list] = {}
    for i in keep:
        mesh, m = cache[parts[i]["mesh"]], parts[i]["m"]
        pos, idx = mesh.read(pick_lod([x["tris"] for x in mesh.lods], max(60, budget * size[i] / weight)))
        pts = [tuple(pos[v] * m[c] + pos[v + 1] * m[4 + c] + pos[v + 2] * m[8 + c] + m[12 + c] for c in range(3)) for v in range(0, len(pos), 3)]
        rule = rules[kinds[i] - 1] if kinds[i] else None
        if rule and rule[2] and parts[i]["mesh"].startswith(rule[2]):
            at.setdefault(kinds[i], []).append([(min(p[a] for p in pts) + max(p[a] for p in pts)) / 2 for a in range(3)])
        flip = det(m) < 0  # odbita bryła (skala ujemna) ma odwrócone ściany
        tris.setdefault(kinds[i], []).extend((pts[a], pts[c], pts[b]) if flip else (pts[a], pts[b], pts[c]) for a, b, c in idx)
    count = [1] + [sum(p["mesh"].startswith(r[2]) and kinds[i] == k + 1 for i, p in enumerate(parts)) if r[2] else 1 for k, r in enumerate(rules)]
    return tris, count, at


def det(m: list[float]) -> float:
    a, b, c = m[0:3], m[4:7], m[8:11]
    return a[0] * (b[1] * c[2] - b[2] * c[1]) - a[1] * (b[0] * c[2] - b[2] * c[0]) + a[2] * (b[0] * c[1] - b[1] * c[0])


def skeletal(name: str, rules: list) -> tuple[dict[int, list], list[int]]:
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
            tris.setdefault(kind[bone[t[0]]], []).append(tuple(tuple(pos[v * 3:v * 3 + 3]) for v in t))
    return tris, [1] + [sum(k == i + 1 for k in kind) for i in range(len(rules))]


def pack(tris: dict[int, list], at: dict[int, list] | None = None) -> tuple[bytes, dict, dict[int, list]]:
    """Skleja wierzchołki w obrębie części i kwantuje do 16 bitów. Osie three.js: UE (x, y, z) → (x, z, y)."""
    flat = [p for ts in tris.values() for t in ts for p in t]
    lo, hi = ([f(p[a] for p in flat) for a in range(3)] for f in (min, max))
    q = 65535 / max(hi[a] - lo[a] for a in range(3))
    verts, index, groups = [], [], []
    for part in sorted(tris):
        seen: dict = {}
        start = len(index)
        for t in tris[part]:
            face = []
            for p in t:
                key = tuple(round((p[a] - lo[a]) * q) for a in (0, 2, 1))
                if key not in seen:
                    seen[key] = len(verts)
                    verts.append(key)
                face.append(seen[key])
            if len(set(face)) == 3:
                index += face
        groups.append([part, start, len(index) - start])
    if len(verts) % 2 and len(verts) > 65535:
        verts.append(verts[-1])  # indeksy u32 muszą zaczynać się od wielokrotności 4 bajtów
    raw = struct.pack(f"<{len(verts) * 3}H", *(c for v in verts for c in v)) + array("I" if len(verts) > 65535 else "H", index).tobytes()
    return raw, {"v": len(verts), "i": len(index), "cm": round(65535 / q, 1), "size": [round(hi[a] - lo[a]) for a in (0, 2, 1)], "groups": groups}, \
        {k: [[round((p[a] - lo[a]) * q) for a in (0, 2, 1)] for p in ps] for k, ps in (at or {}).items()}


def main(only: list[str]) -> None:
    out = ROOT / "place-models.json"
    old = {p["id"]: p for p in json.loads(out.read_text())} if out.exists() else {}
    for pid, (budget, src, rules) in PLACES.items():
        if only and pid not in only:
            continue
        tris, count, at = (*skeletal(src, rules), {}) if isinstance(src, str) else assemble(src, rules, budget)
        missing = [r[0] for i, r in enumerate(rules) if i + 1 not in tris]
        if missing:
            raise ValueError(f"{pid}: no geometry for {missing}")
        raw, model, at = pack(tris, at)
        if max(model["size"]) < DOTS_FROM:
            at = {}
        (ROOT / f"models/place-{pid}.bin").write_bytes(raw)
        old[pid] = {"id": pid, "parts": [{"k": k, "n": n, **({"at": at[i]} if i in at else {})} for i, (k, n) in enumerate(zip(["hull", *(r[0] for r in rules)], count))], "model": model}
        print(f"{pid:18} {model['i'] // 3:7} tris {len(raw) // 1024:5} KB  {[round(s / 100, 1) for s in model['size']]} m  "
              + ", ".join(f"{p['k']} {p['n']}" for p in old[pid]["parts"]))
    out.write_text("[\n" + ",\n".join(json.dumps(old[p]) for p in PLACES if p in old) + "\n]\n")


if __name__ == "__main__":
    main(sys.argv[1:])
