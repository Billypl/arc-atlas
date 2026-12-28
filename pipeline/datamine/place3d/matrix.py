"""Macierze 4×4 zapisane wierszami (wektory wierszowe, jak w Unrealu): osie w trzech pierwszych wierszach, przesunięcie w czwartym."""
import math
from collections.abc import Sequence


def mul(a: Sequence, b: Sequence) -> list[float]:
    return [sum(a[r * 4 + k] * b[k * 4 + c] for k in range(4)) for r in range(4) for c in range(4)]


def inverse(m: Sequence) -> list[float]:
    """Odwrotność przekształcenia bez skalowania: transpozycja obrotu i cofnięte przesunięcie."""
    r = [[m[c * 4 + a] for c in range(3)] for a in range(3)]
    t = [-sum(m[12 + k] * r[k][c] for k in range(3)) for c in range(3)]
    return [*r[0], 0, *r[1], 0, *r[2], 0, *t, 1]


def det(m: Sequence) -> float:
    a, b, c = axis(m, 0), axis(m, 1), axis(m, 2)
    return a[0] * (b[1] * c[2] - b[2] * c[1]) - a[1] * (b[0] * c[2] - b[2] * c[0]) + a[2] * (b[0] * c[1] - b[1] * c[0])


def axis(m: Sequence, i: int) -> Sequence:
    return m[i * 4:i * 4 + 3]


def origin(m: Sequence) -> Sequence:
    return m[12:15]


def unit(v: Sequence) -> list[float]:
    return [x / sum(y * y for y in v) ** .5 for x in v]


def largest_scale(m: Sequence) -> float:
    return max(sum(x ** 2 for x in axis(m, r)) ** .5 for r in range(3))


def moved(flat: Sequence, m: Sequence) -> list[tuple]:
    """Punkty z płaskiej listy x, y, z, … po przekształceniu."""
    return [tuple(flat[v] * m[c] + flat[v + 1] * m[4 + c] + flat[v + 2] * m[8 + c] + m[12 + c] for c in range(3))
            for v in range(0, len(flat), 3)]


def rotation(r: dict) -> list[list[float]]:
    """Osie z FRotator w stopniach (wiersze X, Y, Z), jak FRotationMatrix w Unrealu."""
    pitch, yaw, roll = (math.radians(r.get(k, 0)) for k in ("Pitch", "Yaw", "Roll"))
    sp, cp, sy, cy, sr, cr = math.sin(pitch), math.cos(pitch), math.sin(yaw), math.cos(yaw), math.sin(roll), math.cos(roll)
    return [[cp * cy, cp * sy, sp],
            [sr * sp * cy - cr * sy, sr * sp * sy + cr * cy, -sr * cp],
            [-(cr * sp * cy + sr * sy), cy * sr - cr * sp * sy, cr * cp]]
