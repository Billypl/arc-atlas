"""Trial: side section of a building through a spot (a saved scene, see SAVE_BLEND).

  blender -b s.blend --python scripts/lookdev/section.py -- <spot.json> <floors.json> out.jpg [quarter turns]

Orthographic camera looking along the walls; its near clip plane lies CUT m in front of the spot, so the building is
open there. Cut solids are filled with a flat grey (faces seen from inside). Lit by the level's own light,
exposure from a small pre-render (FILL, EV, AE_* override).
"""
import bpy, json, math, os, re, sys
from mathutils import Matrix, Vector
sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), '..'))
import raycast
from spot_render.cycles import use_gpu

spot, floors, out, *rest = sys.argv[sys.argv.index('--') + 1:]
CUT = float(os.environ.get('CUT', 1.2))
sc = bpy.context.scene
use_gpu()  # a preference, so the saved scene does not bring it along: without this Cycles renders on the CPU
d = json.load(open(spot))
fl = json.load(open(floors)).get(d['id'], [{}])[0]
PTS = d.get('points') or [d['target']]
t = PTS[0]
if fl.get('levels'):  # scattered points: cut through one that lies on the floor the label names
    on = [fl['z1'] + l[0] * 100 for l in fl['levels'] if l[2]]
    if on:
        t = min(PTS, key=lambda p: round(min(abs(p[2] - z) for z in on) / 100))
T = Vector((t[0] / 100, -t[1] / 100, t[2] / 100))
cast = raycast.Caster(bpy.context.evaluated_depsgraph_get()).ray_cast

# wall direction: normals of what horizontal rays meet, folded to a quarter turn
votes = {}
for k in range(72):
    a = k / 72 * 2 * math.pi
    ok, loc, n, *_ = cast(T + Vector((0, 0, 1.4)), Vector((math.cos(a), math.sin(a), 0)), 25)
    if ok and abs(n.z) < 0.2:
        v = round(math.degrees(math.atan2(n.y, n.x)) % 90 / 3) % 30
        votes[v] = votes.get(v, 0) + 1
ang = math.radians(3 * max(votes, key=votes.get)) if votes else 0


def reach(a):  # free depth behind the cut plane, averaged across the room
    s = 0
    for o in (-3, -1.5, 0, 1.5, 3):
        ok, loc, *_ = cast(T + Vector((-math.sin(a) * o, math.cos(a) * o, 1.4)), Vector((math.cos(a), math.sin(a), 0)), 30)
        s += (loc - T).length if ok else 0  # open sky behind: no back wall
    return s


turns = sorted(range(4), key=lambda q: -reach(ang + q * math.pi / 2))
q = int(rest[0]) if rest else turns[0]
a = ang + q * math.pi / 2
look = Vector((math.cos(a), math.sin(a), 0))
z1, z2 = T.z - 3, T.z + 8
if fl.get('levels'):
    z0 = fl['z1'] / 100
    z1, z2 = z0 + fl['levels'][0][0] - 2, z0 + fl['levels'][-1][0] + 3
HMAX = float(os.environ.get('HMAX', 20))  # tall buildings and the dam itself: the surroundings of the spot, not all of it
if z2 - z1 > HMAX:
    z1 = min(max(z1, T.z - HMAX * 0.4), z2 - HMAX)
    z2 = z1 + HMAX
z2 = max(z2, z1 + float(os.environ.get('HMIN', 10)))  # no roof found: still show what is above
H = z2 - z1
side = Vector((-look.y, look.x, 0))
for p in PTS:  # a wall between the plane and a point would hide it: move the plane behind that wall
    P = Vector((p[0] / 100, -p[1] / 100, p[2] / 100))
    for o in (-0.4, 0, 0.4):
        for h in (0.4, 1.0, 1.8):
            at = (P - T).dot(look)
            ok, loc, *_ = cast(P + side * o + Vector((0, 0, h)), -look, 30)
            near = (P - loc).dot(look) if ok else 99
            if near - at < CUT and p is t:
                CUT = max(0.3, near - 0.03)
cam = bpy.data.objects.new('section', bpy.data.cameras.new('section'))
sc.collection.objects.link(cam)
cam.data.type, cam.data.sensor_fit = 'ORTHO', 'HORIZONTAL'
cam.data.ortho_scale = H * 16 / 9
cam.location = Vector((T.x, T.y, (z1 + z2) / 2)) - look * 60
cam.rotation_euler = look.to_track_quat('-Z', 'Y').to_euler()
cam.data.clip_start, cam.data.clip_end = 60 - CUT, 500
sc.camera = cam

