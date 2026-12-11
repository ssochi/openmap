// Viewer entry point. URL parameters:
//   ?map=<name>            view maps/<name>.js
//   ?gallery=<prefix>      asset gallery (all assets whose name starts with prefix)
//   ?example=<name>        view examples/<name>.js (modeler showcases)
//   &cam=x,y,z &look=x,y,z &fov=50      camera
//   &preset=day|morning|sunset|overcast  &time=<seconds> (wind phase)
//   &shot=1                render one still frame, then set window.__ready (used by tools/shot.mjs)
import {
  ACESFilmicToneMapping, Box3, CanvasTexture, CircleGeometry, Clock, Color, Mesh, MeshToonMaterial, NoToneMapping,
  PCFShadowMap, PerspectiveCamera, SRGBColorSpace, Scene, Sprite, SpriteMaterial, Vector3, WebGLRenderer,
} from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { Environment } from '../render/environment.js';
import { ramps, windUniforms } from '../render/materials.js';
import { polyToObject } from '../render/build.js';
import { buildAsset, listAssets } from '../assets/index.js';

const params = new URLSearchParams(location.search);
const num3 = (key) => (params.has(key) ? params.get(key).split(',').map(Number) : null);
const SHOT = params.has('shot');
if (SHOT) document.body.classList.add('shot');
const hud = document.getElementById('hud');
const showError = (e) => {
  const el = document.getElementById('err');
  el.style.display = 'block';
  el.textContent += `${e && e.stack ? e.stack : e}\n`;
  console.error(e);
};
window.addEventListener('error', (e) => showError(e.error || e.message));
window.addEventListener('unhandledrejection', (e) => showError(e.reason));

const renderer = new WebGLRenderer({ antialias: true, preserveDrawingBuffer: SHOT });
renderer.setPixelRatio(SHOT ? 1 : Math.min(devicePixelRatio, 2));
renderer.setSize(innerWidth, innerHeight);
renderer.outputColorSpace = SRGBColorSpace;
renderer.toneMapping = NoToneMapping;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = PCFShadowMap;
document.body.appendChild(renderer.domElement);

const scene = new Scene();
const camera = new PerspectiveCamera(Number(params.get('fov') || 50), innerWidth / innerHeight, 0.3, 4000);
const controls = new OrbitControls(camera, renderer.domElement);
controls.enableDamping = true;
controls.maxPolarAngle = Math.PI * 0.495;

const ctx = { scene, camera, controls, renderer, params, env: null, update: null, hud, ready: null };

function label(text) {
  const c = document.createElement('canvas');
  const g = c.getContext('2d');
  g.font = '600 28px system-ui, sans-serif';
  c.width = Math.ceil(g.measureText(text).width) + 20;
  c.height = 40;
  g.font = '600 28px system-ui, sans-serif';
  g.fillStyle = 'rgba(255,255,255,0.85)';
  g.fillRect(0, 0, c.width, c.height);
  g.fillStyle = '#123';
  g.textBaseline = 'middle';
  g.fillText(text, 10, 21);
  const tex = new CanvasTexture(c);
  tex.colorSpace = SRGBColorSpace;
  const s = new Sprite(new SpriteMaterial({ map: tex, depthTest: false, fog: false }));
  s.scale.set(c.width / 40, 1, 1);
  s.renderOrder = 10;
  return s;
}

