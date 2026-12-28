"""Stałe maszyny miejsca (hydry, wieżyczki…) jako części modelu, z położeniami z pliku spawnerów."""
import json
import math
from array import array

from .definition import Machines, Place
from .files import ENEMIES, HERE, MODELS, scene_bodies
from .matrix import inverse
from .shape import Shape

APART = 110  # cm między maszynami z jednej grupy


def coarse(tris: list, cell: float) -> list:
    """Uproszczenie: wierzchołki z jednej kratki schodzą się w ich średnią."""
    def key(p: tuple) -> tuple:
        return tuple(math.floor(c / cell) for c in p)

    inside: dict[tuple, list] = {}
    for p in {p for t in tris for p in t}:
        inside.setdefault(key(p), []).append(p)
    middle = {k: tuple(sum(p[a] for p in ps) / len(ps) for a in range(3)) for k, ps in inside.items()}
    out = {}
    for t in tris:
        cells = [key(p) for p in t]
        if len(set(cells)) == 3:
            out.setdefault(frozenset(cells), tuple(middle[k] for k in cells))
    return list(out.values())


def machine(eid: str, cell: float) -> list:
    """Model przeciwnika z enemies.py w cm (UE), uproszczony; środek podstawy w zerze."""
    data = json.loads(ENEMIES.read_text())
    m = next(e for e in data["enemies"] if e["id"] == eid)["model"]
    raw = (MODELS / f"{eid}.bin").read_bytes()
    pos, idx, q = array("H", raw[:m["v"] * 6]), array("H", raw[m["v"] * 6:]), m["cm"] / 65535
    pt = [(pos[i] * q - m["size"][0] / 2, pos[i + 2] * q - m["size"][2] / 2, pos[i + 1] * q) for i in range(0, len(pos), 3)]
    return coarse([(pt[idx[i]], pt[idx[i + 1]], pt[idx[i + 2]]) for i in range(0, len(idx), 3)], cell)


def stand(drop: str) -> list[list[float]]:
    """Osie maszyny przyczepionej do powierzchni; trzeci wektor to jej góra.

    `drop`: "z-57" to podłoga 57 cm niżej, "x+200" ściana 2 m w stronę +x.
    """
    a, s = "xyz".index(drop[0]), 1 if drop[1] == "-" else -1
    up = [s * (i == a) for i in range(3)]
    x = [float(i == (a + 1) % 3) for i in range(3)]
    y = [up[1] * x[2] - up[2] * x[1], up[2] * x[0] - up[0] * x[2], up[0] * x[1] - up[1] * x[0]]
    return [x, y, up]


def standing(shape: list, at: list[float], axes: list[list[float]], count: int) -> list[tuple]:
    """`count` maszyn obok siebie wzdłuż pierwszej osi, wyśrodkowanych w punkcie."""
    out = []
    for j in range(count):
        aside = APART * (j - (count - 1) / 2)
        for triangle in shape:
            out.append(tuple(tuple(at[c] + (p[0] + aside) * axes[0][c] + p[1] * axes[1][c] + p[2] * axes[2][c] for c in range(3))
                             for p in triangle))
    return out


def spot(row: dict, back: list[float]) -> list[float]:
    """Punkt na powierzchni pod spawnerem (albo na ścianie obok), w układzie miejsca."""
    world = [*row["world"], 1]
    at = [sum(world[k] * back[k * 4 + c] for k in range(4)) for c in range(3)]
    at["xyz".index(row["drop"][0])] += float(row["drop"][1:])
    return at


class Tally:
    """Zestawienie [{k, room, mix, n: {trasa: [ile, z ilu miejsc]}}]."""

    def __init__(self):
        self.rows: dict[tuple, dict] = {}

    def add(self, spawner: dict, mix: list) -> None:
        row = self.rows.setdefault((spawner["k"], spawner["room"]), {"k": spawner["k"], "room": spawner["room"], "mix": mix, "n": {}})
        for route, picked in spawner["routes"].items():
            old = row["n"].get(f"route:{route}", [0, 0])
            row["n"][f"route:{route}"] = [old[0] + 1, old[1] + 1] if picked == 1 else [picked[0], picked[1]]


def variants_of(place: Place, spawner: dict) -> list[int]:
    """Numery wariantów, w których stoi maszyna; na wszystkich trasach jest częścią stałą."""
    if len(spawner["routes"]) == len(place.routes):
        return [0]
    return [place.variants.index(f"route:{r}") + 1 for r in spawner["routes"]]


def add_machines(shape: Shape, place: Place, machines: Machines) -> None:
    back = inverse(next(b["m"] for b in scene_bodies(machines.scene) if b["mesh"] == machines.origin))
    kinds = {p.k: i + 1 for i, p in enumerate(place.parts)}
    models: dict[str, list] = {}
    tally = Tally()
    for spawner in json.loads((HERE / machines.file).read_text()):
        k = spawner["k"]
        squad = machines.squads[k]
        if k not in models:
            models[k] = machine(k, squad.cell)
        at = spot(spawner, back)
        most = squad.mix[0][2]
        body = standing(models[k], at, stand(spawner["drop"]), most)
        for v in variants_of(place, spawner):
            shape.tris.setdefault((kinds[k], v), []).extend(body)
            shape.count[kinds[k], v] = shape.count.get((kinds[k], v), 0) + 1
            shape.at.setdefault((kinds[k], v), []).append(at)
        tally.add(spawner, squad.mix)
    shape.squads = list(tally.rows.values())
