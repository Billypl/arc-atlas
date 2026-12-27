"""Vertical scan around a spot for its floor label (called by blender_render.py when FLOORS=<dir> is set; no render).

  FLOORS=out/floors blender -b --factory-startup -P scripts/blender_render.py -- @list 64
  python3 scripts/floors.py out/floors <map>      # classify → public/data/<map>.floors.json

For each point of the spot: a 9 × 9 grid of downward rays (2 m apart) and a ring of 64 (12–40 m) to find the ground
around the building, and how many of 8 horizontal rays meet a wall within 25 m. Every hit is kept as [z rel. to the point (cm), top face?, kind t|s], so the classification
can be tuned without building the scenes again.
"""
import json, math, os, re
from mathutils import Vector

UP, DOWN = 45.0, 45.0  # m above / below the point
SKIP = re.compile(r'\|M_(Nature|Vegetation|Decal|Wires|Cables|Master|LightGeo|LightPortal|SplineThicken)|Snow|Foliage', re.I)

# machines and wrecks: their tops and the gaps under them are no floors
MACHINE = re.compile(r'Substation_01_A|RooftopAdd|Transformer|Vehicle|Wreck|Truck|Car_|Bus_|Tank', re.I)


def built(ob, fi):
    """is the face that was hit part of a building (by its own material: one mesh mixes walls, ivy and decals)"""
    if MACHINE.search(ob.name):
        return False
    me = ob.data
    if not me.materials or not 0 <= fi < len(me.polygons):
        return True
    m = me.materials[min(me.polygons[fi].material_index, len(me.materials) - 1)]
    return not (m and SKIP.search(m.name))


def column(cast, x, y, z0, terrain, solids):
    o, left, out = Vector((x, y, z0 + UP)), UP + DOWN, []
    for _ in range(200):
        ok, loc, nrm, fi, ob, _ = cast(o, Vector((0, 0, -1)), left)
        if not ok:
            break
        left -= (o.z - loc.z) + 0.02
        o = loc - Vector((0, 0, 0.02))
        name = ob.original.name
        if name in terrain:
            out.append([round((loc.z - z0) * 100), 1, 't'])  # go on: tunnels lie under the terrain
        elif name in solids and built(ob.original, fi):
            out.append([round((loc.z - z0) * 100), int(nrm.z < -0.5), 's'])  # mirrored winding: top faces point down
        if left <= 0:
            break
    return out


def walls(cast, c, terrain, solids):
    n = 0
    for k in range(8):
        d = Vector((math.cos(k / 4 * math.pi), math.sin(k / 4 * math.pi), 0))
        o, left = c + Vector((0, 0, 1.2)), 25.0
        for _ in range(100):
            ok, loc, _, fi, ob, _ = cast(o, d, left)
            if not ok:
                break
            name = ob.original.name
            if name in terrain or name in solids and built(ob.original, fi):
                n += 1
                break
            left -= (loc - o).length + 0.05
            o = loc + d * 0.05
            if left <= 0:
                break
    return n


def scan(cast, b, points, terrain, solids, path):
    res = []
    for p in points:
        c = b(p[:3])
        grid = [column(cast, c.x + 2 * i, c.y + 2 * j, c.z, terrain, solids) for i in range(-4, 5) for j in range(-4, 5)]
        ring = [column(cast, c.x + r * math.cos(a / 16 * 2 * math.pi), c.y + r * math.sin(a / 16 * 2 * math.pi), c.z,
                       terrain, solids) for r in (12, 20, 30, 40) for a in range(16)]
        res.append({'p': p[:3], 'grid': grid, 'ring': ring, 'walls': walls(cast, c, terrain, solids)})
    os.makedirs(os.path.dirname(path), exist_ok=True)
    json.dump(res, open(path, 'w'))
    print(f'floors: {len(points)} points → {path}', flush=True)
