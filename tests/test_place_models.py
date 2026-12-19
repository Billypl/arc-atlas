"""Składanie modeli miejsc (tools/datamine/place_models.py): macierze, LOD-y, format pliku. Bez plików gry."""
import struct
import sys
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).parent.parent / "tools/datamine"))
import place_models as pm  # noqa: E402

TURN = [0, 1, 0, 0, -1, 0, 0, 0, 0, 0, 1, 0, 100, 200, 300, 1]  # obrót o 90° i przesunięcie


class PlaceModels(unittest.TestCase):
    def test_inverse(self):
        for got, want in zip(pm.mul(TURN, pm.inverse(TURN)), [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]):
            self.assertAlmostEqual(got, want)

    def test_lod(self):
        self.assertEqual(pm.pick_lod([9000, 3000, 500], 4000), 1)
        self.assertEqual(pm.pick_lod([9000, 3000, 500], 100), 2)

    def test_kinds_take_first_rule(self):
        rules = pm.PLACES["frigate"][2]
        self.assertEqual(rules[pm.kind_of("BP_FrigatePowerCoreShield_C|SM_Arc_CoreRing_01_A", rules) - 1][0], "shield")
        self.assertEqual(pm.kind_of("StaticMeshActor|SM_Frigate_Front_01", rules), 0)

    def test_pack(self):
        a, b, c, d = (0., 0., 0.), (100., 0., 0.), (0., 50., 0.), (0., 0., 10.)
        raw, model, at = pm.pack({0: [(a, b, c), (a, c, d)], 1: [(a, b, d)]}, {1: [[100., 50., 10.]]})
        self.assertEqual((model["v"], model["i"], model["size"], model["groups"]), (7, 9, [100, 10, 50], [[0, 0, 6], [1, 6, 3]]))
        self.assertEqual(len(raw), 7 * 6 + 9 * 2)
        self.assertEqual(struct.unpack_from("<3H", raw, 6), (65535, 0, 0))
        self.assertEqual(at, {1: [[65535, 6554, 32768]]})

    def test_mirrored(self):
        self.assertGreater(pm.det(TURN), 0)
        self.assertLess(pm.det([-1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]), 0)


if __name__ == "__main__":
    unittest.main()
