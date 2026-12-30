"""Triangles that lie exactly on each other in one mesh.

The game stores some walls twice, once per side (SM_MCP_Assembly_Walls_03_A: every one of its 2338 triangles). It draws only
the side that faces the camera; Cycles draws both, and each one shadows the other: the wall was black, or black in some of
its triangles ("saw teeth").
"""
import numpy as np

STEPS_PER_CM = 100
# odd 64-bit numbers without a pattern: they make one number out of a place, the same for the same place
MIX = np.array([0x9E3779B97F4A7C15, 0xC2B2AE3D27D4EB4F, 0x165667B19E3779F9], np.uint64)


def _scrambled(numbers: np.ndarray) -> np.ndarray:
    numbers = (numbers ^ (numbers >> np.uint64(30))) * MIX[0]
    return numbers ^ (numbers >> np.uint64(27))


def single_faces(positions: np.ndarray, faces: np.ndarray, sections: np.ndarray) -> np.ndarray:
    """The numbers of the triangles to keep: of those with the same three corners and the same section (material) the first"""
    steps = np.rint(positions.astype(np.float64) * STEPS_PER_CM).astype(np.int64).astype(np.uint64)
    corner = _scrambled((steps * MIX).sum(axis=1, dtype=np.uint64))
    # a sum: the order of the corners does not matter, so both sides give the same number
    key = _scrambled(corner[faces].sum(axis=1, dtype=np.uint64)) + sections.astype(np.uint64)
    _, first = np.unique(key, return_index=True)
    return np.sort(first)
