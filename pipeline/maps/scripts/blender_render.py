"""Path-traced spot render in Blender (Cycles).

  blender -b --factory-startup -P scripts/blender_render.py -- <scene.json> <eye|top> <out.png> [samples]
  blender -b --factory-startup -P scripts/blender_render.py -- <scene.json> both <out.{view}.png> [samples]
  blender -b --factory-startup -P scripts/blender_render.py -- @<batch.txt> [samples]

both: the scene is built once as the union of the eye and the top scene; the parts only one view has (top: no
near meshes above the spot, its own grass scatter and tree ring, the cut-away nodes) are switched by visibility,
so each shot matches the single-view render. '{view}' in the output path is replaced by eye / top.

@batch.txt: several spots of one map in one process, one '<scene.json> <eye|top|both> <out>' per line. Meshes,
materials, textures and instancer node groups are kept between spots (fake users), everything else of a spot
(objects, terrain, lights, grass and tree point clouds, the cut-away nodes) is removed after its shots, so a spot
renders as it would alone.

Inputs: scenes/<Map>/<id>.json (+ _far.json), public/assets3d/{m,l,t}, public/data/<Map>.lighting.json.
UE (X fwd, Y right, Z up, cm, left-handed) → Blender (Z up, m, right-handed): (x, y, z) → (x, −y, z) / 100.
The mirror is applied to vertex data (y flipped, triangle winding reversed) and to instance matrices as F·M·F,
so mirrored UE instances stay correct and normal maps need no extra flip (Blender computes tangents itself).
"""
import itertools
import bpy, bmesh, sys, os, json, math, hashlib, re, time
import numpy as np
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import ground_layers  # noqa: E402
from collections import Counter
from mathutils import Matrix, Vector
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import raycast  # noqa: E402  scripts/raycast.py

argv = sys.argv[sys.argv.index('--') + 1:]
if argv[0].startswith('@'):
    SPOTS = [l.split() for l in open(argv[0][1:]) if l.strip()]
    SAMPLES = int(argv[1]) if len(argv) > 1 else 64
else:
    SPOTS = [argv[:3]]
    SAMPLES = int(argv[3]) if len(argv) > 3 else 64
ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..'))
A3 = os.path.join(ROOT, 'public/assets3d')
PRESET = os.environ.get('PRESET')
# each map's own weather preset with the clear, high sun (the first in the file is a night on most maps)
DAY = dict(TheDam_02='PinkSunrise', MountainCompound='DefaultDay', RivenTides_01='BuriedDay', FrozenTrail_01='FrozenDay',
           TheBlueGate_01='ColdDay', BuriedCity_01='BuriedDay', Spaceport_01='BrightDay')
t0 = time.monotonic()  # monotonic: the WSL2 wall clock jumps back by seconds
PROF = os.environ.get('PROF') == '1'  # PROF=1: print 'PROF <phase> <seconds>' per build/render phase
_pt = [t0]


def prof(name):
    if PROF:
        now = time.monotonic()
        print(f'PROF {name} {now - _pt[0]:.2f}', flush=True)
        _pt[0] = now


# LOOT=<thumbs.json> (scripts/thumb_list.py): put the spawned object's model on the spawner's points. On by default
# when scenes/_thumbs/thumbs.json exists; LOOT=off turns it off
LOOT = os.environ.get('LOOT', f'{ROOT}/scenes/_thumbs/thumbs.json')
if LOOT == 'off' or not os.path.exists(LOOT):
    LOOT = ''
_loot = {}


def loot_manifest():
    if 'm' not in _loot:
        _loot['m'] = json.load(open(LOOT))
    return _loot['m']


def loot_spawners(mid):
    if ('s', mid) not in _loot:
        _loot['s', mid] = {s_['id']: s_ for s_ in json.load(open(f'{ROOT}/public/data/{mid}.json'))['spawners']}
    return _loot['s', mid]


def loot_xforms(mid):  # "x,y,z" → row-major 3×3 UE rotation of that point (scripts/spot_xforms.py)
    if ('x', mid) not in _loot:
        p_ = f'{ROOT}/scenes/{mid}/_xforms.json'
        if not os.path.exists(p_):
            print(f'loot: no {p_} (run scripts/spot_xforms.py), no models on this map', flush=True)
        _loot['x', mid] = json.load(open(p_)) if os.path.exists(p_) else {}
    return _loot['x', mid]


MARKERS = os.environ.get('MARKERS', 'beam')  # full | ring | beam | off (where a loot model stands on the point)
# HILITE: how the loot model stands out. tint: flat bright colour (HILITE_COLOR, glowing a little so it reads in dark
# rooms); rim: its own texture with a glowing fresnel edge; outline: an inverted-hull glowing contour, width scaled
# with the camera distance (HULL_W × distance)
HILITE = os.environ.get('HILITE', 'tint')  # '' or none: the model as it is
HILITE_COLOR = tuple(int(os.environ.get('HILITE_COLOR', 'ff2bd6')[i:i + 2], 16) for i in (0, 2, 4))
HULL_W = float(os.environ.get('HULL_W', 0.006))
loot_hulls = []


def hilite(obs, coll):
    c = (*srgb(list(HILITE_COLOR)), 1)
    if HILITE == 'tint':
        m = bpy.data.materials.new('hilite_tint')
        nt = NT(m)
        pr = nt.n('ShaderNodeBsdfPrincipled', in_Roughness=0.45)
        pr.inputs['Base Color'].default_value = c
        # the glow only for the camera: as a light it lit the floor and walls around (and blew the model out to white)
        em = nt.n('ShaderNodeEmission', in_Strength=float(os.environ.get('HILITE_EMIT', 0.15)))
        em.inputs[0].default_value = c
        ms = nt.n('ShaderNodeMixShader')
        nt.link(nt.n('ShaderNodeLightPath').outputs['Is Camera Ray'], ms.inputs[0])
        nt.link(nt.n('ShaderNodeEmission', in_Strength=0.0).outputs[0], ms.inputs[1])
        nt.link(em.outputs[0], ms.inputs[2])
        ad = nt.n('ShaderNodeAddShader')
        nt.link(pr.outputs[0], ad.inputs[0])
        nt.link(ms.outputs[0], ad.inputs[1])
        o = nt.n('ShaderNodeOutputMaterial')
        nt.link(ad.outputs[0], o.inputs[0])
        for ob in obs:
            for sl in ob.material_slots:
                sl.link = 'OBJECT'
                sl.material = m
    elif HILITE == 'rim':
        done = {}
        for ob in obs:
            for sl in ob.material_slots:
                m0 = sl.material
                if m0 is None:
                    continue
                if m0.name not in done:
                    m2 = m0.copy()
                    nt = NT(m2, clear=False)
                    outn = next(nd for nd in m2.node_tree.nodes if nd.type == 'OUTPUT_MATERIAL')
                    src = outn.inputs['Surface'].links[0].from_socket
                    lw = nt.n('ShaderNodeLayerWeight', in_Blend=0.35)
                    f = nt.math('MULTIPLY', nt.math('POWER', lw.outputs['Facing'], 2.0),
                                nt.n('ShaderNodeLightPath').outputs['Is Camera Ray'])
                    em = nt.n('ShaderNodeEmission', in_Strength=float(os.environ.get('HILITE_EMIT', 2.0)))
                    em.inputs[0].default_value = c
                    ad = nt.n('ShaderNodeAddShader')
                    ms = nt.n('ShaderNodeMixShader')
                    nt.link(f, ms.inputs[0])
                    nt.link(em.outputs[0], ms.inputs[2])
                    # surface + fresnel × emission (a black emission on the other side of the mix)
                    blk = nt.n('ShaderNodeEmission', in_Strength=0.0)
                    nt.link(blk.outputs[0], ms.inputs[1])
                    nt.link(src, ad.inputs[0])
                    nt.link(ms.outputs[0], ad.inputs[1])
                    nt.link(ad.outputs[0], outn.inputs['Surface'])
                    done[m0.name] = m2
                sl.link = 'OBJECT'
                sl.material = done[m0.name]
    elif HILITE == 'outline':
        m = bpy.data.materials.new('hilite_hull')
        nt = NT(m)
        geo = nt.n('ShaderNodeNewGeometry')
        em = nt.n('ShaderNodeEmission', in_Strength=float(os.environ.get('HILITE_EMIT', 3.0)))
        em.inputs[0].default_value = c
        ms = nt.n('ShaderNodeMixShader')
        fac = geo.outputs['Backfacing'] if os.environ.get('HULL_FLIP') != '1' else nt.math('SUBTRACT', 1.0, geo.outputs['Backfacing'])
        nt.link(fac, ms.inputs[0])
        nt.link(em.outputs[0], ms.inputs[1])
        nt.link(nt.n('ShaderNodeBsdfTransparent').outputs[0], ms.inputs[2])
        o = nt.n('ShaderNodeOutputMaterial')
        nt.link(ms.outputs[0], o.inputs[0])
        for ob in obs:
            h = bpy.data.objects.new('loot_hull', ob.data)
            h.matrix_world = ob.matrix_world
            coll.objects.link(h)
            mod = h.modifiers.new('hull', 'SOLIDIFY')
            mod.thickness = 0.03
            mod.offset = float(os.environ.get('HULL_OFF', 1.0))
            mod.use_flip_normals = True
            mod.use_rim = False
            mod.material_offset = 0
            for sl in h.material_slots:
                sl.link = 'OBJECT'
                sl.material = m
            h.visible_shadow = h.visible_diffuse = h.visible_glossy = h.visible_transmission = False
            h.visible_volume_scatter = False
            loot_hulls.append(h)


sc = json.load(open(os.path.join(ROOT, SPOTS[0][0])))  # map-level data comes from the first spot (one map per batch)
VIEWS = []

bpy.ops.wm.read_factory_settings(use_empty=True)
prof('startup')
scene = bpy.context.scene
col = scene.collection
S = 0.01
F = np.diag([1.0, -1.0, 1.0])


def b(p):  # UE point → Blender
    return Vector((p[0] * S, -p[1] * S, p[2] * S))


def sha16(s):
    return hashlib.sha1(s.lower().encode()).hexdigest()[:16]


def ue_matrix(arr):  # three.js column-major 4×4 → numpy row-major
    return np.array(arr, float).reshape(4, 4).T


def to_blender_matrix(M):
    A = np.eye(4)
    A[:3, :3] = F @ M[:3, :3] @ F
    A[:3, 3] = F @ M[:3, 3] * S
    return Matrix(A.tolist())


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


cut_outputs = []  # (material, node tree, material output) of every NT.out material
cut_rock_mats = set()  # the rocks among them
cut_mats = set()  # pointers of the materials the cut-away went into for this spot (CUT_GEO only drops their faces)


class NT:  # tiny node-tree helper
    def __init__(self, mat, clear=True, tree=None):
        if tree is not None:
            self.t, self.x, self.mat = tree, 0, None
            return
        mat.use_nodes = True
        self.t, self.mat = mat.node_tree, mat
        if clear:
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

    def math(self, op, a, bb=None, cc=None):
        m = self.n('ShaderNodeMath', operation=op)
        for i, v in enumerate((a, bb, cc)):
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

    def mix(self, fac, a, bb, blend='MIX'):
        m = self.n('ShaderNodeMix', data_type='RGBA', blend_type=blend)
        for sock, v in ((m.inputs[0], fac), (m.inputs[6], a), (m.inputs[7], bb)):
            if isinstance(v, (int, float)):
                sock.default_value = v
            elif isinstance(v, (tuple, list)):
                sock.default_value = (*v, 1) if len(v) == 3 else v
            else:
                self.link(v, sock)
        return m.outputs[2]

    def tex(self, img, vec=None, interp='Linear', ext='REPEAT'):
        t = self.n('ShaderNodeTexImage', image=img, interpolation=interp, extension=ext)
        if vec is not None:
            self.link(vec, t.inputs[0])
        return t

    def _fliplink(self, src):
        m = self.n('ShaderNodeVectorMath', operation='MULTIPLY_ADD')
        self.link(src, m.inputs[0])
        m.inputs[1].default_value = (1, -1, 1)
        m.inputs[2].default_value = (0, 1, 0)
        return m.outputs[0]

    def out(self, surface, cut=True):
        # cut-away is switched on only for indoor spots, so it applies to every material (trees and terrain over
        # an interior would hide it as well)
        o = self.n('ShaderNodeOutputMaterial', target='ALL')
        self.link(fog(self, surface), o.inputs['Surface'])
        cut_outputs.append((self.mat, self.t, o))  # the cut-away goes in before the top shot (apply_cutaway)


# aerial perspective: blend each surface towards the sky colour seen behind it (same sky model as the world),
# 1 − exp(−(d·k)²) like three's FogExp2. Only for what the camera sees directly.
FOG_K = 0.00042  # per metre (three: 0.0000042 per cm)
SKY = {}


def sky_node(nt, vector=None):
    s = nt.n('ShaderNodeTexSky', sky_type='MULTIPLE_SCATTERING', sun_disc=False)
    for k, v in SKY.items():
        setattr(s, k, v)
    if vector is not None:
        nt.link(vector, s.inputs['Vector'])
    return s


def fog(nt, surface):
    if not SKY:
        return surface
    cam = nt.n('ShaderNodeCameraData')
    d = nt.math('MULTIPLY', cam.outputs['View Distance'], FOG_K)
    f = nt.math('SUBTRACT', 1.0, nt.math('EXPONENT', nt.math('MULTIPLY', nt.math('POWER', d, 2.0), -1.0)))
    geo = nt.n('ShaderNodeNewGeometry')
    view = nt.vmath('SCALE', geo.outputs['Incoming'])
    view.node.inputs['Scale'].default_value = -1
    # keep the horizon colour for slightly-below-horizon views (the sky model is dark below 0°)
    sep = nt.n('ShaderNodeSeparateXYZ')
    nt.link(view, sep.inputs[0])
    comb = nt.n('ShaderNodeCombineXYZ')
    nt.link(sep.outputs[0], comb.inputs[0])
    nt.link(sep.outputs[1], comb.inputs[1])
    nt.link(nt.math('MAXIMUM', sep.outputs[2], 0.02), comb.inputs[2])
    em = nt.n('ShaderNodeEmission', in_Strength=SKY_STRENGTH * FOG_GAIN)
    nt.link(sky_node(nt, comb.outputs[0]).outputs[0], em.inputs[0])
    lp = nt.n('ShaderNodeLightPath')
    fac = nt.math('MULTIPLY', f, lp.outputs['Is Camera Ray'])
    ms = nt.n('ShaderNodeMixShader')
    nt.link(fac, ms.inputs[0])
    nt.link(surface, ms.inputs[1])
    nt.link(em.outputs[0], ms.inputs[2])
    return ms.outputs[0]


# cut-away section colour on the inside of cut walls (strength; 0 = off, the default): tried at 1, but the game's meshes
# don't share one winding (a pipe in 113 turned grey from the front) and leaf cards turned white
CAP = float(os.environ.get('CAP', 0))
# tree trunks (M_Nature_01_TreeTrunk): bark colour under the _CX layers' alpha (cooked out of the graph: a guess)
TRUNK_BASE = [int(x) for x in os.environ.get('TRUNK_BASE', '178,170,156').split(',')]
# the cut also lets light in (sun and sky reach the room like the ground around it: rooms read, one exposure fits
# the room and the ground, 113 / 102 / 112); 0 = camera only, the old look (the roof still shaded the room)
CUT_LIGHT = os.environ.get('CUT_LIGHT', '1') == '1'
CUT_GEO = os.environ.get('CUT_GEO', 'gn')  # top indoors: drop geometry above the cut (gn | mesh | 0 = shader only)
CUT_GEO_R = float(os.environ.get('CUT_GEO_R', 60))  # m from the spot (horizontal, to the bounds); 0 = everywhere


def cut_geo_group():
    """GN group: delete the faces whose corners all lie above a plane (dot(position, R) > D, per-modifier inputs)"""
    ng = bpy.data.node_groups.get('cut_geo')
    if ng is not None:
        return ng
    ng = bpy.data.node_groups.new('cut_geo', 'GeometryNodeTree')
    ng.interface.new_socket('Geometry', in_out='INPUT', socket_type='NodeSocketGeometry')
    ng.interface.new_socket('R', in_out='INPUT', socket_type='NodeSocketVector')
    ng.interface.new_socket('D', in_out='INPUT', socket_type='NodeSocketFloat')
    ng.interface.new_socket('Geometry', in_out='OUTPUT', socket_type='NodeSocketGeometry')
    N = ng.nodes
    gi, go = N.new('NodeGroupInput'), N.new('NodeGroupOutput')
    pos = N.new('GeometryNodeInputPosition')
    dot = N.new('ShaderNodeVectorMath')
    dot.operation = 'DOT_PRODUCT'
    cmp = N.new('FunctionNodeCompare')
    cmp.data_type, cmp.operation = 'FLOAT', 'GREATER_THAN'
    dl = N.new('GeometryNodeDeleteGeometry')
    dl.domain = 'FACE'
    L = ng.links
    L.new(pos.outputs[0], dot.inputs[0])
    L.new(gi.outputs[1], dot.inputs[1])
    L.new(dot.outputs['Value'], cmp.inputs[0])
    L.new(gi.outputs[2], cmp.inputs[1])
    L.new(gi.outputs[0], dl.inputs['Geometry'])
    # evaluated on the points, then point → face (a face is selected only when all its points are). Without this the
    # field runs on the faces and Position is the face centre: walls crossing the cut lost their whole quad
    ev = N.new('GeometryNodeFieldOnDomain')
    ev.domain, ev.data_type = 'POINT', 'BOOLEAN'
    L.new(cmp.outputs[0], ev.inputs[0])
    L.new(ev.outputs[0], dl.inputs['Selection'])
    L.new(dl.outputs[0], go.inputs[0])
    ng.use_fake_user = True
    return ng
# under the top-view cut, camera rays that leave the scene downwards see flat dark ground instead of the sky (101)
VOID = float(os.environ.get('VOID', 1.0))
TARMAC_NORMAL = float(os.environ.get('TARMAC_NORMAL', 1.0))
TARMAC_AO = float(os.environ.get('TARMAC_AO', 3.0))  # exponent on the crack occlusion (above 1 = stronger than the game data, for legibility from 25 m)
TARMAC_DEPTH = float(os.environ.get('TARMAC_DEPTH', 0.7))  # how much the deepest cracks lose on top


def cutaway(nt, surface, cap=True, land=False):
    """top view: everything higher than 2.5 m above the spot is invisible to the camera (roofs, upper floors of big
    buildings whose bounds reach below the spot) but still casts shadows"""
    geo = nt.n('ShaderNodeNewGeometry')
    sep = nt.n('ShaderNodeSeparateXYZ')
    nt.link(geo.outputs['Position'], sep.inputs[0])
    lp = nt.n('ShaderNodeLightPath')
    cut = nt.math('GREATER_THAN', sep.outputs[2], (T[2] + CUT_H) * S)
    if not CUT_LIGHT:  # the roof still shades the room: rooms come out far darker than the sunlit ground around (113)
        cut = nt.math('MULTIPLY', cut, lp.outputs['Is Camera Ray'])
    # switched on per shot (scene['cut'], set after the indoor test below) through a view-layer attribute
    on = nt.n('ShaderNodeAttribute', attribute_type='VIEW_LAYER', attribute_name='cut')
    cut = nt.math('MULTIPLY', cut, on.outputs['Fac'])
    # scene['cut_r'] > 0: cut only within that many metres of the spot (a road or bridge over a culvert, 124: cut
    # whole, its embankment opened onto the holes in the terrain where it sits)
    rr = nt.n('ShaderNodeAttribute', attribute_type='VIEW_LAYER', attribute_name='cut_r')
    cxy = nt.n('ShaderNodeCombineXYZ')
    nt.link(sep.outputs[0], cxy.inputs[0])
    nt.link(sep.outputs[1], cxy.inputs[1])
    dv = nt.n('ShaderNodeVectorMath', operation='DISTANCE')
    nt.link(cxy.outputs[0], dv.inputs[0])
    dv.inputs[1].default_value = (b(T).x, b(T).y, 0)
    inside = nt.math('MAXIMUM', nt.math('LESS_THAN', dv.outputs['Value'], rr.outputs['Fac']), nt.math('LESS_THAN', rr.outputs['Fac'], 0.001))
    cut = nt.math('MULTIPLY', cut, inside)
    if land:  # terrain ('land'), rocks ('rock'), plants ('veg'): left whole where the cut would open a hill (scene['cut_land'])
        ld = nt.n('ShaderNodeAttribute', attribute_type='VIEW_LAYER', attribute_name='cut_' + land)
        cut = nt.math('MULTIPLY', cut, ld.outputs['Fac'])
    if CAP > 0 and cap:  # section look: below the cut, a back face seen by the camera is the inside of a cut wall or slab
        geo2 = nt.n('ShaderNodeNewGeometry')
        # meshes come in mirrored (UE → Blender flips Y), so their winding is reversed: Blender's "Backfacing" is 1 on
        # the faces the game shows. The inside of a cut wall is where it reads 0
        capf = nt.math('MULTIPLY', nt.math('MULTIPLY', nt.math('SUBTRACT', 1.0, geo2.outputs['Backfacing']), lp.outputs['Is Camera Ray']), on.outputs['Fac'])
        em = nt.n('ShaderNodeEmission', in_Strength=CAP)
        em.inputs['Color'].default_value = (0.30, 0.30, 0.31, 1)
        mc = nt.n('ShaderNodeMixShader')
        nt.link(capf, mc.inputs[0])
        nt.link(surface, mc.inputs[1])
        nt.link(em.outputs[0], mc.inputs[2])
        surface = mc.outputs[0]
    ms = nt.n('ShaderNodeMixShader')
    nt.link(cut, ms.inputs[0])
    nt.link(surface, ms.inputs[1])
    nt.link(nt.n('ShaderNodeBsdfTransparent').outputs[0], ms.inputs[2])
    return ms.outputs[0]


