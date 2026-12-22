// Keyboard, mouse and touch for walking about (docs/daoshi/contract.md, "field/").
//
// Keys: WASD / arrows walk, Shift runs, Space jumps, E / F / Enter act, R rides, T changes the vehicle, Esc / Tab / M
// menu, Q speed. Mouse: drag to look, or
// click once to hold the pointer (Esc lets go; where the page may not hold it, dragging stays). Touch: a stick appears
// under the left thumb (pushed to the rim: run), the right half looks, act and jump sit bottom right.
import { STICK, stickInput } from '../../explore/physics.js';

const LOOK_MOUSE = 0.0028, LOOK_TOUCH = 0.0062; // rad per CSS px
const MAX_MOVE = 140; // px per event: some browsers jump when the pointer is caught
const CLICK = 5; // px a press may travel and still be a click
const QUIET = 0.25; // s after a talk or battle in which act and jump are deaf: the key that closed it must not reopen it (no talk is closed with the keys of the vehicles)
const KEYS = { KeyE: 'act', KeyF: 'act', Enter: 'act', Space: 'jump', Escape: 'menu', Tab: 'menu', KeyM: 'menu', KeyQ: 'speed', KeyR: 'ride', KeyT: 'swap' };
const MOVES = new Set(['KeyW', 'KeyA', 'KeyS', 'KeyD', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'ShiftLeft', 'ShiftRight']);
const NAMES = ['act', 'jump', 'menu', 'speed', 'ride', 'swap'];
const FIELD = new Set(['act', 'jump', 'ride', 'swap']);

