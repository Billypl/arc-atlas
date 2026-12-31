"""How far the cut of the top view reaches (pipeline/maps/scripts/spot_render/cut.py). No Blender."""
import sys
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent / "maps/scripts"))
from spot_render.cut import Cut  # noqa: E402


class CutReach(unittest.TestCase):
    def test_without_a_radius_it_reaches_everywhere(self):
        self.assertTrue(Cut(on=True).reaches(500))

    def test_with_a_radius_what_is_farther_away_stays(self):
        cut = Cut(on=True, radius=10)
        self.assertTrue(cut.reaches(9.9))
        self.assertFalse(cut.reaches(12.7))

    def test_the_materials_get_the_same_numbers(self):
        scene = {}
        Cut(on=True, radius=10, land=False).store(scene)
        self.assertEqual(scene, {"cut": 1.0, "cut_r": 10.0, "cut_land": 0.0, "cut_rock": 1.0, "cut_veg": 1.0})


if __name__ == "__main__":
    unittest.main()
