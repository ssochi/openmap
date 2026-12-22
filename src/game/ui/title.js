// Before the game and around it: the loading picture (road.js), the title over the living valley with the choice of a hero
// and the reading in of a progress code (vista.js moves the camera), the cards that close a chapter, and the pages for when
// nothing goes on.
import { clamp, h } from './dom.js';
import { allSpecies, species, yaoName } from './data.js';
import { hints, pic, rule, strip } from './kit.js';
import { logo } from './logo.js';
import { MAST, STEP_COUNT, TIPS, clauses, place, road, stairsLeft, stepsDone, wayAt } from './road.js';
import { Vista } from './vista.js';
import { whose } from './words.js';

const HEROES = [
  { id: 'mang', name: '阿芒', text: '芒种那天上的山\n走得快，问得多' },
  { id: 'dong', name: '阿冬', text: '立冬那天上的山\n话不多，记性好' },
];
const LAW = '人物、符纸与行业皆为虚构，与现实宗教无关';
const NAME = '道士下山';
const CARD = 3.7; // s a card stays when nothing follows it
const chinese = (text) => /[\u4e00-\u9fff]/.test(text);
const tipOf = (n) => clauses(TIPS[n % TIPS.length]).map((c) => h('span', { text: c }));
const both = () => [h('div.tall', { html: logo(MAST) }), h('div.wide', { html: logo({ ...MAST, stacked: false }) })];

