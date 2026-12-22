// The parts every screen is made of (docs/daoshi/ui.md shows each with an example). They return elements; the look is in
// style.js under the same name. Nothing here knows the game: numbers and words come in, clicks go out.
import { portrait } from './art.js';
import { clamp, h } from './dom.js';
import { badge, brush, icon, seal as sealArt, slip as slipArt } from './icons.js';

export const ico = (name, cls = '') => h(`span${cls && `.${cls}`}`, { html: icon(name) });
/** The disc of an element; size in u. */
export const disc = (id, size = 22) => h('span.k-el', { html: badge(id), style: `--s:calc(var(--u) * ${size})` });
/** A key of the keyboard, seen on computers only. */
export const key = (name) => h('span.k-key', { text: name });

/** One dark line to press. main: the one ivory line of the screen. lead: anything in front (icon, disc, portrait). */
export function strip({ label, note = '', lead = null, hint = '', main = false, disabled = false, onclick, cls = '', ...more }) {
  return h(`button.b.k-strip${main ? '.k-main' : ''}${cls && `.${cls}`}`, { type: 'button', 'aria-disabled': disabled ? 'true' : null, onclick, ...more }, lead, h('span.grow', {}, label, note && h('small', { text: note })), hint && key(hint));
}
/** A round button; label is spoken, badge an element in the corner. */
export const round = ({ sign, label, onclick, cls = '', size = 48, ...more }, ...kids) => h(`button.b.k-round${cls && `.${cls}`}`, { type: 'button', 'aria-label': label, onclick, style: `width:calc(var(--u) * ${size});height:calc(var(--u) * ${size})`, ...more }, sign && ico(sign), ...kids);

/** Health: { el, set(k) }. lag: a pale bar follows behind. kind 'xp': the thin gold one. */
export function health({ lag = false, kind = '' } = {}) {
  const fill = h('i'), back = lag ? h('i.lag') : null, el = h(`div.k-hp${kind && `.${kind}`}`, {}, back, fill);
  return { el, set(k) {
    k = clamp(k);
    fill.style.transform = `scaleX(${k.toFixed(3)})`;
    if (back) back.style.transform = fill.style.transform;
    if (kind !== 'xp') { el.classList.toggle('mid', k <= 0.5 && k > 0.22); el.classList.toggle('low', k <= 0.22); }
  } };
}
/** 炁 as beads of jade: { el, set(have, use) }; the `use` last ones turn gold (about to be spent). */
export function beads(count = 6, size = 13) {
  const all = Array.from({ length: count }, () => h('i')), el = h('span.k-qi', { style: `--s:calc(var(--u) * ${size})` }, all);
  return { el, set(have, use = 0) { all.forEach((b, i) => { b.className = i < have ? (i >= have - use ? 'on use' : 'on') : ''; }); el.setAttribute('aria-label', `${have} 炁`); } };
}
export const slip = (id, size = 28) => h('span.k-slip', { html: slipArt(id), style: `--s:calc(var(--u) * ${size})` });
/** stamped: it comes down on the page. */
export const seal = (kind = 'pact', { size = 56, stamped = false } = {}) => h(`span.k-seal${stamped ? '.in' : ''}`, { html: sealArt(kind), style: `--s:calc(var(--u) * ${size})` });
/** The stroke of the brush under a heading. */
export const rule = ({ width = 150, drawn = true, color = '' } = {}) => h(`span.k-rule${drawn ? '.in' : ''}`, { html: brush(), style: `--w:calc(var(--u) * ${width})${color && `;color:${color}`}` });
export const hair = () => h('div.k-hair');

/** The portrait of a creature or a person, `size` in u. */
export const pic = (id, size = 48, o = {}) => portrait(id, { kind: size <= 56 ? 'face' : 'bust', ...o, size: `calc(var(--u) * ${size})` });

/** Tabs of a menu: [[id, name, icon]] -> { el, set(id) }. Keys Q and Tab are shown at the ends on computers. */
export function tabs(list, onpick) {
  const all = list.map(([id, name, sign]) => h('button.b', { type: 'button', role: 'tab', 'aria-label': name, onclick: () => onpick(id) }, ico(sign), h('b', { text: name })));
  const el = h('div.k-tabs', { role: 'tablist' }, key('Q'), all, key('Tab'));
  return { el, set(id) { all.forEach((b, i) => { const on = list[i][0] === id; b.classList.toggle('on', on); b.setAttribute('aria-selected', String(on)); }); } };
}
/** The line of hints below a menu: [key, words, onclick?]; with a click it is a button and stays on phones. */
export const hints = (...list) => h('div.k-hints', {}, list.filter(Boolean).map(([k, words, onclick]) => (onclick ? h('button.b', { type: 'button', onclick }, key(k), words) : h('span', {}, key(k), words))));
