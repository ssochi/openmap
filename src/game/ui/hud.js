// What lies over the picture while one walks about: the goal, the companions, the yellow slips, the bag, notes, the name of a
// place, marks in the world. The world is the interface: signs stand straight on the picture, come when they are new or when
// somebody stands still, and go again.
import { brush, icon, mark } from './icons.js';
import { species } from './data.js';
import { clamp, h } from './dom.js';
import { ico, key, pic } from './kit.js';

export const HUD_CSS = `
.hud { position: absolute; z-index: 2; inset: calc(var(--st) + 8u) calc(var(--sr) + 10u) auto 0; display: flex; justify-content: space-between; align-items: flex-start; transition: opacity .18s; }
.hud.off { opacity: 0; visibility: hidden; transition: opacity .18s, visibility 0s .18s; }
/* the goal: the crane stays in the corner, its line of words comes and goes */
.goal { position: relative; display: flex; align-items: center; min-height: 48u; max-width: min(420u, 74vw); padding: 5u 30u 5u calc(var(--sl) + 14u); }
.goal > .k-smear, .goal > .k-smear::after { position: absolute; left: 0; } .goal > .k-smear { inset: 0 -22u 0 0; transform-origin: 0 50%; transition: opacity .2s, transform .2s var(--out); }
.goal > .k-smear::after { content: ''; right: 14%; bottom: 0; height: 1.5px; background: linear-gradient(90deg, var(--gold), rgba(255,211,107,.75) 60%, transparent); transform-origin: 0 50%; transition: transform .34s .08s var(--out); }
.goal .sign { position: relative; color: var(--gold); } .goal .sign .ico { width: 30u; height: 30u; }
.goal .words { position: relative; margin-left: 11u; font-family: var(--ui-title); font-weight: 700; font-size: 18t; line-height: 1.32; text-wrap: balance; transition: opacity .16s, transform .2s var(--out); }
.goal.low > .k-smear { opacity: 0; transform: scaleX(.3); } .goal.low > .k-smear::after { transform: scaleX(0); } .goal.low .words { opacity: 0; transform: translateX(-10u); }
.goal.new .sign { animation: k-pop .3s; }
/* companions: small faces; a ring only while somebody is not well */
.dots { display: flex; align-items: center; gap: 6u; margin: 7u 0 0 calc(var(--sl) + 14u); transition: opacity .2s, transform .2s var(--out); }
.dots.low { opacity: 0; transform: translateX(-8u); }
.dot { position: relative; width: 35u; height: 35u; border-radius: 50%; background: rgba(27,28,32,.62); box-shadow: 0 0 0 1px var(--line-lit), 0 1u 5u rgba(20,21,26,.4); }
.dot:first-child { width: 41u; height: 41u; } .dot .pt { width: 100%; height: 100%; }
.dot svg { position: absolute; inset: -3.5u; width: calc(100% + 7u); height: calc(100% + 7u); transform: rotate(-90deg); opacity: 0; transition: opacity .2s; }
.dot.hurt svg { opacity: 1; } .dot circle { fill: none; stroke-width: 9; stroke: rgba(20,21,26,.75); } .dot circle + circle { stroke-width: 6; stroke: var(--c, var(--jade)); stroke-linecap: round; transition: stroke-dashoffset .4s var(--out); }
.hud .right { display: flex; align-items: center; gap: 4u; }
.purse { display: flex; align-items: center; gap: 5u; padding: 0 8u; font: 700 21t/1 var(--ui-title); transition: opacity .2s, transform .2s var(--out); } .purse .slip { width: 19u; height: 27u; } .purse.few { color: #ffb39f; }
.purse.low { opacity: 0; transform: translateX(8u); }
.bag { position: relative; display: flex; align-items: center; justify-content: center; gap: 8u; min-width: 48u; height: 48u; color: var(--ivory); transition: transform .12s var(--pop); } .bag .ico { width: 31u; height: 31u; } .bag:active { transform: scale(.92); }
@media (hover: hover) { .bag:hover { transform: scale(1.08); } }

/* notes: short lines that slide in from the left edge */
.toasts { position: absolute; z-index: 15; top: calc(var(--st) + 122u); left: 0; right: 0; display: flex; flex-direction: column; align-items: flex-start; gap: 5u; }
.toasts .later { display: none; }
.toast { display: flex; align-items: center; gap: 10u; max-width: min(460u, 92vw); min-height: 38u; padding: 6u 62u 7u calc(var(--sl) + 16u); font-size: 16t; line-height: 1.4; animation: k-left .2s var(--out); transition: opacity .2s, transform .2s; text-wrap: pretty; }
.toast .ico { width: 21u; height: 21u; color: var(--gold); } .toast .slip { width: 17u; height: 24u; margin: 0 2u; } .toast.good .ico { color: var(--mint); } .toast.bad .ico { color: var(--ember); }
.toast.go { opacity: 0; transform: translateX(-14u); }
.fighting .toasts { top: calc(var(--st) + 150u); } .fighting .banner { display: none; } .in-menu .toasts { top: auto; bottom: calc(var(--sb) + 96u); }

/* arrival: the name of the place, its stroke of the brush, one line */
.naming .mark { opacity: .12; } .naming .goal .words, .naming .goal > .k-smear, .naming .dots { opacity: 0; }
.banner { position: absolute; z-index: 6; left: calc(var(--sl) + 8vw); top: 19%; max-width: 84vw; animation: k-fade .3s; transition: opacity .35s; }
.banner::before { content: ''; position: absolute; inset: -60u -150u -60u -30vw; background: radial-gradient(closest-side, rgba(20,21,26,.34), rgba(20,21,26,.2) 45%, rgba(20,21,26,.07) 75%, transparent); }
.banner.go { opacity: 0; } .banner > * { position: relative; }
.banner h2 { display: flex; font: 700 56t/1.15 var(--ui-title); letter-spacing: .05em; } .banner h2 i { font-style: normal; animation: k-letter .34s var(--out) backwards; }
@keyframes k-letter { from { opacity: 0; transform: translateX(26u); } }
.banner .k-rule { width: 100%; min-width: 210u; height: 13u; margin: 3u 0 7u -6u; animation-duration: .5s; animation-delay: .18s; } .banner p { font-size: 17t; animation: k-fade .3s .4s backwards; }
@media (orientation: portrait) and (max-width: 700px) { .banner { top: 27%; } .banner h2 { font-size: 50t; } }
@media (orientation: landscape) and (max-height: 480px) { .banner { top: 40%; } .toasts { top: calc(var(--st) + 104u); } .fighting .toasts { top: calc(var(--st) + 96u); } .in-menu .toasts { bottom: calc(var(--sb) + 58u); } .goal { max-width: 46vw; } }
@media (min-width: 1000px) and (min-height: 600px) { .hud { inset: 14u 18u auto 0; } .goal { max-width: 640u; padding-left: 22u; } .goal .words { font-size: 20t; } .dots { margin-left: 24u; } .toast { padding-left: 26u; } .banner { top: 56%; } .banner h2 { font-size: 66t; } }

/* ---------------------------------------------------------------- marks in the world */
.marks { position: absolute; inset: 0; z-index: 1; transition: opacity .2s; }
.mark { position: absolute; left: 0; top: 0; will-change: transform; color: var(--ivory); transition: opacity .25s; }
.mark > div { position: absolute; left: 0; bottom: 0; transform: translateX(-50%); display: flex; flex-direction: column; align-items: center; gap: 2u; animation: k-pop .24s; transform-origin: 0 100%; }
.mark i { font-style: normal; } .mark .ico { width: 34u; height: 34u; }
.mark span { font: 700 15t/1.3 var(--ui-title); white-space: nowrap; }
.mark[data-tone="quest"] { color: var(--gold); } .mark[data-tone="quest"] .ico { width: 40u; height: 40u; }
.mark:is([data-tone="alert"], [data-tone="danger"]) { color: #ff5a3c; } .mark:is([data-tone="alert"], [data-tone="danger"]) .ico { width: 46u; height: 46u; } .mark:is([data-tone="alert"], [data-tone="danger"]) span { color: var(--ivory); }
.mark[data-tone="quiet"] { color: #cfdcec; } .mark[data-tone="quiet"] .ico { width: 30u; height: 30u; }
.mark span.dist { font-size: 14t; color: var(--ivory); }
/* where to go is out of the picture: it waits at the edge, an arrow points the way */
.mark[data-way]::before { content: ''; position: absolute; top: -48u; width: 11u; height: 26u; background: var(--gold); filter: drop-shadow(0 0 1.5u rgba(20,21,26,.9)); opacity: 0; }
.mark[data-way="left"]::before { left: -34u; clip-path: polygon(100% 0, 0 50%, 100% 100%, 72% 50%); opacity: 1; } .mark[data-way="right"]::before { left: 23u; clip-path: polygon(0 0, 100% 50%, 0 100%, 28% 50%); opacity: 1; }
`;

