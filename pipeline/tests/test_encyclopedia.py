"""Items and containers page (pipeline/maps/scripts/encyclopedia): tags, loot table queries, matching. Without game files."""
import sys
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent / "maps/scripts"))
from encyclopedia import containers, item_tags, loot_tables, matching, queries  # noqa: E402

ELECTRICAL = "Item.Drop.Category.Area.Electrical"
UNCOMMON = "Item.Drop.Type.Salvage.Material.Uncommon"


class ItemTags(unittest.TestCase):
    def test_drop_tags(self):
        self.assertEqual(
            item_tags.parse_drop_tags([UNCOMMON, ELECTRICAL, "Item.Drop.Category.Map.TheDam", "Item.Drop.Rarity.02Uncommon"]),
            {"category": "Salvage", "subcategory": "Electrical", "type": "Material", "rarity": "Uncommon", "maps": ["TheDam"]})

    def test_from_the_id(self):
        for item_id, want in (
            ("DA_Item_Salvage_Battery", ("Salvage", "Electrical", "Material", [])),
            ("DA_Item_Salvage_Mat_ARC_Alloy", ("Salvage", "ARC", "CraftingMaterial", [])),
            ("DA_Item_Salvage_UtilityKey_Spaceport", ("Salvage", "Commercial", "Key", ["Spaceport"])),
            ("DA_Item_Unknown", (None, None, None, [])),
        ):
            with self.subTest(item_id):
                self.assertEqual(tuple(item_tags.infer_from_id(item_id).values()), want)


class Queries(unittest.TestCase):
    def test_text(self):
        self.assertEqual(queries.simplify_query(f" ALL(  ALL( {ELECTRICAL},\n {UNCOMMON} ),\n  NONE( Item.Drop.Tier.High ) )"),
                         "Electrical + Salvage.Material.Uncommon")
        self.assertEqual(queries.simplify_query(""), "unknown")

    def test_terms(self):
        self.assertEqual(queries.parse_query(f"ALL( ANY( {ELECTRICAL} ), NONE( Item.Drop.Tier.High, {UNCOMMON} ) )"),
                         (["Electrical"], ["Tier.High", "Salvage.Material.Uncommon"]))

    def test_none_around_all_excludes_only_the_whole_group(self):
        self.assertEqual(queries.parse_query(f"ALL( {ELECTRICAL}, NONE( ALL( Item.Drop.Tier.High, {UNCOMMON} ) ) )"),
                         (["Electrical"], [["Tier.High", "Salvage.Material.Uncommon"]]))


class Matching(unittest.TestCase):
    item = {"id": "DA_Item_X", "category": "Salvage", "subcategory": "Electrical", "type": "CraftingMaterial", "rarity": "Rare",
            "maps": ["TheDam"], "tags": ["Item.Drop.Tier.High"]}

    def test_terms(self):
        for term in ("DA_Item_X", "Tier.High", "Salvage.Material", "Salvage.Material.Rare", "Electrical", "Rare", "TheDam"):
            self.assertTrue(matching.item_matches_term(self.item, term), term)
        for term in ("DA_Item_Y", "Tier.Low", "Equipment.Material", "Salvage.Trinket", "Salvage.Material.Common", "Common", "Spaceport"):
            self.assertFalse(matching.item_matches_term(self.item, term), term)

    def test_excluded_group(self):
        self.assertTrue(matching.item_matches_query(self.item, ["Electrical"], [["Rare", "Spaceport"]]))
        self.assertFalse(matching.item_matches_query(self.item, ["Electrical"], [["Rare", "TheDam"]]))
        self.assertFalse(matching.item_matches_query(self.item, [], []))

    def test_found_in_without_repeats(self):
        entry = {"ItemQuery": {"ItemQueryType": "E::Exact", "ExactItem": {"ObjectName": "ItemDataAsset'DA_Item_X'"}},
                 "StackSize": {"min": 1, "max": 3}}
        shown, query = loot_tables.entry_of(entry)
        self.assertEqual(shown, {"query": "DA_Item_X", "stackMin": 1, "stackMax": 3, "exactItem": "DA_Item_X"})
        items = [dict(self.item)]
        matching.add_found_in(items, [{"table": "B", **query}, {"table": "A", **query}, {"table": "A", **query}])
        self.assertEqual([d["table"] for d in items[0]["foundIn"]], ["A", "B"])


class Containers(unittest.TestCase):
    def test_family_survives_the_typo_in_the_game(self):
        self.assertEqual(containers.family_of("Socket.LootCOntainer.Medical.Bag"), "Medical")

    def test_static_picture_goes_first(self):
        pictures = ["BP_SocketContainer_Gvt_Server_Dynamic.webp", "BP_SocketContainer_Gvt_Server_01.webp"]
        self.assertEqual(containers.family_picture("Tech", pictures), pictures[1])
        self.assertEqual(containers.family_picture("Tech", pictures[:1]), pictures[0])

    def test_slots(self):
        self.assertEqual(containers.slots_of([{"Weight": 1, "Target": 2}, {"Weight": 3, "Target": 4}]),
                         [{"count": 2, "probability": .25}, {"count": 4, "probability": .75}])


if __name__ == "__main__":
    unittest.main()
