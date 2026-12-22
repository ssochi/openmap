// Models, roads, wires and signs of the modern town (src/assets/town*.js, src/game/town/).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Ray, Vector3 } from 'three';
import { assetInfo, assetParts, listAssets } from '../src/assets/index.js';
import { bridgeDeck } from '../src/assets/town-street.js';
import { ARENA_ELEMENTS } from '../src/assets/town-hall.js';
import { BRIDGE, BUILDINGS, FINDS, GUIDES, HALL, PAPERS, ROAD, SQUARE } from '../src/game/data/places.js';
import { HOUSES, lampsOf, placeBuildings, signPanels, steamOf } from '../src/game/town/buildings.js';
import { findThings, found } from '../src/game/town/finding.js';
import { placeFinds } from '../src/game/town/finds.js';
import { KIND, ZEBRAS, pave, pavingData, rounded, walkLine } from '../src/game/town/roads.js';
import { ART, ATLAS, layoutAtlas, pack, signGeometry } from '../src/game/town/signs.js';
import { wireSpans } from '../src/game/town/wires.js';
import { WorldMap } from '../src/world/WorldMap.js';

const triangles = (parts) => parts.reduce((s, { geometry: g }) => s + (g.index ? g.index.count : g.attributes.position.count) / 3, 0);
const box = (parts) => { const lo = [1e9, 1e9, 1e9], hi = [-1e9, -1e9, -1e9]; for (const { geometry: g } of parts) { const p = g.attributes.position.array; for (let i = 0; i < p.length; i++) { lo[i % 3] = Math.min(lo[i % 3], p[i]); hi[i % 3] = Math.max(hi[i % 3], p[i]); } } return { lo, hi }; };
const town = listAssets('town.').map((a) => a.name);
const level = (name, params, l) => assetParts(name, { seed: 2, ...params }, l);

/** A flat map with the whole town on it. */
function townMap() {
  const map = new WorldMap({ size: 512, seed: 3 });
  map.terrain.fill(14);
  placeBuildings(map);
  for (let x = -96; x < 140; x += 32) map.place('town.pole', { x, z: 36, rotation: Math.PI / 2, params: { note: 1 } });
  for (const [name, x, z] of [['town.lamp', 0, 34], ['town.busStop', 2, 35], ['town.pavilion', -5, 22], ['town.tub', -8, 24], ['town.van', -90, 37], ['town.repeller', -60, 60]]) map.place(name, { x, z });
  return map;
}
const map = townMap();

test('town models: finite geometry and colours, three levels that shrink, one common draw', () => {
  assert.ok(town.length >= 28);
  const all = [...town.map((n) => [n, {}]), ...BUILDINGS.filter((b) => b.id !== 'temple').map((b) => ['town.house', HOUSES[b.id]])];
  for (const [name, params] of all) {
    assert.ok(assetInfo(name).settle, name);
    const counts = [0, 1, 2].map((l) => {
      const parts = level(name, params, l);
      for (const { geometry: g, desc } of parts) {
        assert.ok(g.attributes.position.array.every(Number.isFinite), `${name} ${l}: position`);
        assert.ok(g.attributes.color.array.every(Number.isFinite), `${name} ${l}: colour`);
        assert.ok(!desc.alpha && !desc.opacity && !desc.foliage && !desc.unlit, `${name}: only solid parts`);
      }
      return triangles(parts);
    });
    assert.ok(counts[0] >= counts[1] && counts[1] >= counts[2], `${name}: ${counts}`);
    const landmark = params.floors === 4 || params.gable === 'stepped' || ['town.temple', 'town.hallFront', 'town.hallRoof'].includes(name); // inn, tea house, temple, hall
    const most = landmark ? [12000, 1900, 450] : /house|pavilion|silo/.test(name) ? [8000, 1400, 330] : /van|bridge|gate/i.test(name) ? [5600, 600, 180] : [2300, 600, 130];
    assert.ok(counts.every((c, l) => c <= most[l]), `${name}: ${counts} > ${most}`);
    const many = { 'town.tealeaf': [300, 50, 12], 'town.step': [24, 8, 8], 'town.wall': [100, 20, 12], 'town.fence': [310, 80, 26], 'town.lamp': [700, 80, 34], 'town.pole': [720, 64, 32] }[name]; // the map has dozens to hundreds of them
    assert.ok(!many || counts.every((c, l) => c <= many[l]), `${name}: ${counts}`);
    const a = box(level(name, params, 0)), b = box(level(name, params, 1)); // the outline stays when the level changes
    for (let i = 0; i < 3; i++) assert.ok(Math.abs(a.lo[i] - b.lo[i]) < 0.65 && Math.abs(a.hi[i] - b.hi[i]) < 0.65, `${name}: axis ${i} ${a.lo[i]}..${a.hi[i]} | ${b.lo[i]}..${b.hi[i]}`);
  }
});

