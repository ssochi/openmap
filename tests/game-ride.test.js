// The bicycle and the motorcycle without a picture: handling, rules, the real roads, the story around them.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as town from '../maps/yunjiao.js';
import { Actor, actorDef } from '../src/game/actors.js';
import '../src/game/models/index.js';
import { VEHICLES } from '../src/game/models/vehicles.js';
import { Beam } from '../src/game/field/beam.js';
import { Companion } from '../src/game/field/companion.js';
import { createGround } from '../src/game/field/ground.js';
import { Input } from '../src/game/field/input.js';
import { Player } from '../src/game/field/player.js';
import { DEEP, RIDE, Ride } from '../src/game/field/ride.js';
import { CHASE, WildSim } from '../src/game/field/wildSim.js';
import { WORDS } from '../src/game/data/lines.js';
import { BRIDGE, HALL, OLD_LANE, PEOPLE, PLAYABLE, ROAD, STEPS, TEA_ROAD, TRAILS, inTown } from '../src/game/data/places.js';
import { createStore, decode, encode, mend, newState } from '../src/game/story/save.js';
import { Folk } from '../src/game/story/folk.js';
import { Story } from '../src/game/story/story.js';
import { WorldMap } from '../src/world/WorldMap.js';

const DT = 1 / 30, KINDS = ['bike', 'moto'];
const flat = (o = {}) => { const g = {
  size: 1000, margin: 20, props: { resolve: (x, z, out) => g.push(x, z, out) }, heightAt: () => 0, waterAt: () => -Infinity, depthAt: () => 0, push(x, z, out) { out.x = x; out.z = z; return false; },
  inBounds: () => true, sight: () => 1, trunk: () => 1, isOpen: () => true, surfaceAt: () => 'stone', normalAt: (x, z, out) => { out.x = out.z = 0; out.y = 1; return out; }, ...o }; return g; };

/** The field without a lens: input.move is the stick, rig.yaw what is ahead. (3000, 3000) and round about is no place of the map. */
function world(ground, { x = 0, z = 0, yaw = 0, party = null, flags = { bike: true, moto: true } } = {}) {
  const on = new Map(), list = [], sounds = [], toasts = [];
  const game = {
    mode: 'field', time: 0, ready: true, ground, sounds, toasts, state: { ...newState(), hero: 'mang', flags: { ...flags }, party: party ?? [] },
    on(t, fn) { on.set(t, [...(on.get(t) ?? []), fn]); }, emit(t, d) { for (const fn of on.get(t) ?? []) fn(d); },
    setMode(mode) { const from = game.mode; if (from === mode) return; game.mode = mode; game.emit('mode', { mode, from }); },
    actors: { list, add(id, o) { const a = new Actor(actorDef(id), o); list.push(a); return a; }, remove(a) { const i = list.indexOf(a); if (i >= 0) list.splice(i, 1); } },
    input: { move: { x: 0, y: 0 }, run: false, enabled: true, keys: new Set(), pressed(n) { return this.keys.has(n); }, setRide() {} },
    audio: { sfx: (n) => sounds.push(n), engine() {} }, ui: { toast: (t) => toasts.push(t) }, rig: { yaw, snap() {}, dip() {}, shake() {} },
    step(dt = DT) { game.time += dt; game.player.update(dt); game.ride.update(dt); game.companion.update(dt); for (const a of list) a.step(dt); game.late?.(dt); game.input.keys.clear(); },
    run(seconds, fn) { for (let t = 0; t < seconds; t += DT) { game.step(); if (fn?.() === false) return; } },
    press(n) { game.input.keys.add(n); game.step(); },
    aim(X, Z) { game.rig.yaw = Math.atan2(X - game.player.x, Z - game.player.z); },
  };
  game.player = new Player(game);
  game.player.teleport(x, z, yaw);
  game.companion = new Companion(game);
  game.ride = new Ride(game);
  return game;
}

let real = null;
const valley = () => (real ??= (async () => { const map = new WorldMap(town.config); await town.default(map); return Object.assign(createGround(map), { barriers: map.scatterer.instances.filter((i) => i.name === 'find.barrier') }); })());

