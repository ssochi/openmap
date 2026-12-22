import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import '../src/game/models/index.js';
import { Actor, actorDef, actorIds } from '../src/game/actors.js';
import { rigPoint } from '../src/assets/animals-kit.js';
import { writeTransform } from '../src/world/wildlifePoses.js';
import { CAST } from '../src/game/models/people/cast.js';
import { measure } from '../src/game/models/people/body.js';
import { ACT } from '../src/game/models/yao/motion.js';
import { VEHICLES, mount, rollOf, seatGuest } from '../src/game/models/vehicles.js';
import { leanOut } from '../src/game/models/yao/ride.js';
import { icon } from '../src/game/ui/icons.js';

const KINDS = ['bike', 'moto'], HEROES = ['hero-mang', 'hero-dong'], GUESTS = 'zaobeng zaobeng2 weishan jieke wulian dingdang juedun dengdengta dudeng suisui qingji'.split(' ');
const models = new Map(), model = (id, level = 0) => { const k = `${id}/${level}`; if (!models.has(k)) models.set(k, actorDef(id).model(level)); return models.get(k); };
const triangles = (mesh) => mesh.faces.reduce((n, f) => n + f.v.length - 2, 0);
const actor = (id, o = {}) => new Actor(actorDef(id), o);
const M = new Float32Array(16);
/** Where a point of the model is in the world, once posed. */
function place(a, p, bone) {
  const { rig } = model(a.kind, 2), q = [...p], k = a.scale;
  if (bone) rigPoint(rig, q, rig.index[bone], 1, a.pose);
  writeTransform(M, 0, a.x, a.y + a.body.lift, a.z, a.yaw, 0, 1, 0, a.body.pitch, a.body.roll, k, k, k);
  return [0, 1, 2].map((i) => M[i] * q[0] + M[4 + i] * q[1] + M[8 + i] * q[2] + M[12 + i]);
}
const far = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
/** Hero on a vehicle for 40 frames; each(v, h, frame) after the first 20. */
function ride(kind, hero, state, on, each) {
  const v = actor(kind, { x: 3, y: 1, z: -2, yaw: 0.7 }), h = actor(hero); h.play(`ride-${kind}`);
  for (let i = 0; i < 40; i++) {
    Object.assign(v, { roll: i, pedal: i * 0.3 }, state); h.ride = Object.assign(h.ride ?? {}, { speed: 6 }, on);
    v.step(0.03); mount(v, h); h.step(0.03);
    if (i >= 20) each(v, h, i);
  }
  return { v, h };
}

test('both vehicles exist, whole, on the ground and within their budget at three levels', () => {
  const top = { bike: [6000, 2000, 600], moto: [6000, 2000, 600], 'ride-helmet': [2300, 800, 120], 'ride-slip': [800, 60, 60] };
  for (const [id, most] of Object.entries(top)) for (const l of [0, 1, 2]) {
    const { mesh, rig } = model(id, l), n = triangles(mesh);
    assert.ok(n <= most[l] && n > most[l] * 0.4, `${id} level ${l}: ${n}`);
    assert.ok(rig.bones.length <= 20 && rig.bones.every((b) => b.channel < 16), id);
    let low = 9, left = 0, right = 0;
    for (const v of mesh.verts()) {
      assert.ok(Number.isFinite(v.p.x + v.p.y + v.p.z) && v.col, id);
      low = Math.min(low, v.p.y); left = Math.max(left, v.p.x); right = Math.max(right, -v.p.x);
    }
    if (!VEHICLES[id]) continue;
    assert.ok(low > -0.02 && low < 0.03, `${id} level ${l} stands on ${low}`);
    assert.ok(left <= VEHICLES[id].half[0] + 0.06 && right <= VEHICLES[id].half[1] + 0.06, `${id}: ${left} ${right}`);
  }
  for (const id of KINDS) { // metal, rubber, lacquer, leather: a surface for every part
    const set = new Set(model(id).mesh.materials.map((m) => m?.surface));
    for (const s of ['paint', 'brass', 'iron', 'rubber', 'leather', 'glow']) assert.ok(set.has(s), `${id} has no ${s}`);
  }
});

test('they are the same on every build and take nothing from chance or from the clock', () => {
  for (const id of KINDS) {
    const all = (m) => m.mesh.verts().map((v) => v.p.toArray().map((x) => x.toFixed(6)).join()).join(';');
    assert.equal(all(actorDef(id).model(1)), all(model(id, 1)));
  }
  for (const f of ['vehicles.js', 'people/ride.js', 'yao/ride.js']) assert.ok(!/Math\.random|Date\.now|performance\.now/.test(readFileSync(new URL(`../src/game/models/${f}`, import.meta.url), 'utf8')), f);
});

