// Small tools of the interface: elements, a clock that runs on game time, keyboard focus.

/** h('div.a.b', { onclick, text, html, style, any: attribute }, ...children): an element. */
export function h(sel, props, ...kids) {
  const [tag, ...classes] = sel.split('.'), e = document.createElement(tag || 'div');
  if (classes.length) e.className = classes.join(' ');
  for (const k in props) {
    const v = props[k];
    if (v === undefined || v === null || v === false) continue;
    if (k === 'text') e.textContent = v;
    else if (k === 'html') e.innerHTML = v; // only markup made in this folder, never data
    else if (k === 'style') e.style.cssText = v;
    else if (k.startsWith('on')) e.addEventListener(k.slice(2), v);
    else e.setAttribute(k, v === true ? '' : v);
  }
  for (const kid of kids.flat()) if (kid !== null && kid !== undefined && kid !== false) e.append(kid);
  return e;
}

export const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));

/** Timers on game time: they stand still while the page is hidden and follow the exact clock of the test tools. */
export class Clock {
  constructor() { this.time = 0; this.tasks = new Set(); }
  /** Calls fn(k) every frame with k from 0 to 1, then done(). Returns a function that drops it. */
  run(seconds, fn, done) {
    const task = { t: 0, seconds, fn, done };
    this.tasks.add(task);
    return () => this.tasks.delete(task);
  }
  after(seconds, done) { return this.run(seconds, null, done); }
  wait(seconds) { return new Promise((done) => this.run(seconds, null, done)); }
  update(dt) {
    this.time += dt;
    for (const t of this.tasks) {
      t.t += dt;
      const k = t.seconds > 0 ? Math.min(1, t.t / t.seconds) : 1;
      if (k >= 1) this.tasks.delete(t);
      t.fn?.(k);
      if (k >= 1) t.done?.();
    }
  }
}

/**
 * Which rectangle an arrow key leads to: rects [{ x, y, w, h }], from an index, dir 'left|right|up|down' -> index.
 * The nearest one in that direction, sideways distance counting more; stays when there is none.
 */
export function nextFocus(rects, from, dir) {
  const a = rects[from];
  if (!a) return rects.length ? 0 : -1;
  const across = dir === 'left' || dir === 'right', sign = dir === 'left' || dir === 'up' ? -1 : 1;
  let best = from, least = Infinity;
  for (let i = 0; i < rects.length; i++) {
    if (i === from) continue;
    const b = rects[i], dx = b.x + b.w / 2 - a.x - a.w / 2, dy = b.y + b.h / 2 - a.y - a.h / 2;
    const ahead = (across ? dx : dy) * sign;
    const side = across ? Math.max(0, Math.abs(dy) - (a.h + b.h) / 4) : Math.max(0, Math.abs(dx) - (a.w + b.w) / 4);
    if (ahead < 4 || side > ahead * 4) continue;
    const cost = ahead + side * 2.5 + (across ? Math.abs(dy) : Math.abs(dx)) * 0.1;
    if (cost < least) { least = cost; best = i; }
  }
  return best;
}

const ARROWS = { ArrowLeft: 'left', ArrowRight: 'right', ArrowUp: 'up', ArrowDown: 'down', KeyA: 'left', KeyD: 'right', KeyW: 'up', KeyS: 'down' };
const OK = new Set(['Enter', 'NumpadEnter', 'Space', 'KeyE']);
const typing = (e) => /^(TEXTAREA|INPUT)$/.test(e.target?.tagName ?? '') && e.target.type !== 'range';

/**
 * The open windows of the interface, topmost last. While one is open it gets every key press (the game's input sees only
 * the releases). A layer: { el, ok(), back(), key(code, event) -> true when used, first: element to focus,
 * framed: the frame of gold shows what is chosen (frame.js) and follows finger and mouse, too,
 * ready() -> false while a key that was still meant for the screen before must not choose anything }.
 */