test('one press brings it, rolls off at once, another folds it away; the choice is remembered', () => {
  const g = world(flat(), { x: 0, z: 0, flags: {} });
  g.press('ride');
  assert.equal(g.ride.kind, null, 'nothing to ride yet');
  g.state.flags.bike = true;
  g.input.move.y = 1;
  g.press('ride');
  assert.equal(g.ride.kind, 'bike');
  g.run(0.5);
  assert.ok(g.ride.speed > 2.5 && g.ride.actors.bike.visible, 'no waiting');
  assert.ok(g.player.actor.ride && !g.player.actor.ride.helmet);
  g.press('swap');
  assert.equal(g.ride.kind, 'bike', 'there is no other one');
  g.state.flags.moto = true;
  g.press('swap');
  assert.equal(g.ride.kind, 'moto');
  assert.ok(g.player.actor.ride.helmet && g.ride.speed > 2);
  g.press('ride');
  g.run(1);
  assert.ok(!g.ride.kind && !g.player.actor.ride && !g.ride.actors.moto.visible && !g.ride.slip.visible && g.player.actor.anim === 'idle');
  g.press('ride');
  assert.equal(g.ride.kind, 'moto', 'the last one');
});

test('speeds, rolling out, wheels that turn with the way, wide arcs on the motorcycle', () => {
  const radius = {};
  for (const kind of KINDS) {
    const g = world(flat(), { x: 200, z: 0 }), spec = RIDE[kind];
    assert.ok(g.ride.mount(kind));
    g.input.move.y = 1; g.input.run = true;
    let last = 0;
    g.run(6, () => { assert.ok(g.ride.speed - last < 0.5, 'it builds up'); last = g.ride.speed; });
    assert.ok(Math.abs(g.ride.speed - spec.fast) < 0.5, `${kind}: ${g.ride.speed} m/s`);
    assert.ok(Math.abs(g.ride.roll * VEHICLES[kind].wheel - Math.hypot(g.player.x - 200, g.player.z)) < 0.5);
    const from = g.player.z;
    g.input.move.y = 0;
    g.run(0.5);
    assert.ok(g.ride.speed > spec.fast * 0.7, 'it rolls');
    g.run(12);
    assert.ok(g.ride.speed < 0.1 && g.player.z - from > 10 && g.player.z - from < 55, `rolls ${g.player.z - from} m`);
    // Round in a circle: the camera stays behind it.
    g.input.move.y = 1; g.run(5);
    let turned = 0, way = 0;
    g.input.move.y = 0.35; g.input.move.x = 0.93;
    g.run(3, () => { g.rig.yaw = g.ride.yaw; turned += Math.abs(g.ride.rate) * DT; way += g.ride.speed * DT; assert.ok(g.ride.lean <= 0.06, 'leans into it, to the right'); });
    radius[kind] = way / turned;
    // Against it: brakes, turns round on the spot, goes the other way.
    g.input.move.x = 0; g.input.move.y = 1; g.run(3);
    const yaw = g.ride.yaw; g.rig.yaw = yaw + Math.PI; g.run(2.6);
    assert.ok(Math.cos(g.ride.yaw - yaw) < -0.8 && g.sounds.includes('brake'), `${kind} turned round`);
  }
  assert.ok(radius.moto > radius.bike * 1.2 && radius.bike < 9, JSON.stringify(radius));
});

test('a wall is a soft bump, never the end: along it, away from it; a cage ends the ride', () => {
  for (const kind of KINDS) {
    const wall = flat({ push(x, z, out) { out.x = x; out.z = Math.min(z, 20); return z > 20; } }), g = world(wall, {});
    g.ride.mount(kind);
    g.input.move.y = 1; g.input.run = true;
    g.run(1.2);
    g.run(1.5);
    assert.ok(g.player.z < 20.01);
    if (g.ride.kind) { g.rig.yaw = Math.PI; g.run(3); assert.ok(g.player.z < 12, `${kind} gets away from the wall: ${g.player.z}`); }
    // At a slant it slides along.
    const s = world(wall, { x: 0, z: 10, yaw: 1 });
    s.rig.yaw = 1.1; s.ride.mount(kind); s.input.move.y = 1;
    s.run(4);
    assert.ok(s.ride.kind && s.player.x > 15, `${kind} slid ${s.player.x} m`);
  }
  const g = world(flat({ push(x, z, out) { out.x = Math.min(0.3, Math.max(-0.3, x)); out.z = Math.min(0.9, Math.max(-0.9, z)); return out.x !== x || out.z !== z; } }), {});
  assert.ok(g.ride.mount('bike'));
  g.input.move.y = 1; g.run(5);
  assert.equal(g.ride.kind, null);
  assert.ok(g.toasts.includes(WORDS.ride.narrow));
});

