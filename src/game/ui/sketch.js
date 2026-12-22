// The other screens as the design sees them: still pictures made of the real parts (kit.js), exact in place and size, without
// any behaviour (development only; docs/daoshi/ui.md says what each is made of). In demo.html: ?screen=x-battle and so on;
// over the running game, with the living figure: (await import('/src/game/ui/sketch.js')).sketch('party', game).
import { talisman, allSpecies, element, move, species } from './data.js';
import { h } from './dom.js';
import { Frame } from './frame.js';
import { glyph, logo } from './icons.js';
import { beads, disc, health, hints, ico, key, pic, round, rule, seal, slip, tabs } from './kit.js';
import { compile } from './style.js';

export const SKETCH_CSS = `
.x { position: absolute; inset: 0; z-index: 8; pointer-events: auto; }
.x .lv { font: 700 15t/1.3 var(--ui-title); color: var(--mist); white-space: nowrap; } .x .lv b { font-size: 1.25em; color: var(--ivory); }
.x .row { display: flex; align-items: center; gap: 8u; }

/* ---------------------------------------------------------------- choosing in a fight */
.xb { pointer-events: none; }
.xb .foe { position: absolute; left: 0; top: calc(var(--st) + 10u); width: 246u; padding-left: calc(var(--sl) + 14u); } .xb .foe .k-name { font-size: 19t; line-height: 1.3; } .xb .foe .k-hp { margin-top: 5u; }
.xb .wish { position: absolute; left: 0; top: calc(var(--st) + 72u); display: flex; align-items: center; gap: 8u; padding: 5u 48u 6u calc(var(--sl) + 14u); font-size: 15t; }
.xb .quick { position: absolute; right: calc(var(--sr) + 12u); top: calc(var(--st) + 10u); }
.xb .me { position: absolute; left: 0; bottom: calc(var(--sb) + 256u); width: 262u; display: flex; align-items: center; gap: 10u; padding: 6u 24u 7u calc(var(--sl) + 10u); } .xb .me .k-name { font-size: 17t; line-height: 1.3; } .xb .me .k-hp { margin-top: 3u; } .xb .me .n { font: 700 14t/1.3 var(--ui-title); }
.xb .have { position: absolute; right: calc(var(--sr) + 14u); bottom: calc(var(--sb) + 268u); display: flex; padding: 7u 11u; border-radius: 15u; background: var(--pane); }
.xb .bars { position: absolute; right: 0; bottom: calc(var(--sb) + 14u); width: 244u; display: grid; gap: 7u; pointer-events: auto; }
.mv { --cut: 18u; position: relative; display: flex; align-items: center; gap: 10u; height: 54u; padding: 0 calc(var(--sr) + 14u) 1u calc(var(--cut) + 6u); color: var(--ivory); background: linear-gradient(100deg, rgba(20,21,26,.3), transparent 42%), var(--el); clip-path: polygon(var(--cut) 0, 100% 0, 100% 100%, 0 100%); transition: transform .14s var(--pop); }
.mv::after { content: ''; position: absolute; inset: 0; background: linear-gradient(to bottom right, transparent calc(50% - 1px), rgba(251,244,226,.6) 50%, transparent calc(50% + 1px)) left / var(--cut) 100% no-repeat, linear-gradient(rgba(251,244,226,.4), rgba(251,244,226,.4)) top / 100% 1px no-repeat; }
.mv.here { transform: translateX(-7u); } .mv .glyph { width: 27u; height: 27u; } .mv .nm { font: 700 20t/1.2 var(--ui-title); white-space: nowrap; } .mv .dm { margin-left: auto; text-align: right; font: 700 16t/1.15 var(--ui-title); white-space: nowrap; } .mv .dm small { display: block; font-size: 13t; }
.mv .up::after { content: ''; display: inline-block; width: 9u; height: 8u; margin-left: 4u; background: var(--gold); clip-path: polygon(50% 0, 100% 100%, 0 100%); }
.mv .cost { display: flex; gap: 3u; margin-top: 3u; } .mv .cost i { width: 8u; height: 8u; border-radius: 50%; background: #9ff0d8; box-shadow: 0 0 0 1px rgba(18,60,52,.9); }
.xb .left { position: absolute; left: calc(var(--sl) + 12u); bottom: calc(var(--sb) + 14u); width: 108u; height: 237u; display: flex; flex-direction: column; align-items: center; justify-content: space-between; pointer-events: auto; }
.xb .paper { display: flex; justify-content: space-between; width: 100%; } .xb .paper .b { display: grid; justify-items: center; width: 34u; position: relative; } .xb .paper .b::before { content: ''; position: absolute; inset: -4u -2u; } .xb .paper small { font: 700 13t/1.5 var(--ui-title); white-space: nowrap; }
.xb .catch { position: relative; width: 104u; height: 100u; display: grid; place-items: center; } .xb .catch .k-seal { position: absolute; inset: 0; display: grid; place-items: center; } .xb .catch .k-seal .seal { filter: drop-shadow(0 1px 4u rgba(20,21,26,.5)); } .xb .catch b { position: relative; margin-top: 77u; padding: 1u 9u 2u; border-radius: 9u; font: 700 15t/1.3 var(--ui-title); background: rgba(27,28,32,.9); white-space: nowrap; }
.xb .two { display: flex; gap: 14u; }
@media (orientation: landscape) and (max-height: 480px) { .xb .me { bottom: calc(var(--sb) + 12u); width: 246u; } .xb .have { right: auto; left: calc(var(--sl) + 12u); bottom: calc(var(--sb) + 72u); } .xb .bars { width: 248u; bottom: calc(var(--sb) + 12u); gap: 6u; } .mv { height: 45u; } .mv .nm { font-size: 18t; }
  .xb .left { left: calc(var(--sl) + 262u); width: auto; height: 96u; flex-direction: row; align-items: flex-end; gap: 14u; } .xb .paper { gap: 9u; } .xb .catch { width: 88u; height: 96u; } .xb .catch .k-seal { --s: calc(var(--u) * 70) !important; } .xb .catch b { margin-top: 74u; } .xb .two { gap: 9u; } }
@media (min-width: 1000px) and (min-height: 600px) { .xb .foe { top: 22u; width: 330u; padding-left: 26u; } .xb .foe .k-name { font-size: 23t; } .xb .wish { top: 94u; padding-left: 26u; font-size: 16t; } .xb .me { bottom: 26u; width: 330u; padding-left: 22u; } .xb .me .k-name { font-size: 20t; } .xb .have { right: auto; left: 22u; bottom: 98u; }
  .xb .bars { width: 344u; bottom: 26u; gap: 8u; } .mv { height: 58u; --cut: 20u; } .mv .nm { font-size: 23t; } .mv .dm { font-size: 18t; } .xb .left { left: auto; right: 372u; bottom: 26u; width: 132u; height: 256u; } }

/* ---------------------------------------------------------------- menus: party and handbook */
.xm .big { position: absolute; left: calc(var(--sl) + 20u); right: calc(var(--sr) + 20u); bottom: calc(var(--sb) + 338u); } .xm .big h2 { display: flex; align-items: center; gap: 10u; font: 700 36t/1.2 var(--ui-title); } .xm .big .lv { font-size: 18t; margin-left: 2u; } .xm .big .k-rule { margin: 1u 0 6u; } .xm .big p { font-size: 15t; } .xm .stat { display: flex; align-items: center; gap: 10u; margin-bottom: 5u; font: 700 16t/1.3 var(--ui-title); } .xm .stat .k-hp { width: 150u; }
.xm .cells { position: absolute; left: calc(var(--sl) + 16u); right: calc(var(--sr) + 16u); bottom: calc(var(--sb) + 70u); display: grid; grid-template-columns: repeat(3, 1fr); gap: 9u; }
.cell { position: relative; display: grid; justify-items: center; align-content: center; gap: 1u; height: 120u; padding: 4u 8u 7u; background: var(--pane); border-radius: 4u; box-shadow: inset 0 0 0 1px var(--line); transition: transform .14s var(--pop); } .cell.here { background: rgba(58,54,46,.86); }
.cell .nm { font: 700 15t/1.35 var(--ui-title); } .cell .k-hp { width: 100%; height: 4u; } .cell .k-el { position: absolute; left: 6u; top: 6u; } .cell .no { position: absolute; left: 8u; top: 4u; font: 700 13t/1.4 var(--ui-title); color: var(--mist); } .cell .k-seal { position: absolute; right: 5u; top: 5u; } .cell.none { background: rgba(27,28,32,.4); }
.cell .pt.shadow { opacity: 1; filter: brightness(0) opacity(.5); }
.xk .cells { grid-template-columns: repeat(4, 1fr); bottom: calc(var(--sb) + 70u); gap: 7u; } .xk .cell { height: 92u; padding: 8u 2u 2u; } .xk .cell .nm { font-size: 13t; } .xk .big { bottom: calc(var(--sb) + 386u); }
.xm .roll { display: none; }
@media (orientation: landscape) and (max-height: 480px) { .xm .big { left: 56%; bottom: auto; top: calc(var(--st) + 230u); } .xm .big h2 { font-size: 26t; } .xm .big p { font-size: 14t; } .xm .cells { right: 48%; bottom: 20u; gap: 7u; } .cell { height: 128u; } .xk .cells { grid-template-columns: repeat(5, 1fr); } .xk .cell { height: 84u; } .xk .big { bottom: auto; } }
@media (min-width: 1000px) and (min-height: 600px) { .xm .cells { left: 60u; right: auto; width: 480u; bottom: auto; top: 130u; gap: 12u; } .cell { height: 156u; } .xm .big { left: 640u; right: 60u; bottom: 78u; } .xm .big h2 { font-size: 48t; } .xm .big p { font-size: 17t; }
  .xk .cells { width: 540u; top: 116u; gap: 11u; } .xk .cell { height: 128u; } .xk .cell .nm { font-size: 15t; } .xk .big { bottom: 78u; } }

/* ---------------------------------------------------------------- the pact is made: a band across the picture */
.xp { background: linear-gradient(rgba(20,21,26,.1), rgba(20,21,26,.34)); } .xp .k-band { top: 37%; height: 172u; }
.xp .who { position: absolute; left: calc(var(--sl) - 14u); bottom: 0; } .xp .who .pt { animation: k-left .24s .06s var(--out) backwards; filter: drop-shadow(0 0 1.5px #fbf4e2) drop-shadow(0 0 14u rgba(20,21,26,.7)); }
.xp .txt { position: absolute; left: calc(var(--sl) + 178u); right: 0; top: 24u; } .xp .txt > small { display: block; font: 700 17t/1.4 var(--ui-title); color: var(--gold); } .xp .txt h2 { font: 700 46t/1.2 var(--ui-title); white-space: nowrap; } .xp .txt p { display: flex; align-items: center; gap: 7u; font-size: 16t; }
.xp .stamp { position: absolute; right: calc(var(--sr) + 14u); top: -44u; } .xp .gains { position: absolute; left: 0; top: calc(37% + 190u); display: grid; gap: 6u; } .xp .gain { display: flex; align-items: center; gap: 10u; width: 268u; padding: 5u 44u 6u calc(var(--sl) + 14u); font: 700 16t/1.3 var(--ui-title); } .xp .gain .k-hp { width: 96u; } .xp .gain em { font-style: normal; color: var(--gold); margin-left: auto; }
.xp .on { position: absolute; left: 50%; bottom: calc(var(--sb) + 34u); margin-left: -14u; color: var(--gold); display: flex; gap: 6u; align-items: center; animation: k-bob .9s ease-in-out infinite; }
@media (orientation: landscape) and (max-height: 480px) { .xp .k-band { top: 24%; height: 150u; } .xp .who { left: 12%; } .xp .txt { left: calc(12% + 206u); top: 14u; } .xp .stamp { right: 14%; } .xp .gains { top: calc(24% + 160u); left: 0; } .xp .on { bottom: 12u; } }
@media (min-width: 1000px) and (min-height: 600px) { .xp .k-band { top: 34%; height: 210u; } .xp .who { left: 15%; } .xp .txt { left: calc(15% + 300u); top: 30u; } .xp .txt h2 { font-size: 62t; } .xp .stamp { right: 17%; } .xp .gains { top: calc(34% + 232u); } .xp .gain { width: 330u; padding-left: 26u; } }

/* ---------------------------------------------------------------- title */
.xt { background: linear-gradient(rgba(20,21,26,.16), transparent 34%, transparent 54%, rgba(20,21,26,.62)); } .xt .logo { position: absolute; left: 50%; top: calc(var(--st) + 62u); width: 250u; margin-left: -125u; filter: drop-shadow(0 3u 12u rgba(20,21,26,.35)); }
.xt .lines { position: absolute; left: 50%; bottom: calc(var(--sb) + 74u); width: 236u; margin-left: -118u; display: grid; gap: 4u; } .xt .lines .b { min-height: 50u; padding: 6u 14u 7u; text-align: center; font: 700 23t/1.4 var(--ui-title); transition: transform .14s var(--pop); } .xt .lines .b small { display: block; font: 500 14t/1.4 var(--ui-text); color: #f0e6cc; } .xt .lines .b.here { transform: scale(1.03); }
.xt .law { position: absolute; left: 20u; right: 20u; bottom: calc(var(--sb) + 18u); text-align: center; font-size: 13t; line-height: 1.5; text-wrap: balance; } .xt .broad { display: none; }
@media (min-width: 760px) { .xt { background: linear-gradient(90deg, rgba(20,21,26,.6), rgba(20,21,26,.28) 34%, transparent 58%); } .xt .high { display: none; } .xt .broad { display: block; } .xt .logo { left: calc(var(--sl) + 7vw); margin: 0; width: min(44vw, 520u); top: 13%; } .xt .lines { left: calc(var(--sl) + 7vw - 14u); margin: 0; bottom: 14%; } .xt .lines .b { text-align: left; } .xt .law { left: calc(var(--sl) + 7vw); text-align: left; bottom: 12u; } }
@media (min-width: 1000px) and (min-height: 600px) { .xt .lines { width: 290u; } .xt .lines .b { font-size: 27t; } }
`;

