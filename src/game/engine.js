// The machinery under the game: renderer, quality tier, dynamic resolution, post pipeline, frame loop.
// Same two render paths as the explorer (src/explore/main.js): phones draw straight to an antialiased canvas with
// the mobile shader tier, computers go through the post pipeline.
import { NoToneMapping, PerspectiveCamera, SRGBColorSpace, Scene, WebGLRenderer } from 'three';
import { AutoLevel, DESKTOP, DrsController, FramePacer, FrameStats, GpuTimer, LEVELS, MOBILE, bufferSize, scaleRange, shadowFactor, startLevel } from '../explore/perf.js';
import { MOBILE_SHADOWS, configureRenderer } from '../render/shadows.js';
import { QUALITY, createPost } from '../render/post.js';
import { sceneUniforms, setSceneGrade } from '../render/scene.js';
import { getShaderTier, setShaderFlag, setShaderTier } from '../render/tier.js';
import { assetParts } from '../assets/registry.js';

/** After the next picture has been shown; a hidden page (a call comes in while loading) goes on without one. */
export const nextPaint = () => new Promise((resolve) => {
  if (document.hidden) { setTimeout(resolve, 0); return; }
  const late = setTimeout(resolve, 250);
  requestAnimationFrame(() => { clearTimeout(late); setTimeout(resolve, 0); });
});

/** Cuts long work into pieces: `await breath()` lets the page live when `ms` have gone by since it last did. */
export function breather(ms = 40) {
  let last = performance.now();
  return async () => {
    if (performance.now() - last < ms) return;
    await new Promise((resolve) => { setTimeout(resolve, 0); });
    last = performance.now();
  };
}

/**
 * Makes the parts of models ahead of map.build(), which then finds them: unpacked or generated, a few at a time.
 * plan: { full: keys, mobile: keys } of tools/game-artifact.mjs, as assetParts() names them; onProgress(0..1).
 */
export async function warmAssets(plan, onProgress = () => {}) {
  const keys = plan?.[getShaderTier()] ?? [], breath = breather();
  for (let i = 0; i < keys.length; i++) {
    const key = keys[i], a = key.indexOf('|'), b = key.lastIndexOf('|');
    try { assetParts(key.slice(0, a), JSON.parse(key.slice(a + 1, b)), Number(key.slice(b + 1))); } catch { /* a key of another build: made when it is needed */ }
    if (i % 8 === 0) onProgress(i / keys.length);
    await breath();
  }
  return keys.length;
}

const WAKE = 8000; // ms a lost picture may take to come back before the player is asked to open the page again
const WOODS = [0.9, 0.58]; // detail on phones: upright, sideways
const COMPILE = 30000; // ms: a driver that never says it is ready

export class Engine {
  /** app: the element that holds the canvas; choice: 'auto' or a level; touch: phone or tablet. */
  constructor({ app, choice = 'auto', touch = false }) {
    this.app = app;
    this.quality = startLevel(choice, touch);
    this.auto = choice === 'auto';
    this.mobile = this.quality === 'mobile';
    if (this.mobile) { // before any material exists
      setShaderTier('mobile');
      setShaderFlag('GRADE_FOLD', true);
    }
    this.scene = new Scene();
    this.camera = new PerspectiveCamera(50, 1, 0.12, 20000);
    this.fov = this.mobile ? 56 : 50; // vertical, the camera rig may change it
    const r = this.renderer = new WebGLRenderer({ antialias: this.mobile, powerPreference: 'high-performance' });
    r.outputColorSpace = SRGBColorSpace;
    r.toneMapping = NoToneMapping;
    r.info.autoReset = false;
    configureRenderer(r);
    r.domElement.setAttribute('aria-label', '游戏画面');
    app.prepend(r.domElement);
    this.pacer = new FramePacer({ fps: this.mobile ? MOBILE.fps : DESKTOP.fps });
    this.drs = new DrsController(this.mobile ? {} : { ...DESKTOP.drs, start: this.pixelRatio() * DESKTOP.start });
    this.stats = new FrameStats();
    this.level = new AutoLevel(this.quality);
    this.gpu = new GpuTimer(r.getContext());
    this.post = this.mobile ? null : createPost(r, this.scene, this.camera, { quality: this.quality, getSunDir: () => sceneUniforms.uSunDir.value });
    this.world = null;
    this.onFrame = null; // (dt) => void: the game, before the world
    this.onStill = null; // (dt) => void: what goes on while the world stands still behind a menu
    this.guest = null; // draws over the world or in its place (ui/figure.js): { still, stale, lively, update(dt), needs(), draw(dt), restored() }
    this.running = false;
    this.draws = this.triangles = 0;
    this.last = null;
    this.baseShadowFar = 400;
    new ResizeObserver(() => { this.dirty = true; if (!this.running) this.resize(); }).observe(app);
    this.resize();
    document.addEventListener('visibilitychange', () => { this.last = null; this.pacer.reset(); this.calm(1500); });
    // Phones take the graphics away from pages in the background. It mostly comes back, and three.js builds everything again.
    let giveUp = 0;
    r.domElement.addEventListener('webglcontextlost', (e) => {
      e.preventDefault();
      this.lost = true;
      this.onSleep?.(true);
      const ask = () => { if (!this.lost) return; if (document.hidden) giveUp = setTimeout(ask, 1000); else this.onLost?.(); };
      clearTimeout(giveUp);
      giveUp = setTimeout(ask, WAKE);
    });
    r.domElement.addEventListener('webglcontextrestored', () => {
      clearTimeout(giveUp);
      this.gpu = new GpuTimer(r.getContext());
      this.sizeKey = null;
      this.dirty = true;
      this.world?.env.sun?.shadow?.refreshFar?.();
      this.guest?.restored();
      this.lost = false;
      this.last = null;
      this.calm(3000);
      this.onSleep?.(false);
    });
  }

