"""Finishing a material: haze, the output node, and the list of outputs the top view's cut-away goes into."""
from dataclasses import dataclass

import bpy

from blender.nodes import Nodes, Socket, material_nodes

from .sky import fog


@dataclass
class Output:
    material: bpy.types.Material
    node: bpy.types.Node

    @property
    def tree(self) -> bpy.types.NodeTree:
        return self.material.node_tree


outputs: list[Output] = []


def new_material(name: str) -> tuple[bpy.types.Material, Nodes]:
    material = bpy.data.materials.new(name)
    return material, material_nodes(material)


def finish(material: bpy.types.Material, nt: Nodes, surface: Socket) -> None:
    """The cut-away is switched on only for indoor spots, so it applies to every material (trees and terrain over an
    interior would hide it as well); it goes in before the top shot (cutaway.py)."""
    node = nt.add("ShaderNodeOutputMaterial", {"Surface": fog(nt, surface)}, target="ALL")
    outputs.append(Output(material, node))


def forget_dropped() -> None:
    """Keeps only the materials that stay for the next spot."""
    outputs[:] = [out for out in outputs if out.material.use_fake_user]
