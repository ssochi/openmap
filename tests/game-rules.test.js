import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { rng } from '../src/modeler/math.js';
import { BEATS, ELEMENTS, FEEDS, STATUS, effect, feeds } from '../src/game/data/elements.js';
import { MOVES } from '../src/game/data/moves.js';
import { TALISMANS } from '../src/game/data/talismans.js';
import { YAO } from '../src/game/data/yao.js';
import { REGIONS } from '../src/game/data/places.js';
import { RULES, act, active, catchChance, createYao, habit, legal, maxHpAt, startBattle, threat } from '../src/game/battle/rules.js';
import { advice } from '../src/game/battle/advice.js';
import { autoPlay } from '../src/game/battle/ai.js';
import { TEAM_MAX, addToTeam, canEvolve, evolve, gainXp, need, restore } from '../src/game/team.js';
import { DUELS, journey, make, play, rate } from '../tools/game-balance.mjs';

const battle = (mine, foes, o = {}) => startBattle({ kind: 'wild', me: { team: make(mine), talismans: ['hu', 'lei', 'ding'], paper: 5 }, foe: { team: make(foes) }, seed: 1, ...o });
const move = (id, more) => ({ action: { type: 'move', id }, ...more });
const of = (events, type, side) => events.filter((e) => e.type === type && (!side || e.side === side));

test('five elements: each beats one, loses to one, feeds one', () => {
  for (const a of Object.keys(ELEMENTS)) {
    const row = Object.keys(ELEMENTS).map((b) => effect(a, b)).sort();
    assert.deepEqual(row, [0.7, 1, 1, 1, 1.5]);
    assert.ok(feeds(a, FEEDS[a]) && BEATS[a] !== FEEDS[a]);
  }
  assert.equal(effect(null, 'mu'), 1);
  assert.ok(!feeds(null, 'mu'));
});

test('every yaoguai has a hit, a small, a big and a change move of its own element', () => {
  for (const y of Object.values(YAO)) {
    assert.deepEqual(y.moves.map(([, id]) => MOVES[id].kind), ['hit', 'small', 'big', 'change'], y.id);
    for (const [level, id] of y.moves) { const m = MOVES[id]; if (m.kind === 'hit') assert.equal(m.element, null); else assert.equal(m.element, y.element, id); if (m.kind === 'big') assert.equal(level, 6); }
    assert.equal(y.book.length, 3);
    if (y.evolve) assert.ok(YAO[y.evolve.to]);
  }
  for (const r of REGIONS) for (const [id] of r.kinds) assert.ok(YAO[id], id);
  for (const m of Object.values(MOVES)) for (const s of [m.status, m.self]) assert.ok(!s || STATUS[s], m.id);
  assert.equal(new Set(Object.values(MOVES).map((m) => m.name)).size, Object.keys(MOVES).length);
});

test('texts: short, simplified, none of the forbidden words; quotations are word for word', () => {
  const texts = [...Object.values(MOVES), ...Object.values(TALISMANS), ...Object.values(STATUS)].flatMap((o) => [o.name, o.text]).concat(Object.values(YAO).flatMap((y) => [y.name, ...y.book, y.source, y.habit.name, y.habit.text, ...y.tells, y.yes, ...y.no]));
  for (const t of texts) {
    assert.ok(t && !/人妖|妖人|宝可梦|口袋妖怪|精灵球|训练家|徽章|塞尔达/.test(t), t);
    assert.ok(!/[竈馬狀長腳於側門裏這個們說還會聲開關頭風飛鳥龍]/.test(t), t);
  }
  for (const m of Object.values(MOVES)) assert.ok(m.name.length <= 5 && m.text.length <= 30, m.name);
  // The old texts in classics.md are in traditional characters.
  const pairs = '竈灶馬马狀状織织長长腳脚於于側侧兩两飛飞無无殼壳載载觸触縮缩閉闭戶户類类蝦虾圓圆見见雞鸡潤润愛爱鳥鸟婦妇頭头則则當当鳴鸣視视獺獭傘伞葉叶髙高劃划蒼苍';
  const map = new Map(Array.from({ length: pairs.length / 2 }, (_, i) => [pairs[2 * i], pairs[2 * i + 1]]));
  const plain = (s) => [...s].map((c) => map.get(c) ?? c).join('').replace(/[^\p{Script=Han}]/gu, '');
  const classics = plain(readFileSync(new URL('../docs/daoshi/research/classics.md', import.meta.url), 'utf8'));
  for (const y of Object.values(YAO)) { const quote = plain(y.source.match(/“(.*)”$/)[1]); assert.ok(classics.includes(quote), `${y.id}: ${quote}`); }
});

