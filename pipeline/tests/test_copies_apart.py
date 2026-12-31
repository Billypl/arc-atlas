"""Copies of one mesh that lie in the same plane (pipeline/maps/scripts/spot_render/apart.py). No game files."""
import sys
import unittest
from pathlib import Path

import numpy as np

sys.path.insert(0, str(Path(__file__).resolve().parent.parent / "maps/scripts"))
from spot_render.apart import Apart  # noqa: E402


def box(x: float, y: float = 0, z: float = 0, size: float = 400) -> tuple[np.ndarray, np.ndarray]:
    return np.array([x, y, z], float), np.array([x + size, y + size, z + 5], float)


class CopiesApart(unittest.TestCase):
    def shifts(self, *boxes: tuple, mesh: str = "0f") -> list[float]:
        apart = Apart()
        return [apart.shift(mesh, *b) for b in boxes]

    def test_overlapping_copies_get_different_shifts(self):
        found = self.shifts(box(0), box(150), box(300))
        self.assertEqual(len(set(found)), 3)

    def test_tiles_side_by_side_stay_in_line(self):
        found = self.shifts(box(0), box(400), box(0, 400))
        self.assertEqual(len(set(found)), 1)

    def test_copies_at_another_height_stay(self):
        found = self.shifts(box(0), box(150, z=300))
        self.assertEqual(len(set(found)), 1)

    def test_a_pile_of_many_stays_within_five_millimetres(self):
        self.assertLess(max(self.shifts(*[box(i) for i in range(40)])), 0.005)

    def test_other_meshes_do_not_count(self):
        apart = Apart()
        apart.shift("a1", *box(0))
        self.assertEqual(apart.shift("a1", *box(1000)), Apart().shift("a1", *box(0)))


if __name__ == "__main__":
    unittest.main()
