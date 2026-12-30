"""Keeps faces that lie in the same plane a little apart: in Cycles they shade each other black.

Two meshes: each has a shift of its own. Two copies of one mesh that overlap (sheets of snow in the atrium of Stella Montis,
no. 126): the later one gets the next shift.
"""
import numpy as np

BY_MESH = 0.0002  # m; 16 different shifts, up to 3 mm
BY_COPY = 0.0003
COPIES = 6
TOUCHING = 1.0  # cm: tiles side by side share their edge, they do not overlap


class Apart:
    def __init__(self):
        self.lows: dict[str, list[np.ndarray]] = {}
        self.highs: dict[str, list[np.ndarray]] = {}

    def overlapping(self, mesh: str, low: np.ndarray, high: np.ndarray) -> int:
        """Copies placed before that share ground with this one, at the same height"""
        if mesh not in self.lows:
            return 0
        shared = np.minimum(high, np.array(self.highs[mesh])) - np.maximum(low, np.array(self.lows[mesh]))
        return int(((shared[:, :2] > TOUCHING).all(axis=1) & (shared[:, 2] >= 0)).sum())

    def shift(self, mesh: str, low: np.ndarray, high: np.ndarray) -> float:
        """In metres, along all three axes. mesh: its asset id (hex); low and high: its bounds in the world, in cm"""
        copies = self.overlapping(mesh, low, high)
        self.lows.setdefault(mesh, []).append(low)
        self.highs.setdefault(mesh, []).append(high)
        return int(mesh, 16) % 16 * BY_MESH + copies % COPIES * BY_COPY
