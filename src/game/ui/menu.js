// The menu (party, handbook, talismans, settings) and the picker of three for a match.
import { effect } from '../data/elements.js';
import { need } from '../team.js';
import { allSpecies, allTalismans, element, haunts, move, species, status, talisman, yaoName } from './data.js';
import { clamp, h } from './dom.js';
import { mateParts } from './battle.js';
import { badge, face, icon, slip } from './icons.js';

const TABS = [['party', '队伍', 'party'], ['book', '照一照', 'mirror'], ['talismans', '符', 'paper'], ['settings', '设置', 'gear']];
const SLOTS = 3; // talismans that go along
const PARTY_MAX = 6;
const KINDS = { hit: '不花炁', small: '小招', big: '大招', change: '变化' };

/** Puts a talisman into the loadout or takes it out; a fourth one pushes the oldest out. Returns the new list. */
export function toggleSlot(loadout, id, max = SLOTS) {
  if (loadout.includes(id)) return loadout.filter((x) => x !== id);
  return [...loadout, id].slice(-max);
}

/** Moves the member at `from` to `to`; returns the same array, changed in place (others hold on to it). */
export function reorder(party, from, to) {
  if (from === to || !party[from] || to < 0 || to >= party.length) return party;
  party.splice(to, 0, ...party.splice(from, 1));
  return party;
}

/** Who may be picked: the standing ones; everybody when nobody stands. */
export function pickable(party) {
  const up = party.map((y, i) => i).filter((i) => party[i].hp > 0);
  return up.length ? up : party.map((y, i) => i);
}

export class Menu {
  constructor(ctx) {
    this.ctx = ctx;
    this.at = {}; // what was looked at last, per tab
  }

  get isOpen() { return !!this.el; }

  /** Opens at a tab; resolves when the menu is closed. Takes the mode of the game along when nobody else has. */
  open(tab = this.tab ?? 'party') {
    if (!TABS.some(([id]) => id === tab)) tab = 'party';
    if (this.el) { this.show(tab); return this.closed; }
    const { ctx } = this, { game } = ctx;
    const mine = game.mode === 'field';
    this.view = h('div.view');
    this.tabs = TABS.map(([id, name, sign]) => h('button.b', { type: 'button', onclick: () => { ctx.sfx('ui-move'); this.show(id); } }, h('span', { html: icon(sign) }), name));
    this.el = h('div.shade.m', { onclick: (e) => { if (e.target === this.el) this.close(); } },
      h('div.menu.card', { role: 'dialog', 'aria-label': '菜单' }, h('div.tabs', {}, this.tabs, h('button.b', { type: 'button', 'aria-label': '关上', onclick: () => this.close() }, h('span', { html: icon('close') }), '关上')), this.view));
    ctx.root.append(this.el);
    // What was being said on top would lie on the menu: it waits until the menu is closed; new notes go below.
    ctx.root.classList.add('in-menu');
    for (const e of [...(ctx.notes?.children ?? [])]) e.classList.add('later');
    this.closed = new Promise((resolve) => {
      this.leave = () => { this.leave = null; if (mine && game.mode === 'menu') game.setMode?.('field'); resolve(); };
    });
    if (mine) game.setMode?.('menu');
    this.show(tab);
    const { view } = this;
    this.layer = ctx.layers.push({ el: this.el, get first() { return view.querySelector('.b'); }, back: () => this.close(), key: (code) => {
      const step = code === 'KeyQ' ? -1 : code === 'Tab' ? 1 : 0, n = /^Digit([1-4])$/.exec(code);
      if (!step && !n) return false;
      this.show(TABS[n ? n[1] - 1 : (TABS.findIndex(([id]) => id === this.tab) + step + TABS.length) % TABS.length][0]);
      ctx.layers.focus(this.layer.first);
      return true;
    } });
    return this.closed;
  }

  close() {
    if (!this.el) return;
    this.ctx.sfx('ui-back');
    this.ctx.layers.remove(this.layer);
    this.el.remove();
    this.el = null;
    this.ctx.root.classList.remove('in-menu');
    for (const e of [...(this.ctx.notes?.children ?? [])]) e.classList.remove('later');
    this.leave();
  }

  /** What is played with; missing parts (a page opened by itself) are empty. */
  get state() {
    const s = this.ctx.game.state ?? (this.blank ??= {});
    s.party ??= []; s.home ??= []; s.talismans ??= []; s.loadout ??= []; s.seen ??= {}; s.caught ??= {};
    return s;
  }

