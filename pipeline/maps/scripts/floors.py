#!/usr/bin/env python3
"""Floor labels from the vertical scans of floors_scan.py.

  python3 scripts/floors.py <scan dir> <map>      # → public/data/<map>.floors.json and, with the unsure ones, cache/
  python3 scripts/floors.py <scan dir> <map> -v   # also print every spot

Per spot: one entry per cluster of points (12 m), the biggest first; clusters with floors before outdoor ones.
Floor 1 = the floor level with the ground around the building, below it basements (B1 …); roofs are drawn but not
counted. Everything is measured from the game's geometry; the game itself has no floor numbers. Points on stairs or
ledges that match no floor get no label rather than a guess. A roof without walls (a bridge) is outdoors. Where the
ground around gives no clear level (halls inside the dam), it is taken from a neighbour in the building (share_ground);
without one ('gr' false) floors are counted from the lowest.
"""
import glob, json, math, os, sys
from statistics import median

HEAD = 190        # cm of clearance that makes a surface walkable
SAME = 35         # cm: half window of one floor
APART = 250       # cm: two floors are at least this far apart
SPLIT = 1200      # cm between two floors: the lower ones belong to something else (a gallery deep in the dam)
LEVEL = 150       # cm: two spots mean the same ground when their floors are this close in height
BUILDING = 2500   # cm between spots of one building
BENEATH = 1000    # cm on the map: a spot this close and up to DEEP lower is under the same roof
DEEP = 2000       # cm
COVER = 0.2       # share of the 9 m × 9 m grid a floor must fill


def walkable(col):
    """[(z, open to the sky, terrain)] of a column (hits top to bottom)"""
    out, prev = [], None
    for z, top, kind in col:
        if top and (prev is None or prev - z >= HEAD):
            out.append((z, prev is None, kind == 't'))
        prev = z
    return out


def near_level(cols, z0):
    """the walkable surfaces within SAME of z0: (median z, share of all columns, share open to the sky, share terrain)"""
    hit = [w for col in cols for w in [next((x for x in col if abs(x[0] - z0) <= SAME), None)] if w]
    if not hit:
        return None
    return median(h[0] for h in hit), len(hit) / len(cols), sum(h[1] for h in hit) / len(hit), sum(h[2] for h in hit) / len(hit)


def clusters(pts):
    """points within 12 m of each other (chained) share a building"""
    left, out = list(pts), []
    while left:
        c = [left.pop()]
        for a in c:
            m = [b for b in left if (a['p'][0] - b['p'][0]) ** 2 + (a['p'][1] - b['p'][1]) ** 2 <= 1200 ** 2]
            c += m
            left = [b for b in left if b not in m]
        out.append(c)
    return out


def stack(pts):
    """floors around a cluster of points, from the bottom up (z in cm, absolute). A level counts when it fills COVER
    of the grid around at least one of the points"""
    for p in pts:
        p['w'] = [[(p['p'][2] + z, o, t) for z, o, t in walkable(col)] for col in p['grid']]
    cand = []
    for p in pts:
        for z0 in {round(z / 10) * 10 for col in p['w'] for z, *_ in col}:
            r = near_level(p['w'], z0)
            if r and r[1] >= COVER:
                cand.append(r)
    levels = []
    for z, cover, opn, terr in sorted(cand, key=lambda r: -r[1]):
        if all(abs(z - l['z']) >= APART for l in levels):
            levels.append({'z': z, 'open': opn, 'terrain': terr})
    return sorted(levels, key=lambda l: l['z'])


def place(p):
    """what one point stands on: (z, under a roof, walls around, terrain) from the 3 × 3 columns around it"""
    mid = [p['w'][i * 9 + j] for i in (3, 4, 5) for j in (3, 4, 5)]
    under = [x for col in mid for x in col if p['p'][2] - 260 <= x[0] <= p['p'][2] + 60]
    if not under:
        return None
    # the surface right under the point, unless it is small (a table top): then the one most columns share
    same = lambda z: [x for x in under if abs(x[0] - z) <= SAME]
    top = max(x[0] for x in under)
    z = top if len(same(top)) >= 3 else max({x[0] for x in under}, key=lambda z: (len(same(z)), z))
    own = same(z)
    return z, sum(x[1] for x in own) / len(own) < 0.5, p['walls'] >= 5, sum(x[2] for x in own) / len(own) > 0.5


def ground(pts):
    """heights of the ground around the building: columns of the ring with nothing walkable under their top"""
    out = []
    for p in pts:
        for col in p['ring']:
            w = walkable(col)
            if len(w) == 1 and w[0][1]:
                out.append(p['p'][2] + w[0][0])
    return out


