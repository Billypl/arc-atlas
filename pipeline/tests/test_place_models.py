"""Składanie modeli miejsc (pipeline/datamine/place_models.py i place3d/): macierze, LOD-y, format pliku. Bez plików gry."""
import json
import struct
import sys
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent / "datamine"))
import place_models  # noqa: E402
from model_file import Grid, ModelFile  # noqa: E402
from place3d import files, machines, matrix, meshes, model, motion  # noqa: E402
from place3d.catalog import PLACES  # noqa: E402
from place3d.definition import Move, Slide  # noqa: E402

TURN = [0, 1, 0, 0, -1, 0, 0, 0, 0, 0, 1, 0, 100, 200, 300, 1]  # obrót o 90° i przesunięcie
SPAWNS = files.HERE / PLACES["emperor"].machines.file


class Matrices(unittest.TestCase):
    def test_inverse(self):
        for got, want in zip(matrix.mul(TURN, matrix.inverse(TURN)), [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]):
            self.assertAlmostEqual(got, want)

    def test_mirrored(self):
        self.assertGreater(matrix.det(TURN), 0)
        self.assertLess(matrix.det([-1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]), 0)

    def test_rotation_is_unreals(self):
        for r, want in (
            ({"Yaw": 90}, [[0, 1, 0], [-1, 0, 0], [0, 0, 1]]),
            ({"Pitch": 90}, [[0, 0, 1], [0, 1, 0], [-1, 0, 0]]),
            ({"Roll": 90}, [[1, 0, 0], [0, 0, -1], [0, 1, 0]]),
        ):
            for got, w in zip(sum(matrix.rotation(r), []), sum(want, [])):
                self.assertAlmostEqual(got, w)


class Meshes(unittest.TestCase):
    def test_lod(self):
        self.assertEqual(meshes.pick_lod([9000, 3000, 500], 4000), 1)
        self.assertEqual(meshes.pick_lod([9000, 3000, 500], 100), 2)


class Files(unittest.TestCase):
    a, b, c, d = (0., 0., 0.), (100., 0., 0.), (0., 50., 0.), (0., 0., 10.)

    def test_pack(self):
        grid, raws, chunks = model.pack({(0, 0): [(self.a, self.b, self.c), (self.a, self.c, self.d)],
                                         (1, 0): [(self.a, self.b, self.d)]})
        self.assertEqual(chunks, {0: {"v": 7, "i": 9, "groups": [[0, 0, 6], [1, 6, 3]]}})
        self.assertEqual(grid.described["size"], [100, 10, 50])
        self.assertEqual(len(raws[0]), 7 * 6 + 9 * 2)
        self.assertEqual(struct.unpack_from("<3H", raws[0], 6), (65535, 0, 0))
        self.assertEqual(grid.point([100., 50., 10.]), [65535, 6554, 32768])

    def test_variants_share_the_scale(self):
        """Wariant ma własny plik, ale ten sam układ: jego punkt (100, 0, 0) to ten sam u16 co w modelu głównym."""
        grid, raws, chunks = model.pack({(0, 0): [(self.a, self.c, self.d)], (2, 1): [(self.a, self.b, self.c)]})
        self.assertEqual(grid.described["size"], [100, 10, 50])
        self.assertEqual(chunks[1], {"v": 3, "i": 3, "groups": [[2, 0, 3]]})
        self.assertEqual(struct.unpack_from("<3H", raws[1], 6), (65535, 0, 0))

    def test_moving_parts_keep_their_own_group(self):
        t = [((0., 0., 0.), (100., 0., 0.), (0., 50., 9.))]
        _, _, chunks = model.pack({(0, 0): t, (1, 0, 0): t, (1, 0, 2): t, (1, 1, 3): t})
        self.assertEqual(chunks[0]["groups"], [[0, 0, 3], [1, 3, 3, 0], [1, 6, 3, 2]])
        self.assertEqual(chunks[1]["groups"], [[1, 0, 3, 3]])

    def test_flat_triangles_fall_out(self):
        grid = Grid([self.a, (65535., 0., 0.)])
        flat = (self.a, (.1, 0., 0.), (9., 0., 0.))  # dwa pierwsze punkty to po zaokrągleniu jeden
        for keep, count in ((False, 0), (True, 3)):
            file = ModelFile(grid)
            file.add_group(0, [flat], keep_flat=keep)
            self.assertEqual(file.finished()[1]["i"], count)

    def test_long_index_starts_on_four_bytes(self):
        file = ModelFile(Grid([self.a, (65535., 0., 0.)]))
        file.verts = [(0, 0, 0)] * 65537
        raw, described = file.finished()
        self.assertEqual((described["v"], len(raw) % 4), (65538, 0))

    def test_file_names(self):
        self.assertEqual(files.model_path("emperor", "route:1A").name, "place-emperor-route-1A.bin")
        self.assertEqual(files.model_path("emperor").name, "place-emperor.bin")


