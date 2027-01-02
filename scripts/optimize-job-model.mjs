// Makes the web copy of the Jobs 2027 person: public/models/job.glb (the 15 MB master, not committed)
// -> public/models/job-web.glb. No dependencies: vertices are quantised (KHR_mesh_quantization, read
// natively by three's GLTFLoader) and the 2048px textures are re-encoded at 1024px JPEG with macOS sips.
// Usage: node scripts/optimize-job-model.mjs [in.glb] [out.glb]
import { readFileSync, writeFileSync, mkdtempSync, rmSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const [src = 'public/models/job.glb', out = 'public/models/job-web.glb'] = process.argv.slice(2);
const glb = readFileSync(src);
const jsonLen = glb.readUInt32LE(12);
const gltf = JSON.parse(glb.subarray(20, 20 + jsonLen).toString());
const bin = glb.subarray(20 + jsonLen + 8);
const view = (i) => { const v = gltf.bufferViews[i]; return bin.subarray(v.byteOffset || 0, (v.byteOffset || 0) + v.byteLength); };
const floats = (acc) => { const b = view(acc.bufferView); return new Float32Array(b.buffer.slice(b.byteOffset + (acc.byteOffset || 0), b.byteOffset + (acc.byteOffset || 0) + acc.count * { VEC2: 2, VEC3: 3 }[acc.type] * 4)); };

const prim = gltf.meshes[0].primitives[0];
const posAcc = gltf.accessors[prim.attributes.POSITION];
const pos = floats(posAcc), nrm = floats(gltf.accessors[prim.attributes.NORMAL]), uv = floats(gltf.accessors[prim.attributes.TEXCOORD_0]);
const idxAcc = gltf.accessors[prim.indices];
const n = posAcc.count;

// Positions: int16 normalised in the box [min, max], undone by the node's scale and translation.
const min = posAcc.min, max = posAcc.max;
const half = [0, 1, 2].map((k) => (max[k] - min[k]) / 2), mid = [0, 1, 2].map((k) => (max[k] + min[k]) / 2);
const qPos = new Int16Array(n * 4);
for (let i = 0; i < n; i++) for (let k = 0; k < 3; k++) qPos[i * 4 + k] = Math.round(((pos[i * 3 + k] - mid[k]) / half[k]) * 32767);
// Normals are pre-scaled so the node's non-uniform scale turns them back into the originals.
const qNrm = new Int8Array(n * 4);
for (let i = 0; i < n; i++) {
  const v = [0, 1, 2].map((k) => nrm[i * 3 + k] * half[k]);
  const len = Math.hypot(...v) || 1;
  for (let k = 0; k < 3; k++) qNrm[i * 4 + k] = Math.round((v[k] / len) * 127);
}
let uvMin = Infinity, uvMax = -Infinity;
for (const x of uv) { uvMin = Math.min(uvMin, x); uvMax = Math.max(uvMax, x); }
if (uvMin < 0 || uvMax > 1) throw new Error(`UVs outside 0..1 (${uvMin}..${uvMax}): cannot store them as unsigned shorts`);
const qUv = new Uint16Array(n * 2);
for (let i = 0; i < n * 2; i++) qUv[i] = Math.round(uv[i] * 65535);

// Textures at 1024px JPEG.
const tmp = mkdtempSync(join(tmpdir(), 'jobglb-'));
const images = gltf.images.map((img, i) => {
  const ext = img.mimeType === 'image/png' ? 'png' : 'jpg';
  const from = join(tmp, `${i}.${ext}`), to = join(tmp, `${i}-web.jpg`);
  writeFileSync(from, view(img.bufferView));
  execFileSync('sips', ['-Z', '1024', '-s', 'format', 'jpeg', '-s', 'formatOptions', img.name === 'normal' ? '90' : '84', from, '--out', to], { stdio: 'ignore' });
  return readFileSync(to);
});
rmSync(tmp, { recursive: true, force: true });

// Pack the new binary chunk.
const parts = [], views = [];
const add = (buf, target, stride) => {
  const offset = parts.reduce((s, p) => s + p.length, 0);
  const b = Buffer.from(buf.buffer, buf.byteOffset, buf.byteLength);
  parts.push(b);
  const pad = (4 - (b.length % 4)) % 4;
  if (pad) parts.push(Buffer.alloc(pad));
  views.push({ buffer: 0, byteOffset: offset, byteLength: b.length, ...(target && { target }), ...(stride && { byteStride: stride }) });
  return views.length - 1;
};
const vPos = add(qPos, 34962, 8), vNrm = add(qNrm, 34962, 4), vUv = add(qUv, 34962, 4), vIdx = add(view(idxAcc.bufferView), 34963);
const vImg = images.map((b) => add(b));
const out_ = {
  asset: { version: '2.0', generator: 'Paralox optimize-job-model' },
  extensionsUsed: ['KHR_mesh_quantization'], extensionsRequired: ['KHR_mesh_quantization'],
  scene: 0, scenes: [{ nodes: [0] }],
  nodes: [{ mesh: 0, name: 'Person', translation: mid, scale: half }],
  meshes: [{ primitives: [{ attributes: { POSITION: 0, NORMAL: 1, TEXCOORD_0: 2 }, indices: 3, material: 0 }] }],
  accessors: [
    { bufferView: vPos, componentType: 5122, normalized: true, count: n, type: 'VEC3', min: [-32767, -32767, -32767], max: [32767, 32767, 32767] },
    { bufferView: vNrm, componentType: 5120, normalized: true, count: n, type: 'VEC3' },
    { bufferView: vUv, componentType: 5123, normalized: true, count: n, type: 'VEC2' },
    { bufferView: vIdx, componentType: idxAcc.componentType, count: idxAcc.count, type: 'SCALAR' },
  ],
  materials: gltf.materials,
  textures: gltf.textures,
  samplers: gltf.samplers,
  images: gltf.images.map((img, i) => ({ name: img.name, mimeType: 'image/jpeg', bufferView: vImg[i] })),
  bufferViews: views,
  buffers: [{ byteLength: parts.reduce((s, p) => s + p.length, 0) }],
};
const json = Buffer.from(JSON.stringify(out_));
const jsonPad = Buffer.alloc((4 - (json.length % 4)) % 4, 0x20);
const binChunk = Buffer.concat(parts);
const total = 12 + 8 + json.length + jsonPad.length + 8 + binChunk.length;
const header = Buffer.alloc(12); header.writeUInt32LE(0x46546c67, 0); header.writeUInt32LE(2, 4); header.writeUInt32LE(total, 8);
const jh = Buffer.alloc(8); jh.writeUInt32LE(json.length + jsonPad.length, 0); jh.writeUInt32LE(0x4e4f534a, 4);
const bh = Buffer.alloc(8); bh.writeUInt32LE(binChunk.length, 0); bh.writeUInt32LE(0x004e4942, 4);
writeFileSync(out, Buffer.concat([header, jh, json, jsonPad, bh, binChunk]));
console.log(`${src} (${(glb.length / 1e6).toFixed(1)} MB) -> ${out} (${(total / 1e6).toFixed(1)} MB)`);
