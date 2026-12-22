// The sward (src/world/ecology.js) follows the terrain facts, and map.dress() plants communities where they belong.
import test from 'node:test';
import assert from 'node:assert/strict';
import { WorldMap } from '../src/world/WorldMap.js';
import { SiteFacts, createBloomTexture, createSwardTexture, distanceField, growSward } from '../src/world/ecology.js';
import { driftAsset } from '../src/world/dress.js';
import { hasAsset } from '../src/assets/index.js';

function testMap() {
  const map = new WorldMap({ size: 256, seed: 7 });
  map.terrain.fill(6).noise({ amplitude: 5, scale: 90, octaves: 3 });
  map.lake({ x: 50, z: 40, radius: 22, depth: 3 });
  map.terrain.path({ points: [[-110, -20], [-20, -30], [90, -60]], width: 3 });
  map.forest({ area: { x: -70, z: 60, radius: 35 }, kind: 'oak', undergrowth: 0, seed: 1 });
  map.place('rock.boulder', { x: 10, z: -90, scale: 1.6 });
  map.place('camp.fire', { x: 0, z: 90 });
  return map;
}
let shared = null;
const fixture = () => shared || (shared = testMap());
const mean = (a, f = () => true) => { let s = 0, n = 0; for (let k = 0; k < a.length; k++) if (f(k)) { s += a[k]; n++; } return n ? s / n : NaN; };

test('distanceField: chamfer metres to the nearest seed', () => {
  const res = 21, d = new Float32Array(res * res).fill(Infinity);
  d[10 * res + 10] = 0;
  distanceField(d, res, 2);
  assert.equal(d[10 * res + 15], 10);
  assert.ok(Math.abs(d[13 * res + 13] - 3 * 2 * Math.SQRT2) < 1e-4);
  assert.ok([...d].every((v) => v < 60));
});

test('site facts: water, path, wood, props and hollows', () => {
  const map = fixture();
  const f = new SiteFacts(map);
  assert.equal(f.res, map.terrain.res);
  assert.equal(f.at(f.fresh, 50, 40), 0);
  assert.ok(f.at(f.fresh, -100, -100) > 100);
  assert.equal(f.at(f.path, -20, -30), 0);
  assert.ok(f.at(f.canopy, -70, 60) > 0.2 || mean(f.canopy) > 0.02);
  assert.ok(f.at(f.props, 0, 90) < 1.5);
  assert.ok(f.at(f.rock, 10, -90) < 1.5);
  assert.ok(f.sea.every((v) => v === Infinity), 'no sea on this map');
  assert.ok(Math.max(...f.hollow) > 0.3 && Math.min(...f.hollow) < -0.3);
  // A coarser grid covers the same ground.
  const c = new SiteFacts(map, 65);
  assert.equal(c.res, 65);
  assert.ok(Math.abs(c.at(c.height, 30, -70) - map.terrain.heightAt(30, -70)) < 1);
});

test('the sward: tall stands, short turf, lush banks, trodden path edges, litter under trees', () => {
  const map = fixture();
  const f = new SiteFacts(map), s = growSward(f, {}, 7);
  const open = (k) => f.canopy[k] < 0.05 && f.path[k] > 12 && f.fresh[k] > 16 && f.rock[k] > 4 && f.props[k] > 12;
  // Structure: a real share of both, and a wide spread of heights.
  const hs = [...s.height].filter((_, k) => open(k)).sort((a, b) => a - b), q = (p) => hs[Math.floor(p * (hs.length - 1))];
  assert.ok(q(0.1) < 0.6 && q(0.95) > 1.7, `heights ${q(0.1)} .. ${q(0.95)}`);
  assert.ok(mean(s.height, (k) => f.fresh[k] > 0.5 && f.fresh[k] < 4) > 1.2);
  assert.ok(mean(s.tone, (k) => f.fresh[k] > 0.5 && f.fresh[k] < 4) > 0.8, 'lush along the water');
  assert.ok(mean(s.height, (k) => f.path[k] < 1.5) < 0.6, 'worn beside the path');
  assert.ok(mean(s.bare, (k) => f.path[k] < 2) > mean(s.bare, open) * 2);
  assert.ok(mean(s.litter, (k) => f.canopy[k] > 0.6) > 0.3);
  assert.equal(mean(s.litter, (k) => f.canopy[k] === 0), 0);
  assert.ok(mean(s.moss, (k) => f.rock[k] < 1.2 && f.path[k] > 8 && f.slope[k] < 15) > 0.2, 'moss at the foot of rocks');
  assert.ok(mean(s.moss, open) < 0.02 && mean(growSward(f, { moss: 0 }, 7).moss) === 0);
  // Cover only ever takes blades away.
  for (let i = 0; i < 500; i++) { const c = s.cover(-120 + i * 0.48, 40 - i * 0.3); assert.ok(c >= 0 && c <= 1); }
  // Deterministic, and another seed is another field.
  assert.deepEqual(growSward(f, {}, 7).height, s.height);
  assert.notDeepEqual(growSward(f, {}, 8).height, s.height);
  // Shares follow the options.
  const none = growSward(f, { tall: 0, short: 0, bloom: 0, bare: 0 }, 7);
  assert.ok(mean(none.tall) < 0.02 && mean(none.bloom) < 0.02 && mean(none.bare) === 0);
});