export const FRONT_CSS = `
/* the title: words straight on the picture, the first line framed */
.title { position: absolute; inset: 0; z-index: 9; pointer-events: auto; transition: opacity .35s; }
.title.go { opacity: 0; pointer-events: none; }
.title .dim { position: absolute; inset: 0; background: linear-gradient(rgba(20,21,26,.1), rgba(20,21,26,0) 34%, rgba(20,21,26,0) 48%, rgba(20,21,26,.4) 66%, rgba(20,21,26,.72)); transition: opacity .25s; } .title[data-step="pick"] .dim { background: linear-gradient(rgba(20,21,26,.34), transparent 24%, transparent 50%, rgba(20,21,26,.62) 68%, rgba(20,21,26,.74)); }
.title .deep { position: absolute; inset: 0; background: rgba(20,21,26,.7); opacity: 0; transition: opacity .2s; } .title[data-step="paste"] .deep { opacity: 1; }
.title .wink { position: absolute; inset: 0; background: #14151a; opacity: 0; transition: opacity .16s; } .title .wink.on { opacity: 1; }
.title .mast { transition: opacity .2s; } .title:not([data-step="start"]) .mast { opacity: 0; }
.title .foot { position: absolute; inset: 0; }
.title .lines { position: absolute; left: 50%; bottom: calc(var(--sb) + 92u); width: 256u; margin-left: -128u; display: grid; gap: 7u; }
.title .line { min-height: 52u; padding: 7u 16u 8u; text-align: center; font: 700 24t/1.35 var(--ui-title); transition: transform .14s var(--pop); } .title .line.here { transform: scale(1.03); }
.title .line small { display: block; font: 500 14t/1.4 var(--ui-text); color: #f3ead2; overflow-wrap: anywhere; text-wrap: balance; } .title .line small span { display: inline-block; }
.title .law { position: absolute; left: 20u; right: 20u; bottom: calc(var(--sb) + 22u); text-align: center; font-size: 13t; line-height: 1.5; text-wrap: balance; }
.title .k-hints { justify-content: center; }

/* who goes: both of them stand there; a name at the feet, the frame round the whole of the one */
.title .ask { position: absolute; left: 0; right: 0; top: calc(var(--st) + 34u); display: grid; justify-items: center; text-align: center; padding: 0 20u; } .title .ask h2 { font: 700 36t/1.25 var(--ui-title); } .title .ask .k-rule { margin: 0 0 6u; } .title .ask h2 { white-space: nowrap; } .title .ask p { font-size: 15t; text-wrap: balance; }
.title .ask .warn { padding: 3u 26u 4u; font-weight: 500; color: var(--ivory); background: linear-gradient(90deg, transparent, var(--pane) 14%, var(--pane) 86%, transparent); }
.hero { position: absolute; display: flex; flex-direction: column; justify-content: flex-end; align-items: center; text-align: center; padding-bottom: 9u; transition: opacity .2s; } .hero .nm { font: 700 30t/1.2 var(--ui-title); } .hero small { font-size: 14t; line-height: 1.45; white-space: pre-line; } .hero .pt { margin-bottom: 4u; }
.hero:not([aria-pressed="true"]) small { color: #e6decb; }
.title .go1 { position: absolute; left: 50%; bottom: calc(var(--sb) + 66u); width: 256u; margin-left: -128u; min-height: 56u; font-size: 22t; } .title .go1.here { transform: scale(1.03); }

/* reading a code in */
.title .paper { position: absolute; left: calc(var(--sl) + 24u); right: calc(var(--sr) + 24u); top: calc(var(--st) + 12vh); max-width: 520u; margin: 0 auto; } .title .paper h2 { font: 700 34t/1.25 var(--ui-title); } .title .paper > p { font-size: 15t; color: var(--mist); margin: 6u 0 16u; }
.paste { display: grid; gap: 11u; } .title textarea { width: 100%; height: 168u; resize: none; padding: 12u 14u; font: 500 15t/1.5 var(--ui-text); color: var(--ivory); background: var(--pane); border: 0; border-radius: 4u; box-shadow: inset 0 0 0 1px var(--line-lit); cursor: text; user-select: text; -webkit-user-select: text; touch-action: auto; overflow-wrap: anywhere; } .title textarea::placeholder { color: var(--mist); opacity: 1; }
.paste .k-strip { justify-content: center; text-align: center; }
.paste .wrong { min-height: 1.5em; font-size: 15t; color: var(--ember); }

@media (min-width: 760px) {
  .title .dim { background: radial-gradient(60vw 74vh at 0 100%, rgba(20,21,26,.74), rgba(20,21,26,.48) 45%, transparent), linear-gradient(transparent 74%, rgba(20,21,26,.34)); } .title[data-step="pick"] .dim { background: linear-gradient(90deg, rgba(20,21,26,.6), rgba(20,21,26,.34) 26%, transparent 48%), linear-gradient(transparent 60%, rgba(20,21,26,.62) 88%); }
  .title .lines { left: calc(var(--sl) + 6.5vw - 6u); margin: 0; bottom: 15%; width: 300u; } .title .line { text-align: left; font-size: 27t; } .title .law { left: calc(var(--sl) + 6.5vw + 10u); right: auto; bottom: calc(var(--sb) + 18u); text-align: left; } .title .k-hints { left: calc(var(--sl) + 6.5vw); right: auto; bottom: 15%; justify-content: flex-start; }
  .title .ask { left: calc(var(--sl) + 6.5vw); right: auto; top: 20%; width: 32vw; padding: 0; justify-items: start; text-align: left; } .title .ask h2 { font-size: min(44t, 4.8vw); } .title .ask .warn { padding-left: 0; background: none; color: var(--ivory); }
  .title .go1 { left: calc(var(--sl) + 6.5vw); margin: 0; bottom: auto; top: 58%; width: 270u; }
  .title .paper { top: 14vh; } .title textarea { height: 150u; } .paste .two { display: grid; grid-template-columns: 1fr 1fr; gap: 12u; }
}
@media (min-width: 760px) and (max-height: 480px) { .title .lines { bottom: calc(var(--sb) + 40u); gap: 3u; width: 262u; } .title .line { min-height: 46u; padding: 5u 16u 6u; font-size: 21t; } .title .line small { font-size: 13t; } .title .law { bottom: calc(var(--sb) + 9u); }
  .title .ask { top: 10%; } .title .ask h2 { font-size: min(34t, 4.6vw); } .title .go1 { top: 60%; width: 230u; min-height: 52u; } .hero .nm { font-size: 24t; } .hero small { font-size: 13t; } .title .paper { top: calc(var(--st) + 14u); } .title .paper h2 { font-size: 26t; } .title .paper > p { margin: 2u 0 8u; } .title textarea { height: 96u; } .paste { gap: 8u; } }
@media (max-width: 759px) { .paste .two { display: grid; gap: 11u; } }

/* the cards at the end of a chapter: the picture goes on between two dark bars */
.card { position: absolute; inset: 0; z-index: 10; transition: opacity .4s; } .card.go { opacity: 0; }
.card .bar { position: absolute; left: 0; right: 0; height: 11%; background: #14151a; animation: cd-top .5s var(--out); } .card .bar.b2 { bottom: 0; animation-name: cd-foot; } @keyframes cd-top { from { transform: translateY(-100%); } } @keyframes cd-foot { from { transform: translateY(100%); } }
.card .page { position: absolute; left: 0; right: 0; top: 17%; display: grid; justify-items: center; text-align: center; padding: 24u 20u 34u; } .card .page::before { content: ''; position: absolute; inset: -80u 0 -70u; background: linear-gradient(transparent, rgba(20,21,26,.46) 34%, rgba(20,21,26,.46) 66%, transparent); } .card .page > * { position: relative; }
.card h2 { display: flex; align-items: center; gap: 16u; font: 700 min(62t, 15vw)/1.15 var(--ui-title); letter-spacing: .04em; white-space: nowrap; animation: k-rise .4s .15s var(--out) backwards; } .card .k-rule { margin: 8u 0 10u; height: 12u; animation-delay: .4s; } .card p { font-size: 18t; animation: k-fade .4s .6s backwards; }
.card .done { display: grid; place-items: center; width: 1.24em; height: 1.24em; font-size: .92em; letter-spacing: 0; color: var(--ivory); background: var(--cinnabar); border-radius: 3u 5u 4u 6u; box-shadow: inset 0 0 0 .05em var(--cinnabar), inset 0 0 0 .085em var(--ivory); animation: k-stamp .32s .75s backwards; transform: rotate(-5deg); }
.card .lg { width: min(62vw, 250u); animation: k-fade .5s .1s backwards; } .card .lg .wide { display: none; }
.card dl { margin: 22u 0 0; display: grid; gap: 9u; } .card dl > div { display: grid; grid-template-columns: 1fr 1.6fr; align-items: center; gap: 18u; text-align: left; animation: k-rise .3s .5s var(--out) backwards; } .card dl > div + div { animation-delay: .7s; } .card dt { text-align: right; font-size: 15t; color: var(--mist); } .card dd { margin: 0; display: flex; align-items: center; gap: 8u; font: 700 21t/1.3 var(--ui-title); }
@media (min-width: 760px) { .card .lg { width: min(46vw, 560u); } .card .lg .wide { display: block; } .card .lg .tall { display: none; } .card .page { top: 15%; } .card h2 { font-size: min(76t, 9vw); } }
@media (min-width: 760px) and (max-height: 480px) { .card .page { top: 12%; padding: 14u; } .card h2 { font-size: min(56t, 8vw); } .card .lg { width: 40vw; } .card dl { margin-top: 10u; gap: 5u; } .card dd { font-size: 18t; } }

/* trouble: the same picture, dark, and the stairs with a piece missing */
.fatal { position: absolute; inset: 0; z-index: 30; pointer-events: auto; display: grid; align-content: center; justify-items: center; gap: 12u; padding: calc(var(--st) + 20u) 28u calc(var(--sb) + 24u); text-align: center; background: linear-gradient(rgba(20,21,26,.8), rgba(20,21,26,.9)), var(--still-tall, none) center / cover, #1b1c20; animation: k-fade .2s; }
.fatal .way { width: min(300u, 60vh); } .fatal .way svg { width: 100%; height: auto; } .fatal .way .st { fill: #ffd36b; stroke: #ffd36b; stroke-width: 1.4; } .fatal .way .st:nth-of-type(n+44) { fill: #c9c6bb; stroke: #c9c6bb; opacity: .45; } .fatal .way .st:nth-of-type(n+38):nth-of-type(-n+48) { display: none; }
.fatal h2 { font: 700 34t/1.25 var(--ui-title); } .fatal p { font-size: 16t; max-width: 26em; text-wrap: balance; } .fatal .k-strip { width: 256u; min-height: 56u; margin-top: 10u; font-size: 20t; } .fatal small { font-size: 13t; line-height: 1.5; color: var(--mist); max-width: 30em; overflow-wrap: anywhere; user-select: text; -webkit-user-select: text; }
.nap { position: absolute; inset: 0; z-index: 29; pointer-events: auto; background: rgba(20,21,26,.55); } .nap .k-band { top: 38%; padding: 26u 24u 28u; text-align: center; font: 700 20t/1.5 var(--ui-title); } .nap .k-band small { display: block; font: 500 15t/1.5 var(--ui-text); color: var(--mist); }
@media (min-width: 760px) { .fatal { background: linear-gradient(rgba(20,21,26,.8), rgba(20,21,26,.9)), var(--still-wide, none) center / cover, #1b1c20; } }
@media (min-width: 760px) and (max-height: 480px) { .fatal .way { display: none; } }
`;

