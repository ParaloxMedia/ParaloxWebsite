// Hero robots in 3D: PAX (big) and Tatix (small), each playing its looping wave.
// Loaded on demand from Hero, so three.js stays out of the main bundle.
import {
  WebGLRenderer, Scene, PerspectiveCamera, PMREMGenerator, DirectionalLight, HemisphereLight,
  AnimationMixer, Clock, MeshBasicMaterial, AdditiveBlending, SRGBColorSpace, ACESFilmicToneMapping, MathUtils,
} from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';

// Same layout as the 2D duo: PAX on the left, Tatix on the right, waving with their outer hands.
// Fitted to the wave's full reach (PAX: x -0.53..0.26, 1.21 tall; Tatix: x -0.20..0.42 before scaling).
const BOTS = [
  { url: '/models/pax.glb', x: -0.16, scale: 1, yaw: 0.14, delay: 0 },
  { url: '/models/tatix.glb', x: 0.34, scale: 0.8, yaw: -0.2, delay: 0.7 },
];
const VIEW_H = 1.3; // world height in view
const FOV = 18;

/**
 * @param {{ over: HTMLCanvasElement, under?: HTMLCanvasElement, getSpot?: () => number }} opts
 * over: the normal render. under: optional "system view" x-ray, drawn only while the spotlight is open.
 * Resolves once the first frame is drawn, with a dispose function.
 */
export async function mountBots({ over, under, getSpot = () => 0 }) {
  const renderer = new WebGLRenderer({ canvas: over, alpha: true, antialias: true, powerPreference: 'high-performance' });
  renderer.setClearColor(0x000000, 0);
  renderer.outputColorSpace = SRGBColorSpace;
  renderer.toneMapping = ACESFilmicToneMapping;
  renderer.toneMappingExposure = 0.95;

  const scene = new Scene();
  const pmrem = new PMREMGenerator(renderer);
  const env = pmrem.fromScene(new RoomEnvironment(), 0.04);
  scene.environment = env.texture;
  scene.environmentIntensity = 0.75;

  const key = new DirectionalLight(0xffffff, 1.7); key.position.set(-1.6, 2.6, 3);
  const rim = new DirectionalLight(0x8b5cf6, 2.6); rim.position.set(2.2, 1.6, -2.4);
  const rim2 = new DirectionalLight(0xa78bfa, 1.4); rim2.position.set(-2.4, 1.2, -2);
  scene.add(key, rim, rim2, new HemisphereLight(0xd9ccff, 0x1a1030, 0.45));

  const camera = new PerspectiveCamera(FOV, 1, 0.1, 50);
  const cy = VIEW_H / 2 - 0.015;
  camera.position.set(0, cy, (VIEW_H / 2) / Math.tan(MathUtils.degToRad(FOV / 2)));
  camera.lookAt(0, cy, 0);

  const loader = new GLTFLoader();
  const gltfs = await Promise.all(BOTS.map((b) => loader.loadAsync(b.url)));
  const mixers = gltfs.map((g, i) => {
    const b = BOTS[i], root = g.scene;
    root.position.x = b.x; root.scale.setScalar(b.scale); root.rotation.y = b.yaw;
    root.traverse((o) => { if (o.isMesh) o.frustumCulled = false; }); // skinned bounds don't follow the wave
    scene.add(root);
    const mixer = new AnimationMixer(root);
    const action = mixer.clipAction(g.animations[0]);
    action.play();
    mixer.setTime(b.delay);
    return mixer;
  });

  // X-ray pass: a violet silhouette with its wireframe on top, like the old line-art exposure.
  let xr = null;
  if (under) {
    xr = new WebGLRenderer({ canvas: under, alpha: true, antialias: true });
    xr.setClearColor(0x000000, 0);
    xr.autoClear = false;
    xr.fill = new MeshBasicMaterial({ color: 0x3b2380, transparent: true, opacity: 0.9 });
    xr.wire = new MeshBasicMaterial({ color: 0xc9b5ff, wireframe: true, transparent: true, opacity: 0.22, blending: AdditiveBlending, depthWrite: false });
  }

  const size = () => {
    const w = over.clientWidth, h = over.clientHeight;
    if (!w || !h) return;
    const dpr = Math.min(window.devicePixelRatio || 1, 1.75);
    renderer.setPixelRatio(dpr); renderer.setSize(w, h, false);
    if (xr) { xr.setPixelRatio(Math.min(dpr, 1.25)); xr.setSize(w, h, false); }
    camera.aspect = w / h; camera.updateProjectionMatrix();
  };
  size();
  const ro = new ResizeObserver(size); ro.observe(over);

  let visible = true, xrDrawn = false;
  const io = new IntersectionObserver(([e]) => { visible = e.isIntersecting; }, { threshold: 0 });
  io.observe(over);

  const draw = () => {
    renderer.render(scene, camera);
    if (!xr) return;
    if (getSpot() > 0.01) {
      xr.clear();
      scene.overrideMaterial = xr.fill; xr.render(scene, camera);
      scene.overrideMaterial = xr.wire; xr.render(scene, camera);
      scene.overrideMaterial = null;
      xrDrawn = true;
    } else if (xrDrawn) { xr.clear(); xrDrawn = false; }
  };

  const clock = new Clock();
  let raf = 0;
  const loop = () => {
    raf = requestAnimationFrame(loop);
    const dt = Math.min(clock.getDelta(), 0.05);
    if (!visible || document.hidden) return;
    for (const m of mixers) m.update(dt);
    draw();
  };
  draw();
  raf = requestAnimationFrame(loop);

  return () => {
    cancelAnimationFrame(raf); ro.disconnect(); io.disconnect();
    for (const m of mixers) m.stopAllAction();
    scene.traverse((o) => {
      if (!o.isMesh) return;
      o.geometry.dispose();
      for (const mat of [].concat(o.material)) {
        for (const v of Object.values(mat)) if (v && v.isTexture) v.dispose();
        mat.dispose();
      }
    });
    env.dispose(); pmrem.dispose(); renderer.dispose();
    if (xr) { xr.fill.dispose(); xr.wire.dispose(); xr.dispose(); }
  };
}
