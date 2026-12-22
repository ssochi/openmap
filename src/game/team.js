// What stays after a battle: experience, new moves, growing up, and who travels along.
import { YAO, movesAt } from './data/yao.js';
import { heal, maxHpAt } from './battle/rules.js';

export const TEAM_MAX = 6;
const SOFT_CAP = 12, BENCH = 0.7, REST = 0.2;

/** Experience to go from `level` to the next one. */
export const need = (level) => 10 + 6 * level;

/** What one beaten (or befriended) foe is worth to a yaoguai of `level`. */
export function xpFor(foe, level, kind = 'wild') {
  const gap = Math.min(1.5, Math.max(0.25, 1 + 0.15 * (foe.level - level)));
  return (6 + 2 * foe.level) * (kind === 'duel' ? 1.5 : 1) * gap * (level >= SOFT_CAP ? 0.25 : 1);
}

/**
 * After a won battle or a pact: experience for the whole team (fought: indices that stood in front; the others get 70 %),
 * levels and moves. Everybody also gets a fifth of their health back and shakes off their state.
 */
export function gainXp(team, foes, { fought = [], kind = 'wild' } = {}) {
  return team.map((yao, i) => {
    const from = yao.level, known = new Set(yao.moves), share = fought.includes(i) ? 1 : BENCH;
    const gained = Math.max(1, Math.round(foes.reduce((n, foe) => n + xpFor(foe, from, kind), 0) * share));
    yao.xp += gained;
    while (yao.xp >= need(yao.level)) { yao.xp -= need(yao.level); yao.level++; }
    if (yao.level !== from) grow(yao);
    yao.hp = Math.min(yao.maxHp, yao.hp + Math.round(yao.maxHp * REST));
    yao.status = null;
    return { uid: yao.uid, gained, from, to: yao.level, learned: yao.moves.filter((id) => !known.has(id)) };
  });
}

/** Health and moves of the level it has now; what it lost in the fight stays lost. */
function grow(yao) {
  const maxHp = maxHpAt(yao.id, yao.level);
  yao.hp = Math.max(0, yao.hp + maxHp - yao.maxHp);
  yao.maxHp = maxHp;
  yao.moves = movesAt(yao.id, yao.level);
}

/** Old enough, and the flag of the story is set (灶蹦: flags.mancang, the seal of the hall). */
export function canEvolve(yao, flags = {}) {
  const e = YAO[yao.id].evolve;
  return !!e && yao.level >= e.level && !!flags[e.flag];
}
/** Grows up: new form, new moves, full health. A name of its own stays. */
export function evolve(yao) {
  const e = YAO[yao.id].evolve;
  if (!e) return yao;
  if (yao.name === YAO[yao.id].name) yao.name = YAO[e.to].name;
  yao.id = e.to;
  grow(yao);
  return heal(yao);
}

/** Tea in a pavilion: everybody is well again. */
export function restore(team) { team.forEach(heal); return team; }

/** A new companion: walks along while there is room, else goes home to the temple. Marks it as seen and caught. */
export function addToTeam(state, yao) {
  const all = [...state.party, ...(state.home ??= [])];
  if (all.some((y) => y.uid === yao.uid)) { let n = 2; while (all.some((y) => y.uid === `${yao.uid}.${n}`)) n++; yao.uid = `${yao.uid}.${n}`; }
  (state.seen ??= {})[yao.id] = (state.caught ??= {})[yao.id] = true;
  const place = state.party.length < TEAM_MAX ? 'team' : 'home';
  state[place === 'team' ? 'party' : 'home'].push(yao);
  return place;
}
