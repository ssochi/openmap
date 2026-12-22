import test from 'node:test';
import assert from 'node:assert/strict';
import { Vector3 } from 'three';
import { readFileSync, readdirSync } from 'node:fs';
import '../src/game/models/people.js';
import { Actor, BODY, actorDef } from '../src/game/actors.js';
import { rigPoint } from '../src/assets/animals-kit.js';
import { CAST } from '../src/game/models/people/cast.js';
import { measure } from '../src/game/models/people/body.js';
import { CH, LID_TURN } from '../src/game/models/people/rig.js';

const KINDS = 'hero-mang hero-dong chu dingxiaohe xiaoyu laoni luoshen gaoliang tiansui luxiaoman mashangdao zhuyunshou monainai xiaozhou tianapo folk1 folk2 folk3 folk4 folk5 folk6'.split(' ');
const ANIMS = ['idle', 'talk', 'wave', 'point', 'phone', 'think', 'draw', 'stamp', 'call', 'cheer', 'sad', 'sit', 'stretch', 'write', 'bow'], MOODS = ['calm', 'happy', 'angry', 'sad', 'closed'];
const DURATION = { draw: 1.5, stamp: 0.9, call: 1, bow: 1.3 };
const models = new Map(), model = (id, level = 0) => { const k = `${id}/${level}`; if (!models.has(k)) models.set(k, actorDef(id).model(level)); return models.get(k); };
const triangles = (mesh) => mesh.faces.reduce((n, f) => n + f.v.length - 2, 0);
const out = new Float32Array(16);
const actor = (o = {}) => ({ anim: 'idle', animTime: 0, duration: Infinity, speed: 0, phase: 0, time: 0, seed: 0.3, look: { yaw: 0, pitch: 0 }, mood: 'calm', yaw: 0, ...o });
const pose = (id, a) => { BODY.lift = BODY.pitch = BODY.roll = 0; BODY.squash = 1; out.fill(0); actorDef(id).pose(out, a); return out; };

test('every person of the contract exists, within its size and budget at three levels', () => {
  assert.deepEqual(Object.keys(CAST).sort(), [...KINDS].sort());
  for (const id of KINDS) {
    const hero = id.startsWith('hero'), top = hero ? 7000 : 5000, n = [0, 1, 2].map((l) => triangles(model(id, l).mesh));
    assert.ok(n[0] <= top && n[0] > 0.4 * top, `${id}: ${n}`);
    assert.ok(n[1] <= top * 0.46 && n[2] <= top * 0.175, `${id}: ${n}`);
    for (const l of [0, 1, 2]) {
      const { mesh, rig } = model(id, l);
      assert.ok(rig.bones.length <= 20 && rig.bones.every((b) => b.channel < 16));
      let low = 9, high = 0;
      for (const v of mesh.verts()) {
        assert.ok(Number.isFinite(v.p.x + v.p.y + v.p.z) && v.col && v.g.bw >= 0 && v.g.bw <= 1 && v.g.bone <= rig.bones.length, id);
        low = Math.min(low, v.p.y); high = Math.max(high, v.p.y);
      }
      assert.ok(low > -0.02 && low < 0.03 && Math.abs(high - CAST[id].height) < 0.17, `${id} stands from ${low} to ${high}`);
    }
  }
  const h = (id) => CAST[id].height;
  assert.ok(h('hero-mang') >= 1.45 && h('hero-mang') <= 1.6 && h('dingxiaohe') <= 1.32 && h('tianapo') < 1.45);
  assert.ok(KINDS.every((id) => id === 'tiansui' || h(id) < h('tiansui')), 'the master of the hall is the tallest');
});

test('every part is of its own stuff, and nothing big wears a printed pattern', () => {
  for (const id of KINDS) {
    const { mesh } = model(id), area = new Map(), q = new Vector3();
    for (const f of mesh.faces) { const s = mesh.materials[f.mat]?.surface ?? 'none'; area.set(s, (area.get(s) ?? 0) + f.areaNormal(q).length()); }
    assert.ok(area.size >= 6, `${id}: ${[...area.keys()]}`);
    for (const s of ['skin', 'velvet', 'wet', 'rubber']) assert.ok(area.has(s), `${id} has no ${s}`);
    for (const s of ['cloth', 'hair']) assert.ok(!area.has(s), `${id}: weave and strands show as noise on a small figure`);
  }
});

test('level 1, which casts the shadows, stays inside level 0', () => {
  // A coarse caster that sticks out draws dark smudges on the face and the clothes (people/body.js: sink).
  for (const id of KINDS) {
    const reach = (l, y0, y1, d) => model(id, l).mesh.verts().filter((v) => v.p.y > y0 && v.p.y < y1).reduce((s, v) => Math.max(s, v.p.x * d[0] + v.p.z * d[1]), -9);
    const { chin } = measure(CAST[id]), h = CAST[id].height;
    for (const d of [[0, 1], [1, 0], [-1, 0], [0, -1]]) for (const [a, b] of [[chin, h], [chin * 0.5, chin * 0.9]]) assert.ok(reach(1, a, b, d) < reach(0, a, b, d) + 0.004, `${id}: ${d} at ${a.toFixed(2)}`);
  }
});

