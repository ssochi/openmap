// 道士下山, walking the world: ground, hero, camera, companion and the wild yaoguai (src/game/field/), without a browser.
import test from 'node:test';
import assert from 'node:assert/strict';
import { PerspectiveCamera } from 'three';
import * as skeleton from '../maps/yunjiao.js';
import { Companion } from '../src/game/field/companion.js';
import { CameraRig, VIEW } from '../src/game/field/camera.js';
import { WADE, createGround } from '../src/game/field/ground.js';
import { FEET, Player } from '../src/game/field/player.js';
import { bodyState, moveBody, wrap } from '../src/game/field/steer.js';
import { CHASE, WildSim, quota } from '../src/game/field/wildSim.js';
import { BRIDGE, BUILDINGS, PLAYABLE, REGIONS, inTown, regionAt } from '../src/game/data/places.js';
import { defineActor } from '../src/game/actors.js';
import { WorldMap } from '../src/world/WorldMap.js';

const DT = 1 / 60;
/** A map made of formulas: height(x, z), water level(x, z). */
const fakeMap = (height = () => 0, water = () => -Infinity, size = 512) => ({
  size, waters: [{ kind: 'sea' }], horizonOptions: null, scatterer: { instances: [] }, waterLevelAt: (x, z) => (water(x, z) > height(x, z) ? water(x, z) : -Infinity),
  terrain: { size, heightAt: height, minMax: () => ({ min: 0, max: 1 }), inBounds: (x, z, m = 0) => Math.abs(x) <= size / 2 - m && Math.abs(z) <= size / 2 - m },
});
const plain = (o = {}) => createGround(fakeMap(o.height, o.water), { colliders: o.colliders ?? [], decks: o.decks ?? [] });
const deg = (r) => (r * 180) / Math.PI;
defineActor({ id: 'test-yao', size: 0.6, height: 0.6, radius: 0.3, model: () => null, pose() {} });

/** The parts of the game object that field/ uses, with a stick to push. */
function fakeGame(ground, { x = 0, z = 0, party = null } = {}) {
  const on = [], sounds = [];
  const game = {
    ground, sounds, mode: 'field', hour: 12, isTouch: false, mobile: false, ready: true, state: { hero: 'mang', party },
    actors: {
      list: [],
      add(kind, o) { const a = { kind, x: 0, y: 0, z: 0, yaw: 0, scale: 1, visible: true, fade: 1, speed: 0, phase: 0, anim: 'idle', mood: 'calm', look: { yaw: 0, pitch: 0 }, ...o, play(n) { this.anim = n; return Promise.resolve(); } }; a.heading = a.yaw; this.list.push(a); return a; },
      remove(a) { this.list.splice(this.list.indexOf(a), 1); },
    },
    input: { move: { x: 0, y: 0 }, look: { x: 0, y: 0 }, run: false, enabled: true, jump: false, pressed(n) { return n === 'jump' && this.jump; } },
    audio: { sfx: (n) => sounds.push(n) }, ui: { anchor() {}, unanchor() {} }, engine: { fov: 50 },
    camera: new PerspectiveCamera(50, 16 / 9, 0.1, 1000), on: (t, fn) => on.push(fn),
    setMode(mode) { const from = this.mode; this.mode = mode; for (const fn of on) fn({ mode, from }); },
    frame(dt = DT) { this.player.update(dt); this.wild?.update(dt); this.companion?.update(dt); this.rig.update(dt); for (const a of this.actors.list) a.phase += (a.speed * dt) / 1.4; },
    run(seconds, dt = DT, each) { for (let i = 0; i < Math.round(seconds / dt); i++) { this.frame(dt); each?.(i * dt); } },
  };
  game.player = new Player(game);
  game.rig = new CameraRig(game);
  game.player.teleport(x, z, 0);
  return game;
}

// ------------------------------------------------------------------ ground

