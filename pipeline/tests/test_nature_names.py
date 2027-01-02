"""Which materials are land the cut may leave whole (pipeline/maps/scripts/spot_render/nature.py). No Blender."""
import sys
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent / "maps/scripts"))
from spot_render.nature import NATURE, NOT_BUILT, ROCK  # noqa: E402

CLIFF = "MI_FZT_Cliff_M_01|M_FZT_Nature_01"
SNOW_DRIFT = "MI_FZT_SnowPile_L_04|M_FZT_SnowPiles_01"
SNOW_ON_A_ROOF = "MI_FZT_SnowPile_01|M_SnowPile_01"


class NatureNames(unittest.TestCase):
    def test_rocks_of_the_older_maps(self):
        self.assertTrue(ROCK.search("MI_Rock_01|M_Nature_01_South"))

    def test_cliffs_and_drifts_of_frozen_trail_are_land(self):
        for name in (CLIFF, SNOW_DRIFT):
            for pattern in (ROCK, NATURE, NOT_BUILT):
                self.assertTrue(pattern.search(name), (name, pattern.pattern))

    def test_snow_on_a_roof_goes_with_the_roof(self):
        for pattern in (ROCK, NATURE, NOT_BUILT):
            self.assertFalse(pattern.search(SNOW_ON_A_ROOF))

    def test_a_tree_trunk_is_no_rock(self):
        self.assertFalse(ROCK.search("MI_Pine_Bark|M_Nature_01_TreeTrunk"))
        self.assertTrue(NATURE.search("MI_Pine_Bark|M_Nature_01_TreeTrunk"))

    def test_a_wall_is_built(self):
        self.assertFalse(NOT_BUILT.search("MI_FZT_VillageHouseWall_Ext_01_A|M_Res_Architecture_Snow_01"))


if __name__ == "__main__":
    unittest.main()
