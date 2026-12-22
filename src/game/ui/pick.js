// Who goes into a match: the same stage and the same grid as in the bag, the other side on a plate at the top. The first tap is
// the first to go in; the ivory line below says what is still missing.
import { effect } from '../data/elements.js';
import { species, yaoName } from './data.js';
import { h } from './dom.js';
import { disc, pic, rule, strip } from './kit.js';
import { level, mate, moodOf } from './mates.js';
import { whose } from './words.js';

export const PICK_CSS = `
.in-menu:has(.mn-pick) .toasts { top: calc(var(--st) + 94u) !important; }
.mn-pick .mn-body { top: calc(var(--st) + 92u); bottom: calc(var(--sb) + 22u); }
.mn-foe { --cut: 26u; position: absolute; left: 0; top: calc(var(--st) + 12u); display: flex; align-items: center; gap: 13u; min-width: 238u; max-width: calc(100% - 24u - 66t); height: 72u; padding: 0 48u 0 calc(var(--sl) + 14u); animation: k-left .2s var(--out); } .mn-foe .face { width: 56u; height: 56u; flex: none; border-radius: 50%; background: #2c4b48; box-shadow: 0 0 0 1.5px var(--line-lit); } .mn-foe .face .pt { width: 100%; height: 100%; }
.mn-foe > div { min-width: 0; } .mn-foe small { display: flex; align-items: center; gap: 4u; height: 21u; font-size: 13t; line-height: 1.4; color: var(--mist); white-space: nowrap; } .mn-foe small .k-el:first-of-type { margin-left: 5u; } .mn-foe .k-name { font-size: 24t; line-height: 1.25; white-space: nowrap; }
.mn-pick .mn-title { position: absolute; right: calc(var(--sr) + 16u); top: calc(var(--st) + 14u); text-align: right; font: 700 16t/1.35 var(--ui-title); } .mn-title b { display: block; font-size: 30t; line-height: 1.1; color: var(--gold); }
.mn-cell .turn { position: absolute; right: -1px; top: -1px; display: grid; place-items: center; width: 27u; height: 27u; border-radius: 0 4u 0 6u; background: var(--gold); color: var(--coal); font: 700 18t/1 var(--ui-title); animation: k-pop .18s; }
.mn-cell .good { display: inline-block; width: 11u; height: 9u; margin-left: 5u; background: var(--gold); clip-path: polygon(50% 0, 100% 100%, 0 100%); }
.mn-pick .mn-who p { display: flex; flex-wrap: wrap; align-items: center; gap: 3u 7u; min-height: 1.6em; } .mn-pick .mn-who .bad { color: var(--ember); } .mn-pick .mn-go { margin-top: 12u; min-height: 54u; font-size: 19t; }
@media (orientation: landscape) and (max-height: 480px) { .mn-pick .mn-body { top: calc(var(--st) + 14u); bottom: calc(var(--sb) + 14u); } .mn-foe { left: auto; right: 0; top: calc(var(--st) + 10u); height: 56u; padding: 0 calc(var(--sr) + 26u) 0 42u; min-width: 220u; max-width: 46%; } .mn-foe .face { width: 44u; height: 44u; } .mn-foe .k-name { font-size: 20t; } .mn-pick .mn-title { display: none; } .mn-pick .mn-cell { --ch: 138u; } .mn-pick .mn-go { min-height: 46u; margin-top: 9u; } .mn-pick .mn-stage { margin-top: 62u; } }
@media (min-width: 760px) and (min-height: 481px) { .mn-pick .mn-body { top: 150u; bottom: 60u; } .mn-foe { top: 26u; height: 88u; min-width: 420u; padding-left: 56u; gap: 18u; } .mn-foe .face { width: 70u; height: 70u; } .mn-foe .k-name { font-size: 32t; } .mn-foe small { font-size: 16t; height: 26u; } .mn-pick .mn-title { right: 56u; top: 30u; font-size: 20t; } .mn-title b { font-size: 40t; } .mn-pick .mn-go { margin-top: 18u; min-height: 58u; font-size: 21t; } .mn-cell .turn { width: 34u; height: 34u; font-size: 22t; } }
`;

/** Who may be picked: the standing ones; everybody when nobody stands. */
export function pickable(party) {
  const up = party.map((y, i) => i).filter((i) => party[i].hp > 0);
  return up.length ? up : party.map((y, i) => i);
}

