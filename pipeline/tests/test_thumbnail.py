"""Object thumbnails (pipeline/maps/scripts/thumbnail): the side guessed from an object's shape. Without Blender."""
import sys
import unittest
from pathlib import Path

try:
    import numpy as np
except ImportError:
    raise unittest.SkipTest("numpy is not installed")

sys.path.insert(0, str(Path(__file__).resolve().parent.parent / "maps/scripts"))
from thumbnail.front import Part, guess_front  # noqa: E402


def part(component: str, low: tuple, high: tuple, vertices: int = 8) -> Part:
    return Part(component, vertices, np.array(low, float), np.array(high, float))


def front(*parts: Part) -> tuple:
    corners = [corner for p in parts for corner in (p.low, p.high)]
    return guess_front(np.array(corners), list(parts))


class Front(unittest.TestCase):
    body = part("Body", (-1, -1, 0), (1, 1, 2), vertices=100)

    def test_a_door_flush_with_a_face(self):
        self.assertEqual(front(self.body, part("Door_01", (-.8, -1, .2), (.8, -.95, 1.8))), ((0.0, -1.0), "flush opening"))

    def test_most_openings_win(self):
        right, back = part("Drawer", (.9, -.5, .2), (1, .5, .6)), part("Lid", (-1, -.5, .2), (-.9, .5, .6))
        self.assertEqual(front(self.body, back, right, right)[0], (1.0, 0.0))

    def test_a_lid_on_top_says_nothing(self):
        self.assertEqual(front(self.body, part("Lid", (-.5, -.5, 1.9), (.5, .5, 2)))[1], "default +X")

    def test_a_panel_faces_along_its_thin_side(self):
        self.assertEqual(front(part("Panel", (-2, 0, 0), (2, .3, 1))), ((0.0, 1.0), "thin side"))

    def test_the_pivot_is_at_the_back(self):
        self.assertEqual(front(part("Body", (-2, -1, 0), (0, 1, 1))), ((-1.0, 0.0), "pivot at the back"))


if __name__ == "__main__":
    unittest.main()
