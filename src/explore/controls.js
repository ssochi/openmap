// First-person controls of the explorer: walk (default), fly and orbit, for mouse + keyboard and touch.
//
//   const controls = new PlayerControls({ camera, dom: canvas, touchLayer, ground, touch });
//   controls.update(dt);   // every frame, before world.update(camera, dt)
//
// ground: { heightAt(x, z), waterAt(x, z) -> level or -Infinity, inBounds(x, z, margin), size } plus the
// optional limits and props described in physics.js.
// The movement physics (walking, swimming, flying, ground picking) is pure and lives in physics.js.
//
// Keys: W/S or Up/Down forward/back, A/D strafe, Left/Right turn (walk, fly; orbit: they pan),
// Shift run (fly: x4 boost), Space jump (fly: up), E up, Q/C down (fly). Mouse: drag with the left or
// right button to look, or lockPointer() for mouse-look; the wheel sets the fly speed. Touch: a dynamic
// joystick on the left 45 % of the screen, drag on the right to look, buttons bottom-right.
// Orbit mode is three's OrbitControls; WASD / arrows pan its target over the ground.
import { Euler, Quaternion, Vector3 } from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import {
  FLY, STICK, WALK,
  createFlyState, createWalkState, floorAt, flyRadius, headingOf, len2, orbitPivot, placeWalker,
  stepFly, stepWalk, stickInput, wheelFlySpeed, yawPitchOf,
} from './physics.js';

const MODES = ['walk', 'fly', 'orbit'];
const LOOK_MOUSE = 0.0032; // rad per px
const LOOK_TOUCH = 0.005;
const PITCH_MAX = (88 * Math.PI) / 180;
const KEY_TURN = 1.9; // rad/s, arrows left / right
const MAX_LOCK_DELTA = 160; // px per event: pointer-lock movement spikes are clipped
const LOCK_TIMEOUT = 1000; // ms
const ORBIT_PAN = 8; // m/s (Shift: ORBIT_PAN_FAST), scaled up with the orbit distance beyond 40 m
const ORBIT_PAN_FAST = 30;
const ORBIT_REACH = 1.5; // farthest orbit distance: size x this
const ORBIT_CLEARANCE = 1.5; // the orbit camera stays this far above ground and water (m)
const ORBIT_FOLLOW = 0.3; // time constant of the target's height following the ground while panning (s)
const DROP_MAX = 30; // switching to walk higher than this above the ground (m) glides down instead of falling
const OWN_KEYS = new Set([
  'KeyW', 'KeyA', 'KeyS', 'KeyD', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight',
  'ShiftLeft', 'ShiftRight', 'Space', 'KeyE', 'KeyQ', 'KeyC',
]);
const STYLE_ID = 'om-controls-style';
const FONT = '"PingFang SC","Hiragino Sans GB","Microsoft YaHei","Noto Sans SC",system-ui,sans-serif';
const ACCENT = 'var(--om-accent, #e0b66e)';

const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const fin = (v, d) => (typeof v === 'number' && Number.isFinite(v) ? v : d);

const CSS = `
.omc-root{position:absolute;inset:0;overflow:hidden;pointer-events:none;user-select:none;-webkit-user-select:none;
  -webkit-touch-callout:none;-webkit-tap-highlight-color:transparent;font-family:${FONT};color:#f4ede1}
.omc-root[data-mode="orbit"]{display:none}
.omc-hint{position:absolute;left:calc(30px + env(safe-area-inset-left, 0px));bottom:calc(30px + env(safe-area-inset-bottom, 0px));
  width:120px;height:120px;box-sizing:border-box;border-radius:50%;border:1.5px dashed rgba(244,237,225,.5);
  background:radial-gradient(circle,rgba(14,22,30,.34) 0 30%,rgba(14,22,30,.14) 31% 100%);display:flex;align-items:center;
  justify-content:center;font-size:14px;letter-spacing:.1em;color:rgba(244,237,225,.9);text-shadow:0 1px 3px rgba(0,0,0,.6);
  transition:opacity .2s}
.omc-root.omc-sticking .omc-hint{opacity:0}
.omc-stick{position:absolute;left:0;top:0;width:120px;height:120px;margin:-60px 0 0 -60px;box-sizing:border-box;border-radius:50%;
  border:1.5px solid rgba(244,237,225,.55);background:rgba(14,22,30,.4);box-shadow:0 6px 22px rgba(0,0,0,.25);
  -webkit-backdrop-filter:blur(8px);backdrop-filter:blur(8px);opacity:0;visibility:hidden;transition:opacity .12s,visibility .12s}
.omc-root.omc-sticking .omc-stick{opacity:1;visibility:visible}
.omc-knob{position:absolute;left:50%;top:50%;width:54px;height:54px;margin:-27px 0 0 -27px;border-radius:50%;
  background:rgba(244,237,225,.94);box-shadow:0 2px 10px rgba(0,0,0,.35)}
.omc-stick.omc-fast .omc-knob{background:${ACCENT}}
.omc-btns{position:absolute;right:calc(14px + env(safe-area-inset-right, 0px));bottom:calc(16px + env(safe-area-inset-bottom, 0px));
  width:160px;height:170px;pointer-events:none}
.omc-btn{position:absolute;box-sizing:border-box;width:64px;height:64px;margin:0;padding:0;border-radius:50%;
  border:1.5px solid rgba(244,237,225,.6);background:rgba(14,22,30,.62);-webkit-backdrop-filter:blur(10px);backdrop-filter:blur(10px);
  color:#f7f1e6;font:600 23px/1 ${FONT};text-shadow:0 1px 2px rgba(0,0,0,.55);box-shadow:0 4px 16px rgba(0,0,0,.3);
  display:none;align-items:center;justify-content:center;pointer-events:auto;touch-action:none;cursor:pointer;
  -webkit-tap-highlight-color:transparent;-webkit-user-select:none;user-select:none;transition:transform .08s,background-color .12s}
.omc-btn:focus{outline:none}
.omc-btn:focus-visible{outline:2px solid ${ACCENT};outline-offset:3px}
.omc-btn.omc-active{transform:scale(.92);background:${ACCENT};border-color:${ACCENT};color:#1b1f24;text-shadow:none}
.omc-btn[aria-pressed="true"]{background:${ACCENT};border-color:${ACCENT};color:#1b1f24;text-shadow:none}
.omc-root[data-mode="walk"] .omc-jump,.omc-root[data-mode="walk"] .omc-run,.omc-root[data-mode="fly"] .omc-run,
.omc-root[data-mode="fly"] .omc-up,.omc-root[data-mode="fly"] .omc-down{display:flex}
.omc-jump{right:0;bottom:0;width:78px;height:78px;font-size:27px}
.omc-run{right:92px;bottom:7px}
.omc-up{right:7px;bottom:84px}
.omc-down{right:7px;bottom:6px}
.omc-lite .omc-stick,.omc-lite .omc-btn{-webkit-backdrop-filter:none;backdrop-filter:none}
.omc-lite .omc-stick{background:rgba(14,22,30,.5)}
.omc-lite .omc-btn:not(.omc-active):not([aria-pressed="true"]){background:rgba(14,22,30,.74)}
@media (prefers-reduced-motion: reduce){.omc-hint,.omc-stick,.omc-btn{transition:none}}
`;