/** Chooses who goes into a match -> indices in the order of play. foe: { name, team } or a name. */
export function pick(ctx, { party = [], count = 3, foe = null, title = '' } = {}) {
  const can = pickable(party), n = Math.min(count, can.length);
  if (n < 1 || party.length <= 1) return Promise.resolve(can.slice(0, n));
  return new Promise((resolve) => {
    const { figure } = ctx.game, chosen = [], name = typeof foe === 'string' ? foe : foe?.name ?? '', face = whose(name);
    const foes = [...new Set((foe?.team ?? []).map((f) => species(f.id).element))], beats = (y) => foes.filter((e) => effect(species(y.id).element, e) > 1), fears = (y) => foes.filter((e) => effect(e, species(y.id).element) > 1);
    let at = -1;
    const stage = h('div.mn-stage'), who = h('div.mn-who.k-lit'), left = h('b');
    const place = (y, from = 1) => {
      const r = stage.getBoundingClientRect(), o = ctx.root.getBoundingClientRect(), rect = { x: r.left - o.left, y: r.top - o.top, w: r.width, h: r.height };
      if (rect.h < 70) figure?.hide?.(); else if (y) figure?.show?.({ species: y.id, level: y.level, mood: moodOf(y), from }, rect); else figure?.place?.(rect);
    };
    const look = (i) => {
      if (i === at) return;
      const y = party[i], s = species(y.id), good = beats(y), bad = fears(y), from = i < at ? -1 : 1;
      at = i;
      who.replaceChildren(h('h2', {}, disc(s.element, 30), h('span.cut', { text: yaoName(y) }), level(y.level)), rule({ width: 210 }),
        h('p', {}, y.hp <= 0 ? h('span.bad', { text: '累了，先歇一歇' }) : [good.length > 0 && ['克', good.map((e) => disc(e, 22))], bad.length > 0 && [h('span.bad', { text: '怕' }), bad.map((e) => disc(e, 22))], !good.length && !bad.length && h('span', { text: s.habit.name ? `${s.habit.name}：${s.habit.text}` : '' })].flat(2)));
      place(y, from);
    };
    const tap = (i) => {
      look(i);
      if (!can.includes(i)) { ctx.sfx('bump'); ctx.toast(`${yaoName(party[i])}累了，先歇一歇`, { kind: 'bad', seconds: 1.4 }); return; }
      const k = chosen.indexOf(i);
      if (k >= 0) chosen.splice(k, 1); else { if (chosen.length === n) chosen.pop(); chosen.push(i); figure?.hop?.(); }
      ctx.sfx(k >= 0 ? 'ui-back' : 'ui-ok');
      draw();
      if (k < 0 && chosen.length === n && ctx.root.dataset.keys === '1') ctx.layers.focus(go, true); // the next press goes in
    };
    let hover = false, waiting = null;
    const cells = party.map((y, i) => h('button.b.mn-cell', { type: 'button', 'aria-label': `${yaoName(y)}，${y.level} 级`, onfocus: () => { waiting?.(); waiting = null; if (hover && ctx.root.dataset.keys !== '1') waiting = ctx.clock.after(0.09, () => look(i)); else look(i); }, onclick: () => tap(i) }));
    const go = strip({ label: '', main: true, cls: 'mn-go', onclick: () => {
      if (chosen.length < n) { for (const i of can) if (chosen.length < n && !chosen.includes(i)) chosen.push(i); ctx.sfx('ui-ok'); draw(); return; }
      ctx.sfx('ui-ok');
      waiting?.();
      globalThis.removeEventListener?.('resize', settle);
      ctx.layers.remove(layer);
      el.remove();
      ctx.root.classList.remove('in-menu');
      figure?.close?.();
      resolve([...chosen]);
    } }), words = go.querySelector('.grow');
    const draw = () => {
      party.forEach((y, i) => {
        const k = chosen.indexOf(i), b = cells[i];
        b.classList.toggle('on', k >= 0); b.classList.toggle('out', !can.includes(i));
        b.setAttribute('aria-pressed', String(k >= 0));
        const parts = mate(y);
        if (beats(y).length) parts[3] = h('span.nm.cut', {}, yaoName(y), h('span.good', { 'aria-label': '克对面' }));
        b.replaceChildren(...parts.filter(Boolean), k >= 0 ? h('span.turn', { text: k + 1 }) : level(y.level));
      });
      left.textContent = `${chosen.length}/${n}`;
      words.textContent = chosen.length === n ? '就这样上' : chosen.length ? `还差 ${n - chosen.length} 只，补上` : '照顺序来';
    };
    const el = h('div.mn.mn-pick.k-over', { role: 'dialog', 'aria-label': title || `选 ${n} 只上场` },
      name && h('div.mn-foe.k-plate', {}, face && h('span.face', {}, pic(face, 56)), h('div', {}, h('small', {}, '对面', foes.map((e) => disc(e, 20))), h('div.k-name.cut', { text: name }))),
      h('div.mn-title.k-lit', {}, '先点的先上', left),
      h('div.mn-body', {}, stage, who, h('div.mn-low', {}, h('div.mn-cells.k-in', {}, cells), go)));
    el.addEventListener('pointermove', (e) => { hover = e.pointerType === 'mouse' && !e.buttons; }, true);
    el.addEventListener('pointerdown', () => { hover = false; }, true);
    const settle = () => place(null);
    globalThis.addEventListener?.('resize', settle);
    figure?.open?.();
    ctx.root.classList.add('in-menu'); // messages wait
    draw();
    ctx.root.append(el);
    look(can[0]);
    const layer = ctx.layers.push({ el, framed: true, first: cells[can[0]], key: (code) => { const m = /^(?:Digit|Numpad)(\d)$/.exec(code), b = m && cells[m[1] - 1]; if (b) { ctx.layers.focus(b, true); b.click(); } return !!m; } });
  });
}
