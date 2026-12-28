#!/usr/bin/env python3
"""Render benchmark: run blender_render.py over a scene list with PROF=1, record per-shot wall time, peak RSS
and GPU utilisation / VRAM, write logs + images to <out>/ and a summary (see summary.py).

  scripts/bench/run.py <list.txt> <out_dir> [--views eye,top|both] [--jobs N] [--samples 64] [--ext png] [--script P]

--views both: one process per spot renders both views (counted as 2 shots in the throughput).
--batch K (with --views both): one process renders K consecutive spots of the list (blender_render.py @list).

Extra env (renderer knobs) passes through. Images: <out>/<id>.<view>.<ext>, logs: <out>/log/<id>.<view>.txt,
per-shot records: <out>/shots.jsonl, GPU samples: <out>/gpu.csv. Uses the monotonic clock (WSL2's wall clock
jumps back by seconds).
"""
import argparse, json, os, subprocess, sys, time

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', '..'))
BLENDER = os.environ.get('BLENDER', os.path.expanduser('~/opt/blender-5.3.0-linux-x64/blender'))

ap = argparse.ArgumentParser()
ap.add_argument('list')
ap.add_argument('out')
ap.add_argument('--views', default='eye,top')
ap.add_argument('--jobs', type=int, default=1)
ap.add_argument('--samples', default='64')
ap.add_argument('--ext', default='png')
ap.add_argument('--script', default='scripts/blender_render.py')
ap.add_argument('--batch', type=int, default=0)
a = ap.parse_args()

scenes = [l.strip() for l in open(a.list) if l.strip()]
os.makedirs(os.path.join(a.out, 'log'), exist_ok=True)
shots = [(sc, v) for sc in scenes for v in a.views.split(',')]
if a.batch:
    shots = [(scenes[i:i + a.batch], 'batch') for i in range(0, len(scenes), a.batch)]
env = dict(os.environ, PROF='1')

gpu = subprocess.Popen(['nvidia-smi', '--query-gpu=utilization.gpu,memory.used', '--format=csv,noheader,nounits',
                        '-lms', '250'], stdout=open(os.path.join(a.out, 'gpu.csv'), 'w'), stderr=subprocess.DEVNULL)
rec = open(os.path.join(a.out, 'shots.jsonl'), 'w')


def batch_picture(scene):
    """where Blender writes the pictures of a spot; {view} stays for eye / top"""
    return os.path.join(os.path.abspath(a.out), os.path.basename(scene)[:-5] + '.{view}.' + a.ext)


t_start = time.monotonic()
running = {}  # pid → (shot, start, popen)
todo = list(shots)
done = 0
try:
    while todo or running:
        while todo and len(running) < a.jobs:
            sc, v = todo.pop(0)
            if v == 'batch':
                sid = f'batch{len(todo):03d}'
                lst = os.path.join(os.path.abspath(a.out), 'log', sid + '.list')
                with open(lst, 'w') as f:
                    for x in sc:
                        f.write(f'{x} both {batch_picture(x)}\n')
                log = open(os.path.join(a.out, 'log', f'{sid}.txt'), 'w')
                p = subprocess.Popen([BLENDER, '-b', '--factory-startup', '-P', a.script, '--', '@' + lst, a.samples],
                                     cwd=ROOT, env=env, stdout=log, stderr=subprocess.STDOUT)
                running[p.pid] = ((sid, v, [batch_picture(x) for x in sc]), time.monotonic(), p)
                continue
            sid = os.path.basename(sc)[:-5]
            img = os.path.join(os.path.abspath(a.out), f'{sid}.{{view}}.{a.ext}' if v == 'both' else f'{sid}.{v}.{a.ext}')
            log = open(os.path.join(a.out, 'log', f'{sid}.{v}.txt'), 'w')
            p = subprocess.Popen([BLENDER, '-b', '--factory-startup', '-P', a.script, '--', sc, v,
                                  img, a.samples], cwd=ROOT, env=env, stdout=log, stderr=subprocess.STDOUT)
            running[p.pid] = ((sid, v, img), time.monotonic(), p)
        pid, status, ru = os.wait4(-1, 0)
        if pid not in running:
            continue
        (sid, v, img), st, p = running.pop(pid)
        p.returncode = os.waitstatus_to_exitcode(status)
        done += 1
        r = dict(id=sid, view=v, wall=round(time.monotonic() - st, 2), start=round(st - t_start, 2),
                 rss_mb=round(ru.ru_maxrss / 1024), cpu_s=round(ru.ru_utime + ru.ru_stime, 1),
                 ok=p.returncode == 0 and all(os.path.exists(i.replace('{view}', w)) for w in ('eye', 'top')
                                              for i in (img if isinstance(img, list) else [img]))
                 if v in ('both', 'batch') else p.returncode == 0 and os.path.exists(img))
        rec.write(json.dumps(r) + '\n')
        rec.flush()
        print(f"[{done}/{len(shots)}] {sid[:50]}.{v} {r['wall']}s {'ok' if r['ok'] else 'FAILED'}", flush=True)
finally:
    gpu.terminate()
    total = time.monotonic() - t_start
    n_shots = sum(2 * len(sc) if v == 'batch' else 2 if v == 'both' else 1 for sc, v in shots)
    json.dump(dict(total=round(total, 1), shots=n_shots, jobs=a.jobs, samples=a.samples),
              open(os.path.join(a.out, 'run.json'), 'w'))
print(f'total {total:.0f}s for {n_shots} shots = {total / n_shots:.1f}s/shot')
