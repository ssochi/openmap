// Explorer: collision circles fitted to the models (src/explore/footprint.js, props.js). A walker who hugs a
// prop from any side must never have the eye inside its mesh, and must not be stopped by empty ground.
import test from 'node:test';
import assert from 'node:assert/strict';
import { Quaternion, Vector3 } from 'three';
import { assetParts, listAssets } from '../src/assets/index.js';
import { PropGrid, WALKER_RADIUS } from '../src/explore/collision.js';
import { fitCircles } from '../src/explore/footprint.js';
import { createWalkState, placeWalker, stepWalk } from '../src/explore/physics.js';
import { isSolid, propCircles, solidTriangles } from '../src/explore/props.js';
import { Scatter } from '../src/world/Scatter.js';

const EYE = 1.7;
const UP = new Vector3(0, 1, 0);

/** Triangles of a box from (x0, y0, z0) to (x1, y1, z1). */
function box(x0, y0, z0, x1, y1, z1) {
  const c = (i) => [i & 1 ? x1 : x0, i & 2 ? y1 : y0, i & 4 ? z1 : z0];
  return [[0, 2, 3], [0, 3, 1], [4, 5, 7], [4, 7, 6], [0, 1, 5], [0, 5, 4], [2, 6, 7], [2, 7, 3], [0, 4, 6], [0, 6, 2], [1, 3, 7], [1, 7, 5]].flat().flatMap(c);
}
const beyond = (c, x, z) => { let d = Infinity; for (let i = 0; i < c.length; i += 3) d = Math.min(d, Math.hypot(x - c[i], z - c[i + 1]) - c[i + 2]); return d; };

/** Winding number of a triangle soup around a point: ~1 inside a closed mesh, ~0 outside. */
function winding(t, x, y, z) {
  let sum = 0;
  for (let i = 0; i < t.length; i += 9) {
    const ax = t[i] - x, ay = t[i + 1] - y, az = t[i + 2] - z, bx = t[i + 3] - x, by = t[i + 4] - y, bz = t[i + 5] - z;
    const cx = t[i + 6] - x, cy = t[i + 7] - y, cz = t[i + 8] - z;
    const la = Math.hypot(ax, ay, az), lb = Math.hypot(bx, by, bz), lc = Math.hypot(cx, cy, cz);
    const det = ax * (by * cz - bz * cy) + ay * (bz * cx - bx * cz) + az * (bx * cy - by * cx);
    sum += 2 * Math.atan2(det, la * lb * lc + (ax * bx + ay * by + az * bz) * lc + (bx * cx + by * cy + bz * cz) * la + (cx * ax + cy * ay + cz * az) * lb);
  }
  return Math.abs(sum) / (4 * Math.PI);
}

/** A map with one height function and a few placed props. */
function mapOf(heightAt, places) {
  const terrain = { size: 200, heightAt, normalAt: () => UP };
  const map = { terrain, size: 200 };
  map.scatterer = new Scatter(map);
  for (const [name, opts] of places) map.scatterer.place(name, opts);
  return map;
}
const groundOf = (map) => ({
  size: 200, heightAt: map.terrain.heightAt, waterAt: () => -Infinity,
  inBounds: (x, z, m = 0) => Math.abs(x) <= 100 - m && Math.abs(z) <= 100 - m, props: new PropGrid(propCircles(map), 200),
});

