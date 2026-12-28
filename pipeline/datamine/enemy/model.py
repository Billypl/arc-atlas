"""Model przeciwnika: siatka ze szkieletem (out/skel) podzielona na części."""
import json
import re
from array import array
from collections import Counter
from collections.abc import Callable
from pathlib import Path

from model_file import MAX, Grid, ModelFile

SKIP_MATS = re.compile(r"decal|scandisplay", re.I)  # naklejki i ekrany leżą tuż nad powierzchnią i migoczą


def bones_of(skel: Path, name: str) -> list[dict]:
    return json.loads((skel / f"{name}.json").read_text())["bones"]


def read_mesh(skel: Path, name: str) -> tuple[list[dict], list, array, array]:
    """(sekcje, wierzchołki, kość wierzchołka, indeksy)"""
    meta = json.loads((skel / f"{name}.json").read_text())
    raw = (skel / f"{name}.bin").read_bytes()
    n = meta["verts"]
    flat = array("f", raw[:n * 12])
    return (meta["sections"], [flat[i:i + 3] for i in range(0, len(flat), 3)],
            array("H", raw[n * 12:n * 14]), array("I", raw[n * 14:]))


def build_model(skel: Path, name: str, part_of_bone: Callable[[int], int]) -> tuple[bytes, dict, dict[int, int]]:
    """(plik, opis {v, i, cm, size, groups}, część → liczba trójkątów)

    Trójkąt należy do części, której kość ma w nim najwięcej wierzchołków; `part_of_bone` daje część kości."""
    sections, points, bone, index = read_mesh(skel, name)
    faces: dict[int, list] = {}
    for s in sections:
        if SKIP_MATS.search(s["mat"] or ""):
            continue
        for i in range(s["first"], s["first"] + s["faces"] * 3, 3):
            face = index[i:i + 3]
            owner = Counter(part_of_bone(bone[v]) for v in face).most_common(1)[0][0]
            faces.setdefault(owner, []).append(face)
    grid = Grid([points[v] for v in {v for part in faces.values() for face in part for v in face}])
    file = ModelFile(grid)
    for part in sorted(faces):
        file.add_group(part, ([points[v] for v in face] for face in faces[part]))
    raw, described = file.finished()
    if described["v"] > MAX:
        raise ValueError(f"{name}: {described['v']} vertices do not fit 16-bit indices")
    model = {"v": described["v"], "i": described["i"], **grid.described, "groups": described["groups"]}
    return raw, model, {part: len(found) for part, found in faces.items()}
