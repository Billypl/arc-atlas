"""Matematyka transformacji (konwencja UE). Transformacja to para: macierz 3×3 (obrót ze skalą) i przesunięcie."""
import math

IDENT = ([[1, 0, 0], [0, 1, 0], [0, 0, 1]], [0, 0, 0])


def rot_rotator(r: dict) -> list:
    p, y, ro = (math.radians(r.get(k, 0.0)) for k in ("Pitch", "Yaw", "Roll"))
    sp, cp, sy, cy, sr, cr = math.sin(p), math.cos(p), math.sin(y), math.cos(y), math.sin(ro), math.cos(ro)
    rows = [(cp * cy, cp * sy, sp),
            (sr * sp * cy - cr * sy, sr * sp * sy + cr * cy, -sr * cp),
            (-(cr * sp * cy + sr * sy), cy * sr - cr * sp * sy, cr * cp)]
    return [[rows[j][i] for j in range(3)] for i in range(3)]  # kolumnowo


def rot_quat(q: dict) -> list:
    x, y, z, w = (q.get(k, 0.0) for k in "XYZW")
    return [[1 - 2 * (y * y + z * z), 2 * (x * y - w * z), 2 * (x * z + w * y)],
            [2 * (x * y + w * z), 1 - 2 * (x * x + z * z), 2 * (y * z - w * x)],
            [2 * (x * z - w * y), 2 * (y * z + w * x), 1 - 2 * (x * x + y * y)]]


def vec(d, default=0.0):
    return [d.get("X", default), d.get("Y", default), d.get("Z", default)] if d else [default] * 3


def affine(R, s, t):
    return ([[R[i][j] * s[j] for j in range(3)] for i in range(3)], list(t))


def mul(a, b):
    """a ∘ b (najpierw b, potem a)."""
    A, ta = a
    B, tb = b
    M = [[sum(A[i][k] * B[k][j] for k in range(3)) for j in range(3)] for i in range(3)]
    return M, [sum(A[i][k] * tb[k] for k in range(3)) + ta[i] for i in range(3)]


def apply(a, p):
    A, t = a
    return [sum(A[i][k] * p[k] for k in range(3)) + t[i] for i in range(3)]


def rounded_point(a, p):
    """Punkt `p` po transformacji, w pełnych centymetrach."""
    return [round(c) for c in apply(a, p)]


def rel_props(p: dict):
    """Transformacja komponentu względem rodzica."""
    return affine(rot_rotator(p.get("RelativeRotation") or {}), vec(p.get("RelativeScale3D"), 1.0), vec(p.get("RelativeLocation")))


def xform(t: dict):
    """FTransform (kwaternion, skala, przesunięcie)."""
    return affine(rot_quat(t.get("Rotation") or {"W": 1}), vec(t.get("Scale3D"), 1.0), vec(t.get("Translation")))