test('health follows the level; the free hit is always there', () => {
  assert.equal(maxHpAt('zaobeng', 10), YAO.zaobeng.hp);
  assert.deepEqual(createYao('zaobeng', 5).moves, ['guogai', 'huoxing']);
  assert.ok(createYao('zaobeng', 6).moves.includes('shouzhi'));
  const s = battle([['zaobeng', 6]], [['wulian', 6]]);
  s.me.qi = 0;
  assert.deepEqual(legal(s).moves.map((m) => m.ok), [true, false, false]);
  assert.equal(of(act(s, move('shouzhi')), 'move', 'me')[0].id, 'guogai'); // cannot be paid
});

test('a battle keeps its promises: damage on the button, qi, health, order of events', () => {
  const r = rng('fuzz'), ids = Object.keys(YAO);
  const roll = (n) => Array.from({ length: n }, () => [r.pick(ids), r.int(3, 11)]);
  for (let i = 0; i < 500; i++) {
    const kind = r.chance(0.5) ? 'wild' : 'duel', team = make(roll(r.int(1, 4)));
    const s = startBattle({ kind, me: { team, talismans: r.pick([[], ['hu', 'lei'], ['ding', 'chun', 'yin'], Object.keys(TALISMANS)]), paper: r.int(0, 5) }, foe: { team: make(roll(kind === 'wild' ? 1 : r.int(1, 3))), talismans: r.pick([[], ['hu'], ['hu', 'chun', 'lei', 'ding']]), ai: r.pick([undefined, 'gentle']) }, opening: r.pick(['normal', 'ambush', 'chased']), seed: i });
    let steps = 0;
    while (!s.over) {
      assert.ok(++steps < 160, 'endless');
      const can = legal(s), before = JSON.stringify([s.me.active, s.foe.active, active(s.me).status, active(s.foe).status]);
      let choice;
      if (r.chance(0.5)) choice = autoPlay(s, { skill: r.pick([0, 0.5, 1]) });
      else if (s.needReplace) choice = { action: { type: 'replace', index: r.pick([...can.switches, 99]) } };
      else choice = { talisman: r.pick([undefined, ...can.talismans.map((t) => t.id)]), element: r.pick([undefined, ...Object.keys(ELEMENTS)]), action: r.pick([...can.moves.map((m) => ({ type: 'move', id: m.id })), { type: 'switch', index: r.int(-1, 4) }, { type: 'catch', grade: 'good' }, ...(r.chance(0.2) ? [{ type: 'flee' }] : []), undefined]) };
      const told = legal(s, { talisman: choice.talisman, element: choice.element }), events = act(s, choice);
      for (const side of [s.me, s.foe]) {
        assert.ok(side.qi >= 0 && side.qi <= RULES.qiCap);
        for (const y of side.team) assert.ok(Number.isInteger(y.hp) && y.hp >= 0 && y.hp <= y.maxHp && (!y.status || y.status.turns > 0));
      }
      // The blow of the player lies in the range the button showed, unless something changed before it.
      const k = events.findIndex((e) => e.type === 'move' && e.side === 'me'), hit = k >= 0 && events.slice(k).find((e) => e.type === 'damage' && e.side === 'foe');
      const calm = !events.slice(0, Math.max(0, k)).some((e) => ['status', 'switch', 'statusEnd'].includes(e.type)) && (!choice.talisman || events.some((e) => e.type === 'talisman' && e.side === 'me'));
      if (hit && calm && before) {
        const m = told.moves.find((q) => q.id === events[k].id);
        assert.ok(hit.amount <= m.damage[1] && (hit.amount >= m.damage[0] || hit.hp === 0), `${m.id} ${m.damage} -> ${hit.amount}`);
        assert.equal(hit.link, m.link); assert.equal(hit.effect, m.effect);
      }
      if (s.over) assert.deepEqual(events.at(-1), { type: 'over', side: 'me', outcome: s.over });
      else { assert.equal(!!s.intent, !s.needReplace); assert.ok(active(s.foe).hp > 0); }
    }
    assert.deepEqual(act(s, move('x')), []);
  }
});

test('the same seed plays the same battle', () => {
  const run = () => { const s = battle([['zaobeng', 6], ['weishan', 6]], [['juedun', 7]], { seed: 'same' }), log = []; while (!s.over) log.push(act(s, autoPlay(s))); return JSON.stringify(log); };
  const a = run(), b = run();
  assert.equal(a.replace(/"uid":"[^"]*"/g, ''), b.replace(/"uid":"[^"]*"/g, ''));
});