test('not in deep water, not up a cliff, not in the hall; a small hop', () => {
  const lake = world(flat({ depthAt: (x, z) => Math.max(0, (z - 10) * 0.1) }), {});
  lake.ride.mount('bike'); lake.input.move.y = 1; lake.run(6);
  assert.equal(lake.ride.kind, null);
  assert.ok(lake.toasts.includes(WORDS.ride.water));
  const hill = world(flat({ heightAt: (x, z) => Math.max(0, z - 10) * 1.7 }), {});
  hill.ride.mount('moto'); hill.input.move.y = 1; hill.run(6);
  assert.equal(hill.ride.kind, null);
  const hall = world(flat(), { x: HALL.x, z: HALL.gate.z + 20 });
  hall.rig.yaw = Math.PI; hall.ride.mount('moto'); hall.input.move.y = 1; hall.run(4, () => !!hall.ride.kind);
  assert.ok(!hall.ride.kind && Math.abs(hall.player.z - HALL.gate.z) < 3, 'off at the gate');
  hall.player.teleport(HALL.x, HALL.z + 10); hall.input.move.y = 0; hall.time += 9; hall.press('ride');
  assert.ok(!hall.ride.kind && hall.toasts.at(-1) === WORDS.ride.hall);
  const hop = world(flat(), {});
  hop.ride.mount('bike'); hop.input.move.y = 1; hop.run(1);
  let top = 0; hop.press('jump'); hop.run(1, () => { top = Math.max(top, hop.player.y); });
  assert.ok(top > 0.2 && top < 0.6 && !hop.ride.air, `hops ${top} m`);
});

test('talk, fight and a story end it; it does not come back by itself; the menu only pauses it', () => {
  for (const mode of ['talk', 'battle', 'cut']) {
    const g = world(flat(), {});
    g.ride.mount('moto'); g.input.move.y = 1; g.run(2);
    g.setMode('menu');
    const { z } = g.player; g.run(0.5);
    assert.ok(g.ride.kind === 'moto' && g.player.z === z);
    g.setMode('field');
    g.setMode(mode);
    assert.equal(g.ride.kind, null);
    assert.equal(g.player.actor.y, 0);
    assert.equal(g.player.actor.anim, 'idle');
    g.run(1);
    g.setMode('field'); g.input.move.y = 0; g.run(1);
    assert.equal(g.ride.kind, null);
    g.press('ride');
    assert.equal(g.ride.kind, 'moto', 'one press');
  }
  const g = world(flat(), {});
  g.ride.mount('bike'); g.run(0.6);
  g.player.teleport(50, 60, 1);
  assert.ok(!g.ride.kind && g.player.x === 50 && !g.ride.actors.bike.visible);
  g.ride.mount('bike'); g.run(0.6);
  g.player.walkTo(55, 60);
  g.run(3);
  assert.ok(!g.ride.kind && Math.abs(g.player.x - 55) < 0.3);
});

test('whoever walks along sits in front or beside; a big one runs behind and is there again', () => {
  const yao = (id) => [{ id, hp: 5, level: 5 }];
  for (const kind of KINDS) {
    const g = world(flat(), { party: yao('zaobeng') });
    g.ride.mount(kind); g.input.move.y = 1; g.run(2);
    const V = VEHICLES[kind], a = g.companion.actor;
    assert.ok(g.companion.rides);
    assert.ok(Math.hypot(a.x - g.player.x - V.guest[0], a.z - g.player.z - V.guest[2]) < 0.6 && Math.abs(a.y - V.guest[1]) < 0.2, `${kind}: sits at ${[a.x - g.player.x, a.y, a.z - g.player.z]}`);
    g.input.move.y = 0; g.press('ride'); g.run(1.5);
    assert.ok(!g.companion.rides && a.scale === 1 && a.y < 0.05);
  }
  const g = world(flat(), { party: yao('juedun') });
  g.ride.mount('bike'); g.input.move.y = 1; g.input.run = true;
  let far = 0; g.run(12, () => { far = Math.max(far, Math.hypot(g.companion.actor.x - g.player.x, g.companion.actor.z - g.player.z)); });
  assert.ok(!g.companion.rides && far < 19, `never further than ${far} m`);
});

