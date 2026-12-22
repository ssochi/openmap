// openmap explorer: walk, fly and orbit through the maps in real time.
//
// Built into ONE self-contained page by tools/artifact.mjs (three.js comes from a CDN through an import
// map, everything else is inlined) so it can run as a claude.ai artifact inside a sandboxed iframe.
// For development: `npm run dev` and open /explore.html#<mapId>.
//
// Contract with the other modules: controls.js (PlayerControls), ui.js (createUI), catalog.js (MAPS).
// The page picks the map from location.hash (#bench-vista); switching maps sets the hash and reloads.
//
// Two render paths, fixed per page load:
//   every level             frame pacing (30 / 60 fps) and dynamic resolution (perf.js)
//   level 'mobile' (phones)  mobile shader tier with the colour grade folded into the materials, straight to
//                            an antialiased canvas; 30 Hz pacing and dynamic resolution (perf.js)
//   desktop levels           through the post pipeline ('low' too: MSAA + grade only, so every level shares
//                            the same shader programs and is antialiased)
import { NoToneMapping, PerspectiveCamera, SRGBColorSpace, Scene, Vector3, WebGLRenderer } from 'three';
import { configureRenderer, MOBILE_SHADOWS } from '../render/shadows.js';
import { createPost, QUALITY } from '../render/post.js';
import { sceneUniforms, setSceneGrade } from '../render/scene.js';
import { setShaderFlag, setShaderTier } from '../render/tier.js';
import { PRESETS } from '../render/presets.js';
import { WorldMap } from '../world/WorldMap.js';
import { openPack } from '../assets/pack.js';
import { GRASS_DEFAULTS } from '../world/Grass.js';
import { DEFAULT_MAP, DEFAULT_MAP_TOUCH, MAPS, mapById } from './catalog.js';
import { PlayerControls } from './controls.js';
import { groundOf, isDry, nearestDry } from './ground.js';
import {
  AutoLevel, BenchClock, DESKTOP, DrsController, FramePacer, FrameStats, GpuTimer, LEVELS, MOBILE,
  benchSegments, bufferSize, cameraFov, isChoice, isFresh, lightGrass, needsReload, readSession, scaleRange, shadowFactor,
  startLevel, summarizeIntervals, summarizeRun, writeSession,
} from './perf.js';
import { pickGround } from './physics.js';
import { createUI, QUALITY_LABELS } from './ui.js';

const EYE = 1.7;
const HOURS_PER_SECOND = 0.2; // time flow: one in-game hour every five seconds
const STORE_KEY = 'openmap-explore/quality';
const LOADING_KEY = 'openmap-explore/loading'; // the level of a load that has not finished
const HANDOFF_MS = 20000; // a window.name hand-off older than this is ignored
const BENCH_HANDOFF_MS = 600000; // ... a running bench writes its state before the load and lasts minutes
const BENCH_SECONDS = 60; // per map
const RECOVERIES = 2; // automatic reloads after a lost graphics context, one right after the other
const STORM_WIND = 2.2;

const isTouch = matchMedia('(pointer: coarse)').matches || (navigator.maxTouchPoints > 0 && !matchMedia('(pointer: fine)').matches);
const THUMBS = globalThis.__OPENMAP_THUMBS || {};
const errors = [];

// ------------------------------------------------------------------ page structure

