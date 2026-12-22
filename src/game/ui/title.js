// Before the game: loading picture, title with the choice of a hero, and the page for when nothing goes on.
import { clamp, h } from './dom.js';
import { yaoName } from './data.js';
import { brush, face, hero, icon, logo, mark } from './icons.js';
import { TIPS, hills, place, road, wayAt } from './road.js';

const HEROES = [
  { id: 'mang', name: '阿芒', text: '芒种那天上的山\n走得快，问得多' },
  { id: 'dong', name: '阿冬', text: '立冬那天上的山\n话不多，记性好' },
];
const LAW = '人物、符纸与行业皆为虚构，与现实宗教无关';

export class Front {
  constructor(ctx) { this.ctx = ctx; this.close = null; }

  /** What is being done and how much of the whole is done: the two walk down the mountain as far as that. */
  loading(text, k = 0) {
    const { ctx } = this;
    k = clamp(k);
    if (!this.load) {
      const n = Number(ctx.setting('tip')) || 0;
      ctx.set('tip', (n + 1) % TIPS.length);
      this.tip = { n, at: performance.now() };
      this.parts = { word: h('p.word'), tip: h('p.tip', { text: TIPS[n % TIPS.length] }), fill: h('div.fill', { html: brush() }) };
      this.load = h('div.load', { role: 'progressbar', 'aria-valuemin': 0, 'aria-valuemax': 100 }, h('div.lg', { html: logo() }), h('div.road', { html: road() }),
        h('div.say2', {}, this.parts.word, h('div.line', {}, h('div.track', { html: brush('#2a2523') }), this.parts.fill), this.parts.tip));
      ctx.root.append(this.load);
    }
    const { load, tip, parts } = this;
    load.setAttribute('aria-valuenow', Math.round(k * 100));
    if (text) parts.word.textContent = text;
    if (performance.now() - tip.at > 4500) { tip.at = performance.now(); parts.tip.textContent = TIPS[++tip.n % TIPS.length]; }
    parts.fill.style.clipPath = `inset(0 ${Math.round(100 - k * 100)}% 0 0)`;
    const at = load.querySelector('.at');
    if (at) {
      at.style.cssText = place(k);
      at.classList.toggle('left', wayAt(k - 0.012).left);
      load.querySelector('.done')?.setAttribute('stroke-dasharray', `${k.toFixed(3)} 2`);
    }
    // The graphics card reports its own progress (engine.js): the last stretch, from here to the bottom.
    const { engine } = ctx.game;
    if (engine) engine.onSleep ??= (down) => this.sleep(down);
    if (engine && !engine.onProgress) engine.onProgress = (part, words) => { if (this.load) this.loading(words, k + (0.99 - k) * part); };
  }

  hideLoading() {
    const { load } = this;
    if (!load) return;
    this.load = null;
    load.classList.add('go');
    this.ctx.clock.after(0.45, () => load.remove());
  }

  /** The graphics card is gone for a moment (engine.js); what has been reached is kept first. */
  sleep(down) {
    this.nap?.remove();
    this.nap = null;
    if (!down || this.dead) return;
    try { this.ctx.game.story?.save?.(); } catch { /* nothing to keep yet */ }
    this.nap = h('div.fatal.nap.old', {}, h('div.card', {}, h('span', { html: mark('zzz') }), h('p', { text: '画面打了个盹，正在叫醒它…' })));
    this.ctx.root.append(this.nap);
  }

  fatal(error) {
    if (this.dead) return;
    this.sleep(false);
    this.dead = true;
    const text = String(error?.message ?? error ?? '');
    const el = h('div.fatal.old', {}, h('div.card', {}, h('div', { html: logo() }), h('h2', { text: '山路断了一截' }),
      h('p', { text: /[\u4e00-\u9fff]/.test(text) ? text : '画面没能打开。重新打开页面多半就好；还不行，换一个新一点的浏览器试试。' }),
      h('button.b.main', { type: 'button', onclick: () => location.reload(), text: '重新打开' }), !/[\u4e00-\u9fff]/.test(text) && h('small', { text: text.slice(0, 200) })));
    this.ctx.root.append(el);
    this.ctx.layers.push({ el, ok: () => location.reload() });
  }

