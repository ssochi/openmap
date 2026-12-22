// The bag: party, handbook, talismans, settings. It lies over the frozen picture of the world (figure.js); every page has the
// same bones: a stage where the living figure (or the slip) stands, its name in large letters, and below, at the thumb, a grid
// or strips. What the frame of gold is on stands on the stage. The rows of the settings are in settings.js, the choice before
// a match in pick.js.
import { need } from '../team.js';
import { allSpecies, allTalismans, element, haunts, move, species, status, talisman, yaoName } from './data.js';
import { clamp, h } from './dom.js';
import { glyph, icon } from './icons.js';
import { disc, hair, health, hints, ico, pic, round, rule, seal, slip, strip, tabs } from './kit.js';
import { level, life, mate, moodOf, stateTag } from './mates.js';
import { SETTINGS_CSS, settings } from './settings.js';
import { PICK_CSS } from './pick.js';

export { pick, pickable } from './pick.js';

const TABS = [['party', '队伍', 'party'], ['book', '照一照', 'mirror'], ['talismans', '符', 'paper'], ['settings', '设置', 'gear']];
const SLOTS = 3; // talismans that go along
const PARTY_MAX = 6;
const PAPER_GROUND = '#1f5a57'; // the stroke behind the yellow paper
const KINDS = { hit: '不花炁', small: '小招', big: '大招', change: '变化' };
const REST = 0.09; // s the mouse has to rest on a thing: on its way across the grid it chooses nothing

