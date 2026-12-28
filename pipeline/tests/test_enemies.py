"""Zapytania o tagi i opis części z pipeline/datamine/enemy oraz spójność enemies.json (bez eksportu gry)."""
import json
import sys
import tempfile
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent.parent
sys.path.insert(0, str(ROOT / "pipeline" / "datamine"))
sys.path.insert(0, str(ROOT / "pipeline" / "wiki"))
import enemies  # noqa: E402
from enemy import tags  # noqa: E402
from arcwiki import loot  # noqa: E402

P = tags.P


def query(names, stream):
    return {"TagDictionary": [{"TagName": P + n} for n in names], "QueryTokenStream": stream}


class TagQuery(unittest.TestCase):
    def test_all_with_parent_tag(self):
        q = query(["ID.Armor"], [0, 1, 2, 1, 0])
        self.assertTrue(tags.match(q, [P + "ID.Armor.Heavy"]))
        self.assertFalse(tags.match(q, [P + "ID.Armory"]))

    def test_nested_none(self):
        # ALL( ALL(Armor.Heavy), NONE(SubParts.01) ): reguła pancerza Bastiona
        q = query(["ID.Armor.Heavy", "HealthGroup.SubParts.01"], [0, 1, 5, 2, 2, 1, 0, 3, 1, 1])
        self.assertTrue(tags.match(q, [P + "ID.Armor.Heavy"]))
        self.assertFalse(tags.match(q, [P + "ID.Armor.Heavy", P + "HealthGroup.SubParts.01"]))

    def test_empty(self):
        self.assertFalse(tags.match({"TagDictionary": [], "QueryTokenStream": []}, [P + "ID.Frame"]))

    def test_ambiguous_hp(self):
        rules = [{"IdentifierQuery": query(["ID.Leg"], [0, 1, 2, 1, 0]), "Health": h} for h in (10.0, 20.0)]
        with self.assertRaises(ValueError):
            tags.rule_hp(rules, [P + "ID.Leg"])


class Models(unittest.TestCase):
    def test_only_enemies_that_are_gone_are_removed(self):
        with tempfile.TemporaryDirectory() as folder:
            models = Path(folder)
            for name in ("gone", "place-frigate"):
                (models / f"{name}.bin").write_bytes(b"old")
            enemies.save_models({"hydra": b"new"}, models)
            self.assertEqual({f.name for f in models.iterdir()}, {"hydra.bin", "place-frigate.bin"})


class Loot(unittest.TestCase):
    def test_both_notations(self):
        text = """== Loot ==
The [[Wasp Driver]] is unique. <!-- Order -->
{{ItemGrid
| name1 = ARC Powercell | image1 = ARC Powercell.png | category-icon1 = [[File:Icon Material.png]] | rarity1 = Common
| name2 = Wasp Driver | image2 = Wasp Driver.png
}}
Turret Debris
{{ItemGrid |Light Ammo |ARC Powercell}}
== Locations ==
{{ItemGrid | Other }}
"""
        self.assertEqual(loot.parse_arc_loot(text), ["ARC Powercell", "Wasp Driver", "Light Ammo"])
        self.assertEqual(loot.parse_arc_loot("== Loot ==\n{{ItemGrid | ARC Alloy }}"), ["ARC Alloy"])
        self.assertEqual(loot.parse_arc_loot("no loot"), [])


class PlaceLoot(unittest.TestCase):
    items = {n: {} for n in ("ARC Alloy", "Equalizer Blueprint", "Frigate Inductor", "Damaged Wasp Driver", "Wasp Driver", "ARC Coolant")}

    def test_grid_with_nested_card(self):
        text = "== Loot pool ==\n{{ItemGrid\n| ARC Alloy <!-- ? -->\n| {{ItemCard\n  | name    = Equalizer\n  | disp    = Equalizer Blueprint\n  }}\n}}\n== Schedule ==\n| ARC Coolant\n"
        self.assertCountEqual(loot.parse_place_loot(text, self.items), ["ARC Alloy", "Equalizer Blueprint"])

    def test_table_without_section(self):
        text = "Intro\n{| class=\"wikitable\"\n|+ Loot pool\n|-\n| {{ILink|Damaged Wasp Driver||50}}\n| 1-x\n<!--| {{ILink|ARC Coolant||50}}-->\n|}\n"
        self.assertEqual(loot.parse_place_loot(text, self.items), ["Damaged Wasp Driver"])

    def test_prose(self):
        text = "== Loot ==\n=== Containers ===\nA small chance for Frigate Inductors and a Damaged Wasp Driver.\n"
        self.assertEqual(loot.parse_place_loot(text, self.items), ["Damaged Wasp Driver", "Frigate Inductor"])

    def test_sources(self):
        items = {"A": {"src": [["Scavenging", [["ARC", [["Fallen Emporer", []]]]]]]},
                 "B": {"src": [["Scavenging", [["Found inside the [[Harvester]]", []]]]]},
                 "C": {"src": [["Harvesting", [["Near [[Harvester]]", []]]]]},
                 "D": {"src": [["Scavenging", [["[[Harvester Payload]]", []]]]]}, "E": {}}
        self.assertEqual(loot.place_sources(items, {"Harvester"}), ["B"])
        self.assertEqual(loot.place_sources(items, {"Fallen Emperor", "Fallen Emporer"}), ["A"])


class Data(unittest.TestCase):
    def setUp(self):
        self.enemies = {e["id"]: e for e in json.loads((ROOT / "data/enemies.json").read_text(encoding="utf-8"))["enemies"]}

    def test_bastion(self):
        b = self.enemies["bastion"]
        self.assertEqual(b["hp"], 2050)
        weak = {p["k"]: (p["hp"], p["n"]) for p in b["parts"] if p["cls"] == "WeakPoint"}
        self.assertEqual(weak, {"Weakpoint": (450, 1), "Joint": (180, 6)})

    def test_model_groups(self):
        for e in self.enemies.values():
            with self.subTest(e["id"]):
                end = 0
                for part, start, count in e["model"]["groups"]:
                    self.assertLess(part, len(e["parts"]))
                    self.assertEqual(start, end)
                    end = start + count
                self.assertEqual(end, e["model"]["i"])
                self.assertIn("hp", e)


if __name__ == "__main__":
    unittest.main()