test('ground: walkers go round houses, even at a run, and find a way out from inside', () => {
  const g = plain({ colliders: [{ x: 0, z: 10, hw: 4, hd: 3, rotation: 0.5 }] });
  const game = fakeGame(g, { x: 0.4, z: 0 });
  const local = (x, z) => { const c = Math.cos(0.5), s = Math.sin(0.5), dx = x, dz = z - 10; return [Math.abs(dx * c - dz * s) - 4, Math.abs(dx * s + dz * c) - 3]; };
  game.input.move.y = 1; game.input.run = true;
  let least = Infinity;
  game.rig.update = () => {}; // the view stays: straight on
  game.run(8, 1 / 20, () => { const [u, v] = local(game.player.x, game.player.z); least = Math.min(least, Math.max(u, v)); });
  assert.ok(least > 0.2, `came as near as ${least} m`);
  assert.ok(game.player.z > 20, `slid along the wall and past it: z = ${game.player.z}`);
  const out = { x: 0, z: 0 };
  assert.ok(g.props.resolve(0.5, 10.5, out));
  assert.ok(Math.max(...local(out.x, out.z)) > 0.34);
});

test('ground: a deck carries over deep water, its railings hold, the river next to it stops walkers', () => {
  // A river along x, 9 m wide and 2 m deep; a deck of 14 m over it along z.
  const bed = (x, z) => (Math.abs(z) < 5 ? -2 * Math.min(1, (5 - Math.abs(z)) / 1.5) : 0);
  const g = plain({ height: bed, water: (x, z) => (Math.abs(z) < 5 ? -0.2 : -Infinity), decks: [{ x: 0, z: 0, w: 3.2, length: 14, rotation: 0, y: 0.1, rise: 1.4 }] });
  assert.equal(g.heightAt(0, 0), 1.5);
  assert.equal(g.waterAt(0, 0), -Infinity);
  assert.ok(g.waterAt(3, 0) > -1);
  const game = fakeGame(g, { x: 0.2, z: -11 });
  game.rig.update = () => {};
  game.input.move.y = 1; game.input.run = true;
  let top = 0, jolt = 0, y = game.player.y;
  game.run(4, DT, () => { top = Math.max(top, game.player.y); jolt = Math.max(jolt, Math.abs(game.player.y - y)); y = game.player.y; });
  assert.ok(game.player.z > 9 && top > 1.4, `crossed: z ${game.player.z}, top ${top}`);
  assert.ok(jolt < 0.09, `no step at the ends: ${jolt} m in a frame`);
  // Sideways on the deck: the railing.
  game.player.teleport(0, 0, Math.PI / 2);
  game.rig.yaw = Math.PI / 2;
  game.run(2);
  assert.ok(Math.abs(game.player.x) < 1.3 && game.player.y > 1.3);
  // Into the river beside it: stops at wading depth, running and jumping.
  for (const jump of [false, true]) {
    game.player.teleport(12, -9, 0);
    game.rig.yaw = 0;
    game.input.jump = jump;
    let deepest = 0;
    game.run(3, 1 / 30, () => { deepest = Math.max(deepest, g.depthAt(game.player.x, game.player.z)); });
    assert.ok(deepest > 0.2 && deepest < WADE + 0.1, `waded ${deepest} m deep`);
  }
  assert.ok(game.sounds.includes('splash') && game.sounds.includes('jump'));
});

test('ground: sight stops at walls, hills and not at the floor below', () => {
  const g = plain({ height: (x) => (x > 20 ? 6 : 0), colliders: [{ x: 0, z: 10, hw: 4, hd: 2, rotation: 0, h: 4 }] });
  assert.ok(Math.abs(g.sight(0, 1, 0, 0, 1, 16) - 7.92 / 16) < 0.01);
  assert.equal(g.sight(0, 1, 0, 14, 1, 16), 1);
  assert.equal(g.sight(0, 6, 0, 0, 6, 16), 1, 'over the roof');
  assert.ok(Math.abs(g.sight(10, 1, 0, 30, 1, 0) - 0.5) < 0.03);
  assert.equal(g.sight(0, 1, -5, 10, 1, -5), 1);
});

test('the skeleton map: ground is finite, houses are solid, the hero crosses the stone bridge', () => {
  const map = new WorldMap(skeleton.config);
  skeleton.default(map);
  const g = createGround(map), out = { x: 0, z: 0 };
  for (const b of BUILDINGS) assert.ok(g.props.resolve(b.x, b.z, out), b.id);
  assert.ok(g.heightAt(BRIDGE.x, BRIDGE.z) >= BRIDGE.y + BRIDGE.rise - 0.01);
  for (let i = 0; i < 400; i++) assert.ok(Number.isFinite(g.heightAt(((i * 37) % 512) - 256, ((i * 91) % 512) - 256)));
  assert.equal(g.surfaceAt(0, 40), 'stone');
  assert.equal(g.surfaceAt(-150, -120), 'grass');
  assert.ok(g.margin === 256 - PLAYABLE);
});