const COLORS = [[0.5, '#5cc9ae'], [0.22, '#f2b233'], [0, '#ff6a4d']];
const hpColor = (k) => COLORS.find(([least]) => k > least)?.[1] ?? '#9a958c';
export const hpClass = (k) => (k > 0.5 ? '' : k > 0.22 ? 'mid' : 'low');
const RING = 2 * Math.PI * 46;

const NEW = 7, ASKED = 6, CHANGED = 4.5; // s that a new goal, a tap and a change keep things on the screen
const STILL = 2.4; // s without a step until everything comes back
const LINGER = 1.1; // s that it stays when one walks on

export class Hud {
  constructor(ctx, { openMenu }) {
    this.ctx = ctx;
    this.wanted = false;
    this.state = { objective: '', paper: 0, party: [] };
    this.left = { goal: 0, party: 0, paper: 0 }; // s each of them still stays
    this.rest = 0; // s without a step
    this.goalText = h('span.words');
    this.goal = h('button.b.goal.k-lit.low', { type: 'button', hidden: true, 'aria-label': '现在要做的事', onclick: () => { ctx.sfx('ui-move'); this.ask(); } }, h('span.k-smear'), ico('goal', 'sign'), this.goalText);
    this.dots = h('div.dots.low');
    this.count = h('span', { text: '0' });
    this.purse = h('div.purse.k-lit.low', { title: '黄符' }, h('span', { html: SLIP }), this.count);
    this.el = h('div.hud.off', {}, h('div', {}, this.goal, this.dots),
      h('div.right', {}, this.purse, h('button.b.bag.k-lit', { type: 'button', 'aria-label': '打开背包', onclick: () => { ctx.sfx('ui-ok'); openMenu(); } }, key('Esc'), ico('menu'))));
    ctx.root.append(this.el);
  }