test('相生 belongs to a side: only what it did itself feeds its next move', () => {
  const s = battle([['weishan', 8], ['zaobeng', 8]], [['weishan', 3]], { seed: 4 });
  s.foe.team[0].hp = s.foe.team[0].maxHp = 999; // stays for the lesson
  assert.equal(legal(s).moves[1].link, false);
  act(s, move('luoye'));
  assert.equal(s.me.link, 'mu');
  s.foe.team[0].status = null; active(s.me).status = null;
  act(s, { action: { type: 'switch', index: 1 } });
  assert.ok(legal(s).moves[1].link);
  const plain = battle([['zaobeng', 8]], [['weishan', 3]]);
  const [a, b] = [legal(s).moves[1].damage[1], legal(plain).moves[1].damage[1]];
  assert.ok(Math.abs(a / b - RULES.link) < 0.12, `${a} / ${b}`);
  assert.ok(!legal(plain).moves[1].link && s.foe.link === 'mu');
});

test('talismans: guard halves and rests, 定身 holds and helps the pact, 引气 feeds', () => {
  const s = battle([['zaobeng', 8]], [['juedun', 8]]);
  const open = act(s, move('guogai', { talisman: 'hu' })), hit = of(open, 'damage', 'me')[0];
  assert.ok(of(open, 'guard', 'me').length && (!hit || hit.guarded));
  assert.equal(legal(s).talismans[0].ok, false);
  act(s, move('guogai'));
  assert.equal(legal(s).talismans[0].ok, true);

  const h = battle([['zaobeng', 8]], [['juedun', 8]]);
  h.me.qi = 6;
  const events = act(h, move('guogai', { talisman: 'ding' }));
  assert.ok(of(events, 'stunned', 'foe').length && !of(events, 'move', 'foe').length);
  h.foe.team[0].status = null; h.foe.team[0].hp = 20;
  const held = catchChance(h);
  h.turn++;
  assert.ok(Math.abs(held / catchChance(h) - RULES.catch.held) < 1e-9);

  const y = battle([['zaobeng', 8]], [['weishan', 8]]);
  y.me.talismans = [{ id: 'yin', left: null, ready: true }];
  assert.ok(legal(y, { talisman: 'yin', element: 'mu' }).moves[1].link && !legal(y, { talisman: 'yin', element: 'shui' }).moves[1].link);
  assert.ok(of(act(y, move('huoxing', { talisman: 'yin', element: 'mu' })), 'damage', 'foe').every((e) => e.link));
});

test('a fresh yaoguai of the player is never felled at once by a foe of its level', () => {
  const s = battle([['jieke', 8]], [['wulian', 10]], { kind: 'duel' });
  s.foe.team[0].moves = ['difeng'];
  s.foe.qi = 6; s.foe.link = 'huo'; s.plan = { move: 'difeng' };
  active(s.me).maxHp = active(s.me).hp = 20;
  const events = act(s, move('jia'));
  assert.equal(of(events, 'damage', 'me')[0].hp, 1);
  assert.ok(of(events, 'text').length);
  s.plan = { move: 'ditougun' };
  assert.ok(of(act(s, move('jia')), 'faint', 'me').length && s.over === 'lost');
});

test('a pact: the shown chance is the one that is rolled, failures add up, `sure` never fails', () => {
  let ok = 0, shown = 0;
  for (let i = 0; i < 1500; i++) {
    const s = battle([['zaobeng', 5]], [['weishan', 5]], { seed: i });
    s.foe.team[0].hp = Math.round(s.foe.team[0].maxHp / 2);
    shown = legal(s).catch.chance;
    ok += of(act(s, { action: { type: 'catch', grade: 'ok' } }), 'catchTry')[0].ok;
    if (!s.over) { assert.equal(s.me.paper, 4); assert.equal(s.fails, 1); }
  }
  assert.ok(Math.abs(ok / 1500 - shown) < 0.04, `${ok / 1500} against ${shown}`);
  const full = battle([['zaobeng', 5]], [['weishan', 5]]);
  assert.ok(Math.abs(catchChance(full) - 0.16) < 1e-9);
  assert.ok(catchChance(full, 'perfect') > catchChance(full, 'good') && catchChance(full, 'good') > catchChance(full));
  for (let i = 0; i < 40; i++) {
    const s = battle([['zaobeng', 5]], [['weishan', 3]], { seed: i, sure: true, me: { team: make([['zaobeng', 5]]), talismans: [], paper: 0 } }), events = act(s, { action: { type: 'catch', grade: 'ok' } });
    assert.equal(s.over, 'caught');
    assert.equal(of(events, 'caught')[0].yao.id, 'weishan');
  }
  const duel = battle([['zaobeng', 5]], [['weishan', 3]], { kind: 'duel' });
  assert.equal(legal(duel).catch.ok, false);
});

