"""Building node trees: a node with its inputs in one call, maths on sockets, and the common shader pieces."""
import bpy

Socket = bpy.types.NodeSocket


def srgb(rgb: list[int]) -> list[float]:
    """0-255 sRGB → linear"""
    return [(v / 255) / 12.92 if v / 255 <= 0.04045 else ((v / 255 + 0.055) / 1.055) ** 2.4 for v in rgb]


class Nodes:
    def __init__(self, tree: bpy.types.NodeTree):
        self.tree, self.x = tree, 0

    def add(self, kind: str, inputs: dict[int | str, object] | None = None, **settings) -> bpy.types.Node:
        """A node of the type `kind`; `inputs` are values or other nodes' outputs, by index or name."""
        node = self.tree.nodes.new(kind)
        node.location = (self.x, 0)
        self.x += 200
        for name, value in settings.items():
            setattr(node, name, value)
        for key, value in (inputs or {}).items():
            self.put(value, node.inputs[key])
        return node

    def put(self, value, target: Socket) -> None:
        """A value, or the output of another node, into an input. A colour can come without its alpha."""
        if isinstance(value, Socket):
            self.tree.links.new(value, target)
        elif target.type == "RGBA" and len(value) == 3:
            target.default_value = (*value, 1)
        else:
            target.default_value = value

    # maths
    def math(self, operation: str, *values) -> Socket:
        return self.add("ShaderNodeMath", dict(enumerate(values)), operation=operation).outputs[0]

    def vector(self, operation: str, *values) -> Socket:
        return self.add("ShaderNodeVectorMath", dict(enumerate(values)), operation=operation).outputs[0]

    def scale(self, vector, factor) -> Socket:
        return self.add("ShaderNodeVectorMath", {0: vector, "Scale": factor}, operation="SCALE").outputs[0]

    def channel(self, color: Socket, index: int) -> Socket:
        """0 red, 1 green, 2 blue"""
        return self.add("ShaderNodeSeparateColor", {0: color}).outputs[index]

    # colours and textures
    def mix_color(self, factor, first, second, blend: str = "MIX") -> Socket:
        return self.add("ShaderNodeMix", {0: factor, 6: first, 7: second}, data_type="RGBA", blend_type=blend).outputs[2]

    def uv(self) -> Socket:
        return self.add("ShaderNodeUVMap").outputs[0]

    def flip_v(self, uv: Socket) -> Socket:
        """UE's v points down, Blender's up"""
        return self.vector("MULTIPLY_ADD", uv, (1, -1, 1), (0, 1, 0))

    def image_uv(self) -> Socket:
        return self.flip_v(self.uv())

    def texture(self, image: bpy.types.Image, uv: Socket, interpolation: str = "Linear", extension: str = "REPEAT") -> bpy.types.Node:
        return self.add("ShaderNodeTexImage", {0: uv}, image=image, interpolation=interpolation, extension=extension)

    # shaders
    def principled(self, **inputs) -> bpy.types.Node:
        """Principled BSDF; inputs by name with "_" for spaces: Base_Color, Specular_IOR_Level"""
        return self.add("ShaderNodeBsdfPrincipled", {name.replace("_", " "): value for name, value in inputs.items()})

    def transparent(self) -> Socket:
        return self.add("ShaderNodeBsdfTransparent").outputs[0]

    def mix_shader(self, factor, first: Socket, second: Socket) -> Socket:
        return self.add("ShaderNodeMixShader", {0: factor, 1: first, 2: second}).outputs[0]


def material_nodes(material: bpy.types.Material) -> Nodes:
    """An empty node tree of the material."""
    material.use_nodes = True
    material.node_tree.nodes.clear()
    return Nodes(material.node_tree)