test('every building has a character of its own and keeps to its lot', () => {
  assert.deepEqual(Object.keys(HOUSES).sort(), BUILDINGS.map((b) => b.id).sort());
  for (const { id, w, d, floors } of BUILDINGS) {
    if (id === 'temple') continue;
    const h = HOUSES[id], { lo, hi } = box(level('town.house', h, 0));
    assert.equal(h.w, w); assert.equal(h.d, d); assert.equal(h.floors, floors);
    assert.ok(lo[2] > -d / 2 - 1.4 && hi[2] < d / 2 + 2.6, `${id}: z ${lo[2]}..${hi[2]}`);
    assert.ok(lo[0] > -w / 2 - 1.9 && hi[0] < w / 2 + 1.9, `${id}: x ${lo[0]}..${hi[0]}`);
    assert.ok(hi[1] > 2.75 * floors, id);
  }
  const looks = BUILDINGS.filter((b) => b.id !== 'temple').map(({ id }) => `${HOUSES[id].wall}${HOUSES[id].accent}`);
  assert.equal(new Set(looks).size, looks.length);
});

test('van and scooter: the flanks look outwards', () => {
  for (const [name, x] of [['town.van', 0.8], ['town.scooter', 0.15]]) for (const l of [0, 1]) {
    let out = 0, area = 0; // share of side-facing area on each side that faces away from the middle
    for (const { geometry: g } of level(name, {}, l)) {
      const p = g.attributes.position, n = g.attributes.normal, at = (i) => (g.index ? g.index.getX(i) : i), count = g.index ? g.index.count : p.count;
      for (let i = 0; i < count; i += 3) {
        const [a, b, c] = [at(i), at(i + 1), at(i + 2)], cx = (p.getX(a) + p.getX(b) + p.getX(c)) / 3;
        if (Math.abs(cx) < x * 0.9 || Math.abs(n.getX(a)) < 0.8) continue;
        const s = Math.abs((p.getZ(b) - p.getZ(a)) * (p.getY(c) - p.getY(a)) - (p.getY(b) - p.getY(a)) * (p.getZ(c) - p.getZ(a)));
        area += s; if (n.getX(a) * cx > 0) out += s;
      }
    }
    assert.ok(out / area > 0.7, `${name} ${l}: ${out / area}`);
  }
});

test('hall and bridge match the places', () => {
  assert.deepEqual(ARENA_ELEMENTS.map(([id]) => id).sort(), ['huo', 'jin', 'mu', 'shui', 'tu']);
  const arena = box(level('town.arena', { radius: HALL.arena.radius }, 0));
  assert.ok(Math.abs(arena.hi[0] - HALL.arena.radius) < 0.05 && arena.hi[1] < 0.1);
  const silo = box(level('town.silo', { radius: 5.5, height: 17 }, 0));
  assert.ok(silo.hi[1] >= 16.5 && silo.hi[1] < 18);
  assert.equal(bridgeDeck(0, BRIDGE.length, BRIDGE.rise), BRIDGE.rise);
  assert.equal(bridgeDeck(BRIDGE.length / 2, BRIDGE.length, BRIDGE.rise), 0);
  const y = { min: Infinity, max: -Infinity }; // the slabs lie where the players walk
  for (const { geometry: g } of level('town.bridge', { length: BRIDGE.length, w: BRIDGE.w, rise: BRIDGE.rise }, 0)) {
    const p = g.attributes.position.array, n = g.attributes.normal.array;
    for (let i = 0; i < p.length; i += 3) if (Math.abs(p[i]) < 1.55 && n[i + 1] > 0.9) { const e = p[i + 1] - bridgeDeck(p[i + 2], BRIDGE.length, BRIDGE.rise); y.min = Math.min(y.min, e); y.max = Math.max(y.max, e); }
  }
  assert.ok(y.min > -0.02 && y.max < 0.02, JSON.stringify(y));
});