test('openings, running away, and being held fast', () => {
  assert.deepEqual(['normal', 'ambush', 'chased'].map((opening) => { const s = battle([['zaobeng', 5]], [['weishan', 5]], { opening }); return [s.me.qi, s.foe.qi, s.first]; }), [[3, 2, null], [5, 2, 'me'], [3, 3, 'foe']]);
  const quick = battle([['zaobeng', 6]], [['jieke', 6]]);
  assert.equal(legal(quick).flee.cost, 0);
  const events = act(quick, { action: { type: 'flee' } });
  assert.ok(quick.over === 'fled' && !of(events, 'damage').length);
  const slow = battle([['wulian', 6]], [['weishan', 6]]);
  assert.equal(legal(slow).flee.cost, 1);
  assert.ok(of(act(slow, { action: { type: 'flee' } }), 'move', 'foe').length && slow.over === 'fled');
  const held = battle([['wulian', 6], ['zaobeng', 6]], [['weishan', 6]]);
  active(held.me).status = { kind: '缠', turns: 3 };
  assert.ok(!legal(held).flee.ok && !legal(held).switches.length);
  act(held, { action: { type: 'switch', index: 1 } });
  assert.equal(held.me.active, 0);
});

test('experience, levels, new moves, growing up, and places in the team', () => {
  assert.deepEqual([5, 9, 10].map(need), [40, 64, 70]);
  const team = make([['zaobeng', 5], ['weishan', 5]]);
  team[0].xp = 30; team[0].hp = 10;
  const [a, b] = gainXp(team, make([['weishan', 5]]), { fought: [0] });
  assert.deepEqual([a.gained, a.from, a.to, a.learned, b.gained], [16, 5, 6, ['shouzhi'], 11]);
  assert.equal(team[0].xp, 6);
  assert.equal(team[0].maxHp, maxHpAt('zaobeng', 6));
  assert.ok(gainXp(make([['zaobeng', 12]]), make([['suisui', 12]]), { fought: [0] })[0].gained < 10);
  const z = createYao('zaobeng', 10);
  assert.ok(!canEvolve(z) && canEvolve(z, { mancang: true }) && !canEvolve(createYao('zaobeng', 9), { mancang: true }));
  evolve(z);
  assert.ok(z.id === 'zaobeng2' && z.name === '掀盖蹦' && z.hp === z.maxHp && z.moves.includes('kaiguo') && z.moves.length === 4);
  const state = { party: [], home: [] };
  for (let i = 0; i < 8; i++) assert.equal(addToTeam(state, createYao('weishan', 3, { uid: 'w' })), i < TEAM_MAX ? 'team' : 'home');
  assert.equal(new Set([...state.party, ...state.home].map((y) => y.uid)).size, 8);
  state.party[0].hp = 0; state.party[0].status = { kind: '灼', turns: 1 };
  assert.ok(restore(state.party).every((y) => y.hp === y.maxHp && !y.status));
});

// Guard rails of the balance (tools/game-balance.mjs prints the whole picture).
const trio = (l, a, b) => [[a, l], ['zaobeng', l], [b, l]];
test('habits: each kind has its own, and it shows before it counts', () => {
  // The mug takes half of the first blow, once.
  const crab = battle([['zaobeng', 8]], [['jieke', 8]]), full = habit(crab, 'foe');
  assert.ok(full.on && full.name === YAO.jieke.habit.name);
  const first = of(act(crab, move('guogai')), 'damage', 'foe')[0], second = of(act(crab, move('guogai')), 'damage', 'foe')[0];
  assert.equal(first.soft, full.name);
  assert.ok(!second.soft && second.amount > first.amount && !habit(crab, 'foe').on);
  // The buffalo hits harder with every blow it takes; the number of the intent says so beforehand.
  const ox = battle([['weishan', 9]], [['juedun', 9]], { kind: 'duel' });
  for (let i = 0; i < 2; i++) act(ox, move(ox.me.team[0].moves[0]));
  assert.equal(habit(ox, 'foe').count, 2);
  // Closed on even rounds.
  const egg = battle([['zaobeng', 8]], [['dingdang', 8]], { kind: 'duel' });
  assert.equal(habit(egg, 'foe').on, false);
  act(egg, move('guogai'));
  assert.equal(habit(egg, 'foe').on, true);
  for (const y of Object.values(YAO)) assert.ok(y.habit.name.length <= 5 && y.habit.text.length <= 20 && y.tells.length === 4 && y.no.length >= 2 && y.yes, y.id);
});