// ------------------------------------------------------------------ hero

test('hero: walks 4.5 and runs 7 m/s, turns in an arc, pivots quickly, never leaves the map', () => {
  const game = fakeGame(plain()), { player: p, input } = game;
  game.rig.update = () => {};
  input.move.y = 1;
  game.run(1);
  assert.ok(Math.abs(p.speed - 4.5) < 0.05, `${p.speed}`);
  input.run = true;
  game.run(1);
  assert.ok(Math.abs(p.speed - 7) < 0.05 && p.running);
  // Back: the body turns first; half a turn takes less than half a second.
  input.move.y = -1;
  let t = 0;
  while (Math.abs(wrap(p.yaw - Math.PI)) > 0.1 && t < 2) { game.frame(); t += DT; }
  assert.ok(t > 0.15 && t < 0.55, `half a turn in ${t} s`);
  // The heading never jumps.
  let jump = 0, yaw = p.yaw;
  for (let i = 0; i < 300; i++) { input.move.x = Math.sin(i / 20); input.move.y = Math.cos(i / 33); game.frame(); jump = Math.max(jump, Math.abs(wrap(p.yaw - yaw))); yaw = p.yaw; }
  assert.ok(jump < 0.25, `${deg(jump)} degrees in a frame`);
  input.move.x = 1; input.move.y = 0;
  game.run(60, 1 / 20);
  assert.ok(Math.abs(p.x) <= PLAYABLE + 0.01 && Math.abs(p.x) > PLAYABLE - 3);
  input.move.x = 0;
  game.run(0.5);
  assert.ok(p.speed < 0.01, 'stands');
});

test('hero: a small jump, footsteps, no control outside the field, moved by others', async () => {
  const game = fakeGame(plain()), { player: p, input } = game;
  input.jump = true;
  let top = 0;
  game.run(0.1); input.jump = false;
  game.run(0.8, DT, () => { top = Math.max(top, p.y); });
  assert.ok(top > 0.5 && top < 1, `jumps ${top} m`);
  assert.equal(p.y, 0);
  input.move.y = 1;
  game.run(2);
  assert.ok(game.sounds.filter((s) => s === 'step-grass').length >= 5);
  game.setMode('talk');
  game.run(0.5);
  const { z } = p;
  game.run(1);
  assert.equal(p.z, z);
  p.actor.x = 20; p.actor.z = 5; // a story puts him elsewhere
  game.setMode('field'); input.move.y = 0;
  game.run(0.2);
  assert.ok(Math.abs(p.x - 20) < 1e-6);
  const arrived = p.walkTo(28, 5);
  game.setMode('cut');
  game.run(3);
  assert.equal(await arrived, true);
  assert.ok(Math.hypot(p.x - 28, p.z - 5) < 0.3);
  p.face(p.x, p.z + 5);
  game.run(1);
  assert.ok(Math.abs(p.yaw) < 0.05);
});

test('hero: walkTo goes round a house', async () => {
  const game = fakeGame(plain({ colliders: [{ x: 0, z: 10, hw: 5, hd: 3, rotation: 0 }] }));
  const done = game.player.walkTo(0.5, 20, { run: true });
  game.run(12, 1 / 30);
  assert.equal(await done, true);
});

// ------------------------------------------------------------------ camera