const POUCH_CSS = `
.mn { z-index: 8; } .mn .b { touch-action: pan-y; }
.mn-body { position: absolute; inset: calc(var(--st) + 68u) calc(var(--sr) + 16u) calc(var(--sb) + 58u) calc(var(--sl) + 16u); display: flex; flex-direction: column; }
.mn-stage { position: relative; flex: 1 1 0; min-height: 0; }
.mn-low { position: relative; flex: 0 1 auto; min-height: 0; margin-top: 16u; }
.mn-roll { padding: 6u; margin: -6u; }
.in-menu .banner, .in-menu .marks, .in-menu .sms { visibility: hidden; } .in-menu .toasts { top: calc(var(--st) + 76u) !important; bottom: auto !important; } .in-menu .toast { background: linear-gradient(90deg, rgba(27,28,32,.94), rgba(27,28,32,.88) 60%, rgba(27,28,32,0)); }
/* at the foot, for the thumb */
.dsu[data-touch="1"] .mn .k-hints { left: calc(var(--sl) + 12u); right: calc(var(--sr) + 16u); gap: 8u; } .dsu[data-touch="1"] .mn .k-hints .b { padding: 0 17u 1u; border-radius: 22u; font: 700 15t/1.3 var(--ui-title); background: var(--pane); box-shadow: inset 0 0 0 1px var(--line); }

/* who stands there */
.mn-who { position: relative; flex: none; margin: 0 4u; animation: k-fade .16s; } .mn-who h2 { display: flex; align-items: center; gap: 10u; font: 700 36t/1.2 var(--ui-title); } .mn-who h2 .cut { flex: 0 1 auto; padding: 8u 14u; margin: -8u -14u; }
.mn-lv { flex: none; font: 700 18t/1.3 var(--ui-title); color: var(--mist); white-space: nowrap; } .mn-lv b { font-size: 1.25em; color: var(--ivory); }
.mn-who .k-rule { margin: 1u 0 6u; } .mn-who p { font-size: 15t; line-height: 1.5; text-wrap: pretty; } .mn-who p b { font-family: var(--ui-title); font-weight: 700; color: var(--gold); margin-right: 7u; }
.mn-hp { display: flex; align-items: center; gap: 10u; margin-bottom: 5u; font: 700 16t/1.3 var(--ui-title); } .mn-hp > div { flex: none; width: 150u; } .mn-hp .k-hp.xp { margin-top: 3u; } .mn-hp small { white-space: nowrap; font: 500 13t/1.4 var(--ui-text); }
.mn-state { flex: none; display: inline-flex; align-items: center; justify-content: center; min-width: 21u; height: 21u; padding: 0 4u; border-radius: 3u; font: 700 13t/1 var(--ui-title); color: var(--ivory); background: var(--el); }
.mn-turn { position: absolute; top: 50%; margin-top: -24u; } .mn-turn.l { left: 0; } .mn-turn.r { right: 0; }

/* the grid */
.mn-cells { display: grid; grid-template-columns: repeat(3, 1fr); gap: 9u; }
.mn-cell { position: relative; display: grid; justify-items: center; align-content: end; gap: 1u; --ch: 116u; height: var(--ch); min-width: 0; padding: 4u 9u 9u; background: var(--pane); border-radius: 4u; box-shadow: inset 0 0 0 1px var(--line); transition: transform .14s var(--pop); }
.mn-cell.here { background: rgba(64,58,47,.88); transform: scale(1.02); } .mn-cell:active { transform: scale(.98); }
.mn-cell .nm { max-width: 100%; font: 700 15t/1.4 var(--ui-title); } .mn-cell .k-hp { width: 100%; height: 4u; margin-top: 1u; } .mn-cell .k-el { position: absolute; left: 6u; top: 6u; } .mn-cell .mn-lv { position: absolute; z-index: 1; text-shadow: 0 0 4u var(--coal); right: 8u; top: 5u; font-size: 13t; } .mn-cell .mn-lv b { font-size: 1.15em; } .mn-cell .mn-state { position: absolute; left: 6u; top: 32u; }
.mn-cell .no { position: absolute; left: 7u; top: 3u; font: 700 13t/1.4 var(--ui-title); color: var(--mist); } .mn-cell .k-seal { position: absolute; right: 5u; top: 5u; }
.mn .mn-cell .pt { --pt: min(calc(var(--u) * var(--p, 62)), calc(var(--ch) - 27u - 21t)) !important; } .mn .mn-book .mn-cell .pt { --pt: min(calc(var(--u) * var(--p, 58)), calc(var(--ch) - 13u - 18t)) !important; } .mn-book { --p: 58; }
.mn-cell .pt.shadow { opacity: 1; filter: brightness(0) opacity(.55); } .mn-cell.out .nm { color: var(--mist); }
.mn-cell.none { background: rgba(27,28,32,.36); } .mn-cell.none .nm { color: var(--mist); } div.mn-cell.none { align-content: center; color: var(--faint); } div.mn-cell.none .ico { width: 26u; height: 26u; opacity: .5; }
.mn-cell.held { transform: translateY(-7u); background: rgba(64,58,47,.94); } .mn-cell .tag { position: absolute; right: 0; top: 0; padding: 1u 8u 2u; font: 700 13t/1.4 var(--ui-title); color: var(--coal); background: var(--gold); border-radius: 0 4u 0 4u; }
/* who rests in the temple */
.mn-home { margin-top: 11u; display: flex; align-items: flex-start; gap: 10u; } .mn-home .sign { flex: none; display: grid; justify-items: center; width: 44u; padding-top: 5u; font: 700 13t/1.4 var(--ui-title); color: var(--mist); }
.mn-beds { flex: 1; display: flex; flex-wrap: wrap; gap: 9u; max-height: 116u; } .mn-bed { position: relative; width: 48u; height: 48u; border-radius: 50%; background: var(--pane-thin); box-shadow: inset 0 0 0 1px var(--line-lit); transition: transform .14s var(--pop); } .mn-bed.here { transform: scale(1.06); } .mn-bed.held { box-shadow: 0 0 0 2.5u var(--gold); } .mn-bed .pt { width: 100%; height: 100%; }

/* one companion: what it can do */
.mn-skills { display: grid; grid-template-columns: 104u 1fr; gap: 14u; } .mn-stats { display: grid; align-content: space-between; padding: 1u 0 1u 4u; font: 700 15t/1.3 var(--ui-title); color: var(--mist); } .mn-stats b { display: block; font-size: 28t; line-height: 1.15; color: var(--ivory); }
.mn-moves { display: grid; gap: 6u; margin-right: calc(var(--sr) * -1 - 16u); }
.mn-mv { --cut: 18u; position: relative; display: flex; align-items: center; gap: 10u; width: 100%; height: 48u; padding: 0 calc(var(--sr) + 16u) 1u calc(var(--cut) + 7u); color: var(--ivory); background: linear-gradient(100deg, rgba(20,21,26,.3), transparent 42%), var(--el); clip-path: polygon(var(--cut) 0, 100% 0, 100% 100%, 0 100%); transition: transform .14s var(--pop); }
.mn-mv::after { content: ''; position: absolute; inset: 0; background: linear-gradient(to bottom right, transparent calc(50% - 1px), rgba(251,244,226,.6) 50%, transparent calc(50% + 1px)) left / var(--cut) 100% no-repeat, linear-gradient(rgba(251,244,226,.4), rgba(251,244,226,.4)) top / 100% 1px no-repeat; }
.mn-mv.here { transform: translateX(-7u); } .mn-mv .glyph { width: 25u; height: 25u; } .mn-mv .nm { font: 700 19t/1.2 var(--ui-title); white-space: nowrap; } .mn-mv .kind { margin-left: auto; font: 700 14t/1.3 var(--ui-title); white-space: nowrap; }
.mn-mv .cost { display: flex; gap: 3u; margin-top: 3u; } .mn-mv .cost i, .mn-cost i { width: 8u; height: 8u; border-radius: 50%; background: #9ff0d8; box-shadow: 0 0 0 1px rgba(18,60,52,.9); } .mn-mv.not { color: var(--mist); background: var(--pane); } .mn-mv.not .ico { width: 22u; height: 22u; }
.mn .mn-says { min-height: 3em; margin: 11u 4u 0; font-size: 16t; line-height: 1.5; text-wrap: pretty; animation: k-fade .16s; }
.mn-acts { display: flex; gap: 9u; margin-top: 10u; } .mn-acts .k-strip { flex: 1 1 0; justify-content: center; gap: 8u; min-height: 48u; padding: 5u 10u 6u; font: 700 16t/1.3 var(--ui-title); white-space: nowrap; } .mn-acts .k-strip .grow { flex: 0 1 auto; } .mn-acts .k-strip .ico { width: 21u; height: 21u; }

/* handbook */
.mn-count { display: flex; align-items: baseline; gap: 16u; margin: 0 4u 9u; font: 700 14t/1.4 var(--ui-title); color: var(--mist); } .mn-count b { font-size: 1.25em; color: var(--ivory); margin-left: 3u; } .mn-count span:last-child { margin-left: auto; }
.mn-book .mn-cells { grid-template-columns: repeat(4, 1fr); gap: 7u; } .mn-book .mn-cell { --ch: 90u; padding: 8u 2u 4u; } .mn-book .mn-cell .nm { font-size: 13t; }
.mn-who h2 .k-seal { margin-left: 2u; }
.mn-text { padding: 13u 18u 15u; } .mn-text li { position: relative; padding: 0 0 7u 18u; font-size: 17t; line-height: 1.55; text-wrap: pretty; } .mn-text ul { margin: 0; padding: 0; list-style: none; } .mn-text li::before { content: ''; position: absolute; left: 2u; top: .66em; width: 6u; height: 6u; background: var(--gold); transform: rotate(45deg); }
.mn-text .k-hair { margin: 4u 0 9u; } .mn-text .src { font-size: 14t; line-height: 1.65; color: var(--mist); text-wrap: pretty; } .mn-text .mn-knack { font-size: 15t; line-height: 1.5; margin-bottom: 9u; } .mn-text .mn-knack b { font-family: var(--ui-title); font-weight: 700; color: var(--gold); margin-right: 7u; }

/* talismans: slips one can lift out of the row */
.mn-slip { position: absolute; left: 50%; top: 50%; animation: mn-paper .2s var(--out); } .mn-slip .k-slip { --s: min(196u, calc((100dvh - var(--st) - var(--sb) - 452u) / 1.4)) !important; transform: translate(-50%, -50%) rotate(-3deg); display: block; } .mn-slip .slip { filter: drop-shadow(0 8u 20u rgba(20,21,26,.6)) drop-shadow(0 0 26u rgba(255,211,107,.22)); }
.mn-slip.not .slip, .mn-hand .not .slip { filter: brightness(0) opacity(.55); }
@keyframes mn-paper { from { opacity: 0; transform: translateY(10u) rotate(3deg); } }
.mn-cost { display: inline-flex; align-items: center; gap: 5u; margin-left: 2u; } .mn-cost i { width: 13u; height: 13u; background: radial-gradient(circle at 34% 30%, #d9fff2 0 12%, #6fd8bf 34%, #2e9480 78%); }
.mn-hand { display: grid; grid-template-columns: repeat(5, 1fr); gap: 7u; padding-top: 12u; } .mn-card { position: relative; display: grid; justify-items: center; align-content: end; gap: 3u; min-width: 0; height: 116u; padding: 4u 0 5u; border-radius: 4u; background: var(--pane); box-shadow: inset 0 0 0 1px var(--line); }
.mn-card .k-slip { transition: transform .18s var(--pop); } .mn-card.on .k-slip { transform: translateY(-13u); } .mn-card.here { background: rgba(64,58,47,.88); } .mn-card small { max-width: 100%; font: 700 13t/1.4 var(--ui-title); white-space: nowrap; } .mn-card .ok { position: absolute; z-index: 1; right: 3u; top: 3u; display: grid; place-items: center; width: 20u; height: 20u; border-radius: 50%; background: var(--coal); color: var(--gold); opacity: 0; transition: opacity .12s; } .mn-card .ok .ico { width: 15u; height: 15u; stroke-width: 3.4; } .mn-card.on .ok { opacity: 1; } .mn-card.not small { color: var(--mist); }
.mn-take { margin-top: 12u; min-height: 52u; font: 700 18t/1.3 var(--ui-title); text-align: center; }

@media (orientation: portrait) and (max-height: 700px) { .mn-cell { --ch: 98u; } .mn-book .mn-cell { --ch: 80u; padding-top: 4u; } .mn-mv { height: 45u; } .mn-low { margin-top: 10u; } .mn .mn-says { margin-top: 7u; } .mn-who h2 { font-size: 30t; } .mn-card { height: 104u; } }
/* wide: the grid on the left, the stage with the name below it on the right */
@media (orientation: landscape), (min-width: 760px) {
  .mn-body { display: grid; grid-template: "low stage" minmax(0, 1fr) "low who" auto / minmax(0, 1.06fr) minmax(0, 1fr); column-gap: 30u; } .mn-low { grid-area: low; margin: 0; align-self: start; max-height: 100%; } .mn-stage { grid-area: stage; } .mn-who { grid-area: who; }
}
@media (orientation: landscape) and (max-height: 480px) {
  .mn-body { inset: calc(var(--st) + 14u) calc(var(--sr) + 18u) calc(var(--sb) + 60u) calc(var(--sl) + 18u); } .mn .k-tabs { left: auto; right: calc(var(--sr) + 14u); gap: 0; } .mn .k-tabs .b { width: 52u; } .mn-stage { margin-top: 48u; }
  .mn-who h2 { font-size: 26t; } .mn-who .k-rule { height: 7u; margin-bottom: 4u; } .mn-who p { font-size: 14t; } .mn-lv { font-size: 16t; } .mn-hp { margin-bottom: 2u; }
  .mn { --p: 70; } .mn-cells { gap: 7u; } .mn-cell { --ch: 114u; } .mn-home { margin-top: 8u; } .mn-beds { max-height: 62u; }
  .mn-count { margin-bottom: 5u; } .mn-book .mn-cells { grid-template-columns: repeat(5, 1fr); } .mn-book .mn-cell { --ch: 96u; }
  .mn-skills { grid-template-columns: 84u 1fr; } .mn-moves { margin-right: 0; gap: 5u; } .mn-mv { height: 43u; padding-right: 14u; } .mn .mn-says { font-size: 15t; margin-top: 7u; } .mn-acts { margin-top: 5u; } .mn-acts .k-strip { min-height: 44u; }
  .mn-text { padding: 9u 14u 10u; } .mn-text li { font-size: 15t; padding-bottom: 4u; }
  .mn-slip .k-slip { --s: 112u !important; } .mn-hand { padding-top: 16u; } .mn-card { height: 128u; } .mn-take { margin-top: 10u; min-height: 46u; }
}
@media (min-width: 760px) and (min-height: 481px) {
  .mn-body { inset: calc(var(--st) + 98u) calc(var(--sr) + 56u) calc(var(--sb) + 76u) calc(var(--sl) + 56u); grid-template-columns: minmax(0, 510u) minmax(0, 1fr); column-gap: 64u; }
  .mn-who h2 { font-size: 48t; gap: 13u; } .mn-lv { font-size: 22t; } .mn-who p { font-size: 17t; } .mn-hp { font-size: 19t; } .mn-hp > div { width: 210u; } .mn-hp .k-hp { height: 8u; } .mn-hp .k-hp.xp { height: 4u; } .mn-hp small { white-space: nowrap; font-size: 15t; }
  .mn-cells { gap: 12u; } .mn-cell { --ch: 152u; } .mn-cell .nm { font-size: 18t; } .mn-cell .mn-lv { font-size: 15t; } .mn-home { margin-top: 18u; } .mn-beds { gap: 12u; max-height: 130u; } .mn-bed { width: 56u; height: 56u; } .mn-home .sign { font-size: 14t; }
  .mn { --p: 92; } .mn-book { --p: 78; } .mn-count { font-size: 17t; margin-bottom: 12u; } .mn-book .mn-cells { gap: 11u; } .mn-book .mn-cell { --ch: 130u; } .mn-book .mn-cell .nm { font-size: 16t; } .mn-cell .no { font-size: 15t; }
  .mn-skills { grid-template-columns: 118u 1fr; gap: 18u; } .mn-moves { margin-right: 0; gap: 9u; } .mn-mv { height: 60u; padding-right: 20u; --cut: 21u; } .mn-mv .nm { font-size: 23t; } .mn-mv .kind { font-size: 16t; } .mn-mv .glyph { width: 30u; height: 30u; } .mn-stats { font-size: 17t; } .mn-stats b { font-size: 34t; } .mn .mn-says { font-size: 18t; margin-top: 16u; } .mn-acts { margin-top: 12u; } .mn-acts .k-strip { font-size: 18t; min-height: 52u; }
  .mn-text { padding: 20u 26u 22u; } .mn-text li { font-size: 19t; padding-bottom: 10u; } .mn-text .src { font-size: 16t; } .mn-text .mn-knack { font-size: 17t; } .mn-text .k-hair { margin: 8u 0 14u; }
  .mn-slip .k-slip { --s: 214u !important; } .mn-hand { gap: 11u; padding-top: 18u; } .mn-card { height: 196u; padding-bottom: 12u; } .mn-card .k-slip { --s: 80u !important; } .mn-card small { font-size: 16t; } .mn-take { margin-top: 16u; }
}
`;
export const MENU_CSS = [POUCH_CSS, SETTINGS_CSS, PICK_CSS].join('\n');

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