/** Lay out labelled PolyMeshes in rows on a flat ground. items: [{ label, mesh }] */
function showGallery(items, title) {
  ctx.env = new Environment(scene, { preset: params.get('preset') || 'day', fogNear: 200, fogFar: 2000, shadowRange: 40 });
  const perRow = Number(params.get('cols')) || Math.ceil(Math.sqrt(items.length * 1.8));
  const box = new Box3();
  const all = new Box3();
  const size = new Vector3();
  const entries = items.map((item) => {
    const obj = polyToObject(item.mesh);
    box.setFromObject(obj);
    const text = label(item.label);
    text.visible = params.get('labels') !== '0';
    return { obj, text, size: box.getSize(new Vector3()) };
  });
  const widths = entries.map((e) => Math.max(e.size.x, e.size.z)).sort((a, b) => a - b);
  const labelH = Math.min(Math.max(widths[widths.length >> 1] * 0.17, 0.05), 0.8);
  // Lay out row by row; each row is as deep as its deepest model so rows never overlap.
  let z = 0;
  for (let r = 0; r * perRow < entries.length; r++) {
    const row = entries.slice(r * perRow, (r + 1) * perRow);
    const depth = Math.max(...row.map((e) => e.size.z));
    if (r > 0) z += Math.max(...row.map((e) => e.size.y)) * 0.45; // tall models must not hide the labels behind them
    let x = 0;
    for (const e of row) {
      e.text.scale.multiplyScalar(labelH);
      const w = Math.max(e.size.x, e.size.z, e.text.scale.x) + labelH * 0.8;
      e.obj.position.set(x + w / 2, 0, z + depth / 2);
      e.text.position.set(x + w / 2, labelH * 0.6, z + depth / 2 + e.size.z / 2 + labelH * 1.4);
      scene.add(e.obj, e.text);
      all.expandByObject(e.obj);
      all.expandByPoint(e.text.position);
      x += w;
    }
    z += depth + labelH * 4.5;
  }
  const rows = Math.ceil(entries.length / perRow);
  const center = all.getCenter(new Vector3());
  all.getSize(size);
  const ground = new Mesh(
    new CircleGeometry(Math.max(size.x, size.z) * 1.5 + 30, 64),
    new MeshToonMaterial({ color: new Color('#86b256'), gradientMap: ramps().soft }),
  );
  ground.rotation.x = -Math.PI / 2;
  ground.position.set(center.x, 0, center.z);
  ground.receiveShadow = true;
  scene.add(ground);
  camera.fov = Number(params.get('fov') || 30);
  camera.updateProjectionMatrix();
  const tanH = Math.tan((camera.fov * Math.PI) / 360);
  // Frame the whole gallery: back the camera off along a fixed direction until every corner
  // of the bounding box projects inside the view.
  const pitch = rows > 1 ? 0.6 : 0.3;
  const dir = new Vector3(0.12, pitch, 1).normalize();
  const target = new Vector3(center.x, center.y * 0.9, center.z);
  const corners = [];
  for (const cx of [all.min.x, all.max.x]) for (const cy of [0, all.max.y]) for (const cz of [all.min.z, all.max.z]) corners.push(new Vector3(cx, cy, cz));
  let dist = Math.max(size.x, size.y, size.z, 0.2);
  for (let i = 0; i < 40; i++) {
    camera.position.copy(target).addScaledVector(dir, dist);
    camera.lookAt(target);
    camera.updateMatrixWorld();
    const fits = corners.every((c) => { const p = c.clone().project(camera); return Math.abs(p.x) < 0.94 && Math.abs(p.y) < 0.9 && p.z < 1; });
    if (fits) break;
    dist *= 1.12;
  }
  controls.target.copy(target);
  ctx.env.setShadowRange(Math.max(size.x, size.z, size.y) * 0.75 + 4);
  ctx.focus = center;
  hud.innerHTML = `<b>${title}</b> &middot; ${items.length} models`;
}

async function start() {
  if (params.has('map')) {
    const { showMap } = await import('./mapView.js');
    await showMap(ctx, params.get('map'));
  } else if (params.has('example')) {
    const mods = import.meta.glob('../../examples/*.js');
    const mod = await mods[`../../examples/${params.get('example')}.js`]();
    showGallery(await mod.default(), `example: ${params.get('example')}`);
  } else {
    const prefix = params.get('gallery') || '';
    // ?n=3 shows seeds 1..3; ?seeds=4,9 shows exactly those seeds.
    const seeds = params.has('seeds')
      ? params.get('seeds').split(',').map(Number)
      : Array.from({ length: Number(params.get('n') || 3) }, (_, i) => i + 1);
    const items = [];
    for (const a of listAssets(prefix)) {
      for (const s of seeds) items.push({ label: `${a.name} #${s}`, mesh: buildAsset(a.name, { seed: s }) });
    }
    showGallery(items, `assets: ${prefix || 'all'}`);
    hud.innerHTML += '<br/>' + [...new Set(listAssets().map((a) => a.category))].map((c) => `<a href="?gallery=${c}">${c}</a>`).join('');
  }
  const cam = num3('cam'), look = num3('look');
  if (cam) camera.position.set(...cam);
  if (look) controls.target.set(...look);
  controls.update();

  const clock = new Clock();
  const fixedTime = params.has('time') ? Number(params.get('time')) : null;
  let frame = 0;
  const tick = () => {
    const dt = clock.getDelta();
    windUniforms.uTime.value = fixedTime ?? windUniforms.uTime.value + dt;
    controls.update();
    if (ctx.update) ctx.update(dt);
    if (ctx.env) ctx.env.update(camera, ctx.focus || controls.target);
    renderer.render(scene, camera);
    frame++;
    if (SHOT && frame >= 3 && (!ctx.ready || ctx.ready())) { window.__ready = true; return; }
    requestAnimationFrame(tick);
  };
  tick();
}

addEventListener('resize', () => {
  camera.aspect = innerWidth / innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(innerWidth, innerHeight);
});

start().catch((e) => { showError(e); window.__ready = true; window.__failed = true; });
