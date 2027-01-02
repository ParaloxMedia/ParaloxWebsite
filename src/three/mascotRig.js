import { Bone, BufferAttribute, BufferGeometry, Euler, Matrix3, Quaternion, Skeleton, Vector3 } from 'three';

// A skeleton for the Jobs 2027 model (public/models/job.glb), which comes unrigged, in a walking
// pose with a briefcase. Joint positions were read off the mesh; every vertex is weighted to the
// bones whose capsules it sits in, so the body can sit down, type, drive and point.
// Units and axes are the model's own: 1.9 tall, centred on the origin, facing +z.
const J = {
  pelvis: [0, -0.06, -0.01],
  spine: [0, 0.08, -0.01],
  chest: [0, 0.3, -0.03],
  neck: [0, 0.52, -0.02],
  head: [0, 0.6, 0],
  headTop: [0, 0.94, 0],
  // x < 0 is the model's right side: the arm with the briefcase and the forward leg.
  shoulderR: [-0.205, 0.45, -0.04], elbowR: [-0.265, 0.15, -0.07], wristR: [-0.29, -0.1, -0.09], handR: [-0.29, -0.23, -0.09],
  shoulderL: [0.205, 0.45, -0.04], elbowL: [0.29, 0.15, -0.03], wristL: [0.3, -0.07, 0.12], handL: [0.27, -0.21, 0.19],
  hipR: [-0.088, -0.13, 0], kneeR: [-0.09, -0.5, 0.1], ankleR: [-0.085, -0.82, 0.16], toeR: [-0.09, -0.88, 0.4],
  hipL: [0.09, -0.13, 0], kneeL: [0.095, -0.5, -0.14], ankleL: [0.075, -0.83, -0.32], toeL: [0.07, -0.9, -0.08],
};
// name: [parent, joint, end joint, capsule radius]
const BONES = {
  pelvis: [null, 'pelvis', 'spine', 0.17],
  spine: ['pelvis', 'spine', 'chest', 0.18],
  chest: ['spine', 'chest', 'neck', 0.19],
  neck: ['chest', 'neck', 'head', 0.075],
  head: ['neck', 'head', 'headTop', 0.16],
  upperArmR: ['chest', 'shoulderR', 'elbowR', 0.065], foreArmR: ['upperArmR', 'elbowR', 'wristR', 0.05], handR: ['foreArmR', 'wristR', 'handR', 0.042],
  upperArmL: ['chest', 'shoulderL', 'elbowL', 0.065], foreArmL: ['upperArmL', 'elbowL', 'wristL', 0.05], handL: ['foreArmL', 'wristL', 'handL', 0.042],
  thighR: ['pelvis', 'hipR', 'kneeR', 0.09], shinR: ['thighR', 'kneeR', 'ankleR', 0.07], footR: ['shinR', 'ankleR', 'toeR', 0.065],
  thighL: ['pelvis', 'hipL', 'kneeL', 0.09], shinL: ['thighL', 'kneeL', 'ankleL', 0.07], footL: ['shinL', 'ankleL', 'toeL', 0.065],
};
const NAMES = Object.keys(BONES);
const V = (k) => new Vector3(...J[k]);
/** The briefcase hangs below the right hand: it is hidden whenever he is at work. */
const inCase = (x, y, z) => x < -0.205 && y < -0.235 && y > -0.62 && z > -0.33 && z < 0.16;

/** Skin weights for a position attribute: closest capsules, softly blended at the joints. */
function weigh(pos) {
  const segs = NAMES.map((n) => { const [, a, b, r] = BONES[n]; return { a: V(a), b: V(b), r, arm: /Arm|hand/.test(n) }; });
  const n = pos.count;
  const idx = new Uint16Array(n * 4), wts = new Float32Array(n * 4), mask = new Float32Array(n);
  const p = new Vector3(), ab = new Vector3(), ap = new Vector3();
  const nd = new Float32Array(segs.length);
  const links = NAMES.map((n, i) => NAMES.map((m, j) => j).filter((j) => j !== i && (BONES[NAMES[j]][0] === n || BONES[n][0] === NAMES[j])));
  const handR = NAMES.indexOf('handR'), chest = NAMES.indexOf('chest');
  for (let i = 0; i < n; i++) {
    p.fromBufferAttribute(pos, i);
    if (inCase(p.x, p.y, p.z)) { idx[i * 4] = handR; wts[i * 4] = 1; mask[i] = 1; continue; }
    // Below the armpits the arms hang beside the jacket: keep each to its own side of the gap.
    // The left fingertips curl in toward the thigh.
    const low = p.y < 0.32 && p.y > -0.62, armSide = Math.abs(p.x) > 0.218 || (p.x > 0.19 && p.z > 0.1 && p.y < 0);
    for (let s = 0; s < segs.length; s++) {
      const { a, b, r, arm } = segs[s];
      if ((low && arm !== armSide) || (p.y > 0.535 && s === chest)) { nd[s] = 99; continue; }
      ab.subVectors(b, a); ap.subVectors(p, a);
      const h = Math.min(1, Math.max(0, ap.dot(ab) / ab.lengthSq()));
      nd[s] = ap.sub(ab.multiplyScalar(h)).length() / r;
    }
    // The nearest bone, softly blended with the bones it joins to (never across a gap).
    let top = 0;
    for (let s = 1; s < segs.length; s++) if (nd[s] < nd[top]) top = s;
    const best = [top, ...links[top]].sort((u, v) => nd[u] - nd[v]).slice(0, 4);
    let sum = 0;
    const w = best.map((s) => { const x = Math.exp(-(((nd[s] - nd[top]) / 0.22) ** 2)); sum += x; return x; });
    best.forEach((s, k) => { idx[i * 4 + k] = s; wts[i * 4 + k] = w[k] / sum; });
  }
  return { idx, wts, mask, links };
}