// ------------------------------------------------------------------ the real valley

/** Points every `gap` m along a line. */
function every(line, gap = 1) {
  const out = [];
  for (let i = 1; i < line.length; i++) { const [ax, az] = line[i - 1], [bx, bz] = line[i], n = Math.max(1, Math.round(Math.hypot(bx - ax, bz - az) / gap)); for (let k = 0; k < n; k++) out.push([ax + ((bx - ax) * k) / n, az + ((bz - az) * k) / n]); }
  out.push(line.at(-1).slice(0, 2));
  return out;
}

test('both ride every road and trail of the valley in both directions, bridges and fords too, and never get stuck', { timeout: 600000 }, async () => {
  const ground = await valley(), lines = { ROAD, TEA_ROAD, OLD_LANE, STEPS, ...TRAILS }, slow = [];
  for (const kind of KINDS) for (const [name, line] of Object.entries(lines)) for (const back of [false, true]) {
    const pts = every(line).filter(([x, z]) => Math.max(Math.abs(x), Math.abs(z)) < PLAYABLE - 18 && ground.barriers.every((b) => Math.hypot(b.x - x, b.z - z) > 7) && ground.isOpen(x, z, 0.45, 3) && !(Math.abs(x - HALL.x) < HALL.w / 2 + 1 && z < HALL.gate.z + 2 && z > HALL.z - HALL.d / 2 - 1));
    if (back) pts.reverse();
    const [a, b] = [pts[0], pts[3]], g = world(ground, { x: a[0], z: a[1], yaw: Math.atan2(b[0] - a[0], b[1] - a[1]) });
    const id = `${kind} ${name}${back ? ' back' : ''}`;
    assert.ok(g.ride.mount(kind), `${id}: gets on`);
    assert.equal(g.ride.kind, kind, `${id}: this one`);
    g.input.move.y = 1; g.input.run = true;
    let at = 0, idle = 0, seconds = 0;
    const length = pts.length;
    while (at < pts.length - 2) {
      const { x, z } = g.player;
      let near = Infinity;
      for (let i = at; i < Math.min(pts.length, at + 14); i++) { const d = Math.hypot(pts[i][0] - x, pts[i][1] - z); if (d < near) { near = d; if (i > at) { at = i; idle = 0; } } }
      const ahead = pts[Math.min(pts.length - 1, at + 3 + Math.round(g.ride.speed * 0.45))];
      g.aim(...ahead);
      // Somebody who looks where he goes: off the throttle before a bend.
      const bend = Math.abs(((g.rig.yaw - g.ride.yaw + Math.PI * 3) % (Math.PI * 2)) - Math.PI);
      g.input.run = bend < 0.25;
      g.input.move.y = Math.max(0.45, Math.min(1, 1.35 - bend));
      g.step();
      seconds += DT;
      const where = `${id} at ${x.toFixed(1)}, ${z.toFixed(1)} (${at}/${pts.length})`;
      assert.equal(g.ride.kind, kind, `${where}: thrown off, "${g.toasts.at(-1)}"`);
      assert.ok((idle += DT) < 4, `${where}: stuck`);
      assert.ok(near < 8, `${where}: ${near} m off the way`);
      assert.ok(ground.depthAt(x, z) <= DEEP + 0.01 && Number.isFinite(g.player.y) && g.player.y > ground.heightAt(x, z) - 0.2 && g.player.y < ground.heightAt(x, z) + 2, `${where}: height ${g.player.y}`);
      const out = { x: 0, z: 0 };
      if (ground.push(x, z, out, 9)) assert.ok(Math.hypot(out.x - x, out.z - z) < 0.3, `${where}: inside of something`);
    }
    const mean = length / seconds;
    if (mean < 5) slow.push(`${id}: ${mean.toFixed(1)} m/s`);
  }
  assert.deepEqual(slow, [], 'quicker than running, nearly everywhere');
});