/**
 * Two change places; places count through the party and on through the temple. An empty place behind the party takes one from
 * the temple along. Both arrays are changed in place. Returns where the first one is now, or -1 when nothing happened.
 */
export function trade(party, home, a, b, max = PARTY_MAX) {
  const at = (i) => (i < party.length ? [party, i] : [home, i - party.length]), [from, i] = at(a);
  if (a === b || !from[i]) return -1;
  if (b === 'empty') {
    if (from !== home || party.length >= max) return -1;
    party.push(...home.splice(i, 1));
    return party.length - 1;
  }
  const [to, k] = at(b);
  if (!to[k]) return -1;
  [from[i], to[k]] = [to[k], from[i]];
  return b;
}

export class Menu {
  constructor(ctx) {
    this.ctx = ctx;
    this.at = {}; // what was looked at last, per tab
    this.page = null; // what is open inside the tab: a companion, a page of the handbook, the progress code
    this.held = null; // the companion that is looking for another place
    this.steps = new Map(); // rows that change with left and right -> fn(-1 | 1)
  }

  get isOpen() { return !!this.el; }

  /** Opens at a tab; resolves when the menu is closed. Takes the mode of the game along when nobody else has. */
  open(tab = this.tab ?? 'party') {
    if (!TABS.some(([id]) => id === tab)) tab = 'party';
    if (this.el) { this.show(tab); return this.closed; }
    const { ctx } = this, { game } = ctx;
    this.mine = game.mode === 'field';
    this.body = h('div.mn-body');
    this.tabs = tabs(TABS, (id) => { if (id === this.tab && !this.page) return; ctx.sfx('ui-move'); this.show(id); });
    this.foot = h('div');
    this.el = h('div.mn.k-over', { role: 'dialog', 'aria-label': '背包' }, this.body, this.tabs.el, this.foot);
    this.fingers();
    ctx.root.append(this.el);
    // What was being said on top would lie on the menu: it waits until the menu is closed.
    ctx.root.classList.add('in-menu');
    for (const e of [...(ctx.notes?.children ?? [])]) e.classList.add('later');
    this.closed = new Promise((resolve) => {
      this.leave = () => { this.leave = null; if (this.mine) { if (game.mode === 'menu') game.setMode?.('field'); } else game.figure?.close?.(); resolve(); };
    });
    if (this.mine) game.setMode?.('menu'); else game.figure?.open?.(); // the world stops and becomes the picture behind
    this.page = this.held = this.saving = null;
    this.show(tab);
    const menu = this;
    this.layer = ctx.layers.push({ el: this.el, framed: true, get first() { return menu.first; }, back: () => this.back(), key: (code) => this.key(code) });
    this.settle = () => { if (this.el) this.place(); };
    globalThis.addEventListener?.('resize', this.settle);
    return this.closed;
  }

