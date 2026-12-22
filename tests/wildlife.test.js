import test from 'node:test';
import assert from 'node:assert/strict';
import { PerspectiveCamera } from 'three';
import { WorldMap } from '../src/world/WorldMap.js';
import { SPECIES, Wildlife, WildlifeSim } from '../src/world/Wildlife.js';
import { planWildlife } from '../src/world/wildlifePlan.js';
import { STEP, flutter, LIVE, jump, JUMP, migrate, SOAR, soar } from '../src/world/wildlifeSim.js';
import { BIRDS, QUADS, birdFlyPose, birdStandPose, cycleLength, quadPose, writeTransform } from '../src/world/wildlifePoses.js';
import { animalModel, poseMesh, smallLifeModel } from '../src/assets/animals.js';
import { CreatureSpecies, MAX_BONES, creatureGeometry } from '../src/world/wildlifeRender.js';
import { sceneUniforms } from '../src/render/scene.js';
import { nearShadow } from '../src/render/shadows.js';

const ANIMALS = ['grazer', 'hopper', 'prowler', 'wader', 'groundbird', 'soarer', 'songbird'];
const BUDGET = { grazer: 1800, hopper: 1200, prowler: 1500, wader: 1100, groundbird: 900, soarer: 600, songbird: 800 };

/** Rolling land with a lake, a wood, flowers and a slope too steep to walk on. */
function world(seed = 5) {
  const map = new WorldMap({ size: 256, resolution: 129, seed });
  map.terrain.noise({ amplitude: 2.5, scale: 90 });
  map.terrain.mountain({ x: -80, z: -80, radius: 60, height: 60 });
  map.lake({ x: 60, z: 50, radius: 34, depth: 4 });
  map.scatter(['tree.oak'], { area: { x: -40, z: 60, radius: 45 }, density: 0.012 });
  map.scatter(['flower.daisy', 'flower.poppy'], { area: { x: 20, z: -30, radius: 40 }, density: 0.12 });
  map.view({ position: [0, map.terrain.heightAt(0, 0) + 3, 0], target: [20, 0, -60] });
  return map;
}
const shared = world();
const state = (sim) => sim.groups.flatMap((g) => g.members.map((m) => [m.species, m.x, m.y, m.z, m.yaw, m.phase, m.state]));
/** Wakes every group and steps without a player. */
const wake = (sim) => { for (const g of sim.groups) g.active = true; };

test('animal models stay within their triangle budget and get lighter with distance', () => {
  for (const name of ANIMALS) {
    const tris = [0, 1, 2].map((l) => { const { mesh, rig } = animalModel(`animal.${name}`, l); assert.ok(rig.bones.length <= MAX_BONES); return creatureGeometry(mesh).index.count / 3; });
    assert.ok(tris[0] <= BUDGET[name], `${name}: ${tris}`);
    assert.ok(tris[1] < tris[0] * 0.8 && tris[2] < tris[1] * 0.8, `${name}: ${tris}`);
  }
  assert.ok(creatureGeometry(smallLifeModel(0).mesh).index.count / 3 <= 260);
});

test('a walking foot stands still on the ground', () => {
  const k = QUADS.grazer, pose = new Float32Array(16), speed = 1, cycle = cycleLength(k, speed), n = 24;
  const a = { speed, phase: 0, neck: 0, look: 0, ear: 0, tail: 0, sit: 0, horns: 1, headSize: 1 };
  const min = [];
  let slip = 0, count = 0, last = null;
  for (let i = 0; i <= n; i++) {
    a.phase = i / n;
    quadPose(pose, 0, k, a, 0, 0.5);
    const m = poseMesh(animalModel('animal.grazer', 1), pose);
    // Lowest point of the front left leg.
    let foot = null;
    for (const v of m.verts()) if (v.p.x > 0.02 && v.p.z > -0.05 && v.p.y < 0.4 && (!foot || v.p.y < foot.y)) foot = v.p.clone();
    min.push(foot.y);
    if (last && foot.y < 0.045 && last.y < 0.045) { slip += Math.abs(foot.z - last.z + cycle / n); count++; }
    last = foot;
  }
  assert.ok(Math.min(...min) > -0.06, `lowest hoof the ground: ${Math.min(...min)}`);
  assert.ok(Math.max(...min) > 0.04, 'the leg is lifted');
  assert.ok(count > 5 && slip / count < cycle / n, `slips ${slip / count} of ${cycle / n} m per frame`);
});