const CSS = `
.gi{position:absolute;inset:0;pointer-events:none;font-family:"PingFang SC","Hiragino Sans GB","Microsoft YaHei","Noto Sans SC",system-ui,sans-serif;transition:opacity .2s}
.gi[data-off="1"]{opacity:0;visibility:hidden}
.gi-stick,.gi-rest{position:absolute;width:124px;height:124px;margin:-62px 0 0 -62px;border-radius:50%;box-sizing:border-box}
.gi-stick{left:0;top:0;border:2px solid rgba(255,250,236,.75);background:rgba(31,79,74,.26);opacity:0;transition:opacity .12s}
.gi-rest{left:calc(92px + env(safe-area-inset-left,0px));bottom:calc(30px + env(safe-area-inset-bottom,0px));margin:0 0 0 -62px;border:2px dashed rgba(255,250,236,.5);background:rgba(31,79,74,.12);transition:opacity .2s}
.gi-rest::after{content:"";position:absolute;left:50%;top:50%;width:46px;height:46px;margin:-23px 0 0 -23px;border-radius:50%;background:rgba(255,250,236,.38)}
.gi[data-stick="1"] .gi-stick{opacity:1}
.gi[data-stick="1"] .gi-rest{opacity:0}
.gi-knob{position:absolute;left:50%;top:50%;width:56px;height:56px;margin:-28px 0 0 -28px;border-radius:50%;background:#fffaec;box-shadow:0 2px 8px rgba(31,45,40,.3)}
.gi-stick[data-run="1"]{border-color:#f0803c}
.gi-stick[data-run="1"] .gi-knob{background:#f0803c}
.gi-btn{position:absolute;box-sizing:border-box;margin:0;padding:0 6px;border-radius:50%;pointer-events:auto;touch-action:none;-webkit-tap-highlight-color:transparent;user-select:none;-webkit-user-select:none;
  font-family:inherit;font-weight:700;line-height:1.15;display:flex;align-items:center;justify-content:center;transition:transform .08s,opacity .18s;box-shadow:0 3px 0 rgba(31,45,40,.28),0 6px 16px rgba(31,45,40,.18)}
.gi-btn:active,.gi-btn[data-down="1"]{transform:translateY(2px) scale(.95)}
.gi-act{right:calc(18px + env(safe-area-inset-right,0px));bottom:calc(96px + env(safe-area-inset-bottom,0px));width:84px;height:84px;font-size:19px;color:#fffaec;background:#1f4f4a;border:3px solid #f6d77a}
.gi-act[data-off="1"]{opacity:0;transform:scale(.7);pointer-events:none}
.gi-jump{right:calc(20px + env(safe-area-inset-right,0px));bottom:calc(24px + env(safe-area-inset-bottom,0px));width:60px;height:60px;color:#1f4f4a;background:rgba(255,250,236,.86);border:2px solid rgba(31,79,74,.5)}
.gi-jump svg{width:28px;height:28px}
.gi-ride{right:calc(94px + env(safe-area-inset-right,0px));bottom:calc(26px + env(safe-area-inset-bottom,0px));width:58px;height:58px;padding:0;color:#7a3a1c;background:rgba(246,215,122,.94);border:2px solid rgba(122,58,28,.55)}
.gi-ride svg{width:38px;height:38px}
.gi-ride[data-on="1"]{color:#fffaec;background:#c4552d;border-color:#f6d77a}
.gi-swap{right:calc(120px + env(safe-area-inset-right,0px));bottom:calc(92px + env(safe-area-inset-bottom,0px));width:42px;height:42px;padding:0;color:#1f4f4a;background:rgba(255,250,236,.9);border:2px solid rgba(31,79,74,.45)}
.gi-swap::after{content:"";position:absolute;inset:-5px;border-radius:50%}
.gi-swap svg{width:27px;height:27px}
.gi-ride[data-off="1"],.gi-swap[data-off="1"]{display:none}
.gi-ride[data-new="1"]{animation:gi-new 1s ease-in-out infinite alternate}
@keyframes gi-new{to{transform:scale(1.14);box-shadow:0 0 0 7px rgba(246,215,122,.4),0 3px 0 rgba(31,45,40,.28)}}
.gi-key{position:absolute;left:50%;bottom:7%;transform:translateX(-50%);display:flex;align-items:center;gap:10px;padding:7px 18px 7px 8px;border-radius:22px;background:rgba(255,250,236,.94);color:#2a2523;font-size:18px;font-weight:600;
  box-shadow:0 3px 0 rgba(31,45,40,.2),0 8px 22px rgba(31,45,40,.2);transition:opacity .15s,transform .15s;white-space:nowrap}
.gi-key[data-off="1"]{opacity:0;transform:translate(-50%,8px)}
.gi-key b{display:grid;place-items:center;min-width:30px;height:30px;border-radius:9px;background:#1f4f4a;color:#fffaec;font-size:16px}
@media (max-height:460px){.gi-act{bottom:calc(74px + env(safe-area-inset-bottom,0px));width:76px;height:76px;font-size:18px}.gi-jump{bottom:calc(12px + env(safe-area-inset-bottom,0px));right:calc(92px + env(safe-area-inset-right,0px))}.gi-ride{right:calc(104px + env(safe-area-inset-right,0px));bottom:calc(82px + env(safe-area-inset-bottom,0px))}.gi-swap{right:calc(166px + env(safe-area-inset-right,0px));bottom:calc(114px + env(safe-area-inset-bottom,0px))}.gi-rest{bottom:18px}}
@media (prefers-reduced-motion:reduce){.gi,.gi *{transition:none!important;animation:none!important}}`;

const WHEEL = (d) => `<svg viewBox="0 0 32 32" fill="none" stroke="currentColor" stroke-width="2.3" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${d}</svg>`;
/** Both seen from the side, going to the right: the bicycle with its basket, the motorcycle with its tub. */
const WHEELS = {
  bike: WHEEL('<circle cx="7.500" cy="21.500" r="5"/><circle cx="24.500" cy="21.500" r="5"/><path d="M7.500 21.500L11.500 13.500H21L15 21.500H7.500M11.500 13.500L15 21.500M24.500 21.500L20.500 9.500H17.500M9.500 11H13.500"/><path d="M22.500 9H29L28 13.500H23.800Z" fill="currentColor"/>'),
  moto: WHEEL('<circle cx="6.800" cy="22" r="4.600"/><circle cx="25.700" cy="22" r="4.600"/><path d="M5 14H14.500Q17 10.500 20.500 13L21.500 17.500 17 20.500H11.500Q11 16.500 5 14Z" fill="currentColor"/><path d="M25.700 22L20.800 8.500H17.500M24 11.500H27.500"/>'),
};

