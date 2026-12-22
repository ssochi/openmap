// The stage of a fight: where the circle goes, what the camera frames, the effect records, and the whole flow with a
// stand-in game. The flow needs battle/rules.js; without it only the parts before it are tested.
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import test from 'node:test';
import { Scene } from 'three';
import { PLACE, covers, findPlace, finishPlace, frame, hides, pickView, stations } from '../src/game/battle/place.js';
import { BattleFx, CAST, ELEMENT_IDS, LAND, TALISMAN, aura, drawInAir, ribbon, statusTick } from '../src/game/battle/fx.js';

const { sin, cos, hypot, abs, tan, PI } = Math;

/** A ground out of functions. trees: [x, z, r]. */
const makeGround = ({ height = () => 0, water = () => -Infinity, trees = [], size = 200 } = {}) => ({
  heightAt: height, waterAt: water,
  inBounds: (x, z, m = 0) => abs(x) < size / 2 - m && abs(z) < size / 2 - m,
  props: {
    resolve(x, z, out) {
      let hit = false;
      for (const [tx, tz, r] of trees) { const d = hypot(x - tx, z - tz) || 1e-6; if (d < r + 0.35) { hit = true; const k = (r + 0.36) / d; x = tx + (x - tx) * k; z = tz + (z - tz) * k; } }
      out.x = x; out.z = z;
      return hit;
    },
  },
  sight(x0, y0, z0, x1, y1, z1) {
    for (let i = 1; i < 40; i++) { const t = i / 40, x = x0 + (x1 - x0) * t, z = z0 + (z1 - z0) * t; if (trees.some(([a, b, r]) => hypot(x - a, z - b) < r)) return t; }
    return 1;
  },
});
const reach = (p, [x, z, r]) => hypot(p.x - x, p.z - z) - r;

// -------------------------------------------------------------------------------------------- place

test('open ground: the circle is where they met and the duel runs the way they face', () => {
  const p = findPlace(makeGround(), { x: 10, z: -4, toward: [1, 0] });
  assert.equal(p.radius, PLACE.radius);
  assert.equal(p.forced, false);
  assert.ok(hypot(p.x - 10, p.z + 4) < 0.01);
  assert.ok(p.axis[0] > 0.99);
});

test('trees, houses and water are avoided', () => {
  const trees = [[1, 0, 0.5], [-3, 2, 0.4], [4, 4, 0.6]], g = makeGround({ trees, water: (x) => (x < -6 ? 1 : -Infinity) });
  const box = { x: 0, z: 8, hw: 3, hd: 2, rotation: 0.4 };
  const p = findPlace(g, { x: 0, z: 0, boxes: [box] });
  assert.equal(p.forced, false);
  for (const t of trees) assert.ok(reach(p, t) > p.radius - PLACE.cell, 'tree inside the circle');
  assert.ok(p.x - p.radius > -6 - PLACE.cell);
  const dx = p.x - box.x, dz = p.z - box.z, c = cos(box.rotation), s = sin(box.rotation);
  assert.ok(hypot(Math.max(0, abs(dx * c - dz * s) - box.hw), Math.max(0, abs(dx * s + dz * c) - box.hd)) > p.radius - PLACE.cell, 'house inside the circle');
});

test('between dense trees the small circle does, and in a thicket the least bad spot', () => {
  const rows = (d) => { const l = []; for (let x = -40; x <= 40; x += d) for (let z = -40; z <= 40; z += d) l.push([x + d / 2, z + d / 2, 0.3]); return l; };
  const small = findPlace(makeGround({ trees: rows(6.6) }), { x: 0, z: 0 });
  assert.equal(small.radius, PLACE.small);
  assert.equal(small.forced, false);
  assert.equal(small.gap, PLACE.tight);
  const none = findPlace(makeGround({ trees: rows(2.4) }), { x: 0, z: 0 });
  assert.equal(none.forced, true);
  assert.ok([none.x, none.z, none.y, ...none.axis].every(Number.isFinite));
});