test('camera: never below ground or inside walls, whatever the player does; no jumps in the open', () => {
  const height = (x, z) => 3 * Math.sin(x / 9) * Math.cos(z / 11) + (x > 40 ? (x - 40) * 0.7 : 0);
  const boxes = [[8, 8, 4, 5, 0.4], [-8, 14, 5, 4, -0.2], [2, 26, 6, 3, 0]].map(([x, z, hw, hd, rotation]) => ({ x, z, hw, hd, rotation, h: 12 }));
  const g = plain({ height, colliders: boxes });
  const game = fakeGame(g), { input, camera } = game;
  let inside = 0, low = Infinity;
  for (let i = 0; i < 60 * 60; i++) {
    input.move.x = Math.sin(i / 170); input.move.y = Math.cos(i / 260); input.run = i % 900 > 500;
    input.look.x = i % 700 < 60 ? 0.05 : 0; input.look.y = i % 1100 < 40 ? 0.03 : i % 1100 > 1060 ? -0.03 : 0;
    game.frame();
    const { x, y, z } = camera.position;
    assert.ok(Number.isFinite(x + y + z));
    low = Math.min(low, y - g.heightAt(x, z));
    for (const b of boxes) { const c = Math.cos(b.rotation), s = Math.sin(b.rotation), dx = x - b.x, dz = z - b.z; if (Math.abs(dx * c - dz * s) < b.hw && Math.abs(dx * s + dz * c) < b.hd) inside++; }
  }
  assert.ok(low > 0.1, `lens ${low} m over the ground`);
  assert.equal(inside, 0, 'frames inside a house');
});

test('camera: follows without jitter up a flight of steps, swings behind by itself, leaves a hand alone', () => {
  const stairs = (x, z) => (z > 4 ? Math.floor((Math.min(z, 24) - 4) / 0.4) * 0.17 : 0); // hard steps, 23 degrees
  const game = fakeGame(plain({ height: stairs })), { input, camera, rig } = game;
  input.move.y = 1; input.run = true;
  const ys = [];
  game.run(3, DT, () => ys.push(camera.position.y));
  let jitter = 0;
  for (let i = 40; i < ys.length - 1; i++) jitter = Math.max(jitter, Math.abs(ys[i + 1] - 2 * ys[i] + ys[i - 1]));
  assert.ok(jitter < 0.012, `${jitter} m per frame per frame`);
  // Walking to the right for a few seconds turns the view; not while the player looks round by hand.
  const flat = fakeGame(plain());
  flat.input.move.x = 1;
  flat.run(0.5);
  const y0 = flat.rig.yaw;
  flat.input.look.x = 1e-6;
  flat.run(1.5);
  assert.ok(Math.abs(wrap(flat.rig.yaw - y0)) < 0.01);
  flat.input.look.x = 0;
  flat.run(3.5);
  const swung = Math.abs(wrap(flat.rig.yaw - y0));
  assert.ok(swung > 0.7 && swung < 4, `${deg(swung)} degrees`);
  assert.ok(rig.dist > 0);
});

test('camera: a wall behind the hero pulls it in at once and lets it out slowly', () => {
  const game = fakeGame(plain({ colliders: [{ x: 0, z: -6, hw: 9, hd: 2, rotation: 0 }] }), { z: 6 }), { rig, input } = game;
  game.run(1);
  assert.ok(Math.abs(rig.dist - VIEW.dist) < 0.1);
  game.player.teleport(0, -2.5, 0);
  assert.ok(rig.dist > 3, 'a cut looks for a side with room');
  rig.yaw = 0; input.looking = true; // held there by hand
  game.run(0.5);
  assert.ok(rig.dist < 2.6 && rig.dist > 0.5, `${rig.dist}`);
  assert.ok(game.camera.position.y > 1.6, 'looks over the shoulder');
  input.looking = false;
  const near = rig.dist;
  input.move.y = 1;
  game.run(0.2);
  assert.ok(rig.dist < near + 1.2);
  game.run(6);
  assert.ok(rig.dist > VIEW.dist * 0.95);
  // Left alone with the wall in its back it slides along it.
  game.player.teleport(0, -2.5, 0);
  rig.yaw = 0; input.move.y = 0; input.looking = false;
  game.run(4);
  assert.ok(rig.dist > 2.4 && Math.abs(rig.yaw) > 0.5, `${rig.dist} m at ${deg(rig.yaw)} degrees`);
});

