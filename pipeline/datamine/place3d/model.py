"""Cały model miejsca: pliki .bin i opis do place-models.json."""
from dataclasses import dataclass, field

from model_file import Grid, ModelFile

from .definition import Place, Steps
from .files import level_actors
from .lasers import lasers
from .machines import add_machines
from .motion import in_model
from .rooms import rooms
from .shape import Shape, assemble, bodies_of, from_skeleton

DOTS_FROM = 10000  # cm: od takiego rozmiaru miejsca zapisywane są położenia sztuk


@dataclass
class Model:
    described: dict
    files: dict[str | None, bytes] = field(default_factory=dict)  # wariant → plik; None: model główny


def pack(tris: dict[tuple, list]) -> tuple[Grid, dict[int, bytes], dict[int, dict]]:
    """(układ wspólny dla wszystkich wariantów, wariant → plik, wariant → opis {v, i, groups}); wariant 0 to model główny"""
    grid = Grid([p for ts in tris.values() for t in ts for p in t])
    raws, chunks = {}, {}
    for v in sorted({key[1] for key in tris}):
        file = ModelFile(grid)
        for key in sorted(k for k in tris if k[1] == v):
            file.add_group(key[0], tris[key], *key[2:])
        raws[v], chunks[v] = file.finished()
    return grid, raws, chunks


def pieces(shape: Shape, grid: Grid, kind: int, v: int) -> dict:
    """{n, at?} części w wariancie"""
    out: dict = {"n": shape.count.get((kind, v), 0)}
    if (kind, v) in shape.at and max(grid.described["size"]) >= DOTS_FROM:
        out["at"] = [grid.point(p) for p in shape.at[kind, v]]
    return out


def part(place: Place, shape: Shape, grid: Grid, kind: int) -> dict:
    """{k, n, at?, by?: {numer wariantu: {n, at?}}}"""
    out = {"k": place.parts[kind - 1].k if kind else "hull", **pieces(shape, grid, kind, 0)}
    by = {str(v): pieces(shape, grid, kind, v) for v in range(1, len(place.variants) + 1) if shape.count.get((kind, v))}
    if by:
        out["by"] = by
    return out


def steps(what: Steps, grid: Grid) -> list[dict]:
    _, root = level_actors(what.level)

    def spot(place: str | tuple) -> list[int]:
        if isinstance(place, tuple):
            return grid.point(place)
        return grid.point([root[place].get("RelativeLocation", {}).get(a, 0) for a in "XYZ"])

    return [{"k": s.k, "who": s.who, "at": [spot(p) for p in s.at], "to": [spot(p) for p in s.to]} for s in what.order]


def shape_of(place: Place, bodies: list[dict]) -> Shape:
    shape = from_skeleton(place) if place.skeleton else assemble(place, bodies)
    if place.machines:
        add_machines(shape, place, place.machines)
    missing = [p.k for i, p in enumerate(place.parts) if not any(key[0] == i + 1 for key in shape.tris)]
    if missing:
        raise ValueError(f"{place.id}: no geometry for {missing}")
    return shape


def build(place: Place) -> Model:
    bodies = bodies_of(place)
    shape = shape_of(place, bodies)
    grid, raws, chunks = pack(shape.tris)
    names = [None, *place.variants]
    main = chunks[0]
    out = {"id": place.id, "parts": [part(place, shape, grid, kind) for kind in range(len(place.parts) + 1)],
           "model": {"v": main["v"], "i": main["i"], **grid.described, "groups": main["groups"]}}
    model = Model(out, {names[v]: raw for v, raw in raws.items()})
    if place.variants:
        out["vars"] = [{"k": name, **chunks[v + 1]} for v, name in enumerate(place.variants)]
    if place.rooms:
        out["rooms"] = rooms(place, bodies, grid)
    if place.routes:
        out["routes"] = place.routes
    if shape.squads:
        out["spawns"] = shape.squads
    if shape.moving:
        out["movers"] = [in_model(m, grid) for m in shape.moving]
    if place.lasers:
        model.files["lasers"], out["lasers"] = lasers(place.lasers, grid)
    if place.steps:
        out["steps"] = steps(place.steps, grid)
    return model
