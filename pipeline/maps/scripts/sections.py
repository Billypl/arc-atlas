#!/usr/bin/env python3
"""Side sections of buildings for the spot card: public/shots/<Map>/<id>.section.jpg + public/data/<Map>.sections.json

  scripts/sections.py <Map> [id …]      all indoor spots of the map (scripts/floors.py has measured them), or these
  scripts/sections.py <Map> --index     only rewrite the list the viewer reads

Per spot: blender_render.py builds and saves the scene, lookdev/section.py cuts and renders it (one process each, a
section changes every material). Spots with the same scene are rendered once. Resumable: pictures that exist are
skipped (FORCE=1 renders again). JOBS=3 in parallel. OUT=<dir> writes elsewhere (tests). Lines
<Map>/<id> in scripts/sections_skip.txt (reviewed, useless as a section) are left out.
"""
import hashlib, json, os, shutil, subprocess, sys, time
from concurrent.futures import ThreadPoolExecutor

os.chdir(os.path.join(os.path.dirname(os.path.abspath(__file__)), '..'))
BL = os.environ.get('BLENDER', os.path.expanduser('~/opt/blender-5.3.0-linux-x64/blender'))
MAP, *ids = sys.argv[1:]
OUT = os.environ.get('OUT', f'public/shots/{MAP}')
TMP = f'cache/sections/{MAP}'
FLOORS = f'cache/{MAP}.floors.json'  # also the spots whose label is too unsure to show: good enough to pick the cut
if not os.path.exists(FLOORS):
    FLOORS = f'public/data/{MAP}.floors.json'
SKIP = 'scripts/sections_skip.txt'


def left_out():
    """ids of this map in SKIP. Lines are <Map>/<id>: maps use the same ids (ActorSpawner_71) for different spots"""
    if not os.path.exists(SKIP):
        return set()
    entries = [line.split('#')[0].strip() for line in open(SKIP)]
    return {entry.removeprefix(f'{MAP}/') for entry in entries if entry.startswith(f'{MAP}/')}


skip = left_out()


def index():
    have = sorted(f[:-12] for f in os.listdir(OUT) if f.endswith('.section.jpg') and f[:-12] not in skip)
    if OUT == f'public/shots/{MAP}':
        json.dump(have, open(f'public/data/{MAP}.sections.json', 'w'), separators=(',', ':'))
    return len(have)


if ids == ['--index']:
    sys.exit(print(index(), 'sections listed'))
os.makedirs(TMP, exist_ok=True)
os.makedirs(OUT, exist_ok=True)
floors = json.load(open(FLOORS))
if not ids:  # under a roof with every point: outdoors a section shows nothing useful
    ids = [k for k, v in floors.items() if v and v[0].get('levels') and not any(c.get('out') for c in v) and k not in skip]
groups = {}
for k in ids:
    d = json.load(open(f'scenes/{MAP}/{k}.json'))
    d.pop('id')
    groups.setdefault(hashlib.sha1((json.dumps(d, sort_keys=True) + json.dumps(floors.get(k))).encode()).hexdigest(), []).append(k)
pic = lambda k: f'{OUT}/{k}.section.jpg'
todo = [g for g in groups.values() if os.environ.get('FORCE') or not all(os.path.exists(pic(k)) for k in g)]
print(f'{len(ids)} spots, {len(groups)} different scenes, {len(todo)} to render', flush=True)
t0, n, failed = time.monotonic(), 0, []


def finished(k, log, picture):
    """section.py got to the end: it has printed the spot's id, and the picture is there"""
    spot = json.load(open(f'scenes/{MAP}/{k}.json'))['id']
    return any(line.startswith('SECTION ' + spot) for line in open(log, errors='replace')) and os.path.exists(picture)


def one(g):
    global n
    k = g[0]
    blend, log, tmp = f'{TMP}/{k}.blend', f'{TMP}/{k}.log', f'{TMP}/{k}.jpg'
    t = time.monotonic()
    with open(log, 'w') as f:
        run = lambda *a, **e: subprocess.run([BL, '-b', *a], stdout=f, stderr=subprocess.STDOUT, env={**os.environ, **e}).returncode
        run('--factory-startup', '-P', 'scripts/blender_render.py', '--', f'scenes/{MAP}/{k}.json', 'eye', f'{TMP}/x.jpg', '64',
            SAVE_BLEND=blend, NORENDER='1')
        if os.path.exists(blend):
            run(blend, '--python', 'scripts/lookdev/section.py', '--', f'scenes/{MAP}/{k}.json', FLOORS, os.path.abspath(tmp))
    ok = finished(k, log, tmp)
    for x in (blend, blend + '1'):
        if os.path.exists(x):
            os.remove(x)
    n += 1
    if ok:
        for m in g:
            shutil.copyfile(tmp, pic(m) + '.part')
            os.replace(pic(m) + '.part', pic(m))
        os.remove(tmp)
        os.remove(log)
    else:
        failed.append(k)
    el = time.monotonic() - t0
    result = k if ok else f'FAILED, see {log} {k}'
    print(f'[{n}/{len(todo)}] {result} {time.monotonic() - t:.0f}s  ({el:.0f}s elapsed, {el / n:.1f}s each)', flush=True)


with ThreadPoolExecutor(int(os.environ.get('JOBS', 3))) as ex:
    list(ex.map(one, todo))
print(f'done: {index()} sections, {len(failed)} failed', *failed, flush=True)