let styleUsers = 0;
function useStyle(doc) {
  styleUsers++;
  if (doc.getElementById(STYLE_ID)) return;
  const el = doc.createElement('style');
  el.id = STYLE_ID;
  el.textContent = CSS;
  (doc.head || doc.documentElement).appendChild(el);
}
function dropStyle(doc) {
  styleUsers = Math.max(0, styleUsers - 1);
  if (styleUsers === 0) doc.getElementById(STYLE_ID)?.remove();
}

function isFormTarget(t) {
  if (!t || t.nodeType !== 1) return false;
  if (t.isContentEditable) return true;
  const tag = t.tagName;
  return tag === 'INPUT' || tag === 'SELECT' || tag === 'TEXTAREA';
}

/** Buttons and links handle Space / Enter themselves. */
function isButtonTarget(t) {
  if (!t || t.nodeType !== 1) return false;
  if (typeof t.closest === 'function') return !!t.closest('button, a[href], summary, [role="button"]');
  return t.tagName === 'BUTTON' || t.tagName === 'A';
}

/** OrbitControls keeps damped motion between update() calls; drop it when the mode changes. */
function stopOrbitMotion(o) {
  o._sphericalDelta?.set?.(0, 0, 0);
  o._panOffset?.set?.(0, 0, 0);
  if (typeof o._scale === 'number') o._scale = 1;
}

export class PlayerControls {
  /**
   * @param {object} o
   *   camera      THREE.PerspectiveCamera (this class owns its position / orientation)
   *   dom         the canvas (pointer, wheel and context-menu events)
   *   touchLayer  element for the on-screen joystick and buttons (only used with touch: true)
   *   ground      { heightAt, waterAt, inBounds, size }
   *   touch       show the touch controls
   *   lite        no backdrop blur behind the touch controls (phones would re-blur it every frame)
   *   mode        initial mode, default 'walk'
   */
  constructor({ camera, dom, touchLayer = null, ground, touch = false, lite = false, mode = 'walk' } = {}) {
    if (!camera || !dom || !ground || typeof ground.heightAt !== 'function') throw new TypeError('PlayerControls needs { camera, dom, ground }');
    this.camera = camera;
    this.dom = dom;
    this.touchLayer = touchLayer;
    this.ground = ground;
    this.touch = !!touch;
    this.lite = !!lite;
    /** Scripted input (bench): { forward, right, turn (rad/s) } or null. */
    this.drive = null;
    /** Called with the new mode whenever it changes (setMode, teleport). */
    this.onModeChange = null;
    /** Base fly speed (m/s), changed with the mouse wheel in fly mode. */
    this.flySpeed = FLY.speed;

    this._doc = dom.ownerDocument || globalThis.document || null;
    this._win = this._doc?.defaultView || globalThis.window || null;
    this._mode = MODES.includes(mode) ? mode : 'walk';
    this._disposed = false;
    this._walk = createWalkState();
    this._fly = createFlyState();
    this._yaw = 0;
    this._pitch = 0;
    this._in = { forward: 0, right: 0, up: 0, yaw: 0, pitch: 0, run: false, boost: false, jump: false, speed: FLY.speed };
    this._keys = new Set();
    this._jumpQueued = false;
    this._running = false;
    this._dragId = null; this._dragX = 0; this._dragY = 0; this._dragK = LOOK_MOUSE;
    this._lookId = null; this._lookX = 0; this._lookY = 0;
    this._stickId = null; this._stickCX = 0; this._stickCY = 0; this._stickRun = false;
    this._stick = { forward: 0, right: 0, deflection: 0, run: false };
    this._runToggle = false;
    this._holdUp = false;
    this._holdDown = false;
    this._locked = false;
    this._skipLockMove = false;
    this._pendingLocks = new Set();
    this._listeners = [];
    this._dip = 0; this._dipV = 0; // landing dip (camera only)
    this._bob = 0; this._bobAmp = 0; this._bobT = 0; // floating while swimming (camera only)
    this._orbitSpeed = 0;
    this._panLift = null; // height of the orbit target above the ground while it is being panned
    this._panTo = new Vector3();
    this._glide = null; // gliding down to a walking pose
    this._suspended = false;
    this._yp = { yaw: 0, pitch: 0 };
    this._hit = { x: 0, y: 0, z: 0, hit: false, distance: 0 };
    this._euler = new Euler(0, 0, 0, 'YXZ');
    this._v1 = new Vector3();
    this._v2 = new Vector3();
    this._lastPos = new Vector3();
    this._lastQuat = new Quaternion();
    this._prevTarget = new Vector3();

    // OrbitControls aims the camera at its default target when constructed: keep the pose.
    const pos = camera.position.clone(), quat = camera.quaternion.clone();
    const orbit = new OrbitControls(camera, dom);
    camera.position.copy(pos);
    camera.quaternion.copy(quat);
    orbit.enabled = false;
    orbit.enableDamping = true;
    orbit.maxPolarAngle = Math.PI * 0.97;
    orbit.minDistance = 2;
    orbit.maxDistance = this._orbitReach();
    /** The OrbitControls used in orbit mode (enabled only there). */
    this.orbit = orbit;
    if (dom.style) dom.style.touchAction = 'none';

    this._reducedMotion = false;
    try {
      const mq = this._win?.matchMedia?.('(prefers-reduced-motion: reduce)');
      if (mq) {
        this._reducedMotion = !!mq.matches;
        this._on(mq, 'change', () => { this._reducedMotion = !!mq.matches; });
      }
    } catch { /* no matchMedia */ }

    this._bindEvents();
    if (this.touch && touchLayer && this._doc) this._buildTouch();

    // Start from the camera's pose (walk: eye on the ground right away).
    this._lookFromCamera();
    const p = camera.position;
    if (this._mode === 'orbit') {
      this._orbitAhead();
    } else {
      const s = this._place(this._mode, p.x, p.y, p.z);
      this._writeCamera(s.x, s.y, s.z);
    }
    this._syncTouchMode();
    this._setCursor('grab');
    this._syncLast();
  }

