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



def rgb(file, size):
    """a picture scaled to size × size, linear 0-1"""
    raw = subprocess.run(['convert', file, '-alpha', 'off', '-resize', f'{size}x{size}!', '-depth', '8', 'rgb:-'],
                         capture_output=True, check=True).stdout
    return (np.frombuffer(raw, np.uint8).reshape(size, size, 3) / 255.0) ** 2.2


def lum(color):
    return color @ [0.2126, 0.7152, 0.0722]


def sample(color_map, gx, gy):
    """brightness of a 512 px colour map at landscape coordinates within its tile"""
    column, row = ((np.clip(g / ground_layers.TILE, 0, 0.999) * 512).astype(int) for g in (gx, gy))
    return color_map[row, column]


def layer_brightness(texture):
    """mean of the layer's texture; grass without one: the tint the renderer gives it"""
    if texture:
        return float(lum(rgb(f'public/assets3d/t/{texture}.webp', 64)).mean())
    return float(lum((np.array(ground_layers.GRASS_TINT) / 255) ** 2.2))


m = sys.argv[1]
os.chdir(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
d = json.load(open(f'public/data/{m}.json'))
w, layer = d['widget'], next((x for x in d['layers'] if x['id'] == 'map'), d['layers'][0])
far = json.load(open(f'scenes/{m}/_far.json'))['landscape']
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
        cm = sample(im, gx, gy) * 2.5 / 0.68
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
    mean = layer_brightness(tex[name]) * float(np.median(np.concatenate(shade[name])))
    target = min(0.42, 2.1 * float(np.median(x)) + 0.025)
    out[name] = round(max(0.08, target) / mean, 3)  # no layer darker than 0.08: trees and slopes shade it on the map
    print(f'{name:30} {len(x):6} cells, map {np.median(x):.3f}, texture {mean:.3f} → ×{out[name]}')
json.dump(out, open(f'public/data/{m}.ground.json', 'w'))