  pixelRatio(level = this.quality) { return Math.min(devicePixelRatio || 1, level === 'mobile' ? MOBILE.scaleMax : QUALITY[level]?.pixelRatio ?? 2); }

  /** Another place or a cut: the next frames say nothing about the speed of the machine. */
  calm(ms = 800) { this.drs.hold(performance.now(), ms); this.level.hold(ms); }

  resize() {
    this.dirty = false;
    const w = Math.max(1, this.app.clientWidth), h = Math.max(1, this.app.clientHeight), { camera, drs, renderer } = this;
    const range = scaleRange(this.quality, this.pixelRatio(), w * h);
    drs.range(range);
    // Behind a menu nothing is drawn but one figure: every pixel of the screen, and the post targets are left alone.
    const still = this.frozen, key = `${w}x${h}@${still ? `still ${range.max}` : drs.scale}`;
    if (key !== this.sizeKey) {
      const turned = camera.aspect > 1 !== w > h;
      this.sizeKey = key;
      camera.aspect = w / h;
      if (turned && this.world) this.detail();
      if (still) renderer.setDrawingBufferSize(w, h, range.max);
      else if (this.mobile) renderer.setSize(...bufferSize(w, h, drs.scale), false);
      else { renderer.setDrawingBufferSize(w, h, drs.scale); this.post.setSize(w, h); }
    }
    this.lens();
  }

  /** The world is neither simulated nor drawn: a menu lies over its last picture. */
  get frozen() { return !!this.guest?.still && !this.guest.stale; }

  /** Applies this.fov: vertical in landscape; a portrait phone sees a little more height, so that it is not a slit. */
  lens() {
    const { camera } = this, fov = camera.aspect < 1 ? Math.min(78, this.fov + 12) : this.fov;
    if (Math.abs(camera.fov - fov) < 0.01 && camera.aspect === this.aspect) return;
    camera.fov = fov;
    this.aspect = camera.aspect;
    camera.updateProjectionMatrix();
  }

  /** The world of map.build(this.scene); map.postOptions apply. */
  attach(map, world) {
    this.map = map;
    this.world = world;
    this.camera.far = Math.max(8000, map.size * 9);
    this.camera.updateProjectionMatrix();
    this.baseShadowFar = world.env.shadowFar;
    this.post?.setMask([world.grass?.material, world.grass?.near?.material, ...(map.scatterer.smallMaterials?.() ?? [])]);
    this.setQuality(this.quality);
  }

  static mapSettings(map, mobile) { if (mobile) map.environment({ shadowMapSize: MOBILE_SHADOWS.mapSize }); }

  setQuality(level) {
    this.quality = level;
    this.post?.setQuality(level);
    if (this.map?.postOptions) this.post?.set(this.map.postOptions);
    this.dirty = true;
    this.detail();
    this.calm(1500);
  }