test('on a slope the two stand level; steep ground is left', () => {
  const g = makeGround({ height: (x) => x * 0.2 }), p = findPlace(g, { x: 0, z: 0, toward: [1, 0] }), s = stations(g, p);
  assert.ok(abs(g.heightAt(s.me.x, s.me.z) - g.heightAt(s.foe.x, s.foe.z)) <= PLACE.level);
  const cliff = makeGround({ height: (x) => (x < 2 ? 0 : (x - 2) * 0.8) }), q = findPlace(cliff, { x: 2, z: 0 });
  assert.equal(q.forced, false);
  assert.ok(q.x < -1);
});

test('stations: gap, the hero 2.5 m behind and beside, on the free side', () => {
  const g = makeGround(), p = finishPlace(g, { x: 0, z: 0, radius: 5, axis: [0, 2] }), s = stations(g, p);
  assert.ok(abs(hypot(s.me.x - s.foe.x, s.me.z - s.foe.z) - PLACE.gap) < 1e-9);
  assert.ok(abs(hypot(s.hero.x - s.me.x, s.hero.z - s.me.z) - 2.5) < 1e-9);
  assert.ok(s.hero.z < s.me.z);
  const blocked = stations(makeGround({ trees: [[s.hero.x, s.hero.z, 0.4]] }), p);
  assert.equal(blocked.side, -s.side);
});

test('frame: all points land inside the rectangle, on both kinds of screen', () => {
  const pts = [[0, 0, -3], [0, 1, -3], [0.6, 0.5, -3], [0, 0, 3], [0.3, 1.4, 3]];
  for (const [aspect, tanV, rect] of [[16 / 9, tan(0.26), [-0.5, 0.5, -0.3, 0.56]], [390 / 844, tan(0.34), [-0.66, 0.66, -0.02, 0.62]]]) {
    for (const yaw of [0, 0.3, -2]) for (const pitch of [0.15, 0.5]) {
      const { from, at } = frame(pts, { yaw, pitch, tanV, aspect, rect, near: 1.6 });
      const f = at.map((v, i) => v - from[i]), l = hypot(...f), d = f.map((v) => v / l), h = hypot(d[0], d[2]), r = [-d[2] / h, 0, d[0] / h];
      const u = [r[1] * d[2] - r[2] * d[1], r[2] * d[0] - r[0] * d[2], r[0] * d[1] - r[1] * d[0]];
      assert.ok(u[1] > 0);
      for (const p of pts) {
        const q = p.map((v, i) => v - from[i]), dot = (a) => q[0] * a[0] + q[1] * a[1] + q[2] * a[2], z = dot(d), x = dot(r) / z / tanV / aspect, y = dot(u) / z / tanV;
        assert.ok(z > 1.5 && x > rect[0] - 1e-6 && x < rect[1] + 1e-6 && y > rect[2] - 1e-6 && y < rect[3] + 1e-6, `${x} ${y} ${z}`);
      }
    }
  }
});

test('pickView: takes the next view when a tree is in the way, never goes under ground', () => {
  const g = makeGround({ trees: [[0, -4, 0.6]] }), see = [[0, 1, 0]], a = { from: [0, 2, -8], at: [0, 1, 0] }, b = { from: [6, 2, -6], at: [0, 1, 0] };
  assert.equal(pickView(g, [a, b], see).from[0], 6);
  assert.equal(pickView(g, [b, a], see).clear, 1);
  assert.ok(pickView(makeGround({ height: () => 3 }), [a], see).from[1] >= 3.5);
});