  /** -> { hero: 'mang' | 'dong', fresh } */
  title({ hasSave = false } = {}) {
    const { ctx } = this, { store } = ctx.game;
    this.close?.(); // a title that was still up (progress has been read in, or has arrived)
    return new Promise((resolve) => {
      let chosen = 'mang', step = 'start', saved = null;
      if (hasSave) try { saved = store?.load?.() ?? null; } catch { saved = null; }
      const foot = h('div.foot'), el = h('div.title.old', {}, h('div', { html: hills(saved?.hero), style: 'display:contents' }), h('div.wide', { html: logo({ rim: true }) }), h('div.tall', { html: logo({ rim: true, stacked: true }) }), foot);
      const layer = { el, back: () => { if (step === 'pick' || step === 'paste') start(); } };
      const button = (cls, text, onclick, sign) => h(`button.b.${cls}`, { type: 'button', onclick }, sign && h('span', { html: icon(sign) }), text);
      const shut = this.close = () => {
        this.close = null;
        off?.();
        if (store) store.onArrive = null;
        step = 'done';
        ctx.layers.remove(layer);
        el.classList.add('go');
        ctx.clock.after(0.4, () => el.remove());
      };
      const off = ctx.game.on?.('mode', ({ from }) => { if (from === 'title' && step !== 'done') shut(); }); // the game went on without an answer (story.jump)
      const done = (fresh) => {
        if (step === 'done') return;
        ctx.sfx('ui-ok');
        shut();
        resolve({ hero: chosen, fresh });
      };
      const show = (...kids) => { foot.replaceChildren(...kids.filter(Boolean)); el.classList.toggle('choosing', step === 'pick'); el.classList.toggle('known', kids.length > 2 && !!kids[0]); if (ctx.root.dataset.keys === '1') ctx.layers.focus(layer.first); };
      const start = () => {
        step = 'start';
        const go = hasSave ? button('main.go1', '继续', () => done(false)) : button('main.go1', '下山去', pick), read = button('go2', '读入进度', paste, 'book');
        layer.first = go;
        layer.ok = hasSave ? () => done(false) : pick;
        show(saved?.party?.length > 0 && keptCard(saved), h('div.foot.duo', {}, go, h('div.duo2', {}, hasSave && button('go2', '从头开始', pick), read)), h('p.law', { text: LAW }));
      };
      // A page that cannot keep anything between visits: the way back is the code of the settings.
      const paste = () => {
        step = 'paste';
        ctx.sfx('ui-move');
        const area = h('textarea', { placeholder: '把抄下的进度码贴在这里', 'aria-label': '进度码' });
        const read = layer.ok = () => {
          let state = null;
          try { state = store?.importCode?.(area.value.trim()) ?? null; } catch { state = null; }
          if (!state) { ctx.sfx('bump'); ctx.toast('这段码读不出来，看看是不是少抄了一截', { kind: 'bad', seconds: 3 }); return; }
          store.save(state);
          ctx.toast('读进来了，接着走', { kind: 'good' });
          if (ctx.game.restart) ctx.game.restart(); else { hasSave = true; saved = state; start(); }
        };
        layer.first = area;
        show(h('div.paste.card', {}, area, h('div.row', {}, button('main', '用这段进度', read), button('go2x', '返回', start))));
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
      if (store) store.onArrive = () => ctx.game.restart?.(); // an earlier visit is remembered after all: 继续
      ctx.root.append(el);
      ctx.layers.push(layer);
      if (ctx.root.dataset.keys === '1') ctx.layers.focus(layer.first);
    });
  }
}

/** What waits behind 继续: who travels along, how strong, how long it has been. */
function keptCard(state) {
  const lead = state.party[0], minutes = Math.round((state.time ?? 0) / 60);
  return h('div.kept.card', {}, h('span.faces', {}, state.party.slice(0, 3).map((y) => h('span', { html: face(y.id) }))),
    h('span.grow', { style: 'padding-left:8px' }, h('b.cut', { text: `${state.hero === 'dong' ? '阿冬' : '阿芒'}和${yaoName(lead)}` }), h('small', { text: [`${lead.level} 级`, state.seals?.length > 0 && `${state.seals.length} 枚印`, minutes > 0 && `走了 ${minutes} 分钟`].filter(Boolean).join('　') })));
}
