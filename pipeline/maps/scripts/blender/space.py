"""From the game's space to Blender's.

UE: X forward, Y right, Z up, cm, left-handed. Blender: Z up, m, right-handed. (x, y, z) → (x, −y, z) / 100.
"""
import numpy as np

SCALE = 0.01
MIRROR = np.diag([1.0, -1.0, 1.0])
POINT_SCALE = np.array([SCALE, -SCALE, SCALE])  # × UE points = Blender points


def ue_matrix(numbers: list[float]) -> np.ndarray:
    """column-major 16 numbers (as three.js has them) → 4×4"""
    return np.array(numbers, float).reshape(4, 4).T


def blender_matrix(ue: np.ndarray) -> np.ndarray:
    """mirror · M · mirror, so that mirrored instances stay correct"""
    out = np.eye(4)
    out[:3, :3] = MIRROR @ ue[:3, :3] @ MIRROR
    out[:3, 3] = MIRROR @ ue[:3, 3] * SCALE
    return out