const TABS = [['party', '队伍', 'party'], ['book', '照一照', 'mirror'], ['talismans', '符', 'paper'], ['settings', '设置', 'gear']];
const hp = (k, o) => { const bar = health(o); bar.set(k); return bar.el; };
const level = (n) => h('span.lv', {}, h('b', { text: n }), ' 级');
const moveBar = (id, damage, note, tone = '') => { const m = move(id); return h('button.b.mv', { type: 'button', style: `--el:${element(m.element).bg}` }, h('span', { html: glyph(m.element ?? 'none') }), h('span', {}, h('span.nm', { text: m.name }), m.qi > 0 && h('span.cost', {}, Array.from({ length: m.qi }, () => h('i')))), h('span.dm', {}, damage, note && h(`small${tone && `.${tone}`}`, { text: note }))); };

const FIGURE = { // where the living figure stands: shares of the screen
  phone: { x: 0.1, y: 0.11, w: 0.8, h: 0.37 }, land: { x: 0.58, y: 0.14, w: 0.36, h: 0.5 }, desktop: { x: 0.5, y: 0.08, w: 0.48, h: 0.64 },
};
const place = (w, hgt) => { const r = FIGURE[w < hgt ? 'phone' : hgt < 480 ? 'land' : 'desktop']; return { x: r.x * w, y: r.y * hgt, w: r.w * w, h: r.h * hgt }; };