fills = []
for m in bpy.data.materials:  # fill of cut solids (meshes are mirrored: Backfacing 0 = seen from inside)
    if not m.node_tree or not re.search(r'\|M_Architecture|Concrete|^terrain_', m.name):
        continue
    nt = m.node_tree
    for o in [n for n in nt.nodes if n.type == 'OUTPUT_MATERIAL' and n.inputs['Surface'].links]:
        src = o.inputs['Surface'].links[0].from_socket
        geo, lp, em, mx, mu, inv = (nt.nodes.new(x) for x in ('ShaderNodeNewGeometry', 'ShaderNodeLightPath', 'ShaderNodeEmission',
                                                             'ShaderNodeMixShader', 'ShaderNodeMath', 'ShaderNodeMath'))
        inv.operation, mu.operation = 'SUBTRACT', 'MULTIPLY'
        inv.inputs[0].default_value = 1
        em.inputs['Color'].default_value = (0.05, 0.055, 0.065, 1)
        fills.append(em)
        nt.links.new(geo.outputs['Backfacing'], inv.inputs[1])
        nt.links.new(inv.outputs[0], mu.inputs[0])
        nt.links.new(lp.outputs['Is Camera Ray'], mu.inputs[1])
        nt.links.new(mu.outputs[0], mx.inputs[0])
        nt.links.new(src, mx.inputs[1])
        nt.links.new(em.outputs[0], mx.inputs[2])
        nt.links.new(mx.outputs[0], o.inputs['Surface'])

# OPEN=1 (default): what lies in front of the cut plane is gone for light too, like a doll's house: sky and sun reach
# every room through the open side, with real shadows and falloff, and the lamps add their own light. OPEN=0 keeps it
# for light (only the camera is clipped): rooms without windows stay black
if os.environ.get('OPEN', '1') != '0':
    C = T - look * CUT
    gone = 0
    for ob in sc.objects:
        if ob.type == 'MESH' and all((ob.matrix_world @ Vector(c_) - C).dot(look) < 0 for c_ in ob.bound_box):
            ob.hide_render = True
            gone += 1
    for m in bpy.data.materials:
        if not m.node_tree:
            continue
        nt = m.node_tree
        for o in [n for n in nt.nodes if n.type == 'OUTPUT_MATERIAL' and n.inputs['Surface'].links]:
            src = o.inputs['Surface'].links[0].from_socket
            geo, sub, dot, lt, tr, mx = (nt.nodes.new(x) for x in ('ShaderNodeNewGeometry', 'ShaderNodeVectorMath', 'ShaderNodeVectorMath',
                                                                  'ShaderNodeMath', 'ShaderNodeBsdfTransparent', 'ShaderNodeMixShader'))
            sub.operation, dot.operation, lt.operation = 'SUBTRACT', 'DOT_PRODUCT', 'LESS_THAN'
            sub.inputs[1].default_value = C
            dot.inputs[1].default_value = look
            lt.inputs[1].default_value = 0.0
            nt.links.new(geo.outputs['Position'], sub.inputs[0])
            nt.links.new(sub.outputs['Vector'], dot.inputs[0])
            nt.links.new(dot.outputs['Value'], lt.inputs[0])
            nt.links.new(lt.outputs[0], mx.inputs[0])
            nt.links.new(src, mx.inputs[1])
            nt.links.new(tr.outputs[0], mx.inputs[2])
            nt.links.new(mx.outputs[0], o.inputs['Surface'])
    print('SECTION open: hidden', gone, 'objects in front of the cut', flush=True)