test('camera: shots, tracks and the way back', async () => {
  const game = fakeGame(plain()), { rig, camera } = game;
  const there = rig.shot({ from: [10, 5, 10], at: [0, 1, 0], fov: 35, seconds: 1 });
  let step = 0, x = camera.position.x;
  game.run(1.1, DT, () => { step = Math.max(step, Math.abs(camera.position.x - x)); x = camera.position.x; });
  await there;
  assert.ok(step < 0.4);
  assert.deepEqual(camera.position.toArray().map((v) => Math.round(v * 100) / 100), [10, 5, 10]);
  assert.equal(game.engine.fov, 35);
  rig.shake(1);
  game.run(0.1);
  assert.ok(Math.abs(camera.position.x - 10) < 0.3);
  let t = 0;
  rig.track((dt) => { t += dt; return { from: [Math.sin(t) * 6, 3, Math.cos(t) * 6], at: [0, 1, 0] }; });
  game.run(2);
  assert.ok(Math.abs(Math.hypot(camera.position.x, camera.position.z) - 6) < 0.05);
  const back = rig.release(0.5);
  game.run(0.6);
  await back;
  assert.ok(!rig.busy && camera.position.distanceTo({ x: 0, y: 1.3, z: 0 }) < VIEW.dist + 0.6);
});

// ------------------------------------------------------------------ companion

test('companion: keeps up at a run, keeps off his feet, sits down, comes hopping', () => {
  const g = plain({ colliders: [{ x: 9, z: 30, hw: 5, hd: 5, rotation: 0 }] });
  const game = fakeGame(g, { party: [{ id: 'test-yao', level: 5, hp: 10 }] }), { input, player: p } = game, c = game.companion = new Companion(game);
  assert.equal(c.actor.kind, 'test-yao');
  input.move.y = 1; input.run = true;
  let far = 0, near = Infinity;
  const watch = () => { const d = Math.hypot(c.actor.x - p.x, c.actor.z - p.z); far = Math.max(far, d); near = Math.min(near, d); };
  game.run(6, DT, watch);
  assert.ok(far < 5 && near > 0.55, `${near} .. ${far} m`);
  // Straight back at it.
  input.move.y = -1; input.run = false; near = Infinity;
  game.run(3, DT, watch);
  assert.ok(near > 0.5, `${near} m`);
  input.move.y = 0;
  game.run(8);
  assert.equal(c.actor.anim, 'down');
  assert.ok(c.actor.speed < 0.01);
  // Left behind.
  p.actor.x += 60;
  game.run(1);
  assert.ok(Math.hypot(c.actor.x - p.x, c.actor.z - p.z) < 4);
  game.state.party = [];
  game.run(0.1);
  assert.equal(c.actor, null);
});

// ------------------------------------------------------------------ wild yaoguai

const FIELD = { id: 'test', at: [[0, 0, 60]], reach: 0, count: 0, kinds: [['juedun', 1, 6, 6]] };
/** One yaoguai on a plain and a hero who does `act(t, hero, w)`. */
function meet({ species = 'juedun', level = 6, d, yaw = 0, act, seconds = 16, ground = plain(), at = [-190, 60] }) {
  const sim = new WildSim({ ground, regions: [], seed: 'meet' });
  const w = sim.spawn({ species, level, x: at[0], z: at[1], yaw });
  w.fade = 1;
  w.enter = 0;
  sim.enter(w, 'look', 60);
  const p = { x: at[0], y: 0, z: at[1] + d, vx: 0, vz: 0, speed: 0, run: false, level: 6, active: true, battle: false }, log = { contact: null, least: Infinity, bumped: false, warned: null, gaveUp: null };
  sim.onContact = (_, opening) => { log.contact = { t: log.t, opening }; };
  sim.onBump = () => { log.bumped = true; };
  sim.onWarn = () => { log.warned ??= log.t; };
  sim.onGiveUp = () => { log.gaveUp ??= log.t; };
  for (log.t = 0; log.t < seconds && !log.contact; log.t += DT) {
    p.vx = p.vz = 0;
    act?.(log.t, p, w, log);
    p.speed = Math.hypot(p.vx, p.vz); p.run = p.speed > 5;
    p.x += p.vx * DT; p.z += p.vz * DT; p.y = ground.heightAt(p.x, p.z);
    sim.update(DT, p);
    if (w.state === 'charge') log.least = Math.min(log.least, Math.hypot(w.x - p.x, w.z - p.z));
  }
  return { ...log, w, p, sim };
}
const flee = (speed, delay = 0, side = 0) => (t, p, w, log) => {
  if (log.warned === null || t < log.warned + delay) return;
  const a = Math.atan2(p.x - w.x, p.z - w.z) + side;
  if (log.a === undefined) log.a = a;
  p.vx = Math.sin(log.a) * speed; p.vz = Math.cos(log.a) * speed;
};

