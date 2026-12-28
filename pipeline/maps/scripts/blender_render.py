"""Path-traced spot render in Blender (Cycles).

  blender -b --factory-startup -P scripts/blender_render.py -- <scene.json> <eye|top> <out.png> [samples]
  blender -b --factory-startup -P scripts/blender_render.py -- <scene.json> both <out.{view}.png> [samples]
  blender -b --factory-startup -P scripts/blender_render.py -- @<batch.txt> [samples]

both: the scene is built once as the union of the eye and the top scene; the parts only one view has (top: no
near meshes above the spot, its own grass scatter and tree ring, the cut-away nodes) are switched by visibility,
so each shot matches the single-view render. '{view}' in the output path is replaced by eye / top.

@batch.txt: several spots of one map in one process, one '<scene.json> <eye|top|both> <out>' per line. Meshes,
materials, textures and instancer node groups are kept between spots (fake users), everything else of a spot
(objects, terrain, lights, grass and tree point clouds, the cut-away nodes) is removed after its shots, so a spot
renders as it would alone.

Inputs: scenes/<Map>/<id>.json (+ _far.json), public/assets3d/{m,l,t}, public/data/<Map>.lighting.json.
UE (X fwd, Y right, Z up, cm, left-handed) → Blender (Z up, m, right-handed): (x, y, z) → (x, −y, z) / 100.
The mirror is applied to vertex data (y flipped, triangle winding reversed) and to instance matrices as F·M·F,
so mirrored UE instances stay correct and normal maps need no extra flip (Blender computes tangents itself).

The code is in spot_render/ (batch.py builds a spot, shoot.py takes its pictures), with the parts shared with other
Blender scripts in blender/. Each option from the environment is explained in the module that reads it (env.py).
"""
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from spot_render.batch import Job, run  # noqa: E402

USUAL_SAMPLES = 64


def read_jobs(arguments: list[str]) -> tuple[list[Job], int]:
    """(jobs, samples)"""
    if arguments[0].startswith("@"):
        lines = Path(arguments[0][1:]).read_text(encoding="utf-8").splitlines()
        listed, rest = [line.split() for line in lines if line.strip()], arguments[1:]
    else:
        listed, rest = [arguments[:3]], arguments[3:]
    jobs = [Job(Path(scene), view, output) for scene, view, output in listed]
    return jobs, int(rest[0]) if rest else USUAL_SAMPLES


run(*read_jobs(sys.argv[sys.argv.index("--") + 1:]))
