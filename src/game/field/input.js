// Keyboard, mouse and touch for walking about (docs/daoshi/contract.md, "field/").
//
// Keys: WASD / arrows walk, Shift runs, Space jumps, E / F / Enter act, R rides, T changes the vehicle, Esc / Tab / M
// menu, Q speed. Mouse: drag to look, or click once to hold the pointer (Esc lets go; where the page may not hold it,
// dragging stays). Touch: a stick appears under the left thumb (pushed to the rim: run), the right half looks, jump sits
// bottom right, the vehicle above it, and the ivory disc of the action beside them only while there is something to do.
// Colours and sizes come from the design system (ui/style.js).
import { STICK, stickInput } from '../../explore/physics.js';
import { icon } from '../ui/icons.js';
import { compile } from '../ui/style.js';

const LOOK_MOUSE = 0.0028, LOOK_TOUCH = 0.0062; // rad per CSS px
const MAX_MOVE = 140; // px per event: some browsers jump when the pointer is caught
const CLICK = 5; // px a press may travel and still be a click
const QUIET = 0.25; // s after a talk or battle in which act and jump are deaf: the key that closed it must not reopen it (no talk is closed with the keys of the vehicles)
const KEYS = { KeyE: 'act', KeyF: 'act', Enter: 'act', Space: 'jump', Escape: 'menu', Tab: 'menu', KeyM: 'menu', KeyQ: 'speed', KeyR: 'ride', KeyT: 'swap' };
const MOVES = new Set(['KeyW', 'KeyA', 'KeyS', 'KeyD', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'ShiftLeft', 'ShiftRight']);
const NAMES = ['act', 'jump', 'menu', 'speed', 'ride', 'swap'];
const FIELD = new Set(['act', 'jump', 'ride', 'swap']);
const SIGN = { 说话: 'talk', 看看: 'eye', 歇脚: 'rest' }; // on the disc of the action; anything else gets the hand
const TOLD = 6; // s the keys of a new vehicle are shown

