// What the interface says about creatures, moves and talismans. Pure: no DOM, no three.js.
import { STATUS } from '../data/elements.js';
import { YAO } from '../data/yao.js';
import { MOVES } from '../data/moves.js';
import { TALISMANS } from '../data/talismans.js';
import { REGIONS } from '../data/places.js';

/** The five elements in the order in which one feeds the next: 木 火 土 金 水. `bg` carries a white shape, `ink` is text on paper. */
export const ELEMENT = {
  mu: { name: '木', bg: '#3f8a4f', soft: '#dcebcb', ink: '#2b6a3a' },
  huo: { name: '火', bg: '#dd5230', soft: '#fbdcc6', ink: '#ab3513' },
  tu: { name: '土', bg: '#ad752b', soft: '#f1ddb8', ink: '#7f5215' },
  jin: { name: '金', bg: '#788394', soft: '#e2e5e6', ink: '#4d5766' },
  shui: { name: '水', bg: '#2f82b8', soft: '#d3e6ee', ink: '#1d6190' },
  none: { name: '', bg: '#6b5f55', soft: '#efe3cb', ink: '#5d5148' },
};
export const ORDER = ['mu', 'huo', 'tu', 'jin', 'shui'];
export const element = (id) => ELEMENT[id] ?? ELEMENT.none;
/** The element that `id` feeds. */
export const childOf = (id) => ORDER[(ORDER.indexOf(id) + 1) % 5];

const NAMELESS = { name: '？？？', element: null, moves: [], book: [], source: '' };
export const species = (id) => YAO[id] ?? NAMELESS;
export const move = (id) => MOVES[id] ?? { id, name: '出招', element: null, kind: 'hit', qi: 0, power: 0, text: '' };
export const talisman = (id) => TALISMANS[id] ?? { id, name: '符', qi: 0, text: '' };
export const allSpecies = () => Object.keys(YAO);
export const allTalismans = () => Object.keys(TALISMANS);

/** Where a species lives, for the handbook: '松径、竹林'. */
export function haunts(id) {
  const names = REGIONS.filter((r) => r.kinds.some(([k]) => k === id)).map((r) => r.name);
  return names.join('、');
}

export const yaoName = (yao) => yao?.name || species(yao?.id).name;

/** A state as { name, text, element, good }. */
export const status = (kind) => STATUS[kind] ?? { name: String(kind).slice(0, 1), text: '', element: 'none' };

/** Splits a long speech into pages of at most `max` characters, at the ends of sentences where possible. */
export function pages(text, max = 84) {
  const out = [];
  let page = '';
  const flush = () => { if (page.trim()) out.push(page.trim()); page = ''; };
  for (const part of String(text ?? '').match(/[^。！？…\n]*(?:[。！？…]+[”’」』）]*|\n|$)/g) ?? []) {
    if (!part) continue;
    if (page && page.length + part.length > max) flush();
    let rest = part;
    while (rest.length > max) {
      let cut = Math.max(rest.lastIndexOf('，', max - 1), rest.lastIndexOf('、', max - 1), rest.lastIndexOf('；', max - 1)) + 1;
      if (cut < max * 0.4) cut = max;
      page = rest.slice(0, cut);
      flush();
      rest = rest.slice(cut);
    }
    page += rest;
  }
  flush();
  return out.length ? out : [''];
}

/** '12–15', '12' when both are equal, '' for a move that does no damage. */
export function range(d) {
  if (!d || !(d[1] > 0)) return '';
  const a = Math.round(d[0]), b = Math.round(d[1]);
  return a === b ? `${a}` : `${a}–${b}`;
}
export const percent = (p) => `${Math.round(clamp01(p) * 100)}%`;
const clamp01 = (v) => Math.min(1, Math.max(0, Number(v) || 0));

/** Reasons from the rules are shown when they are words; codes get a general answer. */
export const reason = (why, or = '现在用不了') => (typeof why === 'string' && /[\u4e00-\u9fff]/.test(why) ? why : or);

/** Level and share of the next level of one line of gainXp(): from and to may be levels or { level, xp }. */
export function xpSteps(line, yao, need) {
  const at = (v, end) => {
    if (v && typeof v === 'object') return { level: v.level, k: clamp01((v.xp ?? 0) / need(v.level)) };
    const level = Number(v ?? yao?.level ?? 1);
    return { level, k: end ? clamp01((yao?.xp ?? 0) / need(level)) : null };
  };
  const to = at(line.to, true), from = at(line.from, false);
  if (from.k === null) { // only levels were given: walk back from where it stands now
    let left = (line.gained ?? 0) - to.k * need(to.level);
    for (let l = to.level - 1; l > from.level; l--) left -= need(l);
    from.k = to.level === from.level ? clamp01(to.k - (line.gained ?? 0) / need(to.level)) : clamp01(1 - left / need(from.level));
  }
  return { from, to };
}
