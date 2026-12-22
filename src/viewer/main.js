// Viewer entry point. URL parameters:
//   ?map=<name>            view maps/<name>.js
//   ?gallery=<prefix>      asset gallery (all assets whose name starts with prefix)
//   ?actors=<id,id,...>    creatures and people of the game on a lawn (&yaw=<degrees,...> one row each, &anim=walk, &t=<s>,
//                          &level=0|1|2 of detail, &mood=happy, &plain=1 without surfaces)
//   ?example=<name>        view examples/<name>.js (modeler showcases)
//   &cam=x,y,z &look=x,y,z &fov=50      camera
//   &preset=day|morning|sunset|night|overcast  &time=<seconds> (wind phase)  &tod=<hours> (time of day)
//   &quality=low|medium|high|ultra|mobile (mobile: the explorer's phone tier, no post)   &post=0   per effect: &outline=0.6 &ao=0 &bloom=0.3 &shafts=0
//            &fxaa=0 &msaa=4 &grade=0 &vignette=0.1 &dither=0 &dof=<focus distance m>
//   &panel=0               hide the control panel
//   &shot=1                render one still frame, then set window.__ready (used by tools/shot.mjs)
import {
  Box3, CanvasTexture, CircleGeometry, Color, Mesh, MeshToonMaterial, NoToneMapping,
  PerspectiveCamera, SRGBColorSpace, Scene, Sprite, SpriteMaterial, Timer, Vector3, WebGLRenderer,
} from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { Environment } from '../render/environment.js';
import { configureRenderer } from '../render/shadows.js';
import { setShaderFlag, setShaderTier } from '../render/tier.js';
import { cameraFov } from '../explore/perf.js';
import { ramps } from '../render/materials.js';
import { sceneUniforms, setSceneGrade } from '../render/scene.js';
import { PRESETS as LOOKS } from '../render/presets.js';
import { createPost, postParamsFromURL, postPixelRatio, QUALITY } from '../render/post.js';
import { polyToObject } from '../render/build.js';
import { buildAsset, listAssets } from '../assets/index.js';
import { lodMesh } from '../assets/lod.js';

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

// Quality: explicit ?quality, else shots render 'high', galleries a light pipeline, and the
// interactive map viewer starts at 'high' and drops to 'medium' after a frame-time probe.
const IS_MAP = params.has('map');
// ?quality=mobile renders like the explorer on a phone: mobile shader tier with the grade in the materials,
// straight to an antialiased canvas at one pixel per CSS pixel.
const MOBILE = params.get('quality') === 'mobile';
if (MOBILE) {
  setShaderTier('mobile');
  setShaderFlag('GRADE_FOLD', true);
}
const POST_OFF = MOBILE || params.get('post') === '0';
const AUTO_QUALITY = !params.has('quality') && !SHOT && IS_MAP && !POST_OFF;
let quality = MOBILE ? 'low' : params.get('quality') || (IS_MAP ? 'high' : 'gallery');
if (!QUALITY[quality]) quality = 'high';
const qualityPixelRatio = (q) => (SHOT ? 1 : postPixelRatio(q, innerWidth, innerHeight, devicePixelRatio));

const renderer = new WebGLRenderer({ antialias: POST_OFF || quality === 'low', preserveDrawingBuffer: SHOT, powerPreference: 'high-performance' });
renderer.setPixelRatio(qualityPixelRatio(quality));
renderer.setSize(innerWidth, innerHeight);
renderer.outputColorSpace = SRGBColorSpace;
renderer.toneMapping = NoToneMapping;
renderer.info.autoReset = false; // the post pipeline renders several times per frame; reset once per frame
configureRenderer(renderer);
document.body.appendChild(renderer.domElement);

const scene = new Scene();
const fovFor = () => Number(params.get('fov')) || (MOBILE ? cameraFov('mobile', innerWidth / innerHeight) : 50);
const camera = new PerspectiveCamera(fovFor(), innerWidth / innerHeight, 0.3, 4000);
const controls = new OrbitControls(camera, renderer.domElement);
controls.enableDamping = true;
controls.maxPolarAngle = Math.PI * 0.495;

