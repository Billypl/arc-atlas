#!/usr/bin/env python3
"""Extracts the map's lighting presets (Pioneer_Sky actors, one per weather data layer).

    python3 scripts/lighting.py <Map>   → public/data/<Map>.lighting.json

Each preset: sun (direction as UE rotator, intensity in lux, colour temperature / colour), sky light colour and
intensity, height fog and sky-atmosphere scattering colours. Values not overridden in the level fall back to the
Pioneer_Sky defaults below.
"""
import json
import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
DATAMINE = ROOT.parent / "datamine"
sys.path.insert(0, str(DATAMINE))
from maploot.files import CACHE, map_files  # noqa: E402

DEFAULTS = {"Intensity": 10.0, "Temperature": 6500.0, "bUseTemperature": False}


def color(c, default=(1.0, 1.0, 1.0)):
    if not c:
        return list(default)
    if "Hex" in c and isinstance(c.get("R"), int):
        return [c["R"] / 255, c["G"] / 255, c["B"] / 255]
    return [c.get("R", 1.0), c.get("G", 1.0), c.get("B", 1.0)]


def main():
    mid = sys.argv[1]
    data = json.loads((CACHE / f"{mid}.json").read_text(encoding="utf-8"))
    cells = {r["f"]: k for k, r in data["objs"].items() if r["t"] == "Pioneer_Sky_C" and r.get("f")}
    gen = map_files(mid)[-1].parent
    presets = {}
    for cell, actor in cells.items():
        layers = data["cell_layers"].get(cell) or ["default"]
        name = re.sub(r"^.*?_Lighting_", "", layers[0])
        comps = {}
        for e in json.loads((gen / f"{cell}.json").read_text(encoding="utf-8")):
            outer = (e.get("Outer") or {}).get("ObjectName", "")
            if actor.split("@")[0] in outer:
                comps[e["Name"]] = e.get("Properties") or {}
        sun = {**DEFAULTS, **comps.get("Sun", {})}
        rot = sun.get("RelativeRotation") or comps.get("Sun_Root", {}).get("RelativeRotation") or {}
        sky = comps.get("Capture Based Sky Light", {})
        fog = next((p for n, p in comps.items() if "Fog" in n and "FogDensity" in p), {})
        atm = comps.get("SkyAtmosphere", {})
        presets[name] = {
            "layer": layers[0],
            "sun": {"pitch": rot.get("Pitch", -45.0), "yaw": rot.get("Yaw", 0.0), "intensity": sun["Intensity"],
                    "temperature": sun["Temperature"] if sun.get("bUseTemperature") else None,
                    "color": color(sun.get("LightColor"))},
            "sky": {"color": color(sky.get("LightColor")), "intensity": sky.get("Intensity", 1.0)},
            "fog": {"density": fog.get("FogDensity", 0.02), "falloff": fog.get("FogHeightFalloff", 0.2),
                    "color": color(fog.get("FogInscatteringLuminance") or fog.get("FogInscatteringColor"), (0.45, 0.55, 0.65)),
                    "maxOpacity": fog.get("FogMaxOpacity", 1.0)},
            "atmosphere": {"rayleigh": color(atm.get("RayleighScattering"), (0.175, 0.409, 1.0)),
                           "rayleighScale": atm.get("RayleighScatteringScale", 0.0331),
                           "mie": color(atm.get("MieScattering")), "mieScale": atm.get("MieScatteringScale", 0.004)},
        }
    dst = ROOT / f"public/data/{mid}.lighting.json"
    dst.write_text(json.dumps(presets, indent=1))
    for k, v in presets.items():
        print(f"{k:22} sun pitch {v['sun']['pitch']:7.1f} yaw {v['sun']['yaw']:7.1f} I {v['sun']['intensity']:5.1f} "
              f"T {v['sun']['temperature']} sky {v['sky']['intensity']} fog {v['fog']['density']}")


if __name__ == "__main__":
    main()