test('covers: rows are longer than wide; no view through a hedge or under leaves, no bush inside the circle when there is room', () => {
  const list = covers([{ name: 'bush.hedge', x: 0, z: 0, rotation: PI / 2, scale: 1.3 }, { name: 'rock.mossy', x: 5, z: 5 }, { name: 'bush.thorn', x: 3, z: 0 }]);
  assert.equal(list.length, 4);
  assert.ok(abs(list[0][0]) < 1e-9 && abs(abs(list[0][1]) - 1.04) < 1e-9);
  const g = makeGround(), soft = (x, z, h = 0.3) => h < PLACE.bush && abs(z + 4) < 0.6 && abs(x) < 4, see = [[0, 0.6, 0]];
  const through = { from: [0, 1.4, -7], at: [0, 1, 0] }, over = { from: [0, 6, -7], at: [0, 1, 0] };
  assert.equal(pickView(g, [through, over], see, soft).from[1], 6);
  // Bamboo hides them however high one looks from, a birch only at the height of its leaves.
  const bamboo = hides(covers([{ name: 'tree.bamboo', x: 0, z: -4 }])), birch = hides(covers([{ name: 'tree.birch', x: 0, z: -7 }]));
  assert.ok(pickView(g, [over], see, bamboo).clear < 0.6);
  assert.ok(pickView(g, [over], see, birch).clear < 0.7 && pickView(g, [through], see, birch).clear === 1);
  assert.equal(hides([]), null);
  const p = findPlace(g, { x: 0, z: 0, soft });
  assert.ok(Math.max(0, abs(p.z + 4) - 0.6) ** 2 + Math.max(0, abs(p.x) - 4) ** 2 > (p.radius - PLACE.cell) ** 2);
});

// -------------------------------------------------------------------------------------------- effects

const body = (x) => ({ x, y: 0, z: 0, h: 1, r: 0.4 });
const finite = (fx) => [fx.specks, fx.strokes].every((b) => b.data.every(Number.isFinite));

test('effects: two draws, everything finite, all of it over after a while', () => {
  for (const mobile of [false, true]) {
    const scene = new Scene(), fx = new BattleFx({ scene, ground: makeGround(), mobile }), a = body(-3), b = body(3);
    let draws = 0;
    scene.traverse((o) => { if (o.isMesh) draws++; });
    assert.equal(draws, 2);
    for (const el of [...ELEMENT_IDS, 'none']) for (const big of [false, true]) {
      const t = CAST[el](fx, a, b, big);
      assert.ok(t > 0 && t < 1.2, `${el} ${t}`);
      LAND[el](fx, b, big ? 1.4 : 0.9);
      for (let i = 0; i < 20; i++) fx.update(0.05);
    }
    for (const id of Object.keys(TALISMAN)) TALISMAN[id](fx, b, 'shui');
    for (const k of [...ELEMENT_IDS, 'good', 'stun']) { statusTick(fx, a, k); aura(fx, a, k in LAND ? k : 'none'); }
    ribbon(fx, a, b, 'mu', 'huo');
    ribbon(fx, a, b, null, 'huo');
    drawInAir(fx, { ...a, h: 1.6 }, 0);
    fx.update(0.1);
    assert.ok(fx.specks.mesh.visible && fx.strokes.mesh.visible);
    assert.ok(finite(fx));
    for (let i = 0; i < 80; i++) fx.update(0.1);
    assert.equal(fx.emitters.length, 0);
    assert.ok(!fx.specks.mesh.visible && !fx.strokes.mesh.visible);
  }
});

test('effects: chalk and slips give their records back', () => {
  const fx = new BattleFx({ scene: new Scene(), ground: makeGround({ height: (x) => x * 0.1 }) }), all = fx.free.length;
  for (let round = 0; round < 6; round++) {
    const c = fx.circle({ x: 0, z: 0, radius: 5 }), slips = Array.from({ length: 16 }, () => fx.slip({ picture: 1 })); // more than there are
    for (const s of slips) { s.set(1, 1, 1, { roll: 0.3 }); s.tear(1); }
    fx.update(0.1);
    assert.ok(finite(fx));
    for (const s of slips) { s.drop(0.2); s.drop(0.2); }
    c.fade(0.3); c.fade(0.3);
    for (let i = 0; i < 12; i++) fx.update(0.1);
    assert.equal(fx.held, 0);
    assert.equal(fx.free.length, all);
    assert.equal(new Set(fx.free).size, all);
  }
});

// -------------------------------------------------------------------------------------------- the flow

const RULES = new URL('../src/game/battle/rules.js', import.meta.url), skip = existsSync(RULES) ? false : 'battle/rules.js is not here yet';

