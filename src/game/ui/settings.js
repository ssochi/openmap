// The settings page of the bag (menu.js): one line for each thing, all its choices in sight, the chosen one lit. Left and right
// change it, a tap on a choice takes it, a tap on the name goes on to the next. Below: what keeps the progress.
import { HEROES } from '../data/lines.js';
import { yaoName } from './data.js';
import { clamp, h } from './dom.js';
import { ico, key, rule, seal, strip } from './kit.js';

export const SETTINGS_CSS = `
.mn-rows { display: grid; gap: 5u; } .mn-row { position: relative; display: flex; align-items: center; width: 100%; min-height: 46u; padding: 0 5u 0 14u; border-radius: 4u; background: var(--pane); box-shadow: inset 0 0 0 1px var(--line); font: 700 16t/1.3 var(--ui-title); cursor: pointer; }
.mn-row.here { background: rgba(64,58,47,.88); } .mn-row > .nm { flex: 1 1 auto; white-space: nowrap; }
.mn-ways { display: flex; } .mn-ways span { position: relative; display: grid; place-items: center; min-width: 47u; height: 46u; padding: 0 7u; color: var(--mist); font-size: 15t; white-space: nowrap; } .mn-ways .on { color: var(--gold); } .mn-ways .on::after { content: ''; position: absolute; left: 8u; right: 8u; bottom: 8u; height: 2u; background: var(--gold); }
.mn-track { position: relative; flex: 0 1 188u; height: 46u; margin-right: 6u; cursor: pointer; touch-action: pan-y; } .mn-track::before, .mn-track i { content: ''; position: absolute; left: 11u; right: 11u; top: 50%; height: 2u; margin-top: -1u; background: rgba(251,244,226,.36); }
.mn-track i { background: var(--gold); transform-origin: 0 50%; } .mn-track b { position: absolute; left: 11u; right: 11u; top: 50%; height: 0; } .mn-track b::after { content: ''; position: absolute; left: -9u; top: -9u; width: 18u; height: 18u; border-radius: 50%; background: radial-gradient(circle at 34% 30%, #d9fff2 0 12%, #6fd8bf 34%, #2e9480 78%); box-shadow: 0 0 0 1.5px rgba(18,60,52,.95); }
.mn-row .mn-pc { width: 34u; text-align: right; padding-right: 9u; font-size: 15t; }
.mn.mn .mn-settings .mn-says { margin: 9u 4u 8u; min-height: 1.5em; font-size: 14t; } .mn-settings .mn-acts { margin: 0; } .mn-settings .mn-acts .k-strip { padding: 5u 6u 6u; gap: 6u; font-size: 15t; } .mn-settings .mn-low { margin-top: 12u; }
.mn-settings .mn-who h2 { font-size: 30t; } .mn-settings .mn-stage { margin: -4u 0 -84u 46%; } .mn-seals { display: inline-flex; gap: 5u; }
.mn-keys { display: none; } .dsu[data-touch="0"] .mn-keys { display: grid; grid-template-columns: repeat(3, auto); justify-content: start; gap: 6u 40u; margin-top: 16u; padding-top: 13u; border-top: 1px solid var(--line-lit); font-size: 15t; } .mn-keys b { grid-column: 1 / 3; font: 700 15t/1.4 var(--ui-title); color: var(--gold); } .mn-keys b + b { grid-column: 3; } .mn-keys span { display: flex; align-items: center; gap: 7u; white-space: nowrap; }
/* the progress as a code, and the question before everything is forgotten: a band across the picture */
.mn-code { position: absolute; left: calc(var(--sl) * -1 - 16u); right: calc(var(--sr) * -1 - 16u); bottom: 24u; padding: 20u calc(var(--sr) + 24u) 24u calc(var(--sl) + 24u); } .mn-code > div { width: 100%; max-width: 560u; margin: 0 auto; } .mn-code h2 { font: 700 34t/1.2 var(--ui-title); } .mn-code p { margin: 4u 0 12u; font-size: 16t; line-height: 1.55; text-wrap: pretty; } .mn-code .mn-acts { margin-top: 14u; }
.mn-code textarea { display: block; width: 100%; height: 118u; margin: 0; padding: 11u 13u; resize: none; border: 0; border-radius: 4u; outline: none; box-shadow: inset 0 0 0 1px var(--line-lit); background: rgba(20,21,26,.6); color: var(--ivory); font: 500 14t/1.45 ui-monospace,Menlo,monospace; word-break: break-all; pointer-events: auto; touch-action: auto; user-select: text; -webkit-user-select: text; } .mn-code textarea:focus { box-shadow: inset 0 0 0 1.5px var(--gold); } .mn-code textarea::placeholder { color: var(--mist); font-family: var(--ui-text); }
@media (orientation: portrait) and (max-width: 759px) { .mn-asks .mn-stage { margin: 0 0 14u; } .mn-asks .mn-code { position: relative; left: auto; right: auto; bottom: auto; flex: none; margin: 0 calc(var(--sr) * -1 - 16u) 14u calc(var(--sl) * -1 - 16u); } }
@media (orientation: portrait) and (max-height: 700px) { .mn-row, .mn-ways span, .mn-track { height: 44u; min-height: 44u; } .mn-rows { gap: 3u; } }
@media (orientation: landscape) and (max-height: 480px) { .mn-rows { grid-template-columns: 1fr 1fr; gap: 5u 6u; } .mn-row { grid-column: 1 / -1; padding-left: 12u; } .mn-row.half { grid-column: auto; font-size: 15t; } .mn-row.half .mn-ways span { min-width: 44u; } .mn.mn .mn-settings .mn-says { align-self: center; margin: 0 4u 0 8u; line-height: 1.4; } .mn-settings .mn-acts { margin-top: 9u; } .mn-row, .mn-ways span, .mn-track { min-height: 44u; height: 44u; } .mn-settings .mn-who h2 { font-size: 24t; } .mn-settings .mn-stage { margin: 48u 0 -66u 34%; } .mn-settings .mn-low { align-self: stretch; max-height: none; margin: -6u -6u -50u; } .mn-code { left: -60u; right: -60u; bottom: auto; top: 58u; padding: 9u 90u 13u; } .mn-code h2 { font-size: 26t; } .mn-code textarea { height: 66u; } .mn-code p { margin: 2u 0 8u; font-size: 15t; } .mn-code .mn-acts { margin-top: 10u; } }
@media (min-width: 760px) and (min-height: 481px) { .mn-rows { gap: 7u; } .mn-row { min-height: 50u; padding-left: 20u; font-size: 18t; } .mn-ways span { min-width: 58u; height: 50u; font-size: 17t; } .mn-track { flex-basis: 260u; height: 50u; } .mn.mn .mn-settings .mn-says { font-size: 16t; margin: 13u 4u 12u; } .mn-settings .mn-acts .k-strip { font-size: 17t; } .mn-settings .mn-who h2 { font-size: 40t; } .mn-settings .mn-stage { margin: -18u 0 calc(var(--t) * -92 - 14u) 44%; } .mn-row .mn-pc { font-size: 17t; width: 42u; }
  .mn-code { left: -60u; right: -60u; bottom: auto; top: 100u; padding: 30u 80u 36u; } .mn-code textarea { height: 150u; } .mn-code h2 { font-size: 40t; } .mn-code p { font-size: 18t; } }
`;

