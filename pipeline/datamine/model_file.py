"""Plik modelu dla strony (models/*.bin): u16 x, y, z na wierzchołek, potem indeksy trójkątów (u16, a ponad 65535 wierzchołków u32).

Osie three.js: UE (x, y, z) → (x, z, y). Zamiana osi odbija model, ale UE ma odwrotny kierunek ścian, więc ich kolejność zostaje.
"""
import struct
from array import array
from collections.abc import Iterable, Sequence

MAX = 65535  # największa liczba w u16
AXES = (0, 2, 1)


def box(points: Sequence) -> tuple[list[float], list[float]]:
    """(najmniejsze, największe) współrzędne punktów"""
    return [min(p[a] for p in points) for a in range(3)], [max(p[a] for p in points) for a in range(3)]


class Grid:
    """Układ modelu: najdłuższy bok obrysu to 65535 jednostek, ta sama skala na każdej osi."""

    def __init__(self, points: Sequence):
        self.lo, hi = box(points)
        sides = [hi[a] - self.lo[a] for a in range(3)]
        self.per_cm = MAX / max(sides)
        self.described = {"cm": round(MAX / self.per_cm, 1), "size": [round(sides[a]) for a in AXES]}

    def point(self, p: Sequence) -> list[int]:
        """Punkt w cm (UE) w jednostkach modelu."""
        return [round((p[a] - self.lo[a]) * self.per_cm) for a in AXES]

    def shift(self, v: Sequence) -> list[int]:
        """Przesunięcie w cm w jednostkach modelu."""
        return [b - a for a, b in zip(self.point([0, 0, 0]), self.point(v))]

    @staticmethod
    def axis(v: Sequence) -> list[float]:
        return [round(v[a], 4) for a in AXES]


class ModelFile:
    """Zbiera trójkąty w grupach i skleja wierzchołki w obrębie grupy (szwy UV i normalnych są zbędne)."""

    def __init__(self, grid: Grid):
        self.grid = grid
        self.verts: list[tuple] = []
        self.index: list[int] = []
        self.groups: list[list] = []

    def add_group(self, part: int, triangles: Iterable, *extra: int, keep_flat: bool = False) -> None:
        """Grupa [część, pierwszy indeks, liczba indeksów, *extra] z trójkątów w cm. Trójkąty zapadnięte po zaokrągleniu odpadają."""
        seen: dict[tuple, int] = {}
        start = len(self.index)
        for triangle in triangles:
            face = [self._vertex(tuple(self.grid.point(p)), seen) for p in triangle]
            if keep_flat or len(set(face)) == 3:
                self.index += face
        self.groups.append([part, start, len(self.index) - start, *extra])

    def _vertex(self, at: tuple, seen: dict[tuple, int]) -> int:
        if at not in seen:
            seen[at] = len(self.verts)
            self.verts.append(at)
        return seen[at]

    def finished(self) -> tuple[bytes, dict]:
        """(zawartość pliku, opis {v, i, groups})"""
        wide = len(self.verts) > MAX
        if wide and len(self.verts) % 2:
            self.verts.append(self.verts[-1])  # indeksy u32 muszą zaczynać się od wielokrotności 4 bajtów
        raw = struct.pack(f"<{len(self.verts) * 3}H", *(c for v in self.verts for c in v))
        raw += array("I" if wide else "H", self.index).tobytes()
        return raw, {"v": len(self.verts), "i": len(self.index), "groups": self.groups}