const CSS = compile(`
.gi { position: absolute; inset: 0; pointer-events: none; color: var(--ivory); font: 500 16t/1.3 var(--ui-text); font-synthesis: none; transition: opacity .18s; }
.gi[data-off="1"] { opacity: 0; visibility: hidden; }
.gi svg { display: block; }
/* the stick: a thin ring, gold while one runs */
.gi-stick, .gi-rest { position: absolute; width: 124px; height: 124px; margin: -62px 0 0 -62px; border-radius: 50%; box-sizing: border-box; }
.gi-stick { left: 0; top: 0; border: 1.5px solid rgba(251,244,226,.75); background: radial-gradient(closest-side, rgba(27,28,32,.12) 60%, rgba(27,28,32,.34)); box-shadow: 0 0 0 1px rgba(27,28,32,.3), inset 0 0 0 1px rgba(27,28,32,.3); opacity: 0; transition: opacity .12s; }
.gi-rest { left: calc(88px + var(--sl)); bottom: calc(26px + var(--sb)); margin: 0 0 0 -62px; border: 1.5px solid rgba(251,244,226,.42); background: radial-gradient(closest-side, transparent 74%, rgba(27,28,32,.14)); transform: scale(.86); transition: opacity .2s; }
.gi-rest::after { content: ""; position: absolute; left: 50%; top: 50%; width: 40px; height: 40px; margin: -20px 0 0 -20px; border-radius: 50%; background: rgba(251,244,226,.3); box-shadow: 0 0 0 1px rgba(27,28,32,.16); }
.gi[data-stick="1"] .gi-stick { opacity: 1; } .gi[data-stick="1"] .gi-rest { opacity: 0; }
.gi-knob { position: absolute; left: 50%; top: 50%; width: 50px; height: 50px; margin: -25px 0 0 -25px; border-radius: 50%; background: rgba(251,244,226,.92); box-shadow: 0 0 0 1px rgba(27,28,32,.35), 0 2px 8px rgba(20,21,26,.35); }
.gi-stick[data-run="1"] { border-color: var(--gold); box-shadow: 0 0 0 1px rgba(27,28,32,.3), 0 0 12px rgba(255,211,107,.5); } .gi-stick[data-run="1"] .gi-knob { background: var(--gold); }
/* round things under the right thumb */
.gi-btn { position: absolute; box-sizing: border-box; margin: 0; padding: 0; border: 0; display: grid; place-items: center; border-radius: 50%; pointer-events: auto; touch-action: none; -webkit-tap-highlight-color: transparent; user-select: none; -webkit-user-select: none; font: inherit; color: var(--ivory);
  background: rgba(27,28,32,.52); box-shadow: inset 0 0 0 1.5px rgba(251,244,226,.6), 0 0 0 1px rgba(27,28,32,.25); transition: transform .12s var(--pop), opacity .16s; }
.gi-btn:active, .gi-btn[data-down="1"] { transform: scale(.91); }
.gi-jump { right: calc(18u + var(--sr)); bottom: calc(26u + var(--sb)); width: 62u; height: 62u; } .gi-jump svg { width: 31u; height: 31u; }
.gi-act { right: calc(94u + var(--sr)); bottom: calc(52u + var(--sb)); width: 80u; height: 80u; align-content: center; gap: 1u; font: 700 17t/1.2 var(--ui-title); color: var(--coal); background: var(--ivory); box-shadow: 0 0 0 1px rgba(27,28,32,.4), 0 0 0 4u rgba(27,28,32,.22), 0 2u 14u rgba(20,21,26,.35); }
.gi-act svg { width: 27u; height: 27u; } .gi-act[data-off="1"] { opacity: 0; transform: scale(.6); pointer-events: none; }
.gi-act[data-bell="1"] { width: 56u; height: 56u; right: calc(98u + var(--sr)); bottom: calc(38u + var(--sb)); color: var(--ivory); background: rgba(27,28,32,.52); box-shadow: inset 0 0 0 1.5px rgba(251,244,226,.6), 0 0 0 1px rgba(27,28,32,.25); } .gi-act[data-bell="1"] span { display: none; }
.gi-ride { right: calc(20u + var(--sr)); bottom: calc(102u + var(--sb)); width: 58u; height: 58u; } .gi-ride svg { width: 37u; height: 37u; stroke-width: 1.5; } .gi-ride[data-on="1"] { color: var(--gold); box-shadow: inset 0 0 0 2px var(--gold), 0 0 0 1px rgba(27,28,32,.3); }
/* the other vehicle: a badge at its corner, the target larger than what one sees */
.gi-swap { right: calc(61u + var(--sr)); bottom: calc(136u + var(--sb)); width: 46u; height: 46u; background: none; box-shadow: none; } .gi-swap::before { content: ""; position: absolute; inset: 6u; border-radius: 50%; background: rgba(27,28,32,.82); box-shadow: inset 0 0 0 1px rgba(251,244,226,.6); } .gi-swap svg { position: relative; width: 23u; height: 23u; }
.gi-ride[data-off="1"], .gi-swap[data-off="1"] { display: none; }
.gi-ride[data-new="1"]::after { content: ""; position: absolute; inset: -3u; border-radius: 50%; border: 2.5px solid var(--gold); animation: gi-new 1.1s ease-out infinite; } @keyframes gi-new { from { opacity: 1; } to { opacity: 0; transform: scale(1.5); } }
/* computers: the key and what it does, low in the middle; the keys of the vehicle in the corner */
.gi-key { position: absolute; left: 50%; bottom: 8.5%; transform: translateX(-50%); display: flex; align-items: center; gap: 10u; min-height: 42u; padding: 6u 20u 6u 9u; border-radius: 21u; background: rgba(27,28,32,.76); box-shadow: inset 0 0 0 1px var(--line); font: 700 19t/1.3 var(--ui-title); transition: opacity .13s, transform .16s var(--pop); white-space: nowrap; }
.gi-key[data-off="1"] { opacity: 0; transform: translate(-50%, 8px) scale(.94); }
.gi-key .k-key { min-width: 28u; height: 28u; font-size: 17u; line-height: 27u; border-radius: 7u; }
.gi-tips { position: absolute; right: 24u; bottom: 20u; display: flex; gap: 18u; padding: 7u 14u 8u; border-radius: 4u; background: rgba(27,28,32,.62); font-size: 15t; transition: opacity .2s; } .gi-tips[data-off="1"] { opacity: 0; } .gi-tips span { display: flex; align-items: center; gap: 7u; } .gi-tips .none { display: none; }
@media (max-height: 460px) { .gi-jump { bottom: calc(16u + var(--sb)); } .gi-act { bottom: calc(40u + var(--sb)); } .gi-act[data-bell="1"] { bottom: calc(24u + var(--sb)); } .gi-ride { bottom: calc(90u + var(--sb)); } .gi-swap { bottom: calc(124u + var(--sb)); } .gi-rest { bottom: 16px; } }
@media (prefers-reduced-motion: reduce) { .gi, .gi * { transition: none !important; animation: none !important; } }`);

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
    this.riding = false;
    this.told = 0; // s the keys of the vehicle still show
    this.rideKind = null;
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
    this.showAct();
  }
  /** The disc of the action: with something to do it is large and ivory; on wheels it is a small bell. */
  showAct() {
    const { prompt, chip, game } = this, bell = game.isTouch && !prompt && this.riding;
    chip.dataset.off = prompt || bell ? '' : '1';
    chip.setAttribute?.('aria-label', prompt ?? (bell ? '打铃' : ''));
    if (!game.isTouch) return;
    chip.dataset.bell = bell ? '1' : '';
    if (prompt || bell) this.sign.innerHTML = icon(bell ? 'bell' : SIGN[prompt] ?? 'hand');
  }

  /** The vehicle: which one the button brings, what the badge beside it would change to, whether one rides. */
  setRide(kind, other, on) {
    const key = `${kind}|${other}|${on}`, { rideBtn: a, swapBtn: b } = this;
    if (key === this.rideKey) return;
    if (kind && !this.rideKind) this.told = TOLD;
    this.rideKey = key; this.rideKind = kind; this.riding = !!on;
    this.showAct();
    if (this.tips) { this.tips.dataset.off = ''; this.tipRide.textContent = on ? '收车' : '骑车'; this.tipSwap.parentNode.className = other ? '' : 'none'; this.tipBell.parentNode.className = on ? '' : 'none'; }
    if (!a) return;
    a.dataset.off = kind ? '' : '1'; b.dataset.off = other ? '' : '1';
    a.dataset.on = on ? '1' : '';
    if (on) a.dataset.new = '';
    if (kind) { a.innerHTML = icon(kind); a.setAttribute('aria-label', on ? '收车' : kind === 'bike' ? '骑自行车' : '骑摩托车'); }
    if (other) { b.innerHTML = icon(other); b.setAttribute('aria-label', other === 'bike' ? '换自行车' : '换摩托车'); }
  }
  /** It has just been won: the button asks to be pressed. */
  newRide() { this.told = TOLD; if (this.rideBtn) this.rideBtn.dataset.new = '1'; }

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
      this.chip = this.button('gi-btn gi-act', 'act');
      this.sign = el('i', '', this.chip);
      this.label = el('span', '', this.chip);
      const jump = this.button('gi-btn gi-jump', 'jump');
      jump.setAttribute('aria-label', '跳');
      jump.innerHTML = icon('jump');
      this.rideBtn = this.button('gi-btn gi-ride', 'ride');
      this.swapBtn = this.button('gi-btn gi-swap', 'swap');
      this.rideBtn.dataset.off = this.swapBtn.dataset.off = '1';
    } else {
      this.chip = el('div', 'gi-key', this.box);
      el('b', 'k-key', this.chip).textContent = 'E';
      this.label = el('span', '', this.chip);
      const tip = (key, text) => { const t = el('span', '', this.tips); el('b', 'k-key', t).textContent = key; const words = el('span', '', t); words.textContent = text; return words; };
      this.tips = el('div', 'gi-tips', this.box);
      this.tipRide = tip('R', '骑车'); this.tipSwap = tip('T', '换车'); this.tipBell = tip('E', '打铃');
      this.tips.dataset.off = '1';
    }
    this.chip.dataset.off = '1';
  }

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
    if (this.told > 0) this.told -= dt;
    if (this.tips) { const off = this.rideKind && (this.riding || this.told > 0) ? '' : '1'; if (this.tips.dataset.off !== off) this.tips.dataset.off = off; }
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
