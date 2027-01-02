// Jobs 2027 hero: "You", a friendly 3D mascot. When a job is checked, a scanner sweeps over them and a
// glowing seam moves across the body: everything behind it becomes robot. The robot share is the share
// of the job machines already do, so 50% is exactly half human, half robot.
// Loaded on demand, so three.js stays out of the main bundle.
import {
  WebGLRenderer, Scene, PerspectiveCamera, Group, Mesh, ShaderMaterial, Vector2, Color,
  CapsuleGeometry, SphereGeometry, BoxGeometry, CylinderGeometry, TorusGeometry, PlaneGeometry, CircleGeometry,
  BufferGeometry, BufferAttribute, Points, AdditiveBlending, DoubleSide, DynamicDrawUsage,
} from 'three';

const rgb = (hex) => new Color().setRGB(...[1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255));
const TINT = { ai: rgb('#8B5CF6'), robot: rgb('#FF6A45'), low: rgb('#22C58B') };
const LEFT = -0.66, RIGHT = 0.66; // the body's reach in x: the seam travels between these

const VERT = /* glsl */ `
  varying vec3 vW;
  varying vec3 vN;
  varying vec3 vL;
  void main() {
    vec4 w = modelMatrix * vec4(position, 1.0);
    vW = w.xyz;
    vL = position;
    vN = normalize(mat3(modelMatrix) * normal);
    gl_Position = projectionMatrix * viewMatrix * w;
  }
`;
const FRAG = /* glsl */ `
  uniform vec3 uColor;
  uniform float uEye;
  uniform float uOnly;
  uniform float uSplit;
  uniform float uGlitch;
  uniform float uTime;
  uniform float uGlow;
  uniform vec3 uTint;
  uniform vec3 uCam;
  varying vec3 vW;
  varying vec3 vN;
  varying vec3 vL;
  float hash(vec3 p) { return fract(sin(dot(p, vec3(12.9898, 78.233, 37.719))) * 43758.5453); }
  float hash1(float x) { return fract(sin(x * 91.3458) * 47453.5453); }
  void main() {
    // Which side of the seam: robot behind it (smaller x). A glitch flashes robot bands across the body.
    float edge = uSplit + (hash(floor(vW * 40.0)) - 0.5) * 0.02;
    float band = step(0.72, hash1(floor(vW.y * 18.0) + floor(uTime * 24.0))) * uGlitch;
    float robot = max(step(vW.x, edge), band);
    if (uOnly > 0.5 && robot < 0.5) discard;
    if (uOnly < -0.5 && robot > 0.5) discard;
    // The human side breaks into pixels just ahead of the seam.
    float ahead = vW.x - edge;
    if (robot < 0.5 && ahead < 0.09 && uSplit > -0.6 && hash(floor(vW * 55.0)) < (1.0 - ahead / 0.09) * 0.55) discard;

    vec3 n = normalize(vN);
    vec3 v = normalize(uCam - vW);
    vec3 l = normalize(vec3(-0.5, 0.9, 0.7));
    float ndl = dot(n, l);
    float rim = pow(1.0 - max(dot(n, v), 0.0), 3.0);
    vec3 col;
    if (robot > 0.5) {
      // Brushed metal: a sky-to-floor reflection, a sharp highlight and panel lines.
      vec3 r = reflect(-v, n);
      vec3 env = mix(vec3(0.36, 0.34, 0.44), vec3(0.97, 0.96, 1.0), smoothstep(-0.3, 0.6, r.y));
      col = env * mix(vec3(0.78, 0.8, 0.88), uColor, 0.18);
      col += pow(max(dot(reflect(-l, n), v), 0.0), 48.0) * 0.9;
      vec3 q = abs(fract(vL * 7.0) - 0.5);
      float seam = smoothstep(0.47, 0.5, max(q.x, q.y));
      col = mix(col, uTint * 0.9, seam * 0.55);
      col += uTint * rim * 0.55;
      if (uEye > 0.5) col = uTint * (1.6 + 0.4 * sin(uTime * 6.0)) + 0.25;
    } else {
      // Soft toon shading for the human side.
      col = mix(uColor * 0.66, uColor, smoothstep(-0.05, 0.35, ndl));
      col += vec3(1.0, 0.95, 1.0) * rim * 0.18;
      if (uEye > 0.5) { col = vec3(0.1, 0.08, 0.14); col += step(0.93, dot(n, normalize(vec3(-0.3, 0.5, 0.8)))) * 0.9; }
    }
    // The seam itself glows.
    float d = abs(vW.x - edge);
    col += uTint * (1.0 - smoothstep(0.0, 0.035, d)) * 1.6 * step(-0.6, uSplit) * step(uSplit, 0.6);
    col += uTint * uGlow * 0.25 * robot;
    gl_FragColor = vec4(col, 1.0);
  }
`;