  close() {
    if (!this.el) return;
    this.ctx.sfx('ui-back');
    globalThis.removeEventListener?.('resize', this.settle);
    this.ctx.layers.remove(this.layer);
    this.el.remove();
    this.el = null;
    this.waiting?.();
    this.ctx.root.classList.remove('in-menu');
    for (const e of [...(this.ctx.notes?.children ?? [])]) e.classList.remove('later');
    this.leave();
  }

  /** One step back: puts down what is held, leaves the page, closes. */
  back() {
    if (this.held !== null) { this.ctx.sfx('ui-back'); this.held = null; this.draw(); } else if (this.page || this.saving) { this.ctx.sfx('ui-back'); this.page = this.saving = null; this.draw({ fresh: true }); } else this.close();
  }

  /** What is played with; missing parts (a page opened by itself) are empty. */
  get state() {
    const s = this.ctx.game.state ?? (this.blank ??= {});
    s.party ??= []; s.home ??= []; s.talismans ??= []; s.loadout ??= []; s.seen ??= {}; s.caught ??= {};
    return s;
  }
  get all() { return [...this.state.party, ...this.state.home]; }

  show(tab) {
    this.tab = tab;
    this.page = this.held = this.saving = null;
    this.tabs.set(tab);
    this.draw({ fresh: true });
  }

