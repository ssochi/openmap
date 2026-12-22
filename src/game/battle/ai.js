// Who decides in a battle: foePlan() for wild yaoguai (by temper) and other Taoists, autoPlay() for a simulated player
// (tools/game-balance.mjs, tests, demo battles). Both only look at what a person at the table could see.
import { STATUS, effect } from '../data/elements.js';
import { MOVES } from '../data/moves.js';
import { TALISMANS } from '../data/talismans.js';
import { YAO } from '../data/yao.js';
import { active, agility, forecast, legal, levelFactor } from './rules.js';

const mean = ([a, b]) => (a + b) / 2;
const sum = (list, f) => list.reduce((n, v) => n + f(v), 0);

/** Picks from [value, weight] pairs. */
function draw(r, pairs) {
  let k = r() * sum(pairs, ([, w]) => w);
  for (const [value, w] of pairs) if ((k -= w) <= 0) return value;
  return pairs[pairs.length - 1][0];
}

// How a wild yaoguai likes to fight: weights of its moves by kind. One that is afraid holds back, a fierce one never does.
const TEMPERS = {
  shy: { hit: 3, small: 3, big: 1.5, change: 1.5 },
  curious: { hit: 1.5, small: 4, big: 2.5, change: 1.5 },
  fierce: { hit: 0.6, small: 3, big: 9, change: 0.8 },
};

// ... and what a kind makes of its habit (data/yao.js): factors for those weights.
const QUIRKS = {
  weishan: () => ({ change: 1.4 }),
  jieke: ({ target }) => ({ change: target.status ? 1 : 2 }),
  wulian: ({ y }) => ({ change: y.hp < y.maxHp * 0.7 ? 2.4 : 1.2, hit: 0.7 }),
  dingdang: ({ state }) => (state.turn % 2 ? { big: 1.8 } : { change: 2.5, big: 0.4 }), // rings when it is open, tinkers when it is shut
  juedun: ({ state }) => ({ big: state.turn > 1 ? 1.6 : 0.6, small: state.turn > 1 ? 0.7 : 2 }), // paws first
  dengdengta: ({ state }) => ({ hit: state.me.qi >= 3 ? 7 : 1 }), // goes for the sleeve when there is something in it
  dudeng: ({ target }) => (target.status ? { big: 2, small: 1.5, change: 0.2 } : { change: 3 }), // blinds, then pecks
};

/** What the foe will do this round: { move, talisman?, switchTo? }. state.ai: a temper, 'duel', or 'gentle' (a duel after
 * the player lost it twice: no talismans, no changes, slips now and then). */
export function foePlan(state) {
  return TEMPERS[state.ai] ? { move: wildMove(state, TEMPERS[state.ai]) } : duelPlan(state);
}

/** Whether a change move makes sense now. */
function useful(move, self, target) {
  if (move.heal) return self.hp < self.maxHp * 0.55;
  if (move.self) return !self.status || !STATUS[self.status.kind].good;
  return target.status?.kind !== move.status;
}

function wildMove(state, taste) {
  const y = active(state.foe), target = active(state.me), quirk = QUIRKS[y.id]?.({ state, y, target }) ?? {};
  const pairs = y.moves.map((id) => MOVES[id]).filter((m) => m.qi <= state.foe.qi && (m.kind !== 'change' || useful(m, y, target)))
    .map((m) => [m.id, (m.kind === 'change' && state.turn > 4 ? 0.3 : taste[m.kind]) * (quirk[m.kind] ?? 1)]);
  return draw(state.rng, pairs);
}

/** Good and bad of standing opposite: what one's own element does, less what the other's does. */
const matchup = (a, b) => effect(YAO[a.id].element, YAO[b.id].element) - effect(YAO[b.id].element, YAO[a.id].element);

/**
 * Another Taoist: strikes as hard as the qi allows, sometimes saves up, uses the change move early, guards against a
 * blow that is coming, and steps out of a bad pairing once in a while. The last in the line is kept for the end.
 */
function duelPlan(state) {
  const { foe, me, rng: r } = state, gentle = state.ai === 'gentle', y = active(foe), target = active(me);
  const bench = foe.team.map((_, i) => i).filter((i) => i !== foe.active && i !== foe.team.length - 1 && foe.team[i].hp > 0);
  if (!gentle && bench.length && !STATUS[y.status?.kind]?.bound && matchup(y, target) < -0.3 && y.hp > y.maxHp * 0.4 && state.turn - (foe.moved ?? -9) > 3) {
    const best = bench.sort((a, b) => matchup(foe.team[b], target) - matchup(foe.team[a], target))[0];
    if (matchup(foe.team[best], target) > matchup(y, target) + 0.4 && r.chance(0.6)) { foe.moved = state.turn; return { switchTo: best }; }
  }
  const threat = Math.max(...target.moves.map((id) => MOVES[id]).filter((m) => m.qi <= me.qi).map((m) => mean(forecast(state, 'me', m))));
  const hu = foe.talismans.find((t) => t.id === 'hu' && t.ready), chun = foe.talismans.find((t) => t.id === 'chun' && t.left > 0);
  let talisman = null, { qi } = foe;
  if (gentle) talisman = null;
  else if (chun && qi >= 2 && y.hp < y.maxHp * 0.4) talisman = 'chun';
  else if (hu && qi >= 1 && (threat > y.maxHp * 0.3 || threat >= y.hp)) talisman = 'hu';
  if (talisman) qi -= TALISMANS[talisman].qi;
  const can = y.moves.map((id) => MOVES[id]).filter((m) => m.qi <= qi), blow = (m) => Math.min(target.hp, mean(forecast(state, 'foe', m)));
  const sure = can.filter((m) => m.power && forecast(state, 'foe', m)[0] >= target.hp).sort((a, b) => a.qi - b.qi)[0];
  if (sure) return { move: sure.id, talisman };
  const change = can.find((m) => m.kind === 'change' && useful(m, y, target) && !(m.self && y.hp < y.maxHp * 0.5) && !(m.heal && foe.rested >= 1));
  if (change && target.hp > target.maxHp * 0.35 && r.chance(change.heal ? 0.7 : 0.35)) { if (change.heal) foe.rested = 1; return { move: change.id, talisman }; }
  const best = can.filter((m) => m.power).sort((a, b) => blow(b) - blow(a));
  return { move: best[best.length > 1 && r.chance(gentle ? 0.4 : 0.12) ? 1 : 0].id, talisman };
}

