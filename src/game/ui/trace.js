// Drawing a talisman: one stroke along a dotted line on a slip of paper, then the seal when the ring has closed.
// It always comes to an end by itself, and there is no wrong way to do it: a better hand only helps.
import { h } from './dom.js';
import { RING, SEAL, SLIP, Tracer, VARIANT_COUNT, grade, ringAt, strokePath } from './stroke.js';

const IDLE = 7, DRAW = 4.5; // s: without a touch, and after the first touch
const WORDS = { ok: '盖上了', good: '这一笔不错', perfect: '正正好！' };
const INK = '#2a2523', RED = '#c8402f';

export class Trace {
  constructor(ctx) { this.ctx = ctx; this.variant = 0; }

  /** -> { grade } */
  run({ chance = null } = {}) {
    this.finish?.('ok');
    const { ctx } = this;
    return new Promise((resolve) => {
      const path = strokePath(this.variant++ % VARIANT_COUNT), auto = ctx.setting('gesture') === false;
      this.t = { path, tracer: new Tracer(path), phase: 'draw', time: 0, since: 0, auto: auto ? 'quick' : null, score: 0, ring: null, down: false, from: 0 };
      this.canvas = h('canvas');
      this.tip = h('div.tip1.card');
      this.pct = chance === null ? '' : chance >= 0.995 ? '，一定成' : `，至少 ${Math.round(chance * 100)}%`;
      this.say(auto ? '画好就盖印' : `照着虚线描一笔`, this.pct);
      this.el = h('div.trace.old', { onpointerdown: (e) => this.press(e), onpointermove: (e) => this.drag(e), onpointerup: () => this.lift(), onpointercancel: () => this.lift() },
        this.tip, h('div.paper', {}, this.canvas));
      ctx.root.append(this.el);
      this.g = this.canvas.getContext('2d');
      const layer = ctx.layers.push({ el: this.el, ok: () => this.key(), key: (code) => { if (code === 'Escape') return true; return false; } });
      this.finish = (result) => { // may be called from outside at any time (close of the battle)
        if (!this.t) return;
        this.finish = this.t = null;
        ctx.layers.remove(layer);
        this.el.remove();
        resolve({ grade: result });
      };
      this.draw();
    });
  }

  say(text, more = '') { this.tip.replaceChildren(text, ...(more ? [h('b', { text: more })] : [])); }

  at(e) { // to units of the slip
    const r = this.canvas.getBoundingClientRect();
    return [((e.clientX - r.left) / r.width) * SLIP.w, ((e.clientY - r.top) / r.height) * SLIP.h];
  }

  press(e) {
    e.preventDefault?.();
    const { t } = this;
    if (!t) return;
    if (t.phase === 'ring') { this.stamp(); return; }
    if (t.phase !== 'draw' || t.auto) return;
    t.down = true;
    this.el.setPointerCapture?.(e.pointerId);
    t.tracer.lift();
    if (!t.since) { t.since = 1e-6; this.ctx.sfx('draw'); }
    t.tracer.move(...this.at(e));
  }

  drag(e) {
    const { t } = this;
    if (!t?.down || t.phase !== 'draw') return;
    const list = e.getCoalescedEvents?.() ?? [];
    for (const c of list.length ? list : [e]) t.tracer.move(...this.at(c));
    if (t.tracer.done) this.drawn(t.tracer.score);
  }

  lift() { if (this.t) { this.t.down = false; this.t.tracer.lift(); } }

  /** Keys: the first press lets the brush run by itself, the second sets the seal. */
  key() {
    const { t } = this;
    if (t.phase === 'ring') this.stamp();
    else if (t.phase === 'draw' && !t.auto) { t.auto = 'key'; t.from = t.tracer.progress; t.time = 0; this.ctx.sfx('draw'); }
  }

  drawn(score) {
    const { t } = this;
    t.score = score;
    t.phase = 'ring';
    t.time = 0;
    t.tracer.at = t.tracer.count - 1;
    if (t.auto !== 'quick') this.say('圈合上的时候，按下去');
  }

  stamp() {
    const { t } = this, ring = ringAt(t.time / RING.seconds);
    if (ring > 2.1 && t.auto !== 'quick') return; // the finger that drew the line has only just left
    this.seal(ring);
  }

  seal(ring) {
    const { t } = this;
    t.phase = 'done';
    t.time = 0;
    t.ring = ring;
    t.grade = t.auto === 'quick' ? 'good' : grade(t.score, ring);
    this.el.classList.add('done');
    this.say(WORDS[t.grade]);
    this.ctx.sfx('stamp');
  }

  update(dt) {
    const { t } = this;
    if (!t) return;
    t.time += dt;
    if (t.phase === 'draw') {
      if (t.since) t.since += dt;
      if (!t.auto && (t.since > DRAW || (!t.since && t.time > IDLE))) { t.auto = 'late'; t.from = t.tracer.progress; t.time = 0; }
      if (t.auto) {
        const k = Math.min(1, t.from + t.time / (t.auto === 'key' ? 1.1 : 0.55));
        t.tracer.at = Math.max(t.tracer.at, Math.round(k * (t.tracer.count - 1)));
        if (k >= 1) this.drawn(t.auto === 'key' ? 0.75 : t.tracer.score * 0.6);
      }
    } else if (t.phase === 'ring') {
      if (t.auto === 'quick' && ringAt(t.time / RING.seconds) <= 1.9) this.seal(1);
      else if (t.time >= RING.seconds) this.seal(null);
    } else if (t.time > 0.55) { this.finish(t.grade); return; }
    this.draw();
  }

