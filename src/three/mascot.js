// Jobs 2027 hero: "You", a 3D person lit like a studio photo, at work. When a job is checked they go to
// that work (a coder sits at a desk writing code, a driver sits in a taxi, a chef stands at the stove),
// a scanner sweeps over them and a glowing seam moves across the body: everything behind it becomes an
// AI machine of white ceramic and graphite with live circuits. The machine share is the share of the
// job machines already do, so 50% is half human, half machine.
// Loaded on demand, so three.js stays out of the main bundle.
import {
  WebGLRenderer, Scene, PerspectiveCamera, Group, Mesh, ShaderMaterial, MeshPhysicalMaterial, ShadowMaterial,
  Vector2, Vector3, Color, CapsuleGeometry, SphereGeometry, BoxGeometry, CylinderGeometry, TorusGeometry, PlaneGeometry,
  CircleGeometry, LatheGeometry, ConeGeometry, BufferGeometry, BufferAttribute, Points, AdditiveBlending, DoubleSide,
  DynamicDrawUsage, DirectionalLight, HemisphereLight, PMREMGenerator, CanvasTexture, SRGBColorSpace, RepeatWrapping, ClampToEdgeWrapping,
  ACESFilmicToneMapping, PCFSoftShadowMap,
} from 'three';
import { createMascotStudio } from './mascotStudio.js';
import { headGeometry, hairLockGeometry, limbGeometry, garmentPanelGeometry } from './mascotGeometry.js';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';

const TINT = { ai: new Color('#8B5CF6'), robot: new Color('#FF6A45'), low: new Color('#22C58B') };
const LEFT = -0.34, RIGHT = 0.34; // the body's reach in x: the seam travels between these
const HIDDEN = LEFT - 0.2;
const SIT = 0.4; // how far the body drops to sit

/**
 * Makes a physical material turn into an AI machine on the far side of the seam (world x < uSplit).
 * Skin becomes satin white ceramic, cloth becomes brushed graphite; both carry panel grooves, fine
 * hex plating and circuit traces with data pulses running through them. A digital wireframe runs
 * just ahead of the seam. Some parts exist only on one side (uOnly), eyes glow (uEye).
 */
function robotize(material, shared, { eye = false, only = 0, shell = 0, skin = 0 } = {}) {
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, shared, {
      uEye: { value: eye ? 1 : 0 }, uOnly: { value: only }, uShell: { value: shell }, uSkin: { value: skin },
    });
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vWPos;\nvarying vec3 vLPos;\nvarying vec3 vLNrm;')
      .replace('#include <project_vertex>', '#include <project_vertex>\nvWPos = (modelMatrix * vec4(transformed, 1.0)).xyz;\nvLPos = transformed;\nvLNrm = objectNormal;');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>
        uniform float uSplit; uniform float uGlitch; uniform float uTime; uniform float uGlow;
        uniform float uEye; uniform float uOnly; uniform float uShell; uniform float uSkin;
        uniform vec3 uTint;
        varying vec3 vWPos; varying vec3 vLPos; varying vec3 vLNrm;
        float rHash(vec3 p) { return fract(sin(dot(p, vec3(12.9898, 78.233, 37.719))) * 43758.5453); }
        float rHash1(float x) { return fract(sin(x * 91.3458) * 47453.5453); }
        float rSoftNoise(vec3 p) {
          vec3 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
          return mix(mix(mix(rHash(i), rHash(i + vec3(1,0,0)), f.x),
                         mix(rHash(i + vec3(0,1,0)), rHash(i + vec3(1,1,0)), f.x), f.y),
                     mix(mix(rHash(i + vec3(0,0,1)), rHash(i + vec3(1,0,1)), f.x),
                         mix(rHash(i + vec3(0,1,1)), rHash(i + vec3(1,1,1)), f.x), f.y), f.z);
        }
        float rTrace(vec2 uv) {
          vec2 c = floor(uv), f = fract(uv);
          float h = rHash(vec3(c, 7.0));
          float l = h < 0.42 ? abs(f.y - 0.5) : h < 0.84 ? abs(f.x - 0.5) : min(abs(f.x - 0.5), abs(f.y - 0.5));
          float line = (1.0 - smoothstep(0.03, 0.07, l)) * step(0.5, rHash(vec3(c, 3.0)));
          float node = (1.0 - smoothstep(0.1, 0.16, length(f - 0.5))) * step(0.9, h);
          return max(line, node);
        }
        vec3 rTri(vec3 n) { vec3 w = pow(abs(n), vec3(4.0)); return w / (w.x + w.y + w.z + 1e-4); }
        float rCircuit(vec3 p, vec3 w, float s) { return rTrace(p.zy * s) * w.x + rTrace(p.xz * s) * w.y + rTrace(p.xy * s) * w.z; }
        float rHex(vec2 p) {
          p *= vec2(1.0, 1.1547); p.x += mod(floor(p.y), 2.0) * 0.5;
          vec2 f = abs(fract(p) - 0.5);
          return smoothstep(0.42, 0.5, max(f.x * 1.5 + f.y * 0.5, f.y));
        }
        float rHexT(vec3 p, vec3 w, float s) { return rHex(p.zy * s) * w.x + rHex(p.xz * s) * w.y + rHex(p.xy * s) * w.z; }`)
      .replace('#include <clipping_planes_fragment>', `#include <clipping_planes_fragment>
        float edge = uSplit + (rHash(floor(vWPos * 90.0)) - 0.5) * 0.008;
        float band = step(0.72, rHash1(floor(vWPos.y * 30.0) + floor(uTime * 24.0))) * uGlitch;
        float robot = max(step(vWPos.x, edge), band);
        if (uOnly > 0.5 && robot < 0.5) discard;
        if (uOnly < -0.5 && robot > 0.5) discard;
        float ahead = vWPos.x - edge;
        if (robot < 0.5 && ahead < 0.035 && uSplit > -0.45 && rHash(floor(vWPos * 170.0)) < (1.0 - ahead / 0.035) * 0.6) discard;
        float rTr = 0.0, rGr = 0.0, rBr = 0.0;`)
      .replace('#include <color_fragment>', `#include <color_fragment>
        // Broad, restrained variation retains the character's warm brown skin tone.
        float skinVariation = rSoftNoise(vLPos * 65.0) - 0.5;
        diffuseColor.rgb *= 1.0 + skinVariation * 0.12 * uSkin * (1.0 - robot);
        if (robot > 0.5) {
          vec3 w = rTri(vLNrm);
          vec3 q = abs(fract(vLPos * 7.0) - 0.5);
          rGr = smoothstep(0.474, 0.5, max(max(q.x, q.y), q.z));
          rTr = rCircuit(vLPos, w, 26.0);
          float hex = rHexT(vLPos, w, 90.0);
          // Brushed streaks on graphite, a fine speckle on ceramic
          rBr = rHash(vec3(floor(vLPos.x * 900.0), floor(vLPos.z * 900.0), floor(vLPos.y * 30.0)));
          float speck = rHash(floor(vLPos * 700.0));
          vec3 graphite = vec3(0.075, 0.075, 0.1) * (0.82 + rBr * 0.36);
          vec3 ceramic = vec3(0.74, 0.76, 0.8) * (0.98 + speck * 0.025);
          vec3 base = mix(graphite, ceramic, uShell);
          base = mix(base, base * mix(1.6, 0.9, uShell), hex * 0.35);
          diffuseColor.rgb = mix(base, vec3(0.02, 0.02, 0.035), rGr * 0.85);
          diffuseColor.rgb = mix(diffuseColor.rgb, uTint * 0.5, rTr * (1.0 - uShell) * 0.7);
        }`)
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = mix(roughnessFactor, mix(0.26 + rBr * 0.18, 0.2, uShell) + rGr * 0.3, robot);')
      .replace('#include <metalnessmap_fragment>', '#include <metalnessmap_fragment>\nmetalnessFactor = mix(metalnessFactor, mix(0.8, 0.0, uShell), robot);')
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
        // Machine panels replace the fabric/skin relief when the seam passes.
        // Screen-space derivatives give the panel seams real grazing-light detail.
        float panelHeight = -rGr * 0.00035;
        vec3 surfDx = dFdx(-vViewPosition), surfDy = dFdy(-vViewPosition);
        vec3 gradX = cross(surfDy, nonPerturbedNormal);
        vec3 gradY = cross(nonPerturbedNormal, surfDx);
        float det = dot(surfDx, gradX) * faceDirection;
        vec3 panelGradient = sign(det) * (dFdx(panelHeight) * gradX + dFdy(panelHeight) * gradY);
        vec3 panelNormal = normalize(max(abs(det), 1e-8) * nonPerturbedNormal - panelGradient);
        normal = normalize(mix(normal, panelNormal, robot));`)
      .replace('#include <lights_physical_fragment>', `#include <lights_physical_fragment>
        #ifdef USE_CLEARCOAT
          material.clearcoat = mix(material.clearcoat, mix(0.12, 0.5, uShell), robot);
          material.clearcoatRoughness = mix(material.clearcoatRoughness, mix(0.32, 0.2, uShell), robot);
        #endif
        #ifdef USE_SHEEN
          material.sheenColor *= 1.0 - robot;
        #endif`)
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
        float live = step(-0.45, uSplit) * step(uSplit, 0.45);
        totalEmissiveRadiance += uTint * (1.0 - smoothstep(0.0, 0.012, abs(vWPos.x - edge))) * 3.0 * live;
        float rFr = pow(1.0 - clamp(abs(dot(normal, normalize(vViewPosition))), 0.0, 1.0), 3.0);
        if (robot > 0.5) {
          float pulse = pow(fract(vLPos.y * 2.5 - uTime * 0.7 + rHash(floor(vLPos * 34.0)) * 0.25), 5.0);
          totalEmissiveRadiance += uTint * rTr * mix(0.65, 0.18, uShell) * (0.35 + pulse * 1.1 + uGlow * 0.3);
          totalEmissiveRadiance += uTint * rFr * (0.035 + uGlow * 0.08);
        } else {
          // Warm light through the edges of skin
          totalEmissiveRadiance += vec3(0.5, 0.14, 0.07) * rFr * uSkin * 0.12;
          if (live > 0.5 && ahead > 0.0 && ahead < 0.07) {
            vec2 g = abs(fract(vWPos.yz * 55.0) - 0.5);
            totalEmissiveRadiance += uTint * smoothstep(0.4, 0.5, max(g.x, g.y)) * (1.0 - ahead / 0.07) * 2.2;
          }
        }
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

/** Hair: a cap with soft tufts. */
function hairGeometry(r, detail) {
  const g = new SphereGeometry(r, detail * 2, detail, 0, Math.PI * 2, 0, Math.PI * 0.56);
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
    const a = Math.atan2(z, x);
    // High forehead at the front; a lower, fitted hairline around the back.
    const theta = Math.acos(Math.max(-1, Math.min(1, y / r)));
    const front = (Math.sin(a) + 1) / 2;
    const angle = theta / (Math.PI * 0.56) * Math.PI * (0.67 - 0.29 * front);
    const k = 1 + 0.015 * Math.sin(a * 9 + y * 30);
    p.setXYZ(i, Math.cos(a) * Math.sin(angle) * r * k * 0.95, Math.cos(angle) * r, Math.sin(a) * Math.sin(angle) * r * k * 1.03);
  }
  g.computeVertexNormals();
  return g;
}

