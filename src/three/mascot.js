// Jobs 2027 hero: "You", a 3D person lit like a studio photo. When a job is checked, a scanner sweeps
// over them and a glowing seam moves across the body: everything behind it becomes polished robot
// metal. The robot share is the share of the job machines already do, so 50% is half human, half robot.
// Loaded on demand, so three.js stays out of the main bundle.
import {
  WebGLRenderer, Scene, PerspectiveCamera, Group, Mesh, ShaderMaterial, MeshPhysicalMaterial, ShadowMaterial,
  Vector2, Color, CapsuleGeometry, SphereGeometry, BoxGeometry, CylinderGeometry, TorusGeometry, PlaneGeometry,
  CircleGeometry, LatheGeometry, BufferGeometry, BufferAttribute, Points, AdditiveBlending, DoubleSide, DynamicDrawUsage,
  DirectionalLight, HemisphereLight, PMREMGenerator, CanvasTexture, SRGBColorSpace, ACESFilmicToneMapping, PCFSoftShadowMap,
} from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';

const TINT = { ai: new Color('#8B5CF6'), robot: new Color('#FF6A45'), low: new Color('#22C58B') };
const LEFT = -0.34, RIGHT = 0.34; // the body's reach in x: the seam travels between these
const HIDDEN = LEFT - 0.2;

/**
 * Makes a physical material turn into robot metal on the far side of the seam (world x < uSplit):
 * metal with panel lines, a glowing edge, glowing eyes, and parts that exist only on one side.
 */
function robotize(material, shared, { eye = false, only = 0 } = {}) {
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, shared, { uEye: { value: eye ? 1 : 0 }, uOnly: { value: only } });
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vWPos;\nvarying vec3 vLPos;')
      .replace('#include <project_vertex>', '#include <project_vertex>\nvWPos = (modelMatrix * vec4(transformed, 1.0)).xyz;\nvLPos = transformed;');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>
        uniform float uSplit; uniform float uGlitch; uniform float uTime; uniform float uGlow; uniform float uEye; uniform float uOnly;
        uniform vec3 uTint;
        varying vec3 vWPos; varying vec3 vLPos;
        float rHash(vec3 p) { return fract(sin(dot(p, vec3(12.9898, 78.233, 37.719))) * 43758.5453); }
        float rHash1(float x) { return fract(sin(x * 91.3458) * 47453.5453); }`)
      .replace('#include <clipping_planes_fragment>', `#include <clipping_planes_fragment>
        float edge = uSplit + (rHash(floor(vWPos * 90.0)) - 0.5) * 0.008;
        float band = step(0.72, rHash1(floor(vWPos.y * 30.0) + floor(uTime * 24.0))) * uGlitch;
        float robot = max(step(vWPos.x, edge), band);
        if (uOnly > 0.5 && robot < 0.5) discard;
        if (uOnly < -0.5 && robot > 0.5) discard;
        float ahead = vWPos.x - edge;
        if (robot < 0.5 && ahead < 0.035 && uSplit > -0.45 && rHash(floor(vWPos * 170.0)) < (1.0 - ahead / 0.035) * 0.6) discard;`)
      .replace('#include <color_fragment>', `#include <color_fragment>
        if (robot > 0.5) {
          vec3 q = abs(fract(vLPos * 12.0) - 0.5);
          float panel = smoothstep(0.482, 0.5, max(max(q.x, q.y), q.z));
          diffuseColor.rgb = mix(vec3(0.74, 0.75, 0.82), vec3(0.22, 0.2, 0.3), panel * 0.8);
        }`)
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = mix(roughnessFactor, 0.38, robot);')
      .replace('#include <metalnessmap_fragment>', '#include <metalnessmap_fragment>\nmetalnessFactor = mix(metalnessFactor, 0.85, robot);')
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
        float sd = abs(vWPos.x - edge);
        totalEmissiveRadiance += uTint * (1.0 - smoothstep(0.0, 0.012, sd)) * 3.0 * step(-0.45, uSplit) * step(uSplit, 0.45);
        totalEmissiveRadiance += uTint * robot * uGlow * 0.06;
        if (uEye > 0.5 && robot > 0.5) totalEmissiveRadiance += uTint * (2.4 + sin(uTime * 6.0) * 0.8);`);
  };
  return material;
}

