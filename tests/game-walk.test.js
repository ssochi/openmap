// 道士下山, the whole chapter on foot: the real map, the real hero, the stick; and the paper crane that leads the way.
import test from 'node:test';
import assert from 'node:assert/strict';
import { PerspectiveCamera } from 'three';
import * as town from '../maps/yunjiao.js';
import { createGround } from '../src/game/field/ground.js';
import { Player } from '../src/game/field/player.js';
import { Route } from '../src/game/field/route.js';
import { Companion } from '../src/game/field/companion.js';
import { Guide } from '../src/game/story/guide.js';
import '../src/game/story/props.js';
import { Folk } from '../src/game/story/folk.js';
import { ActorLayer, defineActor } from '../src/game/actors.js';
import { BRIDGE, HALL, PAVILIONS, PEOPLE, SPOTS } from '../src/game/data/places.js';
import { WorldMap } from '../src/world/WorldMap.js';

const DT = 1 / 30, wrap = (a) => a - Math.PI * 2 * Math.round(a / (Math.PI * 2));
const flat = (o = {}) => ({ size: 128, heightAt: () => 0, depthAt: () => 0, waterAt: () => -Infinity, slopeAt: () => 0, surfaceAt: () => 'grass', isOpen: () => true, sight: () => 1, push: (x, z, out) => { out.x = x; out.z = z; return false; }, ...o });
defineActor({ id: 'walk-test', size: 0.6, height: 0.6, radius: 0.3, model: () => null, pose() {} });
const figure = (kind, o) => { const a = { kind, def: { height: 1.6 }, x: 0, y: 0, z: 0, yaw: 0, scale: 1, seed: 0.5, visible: true, fade: 1, speed: 0, anim: 'idle', mood: 'calm', look: { yaw: 0, pitch: 0 }, ...o, play(n) { this.anim = n; }, faceTo(x, z) { this.heading = Math.atan2(x - this.x, z - this.z); } }; a.heading = a.yaw; return a; };
/** What a walker needs of the game. */
function world(ground, o = {}) {
  const game = { ground, mode: 'field', hour: 12, isTouch: false, ready: true, state: { hero: 'mang', party: [] }, on() {}, emit() {}, audio: { sfx() {} }, ui: { anchor() {}, unanchor() {} }, engine: { fov: 50 }, rig: { yaw: 0 }, camera: new PerspectiveCamera(),
    actors: { list: [], add(kind, p) { const a = figure(kind, p); this.list.push(a); return a; }, remove() {} }, input: { move: { x: 0, y: 0 }, look: { x: 0, y: 0 }, run: true, enabled: true, pressed: () => false }, ...o };
  game.player = new Player(game);
  return game;
}

const map = new WorldMap(town.config);
await town.default(map);
const ground = createGround(map);

test('every way of the chapter can be walked without getting stuck, at a run', () => {
  const game = world(ground), { player: p, input } = game, route = new Route(ground);
  const legs = [SPOTS.start, SPOTS.duelRock ?? BRIDGE, BRIDGE, PEOPLE.xiaoyu, PEOPLE.laoni, SPOTS.bambooClearing, SPOTS.steppingStones, PEOPLE.luxiaoman, HALL.gate, HALL.west, { x: HALL.west.x - 4, z: HALL.west.z - 1 }, HALL.east, HALL.arena, PAVILIONS[0]];
  p.teleport(legs[0].x, legs[0].z, legs[0].yaw ?? 0);
  for (const to of legs.slice(1)) {
    route.aim(to.x, to.z);
    while (!route.work(5000));
    const way = route.way(p.x, p.z), name = `(${to.x.toFixed(0)}, ${to.z.toFixed(0)})`;
    assert.ok(way < 1200, `no way to ${name}: ${way}`);
    let t = 0;
    for (; t < way / 3.4 + 6; t += DT) {
      if (Math.hypot(to.x - p.x, to.z - p.z) < 2.5) break;
      const n = route.next(p.x, p.z, 6) ?? to;
      game.rig.yaw += wrap(Math.atan2(n.x - p.x, n.z - p.z) - game.rig.yaw) * 0.25; // W, and the view turns
      input.move.y = 1;
      p.update(DT);
    }
    assert.ok(Math.hypot(to.x - p.x, to.z - p.z) < 2.6, `stuck at (${p.x.toFixed(1)}, ${p.z.toFixed(1)}) on the way to ${name}`);
  }
});

