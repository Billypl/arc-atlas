"""Which old pictures have to be rendered again (pipeline/maps/scripts/find_spoiled.py)."""
import sys
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent / "maps/scripts"))
from find_spoiled import GREY_FIXED, LAND_FIXED, TEXTURES_FIXED, reasons  # noqa: E402

CLEAN = {"textures": 0.0, "grey": 0.0, "land": False}
ALL = {"textures": 0.2, "grey": 0.2, "land": True}


class Reasons(unittest.TestCase):
    def test_only_fixes_that_came_after_the_picture_count(self):
        times = (LAND_FIXED - 1, GREY_FIXED - 1, TEXTURES_FIXED - 1, TEXTURES_FIXED + 1)
        found = [reasons("ActorSpawner_1", "eye", ALL, made) for made in times]
        self.assertEqual(found, [["textures", "grey", "land"], ["textures", "grey"], ["textures"], []])

    def test_a_few_cells_do_not_count(self):
        self.assertEqual(reasons("ActorSpawner_1", "eye", {**CLEAN, "textures": 0.004, "grey": 0.004}, 0), [])

    def test_land_from_above_is_wrong_around_wrecks_only(self):
        self.assertEqual(reasons("ActorSpawner_1", "top", {**CLEAN, "land": True}, 0), [])
        self.assertEqual(reasons("BP_HuskPile_3", "top", CLEAN, 0), ["land"])


if __name__ == "__main__":
    unittest.main()