const PARTY = [['zaobeng2', 11, 0.92], ['weishan', 10, 0.45], ['jieke', 10, 1], ['dingdang', 9, 0.18], ['dengdengta', 9, 1]];
const screens = {
  battle() {
    const qi = beads(6, 14);
    qi.set(4, 1);
    const first = moveBar('huoxing', '16–19', '克它', 'up');
    return { focus: first, el: h('div.x.xb', {},
      h('div.foe.k-plate', {}, h('div.row', {}, disc('jin', 24), h('span.k-name.grow', { text: '叮当雀' }), level(7)), hp(0.62, { lag: true })),
      h('div.wish.k-smear.k-lit', {}, ico('eye'), '它想：当头一响', h('b.k-ember.k-num', { text: '约 14' })),
      round({ sign: 'fast', label: '快一点', cls: 'quick' }),
      h('div.me.k-plate', {}, pic('zaobeng', 44), h('div.grow', {}, h('div.row', {}, h('span.k-name.grow', { text: '灶蹦' }), h('span.n', { text: '31/52' })), hp(0.6))),
      h('div.have', {}, qi.el),
      h('div.left', {}, h('div.paper', {}, ['hu', 'lei', 'ding'].map((id) => h('button.b.k-lit', { type: 'button' }, slip(id, 31), h('small', { text: talisman(id).name.replace('符', '') })))),
        h('button.b.catch', { type: 'button', 'aria-label': '立约' }, seal('pact', { size: 82 }), h('b', { text: '立约 38%' })), h('div.two', {}, round({ sign: 'swap', label: '换', size: 46 }), round({ sign: 'leave', label: '离开', size: 46 }))),
      h('div.bars', {}, first, moveBar('shouzhi', '27–31', '克它', 'up'), moveBar('tianchai', '旺', '自己'), moveBar('guogai', '8–9', ''))) };
  },
  party() {
    const t = tabs(TABS, () => {}), cells = PARTY.map(([id, n, k]) => h('button.b.cell', { type: 'button' }, disc(species(id).element, 20), pic(id, 64, { mood: k < 0.3 ? 'hurt' : 'calm' }), h('span.nm', { text: species(id).name }), hp(k)));
    t.set('party');
    cells.push(h('button.b.cell.none', { type: 'button', 'aria-disabled': 'true' }));
    const s = species('zaobeng2');
    return { focus: cells[0], figure: { species: 'zaobeng2', level: 11, mood: 'happy' }, el: h('div.x.xm.k-over', {}, t.el,
      h('div.big.k-lit', {}, h('h2', {}, disc(s.element, 30), s.name, level(11)), rule({ width: 210 }), h('div.stat', {}, hp(0.92), '58/63'), h('p', { text: `${s.habit.name}：${s.habit.text}` })),
      h('div.cells.k-in', {}, cells), hints(['E', '看招式', () => {}], ['X', '换到最前', () => {}], ['Esc', '回去', () => {}])) };
  },
  book() {
    const t = tabs(TABS, () => {}), caught = new Set(['zaobeng', 'weishan', 'jieke', 'dingdang', 'zaobeng2']), seen = new Set([...caught, 'juedun', 'dudeng', 'wulian']);
    t.set('book');
    const cells = allSpecies().map((id, i) => h(`button.b.cell${seen.has(id) ? '' : '.none'}`, { type: 'button' }, h('span.no', { text: String(i + 1).padStart(2, '0') }), pic(id, 58, { state: seen.has(id) ? '' : 'shadow' }), h('span.nm', { text: seen.has(id) ? species(id).name : '？？？' }), caught.has(id) && seal('pact', { size: 17 })));
    const s = species('jieke');
    return { focus: cells[3], figure: { species: 'jieke', level: 9 }, el: h('div.x.xm.xk.k-over', {}, t.el,
      h('div.big.k-lit', {}, h('h2', {}, disc(s.element, 30), s.name), rule({ width: 180 }), h('p', { text: '溪滩草甸、上溪、下溪' })), h('div.cells.k-in', {}, cells), hints(['E', '细看', () => {}], ['Esc', '回去', () => {}])) };
  },
  pact() {
    const gain = (id, n, k) => h('div.gain.k-smear.k-lit', {}, pic(id, 38), level(n), hp(k, { kind: 'xp' }), h('em', { text: '+24' })), s = species('weishan');
    return { el: h('div.x.xp', {}, h('div.k-band', {}, h('div.who', {}, pic('weishan', 200, { mood: 'happy' })), h('div.txt', {}, h('small', { text: '立约成了' }), h('h2', { text: s.name }), rule({ width: 190 }), h('p', {}, disc(s.element, 22), '5 级，往后一起走')), h('div.stamp', {}, seal('pact', { size: 92, stamped: true }))),
      h('div.gains.k-in', {}, gain('zaobeng', 8, 0.7), gain('jieke', 7, 0.35)), h('span.on', {}, ico('next'), key('E'))) };
  },
  title() {
    const line = (text, note) => h('button.b.k-lit', { type: 'button' }, text, note && h('small', { text: note })), first = line('继续', '掀盖蹦 11 级，走了 47 分钟');
    return { focus: first, el: h('div.x.xt', {}, h('div.high', { html: logo({ rim: true, stacked: true, tone: 'ivory' }) }), h('div.broad', { html: logo({ rim: true, tone: 'ivory' }) }), h('div.lines.k-in', {}, first, line('从头开始'), line('读入进度')), h('p.law.k-lit', { text: '抵制不良游戏，拒绝盗版游戏。适度游戏益脑，沉迷游戏伤身。' })) };
  },
};
export const sketches = Object.keys(screens);

let open = null;
/** Shows one of them in place of the one before; returns { update(dt), close() }. game: with a figure behind the menus. */
export function sketch(name, game = null) {
  open?.close();
  const root = document.querySelector('.dsu');
  if (!document.getElementById('dsu-sketch')) { const e = document.createElement('style'); e.id = 'dsu-sketch'; e.textContent = compile(SKETCH_CSS); document.head.append(e); }
  const { el, focus, figure } = screens[name]();
  root.append(el);
  const frame = new Frame({ root });
  if (focus) frame.to(focus, { jump: true });
  if (figure && game?.figure) { game.figure.open({ backdrop: true }); game.figure.show(figure, place(root.clientWidth, root.clientHeight)); }
  const tick = () => { if (!open) return; frame.update(1 / 60); requestAnimationFrame(tick); };
  open = { update: (dt) => frame.update(dt), close() { open = null; el.remove(); frame.el.remove(); if (figure) game?.figure?.close(); } };
  requestAnimationFrame(tick);
  return open;
}