export class Layers {
  constructor(root) {
    this.root = root;
    this.stack = [];
    this.frame = null; // frame.js, set by ui.js
    this.onMove = null; // the frame has moved to another thing by key or mouse: a soft tick
    this.global = null; // (code) -> true when used: keys that work with and without a window
    this.onKey = (e) => this.down(e);
    addEventListener('keydown', this.onKey, true);
    addEventListener('keyup', (e) => { if (this.stack.length && e.code === 'Space') e.preventDefault(); }, true); // no second click on a focused button
    addEventListener('pointerdown', () => { root.dataset.keys = '0'; }, true);
    let x = -1, y = -1; // a mouse that lies still chooses nothing when something opens under it
    const over = (e) => {
      if (e.type === 'pointerover' && e.clientX === x && e.clientY === y) return;
      x = e.clientX; y = e.clientY;
      const { top } = this, b = top?.framed && e.target?.closest?.('.b');
      if (b && top.el.contains(b) && (e.type === 'pointerdown' || e.pointerType === 'mouse')) this.focus(b, e.type === 'pointerdown');
    };
    addEventListener('pointermove', (e) => { x = e.clientX; y = e.clientY; }, true);
    root.addEventListener('pointerover', over);
    root.addEventListener('pointerdown', over);
  }

  get top() { return this.stack[this.stack.length - 1]; }

  push(layer) {
    this.stack.push(layer);
    document.exitPointerLock?.();
    if (layer.framed || this.root.dataset.keys === '1') this.focus(layer.first ?? this.items(layer)[0], true); else this.frame?.to(null);
    return layer;
  }

  remove(layer) {
    const i = this.stack.indexOf(layer);
    if (i < 0) return;
    this.stack.splice(i, 1);
    if (layer.el.contains?.(document.activeElement)) document.activeElement.blur?.();
    const { top } = this;
    if (top && (top.framed || this.root.dataset.keys === '1')) this.focus(top.last ?? top.first ?? this.items(top)[0], true); else this.frame?.to(null);
  }

  items(layer) { return [...layer.el.querySelectorAll('.b')].filter((e) => e.offsetParent !== null && !e.closest('[inert]')); }
  /** The chosen thing of the topmost window. quiet: no tick. */
  focus(e, quiet = false) {
    const { top, frame } = this, mine = !!e && !!top?.framed && e.classList?.contains('b');
    // A page inside a page may not take the focus before it has been touched (the browser complains); the frame shows the thing all the same.
    if (document.hasFocus?.() !== false || globalThis.navigator?.userActivation?.isActive) e?.focus?.({ preventScroll: true });
    if (this.root.dataset.keys === '1') this.reveal(e);
    if (mine) top.last = e;
    if (frame?.to(mine ? e : null) && mine && !quiet) this.onMove?.();
  }

  /** Scrolls the list the thing is in, and only that: the browser would push the whole interface aside for it. */
  reveal(e) {
    const list = e?.closest?.('.k-scroll');
    if (!list?.getBoundingClientRect) return;
    const l = list.getBoundingClientRect(), r = e.getBoundingClientRect(), air = 12;
    if (r.top < l.top + air) list.scrollTop += r.top - l.top - air; else if (r.bottom > l.bottom - air) list.scrollTop += r.bottom - l.bottom + air;
  }

  down(e) {
    const layer = this.top;
    if (e.ctrlKey || e.metaKey || e.altKey || /^F\d/.test(e.code)) return;
    if (!e.repeat && this.global?.(e.code)) { e.preventDefault(); e.stopImmediatePropagation(); return; }
    if (!layer) return;
    e.stopImmediatePropagation();
    if (typing(e)) { if (e.code === 'Escape') e.target.blur(); return; }
    e.preventDefault();
    this.root.dataset.keys = '1';
    const now = document.activeElement, inside = now && now !== document.body && layer.el.contains(now) ? now : layer.framed && layer.last && layer.el.contains(layer.last) ? layer.last : null;
    if (!e.repeat && layer.key?.(e.code, e)) return;
    const dir = ARROWS[e.code];
    if (dir) {
      if (inside?.type === 'range' && (dir === 'left' || dir === 'right')) {
        inside.value = Number(inside.value) + (dir === 'left' ? -1 : 1) * Number(inside.step || 1);
        inside.dispatchEvent(new Event('input', { bubbles: true }));
        return;
      }
      const items = this.items(layer);
      if (!items.length) return;
      if (!inside) { this.focus(layer.first ?? items[0]); return; }
      const rects = items.map((i) => { const r = i.getBoundingClientRect(); return { x: r.left, y: r.top, w: r.width, h: r.height }; });
      this.focus(items[nextFocus(rects, items.indexOf(inside), dir)]);
      layer.last = document.activeElement;
    } else if (e.repeat) return;
    else if (OK.has(e.code)) { if (layer.ready?.() === false) return; if (inside?.classList.contains('b')) inside.click(); else if (layer.ok) layer.ok(); else this.focus(layer.first ?? this.items(layer)[0]); } else if (e.code === 'Escape' || e.code === 'Backspace') layer.back?.();
  }
}