/** A game without pictures: actors are plain records, the UI answers from `plan`. */
async function makeGame({ plan = [], grade = 'good', hpMe = 1, say } = {}) {
  const { BattleStage } = await import('../src/game/battle/stage.js');
  const { createYao } = await import(RULES.href);
  const ground = makeGround(), log = [], said = [];
  const actor = (kind, o = {}) => ({
    kind, x: 0, y: 0, z: 0, yaw: 0, heading: 0, speed: 0, scale: 1, fade: 1, flash: 0, mood: 'calm', animSpeed: 1, anim: 'idle', visible: true, look: { yaw: 0, pitch: 0 }, def: { height: 1, radius: 0.35 },
    play(anim) { this.anim = anim; return Promise.resolve(); }, faceTo(x, z) { this.heading = Math.atan2(x - this.x, z - this.z); }, ...o,
  });
  const actors = { list: [], add(kind, o) { const a = actor(kind, o); this.list.push(a); return a; }, remove(a) { const i = this.list.indexOf(a); if (i >= 0) this.list.splice(i, 1); }, prepare() {} };
  const elements = new Array(16).fill(0);
  elements[0] = elements[5] = elements[10] = elements[15] = 1; elements[13] = 3; elements[14] = -8;
  const party = [createYao('zaobeng', 7), createYao('weishan', 7), createYao('jieke', 7)];
  for (const y of party) y.hp = Math.max(1, Math.ceil(y.hp * hpMe));
  const game = {
    scene: new Scene(), ground, mobile: false, world: {}, map: null, time: 0, mode: 'field', errors: [], actors,
    engine: { fov: 50 }, camera: { aspect: 1.6, position: { x: 0, y: 3, z: -8 }, matrixWorld: { elements } },
    state: { party, home: [], bag: { paper: 5 }, talismans: ['hu', 'lei', 'ding', 'chun', 'yin'], loadout: ['hu', 'lei', 'ding'], seen: {}, caught: {}, flags: {} },
    setMode(m) { this.mode = m; }, emit() {}, audio: { sfx() {}, music() {} },
    player: { actor: null }, companion: { visible: true, actor: null, refresh() { this.refreshed = true; } },
    wild: { list: [], released: 0, removed: 0, release(w) { this.released++; w.state = 'back'; }, remove(w) { this.removed++; this.list.splice(this.list.indexOf(w), 1); actors.remove(w.actor); } },
    rig: { busy: false, tracked: 0, track() { this.busy = true; this.tracked++; }, release() { this.busy = false; }, shake() {} },
    ui: {
      anchors: new Set(), anchor(k) { this.anchors.add(k); }, unanchor(k) { this.anchors.delete(k); },
      say: async (o) => { said.push(o.text); await say?.(o); }, pick: async ({ count }) => [2, 0, 1].slice(0, count),
      battle: {
        speed: 1, isOpen: false, open() { this.isOpen = true; }, close() { this.isOpen = false; }, trace: async () => ({ grade }),
        show: async (e) => { log.push({ ...e, at: game.time }); }, result: async (r) => { log.push({ type: 'result', ...r }); },
        async choose(state, can) {
          log.push({ type: 'choose', at: game.time });
          if (state.needReplace) return { action: { type: 'replace', index: can.switches[0] } };
          const p = plan.length > 1 ? plan.shift() : plan[0];
          if (typeof p === 'function') return p(state, can);
          if (p === 'catch' || p === 'flee') return { action: { type: p } };
          return { action: { type: 'move', id: (can.moves.filter((m) => m.ok)[p ?? 0] ?? can.moves[0]).id } };
        },
      },
    },
  };
  game.player.actor = actors.add('hero', { def: { height: 1.55, radius: 0.3 } });
  game.companion.actor = actors.add(party[0].id, { x: -1, z: -1 });
  const stage = new BattleStage(game);
  /** Runs a fight to its end and checks that the field is as it was. */
  const fight = async (spec, { seconds = 240, tap = false } = {}) => {
    let result = null;
    const before = actors.list.length, error = console.error;
    console.error = () => {};
    stage.fight(spec).then((r) => { result = r; });
    for (let t = 0; t < seconds && !result; t += 1 / 30) {
      for (let i = 0; i < 4; i++) await null;
      await new Promise(setImmediate);
      game.time += 1 / 30;
      if (tap) stage.rush = 6;
      stage.update(1 / 30);
    }
    console.error = error;
    assert.ok(result, 'the fight never ended');
    assert.equal(game.mode, 'field');
    assert.equal(stage.active, false);
    assert.equal(game.rig.busy, false, 'camera not released');
    assert.equal(game.ui.battle.isOpen, false);
    assert.equal(game.ui.anchors.size, 0);
    assert.equal(game.companion.visible, true);
    assert.ok(actors.list.length <= before, 'actors left over');
    assert.ok(actors.list.every((a) => Number.isFinite(a.x + a.y + a.z) && a.fade === 1 && a.animSpeed === 1), 'actor not restored');
    assert.equal(stage.bodies.length, 0);
    return result;
  };
  const wild = (id = 'juedun', level = 5, o = {}) => {
    const y = createYao(id, level), a = actors.add(id, { x: 1.4, z: 0.4 }), w = { actor: a, species: id, state: 'fight' };
    game.wild.list.push(w);
    return { kind: 'wild', opening: 'normal', actor: a, foe: { name: '墩牛', team: [y], talismans: [] }, canFlee: true, canCatch: true, seed: 3, ...o };
  };
  return { game, stage, fight, wild, log, said, createYao, actors };
}