const PICTURES = { 'still-tall': 'still-tall.webp', 'still-wide': 'still-wide.webp', walk: 'walk.webp' }, here = import.meta.url;
/** The pictures of the loading page as custom properties; the packed page brings them itself (tools/game-artifact.mjs). */
function pictures() {
  const root = globalThis.document?.documentElement;
  if (!root || !globalThis.getComputedStyle || getComputedStyle(root).getPropertyValue('--walk')) return;
  for (const k in PICTURES) root.style.setProperty(`--${k}`, `url("${new URL(`./art/${PICTURES[k]}`, here).href}")`);
}

export class Front {
  constructor(ctx) { this.ctx = ctx; this.close = null; this.vista = new Vista(ctx.game); pictures(); }

  /** What is being done and how much of the whole is done: the two walk down the mountain as far as that. */
  loading(text, k = 0) {
    const { ctx } = this;
    k = clamp(k);
    if (!this.load) {
      const n = Number(ctx.setting('tip')) || 0;
      ctx.set('tip', (n + 1) % TIPS.length);
      this.tip = { n, at: performance.now() };
      this.parts = { word: h('p.word'), left: h('b'), tip: h('p.tip', {}, tipOf(n)) };
      this.load = h('div.load', { role: 'progressbar', 'aria-label': '正在下山', 'aria-valuemin': 0, 'aria-valuemax': 100 }, h('div.mast', {}, both()), h('div.road', { html: road() }),
        h('div.log', {}, h('p.count', {}, '还有 ', this.parts.left, ' 级台阶'), this.parts.word, this.parts.tip));
      this.steps = 0;
      ctx.root.append(this.load);
    }
    const { load, tip, parts } = this;
    load.setAttribute('aria-valuenow', Math.round(k * 100));
    if (text) parts.word.textContent = text;
    parts.left.textContent = stairsLeft(k);
    if (performance.now() - tip.at > 4500) { tip.at = performance.now(); parts.tip.replaceChildren(...tipOf(++tip.n)); }
    const at = load.querySelector('.at'), done = stepsDone(k);
    if (at) {
      at.style.cssText = place(k);
      at.classList.toggle('left', wayAt(k).left);
      const all = load.querySelectorAll('.st');
      for (; this.steps < done && this.steps < STEP_COUNT; this.steps++) all[this.steps].classList.add('on');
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
    this.ctx.clock.after(0.65, () => load.remove());
  }

  /** The graphics card is gone for a moment (engine.js); what has been reached is kept first. */
  sleep(down) {
    this.nap?.remove();
    this.nap = null;
    if (!down || this.dead) return;
    try { this.ctx.game.story?.save?.(); } catch { /* nothing to keep yet */ }
    this.nap = h('div.nap', { role: 'status' }, h('div.k-band', {}, '画面打了个盹', h('small', { text: '正在叫醒它，进度已经留着' })));
    this.ctx.root.append(this.nap);
  }

  fatal(error) {
    if (this.dead) return;
    this.sleep(false);
    this.dead = true;
    const text = String(error?.message ?? error ?? ''), again = strip({ label: '重新打开', main: true, onclick: () => location.reload() });
    const el = h('div.fatal', { role: 'alertdialog', 'aria-label': '山路断了一截' }, h('div.way', { html: road().replace(/<div class="at".*$/, '') }), h('h2', { text: '山路断了一截' }),
      h('p', { text: chinese(text) ? text : '画面没能打开。重新打开页面多半就好；还不行，换一个新一点的浏览器试试。' }), again, text && !chinese(text) && h('small', { text: text.slice(0, 200) }));
    this.ctx.root.append(el);
    this.ctx.layers.push({ el, framed: true, first: again, ok: () => location.reload() });
  }

  /** Is this a line of the end of a chapter (and not the name of a place)? */
  static closes(title) { return title === NAME || / 完$/.test(title); }
  /**
   * The end of a chapter, a card at a time over the moving picture: `第一章 完` gets its last word as a seal; the name of the
   * game becomes the lettering and `掌勺：灶蹦　配乐：…` a list. The next card takes the place of the one before.
   */
  card(title, sub = '') {
    const { ctx } = this, [head, last] = title.split(' ');
    this.stopCard?.();
    this.sheet ??= h('div.card', {}, h('i.bar'), h('i.bar.b2'), h('div'));
    const { sheet } = this;
    if (!sheet.isConnected) { ctx.root.append(sheet); ctx.root.classList.add('naming'); }
    const page = title === NAME
      ? h('div.page.k-lit', {}, h('div.lg', {}, both()), h('dl', {}, sub.split('　').map((line) => { const [role, name = ''] = line.split('：'), id = whose(name) ?? allSpecies().find((k) => species(k).name === name); return h('div', {}, h('dt', { text: role }), h('dd', {}, id && pic(id, 44), name)); })))
      : h('div.page.k-lit', {}, h('h2', { 'aria-label': title }, head, last && h('span.done', { text: last })), rule({ width: 280 }), sub && h('p', { text: sub }));
    sheet.lastChild.remove();
    sheet.append(page);
    if (last) ctx.clock.after(0.8, () => ctx.sfx('seal'));
    this.stopCard = ctx.clock.after(CARD, () => this.closeCard());
  }
  closeCard() {
    const { sheet, ctx } = this;
    if (!sheet) return;
    this.stopCard?.();
    this.stopCard = this.sheet = null;
    ctx.root.classList.remove('naming');
    sheet.classList.add('go');
    ctx.clock.after(0.4, () => sheet.remove());
  }

  /** -> { hero: 'mang' | 'dong', fresh } */
  title({ hasSave = false } = {}) {
    const { ctx, vista } = this, { store } = ctx.game;
    this.close?.(); // a title that was still up (progress has been read in, or has arrived)
    this.closeCard();
    return new Promise((resolve) => {
      let chosen = 'mang', step = 'start', saved = null, stop = null;
      if (hasSave) try { saved = store?.load?.() ?? null; } catch { saved = null; }
      const foot = h('div.foot'), wink = h('div.wink'), el = h('div.title', { 'data-step': step }, h('div.dim'), h('div.deep'), wink, h('div.mast', {}, both()), foot);
      const layer = { el, framed: true, back: () => { if (step === 'pick' || step === 'paste') { ctx.sfx('ui-back'); start(); } } };
      const line = (label, onclick, note = '') => h('button.b.line.k-lit', { type: 'button', onclick }, label, note && h('small', {}, note.split('，').map((part, i, all) => h('span', { text: part + (i < all.length - 1 ? '，' : '') }))));
      const off = ctx.game.on?.('mode', ({ from }) => { if (from === 'title' && step !== 'done') shut(); }); // the game went on without an answer (story.jump)
      const shut = this.close = () => {
        this.close = null;
        off?.();
        stop?.();
        if (store) store.onArrive = null;
        step = 'done';
        ctx.layers.remove(layer);
        el.classList.add('go');
        ctx.clock.after(0.5, () => { vista.part(); el.remove(); });
      };
      const done = (fresh) => {
        if (step === 'done') return;
        ctx.sfx('ui-ok');
        ctx.frame.hit();
        if (fresh) vista.cheer(chosen);
        shut();
        resolve({ hero: chosen, fresh });
      };
      const show = (to, first, ...kids) => {
        stop?.();
        stop = null;
        step = el.dataset.step = to;
        layer.last = null;
        foot.replaceChildren(...kids.flat().filter(Boolean));
        if (ctx.layers.top === layer) ctx.layers.focus(first, true);
        layer.first = first;
      };
      /** The picture changes in the dark of a blink. */
      const blink = (scene) => {
        vista.slow = ctx.calm;
        if (!vista.live) return;
        wink.classList.add('on');
        const now = step;
        ctx.clock.after(ctx.calm ? 0 : 0.17, () => { if (step !== now) return; scene(); ctx.clock.after(0.06, () => wink.classList.remove('on')); });
      };
      const start = () => {
        const was = step, go = hasSave ? line('继续', () => done(false), kept(saved)) : line('下山去', pick);
        layer.ok = hasSave ? () => done(false) : pick;
        show('start', go, h('div.lines.k-in', {}, go, hasSave && line('从头开始', pick), line('读入进度', paste)), h('p.law.k-lit', { text: LAW }));
        if (was === 'pick') blink(() => vista.valley(saved));
      };
      // A page that cannot keep anything between visits: the way back is the code of the settings.
      const paste = () => {
        ctx.sfx('ui-ok');
        const area = h('textarea.b', { placeholder: '把抄下的进度码贴在这里', 'aria-label': '进度码', spellcheck: 'false' }), wrong = h('p.wrong', { role: 'alert' });
        const read = layer.ok = () => {
          let state = null;
          try { state = store?.importCode?.(area.value.trim()) ?? null; } catch { state = null; }
          if (!state) { ctx.sfx('bump'); wrong.textContent = area.value.trim() ? '这段码读不出来，看看是不是少抄了一截' : '还没有贴进来'; return; }
          store.save(state);
          ctx.toast('读进来了，接着走', { kind: 'good' });
          if (ctx.game.restart) ctx.game.restart(); else { hasSave = true; saved = state; start(); }
        };
        show('paste', area, h('div.paper', {}, h('h2.k-lit', { text: '读入进度' }), rule({ width: 180 }), h('p', { text: '上次在设置里抄下的那一长串。' }),
          h('div.paste', {}, area, wrong, h('div.two', {}, strip({ label: '用这段进度', main: true, onclick: read }), strip({ label: '回去', onclick: start })))));
      };
      const pick = () => {
        ctx.sfx('ui-ok');
        const go = strip({ label: `${HEROES[0].name}，下山`, main: true, cls: 'go1', onclick: () => done(true) }), text = go.querySelector('.grow');
        const choose = (id, quiet = false) => {
          if (chosen === id && !quiet) return;
          chosen = id;
          cards.forEach((c, i) => c.setAttribute('aria-pressed', String(HEROES[i].id === id)));
          text.textContent = `${HEROES.find((o) => o.id === id).name}，下山`;
          vista.choose(id);
        };
        const cards = HEROES.map((o) => h('button.b.hero', { type: 'button', 'aria-pressed': String(o.id === chosen), onfocus: () => choose(o.id), onclick: () => { if (chosen === o.id && ctx.root.dataset.keys === '1') done(true); else choose(o.id); } },
          !vista.live && pic(o.id, 150), h('span.nm.k-lit', { text: o.name }), h('small.k-lit', { text: o.text })));
        layer.ok = () => done(true);
        show('pick', cards[HEROES.findIndex((o) => o.id === chosen)], h('div.ask.k-in', {}, h('h2.k-lit', { text: '今天谁下山？' }), rule({ width: 190 }), hasSave && h('p.warn.k-lit', { text: '重新走一遍，原来的进度会被盖掉' })), cards, go, hints(['←→', '换一个'], ['E', '就这么定'], ['Esc', '回去', start]));
        seat(cards);
        blink(() => { vista.gate(HEROES.map((o) => o.id)); vista.choose(chosen); });
        stop = ctx.clock.run(Infinity, () => seat(cards));
      };
      /** The buttons stand where the two stand. */
      const seat = (cards) => cards.forEach((c, i) => {
        const w = ctx.width, tall = ctx.height, u = tall > w ? w / 390 : Math.min(tall / 420, 1.5), s = vista.spot(i, w, tall) ?? { x: tall > w ? w * (i ? 0.73 : 0.27) : w * (i ? 0.8 : 0.58), top: tall * 0.36, feet: tall * 0.64, half: 70 * u };
        const half = Math.min(Math.max(s.half * 1.12, 76 * u), 200, tall > w ? Math.min(s.x, w - s.x) - 14 : 200), top = s.top - 6, foot2 = s.feet + (tall > w || tall > 480 ? 96 : 66) * u;
        const key = `${Math.round(s.x - half)},${Math.round(top)},${Math.round(half * 2)},${Math.round(foot2 - top)}`;
        if (c.dataset.at === key) return;
        c.dataset.at = key;
        const [x, y, cw, ch] = key.split(',');
        c.style.cssText = `left:${x}px;top:${y}px;width:${cw}px;height:${ch}px`;
      });
      vista.slow = ctx.calm;
      vista.valley(saved);
      start();
      if (store) store.onArrive = () => ctx.game.restart?.(); // an earlier visit is remembered after all: 继续
      ctx.root.append(el);
      ctx.layers.push(layer);
    });
  }
}

/** What waits behind 继续: who travels along, how strong, how long it has been. */
function kept(state) {
  const lead = state?.party?.[0], minutes = Math.round((state?.time ?? 0) / 60);
  if (!lead) return state ? `${state.hero === 'dong' ? '阿冬' : '阿芒'}，刚出山门` : '';
  return [`${yaoName(lead)} ${lead.level} 级`, state.seals?.length > 0 && `${state.seals.length} 枚印`, minutes > 0 && `走了 ${minutes} 分钟`].filter(Boolean).join('，');
}