# tree meshes: 'Tree' alone missed the pines (SM_South_Forest_AleppoPine_01_B, StonePine): the top view took them for
# a building over the point and cut them (118, 161)
TREE_RE = re.compile(r'Tree|Pine|Palm|Oak|Cypress|Eucalyptus|Birch|Spruce|Fir_|Willow|Bush|Shrub', re.I)
# roads and bridges over a point (a culvert, 124) are cut only around it: cut whole, the embankment they form opens
# onto the holes the terrain has under them (the game fills those with the road mesh)
# rocks and cliffs; tree trunks and bush stems are M_Nature too (M_Nature_01_TreeTrunk) but go with their leaves: kept
# with the land they stood as bare branches in front of the spot (106). TRUNK_ROCK=1: old
ROCK_RE = re.compile(r'\|M_Nature' if os.environ.get('TRUNK_ROCK') == '1' else r'\|M_Nature(?!\w*TreeTrunk)')
CUT_R_RE = os.environ.get('CUT_R_RE', r'Highway|Bridge|Road|Overpass|Culvert')
CUT_R = float(os.environ.get('CUT_R', 10))
XRAY_NEAR = float(os.environ.get('XRAY_NEAR', 0.9))  # m around a marker's axis where hits don't count as occluders (0 = old)
XRAY = float(os.environ.get('XRAY', 0.5))  # how transparent occluders in front of the marker get (0 = off; 0.75 read
# as the marker standing on the stairs in front of it, WeaponsRack)
XRAY_TOP = os.environ.get('XRAY_TOP', '0') == '1'  # top view: unroofing and the cut show the points; x-ray only darkened
# the props next to them (the transformer tops of 152)


def xray(nt, surface, xr):
    """see-through occluder: where the camera sees this surface in front of the spot marker (inside the marker's
    screen rectangle xr x0..y1, nearer than depth d, above the floor height z) it turns partly transparent for
    camera rays. Only applied to copies of the materials of objects that actually occlude the marker (adding it to
    every material made every shot ~3× slower)."""
    def ramp(v, a, bb, lo, hi):  # smoothstep v: a→lo … bb→hi (clamped)
        m = nt.n('ShaderNodeMapRange', interpolation_type='SMOOTHSTEP', clamp=True)
        nt.link(v, m.inputs['Value'])
        m.inputs['From Min'].default_value, m.inputs['From Max'].default_value = a, bb
        m.inputs['To Min'].default_value, m.inputs['To Max'].default_value = lo, hi
        return m.outputs[0]

    tc = nt.n('ShaderNodeTexCoord')
    win = nt.n('ShaderNodeSeparateXYZ')
    nt.link(tc.outputs['Window'], win.inputs[0])
    camc = nt.n('ShaderNodeSeparateXYZ')
    nt.link(tc.outputs['Camera'], camc.inputs[0])
    geo = nt.n('ShaderNodeSeparateXYZ')
    nt.link(nt.n('ShaderNodeNewGeometry').outputs['Position'], geo.inputs[0])
    depth = nt.math('MULTIPLY', camc.outputs[2], -1.0)
    f = None
    for r in (xr if isinstance(xr, list) else [xr]):  # one screen rectangle per marker; a pixel takes the strongest
        fx = r['f']
        fr = nt.math('MULTIPLY', ramp(win.outputs[0], r['x0'] - fx, r['x0'], 0, 1), ramp(win.outputs[0], r['x1'], r['x1'] + fx, 1, 0))
        fr = nt.math('MULTIPLY', fr, ramp(win.outputs[1], r['y0'] - fx, r['y0'], 0, 1))
        fr = nt.math('MULTIPLY', fr, ramp(win.outputs[1], r['y1'], r['y1'] + fx, 1, 0))
        fr = nt.math('MULTIPLY', fr, ramp(depth, r['d'] - 0.4, r['d'], 1, 0))
        fr = nt.math('MULTIPLY', fr, ramp(geo.outputs[2], r['z'], r['z'] + 0.05, 0, 1))
        f = fr if f is None else nt.math('MAXIMUM', f, fr)
    f = nt.math('MULTIPLY', f, nt.n('ShaderNodeLightPath').outputs['Is Camera Ray'])
    f = nt.math('MULTIPLY', f, XRAY)
    ms = nt.n('ShaderNodeMixShader')
    nt.link(f, ms.inputs[0])
    nt.link(surface, ms.inputs[1])
    nt.link(nt.n('ShaderNodeBsdfTransparent').outputs[0], ms.inputs[2])
    return ms.outputs[0]


DETAIL_TEX = 'T_South_Base_Detail_CloseUp_01'
DETAIL_TILE = float(os.environ.get('DETAIL_TILE', 15))
DETAIL_ALBEDO = float(os.environ.get('DETAIL_ALBEDO', 0.35))  # 0 = none, 0.5 = full ×2 overlay
DETAIL_NORMAL = float(os.environ.get('DETAIL_NORMAL', 0.6))
# second, coarser detail layer: slice 1 of the TA_South_Base_Detail_01 texture array (exporter texarray; slice 0 is
# the close-up texture above). DETAIL2=0 turns it off
DETAIL2_TEX = 'TA_South_Base_Detail_01_1'
DETAIL2 = float(os.environ.get('DETAIL2', 1.0))  # strength relative to the close-up layer
DETAIL2_TILE = float(os.environ.get('DETAIL2_TILE', 4))

LIDAR = {}
LIDAR_STRENGTH = 0.75
mat_cache = {}
_emf = os.path.join(ROOT, 'public/data/emissive.json')  # scripts/emissive.py
EMISSIVE = json.load(open(_emf)) if os.path.exists(_emf) else {}
EMIT_GAIN = float(os.environ.get('EMIT_GAIN', 0.15))  # UE emissive intensity → Blender emission strength
EMIT_DEFAULT = float(os.environ.get('EMIT_DEFAULT', 60))


def lidar_tint(nt, color):
    """× world colour map (T_<Landscape>_Color_Meshes), projected top-down over an 8×8 grid of landscape tiles"""
    if not LIDAR or os.environ.get('NOLIDAR'):
        return color
    geo = nt.n('ShaderNodeNewGeometry')
    sep = nt.n('ShaderNodeSeparateXYZ')
    nt.link(geo.outputs['Position'], sep.inputs[0])
    ox, oy, size = LIDAR['origin'][0], LIDAR['origin'][1], LIDAR['size']
    # UE x = 100·bx, UE y = −100·by;  uv = (ue − origin) / size;  image v up → 1 − v
    u = nt.math('MULTIPLY_ADD', sep.outputs[0], 100 / size, -ox / size)
    v = nt.math('MULTIPLY_ADD', sep.outputs[1], 100 / size, 1 + oy / size)
    comb = nt.n('ShaderNodeCombineXYZ')
    nt.link(u, comb.inputs[0])
    nt.link(v, comb.inputs[1])
    t = nt.tex(LIDAR['img'], comb.outputs[0], ext='CLIP')
    tinted = nt.mix(1.0, color, t.outputs['Color'], 'MULTIPLY')
    scaled = nt.vmath('SCALE', tinted)
    scaled.node.inputs['Scale'].default_value = 1 / 0.46
    # inside the map's square (its alpha channel is empty, so test the bounds explicitly)
    inside = nt.math('MULTIPLY', nt.math('MULTIPLY', nt.math('GREATER_THAN', u, 0.0), nt.math('LESS_THAN', u, 1.0)),
                     nt.math('MULTIPLY', nt.math('GREATER_THAN', v, 0.0), nt.math('LESS_THAN', v, 1.0)))
    fac = nt.math('MULTIPLY', inside, LIDAR_STRENGTH)
    return nt.mix(fac, color, scaled)


DECALS = os.environ.get('DECALS', '1') == '1'  # decal meshes from their exported parameters (0 = hidden, the old look)
EMIT_XEM = os.environ.get('EMIT_XEM', '0') == '1'  # prop presets with an emissive mask (+XEM) that switch emission on
EMIT_XEM_GAIN = float(os.environ.get('EMIT_XEM_GAIN', 0.3))  # on top of EMIT_GAIN: at 1 a green door light lit up the whole frame


def decal(nt, P):
    """a decal mesh (UE deferred decal material on geometry): colour + opacity from its parameters, an atlas cell
    (Columns × Rows, Position) where set. False when there is nothing to draw (no colour or mask texture)."""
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
        nt.link(nt.vmath('SCALE', t.outputs['Color']), p.inputs['Base Color'])
        p.inputs['Base Color'].links[0].from_node.inputs['Scale'].default_value = S_.get('Color Multiply', 1.0)
        alpha = t.outputs['Alpha'] if aname == cname else None
    else:
        vc = next((v for k, v in V_.items() if re.search('colou?r', k, re.I) and not re.search('Overlay|Grunge|Var', k)), None)
        p.inputs['Base Color'].default_value = (*(vc[:3] if vc else (0.6, 0.6, 0.6)), 1)
        alpha = None
    if alpha is None:
        if not (mname and image(mname, False)):
            return False
        mt = nt.tex(image(mname, False), uv)
        alpha = mt.outputs['Alpha'] if mname == T_.get('NA') else nt.n('ShaderNodeSeparateColor').outputs[0]
        if mname != T_.get('NA'):
            nt.link(mt.outputs['Color'], alpha.node.inputs[0])
    op = S_.get('Opacity Amount', S_.get('Mask Global Opacity', 1.0))
    a = nt.math('MULTIPLY', alpha, op)
    if (P.get('blend') or '').endswith('Masked') or 'Masked' in (P.get('name') or ''):
        a = nt.math('GREATER_THAN', a, P.get('clip') or 0.3333)
    tr = nt.n('ShaderNodeBsdfTransparent')
    mx = nt.n('ShaderNodeMixShader')
    nt.link(a, mx.inputs[0])
    nt.link(tr.outputs[0], mx.inputs[1])
    nt.link(p.outputs[0], mx.inputs[2])
    nt.out(mx.outputs[0])
    return True


# prop tint swatches: CA_Prop_Colors row 0 (CC_Prop_Colors), linear RGB; "Swatch Color" n is key n-1 (1-based:
# lockers "_Red" use 2, the "_Yellow" compressor 1 and 5; checked against each MI's "RT Base Color")
SWATCH = [(0.891, 0.683, 0.445), (0.469, 0.151, 0.122), (0.279, 0.400, 0.204), (0.232, 0.410, 0.661),
          (1.000, 0.941, 0.844), (0.300, 0.295, 0.290)]
TINT = os.environ.get('TINT', '1') == '1'


def tint_(nt, p, params):
    """M_PropPreset tinting (MF_Prop_TintMask is cooked out, so the blend is a guess): where the tint mask is set,
    base colour = swatch colour × texture luminance / 0.5. Packed mask: levels 0.33 / 0.66 / 1 pick
    "Swatch Color (0.33)" / "(0.66)" / "(1)", read from the "Mask" texture's R, else the NXX normal's B"""
    if not (TINT and params):
        return
    sw, sc, vc, tx = (params.get(k) or {} for k in ('switches', 'scalars', 'vectors', 'textures'))
    if not sw.get('Use Tinting') or not p.inputs['Base Color'].links or sc.get('Swatch Curve', 0) != 0:
        return
    mk = tx.get('Mask') if tx.get('Mask') and image(tx['Mask'], False) else \
        tx.get('Normal') if tx.get('Normal', '').endswith('NXX') and image(tx['Normal'], False) else None
    if not mk:
        return

    def colour(suffix):
        if sw.get(f'Override Swatch{suffix}') and vc.get(f'Tint{suffix.replace(" ", "")}'):
            return tuple(vc[f'Tint{suffix.replace(" ", "")}'][:3])
        n_ = int(sc.get(f'Swatch Color{suffix}', sc.get('Swatch Color', 0)))
        return SWATCH[n_ - 1] if sw.get('Use Swatch Colors', True) and 1 <= n_ <= len(SWATCH) else None

    base = p.inputs['Base Color'].links[0].from_socket
    lum = nt.n('ShaderNodeRGBToBW')
    nt.link(base, lum.inputs[0])
    lum2 = nt.math('MINIMUM', nt.math('MULTIPLY', lum.outputs[0], 2.0), 1.0)
    sep = nt.n('ShaderNodeSeparateColor')
    nt.link(nt.tex(image(mk, False), nt._fliplink(nt.n('ShaderNodeUVMap').outputs[0])).outputs['Color'], sep.inputs[0])
    m = sep.outputs[0 if mk == tx.get('Mask') else 2]
    if sw.get('Use Packed Tint Mask'):
        levels = [(' (0.33)', 0.17, 0.5), (' (0.66)', 0.5, 0.83), (' (1)', 0.83, 1.01)]
    else:
        levels = [('', 0.17, 1.01)]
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


def tarmac(nt, p, params):
    """M_Tarmac_* without a base texture in the mesh (MI_Tarmac_01_D: roads came out flat grey, 124/125): the
    textures are world-aligned, tiled every 'Tiling 1|2' cm (or 1/WorldTileU), two sets blended by '4. Mask' tiled
    every 'Mask Tiling' cm, × '1. Tint'. Projected from above (roads are near level)."""
    tx, sc = (params or {}).get('textures') or {}, (params or {}).get('scalars') or {}
    pick = lambda *ks: next((tx[k] for k in ks if tx.get(k) and image(tx[k])), None)
    c1 = pick('0. CR 1', 'Color World Space', 'CR', 'Texture')
    if not c1:
        return False
    c2 = pick('0. CR 2', 'Color World Space 2', 'CR_Blend')
    wtu = sc.get('WorldTileU')
    t1 = sc.get('Tiling 1') or (1 / wtu if wtu else 300.0)
    t2 = sc.get('Tiling 2') or t1 * 1.17
    pos = nt.n('ShaderNodeNewGeometry').outputs['Position']
    def uvw(cm):
        v = nt.vmath('SCALE', pos)
        v.node.inputs['Scale'].default_value = 100.0 / cm
        return v
    col = nt.tex(image(c1), uvw(t1)).outputs['Color']
    mk = pick('4. Mask')
    if c2:
        a = nt.tex(image(c2), uvw(t2)).outputs['Color']
        if mk:
            m = nt.n('ShaderNodeSeparateColor')
            nt.link(nt.tex(image(mk, False), uvw(sc.get('Mask Tiling', 2048.0))).outputs['Color'], m.inputs[0])
            fac = nt.n('ShaderNodeMapRange', in_1=sc.get('4. Breakup Low', 0.05), in_2=sc.get('4. Breakup High', 0.1), interpolation_type='SMOOTHSTEP')
            nt.link(m.outputs[0], fac.inputs[0])
            fac = fac.outputs[0]
        else:
            fac = 0.5
        col = nt.mix(fac, col, a)
    tint = ((params or {}).get('vectors') or {}).get('1. Tint')
    if tint:
        col = nt.mix(1.0, col, tuple(tint[:3]), blend='MULTIPLY')
    nt.link(col, p.inputs['Base Color'])
    p.inputs['Roughness'].default_value = 0.8
    # the colour sets are almost plain grey: the cracks are in the normal maps. Projected from above like the colour:
    # texture X = world X, DirectX green (down) = world -Y after the Blender flip
    n1, n2 = (tx.get(k) if tx.get(k) and image(tx[k], False) else None for k in ('0. NOH 1', '0. NOH 2'))
    if n1:
        tn = nt.tex(image(n1, False), uvw(t1))
        nc, ht = tn.outputs['Color'], tn.outputs['Alpha']
        if c2 and n2:
            tn = nt.tex(image(n2, False), uvw(t2))
            nc, ht = nt.mix(fac, nc, tn.outputs['Color']), nt.mix(fac, ht, tn.outputs['Alpha'])
        # NOH = normal XY, occlusion (B), height (A). The crack pattern is strongest in B and A; the normals alone
        # leave a shaded road plain (124/125), so occlusion darkens the colour, and so do the deepest cracks
        oc = nt.n('ShaderNodeSeparateColor')
        nt.link(nc, oc.inputs[0])
        dp = nt.n('ShaderNodeMapRange', in_1=0.25, in_2=0.6, in_3=1 - TARMAC_DEPTH, in_4=1.0)
        nt.link(ht, dp.inputs[0])
        sh = nt.math('MULTIPLY', nt.math('POWER', oc.outputs[2], TARMAC_AO), dp.outputs[0])
        cs = nt.vmath('SCALE', col)
        nt.link(sh, cs.node.inputs['Scale'])
        nt.link(cs, p.inputs['Base Color'])
        off = nt.vmath('MULTIPLY_ADD', nc, (2 * TARMAC_NORMAL, -2 * TARMAC_NORMAL, 0))
        off.node.inputs[2].default_value = (-TARMAC_NORMAL, TARMAC_NORMAL, 0)
        nt.link(nt.vmath('NORMALIZE', nt.vmath('ADD', nt.n('ShaderNodeNewGeometry').outputs['Normal'], off)), p.inputs['Normal'])
    return True


# textures the exporter cannot tell from the material (sampled in the base material next to others)
BASE_TEX = {'M_South_Swamp_WaterLilyCluster_01': 'T_South_Swamp_WaterLily_01_CA'}  # were flat grey plates on the water

# Stella Montis: snow piles have no colour texture, only ColorA/ColorB (0.76); the indoor sand (MI_SanboxTerrain_01) is
# its first layer tiled UV_tiling times and tinted (GlobalColorTint). By root material: linear colour / (tiles, tint)
FLAT_COLOR = {'M_SnowPile_01': (0.76, 0.76, 0.76), 'M_FZT_Snow_01': (0.76, 0.76, 0.78), 'M_FZT_SnowPiles_01': (0.76, 0.76, 0.78), 'M_SnowPile_02': (0.76, 0.76, 0.78)}
# linear colours of materials without any texture, from their colour parameters (floor lines, ladders, trims, pipes)
MAT_COLORS = json.load(open(os.path.join(os.path.dirname(os.path.abspath(__file__)), 'mat_colors.json')))
TILED = {'M_MeshTerrain': (10.0, (1.0, 0.73, 0.45))}