test('chase: walking away gets you caught, from anywhere it sees you', () => {
  for (const d of [3, 5, 7, 8.9]) for (const side of [0, 0.6, -1]) {
    const m = meet({ d, act: flee(FEET.walkSpeed, 0, side) });
    assert.ok(m.warned !== null && m.contact, `${d} m, ${side} rad: caught`);
    assert.equal(m.contact.opening, 'chased');
    assert.ok(m.contact.t - m.warned > CHASE.warn && m.contact.t - m.warned < CHASE.time + CHASE.warn);
  }
});

test('chase: running always escapes, also with half a second of fright, at any frame rate and into any direction away', () => {
  for (const d of [4, 5.9, 7, 8.9]) for (const side of [0, 0.5, -0.9]) for (const delay of [0, 0.5]) {
    const m = meet({ d, act: flee(FEET.runSpeed, delay, side) });
    assert.ok(m.warned !== null, 'it noticed');
    assert.equal(m.contact, null, `${d} m, ${side} rad, ${delay} s: escaped`);
    assert.ok(m.gaveUp - m.warned <= CHASE.warn + CHASE.time + 0.1);
    assert.ok(m.least > 1.3, `never nearer than ${m.least} m`);
  }
});

test('chase: heard behind, not seen; gives up at 32 m, trots home, forgives ten seconds', () => {
  // Behind its back, standing 5 m away: nothing. Running there: heard.
  assert.equal(meet({ d: 5, yaw: Math.PI, seconds: 4, act: (t, p, w) => { w.yaw = Math.PI; w.watch = false; } }).warned, null);
  assert.ok(meet({ d: 5.5, yaw: Math.PI, seconds: 1.5, act: (t, p) => { p.vx = 7 * (Math.floor(t * 4) % 2 ? 1 : -1); } }).warned !== null);
  const m = meet({ d: 8, act: flee(FEET.runSpeed), seconds: 30 });
  assert.ok(Math.hypot(m.w.x - m.w.home.x, m.w.z - m.w.home.z) < 9, 'back at home');
  let most = 0;
  const far = meet({ d: 8.9, seconds: 12, act: (t, p, w, log) => { flee(5.6)(t, p, w, log); most = Math.max(most, Math.hypot(w.x - w.home.x, w.z - w.home.z)); } });
  assert.ok(far.contact || most < CHASE.leash + 1.5, `${most} m`);
  // Right after giving up it lets him stand next to it.
  const { sim, w, p } = m;
  sim.giveUp(w);
  p.x = w.x + 2; p.z = w.z;
  for (let t = 0; t < 9; t += DT) sim.update(DT, p);
  assert.notEqual(w.state, 'charge');
});

test('chase: one at a time, not into town, not through a house or the river', () => {
  const ground = plain();
  const sim = new WildSim({ ground, regions: [], seed: 'two' }), p = { x: -190, y: 0, z: 68, vx: 0, vz: 7, speed: 7, run: true, level: 6, active: true, battle: false };
  for (const x of [-193, -190, -187]) sim.enter(sim.spawn({ species: 'juedun', level: 6, x, z: 60, yaw: 0 }), 'look', 60);
  let most = 0;
  for (let t = 0; t < 12; t += DT) { p.z += 7 * DT; sim.update(DT, p); most = Math.max(most, sim.list.filter((w) => w.state === 'charge' || w.state === 'warn').length); }
  assert.equal(most, 1);
  // Town: from the meadow towards the marker at the road bridge.
  let seen = false;
  const m = meet({ at: [-128, 62], d: 0, seconds: 14, act: (t, p2, w, log) => { if (t === 0) { p2.x = -122; w.yaw = Math.PI / 2; } if (log.warned !== null) p2.vx = p2.x < -80 ? 4.5 : 0; if (inTown(w.x, w.z)) seen = true; } });
  assert.ok(m.warned !== null && !m.contact && !seen, 'stopped at the border');
  // A wall and a river between them.
  const wall = plain({ colliders: [{ x: -190, z: 66, hw: 3, hd: 1, rotation: 0 }] });
  const in1 = meet({ ground: wall, d: 6, seconds: 12, act: (t, p2, w) => { if (t === 0) { p2.x += 6; w.yaw = 0.8; } if (t > 0.3 && t < 1.8) { p2.vx = -4.4; p2.vz = 1.6; } assert.ok(Math.abs(w.x + 190) > 3 || Math.abs(w.z - 66) > 1); } });
  assert.ok(in1.warned !== null);
  const river = plain({ height: (x, z) => (Math.abs(z - 65) < 2 ? -1.5 : 0), water: () => -0.3 });
  const in2 = meet({ ground: river, d: 8.5, seconds: 14, act: (t, p2, w) => assert.ok(river.depthAt(w.x, w.z) < 0.2) });
  assert.equal(in2.contact, null);
});

