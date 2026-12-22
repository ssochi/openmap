// The solid props of a map as circles on the ground, fitted to the models that are drawn (footprint.js).
// Runs once per page load; the walking physics then only reads the grid built from the circles.
import { assetInfo, assetParts } from '../assets/index.js';
import { fitCircles } from './footprint.js';

/** Walked through or over whatever their size: leaves and litter, vines, lying logs, floors, steps, decks. */
const SOFT = new Set([
  'bush', 'flower', 'grass', 'plant', 'fern', 'reed', 'mushroom', 'lily', 'branch', 'ground', 'vine', 'bridge', 'stone',
]);
const PASS = new Set(['log.fallen', 'log.driftwood', 'tree.sapling', 'ruin.floor', 'ruin.steps']);

const BIG = 1.8; // props with a larger footprint (m), or on ground that falls or rises by more than
const UNEVEN = 0.6; // this (m) within it, are cut along the real ground around them
const SCALES = 6; // cached sizes per doubling of the scale
const SINKS = 0.1; // cached depths below the ground (m)
const TWIG = 0.07; // branches thinner than this radius give way (m)

export const isSolid = (name) => !SOFT.has(name.split('.')[0]) && !PASS.has(name);

/** Corner positions of the solid triangles of a model: x, y, z, ... (cut-out cards and tree leaves are not solid). */
export function solidTriangles(name, opts) {
  const tree = assetInfo(name).category === 'tree';
  const parts = assetParts(name, opts).filter(({ desc }) => !desc.alpha && desc.castShadow !== false && !(tree && desc.wind));
  const count = ({ geometry: g }) => (g.index ? g.index.count : g.attributes.position.count);
  const out = new Float32Array(parts.reduce((n, p) => n + count(p) * 3, 0));
  let k = 0;
  for (const part of parts) {
    const p = part.geometry.attributes.position.array, index = part.geometry.index?.array;
    for (let i = 0, n = count(part); i < n; i++) {
      const v = (index ? index[i] : i) * 3;
      out[k++] = p[v]; out[k++] = p[v + 1]; out[k++] = p[v + 2];
    }
  }
  return out;
}

/** Seed of the model that is drawn for an instance up close: phones draw fewer variants than were placed. */
function drawnSeeds(map) {
  const seeds = new Map();
  for (const g of map.scatterer?.batches?.groups || []) seeds.set(`${g.name}|${g.params}|${g.variant}`, g.seed(0));
  return (inst, params) => seeds.get(`${inst.name}|${params}|${inst.variant}`) ?? inst.variant;
}

/** Circles x, z, radius, ... (flat, metres, world space) of everything solid on a map. */
export function propCircles(map) {
  const seedOf = drawnSeeds(map);
  const models = new Map(); // asset, params, seed -> triangles
  const fits = new Map(); // ... and size, depth -> circles in model space
  const out = [];
  for (const inst of map.scatterer?.instances || []) {
    if (!isSolid(inst.name)) continue;
    const params = JSON.stringify(inst.params ?? null);
    const seed = seedOf(inst, params);
    const model = `${inst.name}|${params}|${seed}`;
    let tris = models.get(model);
    if (!tris) models.set(model, (tris = solidTriangles(inst.name, { seed, ...(inst.params || {}) })));
    const info = assetInfo(inst.name), tree = info.category === 'tree';
    const s = inst.scale ?? 1;
    if (!tree && (info.radius * s > BIG || unevenness(map.terrain, inst, info.radius * s) > UNEVEN)) {
      const c = fitCircles(onGround(tris, inst, map.terrain), { bulk: info.category === 'rock' });
      for (let i = 0; i < c.length; i += 3) out.push(inst.x + c[i], inst.z + c[i + 1], c[i + 2]);
      continue;
    }
    const size = 2 ** (Math.round(Math.log2(s) * SCALES) / SCALES);
    const depth = Math.round((map.terrain.heightAt(inst.x, inst.z) - inst.y) / SINKS) * SINKS;
    const key = `${model}|${size.toFixed(3)}|${depth.toFixed(1)}`;
    let c = fits.get(key);
    if (!c) fits.set(key, (c = fitCircles(tris, { scale: size, depth, minRadius: tree ? TWIG : 0 })));
    const cos = Math.cos(inst.rotation ?? 0) * s, sin = Math.sin(inst.rotation ?? 0) * s;
    for (let i = 0; i < c.length; i += 3) {
      out.push(inst.x + c[i] * cos + c[i + 1] * sin, inst.z + c[i + 1] * cos - c[i] * sin, c[i + 2] * s);
    }
  }
  return out;
}

const unevenness = (terrain, { x, z }, r) => {
  const h = terrain.heightAt(x, z);
  return Math.max(Math.abs(terrain.heightAt(x + r, z) - h), Math.abs(terrain.heightAt(x - r, z) - h),
    Math.abs(terrain.heightAt(x, z + r) - h), Math.abs(terrain.heightAt(x, z - r) - h));
};

/** Triangles of a placed prop around its origin: x, z in world directions, y above the ground below each corner. */
function onGround(tris, inst, terrain) {
  const { x: qx, y: qy, z: qz, w: qw } = inst.quaternion, s = inst.scale ?? 1;
  const out = new Float32Array(tris.length);
  for (let i = 0; i < tris.length; i += 3) {
    const x = tris[i] * s, y = tris[i + 1] * s, z = tris[i + 2] * s;
    const tx = 2 * (qy * z - qz * y), ty = 2 * (qz * x - qx * z), tz = 2 * (qx * y - qy * x);
    const wx = x + qw * tx + qy * tz - qz * ty, wy = y + qw * ty + qz * tx - qx * tz, wz = z + qw * tz + qx * ty - qy * tx;
    out[i] = wx;
    out[i + 1] = inst.y + wy - terrain.heightAt(inst.x + wx, inst.z + wz);
    out[i + 2] = wz;
  }
  return out;
}
