// What lies over the picture while one walks about: objective, party, paper, toasts, the name of a place, marks in the world.
import { element, species } from './data.js';
import { clamp, h } from './dom.js';
import { brush, face, icon, mark } from './icons.js';

const COLORS = [[0.5, '#3f9558'], [0.22, '#e29a1f'], [0, '#cf3f2c']];
const hpColor = (k) => COLORS.find(([least]) => k > least)?.[1] ?? '#8d8172';
export const hpClass = (k) => (k > 0.5 ? '' : k > 0.22 ? 'mid' : 'low');

export class Hud {
  constructor(ctx, { openMenu }) {
    this.ctx = ctx;
    this.wanted = false;
    this.state = { objective: '', paper: 0, party: [] };
    this.goalText = h('span');
    this.goal = h('div.goal.card', { hidden: true }, h('span', { html: icon('flag') }), this.goalText);
    this.dots = h('div.dots');
    this.count = h('span', { text: '0' });
    this.purse = h('div.purse.card', { title: '黄符' }, h('span', { html: icon('paper') }), this.count);
    this.el = h('div.hud.off', {}, h('div', {}, this.goal, this.dots),
      h('div.right', {}, this.purse, h('button.b.round', { type: 'button', 'aria-label': '打开背包', onclick: () => { ctx.sfx('ui-ok'); openMenu(); } }, h('span', { html: icon('menu') }), h('span.kbd', { text: 'Esc' }))));
    ctx.root.append(this.el);
  }

  set(next = {}) {
    if ('visible' in next) this.wanted = !!next.visible;
    if ('objective' in next && next.objective !== this.state.objective) {
      this.state.objective = next.objective;
      this.goal.hidden = !next.objective;
      this.goalText.textContent = next.objective ?? '';
      this.fresh = !!next.objective;
    }
    if ('paper' in next && next.paper !== undefined) { this.count.textContent = String(next.paper); this.purse.classList.toggle('few', next.paper < 3); }
    if (next.party) this.party(next.party);
  }

  party(party) {
    const key = party.map((y) => `${y.id}:${y.hp}:${y.maxHp}`).join();
    if (key === this.key) return;
    this.key = key;
    this.dots.replaceChildren(...party.slice(0, 6).map((y) => {
      const k = clamp(y.hp / (y.maxHp || 1));
      return h(`div.dot${k > 0 ? '' : '.out'}`, { style: `--k:${Math.round(k * 100)}%;--c:${hpColor(k)}`, html: face(y.id) });
    }));
  }

  update() {
    const on = this.wanted && this.ctx.game.mode === 'field' && !this.ctx.covered();
    if (on !== this.on) { this.on = on; this.el.classList.toggle('off', !on); }
    if (on && this.fresh) { this.fresh = false; this.goal.classList.remove('new'); void this.goal.offsetWidth; this.goal.classList.add('new'); }
  }
}

const TOAST_ICON = { good: 'check', bad: 'close', item: 'paper', party: 'party', info: 'star' };
export class Toasts {
  constructor(ctx) { this.ctx = ctx; this.el = h('div.toasts', { 'aria-live': 'polite' }); this.list = []; ctx.root.append(this.el); }

  add(text, { kind = 'info', seconds = 2.6 } = {}) {
    const same = this.list.find((t) => t.text === text);
    if (same) { same.stop(); same.stop = this.ctx.clock.after(seconds, same.close); return; }
    if (this.list.length >= 3) this.list[0].close();
    const el = h(`div.toast.card.${kind}`, {}, h('span', { html: icon(TOAST_ICON[kind] ?? 'star') }), h('span', { text }));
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
    const { hour = 12 } = this.ctx.game ?? {}, el = h(hour > 18.8 || hour < 5.4 ? 'div.banner.night' : 'div.banner', {}, h('h2', { text: title }), h('div', { html: brush() }), sub && h('p', { text: sub }));
    const stop = this.ctx.clock.after(2.6, () => this.close?.());
    this.close = () => { this.close = null; stop(); root.classList.remove('naming'); el.classList.add('go'); this.ctx.clock.after(0.4, () => el.remove()); };
    root.classList.add('naming'); // the marks step back while the name is read
    this.ctx.notes.append(el);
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
      m.body.replaceChildren(...[sign && h('i', { html: mark(sign) }), text && h('span', { text })].filter(Boolean));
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
    m.dist ??= h('span.dist');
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