test('sward and bloom textures: scale of the height, colours of placed flowers', () => {
  const map = testMap();
  for (let i = 0; i < 12; i++) map.place('flower.poppy', { x: -20 + (i % 4) * 0.5, z: -80 + Math.floor(i / 4) * 0.5 });
  const s = growSward(new SiteFacts(map), { bloom: 0 }, 7);
  const tex = createSwardTexture(s), k = 100 * s.res + 60;
  assert.equal(tex.image.data[k * 4], Math.round(s.height[k] * 85));
  const b = createBloomTexture(s, map.scatterer.instances).image.data;
  const at = (x, z) => (Math.round(z + 128) * s.res + Math.round(x + 128)) * 4;
  const p = at(-19, -79);
  assert.ok(b[p + 3] > 100, 'the drift shows');
  assert.ok(b[p] > b[p + 1] * 1.3 && b[p] > b[p + 2] * 1.3, 'in the colour of the poppies');
  assert.equal(b[at(100, 100) + 3], 0);
});

test('grass({ patches: false }) keeps one even lawn', () => {
  const map = fixture();
  assert.ok(map.sward());
  const plain = new WorldMap({ size: 64, seed: 1 });
  plain.grass({ patches: false });
  assert.equal(plain.sward(), null);
});

test('dress: communities where they belong, paths and kept areas stay clear, repeatable', () => {
  const run = () => {
    const map = testMap();
    const before = map.scatterer.instances.length;
    const out = map.dress({ biome: 'auto', seed: 3, trees: false, keep: [{ x: 60, z: -20, radius: 14, falloff: 0 }] });
    return { map, out, added: map.scatterer.instances.slice(before) };
  };
  const { map, out, added } = run();
  assert.equal(out.plants, added.length);
  assert.ok(added.length > 1500 && added.length < 12000, `${added.length} plants`);
  assert.ok(added.every((i) => hasAsset(i.name)));
  for (const c of ['shade', 'edge', 'bank', 'reeds', 'stand', 'drift', 'field']) assert.ok(out.communities[c] > 0, c);
  assert.ok(added.every((i) => Math.hypot(i.x - 60, i.z + 20) > 14), 'the kept area is empty');
  assert.ok(added.filter((i) => map.terrain.layerAt('dirt', i.x, i.z) > 0.5).every((i) => /pebbles|small|litter/.test(i.name)), 'nothing grows on the path');
  const f = new SiteFacts(map);
  const of = (name) => added.filter((i) => i.name === name);
  assert.ok(of('reed.cattail').every((i) => f.at(f.fresh, i.x, i.z) < 5));
  assert.ok(of('lily.pad').every((i) => map.waterLevelAt(i.x, i.z) > map.terrain.heightAt(i.x, i.z)));
  const shade = of('mushroom.brown');
  assert.ok(shade.filter((i) => f.at(f.wood, i.x, i.z) < 3).length > shade.length * 0.9);
  // Not an even sprinkle: plants come in groups.
  const near = added.filter((a) => added.some((b) => a !== b && a.name === b.name && Math.hypot(a.x - b.x, a.z - b.z) < 3)).length;
  assert.ok(near > added.length * 0.7, `${near} of ${added.length} have a neighbour of their kind`);
  const again = run().added;
  assert.deepEqual(again.map((i) => [i.name, i.x, i.z]), added.map((i) => [i.name, i.x, i.z]));
});

test('dress: the limit thins the whole map alike, trees only where there are none, unknown biomes throw', () => {
  const map = new WorldMap({ size: 256, seed: 2 });
  map.terrain.fill(5).noise({ amplitude: 6, scale: 80 });
  const out = map.dress({ biome: 'forest', max: 800, seed: 1 });
  assert.ok(out.trees > 50, `${out.trees} trees`);
  assert.ok(out.plants < 1000);
  const plants = map.scatterer.instances.filter((i) => !i.name.startsWith('tree.'));
  const north = plants.filter((i) => i.z < 0).length;
  assert.ok(north > plants.length * 0.25 && north < plants.length * 0.75, `${north} of ${plants.length} in the north`);
  assert.throws(() => map.dress({ biome: 'moon' }), /unknown biome/);
  assert.equal(driftAsset('#f7f3e2'), 'flower.daisy');
  assert.equal(driftAsset('#f08050'), 'flower.poppy');
});
