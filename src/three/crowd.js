// Jobs 2027: a bright isometric crowd of little workers, each on its own tile. When a job is checked,
// the share of its work machines already do lifts off the board and bursts into sparks (violet for AI,
// coral for robots), leaving empty tiles. Loaded on demand, so three.js stays out of the main bundle.
import {
  WebGLRenderer, Scene, OrthographicCamera, InstancedBufferAttribute, InstancedMesh, ShaderMaterial,
  CapsuleGeometry, SphereGeometry, BoxGeometry, BufferGeometry, BufferAttribute, Points, Object3D, Vector2, Vector3,
  Float32BufferAttribute, DynamicDrawUsage,
} from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

/** "#7C3AED" → [r, g, b] in 0..1, kept in sRGB: the shaders write these straight to the screen. */
const rgb = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255);
const SHIRTS = ['#7C3AED', '#9B6BFF', '#FF7A59', '#3DDC97', '#4FA8FF', '#FFC542', '#FF6FB5', '#2B2340', '#5B4BDB', '#18B7A0'].map(rgb);
const SKINS = ['#F6D3B8', '#EBB58F', '#D39468', '#B0713F', '#8A5330', '#5E3A22'].map(rgb);
const HAIR = ['#2A1B12', '#1B1B22', '#4B2E1B', '#8A4B22', '#E3B867', '#7C3AED', '#D9D4E6'].map(rgb);
const TINT = { ai: rgb('#8B5CF6'), robot: rgb('#FF6A45'), low: rgb('#22C58B') };

/** Deterministic random numbers, so the crowd is the same on every visit. */
function rng(seed) {
  let s = seed >>> 0;
  return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296);
}

/** One little worker, facing +z: body, head, hair and eyes, tagged by part for colouring. */
function worker(detail) {
  const part = (g, id) => {
    const n = g.attributes.position.count;
    g.setAttribute('aPart', new Float32BufferAttribute(new Float32Array(n).fill(id), 1));
    g.deleteAttribute('uv');
    return g;
  };
  const body = new CapsuleGeometry(0.27, 0.36, 4, detail); body.translate(0, 0.5, 0);
  const head = new SphereGeometry(0.25, detail, Math.round(detail * 0.75)); head.translate(0, 1.16, 0);
  const hair = new SphereGeometry(0.265, detail, 6, 0, Math.PI * 2, 0, Math.PI * 0.42); hair.rotateX(-0.35); hair.translate(0, 1.2, -0.02);
  const eyeL = new SphereGeometry(0.036, 6, 4); eyeL.translate(-0.085, 1.19, 0.225);
  const eyeR = new SphereGeometry(0.036, 6, 4); eyeR.translate(0.085, 1.19, 0.225);
  return mergeGeometries([part(body, 0), part(head, 1), part(hair, 2), part(eyeL, 3), part(eyeR, 3)].map((g) => g.toNonIndexed()));
}