test('the threat is what the blow really does, with 护身 and for whoever comes in', () => {
  let seen = 0;
  for (let seed = 0; seed < 60; seed++) {
    const s = battle([['zaobeng', 8], ['jieke', 8]], [['juedun', 8]], { kind: 'duel', seed }), guard = seed % 2 ? 'hu' : null, plain = threat(s), t = threat(s, { talisman: guard });
    if (!t) continue;
    if (guard) assert.ok(t[1] < plain[1]);
    assert.deepEqual(threat(s, { talisman: 'ding' }), [0, 0]);
    assert.ok(threat(s, { index: 1 }));
    assert.equal(s.me.active, 0);
    const got = of(act(s, move('guogai', { talisman: guard ?? undefined })), 'damage', 'me')[0];
    if (!got) continue;
    seen++;
    assert.ok(got.amount >= t[0] - 1 && got.amount <= t[1] + 1, `${got.amount} not in ${t}`);
  }
  assert.ok(seen > 20);
});

test('after a lost fight there is one sentence that helps', () => {
  const lose = (mine, foes, more = []) => { const s = battle(mine, foes, { kind: 'duel' }); while (!s.over) act(s, move(s.me.team[s.me.active].moves[0])); return advice(s, [...s.me.team, ...make(more)]); };
  assert.match(lose([['jieke', 3]], [['suisui', 12]], [['weishan', 5]]), /怕木.*尾扇鼠/);
  assert.match(lose([['zaobeng', 2]], [['jieke', 12]]), /。$/);
});

test('balance: the master is hard for a team, too hard for one alone, and takes 9 to 16 rounds', () => {
  const run = (party, skill) => rate({ party, foe: DUELS.田穗, n: 120, policy: { skill } });
  const nine = [['weishan', 'jieke'], ['weishan', 'wulian'], ['jieke', 'wulian']].map(([a, b]) => trio(9, a, b));
  const good = nine.map((p) => run(p, 1)), easy = nine.map((p) => run(p, 0.5)), avg = (l) => l.reduce((n, q) => n + q.win, 0) / l.length;
  assert.ok(avg(good) > 0.9 && avg(good) <= 1, `skilled ${avg(good)}`);
  assert.ok(avg(easy) > 0.5 && avg(easy) < 0.92, `relaxed ${avg(easy)}`);
  for (const q of good) assert.ok(q.turns > 9 && q.turns < 16, `${q.turns} rounds`);
  // Somebody on the first evening: the first tries mostly fail, but the third one, when she goes easier, mostly works.
  const third = nine.map((party) => rate({ party, foe: { ...DUELS.田穗, ai: 'gentle' }, n: 120, policy: { skill: 0.25 } }));
  assert.ok(avg(third) > 0.6, `third try ${avg(third)}`);
  assert.ok(run(trio(10, 'weishan', 'dingdang'), 1).win > 0.9);
  assert.ok(run([['zaobeng', 10]], 1).win < 0.12);
});

test('balance: wild fights are short and safe, the first duels are friendly, and the road leads up to the hall', () => {
  for (const [party, foe] of [[[['zaobeng', 5]], ['weishan', 5]], [[['zaobeng', 6], ['weishan', 5]], ['juedun', 7]], [[['zaobeng', 6], ['weishan', 5]], ['jieke', 6]], [[['weishan', 7], ['zaobeng', 8]], ['dengdengta', 7]]]) {
    const q = rate({ kind: 'wild', party, foe: { team: [foe] }, talismans: ['hu', 'lei'], opening: 'chased', n: 80 });
    assert.ok(q.win > 0.95 && q.turns > 1.8 && q.turns < 5, `${foe}: ${q.win}, ${q.turns}`);
  }
  assert.ok(rate({ party: [['zaobeng', 5]], foe: DUELS.丁小鹤, n: 80, policy: { skill: 0 } }).win > 0.9);
  const roads = Array.from({ length: 25 }, (_, i) => journey(i, { extra: 2, skill: 0.5 }));
  const top = roads.reduce((n, q) => n + Math.max(...q.levels.map(([, l]) => l)), 0) / roads.length;
  assert.ok(top > 7.8 && top < 10.5, `level ${top}`);
  assert.ok(roads.filter((q) => q.master < 6).length > 20 && roads.every((q) => q.levels.length >= 3));
});