test('contact: from behind is an ambush, from the front is not, weak ones bounce off', () => {
  const walkUp = (t, p, w) => { const a = Math.atan2(w.x - p.x, w.z - p.z); p.vx = Math.sin(a) * 4.5; p.vz = Math.cos(a) * 4.5; };
  const quietly = (state) => (t, p, w) => { if (t < 0.02) { w.yaw = Math.PI; w.state = state; w.left = 9; w.watch = false; } walkUp(t, p, w); };
  assert.equal(meet({ species: 'juedun', d: 3.3, act: quietly('eat') }).contact.opening, 'ambush');
  assert.equal(meet({ species: 'dudeng', d: 4, act: quietly('eat') }).contact.opening, 'ambush');
  const front = meet({ species: 'dudeng', d: 4, act: walkUp });
  assert.equal(front.contact.opening, 'normal');
  // A shy one steps aside, but can be reached.
  assert.ok(meet({ species: 'weishan', d: 9, act: walkUp, seconds: 12 }).contact);
  const weak = meet({ species: 'juedun', level: 1, d: 8, act: walkUp, seconds: 5 });
  assert.ok(weak.bumped && !weak.contact && weak.warned === null);
  // A calmed habitat.
  const sim = new WildSim({ ground: plain(), regions: [], seed: 'calm' }), w = sim.spawn({ species: 'juedun', level: 6, x: -190, z: 60, yaw: 0 });
  w.region = { id: 'meadow' };
  sim.calm('meadow');
  const p = { x: -190, y: 0, z: 66, vx: 0, vz: 0, speed: 0, run: false, level: 6, active: true, battle: false };
  for (let t = 0; t < 5; t += DT) { sim.update(DT, p); assert.notEqual(w.state, 'charge'); }
});

test('population: the promised numbers in every habitat, awake only near the player, the same for a seed', () => {
  assert.deepEqual(quota([['a', 0.55], ['b', 0.25], ['c', 0.2]], 9), [5, 2, 2]);
  assert.deepEqual(quota([['a', 0.9], ['b', 0.05]], 3), [2, 1]);
  const ground = plain(), sim = new WildSim({ ground, seed: 'pop' }), again = new WildSim({ ground, seed: 'pop' });
  assert.deepEqual(sim.posts.map((p) => [p.species, p.x, p.level]), again.posts.map((p) => [p.species, p.x, p.level]));
  for (const r of REGIONS) {
    const posts = sim.posts.filter((p) => p.region === r);
    assert.ok(posts.length >= r.count, `${r.id}: ${posts.length}`);
    for (const [kind] of r.kinds) assert.ok(posts.some((p) => p.species === kind));
    for (const p of posts) { assert.equal(regionAt(p.x, p.z), r); const [, , lo, hi] = r.kinds.find((k) => k[0] === p.species); assert.ok(p.level >= lo && p.level <= hi); }
    const spread = Math.max(...posts.map((p) => p.x)) - Math.min(...posts.map((p) => p.x));
    assert.ok(spread > r.at[0][2] * 0.9, `${r.id} spreads over ${spread} m`);
  }
  assert.ok(sim.posts.some((p) => p.herd), 'some live together');
  // A walk through the pines: never more than allowed, nobody appears in front of the eyes.
  const p = { x: -95, y: 0, z: -170, vx: 0, vz: 0, speed: 4.5, run: false, level: 5, active: false, battle: false };
  sim.max = 10; sim.seen = () => true;
  const known = new Set();
  sim.update(DT, p);
  assert.ok(sim.list.length >= 4, `${sim.list.length} in place at once`);
  for (const w of sim.list) known.add(w.id);
  for (let t = 0; t < 90; t += 0.05) {
    p.x += Math.sin(t / 9) * 0.2; p.z += Math.cos(t / 30) * 0.15;
    sim.update(0.05, p);
    assert.ok(sim.list.length <= 10);
    for (const w of sim.list) if (!known.has(w.id)) { known.add(w.id); assert.ok(Math.hypot(w.x - p.x, w.z - p.z) > 34); }
  }
  // One is caught: gone soon, replaced later, elsewhere.
  const w = sim.list.find((o) => o.post), { post } = w, was = [post.x, post.z];
  sim.remove(w, { seconds: 0.3 });
  for (let t = 0; t < 1; t += DT) sim.update(DT, p);
  assert.ok(!sim.list.includes(w) && post.cool > 60 && Math.hypot(post.x - was[0], post.z - was[1]) > 1);
});