const isField = (t) => !!t && (t.isContentEditable || t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.tagName === 'SELECT');

export class Input {
  constructor(game) {
    this.game = game;
    this.move = { x: 0, y: 0 }; // x right, y forward, length 0..1
    this.look = { x: 0, y: 0 }; // rad since the last frame: x to the right, y up
    this.zoom = 0; // share the camera distance changes by in this frame
    this.run = false;
    this.enabled = true;
    this.prompt = null;
    this.sensitivity = 1;
    this.looking = false; // a finger or button holds the view
    this.locked = false;
    this.down = new Set();
    this.queued = { act: false, jump: false, menu: false, speed: false, ride: false, swap: false };
    this.now = { act: false, jump: false, menu: false, speed: false, ride: false, swap: false };
    this.sum = { x: 0, y: 0, zoom: 0 };
    this.stick = { id: null, x: 0, y: 0, out: { forward: 0, right: 0, deflection: 0, run: false } };
    this.drag = { id: null, x: 0, y: 0, far: 0, k: LOOK_MOUSE };
    this.quiet = 0;
    this.canLock = !game.isTouch;
    this.relock = false;
    this.held = false; // the pointer was held once: this page may
    this.canvas = game.engine.renderer.domElement;
    this.build(game.touchRoot);
    this.listen();
  }

  /** What the action button would do now ('说话'), or null. Computers see it as a key hint. */
  setPrompt(text) {
    text ||= null;
    if (text === this.prompt) return;
    this.prompt = text;
    if (text) this.label.textContent = text;
    this.chip.dataset.off = text ? '' : '1';
    this.chip.setAttribute?.('aria-label', text ?? '');
  }

  /** True during the frame after a key or button went down. */
  pressed(name) { return this.enabled && this.now[name] === true; }

  build(root) {
    const el = (tag, cls, parent) => { const e = document.createElement(tag); e.className = cls; parent.append(e); return e; };
    const style = document.createElement('style');
    style.textContent = CSS;
    document.head.append(style);
    this.box = el('div', 'gi', root);
    if (this.game.isTouch) {
      this.rest = el('div', 'gi-rest', this.box);
      this.pad = el('div', 'gi-stick', this.box);
      this.knob = el('div', 'gi-knob', this.pad);
      this.chip = this.label = this.button('gi-btn gi-act', 'act');
      const jump = this.button('gi-btn gi-jump', 'jump');
      jump.setAttribute('aria-label', '跳');
      this.rideBtn = this.button('gi-btn gi-ride', 'ride');
      this.swapBtn = this.button('gi-btn gi-swap', 'swap');
      this.rideBtn.dataset.off = this.swapBtn.dataset.off = '1';
      jump.innerHTML = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 13l7-7 7 7M12 6v13"/></svg>';
    } else {
      this.chip = el('div', 'gi-key', this.box);
      el('b', '', this.chip).textContent = 'E';
      this.label = el('span', '', this.chip);
    }
    this.chip.dataset.off = '1';
  }

  /** The button of the vehicle: which one it brings, what the badge beside it would change to, whether one rides. */
  setRide(kind, other, on) {
    const key = `${kind}|${other}|${on}`, { rideBtn: a, swapBtn: b } = this;
    if (!a || key === this.rideKey) return;
    this.rideKey = key;
    a.dataset.off = kind ? '' : '1'; b.dataset.off = other ? '' : '1';
    a.dataset.on = on ? '1' : '';
    if (on) a.dataset.new = '';
    if (kind) { a.innerHTML = WHEELS[kind]; a.setAttribute('aria-label', on ? '收车' : kind === 'bike' ? '骑自行车' : '骑摩托车'); }
    if (other) { b.innerHTML = WHEELS[other]; b.setAttribute('aria-label', other === 'bike' ? '换自行车' : '换摩托车'); }
  }
  /** It has just been won: the button asks to be pressed. */
  newRide() { if (this.rideBtn) this.rideBtn.dataset.new = '1'; }

