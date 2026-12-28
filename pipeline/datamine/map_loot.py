#!/usr/bin/env python3
"""Pojemniki z łupem, wraki i punkty spawnu na mapach ARC Raiders (z pozycjami).

Trzy źródła na każdej mapie:
  socket  – zwykłe siatki (szafki, biurka, auta, kosze…) z socketem `Socket.LootContainer.*`;
            gra tworzy w nim pojemnik wg `DA_LootContainer_*` (tag → klasa). Także instancje HISM/ISM.
  placed  – aktorzy postawieni w poziomie, którzy mają komponent łupu (sterty wraków, głowy barona…).
  spawn   – spawnery (`WeightedActorTypes`): skrytki łupieżców, plecaki, skrzynie, wraki ARC…;
            aktywność (`ActivityNode`) losuje, ile z nich zadziała (min/max) i w jakich wariantach rundy.

Użycie (z pipeline/datamine):
  dotnet run --project ../exporter -- json '<regex map>' out/maps        # komórki + główne .umap (patrz EXTRACTING.md)
  python3 map_loot.py scan                         # → out/maploot/cache/*.json + out/maploot/refs.txt
  dotnet run --project ../exporter -- json @out/maploot/refs.txt out/assets
  python3 map_loot.py scan                         # drugi raz: dociąga rodziców klas (aż refs pusty)
  python3 map_loot.py build                        # → out/maploot/<Mapa>.json + summary.md
  (opcjonalnie drugi argument: lista map po przecinku, np. `scan TheDam_02,Spaceport_01`)
Szczegóły: EXTRACTING.md, sekcja 6. Kod jest w maploot/.
"""
import json
import sys

from maploot.assets import class_ping_title, loot_container_das
from maploot.build import build_map
from maploot.files import CACHE, DST, MAPS, map_files
from maploot.names import MAP_NAMES, load_i18n
from maploot.scan import scan_map
from maploot.summary import summary_md


def scanned(mid: str) -> dict | None:
    """Skan mapy z cache, a za pierwszym razem z eksportu; None, gdy eksportu nie ma."""
    cached = CACHE / f"{mid}.json"
    if cached.exists():
        return json.loads(cached.read_text(encoding="utf-8"))
    if not map_files(mid):
        return None
    data = scan_map(mid)
    cached.write_text(json.dumps(data), encoding="utf-8")
    return data


def write_missing(missing: set) -> None:
    """Brakujące pliki do refs.txt, a tagi bez tabeli pojemników na ekran."""
    refs = sorted(m for m in missing if not m.startswith("#"))
    (DST / "refs.txt").write_text("\n".join(refs) + "\n", encoding="utf-8")
    tags = sorted(m for m in missing if m.startswith("#"))
    print(f"refs.txt: {len(refs)} plików do pobrania; tagi bez DA: {len(tags)}")
    for t in tags[:20]:
        print("  ", t)


def cmd_scan(maps: list[str]) -> int:
    CACHE.mkdir(parents=True, exist_ok=True)
    das = loot_container_das()
    missing: set = set()
    for mid in maps:
        data = scanned(mid)
        if data is None:
            print(f"{mid}: brak plików w {MAPS}", file=sys.stderr)
            continue
        build_map(mid, data, das, {}, missing)  # tylko by zebrać brakujące zasoby
        print(f"{mid}: {len(data['objs'])} obiektów, brakujących zasobów razem {len(missing)}")
    for classes in das.values():  # klasy pojemników z DA (do nazw z PingInfo)
        for c in classes:
            class_ping_title(c, missing)
    write_missing(missing)
    return 0


def cmd_build(maps: list[str]) -> int:
    das = loot_container_das()
    i18n = load_i18n()
    missing: set = set()
    summary = ["# Łup na mapach\n"]
    for mid in maps:
        cached = CACHE / f"{mid}.json"
        if not cached.exists():
            print(f"{mid}: brak cache — najpierw scan", file=sys.stderr)
            continue
        res = build_map(mid, json.loads(cached.read_text(encoding="utf-8")), das, i18n, missing)
        (DST / f"{mid}.json").write_text(json.dumps(res, ensure_ascii=False, indent=1), encoding="utf-8")
        summary += summary_md(res)
        points = sum(g["count"] for g in res["groups"])
        print(f"{mid}: {points} punktów w {len(res['groups'])} grupach, {len(res['spawners'])} spawnerów")
    (DST / "summary.md").write_text("\n".join(summary) + "\n", encoding="utf-8")
    missing = {m for m in missing if not m.startswith("#")}
    if missing:
        print(f"uwaga: {len(missing)} brakujących zasobów (uruchom scan + eksport refs)", file=sys.stderr)
    return 0


def main(command: str = "build", maps: str = "") -> int:
    chosen = [m for m in maps.split(",") if m] or list(MAP_NAMES)
    return {"scan": cmd_scan, "build": cmd_build}[command](chosen)


if __name__ == "__main__":
    sys.exit(main(*sys.argv[1:3]))
