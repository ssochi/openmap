// The machinery under the game: renderer, quality tier, dynamic resolution, post pipeline, frame loop.
// Same two render paths as the explorer (src/explore/main.js): phones draw straight to an antialiased canvas with
// the mobile shader tier, computers go through the post pipeline.
import { NoToneMapping, PerspectiveCamera, SRGBColorSpace, Scene, WebGLRenderer } from 'three';
import { AutoLevel, DESKTOP, DrsController, FramePacer, FrameStats, GpuTimer, LEVELS, MOBILE, bufferSize, scaleRange, shadowFactor, startLevel } from '../explore/perf.js';
import { MOBILE_SHADOWS, configureRenderer } from '../render/shadows.js';
import { QUALITY, createPost } from '../render/post.js';
import { sceneUniforms, setSceneGrade } from '../render/scene.js';
import { setShaderFlag, setShaderTier } from '../render/tier.js';

export const nextPaint = () => new Promise((resolve) => requestAnimationFrame(() => setTimeout(resolve, 0)));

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
    this.running = false;
    this.draws = this.triangles = 0;
    this.last = null;
    this.baseShadowFar = 400;
    new ResizeObserver(() => { this.dirty = true; if (!this.running) this.resize(); }).observe(app);
    this.resize();
    document.addEventListener('visibilitychange', () => { this.last = null; this.pacer.reset(); this.calm(1500); });
    r.domElement.addEventListener('webglcontextlost', (e) => { e.preventDefault(); this.lost = true; this.onLost?.(); });
  }

  pixelRatio(level = this.quality) { return Math.min(devicePixelRatio || 1, level === 'mobile' ? MOBILE.scaleMax : QUALITY[level]?.pixelRatio ?? 2); }

  /** Another place or a cut: the next frames say nothing about the speed of the machine. */
  calm(ms = 800) { this.drs.hold(performance.now(), ms); this.level.hold(ms); }

  resize() {
    this.dirty = false;
    const w = Math.max(1, this.app.clientWidth), h = Math.max(1, this.app.clientHeight), { camera, drs, renderer } = this;
    drs.range(scaleRange(this.quality, this.pixelRatio(), w * h));
    const key = `${w}x${h}@${drs.scale}`;
    if (key !== this.sizeKey) {
      this.sizeKey = key;
      camera.aspect = w / h;
      if (this.mobile) renderer.setSize(...bufferSize(w, h, drs.scale), false);
      else { renderer.setDrawingBufferSize(w, h, drs.scale); this.post.setSize(w, h); }
    }
    this.lens();
  }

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
    const d = this.quality === 'low' ? Math.min(0.75, this.drs.detail) : this.drs.detail, { world, map } = this;
    if (!world) return;
    map.scatterer.setDetailScale?.(d);
    world.grass?.setDetailScale?.(d);
    world.setLayerDetail(d);
    const far = this.mobile ? Math.min(this.baseShadowFar, MOBILE.shadowFar) * shadowFactor(d) : Math.min(this.baseShadowFar, this.quality === 'low' ? 200 : 500);
    if (far !== this.shadowFar) { this.shadowFar = far; world.env.setShadowRange(world.env.shadowRange, far); }
  }

  async compile() {
    const { renderer, post } = this;
    try {
      renderer.setRenderTarget(post?.enabled ? post.sceneTarget : null);
      const done = renderer.compileAsync(this.scene, this.camera);
      renderer.setRenderTarget(null);
      await done;
    } catch { renderer.setRenderTarget(null); }
  }

  draw(dt) {
    const { env } = this.world;
    if (this.post) { this.post.setGrade(env.grade); this.post.render(dt); } else { setSceneGrade(env.grade); this.renderer.render(this.scene, this.camera); }
  }

  /** One frame of dt seconds: game, world, picture. */
  frame(dt) {
    if (this.dirty) this.resize();
    this.renderer.info.reset();
    sceneUniforms.uTime.value += dt;
    this.onFrame?.(dt);
    this.lens();
    this.world.update(this.camera, dt);
    this.draw(dt);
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
      if (this.manual || !this.pacer.tick(t)) return;
      const t0 = performance.now(), interval = this.last === null ? 0 : t - this.last;
      this.last = t;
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