  detail() {
    // A phone held sideways sees twice as much of the woods as an upright one: lighter trees a little earlier.
    const wide = this.mobile ? WOODS[this.camera.aspect > 1 ? 1 : 0] : 1, d = this.quality === 'low' ? Math.min(0.75, this.drs.detail) : Math.max(0.5, this.drs.detail * wide), { world, map } = this;
    if (!world) return;
    map.scatterer.setDetailScale?.(d);
    world.grass?.setDetailScale?.(d);
    world.setLayerDetail(d);
    const far = this.mobile ? Math.min(this.baseShadowFar, MOBILE.shadowFar) * shadowFactor(this.drs.detail) : Math.min(this.baseShadowFar, this.quality === 'low' ? 200 : 500);
    if (far !== this.shadowFar) { this.shadowFar = far; world.env.setShadowRange(world.env.shadowRange, far); }
  }

  /**
   * Everything the graphics card has to do once, before the first picture and in small pieces: programs (also those of
   * the fights), textures, vertices. onProgress(0..1, words) also as this.onProgress.
   */
  async compile(onProgress = this.onProgress ?? (() => {})) {
    const { renderer, post, scene, camera } = this, breath = breather(60), seen = new Set(), list = [];
    // A driver answers "is it linked" at once and "what went wrong" only when it is: ask that during development alone.
    renderer.debug.checkShaderErrors = !!import.meta.env?.DEV;
    const target = () => renderer.setRenderTarget(post?.enabled ? post.sceneTarget : null);
    const each = async (from, to, words, items, fn) => {
      for (let i = 0; i < items.length && !this.lost; i++) {
        try { fn(items[i]); } catch { /* done with the first picture instead */ }
        onProgress(from + ((to - from) * (i + 1)) / items.length, words);
        await breath();
      }
    };
    scene.traverse((o) => {
      if (!(o.isMesh || o.isPoints || o.isLine || o.isSprite) || !o.material) return;
      const key = `${[o.material].flat().map((m) => m.id)}|${!!o.isInstancedMesh}|${!!o.instanceColor}|${!!o.isSkinnedMesh}|${o.castShadow}`;
      if (!seen.has(key)) { seen.add(key); list.push(o); }
    });
    await each(0, 0.25, '磨墨…', list, (o) => {
      target();
      // One object at a time, without what hangs below it (that is in the list itself).
      const { children } = o;
      o.children = [];
      try { renderer.compile(o, camera, scene); } finally { o.children = children; renderer.setRenderTarget(null); }
    });
    const t0 = performance.now(), { programs } = renderer.info;
    for (let ready = 0; ready < programs.length && !this.lost && performance.now() - t0 < COMPILE;) {
      ready = programs.reduce((n, p) => n + (p.isReady() ? 1 : 0), 0);
      onProgress(0.25 + (0.35 * ready) / programs.length, '调颜色…');
      if (ready < programs.length) await new Promise((r) => { setTimeout(r, 30); });
    }
    await this.warm((k) => onProgress(0.6 + 0.4 * k, '晾符纸…'), each);
  }

  /** Draws every object that shows (and those of the fights) once, a few at a time, into a corner of the picture. */
  async warm(onProgress, each) {
    const { renderer, post, scene, camera } = this, was = new Map(), objects = [], textures = new Set(), materials = new Set();
    const shown = (o) => { for (let p = o; p; p = p.parent) if (!p.visible) return false; return true; };
    scene.traverse((o) => {
      if (!(o.isMesh || o.isPoints || o.isLine || o.isSprite) || !o.material) return;
      was.set(o, [o.visible, o.frustumCulled]);
      if (shown(o)) objects.push(o);
      for (const m of [o.material].flat()) if (!materials.has(m)) { materials.add(m); for (const t of texturesOf(m)) textures.add(t); }
    });
    const list = [...textures].filter((t) => !t.isRenderTargetTexture && t.image && (t.isDataTexture || t.isCanvasTexture || t.source?.dataReady !== false));
    const total = list.length + objects.length;
    await each(0, 1, '', list, (t) => { renderer.initTexture(t); onProgress((list.indexOf(t) + 1) / total); });
    const { autoUpdate } = renderer.shadowMap, view = post?.enabled ? post.sceneTarget.viewport : null, full = view?.clone(), background = scene.background;
    renderer.shadowMap.autoUpdate = false;
    for (const o of objects) o.visible = false;
    let done = list.length;
    const breath = breather(50);
    try {
      for (let i = 0, n = 1; i < objects.length && !this.lost; i += n) {
        const some = objects.slice(i, i + n), t0 = performance.now();
        for (const o of some) { o.visible = true; o.frustumCulled = false; }
        if (view) { view.set(0, 0, 64, 64); renderer.setRenderTarget(post.sceneTarget); }
        try { renderer.render(scene, camera); } catch { /* with the first picture instead */ }
        renderer.setRenderTarget(null);
        for (const o of some) { o.visible = false; o.frustumCulled = was.get(o)[1]; }
        done += some.length;
        onProgress(done / total);
        const ms = performance.now() - t0;
        n = ms > 60 ? 1 : Math.min(12, ms < 25 ? n + 2 : n);
        await breath();
      }
    } finally {
      for (const [o, [visible, culled]] of was) { o.visible = visible; o.frustumCulled = culled; }
      if (view) view.copy(full);
      scene.background = background;
      renderer.shadowMap.autoUpdate = autoUpdate;
    }
  }

