// The rules of a battle as plain functions: no three.js, no DOM (docs/daoshi/contract.md, "数据与规则").
//
//   const state = startBattle({ kind: 'wild', me: { team, talismans: ['hu', 'lei'], paper: 5 }, foe: { team: [wild] }, seed });
//   while (!state.over) { const can = legal(state); for (const event of act(state, choice)) show(event); }
//
// A round: the foe's intent is known -> the player picks one talisman at most and one action -> talismans first, then by
// agility -> states tick, qi comes back, the fallen are replaced -> the next intent. Nothing misses, nothing is critical:
// legal() promises exactly the numbers that act() rolls. The player's team is changed in place (hp, states); the
// foe's is copied.
import { rng } from '../../modeler/math.js';
import { STATUS, effect, feederOf, feeds } from '../data/elements.js';
import { MOVES } from '../data/moves.js';
import { PAPER, TALISMANS } from '../data/talismans.js';
import { YAO, movesAt } from '../data/yao.js';
import { foePlan } from './ai.js';

/** Every number one may want to tune. */
export const RULES = {
  qiCap: 6, qiBack: 2, qiMe: 3, qiFoe: 2,
  own: 1.2, link: 1.25, guard: 0.5, wild: 0.8, roll: [0.92, 1.08],
  gentle: 0.85, // damage of a Taoist who goes easy on the player (ai 'gentle')
  mercy: 2, // a foe at most this many levels above cannot fell a fresh yaoguai of the player with one blow
  habit: { ember: 1.25, float: 0.6, shell: 0.5, egg: 0.65, grit: 0.12, gritMax: 4, lamp: 1.25, heavy: 0.25 }, // see HABITS
  catch: { hp: 0.8, state: 1.25, held: 1.5, fail: 0.05, min: 0.05, max: 0.95, grade: { ok: 1, good: 1.1, perfect: 1.2 } },
};

export const levelFactor = (level) => 0.5 + 0.05 * level;
export const maxHpAt = (id, level) => Math.round(YAO[id].hp * levelFactor(level));
export const active = (side) => side.team[side.active];
const other = (side) => (side === 'me' ? 'foe' : 'me');
const standing = (team) => team.some((y) => y.hp > 0);
const stateOf = (yao) => (yao.status ? STATUS[yao.status.kind] : null);
export const agility = (yao) => YAO[yao.id].agi * levelFactor(yao.level) * (stateOf(yao)?.agi ?? 1);
const isFree = (yao) => !stateOf(yao)?.bound;

// ------------------------------------------------------------------ yaoguai

let serial = 0;
/** A yaoguai as it is saved. uid: given, drawn from `rng`, or counted; addToTeam() keeps the uids of a save apart. */
export function createYao(id, level, { rng: r = null, uid = null } = {}) {
  const maxHp = maxHpAt(id, level);
  return { uid: uid ?? (r ? `${id}-${Math.floor(r() * 1e9).toString(36)}` : `${id}-${++serial}`), id, name: YAO[id].name, level, xp: 0, hp: maxHp, maxHp, moves: movesAt(id, level), status: null };
}
/** Full health and no state. */
export function heal(yao) { yao.hp = yao.maxHp; yao.status = null; return yao; }

// ------------------------------------------------------------------ habits

/** What a side remembers about one of its own in this fight (never saved): blows taken, whether its habit is used up. */
const notes = (side, y = active(side)) => (side.notes[y.uid] ??= { blows: 0, grit: 0, low: false, used: false });
/** Health and blows count for a habit from the next round on, so that a button never changes its number after the press. */
const settle = (state) => { for (const s of [state.me, state.foe]) for (const y of s.team) { const n = notes(s, y); n.low = y.hp < y.maxHp / 2; n.grit = Math.min(RULES.habit.gritMax, n.blows); } };

/**
 * The habits of the yaoguai (data/yao.js). on(state, side, its notes): at work now, for the screen; atk, taken: factors
 * for the damage of `move` that it deals or takes. Talismans do not care about any of it.
 */