  /** Everything once more: a tap on the crane. */
  ask() { const { left } = this; left.goal = left.goal > 0 && !this.goal.classList.contains('low') ? 0 : ASKED; left.party = left.paper = left.goal; }

  set(next = {}) {
    const { left } = this;
    if ('visible' in next) this.wanted = !!next.visible;
    if ('objective' in next && next.objective !== this.state.objective) {
      this.state.objective = next.objective;
      this.goal.hidden = !next.objective;
      this.goalText.textContent = next.objective ?? '';
      this.fresh = !!next.objective;
    }
    if ('paper' in next && next.paper !== undefined && next.paper !== this.state.paper) {
      this.state.paper = next.paper;
      this.count.textContent = String(next.paper);
      this.purse.classList.toggle('few', next.paper < 3);
      left.paper = CHANGED;
    }
    if (next.party) this.party(next.party);
  }

  party(party) {
    const now = party.map((y) => `${y.id}:${y.hp}:${y.maxHp}`).join();
    if (now === this.key) return;
    this.key = now;
    this.hurt = false;
    this.dots.replaceChildren(...party.slice(0, 6).map((y) => {
      const k = clamp(y.hp / (y.maxHp || 1));
      if (k < 1) this.hurt = true;
      return h(`div.dot${k < 1 ? '.hurt' : ''}${k > 0 ? '' : '.out'}`, { style: `--c:${hpColor(k)}`, title: species(y.id).name }, pic(y.id, 41, { mood: k > 0 && k <= 0.22 ? 'hurt' : 'calm', state: k > 0 ? '' : 'out' }),
        h('span', { html: `<svg viewBox="0 0 100 100" aria-hidden="true"><circle cx="50" cy="50" r="46"/><circle cx="50" cy="50" r="46" stroke-dasharray="${RING.toFixed(1)}" stroke-dashoffset="${(RING * (1 - k)).toFixed(1)}"/></svg>` }));
    }));
    this.left.party = CHANGED;
  }

  update(dt = 0) {
    const { ctx, left } = this, { game } = ctx, on = this.wanted && game.mode === 'field' && !ctx.covered();
    if (on !== this.on) { this.on = on; this.el.classList.toggle('off', !on); }
    if (!on) return;
    if (this.fresh) { this.fresh = false; left.goal = NEW; this.goal.classList.remove('new'); void this.goal.offsetWidth; this.goal.classList.add('new'); }
    const moving = (game.player?.speed ?? 0) > 0.4, was = this.rest > STILL;
    this.rest = moving ? 0 : this.rest + dt;
    if (moving && was) for (const k in left) left[k] = Math.max(left[k], LINGER);
    const still = this.rest > STILL;
    for (const k in left) left[k] = Math.max(0, left[k] - dt);
    low(this.goal, !(still || left.goal > 0));
    low(this.dots, !(still || left.party > 0 || this.hurt));
    low(this.purse, !(still || left.paper > 0));
  }
}
const low = (e, on) => { if (e.classList.contains('low') !== on) e.classList.toggle('low', on); };

