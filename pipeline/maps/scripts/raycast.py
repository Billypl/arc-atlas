"""Fast stand-in for scene.ray_cast(depsgraph, origin, direction, distance) in blender_render.py.

scene.ray_cast walks every object instance of the depsgraph for each ray (~70 000 with the grass and tree
instancers: ~18 ms per ray, thousands of rays per shot in the camera search and x-ray). Caster collects the mesh
instances once per depsgraph state into numpy bounding spheres; a ray tests all spheres at once and only the
ones it passes through, nearest first, against a local-space BVHTree of their mesh (built lazily, kept across the
spots of a batch while the mesh lives). Same result tuple as scene.ray_cast: (hit, location, normal, index, object,
matrix), with the object being the original (callers only read .original / .name / .type / .data of it).
"""
import math
import numpy as np
from mathutils import Vector
from mathutils.bvhtree import BVHTree

_trees = {}  # mesh key → (BVHTree or None, local centre, local radius)


def _key(ob):
    o = ob.original
    if o.modifiers or o.data is None:
        return ('ob', o.as_pointer())
    return ('me', o.data.as_pointer())


def forget(obs):
    """objects whose evaluated mesh changed (a modifier setting): rebuild their trees"""
    for ob in obs:
        _trees.pop(_key(ob), None)


def drop_cache():
    """call when meshes may have been freed (end of a spot purges unused ones; their pointers can be reused)"""
    _trees.clear()


CELL = 16.0  # m


def _spheres(C, R2, o, d, dist):
    """which spheres (centres C, squared radii R2) the segment o + t·d, 0 ≤ t ≤ dist meets; their entry t"""
    v = C - o
    t = v @ d
    h2 = R2 - (np.einsum('ij,ij->i', v, v) - t * t)
    h = np.sqrt(np.maximum(h2, 0))
    return (h2 >= 0) & (t - h <= dist) & (t + h >= 0), t - h


class Caster:
    def __init__(self, dg):
        self.dg = dg
        keys, origs, mats, cs, rs = [], [], [], [], []
        for inst in dg.object_instances:
            ob = inst.object
            if ob.type != 'MESH' or not ob.original.visible_camera:  # shadow-only light blockers, cut twins
                continue
            k = _key(ob)
            ent = _trees.get(k)
            if ent is None:
                if not len(ob.data.polygons):  # no faces (the instancers' own point clouds): never hit
                    ent = _trees[k] = [None, None, 0.0, None]
                else:
                    bb = [Vector(c) for c in ob.bound_box]
                    lo = Vector((min(c.x for c in bb), min(c.y for c in bb), min(c.z for c in bb)))
                    hi = Vector((max(c.x for c in bb), max(c.y for c in bb), max(c.z for c in bb)))
                    ent = _trees[k] = [False, (lo + hi) / 2, (hi - lo).length / 2, None]
            if ent[1] is None:
                continue
            if ent[0] is False:  # the tree gets built from an object of this depsgraph (one of the eye view can be
                ent[3] = ob.original  # hidden in the top view)
            M = inst.matrix_world.copy()
            keys.append(k)
            origs.append(ob.original)
            mats.append(M)
            c = M @ ent[1]
            sc = max(M.col[0].xyz.length, M.col[1].xyz.length, M.col[2].xyz.length)
            cs.append(c)
            rs.append(ent[2] * sc + 1e-4)
        self.keys, self.origs, self.mats = keys, origs, mats
        self.inv = [None] * len(mats)
        self.C = np.array(cs, np.float64).reshape(-1, 3)
        self.R2 = np.array(rs, np.float64) ** 2
        self.on = np.ones(len(keys), bool)
        self.n = len(keys)
        # two levels: instances grouped by a CELL m grid of their centres (one bounding sphere per cell); big ones
        # (radius > CELL) stay single. A ray tests the cells and the big ones, then the members of the cells it meets
        R = np.sqrt(self.R2)
        big = R > CELL
        cell = np.floor(self.C / CELL).astype(np.int64)
        small = np.nonzero(~big)[0]
        order = small[np.lexsort((cell[small, 2], cell[small, 1], cell[small, 0]))]
        cs = cell[order]
        cuts = np.nonzero(np.any(np.diff(cs, axis=0) != 0, axis=1))[0] + 1 if len(order) else np.zeros(0, int)
        groups = np.split(order, cuts) if len(order) else []
        gc, gr = [], []
        for g in groups:
            cc = (cell[g[0]] + 0.5) * CELL
            gc.append(cc)
            gr.append(np.max(np.linalg.norm(self.C[g] - cc, axis=1) + R[g]))
        self.groups = [np.asarray(g) for g in groups] + [np.array([i]) for i in np.nonzero(big)[0]]
        self.GC = np.array(gc + [self.C[i] for i in np.nonzero(big)[0]], np.float64).reshape(-1, 3)
        self.GR2 = np.array(gr + [R[i] for i in np.nonzero(big)[0]], np.float64) ** 2

    def hide(self, ob):
        """an object was hidden (hide_viewport) after this caster was built"""
        p = ob.original.as_pointer()
        for i, o in enumerate(self.origs):
            if o.as_pointer() == p:
                self.on[i] = False

    def _tree(self, i):
        ent = _trees[self.keys[i]]
        if ent[0] is False:
            ob = ent[3]
            ent[0] = BVHTree.FromObject(ob, self.dg)
        return ent[0]

    def ray_cast(self, origin, direction, distance=1.70141e+38):
        d = Vector(direction).normalized()
        o = Vector(origin)
        dn = np.array(d, np.float64)
        on = np.array(o, np.float64)
        gi = np.nonzero(_spheres(self.GC, self.GR2, on, dn, distance)[0])[0]
        if not len(gi):
            return False, Vector(), Vector(), -1, None, None
        idx = self.groups[gi[0]] if len(gi) == 1 else np.concatenate([self.groups[g] for g in gi])
        ok, tin = _spheres(self.C[idx], self.R2[idx], on, dn, distance)
        ok &= self.on[idx]
        idx, tin = idx[ok], tin[ok]
        if not len(idx):
            return False, Vector(), Vector(), -1, None, None
        srt = np.argsort(tin, kind='stable')
        idx, tin = idx[srt], tin[srt]
        best, bi, bres = distance, -1, None
        for j, i in enumerate(idx):
            if tin[j] > best:
                break
            tr = self._tree(i)
            if tr is None:
                continue
            inv = self.inv[i]
            if inv is None:
                inv = self.inv[i] = self.mats[i].inverted_safe()
            lo = inv @ o
            ld = inv.to_3x3() @ d
            s = ld.length
            if s == 0:
                continue
            loc, nrm, fi, dist = tr.ray_cast(lo, ld / s, best * s)
            if loc is None:
                continue
            wd = dist / s
            if wd < best:
                best, bi, bres = wd, i, (loc, nrm, fi)
        if bi < 0:
            return False, Vector(), Vector(), -1, None, None
        M = self.mats[bi]
        loc, nrm, fi = bres
        wn = (self.inv[bi].to_3x3().transposed() @ nrm).normalized()
        return True, M @ loc, wn, fi, self.origs[bi], M
