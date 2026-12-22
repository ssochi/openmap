import test from 'node:test';
import assert from 'node:assert/strict';
import '../src/game/models/yao.js';
import { Actor, actorDef } from '../src/game/actors.js';
import { CHANNELS, rigPoint } from '../src/assets/animals-kit.js';
import { MAX_BONES, creatureGeometry } from '../src/world/wildlifeRender.js';
import { FACE } from '../src/game/models/yao/kit.js';
import { ACT, STRIKE, act } from '../src/game/models/yao/motion.js';

const KINDS = ['zaobeng', 'zaobeng2', 'weishan', 'jieke', 'wulian', 'dingdang', 'juedun', 'dengdengta', 'dudeng', 'suisui', 'qingji'];
const ANIMS = ['idle', 'alert', 'paw', 'attack', 'cast', 'guard', 'hurt', 'down', 'happy', 'sleep', 'eat', 'shy', 'bite'];
const ONCE = { attack: 0.7, cast: 1, hurt: 0.5, bite: 0.9 };
const models = Object.fromEntries(KINDS.map((id) => [id, [0, 1, 2].map((l) => actorDef(id).model(l))]));
const DT = 1 / 60;

/** Lowest and highest point of the posed model, as the actor layer would draw it. */
function extent(a, { mesh, rig }) {
  let low = Infinity, high = -Infinity;
  const p = [0, 0, 0], c = Math.cos(a.body.pitch), s = Math.sin(a.body.pitch), cr = Math.cos(a.body.roll), sr = Math.sin(a.body.roll), q = Math.sqrt(1 / a.body.squash);
  for (const v of mesh.verts()) {
    p[0] = v.p.x; p[1] = v.p.y; p[2] = v.p.z;
    rigPoint(rig, p, v.g.bone - 1, v.g.bw, a.pose);
    const x = p[0] * q, y = p[1] * a.body.squash, z = p[2] * q, h = a.body.lift + (x * sr + (y * c + z * s) * cr);
    assert.ok(Number.isFinite(h), `${a.kind} ${a.anim}: broken pose`);
    low = Math.min(low, h); high = Math.max(high, h);
  }
  return [low, high];
}

test('every yaoguai exists, keeps its budgets and shares one rig between its levels', () => {
  for (const id of KINDS) {
    const tris = models[id].map(({ mesh }) => creatureGeometry(mesh).index.count / 3);
    assert.ok(tris[0] <= 11000 && tris[1] <= 2700 && tris[2] <= 550, `${id}: ${tris}`);
    assert.ok(tris[1] < tris[0] * 0.5 && tris[2] < tris[1] * 0.5, `${id}: ${tris}`);
    for (const { rig } of models[id]) {
      assert.ok(rig.bones.length <= MAX_BONES, `${id}: ${rig.bones.length} bones`);
      assert.ok(rig.bones.every((b) => b.channel < CHANNELS));
      assert.deepEqual(rig.index, models[id][0].rig.index);
      rig.bones.forEach((b, i) => b.pivot.forEach((v, k) => assert.ok(Math.abs(v - models[id][0].rig.bones[i].pivot[k]) < 0.05, `${id}: ${b.name} moves between the levels`)));
    }
  }
});

test('models stand on the ground, look along +Z and are as tall as their definition says', () => {
  for (const id of KINDS) {
    const def = actorDef(id), b = models[id][0].mesh.bounds();
    assert.ok(Math.abs(b.min.y) < 0.03, `${id}: feet at ${b.min.y}`);
    const a = new Actor(def), [low, high] = (a.step(DT), extent(a, models[id][0]));
    assert.ok(low > -0.04 && low < 0.03, `${id}: rests at ${low}`);
    assert.ok(Math.abs(high - def.height) < 0.12 * def.height + 0.02, `${id}: ${high} m tall, defined as ${def.height}`);
    // The eyes sit in front.
    const { mesh, rig } = models[id][0], eye = mesh.verts().filter((v) => v.g.bone - 1 === rig.index.eyeL);
    assert.ok(eye.length > 20 && eye.every((v) => v.p.z > 0), `${id}: eye`);
  }
});

