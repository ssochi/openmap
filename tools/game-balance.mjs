#!/usr/bin/env node
// Plays the battles of 道士下山 thousands of times and prints how they go (docs/daoshi/design.md, section 6).
//
//   node tools/game-balance.mjs [hall wild duels catch journey] [--n 2000]
//
// The player is autoPlay() of src/game/battle/ai.js: reads the buttons and the intent, takes the second-best idea now and
// then. It is not a person; the numbers compare variants. Seeds are fixed: same rules, same numbers.
import { rng } from '../src/modeler/math.js';
import { REGIONS } from '../src/game/data/places.js';
import { act, createYao, heal, startBattle } from '../src/game/battle/rules.js';
import { autoPlay } from '../src/game/battle/ai.js';
import { addToTeam, canEvolve, evolve, gainXp, restore } from '../src/game/team.js';

export const KIT = ['hu', 'lei', 'ding'];
/** The Taoists of the first chapter, in the order they send their companions. */
export const DUELS = {
  丁小鹤: { team: [['weishan', 5]], talismans: [] },
  马尚道: { team: [['dingdang', 7]], talismans: ['hu'] },
  祝云手: { team: [['wulian', 7]], talismans: ['hu'] },
  陆小满: { team: [['dingdang', 7], ['jieke', 8]], talismans: ['hu'] },
  高粱: { team: [['wulian', 8], ['dingdang', 8]], talismans: ['hu'] },
  田穗: { team: [['wulian', 8], ['dingdang', 8], ['suisui', 10]], talismans: ['hu'] },
};
export const make = (list) => list.map(([id, level]) => createYao(id, level));

/** One battle to its end. Returns { outcome, turns, left (health of the team, 0..1), papers, state, fought }. */
export function play({ kind, team, foe, talismans = KIT, paper = 10, opening, seed, policy = {}, sure = false }) {
  const state = startBattle({ kind, me: { team, talismans, paper }, foe, opening, seed, sure }), fought = new Set([state.me.active]);
  let steps = 0;
  while (!state.over && ++steps < 200) { act(state, autoPlay(state, policy)); fought.add(state.me.active); }
  const left = team.reduce((n, y) => n + y.hp / y.maxHp, 0) / team.length;
  return { outcome: state.over ?? 'endless', turns: state.turn, left, papers: paper - state.me.paper, state, fought: [...fought] };
}

/** Plays a battle n times: { win, turns, left, papers }. */
export function rate({ kind = 'duel', party, foe, n = 500, seed = 1, ...rest }) {
  const sum = { win: 0, turns: 0, left: 0, papers: 0, long: 0 };
  for (let i = 0; i < n; i++) {
    const r = play({ kind, team: make(party), foe: { ...foe, team: make(foe.team) }, seed: `${seed}:${i}`, ...rest });
    if (r.outcome === 'win' || r.outcome === 'caught') sum.win++;
    sum.turns += r.turns; sum.left += r.left; sum.papers += r.papers; sum.long = Math.max(sum.long, r.turns);
  }
  for (const k of ['win', 'turns', 'left', 'papers']) sum[k] /= n;
  return sum;
}

/** A wild one of a region, drawn as the field does it. */
const wildOf = (region, r) => {
  let k = r();
  const [id, , from, to] = region.kinds.find(([, share]) => (k -= share) <= 0) ?? region.kinds[0];
  return [id, r.int(from, to)];
};

/**
 * The first chapter as somebody plays it who catches what is new and walks past the rest. `extra`: how many more wild fights; skill: see autoPlay().
 * Returns levels at the door of the hall, lost battles, and how both battles of the hall went.
 */