test('the same person is built the same way twice', () => {
  for (const id of ['hero-mang', 'folk6']) {
    const sum = (m) => m.verts().reduce((s, v) => s + v.p.x * 3 + v.p.y * 5 + v.p.z * 7 + v.col.r, 0);
    assert.equal(sum(actorDef(id).model(0).mesh), sum(model(id).mesh));
  }
});

test('all animations and moods give sane channels, and no foot goes through the ground', () => {
  for (const id of KINDS) {
    const m = measure(CAST[id]), { rig } = model(id), p = [0, 0, 0];
    for (const anim of ANIMS) for (const mood of MOODS) {
      const a = actor({ anim, mood, duration: DURATION[anim] ?? Infinity });
      for (let i = 0; i < 12; i++) {
        a.time += 0.13; a.animTime += 0.13;
        pose(id, a);
        const lid = out[CH.lid] % LID_TURN;
        assert.ok(out.every(Number.isFinite) && Number.isFinite(BODY.lift + BODY.roll + BODY.pitch), `${id} ${anim}`);
        assert.ok(lid > -0.01 && lid < 1.2 && Math.abs(out[CH.brow]) < 1.3 && out[CH.mouth] <= 1 && out[CH.mouth] >= -0.5, `${id} ${anim} ${mood}`);
        for (const [side, x] of [['L', 1], ['R', -1]]) {
          p[0] = x * m.hip.x; p[1] = 0.02; p[2] = 0.01;
          rigPoint(rig, p, rig.index[`knee${side}`], 1, out);
          assert.ok(p[1] + BODY.lift > -0.045, `${id} ${anim}: a foot ${p[1] + BODY.lift} under the ground`);
        }
      }
    }
  }
});

test('feet hold still while they carry: walking, jogging and running do not slide', () => {
  const p = [0, 0, 0], dt = 1 / 120;
  for (const [id, speed] of [['hero-mang', 1.4], ['hero-mang', 4.5], ['hero-dong', 7], ['tiansui', 1.4], ['tianapo', 0.8], ['dingxiaohe', 1.4], ['folk1', 1.4]]) {
    const m = measure(CAST[id]), { rig } = model(id), a = actor({ speed }), def = actorDef(id), last = { L: null, R: null };
    let still = 0, held = 0;
    for (let i = 0; i < 480; i++) {
      a.time += dt; a.phase += (speed * dt) / def.stride;
      pose(id, a);
      if (i < 120) continue;
      for (const [side, x] of [['L', 1], ['R', -1]]) {
        p[0] = x * m.hip.x; p[1] = 0; p[2] = 0;
        rigPoint(rig, p, rig.index[`knee${side}`], 1, out);
        const y = p[1] + BODY.lift, z = p[2] + a.phase * def.stride, down = out[CH[`leg${side}`]] - out[CH[`knee${side}`]];
        // The ankle turns over the heel or the toe, so only the flat part of a step has to be still.
        if (last[side] && y < 0.008 && Math.abs(down) < 0.12) { held++; if (Math.abs(z - last[side][0]) / dt < 0.05 * speed) still++; }
        last[side] = [z, y];
      }
    }
    assert.ok(held > 8, `${id} at ${speed}: a foot is on the ground (${held})`);
    assert.ok(still / held > 0.65, `${id} at ${speed}: ${still} of ${held} steps on the ground hold still`); // the rest: a foot about to lift
  }
});

test('the mouth moves while talking and people blink; what the hand holds shows only when used', () => {
  const a = actor({ anim: 'talk' }), mouth = new Set();
  let blinks = 0;
  for (let i = 0; i < 600; i++) { a.time += 1 / 60; a.animTime += 1 / 60; pose('chu', a); mouth.add(Math.round(out[CH.mouth] * 10)); if (out[CH.lid] > 0.8) blinks++; }
  assert.ok(mouth.size >= 4 && blinks > 5 && blinks < 120, `${mouth.size} mouths, ${blinks} frames with closed eyes`);
  for (const [anim, turns] of [['idle', 0], ['draw', 1], ['write', 1], ['phone', 2]]) assert.equal(Math.floor(pose('hero-mang', actor({ anim, animTime: 0.5, time: 0.5 }))[CH.lid] / LID_TURN + 1e-6), turns, anim);
});

test('from one animation to the next the lids stay on the eyes', () => {
  const a = new Actor(actorDef('hero-mang'));
  for (const anim of ['draw', 'idle', 'phone', 'write', 'draw', 'idle']) {
    a.play(anim, { duration: DURATION[anim] ?? Infinity });
    for (let i = 0; i < 30; i++) {
      a.step(i % 3 ? 1 / 60 : 1 / 25);
      const lid = a.pose[CH.lid] - Math.round(a.pose[CH.lid] / LID_TURN) * LID_TURN;
      assert.ok(lid > -0.02 && lid < 1.1, `${anim} frame ${i}: ${lid}`);
    }
  }
});