  /** Builds the page anew. fresh: its things come in one after the other. The frame goes to this.first. */
  draw({ fresh = false } = {}) {
    this.steps.clear();
    this.first = null;
    this.stage = h('div.mn-stage');
    this.who = h('div.mn-who.k-lit');
    this.actor = null;
    this.keys = {};
    this.body.className = `mn-body mn-${this.tab}${this.page ? ' mn-page' : ''}${this.saving ? ' mn-asks' : ''}`;
    const low = this[this.tab](fresh);
    this.body.replaceChildren(...low);
    this.first ??= this.foot.querySelector('.b');
    if (this.layer && this.ctx.layers.top === this.layer) this.ctx.layers.focus(this.first, true);
    this.place();
  }

  /** The line of hints: [key, words, onclick]; the keys work whether seen or not. */
  hints(...list) {
    this.keys = {};
    for (const it of list) if (it && it[2]) this.keys[it[0]] = it[2];
    this.foot.replaceChildren(hints(...list));
  }

  /** The living figure stands where the page leaves room for it. */
  place() {
    const { figure } = this.ctx.game;
    if (!figure) return;
    const r = this.stage.getBoundingClientRect(), o = this.ctx.root.getBoundingClientRect(), up = this.page === 'member' ? r.height * 0.09 : 0; // it hops for joy when it is looked at
    const rect = { x: r.left - o.left, y: r.top - o.top + up, w: r.width, h: r.height - up };
    if (!this.actor || rect.h < 70 || rect.w < 70) { figure.hide?.(); figure.wash?.(this.actor || this.tab !== 'talismans' ? null : PAPER_GROUND, rect); } else if (!this.stands) figure.show?.(this.actor, rect); else figure.place?.(rect);
    this.stands = false;
  }
  puts(actor) { this.actor = actor; if (this.stage.isConnected) this.place(); }

  key(code) {
    const now = globalThis.document?.activeElement, dir = { ArrowLeft: -1, KeyA: -1, ArrowRight: 1, KeyD: 1 }[code];
    if (dir) {
      const step = this.steps.get(now);
      if (step) { step(dir); return true; }
      if (this.page && this.turn && !this.first?.classList.contains('mn-mv')) { this.turn(dir); return true; }
      return false;
    }
    const name = /^Key([A-Z])$/.exec(code)?.[1], n = /^Digit([1-4])$/.exec(code), step = code === 'KeyQ' ? -1 : code === 'Tab' ? 1 : 0;
    if (name && name !== 'E' && this.keys[name]) { this.keys[name](); return true; }
    if (!step && !n) return false;
    this.ctx.sfx('ui-move');
    this.go(step, n && n[1] - 1);
    return true;
  }
  /** To the next tab, or to number n. */
  go(step, n = null) { this.show(TABS[n ?? (TABS.findIndex(([id]) => id === this.tab) + step + TABS.length) % TABS.length][0]); }

  /**
   * Fingers and mouse. A finger chooses with the first tap and opens with the second; a swipe across the lower half goes to the
   * next tab (on the stage it turns the figure). A mouse chooses where it rests and opens with a click.
   */
  fingers() {
    const { el } = this;
    let from = null, swiped = false;
    el.addEventListener('pointermove', (e) => { this.hover = e.pointerType === 'mouse' && !e.buttons; }, true);
    el.addEventListener('pointerdown', (e) => {
      this.hover = false;
      this.press = { touch: e.pointerType !== 'mouse', was: this.at[this.tab] };
      swiped = false;
      from = e.pointerType === 'touch' && !e.target.closest?.('.mn-stage') && !e.target.closest?.('.mn-track') && !e.target.closest?.('.mn-code') ? { x: e.clientX, y: e.clientY } : null;
    }, true);
    el.addEventListener('pointerup', (e) => {
      const dx = from ? e.clientX - from.x : 0;
      if (Math.abs(dx) < 56 || Math.abs(dx) < Math.abs(e.clientY - from.y) * 2) return;
      swiped = true;
      this.ctx.sfx('ui-move');
      if (this.page && this.turn) this.turn(dx < 0 ? 1 : -1); else this.go(dx < 0 ? 1 : -1);
    }, true);
    el.addEventListener('click', (e) => { if (swiped) { swiped = false; e.stopPropagation(); e.preventDefault(); } }, true);
  }

  /** For things whose choice changes the stage: `look` at once for finger and keys, for a mouse when it rests. */
  chooser(look) {
    return () => {
      this.waiting?.();
      this.waiting = null;
      if (this.hover && this.ctx.root.dataset.keys !== '1') this.waiting = this.ctx.clock.after(REST, look); else look();
    };
  }
  /** A tap: was it (also) the one that chose? */
  again(id) { const { press } = this; this.press = null; this.waiting?.(); this.waiting = null; return !press?.touch || press.was === id; }