test('roads: draped on the ground, facing up, covering street and square, clear of the arena', () => {
  const height = (x, z) => Math.sin(x * 0.05) * 2 + z * 0.02, { position: P, surf, index } = pavingData(height);
  assert.ok(P.every(Number.isFinite) && surf.every(Number.isFinite));
  assert.ok(index.length / 3 < 32000, `${index.length / 3} triangles`);
  for (let i = 0; i < index.length; i += 3) {
    const [a, b, c] = [index[i], index[i + 1], index[i + 2]].map((v) => v * 3), up = (P[b + 2] - P[a + 2]) * (P[c] - P[a]) - (P[b] - P[a]) * (P[c + 2] - P[a + 2]);
    assert.ok(up > -1e-3, `triangle ${i / 3} looks down (${up}) at ${P[a]}, ${P[a + 2]}`);
  }
  const seen = new Set();
  for (let v = 0; v < P.length / 3; v++) {
    const [x, y, z] = P.subarray(v * 3, v * 3 + 3), kind = surf[v * 4 + 2];
    seen.add(kind);
    if (x > -115) assert.ok(y > height(x, z) && y < height(x, z) + 0.05);
    if (kind === KIND.yard) assert.ok(Math.hypot(x - HALL.arena.x, z - HALL.arena.z) > HALL.arena.radius - 0.2);
  }
  assert.equal(seen.size, Object.keys(KIND).length);
  assert.equal(ZEBRAS.length, 3);
});

test('lines: rounded corners stay near the original, steps are even', () => {
  const pts = rounded(ROAD);
  for (const [x, z] of ROAD) assert.ok(Math.min(...walkLine(pts, 0.5).map((p) => Math.hypot(p.x - x, p.z - z))) < 1.2);
  const w = walkLine(pts, 1), step = w[1].s;
  for (let i = 1; i < w.length; i++) assert.ok(Math.abs(w[i].s - w[i - 1].s - step) < 1e-6 && Math.abs(Math.hypot(w[i].nx, w[i].nz) - 1) < 1e-6);
});

test('pave() clears the grass under the paving, corners included, and leaves the meadow', () => {
  const m = new WorldMap({ size: 512, seed: 3 });
  m.terrain.fill(14);
  pave(m);
  const at = (x, z) => m.terrain.layerAt('grass', x, z);
  for (const [x, z] of [[ROAD[3][0], ROAD[3][1]], [SQUARE.x, SQUARE.z], [SQUARE.x - SQUARE.w / 2 + 0.6, SQUARE.z - SQUARE.d / 2 + 0.6], [HALL.x + 19, HALL.z - 24]]) assert.ok(at(x, z) < 0.15, `${x}, ${z}: ${at(x, z)}`);
  assert.ok(at(-60, 90) > 0.9);
});

test('signs: every panel has a painter, all fit into the atlas, no two overlap', () => {
  const panels = signPanels(map), cells = layoutAtlas(panels), list = [...cells.values()];
  for (const p of panels) assert.ok(ART[p.id], `no painter for "${p.id}"`);
  for (const { id, shop } of Object.entries(HOUSES).map(([id, h]) => ({ id, shop: h.sign })).filter((h) => h.shop)) assert.ok(panels.some((p) => p.id === shop), id);
  for (const a of list) {
    assert.ok(a.x >= 0 && a.y >= 0 && a.x + a.w <= ATLAS && a.y + a.h <= ATLAS);
    for (const b of list) if (a !== b) assert.ok(a.x + a.w <= b.x || b.x + b.w <= a.x || a.y + a.h <= b.y || b.y + b.h <= a.y, `${a.id} / ${b.id}`);
  }
  const store = panels.find((p) => p.id === 'sign-store'), b = BUILDINGS.find((q) => q.id === 'store');
  assert.ok(Math.abs(store.x - b.x) < 0.5 && store.z > b.z + b.d / 2 && store.y > b.y + 2.7);
  const g = signGeometry(panels, cells);
  assert.ok([...g.position, ...g.normal, ...g.uv].every(Number.isFinite) && g.uv.every((v) => v >= 0 && v <= 1));
  assert.ok(g.index.length / 3 < 1500);
  assert.equal(pack([{ w: 300, h: 10 }], 200), false);
});

