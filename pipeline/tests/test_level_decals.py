"""Flat decals of a level (pipeline/maps/scripts): their material in the scene and how the renderer reads it. No game files."""
import sys
import unittest
from pathlib import Path

PIPELINE = Path(__file__).resolve().parent.parent
sys.path[:0] = [str(PIPELINE / "datamine"), str(PIPELINE / "maps/scripts")]
from blender.stencils import Stencil, stencil_of  # noqa: E402
from level.meshes import LevelMeshes, material_tag, spline_tag  # noqa: E402
from maploot.world import World  # noqa: E402
from spot_render.hidden import is_hidden  # noqa: E402

PLANE = "/Game/Decals/SM_DecalMesh_01"
LEAK = "/Game/Decals/MI_Leak"


def component(mesh: str, kind: str = "StaticMeshComponent") -> dict:
    return {"t": kind, "o": "Wall", "p": {"StaticMesh": {"ObjectPath": f"{mesh}.0"}}}


def painted(material: str) -> dict:
    return {"OverrideMaterials": [{"ObjectPath": f"{material}.0"}]}


def level(record: dict, properties: dict) -> LevelMeshes:
    objects = {"Wall": {"t": "StaticMeshActor", "o": "", "p": {}}, "Wall.Mesh": record}
    out = LevelMeshes(World({"objs": objects, "children": {}, "class_paths": {}}, set()), [])
    out.painted = {"Wall.Mesh": properties}
    return out


class Paths(unittest.TestCase):
    def test_a_decal_carries_the_material_of_the_level(self):
        paths = [path for path, _ in level(component(PLANE), painted(LEAK)).instances()]
        self.assertEqual(paths, [f"{PLANE}#0={LEAK}"])

    def test_other_meshes_keep_their_path(self):
        paths = [path for path, _ in level(component("/Game/Props/SM_Crate"), painted(LEAK)).instances()]
        self.assertEqual(paths, ["/Game/Props/SM_Crate"])

    def test_no_material_no_tag(self):
        self.assertEqual(material_tag({}), "")
        self.assertEqual(material_tag({"OverrideMaterials": [None]}), "")
        self.assertEqual(material_tag(painted("/Engine/WorldGrid")), "")

    def test_spline_numbers(self):
        self.assertEqual(spline_tag({"EndPos": {"X": 200.0}}).split("=")[1].split(",")[6], "200")


class Hidden(unittest.TestCase):
    def test_a_decal_with_a_material_is_drawn(self):
        self.assertFalse(is_hidden(f"{PLANE}#0={LEAK}"))
        self.assertTrue(is_hidden(PLANE))

    def test_planes_of_other_shapes(self):
        for name in ("SM_DecalMesh_3_1_01", "SM_DecalMesh_02", "SM_DecalSplinePlane4x2_01"):
            self.assertTrue(is_hidden(f"/Game/{name}") and is_hidden(f"/Game/{name}#sp=1"), name)
            self.assertFalse(is_hidden(f"/Game/{name}#0={LEAK}#sp=1"), name)
        self.assertFalse(is_hidden("/Game/SM_DecalMesh_05"))  # has a material of its own

    def test_volumes_of_fog_and_light(self):
        self.assertTrue(is_hidden("/Game/Lighting/SM_LightGeo_Cube_01"))
        self.assertFalse(is_hidden("/Game/Lighting/SM_LightGeo_ShadowCube_01"))  # casts a shadow


class Stencils(unittest.TestCase):
    def test_a_mural_has_a_colour_per_channel(self):
        vectors = {"Color Red": [1, 0, 0, 1], "Color Blue": [0, 0, 1, 1], "Bleaching Color": [9, 9, 9, 1]}
        self.assertEqual(stencil_of({"Mask": "T_Mural_01_X"}, vectors, {}),
                         Stencil("T_Mural_01_X", ((1, 0, 0), None, (0, 0, 1)), None))

    def test_the_fourth_colour_only_when_switched_on(self):
        vectors, textures = {"Color Red": [1, 0, 0, 1], "Color Alpha": [0, 1, 1, 1]}, {"Mask": "T"}
        self.assertIsNone(stencil_of(textures, vectors, {}).fourth)
        self.assertEqual(stencil_of(textures, vectors, {"UseAlpha": True}).fourth, (0, 1, 1))

    def test_signs_name_the_colours_by_channel(self):
        self.assertEqual(stencil_of({"X": "T_Sign_Exit_01_X"}, {"R": [0, .3, .1, 1], "G": [1, 1, 1, 1]}, {}).colors,
                         ((0, .3, .1), (1, 1, 1), None))

    def test_the_alpha_of_a_sign_is_its_shape(self):
        self.assertTrue(stencil_of({"X": "T_Sign"}, {"R": [1, 0, 0, 1]}, {}).cut_out)
        self.assertFalse(stencil_of({"Mask": "T_Mural"}, {"Color Red": [1, 0, 0, 1]}, {}).cut_out)

    def test_a_picture_in_the_mask_slot_is_no_stencil(self):
        self.assertIsNone(stencil_of({"X": "T_Decal_Cmr_NewsPaper_01_CR"}, {"R": [1, 1, 1, 1]}, {}))

    def test_one_colour_is_no_stencil(self):
        self.assertIsNone(stencil_of({"Mask": "Text_Atlas_Decal"}, {"BC Color": [1, 1, 1, 1]}, {}))


if __name__ == "__main__":
    unittest.main()
