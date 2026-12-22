// Before the game: loading picture, title with the choice of a hero, and the page for when nothing goes on.
import { clamp, h } from './dom.js';
import { brush, hero, icon, logo } from './icons.js';

export const HEROES = [
  { id: 'mang', name: '阿芒', text: '芒种那天上的山\n走得快，问得多' },
  { id: 'dong', name: '阿冬', text: '立冬那天上的山\n话不多，记性好' },
];
const LAW = '人物、符纸与行业皆为虚构，与现实宗教无关';

export class Front {
  constructor(ctx) { this.ctx = ctx; }

  loading(text, k = 0) {
    if (!this.load) {
      this.fill = h('div.fill', { html: brush() });
      this.word = h('p');
      this.load = h('div.load', {}, h('div', { html: logo() }), h('div.line', {}, h('div.track', { html: brush('#2a2523') }), this.fill), this.word);
      this.ctx.root.append(this.load);
    }
    this.word.textContent = text;
    this.fill.firstChild && (this.fill.firstChild.style.clipPath = `inset(0 ${Math.round(100 - clamp(k) * 100)}% 0 0)`);
  }

  hideLoading() {
    const { load } = this;
    if (!load) return;
    this.load = null;
    load.classList.add('go');
    this.ctx.clock.after(0.45, () => load.remove());
  }

  fatal(error) {
    if (this.dead) return;
    this.dead = true;
    const text = String(error?.message ?? error ?? '');
    const el = h('div.fatal', {}, h('div.card', {}, h('div', { html: logo() }), h('h2', { text: '山路断了一截' }),
      h('p', { text: /[\u4e00-\u9fff]/.test(text) ? text : '画面没能打开。重新打开页面多半就好；还不行，换一个新一点的浏览器试试。' }),
      h('button.b.main', { type: 'button', onclick: () => location.reload(), text: '重新打开' }), !/[\u4e00-\u9fff]/.test(text) && h('small', { text: text.slice(0, 200) })));
    this.ctx.root.append(el);
    this.ctx.layers.push({ el, ok: () => location.reload() });
  }

  /** -> { hero: 'mang' | 'dong', fresh } */
  title({ hasSave = false } = {}) {
    const { ctx } = this;
    return new Promise((resolve) => {
      let chosen = 'mang', step = 'start';
      const foot = h('div.foot'), el = h('div.title', {}, h('div.wide', { html: logo({ rim: true }) }), h('div.tall', { html: logo({ rim: true, stacked: true }) }), foot);
      const layer = { el, back: () => { if (step === 'pick') start(); } };
      const button = (cls, text, onclick, sign) => h(`button.b.${cls}`, { type: 'button', onclick }, sign && h('span', { html: icon(sign) }), text);
      const done = (fresh) => {
        if (step === 'done') return;
        step = 'done';
        ctx.sfx('ui-ok');
        ctx.layers.remove(layer);
        el.classList.add('go');
        ctx.clock.after(0.4, () => el.remove());
        resolve({ hero: chosen, fresh });
      };
      const show = (...kids) => { foot.replaceChildren(...kids); el.classList.toggle('choosing', step === 'pick'); if (ctx.root.dataset.keys === '1') ctx.layers.focus(layer.first); };
      const start = () => {
        step = 'start';
        const go = hasSave ? button('main.go1', '继续', () => done(false)) : button('main.go1', '下山去', pick);
        layer.first = go;
        layer.ok = hasSave ? () => done(false) : pick;
        show(h('div.foot.duo', {}, go, hasSave && button('go2', '从头开始', pick)), h('p.law', { text: LAW }));
      };
      const pick = () => {
        step = 'pick';
        ctx.sfx('ui-ok');
        const cards = HEROES.map((o) => h('button.b', { type: 'button', 'aria-pressed': String(o.id === chosen), onclick: () => {
          if (chosen === o.id && ctx.root.dataset.keys === '1') { done(true); return; }
          chosen = o.id;
          ctx.sfx('ui-move');
          cards.forEach((c, i) => c.setAttribute('aria-pressed', String(HEROES[i].id === chosen)));
          go.lastChild.textContent = label();
        } }, h('span.pic', { html: hero(o.id) }), h('span.nm', { text: o.name }), h('small', { text: o.text })));
        const label = () => `${HEROES.find((o) => o.id === chosen).name}，下山`, go = button('main.go1', label(), () => done(true));
        layer.first = cards[0];
        layer.ok = () => done(true);
        show(h('h2', { text: hasSave ? '谁来重新下山？原来的进度会被盖掉' : '今天谁下山？' }), h('div.heroes', {}, cards), h('div.foot.duo', {}, go, button('go2', '返回', start)));
      };
      start();
      ctx.root.append(el);
      ctx.layers.push(layer);
      if (ctx.root.dataset.keys === '1') ctx.layers.focus(layer.first);
    });
  }
}