test('the view knows the roof and the posts of a pavilion, and the roof of the hall', () => {
  const [b] = PAVILIONS, y = ground.heightAt(b.x, b.z), { roof } = HALL;
  assert.ok(ground.sight(b.x, y + 1.4, b.z, b.x + 0.5, y + 7, b.z + 1) < 0.6, 'through the tiles');
  assert.equal(ground.sight(b.x, y + 1.4, b.z, b.x + 0.3, y + 1.9, b.z + 0.3), 1, 'under them');
  const ring = Array.from({ length: 360 }, (_, i) => (i / 180) * Math.PI), seen = (thin) => ring.filter((a) => ground.sight(b.x, y + 1.4, b.z, b.x + Math.sin(a) * 4, y + 1.4, b.z + Math.cos(a) * 4, thin) < 1).length;
  assert.ok(seen(true) > seen(false), 'posts are thin');
  assert.ok(ground.sight(roof.x + 4, HALL.y + 1.5, roof.z + 8, roof.x + 4, HALL.y + 14, roof.z + 9) < 0.9, 'the hall');
});

test('the lens stays out of low crowns, unless the hero stands under one', () => {
  const tree = map.scatterer.instances.find((i) => i.name === 'tree.blossom'), r = 3.4 * tree.scale;
  assert.ok(ground.trunk(tree.x + r + 2.2, tree.z, tree.x + r - 2, tree.z) < 0.6);
  assert.ok(ground.trunk(tree.x + 1.2, tree.z, tree.x + r + 2, tree.z) > 0.9);
});

test('a route takes the bridge by its ends and the gap in a fence', () => {
  const river = flat({ push: (x, z, out) => { out.x = x; out.z = z; const wet = Math.abs(z) < 6 && Math.abs(x) > 1.6; if (wet) out.z = z + 9; return wet; } });
  const r = new Route(river, { lines: [], decks: [{ x: 0, z: 0, w: 3.2, length: 14, rotation: 0 }], town: () => false });
  r.aim(20, 30);
  while (!r.work());
  let at = { x: 20, z: -30 }, over = null;
  for (let i = 0; i < 80 && Math.hypot(at.x - 20, at.z - 30) > 1; i++) { at = { ...r.next(at.x, at.z, 3) }; if (Math.abs(at.z) < 5) over = Math.max(over ?? 0, Math.abs(at.x)); }
  assert.ok(over !== null && over <= 1.2, `crossed at x = ${over}`);
  const fenced = flat({ rails: [[-60, 0.4, 14.5, 0.4]] }); // open from x = 14.5 on
  const f = new Route(fenced, { lines: [], decks: [], town: () => true });
  f.aim(0, 10);
  while (!f.work());
  assert.ok(f.next(9, 0, 6).x > 9 && f.next(9, 0, 6).z < 0.4, 'along it, to the gap');
  assert.ok(f.way(0, -10) > 34, `through the fence: ${f.way(0, -10)}`);
});

test('the crane comes when the goal is far, stays ahead on the way, waits, and leaves when it is near', () => {
  const game = world(flat()), { player: p } = game, g = new Guide(game), to = { x: 0, z: 55 };
  p.teleport(0, -50, 0);
  let least = Infinity, most = 0;
  for (let t = 0; t < 40; t += DT) {
    game.input.move.y = t > 3 && t < 6 ? 0 : 1;
    p.update(DT); g.update(DT, to);
    if (t > 7 && p.z < 30) { const d = g.actor.z - p.z; least = Math.min(least, d); most = Math.max(most, d); assert.ok(g.actor.visible); }
    if (p.z > 50) break;
  }
  assert.ok(least > 0 && most > 4 && most < 16, `${least} .. ${most} m ahead`);
  assert.equal(g.actor.visible, false, 'gone at the goal');
  p.teleport(0, -50, 0);
  g.update(DT, { ...to, x: 9, late: 5 });
  for (let t = 0; t < 4; t += DT) g.update(DT, { ...to, x: 9, late: 5 });
  assert.equal(g.on, false, 'not at once for somebody who searches');
  for (let t = 0; t < 3; t += DT) g.update(DT, { ...to, x: 9, late: 5 });
  assert.equal(g.on, true);
  g.update(DT, null);
  for (let t = 0; t < 1; t += DT) g.update(DT, null);
  assert.equal(g.actor.visible, false);
});