test('a wild fight is won: xp, the foe leaves, the pace is kept', { skip }, async () => {
  const { game, fight, wild, log } = await makeGame({ plan: [1] }), spec = wild('weishan', 3);
  spec.foe.team[0].hp = Math.ceil(spec.foe.team[0].hp * 0.6);
  const r = await fight(spec);
  assert.equal(r.outcome, 'win');
  assert.equal(r.error, undefined);
  assert.ok(r.report.xp.length > 0);
  assert.equal(game.wild.removed, 1);
  const choices = log.filter((e) => e.type === 'choose');
  assert.ok(choices[0].at <= 1.6, `first choice after ${choices[0].at} s`);
  for (let i = 1; i < choices.length; i++) assert.ok(choices[i].at - choices[i - 1].at < 3.2, `round of ${choices[i].at - choices[i - 1].at} s`);
  assert.equal(log.at(-1).type, 'result');
});

test('double speed and a tap shorten a round', { skip }, async () => {
  const length = async (o, speed) => {
    const t = await makeGame({ plan: [0, 'flee'] });
    t.game.ui.battle.speed = speed;
    await t.fight(t.wild('juedun', 7), o);
    const c = t.log.filter((e) => e.type === 'choose');
    return c[1].at - c[0].at;
  };
  const one = await length({}, 1), two = await length({}, 2), tap = await length({ tap: true }, 1);
  assert.ok(two < one * 0.62, `${one} ${two}`);
  assert.ok(tap < one * 0.5, `${one} ${tap}`);
});

test('the pact: agreed adds a companion, declined goes on', { skip }, async () => {
  const yes = await makeGame({ plan: ['catch'] }), n = yes.game.state.party.length, r = await yes.fight(yes.wild('weishan', 4, { sure: true }));
  assert.equal(r.outcome, 'caught');
  assert.equal(yes.game.state.party.length, n + 1);
  assert.equal(yes.game.state.bag.paper, 4);
  assert.equal(yes.game.wild.removed, 1);
  assert.ok(yes.game.companion.refreshed);
  const no = await makeGame({ plan: ['catch', 'catch', 'catch', 'flee'], grade: 'ok' }), q = await no.fight(no.wild('juedun', 12, { seed: 8 }));
  assert.ok(no.log.some((e) => e.type === 'catchTry' && !e.ok) || q.outcome === 'caught');
  assert.equal(q.error, undefined);
});