  // ---------------------------------------------------------------- public API

  get mode() {
    return this._mode;
  }

  /** Switch between 'walk', 'fly' and 'orbit' keeping the view continuous. */
  setMode(mode) {
    if (this._disposed || !MODES.includes(mode) || mode === this._mode) return;
    const prev = this._mode;
    const cam = this.camera.position;
    this._releasePointers();
    this._glide = null;
    if (prev === 'orbit') this._orbitOff();
    if (mode === 'walk' && cam.y - floorAt(this.ground, cam.x, cam.z) > DROP_MAX) {
      this._startGlide(cam.x, cam.z);
    } else if (mode === 'walk') {
      // Keep the pose and fall to the ground with gravity (keeping a sane share of the flight speed).
      const w = this._walk, f = this._fly;
      let vx = 0, vy = 0, vz = 0;
      if (prev === 'fly') { vx = f.vx; vy = f.vy; vz = f.vz; }
      const hs = len2(vx, vz);
      if (hs > WALK.runSpeed) { vx *= WALK.runSpeed / hs; vz *= WALK.runSpeed / hs; }
      Object.assign(w, {
        x: cam.x, y: cam.y, z: cam.z, vx, vy: clamp(vy, -WALK.terminal, WALK.jumpSpeed), vz,
        grounded: false, swimming: false, airTime: WALK.coyoteTime, jumped: true, jumpBuffer: 0,
        viewOffset: 0, stopRate: 0, landed: 0, splash: false, speed: len2(vx, vz), lift: 0,
      });
    } else if (mode === 'fly') {
      const w = this._walk, f = this._fly;
      f.x = cam.x; f.y = cam.y; f.z = cam.z;
      if (prev === 'walk') { f.vx = w.vx; f.vy = w.grounded || w.swimming ? 0 : w.vy; f.vz = w.vz; } else { f.vx = f.vy = f.vz = 0; }
      f.speed = len2(f.vx, f.vz);
    } else {
      this._orbitAhead();
    }
    this._mode = mode;
    this._dip = this._dipV = 0;
    this._bob = this._bobAmp = 0;
    if (mode !== 'orbit') this._writeCamera(cam.x, cam.y, cam.z);
    this._afterModeChange(prev);
  }

  /** Walk mode at (x, z), gliding there from wherever the camera is (a second or so). */
  landAt(x, z) {
    if (this._disposed) return;
    const prev = this._mode;
    this._releasePointers();
    if (prev === 'orbit') this._orbitOff();
    this._mode = 'walk';
    this._dip = this._dipV = 0;
    this._bob = this._bobAmp = 0;
    this._startGlide(x, z);
    this._afterModeChange(prev);
  }

  /** True while an overlay or the bench owns the input: keys, pointers and touch buttons are ignored, held ones released. */
  get suspended() {
    return this._suspended;
  }
  set suspended(on) {
    this._suspended = !!on;
    if (on) this._releaseAll();
    this.orbit.enabled = this._mode === 'orbit' && !on;
  }

  /**
   * Jump to a pose: { position: [x, y, z], target: [x, y, z] }, optionally switching mode.
   * Walk puts the eye on the ground (+1.7 m) right away. A null / missing height means "from the
   * ground": position -> fly + 40 m, target -> ground + 1.5 m. Without a target the view direction is kept.
   */
  teleport(pose, opts) {
    if (this._disposed) return;
    const prev = this._mode;
    const next = MODES.includes(opts?.mode) ? opts.mode : prev;
    const cam = this.camera.position;
    const P = Array.isArray(pose?.position) ? pose.position : null;
    const T = Array.isArray(pose?.target) ? pose.target : null;
    const x = fin(P?.[0], cam.x), z = fin(P?.[2], cam.z);
    const y = P ? (Number.isFinite(P[1]) ? P[1] : null) : cam.y;
    let tx = 0, ty = 0, tz = 0;
    if (T) {
      tx = fin(T[0], x);
      tz = fin(T[2], z);
      ty = Number.isFinite(T[1]) ? T[1] : floorAt(this.ground, tx, tz) + 1.5;
    }
    this._releasePointers();
    this._glide = null;
    if (prev === 'orbit' && next !== 'orbit') this._orbitOff();
    this._mode = next;
    this._dip = this._dipV = 0;
    this._bob = this._bobAmp = 0;
    if (next === 'orbit') {
      cam.set(x, y ?? floorAt(this.ground, x, z) + 40, z);
      if (T) this._orbitOn(tx, ty, tz);
      else this._orbitAhead();
    } else {
      const s = this._place(next, x, y, z);
      if (T) this._lookAt(tx - s.x, ty - s.y, tz - s.z);
      this._writeCamera(s.x, s.y, s.z);
    }
    this._afterModeChange(prev);
  }