test('the same model comes out twice', () => {
  const sum = (m) => m.verts().reduce((s, v) => s + v.p.x * 3 + v.p.y * 5 + v.p.z * 7 + v.col.r + v.col.g * 2, 0);
  for (const id of ['suisui', 'jieke', 'dingdang']) assert.equal(sum(actorDef(id).model(1).mesh), sum(models[id][1].mesh));
});

test('all animations of all kinds give sound poses that stay above the ground', () => {
  for (const id of KINDS) {
    for (const anim of ANIMS) {
      for (const speed of anim === 'idle' ? [0, 1.2, 4.5, 8] : [0]) {
        const a = new Actor(actorDef(id));
        a.seed = 0.4;
        a.speed = speed;
        if (anim !== 'idle') a.play(anim, { duration: ONCE[anim] ?? Infinity });
        for (let i = 0; i < 100; i++) {
          a.step(DT);
          assert.ok(a.pose.every((v) => Number.isFinite(v) && Math.abs(v) < 7), `${id} ${anim} ${speed}: ${[...a.pose]}`);
          const { lift, pitch, roll, squash } = a.body;
          assert.ok(lift > -0.3 && lift < 0.75 && Math.abs(pitch) < 0.9 && Math.abs(roll) < 0.6 && squash > 0.55 && squash < 1.45, `${id} ${anim}: body ${JSON.stringify(a.body)}`);
          if (i % 9) continue;
          const [low] = extent(a, models[id][2]);
          assert.ok(low > -0.08, `${id} ${anim} ${speed} at ${(i * DT).toFixed(2)} s: ${low.toFixed(3)} m below the ground`);
        }
      }
    }
  }
});

test('moods and animations change the face, one expression at a time', () => {
  for (const id of KINDS) {
    const a = new Actor(actorDef(id));
    a.time = 1; a.seed = 0.31;
    const shown = () => [a.pose[FACE.EYE] < 0.5, a.pose[FACE.SHUT] > 0.5, a.pose[FACE.JOY] > 0.5, a.pose[FACE.OUCH] > 0.5].map(Number).join('');
    for (const [mood, want] of [['closed', '0100'], ['happy', '0010'], ['hurt', '0001']]) { a.mood = mood; a.step(DT); assert.equal(shown(), want, `${id} ${mood}`); }
    a.mood = 'calm';
    for (const [anim, want] of [['happy', '0010'], ['sleep', '0100'], ['hurt', '0001']]) {
      a.play(anim);
      for (let i = 0; i < 3; i++) { a.step(DT); assert.equal(shown(), want, `${id} ${anim} switches at once`); }
    }
  }
});

test('hops and rolls come to rest on whole cycles', () => {
  for (const id of ['zaobeng', 'dudeng', 'wulian']) {
    const a = new Actor(actorDef(id));
    a.speed = 4;
    for (let i = 0; i < 47; i++) a.step(DT);
    assert.ok(a.life.phase % 1 > 0);
    a.speed = 0;
    for (let i = 0; i < 60; i++) a.step(DT);
    assert.equal(a.life.phase % 1, 0);
    assert.ok(a.body.lift < 0.01);
  }
});

test('an attack leans back before it strikes', () => {
  const a = { anim: 'attack', animTime: 0, duration: 0.6, speed: 0, time: 1, seed: 0.2, look: { yaw: 0, pitch: 0 }, mood: 'calm', yaw: 0 };
  const at = (u) => { a.animTime = u * a.duration; a.time += DT; return act(a, actorDef('zaobeng').gait ?? { kind: 'hop', reach: [1, 2], height: [0.1, 0.2] }).strike; };
  assert.ok(at(0.28) < -0.8);
  assert.ok(at(STRIKE) > 0.95);
  assert.ok(Math.abs(at(1)) < 0.01);
  assert.equal(ACT.face, 'angry');
});
