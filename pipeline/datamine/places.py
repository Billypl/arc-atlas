#!/usr/bin/env python3
"""Miejsca z łupem ARC (fregata, upadły cesarz, kombajn, sondy, wraki): mapy, HP tego, co trzeba rozbić, i fale obrońców.

Użycie (po krokach z EXTRACTING.md §5, §6 i §8):  python3 places.py
Zapisuje:  ../../data/places.json   dane na stronę (w repo); opisy „jak wejść” są w site/src (teksty place.*), łup w data.json.

Skąd co jest:
- nazwy       out/i18n (klucz z tabeli PLACES);
- mapy        out/maploot/<Mapa>.json, gdy miejsce jest tam pojemnikiem; w pozostałych przypadkach nazwa klasy w komórkach mapy
              (sama nazwa w komórce to za mało dla pojemników: Przełęcz Pendola wspomina rozbitą sondę, ale żadnej nie stawia);
- HP          ActorHealthComponent.MaxHealth w blueprincie. Bez wpisu obowiązuje wartość z AngelScriptu (zaszyfrowany): pomijamy hp;
- ile sztuk   aktorzy w poziomie fregaty albo w komórkach mapy z kombajnem;
- fale        EGT_* (tabele grup): gra losuje jedną grupę z tabeli.
"""
import json
import re
from collections import Counter
from pathlib import Path

HERE = Path(__file__).parent
ROOT = HERE.parent.parent
OUT = HERE / "out"
# Stali obrońcy. Fregata: DA_FrigateAIManager; kombajn: opis warunku mapy w grze; Hydry w cesarzu podaje tylko wiki.
GUARDS = {"frigate": ["hydra", "frigate-cannon"], "emperor": ["hydra"], "harvester": ["queen"]}
MAPS = {"TheDam_02": "ID_MAPSELECTION_DAM_SHORT", "Spaceport_01": "ID_MAPSELECTION_SPACEPORT_SHORT",
        "BuriedCity_01": "ID_MAPSELECTION_BURIEDCITY_SHORT", "TheBlueGate_01": "ID_MAPSELECTION_THEBLUEGATE_SHORT",
        "MountainCompound": "ID_LOCATION_MOUNTAINCOMPOUND", "RivenTides_01": "ID_LOCATION_RIVENTIDES",
        "FrozenTrail_01": "ID_MAPSELECTION_FROZENTRAIL_TITLE"}
FRIGATE = "LI_FrigateBlockout_Packed"
# id, klucz nazwy, wzorzec klasy na mapie, [(rodzaj, blueprint, skąd liczba)], [(kiedy, tabele grup)]
PLACES = [
    ("frigate", "ID_MAPCONDITION_FRIGATE", FRIGATE,
     [("shield", "BP_FrigatePowerCoreShield", "frigate"), ("yellow", "BP_FrigateWeakPoint", "frigate")],
     [("deck", ["EGT_FrigateReinforcements"]), ("later", ["EGT_FrigateReinforcements_Escalation"]),
      ("cargo1", ["EGT_FrigateCargoFirstWave"]), ("cargo2", ["EGT_FrigateCargoSecondWave"])]),
    ("emperor", "ID_LOCATION_FROZENTRAIL_FALLENCOLLECTOR", "LI_Walker_01_Int_04", [],
     [("final", ["EGT_CollectorFinalRoomReinforcement_HornetGroup"]), ("finalMore", ["EGT_CollectorFinalRoomReinforcement_Waves"])]),
    ("harvester", "ID_MAPCONDITION_PEPPERMINT", "BP_HarvesterCore", [("yellow", "BP_HarvesterWeakPoint", "map")], []),
    ("harvester-payload", "ID_WORLDOBJECT_HARVESTERPAYLOUD", "BP_CollectorTransmitterPanel", [], []),
    ("assessor", "ID_WORLDOBJECT_EXTRACTOR", "BP_SmartObject_Extractor", [],
     [("breach", ["EGT_ExtractorReinforce_LargeAir", "EGT_ExtractorReinforce_LargeGround", "EGT_ExtractorReinforce_Small"])]),
    ("courier", "ID_WORLDOBJECT_ARCCOURIER", "BP_ARC_CargoShip", [], []),
    ("probe", "ID_WORLDOBJECT_ARCPROBE", "BP_ProbeCrashed_02", [], []),
    ("baron-husk", "ID_WORLDOBJECT_BARONHUSK", "BP_Husk_BaronHead_WA", [], []),
    ("deforester-husk", "ID_WORLDOBJECT_DEFORESTERHUSK", "BP_DeforesterHusk", [], []),
    ("rocketeer-husk", "ID_WORLDOBJECT_ROCKETEERHUSK", "BP_ARCHusk_Medium_WA", [], []),
    ("wasp-husk", "ID_WORLDOBJECT_WASPHUSK", "BP_ARCHusk_Small_WA", [], []),
]


