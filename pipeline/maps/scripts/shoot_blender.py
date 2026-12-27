#!/usr/bin/env python3
"""Path-traced spot renders for the viewer: public/shots/<Map>/<id>.<eye|top>.jpg (scripts/shoot_blender.sh wraps this).

  scripts/shoot_blender.py <scene.json …>

- Duplicate scenes (same JSON apart from 'id', e.g. a husk and the spawner on it) are rendered once; the shots are
  copied to the other ids.
- One Blender process renders both views of a spot (blender_render.py 'both': the scene is built once); a spot
  with only one view left renders just that one.
- BATCH=K: each process renders up to K nearby spots (default 8): meshes, materials and textures are loaded once
  per batch. A spot that crashes its process is retried alone; the rest of the batch goes on in a new process.
- JOBS=N Blender processes run in parallel (default 3; 4 is no faster, the GPU is saturated): while one builds its
  scene on the CPU, the others render on the GPU. 3 processes peak at ~11 GB VRAM, each uses up to ~6 GB RAM.
- Resumable: shots already rendered are listed in public/shots/<Map>/blender.txt and skipped (FORCE=1 re-renders).
  Stopping (Ctrl-C, kill, a crash, a reboot) loses at most the shot each process was rendering: at start, the
  batch lists and logs an interrupted run left behind are read, and every shot the renderer logged as saved is
  kept. Ctrl-C / SIGTERM stop the Blender processes too.
- Env knobs of blender_render.py pass through; SAMPLES sets the sample count, SHOTS_DIR the output root.
"""
import glob, hashlib, json, os, shutil, signal, subprocess, sys, time

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..'))
BLENDER = os.environ.get('BLENDER', os.path.expanduser('~/opt/blender-5.3.0-linux-x64/blender'))
JOBS = int(os.environ.get('JOBS', 3))
BATCH = max(1, int(os.environ.get('BATCH', 8)))
FORCE = bool(os.environ.get('FORCE'))
SAMPLES = os.environ.get('SAMPLES', '64')
SHOTS = os.path.abspath(os.path.join(ROOT, os.environ.get('SHOTS_DIR', 'public/shots')))  # output root (tests: a scratch dir)
VIEWS = ('eye', 'top')


target = {}  # scene path → spot position (UE cm), for grouping nearby spots into batches


def content_key(path):
    sc = json.load(open(path))
    target[path] = sc.get('target') or [0, 0, 0]
    sc.pop('id', None)
    return hashlib.sha1(json.dumps(sc, sort_keys=True).encode()).hexdigest()


# group scenes by content: the first one of each group is rendered, the rest get copies
ARGS = [os.path.relpath(os.path.abspath(a), ROOT) for a in sys.argv[1:]  # scene paths, relative to the repo
        if not os.path.basename(a).startswith('_')]  # _far.json, _xforms.json: not scenes; one failed its whole batch
os.chdir(ROOT)
stale = [a for a in ARGS if os.path.getmtime(a) < os.path.getmtime('scripts/scene.py')]
if stale and not os.environ.get('STALE'):  # a whole map was once rendered from scenes without lamps and terrain tiles
    sys.exit(f'{len(stale)} of {len(ARGS)} scenes are older than scripts/scene.py (e.g. {stale[0]}): '
             f'run scripts/scene.py <Map> spawn|placed first, or set STALE=1')
groups = {}
for sc in ARGS:
    groups.setdefault((os.path.dirname(sc), content_key(sc)), []).append(sc)

done_lists = {}


def done_set(map_dir):
    if map_dir not in done_lists:
        p = os.path.join(map_dir, 'blender.txt')
        done_lists[map_dir] = set(open(p).read().split()) if os.path.exists(p) else set()
    return done_lists[map_dir]


def mark_done(map_dir, shot):
    s = done_set(map_dir)
    if shot not in s:
        s.add(shot)
        with open(os.path.join(map_dir, 'blender.txt'), 'a') as f:
            f.write(shot + '\n')


def out_dir(sc):
    d = os.path.join(SHOTS, os.path.basename(os.path.dirname(sc)))
    os.makedirs(d, exist_ok=True)
    return d


def sid(sc):
    return os.path.basename(sc)[:-5]


def copy_to_dups(members, view):
    src_dir, src = out_dir(members[0]), sid(members[0])
    for sc in members[1:]:
        d = out_dir(sc)
        shutil.copyfile(os.path.join(src_dir, f'{src}.{view}.jpg'), os.path.join(d, f'{sid(sc)}.{view}.jpg'))
        mark_done(d, f'{sid(sc)}.{view}')


def keep_saved(members, view, tmp, log_text):
    """move a finished shot from its temp file into place; True when the renderer logged it as saved"""
    d, s = out_dir(members[0]), sid(members[0])
    if f'saved {tmp} ' in log_text and os.path.exists(tmp) and os.path.getsize(tmp) > 0:
        os.replace(tmp, os.path.join(d, f'{s}.{view}.jpg'))
        if os.path.exists(os.path.join(d, f'{s}.{view}.fail.log')):  # an earlier failure of this shot
            os.remove(os.path.join(d, f'{s}.{view}.fail.log'))
        mark_done(d, f'{s}.{view}')
        copy_to_dups(members, view)
        return True
    if os.path.exists(tmp):
        os.remove(tmp)
    return False