export const HABITS = {
  ember: { on: (s, side, n) => n.low, atk: (s, side, n, m) => (n.low && m.element ? RULES.habit.ember : 1) },
  float: { on: () => false, taken: (s, side, n, m) => (m.element ? 1 : RULES.habit.float) },
  shell: { on: (s, side, n) => !n.used, taken: (s, side, n) => (n.used ? 1 : RULES.habit.shell) },
  shy: { on: () => false },
  egg: { on: (s) => s.turn % 2 === 0, taken: (s) => (s.turn % 2 ? 1 : RULES.habit.egg) },
  grit: { on: (s, side, n) => n.grit > 0, atk: (s, side, n) => 1 + RULES.habit.grit * n.grit },
  tug: { on: () => false },
  lamp: { on: (s, side) => badly(active(s[other(side)])), atk: (s, side) => (badly(active(s[other(side)])) ? RULES.habit.lamp : 1) },
  sprout: { on: (s, side, n) => n.used },
};
const badly = (y) => !!y.status && !stateOf(y).good;
const habitOf = (yao) => HABITS[YAO[yao.id].habit.kind];
/** The habit of the one in front of `side`: { kind, name, text, on, count }, for the screen. */
export function habit(state, side) {
  const s = state[side], y = active(s), n = notes(s, y), { kind, name, text } = YAO[y.id].habit;
  return { kind, name, text, on: !!HABITS[kind].on(state, side, n), count: kind === 'grit' ? n.grit : 0 };
}

// ------------------------------------------------------------------ damage

/** Damage of a move of side `from` on the active yaoguai opposite, unrounded, for a middle roll. */
function strength(state, from, move, link) {
  const to = other(from), a = active(state[from]), b = active(state[to]), sa = stateOf(a), sb = stateOf(b);
  const special = (habitOf(a).atk?.(state, from, notes(state[from], a), move) ?? 1) * (habitOf(b).taken?.(state, to, notes(state[to], b), move) ?? 1);
  return special * move.power * levelFactor(a.level) * (YAO[a.id].atk / YAO[b.id].def) * (move.element ? RULES.own : 1) * effect(move.element, YAO[b.id].element)
    * (link ? RULES.link : 1) * (sa?.atk ?? 1) * (sb?.taken ?? 1) * (from === 'foe' ? (state.kind === 'wild' ? RULES.wild : state.ai === 'gentle' ? RULES.gentle : 1) : 1);
}
/** Whether a side's next move of `element` is fed by its last one (or by the element of a 引气符). */
const linked = (side, element, yin = null) => !!element && !stateOf(active(side))?.mute && feeds(yin ?? side.link, element);

/** Whether the active yaoguai of `side` keeps its last point: the player's, fresh, against a foe of about its level. */
const spared = (state, side) => side === 'me' && active(state.me).hp === active(state.me).maxHp && active(state.foe).level - active(state.me).level <= RULES.mercy;

/** Expected damage range of a move, as a button shows it. `plan`: what else is chosen, { talisman, element }. */
export function forecast(state, from, move, { talisman = null, element = null, guarded = false } = {}) {
  if (!move.power) return [0, 0];
  const raw = strength(state, from, move, linked(state[from], move.element, talisman === 'yin' ? element ?? feederOf(move.element) : null)) * (guarded ? RULES.guard : 1);
  return RULES.roll.map((k) => Math.max(1, Math.round(raw * k)));
}

// ------------------------------------------------------------------ what one may do

const talismanSlots = (ids = []) => ids.filter((id) => TALISMANS[id]).map((id) => ({ id, left: TALISMANS[id].limit, ready: true }));

