"""When the eye camera stops looking for a closer place (no Blender here)."""
import sys
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent / "maps/scripts"))
from spot_render.good_view import is_clear  # noqa: E402


class GoodView(unittest.TestCase):
    def test_all_seen(self):
        self.assertTrue(is_clear(seen=1.0, crowded=0.0, walls=0, is_indoors=True))

    def test_hidden_or_crowded(self):
        self.assertFalse(is_clear(seen=0.5, crowded=0.0, walls=0, is_indoors=False))
        self.assertFalse(is_clear(seen=1.0, crowded=0.5, walls=0, is_indoors=False))

    def test_from_the_street_into_a_room(self):
        """The beam over the roof counts as seen: Frozen Trail 886"""
        self.assertFalse(is_clear(seen=0.75, crowded=0.0, walls=1, is_indoors=True))
        self.assertTrue(is_clear(seen=0.75, crowded=0.0, walls=1, is_indoors=False))


if __name__ == "__main__":
    unittest.main()