const post = createPost(renderer, scene, camera, {
  quality,
  ...postParamsFromURL(params),
  // Old Environment keeps its own sun vector; the new one writes sceneUniforms.uSunDir.
  getSunDir: () => {
    const env = ctx.environment || ctx.env;
    return env && env.sunDir && !env.setTime ? env.sunDir : sceneUniforms.uSunDir.value;
  },
});
if (POST_OFF) post.enabled = false;

const ctx = { scene, camera, controls, renderer, params, mobile: MOBILE, env: null, environment: null, update: null, hud, ready: null, post, look: params.get('preset') || 'day' };
window.__viewer = ctx;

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
  ctx.env = new Environment(scene, { preset: params.get('preset') || 'day', time: params.has('tod') ? Number(params.get('tod')) : null, fogNear: 200, fogFar: 2000, shadowRange: 40 });
  ctx.environment = ctx.env;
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
  // Keep the depth range tight around the gallery: better depth precision for outlines / AO.
  camera.near = Math.max(0.01, dist * 0.02);
  camera.far = Math.max(dist * 20, 200);
  camera.updateProjectionMatrix();
  controls.target.copy(target);
  ctx.env.setShadowRange(Math.max(size.x, size.z, size.y) * 0.75 + 4);
  ctx.focus = center;
  hud.innerHTML = `<b>${title}</b> &middot; ${items.length} models`;
}

// ------------------------------------------------------------------ control panel
function buildPanel() {
  if (SHOT || params.get('panel') === '0') return null;
  const el = document.getElementById('panel');
  if (!el) return null;
  const env = () => ctx.environment || ctx.env;
  const row = (labelText, input) => {
    const r = document.createElement('label');
    r.className = 'row';
    const span = document.createElement('span');
    span.textContent = labelText;
    r.append(span, input);
    return r;
  };
  const select = (options, value, onChange) => {
    const s = document.createElement('select');
    for (const o of options) s.add(new Option(o, o, false, o === value));
    s.addEventListener('change', () => onChange(s.value));
    return s;
  };
  const slider = (min, max, step, value, onInput) => {
    const s = document.createElement('input');
    Object.assign(s, { type: 'range', min, max, step, value });
    s.addEventListener('input', () => onInput(Number(s.value)));
    return s;
  };

  const head = document.createElement('div');
  head.className = 'head';
  const stats = document.createElement('span');
  stats.className = 'stats';
  const toggle = document.createElement('button');
  toggle.textContent = 'settings';
  toggle.addEventListener('click', () => el.classList.toggle('open'));
  head.append(stats, toggle);
  const body = document.createElement('div');
  body.className = 'body';
  el.append(head, body);

  // Look preset.
  const presetSel = select(Object.keys(LOOKS), ctx.look, (name) => {
    const e = env();
    if (e && e.setPreset) {
      e.setPreset(name);
      ctx.look = name;
      post.setGrade(LOOKS[name].grade);
    } else {
      // The current Environment cannot switch at runtime: reload with the camera kept.
      const p = new URLSearchParams(location.search);
      p.set('preset', name);
      for (const [k, v] of new URLSearchParams(cameraQuery())) p.set(k, v);
      location.search = p.toString();
    }
  });
  body.append(row('preset', presetSel));

  // Time of day (feature-detected: needs env.setTime).
  const todLabel = document.createElement('em');
  const tod = slider(0, 24, 0.1, Number(params.get('tod') ?? LOOKS[ctx.look]?.hour ?? 12), (h) => {
    todLabel.textContent = `${Math.floor(h)}:${String(Math.round((h % 1) * 60)).padStart(2, '0')}`;
    const e = env();
    if (e?.openAt) e.openAt(h); else e?.setTime?.(h); // the same picture as &tod=
  });
  const todRow = row('time', tod);
  todRow.append(todLabel);
  body.append(todRow);
  const refreshTod = () => {
    const ok = !!env()?.setTime;
    tod.disabled = !ok;
    todRow.title = ok ? '' : 'time of day needs env.setTime (new Environment)';
  };

  // Quality.
  const qualitySel = select(MOBILE ? ['mobile'] : ['low', 'medium', 'high', 'ultra'], MOBILE ? 'mobile' : post.level, (q) => setViewerQuality(q, true));
  qualitySel.disabled = MOBILE; // the shader tier is fixed per page load
  body.append(row('quality', qualitySel));

  // Per-effect toggles.
  const fx = document.createElement('div');
  fx.className = 'fx';
  const boxes = {};
  for (const k of ['outline', 'ao', 'bloom', 'shafts', 'fxaa', 'grade']) {
    const c = document.createElement('input');
    c.type = 'checkbox';
    c.addEventListener('change', () => {
      const on = c.checked;
      const def = QUALITY.high[k];
      if (on && post.level === 'low') setViewerQuality('medium', true);
      post.set({ [k]: typeof def === 'boolean' ? on : on ? (QUALITY[post.level][k] || def) : 0 });
      post.enabled = post.settings.post !== false;
      panel?.refresh();
    });
    boxes[k] = c;
    const l = document.createElement('label');
    l.append(c, document.createTextNode(k));
    fx.append(l);
  }
  if (!MOBILE) body.append(fx);
  const refreshFx = () => { for (const [k, c] of Object.entries(boxes)) { c.checked = post.enabled && !!post.settings[k]; } if (!MOBILE) qualitySel.value = post.level === 'gallery' ? 'medium' : post.level; };

  // Wind.
  body.append(row('wind', slider(0, 3, 0.05, sceneUniforms.uWindStrength.value, (v) => { sceneUniforms.uWindStrength.value = v; })));

  // Copy camera.
  const copy = document.createElement('button');
  copy.textContent = 'copy camera';
  copy.addEventListener('click', async () => {
    const q = cameraQuery();
    try { await navigator.clipboard.writeText(q); copy.textContent = 'copied'; } catch { window.prompt('camera', q); }
    setTimeout(() => { copy.textContent = 'copy camera'; }, 1200);
  });
  body.append(copy);

  return {
    refresh() { refreshTod(); refreshFx(); },
    stats(text) { stats.textContent = text; },
  };
}