test('running away releases the wild one', { skip }, async () => {
  const t = await makeGame({ plan: ['flee'] }), r = await t.fight(t.wild());
  assert.equal(r.outcome, 'fled');
  assert.equal(t.game.wild.released, 1);
  assert.equal(t.game.wild.list.length, 1);
});

test('a duel: picks three, lines, replacements, win and loss', { skip }, async () => {
  const run = async (level, hpMe) => {
    const t = await makeGame({ plan: [1], hpMe });
    t.game.state.party.push(t.createYao('juedun', 7));
    const npc = t.actors.add('dingxiaohe', { x: 3, z: 1 }), team = ['juedun', 'weishan', 'jieke'].map((id) => t.createYao(id, level));
    const r = await t.fight({ kind: 'duel', choose: 3, foe: { name: '丁小鹤', npc, team, talismans: ['hu', 'lei'], lines: { start: '来', win: '厉害', lose: '再来' } }, canFlee: false, canCatch: false, seed: 5 }, { seconds: 400 });
    assert.equal(r.error, undefined);
    assert.ok(hypot(npc.x - 3, npc.z - 1) < 0.05, 'the duellist did not go home');
    assert.equal(t.said[0], '来');
    return { r, ...t };
  };
  const won = await run(2, 1);
  assert.equal(won.r.outcome, 'win');
  assert.equal(won.said[1], '厉害');
  assert.ok(won.log.some((e) => e.type === 'next' && e.side === 'foe'));
  const lost = await run(16, 0.4);
  assert.equal(lost.r.outcome, 'lost');
  assert.equal(lost.said[1], '再来');
  // Lost matches are counted, a win wipes them out.
  const { stage } = lost, spec = { foe: { name: '丁小鹤', npc: { kind: 'dingxiaohe' } } };
  assert.equal(stage.losses(spec), 1);
  assert.equal(stage.losses(spec, 2), 2);
  assert.equal(stage.losses(spec, 0), 0);
});

test('whatever breaks, the player gets the field and the camera back', { skip }, async () => {
  const bad = async (hurt) => { const t = await makeGame({ plan: [1] }); hurt(t); const r = await t.fight(t.wild()); assert.ok(r.error); assert.equal(t.game.errors.length > 0, true); return t; };
  const boom = () => { throw new Error('boom'); };
  await bad((t) => { t.game.ui.battle.choose = async () => { boom(); }; });
  await bad((t) => { t.game.ui.battle.choose = async () => null; });
  await bad((t) => { t.game.ui.battle.open = boom; });
  await bad((t) => { t.game.ui.battle.show = boom; });
  await bad((t) => { t.game.ground.sight = boom; });
  await bad((t) => { t.stage.land = boom; });
  const again = await bad((t) => { const { choose } = t.game.ui.battle; let n = 0; t.game.ui.battle.choose = (...a) => (n++ ? choose(...a) : boom()); });
  assert.equal((await again.fight(again.wild('weishan', 2))).error, undefined); // and the next fight works
});

test('nobody can stand: no fight, no harm', { skip }, async () => {
  const t = await makeGame(), spec = t.wild();
  for (const y of t.game.state.party) y.hp = 0;
  assert.equal((await t.fight(spec)).outcome, 'lost');
});

test('townspeople who stand in the circle step out of it, and are back where they were afterwards', { skip }, async () => {
  const { game, stage, fight, wild } = await makeGame({ plan: [0], hpMe: 1 }), spec = wild('weishan', 3), aunt = game.actors.add('luoshen', { x: 0.8, z: 0.6 });
  game.story = { folk: { list: [{ actor: aunt }] } };
  let least = Infinity;
  const update = stage.update.bind(stage);
  stage.update = (dt) => { update(dt); if (stage.active && stage.since > 4) least = Math.min(least, Math.hypot(aunt.x - stage.at.x, aunt.z - stage.at.z)); };
  await fight(spec);
  assert.ok(least > stage.pressed.radius - 0.3, `${least} m from the middle`);
  assert.deepEqual([aunt.x, aunt.z, aunt.visible], [0.8, 0.6, true]);
});
