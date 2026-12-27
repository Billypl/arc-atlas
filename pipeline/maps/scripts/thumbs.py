# Object thumbnails for the viewer's tooltips: each group's game model alone, studio-lit, on a transparent background.
#
#   blender -b --factory-startup -P scripts/thumbs.py -- scenes/_thumbs/thumbs.json public/thumbs [samples=32] [group id …]
#
# Input: the manifest from scripts/thumb_list.py ({group id: {parts: [{mesh, matrix}]}}) and the meshes exported to
# public/assets3d (exporter meshes + matparams). Output: <out>/<group id>.webp (SIZE px, default 256) and
# <out>/index.json, the list of ids that have a picture (the viewer reads it instead of probing for files).
# Env: SIZE, DEVICE (CUDA), YAW / PITCH (degrees of the three-quarter view), PROBE (64 px side probes, 0 = off),
# EXPOSURE (-0.5), AMBIENT (0.9), NMAP=1
# (normal maps; off: the rebuilt NOX normals give blotchy dark patches up close), CULL=0 (two-sided faces),
# FORCE=1 (redo existing files).
#
# Mesh and material loading is a trimmed copy of blender_render.py (that script builds a spot scene on import, so
# it cannot be imported): base colour, normal map, prop tint swatches, decals, glass and glowing bulbs. No world
# colour (lidar) tint, fog or cut-away: those belong to a place on the map, a thumbnail has none.
import bpy, sys, os, json, math, hashlib, re, time
import numpy as np
from mathutils import Matrix, Vector

argv = sys.argv[sys.argv.index('--') + 1:]
MANIFEST, OUT = argv[0], argv[1]
SAMPLES = int(argv[2]) if len(argv) > 2 else 32
ONLY = set(argv[3:])
ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..'))
A3 = os.path.join(ROOT, 'public/assets3d')
SIZE = int(os.environ.get('SIZE', 256))
YAW = math.radians(float(os.environ.get('YAW', 38)))  # camera azimuth off the object's front
PITCH = math.radians(float(os.environ.get('PITCH', 24)))  # camera elevation
FOV = math.radians(28)
MARGIN = 0.92  # share of the frame the object may fill
t_start = time.monotonic()

scene = bpy.context.scene
for ob in list(bpy.data.objects):
    bpy.data.objects.remove(ob)
col = scene.collection
S = 0.01
F = np.diag([1.0, -1.0, 1.0])


def sha16(s):
    return hashlib.sha1(s.lower().encode()).hexdigest()[:16]


def ue_matrix(arr):  # column-major 4×4 → numpy row-major
    return np.array(arr, float).reshape(4, 4).T


def to_blender_matrix(M):  # UE (cm, left-handed) → Blender (m): F·M·F, as in blender_render.py
    A = np.eye(4)
    A[:3, :3] = F @ M[:3, :3] @ F
    A[:3, 3] = F @ M[:3, 3] * S
    return A


# ---------------------------------------------------------------- textures / materials
images = {}


def image(name, color=True):
    if name not in images:
        p = os.path.join(A3, 't', name + '.webp')
        if not os.path.exists(p):
            images[name] = None
        else:
            im = bpy.data.images.load(p, check_existing=True)
            im.colorspace_settings.name = 'sRGB' if color else 'Non-Color'
            im.alpha_mode = 'CHANNEL_PACKED'  # alpha holds masks/roughness/height, never premultiply colour by it
            images[name] = im
    return images[name]


def srgb(c):
    return [((v / 255) / 12.92 if v / 255 <= 0.04045 else ((v / 255 + 0.055) / 1.055) ** 2.4) for v in c]