test('poses are finite for every species', () => {
  const p = new Float32Array(16), a = { speed: 0, phase: 0.3, neck: 0.5, look: 0.2, ear: 0, tail: 0, sit: 0.5, horns: 1, headSize: 1 };
  for (const speed of [0, 0.4, 3, 10]) {
    a.speed = speed;
    for (const k of Object.values(QUADS)) { quadPose(p, 0, k, a, 3.7, 0.4); assert.ok(p.every(Number.isFinite)); }
    for (const [n, k] of Object.entries(BIRDS)) { if (n !== 'soarer') { birdStandPose(p, 0, k, a, 3.7, 0.4); assert.ok(p.every(Number.isFinite)); } birdFlyPose(p, 0, k, 2.3, 1, 1); assert.ok(p.every(Number.isFinite)); }
  }
});

test('writeTransform: orthonormal, right-handed, forward along yaw', () => {
  const m = new Float32Array(16);
  writeTransform(m, 0, 1, 2, 3, 0.7, 0, 1, 0, 0.3, 0.2, 1, 1, 1);
  const c = (i) => [m[i * 4], m[i * 4 + 1], m[i * 4 + 2]], dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) assert.ok(Math.abs(dot(c(i), c(j)) - (i === j ? 1 : 0)) < 1e-6);
  const [x, y, z] = [c(0), c(1), c(2)], cross = [x[1] * y[2] - x[2] * y[1], x[2] * y[0] - x[0] * y[2], x[0] * y[1] - x[1] * y[0]];
  assert.ok(dot(cross, z) > 0.999);
  assert.ok(Math.abs(Math.atan2(z[0], z[2]) - 0.7) < 1e-5 && z[1] > 0.2, 'nose up');
});

test('wildlife() populates a map by itself: every kind where it belongs', () => {
  const p = planWildlife(shared);
  for (const k of ['herds', 'hoppers', 'prowlers', 'coveys', 'waders', 'soarers', 'songbirds', 'butterflies', 'dragonflies', 'fish']) assert.ok(p[k].length > 0, k);
  for (const g of p.waders) { const d = shared.waterLevelAt(g.x, g.z) - shared.terrain.heightAt(g.x, g.z); assert.ok(d > 0 && d < 0.4); }
  for (const g of p.fish) assert.ok(shared.waterLevelAt(g.x, g.z) - shared.terrain.heightAt(g.x, g.z) > 0.8);
  for (const g of p.herds) { assert.ok(shared.terrain.slopeAt(g.x, g.z) < 24); assert.equal(shared.waterLevelAt(g.x, g.z), -Infinity); }
  // Something to see at the first look: a herd in front of the opening view.
  assert.ok(p.herds.some((g) => { const d = Math.hypot(g.x, g.z); return d < 75 && (g.x * 20 + g.z * -60) / (d * Math.hypot(20, 60)) > 0.8; }));
});

test('options: counts, switches, area, density and unknown names', () => {
  const p = planWildlife(shared, { herds: { count: 1, size: 4 }, birds: false, fish: false, hoppers: 3 });
  assert.equal(p.herds.length, 1); assert.equal(p.herds[0].size, 4); assert.equal(p.hoppers.length, 3);
  for (const k of ['coveys', 'waders', 'soarers', 'songbirds', 'migration', 'fish']) assert.equal(p[k].length, 0, k);
  const q = planWildlife(shared, { area: { x: 20, z: -30, radius: 40 } });
  for (const g of [...q.herds, ...q.hoppers, ...q.coveys]) assert.ok(Math.hypot(g.x - 20, g.z + 30) < 41);
  assert.ok(planWildlife(shared, { density: 3 }).hoppers.length > planWildlife(shared).hoppers.length);
  assert.throws(() => planWildlife(shared, { dragons: 2 }), /unknown option/);
});

test('a bare map still gets animals, without the ones that need water or trees', () => {
  const p = planWildlife(new WorldMap({ size: 128, resolution: 65, seed: 1 }));
  assert.ok(p.herds.length >= 1 && p.soarers.length >= 1);
  assert.equal(p.waders.length + p.fish.length + p.songbirds.length + p.butterflies.length, 0);
});

test('the simulation repeats exactly for a seed, whatever the frame rate', () => {
  const a = new WildlifeSim(shared, { seed: 3 }), b = new WildlifeSim(shared, { seed: 3 }), c = new WildlifeSim(shared, { seed: 4 });
  for (const s of [a, b, c]) wake(s);
  for (let i = 0; i < 40; i++) a.advance(0.25);
  for (let i = 0; i < 160; i++) b.advance(0.0625);
  assert.deepEqual(state(a), state(b));
  assert.notDeepEqual(state(a), state(c));
});