def material(tex, name, normal, lidar_tex, params=None):
    n = name or ''
    key = (tex, n, normal, bool(lidar_tex))
    if key in mat_cache:
        return mat_cache[key]
    tex = tex or BASE_TEX.get(n.split('|')[-1])
    m = bpy.data.materials.new(n or 'mat')
    nt = NT(m)
    lidar = bool(lidar_tex) or re.search(r'\|M_Nature_01_(South|Props)$', n)
    if re.search('Glass', n, re.I):
        g = nt.n('ShaderNodeBsdfPrincipled', in_Roughness=0.05, in_IOR=1.45)
        g.inputs['Base Color'].default_value = (0.72, 0.8, 0.85, 1)
        g.inputs['Transmission Weight'].default_value = 0.9
        nt.out(g.outputs[0])
    elif re.search('Wires|Cables|SplineThicken', n, re.I):
        g = nt.n('ShaderNodeBsdfPrincipled', in_Roughness=0.6)
        g.inputs['Base Color'].default_value = (0.012, 0.013, 0.016, 1)
        nt.out(g.outputs[0])
    elif re.search(r'\|M_(Water|Ocean)', n):
        # water planes (M_Water_01 has no base texture): dark, glossy, light ripple bump → reflects the sky
        g = nt.n('ShaderNodeBsdfPrincipled', in_Roughness=0.06, in_IOR=1.33)
        g.inputs['Base Color'].default_value = (*srgb([38, 50, 42]), 1)
        g.inputs['Specular IOR Level'].default_value = 0.6
        tc = nt.n('ShaderNodeTexCoord')
        nz = nt.n('ShaderNodeTexNoise', in_Scale=0.6, in_Detail=6.0)
        nt.link(tc.outputs['Object'], nz.inputs['Vector'])
        bump = nt.n('ShaderNodeBump', in_Strength=0.08, in_Distance=0.02)
        nt.link(nz.outputs['Fac'], bump.inputs['Height'])
        nt.link(bump.outputs[0], g.inputs['Normal'])
        nt.out(g.outputs[0])
    elif re.search('Decal|Mural|Sticker', n, re.I) and DECALS and params and decal(nt, params):
        pass
    elif re.search('Decal', n, re.I) or re.search(r'GroundPlane|\|M_FX_', n):
        # (the dust sheet under a debris pile has its mask in the base material: opaque, it hid the floor)
        nt.out(nt.n('ShaderNodeBsdfTransparent').outputs[0])
    elif n.split('|')[0] in EMISSIVE and os.environ.get('EMIT', '1') != '0':
        # self-lit light geometry (bulbs, tubes, screens, glow props): the MI's LightColor × LightIntensity.
        # Intensity 0 / missing = set at runtime by the lamp blueprint → a default; "_off" instances stay dark.
        e = EMISSIVE[n.split('|')[0]]
        col = e['color'] if max(e['color']) > 0.01 else [1, 1, 1]
        inten = e['intensity'] or EMIT_DEFAULT
        p = nt.n('ShaderNodeBsdfPrincipled', in_Roughness=0.3)
        p.inputs['Base Color'].default_value = (*[0.8 * c / max(col) for c in col], 1)
        if e['off']:
            nt.out(p.outputs[0])
        else:
            em = nt.n('ShaderNodeEmission', in_Strength=EMIT_GAIN * inten / max(col))
            em.inputs['Color'].default_value = (*col, 1)
            img = image(tex) if tex and e['parent'] == 'M_MasterLight_Emissive_01' else None
            if img:  # screens / panels: the texture is the emissive pattern
                t = nt.tex(img, nt._fliplink(nt.n('ShaderNodeUVMap').outputs[0]))
                nt.link(nt.vmath('MULTIPLY', t.outputs['Color'], (*col,)), em.inputs['Color'])
            add = nt.n('ShaderNodeAddShader')
            nt.link(p.outputs[0], add.inputs[0])
            nt.link(em.outputs[0], add.inputs[1])
            sh = add.outputs[0]
            if re.match(r'M_Light(Geo|Portal)', e['parent']):
                # light-only helper geometry (bounce cards / portals): lights the room, never seen by the camera
                lp = nt.n('ShaderNodeLightPath')
                mx = nt.n('ShaderNodeMixShader')
                nt.link(lp.outputs['Is Camera Ray'], mx.inputs[0])
                nt.link(em.outputs[0] if e['parent'].startswith('M_LightGeo') else nt.n('ShaderNodeBsdfTransparent').outputs[0], mx.inputs[1])
                nt.link(nt.n('ShaderNodeBsdfTransparent').outputs[0], mx.inputs[2])
                sh = mx.outputs[0]
            nt.out(sh)
    else:
        p = nt.n('ShaderNodeBsdfPrincipled', in_Roughness=0.85)
        p.inputs['Specular IOR Level'].default_value = 0.35
        img = image(tex) if tex else None
        if img:
            uv = nt._fliplink(nt.n('ShaderNodeUVMap').outputs[0])
            til = TILED.get(n.split('|')[-1])
            if til:
                uv = nt.vmath('MULTIPLY', uv, (til[0], til[0], 1.0))
            t = nt.tex(img, uv)
            if til:
                nt.link(nt.vmath('MULTIPLY', t.outputs['Color'], til[1]), p.inputs['Base Color'])
            elif n.endswith('|M_MedicalFacility_Floors_01_A'):  # masks packed in the colours; the game's ray tracing colour is grey
                bw = nt.n('ShaderNodeRGBToBW')
                nt.link(t.outputs['Color'], bw.inputs[0])
                nt.link(bw.outputs[0], p.inputs['Base Color'])
            else:
                nt.link(lidar_tint(nt, t.outputs['Color']) if lidar else t.outputs['Color'], p.inputs['Base Color'])
            trunk = None
            tx_p, sc_p = (params or {}).get('textures') or {}, (params or {}).get('scalars') or {}
            if re.search(r'\|M_Nature_01_TreeTrunk$', n) and re.search(r'_CX$', tex):
                # M_Nature_01_TreeTrunk: the _CX textures are colour layers with coverage in the alpha, and where the
                # alpha is 0 their RGB is compression garbage (black/white blocks: the "pixelated" trunk in 137).
                # Layers over a pale bark base: TrunkBaseColor (bark shreds, tiled TrunkTileU × TrunkTileV) when
                # EnableTrunkBlend, then BaseColor (the trunk's unique foot: roots, moss). The graph is cooked out:
                # the base colour is a guess, the foot's alpha is softened by BlendRange
                col = (*srgb(TRUNK_BASE), 1)
                if ((params or {}).get('switches') or {}).get('EnableTrunkBlend') and image(tx_p.get('TrunkBaseColor', '')):
                    tuv = nt.vmath('MULTIPLY', uv, (sc_p.get('TrunkTileU', 1.0), sc_p.get('TrunkTileV', 1.0), 1.0))
                    t2 = nt.tex(image(tx_p['TrunkBaseColor']), tuv)
                    col = nt.mix(t2.outputs['Alpha'], col, t2.outputs['Color'])
                    trunk = tuv
                br = sc_p.get('BlendRange', 0.2)
                mask = nt.n('ShaderNodeMapRange', in_1=0.5 - br, in_2=0.5 + br, interpolation_type='SMOOTHSTEP')
                nt.link(t.outputs['Alpha'], mask.inputs[0])
                col = nt.mix(mask.outputs[0], col, t.outputs['Color'])
                trunk = (trunk, mask.outputs[0])
                nt.link(lidar_tint(nt, col) if lidar else col, p.inputs['Base Color'])
            if re.search(r'_CA(_\d+)?$', tex, re.I) and re.search('Vegetation|Foliage|Leaves|Grass|Bush|Tree|Weed|Butterfly|PeeledPaint|CableSimplePlane|WaterLily', n, re.I):
                nt.link(nt.math('GREATER_THAN', t.outputs['Alpha'], 0.4), p.inputs['Alpha'])
                # leaves let light through: backlit foliage glows instead of going black
                tl = nt.n('ShaderNodeBsdfTranslucent')
                nt.link(t.outputs['Color'], tl.inputs['Color'])
                ms = nt.n('ShaderNodeMixShader', in_0=float(os.environ.get('LEAFT', 0.35)))
                nt.link(p.outputs[0], ms.inputs[1])
                nt.link(tl.outputs[0], ms.inputs[2])
                tr = nt.n('ShaderNodeBsdfTransparent')
                cut = nt.n('ShaderNodeMixShader')
                nt.link(nt.math('GREATER_THAN', t.outputs['Alpha'], 0.4), cut.inputs[0])
                nt.link(tr.outputs[0], cut.inputs[1])
                nt.link(ms.outputs[0], cut.inputs[2])
                nt.out(cut.outputs[0], cut=False)
                mat_cache[key] = m
                return m
            detail = DETAIL_TEX if re.search(r'\|M_Nature_01(_South|_Forest|_Props)?$', n) and os.environ.get('DETAIL') != '0' else None
            if detail and image(detail, False):
                # M_Nature_01 "-Detail Mapping": packed close-up detail (RG normal, B albedo, A roughness) tiled
                # 15×15 over UV0 — the cooked MI only sets the tiling, the texture is the parent's default
                duv = nt.vmath('SCALE', uv)
                duv.node.inputs['Scale'].default_value = DETAIL_TILE
                dt = nt.tex(image(detail, False), duv)
                sep_d = nt.n('ShaderNodeSeparateColor')
                nt.link(dt.outputs['Color'], sep_d.inputs[0])
                # albedo overlay around the texture mean (≈0.48)
                ov = nt.math('MULTIPLY_ADD', sep_d.outputs[2], 2.0 * DETAIL_ALBEDO / 0.48, 1 - 2.0 * DETAIL_ALBEDO)
                base_in = p.inputs['Base Color'].links[0].from_socket
                mod = nt.vmath('SCALE', base_in)
                nt.link(ov, mod.node.inputs['Scale'])
                nt.link(mod, p.inputs['Base Color'])
                det_n = dt.outputs['Color']
                if DETAIL2 > 0 and image(DETAIL2_TEX, False):
                    duv2 = nt.vmath('SCALE', uv)
                    duv2.node.inputs['Scale'].default_value = DETAIL2_TILE
                    dt2 = nt.tex(image(DETAIL2_TEX, False), duv2)
                    sep2 = nt.n('ShaderNodeSeparateColor')
                    nt.link(dt2.outputs['Color'], sep2.inputs[0])
                    a2 = DETAIL_ALBEDO * DETAIL2
                    ov2 = nt.math('MULTIPLY_ADD', sep2.outputs[2], 2.0 * a2 / 0.44, 1 - 2.0 * a2)
                    mod2 = nt.vmath('SCALE', mod)
                    nt.link(ov2, mod2.node.inputs['Scale'])
                    nt.link(mod2, p.inputs['Base Color'])
                    # normals: the two layers' XY around 0.5 averaged by weight (added later like the close-up)
                    det_n = nt.vmath('ADD', nt.vmath('SCALE', dt.outputs['Color']), nt.vmath('SCALE', dt2.outputs['Color']))
                    det_n.node.inputs[0].links[0].from_node.inputs['Scale'].default_value = 1 / (1 + DETAIL2)
                    det_n.node.inputs[1].links[0].from_node.inputs['Scale'].default_value = DETAIL2 / (1 + DETAIL2)
            else:
                det_n = None
            if normal and image(normal, False) and os.environ.get('NMAP') != '0':
                nm = nt.n('ShaderNodeNormalMap', in_Strength=1.0)
                nc = nt.tex(image(normal, False), uv).outputs['Color']
                tn = tx_p.get('TrunkNormal', '') if trunk and trunk[0] is not None else ''
                tn = next((x_ for x_ in (tn + '_n', tn) if tn and image(x_, False)), None)
                if tn:  # tree trunk: the tiled bark normal above the foot, as for the colour
                    nc = nt.mix(trunk[1], nt.tex(image(tn, False), trunk[0]).outputs['Color'], nc)
                if os.environ.get('NMAP') == 'flip':  # flip green
                    nc = nt.vmath('MULTIPLY_ADD', nc, (1, -1, 1))
                    nc.node.inputs[2].default_value = (0, 1, 0)
                if det_n is not None:  # whiteout-style blend: add the detail's XY (G flipped: DirectX → OpenGL)
                    dxy = nt.vmath('MULTIPLY_ADD', det_n, (2 * DETAIL_NORMAL, -2 * DETAIL_NORMAL, 0))
                    dxy.node.inputs[2].default_value = (-DETAIL_NORMAL, DETAIL_NORMAL, 0)
                    nc = nt.vmath('ADD', nc, dxy)
                nt.link(nc, nm.inputs['Color'])
                nt.link(nm.outputs[0], p.inputs['Normal'])
        elif re.search(r'\|M_Tarmac', n) and tarmac(nt, p, params):
            pass
        else:
            c = [0x6d, 0x7a, 0x45] if re.search('Grass|Weeds', n, re.I) else [0x8a, 0x85, 0x80]
            p.inputs['Base Color'].default_value = (*(MAT_COLORS.get(n.split('|')[0]) or FLAT_COLOR.get(n.split('|')[-1], srgb(c))), 1)
            p.inputs['Roughness'].default_value = 0.9
        if n.endswith('|M_FZT_Nature_01') and p.inputs['Base Color'].links:
            # Frozen Trail rocks: snow on the faces that look up ('1. SnowMask_Low/High'; mask from the slope, a guess)
            zn = nt.n('ShaderNodeSeparateXYZ')
            nt.link(nt.n('ShaderNodeNewGeometry').outputs['Normal'], zn.inputs[0])
            nz_ = nt.n('ShaderNodeTexNoise', in_Scale=1.5, in_Detail=4.0)
            nt.link(nt.n('ShaderNodeNewGeometry').outputs['Position'], nz_.inputs['Vector'])
            sm = nt.n('ShaderNodeMapRange', in_1=0.62, in_2=0.82, interpolation_type='SMOOTHSTEP')
            nt.link(nt.math('MULTIPLY_ADD', nt.math('SUBTRACT', nz_.outputs['Fac'], 0.5), 0.5, zn.outputs[2]), sm.inputs[0])
            nt.link(nt.mix(sm.outputs[0], p.inputs['Base Color'].links[0].from_socket, (0.70, 0.73, 0.78)), p.inputs['Base Color'])
        tint_(nt, p, params)
        sh = p.outputs[0]
        sw_ = (params or {}).get('switches') or {}
        if EMIT_XEM and params and sw_.get('Use Emissive') and os.environ.get('EMIT', '1') != '0':
            # prop preset with an emissive mask: EmissiveColor × EmissiveIntensity through the mask's blue
            # channel (R grime, G edges, B the lit parts), or the colour texture where "Use CR as Emissive". Intensity 0 = driven at runtime: lamps
            # (flood lights, poles) get the default, anything else stays dark
            sc_, vc_, tx_ = params.get('scalars') or {}, params.get('vectors') or {}, params.get('textures') or {}
            inten = sc_.get('EmissiveIntensity', 0.0) or (EMIT_DEFAULT if re.search('Light|Lamp|Flood', n) else 0.0)
            col = (vc_.get('EmissiveColor') or [1, 1, 1])[:3]
            mk = tx_.get('Packed Mask')
            if inten > 0 and (sw_.get('Use CR as Emissive') or (mk and image(mk, False))):
                em = nt.n('ShaderNodeEmission', in_Strength=EMIT_GAIN * EMIT_XEM_GAIN * inten)
                em.inputs['Color'].default_value = (*col, 1)
                uv_ = nt._fliplink(nt.n('ShaderNodeUVMap').outputs[0])
                if sw_.get('Use CR as Emissive') and img:
                    nt.link(nt.vmath('MULTIPLY', nt.tex(img, uv_).outputs['Color'], (*col,)), em.inputs['Color'])
                if mk and image(mk, False):
                    sep = nt.n('ShaderNodeSeparateColor')
                    nt.link(nt.tex(image(mk, False), uv_).outputs['Color'], sep.inputs[0])
                    nt.link(nt.math('MULTIPLY', sep.outputs[2], EMIT_GAIN * EMIT_XEM_GAIN * inten), em.inputs['Strength'])
                add = nt.n('ShaderNodeAddShader')
                nt.link(sh, add.inputs[0])
                nt.link(em.outputs[0], add.inputs[1])
                sh = add.outputs[0]
        tx_na = (params or {}).get('textures') or {}
        na = tx_na.get('NA') if re.search(r'\|M_PropPreset_Masked', n) else None
        if na and image(na, False) and os.environ.get('PROPMASK') != '0':
            # M_PropPreset_Masked+N(H|O)A: chain-link, steel grates, flat scrap. The opacity mask is the alpha of the
            # packed normal "NA" with its own tiling; without it the holes show the colour texture's garbage (156)
            sc_na = params.get('scalars') or {}
            k = sc_na.get('NA Tile', sc_na.get('NA Tiling Amount', 1.0))
            muv = nt._fliplink(nt.vmath('MULTIPLY', nt.n('ShaderNodeUVMap').outputs[0], (k, k, 1.0)))
            mx = nt.n('ShaderNodeMixShader')
            nt.link(nt.math('GREATER_THAN', nt.tex(image(na, False), muv).outputs['Alpha'], params.get('clip') or 0.3333), mx.inputs[0])
            nt.link(nt.n('ShaderNodeBsdfTransparent').outputs[0], mx.inputs[1])
            nt.link(sh, mx.inputs[2])
            sh = mx.outputs[0]
        # cut-away (top view) only for architecture/props: trees and rocks keep their old whole-object culling
        nt.out(sh, cut=not re.search(r'\|M_(Nature|Vegetation)', n))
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


def build_mesh(name, pos, idx, uv=None, nrm=None, mat_index=None, attrs=None):
    me = bpy.data.meshes.new(name)
    idx = idx[:, ::-1]  # mirror → reverse winding
    me.vertices.add(len(pos))
    me.vertices.foreach_set('co', pos.astype(np.float32).ravel())
    me.loops.add(idx.size)
    me.loops.foreach_set('vertex_index', idx.astype(np.int32).ravel())
    me.polygons.add(len(idx))
    me.polygons.foreach_set('loop_start', np.arange(0, idx.size, 3, dtype=np.int32))
    if uv is not None:
        lay = me.uv_layers.new(name='UVMap')
        lay.data.foreach_set('uv', uv[idx.ravel()].astype(np.float32).ravel())
    if mat_index is not None:
        me.polygons.foreach_set('material_index', mat_index.astype(np.int32))
    for k, (dom, typ, data) in (attrs or {}).items():
        a = me.attributes.new(k, typ, dom)
        a.data.foreach_set('color' if typ == 'FLOAT_COLOR' else 'vector' if typ in ('FLOAT2', 'FLOAT_VECTOR') else 'value',
                           data.astype(np.float32).ravel())
    me.update(calc_edges=True)
    me.shade_smooth()
    if nrm is not None and os.environ.get('MESH_NORMALS'):  # game normals break foliage shading here; Blender's are fine
        me.normals_split_custom_set_from_vertices(nrm.astype(np.float32))
    return me


mesh_cache = {}


spot_grass = {}  # mesh path → views that scatter it as grass: loaded tinted, also where placed as near/far meshes


def bend(pos, nrm, meta, tag):
    """USplineMeshComponent: the mesh's X axis follows a Hermite curve, Y/Z its cross-section (scale, offset, roll);
    tag = the numbers scene.py spline_tag wrote. UE units and axes."""
    c = np.array([float(x) for x in tag.split(',')])
    p0, t0_, p1, t1, s0, s1, o0, o1, (r0, r1) = np.split(c, [3, 6, 9, 12, 14, 16, 18, 20])
    x0, x1 = meta['bounds']['min'][0], meta['bounds']['max'][0]
    a = ((pos[:, 0] - x0) / max(x1 - x0, 1e-6))[:, None].astype(float)
    P = (2 * a**3 - 3 * a**2 + 1) * p0 + (a**3 - 2 * a**2 + a) * t0_ + (a**3 - a**2) * t1 + (3 * a**2 - 2 * a**3) * p1
    D = (6 * a**2 - 6 * a) * p0 + (3 * a**2 - 4 * a + 1) * t0_ + (3 * a**2 - 2 * a) * t1 + (6 * a - 6 * a**2) * p1
    unit = lambda v: v / np.maximum(np.linalg.norm(v, axis=1, keepdims=True), 1e-9)
    D = unit(D)
    bx = unit(np.cross([0.0, 0.0, 1.0], D))
    by = unit(np.cross(D, bx))
    P = P + ((1 - a) * o0[0] + a * o1[0]) * bx + ((1 - a) * o0[1] + a * o1[1]) * by
    r = (1 - a) * r0 + a * r1
    X, Y = np.cos(r) * bx - np.sin(r) * by, np.cos(r) * by + np.sin(r) * bx
    sc_ = (1 - a) * s0 + a * s1
    out = P + pos[:, 1:2] * sc_[:, :1] * X + pos[:, 2:3] * sc_[:, 1:] * Y
    return out.astype(np.float32), unit(nrm[:, :1] * D + nrm[:, 1:2] * X + nrm[:, 2:3] * Y).astype(np.float32)


