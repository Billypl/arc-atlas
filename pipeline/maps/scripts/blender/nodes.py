"""Building node trees: a node with its inputs in one call, maths on sockets, and the common shader pieces."""
import bpy

Socket = bpy.types.NodeSocket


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

    def map_range(self, value, start, end, low=0.0, high=1.0, smooth: bool = False) -> Socket:
        """start…end → low…high, clamped; `smooth` eases both ends"""
        kind = "SMOOTHSTEP" if smooth else "LINEAR"
        inputs = {0: value, 1: start, 2: end, 3: low, 4: high}
        return self.add("ShaderNodeMapRange", inputs, interpolation_type=kind).outputs[0]

    def xyz(self, vector: Socket) -> tuple[Socket, Socket, Socket]:
        x, y, z = self.add("ShaderNodeSeparateXYZ", {0: vector}).outputs
        return x, y, z

    def combine(self, x, y, z=0.0) -> Socket:
        return self.add("ShaderNodeCombineXYZ", {0: x, 1: y, 2: z}).outputs[0]

    def noise(self, at: Socket, scale: float, detail: float) -> Socket:
        return self.add("ShaderNodeTexNoise", {"Vector": at, "Scale": scale, "Detail": detail}).outputs["Fac"]

    # what is being shaded
    def geometry(self, name: str) -> Socket:
        """Position, Normal, Incoming, Backfacing"""
        return self.add("ShaderNodeNewGeometry").outputs[name]

    def camera_ray(self) -> Socket:
        """1 for what the camera sees directly"""
        return self.add("ShaderNodeLightPath").outputs["Is Camera Ray"]

    def mesh_attribute(self, name: str, output: str = "Vector") -> Socket:
        return self.add("ShaderNodeAttribute", attribute_name=name, attribute_type="GEOMETRY").outputs[output]

    def switch(self, name: str) -> Socket:
        """A number kept on the scene, scene[name]: changes without touching the materials"""
        return self.add("ShaderNodeAttribute", attribute_type="VIEW_LAYER", attribute_name=name).outputs["Fac"]

    def channels(self, color: Socket) -> tuple[Socket, Socket, Socket]:
        red, green, blue = self.add("ShaderNodeSeparateColor", {0: color}).outputs
        return red, green, blue

    def channel(self, color: Socket, index: int) -> Socket:
        """0 red, 1 green, 2 blue"""
        return self.channels(color)[index]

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

    def emission(self, color, strength) -> Socket:
        return self.add("ShaderNodeEmission", {"Color": color, "Strength": strength}).outputs[0]

    def add_shader(self, first: Socket, second: Socket) -> Socket:
        return self.add("ShaderNodeAddShader", {0: first, 1: second}).outputs[0]

    def transparent(self) -> Socket:
        return self.add("ShaderNodeBsdfTransparent").outputs[0]

    def mix_shader(self, factor, first: Socket, second: Socket) -> Socket:
        return self.add("ShaderNodeMixShader", {0: factor, 1: first, 2: second}).outputs[0]


def material_nodes(material: bpy.types.Material) -> Nodes:
    """An empty node tree of the material."""
    material.use_nodes = True
    material.node_tree.nodes.clear()
    return Nodes(material.node_tree)
