// Drawing a talisman: one stroke along a dotted line on a slip of paper, then the seal when the ring has closed.
// It always comes to an end by itself, and there is no wrong way to do it: a better hand only helps.
import { h } from './dom.js';
import { RING, SEAL, SLIP, Tracer, VARIANT_COUNT, grade, ringAt, strokePath } from './stroke.js';

export const TRACE_CSS = `
.t-root { position: absolute; inset: 0; z-index: 10; pointer-events: auto; touch-action: none; animation: k-fade .16s; background: radial-gradient(ellipse 88% 46% at 50% 70%, rgba(20,21,26,.42), rgba(20,21,26,.6)); }
.t-paper { position: absolute; left: 50%; bottom: calc(var(--sb) + 80u); width: 264u; height: 370u; margin-left: -132u; pointer-events: none; animation: t-in .26s var(--pop); }
.t-paper::before { content: ''; position: absolute; inset: -34%; background: radial-gradient(closest-side, rgba(255,218,130,.85), rgba(255,204,104,.5) 48%, rgba(255,196,88,.14) 74%, transparent); } .t-paper canvas { position: relative; display: block; width: 100%; height: 100%; }
.t-words { position: absolute; left: 12u; right: 12u; bottom: calc(var(--sb) + 18u); display: flex; flex-direction: column; align-items: center; text-align: center; pointer-events: none; } .t-words p { font-size: 16t; } .t-words b { font: 700 27t/1.25 var(--ui-title); } .t-words b small { font-size: 16t; margin-right: 7u; color: var(--mist); }
.t-cheer { position: absolute; left: 50%; bottom: calc(var(--sb) + 402u); font: 700 52t/1.2 var(--ui-title); color: var(--ivory); white-space: nowrap; pointer-events: none; -webkit-text-stroke: 9u var(--coal); paint-order: stroke fill; transform: translateX(-50%) rotate(-6deg); animation: t-cheer .24s var(--pop); } .t-cheer.perfect { font-size: 62t; color: #ffd86f; }
.t-root.done .t-words { opacity: 0; } .t-root.done .t-paper { animation: t-hit .2s; } .t-root.away .t-paper { transition: transform .26s ease-in, opacity .2s .06s; transform: translateY(-46%) rotate(5deg) scale(.32); opacity: 0; }
@keyframes t-in { from { opacity: 0; transform: translateY(60u) rotate(-5deg); } } @keyframes t-hit { 30% { transform: scale(1.035) rotate(-1.2deg); } } @keyframes t-cheer { from { opacity: 0; transform: translateX(-50%) rotate(-6deg) scale(1.8); } }
@media (min-aspect-ratio: 1/1) { .t-root { background: radial-gradient(ellipse 60% 100% at 76% 52%, rgba(20,21,26,.52), rgba(20,21,26,.36)); } .t-paper { left: auto; right: 14vw; margin: 0; } .t-words { left: auto; right: 14vw; width: 280u; } .t-cheer { left: auto; right: calc(14vw + 140u); transform: translateX(50%) rotate(-6deg); animation-name: k-pop; } }
@media (min-width: 1000px) and (min-height: 600px) { .t-paper { width: 350u; height: 490u; bottom: 118u; } .t-words { width: 350u; bottom: 32u; } .t-words p { font-size: 18t; } .t-words b { font-size: 34t; } .t-cheer { right: calc(14vw + 175u); bottom: 545u; } }
@media (orientation: landscape) and (max-height: 480px) { .t-paper { width: 256u; height: 358u; right: calc(var(--sr) + 9vw); bottom: 10u; } .t-words { right: calc(var(--sr) + 9vw + 276u); bottom: 34u; width: 200u; align-items: flex-end; text-align: right; } .t-cheer { right: calc(var(--sr) + 9vw + 392u); bottom: 262u; } }
`;

