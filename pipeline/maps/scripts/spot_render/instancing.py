"""Many instances of one mesh as a single point cloud + Instance on Points (fast to build, cheap to render)."""
import bpy
import numpy as np

from .models import model_for
from .spot import Spot, View

groups: dict[str, bpy.types.NodeTree] = {}  # source object → its node group


def new_group(source: bpy.types.Object) -> bpy.types.NodeTree:
    """One tiny node group per source mesh (object set on the Object Info node)"""
    group = bpy.data.node_groups.new("inst_" + source.name, "GeometryNodeTree")
    for direction in ("INPUT", "OUTPUT"):
        group.interface.new_socket("Geometry", in_out=direction, socket_type="NodeSocketGeometry")
    add, link = group.nodes.new, group.links.new
    start, end = add("NodeGroupInput"), add("NodeGroupOutput")
    info = add("GeometryNodeObjectInfo")
    info.transform_space = "ORIGINAL"
    info.inputs["Object"].default_value = source
    info.inputs["As Instance"].default_value = True
    instances = add("GeometryNodeInstanceOnPoints")

    def attribute(name: str):
        node = add("GeometryNodeInputNamedAttribute")
        node.data_type = "FLOAT_VECTOR"
        node.inputs["Name"].default_value = name
        return node.outputs["Attribute"]

    link(start.outputs[0], instances.inputs["Points"])
    link(info.outputs["Geometry"], instances.inputs["Instance"])
    rotation = add("FunctionNodeEulerToRotation")
    link(attribute("rot"), rotation.inputs[0])
    link(rotation.outputs[0], instances.inputs["Rotation"])
    link(attribute("scl"), instances.inputs["Scale"])
    link(instances.outputs["Instances"], end.inputs[0])
    return group


def add_instances(spot: Spot, name: str, path: str, transforms: tuple, collection, view: View | None = None) -> int:
    """`transforms` = (locations, Euler rotations, scales), one row per instance. Returns how many were added"""
    model = model_for(spot, path, view)
    locations, rotations, scales = transforms
    if not model or not len(locations):
        return 0
    source_name = "src_" + model.mesh.name
    source = bpy.data.objects.get(source_name) or bpy.data.objects.new(source_name, model.mesh)
    points = bpy.data.meshes.new(name)
    points.vertices.add(len(locations))
    points.vertices.foreach_set("co", np.asarray(locations, np.float32).ravel())
    for key, values in (("rot", rotations), ("scl", scales)):
        attribute = points.attributes.new(key, "FLOAT_VECTOR", "POINT")
        attribute.data.foreach_set("vector", np.asarray(values, np.float32).ravel())
    ob = bpy.data.objects.new(name, points)
    collection.objects.link(ob)
    if source.name not in groups:
        groups[source.name] = new_group(source)
    ob.modifiers.new("inst", "NODES").node_group = groups[source.name]
    return len(locations)