export function journey(seed, { extra = 3, hall = true, skill = 1 } = {}) {
  const r = rng(`journey:${seed}`), save = { party: [createYao('zaobeng', 5)], home: [] }, flags = {}, log = [];
  let lost = 0, papers = 0, k = 0;
  const three = (foe) => [...save.party].sort((a, b) => b.level - a.level || b.hp - a.hp).slice(0, 3).sort((a, b) => (b.id === foe) - (a.id === foe));
  const fight = (kind, foe, o = {}) => {
    if (save.party.reduce((n, y) => n + y.hp / y.maxHp, 0) < save.party.length * 0.45) restore(save.party); // a pavilion is never far
    const lead = o.lead && save.party.findIndex((y) => y.id === o.lead);
    if (lead > 0) save.party.unshift(...save.party.splice(lead, 1));
    const team = kind === 'duel' ? three(o.lead) : save.party;
    const seed2 = `${seed}:${k++}`;
    const res = play({ kind, team, foe: { talismans: [], ...foe, team: make(foe.team) }, seed: seed2, talismans: o.talismans ?? KIT, opening: o.opening, sure: o.sure, policy: { wantCatch: !!o.want, skill } });
    papers += res.papers;
    if (res.outcome === 'lost') { lost++; restore(save.party); return res; }
    const fought = save.party.map((y, i) => (res.fought.some((f) => team[f] === y) ? i : -1)).filter((i) => i >= 0);
    gainXp(save.party, res.state.foe.team, { fought, kind });
    if (res.outcome === 'caught') addToTeam(save, res.state.foe.team[0]);
    log.push([foe.team.map((t) => t.join('')).join('+'), res.outcome, res.turns, save.party.map((y) => y.level).join('/')]);
    return res;
  };
  const wild = (id, want) => { const region = REGIONS.find((q) => q.id === id); for (let i = 0; ; i++) { const w = wildOf(region, r); if (!want || w[0] === want || i > 40) return { team: [w] }; } };
  const start = ['hu', 'lei'];
  fight('wild', { team: [['weishan', 3]] }, { talismans: start });
  fight('wild', { team: [['weishan', 3]] }, { talismans: start, want: true, sure: true });
  fight('wild', wild('pine'), { talismans: start });
  fight('duel', DUELS.丁小鹤, { talismans: start });
  restore(save.party);
  fight('wild', wild('meadow', 'jieke'), { talismans: start, want: true });
  fight('wild', wild('meadow', 'juedun'), { talismans: start, opening: 'chased', lead: 'weishan' });
  fight('wild', wild('bamboo'), { talismans: start });
  for (let i = 0; i < extra; i++) fight('wild', wild(r.pick(['tea', 'quarry', 'upstream', 'bamboo'])));
  fight('wild', wild('quarry', 'dingdang'), { want: true });
  if (extra > 1) fight('duel', DUELS.马尚道, { lead: 'zaobeng' });
  fight('duel', DUELS.陆小满, { lead: 'zaobeng' });
  restore(save.party);
  const levels = save.party.map((y) => [y.id, y.level]), before = lost;
  const out = { levels, lost, papers, log };
  if (!hall) return out;
  let tries = 0, res;
  do { restore(save.party); tries++; } while (fight('duel', DUELS.高粱, { lead: 'weishan' }).outcome === 'lost' && tries < 9);
  out.helper = tries; out.first = null;
  tries = 0;
  do { restore(save.party); tries++; res = fight('duel', DUELS.田穗, { lead: 'weishan' }); out.first ??= res.outcome; } while (res.outcome === 'lost' && tries < 9);
  out.master = tries; out.turns = res.turns; out.lost = before;
  flags.mancang = true;
  out.grown = save.party.filter((y) => canEvolve(y, flags)).map((y) => evolve(y).id);
  out.after = save.party.map((y) => [y.id, y.level]);
  return out;
}

const pct = (v) => `${Math.round(v * 100)}%`.padStart(4), show = (o) => `胜 ${pct(o.win)}  回合 ${o.turns.toFixed(1).padStart(4)} (最长 ${o.long})  余血 ${pct(o.left)}`;
const trio = (l, a = 'weishan', b = 'jieke') => [[a, l], ['zaobeng', l], [b, l]];