const style = document.createElement('style');
style.id = 'om-explore-style';
style.textContent = `
/* pan only: a pinch on a card or a button must not zoom the page, there would be no way back */
html, body, #app { touch-action: pan-x pan-y; }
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

const query = new URLSearchParams(location.search); // development only: claude.ai drops the query string
const hashId = () => {
  try { return decodeURIComponent(location.hash.replace(/^#/, '')); } catch { return ''; }
};

// What the page had just before it reloaded itself (map switch, quality change, bench). window.name survives
// a reload even in a sandboxed frame without storage; a name the host gave the frame is put back at once.
const handoff = readSession(window.name);
if (handoff.state) { try { window.name = handoff.host; } catch { /* ignore */ } }
const session = isFresh(handoff.state, handoff.state?.bench ? BENCH_HANDOFF_MS : HANDOFF_MS, Date.now(), performance.now()) ? handoff.state : {};
if (session.bench) {
  // A page that died on a map (out of memory) is reloaded by the browser with window.name intact: try each
  // map twice, then report it as failed and go on with the next one.
  const job = session.bench;
  if (job.tries >= 2) {
    const id = job.queue.shift();
    job.done.push({ id, title: mapById(id)?.title ?? id, error: '页面在这张地图上中断了' });
    job.tries = 0;
    session.map = job.queue[0] ?? 'hello';
    delete session.resume; // that was the view, hour and weather of the failed map
  }
  try {
    window.name = writeSession(handoff.host, { ...session, at: Date.now(), bench: { ...job, tries: job.tries + 1 } });
  } catch { /* no hand-off: the bench ends here if the page dies */ }
}
const clearHandoff = () => { try { window.name = handoff.host; } catch { /* ignore */ } };

const requested = String(session.map || hashId());
const entry = mapById(requested) || mapById(isTouch ? DEFAULT_MAP_TOUCH : DEFAULT_MAP) || MAPS[0];
const resume = session.resume && session.map === entry.id ? session.resume : null;

// Tests can force a level before load (storage throws in the sandbox): window.__OPENMAP_QUALITY = 'low'.
let qualityChoice = [session.quality, globalThis.__OPENMAP_QUALITY, query.get('quality'), store.get(STORE_KEY)].find(isChoice) || 'auto';
// A phone that died while loading a heavier level (out of memory) must not try it again on every visit.
const crashed = isTouch && store.get(LOADING_KEY) === qualityChoice && needsReload(qualityChoice, 'mobile') && qualityChoice !== 'auto';
if (crashed) {
  qualityChoice = 'auto';
  store.set(STORE_KEY, 'auto');
}
// The level in effect. A bench over several maps keeps the one it started with.
let quality = !crashed && LEVELS.includes(session.bench?.level) ? session.bench.level : startLevel(qualityChoice, isTouch);
const mobile = quality === 'mobile';
const lightGrassBuilt = !mobile && quality === 'low'; // the grass is planted once, at load
store.set(LOADING_KEY, qualityChoice);
if (mobile) {
  // Before any material exists: programs are compiled for one tier only.
  setShaderTier('mobile');
  setShaderFlag('GRADE_FOLD', true);
}

// ------------------------------------------------------------------ state shared with the handlers

let renderer = null, post = null, controls = null, world = null, map = null, env = null;
let viewpoints = [];
let hour = 12, authoredHour = null, timeFlow = !!resume?.timeFlow, weather = null;
let blendUntil = -1; // uTime until which a weather change is still blending
let wind = Number.isFinite(resume?.wind) ? resume.wind : 1, windBeforeStorm = null;
let particles = resume?.particles || 'map';
let baseShadowFar = 600;
let reloading = false;
let started = false;
let readyAt = 0;
let modal = false; // an overlay owns the keyboard
let perfOn = session.perf === true || query.has('perf');
let bench = null;

/** Full pixel ratio of a level. */
function pixelRatioFor(level) { return Math.min(devicePixelRatio || 1, level === 'mobile' ? MOBILE.scaleMax : QUALITY[level]?.pixelRatio ?? 2); }

const pacer = new FramePacer({ fps: mobile ? MOBILE.fps : DESKTOP.fps });
const drs = new DrsController(mobile ? {} : { ...DESKTOP.drs, start: pixelRatioFor(quality) * DESKTOP.start });
drs.range(scaleRange(quality, pixelRatioFor(quality), innerWidth * innerHeight));
const stats = new FrameStats();
const auto = new AutoLevel();
let gpu = null;
let fakeCost = null, slowMs = 0; // debug: pretend a frame cost, or burn CPU time
let draws = 0, triangles = 0;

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
  get perf() { return perfNow(); },
  get caps() { return capabilities(); },
  /** Runs the bench route: 'current' or 'all' maps. The report lands in __explore.benchReport. */
  bench: (kind = 'current', seconds = BENCH_SECONDS) => startBench(kind, seconds),
  benchReport: null,
  debug: {
    /** Fixes the render scale (null: automatic again). */
    setScale(v) {
      drs.enabled = v === null;
      if (v !== null) drs.set(v);
      applyScale();
    },
    /** Burns CPU time so every frame takes at least ms (0 = off). */
    slowFrames(ms) { slowMs = Math.max(0, Number(ms) || 0); },
    /** Feeds the resolution controller a made-up frame cost in ms instead of the measured one (null = off). */
    fakeCost(ms) { fakeCost = ms === null ? null : Number(ms); },
    get drs() { return { scale: drs.scale, detail: drs.detail, reason: drs.reason }; },
    pacer,
  },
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
      const spot = landingSpot();
      if (spot) {
        controls.landAt(spot.x, spot.z);
        ui.toast(spot.text, 4000);
        return;
      }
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
    stormWind(weather === 'storm');
    if (!env) return;
    env.lookColorWeight = lookWeight(); // blended in together with the weather
    env.setWeather(weather, 1, { duration: 1.5 });
    blendUntil = sceneUniforms.uTime.value + 1.5;
  },
  onParticles(kind) { setParticles(kind); },
  onQuality(level) {
    qualityChoice = isChoice(level) ? level : 'auto';
    store.set(STORE_KEY, qualityChoice);
    const next = startLevel(qualityChoice, isTouch);
    if (needsReload(quality, next) || (!mobile && (next === 'low') !== lightGrassBuilt)) {
      ui.toast(`正在切换到「${QUALITY_LABELS[next]}」画质，页面会重新加载…`);
      reloadPage({ resume: true });
      return;
    }
    auto.level = next;
    auto.steppedDown = false;
    applyQuality(next);
  },
  onWind(v) {
    windBeforeStorm = null; // set by hand: it stays
    setWind(v);
  },
  onViewpoint(i) {
    const vp = viewpoints[i];
    if (vp && controls) goTo(vp);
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
    world?.start(); // sound may begin after a click
    try { renderer?.domElement.focus({ preventScroll: true }); } catch { /* ignore */ }
  },
  onModal(open) {
    modal = open;
    if (controls) controls.suspended = open || !!bench;
  },
  onReload() { reloadPage({ resume: hook.ready }); },
  onPerf(on) {
    perfOn = !!on;
    ui.setPerf(perfOn ? perfNow() : null);
  },
  onBench(kind) { startBench(kind); },
  onBenchStop() { stopBench(); },
};

const ui = createUI({
  root: uiLayer,
  isTouch,
  lite: true, // no backdrop blur over the moving picture: the compositor would blur it again every frame
  maps: MAPS.map((m) => ({ id: m.id, title: m.title, subtitle: m.subtitle, note: m.note || (isTouch && m.heavy ? '较重' : null), thumb: THUMBS[m.id] || null })),
  initial: { mapId: entry.id, mode: 'walk', hour, timeFlow, weather, particles, quality: qualityChoice, wind, perf: perfOn },
  handlers,
});

const reported = new Map(); // message -> times seen
/** Shows an error once; the same one again (a failing frame loop) is only counted. */
function fail(error) {
  const e = error instanceof Error ? error : new Error(String(error?.message || error));
  const n = (reported.get(e.message) || 0) + 1;
  reported.set(e.message, n);
  if (n > 1 || reported.size > 20) return;
  errors.push(e);
  console.error(e);
  // Before the map is there the page behind the card is only a progress bar: offer ways on instead.
  const fatal = !hook.ready && (e.fatal === true || renderer === null || contextLost);
  const actions = [];
  if (!e.noWebGL) {
    if (fatal && entry.id !== 'hello') actions.push({ label: '打开最轻的地图「小岛」', run: () => gotoMap('hello') });
    if (quality !== 'low' && !mobile) actions.push({ label: '用低画质重试', run: retryLow });
  }
  try { ui.showError(e, { fatal, actions }); } catch { /* the UI itself failed */ }
}
addEventListener('error', (e) => fail(e.error || e.message));
addEventListener('unhandledrejection', (e) => fail(e.reason));

function retryLow() {
  qualityChoice = isTouch ? 'mobile' : 'low';
  store.set(STORE_KEY, qualityChoice);
  reloadPage();
}

/** Reloads the page, on another map if given, keeping what the user picked. resume: come back to this very view. */
function reloadPage({ map: id = entry.id, resume = false, extra = null } = {}) {
  if (reloading) return;
  reloading = true;
  const state = { map: id, at: Date.now(), quality: qualityChoice, perf: perfOn, ...extra };
  if (resume && controls && started) {
    const p = camera.position, d = camera.getWorldDirection(_look);
    state.resume = {
      mode: controls.mode, position: p.toArray(), hour, weather, particles, timeFlow: bench ? bench.timeFlow : timeFlow,
      wind: windBeforeStorm ?? wind, windKept: weather === 'storm' && windBeforeStorm === null,
      target: [p.x + d.x * 50, p.y + d.y * 50, p.z + d.z * 50],
    };
  }
  try { window.name = writeSession(handoff.host, state); } catch { /* ignore */ }
  if (id !== entry.id) try { location.hash = id; } catch { /* ignore */ }
  location.reload();
}
function gotoMap(id) {
  if (mapById(id)) reloadPage({ map: id });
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

let contextLost = false;
let rejectLost = () => {};
const lost = new Promise((_, reject) => { rejectLost = reject; });
lost.catch(() => {}); // only load() waits for it

function createRenderer() {
  // Phones render straight to the canvas (tile-based MSAA is nearly free there); every other level
  // antialiases in the post pipeline's own target.
  const r = new WebGLRenderer({ antialias: mobile, powerPreference: 'high-performance' });
  r.outputColorSpace = SRGBColorSpace;
  r.toneMapping = NoToneMapping;
  r.info.autoReset = false; // the post pipeline renders several times per frame
  configureRenderer(r);
  r.domElement.tabIndex = 0;
  r.domElement.setAttribute('aria-label', '3D 地图画面');
  app.prepend(r.domElement);
  r.domElement.addEventListener('webglcontextlost', (e) => {
    e.preventDefault(); // allows the browser to give the context back
    contextLost = true;
    const error = new Error('图形上下文丢失（显卡重置或内存不足）。请重新加载，或换用更低的画质。');
    if (hook.ready) { awaitContext(error); return; }
    fail(error);
    rejectLost(error);
  });
  r.domElement.addEventListener('webglcontextrestored', recover);
  return r;
}

/** The context went away while the map runs: the browser usually returns it at once, or when the page is shown again. */
function awaitContext(error) {
  ui.toast('画面中断了，正在恢复…', 4000);
  let visible = 0;
  const timer = setInterval(() => {
    if (reloading) clearInterval(timer);
    else if (!document.hidden && (visible += 250) >= 2000) {
      clearInterval(timer);
      if (!benchFailed(error, bench?.job)) fail(error);
    }
  }, 250);
}

/** A new context is empty: load the page again and come back to this very view (not over and over). */
function recover() {
  if (!hook.ready || reloading) return;
  const recoveries = performance.now() - readyAt > 60000 ? 0 : session.recoveries || 0;
  if (recoveries >= RECOVERIES) return; // awaitContext() shows the error card
  const job = bench?.job;
  reloadPage({ resume: true, extra: { recoveries: recoveries + 1, ...(job && { bench: { ...job, tries: job.tries + 1 } }) } });
}

// The canvas is resized at the start of a frame, right before it is drawn: resizing clears it, and a
// cleared canvas would flash.
let sizeKey = '';
let sizeDirty = false;
function applySize() {
  sizeDirty = false;
  if (!renderer) return;
  const w = Math.max(1, app.clientWidth), h = Math.max(1, app.clientHeight);
  if (camera.aspect !== w / h) newView(1000); // rotated: new buffers are no slow frame
  if (drs.enabled) drs.range(scaleRange(quality, pixelRatioFor(quality), w * h));
  const ratio = drs.scale;
  const key = `${w}x${h}@${ratio}`;
  if (key === sizeKey) return;
  sizeKey = key;
  camera.aspect = w / h;
  camera.fov = cameraFov(quality, camera.aspect);
  camera.updateProjectionMatrix();
  if (mobile) renderer.setSize(...bufferSize(w, h, ratio), false);
  else {
    renderer.setDrawingBufferSize(w, h, ratio);
    post?.setSize(w, h);
  }
}
/** Another place or window size: the frames of the next ms do not count, and what was too slow before may work here. */
function newView(ms) {
  drs.hold(performance.now(), ms);
  drs.forget();
  auto.hold(ms);
}

/** The size may have changed: now while loading, with the next frame once the loop runs. */
function resize() {
  sizeDirty = true;
  if (!hook.ready) applySize();
}

/** Shadows are the dominant cost on big maps: shorter shadow distance on the lower levels. */
function shadowFarFor(level) {
  if (level === 'mobile') return Math.min(baseShadowFar, MOBILE.shadowFar) * shadowFactor(drs.detail);
  if (level === 'low') return Math.min(baseShadowFar, 320);
  if (level === 'medium') return Math.min(baseShadowFar, 750);
  return baseShadowFar;
}

/** The geometry knob: draw and LOD distances of the props, grass reach, shadow distance. */
let shadowFar = null; // the distance asked for last (the environment may round it)
function applyDetail(detail) {
  map?.scatterer.setDetailScale?.(detail);
  world?.grass?.setDetailScale?.(detail);
  world?.setLayerDetail(detail);
  const far = shadowFarFor(quality);
  if (!env || far === shadowFar) return; // setting it redraws every shadow map
  shadowFar = far;
  env.setShadowRange(env.shadowRange, far);
}

// 'low' keeps the pipeline (one antialiased scene pass and the grade) and drops every other effect, the
// map's own wishes included.
const LOW_POST = { outline: 0, ao: 0, bloom: 0, shafts: 0, dof: 0, fxaa: false, msaa: 4 };
const NO_OVERRIDES = Object.fromEntries(Object.keys(LOW_POST).map((k) => [k, null]));
const postLevel = (level) => (level === 'low' ? 'gallery' : level);

function applyQuality(level) {
  quality = level;
  if (post) {
    post.setQuality(postLevel(level));
    post.set({ ...NO_OVERRIDES, ...map?.postOptions, ...(level === 'low' ? LOW_POST : null) });
  }
  resize();
  applyDetail(detailNow());
  auto.hold(1500);
  drs.hold(performance.now(), 1000);
  ui.setQuality(qualityChoice, quality);
}

/** After the resolution controller changed its mind. */
let detailApplied = 1;
const detailNow = () => (quality === 'low' ? Math.min(0.75, drs.detail) : drs.detail);
function applyScale() {
  resize();
  if (drs.detail === detailApplied) return;
  detailApplied = drs.detail;
  applyDetail(detailNow());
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

/** How much of the map's art-directed colours applies (they are tuned for one hour and clear weather). */
function lookWeight() {
  if (weather) return 0;
  return authoredHour === null ? 1 : 1 - smooth(1.5, 4, hourDistance(hour, authoredHour));
}

function applyHour() {
  if (!env) return;
  env.lookColorWeight = lookWeight();
  // setTime() would end a weather change that is still blending; the environment re-reads both fields
  // every frame until the blend is over.
  if (sceneUniforms.uTime.value < blendUntil) env.time = hour;
  else env.setTime(hour);
}

function setWind(v) {
  wind = Math.max(0, Number(v) || 0);
  sceneUniforms.uWindStrength.value = wind;
}
/** A storm blows: raise the wind with it, and put the old value back afterwards. */
function stormWind(on) {
  if (on && wind < STORM_WIND) {
    windBeforeStorm ??= wind;
    setWind(STORM_WIND);
  } else if (!on && windBeforeStorm !== null) {
    setWind(windBeforeStorm);
    windBeforeStorm = null;
  }
  ui.setWind(wind);
}

/** Particle systems per kind, built on first use, then only shown and hidden (no shader is rebuilt). */
const particleSets = new Map();
function setParticles(kind) {
  particles = kind || 'none';
  if (!env) return;
  if (!particleSets.size) particleSets.set('map', env.particles);
  for (const p of env.particles) p.object.visible = false;
  if (!particleSets.has(kind)) {
    env.particles = [];
    if (kind && kind !== 'none') env.addParticles({ kind });
    particleSets.set(kind, env.particles);
  }
  env.particles = particleSets.get(kind);
  for (const p of env.particles) p.object.visible = true;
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

const _look = new Vector3();
/** Where a walker who leaves the air above deep water or outside the map lands: the dry ground they look at,
 * else the nearest shore. null = right below, as usual. */
function landingSpot() {
  const c = camera.position, ground = controls.ground;
  const inside = ground.inBounds(c.x, c.z, (ground.margin ?? 2) + 1);
  if (inside && !(ground.waterAt(c.x, c.z) - ground.heightAt(c.x, c.z) > 1.3)) return null;
  camera.getWorldDirection(_look);
  const hit = pickGround(c.x, c.y, c.z, _look.x, _look.y, _look.z, ground);
  const spot = hit.hit && isDry(ground, hit.x, hit.z)
    ? { x: hit.x, z: hit.z, distance: Math.hypot(hit.x - c.x, hit.z - c.z) }
    : nearestDry(ground, c.x, c.z);
  if (!spot) return null;
  const far = Math.max(1, Math.round(spot.distance));
  return { ...spot, text: inside ? `脚下是水面，已落到 ${far} 米外的岸上` : `已回到地图内的地面（${far} 米外）` };
}

function goTo(pose) {
  controls.teleport(pose, { mode: pose.mode });
  newView(1000); // grass and props around the new place load now: that is not a slow machine
}

// ------------------------------------------------------------------ loading

const nextPaint = () => new Promise((resolve) => requestAnimationFrame(() => setTimeout(resolve, 0)));
const thumb = THUMBS[entry.id] || null;
const setStep = (step, progress) => ui.setLoading({ title: entry.title, step, progress, thumb });

async function load() {
  setStep('正在加载地图脚本…', 0.04);
  if (requested && requested !== entry.id) ui.toast(`没有找到地图「${requested}」，已打开「${entry.title}」`);
  if (crashed) ui.toast('上次加载没有完成，画质已改回「自动」', 5000);
  await nextPaint();
  document.getElementById('om-boot')?.remove(); // after the loading overlay has painted: no flash

  try {
    renderer = createRenderer();
  } catch (e) {
    const error = new Error('这个浏览器无法创建 WebGL 2 画面。请换用支持 WebGL 2 的浏览器，或打开硬件加速。');
    error.stack = `${error.message}\n${e?.stack || e}`;
    error.noWebGL = true;
    throw error;
  }
  gpu = new GpuTimer(renderer.getContext());
  if (!mobile) post = createPost(renderer, scene, camera, { quality: postLevel(quality), getSunDir: () => sceneUniforms.uSunDir.value });
  resize();
  new ResizeObserver(resize).observe(app);
  addEventListener('resize', resize); // also fires when the window moves to a screen with another pixel ratio

  const t0 = performance.now();
  const mod = await entry.load();
  setStep('正在塑造地形、水体和植被…', 0.12);
  await nextPaint();
  map = new WorldMap(mod.config || {});
  await mod.default(map);
  hook.timings.script = Math.round(performance.now() - t0);
  // Slow desktops: fewer grass blades (built once, at load). Phones get MOBILE_GRASS from the shader tier.
  if (lightGrassBuilt) map.grass(lightGrass({ ...GRASS_DEFAULTS, ...map.grassOptions }));
  if (mobile) map.environment({ shadowMapSize: MOBILE_SHADOWS.mapSize });

  setStep('正在生成模型与场景…', 0.5);
  await nextPaint();
  const t1 = performance.now();
  // Finished rocks and trees that came with the page (tools/artifact.mjs); anything else is generated now.
  hook.timings.packed = await openPack(globalThis.__OPENMAP_ASSETS).load(map.scatterer.instances.map((i) => i.name));
  delete globalThis.__OPENMAP_ASSETS;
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
  if (resume) {
    if (Number.isFinite(resume.hour)) hour = resume.hour;
    if (resume.weather !== weather) {
      weather = resume.weather || null;
      env.setWeather(weather);
      ui.setWeather(weather);
    }
  }
  setWind(wind);
  if (weather === 'storm' && !resume?.windKept) stormWind(true);
  if (particles !== 'map') setParticles(particles);
  applyHour();
  ui.setHour(hour);

  // Grass and small plants have noisy depth: no outlines on them, faint AO (as in the desktop viewer).
  post?.setMask([world.grass?.material, world.grass?.near?.material, ...(map.scatterer.smallMaterials?.() ?? [])]);
  applyQuality(quality);

  viewpoints = buildViewpoints();
  ui.setViewpoints(viewpoints.map((v) => ({ name: v.name })));
  controls = new PlayerControls({
    camera,
    dom: renderer.domElement,
    touchLayer,
    touch: isTouch,
    lite: isTouch || mobile,
    ground: groundOf(map),
  });
  controls.onModeChange = (mode) => ui.setMode(mode);
  controls.suspended = modal;
  const first = resume || viewpoints[0];
  controls.teleport(first, { mode: first.mode });
  ui.setMode(controls.mode);

  setStep('正在编译着色器…', 0.84);
  await nextPaint();
  const t2 = performance.now();
  try {
    // The programs depend on the target's colour space: compile for the one the scene is drawn into.
    renderer.setRenderTarget(post?.enabled ? post.sceneTarget : null);
    const compiled = renderer.compileAsync(scene, camera);
    renderer.setRenderTarget(null);
    await Promise.race([compiled, lost]); // a lost context never finishes compiling
  } catch (e) {
    if (contextLost) throw e;
    renderer.setRenderTarget(null); // anything else: compiled with the first frame instead
  }
  hook.timings.compile = Math.round(performance.now() - t2);

  setStep('正在铺设草地…', 0.93);
  await nextPaint();
  const t3 = performance.now();
  controls.update(0);
  world.settle(camera);
  draw(0);
  hook.timings.firstFrame = Math.round(performance.now() - t3);

  setStep('完成', 1);
  await nextPaint();
  hook.ready = true;
  readyAt = performance.now();
  store.set(LOADING_KEY, '');
  drs.hold(performance.now(), 2500);
  auto.level = quality;
  auto.hold(2500);
  requestAnimationFrame(tick);
  if (session.bench || resume) {
    ui.hideLoading({ started: true });
    handlers.onStart();
  } else {
    ui.hideLoading();
    ui.showStart();
  }
  if (session.bench) resumeBench(session.bench);
  else if (query.has('bench')) startBench(query.get('bench') === 'current' ? 'current' : 'all', Number(query.get('seconds')) || BENCH_SECONDS);
}

// ------------------------------------------------------------------ frame loop

let lastFrame = null; // rAF timestamp of the last rendered frame
let statAt = 0, hourUiT = 0;

document.addEventListener('visibilitychange', () => {
  // The time in the background is neither a slow frame nor something to catch up with.
  lastFrame = null;
  pacer.reset();
  drs.hold(performance.now(), 1500);
  auto.hold(1500);
  if (bench && !document.hidden) keepAwake(true); // the system took the lock away with the page
});

/** Draws the scene: through the post pipeline, or straight to the canvas with the grade in the materials. */
function draw(dt) {
  if (post) {
    post.setGrade(env.grade);
    post.render(dt);
  } else {
    setSceneGrade(env.grade);
    renderer.render(scene, camera);
  }
}

function onGpuSample(t, ms, least) {
  stats.pushGpu(t, ms);
  if (fakeCost === null) drs.pushGpu(t, ms, least);
  bench?.gpu(ms);
}

/** Computers without timer queries: look for finished fences a few times within the frame. */
function pollFence(times) {
  if (contextLost) return;
  gpu.poll(onGpuSample);
  if (times > 1) setTimeout(pollFence, 4, times - 1);
}

function tick(t) {
  requestAnimationFrame(tick);
  if (contextLost) return;
  gpu.poll(onGpuSample);
  if (!pacer.tick(t)) return;
  const t0 = performance.now();
  const interval = lastFrame === null ? 0 : t - lastFrame;
  lastFrame = t;
  const dt = Math.min(interval / 1000, 0.1); // the simulation never makes bigger steps
  if (sizeDirty) applySize();
  renderer.info.reset();
  sceneUniforms.uTime.value += dt;

  if (timeFlow) {
    hour = (hour + dt * HOURS_PER_SECOND) % 24;
    applyHour();
    hourUiT += dt;
    if (hourUiT > 0.1) { hourUiT = 0; ui.setHour(hour); }
  }

  bench?.step(t);
  controls.update(dt);
  world.update(camera, dt);
  gpu.begin(t);
  draw(dt);
  gpu.end(t);
  if (!mobile && gpu.mode === 'fence') setTimeout(pollFence, 5, 3); // finer than one look per refresh
  draws = renderer.info.render.calls;
  triangles = renderer.info.render.triangles;
  if (slowMs) while (performance.now() - t0 < slowMs) { /* debug.slowFrames */ }

  const cpu = performance.now() - t0;
  if (interval > 0) {
    stats.pushFrame(t, interval, cpu);
    bench?.frame(interval, cpu);
    const missed = interval > pacer.deadline;
    if (fakeCost === null) drs.pushFrame(t, cpu, missed);
    else drs.pushFrame(t, fakeCost, false);
    if (!mobile && qualityChoice === 'auto' && !bench) stepAuto(interval);
  }
  if (drs.update(t)) applyScale();

  if (t - statAt >= 500) {
    statAt = t;
    showStatus();
  }
}

function stepAuto(interval) {
  const before = quality;
  const s = stats.summary(lastFrame), idle = DESKTOP.drs.idle;
  const next = auto.push(interval, {
    gpu: s.gpuP90, busy: !(s.gpuP90 < idle && s.cpuP90 < idle), floor: drs.atFloor, ceiling: drs.atCeiling,
  });
  if (!next) return;
  applyQuality(next);
  if (auto.steppedDown) ui.toast(`画面较卡，已自动从「${QUALITY_LABELS[before]}」降到「${QUALITY_LABELS[next]}」画质`, 4000);
}

function showStatus() {
  const s = controls.state;
  ui.setStatus({
    fps: stats.summary(lastFrame).fps,
    mode: s.mode,
    speed: s.speed,
    altitude: camera.position.y,
    swimming: !!s.swimming,
    quality,
    x: camera.position.x,
    z: camera.position.z,
    heading: s.heading,
  });
  if (perfOn) ui.setPerf(perfNow());
}

// ------------------------------------------------------------------ performance figures, bench

/** Refresh rate of the display (Hz), null while no frame was short enough to tell. */
const refreshRate = () => (pacer.measured ? Math.round(pacer.refreshHz) : null);

/** Live figures: the 性能信息 overlay and window.__explore.perf. */
function perfNow() {
  const canvas = renderer?.domElement;
  const heap = performance.memory?.usedJSHeapSize;
  return {
    ...stats.summary(lastFrame ?? 0),
    level: quality,
    scale: drs.scale,
    detail: detailNow(),
    buffer: canvas ? [canvas.width, canvas.height] : null,
    draws,
    triangles,
    programs: renderer?.info.programs?.length ?? 0,
    heapMB: heap ? Math.round(heap / 1048576) : null,
    hz: refreshRate(),
    gpuTiming: gpu?.mode ?? null,
  };
}

let caps = null;
/** What this device can do (window.__explore.caps, part of the bench report). */
function capabilities() {
  if (caps || !renderer) return caps;
  const gl = renderer.getContext();
  let name = '';
  try {
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    name = String(gl.getParameter(ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER));
  } catch { /* masked */ }
  caps = {
    renderer: name,
    maxTextureSize: gl.getParameter(gl.MAX_TEXTURE_SIZE),
    maxSamples: gl.getParameter(gl.MAX_SAMPLES),
    floatLinear: !!gl.getExtension('OES_texture_float_linear'),
    timerQuery: !!gl.getExtension('EXT_disjoint_timer_query_webgl2'),
    parallelCompile: !!gl.getExtension('KHR_parallel_shader_compile'),
    cores: navigator.hardwareConcurrency ?? null,
    memoryGB: navigator.deviceMemory ?? null,
    dpr: devicePixelRatio,
    screen: [app.clientWidth, app.clientHeight],
    touch: isTouch,
    userAgent: navigator.userAgent,
  };
  return caps;
}

let awake = null; // the promise of a screen wake lock
/** Keeps the screen on during a bench, where the browser and the frame allow it. */
function keepAwake(on) {
  awake?.then((lock) => lock?.release()).catch(() => {});
  awake = null;
  if (!on) return;
  try { awake = navigator.wakeLock?.request('screen').catch(() => null) ?? null; } catch { /* not allowed in this frame */ }
}

/**
 * Bench: every map flies / walks its viewpoints for a minute. Several maps mean several page loads; the
 * results so far travel in the window.name hand-off: { seconds, level, queue: [ids left, this one first], done,
 * intervals and vsync (one entry per finished map), tries }.
 */
function startBench(kind, seconds = BENCH_SECONDS) {
  if (bench || !hook.ready || !(seconds > 0)) return;
  const rest = kind === 'all' ? MAPS.filter((m) => m.id !== entry.id).sort((a, b) => !!a.heavy - !!b.heavy).map((m) => m.id) : [];
  if (!started) ui.start();
  const job = { seconds, level: quality, queue: [entry.id, ...rest], done: [], intervals: [], vsync: [], tries: 0 };
  // An automatic drop to 'low' keeps the grass planted at load; the other maps would be measured with less.
  if (rest.length && !mobile && (quality === 'low') !== lightGrassBuilt) { reloadPage({ extra: { bench: job } }); return; }
  resumeBench(job);
}

/** A map that cannot be loaded or drawn: note it and go on. Returns false when no bench is running. */
function benchFailed(error, job) {
  if (!job?.queue.length) return false;
  const queue = job.queue.slice(1);
  const done = [...job.done, { id: entry.id, title: entry.title, error: String(error?.message || error) }];
  reloadPage({ map: queue[0] ?? 'hello', extra: { bench: { ...job, queue, done, tries: 0 } } });
  return true;
}

function resumeBench(job) {
  if (!job.queue.length) { showReport(job); return; } // the last map failed: only the report is left
  const total = job.done.length + job.queue.length;
  const label = `性能测试 ${job.done.length + 1}/${total} · ${entry.title}`;
  const segments = benchSegments(viewpoints, job.seconds);
  const frames = [], gpuMs = [];
  const clock = new BenchClock();
  let index = -1, settledAt = 0, busy = 0;
  const wasTimeFlow = timeFlow;
  timeFlow = false;
  const end = () => {
    bench = null;
    timeFlow = wasTimeFlow;
    controls.drive = null;
    controls.suspended = modal;
    keepAwake(false);
    clearHandoff();
    ui.setBench(null);
  };
  bench = {
    job,
    timeFlow: wasTimeFlow,
    end,
    gpu(ms) { if (index >= 0) gpuMs.push(ms); },
    frame(interval, cpu) {
      busy = cpu;
      if (index < 0 || lastFrame < settledAt) return;
      frames.push({ interval, cpu, scale: drs.scale, detail: detailNow(), draws, triangles });
    },
    step(t) {
      if (clock.step(t, busy)) settledAt = t + 500; // the screen was off: go on where the run stopped
      const at = clock.seconds;
      ui.setBench(`${label} · ${at < 0 ? '准备中' : `${Math.min(100, Math.floor((at / job.seconds) * 100))}%`}`);
      if (at < 0) return;
      if (at >= job.seconds) { finish(); return; }
      const i = segments.findIndex((s) => at < s.to);
      if (i === index || i < 0) return;
      index = i;
      settledAt = t + 500; // the jump itself is not part of the run
      newView(500);
      if (segments[i].vp) controls.teleport(segments[i].vp, { mode: segments[i].vp.mode });
      controls.drive = segments[i].drive;
    },
  };
  controls.suspended = true;
  keepAwake(true);

  function finish() {
    end();
    const vsync = pacer.refresh;
    job.done.push({
      id: entry.id, title: entry.title, level: quality,
      ...summarizeRun({ frames, gpu: gpuMs, seconds: job.seconds, target: 1000 / MOBILE.fps, vsync }),
      measuredSeconds: Math.round(frames.reduce((sum, f) => sum + f.interval, 0) / 100) / 10,
      interruptions: clock.interruptions,
    });
    job.intervals.push(frames.map((f) => Math.round(f.interval * 10) / 10));
    job.vsync.push(vsync);
    const queue = job.queue.slice(1);
    if (queue.length) {
      reloadPage({ map: queue[0], extra: { bench: { ...job, queue, tries: 0 } } });
      return;
    }
    goTo(viewpoints[0]);
    showReport(job);
  }
}

function showReport(job) {
  clearHandoff();
  hook.benchReport = {
    app: 'openmap', date: new Date().toISOString(), level: job.level, secondsPerMap: job.seconds, refreshHz: refreshRate(),
    overall: summarizeIntervals(job.intervals, { target: 1000 / MOBILE.fps, vsync: job.vsync }), maps: job.done, caps: capabilities(),
  };
  ui.showBenchResult(hook.benchReport);
}

function stopBench() {
  bench?.end();
}

load().catch((e) => {
  if (benchFailed(e, session.bench)) return;
  if (e && typeof e === 'object') e.fatal = true;
  fail(e);
});