test('people walk round what stands in their way', async () => {
  const post = (x, z, out) => { out.x = x; out.z = z; const d = Math.hypot(x, z - 5), hit = d < 1.5; if (hit) { out.x = (x / (d || 1)) * 1.5 + (d ? 0 : 1.5); out.z = 5 + ((z - 5) / (d || 1)) * 1.5; } return hit; };
  const game = world(flat({ push: post, props: { resolve: () => false } }));
  game.player.teleport(40, 40, 0);
  const folk = new Folk(game), a = figure('walk-test', { x: 0.1, z: 0 });
  let there = null, near = Infinity;
  folk.go(a, 0, 10, 2).then((v) => { there = v; });
  for (let t = 0; t < 12 && there === null; t += DT) { folk.update(DT); near = Math.min(near, Math.hypot(a.x, a.z - 5)); await null; }
  assert.equal(there, true);
  assert.ok(near > 1.45, `through it: ${near} m`);
});

test('figures lean with the deck under their feet, not with the river bed below', () => {
  const layer = new ActorLayer({ terrain: { heightAt: () => 0, normalAt: (x, z, out) => out.set(0.6, 0.8, 0) } });
  layer.ground = { normalAt: (x, z, out) => { layer.asked = true; return out.set(0, 1, 0); } };
  layer.add('prop-crane', { x: 0, z: 0 });
  layer.update(new PerspectiveCamera().translateZ(5), DT);
  assert.ok(layer.asked);
});

test('the grass lies down around the companion and rises before it lies down elsewhere', () => {
  const calls = [], game = world(ground, { stage: { active: false, pressed: { k: 0 }, press: (...a) => calls.push(a) } });
  game.state.party = [{ id: 'walk-test', uid: 1 }];
  let spot = null;
  for (let x = -160; x < -100 && !spot; x += 3) for (let z = -120; z < -60 && !spot; z += 3) if (ground.surfaceAt(x, z) === 'grass' && ground.isOpen(x, z)) spot = { x, z };
  game.player.teleport(spot.x, spot.z, 0);
  const c = game.companion = new Companion(game);
  for (let t = 0; t < 2; t += DT) c.update(DT);
  assert.ok(calls.at(-1)[3] > 0.4 && Math.hypot(calls.at(-1)[0] - c.actor.x, calls.at(-1)[1] - c.actor.z) < 0.7);
  game.story = { lawn: { x: spot.x + 5, z: spot.z, r: 3 } };
  for (let t = 0; t < 1.5; t += DT) { c.update(DT); const [a, b] = calls.slice(-2); if (Math.hypot(a[0] - b[0], a[1] - b[1]) > 1) assert.ok(a[3] < 0.1, 'jumped while it lay'); }
  assert.equal(calls.at(-1)[2], 3);
});

test('faces are not grey: by day a figure in the shade, or one seen against the sun, gets warm light', () => {
  const layer = new ActorLayer({ terrain: { heightAt: () => 0, normalAt: (x, z, out) => out.set(0, 1, 0) } }), sun = { x: 0.6, y: 0.8, z: 0 }, a = { x: 0, y: 0, z: 0, seed: 0.5, scale: 1, def: { height: 1.6 } };
  const fill = (x, sight) => { layer.ground = { sight: () => sight }; delete a.shade; delete a.shadeIn; return layer.fill(a, { x, z: 0 }, sun, 0.6, 0.02); };
  assert.equal(fill(5, 1), 0); // the sun behind the lens
  assert.equal(fill(-5, 1), 1); // the sun behind him
  assert.equal(fill(5, 0.4), 1); // a roof over him
  assert.equal(fill(-60, 0.4), 0); // far away nobody sees it
});
