"""Which game model stands for an object in the tooltip pictures (pipeline/maps/scripts/thumb_list.py)."""
import sys
import unittest
from pathlib import Path
from unittest import mock

sys.path.insert(0, str(Path(__file__).resolve().parent.parent / "maps/scripts"))
with mock.patch.object(sys, "argv", ["thumb_list.py"]):
    import thumb_list  # noqa: E402

from maploot import assets  # noqa: E402


def ref(path: str) -> dict:
    return {"ObjectPath": f"/Game/{path}.0"}


class ModelPath(unittest.TestCase):
    def test_a_static_mesh(self):
        self.assertEqual(thumb_list.model_path({"StaticMesh": ref("SM_Box")}), "/Game/SM_Box")

    def test_a_mesh_with_a_skeleton(self):
        self.assertEqual(thumb_list.model_path({"SkeletalMesh": ref("SK_Beacon")}), "/Game/SK_Beacon")

    def test_materials_of_the_blueprint_follow_the_path(self):
        properties = {"StaticMesh": ref("SM_Box"), "OverrideMaterials": [None, ref("MI_Red")]}
        self.assertEqual(thumb_list.model_path(properties), "/Game/SM_Box#1=/Game/MI_Red")

    def test_nothing_to_show(self):
        self.assertIsNone(thumb_list.model_path({}))


class ParentBlueprints(unittest.TestCase):
    child = [{"Type": "BlueprintGeneratedClass", "Super": ref("BP_Base")}]
    base = [{"Type": "BlueprintGeneratedClass", "SuperStruct": {"ObjectPath": "/Script/Code"}}]

    def chain(self, **options) -> list:
        dumps = {"/Game/BP_Child.0": self.child, "/Game/BP_Base.0": self.base}
        with mock.patch.object(assets, "asset_file", lambda path: path), mock.patch.object(assets, "load_asset", dumps.get):
            return assets.class_chain("/Game/BP_Child.0", set(), **options)

    def test_followed_for_the_pictures(self):
        self.assertEqual(self.chain(blueprints=True), [self.child, self.base])

    def test_not_for_the_names_in_the_loot_data(self):
        self.assertEqual(self.chain(), [self.child])


if __name__ == "__main__":
    unittest.main()
