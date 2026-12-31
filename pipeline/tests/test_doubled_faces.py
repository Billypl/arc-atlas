"""Triangles that lie on each other in a mesh of the game (pipeline/maps/scripts/blender/doubled.py). No game files."""
import sys
import unittest
from pathlib import Path

import numpy as np

sys.path.insert(0, str(Path(__file__).resolve().parent.parent / "maps/scripts"))
from blender.doubled import single_faces  # noqa: E402

SQUARE = np.array([[0, 0, 0], [100, 0, 0], [100, 100, 0], [0, 100, 0]], np.float32)
# the same corners once more, as the game stores them for the back side
VERTICES = np.concatenate([SQUARE, SQUARE])
FRONT = [[0, 1, 2], [0, 2, 3]]


def kept(faces: list, sections: list | None = None) -> list:
    return single_faces(VERTICES, np.array(faces, np.uint32), np.array(sections or [0] * len(faces))).tolist()


class DoubledFaces(unittest.TestCase):
    def test_a_plain_mesh_stays(self):
        self.assertEqual(kept(FRONT), [0, 1])

    def test_the_back_side_goes(self):
        self.assertEqual(kept(FRONT + [[6, 5, 4], [7, 6, 4]]), [0, 1])

    def test_the_first_of_two_stays_in_the_order_of_the_file(self):
        self.assertEqual(kept([[4, 5, 6], [0, 2, 3], [0, 1, 2]]), [0, 1])

    def test_another_material_on_the_same_place_stays(self):
        self.assertEqual(kept([[0, 1, 2], [4, 5, 6]], [0, 1]), [0, 1])

    def test_neighbours_that_share_an_edge_stay(self):
        self.assertEqual(kept([[0, 1, 2], [0, 2, 3], [0, 1, 3]]), [0, 1, 2])


if __name__ == "__main__":
    unittest.main()