  draw() {
    const { canvas, g, t } = this, px = Math.min(3, devicePixelRatio || 1), w = Math.round((canvas.clientWidth || 200) * px);
    if (canvas.width !== w) { canvas.width = w; canvas.height = Math.round((w * SLIP.h) / SLIP.w); }
    const s = w / SLIP.w, { path, tracer } = t;
    g.setTransform(s, 0, 0, s, 0, 0);
    g.clearRect(0, 0, SLIP.w, SLIP.h);
    g.lineCap = g.lineJoin = 'round';
    // the slip, torn at the lower edge
    g.beginPath();
    g.moveTo(9, 7); g.lineTo(192, 9); g.lineTo(190, 268);
    for (let i = 1; i <= 9; i++) g.lineTo(190 - i * 20, 268 + (i % 2 ? 6 : -1));
    g.closePath();
    g.fillStyle = '#f6d77a'; g.fill();
    g.lineWidth = 2.4; g.strokeStyle = INK; g.stroke();
    g.lineWidth = 1.6; g.strokeStyle = 'rgba(184,54,31,.45)';
    g.strokeRect(20, 20, 160, 160);
    // where to go: dots, and an open circle at the start
    const n = tracer.count;
    g.fillStyle = 'rgba(120,70,20,.55)';
    for (let i = tracer.at + 3; i < n; i += 4) { g.beginPath(); g.arc(path[i * 2], path[i * 2 + 1], 2.3, 0, 7); g.fill(); }
    if (t.phase === 'draw') {
      const i = tracer.at, r = 9 + Math.sin(t.time * 6) * 1.6;
      g.lineWidth = 3; g.strokeStyle = RED;
      g.beginPath(); g.arc(path[i * 2], path[i * 2 + 1], r + (tracer.at ? 2 : 0), 0, 7); g.stroke();
      g.fillStyle = RED;
      for (const k of [0.12, 0.42, 0.72]) { // arrows show the way
        const j = Math.round(k * n);
        if (j <= tracer.at + 2) continue;
        const x = path[j * 2], y = path[j * 2 + 1], a = Math.atan2(path[j * 2 + 5] - path[j * 2 - 3], path[j * 2 + 4] - path[j * 2 - 4]);
        g.beginPath(); g.moveTo(x + Math.cos(a) * 8, y + Math.sin(a) * 8); g.lineTo(x + Math.cos(a + 2.3) * 8, y + Math.sin(a + 2.3) * 8); g.lineTo(x + Math.cos(a - 2.3) * 8, y + Math.sin(a - 2.3) * 8); g.fill();
      }
    }
    // the ink: a brush that presses at the start and lifts at the end
    g.strokeStyle = '#a92f1b';
    for (let i = 1; i <= tracer.at; i++) {
      g.lineWidth = 8.5 + Math.sin(i * 0.21) * 1.7 - Math.max(0, i - n + 14) * 0.35 + Math.max(0, 8 - i) * 0.4;
      g.beginPath(); g.moveTo(path[i * 2 - 2], path[i * 2 - 1]); g.lineTo(path[i * 2], path[i * 2 + 1]); g.stroke();
    }
    // the seal and its ring
    const { x, y, r } = SEAL;
    if (t.phase !== 'done') {
      g.setLineDash([5, 5]);
      g.lineWidth = 2.4; g.strokeStyle = t.phase === 'ring' ? RED : 'rgba(184,54,31,.5)';
      g.beginPath(); g.arc(x, y, r, 0, 7); g.stroke();
      g.setLineDash([]);
      if (t.phase === 'ring') {
        const k = ringAt(t.time / RING.seconds), near = Math.abs(k - 1) <= RING.perfect;
        g.fillStyle = near ? 'rgba(200,64,47,.35)' : 'rgba(200,64,47,.12)';
        g.beginPath(); g.arc(x, y, r, 0, 7); g.fill();
        g.lineWidth = near ? 8 : 5.5; g.strokeStyle = near ? RED : INK;
        g.beginPath(); g.arc(x, y, r * k, 0, 7); g.stroke();
      }
    } else {
      const k = 1 + Math.max(0, 1 - t.time / 0.12) * 0.7;
      g.save();
      g.translate(x, y); g.rotate(-0.07); g.scale(k, k);
      g.fillStyle = RED; g.fillRect(-r, -r, r * 2, r * 2);
      g.strokeStyle = '#fbf3df'; g.lineWidth = 2; g.strokeRect(-r + 4.5, -r + 4.5, r * 2 - 9, r * 2 - 9);
      g.lineWidth = 5; g.beginPath(); g.moveTo(-12, 12); g.lineTo(-12, -3); g.moveTo(0, 12); g.lineTo(0, -13); g.moveTo(12, 12); g.lineTo(12, -3); g.moveTo(-12, 12); g.lineTo(12, 12); g.stroke();
      g.restore();
    }
  }
}