class NT:  # tiny node-tree helper (blender_render.py)
    def __init__(self, mat):
        mat.use_nodes = True
        self.t = mat.node_tree
        self.t.nodes.clear()
        self.x = 0

    def n(self, kind, **props):
        node = self.t.nodes.new(kind)
        node.location = (self.x, 0)
        self.x += 200
        for k, v in props.items():
            if k.startswith('in_'):
                node.inputs[int(k[3:]) if k[3:].isdigit() else k[3:].replace('_', ' ')].default_value = v
            else:
                setattr(node, k, v)
        return node

    def link(self, a, b):
        self.t.links.new(a, b)

    def math(self, op, a, bb=None):
        m = self.n('ShaderNodeMath', operation=op)
        for i, v in enumerate((a, bb)):
            if v is None:
                continue
            if isinstance(v, (int, float)):
                m.inputs[i].default_value = v
            else:
                self.link(v, m.inputs[i])
        return m.outputs[0]

    def vmath(self, op, a, bb=None):
        m = self.n('ShaderNodeVectorMath', operation=op)
        for i, v in enumerate((a, bb)):
            if v is None:
                continue
            if isinstance(v, (tuple, list)):
                m.inputs[i].default_value = v
            else:
                self.link(v, m.inputs[i])
        return m.outputs[0]

    def tex(self, img, vec=None):
        t = self.n('ShaderNodeTexImage', image=img, interpolation='Linear', extension='REPEAT')
        if vec is not None:
            self.link(vec, t.inputs[0])
        return t

    def _fliplink(self, src):  # UE v points down
        m = self.n('ShaderNodeVectorMath', operation='MULTIPLY_ADD')
        self.link(src, m.inputs[0])
        m.inputs[1].default_value = (1, -1, 1)
        m.inputs[2].default_value = (0, 1, 0)
        return m.outputs[0]

    def out(self, surface, cull=True):
        # back faces let every ray through, like UE's one-sided materials: props close their walls with two
        # coincident opposite-facing planes, which Cycles otherwise renders pure black (each shadows the other)
        if cull and os.environ.get('CULL', '1') == '1':
            mx = self.n('ShaderNodeMixShader')
            self.link(self.n('ShaderNodeNewGeometry').outputs['Backfacing'], mx.inputs[0])
            self.link(surface, mx.inputs[1])
            self.link(self.n('ShaderNodeBsdfTransparent').outputs[0], mx.inputs[2])
            surface = mx.outputs[0]
        o = self.n('ShaderNodeOutputMaterial', target='ALL')
        self.link(surface, o.inputs['Surface'])


