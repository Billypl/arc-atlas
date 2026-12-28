"""Spline meshes (USplineMeshComponent): a straight mesh bent along a curve."""
import numpy as np


def unit(vectors: np.ndarray) -> np.ndarray:
    return vectors / np.maximum(np.linalg.norm(vectors, axis=1, keepdims=True), 1e-9)


def bend(positions: np.ndarray, normals: np.ndarray, first_x: float, last_x: float, numbers: list[float]):
    """(positions, normals): the mesh's X axis, from first_x to last_x, follows a Hermite curve; Y and Z are its cross-section
    with scale, offset and roll. `numbers`: start, start tangent, end, end tangent (3 each), then scale at both ends, offset
    at both ends (2 each) and the two rolls. UE units and axes."""
    start, start_tangent, end, end_tangent, scale0, scale1, offset0, offset1, (roll0, roll1) = \
        np.split(np.array(numbers), [3, 6, 9, 12, 14, 16, 18, 20])
    a = ((positions[:, 0] - first_x) / max(last_x - first_x, 1e-6))[:, None].astype(float)  # 0-1 along the curve
    curve = (2 * a**3 - 3 * a**2 + 1) * start + (a**3 - 2 * a**2 + a) * start_tangent \
        + (a**3 - a**2) * end_tangent + (3 * a**2 - 2 * a**3) * end
    along = unit((6 * a**2 - 6 * a) * start + (3 * a**2 - 4 * a + 1) * start_tangent
                 + (3 * a**2 - 2 * a) * end_tangent + (6 * a - 6 * a**2) * end)
    side = unit(np.cross([0.0, 0.0, 1.0], along))
    up = unit(np.cross(along, side))
    curve = curve + ((1 - a) * offset0[0] + a * offset1[0]) * side + ((1 - a) * offset0[1] + a * offset1[1]) * up
    roll = (1 - a) * roll0 + a * roll1
    y_axis, z_axis = np.cos(roll) * side - np.sin(roll) * up, np.cos(roll) * up + np.sin(roll) * side
    scale = (1 - a) * scale0 + a * scale1
    bent = curve + positions[:, 1:2] * scale[:, :1] * y_axis + positions[:, 2:3] * scale[:, 1:] * z_axis
    turned = unit(normals[:, :1] * along + normals[:, 1:2] * y_axis + normals[:, 2:3] * z_axis)
    return bent.astype(np.float32), turned.astype(np.float32)