const WALK = [['WASD', '走'], ['Shift', '跑'], ['空格', '跳'], ['E', '说话、打铃'], ['R', '上车下车'], ['T', '换一辆'], ['Esc', '背包、回去']];
const FIGHT = [['1–4', '出招'], ['Z X C', '贴符'], ['R', '换伙伴'], ['F', '立约'], ['Q', '快一点']];

/** Everything the page shows, for Menu.draw(). */
export function settings(menu, fresh) {
  const { ctx } = menu, { game } = ctx, { state } = menu, { engine } = game, says = h('p.mn-says.k-lit');
  menu.actor = { hero: state.hero === 'dong' ? 'dong' : 'mang', mood: 'calm' };
  menu.hints(['Esc', '回去', () => menu.back()]);
  if (menu.saving) return progress(menu);

  const rows = [], add = (row, note, step) => { row.addEventListener('focus', () => { says.textContent = note; }); menu.steps.set(row, step); rows.push(row); if (menu.at.settings === row.getAttribute('data-id')) menu.first = row; return row; };
  /** A line with its choices side by side. */
  const ways = (id, name, note, options, now, then) => {
    let at = Math.max(0, options.findIndex(([v]) => v === now), typeof now === 'number' ? options.findLastIndex(([v]) => v <= now) : 0);
    const all = options.map(([v, text], i) => h('span', { 'data-way': String(i), text })), show = () => { all.forEach((e, i) => e.classList.toggle('on', i === at)); row.setAttribute('aria-label', `${name}，${options[at][1]}`); };
    const set = (i) => { const n = (i + options.length) % options.length; if (n === at) return; at = n; ctx.sfx('ui-move'); show(); ctx.set(id, options[at][0]); then?.(options[at][0]); };
    const row = h('button.b.mn-row', { type: 'button', 'data-id': id, onclick: (e) => { menu.at.settings = id; const way = e.target?.closest?.('[data-way]')?.getAttribute('data-way'); set(way ? Number(way) : at + 1); } }, h('span.nm', { text: name }), h('span.mn-ways', {}, all));
    show();
    return add(row, note, (d) => set(clamp(at + d, 0, options.length - 1)));
  };
  /** A hairline with a bead of jade. */
  const slide = (id, name, note) => {
    let v = Math.round((ctx.setting(id) ?? 0.8) * 20) * 5;
    const fill = h('i'), bead = h('b'), num = h('span.mn-pc'), track = h('span.mn-track', {}, fill, bead);
    const row = h('button.b.mn-row', { type: 'button', role: 'slider', 'data-id': id, 'aria-label': name, 'aria-valuemin': '0', 'aria-valuemax': '100' }, h('span.nm', { text: name }), track, num);
    const set = (n, first = false) => { n = clamp(Math.round(n / 5) * 5, 0, 100); if (n === v && !first) return; v = n; fill.style.transform = `scaleX(${v / 100})`; bead.style.transform = `translateX(${v}%)`; num.textContent = String(v); row.setAttribute('aria-valuenow', String(v)); if (!first) { ctx.set(id, v / 100); ctx.sfx('ui-move'); } };
    const at = (e) => { const r = track.getBoundingClientRect(), edge = 11 * (r.height / 46); set(((e.clientX - r.left - edge) / Math.max(1, r.width - edge * 2)) * 100); };
    track.addEventListener('pointerdown', (e) => { track.setPointerCapture?.(e.pointerId); at(e); });
    track.addEventListener('pointermove', (e) => { if (track.hasPointerCapture?.(e.pointerId)) at(e); });
    set(v, true);
    return add(row, note, (d) => set(v + d * 5));
  };
  const flip = (id, name, note, or = true) => ways(id, name, note, [[true, '开'], [false, '关']], (ctx.setting(id) ?? or) === true);
  const quality = ctx.setting('quality') ?? 'auto', levels = game.mobile ? [['auto', '自动'], ['mobile', '省电'], ['medium', '精细']] : [['auto', '自动'], ['low', '低'], ['medium', '中'], ['high', '高'], ['ultra', '极高']];
  ways('quality', '画质', game.mobile ? '下次打开的时候换过来。' : '自动：跟着电脑的力气来。', levels, quality, (v) => {
    if (game.mobile || !engine) { ctx.toast('下次打开时换成新的画质'); return; }
    engine.auto = v === 'auto';
    engine.setQuality?.(v === 'auto' ? 'medium' : v);
  });
  const again = () => { ctx.resize(); menu.place(); };
  ways('text', '字号', '所有的字一起变大变小。', [[0.9, '小'], [1, '中'], [1.14, '大'], [1.28, '特大']], ctx.setting('text') ?? 1, again);
  slide('music', '音乐', '山里的曲子。');
  slide('sfx', '音效', '脚步、铃铛和招式。');
  flip('gesture', '描符手势', '关掉以后，符会自己画好。');
  flip('shake', '镜头晃动', '挨打的时候晃一下。');
  ways('calm', '少些动静', '东西一下到位，不飞也不弹。', [[true, '开'], [false, '关']], ctx.setting('calm') === true, again);
  for (const row of rows.slice(-3)) row.classList.add('half'); // two in a line where the screen is low
  menu.first ??= rows[0];

  const to = (mode) => () => { ctx.sfx('ui-ok'); menu.saving = mode; menu.at.settings = mode; menu.draw({ fresh: true }); };
  const lasting = game.store?.lasting !== false, keep = [['out', 'save', '带走', '把进度抄成一段码，换个地方接着走。'], ['in', 'book', '读入', '用以前抄下的进度码接着走。'], ['clear', 'back', '重来', '忘掉现在的进度，从头开始。']].map(([mode, sign, label, note]) => {
    const b = strip({ label, lead: ico(sign), onclick: to(mode), 'aria-label': `${label}进度` });
    b.addEventListener('focus', () => { says.textContent = note; });
    if (menu.at.settings === mode) menu.first = b;
    return b;
  });
  says.textContent = lasting ? '' : '这个页面关掉就忘。歇之前，带走一段进度码。';
  const minutes = Math.round((state.time ?? 0) / 60), lead = state.party[0], seals = state.seals ?? [];
  menu.who.append(h('h2', {}, HEROES[menu.actor.hero], seals.length > 0 && h('span.mn-seals', {}, seals.map(() => seal('hall', { size: 28 })))), rule({ width: 150 }),
    h('p', { text: [lead ? `和${yaoName(lead)}一起` : '一个人下山', minutes > 0 && `走了 ${minutes} 分钟`].filter(Boolean).join('，') }), h('div.mn-keys', {}, h('b', { text: '走路' }), h('b', { text: '过招' }), keyTable()));
  return [menu.stage, menu.who, h('div.mn-low.mn-roll.k-scroll', {}, h(`div.mn-rows${fresh ? '.k-in' : ''}`, {}, rows, says), h('div.mn-acts', {}, keep))];
}