test('texts keep the house rules', () => {
  const said = [], pen = new Proxy({}, { get: (_, k) => (k === 'measureText' ? (t) => ({ width: [...t].length * 10 }) : k === 'createLinearGradient' || k === 'createRadialGradient' ? () => ({ addColorStop() {} }) : k === 'fillText' ? (t) => said.push(t) : () => {}), set: () => true, has: () => true });
  for (const paint of Object.values(ART)) { paint(pen, 300, 200); said.push('|'); }
  const text = said.join('');
  assert.ok(text.includes('老街早餐') && text.includes('满仓'));
  assert.doesNotMatch(text, /人妖|妖人|供销社|\d{4}|省|大学|学院/);
});

test('wires hang between neighbours and reach every tiled house near a pole', () => {
  const spans = wireSpans(map);
  assert.ok(spans.length >= 7 * 3 + 5, `${spans.length}`);
  for (const [a, b] of spans) assert.ok([...a, ...b].every(Number.isFinite) && Math.hypot(a[0] - b[0], a[2] - b[2]) < 61 && a[1] > 17 && b[1] > 16);
  assert.equal(wireSpans(map, [[{ x: 0, z: 200 }, { x: 0, z: 300 }]]).filter(([a]) => a[2] > 150).length, 0, 'no wire over a gap');
});

test('lamps and steam come from the models', () => {
  assert.ok(lampsOf(map).length > 15);
  for (const s of steamOf(map)) for (const k of ['x', 'y', 'z', 'height', 'width', 'strength', 'life', 'tone']) assert.ok(Number.isFinite(s[k]), k);
});

test('things to find: a text each time, paper and a point in the count only once', async () => {
  const said = [], toasts = [], story = {
    flags: {}, state: { bag: { paper: 2 } }, game: { ui: { toast: (t) => toasts.push(t) } }, saves: 0,
    scene: (fn) => fn(), say: async (l) => { said.push(...l); }, save() { this.saves++; },
  };
  const things = findThings(story);
  assert.equal(things.length, FINDS.length + PAPERS.length);
  for (const t of things) { assert.ok(t.on() && t.r > 2.5 && t.r < 6 && t.prompt, t.id); await t.act(); await t.act(); }
  assert.equal(said.length, things.length * 2);
  assert.ok(said.every((s) => s.startsWith('|') && !/人妖|妖人/.test(s)));
  assert.equal(story.state.bag.paper, 2 + PAPERS.length + FINDS.reduce((s, f) => s + (f.paper ?? 0), 0));
  assert.equal(found(story.flags), FINDS.length);
  assert.equal(story.saves, things.length);
  assert.ok(toasts.at(-1).includes('黄符') && toasts.some((t) => t.includes(`${FINDS.length} / ${FINDS.length}`)));
});

test('way signs, barriers and wind wheels: models of one common draw, every board painted', () => {
  placeFinds(map);
  const panels = signPanels(map);
  for (const p of panels) assert.ok(ART[p.id], `no painter for "${p.id}"`);
  layoutAtlas(panels);
  for (const a of listAssets('find.')) {
    assert.ok(assetInfo(a.name).settle, a.name);
    const n = [0, 1, 2].map((l) => triangles(level(a.name, {}, l)));
    assert.ok(n[0] <= 3800 && n[1] <= n[0] && n[2] <= n[1] && n[2] <= 420, `${a.name}: ${n}`);
  }
  const { x, z, to } = GUIDES[0], [text, tx, tz] = to[0], sign = panels.filter((p) => p.id === text && Math.hypot(p.x - x, p.z - z) < 1.5);
  assert.equal(sign.length, 2, 'one on each side of the board');
  const away = [tx - x, tz - z]; // the board stands on the side of the post that it points to
  assert.ok((sign[0].x + sign[1].x - 2 * x) * away[0] + (sign[0].z + sign[1].z - 2 * z) * away[1] > 0);
});

const SHOPS = BUILDINGS.map((b) => HOUSES[b.id]).filter((h) => h.shop && h.style !== 'old');

test('shops are built, not extruded: round corners, windows deep in the wall, plaster that changes its tone', () => {
  assert.ok(SHOPS.length >= 6);
  for (const h of SHOPS) {
    const back = -h.d / 2;
    let round = 0, deep = 0, light = 0, dark = 9;
    for (const { geometry: g } of level('town.house', h, 0)) {
      const p = g.attributes.position, n = g.attributes.normal, c = g.attributes.color;
      for (let i = 0; i < p.count; i++) {
        const x = Math.abs(p.getX(i)), y = p.getY(i), z = p.getZ(i), nx = Math.abs(n.getX(i)), nz = n.getZ(i);
        if (y < 0 || y > 3.6 || z > back + 0.3) continue;
        if (x > h.w / 2 - 0.2 && nx > 0.5 && nz < -0.5) round++;
        if (x < h.w / 2 - 0.4 && nz < -0.9 && z > back + 0.1) deep++;
        if (nz < -0.9 && Math.abs(z - back) < 0.02) { const l = c.getX(i) + c.getY(i) + c.getZ(i); light = Math.max(light, l); dark = Math.min(dark, l); }
      }
    }
    assert.ok(round >= 6 && deep >= 8 && light / dark > 1.3, `${h.shop}: ${round} ${deep} ${light / dark}`);
  }
});