/** Walks at the prop at the origin from `directions` sides; returns how many ended with the eye in the mesh. */
function eyesInside(map, directions = 16) {
  const g = groundOf(map), inst = map.scatterer.instances[0];
  const tris = solidTriangles(inst.name, { seed: inst.variant });
  const back = inst.quaternion.clone().invert(), p = new Vector3();
  let reach = 0, inside = 0;
  for (let i = 0; i < tris.length; i += 3) if (tris[i + 1] * inst.scale < 3) reach = Math.max(reach, Math.hypot(tris[i], tris[i + 2]) * inst.scale);
  for (let a = 0; a < directions; a++) {
    const angle = (a / directions) * Math.PI * 2, dx = Math.sin(angle), dz = Math.cos(angle);
    const w = placeWalker(createWalkState(), g, dx * (reach + 1), dz * (reach + 1));
    for (let k = 0; k < (reach * 2 + 2) * 5; k++) {
      stepWalk(w, { forward: 1, yaw: angle }, 1 / 20, g);
      p.set(w.x - inst.x, w.y - inst.y, w.z - inst.z).applyQuaternion(back).divideScalar(inst.scale);
      if (k % 3 === 0 && Math.hypot(p.x, p.z) * inst.scale < reach && winding(tris, p.x, p.y, p.z) > 0.5) { inside++; break; }
    }
  }
  return inside;
}

test('fitCircles: covers a slab with a row of circles, tightly; low and overhead pieces do not block', () => {
  const wall = fitCircles(box(-2, 0, -0.2, 2, 2.5, 0.2));
  assert.ok(wall.length / 3 >= 5 && wall.length / 3 <= 14, `${wall.length / 3} circles`);
  for (let x = -2; x <= 2; x += 0.1) for (const z of [-0.2, 0, 0.2]) assert.ok(beyond(wall, x, z) < 0.12, `${x}, ${z} is covered`);
  for (let i = 0; i < wall.length; i += 3) {
    assert.ok(Math.abs(wall[i + 1]) + wall[i + 2] < 0.4 && Math.abs(wall[i]) + wall[i + 2] < 2.2, 'no wall in the empty air');
  }
  assert.equal(fitCircles(box(-1, 0, -1, 1, 0.6, 1)).length, 0, 'stepped over');
  assert.equal(fitCircles(box(-1, 2.2, -1, 1, 3, 1)).length, 0, 'overhead');
  assert.equal(fitCircles(box(-1, 0, -1, 1, 0.6, 1), { scale: 2 }).length > 0, true, 'the same block twice as big');
  assert.equal(fitCircles(box(-1, 0, -1, 1, 1, 1), { depth: 0.5 }).length, 0, 'sunk into the ground');
  assert.equal(fitCircles(box(-0.03, 0, -0.03, 0.03, 3, 0.03), { minRadius: 0.07 }).length, 0, 'a twig');
  // A gate: two posts, and the way through stays open.
  const gate = fitCircles([...box(-1.6, 0, -0.3, -1, 3, 0.3), ...box(1, 0, -0.3, 1.6, 3, 0.3), ...box(-1.6, 2.4, -0.3, 1.6, 3, 0.3)]);
  assert.ok(beyond(gate, 0, 0) > WALKER_RADIUS + 0.4 && beyond(gate, 1.3, 0) < 0 && beyond(gate, -1.3, 0) < 0);
});

test('fitCircles: a cliff that is open at the bottom is solid all through', () => {
  // The lid and the front of a box whose back is buried in the hill.
  const shell = box(-3, -1, -2, 3, 5, 2).filter((_, i) => { const t = Math.floor(i / 9); return t === 6 || t === 7 || t === 2 || t === 3; });
  assert.ok(beyond(fitCircles(shell), 0, 0) > 1, 'only the front otherwise');
  assert.ok(beyond(fitCircles(shell, { bulk: true }), 0, 0) < 0);
});

test('solid assets: flat, soft and lying things are walked over; everything taller blocks', () => {
  for (const name of ['bush.round', 'flower.daisy', 'grass.tuft', 'fern', 'ground.litter', 'vine.hanging', 'log.fallen', 'tree.sapling',
    'bridge.plank', 'stone.stepping', 'ruin.floor', 'ruin.steps', 'branch.twigs']) assert.equal(isSolid(name), false, name);
  const count = (name, scale = 1) => propCircles(mapOf(() => 0, [[name, { scale }]])).length / 3;
  for (const name of ['rock.small', 'rock.pebbles', 'rock.slab', 'camp.fire']) assert.equal(count(name), 0, name);
  assert.equal(count('rock.boulder', 0.3), 0, 'stepped over');
  for (const { name } of listAssets()) {
    if (!isSolid(name)) continue;
    const tall = assetParts(name, { seed: 1 }).some(({ geometry, desc }) => !desc.alpha && !desc.wind && desc.castShadow !== false && geometry.boundingBox.max.y > 1);
    if (tall) assert.ok(count(name) >= 1, `${name} blocks`);
  }
});

