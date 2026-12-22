// The frame of gold that shows what is chosen: one element for the whole interface, gliding from thing to thing for finger,
// mouse and keys alike. Four hairlines that are only scaled along themselves and four corners: nothing but transforms move.
import { clamp, h } from './dom.js';

const GLIDE = 0.15; // s
const OUT = 4; // px between a thing and its frame

/** 0..1 with a small overshoot. */
export const eased = (t) => { const s = 1.4, k = t - 1; return t >= 1 ? 1 : 1 + (s + 1) * k * k * k + s * k * k; };

export class Frame {
  constructor(ctx) {
    this.ctx = ctx;
    this.parts = ['e.h', 'e.v', 'e.h', 'e.v', 'c', 'c', 'c', 'c'].map((c) => h(`i.${c}`));
    this.el = h('div.k-frame', { 'aria-hidden': 'true' }, this.parts);
    ctx.root.append(this.el);
    this.now = { x: 0, y: 0, w: 0, h: 0 };
    this.from = { ...this.now };
    this.last = { x: NaN, y: NaN, w: NaN, h: NaN };
    this.target = null;
    this.t = 1;
  }

  /** Moves to a thing (it gets the class `here`), or goes away with null. */
  to(target, { jump = false } = {}) {
    if (target === this.target) return false;
    const was = this.target;
    was?.classList.remove('here');
    this.target = target;
    target?.classList.add('here');
    this.t = !was || jump ? 1 : 0;
    Object.assign(this.from, this.now);
    if (!target) this.show(false);
    return true;
  }

  /** It was taken: a short flash. */
  hit() { this.el.classList.remove('hit'); void this.el.offsetWidth; this.el.classList.add('hit'); }

  show(on) { if (on !== this.on) { this.on = on; this.el.dataset.on = on ? '1' : ''; } }

  update(dt) {
    const { target } = this;
    if (!target) return;
    if (target.isConnected === false || target.offsetParent === null) { this.to(null); return; }
    const r = target.getBoundingClientRect(), o = this.ctx.root.getBoundingClientRect(), goal = this.goal ??= {};
    goal.x = r.left - o.left - OUT; goal.y = r.top - o.top - OUT; goal.w = r.width + OUT * 2; goal.h = r.height + OUT * 2;
    this.t = clamp(this.t + dt / GLIDE);
    const k = this.ctx.calm ? 1 : eased(this.t), { now, from } = this;
    for (const a of ['x', 'y', 'w', 'h']) now[a] = from[a] + (goal[a] - from[a]) * k;
    this.show(!this.hidden(target, r));
    this.place();
  }

  /** Scrolled out of its list. */
  hidden(target, r) {
    const list = target.closest?.('.k-scroll');
    if (!list || !list.getBoundingClientRect) return false;
    const l = list.getBoundingClientRect(), mid = r.top + r.height / 2;
    return mid < l.top || mid > l.top + l.height;
  }

  place() {
    const { now: { x, y, w, h: t }, last } = this;
    if (Math.abs(x - last.x) + Math.abs(y - last.y) + Math.abs(w - last.w) + Math.abs(t - last.h) < 0.2) return;
    Object.assign(last, this.now);
    const at = (i, s) => { this.parts[i].style.transform = s; }, p = (v) => v.toFixed(1), k = (v) => (Math.max(0, v) / 100).toFixed(4);
    at(0, `translate(${p(x)}px,${p(y)}px) scaleX(${k(w)})`); at(1, `translate(${p(x + w)}px,${p(y)}px) scaleY(${k(t)})`);
    at(2, `translate(${p(x)}px,${p(y + t)}px) scaleX(${k(w)})`); at(3, `translate(${p(x)}px,${p(y)}px) scaleY(${k(t)})`);
    at(4, `translate(${p(x)}px,${p(y)}px)`); at(5, `translate(${p(x + w)}px,${p(y)}px) rotate(90deg)`);
    at(6, `translate(${p(x + w)}px,${p(y + t)}px) rotate(180deg)`); at(7, `translate(${p(x)}px,${p(y + t)}px) rotate(270deg)`);
  }
}