def classify(pts, near):
    """one cluster → {'levels': [[height above floor 1 (m), number | 'roof', points on it]], 'of': floors, 'gr': floor 1
    is at ground level, 'out' / 'cov': points outdoors / on bare ground under a roof, 'n': points}.
    near: the points of the whole building (any spot), for one common ground level"""
    lv = [dict(l, on=0, floor=l['open'] < 0.5) for l in stack(pts)]
    res = {'n': len(pts), 'out': 0, 'cov': 0}
    for p in pts:
        w = place(p)
        if w is None:  # in a tree, on a ledge: outdoors unless there are walls around
            res['out'] += p['walls'] < 5
            continue
        z, roof, walls, terr = w
        if terr:
            res['cov' if roof and walls else 'out'] += 1
            continue
        # its floor, also from a platform or a step on it (less than the height of a room)
        l = min((l for l in lv if -100 <= z - l['z'] < APART), key=lambda l: abs(z - l['z']), default=None)
        below = any(x['floor'] and 100 < z - x['z'] <= SPLIT and not x['terrain'] > 0.5 for x in lv)
        if not (roof and walls) and not below:
            res['out'] += 1
            continue
        if l is None:  # a shed, a small room: less than COVER
            l = {'z': z, 'open': 0.0, 'terrain': 0.0, 'on': 0}
            lv = sorted(lv + [l], key=lambda l: l['z'])
        l['floor'] = l.get('floor') or (roof and walls)
        l['on'] += 1
    on = [k for k, l in enumerate(lv) if l['on']]
    if sum(l['on'] for l in lv) < res['out'] + res['cov']:  # scattered around, a few on some platform
        res['out'] += sum(l['on'] for l in lv)
        return res
    if not on:
        return res
    # bare ground under a building (crawl space, slope) is no floor
    lv = [l for l in lv if l['on'] or not (l['terrain'] > 0.5 and l['floor'])]
    on = [k for k, l in enumerate(lv) if l['on']]
    a, b = on[0], on[-1]
    while a > 0 and lv[a]['z'] - lv[a - 1]['z'] <= SPLIT:
        a -= 1
    while b < len(lv) - 1 and (lv[b + 1]['z'] - lv[b]['z'] <= SPLIT or not lv[b + 1]['floor']):
        b += 1
        if not lv[b]['floor'] and lv[b]['open'] > 0.8:
            break  # the open sky over it: the roof
    lv = lv[a:b + 1]
    floors = [l for l in lv if l['floor']]
    if not floors:
        res['out'] += sum(l['on'] for l in lv)
        return res
    g = ground(near)
    hit = [sum(abs(x - l['z']) <= LEVEL for x in g) for l in floors]
    # ground level only where a good part of the surroundings agrees; else count from the lowest floor
    res['gr'] = max(hit) >= 0.25 * max(len(g), 1) and len(g) >= 0.25 * sum(len(p['ring']) for p in near)
    base = hit.index(max(hit)) if res['gr'] else 0
    for k, l in enumerate(floors):
        l['no'] = k - base + 1 if k >= base else f'B{base - k}'
    top = next((l for l in lv if not l['floor'] and l['z'] > floors[-1]['z']), None)
    lv = [l for l in lv if l['floor'] or l['on'] or l is top]  # one roof line; lower roofs only with a point on them
    z1 = floors[base]['z']
    return dict(res, of=len(floors) - base, z1=z1,
                levels=[[round((l['z'] - z1) / 100, 1), l.get('no', 'roof'), l['on']] for l in lv])


def around(points, every):
    """the points of the whole building"""
    return [q for q in every if any(abs(q['p'][2] - p['p'][2]) <= SPLIT and math.dist(q['p'][:2], p['p'][:2]) <= BUILDING
                                    for p in points)]


def renumbered(group, known):
    """the group counted from the floor 1 of a neighbour; None when it has no floor at that height"""
    height = lambda level: group['z1'] + level[0] * 100
    floors = [l for l in group['levels'] if l[1] != 'roof']
    base = next((k for k, l in enumerate(floors) if abs(height(l) - known['z1']) <= LEVEL), None)
    if base is None:
        return None
    z1 = height(floors[base])
    number = {l[0]: k - base + 1 if k >= base else f'B{base - k}' for k, l in enumerate(floors)}
    levels = [[round((height(l) - z1) / 100, 1), number.get(l[0], 'roof'), l[2]] for l in group['levels']]
    return dict(group, gr=known['gr'], of=len(floors) - base, z1=z1, levels=levels)


def adopted(group, known):
    """the known neighbour's floors with this group's points on them: for a spot that sees too little of the building.
    None when some of its points stand on none of those floors, or under the open sky"""
    if any(on and number == 'roof' for _, number, on in group['levels']):
        return None
    here = [(group['z1'] + height * 100, on) for height, _, on in group['levels'] if on]
    levels = [[height, number, 0] for height, number, _ in known['levels']]
    for z, on in here:
        level = min(levels, key=lambda l: abs(known['z1'] + l[0] * 100 - z))
        if abs(known['z1'] + level[0] * 100 - z) > SAME * 2 or level[1] == 'roof':
            return None
        level[2] += on
    return dict(group, gr=known['gr'], of=known['of'], z1=known['z1'], levels=levels)