  button(cls, name) {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = cls;
    b.tabIndex = -1;
    b.addEventListener('pointerdown', (e) => { e.preventDefault(); b.dataset.down = '1'; this.press(name); });
    for (const t of ['pointerup', 'pointercancel', 'pointerleave']) b.addEventListener(t, () => { b.dataset.down = ''; });
    this.box.append(b);
    return b;
  }

  press(name) { if (!FIELD.has(name) || (this.game.mode === 'field' && (this.quiet <= 0 || name === 'ride' || name === 'swap'))) this.queued[name] = true; }

  listen() {
    const { canvas, down, stick, drag, game } = this;
    addEventListener('keydown', (e) => {
      if (isField(e.target) || e.ctrlKey || e.metaKey || e.altKey) return;
      const name = KEYS[e.code];
      if (name && !e.repeat) this.press(name);
      if (MOVES.has(e.code)) down.add(e.code);
      if (game.mode === 'field' && (MOVES.has(e.code) || e.code === 'Space' || e.code === 'Tab')) e.preventDefault();
    });
    addEventListener('keyup', (e) => down.delete(e.code));
    const drop = () => { down.clear(); this.letGo(); };
    addEventListener('blur', drop);
    document.addEventListener('visibilitychange', drop);
    game.on('mode', ({ mode }) => {
      for (const n of FIELD) this.queued[n] = this.now[n] = false;
      if (mode === 'field') { this.quiet = QUIET; if (this.relock) this.lock(); } else { this.letGo(); if (this.locked) { this.relock = true; document.exitPointerLock?.(); } }
    });

    canvas.addEventListener('contextmenu', (e) => e.preventDefault());
    canvas.addEventListener('pointerdown', (e) => {
      if (e.pointerType === 'mouse' && e.button > 2) return;
      e.preventDefault();
      if (this.locked) return;
      const { clientWidth: w } = canvas;
      if (e.pointerType !== 'mouse' && game.isTouch && e.clientX < w * 0.5) {
        if (stick.id !== null || game.mode !== 'field' || !this.enabled) return;
        stick.id = e.pointerId; stick.x = e.clientX; stick.y = e.clientY;
        this.showStick(0, 0);
      } else {
        if (drag.id !== null) return;
        drag.id = e.pointerId; drag.x = e.clientX; drag.y = e.clientY; drag.far = 0;
        drag.k = e.pointerType === 'mouse' ? LOOK_MOUSE : LOOK_TOUCH;
      }
      try { canvas.setPointerCapture(e.pointerId); } catch { /* gone already */ }
    });
    canvas.addEventListener('pointermove', (e) => {
      if (this.locked) return this.turn(e.movementX, e.movementY, LOOK_MOUSE);
      if (e.pointerId === stick.id) this.showStick(e.clientX - stick.x, e.clientY - stick.y);
      else if (e.pointerId === drag.id) {
        const dx = e.clientX - drag.x, dy = e.clientY - drag.y;
        drag.x = e.clientX; drag.y = e.clientY; drag.far += Math.abs(dx) + Math.abs(dy);
        this.turn(dx, dy, drag.k);
      }
    });
    const up = (e) => {
      if (e.pointerId === stick.id) this.endStick();
      if (e.pointerId !== drag.id) return;
      drag.id = null;
      if (e.type === 'pointerup' && e.pointerType === 'mouse' && e.button === 0 && drag.far < CLICK && game.mode === 'field' && this.enabled) this.lock();
    };
    canvas.addEventListener('pointerup', up);
    canvas.addEventListener('pointercancel', up);
    canvas.addEventListener('wheel', (e) => { e.preventDefault(); this.sum.zoom += Math.max(-0.3, Math.min(0.3, e.deltaY * (e.deltaMode ? 0.03 : 0.001))); }, { passive: false });
    document.addEventListener('pointerlockchange', () => {
      const was = this.locked;
      this.locked = document.pointerLockElement === canvas;
      this.held ||= this.locked;
      if (this.locked) this.drag.id = null;
      else if (was && game.mode === 'field') this.relock = false; // Esc: the player wants the pointer back
    });
    document.addEventListener('pointerlockerror', () => this.refused());
  }