  show(tab, focus = null) {
    this.tab = tab;
    this.tabs.forEach((b, i) => b.classList.toggle('on', TABS[i][0] === tab));
    const top = this.view.querySelector?.('.scroll')?.scrollTop ?? 0;
    this.view.replaceChildren(...this[tab]());
    if (focus !== null) {
      const list = this.view.querySelector('.scroll');
      if (list) list.scrollTop = top;
      if (this.ctx.root.dataset.keys === '1') this.view.querySelector(`[data-id="${focus}"]`)?.focus();
    }
  }

  // ---------------------------------------------------------------- party

  party() {
    const { party, home } = this.state, all = [...party, ...home], i = clamp(this.at.party ?? 0, 0, Math.max(0, all.length - 1)), y = all[i];
    if (!y) return [h('p.dim', { text: '还没有伙伴同行。' })];
    const card = (m, k) => h(`button.b.mate${k === i ? '.on' : ''}${m.hp > 0 ? '' : '.out'}`, { type: 'button', 'data-id': k, onclick: () => { this.ctx.sfx('ui-move'); this.at.party = k; this.show('party', k); } }, ...mateParts(m));
    return [h('div.list.scroll', {}, party.map(card), home.length > 0 && h('p.sub', { text: '在半山观歇着的' }), home.map((m, k) => card(m, k + party.length))), this.member(y, i)];
  }

  member(y, i) {
    const { party, home } = this.state, s = species(y.id), away = i >= party.length, { ctx } = this;
    const go = (to, text) => { reorder(party, i, to); this.at.party = to; ctx.sfx('ui-ok'); if (text) ctx.toast(text, { kind: 'party', seconds: 1.6 }); this.changed('party', to); };
    const send = () => { home.push(...party.splice(i, 1)); this.at.party = 0; ctx.sfx('ui-ok'); this.changed('party', 0); };
    const fetch = () => {
      if (party.length >= PARTY_MAX) { ctx.sfx('bump'); ctx.toast('随行满六只了，先送一只回观里', { kind: 'bad' }); return; }
      party.push(...home.splice(i - party.length, 1)); this.at.party = party.length - 1; ctx.sfx('ui-ok'); this.changed('party', party.length - 1);
    };
    const xp = h('i'), next = need(y.level), hp = h('i');
    xp.style.transform = `scaleX(${clamp((y.xp ?? 0) / next)})`;
    hp.style.transform = `scaleX(${clamp(y.hp / y.maxHp)})`;
    const learn = s.moves.filter(([level]) => level > y.level).sort((a, b) => a[0] - b[0])[0];
    return h('div.info.scroll', {},
      h('div.head', {}, h('span', { html: face(y.id) }), h('div.grow', {}, h('h3', {}, h('span', { html: badge(s.element) }), h('span.cut', { text: yaoName(y) }), h('small.dim', { text: `${y.level} 级`, style: 'white-space:nowrap' })),
        h('div', { style: 'display:grid;gap:5px;margin-top:6px' }, h('div.bar', {}, hp), h('div.bar.xp', {}, xp), h('small.dim', { style: 'font-size:.8em', text: `气血 ${y.hp}/${y.maxHp}　再有 ${Math.max(1, next - Math.round(y.xp ?? 0))} 点升级` })))),
      h('div.row', { style: 'margin:0 0 10px' }, away ? h('button.b', { type: 'button', onclick: fetch }, '叫它同行') : [
        i > 0 && h('button.b.main', { type: 'button', onclick: () => go(0, `${yaoName(y)}走在最前面`) }, h('span', { html: icon('up') }), '领头'),
        i > 1 && h('button.b', { type: 'button', onclick: () => go(i - 1) }, '往前挪'), i < party.length - 1 && h('button.b', { type: 'button', onclick: () => go(i + 1) }, '往后挪'),
        party.length > 1 && (home.length > 0 || party.length === PARTY_MAX) && h('button.b', { type: 'button', onclick: send }, h('span', { html: icon('home') }), '回观里歇着')]),
      y.status && h('p', { text: `${status(y.status.kind).name}：${status(y.status.kind).text}` }),
      h('div.stats', {}, [['攻', s.atk], ['御', s.def], ['身法', s.agi]].map(([n, v]) => h('div', {}, n, h('b', { text: v ?? '' })))),
      h('p.knack', {}, h('b', { text: s.habit.name }), s.habit.text),
      y.moves.map((id) => skill(id)),
      learn && h('p.sub', { text: `${learn[0]} 级学会：${move(learn[1]).name}` }));
  }