/** Bones for the model, with weights written into its geometry. */
export function rigGeometry(geometry) {
  const { idx, wts, mask, links } = weigh(geometry.attributes.position);
  geometry.setAttribute('skinIndex', new BufferAttribute(idx, 4));
  geometry.setAttribute('skinWeight', new BufferAttribute(wts, 4));
  // Bones within two joints of each other, e.g. chest and head across the neck.
  const near = links.map((l, i) => links.map((_, j) => i === j || l.includes(j) || l.some((m) => links[m].includes(j))));
  // Briefcase triangles go last, so a draw range can leave them out.
  const index = geometry.index.array, body = [], kase = [];
  for (let t = 0; t < index.length; t += 3) {
    const tri = [index[t], index[t + 1], index[t + 2]];
    // Where the model's surfaces touch (a fingertip on a thigh), a triangle can span two bones
    // that are not joined: it would stretch into a spike, so it is dropped.
    const [a, b, c] = tri.map((v) => idx[v * 4]);
    if (!near[a][b] || !near[a][c] || !near[b][c]) continue;
    (mask[tri[0]] || mask[tri[1]] || mask[tri[2]] ? kase : body).push(...tri);
  }
  geometry.setIndex(new BufferAttribute(new Uint32Array([...body, ...kase]), 1));
  const caseStart = body.length;
  const bones = {};
  for (const n of NAMES) {
    const [parent, joint] = BONES[n];
    const b = new Bone();
    b.name = n;
    const at = V(joint);
    if (parent) { at.sub(V(BONES[parent][1])); bones[parent].add(b); }
    b.position.copy(at);
    bones[n] = b;
  }
  const skeleton = new Skeleton(NAMES.map((n) => bones[n]));
  return { bones, skeleton, root: bones.pelvis, caseStart, lengths: Object.fromEntries(NAMES.map((n) => [n, V(BONES[n][2]).sub(V(BONES[n][1])).length()])) };
}

const _q = new Quaternion(), _p = new Quaternion(), _v = new Vector3(), _w = new Vector3();
/** Local rotation that points `bone` (rest direction from its joint to its end) along `dir`,
 *  given the parent's world rotation, with an optional twist about the new direction. */
export function aimQuat(name, dir, parentWorld, twist = 0, out = new Quaternion()) {
  const [, a, b] = BONES[name];
  _v.copy(V(b)).sub(V(a)).normalize();
  _w.copy(dir).normalize();
  out.setFromUnitVectors(_v, _w);
  if (twist) out.premultiply(_q.setFromAxisAngle(_w, twist));
  return out.premultiply(_p.copy(parentWorld).invert());
}

/** Elbow or knee position for a two-bone chain from `root` reaching for `goal`, bending toward `pole`. */
export function solveTwoBone(root, goal, l1, l2, pole, out = new Vector3()) {
  const d = _v.subVectors(goal, root);
  const len = Math.min(d.length(), (l1 + l2) * 0.999);
  d.normalize();
  const a = (l1 * l1 - l2 * l2 + len * len) / (2 * len);
  const h = Math.sqrt(Math.max(0, l1 * l1 - a * a));
  const side = _w.copy(pole).addScaledVector(d, -pole.dot(d)).normalize();
  return out.copy(root).addScaledVector(d, a).addScaledVector(side, h);
}

export const JOINTS = J;
export const BONE_NAMES = NAMES;

const DOWN = new Vector3(0, -1, 0);
/**
 * Poses the rig each frame. `state`:
 *   sit 0..1, seat (model-space y of the seat under the hips), lean (forward, radians),
 *   head [yaw, pitch], arms { R, L } each null (hang relaxed) or { goal, pole, twist, hand } in model space.
 * Every bone eases toward its target by `k` (1 = jump there).
 */