test('straight on without looking: from many places, at full speed, into whatever comes', { timeout: 300000 }, async () => {
  const ground = await valley(), starts = [[-60, 36], [0, 30], [60, 30], [-20, 60], [10, 90], [-120, 110], [140, 60], [BRIDGE.x, BRIDGE.z + 12], [160, 20], [-150, -90]];
  for (const kind of KINDS) for (const [x, z] of starts) for (let k = 0; k < 6; k++) {
    if (!ground.isOpen(x, z)) continue;
    const g = world(ground, { x, z, yaw: k * 1.05 + 0.2 });
    if (!g.ride.mount(kind)) continue;
    g.rig.yaw = k * 1.05 + 0.2; g.input.move.y = 1; g.input.run = true;
    const out = { x: 0, z: 0 };
    let lx = g.player.x, lz = g.player.z;
    g.run(8, () => {
      const p = g.player, where = `${kind} from ${x},${z}: ${p.x.toFixed(1)}, ${p.z.toFixed(1)}`;
      assert.ok(Math.max(Math.abs(p.x), Math.abs(p.z)) <= PLAYABLE + 0.5, `${where}: over the edge`);
      assert.ok(ground.depthAt(p.x, p.z) < 0.75, `${where}: ${ground.depthAt(p.x, p.z)} m deep`);
      if (ground.push(p.x, p.z, out, 9)) assert.ok(Math.hypot(out.x - p.x, out.z - p.z) < 0.35, `${where}: in a wall`);
      assert.ok(Math.hypot(p.x - lx, p.z - lz) < 1.6, `${where}: jumped`);
      lx = p.x; lz = p.z;
    });
    // And it can always leave again, on foot or on wheels.
    const s = [g.player.x, g.player.z];
    let best = 0;
    for (const a of [Math.PI, 2, -2, 1, -1]) { g.rig.yaw = k * 1.05 + 0.2 + a; g.run(1.5); best = Math.max(best, Math.hypot(g.player.x - s[0], g.player.z - s[1])); if (best > 2) break; }
    assert.ok(best > 2, `${kind}: stuck at ${s.map((v) => v.toFixed(1))}`);
  }
});

test('people step out of the way and nobody is run over; the bell makes them wave', async () => {
  const ground = await valley();
  for (const kind of KINDS) for (const id of ['folk5', 'folk3', 'laoni', 'folk1']) for (const from of [0, 1, 2, 3]) {
    const g = world(ground, { x: 0, z: 60 });
    g.story = { folk: new Folk(g) };
    const p = g.story.folk.get(id).actor, a = from * 1.57 + 0.3, x = p.x + Math.sin(a) * 14, z = p.z + Math.cos(a) * 14;
    if (!ground.isOpen(x, z) || ground.sight(x, 1.2 + ground.heightAt(x, z), z, p.x, p.y + 1.2, p.z) < 1) continue;
    g.player.teleport(x, z, a + Math.PI);
    if (!g.ride.mount(kind)) continue;
    g.input.move.y = 1; g.input.run = true;
    let least = 9;
    g.run(3, () => { if (g.ride.kind) { g.aim(p.x, p.z); if (Math.hypot(p.x - g.player.x, p.z - g.player.z) < 1.5) g.rig.yaw = g.ride.yaw; } g.story.folk.update(DT); least = Math.min(least, Math.hypot(p.x - g.player.x, p.z - g.player.z)); });
    assert.ok(least > 0.45, `${kind} towards ${id}: ${least} m`);
  }
  const g = world(ground, { x: PEOPLE.laoni.x + 5, z: PEOPLE.laoni.z - 5 });
  g.story = { folk: new Folk(g) };
  g.ride.mount('bike');
  assert.ok(g.ride.ring() && g.sounds.includes('bike-bell'));
  assert.equal(g.story.folk.get('laoni').actor.anim, 'wave');
});

