"""Zapytania o tagi i opis części z tools/datamine/enemies.py oraz spójność enemies.json (bez eksportu gry)."""
import json
import sys
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT / "tools" / "datamine"))
sys.path.insert(0, str(ROOT))
import enemies as x  # noqa: E402
import fetch_data as f  # noqa: E402

P = x.P


def query(names, stream):
    return {"TagDictionary": [{"TagName": P + n} for n in names], "QueryTokenStream": stream}


class TagQuery(unittest.TestCase):
    def test_all_with_parent_tag(self):
        q = query(["ID.Armor"], [0, 1, 2, 1, 0])
        self.assertTrue(x.match(q, [P + "ID.Armor.Heavy"]))
        self.assertFalse(x.match(q, [P + "ID.Armory"]))

    def test_nested_none(self):
        # ALL( ALL(Armor.Heavy), NONE(SubParts.01) ): reguła pancerza Bastiona
        q = query(["ID.Armor.Heavy", "HealthGroup.SubParts.01"], [0, 1, 5, 2, 2, 1, 0, 3, 1, 1])
        self.assertTrue(x.match(q, [P + "ID.Armor.Heavy"]))
        self.assertFalse(x.match(q, [P + "ID.Armor.Heavy", P + "HealthGroup.SubParts.01"]))

    def test_empty(self):
        self.assertFalse(x.match({"TagDictionary": [], "QueryTokenStream": []}, [P + "ID.Frame"]))

    def test_ambiguous_hp(self):
        rules = [{"IdentifierQuery": query(["ID.Leg"], [0, 1, 2, 1, 0]), "Health": h} for h in (10.0, 20.0)]
        with self.assertRaises(ValueError):
            x.rule_hp(rules, [P + "ID.Leg"])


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
        self.assertEqual(f.parse_arc_loot(text), ["ARC Powercell", "Wasp Driver", "Light Ammo"])
        self.assertEqual(f.parse_arc_loot("== Loot ==\n{{ItemGrid | ARC Alloy }}"), ["ARC Alloy"])
        self.assertEqual(f.parse_arc_loot("no loot"), [])


class Data(unittest.TestCase):
    def setUp(self):
        self.enemies = {e["id"]: e for e in json.loads((ROOT / "enemies.json").read_text(encoding="utf-8"))["enemies"]}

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
