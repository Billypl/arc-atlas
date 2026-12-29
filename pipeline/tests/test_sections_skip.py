"""The list of section pictures left out (pipeline/maps/scripts/sections_skip.txt)."""
import unittest
from pathlib import Path

MAPS = Path(__file__).resolve().parent.parent / "maps"
KNOWN = {"TheDam_02", "MountainCompound", "RivenTides_01", "BuriedCity_01", "TheBlueGate_01", "FrozenTrail_01", "Spaceport_01"}


class SectionsSkip(unittest.TestCase):
    def test_every_line_names_its_map(self):
        """maps use the same ids for different spots: without the map a line would hide pictures of the others"""
        lines = (MAPS / "scripts/sections_skip.txt").read_text(encoding="utf-8").splitlines()
        entries = [line.split("#")[0].strip() for line in lines]
        maps = [entry.partition("/")[0] for entry in entries if entry]
        self.assertTrue(maps)
        self.assertEqual(set(maps) - KNOWN, set())


if __name__ == "__main__":
    unittest.main()