def decal(nt, P):
    """decal mesh: colour + opacity from its exported parameters (blender_render.py decal)"""
    T_, S_, V_ = P.get('textures') or {}, P.get('scalars') or {}, P.get('vectors') or {}
    cname = next((T_[k] for k in ('CA', 'ColorAlpha', 'ColorAlpa', 'BaseColor', 'CR') if T_.get(k)), None)
    aname = next((T_[k] for k in ('CA', 'ColorAlpha', 'ColorAlpa', 'BaseColor') if T_.get(k)), None)
    mname = T_.get('Mask') or T_.get('NA')
    if not (cname and image(cname)) and not (mname and image(mname, False)):
        return False
    cols, rows, pos = max(1, int(S_.get('Columns', 1))), max(1, int(S_.get('Rows', 1))), int(S_.get('Position', 0))
    uv = nt.n('ShaderNodeUVMap').outputs[0]
    if cols * rows > 1:
        uv = nt.vmath('MULTIPLY_ADD', uv, (1 / cols, 1 / rows, 1))
        uv.node.inputs[2].default_value = ((pos % cols) / cols, (pos // cols % rows) / rows, 0)
    uv = nt._fliplink(uv)
    p = nt.n('ShaderNodeBsdfPrincipled', in_Roughness=0.8)
    p.inputs['Specular IOR Level'].default_value = 0.3
    if cname and image(cname):
        t = nt.tex(image(cname), uv)
        sc = nt.vmath('SCALE', t.outputs['Color'])
        sc.node.inputs['Scale'].default_value = S_.get('Color Multiply', 1.0)
        nt.link(sc, p.inputs['Base Color'])
        alpha = t.outputs['Alpha'] if aname == cname else None
    else:
        vc = next((v for k, v in V_.items() if re.search('colou?r', k, re.I) and not re.search('Overlay|Grunge|Var', k)), None)
        p.inputs['Base Color'].default_value = (*(vc[:3] if vc else (0.6, 0.6, 0.6)), 1)
        alpha = None
    if alpha is None:
        if not (mname and image(mname, False)):
            return False
        mt = nt.tex(image(mname, False), uv)
        if mname == T_.get('NA'):
            alpha = mt.outputs['Alpha']
        else:
            sep = nt.n('ShaderNodeSeparateColor')
            nt.link(mt.outputs['Color'], sep.inputs[0])
            alpha = sep.outputs[0]
    a = nt.math('MULTIPLY', alpha, S_.get('Opacity Amount', S_.get('Mask Global Opacity', 1.0)))
    if (P.get('blend') or '').endswith('Masked') or 'Masked' in (P.get('name') or ''):
        a = nt.math('GREATER_THAN', a, P.get('clip') or 0.3333)
    mx = nt.n('ShaderNodeMixShader')
    nt.link(a, mx.inputs[0])
    nt.link(nt.n('ShaderNodeBsdfTransparent').outputs[0], mx.inputs[1])
    nt.link(p.outputs[0], mx.inputs[2])
    nt.out(mx.outputs[0])
    return True


# prop tint swatches: every row of the curve atlas CA_Prop_Colors (scripts/prop_colors.json, dumped from the game).
# Row = "Swatch Curve", "Swatch Color" n samples the row's curves at time (n-1)/10 (row 0: 6 constant keys 0.1 apart).
_pc = json.load(open(os.path.join(ROOT, 'scripts/prop_colors.json')))['rows']


def _curve(keys, t):
    if not keys:
        return 0.0
    if t <= keys[0][0]:
        return keys[0][1]
    for (t0, v0, m), (t1, v1, _) in zip(keys, keys[1:]):
        if t < t1:
            return v0 if m == 'c' else v0 + (v1 - v0) * (t - t0) / (t1 - t0)
    return keys[-1][1]


def swatch(row, n):
    if not 0 <= row < len(_pc):
        return None
    r, t = _pc[row], (max(n, 1) - 1) / 10
    return tuple(_curve(r[c], t) for c in 'rgb')


def tint_(nt, p, params):
    if not params:
        return
    sw, sc, vc, tx = (params.get(k) or {} for k in ('switches', 'scalars', 'vectors', 'textures'))
    if not sw.get('Use Tinting') or not p.inputs['Base Color'].links:
        return
    # tint mask: the "Mask" texture's R, else the packed mask's R (XEM / XAM: X = tint, E/A = emissive/AO, M = metal),
    # else the NXX / NXM normal's B
    mk = next((tx[k] for k in ('Mask', 'Packed Mask') if tx.get(k) and image(tx[k], False)), None) or \
        (tx['Normal'] if (tx.get('Normal') or '').endswith(('NXX', 'NXM')) and image(tx['Normal'], False) else None)
    if not mk:
        return
    row = int(sc.get('Swatch Curve', 0))

    def colour(suffix):
        if sw.get(f'Override Swatch{suffix}') and vc.get(f'Tint{suffix.replace(" ", "")}'):
            return tuple(vc[f'Tint{suffix.replace(" ", "")}'][:3])
        if not sw.get('Use Swatch Colors', True):  # swatches off: the instance's own Tint vector is the colour
            t_ = vc.get(f'Tint{suffix.replace(" ", "")}') or vc.get('Tint')
            return tuple(t_[:3]) if t_ else None
        n_ = int(sc.get(f'Swatch Color{suffix}', sc.get('Swatch Color', 0)))
        return swatch(row, n_)

    base = p.inputs['Base Color'].links[0].from_socket
    lum = nt.n('ShaderNodeRGBToBW')
    nt.link(base, lum.inputs[0])
    lum2 = nt.math('MINIMUM', nt.math('MULTIPLY', lum.outputs[0], 2.0), 1.0)
    sep = nt.n('ShaderNodeSeparateColor')
    nt.link(nt.tex(image(mk, False), nt._fliplink(nt.n('ShaderNodeUVMap').outputs[0])).outputs['Color'], sep.inputs[0])
    m = sep.outputs[2 if mk == tx.get('Normal') else 0]
    levels = [(' (0.33)', 0.17, 0.5), (' (0.66)', 0.5, 0.83), (' (1)', 0.83, 1.01)] if sw.get('Use Packed Tint Mask') \
        else [('', 0.17, 1.01)]
    cur = base
    for suf, lo, hi in levels:
        c = colour(suf)
        if c is None:
            continue
        w = nt.math('MULTIPLY', nt.math('GREATER_THAN', m, lo), nt.math('LESS_THAN', m, hi))
        tc = nt.vmath('SCALE', c)
        nt.link(lum2, tc.node.inputs['Scale'])
        mx = nt.n('ShaderNodeMix', data_type='RGBA')
        nt.link(w, mx.inputs['Factor'])
        nt.link(cur, mx.inputs[6])
        nt.link(tc, mx.inputs[7])
        cur = mx.outputs[2]
    if cur is not base:
        nt.link(cur, p.inputs['Base Color'])


_emf = os.path.join(ROOT, 'public/data/emissive.json')  # scripts/emissive.py: bulbs, tubes, screens
EMISSIVE = json.load(open(_emf)) if os.path.exists(_emf) else {}
HIDDEN = r'SplineThicken|\|M_Light(Geo|Portal)'  # material names (MI|root) drawn transparent and left out of the framing
mat_cache = {}


def material(tex, name, normal, params=None):
    n = name or ''
    key = (tex, n, normal, json.dumps(params, sort_keys=True) if params else None)
    if key in mat_cache:
        return mat_cache[key]
    m = bpy.data.materials.new(n or 'mat')
    nt = NT(m)
    if re.search('Glass', n, re.I):
        g = nt.n('ShaderNodeBsdfPrincipled', in_Roughness=0.05, in_IOR=1.45)
        g.inputs['Base Color'].default_value = (0.72, 0.8, 0.85, 1)
        g.inputs['Transmission Weight'].default_value = 0.9
        nt.out(g.outputs[0])
    elif re.search(HIDDEN, n):
        # cables the game thickens in the shader are flat cards here (a black slab across a panel), decals with no
        # parameters, light-only helper cards: left out
        nt.out(nt.n('ShaderNodeBsdfTransparent').outputs[0])
    elif re.search('Wires|Cables', n, re.I):
        g = nt.n('ShaderNodeBsdfPrincipled', in_Roughness=0.6)
        g.inputs['Base Color'].default_value = (0.012, 0.013, 0.016, 1)
        nt.out(g.outputs[0])
    elif re.search('Decal|Mural|Sticker', n, re.I) and params and decal(nt, params):
        pass
    elif re.search('Decal', n, re.I):
        nt.out(nt.n('ShaderNodeBsdfTransparent').outputs[0])
    elif n.split('|')[0] in EMISSIVE and not EMISSIVE[n.split('|')[0]]['off']:
        # self-lit geometry glows softly; a thumbnail has no exposure to balance a full-strength lamp against
        e = EMISSIVE[n.split('|')[0]]
        c = e['color'] if max(e['color']) > 0.01 else [1, 1, 1]
        em = nt.n('ShaderNodeEmission', in_Strength=3.0)
        em.inputs['Color'].default_value = (*[v / max(c) for v in c], 1)
        nt.out(em.outputs[0])
    else:
        p = nt.n('ShaderNodeBsdfPrincipled', in_Roughness=0.7)
        p.inputs['Specular IOR Level'].default_value = 0.4
        img = image(tex) if tex else None
        if img:
            uv = nt._fliplink(nt.n('ShaderNodeUVMap').outputs[0])
            t = nt.tex(img, uv)
            nt.link(t.outputs['Color'], p.inputs['Base Color'])
            if re.search('_CA$', tex, re.I) and re.search('Vegetation|Foliage|Leaves|Grass|Bush|Tree', n, re.I):
                # foliage cards: alpha cut, as in the spot renders
                tr = nt.n('ShaderNodeBsdfTransparent')
                cut = nt.n('ShaderNodeMixShader')
                nt.link(nt.math('GREATER_THAN', t.outputs['Alpha'], 0.4), cut.inputs[0])
                nt.link(tr.outputs[0], cut.inputs[1])
                nt.link(p.outputs[0], cut.inputs[2])
                nt.out(cut.outputs[0], cull=False)  # leaf cards are two-sided
                mat_cache[key] = m
                return m
            if normal and image(normal, False) and os.environ.get('NMAP') == '1':
                nm = nt.n('ShaderNodeNormalMap', in_Strength=1.0)
                nt.link(nt.tex(image(normal, False), uv).outputs['Color'], nm.inputs['Color'])
                nt.link(nm.outputs[0], p.inputs['Normal'])
        else:
            p.inputs['Base Color'].default_value = (*srgb([0x8a, 0x85, 0x80]), 1)
        tint_(nt, p, params)
        nt.out(p.outputs[0])
    mat_cache[key] = m
    return m


# ---------------------------------------------------------------- meshes
def read_bin(path):
    buf = open(path, 'rb').read()
    nv, ni = np.frombuffer(buf, np.uint32, 2)
    o = 8
    f = lambda n: (np.frombuffer(buf, np.float32, n, o), o + n * 4)
    pos, o = f(nv * 3)
    nrm, o = f(nv * 3)
    uv, o = f(nv * 2)
    idx = np.frombuffer(buf, np.uint32, ni, o)
    return pos.reshape(-1, 3), nrm.reshape(-1, 3), uv.reshape(-1, 2), idx.reshape(-1, 3)


mesh_cache = {}


def load_mesh(path):
    """(Blender mesh, UE-space vertices) or (None, None) when the mesh is not exported"""
    if path in mesh_cache:
        return mesh_cache[path]
    h = sha16(path)
    try:
        meta = json.load(open(f'{A3}/m/{h}.json'))
    except FileNotFoundError:
        meta = {'error': 1}
    if meta.get('error') or not os.path.exists(f'{A3}/m/{h}.bin'):
        mesh_cache[path] = (None, None)
        return mesh_cache[path]
    pos, nrm, uv, idx = read_bin(f'{A3}/m/{h}.bin')
    tri_mat = np.zeros(len(idx), np.int32)
    for i, s in enumerate(meta['sections']):
        tri_mat[s['first'] // 3:(s['first'] + s['count']) // 3] = i
    me = bpy.data.meshes.new(os.path.basename(path))
    # keep the exported order: after the y mirror it winds counter-clockwise seen from outside, so Blender's
    # Backfacing (the culling in NT.out) means the inside. (blender_render.py reverses it; without culling that is harmless)
    bidx = idx
    me.vertices.add(len(pos))
    me.vertices.foreach_set('co', (pos * [S, -S, S]).astype(np.float32).ravel())
    me.loops.add(bidx.size)
    me.loops.foreach_set('vertex_index', bidx.astype(np.int32).ravel())
    me.polygons.add(len(bidx))
    me.polygons.foreach_set('loop_start', np.arange(0, bidx.size, 3, dtype=np.int32))
    lay = me.uv_layers.new(name='UVMap')
    lay.data.foreach_set('uv', uv[bidx.ravel()].astype(np.float32).ravel())
    me.polygons.foreach_set('material_index', tri_mat)
    me.update(calc_edges=True)
    me.shade_smooth()
    g = lambda k, i: (meta.get(k) or [None] * 99)[i]
    try:
        mp = json.load(open(f'{A3}/m/{h}.params.json'))['sections']
    except (FileNotFoundError, KeyError):
        mp = []
    hidden = []  # sections that draw nothing solid (HIDDEN, decals): not part of the object's outline
    for i, _ in enumerate(meta['sections']):
        mn = g('matNames', i) or ''
        me.materials.append(material(g('materials', i), mn, g('normals', i), mp[i] if i < len(mp) else None))
        if re.search(HIDDEN + '|Decal', mn):
            hidden.append(i)
    # framing uses the vertices of the visible sections only
    keep = np.ones(len(pos), bool)
    if hidden:
        used = np.zeros(len(pos), bool)
        for i, s in enumerate(meta['sections']):
            if i not in hidden:
                used[idx[s['first'] // 3:(s['first'] + s['count']) // 3].ravel()] = True
        keep = used
    mesh_cache[path] = (me, pos[keep] if keep.any() else pos)
    return mesh_cache[path]


# ---------------------------------------------------------------- studio
scene.render.engine = 'CYCLES'
prefs = bpy.context.preferences.addons['cycles'].preferences
prefs.compute_device_type = os.environ.get('DEVICE', 'CUDA')
prefs.get_devices()
for d in prefs.devices:
    d.use = d.type != 'CPU'
scene.cycles.device = 'GPU'
scene.cycles.samples = SAMPLES
scene.cycles.use_denoising = True
scene.cycles.max_bounces = 6
scene.cycles.diffuse_bounces = 3
scene.cycles.glossy_bounces = 2
scene.cycles.transparent_max_bounces = 32
scene.cycles.sample_clamp_indirect = 8
scene.render.use_persistent_data = True
scene.render.film_transparent = True
scene.render.resolution_x = scene.render.resolution_y = SIZE
scene.render.resolution_percentage = 100
scene.view_settings.view_transform = 'AgX'
try:
    scene.view_settings.look = 'AgX - Medium High Contrast'
except TypeError:
    pass
scene.view_settings.exposure = float(os.environ.get('EXPOSURE', -0.5))  # pale prop textures under three lamps
scene.render.image_settings.file_format = 'WEBP'
scene.render.image_settings.color_mode = 'RGBA'
scene.render.image_settings.quality = 88

world = bpy.data.worlds.new('studio')
scene.world = world
world.use_nodes = True
wn = world.node_tree.nodes
wn['Background'].inputs['Color'].default_value = (0.55, 0.57, 0.6, 1)  # soft grey dome: ambient fill from all sides
wn['Background'].inputs['Strength'].default_value = float(os.environ.get('AMBIENT', 0.9))

# sun lamps (direction only) so the same rig lights a 30 cm medkit and a 10 m bus alike; aimed per object
lamps = {}
for name, energy, angle in (('key', 3.2, 12), ('fill', 0.9, 30), ('rim', 2.2, 8)):
    ld = bpy.data.lights.new(name, 'SUN')
    ld.energy = energy
    ld.angle = math.radians(angle)
    ob = bpy.data.objects.new(name, ld)
    col.objects.link(ob)
    lamps[name] = ob

cam_data = bpy.data.cameras.new('cam')
cam_data.angle = FOV
cam = bpy.data.objects.new('cam', cam_data)
col.objects.link(cam)
scene.camera = cam


def aim(ob, direction):
    """point an object's -Z along direction (Blender space)"""
    ob.rotation_euler = Vector(direction).to_track_quat('-Z', 'Y').to_euler()


def frame(pts, front):
    """camera on a three-quarter view of the points (Blender space, N×3) from the side `front` (unit, horizontal)"""
    c = (pts.min(0) + pts.max(0)) / 2
    fx, fy = front
    yaw = math.atan2(fy, fx) + YAW
    view = np.array([math.cos(yaw) * math.cos(PITCH), math.sin(yaw) * math.cos(PITCH), math.sin(PITCH)])  # towards camera
    right = np.cross([0, 0, 1], view)
    right /= np.linalg.norm(right)
    up = np.cross(view, right)
    rel = pts - c
    x, y, z = rel @ right, rel @ up, rel @ view
    t = math.tan(FOV / 2) * MARGIN
    D = float(np.max(z + np.maximum(np.abs(x), np.abs(y)) / t))  # nearest distance that keeps every point inside
    depth = D - z
    u, v = x / depth, y / depth  # tangent-space image coordinates
    # centre the picture with the lens shift, then pull in until the larger side just fits
    su, sv = (u.max() + u.min()) / 2, (v.max() + v.min()) / 2
    span = max(u.max() - u.min(), v.max() - v.min()) / 2
    D2 = D
    for _ in range(4):  # moving closer changes the perspective a little; a few rounds settle it
        D2 = D2 * span / t if span > 0 else D2
        depth = D2 - z
        u, v = x / depth, y / depth
        su, sv = (u.max() + u.min()) / 2, (v.max() + v.min()) / 2
        span = max(u.max() - u.min(), v.max() - v.min()) / 2
    eye = c + view * D2
    cam.location = Vector(eye)
    aim(cam, -view)
    cam_data.shift_x = su / (2 * math.tan(FOV / 2))
    cam_data.shift_y = sv / (2 * math.tan(FOV / 2))
    cam_data.clip_start = max(0.01, (D2 - float(z.max())) * 0.5)
    cam_data.clip_end = D2 + float(np.abs(z).max()) * 2 + 10
    # key from the upper left of the camera, fill from the right, rim from behind and above
    def lamp_dir(az, el):
        a = yaw + math.radians(az)
        return -np.array([math.cos(a) * math.cos(math.radians(el)), math.sin(a) * math.cos(math.radians(el)), math.sin(math.radians(el))])
    aim(lamps['key'], lamp_dir(40, 50))
    aim(lamps['fill'], lamp_dir(-70, 20))
    aim(lamps['rim'], lamp_dir(170, 45))


def front_of(allp, parts):
    """(horizontal unit vector in Blender space of the side the camera should face, why). Props are modelled
    axis-aligned, so the answer is one of ±X / ±Y; parts = [(component name, vertex count, bounds min, bounds max)]"""
    lo, hi = allp.min(0), allp.max(0)
    centre, half = (lo + hi) / 2, np.maximum((hi - lo) / 2, 1e-3)
    size = float(half.max())
    AX = {0: ((1.0, 0.0), (-1.0, 0.0)), 1: ((0.0, 1.0), (0.0, -1.0))}

    def snap(d, k=None):  # dominant horizontal axis of an offset (normalised by the size) → (strength, side)
        n = d[:2] / half[:2]
        k = int(abs(n[1]) > abs(n[0])) if k is None else k
        return abs(n[k]), AX[k][0 if n[k] >= 0 else 1]

    sides = [((1.0, 0.0), lambda a, b: hi[0] - b[0]), ((-1.0, 0.0), lambda a, b: a[0] - lo[0]),
             ((0.0, 1.0), lambda a, b: hi[1] - b[1]), ((0.0, -1.0), lambda a, b: a[1] - lo[1]),
             (None, lambda a, b: hi[2] - b[2])]  # None: the top
    body = max(range(len(parts)), key=lambda i: parts[i][1])
    opening = [(a, b) for i, (c, _, a, b) in enumerate(parts)
               if i != body and re.search(r'Lid|Door|Drawer|Hatch|Socket|Panel', c or '', re.I)]
    # 1. the group's own opening (lid, door, drawer front) sits flush with the face it opens from
    votes = {}
    for a, b in opening:
        side, gap = min(((sd, f(a, b)) for sd, f in sides), key=lambda x: x[1])
        if gap < 0.08 * size:
            votes[side] = votes.get(side, 0) + 1
    if votes:
        side = max(votes, key=votes.get)
        if side is not None:
            return side, 'flush opening'
    # 2. otherwise the side the opening lies towards, unless it sits on top
    if opening:
        st, side = snap(np.mean([(a + b) / 2 for a, b in opening], axis=0) - centre)
        if st > 0.3:
            return side, 'opening offset'
    # 3. flat things (wall panels, signs) face along their thin side; props stand with their pivot at the back
    #    (against the wall), so the bulk lies in front of the origin
    thin = 0 if half[0] < 0.35 * half[1] else 1 if half[1] < 0.35 * half[0] else None
    st, side = snap(centre, thin)
    if thin is not None:
        return (side if st > 0.1 else AX[thin][0]), 'thin side'
    if st > 0.3:
        return side, 'pivot at the back'
    return (1.0, 0.0), 'default +X'  # UE +X, the usual forward of an actor


PROBE = int(os.environ.get('PROBE', 64))  # px of the side probes (0 = trust the guess)
PROBE_FILE = os.path.join(OUT, '_probe.png')


def detail(path):
    """how much is going on inside the object's outline in a probe render: mean luminance gradient over the opaque
    pixels × √coverage (a plain back panel or an edge-on view scores low, the front with doors and handles high)"""
    im = bpy.data.images.load(path, check_existing=False)
    w, h = im.size
    px = np.empty(w * h * 4, np.float32)
    im.pixels.foreach_get(px)
    bpy.data.images.remove(im)
    px = px.reshape(h, w, 4)
    lum, a = px[..., :3] @ [0.2126, 0.7152, 0.0722], px[..., 3]
    inside = (a[1:, 1:] > 0.99) & (a[:-1, 1:] > 0.99) & (a[1:, :-1] > 0.99)  # not across the silhouette
    if inside.sum() < 10:
        return 0.0
    g = np.abs(lum[1:, 1:] - lum[:-1, 1:]) + np.abs(lum[1:, 1:] - lum[1:, :-1])
    return float(g[inside].mean() * math.sqrt(inside.mean()))


def pick_front(allp, guess):
    """the side whose three-quarter view shows the most detail; the geometric guess gets a 15 % head start"""
    if PROBE <= 0:
        return guess, {}
    scene.render.resolution_x = scene.render.resolution_y = PROBE
    scene.cycles.samples, scene.cycles.use_denoising = 4, False
    scene.render.image_settings.file_format = 'PNG'
    scene.render.filepath = PROBE_FILE
    scores = {}
    for side in ((1.0, 0.0), (0.0, 1.0), (-1.0, 0.0), (0.0, -1.0)):
        frame(allp, side)
        bpy.ops.render.render(write_still=True)
        scores[side] = detail(PROBE_FILE) * (1.15 if side == tuple(guess) else 1.0)
    os.remove(PROBE_FILE)
    best = max(scores, key=scores.get)
    return best, {k: round(v, 3) for k, v in scores.items()}


# ---------------------------------------------------------------- render
manifest = json.load(open(MANIFEST))
os.makedirs(OUT, exist_ok=True)
done = fail = 0
times = []
for gid, g in manifest.items():
    if ONLY and gid not in ONLY:
        continue
    dst = os.path.join(OUT, f'{gid}.webp')
    if os.path.exists(dst) and os.environ.get('FORCE') != '1' and not ONLY:
        continue
    t0 = time.monotonic()
    obs, pts, centres = [], [], []
    for p in g['parts']:
        me, verts = load_mesh(p['mesh'])
        if me is None:
            print(f'  {gid}: {p["mesh"]} not exported', flush=True)
            continue
        A = to_blender_matrix(ue_matrix(p['matrix']))
        ob = bpy.data.objects.new(me.name, me)
        ob.matrix_world = Matrix(A.tolist())
        col.objects.link(ob)
        obs.append(ob)
        bv = (verts * [S, -S, S]) @ A[:3, :3].T + A[:3, 3]
        pts.append(bv)
        centres.append((p.get('comp'), len(bv), bv.min(0), bv.max(0)))
    if not obs:
        fail += 1
        continue
    allp = np.concatenate(pts)
    guess, why = front_of(allp, centres)
    front, scores = pick_front(allp, guess)
    frame(allp, front)
    scene.render.resolution_x = scene.render.resolution_y = SIZE
    scene.cycles.samples, scene.cycles.use_denoising = SAMPLES, True
    scene.render.image_settings.file_format = 'WEBP'
    scene.render.filepath = dst
    bpy.ops.render.render(write_still=True)
    for ob in obs:
        bpy.data.objects.remove(ob)
    dt = time.monotonic() - t0
    times.append(dt)
    done += 1
    print(f'thumb {gid} {len(obs)} parts, front {front} (guess {guess}: {why}; detail {scores}) {dt:.1f}s', flush=True)

ids = sorted(f[:-5] for f in os.listdir(OUT) if f.endswith('.webp'))
json.dump(ids, open(os.path.join(OUT, 'index.json'), 'w'))
total = time.monotonic() - t_start
print(f'thumbs: {done} rendered, {fail} without meshes, {len(ids)} in {OUT}; {total:.0f}s total'
      + (f', {sum(times) / len(times):.1f}s per object' if times else ''), flush=True)