/** A texture drawn on a canvas. */
function canvasTex(w, h, draw, { repeat = [1, 1], color = false } = {}) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  const g = c.getContext('2d');
  draw(g, w, h);
  const t = new CanvasTexture(c);
  t.wrapS = t.wrapT = RepeatWrapping;
  t.repeat.set(repeat[0], repeat[1]);
  t.anisotropy = 4;
  if (color) t.colorSpace = SRGBColorSpace;
  t.g = g;
  return t;
}
/** Grey relief for bump maps: value(x, y) in 0-1 per pixel. */
const relief = (value) => (g, w, h) => {
  const d = g.createImageData(w, h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const v = Math.max(0, Math.min(255, value(x, y) * 255)), i = (y * w + x) * 4;
    d.data[i] = d.data[i + 1] = d.data[i + 2] = v; d.data[i + 3] = 255;
  }
  g.putImageData(d, 0, 0);
};
const R = Math.random;

// ---- Screens: what the person works on. Each redraws itself a few times a second. ----
const CODE = [
  [['k', 'import'], ['t', ' { '], ['f', 'predict'], ['t', ' } '], ['k', 'from'], ['s', " './model'"], ['t', ';']],
  [],
  [['k', 'export async function '], ['f', 'review'], ['t', '(job) {']],
  [['t', '  '], ['k', 'const'], ['t', ' tasks = '], ['k', 'await '], ['f', 'load'], ['t', '(job.soc);']],
  [['t', '  '], ['k', 'const'], ['t', ' ai = tasks.'], ['f', 'filter'], ['t', '(t => t.auto);']],
  [['t', '  '], ['k', 'const'], ['t', ' share = ai.length / tasks.length;']],
  [['t', '  '], ['k', 'if'], ['t', ' (share > '], ['n', '0.5'], ['t', ') {']],
  [['t', '    '], ['f', 'upskill'], ['t', '('], ['s', "'prompting'"], ['t', ', '], ['s', "'review'"], ['t', ');']],
  [['t', '  }']],
  [['t', '  '], ['k', 'return'], ['t', ' { job, share, next: '], ['f', 'plan'], ['t', '(tasks) };']],
  [['t', '}']],
  [],
  [['c', '// 2027: ship faster, keep the human part']],
  [['f', 'review'], ['t', '('], ['s', "'software engineer'"], ['t', ').'], ['f', 'then'], ['t', '(log);']],
];
const CODE_COL = { k: '#C792EA', f: '#82AAFF', s: '#C3E88D', n: '#F78C6C', c: '#6E6887', t: '#E6E1F5' };
const CODE_LEN = CODE.reduce((n, l) => n + l.reduce((m, [, s]) => m + s.length, 0) + 1, 0);

function drawCode(g, w, h, t) {
  g.fillStyle = '#1B1828'; g.fillRect(0, 0, w, h);
  g.fillStyle = '#252134'; g.fillRect(0, 0, w, 30);
  ['#FF5F57', '#FEBC2E', '#28C840'].forEach((c, i) => { g.fillStyle = c; g.beginPath(); g.arc(18 + i * 18, 15, 5.5, 0, 7); g.fill(); });
  g.fillStyle = '#1B1828'; g.fillRect(84, 6, 120, 24);
  g.fillStyle = '#C9B5FF'; g.font = '600 13px monospace'; g.fillText('review.js', 100, 23);
  g.fillStyle = '#8A84A3'; g.fillText('model.js', 226, 23);
  g.fillStyle = '#211D30'; g.fillRect(0, 30, 40, h - 30);
  let shown = Math.floor((t * 22) % (CODE_LEN + 60)); // characters typed so far, then a pause
  g.font = '15px monospace';
  let cx = 52, cy = 54;
  for (let i = 0; i < CODE.length && shown > 0; i++) {
    const y = 54 + i * 19.5;
    g.fillStyle = '#5B5573'; g.fillText(String(i + 1).padStart(2, ' '), 10, y);
    let x = 52;
    for (const [k, str] of CODE[i]) {
      if (shown <= 0) break;
      const part = str.slice(0, shown); shown -= part.length;
      g.fillStyle = CODE_COL[k]; g.fillText(part, x, y); x += g.measureText(part).width;
    }
    cx = x; cy = y;
    if (shown > 0) { shown -= 1; cx = 52; cy = y + 19.5; }
  }
  if (Math.floor(t * 2.4) % 2 === 0) { g.fillStyle = '#C9B5FF'; g.fillRect(cx + 1, cy - 14, 8, 18); }
  g.fillStyle = '#7C3AED'; g.fillRect(0, h - 20, w, 20);
  g.fillStyle = '#fff'; g.font = '600 11px monospace'; g.fillText('main  ✓ 208 tests passing', 12, h - 6);
}

function drawDesign(g, w, h, t) {
  g.fillStyle = '#1F1D26'; g.fillRect(0, 0, w, h);
  g.fillStyle = '#2A2733'; g.fillRect(0, 0, w, 28); g.fillRect(0, 28, 40, h); g.fillRect(w - 110, 28, 110, h);
  for (let i = 0; i < 7; i++) { g.fillStyle = i === 1 ? '#8B5CF6' : '#46414F'; g.beginPath(); g.roundRect(10, 40 + i * 32, 20, 20, 5); g.fill(); }
  ['#FF7A59', '#8B5CF6', '#22C58B', '#FFC233', '#1B1530'].forEach((c, i) => { g.fillStyle = c; g.beginPath(); g.arc(w - 92 + i * 19, 48, 7, 0, 7); g.fill(); });
  g.fillStyle = '#8A84A3'; g.font = '600 11px sans-serif'; g.fillText('LAYERS', w - 98, 80);
  ['Title', 'Circle', 'Shape', 'Photo', 'Background'].forEach((s, i) => {
    g.fillStyle = i === 1 ? '#3B3550' : '#2A2733'; g.fillRect(w - 106, 88 + i * 24, 102, 22);
    g.fillStyle = i === 1 ? '#fff' : '#B9B4C8'; g.fillText(s, w - 96, 103 + i * 24);
  });
  // The artboard: a poster in progress
  const ax = 62, ay = 42, aw = w - 190, ah = h - 62;
  const grd = g.createLinearGradient(ax, ay, ax + aw, ay + ah);
  grd.addColorStop(0, '#7C3AED'); grd.addColorStop(1, '#FF7A59');
  g.fillStyle = grd; g.fillRect(ax, ay, aw, ah);
  const cx = ax + aw * 0.62 + Math.sin(t * 0.9) * 10, cy = ay + ah * 0.42 + Math.cos(t * 0.7) * 6, r = 58;
  g.fillStyle = '#FFE8DC'; g.beginPath(); g.arc(cx, cy, r, 0, 7); g.fill();
  g.fillStyle = '#1B1530'; g.beginPath(); g.moveTo(ax + 30, ay + ah - 30); g.lineTo(ax + 120, ay + 90); g.lineTo(ax + 180, ay + ah - 30); g.fill();
  g.fillStyle = '#fff'; g.font = '900 38px sans-serif'; g.fillText('FUTURE', ax + 22, ay + 52);
  g.font = '600 13px sans-serif'; g.fillText('of work · 2027', ax + 24, ay + 72);
  // Selection box and handles on the circle, and the pen cursor
  g.strokeStyle = '#38BDF8'; g.lineWidth = 1.5; g.strokeRect(cx - r - 4, cy - r - 4, r * 2 + 8, r * 2 + 8);
  g.fillStyle = '#fff';
  for (const [hx, hy] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) { g.fillRect(cx + hx * (r + 4) - 4, cy + hy * (r + 4) - 4, 8, 8); g.strokeRect(cx + hx * (r + 4) - 4, cy + hy * (r + 4) - 4, 8, 8); }
  const px = cx + r + 8 + Math.sin(t * 2) * 6, py = cy + r + 8;
  g.fillStyle = '#111'; g.beginPath(); g.moveTo(px, py); g.lineTo(px + 14, py + 5); g.lineTo(px + 5, py + 14); g.fill();
}

function drawSheet(g, w, h, t) {
  g.fillStyle = '#FFFFFF'; g.fillRect(0, 0, w, h);
  g.fillStyle = '#2F6B4F'; g.fillRect(0, 0, w, 26);
  g.fillStyle = '#fff'; g.font = '600 12px sans-serif'; g.fillText('Q4 accounts.xlsx', 12, 18);
  g.fillStyle = '#F1F3F2'; g.fillRect(0, 26, w, 20); g.fillRect(0, 26, 30, h);
  const cols = ['Item', 'Jan', 'Feb', 'Mar', 'Total'], cw = [110, 64, 64, 64, 74];
  const rows = ['Revenue', 'Salaries', 'Rent', 'Software', 'Travel', 'Tax', 'Profit'];
  const vals = [[412, 398, 455], [210, 210, 214], [45, 45, 45], [18, 22, 25], [12, 9, 15], [31, 28, 36]];
  vals.push([0, 1, 2].map((c) => vals[0][c] - vals.slice(1).reduce((s, r) => s + r[c], 0)));
  g.strokeStyle = '#DADFDC'; g.lineWidth = 1;
  const active = Math.floor(t * 1.2) % rows.length;
  let x = 30;
  cols.forEach((c, i) => { g.fillStyle = '#5B6661'; g.font = '600 11px sans-serif'; g.fillText(c, x + 8, 40); x += cw[i]; });
  rows.forEach((r, ri) => {
    const y = 46 + ri * 24;
    g.fillStyle = '#5B6661'; g.fillText(String(ri + 1), 10, y + 16);
    if (ri === rows.length - 1) { g.fillStyle = '#E6F4EC'; g.fillRect(30, y, w - 30, 24); }
    let cx = 30;
    const cells = [r, ...vals[ri].map(String), String(vals[ri].reduce((a, b) => a + b, 0))];
    cells.forEach((c, ci) => {
      g.strokeRect(cx, y, cw[ci], 24);
      g.fillStyle = ci === 0 ? '#1F2A25' : '#33403A'; g.font = `${ri === rows.length - 1 ? 700 : 400} 12px sans-serif`;
      g.fillText(c, ci === 0 ? cx + 8 : cx + cw[ci] - 8 - g.measureText(c).width, y + 16);
      cx += cw[ci];
    });
    if (ri === active) { g.strokeStyle = '#2F6B4F'; g.lineWidth = 2.5; g.strokeRect(30 + cw[0] + cw[1] + cw[2] + cw[3], y, cw[4], 24); g.strokeStyle = '#DADFDC'; g.lineWidth = 1; }
  });
  // A small chart
  const bx = 30, by = h - 18;
  g.fillStyle = '#5B6661'; g.font = '600 11px sans-serif'; g.fillText('Profit by month', bx, by - 92);
  vals[6].forEach((v, i) => { g.fillStyle = ['#7FC8A0', '#4FA97A', '#2F6B4F'][i]; const bh = v * 0.7; g.fillRect(bx + 10 + i * 46, by - bh, 30, bh); });
  g.fillStyle = '#D9534F'; g.beginPath(); g.moveTo(bx + 180, by - 30); g.lineTo(bx + 240, by - 60); g.lineTo(bx + 300, by - 48); g.lineTo(bx + 360, by - 80); g.strokeStyle = '#2F6B4F'; g.lineWidth = 2; g.stroke();
}