test('nobody who chases ever catches a rider, off the road and uphill too; the shy ones jump aside', () => {
  for (const slope of [0, 0.3]) for (const kind of KINDS) {
    const ground = flat({ surfaceAt: () => 'grass', heightAt: (x, z) => z * slope }), g = world(ground, { x: 200, z: 200 });
    const sim = new WildSim({ ground, regions: [] });
    const w = sim.spawn({ species: 'juedun', level: 9, x: 200, z: 196.5, yaw: 0 });
    let met = 0, chased = false; sim.onContact = () => { met++; };
    const see = () => { const s = g.player.state; sim.step(DT, { x: s.x, y: s.y, z: s.z, vx: s.vx, vz: s.vz, speed: g.player.speed, run: g.player.running, ride: !!g.ride.kind && g.player.speed > 4, level: 6, active: true, battle: false }); };
    g.ride.mount(kind); g.input.move.y = 1; g.input.run = true;
    g.run(9, () => { see(); chased ||= w.state === 'charge'; });
    assert.ok(chased && !met, `${kind}, slope ${slope}: chased ${chased}, met ${met}`);
    assert.ok(CHASE.speed < RIDE[kind].fast * RIDE[kind].off);
  }
  let hit = 0;
  for (let k = 0; k < 12; k++) {
    const ground = flat(), g = world(ground, { x: 200, z: 200 }), sim = new WildSim({ ground, regions: [], seed: `shy${k}` });
    const w = sim.spawn({ species: k % 2 ? 'wulian' : 'dingdang', level: 5, x: 200 + (k - 6) * 0.12, z: 235, yaw: k });
    sim.onContact = () => { hit++; };
    g.ride.mount(k % 3 ? 'moto' : 'bike'); g.input.move.y = 1; g.input.run = true;
    let leapt = false;
    g.run(5, () => { const s = g.player.state; sim.step(DT, { x: s.x, y: s.y, z: s.z, vx: s.vx, vz: s.vz, speed: g.player.speed, run: true, ride: true, level: 6, active: true, battle: false }); leapt ||= w.leap > 0; });
    assert.ok(leapt, `${k} jumped`);
  }
  assert.equal(hit, 0);
});

test('saves: flags and the choice survive; old games past the gift own what was given', () => {
  const s = { ...newState(), step: 'explore', party: [{ id: 'zaobeng', level: 8 }], flags: { licence: true } };
  assert.deepEqual([mend(s).flags.bike, mend(s).flags.moto], [true, undefined]);
  assert.deepEqual([mend({ ...s, step: 'hall' }).flags.bike, mend({ ...s, step: 'free' }).flags.moto], [true, true]);
  assert.equal(mend({ ...s, step: 'parcel' }).flags.bike, undefined);
  const again = decode(encode({ ...s, flags: { bike: true, moto: true, ride: 'bike' } }));
  assert.deepEqual(again.flags, { bike: true, moto: true, ride: 'bike' });
  assert.ok(inTown(PEOPLE.laoni.x, PEOPLE.laoni.z));
});