test('the table says where people sit', () => {
  for (const kind of KINDS) {
    const V = VEHICLES[kind];
    for (const k of ['seat', 'bars', 'pedals', 'guest']) assert.ok(V[k].length === 3 && V[k].every(Number.isFinite), `${kind}.${k}`);
    assert.ok(V.guestSize > 0.3 && V.length > 1.4 && V.wheel > 0.2);
    assert.deepEqual(Object.keys(V.guests).sort(), [...GUESTS].sort());
    assert.ok(GUESTS.every((g) => actorIds().includes(g)));
  }
  assert.ok(GUESTS.every((g) => VEHICLES.moto.guests[g]), 'everybody fits in the sidecar');
  for (const big of ['zaobeng2', 'juedun', 'suisui']) assert.equal(VEHICLES.bike.guests[big], null);
  // Drawn at their scale they are about as tall as there is room.
  for (const kind of KINDS) for (const [id, g] of Object.entries(VEHICLES[kind].guests)) if (g) assert.ok(actorDef(id).height * (g.scale ?? 1) <= VEHICLES[kind].guestSize * 1.45, `${id} on the ${kind}`);
});

test('wheels, crank, fork and springs follow their state', () => {
  for (const kind of KINDS) {
    const V = VEHICLES[kind], a = actor(kind), front = model(kind).rig.bones.find((b) => b.name === 'wheelF')?.pivot ?? [0, V.wheel, kind === 'bike' ? 0.48 : 0.66];
    a.step(0.01);
    const top = [0, front[1] + V.wheel, front[2]], p0 = place(a, top, 'wheelF');
    a.roll = Math.PI / 2; a.step(0.01);
    const p1 = place(a, top, 'wheelF');
    assert.ok(p1[2] > p0[2] + V.wheel * 0.7, `${kind} rolls forward`);
    a.roll = 0; a.steer = 1; a.step(0.01);
    assert.ok(place(a, front, 'wheelF')[0] > 0.02, `${kind} steers to its left`);
    a.steer = 0; a.lean = 0.4; a.step(0.01);
    assert.ok(kind === 'bike' ? place(a, [0, 1, 0])[0] > 0.3 : Math.abs(place(a, [0, 1, 0])[0]) < 0.05, 'a bicycle leans, a sidecar stays on its wheels');
  }
  const moto = actor('moto', {}); moto.lean = -0.4;
  assert.ok(rollOf(moto) > 0.05, 'the sidecar lifts in a sharp right turn');
});

test('unfolding: nothing at 0, all of it at 1, and the slip of paper goes when the vehicle comes', () => {
  const size = (a) => far(place(a, [0, 0.3, 0.5], 'all'), place(a, [0, 0.3, -0.5], 'all'));
  for (const kind of KINDS) {
    const a = actor(kind), at = (f) => { a.fold = f; a.step(1e-4); return size(a); };
    assert.ok(at(0) < 0.12 && at(0.5) > 0.4 && Math.abs(at(1) - 1) < 0.02 && Math.abs(at(undefined) - 1) < 0.02, kind);
    for (let f = -0.2; f <= 1.3; f += 0.05) { a.fold = f; a.step(0.01); assert.ok([...a.pose, a.body.lift, a.body.squash].every(Number.isFinite) && a.body.lift > -0.05); }
  }
  const slip = actor('ride-slip');
  slip.fold = 0.2; slip.step(0.01); assert.ok(slip.pose[0] > 0.9);
  slip.fold = 0.6; slip.step(0.01); assert.ok(slip.pose[0] < 0.01);
  slip.fold = undefined; slip.pitch = 0.4; slip.step(0.01); assert.ok(slip.pose[0] === 1 && slip.body.pitch === 0.4 && slip.body.lift === 0);
});

test('hands on the grips and feet on the pedals, whatever the road does', () => {
  const STATES = [[{}, {}, 0.05, 0.05], [{ steer: 0.3, lean: 0.3 }, {}, 0.1, 0.08], [{ steer: -0.3, lean: -0.3, pitch: 0.2 }, {}, 0.1, 0.08], [{ steer: 1 }, {}, 0.19, 0.05], [{ steer: -1 }, {}, 0.19, 0.05], [{ susp: 0.03 }, { bump: 1 }, 0.05, 0.08], [{}, { speed: 17 }, 0.07, 0.06], [{}, { brake: 1 }, 0.07, 0.08]];
  for (const kind of KINDS) for (const hero of HEROES) {
    const m = measure(CAST[hero]), V = VEHICLES[kind];
    for (const [state, on, hand, foot] of STATES) ride(kind, hero, state, on, (v, h) => {
      assert.ok([...h.pose, h.x, h.y, h.z].every(Number.isFinite));
      for (const [s, n] of [[1, 'L'], [-1, 'R']]) {
        const d = far(place(h, [s * m.hand.x, m.hand.y, m.hand.z], `elbow${n}`), place(v, [s * V.bars[0], V.bars[1], V.bars[2]], 'bars'));
        assert.ok(d < hand, `${hero} ${kind} ${JSON.stringify([state, on])}: hand ${n} ${d.toFixed(3)}`);
        const sole = place(h, [s * (m.hip.x + 0.036 * m.hip.y), 0, 0.05], `knee${n}`), rest = kind === 'bike' ? place(v, [s * V.feet, V.pedals[1] - s * V.crank, V.pedals[2]], `pedal${n}`) : place(v, [s * V.feet, V.pedals[1], V.pedals[2]], 'body');
        assert.ok(far(sole, rest) < foot, `${hero} ${kind} ${JSON.stringify([state, on])}: foot ${n} ${far(sole, rest).toFixed(3)}`);
      }
    });
  }
});

