"""Optimise a rigged hero robot GLB for the web and author its looping wave.

Sources (not served): the full-quality pax.glb / tatix.glb exports.
Outputs: public/models/pax.glb and public/models/tatix.glb, loaded by src/three/bots.js.

  blender -b --python scripts/blender/build-bot-model.py -- SRC.glb public/models/pax.glb R 30000 90
  blender -b --python scripts/blender/build-bot-model.py -- SRC.glb public/models/tatix.glb L 30000 -90

Args: SRC OUT SIDE FACES [FOREARM_TWIST_DEG] [HAND_TWIST_DEG]
  SIDE    R or L, the hand that waves (PAX waves right, Tatix left: both outer hands)
  FACES   target face count after decimation
  TWIST   turns the forearm so the palm faces the camera

Steps: drop old actions and the importer's bone-shape sphere, decimate, strip arm
weights that bleed into the hips and thighs, shrink textures (WebP), key a 5 s loop
(raise, wave three times, lower, idle), delete faces that still stretch in the wave,
then export a GLB with the single "Wave" clip.
"""
import bpy, sys, math
from mathutils import Vector, Matrix, Quaternion

a = sys.argv[sys.argv.index('--') + 1:]
SRC, OUT, SIDE, FACES = a[0], a[1], a[2], int(a[3])
TWIST = math.radians(float(a[4])) if len(a) > 4 else 0.0
HAND_TW = math.radians(float(a[5])) if len(a) > 5 else 0.0
s = -1.0 if SIDE == 'R' else 1.0          # bot's right side is -X
W = 'Right' if SIDE == 'R' else 'Left'      # waving side
O = 'Left' if SIDE == 'R' else 'Right'      # other side
os_ = -s

bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=SRC)

# ---- clean up: stray helper sphere, old actions
for o in list(bpy.data.objects):
    if o.name.startswith('Icosphere'):
        bpy.data.objects.remove(o, do_unlink=True)
for act in list(bpy.data.actions):
    bpy.data.actions.remove(act)
arm = [o for o in bpy.data.objects if o.type == 'ARMATURE'][0]
arm.name = 'Rig'
if arm.animation_data:
    arm.animation_data.action = None

# ---- decimate the skinned body mesh(es)
for o in [o for o in bpy.data.objects if o.type == 'MESH']:
    n = len(o.data.polygons)
    if n <= FACES:
        continue
    bpy.context.view_layer.objects.active = o
    m = o.modifiers.new('dec', 'DECIMATE')
    m.ratio = FACES / n
    m.use_collapse_triangulate = True
    bpy.ops.object.modifier_move_to_index(modifier='dec', index=0)
    bpy.ops.object.modifier_apply(modifier='dec')
    print('DECIMATED', o.name, n, '->', len(o.data.polygons))

# ---- fix skin bleed: arm bones may only own vertices that sit near the arm
def seg_dist(p, a, b):
    ab = b - a
    t = max(0.0, min(1.0, (p - a).dot(ab) / ab.length_squared))
    return (p - (a + ab * t)).length, t

