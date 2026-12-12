// openmap explorer: walk, fly and orbit through the maps in real time.
//
// Built into ONE self-contained page by tools/artifact.mjs (three.js comes from a CDN through an import
// map, everything else is inlined) so it can run as a claude.ai artifact inside a sandboxed iframe.
// For development: `npm run dev` and open /explore.html#<mapId>.
//
// Contract with the other modules: controls.js (PlayerControls), ui.js (createUI), catalog.js (MAPS).
// The page picks the map from location.hash (#bench-vista); switching maps sets the hash and reloads.
import { NoToneMapping, PerspectiveCamera, SRGBColorSpace, Scene, Timer, Vector3, WebGLRenderer } from 'three';
import { configureRenderer } from '../render/shadows.js';
import { createPost, QUALITY } from '../render/post.js';
import { sceneUniforms } from '../render/scene.js';
import { PRESETS } from '../render/presets.js';
import { WorldMap } from '../world/WorldMap.js';
import { GRASS_DEFAULTS } from '../world/Grass.js';
import { DEFAULT_MAP, DEFAULT_MAP_TOUCH, MAPS, mapById } from './catalog.js';
import { PlayerControls } from './controls.js';
import { pickGround } from './physics.js';
import { createUI } from './ui.js';

const EYE = 1.7;
const LEVELS = ['low', 'medium', 'high', 'ultra'];
const HOURS_PER_SECOND = 0.2; // time flow: one in-game hour every five seconds
const STORE_KEY = 'openmap-explore/quality';

const isTouch = matchMedia('(pointer: coarse)').matches || (navigator.maxTouchPoints > 0 && !matchMedia('(pointer: fine)').matches);
const THUMBS = globalThis.__OPENMAP_THUMBS || {};
const errors = [];

// ------------------------------------------------------------------ page structure

const style = document.createElement('style');
style.id = 'om-explore-style';
style.textContent = `
html, body { margin: 0; height: 100%; overflow: hidden; background: #9fc7e6; }
#app { position: fixed; inset: 0; overflow: hidden; background: #9fc7e6; }
#app > canvas { position: absolute; inset: 0; width: 100%; height: 100%; display: block; outline: none;
  touch-action: none; user-select: none; -webkit-user-select: none; -webkit-touch-callout: none; }
#touch { position: absolute; inset: 0; z-index: 10; pointer-events: none; user-select: none; -webkit-user-select: none; }
#ui { position: absolute; inset: 0; z-index: 20; pointer-events: none; }
`;
document.head.append(style);
const app = document.createElement('div');
app.id = 'app';
const touchLayer = document.createElement('div');
touchLayer.id = 'touch';
const uiLayer = document.createElement('div');
uiLayer.id = 'ui';
app.append(touchLayer, uiLayer);
document.body.append(app);

// ------------------------------------------------------------------ settings

const store = {
  get(key) { try { return localStorage.getItem(key); } catch { return null; } },
  set(key, value) { try { localStorage.setItem(key, value); } catch { /* sandboxed: no storage */ } },
};

