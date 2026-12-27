"""Brightness of the ground paint layers on every map.

    <blender>/5.3/python/bin/python3 scripts/ground_albedo.py <Map>     (needs numpy)   → public/data/<Map>.ground.json

The layer textures come out far too dark or alike: the game tints them in the landscape material, whose graph is not in
the cook. The in-game map image does show which layer is bright (beach) or dark (forest floor): where a layer is painted
nearly alone, take the median luminance of the map image there and scale the layer's texture to it.
Output {layer: gain for the texture}. Map luminance → albedo (2.1·L + 0.025, at most 0.42) was chosen by eye on Riven Tides.
"""
import hashlib
import json
import os
import re
import struct
import subprocess
import sys

import numpy as np

import ground_layers

m = sys.argv[1]
os.chdir(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
d = json.load(open(f'public/data/{m}.json'))
w, layer = d['widget'], next((x for x in d['layers'] if x['id'] == 'map'), d['layers'][0])
far = json.load(open(f'scenes/{m}/_far.json'))['landscape']
rgb = lambda f, n: (np.frombuffer(subprocess.run(['convert', f, '-alpha', 'off', '-resize', f'{n}x{n}!', '-depth', '8', 'rgb:-'], capture_output=True,
                                                 check=True).stdout, np.uint8).reshape(n, n, 3) / 255.0) ** 2.2
lum = lambda a: a @ [0.2126, 0.7152, 0.0722]
img, r = lum(rgb(f"public/maps/{layer['texture']}.webp", 2048)), layer.get('rect') or [0, 0, 1, 1]
cells, tex, shade, cmaps, baked = {}, {}, {}, {}, False
for c in far:
    h = hashlib.sha1(f"{c['pkg']}|{c['proxy']}".lower().encode()).hexdigest()[:16]
    if not os.path.exists(f'public/assets3d/l/{h}.w.bin'):
        continue
    meta, b, M = json.load(open(f'public/assets3d/l/{h}.json')), open(f'public/assets3d/l/{h}.w.bin', 'rb').read(), c['matrix']
    n, k = struct.unpack('II', b[:8])
    if not k:
        continue
    P = ground_layers.stack([l['name'] for l in meta['layers']], np.frombuffer(b, np.uint8, n * n * k, 8).reshape(k, n, n)[:, 4::8, 4::8])
    g = np.arange(n)[4::8] * int(re.search(r'_(\d+)_-?\d+_-?\d+_\d+(@.*)?$', c['proxy'])[1]) / (n - 1)
    X, Y = np.meshgrid(g * M[0] + M[12], g * M[5] + M[13])
    u, v = ((X - w['pos'][0]) / w['size'][0] - r[0]) / r[2], ((Y - w['pos'][1]) / w['size'][1] - r[1]) / r[3]
    ok = (u > 0.01) & (u < 0.99) & (v > 0.01) & (v < 0.99)
    cm = np.ones(X.shape)
    t = re.search(r'_x(\d+)_y(\d+)', meta.get('color') or '')
    if t:  # the renderer multiplies the layers by the colour map and GROUND_GAIN
        im = cmaps.setdefault(meta['color'], None)
        if im is None:
            im = cmaps[meta['color']] = lum(rgb(f"public/assets3d/t/{meta['color']}.webp", 512))
        o = ground_layers.ORIGIN.get(m, (0, 0))
        gx, gy = np.meshgrid(*[np.arange(n)[4::8] + meta['sectionBase'][a] - (int(t[a + 1]) + o[a]) * ground_layers.TILE for a in (0, 1)])
        cm = im[(np.clip(gy / ground_layers.TILE, 0, 0.999) * 512).astype(int), (np.clip(gx / ground_layers.TILE, 0, 0.999) * 512).astype(int)] * 2.5 / 0.68
        baked = True
    for i, l in enumerate(meta['layers']):
        s = ok & (P[i] > 200)
        tex[l['name']] = l.get('texture')
        shade.setdefault(l['name'], []).append(cm[s])
        cells.setdefault(l['name'], []).append(img[(v[s] * 2047).astype(int), (u[s] * 2047).astype(int)])
out = {}
for name, x in cells.items():
    x = np.concatenate(x)
    grass = 'Grass' in name and not tex[name]
    if len(x) < 40 or not (tex[name] or grass):
        continue
    mean = float(lum((np.array(ground_layers.GRASS_TINT) / 255) ** 2.2) if grass else lum(rgb(f'public/assets3d/t/{tex[name]}.webp', 64)).mean())
    mean *= float(np.median(np.concatenate(shade[name])))
    target = min(0.42, 2.1 * float(np.median(x)) + 0.025)
    out[name] = round(max(0.08, target) / mean, 3)  # no layer darker than 0.08: trees and slopes shade it on the map
    print(f'{name:30} {len(x):6} cells, map {np.median(x):.3f}, texture {mean:.3f} → ×{out[name]}')
json.dump(out, open(f'public/data/{m}.ground.json', 'w'))