B = arm.data.bones
to_arm = arm.matrix_world.inverted()
for o in [o for o in bpy.data.objects if o.type == 'MESH' and o.vertex_groups]:
    M = to_arm @ o.matrix_world
    gi = {g.name: g.index for g in o.vertex_groups}
    for sd in ('Left', 'Right'):
        sh = B[f'{sd}Arm'].head_local; el = B[f'{sd}ForeArm'].head_local; wr = B[f'{sd}Hand'].head_local
        fl = (wr - el).length
        tip = wr + (wr - el).normalized() * fl * 0.85
        R = fl * 0.55                             # max limb radius
        chain = [gi[n] for n in (f'{sd}Arm', f'{sd}ForeArm', f'{sd}Hand') if n in gi]
        spine_a, spine_b = B['Hips'].head_local, B['neck'].head_local
        Rt = abs(sh.x) * 0.6                     # torso radius
        legs = []
        for ls in ('Left', 'Right'):
            legs += [(B[f'{ls}UpLeg'].head_local, B[f'{ls}Leg'].head_local, f'{ls}UpLeg'),
                     (B[f'{ls}Leg'].head_local, B[f'{ls}Foot'].head_local, f'{ls}Leg')]
        stripped = 0
        for v in o.data.vertices:
            gs = [g for g in v.groups if g.group in chain and g.weight > 0]
            if not gs:
                continue
            p = M @ v.co
            d1, _ = seg_dist(p, sh, el); d2, _ = seg_dist(p, el, wr); d3, _ = seg_dist(p, wr, tip)
            d_arm = min(d1, d2, d3)
            d_sp, _ = seg_dist(p, spine_a, spine_b)
            dl = [(seg_dist(p, a_, b_)[0], n) for a_, b_, n in legs]
            d_leg, leg_n = min(dl)
            if d_leg < d_arm or (d_sp - Rt) < d_arm * 0.8 or d_arm > R:
                for g in gs:
                    o.vertex_groups[g.group].remove([v.index])
                stripped += 1
                if not [g for g in v.groups if g.weight > 0]:
                    near = leg_n if d_leg < d_sp else ('Hips' if p.z < B['Spine01'].head_local.z else 'Spine01')
                    o.vertex_groups[near].add([v.index], 1.0, 'REPLACE')
        print('WEIGHTS', o.name, sd, 'stripped', stripped)
    # renormalise
    bpy.context.view_layer.objects.active = o
    for ob in bpy.context.selected_objects: ob.select_set(False)
    o.select_set(True)
    bpy.ops.object.mode_set(mode='WEIGHT_PAINT')
    bpy.ops.object.vertex_group_normalize_all(lock_active=False)
    bpy.ops.object.mode_set(mode='OBJECT')

# ---- shrink textures
for img in bpy.data.images:
    if img.size[0] == 0:
        continue
    big = 'base' in img.name.lower() or img.name == 'Image_0'
    tgt = 2048 if big else 1024
    if img.name == 'logo':
        tgt = 512
    if img.size[0] > tgt:
        img.scale(tgt, tgt)
        print('SCALED', img.name, tgt)

# ---- pose helpers (armature space)
P = arm.pose.bones
def upd():
    bpy.context.view_layer.update()

def rest():
    for pb in P:
        pb.rotation_mode = 'QUATERNION'
        pb.matrix_basis.identity()
    upd()

def ydir(pb):
    return pb.matrix.to_3x3().col[1].normalized()

def rotate(pb, R):
    """Rotate a bone about its head by armature-space rotation R (3x3)."""
    cur = pb.matrix.copy()
    M = (R @ cur.to_3x3()).to_4x4()
    M.translation = cur.translation
    pb.matrix = M
    upd()

def aim(pb, target, twist=0.0):
    t = Vector(target).normalized()
    rotate(pb, ydir(pb).rotation_difference(t).to_matrix())
    if twist:
        rotate(pb, Matrix.Rotation(twist, 3, t))

def mix(u, v, w):
    return (Vector(u) * (1 - w) + Vector(v) * w).normalized()

def smooth(x):
    x = max(0.0, min(1.0, x))
    return x * x * (3 - 2 * x)

# Arm directions (x = outward on that side, y = -forward, z = up)
REST_UP = lambda sd: (sd * 0.16, -0.06, -1.0)     # relaxed, hanging
REST_FORE = lambda sd: (sd * 0.10, -0.32, -1.0)   # slight elbow bend
WAVE_UP = (s * 0.92, -0.18, -0.16)                # upper arm out to the side
WAVE_FORE = (s * 0.18, -0.22, 1.0)                # forearm up

FPS, END = 24, 120
RAISE0, RAISE1 = 6, 20      # arm comes up
LOWER0, LOWER1 = 70, 86     # arm goes down
SWING_DEG, CYCLE = 24.0, 16  # wave swing at the elbow, frames per swing

KEY_BONES = [f'{W}Arm', f'{W}ForeArm', f'{W}Hand', f'{O}Arm', f'{O}ForeArm', f'{O}Hand',
             'Spine02', 'Spine', 'neck', 'Head']