test('at a halt one foot is on the ground, going flat out he stands on the pedals', () => {
  for (const hero of HEROES) {
    const m = measure(CAST[hero]), sole = (h, s, n) => place(h, [s * (m.hip.x + 0.036 * m.hip.y), 0, 0.05], `knee${n}`)[1] - 1; // the ground is at 1
    ride('bike', hero, { lean: 0.12, pedal: 0.4 }, { speed: 0 }, (v, h) => { assert.ok(Math.abs(sole(h, 1, 'L')) < 0.03, `${hero}: ${sole(h, 1, 'L')}`); assert.ok(sole(h, -1, 'R') > 0.1); });
    const easy = ride('bike', hero, {}, { speed: 6 }, () => {}).h.body.lift, race = ride('bike', hero, {}, { speed: 10.5 }, () => {}).h.body.lift;
    assert.ok(race > easy + 0.02, `${race} ${easy}`);
  }
});

test('the helmet stays on the head', () => {
  for (const hero of HEROES) for (const state of [{}, { steer: 0.8, lean: 0.3, pitch: 0.2 }]) {
    const { h } = ride('moto', hero, state, { speed: 14 }, () => {}), k = actor('ride-helmet');
    k.on = h; k.step(0.03);
    for (const p of [[0, 1.4, 0.2], [0.2, 1.35, 0], [0, 1.53, -0.06]]) assert.ok(far(place(k, p), place(h, p, 'head')) < 0.012, `${hero}: ${far(place(k, p), place(h, p, 'head'))}`);
  }
});

test('companions sit in the basket and the sidecar, lean with it and feel the wind', () => {
  for (const kind of KINDS) for (const id of GUESTS) {
    const v = actor(kind, { x: 5, z: 2, yaw: 1.1 }), g = actor(id), fits = VEHICLES[kind].guests[id];
    g.play('ride'); g.blend = 1;
    let bob = 0;
    for (let i = 0; i < 60; i++) {
      v.roll = (i * 0.033 * 10) / VEHICLES[kind].wheel; v.lean = -0.3; v.step(0.033);
      assert.equal(seatGuest(v, g), !!fits);
      if (!fits) break;
      g.step(0.033); bob = Math.max(bob, ACT.bob);
      assert.ok([...g.pose, g.x, g.y, g.z].every(Number.isFinite), id);
    }
    if (!fits) continue;
    const spot = place(v, [0, 1, 2].map((i) => VEHICLES[kind].guest[i] + (fits.at?.[i] ?? 0)));
    assert.ok(far(spot, [g.x, g.y, g.z]) < 0.03 + 0.13 * Math.abs(g.ride.out) && g.yaw === v.yaw && g.scale === (fits.scale ?? 1), `${id} on the ${kind}`);
    assert.ok(bob > 0.25, `${id}: the wind plays with its ears (${bob})`);
  }
});

test('every now and then it hangs out at the side of the basket, on both sides, never at a halt', () => {
  let left = 0, right = 0, last = null;
  for (let t = 0; t < 28; t += 1 / 30) {
    const o = leanOut({ time: t, seed: 0.3 }, 9);
    assert.ok(Math.abs(o) <= 1 && (last === null || Math.abs(o - last) < 0.2), `smooth at ${t}`);
    if (o > 0.9) left++; if (o < -0.9) right++;
    last = o;
    assert.equal(Math.abs(leanOut({ time: t, seed: 0.3 }, 1)), 0);
  }
  assert.ok(left > 60 && right > 60 && left + right < 500);
});

test('the interface has a picture for each', () => {
  const pictures = ['bike', 'moto', 'bell'].map(icon);
  assert.equal(new Set([...pictures, icon('nothing')]).size, 4);
  for (const p of pictures) assert.ok(p.startsWith('<svg') && p.endsWith('</svg>') && !/NaN|undefined|[\u4e00-\u9fff]/.test(p));
});