  /** Advance one frame: call before world.update(camera, dt). */
  update(dt) {
    if (this._disposed) return;
    dt = dt > 0 ? Math.min(dt, 0.1) : 0;
    this._adoptExternal();
    const inp = this._gather(dt);
    const mode = this._mode;
    if (mode === 'walk' && this._glide) {
      this._stepGlide(dt);
      this._running = false;
    } else if (mode === 'walk') {
      inp.jump = this._jumpQueued;
      const w = stepWalk(this._walk, inp, dt, this.ground);
      this._effects(w, dt);
      // Effects never take the eye down to the world's own floor (ground / water + 0.4 m).
      const y = Math.max(w.y + w.viewOffset + w.lift + this._dip + this._bob, (w.water > w.ground ? w.water : w.ground) + 0.41);
      this._writeCamera(w.x, y, w.z);
      this._running = inp.run && w.speed > 0.1 && (inp.forward !== 0 || inp.right !== 0);
    } else if (mode === 'fly') {
      const f = stepFly(this._fly, inp, dt, this.ground);
      this._writeCamera(f.x, f.y, f.z);
      this._running = inp.boost && (inp.forward !== 0 || inp.right !== 0 || inp.up !== 0);
    } else {
      this._prevTarget.copy(this.orbit.target);
      this._orbitPan(inp, dt);
      this.orbit.update();
      this._orbitLimits();
      if (dt > 0) {
        // Speed over the ground of the orbit target (keyboard or OrbitControls panning).
        const p = this.orbit.target, q = this._prevTarget;
        const v = len2(p.x - q.x, p.z - q.z) / dt;
        this._orbitSpeed += (v - this._orbitSpeed) * (1 - Math.exp(-dt / 0.2));
      }
      this._running = inp.boost && (inp.forward !== 0 || inp.right !== 0);
    }
    this._jumpQueued = false;
    this._syncLast();
  }

  /**
   * Mouse-look with a locked pointer. Call from a click / key handler. Resolves true once the
   * pointer is locked to the canvas, false on any failure (refusal, sandbox, orbit mode, timeout).
   */
  lockPointer() {
    const dom = this.dom, doc = this._doc;
    if (this._disposed || !doc || this._mode === 'orbit' || typeof dom.requestPointerLock !== 'function') return Promise.resolve(false);
    if (doc.pointerLockElement === dom) return Promise.resolve(true);
    return new Promise((resolve) => {
      let done = false, timer = 0;
      const onChange = () => { if (doc.pointerLockElement === dom) finish(true); };
      const onError = () => finish(false);
      const finish = (ok) => {
        if (done) return;
        done = true;
        clearTimeout(timer);
        doc.removeEventListener('pointerlockchange', onChange);
        doc.removeEventListener('pointerlockerror', onError);
        this._pendingLocks.delete(finish);
        resolve(ok);
      };
      this._pendingLocks.add(finish);
      doc.addEventListener('pointerlockchange', onChange);
      doc.addEventListener('pointerlockerror', onError);
      timer = setTimeout(() => finish(doc.pointerLockElement === dom), LOCK_TIMEOUT);
      try {
        const r = dom.requestPointerLock();
        if (r && typeof r.then === 'function') r.then(() => { if (doc.pointerLockElement === dom) finish(true); }, () => finish(false));
      } catch {
        finish(false);
      }
    });
  }

  unlockPointer() {
    try {
      if (this._doc && this._doc.pointerLockElement === this.dom) this._doc.exitPointerLock();
    } catch { /* ignore */ }
  }

  /** Snapshot for the HUD: heading in degrees clockwise from north, speed = horizontal m/s. */
  get state() {
    const p = this.camera.position;
    const mode = this._mode;
    return {
      mode,
      speed: mode === 'walk' ? this._walk.speed : mode === 'fly' ? this._fly.speed : this._orbitSpeed,
      grounded: mode === 'walk' && !this._glide && this._walk.grounded,
      swimming: mode === 'walk' && this._walk.swimming,
      running: this._running,
      flySpeed: this.flySpeed,
      position: { x: p.x, y: p.y, z: p.z },
      heading: this._heading(),
    };
  }

  dispose() {
    if (this._disposed) return;
    this.unlockPointer();
    for (const finish of [...this._pendingLocks]) finish(false);
    this._releasePointers();
    for (const [target, type, fn, opts] of this._listeners) target.removeEventListener(type, fn, opts);
    this._listeners.length = 0;
    this._keys.clear();
    this.orbit.dispose();
    if (this._root) {
      this._root.remove();
      this._root = null;
      dropStyle(this._doc);
    }
    this._disposed = true;
  }

  // ------------------------------------------------------------------- internals

  _on(target, type, fn, opts) {
    if (!target || typeof target.addEventListener !== 'function') return;
    target.addEventListener(type, fn, opts);
    this._listeners.push([target, type, fn, opts]);
  }

  _emit(mode) {
    if (typeof this.onModeChange !== 'function') return;
    try {
      this.onModeChange(mode);
    } catch (e) {
      setTimeout(() => { throw e; }); // report it without leaving the controls half-switched
    }
  }

  _afterModeChange(prev) {
    this._syncLast();
    if (this._mode === prev) return;
    if (this._mode === 'orbit') this.unlockPointer();
    this._syncTouchMode();
    this._setRun(false); // walking fast is no wish to fly at 100 m/s
    this._setCursor('grab');
    this._emit(this._mode);
  }