const FLOOR_FRAG = /* glsl */ `
  uniform vec3 uTint;
  uniform float uGlow;
  varying vec2 vUv;
  void main() {
    float d = length(vUv - 0.5) * 2.0;
    float shadow = (1.0 - smoothstep(0.0, 0.55, d)) * 0.22;
    float ring = smoothstep(0.78, 0.8, d) * (1.0 - smoothstep(0.82, 0.86, d));
    vec3 col = mix(vec3(0.42, 0.33, 0.7), uTint, uGlow);
    float a = shadow + ring * (0.35 + uGlow * 0.5) + (1.0 - smoothstep(0.0, 0.9, d)) * uGlow * 0.18;
    gl_FragColor = vec4(col * (shadow > 0.0 ? 0.6 : 1.0), a);
  }
`;
const UV_VERT = /* glsl */ `
  varying vec2 vUv;
  void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }
`;
const SCAN_FRAG = /* glsl */ `
  uniform vec3 uTint;
  uniform float uAlpha;
  void main() { gl_FragColor = vec4(uTint * 1.4 + 0.2, uAlpha); }
`;
const SPARK_VERT = /* glsl */ `
  attribute float aLife;
  uniform float uPx;
  varying float vLife;
  void main() {
    vLife = aLife;
    vec4 mv = modelViewMatrix * vec4(position, 1.0);
    gl_PointSize = (3.0 + aLife * 6.0) * uPx * (3.0 / -mv.z);
    gl_Position = projectionMatrix * mv;
  }
`;
const SPARK_FRAG = /* glsl */ `
  uniform vec3 uTint;
  varying float vLife;
  void main() {
    if (vLife <= 0.0) discard;
    vec2 q = abs(gl_PointCoord - 0.5);
    if (max(q.x, q.y) > 0.42) discard;
    gl_FragColor = vec4(uTint * 1.3 + 0.3, vLife);
  }
`;

const easeOutBack = (p) => 1 + 2.4 * (p - 1) ** 3 + 1.4 * (p - 1) ** 2;
const easeInOut = (p) => (p < 0.5 ? 4 * p * p * p : 1 - (-2 * p + 2) ** 3 / 2);

/**
 * Mounts the mascot on a transparent canvas.
 * Returns { setShare(share 0-100, tone) → the duration of the change in ms, setVisible(bool), dispose() }.
 * still: reduced motion; no idle movement, the change happens at once.
 */