test('the eye stays outside the rocks and logs, whatever their variant, size and turn', () => {
  const names = ['rock.boulder', 'rock.mossy', 'rock.spire', 'rock.arch', 'rock.pillar', 'rock.plateau', 'rock.cluster', 'log.hollow', 'ruin.wall', 'stump'];
  for (const name of names) {
    for (let seed = 1; seed <= 4; seed++) {
      const scale = [0.8, 1, 1.25, 1.5][seed - 1];
      const map = mapOf(() => 0, [[name, { seed, scale, rotation: seed * 1.3, sink: 0.1 }]]);
      assert.equal(eyesInside(map, 12), 0, `${name} seed ${seed}`);
    }
  }
});

test('the eye stays outside rocks on a slope and cliffs in a hillside', () => {
  const slope = (x, z) => z * -0.7;
  const tilt = new Quaternion().setFromAxisAngle(new Vector3(1, 0, 0), 0.15);
  for (const [name, seed] of [['rock.boulder', 4], ['rock.mossy', 2], ['rock.cliffFace', 1], ['rock.cliffFace', 4], ['rock.cliff', 3]]) {
    const map = mapOf(slope, [[name, { seed, sink: 0.25 }]]);
    map.scatterer.instances[0].quaternion.premultiply(tilt);
    assert.equal(eyesInside(map, 12), 0, `${name} seed ${seed}`);
  }
});

test('the arch and the ruined gate can be walked through, and no circle stands beside its model', () => {
  for (const name of ['rock.arch', 'ruin.arch']) {
    for (let seed = 1; seed <= 4; seed++) {
      const c = propCircles(mapOf(() => 0, [[name, { seed }]]));
      let free = 0; // half width of the best straight way through
      for (let x = -1; x <= 1; x += 0.1) {
        let gap = Infinity;
        for (let z = -3; z <= 3; z += 0.2) gap = Math.min(gap, beyond(c, x, z));
        free = Math.max(free, gap);
      }
      assert.ok(free > WALKER_RADIUS + 0.2, `${name} ${seed}: ${free.toFixed(2)} m`);
      assert.ok(beyond(c, name === 'rock.arch' ? 3.7 : 1.4, 0.1) < 0, `${name} ${seed}: a leg`);
    }
  }
  // log.hollow: the circles lie along the log, turned with the instance.
  for (const rotation of [0, 1, 2.5]) {
    const map = mapOf(() => 0, [['log.hollow', { seed: 2, rotation, x: 10, z: -5 }]]);
    const c = propCircles(map), t = solidTriangles('log.hollow', { seed: 2 }), v = new Vector3();
    const pts = [];
    for (let i = 0; i < t.length; i += 3) pts.push(v.set(t[i], t[i + 1], t[i + 2]).applyAxisAngle(UP, rotation).add({ x: 10, y: 0, z: -5 }).toArray());
    for (let i = 0; i < c.length; i += 3) assert.ok(pts.some((p) => Math.hypot(p[0] - c[i], p[2] - c[i + 1]) < c[i + 2] + 0.05), 'a circle away from the log');
  }
});

test('propCircles fits the variant that is drawn (phones draw fewer than were placed)', () => {
  const map = mapOf(() => 0, [['rock.boulder', { seed: 3 }]]);
  const own = propCircles(map);
  map.scatterer.batches = { groups: [{ name: 'rock.boulder', params: 'null', variant: 3, seed: () => 1 }] };
  const drawn = propCircles(map);
  assert.notDeepEqual(drawn, own);
  assert.deepEqual(drawn, propCircles(mapOf(() => 0, [['rock.boulder', { seed: 1 }]])));
});