def recover():
    """an interrupted run leaves .run.<pid>.<k>.txt (batch list) and .log (renderer output) in SHOTS: keep the shots
    that were saved before the stop. Lists of a run still alive (another driver on the same SHOTS) are left alone."""
    by_scene = {m: ms for ms in groups.values() for m in ms}
    kept = 0
    for lst in glob.glob(os.path.join(SHOTS, '.run.*.txt')):
        pid = int(os.path.basename(lst).split('.')[2])
        try:
            alive = pid != os.getpid() and b'shoot_blender' in open(f'/proc/{pid}/cmdline', 'rb').read()
        except OSError:
            alive = False
        if alive:
            continue
        log = lst[:-4] + '.log'
        text = open(log, errors='replace').read() if os.path.exists(log) else ''
        for line in open(lst):
            sc, views, tmp = line.split()
            members = by_scene.get(sc, [sc])
            for v in (VIEWS if views == 'both' else [views]):
                kept += keep_saved(members, v, tmp.replace('{view}', v), text)
        for f in (lst, log):
            if os.path.exists(f):
                os.remove(f)
    if kept:
        print(f'recovered {kept} shots from an interrupted run', flush=True)


recover()
todo = []  # (members, views) to render, one process each
for members in groups.values():
    d, s = out_dir(members[0]), sid(members[0])
    left = []
    for v in VIEWS:
        if not FORCE and f'{s}.{v}' in done_set(d):
            if any(f'{sid(m)}.{v}' not in done_set(out_dir(m)) for m in members[1:]):
                copy_to_dups(members, v)
            continue
        left.append(v)
    if left:
        todo.append((members, left))


def make_batches(items):
    """greedy spatial batches of up to BATCH items (one map each): start at the westmost unassigned spot, keep adding
    the spot nearest to the batch's centre"""
    out = []
    by_map = {}
    for it in items:
        by_map.setdefault(os.path.dirname(it[0][0]), []).append(it)
    for its in by_map.values():
        pend = sorted(its, key=lambda it: target[it[0][0]][0])
        while pend:
            b = [pend.pop(0)]
            while len(b) < BATCH and pend:
                c = [sum(target[x[0][0]][a] for x in b) / len(b) for a in range(3)]
                j = min(range(len(pend)), key=lambda j: sum((target[pend[j][0][0]][a] - c[a]) ** 2 for a in range(3)))
                b.append(pend.pop(j))
            out.append(b)
    return out


def tmp_of(members):
    return os.path.join(out_dir(members[0]), f'{sid(members[0])}.{{view}}.tmp.jpg')


queue = make_batches(todo)
n_scenes = len(ARGS)
print(f'{n_scenes} scenes, {len(groups)} distinct, {sum(len(v) for _, v in todo)} shots to render, {len(queue)} '
      f'batches of up to {BATCH} spots, {JOBS} jobs', flush=True)
os.makedirs(SHOTS, exist_ok=True)
t0 = time.monotonic()
running, n, k = {}, 0, 0


def stop(signum, _frame):
    """stop the Blender processes and exit; the batch lists and logs stay for recover() on the next start"""
    for _, _, _, p in running.values():
        p.terminate()
    for _, _, _, p in running.values():
        try:
            p.wait(timeout=20)
        except subprocess.TimeoutExpired:
            p.kill()
    print(f'stopped: {n} shots this run; run again to resume', file=sys.stderr, flush=True)
    sys.exit(128 + signum)


signal.signal(signal.SIGINT, stop)
signal.signal(signal.SIGTERM, stop)
while queue or running:
    while queue and len(running) < JOBS:
        batch = queue.pop(0)
        k += 1
        log = os.path.join(SHOTS, f'.run.{os.getpid()}.{k}.log')
        lst = os.path.join(SHOTS, f'.run.{os.getpid()}.{k}.txt')
        with open(lst, 'w') as f:
            for members, views in batch:
                f.write(f"{members[0]} {'both' if len(views) == 2 else views[0]} {tmp_of(members)}\n")
        p = subprocess.Popen([BLENDER, '-b', '--factory-startup', '-P', 'scripts/blender_render.py', '--', '@' + lst,
                              SAMPLES], stdout=open(log, 'w'), stderr=subprocess.STDOUT,
                             start_new_session=True)  # Ctrl-C reaches only this driver, which stops Blender itself:
        # a Blender hit by SIGINT cancels the render, and the script would save the half-finished image
        running[p.pid] = (batch, log, lst, p)  # keep p: a collected Popen gets reaped by subprocess itself
    pid, status = os.wait()
    if pid not in running:
        continue
    batch, log, lst, _ = running.pop(pid)
    ok_exit = os.waitstatus_to_exitcode(status) == 0
    el = time.monotonic() - t0
    saved = open(log, errors='replace').read()
    retry = []
    for bi, (members, views) in enumerate(batch):
        d, s = out_dir(members[0]), sid(members[0])
        left = []
        for v in views:  # a shot is done when the renderer logged 'saved <file>'
            if keep_saved(members, v, tmp_of(members).replace('{view}', v), saved):
                n += 1
                extra = f' (+{len(members) - 1} copies)' if len(members) > 1 else ''
                print(f'[{n}] {s}.{v}{extra}  ({el:.0f}s elapsed, {el / n:.1f}s/shot)', flush=True)
            else:
                left.append(v)
        if left:
            retry.append(((members, left), bi))
    if retry:
        (first, _), rest = retry[0], [it for it, _ in retry[1:]]
        if len(batch) > 1 and not ok_exit:  # the first unfinished spot crashed the batch: alone, then the rest
            queue[:0] = [[first]] + ([rest] if rest else [])
        else:
            for members, views in [first] + rest:
                d, s = out_dir(members[0]), sid(members[0])
                for v in views:
                    n += 1
                    shutil.copyfile(log, os.path.join(d, f'{s}.{v}.fail.log'))
                    print(f'[{n}] FAILED {s}.{v} — see {d}/{s}.{v}.fail.log', file=sys.stderr, flush=True)
    os.remove(log)
    os.remove(lst)