function drawVitals(g, w, h, t) {
  g.fillStyle = '#071410'; g.fillRect(0, 0, w, h);
  g.strokeStyle = '#1D3A30'; g.lineWidth = 1;
  for (let x = 0; x < w; x += 20) { g.beginPath(); g.moveTo(x, 0); g.lineTo(x, h); g.stroke(); }
  g.strokeStyle = '#3DFFA2'; g.lineWidth = 3; g.beginPath();
  for (let x = 0; x < w; x += 2) {
    const p = ((x / w) * 3 + t * 1.2) % 1;
    const y = h * 0.42 - (p > 0.4 && p < 0.44 ? (p - 0.4) * 1400 : p >= 0.44 && p < 0.48 ? (0.48 - p) * 1400 - 20 : Math.sin(p * 30) * 3);
    if (x === 0) g.moveTo(x, y); else g.lineTo(x, y);
  }
  g.stroke();
  g.fillStyle = '#3DFFA2'; g.font = '800 34px sans-serif'; g.fillText(String(72 + Math.round(Math.sin(t) * 2)), 14, h - 18);
  g.font = '600 14px sans-serif'; g.fillText('BPM', 76, h - 20);
  g.fillStyle = '#5CC8FF'; g.font = '800 30px sans-serif'; g.fillText('98%', w - 90, h - 18);
}

/**
 * Mounts the person on a transparent canvas.
 * Returns { setShare(share 0-100, tone) → ms until the change lands, setRole(name), setVisible(bool), dispose() }.
 * still: reduced motion; no idle movement, the change happens at once.
 */
