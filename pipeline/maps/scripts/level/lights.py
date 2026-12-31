"""The lamps of a level: point, spot and rect light components with their level overrides."""
import re
from pathlib import Path

from maploot.transforms import IDENT, mul
from maploot.world import World

from .components import component_keys, read_exports

LIGHT_TYPES = {"PointLightComponent": "POINT", "SpotLightComponent": "SPOT", "RectLightComponent": "AREA"}
OTHER_ROUNDS = re.compile("Night|Harvester|_Open$|ColdSnap")  # data layers


def light(kind: str, p: dict, transform: tuple, actor: str) -> dict:
    """Missing values fall back to UE defaults"""
    rotation, position = transform
    color = p.get("LightColor") or {}
    is_area = kind == "AREA"
    return {
        "type": kind, "pos": [round(v, 1) for v in position], "dir": [round(rotation[i][0], 4) for i in range(3)],
        "intensity": p.get("Intensity", 15.0 if is_area else 5000.0),
        "units": p.get("IntensityUnits", "Nits" if is_area else "Unitless"),
        "inverse_squared": p.get("bUseInverseSquaredFalloff", True),
        "color": [color.get("R", 255), color.get("G", 255), color.get("B", 255)],
        "temperature": p.get("Temperature") if p.get("bUseTemperature") else None,
        "radius": p.get("AttenuationRadius", 1000.0), "source": p.get("SourceRadius", 0.0),
        "outer": p.get("OuterConeAngle", 44.0), "inner": p.get("InnerConeAngle", 0.0),
        "width": p.get("SourceWidth", 64.0), "height": p.get("SourceHeight", 64.0),
        "shadows": p.get("CastShadows", True), "actor": actor,
    }


def properties(world: World, key: str, export: dict) -> dict:
    """Level entries of blueprint lamps (ceiling lights, street lights) carry overrides only: the rest (intensity, units,
    colour, cone) comes from the blueprint's component template (class chain, child overrides parent)"""
    owner = world.objs[key].get("o")
    template = world.templates(owner).get(export["Name"], {}) if owner else {}
    return {**{k: v for k, v in template.items() if k != "t"}, **(export.get("Properties") or {})}


def level_lights(world: World, files: list[Path], cell_layers: dict[str, list[str]], base=IDENT) -> list[dict]:
    """Cells in alternative data layers (night lighting, round variants other than the standard one) are skipped"""
    out = []
    for file in files:
        if any(OTHER_ROUNDS.search(layer) for layer in cell_layers.get(file.stem, [])):
            continue
        for export in read_exports(file):
            kind = LIGHT_TYPES.get(export.get("Type"))
            key = next((k for k in component_keys(export, file) or () if k in world.objs), None) if kind else None
            if not key:
                continue
            p = properties(world, key, export)
            if p.get("bAffectsWorld") is not False and p.get("bVisible") is not False:
                actor = key.split(".")[0].split("@")[0]
                out.append(light(kind, p, mul(base, world.world(key)), actor))
    return out