const UV_VERT = /* glsl */ `
  varying vec2 vUv;
  void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }
`;
const RING_FRAG = /* glsl */ `
  uniform vec3 uTint;
  uniform float uGlow;
  varying vec2 vUv;
  void main() {
    float d = length(vUv - 0.5) * 2.0;
    float ring = smoothstep(0.8, 0.83, d) * (1.0 - smoothstep(0.86, 0.9, d));
    vec3 col = mix(vec3(0.55, 0.45, 0.9), uTint, uGlow);
    float a = ring * (0.4 + uGlow * 0.5) + (1.0 - smoothstep(0.0, 0.9, d)) * uGlow * 0.14;
    gl_FragColor = vec4(col, a);
  }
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
    gl_PointSize = (2.0 + aLife * 4.0) * uPx * (4.0 / -mv.z);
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

/** A head shape: a sphere made taller, narrower, with a tapered jaw and a chin. */
function headGeometry(r, detail) {
  const g = new SphereGeometry(r, detail * 2, Math.round(detail * 1.5));
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    let x = p.getX(i), y = p.getY(i), z = p.getZ(i);
    const ny = y / r;
    if (ny < 0) { const k = 1 - 0.3 * ny * ny; x *= k; z *= 1 - 0.12 * ny * ny; }
    if (ny < -0.55 && z > 0) z += 0.014 * ((-ny - 0.55) / 0.45);
    if (z < 0) z *= 1.08;
    x *= 0.9; y *= 1.18;
    p.setXYZ(i, x, y, z);
  }
  g.computeVertexNormals();
  return g;
}

/** Hair: a cap with soft tufts. */
function hairGeometry(r, detail) {
  const g = new SphereGeometry(r, detail * 2, detail, 0, Math.PI * 2, 0, Math.PI * 0.56);
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
    const a = Math.atan2(z, x);
    const k = 1 + 0.045 * Math.sin(a * 9 + y * 60) * Math.max(0, y / r) + 0.02 * Math.sin(a * 23);
    p.setXYZ(i, x * k * 0.95, y * 1.05, z * k * 1.06);
  }
  g.computeVertexNormals();
  return g;
}

/**
 * Mounts the person on a transparent canvas.
 * Returns { setShare(share 0-100, tone) → ms until the change lands, setVisible(bool), dispose() }.
 * still: reduced motion; no idle movement, the change happens at once.
 */
export function mountMascot(canvas, { mobile = false, still = false } = {}) {
  const renderer = new WebGLRenderer({ canvas, alpha: true, antialias: true, powerPreference: mobile ? 'low-power' : 'high-performance' });
  const px = Math.min(window.devicePixelRatio || 1, mobile ? 1.75 : 2);
  renderer.setPixelRatio(px);
  renderer.setClearColor(0x000000, 0);
  renderer.outputColorSpace = SRGBColorSpace;
  renderer.toneMapping = ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.05;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = PCFSoftShadowMap;

  const scene = new Scene();
  const pmrem = new PMREMGenerator(renderer);
  const env = pmrem.fromScene(new RoomEnvironment(), 0.04);
  scene.environment = env.texture;
  scene.environmentIntensity = 0.75;
  const camera = new PerspectiveCamera(24, 1, 0.1, 50);

  const key = new DirectionalLight('#FFF6EE', 2.4);
  key.position.set(1.1, 4.2, 2.8);
  key.castShadow = true;
  key.shadow.mapSize.set(mobile ? 512 : 1024, mobile ? 512 : 1024);
  Object.assign(key.shadow.camera, { left: -1.2, right: 1.2, top: 2.3, bottom: -0.6, near: 0.5, far: 9 });
  key.shadow.bias = -0.0004;
  key.shadow.radius = 4;
  const rim = new DirectionalLight('#B69CFF', 2.2);
  rim.position.set(-2.5, 2.2, -2.2);
  const rim2 = new DirectionalLight('#FFB199', 0.9);
  rim2.position.set(2.6, 1.4, -1.8);
  scene.add(key, rim, rim2, new HemisphereLight('#FFFFFF', '#D9CCFF', 0.55));

  const shared = {
    uSplit: { value: HIDDEN }, uGlitch: { value: 0 }, uTime: { value: 0 }, uGlow: { value: 0 }, uTint: { value: TINT.ai.clone() },
  };
  const disposables = [];
  const phys = (params, opts) => { const m = robotize(new MeshPhysicalMaterial(params), shared, opts); disposables.push(m); return m; };
  const SKIN = { color: '#B97A57', roughness: 0.52, sheen: 0.35, sheenColor: new Color('#FF9C7A'), sheenRoughness: 0.6 };
  const skin = phys(SKIN);
  const skinOnlyHuman = phys(SKIN, { only: -1 });
  const shirt = phys({ color: '#6D3FE0', roughness: 0.82, sheen: 0.6, sheenColor: new Color('#C9B5FF'), sheenRoughness: 0.5 });
  const shirtLight = phys({ color: '#7E55EA', roughness: 0.8, sheen: 0.6, sheenColor: new Color('#D8C9FF') });
  const pants = phys({ color: '#2A2935', roughness: 0.86, sheen: 0.3, sheenColor: new Color('#55536A') });
  const shoes = phys({ color: '#3A2A22', roughness: 0.32, clearcoat: 0.5, clearcoatRoughness: 0.3 });
  const sole = phys({ color: '#EDEAE4', roughness: 0.6 });
  const belt = phys({ color: '#1D1A22', roughness: 0.38, clearcoat: 0.3 });
  const buckle = phys({ color: '#C9CCD6', roughness: 0.25, metalness: 1 });
  const hair = phys({ color: '#1E1511', roughness: 0.5, sheen: 0.8, sheenColor: new Color('#6B4A3A'), sheenRoughness: 0.35 });
  const lips = phys({ color: '#8E4B40', roughness: 0.42, clearcoat: 0.2 });
  const sclera = phys({ color: '#F3EFE9', roughness: 0.15, clearcoat: 1 }, { eye: true });
  const iris = phys({ color: '#3B2416', roughness: 0.25, clearcoat: 1 }, { eye: true });
  const pupil = phys({ color: '#070508', roughness: 0.2, clearcoat: 1 }, { eye: true });
  const metalOnly = phys({ color: '#C9CCD8', roughness: 0.22, metalness: 1 }, { only: 1 });
  const glowOnly = phys({ color: '#C9CCD8', roughness: 0.2, metalness: 1 }, { eye: true, only: 1 });

  const detail = mobile ? 14 : 24;
  const root = new Group();
  scene.add(root);
  const mesh = (geo, material, [x, y, z] = [0, 0, 0], parent = root) => {
    disposables.push(geo);
    const m = new Mesh(geo, material);
    m.position.set(x, y, z);
    m.castShadow = true;
    parent.add(m);
    return m;
  };
  const group = (parent, [x, y, z] = [0, 0, 0]) => { const g = new Group(); g.position.set(x, y, z); parent.add(g); return g; };
  /** A tapered limb hanging down from its joint. */
  const limb = (parent, rTop, rBottom, len, material) => {
    mesh(new CylinderGeometry(rTop, rBottom, len, detail, 1), material, [0, -len / 2, 0], parent);
    mesh(new SphereGeometry(rTop * 1.02, detail, Math.round(detail * 0.6)), material, [0, 0, 0], parent);
  };

  // Legs: hips, thighs, knees, shins, shoes
  const hips = [];
  for (const s of [-1, 1]) {
    const hip = group(root, [s * 0.085, 0.93, 0]);
    limb(hip, 0.074, 0.058, 0.44, pants);
    const knee = group(hip, [0, -0.44, 0]);
    limb(knee, 0.056, 0.046, 0.42, pants);
    const foot = group(knee, [0, -0.43, 0]);
    const upper = mesh(new SphereGeometry(0.055, detail, 12), shoes, [0, -0.015, 0.035], foot);
    upper.scale.set(0.95, 0.62, 2.0);
    const bottom = mesh(new BoxGeometry(0.1, 0.022, 0.25), sole, [0, -0.048, 0.035], foot);
    bottom.receiveShadow = true;
    hips.push(hip);
  }
  // Pelvis, belt and torso
  const pelvis = mesh(new SphereGeometry(0.15, detail * 2, detail), pants, [0, 0.95, 0]);
  pelvis.scale.set(1.08, 0.55, 0.74);
  const torso = group(root, [0, 0, 0]);
  const beltRing = mesh(new TorusGeometry(0.152, 0.014, 10, detail * 2), belt, [0, 0.995, 0], torso);
  beltRing.rotation.x = Math.PI / 2; beltRing.scale.set(1.04, 0.72, 1);
  mesh(new BoxGeometry(0.04, 0.03, 0.01), buckle, [0, 0.995, 0.112], torso);
  const profile = [[0.146, 0.98], [0.15, 1.05], [0.145, 1.12], [0.156, 1.22], [0.171, 1.32], [0.181, 1.4], [0.176, 1.45], [0.13, 1.49], [0.06, 1.515], [0.001, 1.52]]
    .map(([r, y]) => new Vector2(r, y));
  const chest = mesh(new LatheGeometry(profile, detail * 2), shirt, [0, 0, 0], torso);
  chest.scale.set(1.15, 1, 0.68);
  for (let i = 0; i < 4; i++) mesh(new SphereGeometry(0.0065, 8, 6), shirtLight, [0, 1.42 - i * 0.09, 0.118 - (i === 0 ? 0.004 : 0)], torso);
  for (const s of [-1, 1]) {
    const flap = mesh(new BoxGeometry(0.07, 0.042, 0.008), shirtLight, [s * 0.036, 1.49, 0.066], torso);
    flap.rotation.set(-0.5, s * 0.35, s * -0.55);
  }
  // Robot-only: a glowing core in the chest
  mesh(new CircleGeometry(0.02, 24), glowOnly, [-0.075, 1.34, 0.121], torso).rotation.y = -0.25;

  // Arms: shoulder, sleeve, rolled cuff, forearm, hand with thumb
  const arms = [-1, 1].map((s) => {
    const shoulder = group(torso, [s * 0.198, 1.415, 0]);
    mesh(new SphereGeometry(0.062, detail, 14), shirt, [0, 0, 0], shoulder);
    limb(shoulder, 0.052, 0.046, 0.27, shirt);
    const elbow = group(shoulder, [0, -0.27, 0]);
    const cuff = mesh(new TorusGeometry(0.043, 0.013, 8, detail), shirtLight, [0, -0.02, 0], elbow);
    cuff.rotation.x = Math.PI / 2;
    limb(elbow, 0.041, 0.031, 0.25, skin);
    const wrist = group(elbow, [0, -0.25, 0]);
    const palm = mesh(new SphereGeometry(0.042, detail, 12), skin, [0, -0.045, 0.004], wrist);
    palm.scale.set(0.5, 1.05, 0.92);
    const fingers = mesh(new CapsuleGeometry(0.018, 0.045, 4, 10), skin, [0, -0.1, 0.008], wrist);
    fingers.scale.set(0.9, 1, 1.75);
    fingers.rotation.x = 0.18;
    const thumb = mesh(new CapsuleGeometry(0.009, 0.03, 4, 8), skin, [0, -0.05, 0.036], wrist);
    thumb.rotation.x = 0.5;
    shoulder.rotation.z = s * 0.09;
    elbow.rotation.x = -0.18;
    return { shoulder, elbow, wrist, s };
  });

  // Neck and head
  mesh(new CylinderGeometry(0.043, 0.049, 0.13, detail), skin, [0, 1.55, 0], torso);
  const head = group(root, [0, 1.66, 0]);
  const HC = 0.045;
  mesh(headGeometry(0.118, detail), skin, [0, HC, 0], head);
  const hairCap = mesh(hairGeometry(0.128, detail), hair, [0, HC + 0.012, -0.008], head);
  hairCap.rotation.x = -0.28;
  const fringe = mesh(new SphereGeometry(0.06, detail, 12), hair, [0.018, HC + 0.102, 0.072], head);
  fringe.scale.set(1.75, 0.5, 0.95); fringe.rotation.z = -0.22;
  for (const s of [-1, 1]) {
    const side = mesh(new SphereGeometry(0.05, detail, 10), hair, [s * 0.095, HC + 0.05, -0.02], head);
    side.scale.set(0.45, 0.85, 1.1);
  }
  // Nose, lips, ears, brows
  const bridge = mesh(new CapsuleGeometry(0.0095, 0.03, 4, 10), skin, [0, HC - 0.005, 0.113], head);
  bridge.rotation.x = -0.28;
  const tip = mesh(new SphereGeometry(0.016, 14, 10), skin, [0, HC - 0.029, 0.119], head);
  tip.scale.set(1.05, 0.78, 0.85);
  const upperLip = mesh(new CapsuleGeometry(0.0056, 0.03, 4, 10), lips, [0, HC - 0.055, 0.106], head);
  upperLip.rotation.z = Math.PI / 2;
  const lowerLip = mesh(new CapsuleGeometry(0.0066, 0.025, 4, 10), lips, [0, HC - 0.066, 0.103], head);
  lowerLip.rotation.z = Math.PI / 2;
  for (const s of [-1, 1]) {
    const ear = mesh(new SphereGeometry(0.03, 14, 10), skinOnlyHuman, [s * 0.104, HC + 0.004, -0.004], head);
    ear.scale.set(0.36, 1, 0.62);
    const brow = mesh(new CapsuleGeometry(0.0042, 0.03, 4, 8), hair, [s * 0.042, HC + 0.046, 0.103], head);
    brow.rotation.z = Math.PI / 2 - s * 0.12;
  }
  // Robot-only ear: a metal disc with a glowing ring
  const disc = mesh(new CylinderGeometry(0.036, 0.036, 0.02, detail), metalOnly, [-0.108, HC + 0.004, -0.004], head);
  disc.rotation.z = Math.PI / 2;
  const discGlow = mesh(new TorusGeometry(0.026, 0.004, 8, detail), glowOnly, [-0.119, HC + 0.004, -0.004], head);
  discGlow.rotation.y = Math.PI / 2;
  // Eyes with lids that blink
  const lids = [];
  for (const s of [-1, 1]) {
    const eye = group(head, [s * 0.041, HC + 0.018, 0.097]);
    mesh(new SphereGeometry(0.0155, 20, 14), sclera, [0, 0, 0], eye);
    const ir = mesh(new SphereGeometry(0.0085, 16, 12), iris, [0, 0, 0.0128], eye);
    ir.scale.z = 0.4;
    const pu = mesh(new SphereGeometry(0.0045, 12, 8), pupil, [0, 0, 0.0152], eye);
    pu.scale.z = 0.4;
    const lid = mesh(new SphereGeometry(0.0168, 18, 8, 0, Math.PI * 2, 0, Math.PI * 0.5), skin, [0, 0, 0], eye);
    lids.push(lid);
  }

  // ---- Outfits and props for each kind of work. Each set is hidden until its role is chosen. ----
  // Props stay themselves on the robot side too, so the job still reads at 90%
  const mat = (params) => { const m = new MeshPhysicalMaterial({ roughness: 0.6, ...params }); disposables.push(m); return m; };
  const yellow = mat({ color: '#FFC233', roughness: 0.45, clearcoat: 0.4 });
  const black = mat({ color: '#1C1B22', roughness: 0.5 });
  const white = mat({ color: '#F4F2EE', roughness: 0.75, sheen: 0.4, sheenColor: new Color('#FFFFFF') });
  const steel = mat({ color: '#B9BCC8', roughness: 0.3, metalness: 1 });
  const orange = mat({ color: '#FF6A1F', roughness: 0.7 });
  const reflect = mat({ color: '#E8ECF2', roughness: 0.2, metalness: 0.6 });
  const screenTex = (() => {
    const c = document.createElement('canvas'); c.width = 256; c.height = 160;
    const g = c.getContext('2d');
    g.fillStyle = '#2B2340'; g.fillRect(0, 0, 256, 160);
    g.fillStyle = '#C9B5FF'; g.font = '900 64px monospace'; g.textAlign = 'center'; g.fillText('</>', 128, 102);
    const tx = new CanvasTexture(c); tx.colorSpace = SRGBColorSpace; disposables.push(tx); return tx;
  })();
  const lidMat = mat({ color: '#3A3646', roughness: 0.35, metalness: 0.7 });
  const screenMat = mat({ map: screenTex, emissive: new Color('#FFFFFF'), emissiveMap: screenTex, emissiveIntensity: 0.85, roughness: 0.9, metalness: 0 });
  const sets = {};
  const set = (name, parent = root) => { const g = group(parent); g.visible = false; sets[name] = sets[name] || []; sets[name].push(g); return g; };
  const [L, R] = [arms[0], arms[1]];

  // Laptop (software, IT, data): held in both hands, lid toward us with a glowing </>
  { const g = set('laptop', torso); g.position.set(0, 1.1, 0.34);
    mesh(new BoxGeometry(0.3, 0.014, 0.2), steel, [0, 0, 0], g);
    const lid = mesh(new BoxGeometry(0.3, 0.2, 0.012), lidMat, [0, 0.1, -0.1], g); lid.rotation.x = -0.25;
    mesh(new PlaneGeometry(0.27, 0.17), screenMat, [0, 0, 0.0065], lid); }
  // Steering wheel and taxi cap (drivers)
  { const g = set('wheel', torso); g.position.set(0, 1.13, 0.34);
    const w = mesh(new TorusGeometry(0.13, 0.014, 10, 40), black, [0, 0, 0], g); w.rotation.x = -0.35;
    const hub = mesh(new CylinderGeometry(0.035, 0.035, 0.03, 20), black, [0, 0, 0], g); hub.rotation.x = Math.PI / 2 - 0.35;
    for (const a of [0, 2.1, 4.2]) { const sp = mesh(new BoxGeometry(0.012, 0.12, 0.01), black, [Math.sin(a) * 0.06, Math.cos(a) * 0.06 * 0.94, Math.cos(a) * 0.02], g); sp.rotation.z = -a; } }
  { const g = set('cap', head); g.position.set(0, HC + 0.075, -0.005);
    const crown = mesh(new SphereGeometry(0.13, detail, 10, 0, Math.PI * 2, 0, Math.PI * 0.5), yellow, [0, 0, 0], g); crown.scale.set(0.98, 0.72, 1.06);
    const band = mesh(new CylinderGeometry(0.128, 0.13, 0.02, detail, 1, true), black, [0, 0.008, 0], g); band.scale.z = 1.06;
    const visor = mesh(new CylinderGeometry(0.09, 0.09, 0.008, detail, 1, false, -Math.PI / 2, Math.PI), black, [0, -0.002, 0.12], g); visor.scale.set(1, 1, 0.85); }
  // Stethoscope (health), with scrubs
  { const g = set('stetho', torso);
    const loop = mesh(new TorusGeometry(0.08, 0.009, 8, 30, Math.PI * 1.3), black, [0, 1.49, 0.02], g); loop.rotation.set(Math.PI / 2 + 0.3, 0, Math.PI * 0.85);
    // Two ear tubes meet in a Y, then one tube down to the chest piece
    for (const sx of [-1, 1]) { const arm = mesh(new CylinderGeometry(0.008, 0.008, 0.15, 8), black, [sx * 0.035 + 0.012, 1.405, 0.114], g); arm.rotation.set(-0.15, 0, sx * -0.42 + 0.05); }
    mesh(new SphereGeometry(0.012, 12, 8), steel, [0.018, 1.335, 0.125], g);
    const tube = mesh(new CylinderGeometry(0.008, 0.008, 0.1, 8), black, [0.03, 1.285, 0.128], g); tube.rotation.z = 0.2;
    const bell = mesh(new CylinderGeometry(0.032, 0.032, 0.014, 24), steel, [0.042, 1.225, 0.132], g); bell.rotation.x = Math.PI / 2; }
  // Glasses (teaching, office)
  { const g = set('glasses', head); g.position.set(0, HC + 0.018, 0.113);
    for (const sx of [-1, 1]) mesh(new TorusGeometry(0.02, 0.0025, 8, 24), black, [sx * 0.041, 0, 0], g);
    mesh(new BoxGeometry(0.02, 0.003, 0.003), black, [0, 0.004, 0], g);
    for (const sx of [-1, 1]) { const arm = mesh(new BoxGeometry(0.003, 0.003, 0.11), black, [sx * 0.06, 0.004, -0.055], g); arm.rotation.y = sx * 0.12; } }
  // Book (teaching) and folder (office), carried in the left hand
  { const g = set('book', L.wrist); g.position.set(-0.025, -0.1, 0.02);
    mesh(new BoxGeometry(0.035, 0.2, 0.15), mat({ color: '#3B5BA9', roughness: 0.55 }), [0, 0, 0], g);
    mesh(new BoxGeometry(0.03, 0.19, 0.145), white, [0.004, 0, 0.004], g); }
  { const g = set('folder', L.wrist); g.position.set(-0.02, -0.1, 0.02);
    mesh(new BoxGeometry(0.016, 0.22, 0.17), mat({ color: '#7C3AED', roughness: 0.5 }), [0, 0, 0], g); }
  // Tie (office)
  { const g = set('tie', torso);
    mesh(new BoxGeometry(0.03, 0.025, 0.012), mat({ color: '#5B21B6', roughness: 0.4, sheen: 0.6 }), [0, 1.475, 0.1], g);
    const blade = mesh(new CylinderGeometry(0.02, 0.032, 0.24, 4), mat({ color: '#5B21B6', roughness: 0.4, sheen: 0.6 }), [0, 1.34, 0.118], g); blade.rotation.y = Math.PI / 4; blade.scale.z = 0.3; blade.rotation.x = -0.08; }
  // Beret and tablet (design and art)
  { const g = set('beret', head); g.position.set(-0.02, HC + 0.11, -0.01);
    const b = mesh(new SphereGeometry(0.12, detail, 10), black, [0, 0, 0], g); b.scale.set(1.05, 0.34, 1.05); b.rotation.z = 0.22;
    mesh(new SphereGeometry(0.01, 8, 6), black, [0.0, 0.045, 0], g); }
  { const g = set('tablet', L.wrist); g.position.set(-0.02, -0.11, 0.02);
    mesh(new BoxGeometry(0.012, 0.2, 0.15), black, [0, 0, 0], g);
    mesh(new BoxGeometry(0.002, 0.18, 0.13), mat({ color: '#FF7A59', emissive: new Color('#FF7A59'), emissiveIntensity: 0.4, roughness: 0.2 }), [-0.007, 0, 0], g); }
  // Camera (film, photo, journalism): held up in both hands
  { const g = set('camera', torso); g.position.set(0, 1.16, 0.33);
    mesh(new BoxGeometry(0.15, 0.09, 0.07), black, [0, 0, 0], g);
    const lens = mesh(new CylinderGeometry(0.035, 0.038, 0.08, 24), black, [0.015, -0.005, 0.07], g); lens.rotation.x = Math.PI / 2;
    const glass = mesh(new CircleGeometry(0.03, 24), mat({ color: '#3B2F7A', roughness: 0.05, metalness: 0.5, clearcoat: 1 }), [0.015, -0.005, 0.111], g); glass.rotation.y = 0;
    mesh(new BoxGeometry(0.03, 0.02, 0.03), black, [-0.05, 0.055, 0], g); }
  // Hard hat, hi-vis vest and wrench (construction and trades)
  { const g = set('hardhat', head); g.position.set(0, HC + 0.07, -0.005);
    const dome = mesh(new SphereGeometry(0.135, detail, 12, 0, Math.PI * 2, 0, Math.PI * 0.5), yellow, [0, 0, 0], g); dome.scale.set(1, 0.85, 1.08);
    mesh(new CylinderGeometry(0.165, 0.165, 0.01, detail), yellow, [0, 0, 0.012], g);
    const ridge = mesh(new BoxGeometry(0.022, 0.03, 0.26), yellow, [0, 0.105, 0], g); ridge.scale.y = 0.8; }
  { const g = set('vest', torso);
    const vp = [[0.16, 1.0], [0.163, 1.1], [0.168, 1.22], [0.182, 1.32], [0.19, 1.4], [0.184, 1.45], [0.14, 1.48]].map(([r, y]) => new Vector2(r, y));
    const v = mesh(new LatheGeometry(vp, detail * 2), orange, [0, 0, 0], g); v.scale.set(1.15, 1, 0.7);
    for (const y of [1.12, 1.27]) { const band = mesh(new TorusGeometry(0.168, 0.011, 6, detail * 2), reflect, [0, y, 0], g); band.rotation.x = Math.PI / 2; band.scale.set(1.15, 0.7, 1); } }
  { const g = set('wrench', R.wrist); g.position.set(0, -0.09, 0.03);
    mesh(new BoxGeometry(0.018, 0.2, 0.01), steel, [0, -0.06, 0], g);
    mesh(new TorusGeometry(0.02, 0.008, 6, 14, Math.PI * 1.5), steel, [0, -0.17, 0], g); }
  // Chef's hat, whites and spatula (food)
  { const g = set('toque', head); g.position.set(0, HC + 0.1, -0.01);
    mesh(new CylinderGeometry(0.11, 0.105, 0.08, detail), white, [0, 0, 0], g);
    const puff = mesh(new SphereGeometry(0.13, detail, 12), white, [0, 0.1, 0], g); puff.scale.set(1, 0.72, 1); }
  { const g = set('spatula', R.wrist); g.position.set(0, -0.08, 0.03);
    mesh(new CylinderGeometry(0.008, 0.008, 0.16, 8), black, [0, -0.06, 0], g);
    mesh(new BoxGeometry(0.06, 0.07, 0.006), steel, [0, -0.17, 0], g); }
  // Straw hat (farming)
  { const g = set('straw', head); g.position.set(0, HC + 0.08, -0.005);
    const straw = mat({ color: '#D9B56A', roughness: 0.9 });
    mesh(new CylinderGeometry(0.24, 0.25, 0.01, detail * 2), straw, [0, 0, 0], g);
    const crown = mesh(new CylinderGeometry(0.1, 0.125, 0.09, detail), straw, [0, 0.045, 0], g); crown.scale.z = 1.05;
    mesh(new CylinderGeometry(0.126, 0.127, 0.02, detail, 1, true), mat({ color: '#7C3AED' }), [0, 0.012, 0], g); }

  // Each role: shirt colour, the pieces it shows, and how the arms hold them.
  const ROLES = {
    default: { shirt: '#6D3FE0', show: [], pose: 'relaxed' },
    tech: { shirt: '#2B2340', show: ['laptop'], pose: 'hold' },
    driver: { shirt: '#F2F0EA', show: ['wheel', 'cap'], pose: 'hold' },
    health: { shirt: '#3FA7B8', show: ['stetho'], pose: 'relaxed' },
    teacher: { shirt: '#4C6FAE', show: ['glasses', 'book'], pose: 'relaxed' },
    creative: { shirt: '#FF7A59', show: ['beret', 'tablet'], pose: 'relaxed' },
    media: { shirt: '#1F1D29', show: ['camera'], pose: 'hold' },
    trades: { shirt: '#5C6B7A', show: ['hardhat', 'vest', 'wrench'], pose: 'relaxed' },
    chef: { shirt: '#F4F2EE', show: ['toque', 'spatula'], pose: 'relaxed' },
    office: { shirt: '#BFD4F2', show: ['tie', 'glasses', 'folder'], pose: 'relaxed' },
    farm: { shirt: '#A4462E', show: ['straw'], pose: 'relaxed' },
  };
  const shirtFrom = new Color(), shirtTo = new Color('#6D3FE0');
  let role = 'default', roleAt = -10, armPose = 'relaxed';
  const popIn = [];
  /** Dress for a kind of work. The new pieces pop in with a puff of sparks. */
  function setRole(name) {
    const next = ROLES[name] ? name : 'default';
    if (next === role && roleAt > 0) return;
    for (const list of Object.values(sets)) for (const g of list) g.visible = false;
    popIn.length = 0;
    for (const n of ROLES[next].show) for (const g of sets[n]) { g.visible = true; popIn.push(g); }
    shirtFrom.copy(shirt.color); shirtTo.set(ROLES[next].shirt);
    armPose = ROLES[next].pose;
    role = next; roleAt = t;
    if (still) { shirt.color.copy(shirtTo); for (const g of popIn) g.scale.setScalar(1); return; }
    for (let k = 0; k < (mobile ? 24 : 48); k++) puff();
  }

  // Floor: a soft shadow and a ring that lights up in the tint
  const shadowFloor = new Mesh(new PlaneGeometry(3, 3), new ShadowMaterial({ opacity: 0.2 }));
  shadowFloor.rotation.x = -Math.PI / 2;
  shadowFloor.receiveShadow = true;
  scene.add(shadowFloor);
  const ring = new Mesh(new PlaneGeometry(0.95, 0.95), new ShaderMaterial({ vertexShader: UV_VERT, fragmentShader: RING_FRAG, uniforms: { uTint: shared.uTint, uGlow: shared.uGlow }, transparent: true, depthWrite: false }));
  ring.rotation.x = -Math.PI / 2;
  ring.position.y = 0.003;
  scene.add(ring);
  // Scanner ring
  const scanU = { uTint: shared.uTint, uAlpha: { value: 0 } };
  const scan = new Mesh(new TorusGeometry(0.42, 0.006, 8, 96), new ShaderMaterial({ vertexShader: UV_VERT, fragmentShader: SCAN_FRAG, uniforms: scanU, transparent: true, depthWrite: false, blending: AdditiveBlending, side: DoubleSide }));
  scan.rotation.x = Math.PI / 2;
  scene.add(scan);
  const fillU = { uTint: shared.uTint, uAlpha: { value: 0 } };
  const scanFill = new Mesh(new CircleGeometry(0.42, 64), new ShaderMaterial({ vertexShader: UV_VERT, fragmentShader: SCAN_FRAG, uniforms: fillU, transparent: true, depthWrite: false, blending: AdditiveBlending, side: DoubleSide }));
  scanFill.rotation.x = -Math.PI / 2;
  scene.add(scanFill);
  disposables.push(shadowFloor.geometry, shadowFloor.material, ring.geometry, ring.material, scan.geometry, scan.material, scanFill.geometry, scanFill.material, env, pmrem);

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
  disposables.push(sGeo, sMat);
  let sNext = 0;
  const spark = () => {
    if (!N) return;
    const s = sNext; sNext = (sNext + 1) % N;
    sPos.set([shared.uSplit.value, 0.08 + Math.random() * 1.72, (Math.random() - 0.2) * 0.25], s * 3);
    sVel.set([0.15 + Math.random() * 0.35, 0.1 + Math.random() * 0.5, (Math.random() - 0.3) * 0.3], s * 3);
    sLife[s] = 1;
  };
  const puff = () => {
    if (!N) return;
    const s = sNext; sNext = (sNext + 1) % N;
    const a = Math.random() * Math.PI * 2, y = 0.2 + Math.random() * 1.6;
    sPos.set([Math.cos(a) * 0.22, y, Math.sin(a) * 0.16 + 0.05], s * 3);
    sVel.set([Math.cos(a) * 0.4, 0.3 + Math.random() * 0.4, Math.sin(a) * 0.3], s * 3);
    sLife[s] = 0.8;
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
    const dist = narrow ? 5.5 : 4.95;
    const shift = narrow ? 0.12 : 0.17; // leave room on the right for the tag
    camera.position.set(shift, 1.12, dist);
    camera.lookAt(shift, 0.92, 0);
    camera.updateProjectionMatrix();
  };
  size();
  const ro = new ResizeObserver(size);
  ro.observe(canvas);

  let t = 0, last = performance.now(), raf = 0, running = false, visible = true;
  let seam = { from: HIDDEN, to: HIDDEN, t0: 0, scanAt: -10, dur: 1.6 };
  let glitchUntil = 0, nextGlitch = 2.8, blinkAt = 1.5, waveUntil = 2.4, target = 0, happyFrom = -1, token = 0;
  const SCAN = 1.3;

  function pose() {
    // Breathing, a relaxed sway with weight on one leg, and the head following the pointer.
    const breath = Math.sin(t * 2.1);
    torso.scale.set(1 + breath * 0.004, 1 + breath * 0.006, 1 + breath * 0.008);
    torso.position.y = breath * 0.002;
    root.rotation.y = look.x * 0.28 + Math.sin(t * 0.5) * 0.04;
    root.rotation.z = Math.sin(t * 0.7) * 0.008;
    hips[0].rotation.z = 0.02; hips[1].rotation.z = -0.035;
    head.rotation.y = look.x * 0.42;
    head.rotation.x = look.y * 0.2 + Math.sin(t * 1.1) * 0.015;
    head.rotation.z = Math.sin(t * 0.8) * 0.025;
    const b = t > blinkAt ? Math.min(1, (t - blinkAt) / 0.16) : 0;
    const closed = Math.sin(b * Math.PI);
    for (const l of lids) l.rotation.x = -0.75 + closed * 1.7;
    if (b >= 1) blinkAt = t + 2 + Math.random() * 3.5;
    // Arms: relaxed at the sides, or forward holding a laptop, wheel or camera. Eased between poses.
    const hold = armPose === 'hold';
    const k = still ? 1 : 0.12;
    const w = t < waveUntil && !hold ? Math.min(1, t / 0.45) * Math.min(1, (waveUntil - t) / 0.45) : 0;
    for (const a of arms) {
      const sway = Math.sin(t * 1.3 + (a.s > 0 ? 1 : 0)) * 0.02;
      const zT = hold ? -a.s * 0.16 : a.s * 0.09 + sway;
      const xT = hold ? -0.32 : 0;
      const eT = hold ? -1.25 : -0.18;
      a.shoulder.rotation.z += (zT + (a.s > 0 ? w * 2.55 : 0) - a.shoulder.rotation.z) * (w ? 1 : k);
      a.shoulder.rotation.x += (xT - a.shoulder.rotation.x) * k;
      a.elbow.rotation.x += (eT * (a.s > 0 ? 1 - w : 1) - a.elbow.rotation.x) * (w ? 1 : k);
      a.elbow.rotation.z = a.s > 0 ? w * (0.5 + Math.sin(t * 11) * 0.35) : 0;
    }
    // A new outfit: the shirt colour blends over and the props pop in.
    const rp = Math.min(1, (t - roleAt) / 0.45);
    shirt.color.lerpColors(shirtFrom, shirtTo, still ? 1 : rp);
    for (const g of popIn) g.scale.setScalar(still ? 1 : Math.max(0.001, easeOutBack(rp)));
    const hp = happyFrom >= 0 ? (t - happyFrom) / 1.2 : 2;
    root.position.y = hp >= 0 && hp < 1 ? Math.abs(Math.sin(hp * Math.PI * 3)) * 0.05 * (1 - hp) : 0;
  }

  function frame(now) {
    const dt = Math.min(0.05, (now - last) / 1000);
    last = now; t += dt;
    shared.uTime.value = t;
    look.lerp(pointer, 0.06);
    pose();
    // Before any job: a short glitch now and then, a preview of what is coming.
    if (target === 0 && t > nextGlitch) { glitchUntil = t + 0.3; nextGlitch = t + 3.5 + Math.random() * 3; }
    shared.uGlitch.value = t < glitchUntil ? 1 : 0;
    // Scanner: sweeps from above the head to the feet, then the seam moves.
    const sp = (t - seam.scanAt) / SCAN;
    if (sp >= 0 && sp <= 1) {
      const y = 1.98 - easeInOut(sp) * 1.95;
      scan.position.y = y; scanFill.position.y = y;
      scanU.uAlpha.value = Math.sin(sp * Math.PI);
      fillU.uAlpha.value = Math.sin(sp * Math.PI) * 0.1;
    } else { scanU.uAlpha.value = 0; fillU.uAlpha.value = 0; }
    const p = Math.min(1, Math.max(0, (t - seam.t0) / seam.dur));
    const moving = t >= seam.t0 && p < 1;
    shared.uSplit.value = seam.from + (seam.to - seam.from) * (seam.to > seam.from ? easeOutBack(p) : easeInOut(p));
    if (moving && seam.to > seam.from) for (let k = 0; k < (mobile ? 2 : 4); k++) spark();
    shared.uGlow.value += ((moving ? 1 : target > 0 ? 0.35 + Math.sin(t * 3) * 0.1 : 0) - shared.uGlow.value) * 0.08;
    if (N) {
      for (let s = 0; s < N; s++) {
        if (sLife[s] <= 0) continue;
        sLife[s] -= dt * 1.2;
        sVel[s * 3 + 1] -= dt * 0.9;
        sPos[s * 3] += sVel[s * 3] * dt; sPos[s * 3 + 1] += sVel[s * 3 + 1] * dt; sPos[s * 3 + 2] += sVel[s * 3 + 2] * dt;
      }
      sGeo.attributes.position.needsUpdate = true; sGeo.attributes.aLife.needsUpdate = true;
    }
    renderer.render(scene, camera);
    if (running) raf = requestAnimationFrame(frame);
  }
  function play(on) {
    if (still) { if (on) { pose(); renderer.render(scene, camera); } return; }
    if (on === running) return;
    running = on;
    if (on) { last = performance.now(); raf = requestAnimationFrame(frame); } else cancelAnimationFrame(raf);
  }
  const onVis = () => play(visible && !document.hidden);
  document.addEventListener('visibilitychange', onVis);
  if (still) waveUntil = 0;
  play(true);

  /** Scan, then move the seam so `share`% of the body is robot. Returns ms until the change lands. */
  function setShare(share, tone = 'ai') {
    target = Math.max(0, Math.min(100, share || 0)) / 100;
    shared.uTint.value.copy(TINT[tone] || TINT.ai);
    const to = target === 0 ? HIDDEN : LEFT + (RIGHT - LEFT) * target;
    if (still) { shared.uSplit.value = to; renderer.render(scene, camera); return 0; }
    const now = shared.uSplit.value;
    const rewind = now > LEFT ? 0.45 : 0;
    seam = { from: now, to: HIDDEN, t0: t, scanAt: t + rewind, dur: Math.max(rewind, 0.01) };
    if (target === 0) { token++; return rewind * 1000; }
    // After the rewind, the scan, then the seam travels to the new share.
    const mine = ++token, dur = 0.9 + target * 1.3;
    setTimeout(() => {
      if (mine !== token) return;
      seam = { from: HIDDEN, to, t0: t, scanAt: seam.scanAt, dur };
      if (target < 0.3) happyFrom = t + dur;
    }, (rewind + SCAN * 0.85) * 1000);
    return (rewind + SCAN * 0.85 + dur) * 1000;
  }

  return {
    setShare,
    setRole,
    setVisible(v) { visible = v; onVis(); },
    dispose() {
      play(false);
      ro.disconnect();
      window.removeEventListener('pointermove', onPointer);
      document.removeEventListener('visibilitychange', onVis);
      for (const d of disposables) d.dispose();
      renderer.dispose();
    },
  };
}

export const supportsWebGL = () => {
  try { const c = document.createElement('canvas'); return !!(c.getContext('webgl2') || c.getContext('webgl')); } catch { return false; }
};
