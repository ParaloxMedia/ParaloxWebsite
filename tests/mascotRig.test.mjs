import test from 'node:test';
import assert from 'node:assert/strict';
import { BufferAttribute, BufferGeometry, Quaternion, Vector3 } from 'three';
import { rigGeometry, solveTwoBone, aimQuat, createPoser, BONE_NAMES } from '../src/three/mascotRig.js';

// A made-up point cloud standing in for the model: a few points on each bone, all joined in one strip.
function fakeBody() {
  const pts = [[0, 0.8, 0], [0, 0.4, 0], [0, 0, 0], [-0.3, 0, -0.05], [0.3, 0.1, 0.05], [-0.09, -0.4, 0.05], [0.09, -0.4, -0.1], [-0.3, -0.4, -0.05], [-0.3, -0.5, -0.05]];
  const geo = new BufferGeometry();
  geo.setAttribute('position', new BufferAttribute(new Float32Array(pts.flat()), 3));
  geo.setIndex([0, 1, 2, 2, 5, 6, 1, 2, 4, 7, 8, 3]);
  return geo;
}

test('rig: every vertex gets normalised weights and the briefcase triangles go last', () => {
  const geo = fakeBody();
  const rig = rigGeometry(geo);
  const w = geo.attributes.skinWeight;
  for (let i = 0; i < w.count; i++) assert.ok(Math.abs(w.getX(i) + w.getY(i) + w.getZ(i) + w.getW(i) - 1) < 1e-5);
  assert.equal(rig.skeleton.bones.length, BONE_NAMES.length);
  const idx = geo.index.array;
  assert.ok(rig.caseStart < idx.length, 'the briefcase triangle is kept, after the body');
  assert.deepEqual([...idx.slice(rig.caseStart)], [7, 8, 3]);
});

test('rig: two-bone solve keeps both lengths and bends toward the pole', () => {
  const root = new Vector3(0, 0, 0), goal = new Vector3(0, -0.4, 0.2), pole = new Vector3(0, 0, -1);
  const e = solveTwoBone(root, goal, 0.3, 0.25, pole);
  assert.ok(Math.abs(e.distanceTo(root) - 0.3) < 1e-6);
  assert.ok(Math.abs(e.distanceTo(goal) - 0.25) < 1e-6);
  assert.ok(e.z < goal.z / 2, 'elbow bends back, toward the pole');
});

test('rig: aiming a bone points it along the asked direction', () => {
  const q = aimQuat('thighR', new Vector3(0, 0, 1), new Quaternion());
  const rest = new Vector3(-0.09 + 0.088, -0.5 + 0.13, 0.1).normalize();
  const d = rest.applyQuaternion(q);
  assert.ok(d.z > 0.999);
});

test('rig: seated pose lowers the hips onto the seat', () => {
  const rig = rigGeometry(fakeBody());
  const pose = createPoser(rig);
  pose({ sit: 0 }, 1);
  const standing = rig.bones.pelvis.position.y;
  pose({ sit: 1, seat: -0.5 }, 1);
  assert.ok(rig.bones.pelvis.position.y < standing - 0.2);
});