export function startBattle({ kind = 'wild', me, foe, opening = 'normal', seed = 1, sure = false }) {
  const r = rng(`battle:${seed}`);
  const foes = foe.team.map((y) => ({ ...y, moves: [...y.moves], status: null }));
  if (kind === 'duel') foes.forEach(heal);
  const side = (team, qi, o) => ({ team, active: Math.max(0, team.findIndex((y) => y.hp > 0)), qi, link: null, talismans: talismanSlots(o.talismans), paper: o.paper ?? 0, guard: false, held: 0, notes: {} });
  const state = {
    kind, turn: 1, over: null, needReplace: false, intent: null, plan: null, opening, sure, fails: 0, bare: 0, rng: r,
    ai: foe.ai ?? (kind === 'duel' ? 'duel' : YAO[foes[0].id].temper),
    first: opening === 'ambush' ? 'me' : opening === 'chased' ? 'foe' : null, // who moves first in the first round
    me: side(me.team, RULES.qiMe + (opening === 'ambush' ? 2 : 0), me),
    foe: side(foes, RULES.qiFoe + (opening === 'chased' ? 1 : 0), foe),
  };
  if (!standing(me.team)) state.over = 'lost';
  else think(state);
  return state;
}

/** The foe decides now and shows what kind of thing it will do. */
function think(state) {
  settle(state);
  const plan = state.plan = foePlan(state), move = MOVES[plan.move];
  state.intent = plan.switchTo !== undefined
    ? { element: null, weight: 'change', talisman: plan.talisman ?? null, switch: true }
    : { element: move.element, weight: move.kind === 'big' ? 'heavy' : move.kind === 'change' ? 'change' : 'light', talisman: plan.talisman ?? null, kind: move.kind };
}

/** What the shown intent would do to the one in front, or to number `index` coming in: [min, max], null when it is no blow. */
export function threat(state, { talisman = null, index = state.me.active } = {}) {
  const move = MOVES[state.plan?.move];
  if (state.over || !state.intent || !move?.power) return null;
  if (talisman === 'ding') return [0, 0];
  const { me } = state, was = me.active;
  me.active = index;
  const range = forecast(state, 'foe', move, { guarded: talisman === 'hu' });
  me.active = was;
  return range;
}

/** The chance of a pact if the seal were set down now. grade: how the talisman was drawn. */
export function catchChance(state, grade = 'ok') {
  if (state.sure) return 1;
  const c = RULES.catch, a = active(state.me), b = active(state.foe);
  const held = state.foe.held === state.turn - 1 && state.turn > 1 ? c.held : b.status && !stateOf(b).good ? c.state : 1;
  const level = Math.min(1.2, Math.max(0.7, 1 + 0.05 * (a.level - b.level)));
  const p = YAO[b.id].catch * held * (c.grade[grade] ?? 1) * level * (1 - c.hp * (b.hp / b.maxHp)) + c.fail * state.fails;
  return Math.min(c.max, Math.max(c.min, p));
}

/**
 * What the player may choose. `plan` ({ talisman, element }) asks for the case that this talisman is thrown as well: its
 * qi is gone, its 引气 counts. With a plan the `why` of a move says so when only the talisman makes it too expensive.
 */
export function legal(state, plan = {}) {
  const { me, foe } = state, a = active(me), b = active(foe), over = !!state.over, wait = over || state.needReplace;
  const cost = TALISMANS[plan.talisman]?.qi ?? 0, qi = me.qi - cost, stuck = over ? '已经结束了' : '先换一只上场';
  const guarded = foe.talismans.some((t) => t.id === 'hu') && state.intent?.talisman === 'hu';
  const moves = a.moves.map((id) => {
    const m = MOVES[id], ok = !wait && m.qi <= qi;
    const link = linked(me, m.element, plan.talisman === 'yin' ? plan.element ?? feederOf(m.element) : null);
    return { id, qi: m.qi, ok, why: ok ? '' : wait ? stuck : m.qi <= me.qi ? '贴了符，炁就不够了' : '炁不够', damage: forecast(state, 'me', m, { ...plan, guarded }), effect: m.power ? effect(m.element, YAO[b.id].element) : 1, link };
  });
  const talismans = me.talismans.map((t) => {
    const d = TALISMANS[t.id];
    const why = wait ? stuck : t.left === 0 ? '这一场用完了' : !t.ready ? '歇一回合再用' : d.qi > me.qi ? '炁不够' : t.id === 'chun' && a.hp === a.maxHp ? '气血是满的' : '';
    return { id: t.id, ok: !why, why };
  });
  const bound = !wait && !isFree(a);
  const switches = over || bound ? [] : me.team.map((y, i) => i).filter((i) => i !== me.active && me.team[i].hp > 0);
  const price = state.sure ? 0 : PAPER.qi;
  const noCatch = wait ? stuck : state.kind !== 'wild' ? '这是别家的伙伴' : me.paper < 1 && !state.sure ? '黄符用完了' : qi < price ? '炁不够' : '';
  const quick = agility(a) >= agility(b);
  return {
    moves, talismans, switches,
    catch: { ok: !noCatch, why: noCatch, chance: state.kind === 'wild' ? catchChance(state) : 0 },
    threat: wait ? null : threat(state, plan),
    flee: { ok: !wait && !bound, why: wait ? stuck : bound ? '被缠住了' : state.kind === 'duel' ? '认输' : quick ? '跑得掉' : '会先挨一下', cost: state.kind === 'duel' || quick ? 0 : 1 },
  };
}

