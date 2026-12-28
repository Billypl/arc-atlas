"""Game files kept apart (pipeline/game_files.py, gamefiles/): links, checksums and the order of the parts."""
import re
import subprocess
import sys
import tempfile
import unittest
from pathlib import Path
from unittest import mock

PIPELINE = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(PIPELINE))
from gamefiles import catalog, store, sums  # noqa: E402


class Repository(unittest.TestCase):
    """An empty repository and an empty store"""

    def setUp(self):
        folder = tempfile.TemporaryDirectory()
        self.addCleanup(folder.cleanup)
        self.repo, self.store = Path(folder.name) / "repo", Path(folder.name) / "files"
        self.repo.mkdir()
        for module in (store, sums):
            patch = mock.patch.object(module, "REPO", self.repo)
            patch.start()
            self.addCleanup(patch.stop)

    def write(self, path: str, text: str) -> None:
        file = self.repo / path
        file.parent.mkdir(parents=True, exist_ok=True)
        file.write_text(text, encoding="utf-8")


class Links(Repository):
    def test_every_place_leads_to_the_store(self):
        self.assertEqual(store.link(self.store), list(catalog.LINKS))
        self.write("assets/models/bastion.bin", "model")
        self.assertEqual((self.store / "assets/models/bastion.bin").read_text(), "model")
        self.assertEqual(store.linked_store(), self.store.resolve())

    def test_a_second_time_changes_nothing(self):
        store.link(self.store)
        self.assertEqual(store.link(self.store), [])

    def test_files_in_the_way_stop_it_before_anything_changes(self):
        self.write("pipeline/maps/cache/items-raw.json", "{}")
        with self.assertRaises(SystemExit) as stopped:
            store.link(self.store)
        self.assertIn("pipeline/maps/cache", str(stopped.exception))
        self.assertFalse((self.repo / "assets/icons").is_symlink())
        self.assertTrue((self.repo / "pipeline/maps/cache/items-raw.json").exists())


class Checksums(Repository):
    PART = catalog.Part("test", "", (catalog.Place("out", r"/BP_[^/]*\.uasset$"), catalog.Place("one.json")))

    def test_only_the_files_the_part_is_for(self):
        self.write("out/a/BP_Door.json", "door")
        self.write("out/a/T_Door.json", "looked at once")
        self.write("one.json", "1")
        self.assertEqual(sums.files_of(self.PART), ["one.json", "out/a/BP_Door.json"])

    def test_the_list_reads_back_and_shows_what_changed(self):
        self.write("out/BP_A.json", "a")
        self.write("out/BP_B.json", "b")
        saved = sums.sums_of(self.PART)
        self.assertEqual(sums.read_text(sums.as_text(saved)), saved)
        self.write("out/BP_B.json", "other")
        self.write("out/BP_C.json", "c")
        (self.repo / "out/BP_A.json").unlink()
        found = sums.difference(saved, sums.sums_of(self.PART))
        self.assertEqual((found.missing, found.changed, found.extra), (["out/BP_A.json"], ["out/BP_B.json"], ["out/BP_C.json"]))


class Catalog(unittest.TestCase):
    def test_a_copied_command_keeps_its_settings(self):
        """PREP=1 in front of cd would be lost, and render_map.sh would start rendering for hours"""
        lines = [step.text for step in catalog.part("render-input").steps if "render_map.sh" in step.text]
        self.assertEqual(len(lines), len(catalog.MAP_IDS))
        for line in lines:
            self.assertIn("&& PREP=1 bash scripts/render_map.sh", line)

    def test_a_part_comes_after_what_it_needs(self):
        before: set[str] = set()
        for part in catalog.PARTS:
            self.assertLessEqual(set(part.needs), before, part.name)
            before.add(part.name)

    def test_git_ignores_every_place(self):
        """Also as a link: a pattern with a slash at the end matches folders only"""
        places = [*catalog.LINKS, "data/local"]
        with tempfile.TemporaryDirectory() as folder:
            subprocess.run(["git", "init", "-q", folder], check=True)
            for file in (".gitignore", "pipeline/datamine/.gitignore", "pipeline/maps/.gitignore"):
                (Path(folder) / file).parent.mkdir(parents=True, exist_ok=True)
                (Path(folder) / file).write_text((PIPELINE.parent / file).read_text())
            for place in places:
                (Path(folder) / place).parent.mkdir(parents=True, exist_ok=True)
                (Path(folder) / place).symlink_to("nowhere")
            done = subprocess.run(["git", "-C", folder, "check-ignore", *places], capture_output=True, text=True, check=False)
        self.assertEqual(done.stdout.split(), places)

    def test_patterns_are_the_documented_ones(self):
        guide = (PIPELINE / "datamine/EXTRACTING.md").read_text(encoding="utf-8")
        documented = set(re.findall(r"-- (?:json|locres|skel|scene) '([^']+)'", guide))
        same_meaning = catalog.MACHINE_MODELS.replace("(?<!_Skeleton)(?<!_PhysicsAsset)", "(?<!_Skeleton|_PhysicsAsset)")
        for pattern in (catalog.WEAPONS, catalog.TRANSLATIONS, catalog.MACHINES, same_meaning, catalog.CELLS, catalog.MAP_SQUARES,
                        catalog.CONTAINERS, catalog.PLACES, catalog.SHAPES, catalog.PROBE):
            self.assertIn(pattern, documented)


if __name__ == "__main__":
    unittest.main()