/**
 * Plays for the player like somebody who reads the buttons: compares what each talisman and move would give and take
 * this round. skill 1: uses everything; 0.5: a relaxed player, who guards against heavy blows but forgets to change places
 * and to save qi; 0.25: the first evening: the biggest number, and the guard talisman when a heavy blow is announced (mostly);
 * 0: always the button with the biggest number, no talismans. slip: share of rounds in which the
 * second-best idea is taken. wantCatch: goes for a pact instead of a win.
 */
export function autoPlay(state, { skill = 1, slip = skill < 1 ? 0.25 : 0.12, wantCatch = false, rng: r = state.rng } = {}) {
  const { me, foe, intent } = state, a = active(me), b = active(foe), can = legal(state);
  if (state.needReplace) {
    const index = can.switches.sort((i, j) => value(me.team[j], b) - value(me.team[i], b))[0];
    return { action: { type: 'replace', index } };
  }
  if (skill < 0.5) {
    const talisman = skill && intent.weight === 'heavy' && can.talismans.some((t) => t.id === 'hu' && t.ok) && r.chance(0.7) ? 'hu' : undefined;
    const best = legal(state, { talisman }).moves.filter((m) => m.ok).sort((m, n) => mean(n.damage) - mean(m.damage))[0];
    return { talisman, action: { type: 'move', id: best.id } };
  }
  const pact = () => ({ action: { type: 'catch', grade: r.pick(['ok', 'good', 'good', 'perfect']) } });
  if (wantCatch && can.catch.ok && (can.catch.chance > 0.42 || b.hp < b.maxHp * 0.4)) return pact();
  // What the shown intent would do to somebody: the foe's own moves are known after a look at the handbook.
  const kind = { light: 'small', heavy: 'big' }[intent.weight], blow = b.moves.map((id) => MOVES[id]).find((m) => (intent.element ? m.kind === kind : m.kind === 'hit'));
  const swap = me.active, takenBy = (i) => { me.active = i; const d = intent.weight === 'change' || !blow ? 0 : mean(forecast(state, 'foe', blow)); me.active = swap; return d / me.team[i].hp; };
  const ideas = [], pay = skill < 1 ? 0.03 : 0.07, bySelf = takenBy(swap), fast = agility(a) >= agility(b);
  const consider = (score, choice) => ideas.push([score, choice]);
  for (const t of [null, ...can.talismans.filter((x) => x.ok).map((x) => x.id)]) {
    const d = t ? TALISMANS[t] : null, left = me.qi - (d?.qi ?? 0);
    const extra = -(d?.qi ?? 0) * pay, lei = t === 'lei' ? d.power * levelFactor(a.level) : 0;
    const soften = t === 'hu' ? 0.5 : t === 'ding' ? 0 : 1, more = t === 'chun' ? Math.min(0.3, 1 - a.hp / a.maxHp) * (a.hp / a.maxHp < 0.6 ? 1.2 : 0.4) : 0;
    const planned = legal(state, { talisman: t });
    for (const m of planned.moves) {
      if (!m.ok) continue;
      const move = MOVES[m.id], hits = mean(m.damage) + lei, kills = m.damage[0] + lei >= b.hp;
      if (wantCatch && kills) continue;
      const taken = kills && (fast || lei >= b.hp) ? 0 : Math.min(1.3, bySelf * soften);
      const odd = move.kind === 'change' ? (useful(move, a, b) ? (b.hp > b.maxHp * 0.6 && a.hp > a.maxHp * 0.55 ? 0.24 : 0.05) + (move.heal ? move.heal * (a.hp / a.maxHp < 0.5 ? 1.3 : 0.2) : 0) : -1) : 0;
      consider(Math.min(1, hits / b.hp) + (kills ? 0.35 : 0) - taken * 0.8 - (taken >= 1 ? 0.3 : 0) + odd + more + extra - move.qi * pay, { talisman: t ?? undefined, action: { type: 'move', id: m.id } });
    }
    if (left < 0) continue;
    for (const i of skill < 1 ? [] : can.switches) {
      const gain = value(me.team[i], b) - value(a, b);
      if (gain > 0.2) consider(gain * 0.75 - Math.min(1.2, takenBy(i) * soften) * 0.8 + extra - 0.05, { talisman: t ?? undefined, action: { type: 'switch', index: i } });
    }
  }
  if (!ideas.length) return can.catch.ok ? pact() : { action: { type: 'move', id: a.moves[0] } }; // every blow would fell it
  ideas.sort((x, y) => y[0] - x[0]);
  return ideas[ideas.length > 1 && r.chance(slip) ? 1 : 0][1];
}

/** How well a yaoguai would do against another: pairing, health, level. */
const value = (y, foe) => matchup(y, foe) * 0.9 + 0.5 * (y.hp / y.maxHp) + 0.05 * (y.level - foe.level);