const SLIP = '<svg class="slip" viewBox="0 0 40 56" aria-hidden="true"><path d="M3.500 1.500h33l-.4 48.800-3.200-1.600-2.700 3.300-3.400-2.500-3 4-3.600-3.400-3.200 2.600-3.300-3-3.300 3.800-3-3.400-3.700 1.500z" fill="#f6d67c"/><path d="M20 10v8M12 24q8-7 16 0t-8 12 .6 9" fill="none" stroke="#b8301c" stroke-width="4" stroke-linecap="round"/></svg>';
const TOAST_ICON = { good: 'check', bad: 'close', party: 'party', info: 'star' };
export class Toasts {
  constructor(ctx) { this.ctx = ctx; this.el = h('div.toasts', { 'aria-live': 'polite' }); this.list = []; ctx.root.append(this.el); }

  add(text, { kind = 'info', seconds = 2.6 } = {}) {
    const same = this.list.find((t) => t.text === text);
    if (same) { same.stop(); same.stop = this.ctx.clock.after(seconds, same.close); return; }
    if (this.list.length >= 3) this.list[0].close();
    const el = h(`div.toast.k-smear.k-lit.${kind}`, {}, h('span', { html: kind === 'item' ? SLIP : icon(TOAST_ICON[kind] ?? 'star') }), h('span', { text }));
    const t = { text, close: () => {
      const i = this.list.indexOf(t);
      if (i < 0) return;
      this.list.splice(i, 1);
      t.stop();
      el.classList.add('go');
      this.ctx.clock.after(0.24, () => el.remove());
    } };
    t.stop = this.ctx.clock.after(seconds, t.close);
    this.list.push(t);
    this.el.append(el);
    return t.close;
  }
}

/** The name of a place, large and brief. */
export class Banner {
  constructor(ctx) { this.ctx = ctx; }
  show(title, sub = '') {
    this.close?.();
    const { root } = this.ctx;
    const el = h('div.banner.k-lit', {}, h('h2', { 'aria-label': title }, [...title].map((c, i) => h('i', { text: c === ' ' ? '\u2002' : c, style: `animation-delay:${i * 45}ms` }))), h('span.k-rule.in', { html: brush() }), sub && h('p', { text: sub }));
    const stop = this.ctx.clock.after(3.2, () => this.close?.());
    this.close = () => { this.close = null; stop(); root.classList.remove('naming'); el.classList.add('go'); this.ctx.clock.after(0.4, () => el.remove()); };
    root.classList.add('naming'); // the marks step back while the name is read
    root.append(el);
  }
}

const FAR = 80; // m: marks of things that are only of interest nearby
/** Marks that stick to places in the world. Call add() every frame with a moving place, or once and change it in place.
 * Where the story wants to go (tone quest) is never lost: out of the picture it waits at the edge, with an arrow. */
export class Marks {
  constructor(ctx) { this.ctx = ctx; this.el = h('div.marks'); this.map = new Map(); ctx.root.append(this.el); }

  add(key, at, { icon: sign = null, text = '', tone = 'quest' } = {}) {
    let m = this.map.get(key);
    if (!m) {
      const body = h('div');
      m = { el: h('div.mark', {}, body), body, x: 0, y: 0, z: 0, sign: null, text: null, tone: null, px: NaN, py: 0, k: 0, seen: null, way: null, far: null };
      m.el.style.visibility = 'hidden';
      this.el.append(m.el);
      this.map.set(key, m);
    }
    m.at = at;
    m.battle = this.ctx.game.mode === 'battle'; // in a fight only the marks of the fight are shown
    if (tone !== m.tone) m.el.dataset.tone = m.tone = tone;
    if (sign !== m.sign || text !== m.text) {
      m.sign = sign; m.text = text;
      m.body.replaceChildren(...[sign && h('i', { html: mark(tone === 'quest' && sign === '!' ? 'goal' : sign) }), text && h('span.k-lit', { text })].filter(Boolean));
    }
  }

