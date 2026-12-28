#!/usr/bin/env python3
"""Modele 3D miejsc (#place-<id>): bryły poziomu albo blueprintu sklejone w jeden plik, z podziałem na to, co ważne.

Użycie (po `scene` i `skel` z EXTRACTING.md §9):  python3 place_models.py [id …]
Zapisuje:  ../../assets/models/place-<id>.bin   geometria (poza repo, jak modele ARC)
           ../../data/place-models.json       opis modeli (w repo): [{id, parts:[{k,n,at?,by?}], model:{v,i,cm,size,groups}, vars?, rooms?}]
Format jak w enemies.py, ale indeksy są 32-bitowe, gdy wierzchołków jest ponad 65535.

Warianty: wnętrze cesarza gra składa z poziomów wymiennych (jedna z sześciu tras, jeden z trzech labiryntów). Każdy ma własny
plik models/place-<id>-<rodzaj>-<nazwa>.bin (np. place-emperor-route-1A.bin), w tym samym układzie i skali co model główny, a
`vars` to ich opis: [{k: "route:1A", v, i, groups}]. Strona pobiera tylko wybrane. `by` części to liczba sztuk i położenia
w danym wariancie (klucz: numer w `vars` od 1); `n` i `at` liczą tylko część stałą.

Pomieszczenia: `rooms` to [{k, box: [x0,y0,z0,x1,y1,z1], eye: [x,y,z], look: [x,y,z]}] w jednostkach modelu. Pudełko to
obrys brył pokoju, strona wycina nim resztę modelu; `eye` i `look` to miejsce i cel wzroku w widoku od środka.

`at` to położenia sztuk (jednostki modelu): na wielkich miejscach strona rysuje tam kropki, bo 2-metrowy rdzeń ginie na 400 metrach.

Część to rodzaj (rdzenie, pojemniki…), nie pojedyncza sztuka: jeden wiersz tabeli = jedna grupa na modelu. O rodzaju decyduje
klasa aktora albo nazwa bryły (`parts` w opisie miejsca, pierwszy pasujący wzorzec). To, co nie pasuje do żadnego, jest
kadłubem ("hull").

Opisy miejsc są w place3d/catalog/ (jeden plik na miejsce), a kod, który składa model, w place3d/.
"""
import json
import sys

from place3d.catalog import PLACES
from place3d.files import LOCAL, PUBLIC, model_path
from place3d.model import Model, build


def lines(models: list[dict]) -> str:
    return "[\n" + ",\n".join(json.dumps(m) for m in models) + "\n]\n"


def without_places(piece: dict) -> dict:
    return {k: v for k, v in piece.items() if k != "at"}


def public(m: dict) -> dict:
    """Opis modelu do repo: bez położeń stałych maszyn, które pochodzą z repo na GPL-3.0 (EXTRACTING.md §8). Pełny jest w LOCAL."""
    if "spawns" not in m:
        return m
    machines = {s["k"] for s in m["spawns"]}
    parts = []
    for p in m["parts"]:
        if p["k"] in machines:
            p = without_places(p)
            if "by" in p:
                p["by"] = {v: without_places(piece) for v, piece in p["by"].items()}
        parts.append(p)
    return {**{k: v for k, v in m.items() if k != "spawns"}, "parts": parts}


def known() -> dict[str, dict]:
    """Opisy z poprzedniego razu (id → opis): pełne, gdy są, inaczej te z repo."""
    path = LOCAL if LOCAL.exists() else PUBLIC
    return {p["id"]: p for p in json.loads(path.read_text())} if path.exists() else {}


def report(model: Model) -> None:
    out = model.described
    for v in out.get("vars", []):
        print(f"  {v['k']:16} {v['i'] // 3:7} tris {len(model.files[v['k']]) // 1024:5} KB")
    counts = []
    for p in out["parts"]:
        by = "/".join(str(piece["n"]) for piece in p.get("by", {}).values())
        counts.append(f"{p['k']} {p['n']}" + (f" (+{by})" if by else ""))
    size = [round(s / 100, 1) for s in out["model"]["size"]]
    print(f"{out['id']:18} {out['model']['i'] // 3:7} tris {len(model.files[None]) // 1024:5} KB  {size} m  {', '.join(counts)}")


def main(only: list[str]) -> None:
    LOCAL.parent.mkdir(exist_ok=True)
    described = known()
    for pid, place in PLACES.items():
        if only and pid not in only:
            continue
        model = build(place)
        for variant, raw in model.files.items():
            model_path(pid, variant).write_bytes(raw)
        described[pid] = model.described
        report(model)
    done = [described[p] for p in PLACES if p in described]
    if any("spawns" in m for m in done):
        LOCAL.write_text(lines(done))
    PUBLIC.write_text(lines([public(m) for m in done]))


if __name__ == "__main__":
    main(sys.argv[1:])
