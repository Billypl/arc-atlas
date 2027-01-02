#!/usr/bin/env python3
"""Which pictures of a map have to be rendered again after the fixes of 2026-12-28 and 29? Needs no graphics card.

  scripts/find_spoiled.py measure <Map …>   rays from the camera of every picture → cache/spoiled/<Map>/<id>.<view>.json
  scripts/find_spoiled.py list <Map …>      how many, by reason, and the ids → cache/spoiled/<Map>.txt (<id>.<view>)

Resumable: what is measured already is skipped. JOBS=4 Blender processes. LEAST=0.005: this share of a picture has to show
a wrong texture or a grey plate.
"""
import json
import os
import subprocess
import sys
import time
from collections import Counter
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
BLENDER = os.environ.get("BLENDER", os.path.expanduser("~/opt/blender-5.3.0-linux-x64/blender"))
JOBS = int(os.environ.get("JOBS", 4))
LEAST = float(os.environ.get("LEAST", 0.005))
BATCH = 24
VIEWS = ("eye", "top")
TEXTURES_FIXED = datetime(2026, 12, 29, 15, 15).timestamp()
GREY_FIXED = datetime(2026, 12, 28, 13, 5).timestamp()  # quest volumes and flat decals
PLATES_FIXED = datetime(2026, 12, 30, 4, 36).timestamp()  # other decals, volumes of light
LAND_FIXED = datetime(2026, 12, 25, 7, 16).timestamp()  # see-through terrain, ground cut away around wrecks


def folder(name: str) -> Path:
    return ROOT / "cache/spoiled" / name


def spots(name: str) -> list[str]:
    """In the order of the map, so that a batch shares its meshes"""
    pictures = ROOT / "public/shots" / name
    ids = [scene.stem for scene in (ROOT / "scenes" / name).glob("*.json") if (pictures / f"{scene.stem}.eye.jpg").exists()]
    return sorted(ids, key=lambda spot: json.loads((ROOT / f"scenes/{name}/{spot}.json").read_text(encoding="utf-8"))["target"])


def measure_batch(name: str, number: int, ids: list[str]) -> int:
    out = folder(name)
    batch = out / f"batch.{number}.txt"
    batch.write_text("".join(f"scenes/{name}/{spot}.json both x.jpg\n" for spot in ids), encoding="utf-8")
    command = [BLENDER, "-b", "--factory-startup", "--python-exit-code", "1", "-P", "scripts/blender_render.py", "--", f"@{batch}"]
    with open(out / f"batch.{number}.log", "w", encoding="utf-8") as log:
        code = subprocess.run(command, cwd=ROOT, env={**os.environ, "SPOILED": str(out)}, stdout=log, stderr=log).returncode
    batch.unlink()
    return code


def measure(name: str) -> None:
    out = folder(name)
    out.mkdir(parents=True, exist_ok=True)
    left = [spot for spot in spots(name) if not all((out / f"{spot}.{view}.json").exists() for view in VIEWS)]
    batches = [left[i:i + BATCH] for i in range(0, len(left), BATCH)]
    print(f"{name}: {len(left)} spots, {len(batches)} batches", flush=True)
    start = time.monotonic()

    def one(number: int) -> None:
        code = measure_batch(name, number, batches[number])
        print(f"{name} batch {number + 1}/{len(batches)} exit {code}  {time.monotonic() - start:.0f}s", flush=True)

    with ThreadPoolExecutor(JOBS) as pool:
        list(pool.map(one, range(len(batches))))


def reasons(spot: str, view: str, found: dict, made: float) -> list[str]:
    """What is wrong in the picture made at this time"""
    out = []
    if made < TEXTURES_FIXED and found["textures"] >= LEAST:
        out.append("textures")
    if made < GREY_FIXED and found["grey"] >= LEAST:
        out.append("grey")
    if made < PLATES_FIXED and found.get("plates", 0) >= LEAST:
        out.append("plates")
    if made < LAND_FIXED and (found["land"] if view == "eye" else spot.startswith("BP_HuskPile")):
        out.append("land")
    return out


def write_list(name: str) -> None:
    count, wrong, unknown = Counter(), [], []
    for spot in spots(name):
        for view in VIEWS:
            file = folder(name) / f"{spot}.{view}.json"
            if not file.exists():
                unknown.append(f"{spot}.{view}")
                continue
            made = (ROOT / f"public/shots/{name}/{spot}.{view}.jpg").stat().st_mtime
            found = reasons(spot, view, json.loads(file.read_text(encoding="utf-8")), made)
            count.update(found)
            if found:
                wrong.append(f"{spot}.{view}")
    folder(f"{name}.txt").write_text("\n".join(wrong) + "\n", encoding="utf-8")
    print(f"{name}: {len(wrong)} of {2 * len(spots(name))} pictures, {dict(count)}, not measured: {len(unknown)}", *unknown[:5])


def main() -> None:
    action, *names = sys.argv[1:]
    for name in names:
        {"measure": measure, "list": write_list}[action](name)


if __name__ == "__main__":
    main()