  /** The party is another one now: the companion at the feet and the save follow. */
  changed(tab, focus) {
    const { game } = this.ctx;
    game.companion?.refresh?.();
    this.ctx.hud.party(this.state.party);
    game.emit?.('party', this.state.party);
    this.show(tab, focus);
  }

  // ---------------------------------------------------------------- handbook

  book() {
    const { seen, caught } = this.state, ids = allSpecies(), id = this.at.book ?? ids.find((k) => caught[k]) ?? ids[0], s = species(id);
    const tiles = ids.map((k) => { const known = seen[k] || caught[k]; return h(`button.b.tile${k === id ? '.on' : ''}${known ? '' : '.shadow'}`, { type: 'button', 'data-id': k, 'aria-label': known ? species(k).name : '还没见过', onclick: () => { this.ctx.sfx('ui-move'); this.at.book = k; this.show('book', k); } }, h('span', { html: face(k) }), known ? species(k).name : '？？？', caught[k] && h('span', { html: icon('pact') })); });
    const known = seen[id] || caught[id], where = haunts(id), count = (o) => ids.filter((k) => o[k]).length;
    const page = known
      ? [h('div.head', {}, h('span', { html: face(id) }), h('div.grow', {}, h('h3', {}, h('span', { html: badge(s.element) }), s.name), h('p.dim', { text: caught[id] ? '已立约' : '见过，还没立约' }), h('p.dim', { text: where ? `常在：${where}` : '野外遇不到它' }))),
        h('p.knack', {}, h('b', { text: s.habit.name }), s.habit.text),
        h('ul.three', {}, (caught[id] ? s.book : s.book.slice(0, 1)).map((t) => h('li', { text: t }))),
        caught[id] ? h('p.quote', { text: s.source }) : h('p.quote.dim', { text: '和它立了约，才看得到后面两句和古书上怎么写它。' })]
      : [h('div.head.shadow', {}, h('span', { html: face(id) }), h('div.grow', {}, h('h3', { text: '？？？' }), h('p.dim', { text: '还没见过' }))), h('p.quote.dim', { text: where ? `听说在${where}一带出没。` : '还没有人说起过它。' })];
    return [h('div.list.scroll', { style: 'display:block' }, h('p.sub', { style: 'margin:0 0 8px', text: `见过 ${count({ ...seen, ...caught })}　立约 ${count(caught)}　共 ${ids.length} 种` }), h('div.tiles', {}, tiles)), h('div.info.scroll', {}, page)];
  }

  // ---------------------------------------------------------------- talismans

  talismans() {
    const s = this.state, { ctx } = this, owned = s.talismans;
    return [h('div.pane.scroll', {}, h('h3', {}, h('span', { html: icon('paper') }), `带三张上阵`, h('span.chip', { text: `${s.loadout.length} / ${SLOTS}` })),
      allTalismans().map((id) => {
        const t = talisman(id), has = owned.includes(id), on = s.loadout.includes(id);
        return h(`button.b.talis${on ? '.on' : ''}`, { type: 'button', 'data-id': id, 'aria-pressed': String(on), 'aria-disabled': has ? null : 'true', onclick: () => {
          if (!has) { ctx.sfx('bump'); ctx.toast('这道符还没学会', { kind: 'bad', seconds: 1.4 }); return; }
          s.loadout = toggleSlot(s.loadout, id);
          ctx.sfx(on ? 'ui-back' : 'ui-ok');
          ctx.game.emit?.('loadout', s.loadout);
          this.show('talismans', id);
        } }, h('span', { html: slip(id) }), h('span.grow', {}, h('b', { text: has ? t.name : '还没学会的符' }), ' ', has && h('span.chip', { text: `${t.qi} 炁` }), t.limit && has ? h('span.dim', { text: `　一场 ${t.limit} 次`, style: 'font-size:.85em' }) : null, h('p', { text: has ? t.text : '路上总会有人教你。' })), h('span.tick', { html: on ? icon('check') : '' }));
      }), h('p.dim', { style: 'font-size:.85em', text: '这些符只花炁，不会用完。立约用的黄符另算，在便利店门口能买到。' }))];
  }

  // ---------------------------------------------------------------- settings