  /** Physics state for a mode at (x, y, z); y = null -> on the ground (walk) or 40 m above it (fly). */
  _place(mode, x, y, z) {
    if (mode === 'walk') return placeWalker(this._walk, this.ground, x, z);
    const f = this._fly;
    f.x = x; f.z = z; f.y = y ?? floorAt(this.ground, x, z) + 40;
    f.vx = f.vy = f.vz = 0;
    return stepFly(f, this._in, 0, this.ground); // dt = 0: only applies the limits
  }

  _orbitReach() {
    return Math.max(10, fin(this.ground.size, 1000) * ORBIT_REACH);
  }

  _orbitOn(tx, ty, tz) {
    const o = this.orbit;
    o.target.set(tx, ty, tz);
    stopOrbitMotion(o);
    o.maxDistance = this._orbitReach();
    o.enabled = !this._suspended;
    o.update();
    this._panLift = null;
    this._orbitSpeed = 0;
  }

  /** Orbit around what the camera looks at, without turning the view. */
  _orbitAhead() {
    const c = this.camera.position;
    this._v1.set(0, 0, -1).applyQuaternion(this.camera.quaternion);
    orbitPivot(c.x, c.y, c.z, this._v1.x, this._v1.y, this._v1.z, this.ground, this._orbitReach() * 0.95, this._hit);
    this._orbitOn(this._hit.x, this._hit.y, this._hit.z);
  }

  /** Keep the orbit camera where flying is allowed too, and off the ground. OrbitControls reads the pose back. */
  _orbitLimits() {
    const g = this.ground, c = this.camera.position, t = this.orbit.target;
    let k = 1; // share of the offset from the target that stays inside the limits
    const top = fin(g.ceiling, 0) || Math.max(fin(g.size, 0), FLY.ceiling);
    if (c.y > top && c.y > t.y) k = Math.max(0, top - t.y) / (c.y - t.y);
    const R = flyRadius(g);
    if (R > 0 && len2(c.x, c.z) > R) {
      // |t + k (c - t)| = R in the horizontal plane.
      const ox = c.x - t.x, oz = c.z - t.z;
      const a = ox * ox + oz * oz, b = t.x * ox + t.z * oz, q = t.x * t.x + t.z * t.z - R * R;
      const disc = b * b - a * q;
      if (a > 1e-9 && disc > 0) k = Math.min(k, clamp((Math.sqrt(disc) - b) / a, 0, 1));
    }
    let moved = false;
    if (k < 1 - 1e-9) {
      c.sub(t).multiplyScalar(Math.max(k, 1e-3)).add(t);
      moved = true;
    }
    const floor = floorAt(g, c.x, c.z) + ORBIT_CLEARANCE;
    if (c.y < floor) {
      c.y = floor;
      moved = true;
    }
    if (moved) this.camera.lookAt(t);
  }

  /** Start gliding from the camera's position down to standing at (x, z). */
  _startGlide(x, z) {
    const c = this.camera.position;
    const w = placeWalker(this._walk, this.ground, x, z);
    const from = { x: c.x, y: c.y, z: c.z };
    const dist = Math.hypot(w.x - from.x, w.y - from.y, w.z - from.z);
    const time = this._reducedMotion ? 0 : clamp(0.6 + dist / 500, 0.7, 1.8);
    this._glide = { from, x: w.x, y: w.y + w.lift, z: w.z, t: 0, time };
    if (!time) this._stepGlide(0);
  }

  _stepGlide(dt) {
    const g = this._glide;
    g.t += dt;
    const u = g.time > 0 ? clamp(g.t / g.time, 0, 1) : 1;
    const e = u * u * u * (u * (u * 6 - 15) + 10);
    const x = g.from.x + (g.x - g.from.x) * e, z = g.from.z + (g.z - g.from.z) * e;
    const y = Math.max(g.from.y + (g.y - g.from.y) * e, floorAt(this.ground, x, z) + (u < 1 ? 0.5 : 0));
    // Someone looking straight down from the air arrives looking ahead.
    this._pitch += (clamp(this._pitch, -0.2, 0.35) - this._pitch) * (u < 1 ? 1 - Math.exp(-dt / 0.25) : 1);
    this._writeCamera(x, u < 1 ? y : g.y, z);
    if (u >= 1) this._glide = null; // the walker already stands there
  }

  _orbitOff() {
    this.orbit.enabled = false;
    stopOrbitMotion(this.orbit);
    this._lookFromCamera();
  }

  _lookFromCamera() {
    this._v1.set(0, 0, -1).applyQuaternion(this.camera.quaternion);
    this._lookAt(this._v1.x, this._v1.y, this._v1.z);
  }

  _lookAt(dx, dy, dz) {
    this._yp.yaw = this._yaw;
    this._yp.pitch = this._pitch;
    yawPitchOf(dx, dy, dz, this._yp);
    this._yaw = this._yp.yaw;
    this._pitch = clamp(this._yp.pitch, -PITCH_MAX, PITCH_MAX);
  }

  _turn(dx, dy, k) {
    if (!Number.isFinite(dx) || !Number.isFinite(dy)) return;
    this._yaw -= dx * k;
    if (this._yaw > Math.PI * 4 || this._yaw < -Math.PI * 4) this._yaw %= Math.PI * 2;
    this._pitch = clamp(this._pitch - dy * k, -PITCH_MAX, PITCH_MAX);
  }

  _writeCamera(x, y, z) {
    this.camera.position.set(x, y, z);
    this._euler.set(this._pitch, this._yaw, 0, 'YXZ');
    this.camera.quaternion.setFromEuler(this._euler);
  }

  _syncLast() {
    this._lastPos.copy(this.camera.position);
    this._lastQuat.copy(this.camera.quaternion);
  }

