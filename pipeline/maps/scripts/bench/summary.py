#!/usr/bin/env python3
"""Summarise a bench run (scripts/bench/run.py output dir): per-phase seconds per shot, GPU busy share, peaks.

  scripts/bench/summary.py <out_dir> [--per-shot]

Phase groups: build = Python scene build (startup … xray_fill, render_setup); ae = auto-exposure pre-render
(its own Cycles sync); sync = main render from start to the first sample (objects, BVH, images, kernels);
pathtrace = sampling + denoise; post = save + saturation grade; overhead = process wall time not covered by
the script (Blender start/exit).
"""
import json, os, re, sys

out = sys.argv[1]
per_shot = '--per-shot' in sys.argv
BUILD = ['startup', 'sun_world', 'terrain_grass_scatter', 'grass_instancers', 'near_meshes', 'big_meshes',
         'far_landscape', 'far_meshes', 'far_trees', 'markers', 'lights', 'depsgraph', 'indoor_test',
         'camera_search', 'xray_fill', 'render_setup']


def parse(path):
    ph, rr, saved, cum, ae_end = {}, [], None, 0.0, None
    for line in open(path, errors='replace'):
        m = re.match(r'PROF (\S+) (-?[\d.]+)', line)
        if m:
            ph[m[1]] = ph.get(m[1], 0) + float(m[2])
            cum += float(m[2])
            if m[1] == 'ae_prerender':
                ae_end = cum  # PROF deltas chain from the script start, like the PROFR times
            continue
        m = re.match(r'PROFR ([\d.]+) (\S+)', line)
        if m:
            rr.append((float(m[1]), m[2]))
            continue
        m = re.match(r'saved .* ([\d.]+)s$', line.strip())
        if m:
            saved = float(m[1])
    # main render = the Cycles events after the AE pre-render's 'finished'
    if ae_end is None:
        ae_end = cum - ph.get('render', 0) - ph.get('grade', 0)
    t_build = ae_end - ph.get('ae_prerender', 0)
    main = [(t, c) for t, c in rr if t >= ae_end]
    first_sample = next((t for t, c in main if c == 'pathtrace'), None)
    fin = next((t for t, c in main if c == 'finished'), None)
    r = {'build': t_build, 'ae': ph.get('ae_prerender', 0)}
    if first_sample and fin:
        r['sync'] = first_sample - ae_end
        r['pathtrace'] = fin - first_sample
        r['post'] = ph.get('render', 0) - r['sync'] - r['pathtrace'] + ph.get('grade', 0)
    else:
        r['sync'], r['pathtrace'], r['post'] = 0, ph.get('render', 0), ph.get('grade', 0)
    return r, ph, saved


rows = [json.loads(l) for l in open(os.path.join(out, 'shots.jsonl'))]
run = json.load(open(os.path.join(out, 'run.json')))
tot = {}
detail = {}
n = 0
for r in rows:
    if not r['ok'] or r['view'] in ('batch', 'both'):  # multi-shot logs: only the throughput line applies
        continue
    g, ph, saved = parse(os.path.join(out, 'log', f"{r['id']}.{r['view']}.txt"))
    g['overhead'] = r['wall'] - (saved or r['wall'])
    g['wall'] = r['wall']
    for k, v in g.items():
        tot[k] = tot.get(k, 0) + v
    for k, v in ph.items():
        detail[k] = detail.get(k, 0) + v
    n += 1
    if per_shot:
        print(f"{r['id'][:44]:44} {r['view']:3} " + ' '.join(f'{k}={v:5.1f}' for k, v in g.items()))
gpu = [l.split(',') for l in open(os.path.join(out, 'gpu.csv')) if l.strip() and l[0].isdigit()]
util = [float(u) for u, _ in gpu]
vram = [float(m) for _, m in gpu]
print(f"{out}: {n}/{len(rows)} ok, jobs={run['jobs']}, samples={run['samples']}, run {run['total']:.0f}s = "
      f"{run['total'] / max(1, run.get('shots', len(rows))):.1f}s/shot (throughput)")
print('mean per shot: ' + '  '.join(f'{k} {v / max(1, n):.1f}' for k, v in tot.items()))
print('build detail:  ' + '  '.join(f'{k} {detail.get(k, 0) / max(1, n):.2f}' for k in BUILD if detail.get(k)))
if util:
    print(f'GPU busy (util>50%): {sum(u > 50 for u in util) / len(util) * 100:.0f}% of samples, mean util '
          f'{sum(util) / len(util):.0f}%, peak VRAM {max(vram) / 1024:.1f} GB, peak RSS '
          f"{max(r['rss_mb'] for r in rows) / 1024:.1f} GB")
