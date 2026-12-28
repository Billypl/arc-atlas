"""Bryły z eksportu `scene` i siatki ze szkieletem z eksportu `skel`."""
import json
import re
from array import array
from collections.abc import Sequence

from .files import SCENE
from .matrix import det

SKIP_MAT = re.compile(r"decal|emissive|glass|light", re.I)


def pick_lod(tris: list[int], budget: float) -> int:
    """Najdokładniejszy LOD w budżecie, a gdy żaden się nie mieści: najlżejszy."""
    fit = [i for i, t in enumerate(tris) if t <= budget]
    if fit:
        return max(fit, key=lambda i: tris[i])
    return min(range(len(tris)), key=lambda i: tris[i])


def section_faces(section: dict) -> range:
    """Początki trójkątów sekcji w tablicy indeksów; bez naklejek, szyb i świateł."""
    if SKIP_MAT.search(section["mat"] or ""):
        return range(0)
    return range(section["first"], section["first"] + section["faces"] * 3, 3)


class Mesh:
    def __init__(self, name: str):
        self.lods = json.loads((SCENE / "mesh" / f"{name}.json").read_text())["lods"]
        self.raw = (SCENE / "mesh" / f"{name}.bin").read_bytes()
        flat = self.outline()
        self.size = max(max(flat[a::3]) - min(flat[a::3]) for a in range(3))

    def _positions(self, i: int) -> array:
        lod = self.lods[i]
        return array("f", self.raw[lod["at"]:lod["at"] + lod["verts"] * 12])

    def outline(self) -> array:
        """Wierzchołki najlżejszego LOD-u (x, y, z, …)."""
        return self._positions(pick_lod([lod["tris"] for lod in self.lods], 0))

    def read(self, budget: float) -> tuple[array, list]:
        """(wierzchołki, trójkąty indeksów) najdokładniejszego LOD-u w budżecie"""
        i = pick_lod([lod["tris"] for lod in self.lods], budget)
        lod = self.lods[i]
        start = lod["at"] + lod["verts"] * 12
        index = array("I", self.raw[start:start + lod["tris"] * 12])
        return self._positions(i), [index[k:k + 3] for s in lod["sections"] for k in section_faces(s)]


def triangles(points: list[tuple], faces: list, m: Sequence) -> list[tuple]:
    """Trójkąty z punktów po przekształceniu `m`; odbita bryła (skala ujemna) ma odwrócone ściany."""
    if det(m) < 0:
        return [(points[a], points[c], points[b]) for a, b, c in faces]
    return [(points[a], points[b], points[c]) for a, b, c in faces]


def skeletal(name: str) -> tuple[list[str], list[tuple[int, tuple]]]:
    """(nazwy kości, [(kość pierwszego wierzchołka, trójkąt), …])"""
    meta = json.loads((SCENE / "skel" / f"{name}.json").read_text())
    raw, n = (SCENE / "skel" / f"{name}.bin").read_bytes(), meta["verts"]
    pos, bone, index = array("f", raw[:n * 12]), array("H", raw[n * 12:n * 14]), array("I", raw[n * 14:])
    faces = []
    for section in meta["sections"]:
        for k in section_faces(section):
            face = index[k:k + 3]
            faces.append((bone[face[0]], tuple(tuple(pos[v * 3:v * 3 + 3]) for v in face)))
    return [b["name"] for b in meta["bones"]], faces