export function mountMascot(canvas, { mobile = false, still = false } = {}) {
  const renderer = new WebGLRenderer({ canvas, alpha: true, antialias: true, powerPreference: mobile ? 'low-power' : 'high-performance' });
  const px = Math.min(window.devicePixelRatio || 1, mobile ? 1.75 : 2);
  renderer.setPixelRatio(px);
  renderer.setClearColor(0x000000, 0);
  renderer.outputColorSpace = SRGBColorSpace;
  renderer.toneMapping = ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = PCFSoftShadowMap;

  const scene = new Scene();
  const pmrem = new PMREMGenerator(renderer);
  const studio = createMascotStudio();
  const env = pmrem.fromScene(studio.scene, 0.035);
  studio.dispose();
  pmrem.dispose();
  scene.environment = env.texture;
  scene.environmentIntensity = 0.65;
  const camera = new PerspectiveCamera(24, 1, 0.1, 50);

  const key = new DirectionalLight('#FFF1E2', 2.7);
  key.position.set(-2.8, 4.2, 3.2);
  key.target.position.set(0, 0.9, 0);
  scene.add(key.target);
  key.castShadow = true;
  key.shadow.mapSize.set(mobile ? 1024 : 2048, mobile ? 1024 : 2048);
  Object.assign(key.shadow.camera, { left: -1.6, right: 1.6, top: 2.3, bottom: -0.8, near: 0.5, far: 10 });
  key.shadow.bias = -0.0004;
  key.shadow.normalBias = 0.003;
  key.shadow.radius = 4;
  const rim = new DirectionalLight('#C9B7ED', 1.35);
  rim.position.set(-2.5, 2.2, -2.2);
  const fill = new DirectionalLight('#DDEAFF', 0.65);
  fill.position.set(3, 2, 3);
  scene.add(key, rim, fill, new HemisphereLight('#F5F0FF', '#302536', 0.3));

  const shared = {
    uSplit: { value: HIDDEN }, uGlitch: { value: 0 }, uTime: { value: 0 }, uGlow: { value: 0 }, uTint: { value: TINT.ai.clone() },
  };
  const disposables = [];
  const keep = (x) => { disposables.push(x); return x; };

  // Surface detail: pores, woven cotton, twill, hair strands, leather
  const skinBump = keep(canvasTex(256, 256, relief(() => 0.5 + (R() - 0.5) * 0.35 + (R() < 0.012 ? -0.35 : 0)), { repeat: [5, 5] }));
  const weave = keep(canvasTex(128, 128, relief((x, y) => 0.5 + ((((x >> 2) + (y >> 2)) & 1) ? Math.sin(x * Math.PI / 2) : Math.sin(y * Math.PI / 2)) * 0.22 + (R() - 0.5) * 0.12), { repeat: [16, 16] }));
  const twill = keep(canvasTex(128, 128, relief((x, y) => 0.5 + Math.sin((x + y) * Math.PI / 3) * 0.25 + (R() - 0.5) * 0.15), { repeat: [14, 14] }));
  const cols = Array.from({ length: 256 }, () => R());
  const strands = keep(canvasTex(256, 64, relief((x, y) => 0.25 + cols[x] * 0.6 + Math.sin(y * 0.3 + cols[x] * 9) * 0.05), { repeat: [6, 1] }));
  const leather = keep(canvasTex(128, 128, relief(() => 0.5 + (R() - 0.5) * 0.25), { repeat: [3, 3] }));

  const phys = (params, opts) => keep(robotize(new MeshPhysicalMaterial({ clearcoat: 0.08, clearcoatRoughness: 0.35, ...params }), shared, opts));
  // Microrelief is measured against a 1.8-unit figure: deep bumps make skin look like stone.
  const SKIN = { color: '#B0724F', roughness: 0.48, bumpMap: skinBump, bumpScale: 0.0007, clearcoat: 0.12, clearcoatRoughness: 0.42, sheen: 0.12, sheenColor: new Color('#D78B69'), sheenRoughness: 0.8, specularIntensity: 0.45, ior: 1.4 };
  const skin = phys(SKIN, { shell: 1, skin: 1 });
  const skinOnlyHuman = phys(SKIN, { only: -1, shell: 1, skin: 1 });
  const shirt = phys({ color: '#E4EBF2', roughness: 0.85, bumpMap: weave, bumpScale: 0.0012, sheen: 0.7, sheenColor: new Color('#C9B5FF'), sheenRoughness: 0.5 });
  const shirtLight = phys({ color: '#F5F1E8', roughness: 0.8, bumpMap: weave, bumpScale: 0.001, sheen: 0.6, sheenColor: new Color('#D8C9FF') });
  const pants = phys({ color: '#2A2935', roughness: 0.88, bumpMap: twill, bumpScale: 0.0015, sheen: 0.35, sheenColor: new Color('#55536A') });
  const shoes = phys({ color: '#3A2A22', roughness: 0.38, bumpMap: leather, bumpScale: 0.0008, clearcoat: 0.6, clearcoatRoughness: 0.35 });
  const sole = phys({ color: '#28232C', roughness: 0.6 });
  const belt = phys({ color: '#1D1A22', roughness: 0.42, bumpMap: leather, bumpScale: 0.0008, clearcoat: 0.3 });
  const buckle = phys({ color: '#C9CCD6', roughness: 0.25, metalness: 1 });
  const hair = phys({ color: '#251812', roughness: 0.38, bumpMap: strands, bumpScale: 0.001, sheen: 0.8, sheenColor: new Color('#6B4A3A'), sheenRoughness: 0.35, anisotropy: 0.6, anisotropyRotation: Math.PI / 2 });
  const lips = phys({ color: '#8E4B40', roughness: 0.4, clearcoat: 0.25, bumpMap: skinBump, bumpScale: 0.0004 }, { shell: 1, skin: 1 });
  const sclera = phys({ color: '#F3EFE9', roughness: 0.15, clearcoat: 1 }, { eye: true });
  const iris = phys({ color: '#63442C', roughness: 0.25, clearcoat: 1 }, { eye: true });
  const pupil = phys({ color: '#070508', roughness: 0.2, clearcoat: 1 }, { eye: true });
  const metalOnly = phys({ color: '#C9CCD8', roughness: 0.22, metalness: 1 }, { only: 1 });
  const glowOnly = phys({ color: '#C9CCD8', roughness: 0.2, metalness: 1 }, { eye: true, only: 1 });

  const jacket = phys({ color: '#28384F', roughness: 0.75, bumpMap: twill, bumpScale: 0.0008, sheen: 0.3, sheenColor: new Color('#64748B'), side: DoubleSide });
  const lapel = phys({ color: '#34465F', roughness: 0.7, bumpMap: twill, bumpScale: 0.0006, sheen: 0.35, sheenColor: new Color('#7B8EA6'), side: DoubleSide });
  const smile = phys({ color: '#6E392D', roughness: 0.65 }, { shell: 1 });
  const detail = mobile ? 18 : 28;
  const root = new Group();
  scene.add(root);
  const body = new Group();
  root.add(body);
  const mesh = (geo, material, [x, y, z] = [0, 0, 0], parent = body) => {
    keep(geo);
    const m = new Mesh(geo, material);
    m.position.set(x, y, z);
    m.castShadow = true;
    m.receiveShadow = true;
    parent.add(m);
    return m;
  };
  const group = (parent, [x, y, z] = [0, 0, 0]) => { const g = new Group(); g.position.set(x, y, z); parent.add(g); return g; };
  /** A tapered limb hanging down from its joint. */
  const limb = (parent, rTop, rBottom, len, material) => {
    mesh(limbGeometry(rTop, rBottom, len, detail, material !== skin), material, [0, 0, 0], parent);
    mesh(new SphereGeometry(rTop * 0.96, detail, 12), material, [0, 0, 0], parent);
  };
  const up = new Vector3(0, 1, 0);
  /** A rod from a to b. */
  const beam = (a, b, r, material, parent) => {
    const d = new Vector3().subVectors(b, a);
    const m = mesh(new CylinderGeometry(r, r, d.length(), 10), material, [(a.x + b.x) / 2, (a.y + b.y) / 2, (a.z + b.z) / 2], parent);
    m.quaternion.setFromUnitVectors(up, d.normalize());
    return m;
  };

  // Legs: hips, thighs, knees, shins, shoes
  const hips = [], knees = [];
  for (const s of [-1, 1]) {
    const hip = group(body, [s * 0.085, 0.93, 0]);
    limb(hip, 0.074, 0.058, 0.44, pants);
    const knee = group(hip, [0, -0.44, 0]);
    limb(knee, 0.056, 0.046, 0.42, pants);
    const foot = group(knee, [0, -0.43, 0]);
    const upper = mesh(new SphereGeometry(0.055, detail, 12), shoes, [0, -0.015, 0.035], foot);
    upper.scale.set(1.08, 0.75, 2.15);
    mesh(new RoundedBoxGeometry(0.116, 0.022, 0.255, 2, 0.009), sole, [0, -0.048, 0.035], foot);
    for (let k = 0; k < 3; k++) {
      const lace = mesh(new CapsuleGeometry(0.002, 0.043, 2, 6), belt, [0, 0.02 - k * 0.002, 0.035 + k * 0.015], foot);
      lace.rotation.z = Math.PI / 2;
    }
    hips.push(hip); knees.push(knee);
  }
  // Pelvis, belt and torso
  const pelvis = mesh(new SphereGeometry(0.15, detail * 2, detail), pants, [0, 0.95, 0]);
  pelvis.scale.set(1.08, 0.55, 0.74);
  const torso = group(body, [0, 0, 0]);
  const beltRing = mesh(new TorusGeometry(0.152, 0.014, 10, detail * 2), belt, [0, 0.995, 0], torso);
  beltRing.rotation.x = Math.PI / 2; beltRing.scale.set(1.04, 0.72, 1);
  mesh(new BoxGeometry(0.04, 0.03, 0.01), buckle, [0, 0.995, 0.112], torso);
  const profile = [[0.146, 0.98], [0.15, 1.05], [0.145, 1.12], [0.156, 1.22], [0.171, 1.32], [0.181, 1.4], [0.176, 1.45], [0.13, 1.49], [0.06, 1.515], [0.001, 1.52]]
    .map(([r, y]) => new Vector2(r, y));
  const chest = mesh(new LatheGeometry(profile, detail * 2), shirt, [0, 0, 0], torso);
  chest.scale.set(1.15, 1, 0.68);
  for (let i = 0; i < 4; i++) mesh(new SphereGeometry(0.0065, 8, 6), shirtLight, [0, 1.42 - i * 0.09, 0.118 - (i === 0 ? 0.004 : 0)], torso);
  mesh(new BoxGeometry(0.012, 0.36, 0.004), shirtLight, [0.012, 1.3, 0.121], torso); // button placket
  for (const s of [-1, 1]) {
    mesh(garmentPanelGeometry([
      [s * 0.012, 1.52, 0.055], [s * 0.055, 1.505, 0.065],
      [s * 0.069, 1.445, 0.105], [s * 0.025, 1.465, 0.111],
    ]), shirtLight, [0, 0, 0], torso);
  }
  // A fitted, open blazer. Every section is attached to its moving joint.
  const professionalParts = [];
  const casualParts = [];
  const tailoring = (parent) => { const g = group(parent); professionalParts.push(g); return g; };
  const coat = tailoring(torso);
  const coatProfile = [[0.158, 0.985], [0.166, 1.02], [0.156, 1.13], [0.17, 1.29], [0.191, 1.405], [0.182, 1.455], [0.126, 1.495], [0.063, 1.515]]
    .map(([r, y]) => new Vector2(r, y));
  const coatShell = mesh(new LatheGeometry(coatProfile, detail * 2, 0.27, Math.PI * 2 - 0.54), jacket, [0, 0, 0], coat);
  coatShell.scale.set(1.15, 1, 0.72);
  for (const s of [-1, 1]) {
    mesh(garmentPanelGeometry([
      [s * 0.048, 1.505, 0.073], [s * 0.135, 1.451, 0.101],
      [s * 0.105, 1.415, 0.124], [s * 0.12, 1.398, 0.126],
      [s * 0.042, 1.265, 0.125], [s * 0.061, 1.398, 0.125],
    ]), lapel, [0, 0, 0], coat);
    mesh(new RoundedBoxGeometry(0.068, 0.009, 0.006, 2, 0.002), lapel, [s * 0.111, 1.12, 0.104], coat);
  }
  mesh(new RoundedBoxGeometry(0.047, 0.009, 0.006, 2, 0.002), lapel, [-0.11, 1.365, 0.126], coat);
  mesh(garmentPanelGeometry([[-0.13, 1.373, 0.127], [-0.124, 1.389, 0.126], [-0.098, 1.376, 0.127]]), shirtLight, [0, 0, 0], coat);
  for (const y of [1.18, 1.265]) mesh(new SphereGeometry(0.006, 10, 8), buckle, [0.049, y, 0.128], coat).scale.z = 0.45;
  // Robot-only: a glowing core in the chest
  mesh(new CircleGeometry(0.02, 24), glowOnly, [-0.075, 1.34, 0.121], torso).rotation.y = -0.25;

  // Arms: shoulder, sleeve, rolled cuff, forearm, hand with four fingers and a thumb
  const arms = [-1, 1].map((s) => {
    const shoulder = group(torso, [s * 0.198, 1.415, 0]);
    mesh(new SphereGeometry(0.062, detail, 14), shirt, [0, 0, 0], shoulder);
    limb(shoulder, 0.052, 0.046, 0.27, shirt);
    const elbow = group(shoulder, [0, -0.27, 0]);
    const cuff = mesh(new TorusGeometry(0.043, 0.013, 8, detail), shirtLight, [0, -0.02, 0], elbow);
    cuff.rotation.x = Math.PI / 2;
    cuff.visible = false;
    casualParts.push(cuff);
    limb(elbow, 0.041, 0.031, 0.25, skin);
    const upperSleeve = tailoring(shoulder);
    limb(upperSleeve, 0.067, 0.05, 0.27, jacket);
    const lowerSleeve = tailoring(elbow);
    limb(lowerSleeve, 0.05, 0.037, 0.225, jacket);
    mesh(new CylinderGeometry(0.036, 0.035, 0.018, detail), shirtLight, [0, -0.229, 0], lowerSleeve);
    for (let k = 0; k < 3; k++) mesh(new SphereGeometry(0.0035, 8, 6), buckle, [s * 0.035, -0.184 - k * 0.013, 0.014], lowerSleeve);
    const wrist = group(elbow, [0, -0.25, 0]);
    const palm = mesh(new SphereGeometry(0.042, detail, 12), skin, [0, -0.045, 0.004], wrist);
    palm.scale.set(0.5, 1.05, 0.92);
    const fingers = group(wrist, [0, -0.082, 0.004]);
    [0.032, 0.04, 0.043, 0.037].forEach((len, f) => {
      const fz = -0.022 + f * 0.0145;
      mesh(new CapsuleGeometry(0.0072, len, 4, 8), skin, [0, -len / 2 - 0.004, fz], fingers);
    });
    const thumb = mesh(new CapsuleGeometry(0.0085, 0.032, 4, 8), skin, [s * -0.004, -0.05, 0.036], wrist);
    thumb.rotation.x = 0.5;
    shoulder.rotation.z = s * 0.09;
    elbow.rotation.x = -0.18;
    return { shoulder, elbow, wrist, fingers, s };
  });

  // Neck and head
  mesh(new CylinderGeometry(0.043, 0.049, 0.13, detail), skin, [0, 1.55, 0], torso);
  const head = group(body, [0, 1.66, 0]);
  head.scale.setScalar(1.42);
  const HC = 0.045;
  mesh(headGeometry(0.118, detail), skin, [0, HC, 0], head);
  const hairCap = mesh(hairGeometry(0.128, detail), hair, [0, HC + 0.012, -0.008], head);
  hairCap.rotation.x = -0.12;
  // Broad swept locks, with a few smaller tips, instead of a single spherical fringe.
  for (let k = 0; k < 5; k++) {
    const x = -0.074 + k * 0.031;
    mesh(hairLockGeometry([
      [x, HC + 0.072, 0.073],
      [x - 0.012, HC + 0.132, 0.064],
      [x + 0.026, HC + 0.142 + Math.sin(k * 0.65) * 0.012, 0.026],
      [x + 0.045, HC + 0.12, -0.036],
    ], 0.028, 0.02), hair, [0, 0, 0], head);
  }
  for (const s of [-1, 1]) {
    mesh(hairLockGeometry([
      [s * 0.095, HC + 0.078, 0.015], [s * 0.106, HC + 0.04, -0.014],
      [s * 0.101, HC - 0.005, -0.018],
    ], 0.013, 0.011), hair, [0, 0, 0], head);
  }
  // A soft nose and a restrained, friendly smile.
  const bridge = mesh(new CapsuleGeometry(0.011, 0.021, 4, 14), skin, [0, HC - 0.001, 0.112], head);
  bridge.rotation.x = -0.24;
  const tip = mesh(new SphereGeometry(0.018, 20, 14), skin, [0, HC - 0.02, 0.125], head);
  tip.scale.set(1.05, 0.82, 0.85);
  for (const s of [-1, 1]) {
    mesh(new SphereGeometry(0.008, 12, 8), skin, [s * 0.013, HC - 0.024, 0.116], head).scale.set(1, 0.7, 0.8);
  }
  mesh(hairLockGeometry([
    [-0.031, HC - 0.049, 0.105], [-0.014, HC - 0.057, 0.112],
    [0.012, HC - 0.057, 0.112], [0.033, HC - 0.046, 0.104],
  ], 0.0022, 0.0022), smile, [0, 0, 0], head);
  mesh(hairLockGeometry([
    [-0.027, HC - 0.054, 0.105], [0, HC - 0.064, 0.111], [0.028, HC - 0.052, 0.105],
  ], 0.004, 0.003), lips, [0, 0, 0], head);
  for (const s of [-1, 1]) {
    const ear = mesh(new SphereGeometry(0.029, 20, 14), skinOnlyHuman, [s * 0.11, HC + 0.002, -0.004], head);
    ear.scale.set(0.48, 1, 0.7);
    const inner = mesh(new SphereGeometry(0.018, 14, 10), lips, [s * 0.119, HC + 0.002, 0.009], head);
    inner.scale.set(0.28, 1, 0.5);
    mesh(hairLockGeometry([
      [s * 0.024, HC + 0.061, 0.104], [s * 0.044, HC + 0.066, 0.107],
      [s * 0.068, HC + 0.056, 0.094],
    ], 0.005, 0.004), hair, [0, 0, 0], head);
  }
  // Robot-only ear: a metal disc with a glowing ring
  const disc = mesh(new CylinderGeometry(0.036, 0.036, 0.02, detail), metalOnly, [-0.108, HC + 0.004, -0.004], head);
  disc.rotation.z = Math.PI / 2;
  const discGlow = mesh(new TorusGeometry(0.026, 0.004, 8, detail), glowOnly, [-0.119, HC + 0.004, -0.004], head);
  discGlow.rotation.y = Math.PI / 2;
  // Large inset eyes, layered irises, wet highlights and blinking upper lids.
  const lids = [];
  for (const s of [-1, 1]) {
    const eye = group(head, [s * 0.046, HC + 0.024, 0.097]);
    mesh(new SphereGeometry(0.023, 28, 20), sclera, [0, 0, 0], eye).scale.set(1, 0.88, 0.92);
    const ir = mesh(new SphereGeometry(0.0124, 24, 16), iris, [0, -0.001, 0.0193], eye);
    ir.scale.z = 0.26;
    const pu = mesh(new SphereGeometry(0.0062, 18, 12), pupil, [0, -0.001, 0.022], eye);
    pu.scale.z = 0.3;
    mesh(new SphereGeometry(0.0024, 10, 8), sclera, [-0.0035, 0.0045, 0.0234], eye);
    mesh(hairLockGeometry([
      [-0.021, -0.002, 0.007], [-0.011, -0.017, 0.012],
      [0.01, -0.017, 0.012], [0.021, -0.002, 0.007],
    ], 0.0025, 0.002), skin, [0, 0, 0], eye);
    const lid = mesh(new SphereGeometry(0.0247, 24, 12, 0, Math.PI * 2, 0, Math.PI * 0.5), skin, [0, 0, 0], eye);
    lid.scale.y = 0.9;
    lids.push(lid);
  }

  // ---- Workplaces, outfits and props. Each set is hidden until its role is chosen. ----
  // Props stay themselves on the robot side too, so the job still reads at 90%.
  const mat = (params) => keep(new MeshPhysicalMaterial({ roughness: 0.6, ...params }));
  const yellow = mat({ color: '#FFC233', roughness: 0.35, clearcoat: 0.8, clearcoatRoughness: 0.15 });
  const black = mat({ color: '#1C1B22', roughness: 0.5 });
  const dark = mat({ color: '#2B2A33', roughness: 0.45, metalness: 0.3 });
  const white = mat({ color: '#F4F2EE', roughness: 0.75, sheen: 0.4, sheenColor: new Color('#FFFFFF'), bumpMap: weave, bumpScale: 0.0008 });
  const steel = mat({ color: '#B9BCC8', roughness: 0.3, metalness: 1 });
  const orange = mat({ color: '#FF6A1F', roughness: 0.7, bumpMap: weave, bumpScale: 0.001 });
  const reflect = mat({ color: '#E8ECF2', roughness: 0.2, metalness: 0.6 });
  const paper = mat({ color: '#FBFAF6', roughness: 0.9 });
  const fabricChair = mat({ color: '#34323D', roughness: 0.92, bumpMap: weave, bumpScale: 0.0012 });
  const woodTex = keep(canvasTex(256, 256, (g, w, h) => {
    g.fillStyle = '#C89B6A'; g.fillRect(0, 0, w, h);
    for (let i = 0; i < 90; i++) {
      const y = R() * h, a = 0.05 + R() * 0.12;
      g.strokeStyle = `rgba(${R() < 0.5 ? '92,58,30' : '240,210,170'},${a})`; g.lineWidth = 0.6 + R() * 2;
      g.beginPath(); g.moveTo(0, y);
      for (let x = 0; x <= w; x += 16) g.lineTo(x, y + Math.sin(x * 0.03 + i) * 3);
      g.stroke();
    }
  }, { color: true, repeat: [2, 1] }));
  const wood = mat({ map: woodTex, roughness: 0.55, clearcoat: 0.4, clearcoatRoughness: 0.3 });
  const glass = mat({ color: '#CFE3FF', roughness: 0.05, metalness: 0, transparent: true, opacity: 0.14, depthWrite: false });
  const sets = {};
  const set = (name, parent = root) => { const g = group(parent); g.visible = false; sets[name] = sets[name] || []; sets[name].push(g); return g; };
  const [L, Rt] = [arms[0], arms[1]];

  // Screens that update while visible
  const screens = {};
  const screen = (name, w, h, draw) => {
    const tx = keep(canvasTex(w, h, (g) => draw(g, w, h, 0), { color: true }));
    tx.wrapS = tx.wrapT = ClampToEdgeWrapping;
    screens[name] = { tx, draw: () => { draw(tx.g, w, h, t); tx.needsUpdate = true; } };
    return tx;
  };
  screen('code', 512, 320, drawCode);
  screen('design', 512, 320, drawDesign);
  screen('sheet', 512, 320, drawSheet);
  screen('vitals', 256, 160, drawVitals);
  const monitorScreen = mat({ map: screens.code.tx, emissive: new Color('#FFFFFF'), emissiveMap: screens.code.tx, emissiveIntensity: 0.55, roughness: 0.25, metalness: 0 });

  // Desk, chair and monitor (coders, designers, accountants). Seated, facing us, a monitor to the side.
  { const g = set('desk');
    mesh(new RoundedBoxGeometry(1.34, 0.035, 0.62, 3, 0.012), wood, [-0.1, 0.68, 0.52], g);
    for (const [x, z] of [[-0.72, 0.26], [0.52, 0.26], [-0.72, 0.78], [0.52, 0.78]]) mesh(new BoxGeometry(0.035, 0.66, 0.035), dark, [x, 0.33, z], g);
    mesh(new BoxGeometry(1.24, 0.03, 0.025), dark, [-0.1, 0.6, 0.79], g);
    // Office chair
    mesh(new RoundedBoxGeometry(0.46, 0.08, 0.44, 3, 0.03), fabricChair, [0, 0.43, -0.03], g);
    const back = mesh(new RoundedBoxGeometry(0.44, 0.52, 0.07, 3, 0.03), fabricChair, [0, 0.8, -0.28], g); back.rotation.x = -0.12;
    mesh(new CylinderGeometry(0.025, 0.025, 0.3, 12), steel, [0, 0.24, -0.03], g);
    for (let k = 0; k < 5; k++) {
      const a = (k / 5) * Math.PI * 2;
      const spoke = mesh(new BoxGeometry(0.03, 0.025, 0.28), dark, [Math.sin(a) * 0.13, 0.07, -0.03 + Math.cos(a) * 0.13], g); spoke.rotation.y = a;
      mesh(new SphereGeometry(0.025, 10, 8), black, [Math.sin(a) * 0.26, 0.03, -0.03 + Math.cos(a) * 0.26], g);
    }
    // Monitor on a stand, turned so we can see the screen
    const mon = group(g, [-0.52, 0.7, 0.42]); mon.rotation.y = 0.8;
    mesh(new BoxGeometry(0.2, 0.012, 0.14), dark, [0, 0.006, -0.03], mon);
    mesh(new BoxGeometry(0.04, 0.2, 0.02), dark, [0, 0.1, -0.06], mon);
    mesh(new RoundedBoxGeometry(0.6, 0.38, 0.03, 3, 0.01), black, [0, 0.36, -0.04], mon);
    mesh(new PlaneGeometry(0.57, 0.35), monitorScreen, [0, 0.36, -0.024], mon);
    // A mug
    const mug = mesh(new CylinderGeometry(0.035, 0.032, 0.09, 20), mat({ color: '#7C3AED', roughness: 0.3, clearcoat: 0.8 }), [0.42, 0.743, 0.66], g);
    mesh(new TorusGeometry(0.022, 0.007, 8, 16), mug.material, [0.46, 0.745, 0.66], g).rotation.y = Math.PI / 2; }
  const keyTex = keep(canvasTex(256, 80, (g, w, h) => {
    g.fillStyle = '#1C1B22'; g.fillRect(0, 0, w, h);
    for (let r = 0; r < 5; r++) for (let c = 0; c < 15; c++) { g.fillStyle = '#3A3844'; g.beginPath(); g.roundRect(4 + c * 16.8, 4 + r * 15, 14, 12, 2); g.fill(); }
  }, { color: true }));
  { const g = set('keyboard'); mesh(new RoundedBoxGeometry(0.44, 0.018, 0.14, 2, 0.006), mat({ map: keyTex, roughness: 0.5 }), [0, 0.706, 0.42], g);
    const mouse = mesh(new SphereGeometry(0.03, 16, 10), black, [0.33, 0.705, 0.42], g); mouse.scale.set(0.75, 0.45, 1.1); }
  { const g = set('minikey'); mesh(new RoundedBoxGeometry(0.24, 0.018, 0.13, 2, 0.006), mat({ map: keyTex, roughness: 0.5 }), [-0.17, 0.706, 0.42], g); }
  { const g = set('pentab');
    mesh(new RoundedBoxGeometry(0.3, 0.012, 0.2, 2, 0.008), black, [0.16, 0.703, 0.44], g);
    mesh(new PlaneGeometry(0.24, 0.15), mat({ color: '#2B2A33', roughness: 0.3 }), [0.16, 0.7101, 0.44], g).rotation.x = -Math.PI / 2; }
  { const g = set('stylus', Rt.wrist); g.position.set(0, -0.1, 0.01);
    const pen = mesh(new CylinderGeometry(0.006, 0.004, 0.16, 10), mat({ color: '#EDEAF5', roughness: 0.3 }), [0, 0, 0.02], g); pen.rotation.x = 1.1; }
  { const g = set('papers');
    const sheetTex = keep(canvasTex(128, 170, (c, w, h) => {
      c.fillStyle = '#FBFAF6'; c.fillRect(0, 0, w, h);
      c.fillStyle = '#2F6B4F'; c.fillRect(10, 10, 60, 8);
      for (let i = 0; i < 14; i++) { c.fillStyle = i % 4 === 0 ? '#9AA39F' : '#C9CFCC'; c.fillRect(10, 30 + i * 9, 40 + R() * 30, 3); c.fillRect(90, 30 + i * 9, 26, 3); }
    }, { color: true }));
    const sheetMat = mat({ map: sheetTex, roughness: 0.9 });
    const sh = mesh(new PlaneGeometry(0.21, 0.28), sheetMat, [0.02, 0.699, 0.43], g); sh.rotation.set(-Math.PI / 2, 0, 0.12);
    const sh2 = mesh(new PlaneGeometry(0.21, 0.28), sheetMat, [-0.18, 0.6985, 0.47], g); sh2.rotation.set(-Math.PI / 2, 0, -0.2);
    for (let k = 0; k < 6; k++) mesh(new BoxGeometry(0.22, 0.008, 0.29), paper, [0.34 + (R() - 0.5) * 0.01, 0.703 + k * 0.009, 0.62 + (R() - 0.5) * 0.01], g).rotation.y = (R() - 0.5) * 0.08;
    const calcTex = keep(canvasTex(64, 96, (c) => {
      c.fillStyle = '#2B2A33'; c.fillRect(0, 0, 64, 96); c.fillStyle = '#B8D8C0'; c.fillRect(6, 6, 52, 18);
      for (let r = 0; r < 5; r++) for (let q = 0; q < 4; q++) { c.fillStyle = q === 3 ? '#FF8A4C' : '#E8E6EE'; c.fillRect(6 + q * 13.5, 30 + r * 12.5, 10, 9); }
    }, { color: true }));
    const calc = mesh(new RoundedBoxGeometry(0.1, 0.016, 0.15, 2, 0.006), mat({ map: calcTex, roughness: 0.5 }), [0.3, 0.705, 0.42], g); calc.rotation.y = -0.2; }
  { const g = set('pen', Rt.wrist); g.position.set(0, -0.1, 0.02);
    const p = mesh(new CylinderGeometry(0.005, 0.004, 0.14, 10), mat({ color: '#1B3A8A', roughness: 0.3, clearcoat: 1 }), [0, 0, 0.02], g); p.rotation.x = 1.1; }

  // Taxi: seated behind the wheel, seen through the windscreen
  const taxiTex = keep(canvasTex(128, 40, (c) => { c.fillStyle = '#FFD84D'; c.fillRect(0, 0, 128, 40); c.fillStyle = '#1B1530'; c.font = '900 28px sans-serif'; c.textAlign = 'center'; c.fillText('TAXI', 64, 31); }, { color: true }));
  const wheelGroup = (() => {
    const g = set('car');
    const seatMat = mat({ color: '#2E2B36', roughness: 0.75, bumpMap: twill, bumpScale: 0.5 });
    mesh(new RoundedBoxGeometry(0.5, 0.1, 0.46, 3, 0.04), seatMat, [0, 0.42, -0.02], g);
    const sb = mesh(new RoundedBoxGeometry(0.5, 0.62, 0.1, 3, 0.04), seatMat, [0, 0.8, -0.3], g); sb.rotation.x = -0.15;
    mesh(new RoundedBoxGeometry(0.26, 0.14, 0.08, 3, 0.03), seatMat, [0, 1.2, -0.38], g);
    // Body: lower shell, doors, bonnet, grille, lights, wheels
    mesh(new RoundedBoxGeometry(1.18, 0.36, 0.8, 4, 0.07), yellow, [0, 0.42, 0.78], g);
    mesh(new RoundedBoxGeometry(1.14, 0.08, 0.52, 4, 0.04), yellow, [0, 0.62, 0.9], g).rotation.x = 0.1;
    for (const s of [-1, 1]) {
      mesh(new RoundedBoxGeometry(0.05, 0.5, 1.2, 3, 0.02), yellow, [s * 0.58, 0.47, 0.1], g);
      mesh(new CylinderGeometry(0.22, 0.22, 0.16, 28), black, [s * 0.56, 0.22, 0.86], g).rotation.z = Math.PI / 2;
      mesh(new CylinderGeometry(0.12, 0.12, 0.17, 20), steel, [s * 0.56, 0.22, 0.86], g).rotation.z = Math.PI / 2;
      mesh(new TorusGeometry(0.068, 0.012, 8, 24), steel, [s * 0.38, 0.5, 1.18], g);
      mesh(new CircleGeometry(0.062, 24), mat({ color: '#FFFFFF', emissive: new Color('#FFF4D6'), emissiveIntensity: 1.1 }), [s * 0.38, 0.5, 1.182], g);
      beam(new Vector3(s * 0.56, 0.84, 0.66), new Vector3(s * 0.52, 1.6, 0.12), 0.026, yellow, g);
      beam(new Vector3(s * 0.56, 0.84, -0.42), new Vector3(s * 0.52, 1.6, -0.42), 0.026, yellow, g);
      const mirror = mesh(new RoundedBoxGeometry(0.09, 0.06, 0.03, 2, 0.01), black, [s * 0.66, 0.9, 0.6], g); mirror.rotation.y = s * 0.3;
    }
    const grille = keep(canvasTex(128, 32, (c) => { c.fillStyle = '#2B2A33'; c.fillRect(0, 0, 128, 32); c.fillStyle = '#4A4852'; for (let y = 4; y < 32; y += 7) c.fillRect(4, y, 120, 3); }, { color: true }));
    mesh(new PlaneGeometry(0.42, 0.1), mat({ map: grille, roughness: 0.4, metalness: 0.5 }), [0, 0.47, 1.182], g);
    mesh(new RoundedBoxGeometry(1.16, 0.06, 0.08, 2, 0.02), steel, [0, 0.28, 1.17], g);
    mesh(new RoundedBoxGeometry(1.1, 0.05, 0.64, 3, 0.02), yellow, [0, 1.62, -0.15], g);
    mesh(new RoundedBoxGeometry(0.34, 0.1, 0.12, 2, 0.02), mat({ map: taxiTex, emissive: new Color('#FFFFFF'), emissiveMap: taxiTex, emissiveIntensity: 0.3, roughness: 0.4 }), [0, 1.7, -0.12], g);
    const ws = mesh(new PlaneGeometry(1.06, 0.94), glass, [0, 1.22, 0.39], g); ws.rotation.x = -0.62; ws.castShadow = false;
    // Dashboard and wheel
    mesh(new RoundedBoxGeometry(1.08, 0.1, 0.26, 3, 0.04), mat({ color: '#24222B', roughness: 0.6, bumpMap: leather, bumpScale: 0.0008 }), [0, 0.8, 0.66], g);
    const w = group(g, [0, 0.87, 0.5]); w.rotation.x = -0.5;
    mesh(new TorusGeometry(0.155, 0.016, 12, 48), black, [0, 0, 0], w);
    mesh(new CylinderGeometry(0.045, 0.045, 0.04, 20), black, [0, 0, 0], w).rotation.x = Math.PI / 2;
    for (const a of [Math.PI / 2, -Math.PI / 2, Math.PI]) { const sp = mesh(new BoxGeometry(0.14, 0.02, 0.012), black, [Math.cos(a) * 0.08, Math.sin(a) * 0.08, 0], w); sp.rotation.z = a; }
    beam(new Vector3(0, 0.87, 0.5), new Vector3(0, 0.8, 0.64), 0.02, black, g);
    return w;
  })();
  { const g = set('cap', head); g.position.set(0, HC + 0.075, -0.005);
    const crown = mesh(new SphereGeometry(0.13, detail, 10, 0, Math.PI * 2, 0, Math.PI * 0.5), yellow, [0, 0, 0], g); crown.scale.set(0.98, 0.72, 1.06);
    const band = mesh(new CylinderGeometry(0.128, 0.13, 0.02, detail, 1, true), black, [0, 0.008, 0], g); band.scale.z = 1.06;
    const visor = mesh(new CylinderGeometry(0.09, 0.09, 0.008, detail, 1, false, -Math.PI / 2, Math.PI), black, [0, -0.002, 0.12], g); visor.scale.set(1, 1, 0.85); }

  // Health: stethoscope, clipboard, a patient monitor on a stand
  { const g = set('stetho', torso);
    const loop = mesh(new TorusGeometry(0.08, 0.009, 8, 30, Math.PI * 1.3), black, [0, 1.49, 0.02], g); loop.rotation.set(Math.PI / 2 + 0.3, 0, Math.PI * 0.85);
    for (const sx of [-1, 1]) { const a = mesh(new CylinderGeometry(0.008, 0.008, 0.15, 8), black, [sx * 0.035 + 0.012, 1.405, 0.114], g); a.rotation.set(-0.15, 0, sx * -0.42 + 0.05); }
    mesh(new SphereGeometry(0.012, 12, 8), steel, [0.018, 1.335, 0.125], g);
    const tube = mesh(new CylinderGeometry(0.008, 0.008, 0.1, 8), black, [0.03, 1.285, 0.128], g); tube.rotation.z = 0.2;
    const bell = mesh(new CylinderGeometry(0.032, 0.032, 0.014, 24), steel, [0.042, 1.225, 0.132], g); bell.rotation.x = Math.PI / 2; }
  { const g = set('clipboard', torso); g.position.set(-0.1, 1.2, 0.3); g.rotation.set(-0.55, 0.25, 0);
    mesh(new RoundedBoxGeometry(0.2, 0.27, 0.01, 2, 0.006), mat({ color: '#8A5A34', roughness: 0.6 }), [0, 0, 0], g);
    mesh(new PlaneGeometry(0.18, 0.23), paper, [0, -0.01, 0.0055], g);
    mesh(new BoxGeometry(0.08, 0.025, 0.015), steel, [0, 0.12, 0.008], g); }
  { const g = set('vitals'); g.position.set(-0.62, 0, 0.05);
    mesh(new CylinderGeometry(0.018, 0.018, 1.3, 12), steel, [0, 0.65, 0], g);
    for (let k = 0; k < 5; k++) { const a = (k / 5) * Math.PI * 2; const f = mesh(new BoxGeometry(0.025, 0.02, 0.22), steel, [Math.sin(a) * 0.1, 0.02, Math.cos(a) * 0.1], g); f.rotation.y = a; }
    const m = group(g, [0, 1.38, 0.02]); m.rotation.y = 0.45;
    mesh(new RoundedBoxGeometry(0.36, 0.26, 0.08, 3, 0.02), mat({ color: '#E9E7EE', roughness: 0.4 }), [0, 0, 0], m);
    mesh(new PlaneGeometry(0.3, 0.19), mat({ map: screens.vitals.tx, emissive: new Color('#FFFFFF'), emissiveMap: screens.vitals.tx, emissiveIntensity: 0.9 }), [0, 0, 0.041], m); }

  // Glasses (teaching, office)
  { const g = set('glasses', head); g.position.set(0, HC + 0.024, 0.124);
    for (const sx of [-1, 1]) mesh(new TorusGeometry(0.027, 0.0023, 8, 32), black, [sx * 0.046, 0, 0], g);
    mesh(new BoxGeometry(0.02, 0.003, 0.003), black, [0, 0.004, 0], g);
    for (const sx of [-1, 1]) { const a = mesh(new BoxGeometry(0.003, 0.003, 0.11), black, [sx * 0.073, 0.004, -0.055], g); a.rotation.y = sx * 0.12; } }
  // Teaching: a book in the right hand, pointing at a whiteboard
  { const g = set('book', Rt.wrist); g.position.set(0.025, -0.1, 0.02);
    mesh(new BoxGeometry(0.035, 0.2, 0.15), mat({ color: '#3B5BA9', roughness: 0.55 }), [0, 0, 0], g);
    mesh(new BoxGeometry(0.03, 0.19, 0.145), paper, [-0.004, 0, 0.004], g); }
  { const g = set('board'); g.position.set(-0.8, 0, -0.3); g.rotation.y = 0.35;
    const boardTex = keep(canvasTex(512, 320, (c, w, h) => {
      c.fillStyle = '#FDFDFB'; c.fillRect(0, 0, w, h);
      c.font = 'italic 700 36px "Bradley Hand", "Segoe Print", cursive'; c.fillStyle = '#1B3A8A';
      c.fillText('AI + You = ?', 30, 64);
      c.font = 'italic 600 26px "Bradley Hand", "Segoe Print", cursive'; c.fillStyle = '#B3261E';
      c.fillText('tasks → skills → jobs', 30, 112);
      c.strokeStyle = '#1B3A8A'; c.lineWidth = 3; c.beginPath(); c.moveTo(300, 280); c.lineTo(300, 150); c.moveTo(300, 280); c.lineTo(480, 280); c.stroke();
      c.strokeStyle = '#1F8A5B'; c.beginPath(); c.moveTo(305, 270); c.bezierCurveTo(360, 260, 400, 220, 470, 165); c.stroke();
      c.fillStyle = '#1B1530'; c.font = 'italic 600 22px cursive'; c.fillText('y = 0.42x', 40, 200); c.fillText('2027 ✓', 40, 250);
    }, { color: true }));
    mesh(new RoundedBoxGeometry(0.8, 0.52, 0.03, 2, 0.01), mat({ color: '#B9BCC8', roughness: 0.3, metalness: 0.8 }), [0, 1.3, 0], g);
    mesh(new PlaneGeometry(0.76, 0.48), mat({ map: boardTex, roughness: 0.25, clearcoat: 0.6 }), [0, 1.3, 0.016], g);
    mesh(new BoxGeometry(0.6, 0.02, 0.05), steel, [0, 1.03, 0.03], g);
    for (const sx of [-1, 1]) mesh(new BoxGeometry(0.025, 1.04, 0.025), steel, [sx * 0.38, 0.52, -0.02], g); }

  // Design and art: a beret
  { const g = set('beret', head); g.position.set(-0.02, HC + 0.11, -0.01);
    const b = mesh(new SphereGeometry(0.12, detail, 10), mat({ color: '#1C1B22', roughness: 0.9, bumpMap: weave, bumpScale: 0.5 }), [0, 0, 0], g); b.scale.set(1.05, 0.34, 1.05); b.rotation.z = 0.22;
    mesh(new SphereGeometry(0.01, 8, 6), black, [0.0, 0.045, 0], g); }
  // Film and photo: a camera in both hands, a softbox light
  { const g = set('camera', torso); g.position.set(0, 1.16, 0.33);
    mesh(new RoundedBoxGeometry(0.15, 0.09, 0.07, 2, 0.01), black, [0, 0, 0], g);
    const lens = mesh(new CylinderGeometry(0.035, 0.038, 0.08, 24), black, [0.015, -0.005, 0.07], g); lens.rotation.x = Math.PI / 2;
    mesh(new CircleGeometry(0.03, 24), mat({ color: '#3B2F7A', roughness: 0.05, metalness: 0.5, clearcoat: 1 }), [0.015, -0.005, 0.111], g);
    mesh(new BoxGeometry(0.03, 0.02, 0.03), black, [-0.05, 0.055, 0], g); }
  { const g = set('softbox'); g.position.set(-0.7, 0, -0.1);
    mesh(new CylinderGeometry(0.014, 0.014, 0.94, 10), black, [0, 0.79, 0], g);
    for (let k = 0; k < 3; k++) { const a = (k / 3) * Math.PI * 2 + 0.5; beam(new Vector3(0, 0.34, 0), new Vector3(Math.sin(a) * 0.24, 0.01, Math.cos(a) * 0.24), 0.01, black, g); }
    const box = group(g, [0, 1.5, 0.02]); box.rotation.set(0.12, 0.55, 0);
    mesh(new RoundedBoxGeometry(0.44, 0.44, 0.2, 3, 0.03), mat({ color: '#15141A', roughness: 0.8 }), [0, 0, -0.1], box);
    mesh(new BoxGeometry(0.04, 0.08, 0.12), black, [0, -0.24, -0.12], box);
    mesh(new PlaneGeometry(0.4, 0.4), mat({ color: '#FFFFFF', emissive: new Color('#FFF3E0'), emissiveIntensity: 0.9, roughness: 0.9 }), [0, 0, 0.002], box); }
  // Construction and trades
  { const g = set('hardhat', head); g.position.set(0, HC + 0.07, -0.005);
    const dome = mesh(new SphereGeometry(0.135, detail, 12, 0, Math.PI * 2, 0, Math.PI * 0.5), yellow, [0, 0, 0], g); dome.scale.set(1, 0.85, 1.08);
    mesh(new CylinderGeometry(0.165, 0.165, 0.01, detail), yellow, [0, 0, 0.012], g);
    const ridge = mesh(new BoxGeometry(0.022, 0.03, 0.26), yellow, [0, 0.105, 0], g); ridge.scale.y = 0.8; }
  { const g = set('vest', torso);
    const vp = [[0.16, 1.0], [0.163, 1.1], [0.168, 1.22], [0.182, 1.32], [0.19, 1.4], [0.184, 1.45], [0.14, 1.48]].map(([r, y]) => new Vector2(r, y));
    const v = mesh(new LatheGeometry(vp, detail * 2), orange, [0, 0, 0], g); v.scale.set(1.15, 1, 0.7);
    for (const y of [1.12, 1.27]) { const b = mesh(new TorusGeometry(0.168, 0.011, 6, detail * 2), reflect, [0, y, 0], g); b.rotation.x = Math.PI / 2; b.scale.set(1.15, 0.7, 1); } }
  { const g = set('wrench', Rt.wrist); g.position.set(0, -0.09, 0.03);
    mesh(new BoxGeometry(0.018, 0.2, 0.01), steel, [0, -0.06, 0], g);
    mesh(new TorusGeometry(0.02, 0.008, 6, 14, Math.PI * 1.5), steel, [0, -0.17, 0], g); }
  { const g = set('toolbox'); g.position.set(-0.46, 0, 0.18); g.rotation.y = 0.4;
    mesh(new RoundedBoxGeometry(0.36, 0.2, 0.18, 3, 0.015), mat({ color: '#D7263D', roughness: 0.35, clearcoat: 0.8 }), [0, 0.1, 0], g);
    mesh(new BoxGeometry(0.2, 0.02, 0.02), black, [0, 0.24, 0], g);
    for (const sx of [-1, 1]) mesh(new BoxGeometry(0.02, 0.05, 0.02), black, [sx * 0.1, 0.215, 0], g); }
  { const g = set('cone'); g.position.set(0.48, 0, 0.12);
    mesh(new BoxGeometry(0.26, 0.025, 0.26), orange, [0, 0.012, 0], g);
    mesh(new ConeGeometry(0.1, 0.38, 24), orange, [0, 0.21, 0], g);
    mesh(new CylinderGeometry(0.058, 0.072, 0.06, 24), reflect, [0, 0.21, 0], g); }
  // Food: whites, a chef's hat, a counter with a stove and a pan
  { const g = set('toque', head); g.position.set(0, HC + 0.1, -0.01);
    mesh(new CylinderGeometry(0.11, 0.105, 0.08, detail), white, [0, 0, 0], g);
    const puff = mesh(new SphereGeometry(0.13, detail, 12), white, [0, 0.1, 0], g); puff.scale.set(1, 0.72, 1); }
  { const g = set('counter');
    mesh(new RoundedBoxGeometry(1.3, 0.88, 0.5, 3, 0.02), mat({ color: '#E3E6EA', roughness: 0.3, metalness: 0.75 }), [0, 0.44, 0.48], g);
    for (const x of [-0.325, 0, 0.325]) mesh(new BoxGeometry(0.006, 0.74, 0.004), dark, [x, 0.46, 0.732], g);
    mesh(new BoxGeometry(1.26, 0.006, 0.004), dark, [0, 0.84, 0.732], g);
    for (const x of [-0.49, -0.16, 0.16, 0.49]) mesh(new CylinderGeometry(0.008, 0.008, 0.16, 10), steel, [x + (x < 0 ? 0.13 : -0.13), 0.62, 0.745], g);
    mesh(new BoxGeometry(1.3, 0.08, 0.02), black, [0, 0.04, 0.72], g);
    mesh(new RoundedBoxGeometry(1.34, 0.04, 0.54, 3, 0.01), mat({ color: '#2B2A33', roughness: 0.25, clearcoat: 1 }), [0, 0.9, 0.48], g);
    mesh(new TorusGeometry(0.09, 0.008, 8, 32), mat({ color: '#FF5A1F', emissive: new Color('#FF4A10'), emissiveIntensity: 1.2 }), [0.22, 0.922, 0.5], g).rotation.x = Math.PI / 2;
    const pan = group(g, [0.22, 0.935, 0.5]);
    mesh(new CylinderGeometry(0.12, 0.1, 0.035, 32, 1, true), mat({ color: '#2B2A33', roughness: 0.3, metalness: 0.8, side: DoubleSide }), [0, 0.0175, 0], pan);
    mesh(new CircleGeometry(0.1, 32), mat({ color: '#2B2A33', roughness: 0.3, metalness: 0.8 }), [0, 0.002, 0], pan).rotation.x = -Math.PI / 2;
    for (let k = 0; k < 7; k++) mesh(new SphereGeometry(0.022, 10, 8), mat({ color: ['#E03A2F', '#3FA34D', '#F2C14E'][k % 3], roughness: 0.5, clearcoat: 0.5 }), [(R() - 0.5) * 0.12, 0.02, (R() - 0.5) * 0.12], pan);
    beam(new Vector3(0.2, 0.955, 0.38), new Vector3(0.19, 0.97, 0.22), 0.012, black, g);
    mesh(new RoundedBoxGeometry(0.3, 0.02, 0.2, 2, 0.008), wood, [-0.2, 0.93, 0.42], g);
    for (let k = 0; k < 4; k++) mesh(new CylinderGeometry(0.018, 0.018, 0.012, 14), mat({ color: '#F08A24', roughness: 0.5 }), [-0.26 + k * 0.03, 0.946, 0.42], g).rotation.z = Math.PI / 2; }
  // Farming: straw hat, a crate of vegetables, crops
  { const g = set('straw', head); g.position.set(0, HC + 0.08, -0.005);
    const straw = mat({ color: '#D9B56A', roughness: 0.9, bumpMap: weave, bumpScale: 0.001 });
    mesh(new CylinderGeometry(0.24, 0.25, 0.01, detail * 2), straw, [0, 0, 0], g);
    const crown = mesh(new CylinderGeometry(0.1, 0.125, 0.09, detail), straw, [0, 0.045, 0], g); crown.scale.z = 1.05;
    mesh(new CylinderGeometry(0.126, 0.127, 0.02, detail, 1, true), mat({ color: '#7C3AED' }), [0, 0.012, 0], g); }
  { const g = set('crate'); g.position.set(-0.46, 0, 0.2); g.rotation.y = 0.3;
    for (let k = 0; k < 3; k++) for (const sz of [-1, 1]) mesh(new BoxGeometry(0.4, 0.05, 0.015), wood, [0, 0.04 + k * 0.07, sz * 0.13], g);
    for (const sx of [-1, 1]) mesh(new BoxGeometry(0.015, 0.2, 0.27), wood, [sx * 0.2, 0.1, 0], g);
    for (let k = 0; k < 12; k++) mesh(new SphereGeometry(0.04, 12, 10), mat({ color: ['#E03A2F', '#F08A24', '#7BB661'][k % 3], roughness: 0.45, clearcoat: 0.6 }), [(R() - 0.5) * 0.3, 0.2 + R() * 0.03, (R() - 0.5) * 0.18], g); }
  { const g = set('plants'); g.position.set(0.5, 0, 0.0);
    const leaf = mat({ color: '#4E9A3F', roughness: 0.6, side: DoubleSide });
    for (let k = 0; k < 5; k++) {
      const p = group(g, [(k % 2) * 0.16 - 0.08, 0, -0.2 + k * 0.1]);
      for (let j = 0; j < 5; j++) { const l = mesh(new ConeGeometry(0.03, 0.32 + R() * 0.15, 4), leaf, [0, 0.16, 0], p); l.rotation.set((R() - 0.5) * 0.6, j, (R() - 0.5) * 0.6); }
    } }

  // Each role: the place, shirt colour, what it shows, how the arms work and where the eyes go.
  const ROLES = {
    default: { scene: 'stand', shirt: '#E4EBF2', show: [], pose: 'relaxed' },
    tech: { scene: 'desk', screen: 'code', shirt: '#D6E3F0', show: ['desk', 'keyboard'], pose: 'type', gaze: [-0.55, 0.12] },
    creative: { scene: 'desk', screen: 'design', shirt: '#FF7A59', show: ['desk', 'minikey', 'pentab', 'stylus', 'beret'], pose: 'draw', gaze: [-0.55, 0.1] },
    office: { scene: 'desk', screen: 'sheet', shirt: '#BFD4F2', show: ['desk', 'papers', 'pen', 'glasses'], pose: 'write', gaze: [-0.05, 0.42] },
    driver: { scene: 'car', shirt: '#F2F0EA', show: ['car', 'cap'], pose: 'drive', gaze: [0, 0.02] },
    health: { scene: 'clinic', shirt: '#3FA7B8', show: ['stetho', 'clipboard', 'vitals'], pose: 'clip', gaze: [-0.1, 0.25] },
    teacher: { scene: 'side', shirt: '#4C6FAE', show: ['glasses', 'book', 'board'], pose: 'point', gaze: [-0.55, 0] },
    media: { scene: 'clinic', shirt: '#1F1D29', show: ['camera', 'softbox'], pose: 'hold' },
    trades: { scene: 'stand', shirt: '#5C6B7A', show: ['hardhat', 'vest', 'wrench', 'toolbox', 'cone'], pose: 'relaxed' },
    chef: { scene: 'kitchen', shirt: '#F4F2EE', show: ['toque', 'counter'], pose: 'cook', gaze: [0.15, 0.4] },
    farm: { scene: 'stand', shirt: '#A4462E', show: ['straw', 'crate', 'plants'], pose: 'relaxed' },
  };
  // Camera framing for each place: where it looks, its height and distance.
  const FRAME = {
    stand: { x: 0.17, y: 0.98, cy: 1.17, d: 5.2 },
    side: { x: -0.28, y: 0.95, cy: 1.15, d: 5.6 },
    clinic: { x: -0.1, y: 0.95, cy: 1.15, d: 5.5 },
    desk: { x: -0.02, y: 0.8, cy: 1.55, d: 5.3 },
    car: { x: 0, y: 0.92, cy: 2.0, d: 5.5 },
    kitchen: { x: 0.05, y: 1.0, cy: 1.75, d: 5.2 },
  };
  // Arm targets per pose: [shoulder z, shoulder x, elbow x, wrist twist] for the arm on side s.
  const POSE = {
    relaxed: (s) => [s * 0.09 + Math.sin(t * 1.3 + (s > 0 ? 1 : 0)) * 0.02, 0, -0.18, 0],
    hold: (s) => [-s * 0.16, -0.32, -1.25, 0],
    type: (s) => [-s * 0.12, -0.34, -1.12 + Math.max(0, Math.sin(t * 13 + s * 1.7)) * 0.07, -s * 1.3],
    draw: (s) => (s > 0 ? [-0.1, -0.36 + Math.sin(t * 2.1) * 0.05, -1.08 + Math.sin(t * 2.9) * 0.06, -1.1] : [0.12, -0.34, -1.12, 1.3]),
    write: (s) => (s > 0 ? [-0.08, -0.36, -1.08 + Math.sin(t * 9) * 0.025, -1.2] : [0.16, -0.32, -1.15, 1.3]),
    drive: (s) => [-s * 0.1 + Math.sin(t * 0.6) * 0.04, -0.95, -0.55, -s * 0.5],
    clip: (s) => (s < 0 ? [0.08, -0.55, -1.45, 0.6] : [s * 0.09, 0, -0.18, 0]),
    point: (s) => (s < 0 ? [-1.12 + Math.sin(t * 1.5) * 0.05, -0.35, -0.22, 0] : [0.06, -0.15, -0.75, 0]),
    cook: (s) => (s > 0 ? [-0.02, -0.2, -0.75 + Math.sin(t * 3) * 0.06, 0] : [0.06, -0.22, -0.78, 0]),
  };

  const shirtFrom = new Color(), shirtTo = new Color('#E4EBF2');
  let role = 'default', roleAt = -10, sceneName = 'stand';
  const popIn = [];
  let liveScreens = [];
  /** Go to a kind of work. The place and pieces pop in with a puff of sparks. */
  function setRole(name) {
    const next = ROLES[name] ? name : 'default';
    if (next === role && roleAt > 0) return;
    const r = ROLES[next];
    for (const list of Object.values(sets)) for (const g of list) g.visible = false;
    const professional = ['default', 'tech', 'office', 'teacher'].includes(next);
    for (const part of professionalParts) part.visible = professional;
    for (const part of casualParts) part.visible = !professional;
    popIn.length = 0;
    for (const n of r.show) for (const g of sets[n]) { g.visible = true; popIn.push(g); }
    shirtFrom.copy(shirt.color); shirtTo.set(r.shirt);
    sceneName = r.scene;
    liveScreens = [];
    if (r.screen) { monitorScreen.map = screens[r.screen].tx; monitorScreen.emissiveMap = screens[r.screen].tx; monitorScreen.needsUpdate = true; liveScreens.push(screens[r.screen]); }
    if (r.show.includes('vitals')) liveScreens.push(screens.vitals);
    for (const s of liveScreens) s.draw();
    role = next; roleAt = t;
    ring.visible = r.scene !== 'car';
    if (still) { shirt.color.copy(shirtTo); for (const g of popIn) g.scale.setScalar(1); sit = r.scene === 'desk' || r.scene === 'car' ? 1 : 0; return; }
    for (let k = 0; k < (mobile ? 24 : 48); k++) puff();
  }

  // Floor: a soft shadow and a ring that lights up in the tint
  const shadowFloor = new Mesh(new PlaneGeometry(4, 4), new ShadowMaterial({ opacity: 0.2 }));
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
  disposables.push(shadowFloor.geometry, shadowFloor.material, ring.geometry, ring.material, scan.geometry, scan.material, scanFill.geometry, scanFill.material, env, key.shadow);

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
  const bodyTop = () => 2.02 - SIT * sit, bodyBottom = () => 0.08 + 0.42 * sit;
  const spark = () => {
    if (!N) return;
    const s = sNext; sNext = (sNext + 1) % N;
    const lo = bodyBottom(), hi = bodyTop();
    sPos.set([shared.uSplit.value, lo + Math.random() * (hi - lo), (Math.random() - 0.2) * 0.25], s * 3);
    sVel.set([0.15 + Math.random() * 0.35, 0.1 + Math.random() * 0.5, (Math.random() - 0.3) * 0.3], s * 3);
    sLife[s] = 1;
  };
  const puff = () => {
    if (!N) return;
    const s = sNext; sNext = (sNext + 1) % N;
    const a = Math.random() * Math.PI * 2, y = 0.2 + Math.random() * 1.5;
    sPos.set([Math.cos(a) * 0.4, y, Math.sin(a) * 0.3 + 0.2], s * 3);
    sVel.set([Math.cos(a) * 0.4, 0.3 + Math.random() * 0.4, Math.sin(a) * 0.3], s * 3);
    sLife[s] = 0.8;
  };

  // Camera framing and pointer
  const pointer = new Vector2(), look = new Vector2();
  const onPointer = (e) => pointer.set((e.clientX / window.innerWidth) * 2 - 1, (e.clientY / window.innerHeight) * 2 - 1);
  if (!still) window.addEventListener('pointermove', onPointer, { passive: true });
  let narrow = false;
  const camPos = new Vector3(), camLook = new Vector3(), camInit = { done: false };
  const frameTarget = () => {
    const f = FRAME[sceneName];
    const d = f.d * (narrow ? 1.14 : 1), x = narrow ? f.x * 0.6 : f.x;
    return [new Vector3(x, f.cy, d), new Vector3(x, f.y, 0)];
  };
  const placeCamera = (k) => {
    const [p, l] = frameTarget();
    if (!camInit.done || k >= 1) { camPos.copy(p); camLook.copy(l); camInit.done = true; } else { camPos.lerp(p, k); camLook.lerp(l, k); }
    camera.position.copy(camPos);
    camera.lookAt(camLook);
  };
  const size = () => {
    const w = canvas.clientWidth || 400, h = canvas.clientHeight || 500;
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    narrow = camera.aspect < 0.8;
    camera.updateProjectionMatrix();
    placeCamera(1);
  };
  let sit = 0, t = 0;
  size();
  const ro = new ResizeObserver(size);
  ro.observe(canvas);

  let last = performance.now(), raf = 0, running = false, visible = true;
  let seam = { from: HIDDEN, to: HIDDEN, t0: 0, scanAt: -10, dur: 1.6 };
  let glitchUntil = 0, nextGlitch = 2.8, blinkAt = 1.5, waveUntil = 2.4, target = 0, happyFrom = -1, token = 0, screenAt = 0;
  const SCAN = 1.3;

  function pose() {
    const r = ROLES[role];
    const k = still ? 1 : 0.1;
    // Sit down at a desk or in a car, stand anywhere else.
    const sitT = r.scene === 'desk' || r.scene === 'car' ? 1 : 0;
    sit += (sitT - sit) * (still ? 1 : 0.08);
    body.position.y = -SIT * sit;
    for (let i = 0; i < 2; i++) { hips[i].rotation.x = -1.5 * sit; knees[i].rotation.x = 1.5 * sit; }
    // Breathing, a relaxed sway, and the head following the pointer or the work.
    const breath = Math.sin(t * 2.1);
    torso.scale.set(1 + breath * 0.004, 1 + breath * 0.006, 1 + breath * 0.008);
    torso.position.y = breath * 0.002;
    const standing = r.scene === 'stand';
    root.rotation.y = standing ? look.x * 0.28 + Math.sin(t * 0.5) * 0.04 : look.x * 0.05;
    root.rotation.z = standing ? Math.sin(t * 0.7) * 0.008 : 0;
    hips[0].rotation.z = 0.02 * (1 - sit); hips[1].rotation.z = -0.035 * (1 - sit);
    // At work the eyes go to the work, with a glance at us now and then.
    const glance = r.gaze && Math.sin(t * 0.45) > 0.82;
    const gy = r.gaze && !glance ? r.gaze[0] : look.x * 0.42;
    const gx = r.gaze && !glance ? r.gaze[1] : look.y * 0.2;
    head.rotation.y += (gy - head.rotation.y) * k;
    head.rotation.x += (gx + Math.sin(t * 1.1) * 0.015 - head.rotation.x) * k;
    head.rotation.z = Math.sin(t * 0.8) * 0.025;
    const b = t > blinkAt ? Math.min(1, (t - blinkAt) / 0.16) : 0;
    const closed = Math.sin(b * Math.PI);
    for (const l of lids) l.rotation.x = -0.75 + closed * 1.7;
    if (b >= 1) blinkAt = t + 2 + Math.random() * 3.5;
    // Arms, eased between poses. A wave hello at the start.
    const w = t < waveUntil && role === 'default' ? Math.min(1, t / 0.45) * Math.min(1, (waveUntil - t) / 0.45) : 0;
    for (const a of arms) {
      const [zT, xT, eT, twist] = POSE[r.pose](a.s);
      a.shoulder.rotation.z += (zT + (a.s > 0 ? w * 2.55 : 0) - a.shoulder.rotation.z) * (w ? 1 : k);
      a.shoulder.rotation.x += (xT - a.shoulder.rotation.x) * k;
      a.elbow.rotation.x += (eT * (a.s > 0 ? 1 - w : 1) - a.elbow.rotation.x) * (w ? 1 : k);
      a.elbow.rotation.z = a.s > 0 ? w * (0.5 + Math.sin(t * 11) * 0.35) : 0;
      a.wrist.rotation.y += (twist - a.wrist.rotation.y) * k;
      a.fingers.rotation.z = (r.pose === 'drive' || r.pose === 'cook' || r.pose === 'clip' ? 1.1 : 0.12) * -a.s;
    }
    wheelGroup.rotation.z = Math.sin(t * 0.6) * 0.12;
    // A new outfit: the shirt colour blends over and the pieces pop in.
    const rp = Math.min(1, (t - roleAt) / 0.5);
    shirt.color.lerpColors(shirtFrom, shirtTo, still ? 1 : rp);
    for (const g of popIn) g.scale.setScalar(still ? 1 : Math.max(0.001, easeOutBack(rp)));
    const hp = happyFrom >= 0 ? (t - happyFrom) / 1.2 : 2;
    body.position.y += sit < 0.5 && hp >= 0 && hp < 1 ? Math.abs(Math.sin(hp * Math.PI * 3)) * 0.05 * (1 - hp) : 0;
  }

  function frame(now) {
    const dt = Math.min(0.05, (now - last) / 1000);
    last = now; t += dt;
    shared.uTime.value = t;
    look.lerp(pointer, 0.06);
    pose();
    placeCamera(0.06);
    if (liveScreens.length && t > screenAt) { for (const s of liveScreens) s.draw(); screenAt = t + 0.09; }
    // Before any job: a short glitch now and then, a preview of what is coming.
    if (target === 0 && t > nextGlitch) { glitchUntil = t + 0.3; nextGlitch = t + 3.5 + Math.random() * 3; }
    shared.uGlitch.value = t < glitchUntil ? 1 : 0;
    // Scanner: sweeps from above the head to the feet, then the seam moves.
    const sp = (t - seam.scanAt) / SCAN;
    if (sp >= 0 && sp <= 1) {
      const top = bodyTop() + 0.16, bottom = bodyBottom() - 0.05;
      const y = top - easeInOut(sp) * (top - bottom);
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
    if (still) { if (on) { pose(); placeCamera(1); renderer.render(scene, camera); } return; }
    if (on === running) return;
    running = on;
    if (on) { last = performance.now(); raf = requestAnimationFrame(frame); } else cancelAnimationFrame(raf);
  }
  const onVis = () => play(visible && !document.hidden);
  document.addEventListener('visibilitychange', onVis);
  if (still) waveUntil = 0;
  play(true);

  /** Scan, then move the seam so `share`% of the body is machine. Returns ms until the change lands. */
  function setShare(share, tone = 'ai') {
    target = Math.max(0, Math.min(100, share || 0)) / 100;
    shared.uTint.value.copy(TINT[tone] || TINT.ai);
    const to = target === 0 ? HIDDEN : LEFT + (RIGHT - LEFT) * target;
    if (still) { shared.uSplit.value = to; pose(); placeCamera(1); renderer.render(scene, camera); return 0; }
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
