"""Floor numbers of neighbours in one building (pipeline/maps/scripts/floors.py)."""
import sys
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent / "maps/scripts"))
from floors import adopted, contradicted, renumbered, share_ground, undercut  # noqa: E402


def points(x: float, z: float) -> list[dict]:
    return [{"p": [x, 0, z]}]


def group(z1: float, levels: list, ground: bool) -> dict:
    return {"n": 1, "out": 0, "cov": 0, "gr": ground, "of": 1, "z1": z1, "levels": levels}


class SharedGround(unittest.TestCase):
    # three floors at 0, 4 and 8 m, the roof at 12; counted from the lowest, which is a cellar
    unsure = group(0, [[0, 1, 0], [4, 2, 1], [8, 3, 0], [12, "roof", 0]], ground=False)

    def test_counts_from_the_known_ground(self):
        found = renumbered(self.unsure, group(420, [[0, 1, 1]], ground=True))
        self.assertEqual(found["levels"], [[-4.0, "B1", 0], [0.0, 1, 1], [4.0, 2, 0], [8.0, "roof", 0]])
        self.assertEqual((found["of"], found["z1"], found["gr"]), (2, 400, True))

    def test_no_floor_at_the_known_ground(self):
        self.assertIsNone(renumbered(self.unsure, group(200, [[0, 1, 1]], ground=True)))

    def test_taken_from_a_neighbour_and_passed_on(self):
        known = group(400, [[0, 1, 1]], ground=True)
        measured = [(points(4000, 400), self.unsure), (points(2000, 400), self.unsure), (points(0, 400), known)]
        share_ground(measured)
        self.assertEqual([g["levels"][1][1] for _, g in measured[:2]], [1, 1])

    def test_floors_the_spot_does_not_see(self):
        known = group(0, [[0, 1, 0], [4, 2, 1], [8, 3, 0], [12, "roof", 0]], ground=True)
        upstairs = group(790, [[0, 1, 2]], ground=False)
        self.assertEqual(adopted(upstairs, known)["levels"], [[0, 1, 0], [4, 2, 0], [8, 3, 2], [12, "roof", 0]])
        self.assertIsNone(adopted(group(600, [[0, 1, 2]], ground=False), known))

    def test_a_spot_under_the_open_sky_is_on_no_floor(self):
        known = group(0, [[0, 1, 1]], ground=True)
        self.assertIsNone(adopted(group(0, [[0, "roof", 1]], ground=False), known))

    def test_the_outlier_among_neighbours_loses_its_label(self):
        second = [group(0, [[0, 1, 0], [4, 2, 1]], ground=True) for _ in range(3)]
        outlier = group(400, [[0, 1, 1]], ground=True)
        measured = [(points(500 * k, 400), g) for k, g in enumerate([outlier, *second])]
        self.assertEqual(contradicted(measured), [outlier])
        self.assertEqual(contradicted(measured[1:]), [])

    def test_no_lowest_floor_above_another_one(self):
        upper, lower = group(800, [[0, 1, 1]], ground=False), group(400, [[0, 1, 1]], ground=False)
        self.assertEqual(undercut([(points(0, 800), upper), (points(500, 400), lower)]), [upper])
        self.assertEqual(undercut([(points(0, 800), upper), (points(3000, 400), lower)]), [])
        self.assertEqual(undercut([(points(0, 800), dict(upper, gr=True)), (points(500, 400), lower)]), [])

    def test_not_from_another_building(self):
        known = group(400, [[0, 1, 1]], ground=True)
        measured = [(points(9000, 400), self.unsure), (points(0, 400), known)]
        share_ground(measured)
        self.assertIs(measured[0][1], self.unsure)


if __name__ == "__main__":
    unittest.main()