test('the real story on the real ground: given, ridden, talked, fought, saved, loaded', { timeout: 120000 }, async () => {
  const ground = await valley(), m = new Map(), shelf = { localStorage: { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k) } }, flush = () => new Promise((done) => setImmediate(done));
  const open = (x, z, yaw) => {
    const g = world(ground, { x, z, yaw, flags: {} }), timers = new Set(), now = async (v) => v, lines = g.lines = [];
    Object.assign(g, {
      hour: 12, errors: [], query: new URLSearchParams(''), isTouch: false, fights: 0, store: createStore(shelf), wild: { enabled: true, calm() {}, release() {}, heard() {} },
      wait: (s) => new Promise((done) => timers.add({ at: g.time + s, done })), setHour(h) { g.hour = h; },
      stage: { async fight() { const { mode } = g; g.setMode('battle'); g.fights++; assert.equal(g.ride.kind, null, 'nobody fights from the saddle'); await g.wait(0.5); g.setMode(mode); return { outcome: 'win' }; } },
    });
    Object.assign(g.input, { prompt: null, setPrompt(p) { this.prompt = p; } });
    Object.assign(g.actors, { prepare() {} });
    Object.assign(g.rig, { shot: () => now(), release: () => now(), track() {} });
    Object.assign(g.audio, { start() {}, music() {}, hum() {}, melody: () => 1 });
    Object.assign(g.ui, { title: ({ hasSave }) => now({ hero: 'mang', fresh: !hasSave }), fade: () => now(), hud() {}, anchor() {}, unanchor() {}, banner() {}, say(o) { lines.push(o.text); assert.notEqual(g.mode, 'field'); assert.equal(g.ride.kind, null, 'nobody talks from the saddle'); return now(); }, phone: () => now(), choose: () => now(0), battle: { result: () => now() } });
    g.live = async (seconds, fn) => { for (let s = 0; s < seconds; s += DT) { fn?.(); g.step(); for (const q of timers) if (g.time >= q.at) { timers.delete(q); q.done(); } await flush(); if (g.errors.length) throw g.errors[0]; } };
    g.story = new Story(g);
    g.story.prepare();
    g.late = (dt) => g.story.update(dt);
    return g;
  };
  const g = open(-20, 42, -Math.PI / 2);
  await g.story.begin();
  g.story.jump('parcel');
  delete g.state.flags.bike; delete g.state.flags.moto; delete g.state.flags.ride;
  g.player.teleport(-20, 42, -Math.PI / 2);
  // Hurries down the main street past the shop: he is called back.
  await g.live(12, () => { g.rig.yaw = -Math.PI / 2; g.input.move.y = 1; g.input.run = true; });
  g.input.move.y = 0;
  await g.live(8);
  assert.ok(g.state.flags.bike && g.lines.some((l) => l.includes('你师父的车')), 'the bicycle reaches whoever hurries');
  assert.ok(g.mode === 'field' && !g.ride.kind && !g.story.extras.length);
  // Rides to the parcel shop; the talk there ends the ride, one press brings it back.
  g.press('ride');
  assert.equal(g.ride.kind, 'bike');
  const X = PEOPLE.xiaoyu;
  await g.live(12, () => { const d = Math.hypot(X.x - g.player.x, X.z - g.player.z); if (g.ride.kind) g.aim(X.x, X.z + 1); g.input.move.y = g.ride.kind && d > 1.9 ? Math.min(1, d / 8) : 0; if (g.mode === 'field' && d < 2.4 && !g.state.flags.licence) g.input.keys.add('act'); });
  assert.ok(g.state.flags.licence, `talked from ${[g.player.x, g.player.z].map(Math.round)}, ${g.input.prompt}`);
  await g.live(3);
  assert.equal(g.ride.kind, null);
  g.press('ride');
  assert.equal(g.ride.kind, 'bike');
  // Somebody wild is met in the saddle.
  await g.live(1);
  g.story.contact({ species: 'jieke', level: 5, actor: g.actors.add('jieke', { x: g.player.x, z: g.player.z + 1 }) }, 'normal');
  await g.live(4);
  assert.ok(g.fights === 1 && g.mode === 'field' && !g.ride.kind);
  // The way to Explore brings the motorcycle.
  g.story.jump('explore');
  delete g.state.flags.moto;
  g.story.next('explore');
  g.player.teleport(-60, 60, 0);
  await g.live(18);
  assert.ok(g.state.flags.moto, 'the motorcycle comes after him');
  g.press('ride');
  assert.equal(g.ride.kind, 'moto');
  await g.live(1);
  g.story.save();
  const h = open(0, 40, 0);
  await h.story.begin();
  await h.live(1);
  assert.deepEqual([h.state.flags.bike, h.state.flags.moto, h.state.flags.ride], [true, true, 'moto']);
  assert.equal(h.ride.kind, null, 'he starts on foot');
  h.press('ride');
  assert.equal(h.ride.kind, 'moto');
  // Whoever leaves the town by the tea road without ever passing the shop is called back as well.
  const t = open(20, 45, 0);
  await t.story.begin();
  t.story.jump('parcel');
  delete t.state.flags.bike; delete t.state.flags.moto; delete t.state.flags.ride;
  t.player.teleport(20, 45, 0);
  await t.live(9, () => { t.rig.yaw = 0; t.input.move.y = t.mode === 'field' && !t.state.flags.bike ? 1 : 0; t.input.run = true; });
  await t.live(8);
  assert.ok(t.state.flags.bike && t.mode === 'field', `called back at ${[t.player.x, t.player.z].map(Math.round)}`);
});