  /** Someone else moved / turned the camera between frames (a script, a test): take it over. */
  _adoptExternal() {
    if (this._mode === 'orbit') return; // OrbitControls reads the camera itself
    const cam = this.camera;
    if (!cam.quaternion.equals(this._lastQuat)) this._lookFromCamera();
    if (cam.position.equals(this._lastPos)) return;
    const p = cam.position;
    if (this._mode === 'walk') {
      this._glide = null;
      Object.assign(this._walk, {
        x: p.x, y: p.y, z: p.z, vx: 0, vy: 0, vz: 0, grounded: false, swimming: false,
        airTime: WALK.coyoteTime, jumped: true, viewOffset: 0, stopRate: 0, speed: 0,
      });
      this._dip = this._dipV = 0;
      this._bob = 0;
    } else {
      const f = this._fly;
      f.x = p.x; f.y = p.y; f.z = p.z; f.vx = f.vy = f.vz = 0; f.speed = 0;
    }
  }

  /** Keyboard + touch -> this._in (reused object). */
  _gather(dt) {
    const k = this._keys, inp = this._in, mode = this._mode, auto = this.drive;
    if (auto && auto.turn) this._turn((auto.turn * dt) / LOOK_MOUSE, 0, LOOK_MOUSE);
    const fwd = (k.has('KeyW') || k.has('ArrowUp') ? 1 : 0) - (k.has('KeyS') || k.has('ArrowDown') ? 1 : 0);
    let right = (k.has('KeyD') ? 1 : 0) - (k.has('KeyA') ? 1 : 0);
    const arrows = (k.has('ArrowRight') ? 1 : 0) - (k.has('ArrowLeft') ? 1 : 0);
    if (mode === 'orbit') right += arrows;
    else if (arrows) this._turn((arrows * KEY_TURN * dt) / LOOK_MOUSE, 0, LOOK_MOUSE);
    let f = fwd, r = clamp(right, -1, 1);
    const fr = len2(f, r);
    if (fr > 1) { f /= fr; r /= fr; }
    if (this._stickId !== null) {
      f += this._stick.forward;
      r += this._stick.right;
    }
    if (auto) {
      f += auto.forward || 0;
      r += auto.right || 0;
    }
    const shift = k.has('ShiftLeft') || k.has('ShiftRight');
    inp.forward = f;
    inp.right = r;
    inp.up = (k.has('Space') || k.has('KeyE') || this._holdUp ? 1 : 0) - (k.has('KeyQ') || k.has('KeyC') || this._holdDown ? 1 : 0);
    const toggled = this._runToggle && !auto; // a scripted walk keeps its own pace
    inp.run = shift || toggled || (this._stickId !== null && this._stick.run);
    inp.boost = shift || (mode === 'fly' && toggled);
    inp.yaw = this._yaw;
    inp.pitch = this._pitch;
    inp.speed = this.flySpeed;
    inp.jump = false;
    return inp;
  }

  /** Camera-only effects: a dip on hard landings, a gentle float while swimming. */
  _effects(w, dt) {
    if (this._reducedMotion) {
      this._dip = this._dipV = this._bob = this._bobAmp = 0;
      return;
    }
    if (w.landed > 3.5 && !w.splash) this._dipV -= Math.min(w.landed, 28) * 0.23;
    // Critically damped spring back to 0, exact for any dt.
    const om = 11, e = Math.exp(-om * dt), t = (this._dipV + om * this._dip) * dt;
    this._dip = clamp((this._dip + t) * e, -0.3, 0.1);
    this._dipV = (this._dipV - om * t) * e;
    this._bobAmp += ((w.swimming ? 1 : 0) - this._bobAmp) * (1 - Math.exp(-dt / 0.6));
    this._bobT = (this._bobT + dt) % ((Math.PI * 2) / 2.2);
    this._bob = this._bobAmp * 0.035 * Math.sin(this._bobT * 2.2);
  }

  /**
   * Orbit mode: WASD / arrows move the target (and the camera with it) over the ground. The target keeps
   * its height above the ground, eased: panning over a cliff does not drop the view with it.
   */
  _orbitPan(inp, dt) {
    if (!(dt > 0)) return;
    const f = inp.forward, r = inp.right;
    const cam = this.camera.position, t = this.orbit.target;
    if (this._panLift !== null && this._panTo.distanceToSquared(t) > 1e-6) this._panLift = null; // dragged or zoomed elsewhere
    const follow = () => {
      const goal = floorAt(this.ground, t.x, t.z) + this._panLift;
      const dy = (goal - t.y) * (1 - Math.exp(-dt / ORBIT_FOLLOW));
      t.y += dy;
      cam.y += dy;
      this._panTo.copy(t);
      return Math.abs(goal - t.y) < 0.01;
    };
    if (!f && !r) {
      if (this._panLift !== null && follow()) this._panLift = null;
      return;
    }
    if (this._panLift === null) this._panLift = t.y - floorAt(this.ground, t.x, t.z);
    let fx = t.x - cam.x, fz = t.z - cam.z;
    let len = len2(fx, fz);
    if (len < 1e-4) {
      // Looking straight down: "forward" is the top of the screen.
      this._v1.set(0, 1, 0).applyQuaternion(this.camera.quaternion);
      fx = this._v1.x; fz = this._v1.z; len = len2(fx, fz);
      if (len < 1e-6) { fx = 0; fz = -1; len = 1; }
    }
    fx /= len; fz /= len;
    let mx = fx * f - fz * r, mz = fz * f + fx * r;
    const ml = len2(mx, mz);
    if (ml > 1) { mx /= ml; mz /= ml; }
    const dist = cam.distanceTo(t);
    const speed = (inp.boost ? ORBIT_PAN_FAST : ORBIT_PAN) * Math.max(1, dist / 40);
    const half = fin(this.ground.size, Infinity) / 2 - fin(this.ground.margin, WALK.margin);
    const nx = clamp(t.x + mx * speed * dt, -half, half), nz = clamp(t.z + mz * speed * dt, -half, half);
    cam.x += nx - t.x; cam.z += nz - t.z;
    t.x = nx; t.z = nz;
    follow();
  }

