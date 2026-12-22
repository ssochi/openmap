// The words that matter are coloured as they are spoken: names of yaoguai in mint, places and things in gold. Pure: no DOM.
import { REGIONS } from '../data/places.js';
import { MOVES } from '../data/moves.js';
import { TALISMANS } from '../data/talismans.js';
import { YAO } from '../data/yao.js';
import { NAMES } from '../data/lines.js';

const THINGS = ['行山证', '黄符', '满仓馆', '满仓', '修理铺', '快递站', '停车场', '便利店', '歇脚亭', '石墩', '纸鹤', '收音机', '竹林', '茶山', '云脚镇', '松径', '溪滩草甸', '半山观', '立约', '锅盖', '花生', '灰盒子', '十六号架'];
const TONE = new Map();
for (const w of THINGS) TONE.set(w, 'gold');
for (const r of REGIONS) if (r.name) TONE.set(r.name, 'gold');
for (const t of Object.values(TALISMANS)) TONE.set(t.name, 'gold');
for (const m of Object.values(MOVES)) if (m.name.length > 2) TONE.set(m.name, 'gold');
for (const y of Object.values(YAO)) TONE.set(y.name, 'mint');
const ALL = new RegExp([...TONE.keys()].sort((a, b) => b.length - a.length).join('|'), 'g');

/** 'a灶蹦b' -> [{ text: 'a', tone: '' }, { text: '灶蹦', tone: 'mint' }, { text: 'b', tone: '' }]. Each word only the first time. */
export function rich(text) {
  const out = [], seen = new Set();
  let at = 0;
  for (const m of String(text).matchAll(ALL)) {
    if (seen.has(m[0])) continue;
    seen.add(m[0]);
    if (m.index > at) out.push({ text: text.slice(at, m.index), tone: '' });
    out.push({ text: m[0], tone: TONE.get(m[0]) });
    at = m.index + m[0].length;
  }
  if (at < text.length) out.push({ text: text.slice(at), tone: '' });
  return out;
}
/** The part of the pieces between two characters. */
export function piece(list, from, to) {
  const out = [];
  let at = 0;
  for (const p of list) {
    const a = Math.max(from - at, 0), b = Math.min(to - at, p.text.length);
    if (b > a) out.push({ text: p.text.slice(a, b), tone: p.tone });
    at += p.text.length;
  }
  return out;
}

const BY_NAME = new Map(Object.entries(NAMES).map(([id, name]) => [name, id]));
/** Whose face belongs to a spoken name: '师父' -> 'chu'; null for strangers. */
export const whose = (name) => BY_NAME.get(name) ?? null;
