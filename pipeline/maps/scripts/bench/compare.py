#!/usr/bin/env python3
"""Compare two directories of shots (same file names): PSNR, SSIM (luminance, 8×8 box windows), max abs diff,
share of pixels off by more than 8/255, and a heat-map montage of the worst differences.

  $BPY scripts/bench/compare.py <dirA> <dirB> [--heat out.jpg]

Needs numpy (Blender's bundled Python has it: ~/opt/blender-5.3.0-linux-x64/5.3/python/bin/python3.13) and
ImageMagick `convert` to decode images.
"""
import glob, os, subprocess, sys
import numpy as np

a_dir, b_dir = sys.argv[1], sys.argv[2]
heat = sys.argv[sys.argv.index('--heat') + 1] if '--heat' in sys.argv else None


def load(p):
    w, h = map(int, subprocess.check_output(['identify', '-format', '%w %h', p]).split())
    raw = subprocess.check_output(['convert', p, '-depth', '8', 'rgb:-'])
    return np.frombuffer(raw, np.uint8).reshape(h, w, 3).astype(np.float64) / 255


def box(x, k=8):
    c = np.cumsum(np.cumsum(np.pad(x, ((1, 0), (1, 0))), 0), 1)
    return (c[k:, k:] - c[:-k, k:] - c[k:, :-k] + c[:-k, :-k]) / (k * k)


def ssim(x, y):
    C1, C2 = 0.01 ** 2, 0.03 ** 2
    mx, my = box(x), box(y)
    vx, vy, cxy = box(x * x) - mx * mx, box(y * y) - my * my, box(x * y) - mx * my
    return float(np.mean(((2 * mx * my + C1) * (2 * cxy + C2)) / ((mx * mx + my * my + C1) * (vx + vy + C2))))


names = sorted(os.path.basename(p) for p in glob.glob(os.path.join(a_dir, '*.*'))
               if p.endswith(('.png', '.jpg')) and os.path.exists(os.path.join(b_dir, os.path.basename(p))))
lum = np.array([0.2126, 0.7152, 0.0722])
res = []
for nm in names:
    A, B = load(os.path.join(a_dir, nm)), load(os.path.join(b_dir, nm))
    if A.shape != B.shape:
        print(f'{nm}: size differs {A.shape} vs {B.shape}')
        continue
    d = np.abs(A - B)
    mse = float(np.mean(d ** 2))
    psnr = 99.0 if mse == 0 else 10 * np.log10(1 / mse)
    s = ssim(A @ lum, B @ lum)
    off = float(np.mean(d.max(2) > 8 / 255) * 100)
    res.append((nm, psnr, s, float(d.max()) * 255, off, d.max(2)))
    print(f'{nm[:60]:60} PSNR {psnr:6.2f}  SSIM {s:.5f}  max {d.max() * 255:5.1f}  >8/255 {off:6.3f}%', flush=True)
if res:
    print(f"ALL: min PSNR {min(r[1] for r in res):.2f}  mean PSNR {np.mean([r[1] for r in res]):.2f}  "
          f"min SSIM {min(r[2] for r in res):.5f}  worst >8/255 {max(r[4] for r in res):.3f}%  ({len(res)} images)")
if heat and res:
    tmp = []
    for nm, *_, dm in sorted(res, key=lambda r: r[1])[:6]:  # worst 6 by PSNR: A | B | |A−B|×8
        p = heat + f'.{len(tmp)}.png'
        h, w = dm.shape
        raw = (np.clip(dm * 8, 0, 1) * 255).astype(np.uint8).tobytes()
        subprocess.run(['convert', '-size', f'{w}x{h}', '-depth', '8', 'gray:-', p], input=raw, check=True)
        tmp += [os.path.join(a_dir, nm), os.path.join(b_dir, nm), p]
    subprocess.run(['montage', *tmp, '-tile', '3x', '-geometry', '480x270+3+3', heat], check=True)
    for p in tmp[2::3]:
        os.remove(p)