test('nobody walks into water, rocks, trees or up a cliff', () => {
  const sim = new WildlifeSim(shared, { density: 2 }), { ground } = sim;
  wake(sim);
  let bad = 0, seen = 0;
  for (let i = 0; i < 1600; i++) {
    // A player who chases them around for the second half.
    if (i === 800) { sim.threat.on = true; }
    if (i > 800 && i % 100 === 0) { const g = sim.groups[(i / 100) % sim.groups.length].members[0]; sim.threat.x = g.x + 3; sim.threat.y = g.y; sim.threat.z = g.z; }
    sim.step();
    if (i % 5) continue;
    for (const g of sim.groups) for (const m of g.members) {
      if (m.fly || m.species === 'songbird' || m.species === 'wader') continue;
      seen++;
      if (!ground.free(m.x, m.z)) bad++;
      assert.ok(Number.isFinite(m.x + m.y + m.z + m.yaw));
    }
  }
  assert.equal(bad, 0, `${bad} of ${seen}`);
});

test('a herd watches the player, runs, and grazes again elsewhere', () => {
  const sim = new WildlifeSim(shared, { herds: 1 }), herd = sim.groups[0], t = sim.threat;
  const centre = () => herd.members.reduce((s, m) => [s[0] + m.x / herd.members.length, s[1] + m.z / herd.members.length], [0, 0]);
  const step = (s) => { for (let i = 0; i < s / STEP; i++) herd.step(); };
  step(2);
  assert.ok(herd.members.some((m) => m.neck > 0.8), 'grazing');
  const [x, z] = centre();
  const near = herd.members.reduce((d, m) => Math.min(d, Math.hypot(m.x - x, m.z - z)), Infinity);
  assert.ok(near < 20);
  // Walk up to 22 m of the nearest animal: heads up.
  const m0 = herd.members[0];
  t.on = true; t.x = m0.x + 22; t.z = m0.z; t.y = m0.y;
  for (let i = 0; i < 200 && herd.nearest !== undefined; i++) { const d = Math.min(...herd.members.map((m) => Math.hypot(m.x - t.x, m.z - t.z))); if (d > 20) break; t.x += 1; }
  step(3);
  assert.equal(herd.alarm, 1);
  assert.ok(herd.members.filter((m) => m.neck < 0.1).length >= herd.members.length / 2, 'heads up');
  const m1 = herd.members[1];
  t.x = m1.x + 6; t.z = m1.z; t.y = m1.y;
  step(1.5);
  assert.equal(herd.alarm, 2);
  assert.ok(herd.members.some((m) => m.speed > 6), 'gallop');
  step(16);
  const [nx, nz] = centre();
  assert.ok(Math.hypot(nx - t.x, nz - t.z) > 22, 'got away');
  t.on = false;
  step(20);
  assert.equal(herd.alarm, 0);
  assert.ok(herd.members.every((m) => m.speed < 2));
});

test('ground birds flush under the feet and land on free ground; shy: 0 keeps them calm', () => {
  const sim = new WildlifeSim(shared, { coveys: 1 }), covey = sim.groups.find((g) => g.members[0].species === 'groundbird'), t = sim.threat, m = covey.members[0];
  t.x = m.x; t.y = m.y; t.z = m.z + 2; t.on = true;
  const from = [m.x, m.z];
  let top = 0;
  for (let i = 0; i < 1.2 / STEP; i++) { covey.step(); top = Math.max(top, m.y - sim.ground.height(m.x, m.z)); }
  assert.ok(covey.members.every((b) => b.state === 'fly'));
  assert.ok(top > 1.5, `${top}`);
  t.on = false;
  for (let i = 0; i < 12 / STEP; i++) covey.step();
  for (const b of covey.members) { assert.equal(b.fly, null); assert.ok(sim.ground.free(b.x, b.z)); }
  assert.ok(Math.hypot(m.x - from[0], m.z - from[1]) > 12);
  const tame = new WildlifeSim(shared, { shy: 0 });
  tame.see(tame.groups[0].x, tame.ground.height(tame.groups[0].x, tame.groups[0].z) + 1.7, tame.groups[0].z);
  assert.equal(tame.threat.on, false);
});

test('courses written as functions of time are continuous', () => {
  const p = planWildlife(shared), dt = 1 / 60, track = (fn, o, max) => {
    let last = null;
    for (let t = 0; t < 30; t += dt) { fn(t); if (last) assert.ok(Math.hypot(o.x - last[0], o.y - last[1], o.z - last[2]) < max * dt * 1.01, `${fn} jumps at ${t}`); last = [o.x, o.y, o.z]; }
  };
  track((t) => soar(p.soarers[0], 1, t), SOAR, 14);
  track((t) => migrate(p.migration[0], 3, t), SOAR, 14);
  track((t) => flutter(p.butterflies[0], 0, t), LIVE, 14);
  let air = 0, rings = 0;
  for (let t = 0; t < 40; t += dt) { jump(p.fish[0], t); if (JUMP.air >= 0) { air++; assert.ok(JUMP.y < JUMP.y0 + 1.2); } if (JUMP.ring1 >= 0) rings++; }
  assert.ok(air > 60 && rings > 100);
});