const hashId = () => {
  try { return decodeURIComponent(location.hash.replace(/^#/, '')); } catch { return ''; }
};
/** The map chosen just before a reload (window.name survives reloads even in a sandboxed frame). */
const pendingId = (() => {
  try {
    if (!String(window.name).startsWith('{"openmapMap"')) return ''; // never touch a name the host gave the frame
    const v = JSON.parse(window.name);
    window.name = '';
    return Date.now() - v.at < 20000 ? String(v.openmapMap) : '';
  } catch { return ''; }
})();
const requested = pendingId || hashId();
const entry = mapById(requested) || mapById(isTouch ? DEFAULT_MAP_TOUCH : DEFAULT_MAP) || MAPS[0];

// Tests can force a level before load (localStorage throws in the sandbox): window.__OPENMAP_QUALITY = 'low'.
const forcedQuality = globalThis.__OPENMAP_QUALITY;
let qualityChoice = LEVELS.includes(forcedQuality) || forcedQuality === 'auto' ? forcedQuality : store.get(STORE_KEY);
if (qualityChoice !== 'auto' && !LEVELS.includes(qualityChoice)) qualityChoice = 'auto';
const autoStart = isTouch ? 'low' : 'medium'; // automatic quality starts here, then steps up or down
let quality = qualityChoice === 'auto' ? autoStart : qualityChoice; // the level in effect

// ------------------------------------------------------------------ state shared with the handlers

let renderer = null, post = null, controls = null, world = null, map = null, env = null;
let viewpoints = [];
let hour = 12, authoredHour = null, timeFlow = false, weather = null;
let baseShadowFar = 600;
let reloading = false;
let started = false;

const hook = {
  ready: false,
  started: false,
  errors,
  timings: {},
  mapId: entry.id,
  start() {
    // Same as clicking the start card's button (the UI hides the card itself).
    const button = [...uiLayer.querySelectorAll('button')].find((b) => b.textContent.includes('开始漫游'));
    if (button) button.click(); else handlers.onStart();
  },
  setHour: (h) => handlers.onHour(h),
  switchMap: (id) => gotoMap(id),
  get quality() { return quality; },
  get camera() { return camera; },
  get renderer() { return renderer; },
  get controls() { return controls; },
  get world() { return world; },
  get map() { return map; },
  get env() { return env; },
};
window.__explore = hook;

// ------------------------------------------------------------------ UI

const handlers = {
  onMap(id) {
    if (id === entry.id || !mapById(id)) return;
    ui.toast('正在切换地图…');
    gotoMap(id);
  },
  onMode(mode) {
    if (!controls) return;
    if (mode === 'walk' && controls.mode !== 'walk') {
      const landing = landingSpot();
      if (landing) { controls.teleport(landing, { mode: 'walk' }); return; }
    }
    controls.setMode(mode);
  },
  onHour(h) {
    hour = ((h % 24) + 24) % 24;
    applyHour();
    ui.setHour(hour);
  },
  onTimeFlow(on) {
    timeFlow = !!on;
    ui.setTimeFlow(timeFlow);
  },
  onWeather(name) {
    weather = name || null;
    if (!env) return;
    env.setWeather(weather, 1, { duration: 1.5 });
    applyHour();
  },
  onParticles(kind) { setParticles(kind); },
  onQuality(level) {
    qualityChoice = level === 'auto' || LEVELS.includes(level) ? level : 'auto';
    store.set(STORE_KEY, qualityChoice);
    probe = null;
    applyQuality(qualityChoice === 'auto' ? autoStart : qualityChoice);
    if (qualityChoice === 'auto') startProbe(1);
  },
  onWind(v) { sceneUniforms.uWindStrength.value = Math.max(0, Number(v) || 0); },
  onViewpoint(i) {
    const vp = viewpoints[i];
    if (vp && controls) controls.teleport(vp, { mode: vp.mode });
  },
  onFullscreen() { toggleFullscreen(); },
  onPointerLock() {
    if (!controls) return;
    if (controls.mode === 'orbit') { ui.toast('锁定鼠标只用于步行和飞行，环绕模式直接拖动即可'); return; }
    controls.lockPointer().then((ok) => { if (!ok) ui.toast('这里不允许锁定鼠标，按住鼠标拖动也能环顾'); });
  },
  onStart() {
    if (started) return;
    started = true;
    hook.started = true;
    try { renderer?.domElement.focus({ preventScroll: true }); } catch { /* ignore */ }
  },
};

const ui = createUI({
  root: uiLayer,
  isTouch,
  maps: MAPS.map((m) => ({ id: m.id, title: m.title, subtitle: m.subtitle, note: m.note || (isTouch && m.heavy ? '较重' : null), thumb: THUMBS[m.id] || null })),
  initial: { mapId: entry.id, mode: 'walk', hour, timeFlow, weather, particles: 'map', quality: qualityChoice, wind: 1 },
  handlers,
});

function fail(error) {
  const e = error instanceof Error ? error : new Error(String(error?.message || error));
  errors.push(e);
  console.error(e);
  try { ui.showError(e); } catch { /* the UI itself failed */ }
}
addEventListener('error', (e) => fail(e.error || e.message));
addEventListener('unhandledrejection', (e) => fail(e.reason));

function gotoMap(id) {
  if (reloading || !mapById(id)) return;
  reloading = true;
  try { window.name = JSON.stringify({ openmapMap: id, at: Date.now() }); } catch { /* ignore */ }
  try { location.hash = id; } catch { /* ignore */ }
  location.reload();
}
addEventListener('hashchange', () => {
  const id = hashId();
  if (!reloading && id && id !== entry.id && mapById(id)) gotoMap(id);
});

function toggleFullscreen() {
  const doc = document;
  try {
    if (doc.fullscreenElement) {
      doc.exitFullscreen?.()?.catch?.(() => {});
      return;
    }
    const el = doc.documentElement;
    const req = el.requestFullscreen || el.webkitRequestFullscreen;
    if (!req) { ui.toast('这里不支持全屏'); return; }
    const p = req.call(el);
    p?.catch?.(() => ui.toast('这里不允许全屏'));
  } catch {
    ui.toast('这里不允许全屏');
  }
}

// ------------------------------------------------------------------ renderer

const scene = new Scene();
const camera = new PerspectiveCamera(58, 1, 0.12, 20000);

function createRenderer() {
  const r = new WebGLRenderer({ antialias: quality === 'low', powerPreference: 'high-performance' });
  r.outputColorSpace = SRGBColorSpace;
  r.toneMapping = NoToneMapping;
  r.info.autoReset = false; // the post pipeline renders several times per frame
  configureRenderer(r);
  r.domElement.tabIndex = 0;
  r.domElement.setAttribute('aria-label', '3D 地图画面');
  app.prepend(r.domElement);
  r.domElement.addEventListener('webglcontextlost', (e) => {
    e.preventDefault();
    fail(new Error('图形上下文丢失（显卡重置或内存不足）。点“重新加载”再试一次，或把画质调低。'));
  });
  return r;
}

const pixelRatioFor = (level) => Math.min(devicePixelRatio || 1, QUALITY[level]?.pixelRatio ?? 2);

function resize() {
  if (!renderer) return;
  const w = Math.max(1, app.clientWidth), h = Math.max(1, app.clientHeight);
  camera.aspect = w / h;
  camera.updateProjectionMatrix();
  renderer.setSize(w, h);
  post?.setSize(w, h);
}

/** Shadows are the dominant cost on big maps: shorter shadow distance on the lower levels. */
function shadowFarFor(level) {
  if (level === 'low') return Math.min(baseShadowFar, 320);
  if (level === 'medium') return Math.min(baseShadowFar, 750);
  return baseShadowFar;
}

function applyQuality(level) {
  quality = LEVELS.includes(level) ? level : 'medium';
  if (renderer) renderer.setPixelRatio(pixelRatioFor(quality));
  if (post) post.setQuality(quality);
  resize();
  if (env) env.setShadowRange(env.shadowRange, shadowFarFor(quality));
  ui.setQuality(qualityChoice, quality);
}

// Automatic quality: measure the frame time for a few seconds, step down while it is too slow and
// up (to 'high' at most) while there is headroom. After the first step down it never goes up again.
const LEVEL_NAMES = { low: '低', medium: '中', high: '高', ultra: '极高' };
let probe = null;
let steppedDown = false;
function startProbe(wait = 1.5) { probe = { wait, frames: 0, sum: 0 }; }
function stepProbe(dt) {
  if (!probe || qualityChoice !== 'auto') return;
  if (probe.wait > 0) { probe.wait -= dt; return; }
  probe.frames++;
  probe.sum += dt;
  if (probe.frames < 90 && probe.sum < 3) return;
  const mean = probe.sum / probe.frames;
  const i = LEVELS.indexOf(quality);
  probe = null;
  if (mean > 1 / 30 && i > 0) {
    steppedDown = true;
    applyQuality(LEVELS[i - 1]);
    ui.toast(`画面较卡，已自动降到「${LEVEL_NAMES[quality]}」画质`);
    startProbe(1);
  } else if (mean < 1 / 50 && !steppedDown && i < LEVELS.indexOf('high')) {
    applyQuality(LEVELS[i + 1]);
    startProbe(1);
  }
}

// ------------------------------------------------------------------ time, weather, particles

/** Circular distance between two hours on the clock. */
const hourDistance = (a, b) => {
  const d = Math.abs((((a - b) % 24) + 24) % 24);
  return Math.min(d, 24 - d);
};
const smooth = (a, b, x) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

/** Time of day + how much of the map's art-directed colours apply (they are tuned for one hour). */
function applyHour() {
  if (!env) return;
  env.setTime(hour);
  let w = authoredHour === null ? 1 : 1 - smooth(1.5, 4, hourDistance(hour, authoredHour));
  if (weather) w = 0;
  if (env.lookOverride && Math.abs(w - env.lookColorWeight) > 1e-3) env.setLookColorWeight(w);
}

let mapParticles = [];
function setParticles(kind) {
  if (!env) return;
  for (const p of [...env.particles]) env.removeParticles(p);
  const list = kind === 'map' ? mapParticles : kind && kind !== 'none' ? [{ kind }] : [];
  for (const opts of list) env.addParticles({ ...opts });
}

// ------------------------------------------------------------------ viewpoints

/** Fill in heights given as null: walk -> ground + eye, fly -> ground + 40 m; targets -> ground + 1.5 m. */
function resolveViewpoint(vp) {
  const t = map.terrain;
  const ground = (x, z) => Math.max(t.heightAt(x, z), map.waterLevelAt(x, z));
  const [px, py, pz] = vp.position;
  const [tx, ty, tz] = vp.target;
  let mode = vp.mode;
  const y = py ?? ground(px, pz) + (mode === 'fly' ? 40 : EYE);
  if (!mode) mode = y - ground(px, pz) > 4 ? 'fly' : 'walk';
  return { name: vp.name, mode, position: [px, y, pz], target: [tx, ty ?? ground(tx, tz) + 1.5, tz] };
}

/** The first viewpoint is where the page starts: the map's own view, else the catalog's first one. */
function buildViewpoints() {
  const size = map.size;
  const extra = entry.viewpoints || [];
  if (map.viewOptions) {
    return [{ name: '默认机位', position: map.viewOptions.position, target: map.viewOptions.target }, ...extra].map(resolveViewpoint);
  }
  const overview = { name: '全景', position: [size * 0.1, map.terrain.minMax().max + size * 0.12, size * 0.5], target: [0, 0, 0], mode: 'fly' };
  return [...extra, overview].map(resolveViewpoint);
}

/**
 * Where to put a walker who leaves the air above deep water or outside the map (falling straight
 * down would land them swimming in the sea): the dry ground point they look at, else the map's first
 * walking viewpoint. null = fall straight down as usual.
 */
const _look = new Vector3();
function landingSpot() {
  const c = camera.position, t = map.terrain;
  const dry = (x, z) => t.inBounds(x, z, 3) && !(map.waterLevelAt(x, z) - t.heightAt(x, z) > 1.3);
  if (dry(c.x, c.z)) return null;
  _look.set(0, 0, -1).applyQuaternion(camera.quaternion);
  const hit = pickGround(c.x, c.y, c.z, _look.x, _look.y, _look.z, controls.ground);
  if (hit.hit && dry(hit.x, hit.z)) {
    const h = Math.hypot(_look.x, _look.z);
    const fx = h > 1e-3 ? _look.x / h : 0, fz = h > 1e-3 ? _look.z / h : -1;
    return { position: [hit.x, null, hit.z], target: [hit.x + fx * 20, null, hit.z + fz * 20] };
  }
  return viewpoints.find((v) => v.mode === 'walk' && dry(v.position[0], v.position[2])) || null;
}

// ------------------------------------------------------------------ loading

const nextPaint = () => new Promise((resolve) => requestAnimationFrame(() => setTimeout(resolve, 0)));
const thumb = THUMBS[entry.id] || null;
const setStep = (step, progress) => ui.setLoading({ title: entry.title, step, progress, thumb });

async function load() {
  setStep('正在加载地图脚本…', 0.04);
  if (requested && requested !== entry.id) ui.toast(`没有找到地图「${requested}」，已打开「${entry.title}」`);
  await nextPaint();
  document.getElementById('om-boot')?.remove(); // after the loading overlay has painted: no flash

  try {
    renderer = createRenderer();
  } catch (e) {
    throw new Error(`无法创建 WebGL 画面：${e.message || e}。请换用支持 WebGL 2 的浏览器，或打开硬件加速。`);
  }
  post = createPost(renderer, scene, camera, { quality, getSunDir: () => sceneUniforms.uSunDir.value });
  if (quality === 'low') post.enabled = false;
  resize();
  new ResizeObserver(resize).observe(app);
  addEventListener('resize', resize);

  const t0 = performance.now();
  const mod = await entry.load();
  setStep('正在塑造地形、水体和植被…', 0.12);
  await nextPaint();
  map = new WorldMap(mod.config || {});
  await mod.default(map);
  hook.timings.script = Math.round(performance.now() - t0);
  if (quality === 'low') {
    // Phones and slow machines: fewer, shorter-range grass blades (built once, at load).
    const g = { ...GRASS_DEFAULTS, ...map.grassOptions };
    map.grass({ density: g.density * 0.55, detail: g.detail ? { ...g.detail, density: g.detail.density * 0.5, distance: Math.min(g.detail.distance, 16) } : g.detail });
  }

  setStep('正在生成模型与场景…', 0.5);
  await nextPaint();
  const t1 = performance.now();
  world = map.build(scene);
  env = world.env;
  hook.timings.build = Math.round(performance.now() - t1);

  setStep('正在布置光照与镜头…', 0.74);
  await nextPaint();
  const size = map.size;
  camera.far = Math.max(8000, size * 9);
  camera.updateProjectionMatrix();

  // Time of day: always on, starting at the map's own hour.
  authoredHour = typeof map.envOptions.time === 'number' ? map.envOptions.time : null;
  hour = authoredHour ?? env.time ?? PRESETS[env.presetName]?.hour ?? 12;
  weather = map.envOptions.weather || null;
  baseShadowFar = env.shadowFar;
  const raw = map.envOptions.particles;
  mapParticles = (typeof raw === 'string' ? raw.split(',') : raw || []).filter(Boolean)
    .map((k) => (typeof k === 'string' ? { kind: k.trim() } : { ...k }));
  applyHour();
  ui.setHour(hour);

  // Grass and small plants have noisy depth: no outlines on them, faint AO (as in the desktop viewer).
  const chunks = map.scatterer.chunks || [];
  const big = new Set(chunks.filter((c) => c.drawDistance > 170).map((c) => c.mesh.material));
  const small = chunks.filter((c) => c.drawDistance <= 170 && !big.has(c.mesh.material)).map((c) => c.mesh.material);
  post.setMask([world.grass?.material, world.grass?.near?.material, ...small]);
  if (map.postOptions) post.set(map.postOptions);
  applyQuality(quality);

  viewpoints = buildViewpoints();
  ui.setViewpoints(viewpoints.map((v) => ({ name: v.name })));
  controls = new PlayerControls({
    camera,
    dom: renderer.domElement,
    touchLayer,
    touch: isTouch,
    ground: {
      heightAt: (x, z) => map.terrain.heightAt(x, z),
      waterAt: (x, z) => map.waterLevelAt(x, z),
      inBounds: (x, z, margin = 0) => map.terrain.inBounds(x, z, margin),
      size,
    },
  });
  controls.onModeChange = (mode) => ui.setMode(mode);
  const first = viewpoints[0];
  controls.teleport(first, { mode: first.mode });
  ui.setMode(controls.mode);

  setStep('正在编译着色器…', 0.84);
  await nextPaint();
  const t2 = performance.now();
  try { await renderer.compileAsync(scene, camera); } catch { /* compiled on the first frame instead */ }
  hook.timings.compile = Math.round(performance.now() - t2);

  setStep('正在铺设草地…', 0.93);
  await nextPaint();
  const t3 = performance.now();
  controls.update(0);
  world.settle(camera);
  post.setGrade(env.grade);
  post.render(0);
  hook.timings.firstFrame = Math.round(performance.now() - t3);

  setStep('完成', 1);
  await nextPaint();
  requestAnimationFrame(tick);
  ui.hideLoading();
  ui.showStart();
  hook.ready = true;
  if (qualityChoice === 'auto') startProbe(2);
}

// ------------------------------------------------------------------ frame loop

const timer = new Timer();
timer.connect(document);
let statT = 0, statFrames = 0, hourUiT = 0;

function tick(timestamp) {
  requestAnimationFrame(tick);
  timer.update(timestamp);
  const dt = Math.min(timer.getDelta(), 0.1);
  renderer.info.reset();
  sceneUniforms.uTime.value += dt;

  if (timeFlow) {
    hour = (hour + dt * HOURS_PER_SECOND) % 24;
    applyHour();
    hourUiT += dt;
    if (hourUiT > 0.1) { hourUiT = 0; ui.setHour(hour); }
  }

  controls.update(dt);
  world.update(camera, dt);
  post.setGrade(env.grade);
  post.render(dt);

  stepProbe(dt);
  statT += dt;
  statFrames++;
  if (statT >= 0.5) {
    const s = controls.state;
    ui.setStatus({
      fps: Math.round(statFrames / statT),
      mode: s.mode,
      speed: s.speed,
      altitude: camera.position.y,
      swimming: !!s.swimming,
      quality,
      x: camera.position.x,
      z: camera.position.z,
      heading: s.heading,
    });
    statT = 0;
    statFrames = 0;
  }
}

load().catch(fail);