  settings() {
    const { ctx } = this, { game } = ctx, again = () => this.show('settings', 'none');
    const seg = (name, key, options, now, then) => h('div.set', {}, h('span', { text: name }), h('div.seg', { role: 'radiogroup' }, options.map(([v, text]) => h(`button.b${v === now ? '.on' : ''}`, { type: 'button', role: 'radio', 'aria-checked': String(v === now), 'data-id': `${key}-${v}`, onclick: () => { ctx.sfx('ui-move'); ctx.set(key, v); then?.(v); this.show('settings', `${key}-${v}`); } }, text))));
    const slide = (name, key) => {
      const v = Math.round((ctx.setting(key) ?? 0.8) * 100), input = h('input.b', { type: 'range', min: 0, max: 100, step: 5, value: v, 'aria-label': name, style: `--v:${v}%`, oninput: () => { input.style.setProperty('--v', `${input.value}%`); ctx.set(key, input.value / 100); } });
      return h('div.set', {}, h('span', { text: name }), input);
    };
    const toggle = (name, note, key) => { const on = ctx.setting(key) !== false; return h('button.b.set.sw', { type: 'button', role: 'switch', 'aria-checked': String(on), 'data-id': key, onclick: () => { ctx.sfx('ui-move'); ctx.set(key, !on); this.show('settings', key); } }, h('span', {}, name, h('small', { text: note })), h('span.sw1')); };
    const { engine } = game, quality = ctx.setting('quality') ?? 'auto';
    const levels = game.mobile ? [['auto', '自动'], ['mobile', '省电'], ['medium', '精细']] : [['auto', '自动'], ['low', '低'], ['medium', '中'], ['high', '高'], ['ultra', '极高']];
    const keys = [['WASD', '走动'], ['Shift', '跑'], ['空格', '跳'], ['E', '说话、确定'], ['R', '骑车、收车'], ['T', '换一辆车'], ['Esc', '菜单、返回'], ['1–4', '出招'], ['Z X C', '贴符'], ['R', '战斗中换伙伴'], ['F', '立约'], ['Tab', '战斗快慢']];
    return [h('div.pane.scroll', { style: 'gap:6px' },
      seg('画质', 'quality', levels, levels.some(([v]) => v === quality) ? quality : 'auto', (v) => {
        if (game.mobile || !engine) { ctx.toast('下次打开时换成新的画质'); return; }
        engine.auto = v === 'auto';
        engine.setQuality?.(v === 'auto' ? 'medium' : v);
      }),
      seg('字号', 'text', [[0.9, '小'], [1, '中'], [1.14, '大'], [1.28, '特大']], ctx.setting('text') ?? 1, () => ctx.resize()),
      slide('音乐', 'music'), slide('音效', 'sfx'),
      toggle('描符手势', '关掉以后，符会自己画好', 'gesture'), toggle('镜头晃动', '挨打的时候晃一下', 'shake'),
      !ctx.touch && h('div.keys', { style: 'margin:8px 0' }, keys.map(([k, t]) => h('span', {}, h('span.kbd', { text: k }), t))),
      h('h3', { style: 'margin-top:8px', text: '进度' }), this.saveBox(again))];
  }

  saveBox(again) {
    const { ctx } = this, { game } = ctx, { store } = game, mode = this.saving ?? null;
    const to = (m) => () => { ctx.sfx('ui-move'); this.saving = m; again(); if (m) this.view.querySelector('.code')?.scrollIntoView?.({ block: 'nearest' }); };
    const back = h('button.b', { type: 'button', onclick: to(null), text: '算了' });
    const restart = () => { if (game.restart) game.restart(); else location.reload(); };
    if (mode === 'out') {
      let code = '';
      try { code = store?.exportCode?.(this.state) ?? ''; } catch { /* shown as empty */ }
      const area = h('textarea', { readonly: true, 'aria-label': '进度码' });
      area.value = code || '现在还没有可以带走的进度。';
      const copy = async () => {
        area.select();
        let ok = false;
        try { await navigator.clipboard.writeText(code); ok = true; } catch { try { ok = document.execCommand('copy'); } catch { /* by hand */ } }
        ctx.toast(ok ? '抄好了，找个地方存着' : '请长按文字，自己抄一下', { kind: ok ? 'good' : 'info' });
      };
      return h('div.code', {}, area, h('div.row', {}, h('button.b.main', { type: 'button', onclick: copy, text: '抄下这段码' }), back));
    }
    if (mode === 'in') {
      const area = h('textarea', { placeholder: '把以前抄下的进度码贴在这里', 'aria-label': '进度码' });
      const read = () => {
        let state = null;
        try { state = store?.importCode?.(area.value.trim()) ?? null; } catch { state = null; }
        if (!state) { ctx.sfx('bump'); ctx.toast('这段码读不出来，看看是不是少抄了一截', { kind: 'bad', seconds: 3 }); return; }
        store.save(state);
        this.saving = null;
        restart();
      };
      return h('div.code', {}, area, h('div.row', {}, h('button.b.main', { type: 'button', onclick: read, text: '用这段进度' }), back));
    }
    if (mode === 'clear') {
      return h('div.code', {}, h('p', { text: '从头开始会忘掉现在的伙伴、符和印，找不回来。' }), h('div.row', {}, h('button.b.bad', { type: 'button', onclick: () => { store?.clear?.(); this.saving = null; restart(); }, text: '忘掉，从头开始' }), back));
    }
    return h('div', {}, store?.lasting === false && h('p.dim', { style: 'font-size:.88em;margin:0 0 8px', text: '这个页面关掉就忘。歇之前抄走一段进度码，下次在开头读进来。' }), h('div.row', { style: 'margin-top:0' }, h('button.b', { type: 'button', onclick: to('out'), text: '带走进度' }), h('button.b', { type: 'button', onclick: to('in'), text: '读入进度' }), h('button.b', { type: 'button', onclick: to('clear'), text: '从头开始' })));
  }
}