test('the layer: records, levels, budgets and shadow casters', () => {
  const casters = [], env = { sun: { shadow: { casters } } };
  const run = (mobile, view) => {
    const w = new Wildlife({ map: shared, env, mobile }), cam = new PerspectiveCamera(50, 16 / 9, 0.3, 2000);
    cam.position.set(...view.position); cam.lookAt(...view.target); cam.updateMatrixWorld();
    sceneUniforms.uTime.value = 5;
    w.update(cam);
    return { w, cam };
  };
  for (const mobile of [false, true]) {
    const { w } = run(mobile, shared.viewOptions);
    assert.equal(casters.length, 1);
    assert.ok(w.stats.visible > 8, `${w.stats.visible} animals in the opening view`);
    const everywhere = [{ planes: [] }, { planes: [] }];
    casters[0](0, everywhere[0]);
    if (!mobile) casters[0](1, everywhere[1]);
    assert.ok(w.stats.draws + w.stats.shadowDraws <= (mobile ? 8 : 25), `${w.stats.draws} + ${w.stats.shadowDraws} draws`);
    assert.ok(w.stats.triangles < (mobile ? 40000 : 250000), `${w.stats.triangles} triangles`);
    // Even full species stay under the limit of the tier in triangles on screen.
    for (const s of w.list) assert.ok(s.n <= SPECIES[s.name].capacity[mobile ? 1 : 0]);
    w.dispose();
    assert.equal(casters.length, 0);
  }
});

test('computers: an animal casts from the level it is drawn in, and moving close by asks for a fresh first cascade', () => {
  const s = new CreatureSpecies('grazer', { size: 1.4, far: 200, capacity: 8, casters: [1, 2] });
  const frame = (x) => {
    s.begin();
    for (const d of [4, s.reach[0] + 1, s.reach[1] + 1]) { s.pose.fill(0, s.n * 16, s.n * 16 + 16); s.add(x + d, 0, 0, 1, d, true); }
    s.commit();
  };
  frame(0);
  for (const c of [0, 1]) s.cast(c, []);
  assert.deepEqual(s.levels.map((l) => l.n), [1, 1, 1]);
  assert.deepEqual(s.casters.map((c) => c.levels.map((l) => l.n)), [[1, 1, 1], [2, 1]]);
  nearShadow.stale = false;
  frame(0);
  assert.equal(nearShadow.stale, false, 'nobody moved');
  frame(0.05);
  assert.equal(nearShadow.stale, true);
  nearShadow.stale = false;
  s.dispose();
});

test('a frozen clock is a frozen picture; the layer catches up in whole steps', () => {
  const w = new Wildlife({ map: shared }), cam = new PerspectiveCamera(50, 16 / 9, 0.3, 2000);
  cam.position.set(...shared.viewOptions.position); cam.lookAt(...shared.viewOptions.target);
  sceneUniforms.uTime.value = 9;
  w.update(cam);
  const a = state(w.sim);
  w.update(cam);
  assert.deepEqual(state(w.sim), a);
  sceneUniforms.uTime.value += 0.2;
  w.update(cam);
  assert.notDeepEqual(state(w.sim), a);
  w.dispose();
});

test('phones: the limits hold in the middle of a crowd', () => {
  const casters = [], w = new Wildlife({ map: shared, env: { sun: { shadow: { casters } } }, mobile: true }, { density: 6, shy: 0 });
  const cam = new PerspectiveCamera(60, 16 / 9, 0.3, 2000);
  for (const g of w.sim.groups.filter((_, i) => i % 5 === 0)) {
    for (let a = 0; a < 6.2; a += 1.3) {
      const x = g.x + 9 * Math.sin(a), z = g.z + 9 * Math.cos(a);
      cam.position.set(x, shared.terrain.heightAt(x, z) + 1.7, z); cam.lookAt(g.x, shared.terrain.heightAt(g.x, g.z) + 1, g.z);
      w.update(cam);
      casters[0](0, { planes: [] });
      const shadow = w.list.reduce((s, c) => s + (c.casters[0]?.n ? c.casters[0].n * c.casters[0].triangles : 0), 0);
      assert.ok(w.stats.draws + w.stats.shadowDraws <= 8, `${w.stats.draws} + ${w.stats.shadowDraws} draws`);
      assert.ok(w.stats.triangles + shadow <= 40000, `${w.stats.triangles} + ${shadow} triangles`);
    }
  }
  w.dispose();
});
