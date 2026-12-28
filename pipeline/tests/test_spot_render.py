"""Spot renderer (pipeline/maps/scripts/spot_render, blender): the parts that need no Blender."""
import math
import sys
import unittest
from pathlib import Path

try:
    import numpy as np
except ImportError:
    raise unittest.SkipTest("numpy is not installed")

sys.path.insert(0, str(Path(__file__).resolve().parent.parent / "maps/scripts"))
from blender.colors import kelvin, srgb  # noqa: E402
from spot_render.hidden import is_hidden  # noqa: E402
from spot_render.spline import bend  # noqa: E402

PIPE = np.array([[0, 1, 0], [5, 0, 1], [10, -1, 0]], np.float32)  # 10 cm along X
SIDEWAYS = np.array([[0, 1, 0]] * 3, np.float32)


def spline(end=(10, 0, 0), tangent=(10, 0, 0), scale=(1, 1, 1, 1), offset=(0, 0, 0, 0), roll=(0, 0)) -> list[float]:
    return [0, 0, 0, *tangent, *end, *tangent, *scale, *offset, *roll]


def bent(numbers: list[float]) -> tuple[list, list]:
    positions, normals = bend(PIPE, SIDEWAYS, 0, 10, numbers)
    return positions.round(4).tolist(), normals.round(4).tolist()


class Spline(unittest.TestCase):
    def test_a_straight_one_changes_nothing(self):
        self.assertEqual(bent(spline()), (PIPE.tolist(), SIDEWAYS.tolist()))

    def test_a_longer_one_stretches(self):
        self.assertEqual(bent(spline(end=(20, 0, 0), tangent=(20, 0, 0)))[0], [[0, 1, 0], [10, 0, 1], [20, -1, 0]])

    def test_along_y_the_cross_section_turns_with_it(self):
        positions, normals = bent(spline(end=(0, 10, 0), tangent=(0, 10, 0)))
        self.assertEqual(positions, [[-1, 0, 0], [0, 5, 1], [1, 10, 0]])
        self.assertEqual(normals[0], [-1, 0, 0])

    def test_scale_and_offset_at_both_ends(self):
        self.assertEqual(bent(spline(scale=(1, 1, 3, 1), offset=(0, 0, 0, 4)))[0], [[0, 1, 0], [5, 0, 3], [10, -3, 4]])

    def test_roll(self):
        self.assertEqual(bent(spline(roll=(math.pi / 2, math.pi / 2)))[0], [[0, 0, -1], [5, 1, 0], [10, 0, 1]])


class Colors(unittest.TestCase):
    def test_srgb(self):
        self.assertEqual(srgb([0, 255]), [0, 1])
        self.assertAlmostEqual(srgb([128])[0], 0.2159, 4)

    def test_warm_and_cold_light(self):
        red, green, blue = kelvin(2700)
        self.assertTrue(red == 1 and green > blue)
        red, green, blue = kelvin(10000)
        self.assertTrue(blue == 1 and red < green < 1)
        self.assertEqual(kelvin(1500)[2], 0)


class Hidden(unittest.TestCase):
    def test_quest_volumes_and_flat_decals(self):
        for path in ("/Game/Tools/1M_Cube", "/Game/Tools/1M_Cube#2", "/Game/Decals/SM_DecalMesh_01", "/Game/Decals/SM_DecalMesh_01_B#1"):
            self.assertTrue(is_hidden(path), path)

    def test_objects_with_a_similar_name_stay(self):
        for path in ("/Game/Props/11M_Cube", "/Game/Props/1M_Cube_Wood", "/Game/Decals/SM_DecalMesh_010", "/Game/Decals/SM_DecalMesh_01_Bin"):
            self.assertFalse(is_hidden(path), path)


if __name__ == "__main__":
    unittest.main()
