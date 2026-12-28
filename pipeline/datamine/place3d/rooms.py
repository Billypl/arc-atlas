"""Pomieszczenia: pudełko z brył pokoju (strona wycina nim resztę modelu) i widok od środka."""
import re

from model_file import Grid, box

from .definition import Place, Room
from .matrix import moved
from .meshes import Mesh


def in_cm(metres: tuple) -> list[float]:
    return [v * 100 for v in metres]


def described(place: Place, room: Room, bodies: list[dict], grid: Grid) -> dict:
    points = []
    for b in bodies:
        if re.search(room.want, b["mesh"]) and not b["v"]:
            points += moved(Mesh(b["mesh"]).outline(), b["m"])
    if not points:
        raise ValueError(f"{place.id}: no meshes for room {room.k}")
    lo, hi = box(points)
    if room.floor is not None:
        lo[2] = max(lo[2], room.floor * 100)
    return {"k": room.k, "box": grid.point(lo) + grid.point(hi), "eye": grid.point(in_cm(room.eye)), "look": grid.point(in_cm(room.look))}


def rooms(place: Place, bodies: list[dict], grid: Grid) -> list[dict]:
    """[{k, box: [x0,y0,z0,x1,y1,z1], eye, look}] w jednostkach modelu, z najlżejszych LOD-ów brył."""
    return [described(place, room, bodies, grid) for room in place.rooms]