  // ---------------------------------------------------------------- party

  party(fresh) {
    const { party, home } = this.state, { all } = this, i = this.at.party = clamp(this.at.party ?? 0, 0, Math.max(0, all.length - 1));
    this.turn = (d) => { this.at.party = (this.at.party + d + all.length) % all.length; this.ctx.sfx('ui-move'); this.draw(); };
    if (!all.length) {
      this.who.append(h('h2', { text: '还没有伙伴' }), rule({ width: 180 }), h('p', { text: '下了山，路上总会遇见的。' }));
      this.hints(['Esc', '回去', () => this.close()]);
      return [this.stage, this.who, h('div.mn-low.mn-cells.k-in', {}, Array.from({ length: PARTY_MAX }, () => h('div.mn-cell.none', {}, ico('party'))))];
    }
    if (this.page) return this.member(all[i], i);
    const holding = this.held !== null, cell = (kind, y, k, ...kids) => {
      const b = h(`button.b.${kind}${holding && this.held === k ? '.held' : ''}${y.hp > 0 ? '' : '.out'}`, { type: 'button', 'aria-label': `${yaoName(y)}，${y.level} 级`, onfocus: this.chooser(() => this.look(k)), onclick: () => {
        const open = this.again(k);
        this.look(k);
        if (this.held !== null) this.drop(k); else if (open) this.enter();
      } }, ...kids);
      if (k === i) this.first = b;
      return b;
    };
    const cells = party.map((y, k) => cell('mn-cell', y, k, ...mate(y), holding && this.held === k ? h('span.tag', { text: '拿着' }) : level(y.level)));
    for (let k = party.length; k < PARTY_MAX; k++) cells.push(holding && this.held >= party.length ? h('button.b.mn-cell.none', { type: 'button', 'aria-label': '空位', onclick: () => this.drop('empty') }, h('span.nm', { text: '来这儿' })) : h('div.mn-cell.none', {}, ico('party')));
    this.look(i, true);
    return [this.stage, this.who, h('div.mn-low', {}, h(`div.mn-cells${fresh ? '.k-in' : ''}`, {}, cells),
      home.length > 0 && h('div.mn-home', {}, h('span.sign', {}, ico('home'), '观里'), h('div.mn-beds.mn-roll.k-scroll', {}, home.map((y, k) => cell('mn-bed', y, k + party.length, pic(y.id, 48, { state: y.hp > 0 ? '' : 'out' }))))))];
  }

  /** This one stands on the stage now. */
  look(k, force = false) {
    const y = this.all[k], old = this.at.party;
    if (!y || (k === old && !force)) return;
    this.at.party = k;
    const { party } = this.state, s = species(y.id), xp = health({ kind: 'xp' }), left = need(y.level) - Math.round(y.xp ?? 0), state = y.status && status(y.status.kind);
    xp.set((y.xp ?? 0) / need(y.level));
    this.who.replaceChildren(h('h2', {}, disc(s.element, 30), h('span.cut', { text: yaoName(y) }), level(y.level)), rule({ width: 210, drawn: !force }),
      h('div.mn-hp', {}, h('div', {}, life(y), xp.el), h('span', { text: `${Math.max(0, y.hp)}/${y.maxHp}` }), this.page && h('small.k-dim', { text: `再有 ${Math.max(1, left)} 点升级` }), stateTag(y)),
      h('p', {}, state ? [h('b', { text: state.name }), state.text] : [h('b', { text: s.habit.name }), s.habit.text]));
    this.puts({ species: y.id, level: y.level, mood: this.page && moodOf(y) === 'calm' ? 'happy' : moodOf(y), from: k < old ? -1 : 1 });
    if (this.page) return;
    if (this.held !== null) { this.hints(['E', k === this.held ? '放回去' : '放这儿', () => this.drop(this.at.party)], ['Esc', '算了', () => this.back()]); return; }
    const join = k >= party.length && party.length < PARTY_MAX;
    this.hints(['E', '看招式', () => this.enter()], join ? ['F', '叫它同行', () => this.join()] : this.all.length > 1 && ['X', '换位', () => this.lift()], ['Esc', '回去', () => this.back()]);
  }

  enter() { this.ctx.sfx('ui-ok'); this.page = 'member'; this.draw({ fresh: true }); this.ctx.game.figure?.hop?.(); }
  /** Takes the chosen one up: the next press puts it somewhere else. */
  lift() { this.ctx.sfx('ui-ok'); this.page = null; this.held = this.at.party; this.draw(); }
  drop(to) {
    const { party, home } = this.state, { held, ctx } = this;
    this.held = null;
    if (held === to) { ctx.sfx('ui-back'); this.draw(); return; }
    const now = trade(party, home, held, to);
    if (now < 0) { ctx.sfx('bump'); this.draw(); return; }
    this.at.party = now;
    ctx.sfx('ui-ok');
    this.changed();
  }