test('the names of the shops can be read from the street: nothing of the house stands before them', () => {
  const ray = new Ray(), a = new Vector3(), b = new Vector3(), c = new Vector3(), hit = new Vector3();
  for (const h of SHOPS) {
    const sign = assetInfo('town.house').signs({ ...assetInfo('town.house').params, ...h }).find((s) => s.id === h.sign), parts = level('town.house', h, 0);
    assert.ok(sign, h.shop);
    let hidden = 0, all = 0;
    for (const eye of [-3, 0, 3]) for (let i = 0; i < 9; i++) for (const v of [-0.25, 0, 0.25]) {
      ray.origin.set(sign.at[0] + (i / 8 - 0.5) * sign.w * 0.42, sign.at[1] + v * sign.h, sign.at[2] + 0.02);
      ray.direction.set(eye, 1.7, h.d / 2 + 8).sub(ray.origin).normalize();
      all++;
      if (parts.some(({ geometry: { index, attributes: { position: p } } }) => {
        for (let k = 0, m = index ? index.count : p.count; k < m; k += 3) { const q = (j) => (index ? index.getX(k + j) : k + j); if (ray.intersectTriangle(a.fromBufferAttribute(p, q(0)), b.fromBufferAttribute(p, q(1)), c.fromBufferAttribute(p, q(2)), false, hit)) return true; }
        return false;
      })) hidden++;
    }
    assert.ok(hidden / all < 0.06, `${h.shop}: ${hidden} of ${all} hidden`);
  }
});

test('houses keep their budget whatever the seed', () => {
  for (const { id } of BUILDINGS) {
    const h = HOUSES[id]; if (id === 'temple') continue;
    const most = h.shop === 'inn' || h.shop === 'tea' ? 12000 : 8000;
    for (const seed of [1, 3, 5, 9]) { const n = level('town.house', { ...h, seed }, 0).reduce((q, { geometry: g }) => q + (g.index ? g.index.count : g.attributes.position.count) / 3, 0); assert.ok(n <= most * 1.01, `${id} ${seed}: ${n}`); }
  }
});

test('no side of a house is a bare field: no empty square of three metres on any wall', () => {
  for (const { id } of BUILDINGS) {
    const h = { ...assetInfo('town.house').params, ...HOUSES[id] }, spots = []; if (id === 'temple') continue;
    for (const { geometry: { index, attributes: { position: p } } } of level('town.house', HOUSES[id], 0)) for (let k = 0; k < index.count; k++) { // along the edges of all triangles
      const [A, B] = [index.getX(k), index.getX(k % 3 === 2 ? k - 2 : k + 1)].map((i) => [p.getX(i), p.getY(i), p.getZ(i)]), n = Math.ceil(Math.hypot(...A.map((q, i) => q - B[i])) / 0.5);
      for (let i = 0; i < n; i++) spots.push(A.map((q, j) => q + ((B[j] - q) * i) / n));
    }
    for (const [side, half, off] of [['left', h.d / 2, (q) => [q[2], -q[0] - h.w / 2]], ['right', h.d / 2, (q) => [q[2], q[0] - h.w / 2]], ['back', h.w / 2, (q) => [q[0], -q[2] - h.d / 2]]]) {
      if (side !== 'back' && h.mural) continue; // painted from edge to edge
      const near = spots.map((q) => [...off(q), q[1]]).filter(([, o]) => (o > 0.035 && o < 1.2) || (o < -0.05 && o > -0.3)); // stands out of the wall or is let into it
      for (let u = -half + 1.5; u <= half - 1.5; u += 0.5) for (let v = 1.5; v < (h.floors === 1 ? 2.5 : 5.5); v += 0.5) assert.ok(near.some(([a, , b]) => Math.abs(a - u) < 1.5 && Math.abs(b - v) < 1.5), `${id} ${side} at ${u}, ${v}`);
    }
  }
});