/** Two columns for walking, one for matches. */
function keyTable() {
  const cell = (it) => (it ? h('span', {}, key(it[0]), it[1]) : h('span')), out = [];
  for (let i = 0; i < 5; i++) out.push(cell(i < 4 && WALK[i]), cell(WALK[i + 4]), cell(FIGHT[i]));
  return out;
}

/** What `saving` asks for: 'out' the code to take along, 'in' a place to paste one, 'clear' the question. */
function progress(menu) {
  const { ctx, saving } = menu, { game } = ctx, { store } = game, restart = () => { if (game.restart) game.restart(); else location.reload(); };
  const band = (title, text, area, main, sign) => {
    const ask = saving === 'clear', go = strip({ label: main[0], lead: ico(sign), main: !ask, cls: ask ? 'k-ember' : '', onclick: main[1] }), no = strip({ label: '算了', main: ask, onclick: () => menu.back() });
    menu.first = ask ? no : go;
    if (ctx.width > ctx.height) menu.actor = null; // the band lies where the figure would stand
    return [menu.stage, h('div.mn-code.k-band', {}, h('div', {}, h('h2', { text: title }), rule({ width: 160 }), h('p', { text }), area, h('div.mn-acts', {}, no, go)))];
  };
  if (saving === 'out') {
    let code = '';
    try { code = store?.exportCode?.(menu.state) ?? ''; } catch { /* shown as empty */ }
    const area = h('textarea', { readonly: true, 'aria-label': '进度码' });
    area.value = code || '现在还没有可以带走的进度。';
    const copy = async () => {
      area.select();
      let ok = false;
      try { await navigator.clipboard.writeText(code); ok = true; } catch { try { ok = document.execCommand('copy'); } catch { /* by hand */ } }
      ctx.sfx(ok ? 'ui-ok' : 'bump');
      ctx.toast(ok ? '抄好了，找个地方存着' : '请长按文字，自己抄一下', { kind: ok ? 'good' : 'info' });
    };
    return band('带走进度', '这段码就是到今天为止的路。抄走它，下次在开头读进来。', area, ['抄下这段码', copy], 'save');
  }
  if (saving === 'in') {
    const area = h('textarea', { placeholder: '把以前抄下的进度码贴在这里', 'aria-label': '进度码' });
    const read = () => {
      let state = null;
      try { state = store?.importCode?.(area.value.trim()) ?? null; } catch { state = null; }
      if (!state) { ctx.sfx('bump'); ctx.toast('这段码读不出来，看看是不是少抄了一截', { kind: 'bad', seconds: 3 }); return; }
      store.save(state);
      menu.saving = null;
      restart();
    };
    return band('读入进度', '读进来以后，现在这条路就换成那条了。', area, ['用这段进度', read], 'book');
  }
  return band('从头开始', '会忘掉现在的伙伴、符和印，找不回来。', null, ['忘掉，重来', () => { store?.clear?.(); menu.saving = null; restart(); }], 'back');
}