  member(y, i) {
    const { party } = this.state, { ctx } = this, away = i >= party.length, s = species(y.id);
    const says = h('p.mn-says.k-lit'), tell = (text) => () => { if (says.textContent !== text) says.textContent = text; };
    const bars = y.moves.map((id) => {
      const m = move(id);
      return h('button.b.mn-mv', { type: 'button', style: `--el:${element(m.element).bg}`, onfocus: tell(m.text), onclick: tell(m.text) }, h('span', { html: glyph(m.element ?? 'none') }),
        h('span', {}, h('span.nm', { text: m.name }), m.qi > 0 && h('span.cost', { 'aria-label': `${m.qi} 炁` }, Array.from({ length: m.qi }, () => h('i')))), h('span.kind', { text: KINDS[m.kind] ?? '' }));
    });
    for (const [at, id] of s.moves.filter(([l]) => l > y.level).sort((a, b) => a[0] - b[0])) bars.push(h('div.mn-mv.not', {}, ico('lock'), h('span.nm', { text: move(id).name }), h('span.kind', { text: `${at} 级学会` })));
    this.first = bars[0];
    tell(y.moves.length ? move(y.moves[0]).text : '')();
    const act = (sign, label, hint, onclick) => { this.keys[hint] = onclick; return strip({ label, lead: ico(sign), hint, onclick }); };
    this.look(i, true);
    this.hints(['Esc', '回去', () => this.back()]);
    const low = h('div.mn-low', {}, h('div.mn-skills', {}, h('div.mn-stats.k-lit', {}, [['攻', s.atk], ['御', s.def], ['身法', s.agi]].map(([n, v]) => h('div', {}, n, h('b', { text: v ?? '' })))), h('div.mn-moves.k-in', {}, bars.slice(0, 4))), says,
      h('div.mn-acts', {}, away ? act('party', '叫它同行', 'F', () => this.join()) : [i > 0 && act('up', '领头', 'Z', () => this.lead()), this.all.length > 1 && act('swap', '换位', 'X', () => this.lift()), party.length > 1 && act('home', '回观里', 'F', () => this.send())]));
    if (this.all.length > 1) this.stage.append(round({ sign: 'left', label: '上一只', cls: 'mn-turn.l', onclick: () => this.turn(-1) }), round({ sign: 'right', label: '下一只', cls: 'mn-turn.r', onclick: () => this.turn(1) }));
    return [this.stage, this.who, low];
  }

  lead() { const { party } = this.state, y = party[this.at.party]; reorder(party, this.at.party, 0); this.at.party = 0; this.ctx.sfx('ui-ok'); this.ctx.toast(`${yaoName(y)}走在最前面`, { kind: 'party', seconds: 1.6 }); this.changed(); }
  send() {
    const { party, home } = this.state, [y] = party.splice(this.at.party, 1);
    home.push(y);
    this.at.party = Math.min(this.at.party, party.length - 1);
    this.page = null;
    this.ctx.sfx('ui-ok');
    this.ctx.toast(`${yaoName(y)}回半山观歇着了`, { kind: 'party', seconds: 1.6 });
    this.changed();
  }
  join() {
    const { party, home } = this.state, { ctx } = this;
    if (party.length >= PARTY_MAX) { ctx.sfx('bump'); ctx.toast('随行满六只了，用换位和谁换一换', { kind: 'bad' }); return; }
    const [y] = home.splice(this.at.party - party.length, 1);
    party.push(y);
    this.at.party = party.length - 1;
    this.page = null;
    ctx.sfx('ui-ok');
    ctx.toast(`${yaoName(y)}跟上来了`, { kind: 'party', seconds: 1.6 });
    this.changed();
  }

  /** The party is another one now: the companion at the feet and the save follow. */
  changed() {
    const { game, hud } = this.ctx;
    game.companion?.refresh?.();
    hud.party(this.state.party);
    game.emit?.('party', this.state.party);
    this.draw();
    game.figure?.hop?.();
  }

  // ---------------------------------------------------------------- handbook

  book(fresh) {
    const { seen, caught } = this.state, ids = allSpecies(), known = (k) => !!(seen[k] || caught[k]);
    const id = this.at.book ??= ids.find((k) => caught[k]) ?? ids[0];
    this.turn = (d) => { const n = ids.length, i = ids.indexOf(this.at.book); this.ctx.sfx('ui-move'); this.read(ids[(i + d + n) % n]); if (this.page) this.draw(); };
    if (this.page) return this.leaf(id, ids);
    const cells = ids.map((k, n) => {
      const b = h(`button.b.mn-cell${known(k) ? '' : '.none'}`, { type: 'button', 'aria-label': known(k) ? species(k).name : '还没见过', onfocus: this.chooser(() => this.read(k)), onclick: () => { const open = this.again(k); this.read(k); if (open) this.unfold(); } },
        h('span.no', { text: String(n + 1).padStart(2, '0') }), pic(k, 58, { state: known(k) ? '' : 'shadow' }), h('span.nm.cut', { text: known(k) ? species(k).name : '？？？' }), caught[k] && seal('pact', { size: 17 }));
      if (k === id) this.first = b;
      return b;
    });
    const count = (test) => ids.filter(test).length;
    this.read(id, true);
    this.hints(['E', '细看', () => this.unfold()], ['Esc', '回去', () => this.back()]);
    return [this.stage, this.who, h('div.mn-low.mn-roll.k-scroll', {}, h('div.mn-count.k-lit', {}, h('span', {}, '见过', h('b', { text: count(known) })), h('span', {}, '立约', h('b', { text: count((k) => caught[k]) })), h('span', {}, '共', h('b', { text: ids.length }))), h(`div.mn-cells${fresh ? '.k-in' : ''}`, {}, cells))];
  }

  unfold() { this.ctx.sfx('ui-ok'); this.page = 'leaf'; this.draw({ fresh: true }); this.ctx.game.figure?.hop?.(); }

