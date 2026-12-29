"""Textures that share their name with another one of the game (pipeline/exporter/Textures/TextureNames.cs)."""
import json
import re
import unittest
from pathlib import Path

ASSETS = Path(__file__).resolve().parents[2] / "assets/loot/assets3d"
WITH_HASH = re.compile(r"[0-9a-f]{8}-(.+)")


def named_by(description: dict) -> set[str]:
    """The textures of a mesh description or of its material parameters."""
    names = [name for key in ("materials", "normals", "lidar") for name in description.get(key) or []]
    for section in description.get("sections") or []:
        names += ((section or {}).get("textures") or {}).values()
    return {name for name in names if name}


@unittest.skipUnless(ASSETS.exists(), "the game files are not in the repo")
class TextureNames(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.files = {file.stem for file in (ASSETS / "t").glob("*.webp")}
        cls.named = set()
        for file in (ASSETS / "m").glob("*.json"):
            cls.named |= named_by(json.loads(file.read_text(encoding="utf-8")))

    def test_shared_names_have_a_hash(self):
        """by the bare name an object could get the texture of another one"""
        shared = {found[1] for name in self.files if (found := WITH_HASH.fullmatch(name))}
        self.assertTrue(shared)
        self.assertEqual(shared & (self.files | self.named), set())

    def test_every_named_texture_is_there(self):
        self.assertEqual(self.named - self.files, set())


if __name__ == "__main__":
    unittest.main()
