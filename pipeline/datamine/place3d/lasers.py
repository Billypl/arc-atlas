"""Lasery jako ruchome zespoły: 0 to obracany pierścień, dalej po jednym na promień wewnętrzny. Tor promienia liczy strona.

Ruch z C_Collector_Laser_02 (zewnętrzne: 360° w 25 s) i C_Collector_Laser_01 (wewnętrzne: 5,8 m w 3 s, powrót do 8 s).
"""
from model_file import Grid, ModelFile

from .definition import Lasers
from .files import level_actors, scene_bodies
from .matrix import axis, moved, origin, rotation, unit
from .meshes import Mesh, triangles

SPIN, SLIDE, SLIDE_AT = 25, 580, [0, 3, 8]
BEAM = "SM_FZT_CollectorBeam"  # walec 1 m wzdłuż własnej osi z
HOUSING_TRIS = 600
BLOCKER = {"X": 160, "Y": 60, "Z": 60}  # połówki boków osłony, gdy poziom ich nie nadpisuje


def is_beam(body: dict) -> bool:
    return body["mesh"] == BEAM


def ends(beam: dict, grid: Grid) -> list[list[int]]:
    """Końce promienia w jednostkach modelu."""
    m = beam["m"]
    return [grid.point([m[12 + c] + side * 50 * m[8 + c] for c in range(3)]) for side in (-1, 1)]


def from_line(at: list[float], start: list[float], along: list[float]) -> float:
    """Odległość punktu od prostej przez `start`."""
    d = [at[c] - start[c] for c in range(3)]
    far = sum(d[c] * along[c] for c in range(3))
    return sum((d[c] - far * along[c]) ** 2 for c in range(3)) ** .5


def housings(beam: dict, bodies: list[dict]) -> list[dict]:
    """Obudowy na obu końcach promienia: leżą na tej samej osi co on."""
    start, along = origin(beam["m"]), unit(axis(beam["m"], 2))
    found = [b for b in bodies if not is_beam(b) and from_line(origin(b["m"]), start, along) < 1]
    if len(found) != 2:
        raise ValueError(f"{len(found)} housings on a laser, expected 2")
    return found


def ring_motion(rays: list[dict], grid: Grid) -> dict:
    middle = [sum(p["m"][12 + c] for p in rays) / len(rays) for c in range(3)]
    return {"spin": SPIN, "at": grid.point(middle), "axis": grid.axis(unit(axis(rays[0]["m"], 2)))}


def housing_triangles(body: dict) -> list[tuple]:
    flat, faces = Mesh(body["mesh"]).read(HOUSING_TRIS)
    return triangles(moved(flat, body["m"]), faces, body["m"])


def blockers(level_path: str, grid: Grid) -> list[list[int]]:
    """Bryły, które zatrzymują promień (BlockerBox w BP_LaserBlocker): środek i trzy połówki boków."""
    level, root = level_actors(level_path)
    out = []
    for o in level:
        if o["Type"] != "BP_LaserBlocker_C":
            continue
        p = root[o["Name"]]
        half = [p.get("BoxExtent", BLOCKER)[a] * p.get("RelativeScale3D", {}).get(a, 1) for a in "XYZ"]
        sides = [grid.shift([x * s for x in along]) for along, s in zip(rotation(p.get("RelativeRotation", {})), half)]
        out.append([*grid.point([p["RelativeLocation"][a] for a in "XYZ"]), *sum(sides, [])])
    return out


def lasers(what: Lasers, grid: Grid) -> tuple[bytes, dict]:
    """(plik z obudowami, opis {room, v, i, groups, movers, beams: [[zespół, początek, koniec]], cover: osłony w każdym układzie})"""
    bodies = scene_bodies(what.scene)
    ring = [b for b in bodies if b["cls"] == "BP_Collector_Laser_01_C"]
    inner = [b for b in bodies if b["cls"] == "BP_Collector_Laser_02_C"]
    rays = [b for b in ring if is_beam(b)]
    movers = [ring_motion(rays, grid)]
    beams = [[0, *ends(b, grid)] for b in rays]
    rigs = [[b for b in ring if not is_beam(b)]]
    for b in filter(is_beam, inner):
        beams.append([len(movers), *ends(b, grid)])
        movers.append({"slide": grid.shift([v * SLIDE for v in unit(axis(b["m"], 0))]), "keys": SLIDE_AT})
        rigs.append(housings(b, inner))
    file = ModelFile(grid)
    for i, rig in enumerate(rigs):
        file.add_group(i, [t for b in rig for t in housing_triangles(b)], keep_flat=True)
    raw, described = file.finished()
    return raw, {"room": what.room, **described, "movers": movers, "beams": beams, "cover": [blockers(p, grid) for p in what.covers]}
