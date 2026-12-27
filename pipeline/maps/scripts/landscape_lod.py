#!/usr/bin/env python3
"""Decimated landscape for the far background: public/assets3d/l/<hash>.bin → <hash>.lo.bin

    python3 scripts/landscape_lod.py [step=4]

.lo.bin = [u32 n][f32 x, y, z] * n * n — every <step>-th vertex of the proxy grid (plus the last row/column),
still in the proxy's local quad space.
"""
import math
import struct
import sys
from pathlib import Path

L = Path(__file__).resolve().parent.parent / "public/assets3d/l"
step = int(sys.argv[1]) if len(sys.argv) > 1 else 4
done = 0
for f in sorted(L.glob("*.bin")):
    if f.name.endswith((".lo.bin", ".w.bin")):
        continue
    dst = f.with_suffix(".lo.bin")
    if dst.exists() and dst.stat().st_mtime >= f.stat().st_mtime:
        continue
    b = f.read_bytes()
    nv = struct.unpack_from("<I", b, 0)[0]
    side = math.isqrt(nv)
    pos = struct.unpack_from(f"<{nv * 3}f", b, 8)
    picks = list(range(0, side, step))
    if picks[-1] != side - 1:
        picks.append(side - 1)
    out = [struct.pack("<I", len(picks))]
    for y in picks:
        for x in picks:
            i = (y * side + x) * 3
            out.append(struct.pack("<3f", *pos[i:i + 3]))
    dst.write_bytes(b"".join(out))
    done += 1
print(f"{done} decimated proxies")