const IDLE = 7, DRAW = 4.5; // s: without a touch, and after the first touch
const WORDS = { ok: '盖上了', good: '不错！', perfect: '正正好！' };
const COAL = '#1b1c20', PAPER = '#f3cf6f', INK = '#a92a17', RED = '#d8432b', IVORY = '#fbf4e2';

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
      this.tip = h('p.k-lit', { 'aria-live': 'polite' });
      this.words = h('div.t-words', {}, this.tip, chance !== null && h('b.k-lit', {}, h('small', { text: '立约' }), chance >= 0.995 ? '必成' : `至少 ${Math.round(chance * 100)}%`));
      this.say(auto ? '画好就盖印' : '照着虚线描一笔');
      this.el = h('div.t-root', { onpointerdown: (e) => this.press(e), onpointermove: (e) => this.drag(e), onpointerup: () => this.lift(), onpointercancel: () => this.lift() },
        h('div.t-paper', {}, this.canvas), this.words);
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

  say(text) { this.tip.textContent = text; }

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
    if (t.auto !== 'quick') this.say('框合上的时候，按下去');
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
    this.el.append(h(`div.t-cheer.${t.grade}`, { text: WORDS[t.grade] }));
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
    } else if (t.time > 0.62) { this.finish(t.grade); return; } else if (t.time > 0.36 && !t.away) { t.away = true; this.el.classList.add('away'); }
    this.draw();
  }

  draw() {
    const { canvas, g, t } = this, px = Math.min(3, devicePixelRatio || 1), w = Math.round((canvas.clientWidth || 200) * px);
    if (canvas.width !== w) { canvas.width = w; canvas.height = Math.round((w * SLIP.h) / SLIP.w); }
    const s = w / SLIP.w, { path, tracer } = t;
    g.setTransform(s, 0, 0, s, 0, 0);
    g.clearRect(0, 0, SLIP.w, SLIP.h);
    g.lineCap = g.lineJoin = 'round';
    // the slip: yellow paper, torn at the lower edge, two lines at its head, a little lighter where the light falls
    g.beginPath();
    g.moveTo(5, 5); g.lineTo(195, 6); g.lineTo(193, 262);
    for (let i = 1; i <= 11; i++) g.lineTo(193 - i * 17.1, 264 + TORN[i % TORN.length]);
    g.closePath();
    g.fillStyle = PAPER; g.fill();
    g.save();
    g.clip();
    for (let i = 0; i < 14; i++) { g.fillStyle = 'rgba(255,247,212,.07)'; g.beginPath(); g.moveTo(0, 0); g.lineTo(200, 0); g.lineTo(200, 14 + i * 12); g.lineTo(0, 44 + i * 16); g.closePath(); g.fill(); }
    g.lineWidth = 0.7; g.strokeStyle = 'rgba(150,96,24,.2)'; // fibres
    for (let i = 0; i < 46; i++) { const x = (i * 67) % 193, y = (i * 113) % 268, l = 5 + ((i * 29) % 11); g.beginPath(); g.moveTo(x, y); g.lineTo(x + l, y + ((i * 7) % 5) - 2); g.stroke(); }
    g.restore();
    g.strokeStyle = INK;
    g.lineWidth = 2.6; g.beginPath(); g.moveTo(16, 17); g.lineTo(184, 18); g.stroke();
    g.lineWidth = 1.1; g.beginPath(); g.moveTo(16, 23); g.lineTo(184, 24); g.stroke();
    g.beginPath(); g.moveTo(28, 190); g.lineTo(172, 190); g.globalAlpha = 0.4; g.stroke(); g.globalAlpha = 1;
    // where to go: a pale bed for the brush, dots that light up one after the other, an open circle at the start
    const n = tracer.count, wave = (t.time * 0.75) % 1.25;
    if (tracer.at < n - 1) {
      g.lineWidth = 17; g.strokeStyle = 'rgba(169,42,23,.1)';
      g.beginPath(); g.moveTo(path[tracer.at * 2], path[tracer.at * 2 + 1]);
      for (let i = tracer.at + 1; i < n; i++) g.lineTo(path[i * 2], path[i * 2 + 1]);
      g.stroke();
    }
    for (let i = tracer.at + 3; i < n; i += 4) {
      const lit = t.phase === 'draw' && !t.since ? Math.max(0, 1 - Math.abs(i / n - wave) * 9) : 0;
      g.fillStyle = lit > 0.05 ? RED : 'rgba(112,58,16,.62)';
      g.beginPath(); g.arc(path[i * 2], path[i * 2 + 1], 2.2 + lit * 2.4, 0, 7); g.fill();
    }
    if (t.phase === 'draw') {
      const i = tracer.at, r = 10 + Math.sin(t.time * 6) * 1.5, x = path[i * 2], y = path[i * 2 + 1];
      g.fillStyle = 'rgba(251,244,226,.75)';
      g.beginPath(); g.arc(x, y, r, 0, 7); g.fill();
      g.lineWidth = 3; g.strokeStyle = RED; g.stroke();
      g.fillStyle = RED; // an arrow at the end of the way
      const e = n - 1, a = Math.atan2(path[e * 2 + 1] - path[e * 2 - 7], path[e * 2] - path[e * 2 - 8]), px2 = path[e * 2], py2 = path[e * 2 + 1];
      g.beginPath(); g.moveTo(px2 + Math.cos(a) * 9, py2 + Math.sin(a) * 9); g.lineTo(px2 + Math.cos(a + 2.4) * 8, py2 + Math.sin(a + 2.4) * 8); g.lineTo(px2 + Math.cos(a - 2.4) * 8, py2 + Math.sin(a - 2.4) * 8); g.fill();
    }
    // the ink: a brush that presses at the start, breathes, and lifts at the end
    const press = (i) => 11 + Math.sin(i * 0.17) * 2 + Math.max(0, 7 - i) * 0.5 - Math.max(0, i - n + 16) * 0.55;
    g.strokeStyle = INK;
    for (let i = 1; i <= tracer.at; i++) {
      g.lineWidth = Math.max(1.6, press(i));
      g.beginPath(); g.moveTo(path[i * 2 - 2], path[i * 2 - 1]); g.lineTo(path[i * 2], path[i * 2 + 1]); g.stroke();
    }
    g.lineWidth = 1; g.strokeStyle = 'rgba(246,216,128,.7)'; // the brush runs dry: hairs of paper towards the end
    for (const [side, from, ...gaps] of DRY) for (let i = Math.round(n * from) + 1; i <= tracer.at; i++) {
      if (gaps.some((k) => Math.abs(i / n - k) < 0.022)) continue;
      const dx = path[i * 2] - path[i * 2 - 2], dy = path[i * 2 + 1] - path[i * 2 - 1], l = Math.hypot(dx, dy) || 1, o = side * press(i), nx = (-dy / l) * o, ny = (dx / l) * o;
      g.beginPath(); g.moveTo(path[i * 2 - 2] + nx, path[i * 2 - 1] + ny); g.lineTo(path[i * 2] + nx, path[i * 2 + 1] + ny); g.stroke();
    }
    // the place of the seal and the square that closes on it
    const { x, y, r } = SEAL, box = (k) => g.strokeRect(-r * k, -r * k, r * k * 2, r * k * 2);
    g.save();
    g.translate(x, y);
    if (t.phase !== 'done') {
      g.setLineDash([5, 5]);
      g.lineWidth = 2; g.strokeStyle = t.phase === 'ring' ? RED : 'rgba(169,42,23,.5)';
      box(1);
      g.setLineDash([]);
      if (t.phase === 'ring') {
        const k = ringAt(t.time / RING.seconds), near = Math.abs(k - 1) <= RING.perfect, s2 = r * k, c = Math.min(s2, 13);
        g.fillStyle = near ? 'rgba(216,67,43,.42)' : 'rgba(216,67,43,.12)';
        g.fillRect(-r, -r, r * 2, r * 2);
        g.lineWidth = near ? 4 : 2; g.strokeStyle = near ? RED : COAL;
        box(k);
        g.lineCap = 'butt'; g.lineJoin = 'miter'; g.lineWidth = near ? 8 : 6; // four strong corners, like the frame of what is chosen
        for (const [sx, sy] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) { g.beginPath(); g.moveTo(sx * (s2 - c), sy * s2); g.lineTo(sx * s2, sy * s2); g.lineTo(sx * s2, sy * (s2 - c)); g.stroke(); }
      }
    } else {
      const k = 1 + Math.max(0, 1 - t.time / 0.12) * 0.9;
      g.rotate(-0.07); g.scale(k, k);
      g.fillStyle = RED;
      g.beginPath();
      for (let i = 0; i < 28; i++) { const side = Math.floor(i / 7), f = (i % 7) / 3.5 - 1, d = r * (1.08 - CHIP[i % CHIP.length]), p = [[f * r * 1.05, -d], [d, f * r * 1.05], [-f * r * 1.05, d], [-d, -f * r * 1.05]][side]; if (i) g.lineTo(...p); else g.moveTo(...p); }
      g.closePath(); g.fill();
      g.strokeStyle = IVORY; g.lineWidth = 1.6; g.strokeRect(-r * 0.78, -r * 0.78, r * 1.56, r * 1.56);
      g.lineCap = 'square'; g.lineWidth = 4;
      for (const [a, b, c, d] of [[-12, 11, -12, -3], [0, 11, 0, -13], [12, 11, 12, -3], [-12, 11, 12, 11]]) { g.beginPath(); g.moveTo(a, b); g.lineTo(c, d); g.stroke(); }
    }
    g.restore();
  }
}
const DRY = [[-0.27, 0.66, 0.8], [0.02, 0.78, 0.9], [0.24, 0.58, 0.7, 0.86], [0.36, 0.84]]; // where across the stroke, from where on, gaps
const TORN = [4, -3, 7, 1, 9, -1, 5], CHIP = [0, 0.05, 0.01, 0.07, 0.02, 0, 0.06, 0.03, 0.08]; // rough edges, always the same