function cameraQuery() {
  const f = (v) => [v.x, v.y, v.z].map((n) => Number(n.toFixed(1))).join(',');
  return `cam=${f(camera.position)}&look=${f(controls.target)}&fov=${Math.round(camera.fov)}`;
}

let panel = null;
function setViewerQuality(q, fromUser = false) {
  quality = q;
  renderer.setPixelRatio(qualityPixelRatio(q));
  renderer.setSize(innerWidth, innerHeight);
  post.setQuality(q);
  if (POST_OFF) post.enabled = false; // setQuality() switches it on
  post.setSize(innerWidth, innerHeight);
  if (fromUser) autoProbe = null;
  panel?.refresh();
}

function collectStats(frameMs) {
  const i = renderer.info;
  return {
    calls: i.render.calls,
    triangles: i.render.triangles,
    points: i.render.points,
    lines: i.render.lines,
    geometries: i.memory.geometries,
    textures: i.memory.textures,
    programs: i.programs ? i.programs.length : 0,
    sceneCalls: post.stats.sceneCalls,
    sceneTriangles: post.stats.sceneTriangles,
    postPasses: post.stats.passes,
    quality: MOBILE ? 'mobile' : post.enabled ? post.level : 'low',
    frameMs: Number(frameMs.toFixed(2)),
  };
}

let autoProbe = AUTO_QUALITY ? { frames: 0, sum: 0 } : null;

