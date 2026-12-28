"""Object thumbnails for the viewer's tooltips: each group's game model alone, studio-lit, on a transparent background.

  blender -b --factory-startup -P scripts/thumbs.py -- scenes/_thumbs/thumbs.json public/thumbs [samples=32] [group id …]

Input: the manifest from scripts/thumb_list.py ({group id: {parts: [{mesh, matrix}]}}) and the meshes exported to
public/assets3d (exporter meshes + matparams). Output: <out>/<group id>.webp (SIZE px, default 256) and
<out>/index.json, the list of ids that have a picture (the viewer reads it instead of probing for files).
Env: SIZE, DEVICE (CUDA), YAW / PITCH (degrees of the three-quarter view), PROBE (64 px side probes, 0 = off),
EXPOSURE (-0.5), AMBIENT (0.9), NMAP=1 (normal maps; off: the rebuilt NOX normals give blotchy dark patches up close),
CULL=0 (two-sided faces), FORCE=1 (redo existing files).

The code is in thumbnail/, with the parts shared with other Blender scripts in blender/.
"""
import json
import os
import sys
import time
from pathlib import Path

import bpy

sys.path.insert(0, str(Path(__file__).resolve().parent))
from thumbnail.files import read_json  # noqa: E402
from thumbnail.front import guess_front  # noqa: E402
from thumbnail.models import place  # noqa: E402
from thumbnail.probe import pick_front  # noqa: E402
from thumbnail.studio import Quality, Studio  # noqa: E402

SIZE = int(os.environ.get("SIZE", 256))
FORCE = os.environ.get("FORCE") == "1"


def render_group(studio: Studio, group: str, parts: list[dict], out: Path, samples: int) -> bool:
    """False when none of the group's meshes is exported"""
    start = time.monotonic()
    subject = place(parts, group)
    if not subject:
        return False
    guess, why = guess_front(subject.points, subject.parts)
    front, scores = pick_front(studio, subject.points, guess, out)
    studio.look_at(subject.points, front)
    studio.shoot(out / f"{group}.webp", Quality(SIZE, samples))
    subject.remove()
    print(f"thumb {group} {len(subject.objects)} parts, front {front} (guess {guess}: {why}; detail {scores}) "
          f"{time.monotonic() - start:.1f}s", flush=True)
    return True


def write_index(out: Path) -> int:
    ids = sorted(f.stem for f in out.glob("*.webp"))
    (out / "index.json").write_text(json.dumps(ids), encoding="utf-8")
    return len(ids)


def main(manifest: Path, out: Path, samples: int, only: list[str]) -> None:
    start = time.monotonic()
    out.mkdir(parents=True, exist_ok=True)
    for ob in list(bpy.data.objects):  # Blender's default cube, lamp and camera
        bpy.data.objects.remove(ob)
    studio = Studio()
    groups = read_json(manifest)
    if only:
        wanted = [group for group in groups if group in only]
    else:
        wanted = [group for group in groups if FORCE or not (out / f"{group}.webp").exists()]
    rendered = sum(render_group(studio, group, groups[group]["parts"], out, samples) for group in wanted)
    total = time.monotonic() - start
    print(f"thumbs: {rendered} rendered, {len(wanted) - rendered} without meshes, {write_index(out)} in {out}; {total:.0f}s total"
          + (f", {total / rendered:.1f}s per object" if rendered else ""), flush=True)


if __name__ == "__main__":
    args = sys.argv[sys.argv.index("--") + 1:]
    main(Path(args[0]), Path(args[1]), int(args[2]) if len(args) > 2 else 32, args[3:])
