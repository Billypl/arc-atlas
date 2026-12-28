"""Łup na mapach (pipeline/datamine/maploot): losowanie aktywności, nazwy grup, przekształcenia. Bez plików gry."""
import sys
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent / "datamine"))
from maploot import activities, groups, names, scan, transforms  # noqa: E402


def ref(key):
    return {"ObjectName": f"X'Map:PersistentLevel.{key}'"}


def node(owner="ActivityArea_Dam", **props):
    return {"t": "ActivityNode", "o": owner, "p": props}


class Activities(unittest.TestCase):
    def test_share_of_a_branch(self):
        tree = activities.ActivityTree({
            "root": node(Title="Root", Subnodes=[ref("a"), ref("b"), ref("c")], SubnodesMin=1, SubnodesMax=1),
            "a": node(Title="Caches"), "b": node(), "c": node()})
        choices, chance = tree.choices("a")
        self.assertAlmostEqual(chance, 1 / 3)
        self.assertEqual([(c["branch_title"], c["of"], c["weighted"]) for c in choices], [("Caches", 3, False)])

    def test_weighted_branch(self):
        tree = activities.ActivityTree({
            "root": node(Subnodes=[ref("a"), ref("b")], SubnodesMax=1, SubnodesMin=1, bUseWeightingForChildNodeSelection=True),
            "a": node(Weight=3.0), "b": node(Weight=1.0)})
        self.assertAlmostEqual(tree.choices("a")[1], .75)

    def test_all_branches_taken_is_no_choice(self):
        tree = activities.ActivityTree({"root": node(Subnodes=[ref("a")], SubnodesMin=1, SubnodesMax=1), "a": node()})
        self.assertEqual(tree.choices("a"), ([], 1.0))

    def test_path_skips_the_area_and_the_root(self):
        tree = activities.ActivityTree({
            "root": node(Title="TheDam", Subnodes=[ref("a")], ContentTags=["RoundConfiguration.Night"]),
            "a": node(Title="Caches", Subnodes=[ref("b")]), "b": node(Title="None")})
        self.assertEqual(tree.path("b"), ("Caches", ["Night"]))


class Names(unittest.TestCase):
    def test_furniture_is_named_after_its_socket(self):
        tag = "Socket.LootContainer.Tech.Server"
        self.assertEqual(names.group_name("BP_SocketContainer_Tech_C", None, tag, {}), {"en": "Server"})
        title = {"TableId": "/Game/ST_X.ST_X", "Key": "K", "SourceString": "Harvestable"}
        words = {"ST_X": {"K": {"en": "Harvestable", "pl": "Do zebrania"}}}
        self.assertEqual(names.group_name("BP_Plant_C", title, "Socket.LootContainer.Nature.Plant", words),
                         {"en": "Plant", "pl": "Do zebrania: Plant"})

    def test_class_name_without_a_title(self):
        self.assertEqual(names.group_name("BP_SalvageContainer_Raider_Cache_C", None, None, {}), {"en": "Raider Cache"})


class Points(unittest.TestCase):
    def test_outside_the_map_square_is_only_counted(self):
        found = groups.Groups({"pos": [0, 0], "size": [100, 100]}, {}, set())
        g = found.get("BP_Cache", "spawn", None)
        found.add_point(g, [50, 50, 0], "Night", "")
        found.add_point(g, [500, 50, 0], "Night", "")
        self.assertEqual((g["points"], g["offmap"], dict(g["layers"])), ([[50, 50, 0]], 1, {"Night": 1}))

    def test_rounded_point(self):
        turn = transforms.affine(transforms.rot_rotator({"Yaw": 90}), [2, 2, 2], [10, 0, 0])
        self.assertEqual(transforms.rounded_point(turn, [5, 0, 1]), [10, 10, 2])


class Scan(unittest.TestCase):
    def test_same_name_in_two_cells(self):
        text = '{"Name": "Wall_0", "Outer": "PersistentLevel.Wall_0.Mesh"} PersistentLevel.Wall_01.Mesh'
        self.assertEqual(scan.rename_actors(text, {"Wall_0"}, "C1"),
                         '{"Name": "Wall_0@C1", "Outer": "PersistentLevel.Wall_0@C1.Mesh"} PersistentLevel.Wall_01.Mesh')


if __name__ == "__main__":
    unittest.main()