test('daily life: ten minutes in the hills without anybody in a house, in water, in town or out of its mind', () => {
  const height = (x, z) => 8 + 3 * Math.sin(x / 14) + 3 * Math.cos(z / 17), water = () => 4.6;
  const ground = plain({ height, water, colliders: [{ x: -95, z: -125, hw: 5, hd: 4, rotation: 0.3 }] });
  const sim = new WildSim({ ground, seed: 'life' }), p = { x: -95, y: 0, z: -140, vx: 0, vz: 0, speed: 0, run: false, level: 5, active: false, battle: false };
  const states = new Set();
  let step = 0;
  for (let t = 0; t < 600; t += 0.05) {
    p.y = height(p.x, p.z);
    const before = sim.list.map((w) => [w, w.x, w.z]);
    sim.update(0.05, p);
    for (const [w, x, z] of before) step = Math.max(step, Math.hypot(w.x - x, w.z - z));
    for (const w of sim.list) {
      states.add(w.state);
      assert.ok(ground.depthAt(w.x, w.z) < 0.5 && !inTown(w.x, w.z) && Number.isFinite(w.x + w.z + w.yaw + w.speed));
    }
  }
  assert.ok(step < 0.45, `${step} m in a step`);
  for (const s of ['wander', 'eat', 'sleep', 'play', 'idle']) assert.ok(states.has(s), s);
});

test('steering: finds its way around a wall', () => {
  const ground = plain({ colliders: [{ x: 0, z: 8, hw: 4, hd: 1, rotation: 0 }] }), b = bodyState(0, 0), P = { turn: 5, accel: 9, depth: 0.1, slope: 0.8, arrive: 0.5 };
  let left = 9;
  for (let t = 0; t < 14 && left > 0.4; t += DT) left = moveBody(b, ground, 0.5, 16, 3, DT, P);
  assert.ok(left <= 0.4, `${left} m short`);
});

test('camera: on a wide picture words lie below, so what it is about moves up; after a scene the lens hangs in no leaves', () => {
  const game = fakeGame(plain(), {}), { rig } = game, shot = { from: [0, 1.5, 4], at: [0, 1.2, 0], fov: 46, seconds: 0 };
  const aim = (aspect, isTouch, mode) => { game.camera.aspect = aspect; game.isTouch = isTouch; game.mode = mode; rig.shot(shot); return rig.aim.at[1]; };
  assert.equal(aim(0.46, true, 'talk'), 1.2);
  assert.equal(aim(1.8, false, 'field'), 1.2);
  assert.ok(aim(1.8, false, 'talk') < 1.1);
  assert.ok(aim(2.1, true, 'talk') < aim(1.8, false, 'talk') - 0.2, 'most of all on a phone held sideways');
  game.mode = 'field'; game.camera.aspect = 1.8;
  rig.release(0, { yaw: 0 });
  assert.equal(rig.yaw, 0);
  game.actors = { soft: (x, z, h) => h > 1 && Math.hypot(x, z + 4.6) < 1.5 }; // a crown right behind him
  rig.release(0, { yaw: 0 });
  assert.ok(Math.abs(rig.yaw) > 0.3 && Math.abs(rig.yaw) < 1.5, `turned by ${rig.yaw}`);
});