  _heading() {
    const q = this.camera.quaternion;
    const f = this._v1.set(0, 0, -1).applyQuaternion(q);
    if (f.x * f.x + f.z * f.z > 1e-8) return headingOf(f.x, f.z);
    // Looking straight down (up): the top (bottom) of the screen points ahead.
    const u = this._v2.set(0, 1, 0).applyQuaternion(q);
    return f.y < 0 ? headingOf(u.x, u.z) : headingOf(-u.x, -u.z);
  }

  _setCursor(c) {
    if (this.dom.style && this._mode !== 'orbit') this.dom.style.cursor = c;
    else if (this._mode === 'orbit') this.orbit.cursorStyle = 'grab';
  }

  // ---------------------------------------------------------------------- events

  _bindEvents() {
    const dom = this.dom, doc = this._doc, win = this._win;
    this._on(dom, 'pointerdown', (e) => this._pointerDown(e));
    this._on(dom, 'pointermove', (e) => this._pointerMove(e));
    this._on(dom, 'pointerup', (e) => this._pointerUp(e));
    this._on(dom, 'pointercancel', (e) => this._pointerUp(e));
    this._on(dom, 'lostpointercapture', (e) => this._pointerUp(e));
    this._on(dom, 'contextmenu', (e) => e.preventDefault());
    this._on(dom, 'wheel', (e) => {
      if (this._mode === 'orbit') return; // OrbitControls zooms
      e.preventDefault();
      if (!this._suspended && this._mode === 'fly') this.flySpeed = wheelFlySpeed(this.flySpeed, e.deltaY, e.deltaMode);
    }, { passive: false });
    this._on(win, 'keydown', (e) => this._keyDown(e));
    this._on(win, 'keyup', (e) => {
      this._keys.delete(e.code);
      if (e.code === 'MetaLeft' || e.code === 'MetaRight') this._keys.clear(); // macOS drops key-ups while Cmd is held
    });
    this._on(win, 'blur', () => this._releaseAll());
    this._on(doc, 'visibilitychange', () => { if (doc.hidden) this._releaseAll(); });
    this._on(doc, 'pointerlockchange', () => {
      const was = this._locked;
      this._locked = doc.pointerLockElement === dom;
      if (this._locked && !was) {
        this._releasePointers();
        this._skipLockMove = true; // Chrome may report a jump with the first locked move
        if (this._mode === 'orbit') this.unlockPointer(); // granted after switching to orbit
      }
    });
  }

  _keyDown(e) {
    if (e.ctrlKey || e.metaKey || e.altKey || e.isComposing) return;
    if (this._suspended || isFormTarget(e.target)) return;
    const code = e.code;
    if (!OWN_KEYS.has(code)) return;
    const t = e.target;
    if (code === 'Space' && isButtonTarget(t)) return; // it presses that button
    if ((code === 'Space' || code.startsWith('Arrow')) && (!t || t === this._doc?.body || t === this.dom || t === this._doc?.documentElement || t === this._win)) e.preventDefault();
    this._keys.add(code);
    if (code === 'Space' && !e.repeat && this._mode === 'walk') this._jumpQueued = true;
  }

  _pointerDown(e) {
    try { this.dom.focus({ preventScroll: true }); } catch { /* ignore */ }
    if (this._suspended || this._mode === 'orbit' || this._locked) return;
    if (e.pointerType === 'touch' && this.touch) { this._touchStart(e); return; }
    if (e.pointerType !== 'touch' && e.button !== 0 && e.button !== 2) return;
    if (this._dragId !== null) return;
    this._dragId = e.pointerId;
    this._dragX = e.clientX;
    this._dragY = e.clientY;
    this._dragK = e.pointerType === 'touch' ? LOOK_TOUCH : LOOK_MOUSE;
    this._capture(this.dom, e.pointerId);
    this._setCursor('grabbing');
  }

  _pointerMove(e) {
    if (this._suspended || this._mode === 'orbit') return;
    if (this._locked) {
      if (e.pointerType === 'touch') return;
      if (this._skipLockMove) { this._skipLockMove = false; return; }
      this._turn(clamp(e.movementX || 0, -MAX_LOCK_DELTA, MAX_LOCK_DELTA), clamp(e.movementY || 0, -MAX_LOCK_DELTA, MAX_LOCK_DELTA), LOOK_MOUSE);
      return;
    }
    const id = e.pointerId;
    if (id === this._stickId) {
      this._stickMove(e.clientX, e.clientY);
    } else if (id === this._lookId) {
      this._turn(e.clientX - this._lookX, e.clientY - this._lookY, LOOK_TOUCH);
      this._lookX = e.clientX;
      this._lookY = e.clientY;
    } else if (id === this._dragId) {
      this._turn(e.clientX - this._dragX, e.clientY - this._dragY, this._dragK);
      this._dragX = e.clientX;
      this._dragY = e.clientY;
    }
  }

  _pointerUp(e) {
    const id = e.pointerId;
    if (id === this._stickId) this._stickEnd();
    else if (id === this._lookId) this._lookId = null;
    else if (id === this._dragId) {
      this._dragId = null;
      this._setCursor('grab');
    } else return;
    try { if (this.dom.hasPointerCapture?.(id)) this.dom.releasePointerCapture(id); } catch { /* ignore */ }
  }

  _capture(el, id) {
    try { el.setPointerCapture(id); } catch { /* ignore */ }
  }