function skill(id) {
  const m = move(id);
  return h('div.skill', {}, h('span', { html: badge(m.element), style: 'display:contents' }), h('div.grow', {}, h('div.top', {}, h('b', { text: m.name }), h('span.chip', { text: m.qi ? `${m.qi} 炁` : KINDS.hit }), m.kind !== 'hit' && h('span.chip', { text: KINDS[m.kind] ?? '' })), h('p', { text: m.text })));
}

/** Chooses who goes into a match -> indices in the order of play. foe: { name, team } or a name. */
export function pick(ctx, { party = [], count = 3, foe = null, title = '' } = {}) {
  const can = pickable(party), n = Math.min(count, can.length);
  if (n < 1 || party.length <= 1) return Promise.resolve(can.slice(0, n));
  return new Promise((resolve) => {
    const chosen = [], team = foe?.team ?? [], name = typeof foe === 'string' ? foe : foe?.name;
    const good = (y) => { const mine = species(y.id).element; return team.some((f) => effect(mine, species(f.id).element) > 1) ? '克 ▲' : ''; };
    const cards = party.map((y, i) => h('button.b.mate', { type: 'button', onclick: () => {
      if (!can.includes(i)) { ctx.sfx('bump'); ctx.toast(`${yaoName(y)}累了，先歇一歇`, { kind: 'bad', seconds: 1.4 }); return; }
      const at = chosen.indexOf(i);
      if (at >= 0) chosen.splice(at, 1); else if (chosen.length < n) chosen.push(i); else { chosen.pop(); chosen.push(i); }
      ctx.sfx('ui-move');
      draw();
    } }));
    const go = h('button.b.main', { type: 'button', onclick: () => {
      if (chosen.length < n) { for (const i of can) if (chosen.length < n && !chosen.includes(i)) chosen.push(i); draw(); return; }
      ctx.sfx('ui-ok');
      ctx.layers.remove(layer);
      el.remove();
      resolve([...chosen]);
    } });
    const draw = () => {
      party.forEach((y, i) => {
        const at = chosen.indexOf(i);
        cards[i].className = `b mate${at >= 0 ? ' on' : ''}${can.includes(i) ? '' : ' out'}`;
        cards[i].replaceChildren(...mateParts(y, good(y), at >= 0 ? at + 1 : null));
      });
      go.textContent = chosen.length === n ? '就这样上' : chosen.length ? `还差 ${n - chosen.length} 只，点我补上` : '照顺序来';
    };
    const foes = [...new Set(team.map((f) => species(f.id).element))];
    const el = h('div.shade.foot', {}, h('div.pick.card', {}, h('h2', { text: title || `选 ${n} 只上场` }),
      h('div.vs', {}, name && h('span', { text: `对面：${name}` }), foes.map((e) => h('span', { html: badge(e) })), h('span.dim', { text: '先点的先上' })),
      h('div.cols.scroll', {}, cards), go));
    draw();
    ctx.root.append(el);
    const layer = ctx.layers.push({ el, first: cards[can[0]], key: (code) => { const m = /^(?:Digit|Numpad)(\d)$/.exec(code); if (m) cards[m[1] - 1]?.click(); return !!m; } });
  });
}
