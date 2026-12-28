"""World colour map (T_<Landscape>_Color_Meshes): the ground's colour seen from above, multiplied into rocks and plants."""
import re

from blender.assets import image
from blender.nodes import Nodes, Socket

from . import env

ON = not env.text("NOLIDAR")
STRENGTH = 0.75
TILE = 1008  # landscape quads per tile; the map covers 8×8 tiles

world_map: dict = {}  # origin and size in cm, img; empty until a landscape component tells where it lies


def locate(meta: dict, matrix: list[float]) -> None:
    """Takes the place of the map from the first component of the landscape that has one."""
    if world_map or not meta.get("sectionBase") or not meta.get("color"):
        return
    img = image(re.sub(r"_x\d+_y\d+$", "_Meshes", meta["color"]))
    if img:
        base = meta["sectionBase"]
        origin = (matrix[12] - base[0] * matrix[0], matrix[13] - base[1] * matrix[5])
        world_map.update(origin=origin, size=8 * TILE * matrix[0], img=img)


def tint(nt: Nodes, color: Socket) -> Socket:
    """× world colour map, projected top-down"""
    if not world_map or not ON:
        return color
    x, y, _ = nt.xyz(nt.geometry("Position"))
    (origin_x, origin_y), size = world_map["origin"], world_map["size"]
    # UE x = 100·bx, UE y = −100·by;  uv = (ue − origin) / size;  image v up → 1 − v
    u = nt.math("MULTIPLY_ADD", x, 100 / size, -origin_x / size)
    v = nt.math("MULTIPLY_ADD", y, 100 / size, 1 + origin_y / size)
    seen = nt.texture(world_map["img"], nt.combine(u, v), extension="CLIP").outputs["Color"]
    tinted = nt.scale(nt.mix_color(1.0, color, seen, "MULTIPLY"), 1 / 0.46)

    def within(value: Socket) -> Socket:
        return nt.math("MULTIPLY", nt.math("GREATER_THAN", value, 0.0), nt.math("LESS_THAN", value, 1.0))

    inside = nt.math("MULTIPLY", within(u), within(v))  # its alpha channel is empty, so test the bounds explicitly
    return nt.mix_color(nt.math("MULTIPLY", inside, STRENGTH), color, tinted)