  /** Never held yet: a sandboxed page, dragging stays. Otherwise only too soon after Esc. */
  refused() { this.relock = false; this.canLock = this.held; }

  lock() {
    this.relock = false;
    if (!this.canLock || this.locked || !this.canvas.requestPointerLock) return;
    try { this.canvas.requestPointerLock()?.catch?.(() => this.refused()); } catch { this.refused(); }
  }

  turn(dx, dy, k) {
    k *= this.sensitivity;
    this.sum.x += Math.max(-MAX_MOVE, Math.min(MAX_MOVE, dx)) * k;
    this.sum.y -= Math.max(-MAX_MOVE, Math.min(MAX_MOVE, dy)) * k * 0.8;
  }

  /** The finger is (dx, dy) px from where it came down; a stick pulled beyond its rim follows. */
  showStick(dx, dy) {
    const { stick, pad, knob } = this, d = Math.hypot(dx, dy), most = STICK.radius * 1.35;
    if (d > most) { stick.x += dx * (1 - most / d); stick.y += dy * (1 - most / d); dx *= most / d; dy *= most / d; }
    stickInput(dx, dy, stick.out.run, stick.out);
    const k = Math.min(1, STICK.radius / Math.max(d, 1));
    pad.style.transform = `translate(${stick.x}px,${stick.y}px)`;
    knob.style.transform = `translate(${dx * k}px,${dy * k}px)`;
    pad.dataset.run = stick.out.run ? '1' : '';
    this.box.dataset.stick = '1';
  }

  endStick() {
    const { stick } = this;
    stick.id = null;
    stick.out.forward = stick.out.right = stick.out.deflection = 0;
    stick.out.run = false;
    this.box.dataset.stick = '';
  }

  /** Lets go of everything that is held. */
  letGo() {
    this.drag.id = null;
    if (this.stick.id !== null) this.endStick();
  }

  update(dt) {
    const { down: d, move, look, sum, stick, now, queued, game } = this, on = this.enabled;
    const show = on && game.mode === 'field';
    if (show !== this.shown) { this.shown = show; this.box.dataset.off = show ? '' : '1'; if (!show) this.letGo(); }
    this.quiet = Math.max(0, this.quiet - dt);
    let x = (d.has('KeyD') || d.has('ArrowRight') ? 1 : 0) - (d.has('KeyA') || d.has('ArrowLeft') ? 1 : 0);
    let y = (d.has('KeyW') || d.has('ArrowUp') ? 1 : 0) - (d.has('KeyS') || d.has('ArrowDown') ? 1 : 0);
    if (x && y) { x *= Math.SQRT1_2; y *= Math.SQRT1_2; }
    this.run = d.has('ShiftLeft') || d.has('ShiftRight') || stick.out.run;
    if (stick.id !== null) { x = stick.out.right; y = stick.out.forward; }
    move.x = on ? x : 0; move.y = on ? y : 0;
    look.x = on ? sum.x : 0; look.y = on ? sum.y : 0;
    this.zoom = on ? sum.zoom : 0;
    sum.x = sum.y = sum.zoom = 0;
    this.looking = this.drag.id !== null && this.drag.k === LOOK_TOUCH;
    for (let i = 0; i < NAMES.length; i++) { const n = NAMES[i]; now[n] = queued[n]; queued[n] = false; }
  }
}