# SUN_OPEN=1 (default): a sun that lights the far side of the building is turned about the vertical to shine into the open side,
# at the angle of the approved 213 (its height stays): cut from the shaded side, rooms get only blue sky light
SUN_AZ = math.radians(float(os.environ.get('SUN_AZ', 15)))
for ob in [o for o in sc.objects if o.type == 'LIGHT' and o.data.type == 'SUN' and not o.hide_render]:
    d_ = ob.matrix_world.to_quaternion() @ Vector((0, 0, -1))
    off = (math.atan2(d_.y, d_.x) - math.atan2(look.y, look.x) + math.pi) % (2 * math.pi) - math.pi
    height = math.degrees(math.asin(-d_.z))
    print(f'SECTION sun {ob.name} energy {ob.data.energy:.2f} travels {math.degrees(off):+.0f} deg off the view, '
          f'height {height:.0f}', flush=True)
    if os.environ.get('SUN_OPEN', '1') == '1' and abs(off) > math.radians(30):
        flat, az = math.hypot(d_.x, d_.y), math.atan2(look.y, look.x) + math.copysign(SUN_AZ, off)
        q_ = Vector((math.cos(az) * flat, math.sin(az) * flat, d_.z)).to_track_quat('-Z', 'Y')
        ob.matrix_world = Matrix.Translation(ob.matrix_world.translation) @ q_.to_matrix().to_4x4()

# light: the level's own (sun, sky, lamps). The near clip plane only hides the cut walls from the camera; light rays
# still meet them, so each room keeps its own lamps and window light. FILL > 0 adds the old shadowless light from
# the viewer (flat look of the first trial)
FILL = float(os.environ.get('FILL', 0))
if FILL > 0:
    sun = bpy.data.objects.new('fill', bpy.data.lights.new('fill', 'SUN'))
    sun.data.energy = FILL
    sun.data.use_shadow = False
    sun.rotation_euler = (look + Vector((0, 0, -0.5))).to_track_quat('-Z', 'Y').to_euler()
    sc.collection.objects.link(sun)
sc.view_settings.view_transform = 'AgX'
sc.render.resolution_x, sc.render.resolution_y = int(os.environ.get('W', 1600)), int(os.environ.get('W', 1600)) * 9 // 16


def exposure():
    """auto exposure from a small pre-render: log-average luminance of the lit building (sky and the flat cut fill
    left out), so a dark interior is brightened like the game's eye adaptation, not normalised"""
    import numpy as np
    keep = (sc.render.resolution_percentage, sc.cycles.samples, sc.render.image_settings.file_format, sc.render.filepath)
    tmp = os.path.join(os.path.dirname(os.path.abspath(out)), '_ae_' + os.path.basename(out) + '.exr')
    sc.render.resolution_percentage, sc.cycles.samples = 12, 16
    sc.render.image_settings.file_format, sc.render.filepath = 'OPEN_EXR', tmp
    sc.view_settings.exposure = 0
    bpy.ops.render.render(write_still=True)
    im = bpy.data.images.load(tmp)
    px = np.array(im.pixels[:], np.float32).reshape(-1, 4)[:, :3]
    bpy.data.images.remove(im)
    os.remove(tmp)
    sc.render.resolution_percentage, sc.cycles.samples, sc.render.image_settings.file_format, sc.render.filepath = keep
    lum = px @ np.array([0.2126, 0.7152, 0.0722], np.float32)
    fill = 0.2126 * 0.05 + 0.7152 * 0.055 + 0.0722 * 0.065  # the flat cut fill renders as exactly this
    lit = lum[(lum > 0.004) & (lum < 4.0) & (np.abs(lum - fill) > 0.002)]  # not black, not open sky, not the fill
    avg = float(np.exp(np.mean(np.log(lit)))) if len(lit) > 50 else 0.05
    strength, target = float(os.environ.get('AE_STRENGTH', 0.75)), float(os.environ.get('AE_TARGET', 0.08))
    ev = min(float(os.environ.get('AE_MAX', 5.0)), max(-1.0, strength * math.log2(target / avg)))
    print(f'SECTION exposure: log-avg {avg:.4f} -> {ev:+.2f} EV', flush=True)
    return ev


sc.view_settings.exposure = float(os.environ['EV']) if 'EV' in os.environ else exposure()
for em in fills:  # the cut fill stays a dark charcoal whatever the exposure
    em.inputs['Color'].default_value = (*(c_ * 0.35 * 2 ** -sc.view_settings.exposure for c_ in (0.05, 0.055, 0.065)), 1)
sc.cycles.samples = int(os.environ.get('SAMPLES', 32))
if 'ADAPT_T' in os.environ:
    sc.cycles.adaptive_threshold = float(os.environ['ADAPT_T'])
sc.render.image_settings.file_format = 'JPEG' if out.endswith('.jpg') else 'PNG'
sc.render.filepath = out
bpy.ops.render.render(write_still=True)
print('SECTION', d['id'], 'angle', round(math.degrees(a)), 'turns by depth', turns, 'height', round(H, 1), flush=True)
