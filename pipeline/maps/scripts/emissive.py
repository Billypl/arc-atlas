#!/usr/bin/env python3
"""Emissive (self-lit) material table for the Blender renderer: light bulbs, fluorescent tubes, screens, glow props.

    python3 scripts/emissive.py

Scans the exported mesh metadata (public/assets3d/m/*.json) for material instances whose parent is one of the
light-geometry masters, dumps each instance with `exporter show` and keeps its LightColor / LightIntensity
(or EmissiveColor / EmissiveIntensity). Writes public/data/emissive.json  {MI name: {parent, color [r,g,b] linear,
intensity, off}}. "_off" instances are lamps switched off in this lighting setup: listed, but not lit.
"""
import glob
import json
import re
import subprocess
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
FILELIST = ROOT.parent / "datamine/out-all.txt"
EXPORTER = [str(Path.home() / ".dotnet/dotnet"), str(ROOT.parent / "exporter/bin/Debug/net10.0/Exporter.dll"), "show"]
PARENTS = re.compile(r"\|(M_MasterLight_\w+|M_BlockoutPreset_Glow|M_SoundTrap_IndicatorLight|M_LightGeo_\w+|M_LightPortal_\w+)$")


def main():
    names = {}
    for f in glob.glob(str(ROOT / "public/assets3d/m/*.json")):
        for n in json.load(open(f)).get("matNames") or []:
            m = n and PARENTS.search(n)
            if m:
                names[n.split("|")[0]] = m.group(1)
    paths = {}
    for line in FILELIST.read_text().splitlines():
        stem = line.rsplit("/", 1)[-1].removesuffix(".uasset")
        if stem in names and line.endswith(".uasset"):
            paths[stem] = line.replace("PioneerGame/Content", "/Game").removesuffix(".uasset")
    out = {}
    for mi, parent in sorted(names.items()):
        e = {"parent": parent, "color": [1, 1, 1], "intensity": None, "off": bool(re.search(r"_off", mi, re.I))}
        if mi in paths:
            dump = subprocess.run(EXPORTER + [paths[mi]], capture_output=True, text=True, cwd=ROOT).stdout
            for x in json.loads(dump) if dump.strip().startswith("[") else []:
                p = x.get("Properties") or {}
                for v in p.get("ScalarParameterValues", []):
                    if v["ParameterInfo"]["Name"] in ("LightIntensity", "EmissiveIntensity", "Glow", "Intensity"):
                        e["intensity"] = v["ParameterValue"]
                        if not 0 <= e["intensity"] <= 1000:  # the Riven Tides lighthouse: -321985540, a light sink that
                            e["intensity"] = 50.0            # left the whole map without sky light
                for v in p.get("VectorParameterValues", []):
                    if v["ParameterInfo"]["Name"] in ("LightColor", "EmissiveColor", "Color", "GlowColor"):
                        c = v["ParameterValue"]
                        e["color"] = [c["R"], c["G"], c["B"]]
        out[mi] = e
        print(f"{mi:50s} {parent:34s} {e['intensity']!s:8s} {e['color']} {'OFF' if e['off'] else ''}")
    (ROOT / "public/data/emissive.json").write_text(json.dumps(out, indent=1))
    print(f"{len(out)} emissive materials ({len(paths)} resolved)")


if __name__ == "__main__":
    main()