def load_mesh(path, tint=False, view=None):
    # one view alone loads its grass meshes (tinted) before anything else, so any later use of the same mesh gets
    # the tinted one; keyed by (path, tint) so a batch reproduces that per spot. view=None: tinted if any view
    # scatters it (callers split the views where they disagree, see grass_split)
    tint = bool(tint or (path in spot_grass if view is None else view in spot_grass.get(path, ())))
    if (path, tint) in mesh_cache:
        return mesh_cache[(path, tint)]
    path_, _, sp = path.partition('#sp=')
    h = sha16(path_)
    try:
        meta = json.load(open(f'{A3}/m/{h}.json'))
    except FileNotFoundError:
        meta = {'error': 1}
    if meta.get('error') or not os.path.exists(f'{A3}/m/{h}.bin'):
        mesh_cache[(path, tint)] = (None, meta)
        return mesh_cache[(path, tint)]
    pos, nrm, uv, idx = read_bin(f'{A3}/m/{h}.bin')
    if sp:
        pos, nrm = bend(pos, nrm, meta, sp)
        meta['bounds'] = {'min': pos.min(0).tolist(), 'max': pos.max(0).tolist()}
    tri_mat = np.zeros(len(idx), np.int32)
    for i, s in enumerate(meta['sections']):
        tri_mat[s['first'] // 3:(s['first'] + s['count']) // 3] = i
    me = build_mesh(os.path.basename(path_), pos * [S, -S, S], idx, uv, nrm * [1, -1, 1], tri_mat)
    g = lambda k, i: (meta.get(k) or [None] * 99)[i]
    try:  # decal / emissive-mask parameters (exporter matparams)
        mp = json.load(open(f'{A3}/m/{h}.params.json'))['sections']
    except (FileNotFoundError, KeyError):
        mp = []
    for i, _ in enumerate(meta['sections']):
        me.materials.append(material(g('materials', i), g('matNames', i), g('normals', i), g('lidar', i) or tint,
                                     mp[i] if i < len(mp) else None))
    mesh_cache[(path, tint)] = (me, meta)
    return mesh_cache[(path, tint)]


def world_box(meta, M):
    lo, hi = np.array(meta['bounds']['min']), np.array(meta['bounds']['max'])
    c = np.array([[x, y, z, 1] for x in (lo[0], hi[0]) for y in (lo[1], hi[1]) for z in (lo[2], hi[2])])
    w = (M @ c.T).T[:, :3]
    return w.min(0), w.max(0)


def box_dist(lo, hi, p):
    return float(np.linalg.norm(np.maximum(0, np.maximum(lo - p, p - hi))))


solids, terrain = [], []
placed = set()
top_skip, top_skip_sigs = [], set()
n_inst = 0


def grass_split(path):
    """(tinted view,) when only some of the built views scatter this mesh as grass (VIEWS has ≤ 2 entries)"""
    gv = spot_grass.get(path, ())
    return tuple(gv) if 0 < len(gv) < len(VIEWS) else ()


def already_placed(path, M):
    """the per-spot list and the map-wide big-mesh list both name the same instance, the latter rounded to 0.001:
    comparing positions rounded to 1 cm took x.5 for two objects, and the doubled floor rendered as black saw teeth.
    Same place but turned (pieces around a shared pivot) is another object"""
    pos = M[:3, 3]
    for M2 in placed_near.get((path, *np.round(pos / 4).astype(int)), ()):
        if np.abs(M2[:3, 3] - pos).max() < 0.5 and np.abs(M2[:3, :3] - M[:3, :3]).max() < 0.02:
            return True
    for c in {(*np.round((pos + np.array(d)) / 4).astype(int),) for d in itertools.product((-0.6, 0.6), repeat=3)}:
        placed_near.setdefault((path, *c), []).append(M)
    return False


def place(path, mats, keep_fn, coll, solid=True):
    global n_inst
    me, meta = load_mesh(path)
    if me is None:
        return
    split = grass_split(path)
    me_u = load_mesh(path, view='-')[0] if split else None
    # SM_LightBlockBox_*: invisible in game. Rendered, the 76 × 45 m boxes over the spillway (132) read as flat
    # grey walls and roofs
    blocker = bool(re.search(r'/SM_(LightBlockBox|MCP_Lightblocker|Occluders_X_|MCP_Assembly_Occluder)', path))
    solid = solid and not blocker
    for arr in mats:
        M = ue_matrix(arr)
        lo, hi = world_box(meta, M)
        if not keep_fn(lo, hi, M):
            continue
        sig = (path, tuple(np.round(M[:3, 3], 0)))
        if already_placed(path, M):
            continue
        placed.add(sig)
        ob = bpy.data.objects.new(me.name, me)
        ob.matrix_world = to_blender_matrix(M)
        if LOW_CUT:  # faces of two meshes in the same plane shade each other black: up to 3 mm apart, by mesh
            ob.location += Vector((1, 1, 1)) * (int(sha16(path), 16) % 16 * 0.0002)
        coll.objects.link(ob)
        n_inst += 1
        if blocker:  # shadow only: the game hides these boxes and uses them to keep sunlight out of interiors
            ob.visible_camera = ob.visible_diffuse = ob.visible_glossy = ob.visible_transmission = False
            ob.visible_volume_scatter = False
        skip_top = coll.name.startswith('near') and 'top' in VIEWS and lo[2] > T[2] + 250
        if skip_top:
            top_skip.append(ob)
            top_skip_sigs.add(sig)
        if split:  # grass in one view only: this object is tinted for those views, an untinted copy for the rest
            view_only[split[0]].append(ob)
            for v in VIEWS:
                if v != split[0] and not (v == 'top' and skip_top):
                    ob2 = bpy.data.objects.new(me_u.name, me_u)
                    ob2.matrix_world = ob.matrix_world
                    coll.objects.link(ob2)
                    view_only[v].append(ob2)
        # solid for camera visibility unless the mesh is only glass/decals (one leak decal on a whole building
        # used to make the building see-through for the camera search)
        if solid and not all(re.search('Glass|Decal', m or '') for m in (meta.get('matNames') or ['x'])):
            solids.append(ob)


# ---------------------------------------------------------------- lighting
def kelvin(t):
    k = t / 100
    r = 255 if k <= 66 else 329.698727446 * (k - 60) ** -0.1332047592
    g = 99.4708025861 * math.log(k) - 161.1195681661 if k <= 66 else 288.1221695283 * (k - 60) ** -0.0755148492
    bb = 255 if k >= 66 else 0 if k <= 19 else 138.5177312231 * math.log(k - 10) - 305.0447927307
    return srgb([min(255, max(0, v)) for v in (r, g, bb)])


presets = json.load(open(f"{ROOT}/public/data/{sc['map']}.lighting.json"))
L = presets[PRESET or DAY[sc['map']]]
p, yw = math.radians(L['sun']['pitch']), math.radians(L['sun']['yaw'])
fwd_ue = np.array([math.cos(p) * math.cos(yw), math.cos(p) * math.sin(yw), math.sin(p)])
to_sun = -fwd_ue
to_sun[2] = max(to_sun[2], 0.05)
to_sun /= np.linalg.norm(to_sun)
to_sun_b = Vector((to_sun[0], -to_sun[1], to_sun[2]))
elev = math.asin(to_sun_b.z)

SKY_STRENGTH = float(os.environ.get('SKY', 0.1))
SUN_STRENGTH = float(os.environ.get('SUN', 5.0))
FOG_GAIN = float(os.environ.get('FOGGAIN', 1.0))
SKY.update(sun_elevation=elev, altitude=float(os.environ.get('ALT', 300)), air_density=1.0, aerosol_density=float(os.environ.get('AEROSOL', 1.5)),
           ozone_density=1.0)
SKY['sun_rotation'] = math.atan2(to_sun_b.x, to_sun_b.y) + float(os.environ.get('SUNROT', 0))

world = bpy.data.worlds.new('sky')
scene.world = world
wt = NT(world)
bg = wt.n('ShaderNodeBackground', in_Strength=SKY_STRENGTH)
wt.link(sky_node(wt).outputs[0], bg.inputs[0])
wo = wt.n('ShaderNodeOutputWorld')
if VOID > 0:  # under the top-view cut, camera rays below the horizon that leave the scene see flat dark ground, not sky
    void = wt.n('ShaderNodeBackground', in_Strength=VOID)
    # dark soil, not grey: seen through terrain holes opened by the cut (the road over the culvert in 124/125)
    # a light grey read as a white slab after the indoor exposure
    void.inputs['Color'].default_value = (*srgb([int(x) for x in os.environ.get('VOID_RGB', '46,40,34').split(',')]), 1)
    won = wt.n('ShaderNodeAttribute', attribute_type='VIEW_LAYER', attribute_name='cut')
    wlp = wt.n('ShaderNodeLightPath')
    wsep = wt.n('ShaderNodeSeparateXYZ')
    wt.link(wt.n('ShaderNodeNewGeometry').outputs['Incoming'], wsep.inputs[0])  # incoming points back at the camera
    wf = wt.math('MULTIPLY', wt.math('MULTIPLY', won.outputs['Fac'], wlp.outputs['Is Camera Ray']), wt.math('GREATER_THAN', wsep.outputs[2], 0.0))
    wm = wt.n('ShaderNodeMixShader')
    wt.link(wf, wm.inputs[0])
    wt.link(bg.outputs[0], wm.inputs[1])
    wt.link(void.outputs[0], wm.inputs[2])
    wt.link(wm.outputs[0], wo.inputs[0])
else:
    wt.link(bg.outputs[0], wo.inputs[0])

# sun lamp: Kelvin × atmospheric transmittance (same as render.js), lights the scene with sharp shadows
tint = np.array(kelvin(L['sun'].get('temperature') or 6500)) * np.array(L['sun']['color'])
el = max(1.0, math.degrees(math.asin(max(0.02, to_sun_b.z))))
airmass = 1 / (math.sin(math.radians(el)) + 0.50572 * (el + 6.07995) ** -1.6364)
ray = (L.get('atmosphere') or {}).get('rayleigh') or [0.175, 0.409, 1.0]
rs = ((L.get('atmosphere') or {}).get('rayleighScale') or 0.0331) / 0.0331
beta = [bb * (ray[i] / [0.175, 0.409, 1.0][i]) ** 0.25 for i, bb in enumerate([5.8e-6, 13.5e-6, 33.1e-6])]
trans = np.array([math.exp(-bb * 8000 * airmass * rs * 0.35) for bb in beta])
tint = tint * trans / trans.max()
sun_data = bpy.data.lights.new('sun', 'SUN')
sun_data.energy = SUN_STRENGTH
sun_data.color = tuple(tint / tint.max())
sun_data.angle = math.radians(0.8)
sun = bpy.data.objects.new('sun', sun_data)
sun.rotation_euler = (-to_sun_b).to_track_quat('-Z', 'Y').to_euler()
col.objects.link(sun)

prof('sun_world')
# ---------------------------------------------------------------- scene content
TILE, DETAIL_QUADS = 1008, 4
TILE_ORG = ground_layers.ORIGIN.get(sc['map'], (0, 0))


def set_lidar(meta, m):
    if LIDAR or not meta.get('sectionBase') or not meta.get('color'):
        return
    img = image(re.sub(r'_x\d+_y\d+$', '_Meshes', meta['color']))
    if not img:
        return
    LIDAR.update(origin=(m[12] - meta['sectionBase'][0] * m[0], m[13] - meta['sectionBase'][1] * m[5]),
                 size=8 * TILE * m[0], img=img)


def world_pos(local, m):
    M = ue_matrix(m)
    w = (M[:3, :3] @ local.T).T + M[:3, 3]
    return w * [S, -S, S]


def antitile(nt, img, d, seed):
    """break the 4 m repeat of a ground layer: a second sample rotated 37°, scaled ×0.63 and shifted, blended by
    a soft noise mask, times a large-scale brightness variation (all in landscape-quad space, so seamless across
    proxies)"""
    if os.environ.get('ANTITILE') == '0':
        return nt.tex(img, d).outputs['Color']
    a = nt.tex(img, d).outputs['Color']
    rot = nt.n('ShaderNodeVectorRotate', rotation_type='Z_AXIS', in_Angle=math.radians(37 + 23 * seed))
    nt.link(d, rot.inputs['Vector'])
    d2 = nt.vmath('MULTIPLY_ADD', rot.outputs[0], (0.63, 0.63, 1))
    d2.node.inputs[2].default_value = (0.37 + seed * 0.21, 0.71 - seed * 0.13, 0)
    b = nt.tex(img, d2).outputs['Color']
    nz = nt.n('ShaderNodeTexNoise', in_Scale=0.35, in_Detail=2.0, in_Roughness=0.5)
    nt.link(d, nz.inputs['Vector'])
    ramp = nt.n('ShaderNodeMapRange', in_1=0.4, in_2=0.6)
    nt.link(nz.outputs['Fac'], ramp.inputs[0])
    ab = nt.mix(ramp.outputs[0], a, b)
    nz2 = nt.n('ShaderNodeTexNoise', in_Scale=0.045, in_Detail=3.0)
    nt.link(d, nz2.inputs['Vector'])
    br = nt.n('ShaderNodeMapRange', in_1=0.3, in_2=0.7, in_3=0.78, in_4=1.18)
    nt.link(nz2.outputs['Fac'], br.inputs[0])
    out = nt.vmath('SCALE', ab)
    nt.link(br.outputs[0], out.node.inputs['Scale'])
    return out


def terrain_material(h, meta, quads, has_color, me):
    m = bpy.data.materials.new('terrain_' + h)
    nt = NT(m)
    p = nt.n('ShaderNodeBsdfPrincipled', in_Roughness=1.0)
    p.inputs['Specular IOR Level'].default_value = 0.25
    layers = meta.get('layers') or []
    ground = None
    if layers and os.path.exists(f'{A3}/l/{h}.w.bin'):
        w = nt.n('ShaderNodeAttribute', attribute_name='W', attribute_type='GEOMETRY')
        sepw = nt.n('ShaderNodeSeparateColor')
        nt.link(w.outputs['Color'], sepw.inputs[0])
        luv = nt.n('ShaderNodeAttribute', attribute_name='luv').outputs['Vector']
        d = nt.vmath('SCALE', luv)
        d.node.inputs['Scale'].default_value = 1 / DETAIL_QUADS
        acc = None
        chans = [sepw.outputs[0], sepw.outputs[1], sepw.outputs[2], w.outputs['Alpha']]
        for k, lname in enumerate(me['_top']):
            l = layers[lname]
            if re.match('Snow_', l['name']) and not l.get('texture'):  # Frozen Trail: its snow layers have no colour texture
                c = nt.n('ShaderNodeRGB')
                c.outputs[0].default_value = (0.70, 0.73, 0.78, 1)
                col_out = c.outputs[0]
            elif re.search('Grass', l['name']) and not l.get('texture'):
                c = nt.n('ShaderNodeRGB')
                g = GROUND_LUM.get(l['name'], 0.5)
                c.outputs[0].default_value = (*[g * v for v in srgb(ground_layers.GRASS_TINT)], 1)
                col_out = c.outputs[0]
            elif l.get('texture') and image(l['texture']):
                # brightness from the in-game map image (scripts/ground_albedo.py)
                col_out = nt.vmath('SCALE', antitile(nt, image(l['texture']), d, k))
                col_out.node.inputs['Scale'].default_value = GROUND_LUM.get(l['name'], 0.4 if has_color else 1.0)
            else:
                c = nt.n('ShaderNodeRGB')
                c.outputs[0].default_value = (*srgb([128, 116, 96]), 1)
                col_out = c.outputs[0]
            term = nt.mix(chans[k], (0, 0, 0), col_out)
            acc = term if acc is None else nt.mix(1.0, acc, term, 'ADD')
        if acc is not None:
            ws = nt.math('ADD', nt.math('ADD', chans[0], chans[1]), nt.math('ADD', chans[2], chans[3]))
            ws_c = nt.math('MAXIMUM', ws, 1e-3)
            cx = nt.n('ShaderNodeCombineXYZ')
            norm = nt.vmath('DIVIDE', acc, cx.outputs[0])
            for i in range(3):
                nt.link(ws_c, cx.inputs[i])
        # unpainted ground (no layer weight; whole components carry only the visibility layer, 114): the game shows
        # its base ground there, not a flat colour. GROUND_DEFAULT_TEX=0: the old flat dark brown
        base = (*srgb([56, 48, 38]),)
        if GROUND_DEFAULT and os.environ.get('GROUND_DEFAULT_TEX', '1') == '1' and image(GROUND_DEFAULT):
            g = next((GROUND_LUM[l['name']] for l in layers if l.get('texture') == GROUND_DEFAULT and l['name'] in GROUND_LUM), 0.4 if has_color else 1.0)
            base = nt.vmath('SCALE', antitile(nt, image(GROUND_DEFAULT), d, 7))
            base.node.inputs['Scale'].default_value = g
        if acc is None:
            ground = base
        else:
            ground = nt.mix(nt.math('MINIMUM', nt.math('MULTIPLY', ws, 3.0), 1.0), base, norm)
    if has_color:
        cuv = nt.n('ShaderNodeAttribute', attribute_name='cuv').outputs['Vector']
        t = nt.tex(image(meta['color']), nt._fliplink(cuv), ext='EXTEND')
        cm = nt.vmath('SCALE', t.outputs['Color'])
        # the detail layers are dark (~0.07 linear albedo); the game brightens them with the colour map — calibrated
        # so the ground sits near the world colour map's brightness (GROUND_GAIN)
        cm.node.inputs['Scale'].default_value = float(os.environ.get('GROUND_GAIN', 2.5)) / 0.68
        ground = nt.mix(1.0, ground, cm, 'MULTIPLY') if ground is not None else cm
    if ground is None:
        p.inputs['Base Color'].default_value = (*srgb([0x7d, 0x73, 0x5f]), 1)
    else:
        nt.link(ground, p.inputs['Base Color'])
    nt.out(p.outputs[0], cut=False)
    return m


# ---------------------------------------------------------------- instancing (geometry nodes)
gn_cache = {}


def instancer(name, path, locs, rots, scls, coll, shadow=True, view=None):
    """many instances of one mesh as a single point cloud + Instance on Points (fast to build, cheap to render)"""
    me_src, meta = load_mesh(path, view=view)
    if me_src is None or not len(locs):
        return 0
    src = bpy.data.objects.get('src_' + me_src.name) or bpy.data.objects.new('src_' + me_src.name, me_src)
    pts = bpy.data.meshes.new(name)
    pts.vertices.add(len(locs))
    pts.vertices.foreach_set('co', np.asarray(locs, np.float32).ravel())
    for an, data in (('rot', rots), ('scl', scls)):
        a = pts.attributes.new(an, 'FLOAT_VECTOR', 'POINT')
        a.data.foreach_set('vector', np.asarray(data, np.float32).ravel())
    ob = bpy.data.objects.new(name, pts)
    coll.objects.link(ob)
    if src.name not in gn_cache:  # one tiny node group per source mesh (object set on the Object Info node)
        ng = bpy.data.node_groups.new('inst_' + src.name, 'GeometryNodeTree')
        ng.interface.new_socket('Geometry', in_out='INPUT', socket_type='NodeSocketGeometry')
        ng.interface.new_socket('Geometry', in_out='OUTPUT', socket_type='NodeSocketGeometry')
        gi, go = ng.nodes.new('NodeGroupInput'), ng.nodes.new('NodeGroupOutput')
        oi = ng.nodes.new('GeometryNodeObjectInfo')
        oi.transform_space = 'ORIGINAL'
        oi.inputs['Object'].default_value = src
        oi.inputs['As Instance'].default_value = True
        iop = ng.nodes.new('GeometryNodeInstanceOnPoints')
        ra, sa = ng.nodes.new('GeometryNodeInputNamedAttribute'), ng.nodes.new('GeometryNodeInputNamedAttribute')
        for na, nm in ((ra, 'rot'), (sa, 'scl')):
            na.data_type = 'FLOAT_VECTOR'
            na.inputs['Name'].default_value = nm
        L = ng.links.new
        L(gi.outputs[0], iop.inputs['Points'])
        L(oi.outputs['Geometry'], iop.inputs['Instance'])
        er = ng.nodes.new('FunctionNodeEulerToRotation')
        L(ra.outputs['Attribute'], er.inputs[0])
        L(er.outputs[0], iop.inputs['Rotation'])
        L(sa.outputs['Attribute'], iop.inputs['Scale'])
        L(iop.outputs['Instances'], go.inputs[0])
        gn_cache[src.name] = ng
    mod = ob.modifiers.new('inst', 'NODES')
    mod.node_group = gn_cache[src.name]
    ob.visible_shadow = shadow
    return len(locs)


# ---------------------------------------------------------------- landscape grass (runtime foliage in the game)
# public/data/<Map>.grass.json (scripts/grass.py): per paint layer, the LandscapeGrassType varieties
# (mesh, density per 10×10 m, scale ranges, cull distance). Scattered here like UE does: random points, kept with
# probability = layer weight, not on holes or slopes steeper than ~40°, aligned to the ground, random yaw.
try:
    GRASS = json.load(open(f"{ROOT}/public/data/{sc['map']}.grass.json"))
except FileNotFoundError:
    GRASS = {}
GRASS_RANGE = float(os.environ.get('GRASS_RANGE', 150))  # m, cap on the cull distance
GRASS_ON = os.environ.get('GRASS', '1') == '1'
_glf = f"{ROOT}/public/data/{sc['map']}.ground.json"
GROUND_LUM = json.load(open(_glf)) if os.path.exists(_glf) else {}


def scatter_grass(h, m, pos, quads, planes, n, layers, vis, VIEW):
    M = ue_matrix(m)
    q_m = np.linalg.norm(M[:3, 0]) / 100  # metres per landscape quad
    inv = np.linalg.inv(M)
    tl = inv @ np.array([T[0], T[1], T[2], 1.0])
    # world positions on the vertex grid (Blender metres) for height / normal lookup
    G = np.zeros((quads + 1, quads + 1, 3))
    gx, gy = np.round(pos[:, 0]).astype(int), np.round(pos[:, 1]).astype(int)
    G[np.clip(gy, 0, quads), np.clip(gx, 0, quads)] = world_pos(pos, m)
    for li, l in enumerate(layers):
        vs = GRASS.get(l['name'].replace('_LayerInfo', ''))
        if not vs:
            continue
        plane = planes[li].reshape(n, n)
        if plane.max() == 0:
            continue
        for vi_, v in enumerate(vs):
            r = min(v['end_cull'] / 100, GRASS_RANGE)
            if VIEW == 'top':
                r = min(r, R / 100 + 10)
            rq = r / q_m
            x0, x1 = max(0, tl[0] - rq), min(quads - 1e-3, tl[0] + rq)
            y0, y1 = max(0, tl[1] - rq), min(quads - 1e-3, tl[1] + rq)
            if x0 >= x1 or y0 >= y1:
                continue
            cnt = int(v['density'] / 100 * (x1 - x0) * (y1 - y0) * q_m * q_m)
            if cnt <= 0:
                continue
            rs = np.random.default_rng(int(h[:8], 16) ^ (li * 7919 + vi_ * 104729))
            cnt = min(cnt, 60000)
            x, y = rs.uniform(x0, x1, cnt), rs.uniform(y0, y1, cnt)
            keep = np.hypot(x - tl[0], y - tl[1]) <= rq
            wi = np.clip(np.round(y * (n - 1) / quads).astype(int), 0, n - 1) * n + np.clip(np.round(x * (n - 1) / quads).astype(int), 0, n - 1)
            keep &= rs.random(cnt) < plane.ravel()[wi] / 255
            if vis >= 0:
                keep &= planes[vis][wi] < 128
            x, y = x[keep], y[keep]
            if not len(x):
                continue
            xi, yi = np.floor(x).astype(int), np.floor(y).astype(int)
            fx, fy = (x - xi)[:, None], (y - yi)[:, None]
            p00, p10, p01, p11 = G[yi, xi], G[yi, xi + 1], G[yi + 1, xi], G[yi + 1, xi + 1]
            loc = p00 * (1 - fx) * (1 - fy) + p10 * fx * (1 - fy) + p01 * (1 - fx) * fy + p11 * fx * fy
            nrm = np.cross(p10 - p00, p01 - p00)
            nrm /= np.linalg.norm(nrm, axis=1, keepdims=True) + 1e-9
            nrm *= np.sign(nrm[:, 2:3] + 1e-9)
            ok = (nrm[:, 2] > 0.75) & (np.abs(G[yi, xi, 2]) > 0)  # slope < ~41°, inside the grid
            loc, nrm = loc[ok], nrm[ok]
            k = len(loc)
            if not k:
                continue
            sx = rs.uniform(*v['scale_x'], k)
            if v['scaling'] == 'Free':
                scl = np.stack([sx, rs.uniform(*v['scale_y'], k), rs.uniform(*v['scale_z'], k)], 1)
            elif v['scaling'] == 'LockXY':
                scl = np.stack([sx, sx, rs.uniform(*v['scale_z'], k)], 1)
            else:
                scl = np.stack([sx, sx, sx], 1)
            yaw = rs.uniform(0, 2 * math.pi, k) if v['random_rotation'] else np.zeros(k)
            # tilt towards the ground normal (Euler XY from the normal), then yaw
            tilt_x = -np.arcsin(np.clip(nrm[:, 1], -1, 1)) if v['align'] else np.zeros(k)
            tilt_y = np.arctan2(nrm[:, 0], nrm[:, 2]) if v['align'] else np.zeros(k)
            rot = np.stack([tilt_x, tilt_y, yaw], 1)
            d = grass_inst[VIEW].setdefault(v['mesh'], [[], [], []])
            d[0].append(loc)
            d[1].append(rot)
            d[2].append(scl)


try:
    FAR = json.load(open(f"{ROOT}/scenes/{sc['map']}/_far.json"))
except FileNotFoundError:
    FAR = None
# Scene files list the landscape proxies whose origin (a corner) is within 300 m, but a proxy is ~252 m wide, so a
# spot near a proxy's far edge missed its own tile (37 of 1099 TheDam scenes) or one next to it (501): the blurry
# far-background LOD showed instead. LAND_REACH (cm, 0 = the scene's list only) adds every proxy whose square lies
# within that distance of the spot.
LAND_REACH = float(os.environ.get('LAND_REACH', 8000))
_ox = sorted({c['matrix'][12] for c in (FAR or {}).get('landscape') or []})
PROXY_CM = min((b_ - a_ for a_, b_ in zip(_ox, _ox[1:]) if b_ - a_ > 1), default=25200)


def land_list(sc, T):
    out = list(sc.get('landscape') or [])
    if LAND_REACH > 0 and FAR:
        have = {c['proxy'] for c in out}
        for c in FAR.get('landscape') or []:
            ax, ay = c['matrix'][12], c['matrix'][13]
            d = math.hypot(max(ax - T[0], 0, T[0] - ax - PROXY_CM), max(ay - T[1], 0, T[1] - ay - PROXY_CM))
            if c['proxy'] not in have and d <= LAND_REACH:
                out.append(c)
    return out


cut_nodes = []  # (tree, output, original surface socket, inserted node names) while the cut-away is in


def remove_cutaway():
    for t, o, src, names in cut_nodes:
        t.links.new(src, o.inputs['Surface'])
        for nm in names:
            t.nodes.remove(t.nodes[nm])
    cut_nodes.clear()


def end_spot():
    """drop everything of this spot but the caches: meshes, materials, images, node groups (fake users)"""
    cut_mats.clear()
    cut_rock_mats.clear()
    if cut_nodes:
        remove_cutaway()
        prof('cutaway_remove')
    # one batch_remove: removing objects one by one re-scans the ID users each time (~30 s for ~7000 objects)
    bpy.data.batch_remove([ob for ob in scene.objects if ob != sun] + list(bpy.data.collections))
    prof('end_spot_remove')
    for me, _ in mesh_cache.values():
        if me is not None:
            me.use_fake_user = True
    for m in mat_cache.values():
        m.use_fake_user = True
    for im in images.values():
        if im is not None:
            im.use_fake_user = True
    for ng in gn_cache.values():
        ng.use_fake_user = True
        ng.nodes['Object Info'].inputs['Object'].default_value.use_fake_user = True
    cut_outputs[:] = [e for e in cut_outputs if e[0] is not None and e[0].use_fake_user]
    bpy.data.orphans_purge(do_local_ids=True, do_linked_ids=True, do_recursive=True)
    raycast.drop_cache()  # purged meshes' addresses can be reused by the next spot's
    prof('end_spot_purge')


for SPOT_I, (SCENE, VIEW_ARG, OUT_ARG) in enumerate(SPOTS):
    if SPOT_I:
        end_spot()
        t0 = _pt[0] = time.monotonic()
    sc = json.load(open(os.path.join(ROOT, SCENE)))
    T = np.array(sc['target'], float)
    R = sc['radius']
    VIEWS = ['eye', 'top'] if VIEW_ARG == 'both' else [VIEW_ARG]
    print(f'spot {SPOT_I + 1}/{len(SPOTS)} {os.path.basename(SCENE)[:-5]} {VIEW_ARG}', flush=True)
    grass_inst = {v: {} for v in VIEWS}  # per view: mesh → [locs, rots, scales]
    solids, terrain = [], []
    placed, placed_near = set(), {}
    top_skip, top_skip_sigs = [], set()
    eye_roof = None
    CUT_H = 250.0  # cm above the spot: where the top view cuts a building open
    # The Dam was approved without these. Stella Montis has halls over 25 m high (their spots counted as outdoors, and
    # the roof kept the light out), ceilings under 2.5 m, and floors of two meshes in one plane
    LOW_CUT = sc['map'] != 'TheDam_02'
    ROOF_REACH = 80.0 if LOW_CUT else 25.0
    n_inst = 0
    spot_grass = {}
    LAND = land_list(sc, T)
    # the base ground texture for unpainted terrain: the most used fine/dirt layer of this spot's components
    _gd = Counter()
    for c in LAND:
        h_ = sha16(c['pkg'] + '|' + c['proxy'])
        if os.path.exists(f'{A3}/l/{h_}.json'):
            for l_ in json.load(open(f'{A3}/l/{h_}.json')).get('layers') or []:
                if l_.get('texture') and re.search(r'Fine|Dirt_Layer', l_['name']):
                    _gd[l_['texture']] += 1
    GROUND_DEFAULT = _gd.most_common(1)[0][0] if _gd else None
    for c in LAND:
        h = sha16(f"{c['pkg']}|{c['proxy']}")
        if not os.path.exists(f'{A3}/l/{h}.bin'):
            continue
        try:
            meta = json.load(open(f'{A3}/l/{h}.json'))
        except FileNotFoundError:
            meta = {}
        set_lidar(meta, c['matrix'])
        pos, _, _, idx = read_bin(f'{A3}/l/{h}.bin')
        quads = round(math.sqrt(len(pos))) - 1
        attrs = {'luv': ('POINT', 'FLOAT2', pos[:, :2].copy())}
        tile = re.search(r'_x(\d+)_y(\d+)', meta.get('color') or '')
        if tile and meta.get('sectionBase'):
            cu = (meta['sectionBase'][0] + pos[:, 0] - (int(tile[1]) + TILE_ORG[0]) * TILE) / TILE
            cv = (meta['sectionBase'][1] + pos[:, 1] - (int(tile[2]) + TILE_ORG[1]) * TILE) / TILE
            attrs['cuv'] = ('POINT', 'FLOAT2', np.stack([cu, cv], 1))
        top = []
        layers = meta.get('layers') or []
        if layers and os.path.exists(f'{A3}/l/{h}.w.bin'):
            wb = open(f'{A3}/l/{h}.w.bin', 'rb').read()
            n, nl = np.frombuffer(wb, np.uint32, 2)
            planes = np.frombuffer(wb, np.uint8, n * n * nl, 8).reshape(nl, n * n)
            if sc['map'] != 'TheDam_02':  # approved with the layers averaged; stacked, its river beds lose most stones
                planes = ground_layers.stack([l['name'] for l in layers], planes)
            xi = np.clip(np.round(pos[:, 0] / quads * (n - 1)).astype(int), 0, n - 1)
            yi = np.clip(np.round(pos[:, 1] / quads * (n - 1)).astype(int), 0, n - 1)
            vi = yi * n + xi
            vis = next((i for i, l in enumerate(layers) if 'Visibility' in l['name']), -1)
            if vis >= 0:
                wv = planes[vis][vi]
                idx = idx[~((wv[idx[:, 0]] > 127) & (wv[idx[:, 1]] > 127) & (wv[idx[:, 2]] > 127))]
            sums = [(-1 if i == vis else int(planes[i].sum())) for i in range(len(layers))]
            top = [i for v, i in sorted(((v, i) for i, v in enumerate(sums)), reverse=True)[:4] if v > 0]
            W = np.zeros((len(pos), 4), np.float32)
            for k, li in enumerate(top):
                W[:, k] = planes[li][vi] / 255
            attrs['W'] = ('POINT', 'FLOAT_COLOR', W)
            if GRASS_ON and GRASS:
                for v_ in VIEWS:  # the top view scatters over a smaller window: other points, not a subset
                    scatter_grass(h, c['matrix'], pos, quads, planes, int(n), layers, vis, v_)
        me = build_mesh('terrain_' + h, world_pos(pos, c['matrix']), idx, attrs=attrs)
        mat = terrain_material(h, meta, quads, bool(tile and meta.get('sectionBase')), {'_top': top})
        me.materials.append(mat)
        ob = bpy.data.objects.new(me.name, me)
        col.objects.link(ob)
        terrain.append(ob)
    prof('terrain_grass_scatter')
    solids += terrain
    view_only = {v: [] for v in VIEWS}  # objects shown only in that view (hidden in the other one)
    spot_grass = {}
    for v_, gi_ in grass_inst.items():
        for path in gi_:
            spot_grass.setdefault(path, set()).add(v_)
    for v_, gi_ in grass_inst.items():
        if not gi_:
            continue
        gc = bpy.data.collections.new('grass_' + v_)
        col.children.link(gc)
        ng_ = 0
        for path, (L1, L2, L3) in gi_.items():
            # ground clutter takes the ground's colour in the game (runtime virtual texture blend): world colour tint
            load_mesh(path, tint=True)
            ng_ += instancer('grass', path, np.concatenate(L1), np.concatenate(L2), np.concatenate(L3), gc)
        view_only[v_] += list(gc.objects)
        print(f'grass {v_}: {ng_} instances of {len(gi_)} meshes  {time.monotonic() - t0:.1f}s', flush=True)
    prof('grass_instancers')
    near = bpy.data.collections.new('near')
    col.children.link(near)
    # the top view leaves out near meshes starting more than 2.5 m above the spot; with both views they are built and
    # hidden for the top shot (top_skip)
    if VIEWS == ['top']:
        keep_near = lambda lo, hi, M: box_dist(lo, hi, T) <= R and lo[2] <= T[2] + 250
    else:
        keep_near = lambda lo, hi, M: box_dist(lo, hi, T) <= R
    for path, mats in sc['meshes'].items():
        if 'StaticClouds' in path and sc['map'] != 'TheDam_02':  # a closed grey sphere: no sky (the Dam was approved with it)
            continue
        place(path, mats, keep_near, near)
    far = FAR
    # big meshes (buildings, the dam) have origins far from the spot, so the per-spot list misses them even when
    # their bounds reach it (interiors lost their floors); take those from the map-wide big-mesh list
    # (bounded to building size: the cloud dome and backdrop islands have bounds around the whole map)
    prof('near_meshes')
    keep_big = lambda lo, hi, M: keep_near(lo, hi, M) and max(hi - lo) < 60000
    for path, mats in (far or {}).get('meshes', {}).items():
        if not re.search('StaticClouds|Backdrop', path):
            place(path, mats, keep_big, near)
    prof('big_meshes')
    # LOOT=<thumbs.json>: the object a spawner spawns (scripts/thumb_list.py resolves its model), placed on every
    # point with the point's rotation (scripts/spot_xforms.py), so the shot shows what to look for. Not solid: the
    # camera search and the x-ray ignore it.
    loot_hulls.clear()
    loot_boxes = []  # (x0, x1, y0, y1, top) of each placed loot part, Blender metres: the markers stand around them
    if LOOT:
        sp_ = loot_spawners(sc['map']).get(sc['id'])
        lm_ = sp_ and loot_manifest().get(max(sp_['types'], key=lambda t_: t_['w'])['group'])
        if lm_:
            xf_ = loot_xforms(sc['map'])
            lc_ = bpy.data.collections.new('loot')
            col.children.link(lc_)
            n_loot = 0
            for pt in (sc.get('points') or [sc['target']]):
                r_ = xf_.get(','.join(str(round(c_)) for c_ in pt))
                if r_ is None:
                    continue
                Mp = np.eye(4)
                Mp[:3, :3] = np.array(r_, float).reshape(3, 3)
                Mp[:3, 3] = pt
                for part in lm_['parts']:
                    W = Mp @ ue_matrix(part['matrix'])
                    place(part['mesh'], [list(W.T.flatten())], lambda lo, hi, M: True, lc_, solid=False)
                    n_loot += 1
            for ob in lc_.objects:
                ob.name = 'loot_' + ob.name
                ws_ = [ob.matrix_world @ Vector(c_) for c_ in ob.bound_box]
                loot_boxes.append((min(v.x for v in ws_), max(v.x for v in ws_), min(v.y for v in ws_),
                                   max(v.y for v in ws_), max(v.z for v in ws_)))
            print(f'loot: {lm_["class"].rsplit("/", 1)[-1]} × {n_loot} parts', flush=True)
            if HILITE:
                hilite(list(lc_.objects), lc_)
    print(f'near meshes: {n_inst} instances, {len(mesh_cache)} meshes  {time.monotonic() - t0:.1f}s', flush=True)

    print(f'terrain: {len(terrain)}  {time.monotonic() - t0:.1f}s', flush=True)

    # far background
    FAR_RANGE = 450000
    if far and os.environ.get('NOFAR') != '1':
        farc = bpy.data.collections.new('far')
        col.children.link(farc)
        near_proxies = {c['proxy'] for c in LAND}
        far_mats = {}
        for c in far['landscape']:
            if c['proxy'] in near_proxies or math.hypot(c['matrix'][12] - T[0], c['matrix'][13] - T[1]) > FAR_RANGE:
                continue
            h = sha16(f"{c['pkg']}|{c['proxy']}")
            if not os.path.exists(f'{A3}/l/{h}.lo.bin'):
                continue
            try:
                meta = json.load(open(f'{A3}/l/{h}.json'))
            except FileNotFoundError:
                meta = {}
            set_lidar(meta, c['matrix'])
            lb = open(f'{A3}/l/{h}.lo.bin', 'rb').read()
            n = int(np.frombuffer(lb, np.uint32, 1)[0])
            pos = np.frombuffer(lb, np.float32, n * n * 3, 4).reshape(-1, 3)
            a = (np.arange(n - 1)[:, None] * n + np.arange(n - 1)[None, :]).ravel()
            idx = np.concatenate([np.stack([a, a + n, a + 1], 1), np.stack([a + 1, a + n, a + n + 1], 1)])
            attrs = {}
            tile = re.search(r'_x(\d+)_y(\d+)', meta.get('color') or '')
            if tile:
                cu = (meta['sectionBase'][0] + pos[:, 0] - (int(tile[1]) + TILE_ORG[0]) * TILE) / TILE
                cv = (meta['sectionBase'][1] + pos[:, 1] - (int(tile[2]) + TILE_ORG[1]) * TILE) / TILE
                attrs['cuv'] = ('POINT', 'FLOAT2', np.stack([cu, cv], 1))
            key = meta.get('color') or 'none'
            if key not in far_mats:
                m = bpy.data.materials.new('far_' + key)
                nt = NT(m)
                pb = nt.n('ShaderNodeBsdfPrincipled', in_Roughness=1.0)
                pb.inputs['Specular IOR Level'].default_value = 0.2
                if tile and image(key):
                    cuvn = nt.n('ShaderNodeAttribute', attribute_name='cuv').outputs['Vector']
                    t = nt.tex(image(key), nt._fliplink(cuvn), ext='EXTEND')
                    sc_ = nt.vmath('SCALE', t.outputs['Color'])
                    sc_.node.inputs['Scale'].default_value = 0.62
                    nt.link(sc_, pb.inputs['Base Color'])
                else:
                    pb.inputs['Base Color'].default_value = (*srgb([0x8a, 0x7a, 0x66]), 1)
                nt.out(pb.outputs[0])
                far_mats[key] = m
            me = build_mesh('far_' + h, world_pos(pos, c['matrix']), idx, attrs=attrs)
            me.materials.append(far_mats[key])
            ob = bpy.data.objects.new(me.name, me)
            farc.objects.link(ob)
        prof('far_landscape')
        keep_far = lambda lo, hi, M: math.hypot(M[0, 3] - T[0], M[1, 3] - T[1]) <= FAR_RANGE and box_dist(lo, hi, T) > R
        for path, mats in far['meshes'].items():
            if 'StaticClouds' in path and sc['map'] != 'TheDam_02':  # as above: one closed sphere per weather, shade went black
                continue
            place(path, mats, keep_far, farc, solid=False)
        prof('far_meshes')
        # the far background must not shadow the spot: with a 15° sunrise sun the mountains would put the whole
        # scene in shade (the game's shadow cascades / three's shadow map only cover the near area too)
        for ob in farc.objects:
            ob.visible_shadow = False
        # trees between the near radius and TREE_RANGE (the near scene stops at 60 m; far meshes are ≥ 25 m only)
        TREE_RANGE = float(os.environ.get('TREE_RANGE', 1500)) * 100
        for VIEW in VIEWS:  # top: only within 1.5 R, and also where a near tree was left out (top_skip)
            placed_v = placed - top_skip_sigs if VIEW == 'top' else placed
            tc = bpy.data.collections.new('trees_' + VIEW)
            farc.children.link(tc)
            nt_ = 0
            for path, mats in (far.get('trees') or {}).items():
                locs, rots, scls = [], [], []
                for arr in mats:
                    M = ue_matrix(arr)
                    d = math.hypot(M[0, 3] - T[0], M[1, 3] - T[1])
                    if d > TREE_RANGE or (VIEW == 'top' and d > R * 1.5):
                        continue
                    if (path, tuple(np.round(M[:3, 3], 0))) in placed_v:
                        continue
                    l_, q_, s_ = to_blender_matrix(M).decompose()
                    locs.append(tuple(l_))
                    rots.append(tuple(q_.to_euler()))
                    scls.append(tuple(s_))
                nt_ += instancer('trees', path, locs, rots, scls, tc, view=VIEW)
            view_only[VIEW] += list(tc.objects)
            print(f'far trees {VIEW}: {nt_}', flush=True)
    prof('far_trees')
    print(f'far done, total instances {n_inst}  {time.monotonic() - t0:.1f}s', flush=True)

    # markers: beam + ring on every point the spawner can use
    mk = bpy.data.materials.new('marker')
    nt = NT(mk)
    em = nt.n('ShaderNodeEmission', in_Strength=1.6)
    em.inputs[0].default_value = (*srgb([0xff, 0xc8, 0x3d]), 1)
    o = nt.n('ShaderNodeOutputMaterial')
    nt.link(em.outputs[0], o.inputs[0])
    mb = bpy.data.materials.new('beam')
    nt = NT(mb)
    em = nt.n('ShaderNodeEmission', in_Strength=1.2)
    em.inputs[0].default_value = (*srgb([0xff, 0xc8, 0x3d]), 1)
    tr = nt.n('ShaderNodeBsdfTransparent')
    ms = nt.n('ShaderNodeMixShader', in_0=0.55)
    nt.link(tr.outputs[0], ms.inputs[1])
    nt.link(em.outputs[0], ms.inputs[2])
    o = nt.n('ShaderNodeOutputMaterial')
    nt.link(ms.outputs[0], o.inputs[0])
    pts = sc.get('points') or [sc['target']]
    beams = []
    for pt in pts:
        P = b(pt)
        # with the loot model on the point: the beam starts above it and the ring goes around it, not through it
        lb_ = [x_ for x_ in loot_boxes if x_[0] - 0.3 < P.x < x_[1] + 0.3 and x_[2] - 0.3 < P.y < x_[3] + 0.3]
        lift_ = max((x_[4] - P.z for x_ in lb_), default=-1) + 0.25 if lb_ else 0.0
        ext_ = max((max(abs(x_[0] - P.x), abs(x_[1] - P.x), abs(x_[2] - P.y), abs(x_[3] - P.y)) for x_ in lb_), default=0)
        # MARKERS=ring: no beam where a loot model stands on the point; beam: no ring there; off: no marker there at all
        if lb_ and MARKERS in ('ring', 'off'):
            if MARKERS == 'off':
                continue
        else:
            bm = bmesh.new()
            bmesh.ops.create_cone(bm, cap_ends=False, segments=16, radius1=0.12, radius2=0.12, depth=4.5)
            me = bpy.data.meshes.new('beam')
            bm.to_mesh(me)
            bm.free()
            me.materials.append(mb)
            ob = bpy.data.objects.new('beam', me)
            ob.location = P + Vector((0, 0, 2.25 + max(lift_, 0.0)))
            ob.visible_shadow = False
            ob['foot'] = tuple(P + Vector((0, 0, max(lift_, 0.0))))
            beams.append(ob)
            col.objects.link(ob)
        if lb_ and MARKERS == 'beam':
            continue
        me = bpy.data.meshes.new('ring')
        bm = bmesh.new()
        seg, sides, R0, r0 = 48, 8, max(0.7, min(ext_ + 0.2, 2.0)), 0.07
        vs = [[bm.verts.new((math.cos(u) * (R0 + r0 * math.cos(v)), math.sin(u) * (R0 + r0 * math.cos(v)), r0 * math.sin(v)))
               for v in (j / sides * 2 * math.pi for j in range(sides))] for u in (i / seg * 2 * math.pi for i in range(seg))]
        for i in range(seg):
            for j in range(sides):
                bm.faces.new((vs[i][j], vs[(i + 1) % seg][j], vs[(i + 1) % seg][(j + 1) % sides], vs[i][(j + 1) % sides]))
        bm.to_mesh(me)
        bm.free()
        me.materials.append(mk)
        ob = bpy.data.objects.new('ring', me)
        ob.location = P + Vector((0, 0, 0.08))
        col.objects.link(ob)
    for ob in col.objects:
        if ob.name.startswith(('beam', 'ring')):
            ob.visible_shadow = ob.visible_diffuse = ob.visible_glossy = ob.visible_transmission = False
            ob.visible_volume_scatter = False

    prof('markers')
    # level lights (lamps, street lights, ceiling fixtures). UE → candela, then a single artistic gain to Blender
    # watts: UE scenes rely on auto exposure for interiors, and so do we (see the exposure pre-pass below).
    LIGHT_GAIN = float(os.environ.get('LIGHT_GAIN', 1.0))
    n_lights = 0
    for L_ in sc.get('lights') or []:
        I = float(L_['intensity'])
        u = str(L_['units']).split('::')[-1]
        outer = math.radians(min(max(L_['outer'], 1), 89))
        if not L_['inverse_squared']:
            cd = I  # legacy falloff: brightness x (1 - (d/radius)^2)^8, no 1/d^2; the node tree below shapes it
        elif u == 'Unitless':
            cd = I / 625
        elif u == 'Lumens':
            cd = I / (2 * math.pi * (1 - math.cos(outer)) if L_['type'] == 'SPOT' else 4 * math.pi)
        elif u == 'Nits':
            cd = I * (L_['width'] / 100) * (L_['height'] / 100)
        else:
            cd = I
        if cd <= 0:
            continue
        kind = L_['type']
        ld = bpy.data.lights.new('lamp', kind)
        ld.energy = cd * 4 * math.pi * LIGHT_GAIN
        c = np.array(srgb(L_['color']))
        if L_.get('temperature'):
            c = c * np.array(kelvin(L_['temperature']))
        ld.color = tuple(c / max(c.max(), 1e-6))
        ld.use_shadow = bool(L_['shadows'])
        if kind == 'SPOT':
            ld.spot_size = 2 * outer
            ld.spot_blend = max(0.05, 1 - math.radians(L_['inner']) / outer) if L_['inner'] else 0.3
            ld.shadow_soft_size = max(0.03, L_['source'] / 100)
        elif kind == 'POINT':
            ld.shadow_soft_size = max(0.05, L_['source'] / 100)
        else:
            ld.shape = 'RECTANGLE'
            ld.size, ld.size_y = L_['width'] / 100, L_['height'] / 100
        if not L_['inverse_squared']:
            # strength = d^2 x (1 - (d/R)^2)^8 cancels Cycles' 1/d^2 and ends the light at its radius (UE: the default
            # LightFalloffExponent 8). Without it the 2 m red lamps of the supply stations lit the ground for tens of metres.
            ld.use_nodes = True
            nt = ld.node_tree
            em = next(n for n in nt.nodes if n.type == 'EMISSION')

            def mth(op, x, y):
                n = nt.nodes.new('ShaderNodeMath')
                n.operation = op
                for k, v in enumerate((x, y)):
                    if isinstance(v, (int, float)):
                        n.inputs[k].default_value = v
                    else:
                        nt.links.new(v, n.inputs[k])
                return n.outputs[0]
            d2 = mth('POWER', nt.nodes.new('ShaderNodeLightPath').outputs['Ray Length'], 2.0)
            att = mth('POWER', mth('MAXIMUM', mth('SUBTRACT', 1.0, mth('DIVIDE', d2, (L_['radius'] / 100) ** 2)), 0.0), 8.0)
            nt.links.new(mth('MULTIPLY', d2, att), em.inputs['Strength'])
        lo_ = bpy.data.objects.new('lamp', ld)
        lo_.location = b(L_['pos'])
        dvec = Vector((L_['dir'][0], -L_['dir'][1], L_['dir'][2]))
        if dvec.length > 0:
            lo_.rotation_euler = dvec.to_track_quat('-Z', 'Y').to_euler()
        col.objects.link(lo_)
        n_lights += 1
    print(f'lights: {n_lights}', flush=True)
    prof('lights')

    # ---------------------------------------------------------------- per shot
    cut_applied = False


    def set_view(VIEW):
        """show the parts of the union scene that belong to this view"""
        for v, obs in view_only.items():
            for ob in obs:
                ob.hide_render = ob.hide_viewport = v != VIEW
        for ob in top_skip:
            ob.hide_render = ob.hide_viewport = VIEW == 'top'


    def spot_materials():
        """pointers of the materials this spot's objects render with, instanced source meshes included"""
        used = set()
        for ob in scene.objects:
            used.update(sl.material.as_pointer() for sl in ob.material_slots if sl.material)
            for md in ob.modifiers:
                if md.type == 'NODES' and md.node_group:
                    for nd in md.node_group.nodes:
                        if nd.type == 'OBJECT_INFO' and nd.inputs['Object'].default_value:
                            src = nd.inputs['Object'].default_value
                            used.update(sl.material.as_pointer() for sl in src.material_slots if sl.material)
        return used


    def apply_cutaway():
        """top view: insert the cut-away between each material's surface and its output (eye renders without it).
        Only into the materials this spot uses: cut_outputs also holds every cached material of the earlier spots
        of a batch, and cutting (then uncutting) all of them grew the top depsgraph step from 4 to 15 s and the end
        of a spot from 2 to 9 s by the 8th spot"""
        global cut_applied
        used = spot_materials()
        # the cut-away nodes live in two shader groups built once per spot (with and without the section cap); each
        # material gets one group node (building ~25 nodes in every material took ~8 ms each, 3–5 s per spot)
        groups = {}
        for cap in (True, False, 'land', 'rock', 'veg'):
            ng = bpy.data.node_groups.new(f'cutaway_{cap}' if isinstance(cap, str) else 'cutaway_cap' if cap else 'cutaway', 'ShaderNodeTree')
            ng.interface.new_socket('Surface', in_out='INPUT', socket_type='NodeSocketShader')
            ng.interface.new_socket('Surface', in_out='OUTPUT', socket_type='NodeSocketShader')
            gi, go = ng.nodes.new('NodeGroupInput'), ng.nodes.new('NodeGroupOutput')
            ng.links.new(cutaway(NT(None, tree=ng), gi.outputs[0], cap=cap is True, land=cap if isinstance(cap, str) else False), go.inputs[0])
            groups[cap] = ng
        n_cut = 0
        for m_, t, o in cut_outputs:
            if m_ is not None and m_.as_pointer() not in used:
                continue
            n_cut += 1
            if m_ is not None:
                cut_mats.add(m_.as_pointer())
            src = o.inputs['Surface'].links[0].from_socket
            # no section colour on thin cards (grass, leaves, cobwebs, cables): their back side is no cut wall
            thin = m_ is not None and re.search(r'Grass|Weed|Foliage|Leaf|Leaves|Bush|Fern|Plant|Flower|Ivy|Cobweb|Cable|Wire|Decal|Nature|Vegetation|Glass|Fence|Grate|Grating', m_.name, re.I)
            gn = t.nodes.new('ShaderNodeGroup')
            land = m_ is not None and m_.name.startswith('terrain_')
            rock = m_ is not None and ROCK_RE.search(m_.name)
            veg = m_ is not None and not rock and re.search(r'\|M_(Vegetation|Nature)', m_.name)
            if rock:
                cut_rock_mats.add(m_.as_pointer())
            gn.node_tree = groups['land' if land else 'rock' if rock else 'veg' if veg else not thin]
            t.links.new(src, gn.inputs[0])
            t.links.new(gn.outputs[0], o.inputs['Surface'])
            cut_nodes.append((t, o, src, [gn.name]))
        cut_applied = True
        if PROF:
            print(f'cutaway: {n_cut} of {len(cut_outputs)} materials', flush=True)


    def shoot(VIEW, OUT):
        global eye_roof, CUT_H
        # ------------------------------------------------------------ camera
        occ, xmats, fo = set(), {}, None
        set_view(VIEW)
        if VIEW == 'top' and not cut_applied:
            apply_cutaway()
            prof('cutaway_apply')
        dg = bpy.context.evaluated_depsgraph_get()
        dg.update()
        prof('depsgraph')
        # RAYCAST=scene: Blender's own scene.ray_cast (~70× slower here: it walks all ~70 000 instances per ray)
        caster = [raycast.Caster(dg) if os.environ.get('RAYCAST') != 'scene' else None]
        prof('raycast_build')

        def ray_cast(dg_, o, d, distance):
            if os.environ.get('RAYCAST') == 'check':  # both; report where they differ, go on with scene.ray_cast's
                a_, b_ = scene.ray_cast(dg_, o, d, distance=distance), caster[0].ray_cast(o, d, distance)
                if a_[0] != b_[0] or (a_[0] and a_[4].original != b_[4]):
                    print(f'RCDIFF o={tuple(o)} d={tuple(d)} dist={distance:.3f} scene={a_[4].original.name if a_[0] else None}'
                          f'@{(a_[1] - o).length if a_[0] else 0:.4f} fast={b_[4].name if b_[0] else None}'
                          f'@{(b_[1] - o).length if b_[0] else 0:.4f}', flush=True)
                return a_
            return caster[0].ray_cast(o, d, distance) if caster[0] else scene.ray_cast(dg_, o, d, distance=distance)

        def rc_hide(ob_):
            if caster[0]:
                caster[0].hide(ob_)
        terrain_set = {o.name for o in terrain}
        solid_set = {o.name for o in solids}


        def count_hits(origin, direction, dist, names, limit=20):
            hits, o, left = 0, origin.copy(), dist
            while left > 0 and hits < limit:
                ok, loc, _, _, ob, _ = ray_cast(dg, o, direction, distance=left)
                if not ok:
                    break
                left -= (loc - o).length + 0.05
                o = loc + direction * 0.05
                if ob.original.name in names:
                    hits += 1
            return hits


        def ground_at_walk(x, y):
            # NOTE: a ray that hits a grass/scatter instance poking below the terrain continues from under the ground and
            # misses the terrain, so this returns the spot height there (part of the approved look; a terrain-only BVH gives
            # the true ground but moves some eye cameras by 0.1–0.4 m — see docs/RENDER_SPEEDUP.md, Phase 1)
            o = b([x, y, T[2] + 5000])
            left, cur = 200.0, o
            while left > 0:
                ok, loc, _, _, ob, _ = ray_cast(dg, cur, Vector((0, 0, -1)), distance=left)
                if not ok:
                    return T[2]
                if ob.original.name in terrain_set:
                    return max(loc.z / S, T[2] - 400)
                left -= (cur - loc).length + 0.05
                cur = loc + Vector((0, 0, -0.05))
            return T[2]


        if os.environ.get('GROUND') == 'terrain':  # fix candidate (changes some eye cameras): terrain-only rays
            from mathutils.bvhtree import BVHTree
            t_trees = [BVHTree.FromObject(o_, dg) for o_ in terrain]  # terrain vertices are in world space

            def ground_at(x, y):
                o = b([x, y, T[2] + 5000])
                hits = [h_[0].z for h_ in (tr.ray_cast(o, Vector((0, 0, -1)), 200.0) for tr in t_trees) if h_[0]]
                return max(max(hits) / S, T[2] - 400) if hits else T[2]
        else:
            ground_at = ground_at_walk

        def floor_at(x, y):
            """indoors: the floor under (x, y) near the spot's level — first solid hit going down from 2 m above the spot
            (terrain lies floors below an underground complex, so ground_at would put the camera at the spot's feet)"""
            cur, left = b([x, y, T[2] + 200]), 6.0
            while left > 0:
                ok, loc, _, _, ob, _ = ray_cast(dg, cur, Vector((0, 0, -1)), distance=left)
                if not ok:
                    return T[2]
                if ob.original.name in solid_set:
                    return min(max(loc.z / S, T[2] - 150), T[2] + 150)
                left -= (cur - loc).length + 0.05
                cur = loc + Vector((0, 0, -0.05))
            return T[2]


        FLOOR_OUT = os.environ.get('FLOOR_OUT', '1') == '1'

        def ground_out(x, y):
            """outdoors: the terrain, or a built floor near the spot's level when the spot stands well above the
            terrain (dam crest, roofs, bridges): the terrain alone put the camera at the spot's feet, facing the parapet"""
            g = max(ground_at(x, y), T[2] - 150)
            if not FLOOR_OUT or g > T[2] - 100:
                return g
            cur, left = b([x, y, T[2] + 200]), 4.0
            while left > 0:
                ok, loc, _, _, ob, _ = ray_cast(dg, cur, Vector((0, 0, -1)), distance=left)
                if not ok:
                    return g
                if ob.original.name in solid_set and ob.original.name not in terrain_set:
                    mats_ = ','.join(m.name for m in ob.original.data.materials if m)
                    if not re.search(r'\|M_(Nature|Vegetation)', mats_):
                        return max(g, min(loc.z / S, T[2] + 150))
                left -= (cur - loc).length + 0.05
                cur = loc + Vector((0, 0, -0.05))
            return g


        def embedded(e):
            """camera candidate inside a closed wall/prop: most rays' first hits are back faces (a single back face only
            means a one-sided game panel seen from behind), or pressed against something (< 0.2 m)"""
            back = 0
            for k in range(8):
                a = k / 8 * math.pi * 2
                for dz in (0.0, 0.7):
                    dv = Vector((math.cos(a), math.sin(a), dz)).normalized()
                    ok, loc, nrm, _, ob, _ = ray_cast(dg, e, dv, distance=3.0)
                    if ok and ob.original.name in solid_set:
                        if (loc - e).length < 0.2:
                            return True
                        back += nrm.dot(dv) > 0
            if os.environ.get('DEBUGCAM'):
                print(f'  cand {tuple(round(v, 1) for v in e)} back={back}', flush=True)
            return back >= 12


        # indoors? something (not a tree, not terrain) above the spot within 25 m
        scene['cut'] = 0.0
        scene['cut_r'] = 0.0
        scene['cut_land'] = scene['cut_rock'] = scene['cut_veg'] = 1.0
        roof_ob = None
        covered = False  # something over the spot (a roof, a wreck): outdoors the eye camera then steps back for context
        o_, left_ = b([T[0], T[1], T[2] + 50]), ROOF_REACH
        while left_ > 0:
            ok, loc, _, _, ob, _ = ray_cast(dg, o_, Vector((0, 0, 1)), distance=left_)
            if not ok:
                break
            mats_ = ','.join(m.name for m in ob.original.data.materials if m) if ob.type == 'MESH' else ''
            # a wreck or vehicle over the spot is not a roof: the cut would slice it in half (spot 136). Skip it and look
            # further up. Other props stay roofs: under a shelf in a glass dome or a substation the cut shows the spot
            # best (148, 114). CUT_PROPS=1: the old test
            prop_ = os.environ.get('CUT_PROPS') != '1' and mats_ and \
                re.search(r'Wreck|Husk|DebrisPile|Vehicle|Car_|Truck|Bus_|Heli|Tank', ob.original.name) and all(
                re.search(r'\|M_Prop', m.name) for m in ob.original.data.materials if m)
            if ob.original.name not in terrain_set and not prop_ and \
                    not re.search(r'\|M_(Nature|Vegetation)|beam|ring|marker|loot_', mats_ + ob.name):
                scene['cut'] = 1.0
                covered = True
                roof_ob = ob.original
                print(f'roof: {ob.original.name} {mats_[:80]}', flush=True)
                if VIEW == 'eye' and LOW_CUT and max(ob.original.dimensions[:2]) > 4 and 'Container' not in ob.original.name:
                    # a ceiling or a long shelf lower than the cut stayed and hid the spot: cut right under it
                    CUT_H = min(250.0, max(50.0, (loc.z / S - T[2]) - 4))
                    if CUT_H < 250:
                        print(f'low roof: cut at {CUT_H / 100:.2f} m', flush=True)
                break
            if prop_:
                covered = True
                print(f'roof skip (prop): {ob.original.name} {(loc - b(T)).z:.1f} m above', flush=True)
            left_ -= (loc - o_).length + 0.05
            o_ = loc + Vector((0, 0, 0.05))
        if VIEW == 'top' and roof_ob is None and eye_roof is not None:
            # the roof is one of the near meshes left out of the top view (top_skip), and nothing else hangs over the
            # spot: without the cut the walls and upper floors next to it hid it (tube stations on Stella Montis)
            scene['cut'], covered, roof_ob = 1.0, True, eye_roof
            print(f'roof (from the eye view): {roof_ob.name}', flush=True)
        if VIEW == 'eye':
            eye_roof = roof_ob
        # ... and walls: a roof alone (a wreck or a bridge overhead, an open shed) is still outdoors. INDOOR_WALLS of 8
        # horizontal rays 1.2 m above the spot must hit something within WALL_REACH m (0 = roof only, the old test)
        INDOOR_WALLS = int(os.environ.get('INDOOR_WALLS', 5))
        WALL_REACH = float(os.environ.get('WALL_REACH', 80 if LOW_CUT else 40))  # m; 15 missed the walls of big halls
        if scene['cut'] and INDOOR_WALLS:
            walls = 0
            for k in range(8):
                a = k / 8 * math.pi * 2
                o_, d_, left_ = b([T[0], T[1], T[2] + 120]), Vector((math.cos(a), math.sin(a), 0)), WALL_REACH
                while left_ > 0:
                    ok, loc, _, _, ob, _ = ray_cast(dg, o_, d_, distance=left_)
                    if not ok:
                        break
                    mats_ = ','.join(m.name for m in ob.original.data.materials if m) if ob.type == 'MESH' else ''
                    if not re.search(r'\|M_(Nature|Vegetation)|beam|ring|marker|loot_', mats_ + ob.name) \
                            and not ob.original.name.startswith(('grass', 'trees', 'src_')):
                        walls += 1
                        if os.environ.get('DEBUGCAM'):
                            print(f'  wall {k}: {ob.original.name} at {(loc - o_).length + WALL_REACH - left_:.1f} m', flush=True)
                        break
                    left_ -= (loc - o_).length + 0.05
                    o_ = loc + d_ * 0.05
            print(f'indoor walls: {walls}/8', flush=True)
            if walls < INDOOR_WALLS:
                scene['cut'] = 0.0
        INDOOR = scene['cut'] > 0
        for bo_ in ([] if INDOOR or os.environ.get('BEAM_TALL') == '0' else beams):
            # a point inside a wreck (BP_Husk_BaronHead): the beam reaches out of it, or no view shows where the point is
            o_, left_, top_ = Vector(bo_['foot']), 12.0, 0.0
            while left_ > 0:
                ok, loc, _, _, ob, _ = ray_cast(dg, o_, Vector((0, 0, 1)), distance=left_)
                if not ok:
                    break
                if re.search(r'Wreck|Husk|Heli', ob.original.name) and not ob.original.name.startswith('loot_'):
                    top_ = loc.z - bo_['foot'][2]
                left_ -= (loc - o_).length + 0.05
                o_ = loc + Vector((0, 0, 0.05))
            if top_ > 3.0:
                print(f'FIX beam: {top_ + 2.5:.1f} m, out of the wreck', flush=True)
                bo_.scale.z = (top_ + 2.5) / 4.5
                bo_.location.z = bo_['foot'][2] + (top_ + 2.5) / 2
        prof('indoor_test')
        print(f'indoor: {INDOOR}', flush=True)

        target = b([T[0], T[1], T[2] + 60])
        SUNBACK = float(os.environ.get('SUNBACK', 0))  # score bonus for the sun behind the camera (0 = off; 450 tried, not better)
        cam_data = bpy.data.cameras.new('cam')
        cam_data.sensor_fit = 'VERTICAL'
        cam_data.angle_y = math.radians(50 if VIEW == 'top' else 70)
        cam_data.clip_start = 0.1
        cam_data.clip_end = 9000
        cam = bpy.data.objects.new('cam', cam_data)
        col.objects.link(cam)
        scene.camera = cam
        PTS = [b(p_) for p_ in (sc.get('points') or [sc['target']])]
        ALL_PTS = list(PTS)
        if VIEW == 'eye':  # aimed at a cluster of a scattered spot: score the points of that cluster
            PTS = [p_ for p_ in PTS if math.hypot(p_.x - b(T).x, p_.y - b(T).y) < 15] or PTS
        TOP_STEEP = float(os.environ.get('TOP_STEEP', 0.5))  # share of the points seen at or below which steeper views are tried (0 = off)
        LAND_KEEP = os.environ.get('LAND_KEEP', '1') == '1'

        def is_rock(ob_):
            return ob_.type == 'MESH' and any(ROCK_RE.search(m.name) for m in ob_.data.materials if m)

        def kept(ob_):
            """land the top-view cut leaves whole: it can hide a point"""
            return not scene['cut_land'] if ob_.name in terrain_set else not scene['cut_rock'] and is_rock(ob_)

        skip_ob = lambda n_: re.match(r'(beam|ring|marker|grass|src_|loot_)', n_)

        def blocked(e, p, mp, near=0.9):
            """a ray from e to p meets something clearly in front of the marker at mp (hits within `near` m of the
            marker's axis are the floor, wall or shelf the marker stands on or leans on: not occluders)"""
            d = p - e
            o, left, dirn = e.copy(), d.length - 0.05, d.normalized()
            while left > 0:
                ok, loc, _, _, ob, _ = ray_cast(dg, o, dirn, distance=left)
                if not ok:
                    return None
                left -= (loc - o).length + 0.02
                o = loc + dirn * 0.02
                if skip_ob(ob.original.name) or (cut_z is not None and loc.z > cut_z
                                                 and not kept(ob.original)):
                    continue
                # ... but only the floor or shelf under it, or what the point itself touches: a wall between the
                # camera and a marker standing next to it hides the marker (126: seen from the corridor through the wall)
                if Vector((loc.x - mp.x, loc.y - mp.y)).length < near and loc.z < mp.z + 2.0 and \
                        (not BLOCK_STRICT or loc.z < mp.z + 0.3 or (p - loc).length < 0.4):
                    continue
                return ob.original
            return None

        # up to 4 points, spread over the list (with RAYCAST=scene each ray costs ~2–18 ms: it tests every instance)
        VPTS = PTS if len(PTS) <= 4 else [PTS[round(i * (len(PTS) - 1) / 3)] for i in range(4)]

        def in_frame(e, p, vfov):
            """p inside the frame of a camera at e aimed at the target (8 % margin)"""
            v = (target - e).to_track_quat('-Z', 'Y').inverted() @ (p - e)
            if v.z > -0.1:
                return False
            th = math.tan(vfov / 2) * 0.92
            return abs(v.y / -v.z) < th and abs(v.x / -v.z) < th * 16 / 9

        def marker_vis(e, vfov=math.radians(70)):
            """share of the points seen: a point out of the frame counts 0 (x-ray cannot bring it back, 126); in the
            frame VIS_IN, plus the rest × its marker foot and middle (0.2 and 1.0 m) clear from e. VIS_FRAME=0: the old test"""
            if os.environ.get('VIS_FRAME', '1') != '1':
                return sum(sum(blocked(e, mp + Vector((0, 0, z)), mp) is None for z in (0.2, 1.0)) / 2 for mp in VPTS) / len(VPTS)
            tot, dbg = 0.0, []
            for mp in VPTS:
                if in_frame(e, mp + Vector((0, 0, 0.2)), vfov) and in_frame(e, mp + Vector((0, 0, 1.0)), vfov):
                    bl = [blocked(e, mp + Vector((0, 0, z)), mp) for z in (0.2, 1.0)]
                    tot += VIS_IN + (1 - VIS_IN) * sum(x_ is None for x_ in bl) / 2
                    dbg.append('/'.join(x_.name[:18] if x_ else 'ok' for x_ in bl))
                else:
                    dbg.append('out')
            if os.environ.get('DEBUGCAM'):
                print('    points:', ', '.join(dbg), flush=True)
            return tot / len(VPTS)

        VIS_IN = float(os.environ.get('VIS_IN', 0.5))  # a point in the frame but hidden counts this much (x-ray shows it; 0.25 left 126 with one of its two points)
        # walls between the camera and the spot's centre (with several points: the space between them). 20 let a view
        # from the corridor through a closed window win in 126
        HIT_W = float(os.environ.get('HIT_W', 100))
        BLOCK_STRICT = os.environ.get('BLOCK_STRICT', '1') == '1'
        NEAR_FRAC = float(os.environ.get('NEAR_FRAC', 0.45))  # 0: the old fixed 2.5 m

        BUSH = os.environ.get('BUSH', '1') == '1'

        def in_bush(e, look):
            """at least 5 of 9 view rays meet a plant less than 1.5 m away"""
            q = look.to_track_quat('-Z', 'Y')
            th = math.tan(math.radians(35)) * 0.8
            n_ = 0
            for i_ in range(9):
                dv = (q @ Vector(((i_ % 3 - 1) * th * 16 / 9, (i_ // 3 - 1) * th, -1))).normalized()
                ok, _, _, _, ob, _ = ray_cast(dg, e, dv, distance=1.5)
                n_ += bool(ok and not is_rock(ob.original) and (ob.original.name.startswith(('grass', 'src_')) or any(
                    re.search(r'\|M_Vegetation', m.name) for m in ob.original.data.materials if m)))
            return n_ >= 5

        TOP_CROWN = float(os.environ.get('TOP_CROWN', 6.0))  # m; 0: old

        def in_crown(e):
            """top view: at least 3 of 9 view rays meet a tree less than TOP_CROWN m away (the camera sits in a crown or
            behind a trunk, GameModeLocationMarker_…_1188171090)"""
            q = (target - e).to_track_quat('-Z', 'Y')
            th = math.tan(math.radians(25)) * 0.8
            n_ = 0
            for i_ in range(9 if TOP_CROWN > 0 else 0):
                dv = (q @ Vector(((i_ % 3 - 1) * th * 16 / 9, (i_ // 3 - 1) * th, -1))).normalized()
                o_, left_ = e.copy(), TOP_CROWN
                while left_ > 0:
                    ok, loc, _, _, ob, _ = ray_cast(dg, o_, dv, distance=left_)
                    if not ok:
                        break
                    if (TREE_RE.search(ob.original.name) or ob.original.name.startswith('trees')) \
                            and not (cut_z is not None and scene['cut_veg'] and loc.z > cut_z):
                        n_ += 1
                        break
                    left_ -= (loc - o_).length + 0.02
                    o_ = loc + dv * 0.02
            return n_ >= 3

        def near_cover(e, look, vfov, far=2.5, trees_above=None):
            """share of a 3×3 grid of view rays that hit something closer than `far` m (a wall or trunk filling the frame);
            trees_above: instead, share of rays that meet a tree crown higher than that (top view)"""
            q = look.to_track_quat('-Z', 'Y')
            th, tw = math.tan(vfov / 2), math.tan(vfov / 2) * 16 / 9
            n_ = 0
            for i_ in range(3):
                for j_ in range(3):
                    dv = (q @ Vector(((i_ - 1) * tw * 0.8, (j_ - 1) * th * 0.8, -1))).normalized()
                    o, left = e.copy(), (6.0 if trees_above is None else 80.0)
                    while left > 0:
                        ok, loc, _, _, ob, _ = ray_cast(dg, o, dv, distance=left)
                        if not ok:
                            break
                        nm = ob.original.name
                        if trees_above is not None:
                            if loc.z < trees_above:
                                break
                            if TREE_RE.search(nm) or nm.startswith('trees'):
                                n_ += 1
                                break
                        elif not nm.startswith(('grass', 'src_')) and (nm.startswith('loot_') or not skip_ob(nm)):
                            if (loc - e).length < far or TREE_RE.search(nm):  # a trunk or crown up to 6 m away also fills the frame
                                n_ += 1
                            break
                        left -= (loc - o).length + 0.02
                        o = loc + dv * 0.02
            return n_ / 9

        hidden_objs = []
        land_swaps = []
        cut_z = None
        top_hidden = False
        if VIEW == 'top' and not INDOOR and os.environ.get('TOP_UNROOF', '1') == '1':
            # a point inside a building that is one mesh (walls and roof together, the round tank of 143): hiding it would
            # take the whole building away, so the top view cuts it like an indoor spot
            for mp in PTS:
                o_, left_ = mp + Vector((0, 0, 0.5)), 25.0
                while left_ > 0 and not INDOOR:
                    ok, loc, _, _, ob, _ = ray_cast(dg, o_, Vector((0, 0, 1)), distance=left_)
                    if not ok:
                        break
                    obo = ob.original
                    if obo.name not in terrain_set and not skip_ob(obo.name) \
                            and not TREE_RE.search(obo.name) and not re.search(r'trees_|Wreck|Vehicle|Car_|Truck|Bus_|Heli', obo.name) \
                            and min((obo.matrix_world @ Vector(c_)).z for c_ in obo.bound_box) < mp.z + 0.5 \
                            and max(obo.dimensions.x, obo.dimensions.y) > 4.0:
                        print(f'top: point inside {obo.name}: cut', flush=True)
                        scene['cut'] = 1.0
                        INDOOR = True
                        roof_ob = obo
                    left_ -= (loc - o_).length + 0.05
                    o_ = loc + Vector((0, 0, 0.05))
                if INDOOR:
                    break
        cut_z = (T[2] + CUT_H) * S if VIEW == 'top' and INDOOR else None
        if VIEW == 'top' and INDOOR and LAND_KEEP:
            # only the building goes: with the land cut too, every hillside more than 2.5 m above the spot was sliced off
            # and showed the void under the map (124, 125, GameModeLocationMarker_200). The land is cut where it covers a
            # point or stands above the cut on most sides (a room sunk in the ground, 146)
            def land_over(p_, test):
                o_, left_ = p_ + Vector((0, 0, 0.5)), 25.0
                while left_ > 0:
                    ok, loc, _, _, ob, _ = ray_cast(dg, o_, Vector((0, 0, 1)), distance=left_)
                    if not ok:
                        return False
                    if test(ob.original):
                        return True
                    left_ -= (loc - o_).length + 0.05
                    o_ = loc + Vector((0, 0, 0.05))
                return False
            high = sum(land_over(target + Vector((math.cos(k * math.pi / 4) * d_, math.sin(k * math.pi / 4) * d_, 1.4)),
                                 lambda o: o.name in terrain_set) for k in range(8) for d_ in (8, 14))
            # (a rock over a point is cut, and the terrain has holes under rocks: cut both, 96)
            scene['cut_land'] = scene['cut_rock'] = 1.0 if high >= 7 or any(
                land_over(p_, lambda o: o.name in terrain_set or is_rock(o)) for p_ in PTS) else 0.0
            print(f'top: land above the cut on {high}/16: {"cut" if scene["cut_land"] else "kept"}', flush=True)
            if not scene['cut_rock']:  # for the search of spots a change of the rule touches
                n_tr = sum(1 for o in solids if TREE_RE.search(o.name) and math.hypot(o.matrix_world.translation.x - b(T).x,
                           o.matrix_world.translation.y - b(T).y) < 40 and max((o.matrix_world @ Vector(c_)).z for c_ in o.bound_box) > cut_z)
                old_ = any(land_over(p_, lambda o: o.type == 'MESH' and any('TreeTrunk' in m.name for m in o.data.materials if m)) for p_ in PTS)
                print(f'top: {n_tr} trees cut with their trunks{", land newly kept" if old_ else ""}', flush=True)
        if VIEW == 'top' and INDOOR and not scene['cut_land'] and os.environ.get('LAND_ROOFED', '1') == '1':
            # the terrain runs on inside the neighbouring buildings, under their roofs; with those cut away it hung over
            # the halls as torn strips (BP_SocketContainer_…_1197214704). Its faces above the cut that have a building
            # both over and under them go (a floor below: no hole opens). LAND_ROOFED=0: old
            memo = {}

            def roofed(c_):
                key = (round(c_.x), round(c_.y))
                if key not in memo:
                    def built(dz_, reach):
                        o_, left_ = c_ + Vector((0, 0, 0.1 * dz_)), reach
                        while left_ > 0:
                            ok, loc, _, _, ob, _ = ray_cast(dg, o_, Vector((0, 0, dz_)), distance=left_)
                            if not ok:
                                return False
                            obo = ob.original
                            if obo.name in solid_set and obo.name not in terrain_set and not is_rock(obo) \
                                    and not TREE_RE.search(obo.name) and max(obo.dimensions.x, obo.dimensions.y) > 4.0:
                                return True
                            left_ -= (loc - o_).length + 0.05
                            o_ = loc + Vector((0, 0, 0.05 * dz_))
                        return False
                    memo[key] = built(1, 40.0) and built(-1, 40.0)
                return memo[key]
            for ob in terrain:
                me = ob.data
                M = ob.matrix_world
                co = np.empty(len(me.polygons) * 3, np.float32)
                me.polygons.foreach_get('center', co)
                wc = co.reshape(-1, 3).astype(np.float64) @ np.array(M.to_3x3()).T + np.array(M.translation)
                near_ = np.nonzero((wc[:, 2] > cut_z) & (np.hypot(wc[:, 0] - b(T).x, wc[:, 1] - b(T).y) < 50))[0]
                dead_f = [i_ for i_ in near_.tolist() if roofed(Vector(wc[i_]))]
                if not dead_f:
                    continue
                me2 = me.copy()
                bm = bmesh.new()
                bm.from_mesh(me2)
                bm.faces.ensure_lookup_table()
                bmesh.ops.delete(bm, geom=[bm.faces[i_] for i_ in dead_f], context='FACES_ONLY')
                bm.to_mesh(me2)
                bm.free()
                ob.data = me2
                land_swaps.append((ob, me))
                print(f'FIX top: {len(dead_f)} of {len(near_)} land faces above the cut are inside buildings', flush=True)
            if land_swaps:
                bpy.context.view_layer.update()
                dg = bpy.context.evaluated_depsgraph_get()
                if caster[0]:
                    caster[0] = raycast.Caster(dg)
            prof('land_roofed')
        if VIEW == 'top' and INDOOR and float(os.environ.get('CUT_R_ALL', 0)) > 0:  # experiment: every indoor cut local
            scene['cut_r'] = float(os.environ['CUT_R_ALL'])
        elif VIEW == 'top' and INDOOR and roof_ob is not None and re.search(CUT_R_RE, roof_ob.name):
            spread_ = max(math.hypot(p_.x - b(T).x, p_.y - b(T).y) for p_ in PTS)
            scene['cut_r'] = max(CUT_R, spread_ + 6.0)
            scene['cut_veg'] = scene['cut_land']
            print(f'top: cut within {scene["cut_r"]:.0f} m ({roof_ob.name}), land {"cut" if scene["cut_land"] else "kept"}', flush=True)
        if VIEW == 'top':
            # roofs: indoors the cut-away removes them. Outdoors (a shed, a canopy, a lean-to over a point) hide every
            # object over a point instead of punching x-ray squares into it (wrecks and vehicles stay: you see the
            # wreck, the marker shows through)
            if not INDOOR and os.environ.get('TOP_UNROOF', '1') == '1':
                for mp in PTS:
                    o_, left_ = mp + Vector((0, 0, 0.5)), 25.0
                    while left_ > 0:
                        ok, loc, _, _, ob, _ = ray_cast(dg, o_, Vector((0, 0, 1)), distance=left_)
                        if not ok:
                            break
                        obo = ob.original
                        mats_ = ','.join(m.name for m in obo.data.materials if m) if obo.type == 'MESH' else ''
                        lo_z = min((obo.matrix_world @ Vector(c_)).z for c_ in obo.bound_box)
                        if obo.name not in terrain_set and not skip_ob(obo.name) and lo_z > mp.z + 0.5 \
                                and not TREE_RE.search(obo.name) and not obo.name.startswith('trees_') \
                                and not re.search(r'\|M_(Nature|Vegetation)', mats_) \
                                and not re.search(r'Wreck|Husk|DebrisPile|Vehicle|Car_|Truck|Bus_|Heli|Tank', obo.name):
                            obo.hide_render = obo.hide_viewport = True
                            rc_hide(obo)
                            hidden_objs.append(obo)
                            if not caster[0]:  # the caster masks it out at once; the depsgraph is updated later
                                bpy.context.view_layer.update()
                                dg = bpy.context.evaluated_depsgraph_get()
                            continue
                        left_ -= (loc - o_).length + 0.05
                        o_ = loc + Vector((0, 0, 0.05))
                if hidden_objs:
                    print(f'top: unroofed {len(hidden_objs)}: {[o.name for o in hidden_objs][:5]}', flush=True)
            # the angle: the old fixed one (from the north-west) unless another of 8 headings sees the points better
            # or looks through fewer tree crowns. Trees are hidden only when every heading is under a canopy
            best = None
            for k in range(8):
                a = math.radians(135) + k / 8 * math.pi * 2
                e = target + Vector((math.cos(a) * 12.73, math.sin(a) * 12.73, 18))
                vis = marker_vis(e, math.radians(50))
                tc = 0.0 if INDOOR else near_cover(e, target - e, math.radians(50), trees_above=b(T).z + 2.0)
                crown = in_crown(e)
                if crown:
                    print(f'FIX? top heading {k} in a tree crown', flush=True)
                score = vis * 100 - tc * 60 - crown * 10 - k * 0.01  # (80 lost a better view of the point)
                if os.environ.get('DEBUGCAM'):
                    print(f'  top heading {k}: vis {vis:.2f} trees {tc:.2f} crown {crown} score {score:.1f}', flush=True)
                if best is None or score > best[0]:
                    best = (score, e, tc)
                if k == 0 and vis == 1.0 and tc < 0.1:
                    break  # the old angle is clear: keep it
            def top_try(tiers, best):
                # every heading hidden (a roof edge, a pillar, a wall between: 86, 187): look down more steeply, then
                # from nearer, below what hangs over the point
                for el_, dist_ in tiers:
                    if best[3] > 0.75:
                        break
                    for k in range(8):
                        a, er_ = math.radians(135) + k / 8 * math.pi * 2, math.radians(el_)
                        e = target + Vector((math.cos(a) * math.cos(er_), math.sin(a) * math.cos(er_), math.sin(er_))) * dist_
                        vis = marker_vis(e, math.radians(50))
                        if vis <= best[3] + 0.2 or (dist_ < 20 and embedded(e)) or in_crown(e):
                            continue
                        best = (vis * 100, e, 0.0 if INDOOR else near_cover(e, target - e, math.radians(50), trees_above=b(T).z + 2.0), vis)
                        print(f'FIX top: {el_} deg, {dist_} m (vis {vis:.2f})', flush=True)
                return best
            vis_ = marker_vis(best[1], math.radians(50))
            if vis_ <= TOP_STEEP and any(in_frame(best[1], mp + Vector((0, 0, z_)), math.radians(50))
                                         and blocked(best[1], mp + Vector((0, 0, z_)), mp) is None for mp in VPTS for z_ in (2.5, 4.0)):
                vis_ = 0.8  # the foot is hidden but the beam shows: good enough
            best = (*best, vis_)
            if best[3] <= TOP_STEEP:
                best = top_try(((68, 22), (80, 22), (60, 13), (75, 13), (60, 8), (75, 8)), best)
            if best[3] <= TOP_STEEP and cut_z is not None and not scene['cut_land']:  # a hill in front after all: cut it
                scene['cut_land'] = scene['cut_rock'] = scene['cut_veg'] = 1.0
            top_hidden = best[3] <= TOP_STEEP and float(os.environ.get('TOP_STEEP', 0.5)) > 0
            if top_hidden:
                print('FIX top: still hidden, x-ray', flush=True)
            eye = best[1]
            top_trees_left = best[2]
        else:
            # candidates on 3 rings around the spot (12 headings each). Score: all points visible (beam not hidden
            # behind something in front of it), then no wall or trunk filling the frame up close, then distance.
            # Outdoors under a roof or a wreck the camera stands farther and higher, to show where the spot is.
            far_ = covered and not INDOOR
            dists = (1200, 800, 500) if far_ else (800, 500, 300)
            lift = 300 if far_ else 170
            best = None
            for dist in dists:
                cands = []
                for k in range(12):
                    a = k / 12 * math.pi * 2
                    ex, ey = T[0] + math.cos(a) * dist, T[1] + math.sin(a) * dist
                    e = b([ex, ey, (floor_at(ex, ey) if INDOOR else ground_out(ex, ey)) + lift])
                    d = target - e
                    hits = count_hits(e, d.normalized(), d.length - 0.4, solid_set)
                    score = (0 if hits else 1000) + dist - hits * 50  # the old score
                    if SUNBACK:
                        h = Vector((d.x, d.y, 0)).normalized()
                        sh = Vector((to_sun_b.x, to_sun_b.y, 0)).normalized()
                        score += -h.dot(sh) * SUNBACK
                    cands.append([score, hits, e])
                cands.sort(key=lambda c_: -c_[0])
                if os.environ.get('CAM_OLD') == '1':
                    for c_ in cands:
                        if INDOOR and embedded(c_[2]):
                            c_[0] -= 5000
                    c_ = max(cands, key=lambda c_: c_[0])
                    if best is None or c_[0] > best[0]:
                        best = (c_[0], c_[2])
                    if best[0] >= 1000:
                        break
                    continue
                # full score for the ring's best 4: all points visible, no wall or trunk filling the frame, not far
                # below the spot, then distance. The next (closer) ring only when this one has no good view
                good = False
                for score0, hits, e in cands[:4]:
                    if INDOOR and embedded(e):
                        continue
                    d = target - e
                    # a wall filling the frame halfway to the spot hides the room as much as one at arm's length (126:
                    # a corridor wall 3–4 m in front of the camera, both markers x-rayed through it)
                    vis, nc = marker_vis(e), near_cover(e, d, math.radians(70), far=max(2.5, NEAR_FRAC * d.length))
                    # a camera well below the spot (in a ditch under the dam crest, 130) looks up at a wall
                    low = max(0.0, (target.z - 0.4) - e.z)  # eye at 1.7 m: > 0 when its ground is > 1.5 m below the spot
                    # nothing under the camera: it floats beside the dam crest or a roof edge (130), the ground height
                    # was only clamped to 1.5 m under the spot
                    air = not ray_cast(dg, e, Vector((0, 0, -1)), distance=lift / 100 + 1.0)[0]
                    # the spot hidden behind a tree trunk or crown (131): x-ray through a wall reads, through a tree not
                    tb = blocked(e, target, b(T), near=0.5)
                    tree = tb is not None and bool(TREE_RE.search(tb.name))
                    # standing on another spawn point of the spot (156: the loot model there fills the lower frame)
                    onpt = any(math.hypot(e.x - q_.x, e.y - q_.y) < 2.0 for q_ in ALL_PTS)
                    # inside a bush (a scattered one counts for nothing above, GameModeLocationMarker_200)
                    bush = BUSH and in_bush(e, d)
                    if bush:
                        print('FIX? eye candidate in a bush', flush=True)
                    score = vis * 1000 - bush * 500 - nc * 600 + dist * 0.5 - min(hits, 6) * HIT_W - low * 150 - air * 800 - tree * 400 - onpt * 500
                    if os.environ.get('DEBUGCAM'):
                        print(f'  eye {dist} {tuple(round(v, 1) for v in e)}: vis {vis:.2f} near {nc:.2f} hits {hits} low {low:.1f} air {air} tree {tree} onpt {onpt} score {score:.0f}', flush=True)
                    if best is None or score > best[0]:
                        best = (score, e)
                    good |= vis >= 0.75 and nc <= 0.25 and low == 0 and not air and not tree and not bush
                if good:
                    break
            if best is None:  # every candidate inside a wall
                best = (0, cands[0][2])
            eye = best[1]
        prof('camera_search')
        cam.location = eye
        for h_ in loot_hulls:
            h_.modifiers['hull'].thickness = HULL_W * (eye - h_.matrix_world.translation).length
        # soft fill at the camera (screenshot-style): interiors have no exported lamps, so without it they render black
        FILL = float(os.environ.get('FILL', 25))
        if FILL > 0:
            fl = bpy.data.lights.new('fill', 'POINT')
            fl.energy = FILL
            fl.shadow_soft_size = 1.5
            fl.color = (1.0, 0.92, 0.82)
            fo = bpy.data.objects.new('fill', fl)
            fo.location = eye + Vector((0, 0, 0.5))
            if VIEW == 'top' and INDOOR:  # camera above the cut-away roof; light the room from just below the cut instead
                fo.location = b([T[0], T[1], T[2] + 230])
                fl.energy = FILL * float(os.environ.get('FILL_TOP_IN', 3))  # ×4: flat "site plan" look; ×1.5: rooms too dark (113)
                fl.shadow_soft_size = 3.0
            fl.use_shadow = True
            col.objects.link(fo)
        cam.rotation_euler = (target - eye).to_track_quat('-Z', 'Y').to_euler()
        # x-ray: objects between the camera and the main marker (its ring + lower 1.6 m of the beam) get see-through
        # copies of their materials, masked to the marker's screen rectangle
        from bpy_extras.object_utils import world_to_camera_view
        bpy.context.view_layer.update()
        if loot_hulls and caster[0]:  # the hull thickness follows the camera distance: new hull meshes
            raycast.forget(loot_hulls)
            caster[0] = raycast.Caster(dg)
        # top view outdoors: a tree crown above the spot can fill the whole frame (x-ray only clears the marker's
        # rectangle). Hide trees that a 7×5 grid of camera rays meets more than 2 m above the spot (TOP_TREES=0: off).
        # Indoors the roof cut already removes them; scattered instancers (grass_, trees_) are left alone.
        prof('xray_update')
        hidden_trees = hidden_objs
        if VIEW == 'top' and not INDOOR and os.environ.get('TOP_TREES', '1') == '1' and top_trees_left > 0.35:
            fr = [cam.matrix_world @ c_ for c_ in cam_data.view_frame(scene=scene)]  # corners: tr, br, bl, tl
            for i_ in range(7):
                for j_ in range(5):
                    u_, v_ = (i_ + 0.5) / 7, (j_ + 0.5) / 5
                    p_ = (fr[3].lerp(fr[0], u_)).lerp(fr[2].lerp(fr[1], u_), v_)
                    dirn_ = (p_ - eye).normalized()
                    o_, left_ = eye.copy(), 60.0
                    while left_ > 0:
                        if not caster[0]:  # (re-evaluates the depsgraph after each hidden tree)
                            dg = bpy.context.evaluated_depsgraph_get()
                        ok, loc, _, _, ob, _ = ray_cast(dg, o_, dirn_, distance=left_)
                        if not ok or loc.z < b(T).z + 2.0:
                            break
                        obo = ob.original
                        if obo not in hidden_trees and TREE_RE.search(obo.name) \
                                and not obo.name.startswith(('grass', 'trees', 'src_')) \
                                and obo.dimensions.z > 4.0 and obo.dimensions.z > max(obo.dimensions.x, obo.dimensions.y) * 0.6:
                            obo.hide_render = obo.hide_viewport = True
                            rc_hide(obo)
                            hidden_trees.append(obo)
                            if not caster[0]:  # one update after the loop (~0.35 s each)
                                bpy.context.view_layer.update()
                            continue  # same ray again, the tree is gone now (a hit on it again just steps past)
                        left_ -= (loc - o_).length + 0.02
                        o_ = loc + dirn_ * 0.02
            if hidden_trees:
                bpy.context.view_layer.update()
                print(f'top: hid {len(hidden_trees)} trees above the spot: {[o.name for o in hidden_trees][:4]}', flush=True)
        # every marker in view, not only the spot's target (with several points the target is their centre, where no
        # marker stands); XRAY_TARGET=1 = the old single rectangle around the target
        if os.environ.get('XRAY_TARGET') == '1':
            mps = [b(sc['target'])]
        else:
            mps = sorted((b(p_) for p_ in (sc.get('points') or [sc['target']])), key=lambda p_: (p_ - eye).length)
        xr, mpts = [], []
        for MP in mps:
            pts_ = [MP + Vector((math.cos(a) * 0.8, math.sin(a) * 0.8, z)) for a in (i / 12 * math.pi * 2 for i in range(12))
                    for z in (0.05, 0.2)] + [MP + Vector((0, 0, z)) for z in (0.1, 0.5, 1.0, 1.6)]
            pr = [world_to_camera_view(scene, cam, p) for p in pts_]
            if not all(p.z > 0 for p in pr) or max(p.x for p in pr) < 0 or min(p.x for p in pr) > 1 \
                    or max(p.y for p in pr) < 0 or min(p.y for p in pr) > 1:
                continue
            xr.append(dict(x0=min(p.x for p in pr) - 0.01, x1=max(p.x for p in pr) + 0.01,
                           y0=min(p.y for p in pr) - 0.01, y1=max(p.y for p in pr) + 0.01,
                           d=min(p.z for p in pr) - 0.3, z=MP.z + 0.02, f=0.06))
            mpts += pts_
            if len(xr) >= 6:
                break
        prof('xray_trees')
        if XRAY > 0 and xr and (VIEW == 'eye' or XRAY_TOP or top_hidden):
            # a marker wholly behind the wall it leans on (Stella 6): nothing counted as an occluder and no marker showed;
            # then the hits near the marker count too
            for near_ in (XRAY_NEAR, 0.05):
                occ, clear_ = set(), False
                # terrain gets see-through only when it hides the main marker's whole axis: through a dune or a snowdrift
                # one sees the dark underground, a dark square on the sand (Buried City 734)
                land_, axis_ = set(), 0
                main_ = min(range(len(mpts) // 28), key=lambda k_: (mpts[k_ * 28 + 24] - b(T)).length)
                for i_, p in enumerate(mpts):  # 28 per marker: a ring of 24 around it, then 4 on its axis
                    d = p - eye
                    o, left, dirn = eye.copy(), d.length - 0.03, d.normalized()
                    hit_ = False
                    while left > 0:
                        ok, loc, _, _, ob, _ = ray_cast(dg, o, dirn, distance=left)
                        if not ok:
                            break
                        left -= (loc - o).length + 0.02
                        o = loc + dirn * 0.02
                        if re.match(r'(beam|ring|marker|loot_)', ob.original.name) or (cut_z is not None and loc.z > cut_z):
                            continue
                        hit_ = True
                        if near_ == XRAY_NEAR and left < 0.25:
                            continue
                        mp_ = min(mps, key=lambda m_: (Vector((m_.x - p.x, m_.y - p.y))).length)
                        if near_ > 0 and Vector((loc.x - mp_.x, loc.y - mp_.y)).length < near_ and loc.z < mp_.z + 2.0:
                            continue  # the floor, wall or shelf the marker stands on or leans on (130, 152)
                        if ob.original.name in terrain_set:
                            land_.add(ob.original)
                            if i_ // 28 == main_ and i_ % 28 >= 24:
                                axis_ += 1
                            break
                        occ.add(ob.original)
                    clear_ = clear_ or i_ % 28 >= 24 and not hit_
                if axis_ >= 4:
                    occ |= land_
                elif land_:
                    print(f'x-ray: terrain left whole ({axis_}/4 of the main marker behind it)', flush=True)
                if occ or clear_:
                    break
            prof('xray_rays')
            xmats = {}
            # by name: the copies' order (their .001 names) changes Cycles' noise pattern; a set's order does not hold
            for ob in sorted(occ, key=lambda o_: o_.name):
                for slot in ob.material_slots:
                    m = slot.material
                    if m is None:
                        continue
                    if m.name not in xmats:
                        m2 = m.copy()
                        nt = NT(m2, clear=False)
                        outn = next(nd for nd in m2.node_tree.nodes if nd.type == 'OUTPUT_MATERIAL')
                        src = outn.inputs['Surface'].links[0].from_socket
                        nt.link(xray(nt, src, xr), outn.inputs['Surface'])
                        xmats[m.name] = m2
                    slot.link = 'OBJECT'
                    slot.material = xmats[m.name]
            print(f'x-ray: {len(occ)} occluders, {len(xmats)} materials', flush=True)
            if os.environ.get('DEBUGCAM'):
                for ob in occ:
                    print(f'  occ {ob.name} solid={ob.name in solid_set} mats={[sl.material.name[:40] for sl in ob.material_slots if sl.material][:3]}', flush=True)
        prof('xray_fill')
        print(f'camera {VIEW} at {tuple(round(v, 1) for v in eye)}  {time.monotonic() - t0:.1f}s', flush=True)

        # top view indoors: the cut-away makes everything above cut_z transparent to all rays (CUT_LIGHT), but the
        # geometry stays in the BVH: each camera and sun shadow ray then walks every cut floor and roof, evaluating the
        # shader at each layer (indoor tops took ~2× the eye render). Drop that geometry for the render instead: objects
        # wholly above the cut are hidden, faces wholly above it are deleted from a copy of the mesh (faces crossing the
        # cut stay, the shader still cuts them). Not the same image (accepted, see RENDER_SPEEDUP); CUT_GEO=0 = shader only
        cut_swaps, cut_keys, cut_twins, cut_new_meshes = [], {}, [], []
        if cut_z is not None and CUT_LIGHT and not scene['cut_r'] and CUT_GEO != '0':
            n_hid = n_cut = n_far = 0
            for ob in list(scene.objects):
                if ob.type != 'MESH' or ob.hide_render or ob.modifiers or ob.data is None or not len(ob.data.polygons):
                    continue
                if ob.name.startswith(('beam', 'ring', 'marker', 'loot_', 'src_')):
                    continue
                if not ob.material_slots or any(sl.material is None or sl.material.as_pointer() not in cut_mats
                                                for sl in ob.material_slots):
                    continue  # a material without the cut-away (terrain, markers): it shows above the cut too
                if not scene['cut_rock'] and any(sl.material.as_pointer() in cut_rock_mats for sl in ob.material_slots):
                    continue
                M = ob.matrix_world
                zs = [(M @ Vector(c_)).z for c_ in ob.bound_box]
                if max(zs) <= cut_z:
                    continue
                if min(zs) > cut_z:
                    ob.hide_render = True
                    cut_swaps.append((ob, None))
                    n_hid += 1
                    continue
                # crossing the cut: only near the spot. Cut meshes are copies (shared below by the objects that cut
                # one mesh at the same plane): cutting all of them took the batch RSS from 6.6 to 9.7 GB. Farther
                # away the shader cut stays (as before)
                wc = [M @ Vector(c_) for c_ in ob.bound_box]
                lo_ = np.array([min(v_.x for v_ in wc), min(v_.y for v_ in wc)])
                hi_ = np.array([max(v_.x for v_ in wc), max(v_.y for v_ in wc)])
                if CUT_GEO_R > 0 and box_dist(lo_, hi_, np.array(b(T)[:2])) > CUT_GEO_R:
                    n_far += 1
                    continue
                if CUT_GEO == 'mesh':  # Python/bmesh copy (kept for comparison: ~5–9 s per top)
                    me = ob.data
                    co = np.empty(len(me.vertices) * 3, np.float32)
                    me.vertices.foreach_get('co', co)
                    wz = co.reshape(-1, 3).astype(np.float64) @ np.array(M.row[2].xyz) + M.row[2][3]
                    above = wz > cut_z
                    lv = np.empty(len(me.loops), np.int32)
                    me.loops.foreach_get('vertex_index', lv)
                    ls = np.empty(len(me.polygons), np.int32)
                    me.polygons.foreach_get('loop_start', ls)
                    dead_i = np.nonzero(np.minimum.reduceat(above[lv], ls))[0]
                    if not len(dead_i):
                        continue
                    bm = bmesh.new()
                    bm.from_mesh(me)
                    bm.faces.ensure_lookup_table()
                    fs = bm.faces
                    bmesh.ops.delete(bm, geom=[fs[i_] for i_ in dead_i.tolist()], context='FACES_ONLY')
                    me2 = me.copy()
                    bm.to_mesh(me2)
                    bm.free()
                    cut_swaps.append((ob, me))
                    ob.data = me2
                else:  # a Delete Geometry modifier: evaluated in C, threaded, at the render's depsgraph update
                    md = ob.modifiers.new('cut_geo', 'NODES')
                    md.node_group = cut_geo_group()
                    sk = {it.name: it.identifier for it in md.node_group.interface.items_tree if it.in_out == 'INPUT'}
                    mi = md.properties.inputs  # Blender 5: modifier inputs are RNA (md[identifier] is gone)
                    getattr(mi, sk['R']).value = tuple(M.row[2].xyz)  # world z of a local point p: row2 · p + t
                    getattr(mi, sk['D']).value = cut_z - M.row[2][3]
                    cut_swaps.append((ob, md))
                    cut_keys[md.as_pointer()] = (ob.data.as_pointer(), tuple(round(x_, 4) for x_ in M.row[2].xyz),
                                                 round(cut_z - M.row[2][3], 3))
                n_cut += 1
            # every mesh the cut touches must stay instanced in Cycles. Cycles bakes the transform into a mesh with a
            # single rendered user, and then the cut box over the room in 114 (SM_Substation_01_ConcreteBase) came out
            # black inside: the same object with the same mesh renders right as soon as the mesh has a second user
            # (a Cycles quirk; not float precision, moving the scene to the origin did not help). So the modifiers are
            # evaluated here once into real meshes, shared by the objects that cut one mesh at the same local plane,
            # and a mesh left with one rendered user (a cut copy, or an original whose other users were cut or
            # hidden) gets an invisible second user
            mods = [(i_, ob, md) for i_, (ob, md) in enumerate(cut_swaps) if isinstance(md, bpy.types.Modifier)]
            made = {}
            if mods:
                dg_ = bpy.context.evaluated_depsgraph_get()
                dg_.update()
                for i_, ob, md in mods:
                    k_ = cut_keys[md.as_pointer()]
                    if k_ not in made:
                        made[k_] = bpy.data.meshes.new_from_object(ob.evaluated_get(dg_), preserve_all_data_layers=True,
                                                                   depsgraph=dg_)
                    me_orig = ob.data
                    ob.modifiers.remove(md)
                    ob.data = made[k_]
                    cut_swaps[i_] = (ob, me_orig)
                cut_new_meshes.extend(made.values())
            touched = {ob.data for ob, me in cut_swaps} | {me for ob, me in cut_swaps if isinstance(me, bpy.types.Mesh)}
            shown = {}
            for ob in scene.objects:
                if ob.type == 'MESH' and ob.data in touched and not ob.hide_render:
                    shown.setdefault(ob.data, []).append(ob)
            for me_, obs_ in shown.items():
                if len(obs_) == 1:
                    tw = bpy.data.objects.new('cut_twin', me_)
                    tw.matrix_world = obs_[0].matrix_world
                    for a_ in ('visible_camera', 'visible_diffuse', 'visible_glossy', 'visible_transmission',
                               'visible_shadow', 'visible_volume_scatter'):
                        setattr(tw, a_, False)
                    scene.collection.objects.link(tw)
                    cut_twins.append(tw)
            print(f'cut meshes: {len(mods)} objects → {len(made)} meshes, {len(cut_twins)} twins', flush=True)
            print(f'cut geometry: {n_hid} objects hidden, {n_cut} cut ({CUT_GEO}), {n_far} beyond {CUT_GEO_R:.0f} m', flush=True)
            prof('cut_geo')

        # ---------------------------------------------------------------- render
        scene.render.engine = 'CYCLES'
        prefs = bpy.context.preferences.addons['cycles'].preferences
        prefs.compute_device_type = os.environ.get('DEVICE', 'CUDA')
        prefs.get_devices()
        for d in prefs.devices:
            d.use = d.type != 'CPU'
        scene.cycles.device = 'GPU'
        scene.cycles.samples = int(os.environ['SAMPLES_TOP']) if VIEW == 'top' and os.environ.get('SAMPLES_TOP') else SAMPLES
        scene.cycles.use_denoising = True
        # adaptive sampling (Blender default: on, threshold 0.01, min samples auto)
        if os.environ.get('ADAPT_T'):
            scene.cycles.adaptive_threshold = float(os.environ['ADAPT_T'])
        if os.environ.get('ADAPT_MIN'):
            scene.cycles.adaptive_min_samples = int(os.environ['ADAPT_MIN'])
        # OIDN on the CPU (Blender's default): with 3 workers the GPU is saturated, so the GPU denoiser is only ~2 % faster
        # and changes pixels by up to 4/255; DENOISE_GPU=1 switches it on
        scene.cycles.denoising_use_gpu = os.environ.get('DENOISE_GPU', '0') == '1'
        # keep the synced scene (BVH, images, shaders) between the AE pre-render and the main render
        scene.render.use_persistent_data = os.environ.get('PERSIST', '1') == '1'
        scene.cycles.max_bounces = 6
        scene.cycles.diffuse_bounces = 3
        scene.cycles.glossy_bounces = 2
        scene.cycles.transparent_max_bounces = int(os.environ.get('TBOUNCE', 128))
        scene.cycles.sample_clamp_indirect = 8
        scene.render.resolution_x = int(os.environ.get('W_TOP' if VIEW == 'top' and os.environ.get('W_TOP') else 'W', 1280))
        scene.render.resolution_y = int(os.environ.get('H_TOP' if VIEW == 'top' and os.environ.get('H_TOP') else 'H', 720))
        scene.render.resolution_percentage = 100
        scene.view_settings.view_transform = 'AgX'
        try:
            scene.view_settings.look = os.environ.get('LOOK_IN' if INDOOR else 'LOOK', 'AgX - Medium High Contrast')
        except TypeError:
            pass
        scene.view_settings.exposure = float(os.environ.get('EXPOSURE', 0.0))
        scene.render.image_settings.file_format = 'JPEG' if OUT.endswith('.jpg') else 'PNG'
        scene.render.image_settings.quality = 88
        scene.render.filepath = os.path.abspath(OUT)
        if os.environ.get('SAVE_BLEND'):
            if os.environ.get('NORENDER'):
                bpy.ops.wm.save_as_mainfile(filepath=os.path.abspath(os.environ['SAVE_BLEND']))
                sys.exit(0)
            bpy.ops.wm.save_as_mainfile(filepath=os.path.abspath(os.environ['SAVE_BLEND']))
        # auto exposure (the game adapts too): a tiny, quick pre-render → log-average luminance → EV shift.
        # Calibrated so that sunlit outdoor shots stay at ~0 EV; dark interiors brighten by up to +AE_MAX EV.
        AE_TARGET, AE_MAX = float(os.environ.get('AE_TARGET', 0.03)), float(os.environ.get('AE_MAX', 4.0))
        AE_STRENGTH = float(os.environ.get('AE_STRENGTH', 0.7))
        if scene.get('cut'):  # under a roof: adapt more fully (the game's eye adaptation makes rooms readable)
            AE_TARGET = float(os.environ.get('AE_TARGET_IN', 0.04))
            AE_STRENGTH = float(os.environ.get('AE_STRENGTH_IN', 0.75))
            AE_MAX = float(os.environ.get('AE_MAX_IN', 5.5))
        prof('render_setup')
        if PROF:  # Cycles status classes (sync, BVH, images, kernels, samples, denoise) with their time since start
            _st = {'last': None}
            _cls = (('Sample', 'pathtrace'), ('Denois', 'denoise'), ('BVH', 'bvh'), ('Image', 'images'),
                    ('kernel', 'kernels'), ('Shader', 'shaders'), ('Finished', 'finished'), ('Updating', 'update'),
                    ('Copying', 'update'), ('Applying', 'update'), ('Initializing', 'init'), ('Waiting', 'init'))

            def _stats(txt):
                tail = txt.split('|')[-1].strip()
                cat = next((c for k, c in _cls if k in tail), 'sync_objects')
                if cat != _st['last']:
                    _st['last'] = cat
                    print(f'PROFR {time.monotonic() - t0:.2f} {cat}', flush=True)
            bpy.app.handlers.render_stats.clear()  # one handler, not one per shot
            bpy.app.handlers.render_stats.append(_stats)
        AE_MODE = os.environ.get('AE_MODE', 'pre')  # pre: 160×90 8 spp pre-render; post: from the main render itself


        # top view of an interior: meter around the marker (the room), not the whole frame (bright ground outside the
        # building pulled the exposure down and left the room dark). Gaussian weight, sigma in image heights; 0 = off
        AE_CENTER = float(os.environ.get('AE_CENTER', 0.35)) if VIEW == 'top' and INDOOR else 0.0

        def ae_ev(px):
            lum = px @ np.array([0.2126, 0.7152, 0.0722], np.float32)
            ll = np.log(np.clip(lum, 1e-4, None))
            if AE_CENTER > 0 and len(ll) == 160 * 90:  # pixels run row by row from the bottom left
                c_ = world_to_camera_view(scene, cam, b(sc['target']))
                X, Y = np.meshgrid((np.arange(160) + 0.5) / 160, (np.arange(90) + 0.5) / 90)
                w_ = np.exp(-(((X - c_.x) * 16 / 9) ** 2 + (Y - c_.y) ** 2) / (2 * AE_CENTER ** 2)).ravel()
                avg = float(np.exp(np.sum(w_ * ll) / np.sum(w_)))
            else:
                avg = float(np.exp(np.mean(ll)))
            # partial adaptation, like the game's eye adaptation: dark scenes get brighter, not fully normalised
            ev = min(AE_MAX, max(-1.0, AE_STRENGTH * math.log2(AE_TARGET * AE_POST_GAIN / avg)))
            print(f'auto exposure: log-avg {avg:.4f} → {ev:+.2f} EV  (AE_EV {ev!r})', flush=True)
            return ev


        AE_POST_GAIN = float(os.environ.get('AE_POST_GAIN', 1.0)) if AE_MODE == 'post' else 1.0
        AE_ON = os.environ.get('AUTOEXPOSURE', '1') == '1'
        # NORENDER=1 without SAVE_BLEND: build, camera and x-ray only, no image (timing the CPU phases of a batch)
        NOREND = bool(os.environ.get('NORENDER'))
        AE_ON = AE_ON and not NOREND
        if AE_ON and AE_MODE == 'pre':
            keep = (scene.render.resolution_x, scene.render.resolution_y, scene.cycles.samples, scene.cycles.use_denoising,
                    scene.render.filepath, scene.render.image_settings.file_format)
            scene.render.resolution_x, scene.render.resolution_y = 160, 90
            scene.cycles.samples, scene.cycles.use_denoising = 8, False
            probe = os.path.abspath(OUT) + '.ae.exr'
            scene.render.image_settings.file_format = 'OPEN_EXR'
            scene.render.filepath = probe
            bpy.ops.render.render(write_still=True)
            try:  # OpenImageIO: loading the probe as a Blender image made the main render sync the scene again (~1.5 s)
                import OpenImageIO as oiio
                inp = oiio.ImageInput.open(probe)
                px = inp.read_image('float')
                inp.close()
                px = np.ascontiguousarray(px[::-1, :, :3], np.float32).reshape(-1, 3)  # rows from the bottom, like bpy
            except ImportError:
                im = bpy.data.images.load(probe)
                px = np.array(im.pixels[:], np.float32).reshape(-1, 4)[:, :3]
                bpy.data.images.remove(im)
            os.remove(probe)
            scene.view_settings.exposure += ae_ev(px)
            (scene.render.resolution_x, scene.render.resolution_y, scene.cycles.samples, scene.cycles.use_denoising,
             scene.render.filepath, scene.render.image_settings.file_format) = keep
        prof('ae_prerender')
        if AE_ON and AE_MODE == 'post':
            # one render; exposure is a view setting, so it is chosen afterwards and applied when the Render Result is
            # saved. The luminance is measured on a 160×90 box-downscale of the linear result, like the pre-render's pixels.
            bpy.ops.render.render()
            rr = bpy.data.images['Render Result']
            lin = os.path.abspath(OUT) + '.lin.exr'
            keep = (scene.render.image_settings.file_format, scene.render.image_settings.color_depth)
            scene.render.image_settings.file_format = 'OPEN_EXR'
            scene.render.image_settings.color_depth = '32'
            rr.save_render(lin, scene=scene)
            scene.render.image_settings.file_format, scene.render.image_settings.color_depth = keep
            im = bpy.data.images.load(lin)
            w, h = im.size
            px = np.array(im.pixels[:], np.float32).reshape(h, w, 4)[:, :, :3]
            bpy.data.images.remove(im)
            os.remove(lin)
            fy, fx = h // 90, w // 160
            small = px[:90 * fy, :160 * fx].reshape(90, fy, 160, fx, 3).mean((1, 3)).reshape(-1, 3)
            scene.view_settings.exposure += ae_ev(small)
            rr.save_render(os.path.abspath(OUT), scene=scene)
        elif not NOREND:
            bpy.ops.render.render(write_still=True)
        prof('render')
        # saturation grade on the written image: AgX + the desaturated, dusty game textures read almost grey, interiors most
        SAT = float(os.environ.get('SAT_IN' if INDOOR else 'SAT', 1.35 if INDOOR else 1.1))
        if abs(SAT - 1) > 1e-3 and not NOREND:
            im = bpy.data.images.load(os.path.abspath(OUT))
            w, h = im.size
            px = np.array(im.pixels[:], np.float32).reshape(-1, 4)
            y = px[:, :3] @ np.array([0.2126, 0.7152, 0.0722], np.float32)
            px[:, :3] = np.clip(y[:, None] + (px[:, :3] - y[:, None]) * SAT, 0, 1)
            im.pixels[:] = px.ravel()
            im.filepath_raw = os.path.abspath(OUT)
            im.file_format = scene.render.image_settings.file_format
            im.save(quality=88) if OUT.endswith('.jpg') else im.save()
        prof('grade')
        print(f'saved {OUT}  {time.monotonic() - t0:.1f}s', flush=True)

        # back to the shared scene for the next shot: hidden trees, x-ray copies, fill light, camera
        for tw in cut_twins:
            bpy.data.objects.remove(tw)
        cut_twins.clear()
        dead = set(cut_new_meshes)
        cut_new_meshes.clear()
        for ob, me in cut_swaps:
            if me is None:
                ob.hide_render = False
            elif isinstance(me, bpy.types.Modifier):
                ob.modifiers.remove(me)
            else:
                dead.add(ob.data)
                ob.data = me
        for ob, me in land_swaps:
            dead.add(ob.data)
            ob.data = me
        for me2 in dead:
            if me2.users == 0:
                bpy.data.meshes.remove(me2)
        for obo in hidden_trees:
            obo.hide_render = obo.hide_viewport = False
        for ob in occ:
            for slot in ob.material_slots:
                if slot.link == 'OBJECT':
                    slot.material = None
                    slot.link = 'DATA'
        for m2 in xmats.values():
            bpy.data.materials.remove(m2)
        if fo is not None:
            bpy.data.lights.remove(fo.data)
        bpy.data.cameras.remove(cam_data)


    T_spot = T
    if os.environ.get('FLOORS'):  # vertical scan for the floor labels instead of the shots (see floors_scan.py)
        import floors_scan
        set_view('eye')
        dg_ = bpy.context.evaluated_depsgraph_get()
        dg_.update()
        floors_scan.scan(raycast.Caster(dg_).ray_cast, b, sc.get('points') or [sc['target']], {o.name for o in terrain},
                         {o.name for o in solids}, os.path.join(os.environ['FLOORS'], os.path.basename(SCENE)))
    for v_ in [] if os.environ.get('FLOORS') else VIEWS:
        # eye view of a scattered spot (points over 25+ m, 156): the centre of the points can fall inside a wall or a
        # block, and no eye camera frames them all; aim at the densest cluster instead (AIM_CLUSTER=0: the centre)
        pts_ = np.array(sc.get('points') or [sc['target']], float)
        if v_ == 'eye' and len(pts_) >= 3 and os.environ.get('AIM_CLUSTER', '1') == '1' \
                and np.max(np.hypot(*(pts_[:, :2] - T_spot[:2]).T)) > 1200:
            dd = np.hypot(*(pts_[:, None, :2] - pts_[None, :, :2]).transpose(2, 0, 1))
            k_ = min(range(len(pts_)), key=lambda i_: (-(dd[i_] < 1000).sum(), dd[i_].sum()))
            T = pts_[k_].copy()
            print(f'eye: scattered points, aim at the cluster around point {k_} ({(dd[k_] < 1000).sum()} within 10 m)', flush=True)
        shoot(v_, OUT_ARG.replace('{view}', v_))
        T = T_spot
