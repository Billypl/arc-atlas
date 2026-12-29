"""What site/build_site.py puts in the homelab repository: the pages, never the files that come from the game."""
import sys
import tempfile
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[2] / "site"))
import build_site  # noqa: E402

PAGES = ["assets/loot-1.js", "index.html", "loot/index.html", "loot/items.html"]
GAME_FILES = ["data.json", "icons/64/a.webp", "models/bastion.bin", "loot/data/index.json", "loot/maps/T.webp",
              "loot/icons/a.webp", "loot/thumbs/a.webp"]


class CopiedPages(unittest.TestCase):
    def test_game_files_stay_out(self):
        with tempfile.TemporaryDirectory() as folder:
            dist, web = Path(folder) / "dist", Path(folder) / "web"
            for name in PAGES + GAME_FILES:
                (dist / name).parent.mkdir(parents=True, exist_ok=True)
                (dist / name).write_text("x")
            (web / "assets").mkdir(parents=True)
            (web / "assets/old.js").write_text("x")
            build_site.copy_pages(dist, web)
            self.assertEqual(sorted(p.relative_to(web).as_posix() for p in web.rglob("*") if p.is_file()), PAGES)


if __name__ == "__main__":
    unittest.main()