  /** This kind stands on the stage; one that was never met is a shape in the dark. */
  read(id, force = false) {
    const ids = allSpecies(), old = this.at.book;
    if (id === old && !force) return;
    this.at.book = id;
    const { seen, caught } = this.state, s = species(id), known = !!(seen[id] || caught[id]), where = haunts(id);
    this.who.replaceChildren(h('h2', {}, known && disc(s.element, 30), h('span.cut', { text: known ? s.name : '？？？' }), caught[id] && seal('pact', { size: 30 })), rule({ width: 180, drawn: !force }),
      h('p', {}, where ? [h('b', { text: known ? '常在' : '听说在' }), where] : known ? '野外遇不到它' : '还没有人说起过它'));
    this.puts({ species: id, level: 8, mood: this.page && caught[id] ? 'happy' : 'calm', unseen: !known, from: ids.indexOf(id) < ids.indexOf(old) ? -1 : 1 });
  }

  leaf(id, ids) {
    const { seen, caught } = this.state, s = species(id), known = !!(seen[id] || caught[id]), mine = !!caught[id];
    this.read(id, true);
    this.first = null;
    this.stage.append(round({ sign: 'left', label: '上一页', cls: 'mn-turn.l', onclick: () => this.turn(-1) }), round({ sign: 'right', label: '下一页', cls: 'mn-turn.r', onclick: () => this.turn(1) }));
    this.first = this.stage.lastChild;
    this.hints(['A', '上一页', null], ['D', '下一页', null], ['Esc', '合上', () => this.back()]);
    const text = known ? [h('p.mn-knack', {}, h('b', { text: s.habit.name }), s.habit.text), hair(), h('ul', {}, (mine ? s.book : s.book.slice(0, 1)).map((t) => h('li', { text: t }))), hair(), h('p.src', { text: mine ? s.source : '后面还有两句，和古书上怎么写它。立了约才看得到。' })]
      : [h('ul', {}, h('li', { text: '这一页还空着。' })), h('p.src', { text: '在路上见过一面，影子就会变清楚。' })];
    return [this.stage, this.who, h('div.mn-low.mn-text.k-pane.k-scroll', {}, text, h('p.src', { style: 'text-align:right;margin-top:4px', text: `第 ${ids.indexOf(id) + 1} 页，共 ${ids.length} 页` }))];
  }

  // ---------------------------------------------------------------- talismans

  talismans(fresh) {
    const s = this.state, ids = allTalismans(), id = this.at.talismans ??= ids.find((k) => s.talismans.includes(k)) ?? ids[0];
    this.take = strip({ label: '', main: true, hint: 'E', cls: 'mn-take', onclick: () => this.toggle(this.at.talismans) });
    this.takes = this.take.querySelector('.grow');
    this.cards = new Map(ids.map((k) => {
      const has = s.talismans.includes(k), b = h(`button.b.mn-card${has ? '' : '.not'}`, { type: 'button', 'aria-label': has ? talisman(k).name : '还没学会的符', onfocus: this.chooser(() => this.hold(k)), onclick: () => { const act = this.again(k); this.hold(k); if (act) this.toggle(k); } },
        slip(k, 46), h('small.cut', { text: has ? talisman(k).name : '？？？' }), h('span.ok', { html: icon('check') }));
      return [k, b];
    }));
    this.first = this.cards.get(id);
    this.full = h('span');
    this.hold(id, true);
    this.marks();
    this.hints(['Esc', '回去', () => this.back()]);
    return [this.stage, this.who, h('div.mn-low', {}, h('div.mn-count.k-lit', {}, this.full, h('span', { text: '立约用的黄符另算' })), h(`div.mn-hand${fresh ? '.k-in' : ''}`, {}, [...this.cards.values()]), this.take)];
  }

  /** This slip lies large on the stage. */
  hold(id, force = false) {
    if (id === this.at.talismans && !force) return;
    this.at.talismans = id;
    const has = this.state.talismans.includes(id), t = talisman(id);
    this.stage.replaceChildren(h(`div.mn-slip${has ? '' : '.not'}`, {}, slip(id, 196)));
    this.who.replaceChildren(h('h2', {}, h('span.cut', { text: has ? t.name : '还没学会' }), has && h('span.mn-cost', { 'aria-label': `${t.qi} 炁` }, Array.from({ length: t.qi }, () => h('i')))), rule({ width: 180, drawn: !force }),
      h('p', { text: has ? `${t.text}${t.limit ? `一场只能贴 ${t.limit} 次。` : ''}` : '路上总会有人教你。' }));
    this.puts(null);
    this.words();
  }
  words() {
    const { loadout, talismans: own } = this.state, id = this.at.talismans, has = own.includes(id), on = loadout.includes(id);
    this.take.setAttribute('aria-disabled', String(!has));
    this.take.classList.toggle('k-main', has && !on);
    this.takes.textContent = !has ? '还没学会' : on ? '放下它' : '带上它';
  }
  marks() {
    const { loadout } = this.state;
    for (const [k, b] of this.cards) { const on = loadout.includes(k); b.classList.toggle('on', on); b.setAttribute('aria-pressed', String(on)); }
    this.full.replaceChildren('带着', h('b', { text: `${loadout.length}/${SLOTS}` }));
  }
  toggle(id) {
    const s = this.state, { ctx } = this;
    if (!s.talismans.includes(id)) { ctx.sfx('bump'); ctx.toast('这道符还没学会', { kind: 'bad', seconds: 1.4 }); return; }
    const on = s.loadout.includes(id), out = !on && s.loadout.length >= SLOTS ? s.loadout[0] : null;
    s.loadout = toggleSlot(s.loadout, id);
    ctx.sfx(on ? 'ui-back' : 'ui-ok');
    if (out) ctx.toast(`只带三张：先放下${talisman(out).name}`, { kind: 'item', seconds: 1.8 });
    ctx.game.emit?.('loadout', s.loadout);
    this.marks();
    this.words();
  }

  // ---------------------------------------------------------------- settings

  settings(fresh) { this.turn = null; return settings(this, fresh); }
}