// ------------------------------------------------------------------ one round

/**
 * Plays one round (or puts the next one in after a fall) and returns what happened, in order. A choice that is not legal
 * is mended rather than refused: a talisman that cannot be paid stays in the bag, a move that cannot be paid becomes the
 * plain hit.
 */
export function act(state, choice) {
  const events = [], push = (type, side, more) => { events.push({ type, side, ...more }); };
  if (state.over) return events;
  const { me, foe } = state, action = choice?.action ?? { type: 'move' };

  const enter = (side, index, type) => { state[side].active = index; push(type, side, { index }); };
  const finish = (outcome) => { state.over = outcome; state.needReplace = false; state.intent = null; push('over', 'me', { outcome }); return events; };
  const qiNow = () => push('qi', 'me', { me: me.qi, foe: foe.qi });
  const hurt = (side, raw, info) => { // `side` is hit
    const y = active(state[side]), shield = state[side].guard ? RULES.guard : 1, full = Math.max(1, Math.round(raw * shield));
    const saved = full >= y.hp && spared(state, side), amount = Math.min(full, saved ? y.hp - 1 : y.hp);
    y.hp -= amount;
    push('damage', side, { amount, effect: info.effect ?? 1, link: !!info.link, guarded: shield < 1, ...(info.soft && { soft: info.soft }), ...(info.hard && { hard: info.hard }), hp: y.hp, maxHp: y.maxHp });
    if (saved) push('text', side, { text: `${y.name}咬牙撑住了！` });
    if (y.hp <= 0) { y.status = null; push('faint', side); }
    return amount;
  };
  const afflict = (side, kind, turns = STATUS[kind].turns) => { const y = active(state[side]); y.status = { kind, turns }; push('status', side, { kind }); };
  const cure = (side, amount) => {
    const y = active(state[side]), before = y.hp;
    y.hp = Math.min(y.maxHp, y.hp + Math.round(amount));
    push('heal', side, { amount: y.hp - before, hp: y.hp, maxHp: y.maxHp });
  };
  const swing = (side, id) => {
    const s = state[side], y = active(s), target = other(side);
    if (y.hp <= 0 || active(state[target]).hp <= 0) return;
    if (s.stunned) { push('stunned', side); return; }
    let move = MOVES[y.moves.includes(id) ? id : y.moves[0]];
    if (move.qi > s.qi) move = MOVES[y.moves[0]];
    s.qi -= move.qi;
    push('move', side, { id: move.id, kind: move.kind, element: move.element });
    if (move.qi) qiNow();
    if (move.power) {
      const link = linked(s, move.element), t = state[target], b = active(t), n = notes(t, b), { kind, name } = YAO[b.id].habit, soft = (HABITS[kind].taken?.(state, target, n, move) ?? 1) < 1, hard = (habitOf(y).atk?.(state, side, notes(s, y), move) ?? 1) > 1;
      const open = !state[target].guard;
      const amount = hurt(target, strength(state, side, move, link) * state.rng.range(...RULES.roll), { effect: effect(move.element, YAO[b.id].element), link, soft: soft && name, hard: hard && YAO[y.id].habit.name });
      if (side === 'foe' && move.kind === 'big' && open) state.bare++; // for the advice after a lost fight
      n.blows++;
      // How they take it.
      if (b.hp > 0) {
        const say = (text) => push('habit', target, { kind, text: `${b.name}${text}` });
        if (kind === 'ember' && !n.used && b.hp < b.maxHp / 2) { n.used = true; say('肚子里的火蹿起来了'); }
        else if (kind === 'shell' && !n.used) { n.used = true; say('的杯子“当”地响了一声'); }
        else if (kind === 'grit' && n.blows <= RULES.habit.gritMax) say(['更犟了', '更更犟了', '犟得冒烟了', '犟到顶了'][n.blows - 1]);
        else if (kind === 'shy' && !b.status && amount >= b.maxHp * RULES.habit.heavy) { afflict(target, '稳', 2); say('羞得捂紧了脸'); }
      }
      if (YAO[y.id].habit.kind === 'tug' && move.kind === 'hit' && t.qi > 0) { t.qi--; s.qi = Math.min(RULES.qiCap, s.qi + 1); push('habit', side, { kind: 'tug', text: `${y.name}拽走了一点炁` }); qiNow(); }
    }
    const mute = stateOf(y)?.mute;
    if (move.element && !mute && s.link !== move.element) { s.link = move.element; push('link', side, { element: move.element }); }
    if (move.heal) { cure(side, y.maxHp * move.heal); if (y.status && !stateOf(y).good) { y.status = null; push('statusEnd', side); } }
    if (move.self) afflict(side, move.self);
    if (move.status && active(state[target]).hp > 0 && state.rng.chance(move.chance)) afflict(target, move.status);
  };

  // ---- somebody fell: the free replacement is a step of its own
  if (state.needReplace) {
    let index = action.index;
    if (!(me.team[index]?.hp > 0)) index = me.team.findIndex((y) => y.hp > 0);
    enter('me', index, 'next');
    state.needReplace = false;
    think(state);
    return events;
  }

  push('turn', 'me', { turn: state.turn });
  // ---- talismans: guards first, then the player's, then the foe's
  const throwing = [];
  const pick = (side, id, spare) => {
    const slot = state[side].talismans.find((t) => t.id === id), d = TALISMANS[id];
    if (slot && slot.ready && slot.left !== 0 && d.qi + spare <= state[side].qi) throwing.push({ side, slot, d });
  };
  const wanted = action.type === 'move' ? MOVES[action.id]?.qi ?? 0 : action.type === 'catch' && !state.sure ? PAPER.qi : 0;
  if (choice?.talisman) pick('me', choice.talisman, wanted <= me.qi ? wanted : 0);
  const { plan } = state;
  if (plan.talisman) pick('foe', plan.talisman, 0);
  throwing.sort((a, b) => (b.d.id === 'hu') - (a.d.id === 'hu'));
  for (const { side, slot, d } of throwing) {
    const s = state[side], target = other(side);
    if (active(state[target]).hp <= 0) continue;
    s.qi -= d.qi;
    if (slot.left !== null) slot.left--;
    slot.used = state.turn;
    push('talisman', side, { id: d.id });
    qiNow();
    if (d.id === 'hu') { s.guard = true; push('guard', side); }
    else if (d.id === 'lei') hurt(target, d.power * levelFactor(active(s).level), {});
    else if (d.id === 'ding') { state[target].stunned = true; state[target].held = state.turn; }
    else if (d.id === 'chun') cure(side, active(s).maxHp * d.heal);
    else if (d.id === 'yin') { s.link = (feederOf(choice.element) ? choice.element : null) ?? feederOf(MOVES[action.id]?.element) ?? feederOf(YAO[active(s).id].element); push('link', side, { element: s.link }); }
  }

  // ---- what is not a blow comes first
  const mine = action.type === 'move' ? action.id : null;
  if (action.type === 'switch' && active(foe).hp > 0 && isFree(active(me)) && action.index !== me.active && me.team[action.index]?.hp > 0) {
    leave(active(me));
    enter('me', action.index, 'switch');
  } else if (action.type === 'catch' && state.kind === 'wild' && active(foe).hp > 0 && (state.sure || (me.paper > 0 && me.qi >= PAPER.qi))) {
    if (me.paper > 0) me.paper--;
    if (!state.sure) { me.qi -= PAPER.qi; qiNow(); }
    const chance = catchChance(state, action.grade), ok = state.rng() < chance;
    push('catchTry', 'me', { chance, grade: action.grade ?? 'ok', ok });
    if (ok) {
      const y = active(foe);
      y.status = null;
      push('caught', 'me', { yao: y });
      return finish('caught');
    }
    state.fails++;
    me.guard = true; // the one in front covers the Taoist
    push('guard', 'me');
  } else if (action.type === 'flee' && isFree(active(me)) && active(foe).hp > 0) {
    if (state.kind === 'duel') { push('flee', 'me', { ok: true }); return finish('lost'); }
    if (agility(active(me)) < agility(active(foe)) && plan.move) swing('foe', plan.move);
    push('flee', 'me', { ok: true });
    return finish(standing(me.team) ? 'fled' : 'lost');
  }
  let theirs = plan.move ?? null;
  if (plan.switchTo !== undefined && active(foe).hp > 0 && !foe.stunned && isFree(active(foe)) && foe.team[plan.switchTo]?.hp > 0) {
    leave(active(foe));
    enter('foe', plan.switchTo, 'switch');
    theirs = null;
  } else if (plan.switchTo !== undefined) { theirs = null; if (foe.stunned && active(foe).hp > 0) push('stunned', 'foe'); }

  // ---- blows by agility
  const lead = (state.turn === 1 && state.first) || (() => { const d = agility(active(me)) - agility(active(foe)); return d > 0 || (d === 0 && state.rng() < 0.5) ? 'me' : 'foe'; })();
  for (const side of [lead, other(lead)]) {
    const id = side === 'me' ? mine : theirs;
    if (id !== null) swing(side, id);
  }

  // ---- end of the round
  for (const side of ['me', 'foe']) {
    const s = state[side], y = active(s), st = stateOf(y);
    if (y.hp <= 0 || !st) continue;
    if (st.tick) {
      const amount = Math.min(y.hp, Math.max(1, Math.round(y.maxHp * st.tick)));
      y.hp -= amount;
      push('tick', side, { amount, hp: y.hp, maxHp: y.maxHp });
      if (y.hp <= 0) { y.status = null; push('faint', side); continue; }
    }
    s.short = st.qi ?? 0;
    if (--y.status.turns <= 0) { y.status = null; push('statusEnd', side); }
  }
  for (const side of ['me', 'foe']) { // after the round, so that its blow never hurts more than announced
    const s = state[side], y = active(s), n = notes(s, y);
    if (YAO[y.id].habit.kind === 'sprout' && !n.used && y.hp > 0 && y.hp < y.maxHp / 2) { n.used = true; afflict(side, '旺', 3); push('habit', side, { kind: 'sprout', text: `${y.name}一看青苗歪了，急了！` }); }
  }
  const lost = !standing(me.team), won = !standing(foe.team);
  if (won) return finish('win');
  if (lost) return finish('lost');
  for (const side of ['me', 'foe']) {
    const s = state[side];
    s.qi = Math.min(RULES.qiCap, s.qi + RULES.qiBack - (s.short ?? 0));
    s.guard = s.stunned = false;
    s.short = 0;
    for (const t of s.talismans) t.ready = !(TALISMANS[t.id].pause && t.used === state.turn);
  }
  qiNow();
  state.turn++;
  if (active(foe).hp <= 0) enter('foe', foe.team.findIndex((y) => y.hp > 0), 'next');
  if (active(me).hp <= 0) { state.needReplace = true; state.intent = null; } else think(state);
  return events;
}

/** A yaoguai that steps back shakes its state off. */
const leave = (yao) => { yao.status = null; };