class Catalog(unittest.TestCase):
    def test_kinds_take_first_rule(self):
        frigate = PLACES["frigate"]
        self.assertEqual(frigate.parts[frigate.kind_of("BP_FrigatePowerCoreShield_C|SM_Arc_CoreRing_01_A") - 1].k, "shield")
        self.assertEqual(frigate.kind_of("StaticMeshActor|SM_Frigate_Front_01"), 0)

    def test_emperor_variants(self):
        self.assertEqual(PLACES["emperor"].variants, ["route:1A", "route:1B", "route:2A", "route:2B", "route:3A", "route:3B",
                                                      "maze:1", "maze:2", "maze:3"])
        self.assertEqual(PLACES["assessor"].variants, [])

    def test_routes_name_real_variants_and_rooms(self):
        emperor = PLACES["emperor"]
        rooms = {r.k for r in emperor.rooms}
        self.assertEqual(list(emperor.routes), [n for n in emperor.variants if n.startswith("route:")])
        for k, r in emperor.routes.items():
            self.assertLessEqual(set(r["mazes"]), set(emperor.variants), k)
            self.assertLessEqual(set(r["path"]), rooms, k)
            self.assertEqual(len(r["path"]), len(set(r["path"])), k)

    def test_moves_and_squads_name_real_parts(self):
        emperor = PLACES["emperor"]
        parts = {p.k for p in emperor.parts}
        self.assertLessEqual(set(emperor.moves), parts)
        self.assertEqual(set(emperor.machines.squads), {p.k for p in emperor.parts if p.want is None})


class Moving(unittest.TestCase):
    def test_motion_follows_the_axis_of_the_part(self):
        keys = [[0, 0], [1, 1]]
        self.assertEqual(motion.motion(TURN, (Move(Slide(0, 50, keys)),)), {"slide": [0, 50, 0], "keys": keys})
        with self.assertRaises(ValueError):
            motion.motion(TURN, (Move(Slide(0, 50, []), at=(900, 0, 0)),))


class Machines(unittest.TestCase):
    def test_machines_stand_away_from_the_surface(self):
        for drop, up in (("z-57", [0, 0, 1]), ("z+332", [0, 0, -1]), ("x-277", [1, 0, 0]), ("y+590", [0, -1, 0])):
            x, y, z = machines.stand(drop)
            self.assertEqual(z, up)
            self.assertEqual(matrix.det([*x, 0, *y, 0, *z, 0]), 1)  # bez odbicia lustrzanego

    @unittest.skipUnless(SPAWNS.exists(), "emperor-spawns.json is not in the repo")
    def test_emperor_spawns(self):
        rows, emperor = json.loads(SPAWNS.read_text()), PLACES["emperor"]
        self.assertEqual(len({r["id"] for r in rows}), 20)
        for r in rows:
            self.assertIn(r["room"], {room.k for room in emperor.rooms})
            self.assertIn(r["k"], emperor.machines.squads)
            self.assertLessEqual({f"route:{k}" for k in r["routes"]}, set(emperor.routes))

    def test_public_file_has_no_spawner_positions(self):
        hydra = {"k": "hydra", "n": 1, "at": [[1, 2, 3]], "by": {"1": {"n": 2, "at": [[4, 5, 6]]}}}
        loot = {"k": "loot", "n": 1, "at": [[7, 8, 9]]}
        self.assertEqual(place_models.public({"id": "x", "parts": [hydra, loot], "spawns": [{"k": "hydra"}]}),
                         {"id": "x", "parts": [{"k": "hydra", "n": 1, "by": {"1": {"n": 2}}}, loot]})
        self.assertEqual(hydra["by"], {"1": {"n": 2, "at": [[4, 5, 6]]}})  # pełny opis zostaje cały
        self.assertNotIn('"spawns"', files.PUBLIC.read_text())


if __name__ == "__main__":
    unittest.main()
