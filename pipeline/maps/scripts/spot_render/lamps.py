"""Things that glow: bulbs, tubes and screens (scripts/emissive.py), and props with an emissive mask."""
import json
import re

import bpy

import paths
from blender.assets import Params, Section, image
from blender.nodes import Nodes, Socket

from . import env

LAMPS_FILE = paths.ROOT / "public/data/emissive.json"
LAMPS = json.loads(LAMPS_FILE.read_text(encoding="utf-8")) if LAMPS_FILE.exists() else {}
ON = env.switched("EMIT")
GAIN = env.number("EMIT_GAIN", 0.15)  # UE emissive intensity → Blender emission strength
DEFAULT = env.number("EMIT_DEFAULT", 60)
PRESETS = env.switched("EMIT_XEM", False)  # prop presets with an emissive mask (+XEM) that switch emission on
PRESET_GAIN = env.number("EMIT_XEM_GAIN", 0.3)  # on top of GAIN: at 1 a green door light lit up the whole frame


def lamp_of(name: str) -> dict | None:
    return LAMPS.get(name.split("|")[0]) if ON else None


def lamp_shader(nt: Nodes, lamp: dict, texture: str | None) -> Socket:
    """Self-lit light geometry: the instance's LightColor × LightIntensity.

    Intensity 0 / missing = set at runtime by the lamp blueprint → a default; "_off" instances stay dark."""
    color = lamp["color"] if max(lamp["color"]) > 0.01 else [1, 1, 1]
    housing = nt.principled(Roughness=0.3, Base_Color=[0.8 * c / max(color) for c in color]).outputs[0]
    if lamp["off"]:
        return housing
    light = nt.add("ShaderNodeEmission", {"Color": color, "Strength": GAIN * (lamp["intensity"] or DEFAULT) / max(color)})
    pattern = image(texture) if texture and lamp["parent"] == "M_MasterLight_Emissive_01" else None
    if pattern:  # screens / panels: the texture is the emissive pattern
        nt.put(nt.vector("MULTIPLY", nt.texture(pattern, nt.image_uv()).outputs["Color"], tuple(color)), light.inputs["Color"])
    if re.match("M_Light(Geo|Portal)", lamp["parent"]):
        # light-only helper geometry (bounce cards / portals): lights the room, never seen by the camera
        glow = light.outputs[0] if lamp["parent"].startswith("M_LightGeo") else nt.transparent()
        return nt.mix_shader(nt.camera_ray(), glow, nt.transparent())
    return nt.add_shader(housing, light.outputs[0])


def add_preset_glow(nt: Nodes, surface: Socket, section: Section, params: Params, picture: bpy.types.Image | None) -> Socket:
    """Prop preset with an emissive mask: EmissiveColor × EmissiveIntensity through the mask's blue channel (R grime,
    G edges, B the lit parts), or the colour texture where "Use CR as Emissive". Intensity 0 = driven at runtime: lamps
    (flood lights, poles) get the default, anything else stays dark"""
    if not PRESETS or not ON or not params.switches.get("Use Emissive"):
        return surface
    usual = DEFAULT if re.search("Light|Lamp|Flood", section.name) else 0.0
    intensity = params.scalars.get("EmissiveIntensity", 0.0) or usual
    from_picture = params.switches.get("Use CR as Emissive")
    if intensity <= 0 or not (from_picture or params.mask("Packed Mask")):
        return surface
    color = tuple((params.vectors.get("EmissiveColor") or [1, 1, 1])[:3])
    strength = GAIN * PRESET_GAIN * intensity
    light = nt.add("ShaderNodeEmission", {"Color": color, "Strength": strength})
    uv = nt.image_uv()
    if from_picture and picture:
        nt.put(nt.vector("MULTIPLY", nt.texture(picture, uv).outputs["Color"], color), light.inputs["Color"])
    mask = params.mask("Packed Mask")
    if mask:
        lit = nt.channel(nt.texture(image(mask, False), uv).outputs["Color"], 2)
        nt.put(nt.math("MULTIPLY", lit, strength), light.inputs["Strength"])
    return nt.add_shader(surface, light.outputs[0])