def groups(table: list[dict], ids: dict[str, str]) -> list[list]:
    """Grupy z tabeli EGT: [[[id przeciwnika, min, max], …], …]. Nieznany przeciwnik to błąd, nie cicha luka."""
    out = []
    for exp in table:
        for gl in (exp.get("Properties") or {}).get("GroupList") or []:
            for g in gl["Groups"]:
                out.append([[ids[k["EnemyType"]["AssetPathName"].rsplit(".DA_EnemyType_", 1)[-1]], k["MinCount"], k["MaxCount"]]
                            for k in g["Kinds"]])
    return out


def max_health(exports: list[dict]) -> float | None:
    """MaxHealth z komponentu zdrowia; None, gdy blueprint go nie nadpisuje."""
    hp = [o["Properties"]["MaxHealth"] for o in exports
          if o["Type"] == "ActorHealthComponent" and "MaxHealth" in (o.get("Properties") or {})]
    return hp[0] if hp else None


class Export:
    def __init__(self, root: Path):
        self.files = {p.stem: p for p in root.rglob("*.json")}

    def load(self, name: str) -> list[dict]:
        return json.loads(self.files[name].read_text(encoding="utf-8"))


def scan_maps(words: set[str]) -> dict[str, set[str]]:
    """Nazwa klasy → mapy, w których komórkach występuje. Szuka bajtów: komórki to kilka GB JSON-a."""
    rx = re.compile(b"|".join(re.escape(w).encode() for w in sorted(words, key=len, reverse=True)))
    seen: dict[str, set[str]] = {w: set() for w in words}
    for m in MAPS:
        for p in (OUT / "maps/PioneerGame/Content/Pioneer/Maps" / m).rglob("*.json"):
            for hit in set(rx.findall(p.read_bytes())):
                seen[hit.decode()].add(m)
    return seen


def loot_maps(cls: str) -> list[str]:
    """Mapy, na których pojemnik tej klasy naprawdę stoi albo może się pojawić (wynik map_loot.py)."""
    rx = re.compile(rf"/{re.escape(cls)}\.\d+$")

    def has_it(m: str) -> bool:
        groups_there = json.loads((OUT / f"maploot/{m}.json").read_text(encoding="utf-8"))["groups"]
        return any(rx.search(g["class"]) for g in groups_there)

    return [m for m in MAPS if has_it(m)]


def harvester_count(cls: str) -> int:
    """Sztuk na jednej mapie; różnica między mapami to błąd."""
    need = f'"Type": "{cls}_C"'.encode()
    n = {m: sum(p.read_bytes().count(need) for p in (OUT / "maps/PioneerGame/Content/Pioneer/Maps" / m).rglob("*.json")) for m in MAPS}
    counts = {v for v in n.values() if v}
    if len(counts) != 1:
        raise ValueError(f"{cls}: {n}")
    return counts.pop()


def main() -> None:
    ex = Export(OUT / "places")
    names = {k: v for ns in json.loads((OUT / "i18n/maps.json").read_text(encoding="utf-8")).values() for k, v in ns.items()}
    name = lambda key: {l: names[key][l].replace("\u00a0", " ") for l in ("en", "pl")}
    enemies = json.loads((ROOT / "data/enemies.json").read_text(encoding="utf-8"))
    ids = {e["code"]: e["id"] for e in enemies["enemies"]}
    seen = scan_maps({p[2] for p in PLACES})
    level = Counter(o["Type"] for o in ex.load(FRIGATE))
    out = []
    for pid, key, cls, targets, waves in PLACES:
        place = {"id": pid, "name": name(key), "maps": loot_maps(cls) or [m for m in MAPS if m in seen[cls]]}
        if not place["maps"]:
            raise ValueError(f"{pid}: {cls} is on no map")
        if pid in GUARDS:
            assert set(GUARDS[pid]) <= set(ids.values()), pid
            place["guards"] = GUARDS[pid]
        tg = []
        for kind, bp, src in targets:
            hp = max_health(ex.load(bp))
            n = level[f"{bp}_C"] if src == "frigate" else harvester_count(bp)
            tg.append({"k": kind, "n": n, **({"hp": int(hp)} if hp else {})})
        if tg:
            place["targets"] = tg
        if waves:
            place["waves"] = [{"k": k, "groups": [g for t in tables for g in groups(ex.load(t), ids)]} for k, tables in waves]
        out.append(place)
        print(f"{pid:18} {len(place['maps'])} maps, targets {tg}, waves {[len(w['groups']) for w in place.get('waves', [])]}")
    used = {m for p in out for m in p["maps"]}
    head = {"version": enemies["version"], "maps": {m: name(k) for m, k in MAPS.items() if m in used}}
    body = ",\n".join("  " + json.dumps(p, ensure_ascii=False) for p in out)
    (ROOT / "data/places.json").write_text(json.dumps(head, ensure_ascii=False)[:-1] + f',\n"places": [\n{body}\n]}}\n', encoding="utf-8")


if __name__ == "__main__":
    main()