export function createPoser(rig) {
  const { bones, lengths } = rig;
  const Q = {}, P = {};
  for (const n of NAMES) { Q[n] = new Quaternion(); P[n] = new Vector3(); }
  const want = new Quaternion(), tmp = new Vector3(), dir = new Vector3(), e = new Vector3(), pole = new Vector3();
  const restPelvis = V('pelvis');
  /** Forward kinematics for one bone from its parent's pose. */
  const fk = (n) => {
    const parent = BONES[n][0];
    const b = bones[n];
    if (!parent) { Q[n].copy(b.quaternion); P[n].copy(b.position); return; }
    Q[n].copy(Q[parent]).multiply(b.quaternion);
    P[n].copy(b.position).applyQuaternion(Q[parent]).add(P[parent]);
  };
  const ease = (n, q, k) => { bones[n].quaternion.slerp(q, k); fk(n); };
  const aim = (n, d, k, twist = 0) => ease(n, aimQuat(n, d, Q[BONES[n][0]], twist, want), k);
  const eu = new Euler(0, 0, 0, 'YXZ');
  const rot = (n, x, y, z, k) => { want.setFromEuler(eu.set(x, y, z)); ease(n, want, k); };

  return function update(s, k = 1) {
    const sit = s.sit || 0;
    // Hips: standing height for straight legs, or down onto the seat.
    const standY = J.ankleR[1] + lengths.thighR + lengths.shinR + (restPelvis.y - J.hipR[1]);
    const seatY = (s.seat ?? -0.5) + 0.085 + (restPelvis.y - J.hipR[1]);
    const y = standY + (seatY - standY) * sit;
    bones.pelvis.position.lerp(tmp.set(0, y, s.back || 0), k);
    rot('pelvis', 0, s.turn || 0, 0, k);
    rot('spine', (s.lean || 0) * 0.5, 0, 0, k);
    rot('chest', (s.lean || 0) * 0.5 + (s.breath || 0), 0, 0, k);
    rot('neck', (s.head?.[1] || 0) * 0.4, (s.head?.[0] || 0) * 0.4, 0, k);
    rot('head', (s.head?.[1] || 0) * 0.6, (s.head?.[0] || 0) * 0.6, s.tilt || 0, k);
    // Legs: straight down when standing; thighs forward and shins down on a seat.
    for (const side of ['R', 'L']) {
      const sx = side === 'R' ? -1 : 1;
      dir.set(sx * 0.03, -1, 0).lerp(tmp.set(sx * 0.1, -0.08, 1), sit);
      aim(`thigh${side}`, dir, k);
      dir.set(0, -1, 0).lerp(tmp.set(sx * 0.02, -1, 0.28), sit);
      aim(`shin${side}`, dir, k);
      aim(`foot${side}`, tmp.set(sx * 0.06, -0.22, 1), k);
    }
    // Arms: reach for a goal with a bent elbow, or hang relaxed.
    for (const side of ['R', 'L']) {
      const sx = side === 'R' ? -1 : 1;
      const a = s.arms?.[side];
      const up = `upperArm${side}`, fore = `foreArm${side}`, hand = `hand${side}`;
      if (!a) {
        aim(up, dir.set(sx * 0.14, -1, -0.02), k);
        aim(fore, dir.set(sx * 0.05, -1, 0.2), k, sx * -0.3);
        aim(hand, dir.set(sx * 0.02, -1, 0.16), k);
        continue;
      }
      const shoulder = tmp.copy(V(BONES[up][1])).sub(V('chest')).applyQuaternion(Q.chest).add(P.chest);
      pole.copy(a.pole || DOWN);
      solveTwoBone(shoulder, a.goal, lengths[up], lengths[fore], pole, e);
      aim(up, dir.subVectors(e, shoulder), k);
      aim(fore, dir.subVectors(a.goal, e), k, (a.twist || 0) * 0.5);
      aim(hand, a.hand || dir, k, (a.twist || 0) * 0.5);
    }
  };
}

/** The person from a loaded glTF: its geometry back in model units (undoing quantisation) and its material. */
export function takePerson(gltf) {
  let src = null;
  gltf.scene.traverse((o) => { if (o.isMesh && !src) src = o; });
  src.updateWorldMatrix(true, false);
  const m = src.matrixWorld, nm = new Matrix3().getNormalMatrix(m);
  const geo = new BufferGeometry();
  const pos = src.geometry.attributes.position, nrm = src.geometry.attributes.normal, n = pos.count;
  const p = new Float32Array(n * 3), q = new Float32Array(n * 3), v = new Vector3();
  for (let i = 0; i < n; i++) {
    v.fromBufferAttribute(pos, i).applyMatrix4(m).toArray(p, i * 3);
    v.fromBufferAttribute(nrm, i).applyMatrix3(nm).normalize().toArray(q, i * 3);
  }
  geo.setAttribute('position', new BufferAttribute(p, 3));
  geo.setAttribute('normal', new BufferAttribute(q, 3));
  geo.setAttribute('uv', src.geometry.attributes.uv);
  geo.setIndex(src.geometry.index);
  src.geometry.dispose();
  return { geometry: geo, material: src.material };
}