  remove(key) { const m = this.map.get(key); if (m) { m.el.remove(); this.map.delete(key); } }

  update(camera) {
    const { mode } = this.ctx.game, battle = mode === 'battle', shown = mode !== 'menu' && mode !== 'title' && (battle || !this.ctx.covered());
    if (shown !== this.shown) { this.shown = shown; this.el.style.opacity = shown ? '1' : '0'; }
    if (!shown || !this.map.size || !camera) return;
    camera.updateMatrixWorld();
    const w = this.ctx.width, hgt = this.ctx.height;
    for (const m of this.map.values()) {
      const seen = project(camera, m.at.x, m.at.y, m.at.z, w, hgt), k = clamp(9 / P.depth, 0.55, 1);
      const quest = m.tone === 'quest' && !battle && !m.battle, near = seen && P.depth < FAR && P.x > -40 && P.x < w + 40 && P.y > -20 && P.y < hgt + 60;
      if (quest && (!near || P.x < 20 || P.x > w - 20)) { this.edge(m, seen, w, hgt); continue; }
      if (m.way !== null) this.point(m, null);
      const inside = near && battle === m.battle;
      if (inside !== m.seen) { m.seen = inside; m.el.style.visibility = inside ? 'visible' : 'hidden'; }
      if (!inside || (Math.abs(P.x - m.px) < 0.3 && Math.abs(P.y - m.py) < 0.3 && Math.abs(k - m.k) < 0.02)) continue;
      m.px = P.x; m.py = P.y; m.k = k;
      m.el.style.transform = `translate(${P.x.toFixed(1)}px,${P.y.toFixed(1)}px) scale(${k.toFixed(2)})`;
    }
  }

  /** At the edge of the picture on the side one has to turn to; far off but in view it stays where it is. */
  edge(m, seen, w, hgt) {
    const pad = 34, top = hgt * 0.2, low = hgt * 0.6, in01 = seen && P.x > pad && P.x < w - pad;
    // Behind the camera left is still left; how high it stands says nothing then.
    const x = in01 ? P.x : P.side < 0 ? pad : w - pad, y = in01 ? clamp(P.y, top, low) : clamp(seen ? P.y : hgt * 0.46, hgt * 0.3, low);
    if (m.seen !== true) { m.seen = true; m.el.style.visibility = 'visible'; }
    const p = this.ctx.game.player, far = Math.max(5, Math.round((p ? Math.hypot(m.at.x - p.x, m.at.z - p.z) : P.range) / 5) * 5);
    this.point(m, in01 ? '' : P.side < 0 ? 'left' : 'right', far);
    if (Math.abs(x - m.px) < 0.3 && Math.abs(y - m.py) < 0.3 && m.k === 0.8) return;
    m.px = x; m.py = y; m.k = 0.8;
    m.el.style.transform = `translate(${x.toFixed(1)}px,${y.toFixed(1)}px) scale(0.8)`;
  }

  /** way: 'left' | 'right' | '' (ahead) with the metres, or null: a mark like the others. */
  point(m, way, far = 0) {
    if (m.way === way && m.far === far) return;
    m.way = way; m.far = far;
    if (way) m.el.dataset.way = way; else delete m.el.dataset.way;
    m.dist ??= h('span.dist.k-lit');
    if (way === null) m.dist.remove(); else { m.dist.textContent = `${far} 米`; m.body.append(m.dist); }
  }
}

/** The last result of project(): pixels and metres in front of the camera. */
export const P = { x: 0, y: 0, depth: 0, side: 0, range: 0 }; // side: < 0 left of the middle, also behind the camera
/** Where a point of the world is on the screen, into P; false when it is behind the camera. Allocates nothing. */
export function project(camera, x, y, z, w, hgt) {
  const v = camera.matrixWorldInverse.elements, p = camera.projectionMatrix.elements;
  const ex = v[0] * x + v[4] * y + v[8] * z + v[12], ey = v[1] * x + v[5] * y + v[9] * z + v[13], ez = v[2] * x + v[6] * y + v[10] * z + v[14];
  P.depth = -ez; P.side = ex; P.range = Math.sqrt(ex * ex + ey * ey + ez * ez);
  if (P.depth < 0.2) return false;
  P.x = ((p[0] * ex + p[8] * ez) / P.depth * 0.5 + 0.5) * w;
  P.y = (0.5 - (p[5] * ey + p[9] * ez) / P.depth * 0.5) * hgt;
  return true;
}