test('wedged with a post between wheel and tub: he lifts it round, whichever way he wants to go', async () => {
  const ground = await valley();
  for (const yaw of [0.65, 2, -1, 3.5]) {
    const g = world(ground, { x: 13.5, z: 124.2, yaw: 0.65 }); // the signpost on the tea hill
    assert.ok(g.ride.mount('moto'));
    g.input.move.y = 1; g.rig.yaw = yaw;
    let jump = 0, x = g.ride.x, z = g.ride.z;
    g.run(5, () => { jump = Math.max(jump, Math.hypot(g.ride.x - x, g.ride.z - z)); x = g.ride.x; z = g.ride.z; });
    assert.equal(g.ride.kind, 'moto');
    assert.ok(Math.hypot(g.ride.x - 13.5, g.ride.z - 124.2) > 5, `away towards ${yaw}`);
    assert.ok(jump < 0.7, `carried, not beamed: ${jump}`);
  }
});

test('straight on is where the nose points while the lens still swings round; a hand on the lens leads', () => {
  const g = world(flat(), { x: 100 }), { ride: r } = g;
  r.mount('moto'); r.speed = 10; r.yaw = 0.6; g.rig.yaw = 0; g.rig.hold = 3;
  g.input.move = { x: 0, y: 1 };
  assert.ok(Math.abs(r.ahead(g.rig) - 0.51) < 0.02);
  g.input.move = { x: 1, y: 0.2 };
  assert.equal(r.ahead(g.rig), 0, 'to the side means to the side of the picture');
  g.input.move = { x: 0, y: 1 }; g.rig.hold = 0.3;
  assert.equal(r.ahead(g.rig), 0);
  g.rig.hold = 3; r.yaw = 2;
  assert.equal(r.ahead(g.rig), 0, 'turning back is turning back');
});

test('the keys of the vehicles work at once after a talk, the key that closed it does not', () => {
  const pad = { quiet: 0.2, queued: {}, game: { mode: 'field' } };
  for (const n of ['ride', 'swap', 'act', 'jump']) Input.prototype.press.call(pad, n);
  assert.deepEqual(pad.queued, { ride: true, swap: true });
  pad.queued = {}; pad.game.mode = 'talk'; Input.prototype.press.call(pad, 'ride');
  assert.deepEqual(pad.queued, {});
});

test('the lamp lies on the road at night and is nothing by day', () => {
  const list = [], b = new Beam({ add: (o) => list.push(o) }), hill = flat({ heightAt: (x, z) => z * 0.1, waterAt: () => -9 });
  b.update(0, hill, 0, 0, 0);
  assert.equal(list[0].visible, false);
  b.update(1, hill, 0, 0, 0, 4);
  assert.ok(list.length === 1 && list[0].visible);
  for (let i = 0; i < b.pos.length; i += 3) { assert.ok(Math.abs(b.pos[i + 1] - b.pos[i + 2] * 0.1 - 0.05) < 1e-5); assert.ok(b.pos[i + 2] > 0.8 && b.pos[i + 2] < 15.1 && Math.abs(b.pos[i]) < 4.1); }
});

test('whoever wants less motion gets no streaks and no swinging lens', () => {
  const before = globalThis.matchMedia, ks = [];
  for (const matches of [false, true]) {
    globalThis.matchMedia = () => ({ matches });
    const g = world(flat(), { x: 200 });
    globalThis.matchMedia = before;
    g.camera = {}; let most = 0; g.wind = { update: (dt, c, k) => { most = Math.max(most, k); } };
    g.ride.mount('moto'); g.input.move.y = 1; g.input.run = true; g.run(4);
    assert.equal(g.ride.calm, matches);
    ks.push(most);
  }
  assert.ok(ks[0] > 0.9 && ks[1] === 0);
});
