"""Which old pictures have to be rendered again (pipeline/maps/scripts/find_spoiled.py)."""
import sys
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent / "maps/scripts"))
from find_spoiled import GREY_FIXED, LAND_FIXED, PLATES_FIXED, TEXTURES_FIXED, reasons  # noqa: E402
from spot_render.old_plates import old_plate  # noqa: E402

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

    def test_plates_left_out_later_count_for_newer_pictures_too(self):
        found = {**CLEAN, "plates": 0.3}
        self.assertEqual(reasons("ActorSpawner_1", "eye", found, PLATES_FIXED - 1), ["plates"])
        self.assertEqual(reasons("ActorSpawner_1", "eye", found, PLATES_FIXED + 1), [])


class OldPlates(unittest.TestCase):
    def test_quest_volumes_and_decals_of_the_first_fix(self):
        for name in ("1M_Cube", "1M_Cube.003", "SM_DecalMesh_01", "SM_DecalMesh_01_B.001"):
            self.assertEqual(old_plate(name), "grey", name)

    def test_what_was_left_out_later(self):
        for name in ("SM_LightGeo_Cube_01", "SM_LightGeo_Plane_01.002", "SM_DecalMesh_02_A", "SM_DecalSplinePlane4x2_01"):
            self.assertEqual(old_plate(name), "plates", name)

    def test_other_meshes_are_no_plates(self):
        for name in ("SM_WallTrimDecal_01_x600_A", "SM_LightGeo_ShadowCube_01", "SM_Tarmac_02_Plane_A_VP_01"):
            self.assertIsNone(old_plate(name), name)


if __name__ == "__main__":
    unittest.main()
