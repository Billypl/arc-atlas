"""Which object and material does a pixel of a shot show?

  SAVE_BLEND=s.blend NORENDER=1 python3 scripts/bench/run.py one.txt out --views top
  blender -b s.blend --python scripts/lookdev/probe_hits.py -- 400,220 900,80

Prints up to 8 hits per pixel along the camera ray: object, material, image textures, z, normal z.
Pixels are in the shot's 1280×720 coordinates. Notes:
  - view_frame() returns the corners as top-right, bottom-right, bottom-left, top-left. Taking them in another
    order mirrors the probe: pixels near the centre still look right, edge pixels hit wrong objects.
  - scene.ray_cast ignores ray visibility: hidden-from-camera objects (light blockers, cut twins) are hit too.
"""
import bpy, sys

sc = bpy.context.scene
cam = sc.camera
dg = bpy.context.evaluated_depsgraph_get()
M = cam.matrix_world
tr, br, bl, tl = [M @ p for p in cam.data.view_frame(scene=sc)]
W, H = sc.render.resolution_x, sc.render.resolution_y
for a in sys.argv[sys.argv.index('--') + 1:]:
    px, py = map(int, a.split(','))
    u, v = px / W, 1 - py / H
    o = M.translation
    d = (bl.lerp(br, u).lerp(tl.lerp(tr, u), v) - o).normalized()
    for k in range(8):
        hit, loc, nrm, fi, ob, _ = sc.ray_cast(dg, o, d)
        if not hit:
            print('HIT', px, py, 'none')
            break
        slots = ob.material_slots
        m = slots[ob.data.polygons[fi].material_index].material if slots else None
        tex = [n.image.name for n in m.node_tree.nodes if n.type == 'TEX_IMAGE' and n.image] if m else []
        flags = '' if ob.visible_camera else ' (camera-invisible)'
        print('HIT', px, py, k, ob.name + flags, m.name if m else None, tex[:2], 'z', round(loc.z, 2), 'n', round(nrm.z, 2))
        o = loc + d * 0.01