export function report(what, n) {
  if (what.includes('hall')) {
    console.log('\n== 田穗：捂脸团 8、叮当雀 8、穗穗猪 10，护身符');
    for (const [name, party] of [['木火水', (l) => trio(l)], ['木火金', (l) => trio(l, 'weishan', 'dingdang')], ['木火土', (l) => trio(l, 'weishan', 'wulian')], ['木木火', (l) => trio(l, 'weishan', 'weishan')], ['火水土', (l) => trio(l, 'jieke', 'wulian')], ['木火', (l) => trio(l).slice(0, 2)], ['只有灶蹦', (l) => [['zaobeng', l]]]]) {
      for (const l of name === '只有灶蹦' ? [9, 10, 12] : [7, 8, 9, 10]) {
        const a = rate({ party: party(l), foe: DUELS.田穗, n }), [b, e, f, c, d] = [{ policy: { skill: 0.5 } }, { policy: { skill: 0.25 } }, { ai: 'gentle', policy: { skill: 0.25 } }, { policy: { skill: 0 } }, { ai: 'gentle', policy: { skill: 0 } }].map(({ ai, ...o }) => rate({ party: party(l), foe: { ...DUELS.田穗, ai }, n: n / 4, ...o }));
        console.log(`${name.padEnd(5, '　')} ${String(l).padStart(2)} 级  ${show(a)}   随性地玩 ${pct(b.win)}  头一回玩 ${pct(e.win)}（让一让 ${pct(f.win)}）  只按最痛的招 ${pct(c.win)}（让一让 ${pct(d.win)}）`);
      }
    }
  }
  if (what.includes('duels')) {
    console.log('\n== 其他切磋（队伍按那时的样子）');
    for (const [who, party] of [['丁小鹤', [['zaobeng', 6], ['weishan', 4]]], ['丁小鹤', [['zaobeng', 5]]], ['马尚道', [['zaobeng', 8], ['weishan', 7], ['jieke', 7]]], ['马尚道', [['zaobeng', 7], ['weishan', 6]]], ['祝云手', [['weishan', 7], ['zaobeng', 8], ['jieke', 7]]], ['祝云手', [['weishan', 6], ['zaobeng', 7]]], ['陆小满', trio(8)], ['陆小满', trio(7)], ['高粱', trio(9)], ['高粱', trio(8)], ['高粱', trio(7)]])
      console.log(`${who}  ${party.map((p) => p.join('')).join(' ').padEnd(28)} ${show(rate({ party, foe: DUELS[who], n: n / 2 }))}   只按最痛的招 ${pct(rate({ party, foe: DUELS[who], n: n / 4, policy: { skill: 0 } }).win)}`);
  }
  if (what.includes('wild')) {
    console.log('\n== 野战：每片野地的每一种，对最合适来这里的一只（带队友），护身、雷');
    const at = { pine: [['zaobeng', 5]], meadow: [['zaobeng', 6], ['weishan', 5]], bamboo: [['zaobeng', 7], ['weishan', 6]], tea: [['zaobeng', 7], ['weishan', 6], ['jieke', 6]], quarry: [['zaobeng', 8], ['weishan', 7], ['jieke', 7]], upstream: [['weishan', 8], ['zaobeng', 8], ['jieke', 7]], stream: [['weishan', 7], ['zaobeng', 8], ['jieke', 6]] };
    for (const region of REGIONS) for (const [id, , from, to] of region.kinds) for (const level of new Set([from, to])) {
      const o = { kind: 'wild', party: at[region.id], foe: { team: [[id, level]] }, talismans: ['hu', 'lei'], n: n / 4 };
      const a = rate(o), b = rate({ ...o, opening: 'chased' }), c = rate({ ...o, policy: { wantCatch: true } });
      console.log(`${region.name.padEnd(4, '　')} ${id.padEnd(9)} ${level}  ${show(a)}   被追上 ${pct(b.win)} ${b.turns.toFixed(1)}   立约：回合 ${c.turns.toFixed(1)}  黄符 ${c.papers.toFixed(1)}  没收到 ${pct(1 - c.win)}`);
    }
  }
  if (what.includes('journey')) {
    console.log('\n== 一路打到满仓馆');
    for (const [extra, skill] of [[0, 1], [3, 1], [5, 1], [0, 0.5], [3, 0.5], [6, 0.5]]) {
      const runs = Array.from({ length: Math.max(60, n / 5) }, (_, i) => journey(i, { extra, skill })), avg = (f) => runs.reduce((s, q) => s + f(q), 0) / runs.length;
      console.log(`${skill < 1 ? '随性地玩，' : ''}多打 ${extra} 场野战：到馆前等级 ${[0, 1, 2, 3].map((i) => avg((q) => [...q.levels].sort((a, b) => b[1] - a[1])[i]?.[1] ?? 0).toFixed(1)).join(' / ')}（${avg((q) => q.levels.length).toFixed(1)} 只）  路上累倒 ${avg((q) => q.lost).toFixed(2)} 次  黄符 ${avg((q) => q.papers).toFixed(1)}  高粱 ${avg((q) => q.helper).toFixed(2)} 次过  田穗首战胜 ${pct(avg((q) => q.first === 'win'))}，${avg((q) => q.master).toFixed(2)} 次过，${avg((q) => q.turns).toFixed(1)} 回合  化形 ${pct(avg((q) => q.grown.length))}`);
    }
    for (const [foe, out, turns, levels] of journey(3).log) console.log('   ', foe.padEnd(34), out.padEnd(7), `${turns} 回合`, levels);
  }
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const argv = process.argv.slice(2), at = argv.indexOf('--n'), n = at < 0 ? 2000 : Number(argv.splice(at, 2)[1]);
  const t0 = performance.now();
  report(argv.length ? argv : ['hall', 'duels', 'wild', 'journey'], n);
  console.log(`\n${((performance.now() - t0) / 1000).toFixed(1)} s`);
}
