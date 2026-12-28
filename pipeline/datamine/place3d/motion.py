"""Ruchome zespoły: PlatformMesh i to, co na nim wisi."""
import math

from model_file import Grid

from .definition import Move, Place, Spin
from .matrix import axis, origin, unit

RIG_NAMES = ("PlatformMesh", "ElectrofieldMesh")
NEAR = 50  # cm: tak daleko od zapisanego miejsca może stać zespół z własną krzywą


def moves(place: Place, body: dict) -> bool:
    return bool(body["kind"]) and place.parts[body["kind"] - 1].k in place.moves


def rigs_of(place: Place, bodies: list[dict]) -> list[dict]:
    """Bryły, za którymi jedzie reszta zespołu; numer zespołu to miejsce na tej liście."""
    return [b for b in bodies if moves(place, b) and b["name"] in RIG_NAMES]


def rig_of(place: Place, body: dict, rigs: list[dict]) -> int | None:
    """Bryła należy do najbliższego zespołu w swojej klasie, części i wariancie; None: nie rusza się."""
    if not moves(place, body):
        return None
    family = [i for i, r in enumerate(rigs) if all(r[k] == body[k] for k in ("kind", "v", "cls"))]
    return min(family, key=lambda i: math.dist(origin(rigs[i]["m"]), origin(body["m"])))


def motion(m: list[float], curves: tuple[Move, ...]) -> dict:
    """Ruch zespołu w cm: {spin, at, axis} albo {slide, keys}. Oś jest osią bryły, bo gra dokłada przesunięcie w jej układzie."""
    at = origin(m)

    def far(move: Move) -> float:
        return math.dist(move.at, at) if move.at else 0

    move = min(curves, key=far)
    if far(move) > NEAR:
        raise ValueError(f"no curve for the carrier at {at}")
    if isinstance(move.how, Spin):
        return {"spin": move.how.seconds, "at": at, "axis": unit(axis(m, 2))}
    return {"slide": [x * move.how.cm for x in unit(axis(m, move.how.axis))], "keys": move.how.keys}


def in_model(moving: dict, grid: Grid) -> dict:
    """Ten sam ruch w jednostkach modelu."""
    if "spin" in moving:
        return {"spin": moving["spin"], "at": grid.point(moving["at"]), "axis": grid.axis(moving["axis"])}
    return {"slide": grid.shift(moving["slide"]), "keys": moving["keys"]}