export function mountMascot(canvas, { mobile = false, still = false } = {}) {
  const renderer = new WebGLRenderer({ canvas, alpha: true, antialias: true, powerPreference: mobile ? 'low-power' : 'high-performance' });
  const px = Math.min(window.devicePixelRatio || 1, mobile ? 1.75 : 2);
  renderer.setPixelRatio(px);
  renderer.setClearColor(0x000000, 0);
  const scene = new Scene();
  const camera = new PerspectiveCamera(28, 1, 0.1, 50);

  const shared = {
    uSplit: { value: LEFT - 0.2 }, uGlitch: { value: 0 }, uTime: { value: 0 }, uGlow: { value: 0 },
    uTint: { value: TINT.ai.clone() }, uCam: { value: camera.position },
  };
  const mats = [];
  const mat = (hex, { eye = false, only = 0 } = {}) => {
    const m = new ShaderMaterial({ vertexShader: VERT, fragmentShader: FRAG, uniforms: { ...shared, uColor: { value: rgb(hex) }, uEye: { value: eye ? 1 : 0 }, uOnly: { value: only } } });
    mats.push(m);
    return m;
  };
  const geos = [];
  const mesh = (geo, material, [x, y, z] = [0, 0, 0], parent) => {
    geos.push(geo);
    const m = new Mesh(geo, material);
    m.position.set(x, y, z);
    (parent || root).add(m);
    return m;
  };

  const SKIN = '#F2C4A0', SHIRT = '#7C3AED', PANTS = '#2B2340', SHOE = '#1B1530', HAIR = '#3B2416';
  const root = new Group();
  scene.add(root);
  const detail = mobile ? 20 : 32;

  // Legs and shoes
  for (const s of [-1, 1]) {
    mesh(new CapsuleGeometry(0.13, 0.42, 6, detail), mat(PANTS), [s * 0.16, 0.38, 0]);
    const shoe = mesh(new SphereGeometry(0.15, detail, 12), mat(SHOE), [s * 0.17, 0.08, 0.05]);
    shoe.scale.set(1, 0.55, 1.35);
  }
  // Body: a round shirt, a collar and a name badge
  const body = new Group();
  body.position.y = 1.05;
  root.add(body);
  const torso = mesh(new CapsuleGeometry(0.35, 0.36, 8, detail), mat(SHIRT), [0, 0, 0], body);
  torso.scale.set(1, 1, 0.82);
  mesh(new TorusGeometry(0.15, 0.045, 10, detail), mat('#FFFFFF'), [0, 0.39, 0.02], body).rotation.x = Math.PI / 2;
  mesh(new BoxGeometry(0.17, 0.11, 0.03), mat('#FFFFFF'), [0.16, 0.12, 0.29], body).rotation.y = 0.35;
  mesh(new BoxGeometry(0.17, 0.035, 0.035), mat('#FF6A45'), [0.16, 0.19, 0.29], body).rotation.y = 0.35;
  // Arms from the shoulders, so they can swing and wave
  const arms = [-1, 1].map((s) => {
    const shoulder = new Group();
    shoulder.position.set(s * 0.43, 0.26, 0);
    body.add(shoulder);
    mesh(new CapsuleGeometry(0.1, 0.42, 6, detail), mat(SHIRT), [0, -0.27, 0], shoulder);
    mesh(new SphereGeometry(0.115, detail, 12), mat(SKIN), [0, -0.58, 0.01], shoulder);
    shoulder.rotation.z = s * 0.16;
    return shoulder;
  });
  // Head: a big friendly face, hair, and robot parts that only exist on the robot side
  const head = new Group();
  head.position.y = 1.66;
  root.add(head);
  mesh(new CylinderGeometry(0.1, 0.12, 0.14, detail), mat(SKIN), [0, -0.2, 0], head);
  mesh(new SphereGeometry(0.43, detail * 1.5, detail), mat(SKIN), [0, 0.12, 0], head);
  const hair = mesh(new SphereGeometry(0.455, detail * 1.5, 16, 0, Math.PI * 2, 0, Math.PI * 0.46), mat(HAIR), [0, 0.16, -0.03], head);
  hair.rotation.x = -0.32;
  const fringe = mesh(new SphereGeometry(0.2, detail, 12), mat(HAIR), [0.14, 0.44, 0.24], head);
  fringe.scale.set(1.5, 0.5, 0.8);
  const eyes = [-1, 1].map((s) => mesh(new SphereGeometry(0.062, 20, 14), mat('#1B1530', { eye: true }), [s * 0.155, 0.13, 0.385], head));
  for (const s of [-1, 1]) {
    const brow = mesh(new CapsuleGeometry(0.018, 0.08, 4, 8), mat(HAIR), [s * 0.155, 0.26, 0.39], head);
    brow.rotation.z = Math.PI / 2 + s * 0.12;
    mesh(new CircleGeometry(0.06, 20), mat('#FF9AA8', { only: -1 }), [s * 0.25, 0.0, 0.372], head).rotation.y = s * 0.55;
  }
  const smile = mesh(new TorusGeometry(0.085, 0.017, 8, 24, Math.PI), mat('#7A2E3A'), [0, -0.03, 0.4], head);
  smile.rotation.z = Math.PI;
  mesh(new SphereGeometry(0.075, 16, 12), mat(SKIN), [-0.43, 0.1, 0], head).scale.set(0.6, 1, 1);
  mesh(new SphereGeometry(0.075, 16, 12), mat(SKIN), [0.43, 0.1, 0], head).scale.set(0.6, 1, 1);
  // Robot-only: an antenna with a glowing tip and an ear disc
  mesh(new CylinderGeometry(0.018, 0.018, 0.3, 8), mat('#C9CCD8', { only: 1 }), [-0.2, 0.62, 0], head).rotation.z = 0.25;
  mesh(new SphereGeometry(0.055, 16, 12), mat('#C9CCD8', { eye: true, only: 1 }), [-0.24, 0.79, 0], head);
  mesh(new CylinderGeometry(0.13, 0.13, 0.07, detail), mat('#C9CCD8', { only: 1 }), [-0.45, 0.1, 0], head).rotation.z = Math.PI / 2;
  mesh(new TorusGeometry(0.09, 0.016, 8, detail), mat('#C9CCD8', { eye: true, only: 1 }), [-0.49, 0.1, 0], head).rotation.y = Math.PI / 2;

  // Floor: a soft shadow and a ring that lights up in the tint
  const floorU = { uTint: shared.uTint, uGlow: shared.uGlow };
  const floor = new Mesh(new PlaneGeometry(1.9, 1.9), new ShaderMaterial({ vertexShader: UV_VERT, fragmentShader: FLOOR_FRAG, uniforms: floorU, transparent: true, depthWrite: false }));
  floor.rotation.x = -Math.PI / 2;
  floor.position.y = 0.002;
  scene.add(floor);
  // Scanner ring
  const scanU = { uTint: shared.uTint, uAlpha: { value: 0 } };
  const scan = new Mesh(new TorusGeometry(0.78, 0.012, 8, 96), new ShaderMaterial({ vertexShader: UV_VERT, fragmentShader: SCAN_FRAG, uniforms: scanU, transparent: true, depthWrite: false, blending: AdditiveBlending, side: DoubleSide }));
  scan.rotation.x = Math.PI / 2;
  scene.add(scan);
  const scanFill = new Mesh(new CircleGeometry(0.78, 64), new ShaderMaterial({ vertexShader: UV_VERT, fragmentShader: SCAN_FRAG, uniforms: { uTint: shared.uTint, uAlpha: { value: 0 } }, transparent: true, depthWrite: false, blending: AdditiveBlending, side: DoubleSide }));
  scanFill.rotation.x = -Math.PI / 2;
  scene.add(scanFill);

  // Sparks along the seam
  const N = still ? 0 : mobile ? 160 : 320;
  const sPos = new Float32Array(N * 3), sVel = new Float32Array(N * 3), sLife = new Float32Array(N);
  const sGeo = new BufferGeometry();
  sGeo.setAttribute('position', new BufferAttribute(sPos, 3).setUsage(DynamicDrawUsage));
  sGeo.setAttribute('aLife', new BufferAttribute(sLife, 1).setUsage(DynamicDrawUsage));
  const sMat = new ShaderMaterial({ vertexShader: SPARK_VERT, fragmentShader: SPARK_FRAG, uniforms: { uTint: shared.uTint, uPx: { value: px } }, transparent: true, depthWrite: false, blending: AdditiveBlending });
  const sparks = new Points(sGeo, sMat);
  sparks.frustumCulled = false;
  if (N) scene.add(sparks);
  let sNext = 0;
  const spark = () => {
    if (!N) return;
    const s = sNext; sNext = (sNext + 1) % N;
    sPos.set([shared.uSplit.value, 0.15 + Math.random() * 1.95, (Math.random() - 0.2) * 0.5], s * 3);
    sVel.set([0.3 + Math.random() * 0.6, 0.2 + Math.random() * 0.9, (Math.random() - 0.3) * 0.6], s * 3);
    sLife[s] = 1;
  };

  // Camera framing and pointer
  const pointer = new Vector2(), look = new Vector2();
  const onPointer = (e) => pointer.set((e.clientX / window.innerWidth) * 2 - 1, (e.clientY / window.innerHeight) * 2 - 1);
  if (!still) window.addEventListener('pointermove', onPointer, { passive: true });
  const size = () => {
    const w = canvas.clientWidth || 400, h = canvas.clientHeight || 500;
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    const narrow = camera.aspect < 0.8;
    const fit = narrow ? (5.6 / Math.max(camera.aspect, 0.5)) * 0.8 : 5.5;
    const shift = narrow ? 0.22 : 0.32; // leave room on the right for the badge
    camera.position.set(shift, 1.22, fit);
    camera.lookAt(shift, 1.1, 0);
    camera.updateProjectionMatrix();
  };
  size();
  const ro = new ResizeObserver(size);
  ro.observe(canvas);

  // Timeline: { from, to, t0 } for the seam; scan runs before the seam moves.
  let t = 0, last = performance.now(), raf = 0, running = false, visible = true;
  let seam = { from: LEFT - 0.2, to: LEFT - 0.2, t0: 0, scanAt: -10, dur: 1.6 };
  let glitchUntil = 0, nextGlitch = 2.5, blinkAt = 1.5, waveUntil = 2.2, target = 0, happyFrom = -1, token = 0;
  const SCAN = 1.3;

  function frame(now) {
    const dt = Math.min(0.05, (now - last) / 1000);
    last = now; t += dt;
    shared.uTime.value = t;
    look.lerp(pointer, 0.06);

    // Idle: breathe, sway, follow the pointer, blink, and the first hello wave.
    body.scale.set(1, 1 + Math.sin(t * 2.2) * 0.012, 1);
    root.rotation.y = look.x * 0.35 + Math.sin(t * 0.6) * 0.05;
    head.rotation.y = look.x * 0.45;
    head.rotation.x = look.y * 0.22 + Math.sin(t * 1.1) * 0.02;
    head.rotation.z = Math.sin(t * 0.9) * 0.04;
    const blink = t > blinkAt ? Math.min(1, (t - blinkAt) / 0.14) : 0;
    const lid = blink > 0 ? 1 - Math.sin(blink * Math.PI) * 0.9 : 1;
    for (const e of eyes) e.scale.y = lid;
    if (blink >= 1) blinkAt = t + 2.2 + Math.random() * 3;
    arms[0].rotation.z = -0.16 + Math.sin(t * 1.4) * 0.04;
    if (t < waveUntil) {
      const w = Math.min(1, t / 0.4) * Math.min(1, (waveUntil - t) / 0.4);
      arms[1].rotation.z = 0.16 + w * 2.5;
      arms[1].rotation.x = Math.sin(t * 12) * 0.25 * w;
    } else { arms[1].rotation.z = 0.16 + Math.sin(t * 1.4 + 1) * 0.04; arms[1].rotation.x = 0; }
    // A little happy hop when most of the job stays human.
    const hp = happyFrom >= 0 ? (t - happyFrom) / 1.2 : 2;
    root.position.y = hp >= 0 && hp < 1 ? Math.abs(Math.sin(hp * Math.PI * 3)) * 0.08 * (1 - hp) : 0;

    // Before any job: a short glitch now and then, a preview of what is coming.
    if (target === 0 && t > nextGlitch) { glitchUntil = t + 0.32; nextGlitch = t + 3.5 + Math.random() * 3; }
    shared.uGlitch.value = t < glitchUntil ? 1 : 0;

    // Scanner: sweeps from above the head to the feet, then the seam moves.
    const sp = (t - seam.scanAt) / SCAN;
    if (sp >= 0 && sp <= 1) {
      const y = 2.35 - easeInOut(sp) * 2.3;
      scan.position.y = y; scanFill.position.y = y;
      scanU.uAlpha.value = Math.sin(sp * Math.PI);
      scanFill.material.uniforms.uAlpha.value = Math.sin(sp * Math.PI) * 0.12;
    } else { scanU.uAlpha.value = 0; scanFill.material.uniforms.uAlpha.value = 0; }
    const p = Math.min(1, Math.max(0, (t - seam.t0) / seam.dur));
    const moving = t >= seam.t0 && p < 1;
    shared.uSplit.value = seam.from + (seam.to - seam.from) * (seam.to > seam.from ? easeOutBack(p) : easeInOut(p));
    if (moving && seam.to > seam.from) for (let k = 0; k < (mobile ? 2 : 4); k++) spark();
    shared.uGlow.value += ((moving ? 1 : target > 0 ? 0.35 + Math.sin(t * 3) * 0.1 : 0) - shared.uGlow.value) * 0.08;

    if (N) {
      for (let s = 0; s < N; s++) {
        if (sLife[s] <= 0) continue;
        sLife[s] -= dt * 1.2;
        sVel[s * 3 + 1] -= dt * 1.4;
        sPos[s * 3] += sVel[s * 3] * dt; sPos[s * 3 + 1] += sVel[s * 3 + 1] * dt; sPos[s * 3 + 2] += sVel[s * 3 + 2] * dt;
      }
      sGeo.attributes.position.needsUpdate = true; sGeo.attributes.aLife.needsUpdate = true;
    }
    renderer.render(scene, camera);
    if (running) raf = requestAnimationFrame(frame);
  }
  function play(on) {
    if (still) { if (on) renderer.render(scene, camera); return; }
    if (on === running) return;
    running = on;
    if (on) { last = performance.now(); raf = requestAnimationFrame(frame); } else cancelAnimationFrame(raf);
  }
  const onVis = () => play(visible && !document.hidden);
  document.addEventListener('visibilitychange', onVis);
  play(true);

  /** Scan, then move the seam so `share`% of the body is robot. Returns ms until the change lands. */
  function setShare(share, tone = 'ai') {
    target = Math.max(0, Math.min(100, share || 0)) / 100;
    shared.uTint.value.copy(TINT[tone] || TINT.ai);
    const to = target === 0 ? LEFT - 0.2 : LEFT + (RIGHT - LEFT) * target;
    if (still) { shared.uSplit.value = to; renderer.render(scene, camera); return 0; }
    const now = shared.uSplit.value;
    const rewind = now > LEFT ? 0.45 : 0;
    seam = { from: now, to: LEFT - 0.2, t0: t, scanAt: t + rewind, dur: Math.max(rewind, 0.01) };
    if (target === 0) { token++; return rewind * 1000; }
    // After the rewind, the scan, then the seam travels to the new share.
    const mine = ++token, dur = 0.9 + target * 1.3;
    setTimeout(() => {
      if (mine !== token) return;
      seam = { from: LEFT - 0.2, to, t0: t, scanAt: seam.scanAt, dur };
      if (target < 0.3) happyFrom = t + dur;
    }, (rewind + SCAN * 0.85) * 1000);
    return (rewind + SCAN * 0.85 + dur) * 1000;
  }

  return {
    setShare,
    setVisible(v) { visible = v; onVis(); },
    dispose() {
      play(false);
      ro.disconnect();
      window.removeEventListener('pointermove', onPointer);
      document.removeEventListener('visibilitychange', onVis);
      for (const g of geos) g.dispose();
      for (const m of mats) m.dispose();
      for (const x of [floor, scan, scanFill]) { x.geometry.dispose(); x.material.dispose(); }
      sGeo.dispose(); sMat.dispose();
      renderer.dispose();
    },
  };
}

export const supportsWebGL = () => {
  try { const c = document.createElement('canvas'); return !!(c.getContext('webgl2') || c.getContext('webgl')); } catch { return false; }
};