async function showActors(ids, rows) {
  await import('../game/models/index.js');
  const { ActorLayer, actorDef, actorIds } = await import('../game/actors.js');
  const names = ids.flatMap((id) => (id.endsWith('*') ? actorIds().filter((a) => a.startsWith(id.slice(0, -1))) : [id]));
  showGallery([], `actors: ${names.join(', ')}`);
  const layer = new ActorLayer({ terrain: { heightAt: () => 0, normalAt: (x, z, v) => v.set(0, 1, 0) }, env: ctx.env, mobile: MOBILE });
  scene.add(layer.object);
  let x = 0, tall = 0, wide = 0;
  const at = names.map((id) => { const d = actorDef(id), w = Math.max(d.radius * 2.6, d.height * 0.8); x += w; tall = Math.max(tall, d.height); wide = Math.max(wide, w); return x - w / 2; });
  const list = rows.flatMap((yaw, r) => names.map((id, i) => layer.add(id, { x: at[i] - x / 2, z: -r * wide * 1.15, y: 0, yaw: (yaw * Math.PI) / 180 })));
  const level = Number(params.get('level') ?? 0), anim = params.get('anim') || 'idle';
  for (const s of layer.kinds.values()) { s.reach = s.reach.map((_, i) => (i >= level ? 1e9 : 0)); }
  for (const a of list) { a.mood = params.get('mood') || 'calm'; a.speed = Number(params.get('speed') || 0); a.play(anim); a.seed = 0.3; a.time = 1; a.blend = 1; }
  // Everybody holds the pose of the second &t=.
  let left = Number(params.get('t') ?? 0.6);
  while (SHOT && left > 0) { for (const a of list) a.step(1 / 30); left -= 1 / 30; }
  const hold = SHOT ? 0 : 1, depth = (rows.length - 1) * wide * 1.15;
  ctx.update = (dt) => layer.update(camera, dt * hold);
  const size = Math.max(x / camera.aspect, tall * 1.25 + depth * 0.45), dist = (size / 2 / Math.tan((camera.fov * Math.PI) / 360)) * 1.12 + depth / 2;
  controls.target.set(0, tall * 0.46, -depth / 2);
  camera.position.set(dist * 0.1, tall * 0.5 + dist * 0.25, -depth / 2 + dist * 0.97);
  camera.near = 0.05; camera.far = 200; camera.updateProjectionMatrix();
  ctx.focus = controls.target.clone();
  ctx.env.setShadowRange(Math.max(x, depth) + 4);
}

async function start() {
  if (params.has('actors')) {
    await showActors(params.get('actors').split(','), (params.get('yaw') || '20').split(',').map(Number));
  } else if (IS_MAP) {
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
      for (const s of seeds) {
        const mesh = buildAsset(a.name, { seed: s });
        items.push({ label: `${a.name} #${s}`, mesh });
        // &lod=1: show the automatic low-detail versions next to each model.
        if (params.has('lod')) for (const l of [1, 2]) { const m = lodMesh(mesh, { ratio: 0.4 ** l, cards: 0.5 ** l }); m.name = a.name; items.push({ label: `lod ${l}`, mesh: m }); }
      }
    }
    showGallery(items, `assets: ${prefix || 'all'}`);
    hud.innerHTML += '<br/>' + [...new Set(listAssets().map((a) => a.category))].map((c) => `<a href="?gallery=${c}">${c}</a>`).join('');
  }
  const cam = num3('cam'), look = num3('look');
  if (cam) camera.position.set(...cam);
  if (look) controls.target.set(...look);
  controls.update();

  // Time of day and colour grade of the active look.
  const env = ctx.environment || ctx.env;
  post.setGrade(env?.grade || LOOKS[ctx.look]?.grade || LOOKS.day.grade);

  panel = buildPanel();
  panel?.refresh();

  if (params.has('perf')) { await perfRun(Number(params.get('perf')) || 40); return; }

  const timer = new Timer();
  timer.connect(document);
  const fixedTime = params.has('time') ? Number(params.get('time')) : null;
  let frame = 0;
  let statT = 0, statFrames = 0, statSum = 0;
  const tick = (timestamp) => {
    timer.update(timestamp);
    const dt = timer.getDelta();
    const t0 = performance.now();
    renderer.info.reset();
    sceneUniforms.uTime.value = fixedTime ?? sceneUniforms.uTime.value + dt;
    controls.update();
    if (ctx.update) ctx.update(dt);
    if (ctx.env) ctx.env.update(camera, ctx.focus || controls.target);
    const e = ctx.environment || ctx.env;
    if (e && e.grade) { // new Environment: grade follows the time of day
      if (MOBILE) setSceneGrade(e.grade); else post.setGrade(e.grade);
    }
    post.render(dt);
    frame++;

    if (autoProbe && frame > 20) {
      autoProbe.frames++;
      autoProbe.sum += dt;
      if (autoProbe.frames >= 40) {
        const mean = autoProbe.sum / autoProbe.frames;
        if (mean > 1 / 40 && post.level === 'high') setViewerQuality('medium');
        console.info(`[viewer] quality probe: ${(mean * 1000).toFixed(1)} ms/frame -> ${post.level}`);
        autoProbe = null;
      }
    }
    statSum += dt; statFrames++; statT += dt;
    if (statT > 0.5 || SHOT) {
      const s = collectStats(performance.now() - t0);
      window.__stats = s;
      panel?.stats(`${(statFrames / Math.max(statSum, 1e-6)).toFixed(0)} fps · ${s.calls} calls · ${(s.triangles / 1000).toFixed(0)}k tris · ${s.programs} progs · ${s.quality}`);
      statT = 0; statFrames = 0; statSum = 0;
    }

    if (SHOT && frame >= 3 && (!ctx.ready || ctx.ready())) { window.__ready = true; return; }
    requestAnimationFrame(tick);
  };
  tick(performance.now());
}