def pose_at(f):
    rest()
    w = smooth((f - RAISE0) / (RAISE1 - RAISE0)) * (1 - smooth((f - LOWER0) / (LOWER1 - LOWER0)))
    breathe = math.sin(2 * math.pi * f / END)
    # body: gentle breathing and a lean toward the waving hand
    rotate(P['Spine02'], Matrix.Rotation(math.radians(1.2 * breathe), 3, 'X'))
    rotate(P['Spine'], Matrix.Rotation(math.radians(-s * 3.0 * w), 3, 'Y'))
    # other arm: relaxed at the side
    aim(P[f'{O}Arm'], REST_UP(os_))
    aim(P[f'{O}ForeArm'], REST_FORE(os_))
    aim(P[f'{O}Hand'], REST_FORE(os_))
    # waving arm
    aim(P[f'{W}Arm'], mix(REST_UP(s), WAVE_UP, w))
    fore = mix(REST_FORE(s), WAVE_FORE, w)
    t_sw = max(0, f - RAISE1 + 4)
    swing = math.radians(SWING_DEG) * w * math.sin(2 * math.pi * t_sw / (2 * CYCLE))
    fore = Matrix.Rotation(swing, 3, 'Y') @ fore      # side-to-side at the elbow
    aim(P[f'{W}ForeArm'], fore, TWIST * w)
    hand = Matrix.Rotation(swing * 0.5, 3, 'Y') @ fore
    aim(P[f'{W}Hand'], hand, HAND_TW * w)
    # head: tilt toward the wave and nod
    rotate(P['Head'], Matrix.Rotation(math.radians(-s * 7 * w), 3, 'Y'))
    rotate(P['Head'], Matrix.Rotation(math.radians(4 * w + 1.0 * breathe), 3, 'X'))

act = bpy.data.actions.new('Wave')
arm.animation_data_create()
arm.animation_data.action = act
sc = bpy.context.scene
sc.render.fps = FPS
sc.frame_start, sc.frame_end = 0, END
for f in range(0, END + 1, 2):
    pose_at(f)
    for n in KEY_BONES:
        P[n].keyframe_insert('rotation_quaternion', frame=f)
# make the loop seamless: last key equals the first
rest(); pose_at(0)
for n in KEY_BONES:
    P[n].keyframe_insert('rotation_quaternion', frame=END)

# ---- remove membranes: faces that stretch in the wave pose
import bmesh
meshes = [o for o in bpy.data.objects if o.type == 'MESH']
sc.frame_set(0); rest(); upd()
rest_pos = {o.name: [v.co.copy() for v in o.evaluated_get(bpy.context.evaluated_depsgraph_get()).data.vertices] for o in meshes}
bad = {o.name: set() for o in meshes}
for f in (RAISE1, RAISE1 + CYCLE // 2, RAISE1 + CYCLE, RAISE1 + CYCLE * 3 // 2):
    sc.frame_set(f); upd()
    dg = bpy.context.evaluated_depsgraph_get()
    for o in meshes:
        ev = o.evaluated_get(dg).data
        rp = rest_pos[o.name]
        for poly in o.data.polygons:
            vs = list(poly.vertices)
            for k in range(len(vs)):
                a_, b_ = vs[k], vs[(k + 1) % len(vs)]
                r = (rp[a_] - rp[b_]).length
                d = (ev.vertices[a_].co - ev.vertices[b_].co).length
                if d > max(r * 2.2, r + 0.6):
                    bad[o.name].add(poly.index); break
sc.frame_set(0)
for o in meshes:
    if not bad[o.name]:
        continue
    bm = bmesh.new(); bm.from_mesh(o.data); bm.faces.ensure_lookup_table()
    bmesh.ops.delete(bm, geom=[bm.faces[i] for i in bad[o.name]], context='FACES_ONLY')
    loose = [v for v in bm.verts if not v.link_faces]
    bmesh.ops.delete(bm, geom=loose, context='VERTS')
    bm.to_mesh(o.data); bm.free(); o.data.update()
    print('MEMBRANE', o.name, 'faces removed', len(bad[o.name]))

if '--preview' not in sys.argv:
    bpy.ops.export_scene.gltf(
        filepath=OUT, export_format='GLB', export_image_format='WEBP', export_image_quality=82,
        export_animations=True, export_animation_mode='ACTIONS', export_force_sampling=True,
        export_frame_step=2, export_optimize_animation_size=True, export_def_bones=True,
        export_apply=False, export_yup=True, export_texcoords=True, export_normals=True,
        export_extras=False, export_cameras=False, export_lights=False)
    print('EXPORTED', OUT)