const WORKER_VERT = /* glsl */ `
  attribute float aPart;
  attribute vec3 aOffset;
  attribute float aYaw;
  attribute float aScale;
  attribute float aPhase;
  attribute float aGone;
  attribute vec3 aShirt;
  attribute vec3 aSkin;
  attribute vec3 aHair;
  uniform float uTime;
  uniform vec3 uTint;
  varying vec3 vCol;
  varying vec3 vN;
  varying vec3 vLocal;
  varying float vGone;
  varying float vY;
  void main() {
    float g = aGone;
    // Idle life: a slow bob and, now and then, a little hop.
    float hop = pow(max(0.0, sin(uTime * 1.3 + aPhase * 40.0)), 24.0) * 0.32 * (1.0 - g);
    float bob = sin(uTime * 2.0 + aPhase * 6.283) * 0.012;
    // Taken: a quick swell, then it shrinks as it lifts away.
    float swell = 1.0 + sin(min(g / 0.22, 1.0) * 3.14159) * 0.18;
    float shrink = 1.0 - smoothstep(0.3, 1.0, g) * 0.55;
    float lift = smoothstep(0.22, 1.0, g) * 1.4;
    vec3 p = position * aScale * swell * shrink;
    float c = cos(aYaw), s = sin(aYaw);
    p = vec3(c * p.x + s * p.z, p.y, -s * p.x + c * p.z);
    vec3 n = vec3(c * normal.x + s * normal.z, normal.y, -s * normal.x + c * normal.z);
    vec3 world = p + aOffset + vec3(0.0, hop + bob + lift, 0.0);
    vec3 col = aPart < 0.5 ? aShirt : aPart < 1.5 ? aSkin : aPart < 2.5 ? aHair : vec3(0.12, 0.1, 0.16);
    vCol = mix(col, uTint, smoothstep(0.02, 0.2, g) * (aPart < 2.5 ? 1.0 : 0.0));
    vN = n;
    vLocal = position;
    vGone = g;
    vY = position.y;
    gl_Position = projectionMatrix * viewMatrix * vec4(world, 1.0);
  }
`;
const WORKER_FRAG = /* glsl */ `
  uniform vec3 uTint;
  varying vec3 vCol;
  varying vec3 vN;
  varying vec3 vLocal;
  varying float vGone;
  varying float vY;
  float hash(vec3 p) { return fract(sin(dot(p, vec3(12.9898, 78.233, 37.719))) * 43758.5453); }
  void main() {
    // Break into little cubes as the figure goes.
    float cut = smoothstep(0.32, 0.95, vGone);
    float h = hash(floor(vLocal * 9.0));
    if (h < cut) discard;
    vec3 n = normalize(vN);
    float key = max(dot(n, normalize(vec3(-0.45, 1.0, 0.55))), 0.0);
    float fill = max(dot(n, normalize(vec3(0.8, 0.3, 0.2))), 0.0);
    float ao = mix(0.78, 1.0, smoothstep(0.0, 0.5, vY));
    vec3 col = vCol * (0.52 + key * 0.5 + fill * 0.12) * ao;
    col += vec3(1.0) * pow(1.0 - abs(n.y), 6.0) * 0.05;
    // A bright edge where the figure is breaking up, and a glow while it is being taken.
    col = mix(col, uTint * 1.25 + 0.15, step(0.01, cut) * (1.0 - smoothstep(cut, cut + 0.14, h)));
    col += uTint * smoothstep(0.02, 0.18, vGone) * 0.18;
    gl_FragColor = vec4(min(col, vec3(1.0)), 1.0);
  }
`;

const TILE_VERT = /* glsl */ `
  attribute vec3 aOffset;
  attribute float aGone;
  varying vec3 vLocal;
  varying vec3 vN;
  varying float vGone;
  void main() {
    vLocal = position;
    vN = normal;
    vGone = aGone;
    gl_Position = projectionMatrix * viewMatrix * vec4(position + aOffset, 1.0);
  }
`;
const TILE_FRAG = /* glsl */ `
  uniform vec3 uTint;
  varying vec3 vLocal;
  varying vec3 vN;
  varying float vGone;
  void main() {
    vec3 top = vec3(1.0, 1.0, 1.0);
    vec3 side = vec3(0.86, 0.83, 0.96);
    vec3 col = vN.y > 0.5 ? top : (vN.x > 0.5 ? side : side * 0.93);
    if (vN.y > 0.5) {
      float d = length(vLocal.xz);
      // Soft shadow under the worker; once the worker is gone, a tinted empty ring instead.
      float shadow = (1.0 - smoothstep(0.12, 0.42, d)) * 0.16 * (1.0 - vGone);
      col -= shadow;
      float ring = smoothstep(0.34, 0.37, d) * (1.0 - smoothstep(0.4, 0.43, d));
      col = mix(col, mix(col, uTint, 0.16), smoothstep(0.5, 1.0, vGone));
      col = mix(col, uTint, ring * smoothstep(0.5, 1.0, vGone) * 0.75);
    }
    gl_FragColor = vec4(col, 1.0);
  }
`;