/**
 * ?perf=<frames>: fly a deterministic camera path (fixed dt) and time every frame, including the
 * GPU (a 1-pixel readPixels forces the frame to finish). Results in window.__perf (tools/perf.mjs).
 */
async function perfRun(frames) {
  const world = ctx.world;
  const map = world?.map;
  const gl = renderer.getContext();
  const px = new Uint8Array(4);
  const size = map ? map.size : 40;
  const groundAt = (x, z) => (map && map.terrain.inBounds(x, z) ? Math.max(map.terrain.heightAt(x, z), map.waterLevelAt(x, z)) : 0);
  const pose = (t) => {
    // Half a lap around the map centre at a few metres above the ground, looking ahead and down.
    const a = -0.6 + t * Math.PI, r = size * 0.22;
    const x = Math.cos(a) * r, z = Math.sin(a) * r;
    const la = a + 0.35, lx = Math.cos(la) * r * 0.8, lz = Math.sin(la) * r * 0.8;
    camera.position.set(x, groundAt(x, z) + 6 + 10 * Math.sin(t * Math.PI), z);
    controls.target.set(lx, groundAt(lx, lz) + 2, lz);
    camera.lookAt(controls.target);
    camera.updateMatrixWorld();
  };
  const dt = 1 / 30;
  const warm = 5;
  const times = [];
  const stats = [];
  pose(0);
  world?.settle(camera);
  for (let i = 0; i < frames + warm; i++) {
    pose(i / (frames + warm - 1));
    const t0 = performance.now();
    renderer.info.reset();
    sceneUniforms.uTime.value = i * dt;
    if (world) world.update(camera, dt);
    else if (ctx.env) ctx.env.update(camera, ctx.focus || controls.target);
    if (MOBILE && world) setSceneGrade(world.env.grade);
    post.render(dt);
    gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px);
    const ms = performance.now() - t0;
    if (i >= warm) { times.push(ms); stats.push(collectStats(ms)); }
    await new Promise((r) => setTimeout(r, 0));
  }
  const sorted = [...times].sort((a, b) => a - b);
  const mean = times.reduce((a, b) => a + b, 0) / times.length;
  const avg = (k) => Math.round(stats.reduce((a, s) => a + s[k], 0) / stats.length);
  window.__perf = {
    quality: MOBILE ? 'mobile' : post.enabled ? post.level : 'low',
    frames: times.length,
    meanMs: Number(mean.toFixed(1)),
    p95Ms: Number(sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * 0.95))].toFixed(1)),
    maxMs: Number(sorted[sorted.length - 1].toFixed(1)),
    calls: avg('calls'), triangles: avg('triangles'), programs: Math.max(...stats.map((s) => s.programs)),
    postPasses: stats[stats.length - 1].postPasses,
  };
  window.__stats = stats[stats.length - 1];
  window.__ready = true;
}

addEventListener('resize', () => {
  camera.aspect = innerWidth / innerHeight;
  if (MOBILE) camera.fov = fovFor();
  camera.updateProjectionMatrix();
  renderer.setPixelRatio(qualityPixelRatio(quality));
  renderer.setSize(innerWidth, innerHeight);
  post.setSize(innerWidth, innerHeight);
});

start().catch((e) => { showError(e); window.__ready = true; window.__failed = true; });