def share_ground(measured):
    """[(points, group)]: a group that could not tell the ground takes it from the nearest one in the same building
    that could. Neighbours in one hall would otherwise count from different floors. Repeated, so it spreads through
    a big building. Changes the list."""
    todo = [k for k, (_, g) in enumerate(measured) if 'levels' in g and not g['gr']]
    sources = [k for k, (_, g) in enumerate(measured) if g.get('gr')]
    while sources and todo:
        found = []
        for k in todo:
            points, group = measured[k]
            by_distance = sorted((distance(points, measured[s][0]), s) for s in sources)
            near = [measured[s][1] for d, s in by_distance if d <= BUILDING]
            better = next((r for known in near if (r := renumbered(group, known) or adopted(group, known))), None)
            if better:
                measured[k] = (points, better)
                found.append(k)
        sources, todo = found, [k for k in todo if k not in found]


def standing(group):
    """[(height in cm, number)] of the floors with points on them"""
    return [(group['z1'] + height * 100, number) for height, number, on in group['levels'] if on and number != 'roof']


def disagree(group, other):
    """on the same height, but not on the same floor number"""
    return any(number != other_number and abs(z - other_z) <= SAME * 2
               for z, number in standing(group) for other_z, other_number in standing(other))


def contradicted(measured):
    """groups whose number differs from a neighbour's: no label is better than a wrong one. The one at odds with the
    most neighbours goes first, so one outlier doesn't take a whole building with it"""
    groups = [(points, g) for points, g in measured if 'levels' in g]
    conflicts = {k: {j for j, (others, h) in enumerate(groups)
                     if j != k and disagree(g, h) and distance(points, others) <= BUILDING}
                 for k, (points, g) in enumerate(groups)}
    out = []
    while any(conflicts.values()):
        worst = max(conflicts, key=lambda k: (len(conflicts[k]), not groups[k][1]['gr']))
        for k in conflicts.pop(worst):
            conflicts[k].discard(worst)
        out.append(groups[worst][1])
    return out


def undercut(measured):
    """groups counted from their lowest floor although a neighbour stands on a floor below that one: the scan did not
    see how far down the building goes, so all their numbers are too small"""
    groups = [(points, g) for points, g in measured if 'levels' in g]
    out = []
    for points, g in groups:
        lowest = g['z1'] + min(height for height, *_ in g['levels']) * 100
        below = [others for others, h in groups if any(APART <= lowest - z <= DEEP for z, _ in standing(h))]
        beside = any(math.dist(p['p'][:2], q['p'][:2]) <= BENEATH for others in below for p in points for q in others)
        if beside and not g['gr']:
            out.append(g)
    return out


def distance(points, others):
    """cm between the nearest two on the map; endless when no two are within SPLIT in height"""
    return min((math.dist(p['p'][:2], q['p'][:2]) for p in points for q in others if abs(p['p'][2] - q['p'][2]) <= SPLIT),
               default=math.inf)


def describe(g):
    """one group of points, for -v"""
    ground_known = 'G' if g.get('gr') else '-'
    return f"{g['n']} pts, {g['out']} out, {g['cov']} covered, {g.get('of')} floors {ground_known} {g.get('levels')}"


if __name__ == '__main__':
    src, mid = sys.argv[1:3]
    res = {}
    spots = {os.path.basename(f)[:-5]: json.load(open(f)) for f in sorted(glob.glob(f'{src}/*.json'))}
    every = [p for ps in spots.values() for p in ps]
    measured = [(c, classify(c, around(c, every))) for ps in spots.values() for c in clusters(ps)]
    share_ground(measured)
    unsure = {id(g) for g in contradicted(measured) + undercut(measured)}
    groups = {id(p): g for c, g in measured for p in c}
    for sid, ps in spots.items():
        m = list({id(g): g for g in (groups[id(p)] for p in ps)}.values())
        m.sort(key=lambda g: ('levels' not in g, -g['n']))
        m = [g for g in m if 'levels' in g or g['out'] or g['cov']]
        if m:
            res[sid] = m
        if '-v' in sys.argv:
            print(sid[:45], ' || '.join(describe(g) for g in m) or 'unknown')
    root = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..')
    save = lambda spots, path: json.dump(spots, open(f'{root}/{path}/{mid}.floors.json', 'w'), separators=(',', ':'))
    save(res, 'cache')  # all of them, for sections.py
    sure = {sid: [g for g in m if id(g) not in unsure] for sid, m in res.items()}
    save({sid: m for sid, m in sure.items() if m}, 'public/data')
    print(f'{len(res)} spots, {len(unsure)} groups of points without a label: their neighbours contradict them')
