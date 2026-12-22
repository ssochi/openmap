// One of ours as the bag, the choice before a match and lists show it: level, state, health, the inside of a cell.
import { element, species, status, yaoName } from './data.js';
import { h } from './dom.js';
import { disc, health, pic } from './kit.js';

/** How it feels: the mood of its picture and of the figure. */
export const moodOf = (y) => (y.hp <= 0 ? 'out' : y.hp / (y.maxHp || 1) < 0.3 ? 'hurt' : 'calm');
export const level = (n) => h('span.mn-lv', {}, h('b', { text: n }), ' 级');
export const stateTag = (y) => { const s = y.status && status(y.status.kind); return s ? h('span.mn-state', { text: s.name, title: s.text, style: `--el:${element(s.element).bg}` }) : null; };
export const life = (y, o) => { const bar = health(o); bar.set(y.hp / (y.maxHp || 1)); return bar.el; };
/** The inside of a cell with one of ours. */
export const mate = (y, size = 60) => [disc(species(y.id).element, 20), stateTag(y), pic(y.id, size, { mood: moodOf(y) === 'calm' ? 'calm' : 'hurt', state: y.hp > 0 ? '' : 'out' }), h('span.nm.cut', { text: yaoName(y) }), life(y)];
