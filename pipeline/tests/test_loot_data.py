"""The loot map's data files (pipeline/maps/scripts/loot_data): levels, items in containers, slimmed maps. Without game files."""
import base64
import contextlib
import io
import sys
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent / "maps/scripts"))
from loot_data import items, levels, maps  # noqa: E402

WIDGET = {"pos": [0, 0], "size": [800, 800]}
LAYERS = [{"id": "map", "texture": "T_A", "rect": [0, 0, 1, 1]}, {"id": "underground", "texture": "T_A_underground", "rect": [0, 0, 1, 1]}]


def mask(rows: list[str]) -> dict:
    """An 8 px wide mask; "#" is a drawn cell"""
    bits = bytes(int(row.replace("#", "1").replace(".", "0"), 2) for row in rows)
    return {"w": 8, "h": len(rows), "bits": base64.b64encode(bits).decode()}


def quietly(call, *args):
    with contextlib.redirect_stderr(io.StringIO()), contextlib.redirect_stdout(io.StringIO()):
        return call(*args)


class Levels(unittest.TestCase):
    left_half, everywhere = ["####...."] * 8, ["########"] * 8

    def test_plan_under_the_spot(self):
        masks = levels.PlanMasks({"T_A": mask(self.left_half)})
        self.assertTrue(masks.has_plan(WIDGET, LAYERS[0], [100, 400, 0]))
        self.assertFalse(masks.has_plan(WIDGET, LAYERS[0], [700, 400, 0]))
        self.assertFalse(masks.has_plan(WIDGET, LAYERS[0], [900, 400, 0]))  # outside the image

    def test_depth_decides_where_both_plans_are_drawn(self):
        masks = levels.PlanMasks({"T_A": mask(self.everywhere), "T_A_underground": mask(self.left_half)})
        surface = [[700, y, 0] for y in range(100, 800, 100)]  # no underground plan there
        got = levels.guess_levels(masks, WIDGET, LAYERS, [*surface, [100, 400, -900], [100, 400, -100]])
        self.assertEqual(got, [0] * len(surface) + [1, 0])

    def test_between_the_two_depths_the_neighbour_of_closest_height_decides(self):
        self.assertEqual(levels.by_neighbours([[0, 0, 0], [0, 0, -900], [0, 0, -400], [0, 0, -500]], [0, 1, None, None]), [0, 1, 0, 1])

    def test_without_masks_everything_is_on_the_first_level(self):
        self.assertEqual(quietly(levels.guess_levels, levels.PlanMasks({}), WIDGET, LAYERS, [[0, 0, 0]] * 2), [0, 0])

    def test_fix_for_a_spot_the_guess_gets_wrong(self):
        self.assertEqual(levels.fixed_level("MountainCompound", [-2061, -10239, 4151]), "underground")
        self.assertIsNone(levels.fixed_level("MountainCompound", [0, 0, 0]))
        self.assertIsNone(levels.fixed_level("TheDam_02", [-2061, -10239, 4151]))


class Items(unittest.TestCase):
    def test_items_for_a_container_tag(self):
        place = [[{"socket": "Socket.LootContainer.Tech", "exclude": ["Socket.LootContainer.Tech.Server"]}],
                 [{"socket": "socket.lootcontainer", "exclude": []}], []]
        self.assertEqual(items.items_for_tag("Socket.LootContainer.Tech.Desk", place), [0, 1])
        self.assertEqual(items.items_for_tag("Socket.LootContainer.Tech.Server.A", place), [1])
        self.assertEqual(items.items_for_tag("Socket.LootContainer.Technical", place), [1])  # not a child of Tech

    def test_name_falls_back_to_the_text_in_the_asset(self):
        name = {"table": "/Game/I18n/Items.Items", "key": "Rope_Name", "source": "Rope"}
        self.assertEqual(items.names_of(name, {"items": {"rope_name": {"en": "Rope", "pl": "Lina"}}}), {"en": "Rope", "pl": "Lina"})
        self.assertEqual(items.names_of(name, {}), {"en": "Rope", "pl": "Rope"})
        self.assertIsNone(items.names_of({**name, "source": ""}, {}))

    def test_slug_is_the_address_on_the_site(self):
        self.assertEqual(items.slug("Anvil Mk. II (Épée)"), "anvil-mk-ii-e-pe-e")  # the same example: site/src/game/names.test.ts

    def test_spots_for_the_atlas(self):
        entries = [{"ids": ["DA_Item_Rope", "B"], "atlas": "rope"}, {"ids": ["DA_Item_X"]}]
        self.assertEqual(items.spots_for_atlas(entries, [{"A": 1, "B": 5}, {"A": 2}]), {"rope": {"i": "Rope", "n": {"B": 5, "A": 1}}})


class Maps(unittest.TestCase):
    materials = {"m": {"map": "T_A", "mapRect": [0, 0, 1, 1], "underground": "T_B", "undergroundRect": [0, 0, .5, .5]}}

    def test_the_texture_of_the_game_map_goes_first(self):
        self.assertEqual([x["id"] for x in maps.layers_for({"texture": "/Game/T_A.T_A"}, self.materials)], ["map", "underground"])
        self.assertEqual([x["id"] for x in maps.layers_for({"texture": "/Game/T_B.T_B"}, self.materials)], ["underground", "map"])
        self.assertEqual(maps.layers_for({"texture": "T_C"}, self.materials), [{"id": "map", "texture": "T_C", "rect": [0, 0, 1, 1]}])

    def test_round_variant_is_the_fourth_number_of_a_point(self):
        group = {"id": "g", "kind": "socket", "name": {}, "tag": "Socket.A", "points": [[1.4, 2.6, 3], [4, 5, 6]], "point_layers": {"1": "Night"}}
        out = maps.slim_group(group, [[{"socket": "Socket.A", "exclude": []}]])
        self.assertEqual((out["points"], out["can"]), ([[1, 3, 3], [4, 5, 6, "Night"]], [0]))
        self.assertEqual(maps.round_variants([out], [{"activities": [{"rounds": ["Cold"]}]}]), ["Cold", "Night"])


if __name__ == "__main__":
    unittest.main()
