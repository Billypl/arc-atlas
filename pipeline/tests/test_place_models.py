"""Składanie modeli miejsc (pipeline/datamine/place_models.py): macierze, LOD-y, format pliku. Bez plików gry."""
import json
import struct
import sys
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent / "datamine"))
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
        raws, model, chunks, at, _ = pm.pack({(0, 0): [(a, b, c), (a, c, d)], (1, 0): [(a, b, d)]}, {(1, 0): [[100., 50., 10.]]})
        self.assertEqual((model["v"], model["i"], model["size"], model["groups"]), (7, 9, [100, 10, 50], [[0, 0, 6], [1, 6, 3]]))
        self.assertEqual((list(raws), chunks), ([0], {}))
        self.assertEqual(len(raws[0]), 7 * 6 + 9 * 2)
        self.assertEqual(struct.unpack_from("<3H", raws[0], 6), (65535, 0, 0))
        self.assertEqual(at, {(1, 0): [[65535, 6554, 32768]]})

    def test_pack_variants_share_the_scale(self):
        """Wariant ma własny plik, ale ten sam układ: jego punkt (100, 0, 0) to ten sam u16 co w modelu głównym."""
        a, b, c = (0., 0., 0.), (100., 0., 0.), (0., 50., 0.)
        raws, model, chunks, _, _ = pm.pack({(0, 0): [(a, c, (0., 0., 10.))], (2, 1): [(a, b, c)]})
        self.assertEqual(model["size"], [100, 10, 50])
        self.assertEqual(chunks, {1: {"v": 3, "i": 3, "groups": [[2, 0, 3]]}})
        self.assertEqual(struct.unpack_from("<3H", raws[1], 6), (65535, 0, 0))

    def test_emperor_variants(self):
        names = pm.variants(pm.PLACES["emperor"][1])
        self.assertEqual(names, ["route:1A", "route:1B", "route:2A", "route:2B", "route:3A", "route:3B", "maze:1", "maze:2", "maze:3"])
        self.assertEqual(pm.var_file("emperor", "route:1A"), "place-emperor-route-1A")
        self.assertEqual(pm.variants(pm.PLACES["assessor"][1]), [])

    def test_routes_name_real_variants_and_rooms(self):
        names, rooms = pm.variants(pm.PLACES["emperor"][1]), {r[0] for r in pm.ROOMS["emperor"]}
        self.assertEqual(list(pm.ROUTES["emperor"]), [n for n in names if n.startswith("route:")])
        for k, r in pm.ROUTES["emperor"].items():
            self.assertLessEqual(set(r["mazes"]), set(names), k)
            self.assertLessEqual(set(r["path"]), rooms, k)
            self.assertEqual(len(r["path"]), len(set(r["path"])), k)

    def test_moving_parts_keep_their_own_group(self):
        t = [((0., 0., 0.), (100., 0., 0.), (0., 50., 9.))]
        _, model, chunks, _, _ = pm.pack({(0, 0): t, (1, 0, 0): t, (1, 0, 2): t, (1, 1, 3): t})
        self.assertEqual(model["groups"], [[0, 0, 3], [1, 3, 3, 0], [1, 6, 3, 2]])
        self.assertEqual(chunks[1]["groups"], [[1, 0, 3, 3]])

    def test_motion_follows_the_axis_of_the_part(self):
        self.assertEqual(pm.motion(TURN, [(None, (0, 50, [[0, 0], [1, 1]]))]), {"slide": [0, 50, 0], "keys": [[0, 0], [1, 1]]})
        with self.assertRaises(ValueError):
            pm.motion(TURN, [((900, 0, 0), (0, 50, []))])

    def test_machines_stand_away_from_the_surface(self):
        for drop, up in (("z-57", [0, 0, 1]), ("z+332", [0, 0, -1]), ("x-277", [1, 0, 0]), ("y+590", [0, -1, 0])):
            x, y, z = pm.stand(drop)
            self.assertEqual(z, up)
            self.assertEqual(pm.det([*x, 0, *y, 0, *z, 0]), 1)  # bez odbicia lustrzanego

    def test_rotation_is_unreals(self):
        for r, want in (({"Yaw": 90}, [[0, 1, 0], [-1, 0, 0], [0, 0, 1]]), ({"Pitch": 90}, [[0, 0, 1], [0, 1, 0], [-1, 0, 0]]), ({"Roll": 90}, [[1, 0, 0], [0, 0, -1], [0, 1, 0]])):
            for got, w in zip(sum(pm.rotation(r), []), sum(want, [])):
                self.assertAlmostEqual(got, w)

    @unittest.skipUnless((Path(pm.__file__).parent / pm.SPAWNS["emperor"][0]).exists(), "emperor-spawns.json is not in the repo")
    def test_emperor_spawns(self):
        rows = json.loads((Path(pm.__file__).parent / pm.SPAWNS["emperor"][0]).read_text())
        self.assertEqual(len({r["id"] for r in rows}), 20)
        for r in rows:
            self.assertIn(r["room"], {x[0] for x in pm.ROOMS["emperor"]})
            self.assertIn(r["k"], pm.SQUAD)
            self.assertLessEqual({f"route:{k}" for k in r["routes"]}, set(pm.ROUTES["emperor"]))

    def test_public_file_has_no_spawner_positions(self):
        m = {"id": "x", "parts": [{"k": "hydra", "n": 1, "at": [[1, 2, 3]], "by": {"1": {"n": 2, "at": [[4, 5, 6]]}}}, {"k": "loot", "n": 1, "at": [[7, 8, 9]]}], "spawns": [{"k": "hydra"}]}
        self.assertEqual(pm.public(m), {"id": "x", "parts": [{"k": "hydra", "n": 1, "by": {"1": {"n": 2}}}, {"k": "loot", "n": 1, "at": [[7, 8, 9]]}]})
        self.assertNotIn('"spawns"', (pm.ROOT / "data/place-models.json").read_text())

    def test_mirrored(self):
        self.assertGreater(pm.det(TURN), 0)
        self.assertLess(pm.det([-1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]), 0)


if __name__ == "__main__":
    unittest.main()
