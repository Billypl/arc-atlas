"""Geometria miejsca: trójkąty, liczba sztuk i ich położenia po (część, wariant), składane z brył scen albo ze szkieletu.

Część 0 to kadłub, wariant 0 to część stała. Trójkąty ruchomych zespołów mają w kluczu jeszcze numer zespołu.
"""
import re
from dataclasses import dataclass, field

from .definition import Place
from .files import scene_bodies
from .matrix import inverse, largest_scale, moved, mul
from .meshes import Mesh, skeletal, triangles
from .motion import motion, rig_of, rigs_of

# efekty, światła, naklejki, śnieg i bryły pomocnicze: w grze przezroczyste albo niewidoczne
SKIP = re.compile(r"^(Plane|Cube|1M_Cube|Cylinder|Sphere)$|Decal|LightBlock|Volume|Emissive|Beam$|HeatZone|Danger|TopSnow|Icicles"
                  r"|CableSims|_Light_|Lamp|VFX|(Outer|Inner)Laser_A$")
TRIFLE = .008     # część rozmiaru całości: mniejsze bryły kadłuba odpadają
LEAST_TRIS = 60   # tyle trójkątów dostaje nawet najmniejsza bryła


@dataclass
class Shape:
    tris: dict[tuple, list] = field(default_factory=dict)    # trójki punktów w cm
    count: dict[tuple, int] = field(default_factory=dict)
    at: dict[tuple, list] = field(default_factory=dict)      # środki sztuk w cm
    moving: list[dict] = field(default_factory=list)         # ruch kolejnych zespołów
    squads: list[dict] = field(default_factory=list)         # zestawienie stałych maszyn


def bodies_of(place: Place) -> list[dict]:
    """Bryły ze wszystkich scen we wspólnym układzie, z numerem wariantu "v" i części "kind"."""
    out = []
    for source in place.sources:
        bodies = scene_bodies(source.scene)
        back = inverse(next(b["m"] for b in bodies if b["mesh"] == source.origin)) if source.origin else None
        v = place.variants.index(source.variant) + 1 if source.variant else 0
        for b in bodies:
            key = f"{b['cls']}|{b['mesh']}"
            if not re.search(source.want, key) or SKIP.search(b["mesh"]):
                continue
            m = mul(b["m"], back) if back else list(b["m"])
            m[14] += source.lift
            out.append({**b, "m": m, "v": v, "kind": place.kind_of(key)})
    return out


def large_enough(place: Place, bodies: list[dict]) -> list[dict]:
    """Bez brył kadłuba mniejszych niż ułamek całości i bez drobiazgów poniżej progu swojej części."""
    least = [TRIFLE * max(b["size"] for b in bodies), *(p.least for p in place.parts)]
    return [b for b in bodies if b["size"] > least[b["kind"]]]


def weights(place: Place, bodies: list[dict]) -> float:
    """Suma rozmiarów do podziału budżetu. Na ekranie jest naraz jeden wariant z rodzaju, więc tyle waży."""
    kinds = [v.split(":")[0] for v in place.variants]
    share = [1.0, *(1 / kinds.count(kind) for kind in kinds)]
    return sum(b["size"] * share[b["v"]] for b in bodies)


def middle(points: list[tuple]) -> list[float]:
    return [(min(p[a] for p in points) + max(p[a] for p in points)) / 2 for a in range(3)]


def counted(place: Place, bodies: list[dict], kind: int, v: int) -> int:
    """Liczba sztuk części w wariancie. Bez kotwicy część liczy się jako jedna i wariant nic do niej nie dokłada."""
    anchor = place.parts[kind - 1].anchor if kind else None
    if not anchor:
        return int(v == 0)
    return sum(b["mesh"].startswith(anchor) and (b["kind"], b["v"]) == (kind, v) for b in bodies)


def assemble(place: Place, bodies: list[dict]) -> Shape:
    """Składa bryły; budżet trójkątów dzielony jest według rozmiaru: kadłub dostaje dokładny LOD, drobiazgi najlżejszy."""
    meshes = {name: Mesh(name) for name in dict.fromkeys(b["mesh"] for b in bodies)}
    for b in bodies:
        b["size"] = meshes[b["mesh"]].size * largest_scale(b["m"])
    kept, rigs = large_enough(place, bodies), rigs_of(place, bodies)
    weight = weights(place, kept)
    shape = Shape(moving=[motion(r["m"], place.moves[place.parts[r["kind"] - 1].k]) for r in rigs])
    for b in kept:
        flat, faces = meshes[b["mesh"]].read(max(LEAST_TRIS, place.budget * b["size"] / weight))
        points = moved(flat, b["m"])
        part, rig = place.parts[b["kind"] - 1] if b["kind"] else None, rig_of(place, b, rigs)
        key = (b["kind"], b["v"]) if rig is None else (b["kind"], b["v"], rig)
        if part and part.anchor and rig is None and b["mesh"].startswith(part.anchor):
            shape.at.setdefault(key, []).append(middle(points))
        shape.tris.setdefault(key, []).extend(triangles(points, faces, b["m"]))
    shape.count = {(kind, v): counted(place, bodies, kind, v) for kind, v, *_ in shape.tris}
    return shape


def from_skeleton(place: Place) -> Shape:
    """Siatka ze szkieletem: o części decyduje nazwa kości, a sztuki to kości."""
    bones, faces = skeletal(place.skeleton)
    kinds = [place.kind_of(name) for name in bones]
    shape = Shape(count={(0, 0): 1, **{(i + 1, 0): kinds.count(i + 1) for i in range(len(place.parts))}})
    for bone, face in faces:
        shape.tris.setdefault((kinds[bone], 0), []).append(face)
    return shape