  draw(dt) {
    const { guest } = this;
    if (guest?.still && guest.stale) { // the screen has turned, or the graphics are back: the world sits for another picture
      this.resize();
      this.world.update(this.camera, 0);
    }
    if (!this.frozen) this.picture(dt);
    guest?.draw(dt);
  }

  picture(dt) {
    const { env } = this.world;
    if (this.post) { this.post.setGrade(env.grade); this.post.render(dt); } else { setSceneGrade(env.grade); this.renderer.render(this.scene, this.camera); }
  }

  /** One frame of dt seconds: game, world, picture. */
  frame(dt) {
    if (this.dirty) this.resize();
    this.renderer.info.reset();
    if (this.guest?.still) {
      this.onStill?.(dt);
      this.guest.update(dt);
      if (this.guest.still) { // onStill may have closed the menu
        if (this.dirty) this.resize();
        if (this.guest.needs()) this.draw(dt);
        this.count();
        return;
      }
      if (this.dirty) this.resize();
      dt = 0;
    } else this.guest?.update(dt);
    sceneUniforms.uTime.value += dt;
    this.onFrame?.(dt);
    this.lens();
    this.world.update(this.camera, dt);
    this.draw(dt);
    this.count();
  }

  count() {
    this.draws = this.renderer.info.render.calls;
    this.triangles = this.renderer.info.render.triangles;
  }

  run() {
    this.running = true;
    this.calm(2500);
    const tick = (t) => {
      requestAnimationFrame(tick);
      if (this.lost) return;
      this.gpu.poll((at, ms, least) => { this.stats.pushGpu(at, ms); this.drs.pushGpu(at, ms, least); });
      if (this.manual || (!this.pacer.tick(t) && !(this.guest?.still && this.guest.lively))) return;
      const t0 = performance.now(), interval = this.last === null ? 0 : t - this.last;
      this.last = t;
      if (this.guest?.still) { this.frame(Math.min(interval / 1000, 0.1)); this.calm(400); return; } // says nothing about the speed of the machine
      this.gpu.begin(t);
      this.frame(Math.min(interval / 1000, 0.1));
      this.gpu.end(t);
      const cpu = performance.now() - t0;
      if (interval > 0) {
        this.stats.pushFrame(t, interval, cpu);
        this.drs.pushFrame(t, cpu, interval > this.pacer.deadline);
        if (!this.mobile && this.auto) this.step(interval);
      }
      if (this.drs.update(t)) { this.dirty = true; this.detail(); }
    };
    requestAnimationFrame(tick);
  }

  step(interval) {
    const s = this.stats.summary(this.last), idle = DESKTOP.drs.idle;
    const next = this.level.push(interval, { gpu: s.gpuP90, busy: !(s.gpuP90 < idle && s.cpuP90 < idle), floor: this.drs.atFloor, ceiling: this.drs.atCeiling });
    if (next && LEVELS.includes(next)) this.setQuality(next);
  }
}

/** Textures of a material: its maps and those among its uniforms (shaders patched at compile time keep theirs in userData). */
function texturesOf(material) {
  const out = [], look = (v) => { if (v?.isTexture) out.push(v); };
  for (const k in material) look(material[k]);
  for (const set of [material.uniforms, material.userData?.uniforms, material.userData?.ground]) for (const k in set ?? {}) look(set[k]?.value ?? set[k]);
  return out;
}