const SPARK_VERT = /* glsl */ `
  attribute float aLife;
  attribute float aSize;
  uniform float uPx;
  varying float vLife;
  void main() {
    vLife = aLife;
    gl_PointSize = aSize * uPx * (0.4 + aLife * 0.6);
    gl_Position = projectionMatrix * viewMatrix * vec4(position, 1.0);
  }
`;
const SPARK_FRAG = /* glsl */ `
  uniform vec3 uTint;
  varying float vLife;
  void main() {
    if (vLife <= 0.0) discard;
    vec2 q = abs(gl_PointCoord - 0.5);
    if (max(q.x, q.y) > 0.45) discard;
    gl_FragColor = vec4(mix(uTint, vec3(1.0), 0.25 * vLife), smoothstep(0.0, 0.3, vLife));
  }
`;

/**
 * Mounts the crowd on a canvas (transparent, so the page colour shows through).
 * Returns { count, setShare(share 0-100, tone 'ai' | 'robot' | 'low') → taken, setVisible(bool), dispose() }.
 * still: reduced motion; drawn once per change, no idle movement, no sparks.
 */
export function mountCrowd(canvas, { mobile = false, still = false } = {}) {
  const renderer = new WebGLRenderer({ canvas, alpha: true, antialias: true, powerPreference: mobile ? 'low-power' : 'high-performance' });
  const px = Math.min(window.devicePixelRatio || 1, mobile ? 1.5 : 2);
  renderer.setPixelRatio(px);
  renderer.setClearColor(0x000000, 0);

  const scene = new Scene();
  const camera = new OrthographicCamera(-1, 1, 1, -1, 0.1, 200);
  const rand = rng(2027);
  const cols = mobile ? 12 : 26, rows = mobile ? 18 : 24, gap = 1.75;
  const count = cols * rows;

  const offsets = new Float32Array(count * 3), yaws = new Float32Array(count), scales = new Float32Array(count), phases = new Float32Array(count);
  const shirts = new Float32Array(count * 3), skins = new Float32Array(count * 3), hairs = new Float32Array(count * 3);
  const gone = new Float32Array(count), target = new Float32Array(count), start = new Float32Array(count), rank = new Float32Array(count), burst = new Uint8Array(count);
  const pick = (list) => list[Math.floor(rand() * list.length)];
  for (let r = 0, i = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++, i++) {
      offsets.set([(c - (cols - 1) / 2) * gap, 0.12, (r - (rows - 1) / 2) * gap], i * 3);
      yaws[i] = Math.PI / 4 + (rand() - 0.5) * 0.9;
      scales[i] = 0.9 + rand() * 0.2;
      phases[i] = rand();
      rank[i] = rand();
      shirts.set(pick(SHIRTS), i * 3); skins.set(pick(SKINS), i * 3); hairs.set(pick(HAIR), i * 3);
    }
  }
  const goneAttr = new InstancedBufferAttribute(gone, 1);
  goneAttr.setUsage(DynamicDrawUsage);
  const offsetAttr = new InstancedBufferAttribute(offsets, 3);

  const tint = new Vector3(...TINT.ai);
  const uniforms = { uTime: { value: 0 }, uTint: { value: tint } };

  const wGeo = worker(mobile ? 10 : 14);
  wGeo.setAttribute('aOffset', offsetAttr);
  wGeo.setAttribute('aYaw', new InstancedBufferAttribute(yaws, 1));
  wGeo.setAttribute('aScale', new InstancedBufferAttribute(scales, 1));
  wGeo.setAttribute('aPhase', new InstancedBufferAttribute(phases, 1));
  wGeo.setAttribute('aShirt', new InstancedBufferAttribute(shirts, 3));
  wGeo.setAttribute('aSkin', new InstancedBufferAttribute(skins, 3));
  wGeo.setAttribute('aHair', new InstancedBufferAttribute(hairs, 3));
  wGeo.setAttribute('aGone', goneAttr);
  const wMat = new ShaderMaterial({ vertexShader: WORKER_VERT, fragmentShader: WORKER_FRAG, uniforms });
  const workers = new InstancedMesh(wGeo, wMat, count);

  const tGeo = new BoxGeometry(1.34, 0.24, 1.34);
  tGeo.translate(0, -0.12, 0);
  tGeo.setAttribute('aOffset', offsetAttr);
  tGeo.setAttribute('aGone', goneAttr);
  const tMat = new ShaderMaterial({ vertexShader: TILE_VERT, fragmentShader: TILE_FRAG, uniforms: { uTint: uniforms.uTint } });
  const tiles = new InstancedMesh(tGeo, tMat, count);

  const ident = new Object3D(); ident.updateMatrix();
  for (const m of [workers, tiles]) { for (let k = 0; k < count; k++) m.setMatrixAt(k, ident.matrix); m.frustumCulled = false; scene.add(m); }

  // Sparks: a shared pool of little squares that drift up from a figure as it goes.
  const SPARKS = still ? 0 : mobile ? 500 : 1400;
  const sPos = new Float32Array(SPARKS * 3), sVel = new Float32Array(SPARKS * 3), sLife = new Float32Array(SPARKS), sSize = new Float32Array(SPARKS);
  const sGeo = new BufferGeometry();
  const sPosAttr = new BufferAttribute(sPos, 3).setUsage(DynamicDrawUsage);
  const sLifeAttr = new BufferAttribute(sLife, 1).setUsage(DynamicDrawUsage);
  sGeo.setAttribute('position', sPosAttr);
  sGeo.setAttribute('aLife', sLifeAttr);
  sGeo.setAttribute('aSize', new BufferAttribute(sSize, 1));
  const sMat = new ShaderMaterial({ vertexShader: SPARK_VERT, fragmentShader: SPARK_FRAG, uniforms: { uTint: uniforms.uTint, uPx: { value: px } }, transparent: true, depthWrite: false });
  const sparks = new Points(sGeo, sMat);
  sparks.frustumCulled = false;
  if (SPARKS) scene.add(sparks);
  let nextSpark = 0;
  const emit = (k, n) => {
    for (let j = 0; j < n && SPARKS; j++) {
      const s = nextSpark; nextSpark = (nextSpark + 1) % SPARKS;
      sPos.set([offsets[k * 3] + (rand() - 0.5) * 0.5, 0.5 + rand() * 0.9, offsets[k * 3 + 2] + (rand() - 0.5) * 0.5], s * 3);
      sVel.set([(rand() - 0.5) * 1.1, 1.1 + rand() * 1.8, (rand() - 0.5) * 1.1], s * 3);
      sLife[s] = 1; sSize[s] = 5 + rand() * 7;
    }
    sGeo.attributes.aSize.needsUpdate = true;
  };

  // Camera: isometric, drifting slowly over the board and leaning a little toward the pointer.
  const pointer = new Vector2(), lean = new Vector2();
  const onPointer = (e) => pointer.set((e.clientX / window.innerWidth) * 2 - 1, (e.clientY / window.innerHeight) * 2 - 1);
  if (!mobile && !still) window.addEventListener('pointermove', onPointer, { passive: true });
  const viewH = mobile ? 18 : 19;
  const size = () => {
    const w = canvas.clientWidth || window.innerWidth, h = canvas.clientHeight || window.innerHeight;
    renderer.setSize(w, h, false);
    const a = w / h, vh = a < 1 ? viewH : viewH * Math.max(0.8, 1.15 - a * 0.1);
    Object.assign(camera, { left: (-vh * a) / 2, right: (vh * a) / 2, top: vh / 2, bottom: -vh / 2 });
    camera.updateProjectionMatrix();
  };
  size();
  const ro = new ResizeObserver(size);
  ro.observe(canvas);

  let t = 0, last = performance.now(), raf = 0, running = false, visible = true, idleAt = 1.5, share = 0;
  const look = new Vector3();
  const place = () => {
    const dx = still ? 0 : Math.sin(t * 0.05) * 1.6 + lean.x * 0.5, dz = still ? 0 : Math.cos(t * 0.04) * 1.2 + lean.y * 0.5;
    look.set(dx, 0, dz);
    camera.position.set(dx + 20, 22, dz + 20);
    camera.lookAt(look);
  };

  function frame(now) {
    const dt = Math.min(0.05, (now - last) / 1000);
    last = now; t += dt;
    lean.lerp(pointer, 0.05);
    uniforms.uTime.value = t;
    // Before anyone checks a job, a worker now and then pops away and comes back, so the board feels alive.
    if (share === 0 && t > idleAt) {
      const k = Math.floor(rand() * count);
      if (target[k] === 0) { target[k] = 1; start[k] = t; setTimeout(() => { if (share === 0) { target[k] = 0; start[k] = t; } }, 2600); }
      idleAt = t + 0.5 + rand() * 0.9;
    }
    let changed = false;
    for (let k = 0; k < count; k++) {
      if (gone[k] === target[k] || t < start[k]) continue;
      if (target[k] > gone[k]) {
        gone[k] = Math.min(1, gone[k] + dt * 0.75);
        if (!burst[k] && gone[k] > 0.3) { burst[k] = 1; emit(k, mobile ? 8 : 14); }
      } else { gone[k] = Math.max(0, gone[k] - dt * 2.4); burst[k] = 0; }
      changed = true;
    }
    if (changed) goneAttr.needsUpdate = true;
    if (SPARKS) {
      for (let s = 0; s < SPARKS; s++) {
        if (sLife[s] <= 0) continue;
        sLife[s] -= dt * 0.75;
        sVel[s * 3 + 1] -= dt * 0.6;
        sPos[s * 3] += sVel[s * 3] * dt; sPos[s * 3 + 1] += sVel[s * 3 + 1] * dt; sPos[s * 3 + 2] += sVel[s * 3 + 2] * dt;
      }
      sPosAttr.needsUpdate = true; sLifeAttr.needsUpdate = true;
    }
    place();
    renderer.render(scene, camera);
    if (running) raf = requestAnimationFrame(frame);
  }
  const drawOnce = () => { place(); renderer.render(scene, camera); };
  function play(on) {
    if (still) { if (on) drawOnce(); return; }
    if (on === running) return;
    running = on;
    if (on) { last = performance.now(); raf = requestAnimationFrame(frame); } else cancelAnimationFrame(raf);
  }
  const onVis = () => play(visible && !document.hidden);
  document.addEventListener('visibilitychange', onVis);
  play(true);

  /** The lowest-ranked share of workers goes, in a wave; the rest come back if they had gone. */
  function setShare(value, tone = 'ai') {
    share = Math.max(0, Math.min(100, value || 0)) / 100;
    tint.set(...(TINT[tone] || TINT.ai));
    let n = 0;
    for (let k = 0; k < count; k++) {
      const next = rank[k] < share ? 1 : 0;
      n += next;
      if (next !== target[k] || (!next && gone[k] > 0)) {
        start[k] = t + (next ? 0.15 + (rank[k] / Math.max(share, 0.01)) * 2.2 : rand() * 0.35);
        target[k] = next;
      }
    }
    if (still) { gone.set(target); goneAttr.needsUpdate = true; drawOnce(); }
    return n;
  }

  return {
    count,
    setShare,
    setVisible(v) { visible = v; onVis(); },
    dispose() {
      play(false);
      ro.disconnect();
      window.removeEventListener('pointermove', onPointer);
      document.removeEventListener('visibilitychange', onVis);
      for (const x of [wGeo, wMat, tGeo, tMat, sGeo, sMat]) x.dispose();
      renderer.dispose();
    },
  };
}

export const supportsWebGL = () => {
  try { const c = document.createElement('canvas'); return !!(c.getContext('webgl2') || c.getContext('webgl')); } catch { return false; }
};