  _touchStart(e) {
    const rect = this.dom.getBoundingClientRect();
    if (e.clientX - rect.left < rect.width * 0.45) {
      if (this._stickId !== null) return;
      this._stickId = e.pointerId;
      this._stickCX = e.clientX;
      this._stickCY = e.clientY;
      this._stickRun = false;
      this._stickMove(e.clientX, e.clientY);
      this._root?.classList.add('omc-sticking');
    } else {
      if (this._lookId !== null) return;
      this._lookId = e.pointerId;
      this._lookX = e.clientX;
      this._lookY = e.clientY;
    }
    this._capture(this.dom, e.pointerId);
  }

  _stickMove(cx, cy) {
    // Floating stick: pulled past its rim, the base follows the thumb.
    let dx = cx - this._stickCX, dy = cy - this._stickCY;
    const R = STICK.radius, d = len2(dx, dy);
    if (d > R) {
      this._stickCX += dx * (1 - R / d);
      this._stickCY += dy * (1 - R / d);
      dx = cx - this._stickCX;
      dy = cy - this._stickCY;
    }
    stickInput(dx, dy, this._stickRun, this._stick, this._mode === 'fly' ? 'fly' : 'walk');
    this._stickRun = this._stick.run;
    if (this._stickEl) {
      const r = this._root.getBoundingClientRect();
      this._stickEl.style.transform = `translate(${(this._stickCX - r.left).toFixed(1)}px,${(this._stickCY - r.top).toFixed(1)}px)`;
      this._knobEl.style.transform = `translate(${dx.toFixed(1)}px,${dy.toFixed(1)}px)`;
      this._stickEl.classList.toggle('omc-fast', this._stick.run);
    }
  }

  _stickEnd() {
    this._stickId = null;
    this._stickRun = false;
    this._stick.forward = this._stick.right = this._stick.deflection = 0;
    this._stick.run = false;
    this._root?.classList.remove('omc-sticking');
  }

  /** Drop drags, joystick, look and held buttons (mode change, lost focus). */
  _releasePointers() {
    for (const id of [this._dragId, this._lookId, this._stickId]) {
      if (id === null) continue;
      try { if (this.dom.hasPointerCapture?.(id)) this.dom.releasePointerCapture(id); } catch { /* ignore */ }
    }
    if (this._dragId !== null) this._setCursor('grab');
    this._dragId = null;
    this._lookId = null;
    this._stickEnd();
    this._holdUp = this._holdDown = false;
    if (this._btn) for (const b of Object.values(this._btn)) b.classList.remove('omc-active');
  }

  /** The 跑 / 快 button: running stays on until it is pressed again or the mode changes. */
  _setRun(on) {
    this._runToggle = on;
    const b = this._btn?.run;
    if (!b) return;
    const fly = this._mode === 'fly';
    b.textContent = fly ? '快' : '跑';
    b.title = fly ? '四倍速（切换）' : '奔跑（切换）';
    b.setAttribute('aria-label', b.title);
    b.setAttribute('aria-pressed', String(on));
  }

  _releaseAll() {
    this._keys.clear();
    this._jumpQueued = false;
    this._releasePointers();
  }

  // ------------------------------------------------------------- touch widgets

  _buildTouch() {
    const doc = this._doc;
    useStyle(doc);
    const el = (tag, cls, text) => {
      const n = doc.createElement(tag);
      n.className = cls;
      if (text) n.textContent = text;
      return n;
    };
    const root = el('div', this.lite ? 'omc-root omc-lite' : 'omc-root');
    const hint = el('div', 'omc-hint', '移动');
    hint.setAttribute('aria-hidden', 'true');
    const stick = el('div', 'omc-stick');
    stick.setAttribute('aria-hidden', 'true');
    const knob = el('div', 'omc-knob');
    stick.append(knob);
    const btns = el('div', 'omc-btns');
    const button = (cls, text, label) => {
      const b = el('button', `omc-btn ${cls}`, text);
      b.type = 'button';
      b.setAttribute('aria-label', label);
      b.title = label;
      return b;
    };
    const jump = button('omc-jump', '跳', '跳跃');
    const run = button('omc-run', '跑', '奔跑（切换）');
    run.setAttribute('aria-pressed', 'false');
    const up = button('omc-up', '升', '上升');
    const down = button('omc-down', '降', '下降');
    btns.append(run, jump, up, down);
    root.append(hint, stick, btns);
    this.touchLayer.append(root);
    this._root = root;
    this._stickEl = stick;
    this._knobEl = knob;
    this._btn = { jump, run, up, down };

    const press = (b, onDown, onUp) => {
      this._on(b, 'pointerdown', (e) => {
        e.preventDefault();
        if (this._suspended) return;
        this._capture(b, e.pointerId);
        b.classList.add('omc-active');
        onDown?.();
      });
      const end = (e) => {
        if (!b.classList.contains('omc-active')) return;
        b.classList.remove('omc-active');
        onUp?.(e);
      };
      this._on(b, 'pointerup', end);
      this._on(b, 'pointercancel', end);
      this._on(b, 'lostpointercapture', end);
      this._on(b, 'contextmenu', (e) => e.preventDefault());
    };
    const toggleRun = () => { if (!this._suspended) this._setRun(!this._runToggle); };
    press(jump, () => { if (this._mode === 'walk') this._jumpQueued = true; });
    press(run, null, (e) => { if (e.type === 'pointerup') toggleRun(); });
    press(up, () => { this._holdUp = true; }, () => { this._holdUp = false; });
    press(down, () => { this._holdDown = true; }, () => { this._holdDown = false; });
    // Keyboard activation (Enter / Space on a focused button) arrives as a click with detail 0.
    this._on(jump, 'click', (e) => { if (e.detail === 0 && this._mode === 'walk' && !this._suspended) this._jumpQueued = true; });
    this._on(run, 'click', (e) => { if (e.detail === 0) toggleRun(); });
  }

  _syncTouchMode() {
    if (this._root) this._root.dataset.mode = this._mode;
  }
}