test('only seeded chance, no clocks, no debugging left', () => {
  const dir = new URL('../src/game/models/people/', import.meta.url), text = [...readdirSync(dir).map((f) => readFileSync(new URL(f, dir), 'utf8')), readFileSync(new URL('../people.js', dir), 'utf8')].join('\n');
  assert.ok(!/Math\.random|Date\.now|performance\.|globalThis|fetch\(|eval\(/.test(text));
});

test('eyelids stay on the eyes while the hand holds a brush or a phone', () => {
  const { mesh, rig } = model('hero-mang'), lid = rig.index.lidUp + 1, calm = new Float32Array(16), p = [0, 0, 0], q = [0, 0, 0];
  for (const v of mesh.verts().filter((w) => w.g.bone === lid)) for (const turns of [1, 2]) {
    calm.fill(0);
    const w = Math.round(v.g.bw * 255) / 255; // as the buffer stores it
    v.p.toArray(p); rigPoint(rig, p, lid - 1, w, calm);
    calm[CH.lid] = turns * LID_TURN;
    v.p.toArray(q); rigPoint(rig, q, lid - 1, w, calm);
    assert.ok(Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]) < 0.004);
  }
});

test('from behind the heroes are alive: ribbon and hair swing with the shoulders, talismans with the leg', () => {
  for (const id of ['hero-mang', 'hero-dong']) for (const level of [0, 1]) {
    const { mesh, rig } = model(id, level), calm = new Float32Array(16), turned = new Float32Array(16), p = [0, 0, 0], q = [0, 0, 0];
    const most = (bone, channel, value, pick = () => true) => {
      turned.fill(0); turned[channel] = value;
      return mesh.verts().filter((v) => v.g.bone === rig.index[bone] + 1 && pick(v)).reduce((far, v) => {
        v.p.toArray(p); rigPoint(rig, p, v.g.bone - 1, v.g.bw, calm); v.p.toArray(q); rigPoint(rig, q, v.g.bone - 1, v.g.bw, turned);
        return Math.max(far, Math.abs(p[0] - q[0]) + Math.abs(p[2] - q[2]));
      }, 0);
    };
    const { chin, hip } = measure(CAST[id]);
    assert.ok(most('sway', CH.twist, 0.3, (v) => v.p.z < 0 && v.p.y > chin) > 0.03, `${id}/${level}: the ribbon hangs still`);
    assert.ok(most('legL', CH.legL, 0.6, (v) => v.g.bw < 0.9 && v.p.x > hip.x + 0.05) > 0.02, `${id}/${level}: the talismans hang still`);
  }
});

test('the heads of hair of the heroes are few closed shapes: a clean outline from behind, nothing thin sticks out', () => {
  for (const id of ['hero-mang', 'hero-dong']) {
    // Outline seen from behind: its half width over the height of the head changes in small steps only.
    const { mesh } = model(id), s = CAST[id], m = measure(s), rows = 12, wide = new Array(rows).fill(0);
    for (const f of mesh.faces) for (const { p } of f.v) {
      const i = Math.floor(((p.y - m.chin) / m.hh) * rows);
      if (i >= 0 && i < rows && Math.abs(p.z) < 0.2) wide[i] = Math.max(wide[i], Math.abs(p.x));
    }
    for (let i = 1; i < rows; i++) if (wide[i] && wide[i - 1]) assert.ok(Math.abs(wide[i] - wide[i - 1]) < 0.06, `${id}: outline ${wide.map((v) => v.toFixed(3))}`);
  }
});

test('the heroes keep the brush in the hand when they bring the drawn talisman down', () => {
  for (const id of ['hero-mang', 'hero-dong']) for (const anim of ['draw', 'stamp']) assert.equal(Math.floor(pose(id, actor({ anim, animTime: 0.4, duration: DURATION[anim], time: 0.5 }))[CH.lid] / LID_TURN + 1e-6), 1, `${id} ${anim}`);
});

test('the bound hem of the wide sleeve shows its outer side: inside out it draws black', () => {
  for (const id of ['hero-mang', 'chu', 'zhuyunshou']) for (const level of [0, 1]) {
    const { mesh } = model(id, level), m = measure(CAST[id]), n = new Vector3(), c = new Vector3(), up = 0.03 * m.k;
    // The outermost faces beside the hem of the right sleeve look away from the arm.
    const hem = mesh.faces.map((f) => ({ x: f.center(c).x, y: c.y, out: f.areaNormal(n).normalize().x })).filter((f) => Math.abs(f.y - m.wristY - up / 2) < up && Math.abs(f.out) > 0.5).sort((a, b) => a.x - b.x);
    assert.ok(hem.length && hem[0].out < 0, `${id}/${level}: ${JSON.stringify(hem.slice(0, 3))}`);
  }
});
