// Placing assets on the terrain: rule-based scattering and GPU instancing.
import { Quaternion, Vector3 } from 'three';
import { Noise, clamp, rng } from '../modeler/math.js';
import { assetInfo } from '../assets/index.js';
import { ScatterBatches } from './scatterBatches.js';
import { makeBrush } from './Terrain.js';

const UP = new Vector3(0, 1, 0);

export class Scatter {
  constructor(map) {
    this.map = map;
    /** Every placed instance: { name, variant, x, y, z, rotation, scale, quaternion, tint, radius, settle } */
    this.instances = [];
    this._grid = new Map(); // occupancy for collision checks
    this._calls = 0;
    this.clearings = []; // { x, z, r }: discs no scatter() call may use (houses, beds, decks)
  }

  _cellKey(x, z) {
    return `${Math.floor(x / 8)},${Math.floor(z / 8)}`;
  }

  /** Is the disc (x, z, radius) free of previously placed colliding instances? */
  isFree(x, z, radius) {
    const reach = Math.ceil((radius + 6) / 8);
    const cx = Math.floor(x / 8), cz = Math.floor(z / 8);
    for (let dz = -reach; dz <= reach; dz++) {
      for (let dx = -reach; dx <= reach; dx++) {
        const list = this._grid.get(`${cx + dx},${cz + dz}`);
        if (!list) continue;
        for (const o of list) {
          const min = radius + o.radius;
          if ((o.x - x) ** 2 + (o.z - z) ** 2 < min * min) return false;
        }
      }
    }
    return true;
  }

  _cleared(x, z) {
    for (const c of this.clearings) if ((c.x - x) * (c.x - x) + (c.z - z) * (c.z - z) < c.r * c.r) return true;
    return false;
  }

  _occupy(inst) {
    const key = this._cellKey(inst.x, inst.z);
    const list = this._grid.get(key);
    if (list) list.push(inst); else this._grid.set(key, [inst]);
  }

  /**
   * Place one asset. Returns the instance record.
   *   place('tree.oak', { x, z, rotation, scale, seed, sink, align, params, collide })
   */
  place(name, { x = 0, z = 0, y = null, rotation = 0, scale = 1, seed = 1, sink = 0, align = 0, params = null, collide = true, tint = null } = {}) {
    const info = assetInfo(name);
    const terrain = this.map.terrain;
    const ground = y ?? terrain.heightAt(x, z);
    const q = new Quaternion().setFromAxisAngle(UP, rotation);
    if (align > 0) {
      const n = terrain.normalAt(x, z);
      const tilt = new Quaternion().setFromUnitVectors(UP, n);
      q.premultiply(new Quaternion().slerp(tilt, align));
    }
    const inst = {
      name, variant: seed, params, x, y: ground - sink * scale, z, rotation, scale, quaternion: q,
      radius: info.radius * scale, tint,
      settle: !!info.settle, // drawn by the settlement layer (settleLayer.js) instead of a batch
    };
    this.instances.push(inst);
    if (collide) this._occupy(inst);
    return inst;
  }

  /**
   * Scatter assets by rules. See docs/world.md for every option.
   * Returns the number of instances placed.
   */
  scatter(names, opts = {}) {
    const map = this.map;
    const terrain = map.terrain;
    const list = (Array.isArray(names) ? names : [names]).map((n) => (typeof n === 'string' ? { name: n, weight: 1 } : n));
    const totalWeight = list.reduce((s, n) => s + (n.weight ?? 1), 0);
    const {
      area = null, count = null, density = null, spacing = null, seed = ++this._calls,
      scale = [0.85, 1.2], variants = 4, params = null,
      slope = [0, 32], height = null, avoidWater = true, nearWater = null, underwater = false,
      layer = null, grass = null, cluster = null, mask = null, depth = null, float = false,
      align = 0, sink = 0, collide = null, tint = 0.08, edgeMargin = 2,
    } = opts;
    const brush = makeBrush(area, terrain.size);
    const r = rng(`scatter:${terrain.seed}:${seed}:${list[0].name}`);
    const half = terrain.size / 2 - edgeMargin;
    const minX = Math.max(brush.minX, -half), maxX = Math.min(brush.maxX, half);
    const minZ = Math.max(brush.minZ, -half), maxZ = Math.min(brush.maxZ, half);
    const boxArea = Math.max(0, maxX - minX) * Math.max(0, maxZ - minZ);
    if (boxArea <= 0) return 0;
    const want = count ?? Math.round((density ?? 0.01) * boxArea);
    const attempts = count ? Math.min(Math.max(count * 200, 20000), 400000) : want;
    const clusterNoise = cluster ? new Noise(`cluster:${seed}:${cluster.seed ?? 0}`) : null;
    const local = new Map(); // spacing grid for this call
    const cellSize = Math.max(spacing || 1, 1);
    let placed = 0;

    for (let a = 0; a < attempts && placed < want; a++) {
      const x = minX + r() * (maxX - minX), z = minZ + r() * (maxZ - minZ);
      const pick = r() * totalWeight, keep = r(), rot = r() * Math.PI * 2, sc = r.of(scale), vSeed = 1 + Math.floor(r() * variants), tr = r();
      let w = brush.weight(x, z);
      if (w <= 0) continue;
      if (mask) w *= mask(x, z);
      if (clusterNoise) {
        const n = clusterNoise.fbm(x / (cluster.scale ?? 40), z / (cluster.scale ?? 40), 0, { octaves: 2 }) * 0.5 + 0.5;
        const th = cluster.threshold ?? 0.5;
        w *= clamp((n - th) / (cluster.softness ?? 0.12) + 0.5);
      }
      // With an explicit count the area weight only gates; with density it thins.
      if (count ? w < 0.05 || (w < 1 && keep > w) : keep > w) continue;

      if (this._cleared(x, z)) continue;
      const h = terrain.heightAt(x, z);
      if (height && (h < height[0] || h > height[1])) continue;
      const s = terrain.slopeAt(x, z);
      if (s < slope[0] || s > slope[1]) continue;
      const waterLevel = map.waterLevelAt(x, z);
      const wet = waterLevel > h;
      if (underwater ? !wet : avoidWater && wet) continue;
      if (depth && wet && (waterLevel - h < depth[0] || waterLevel - h > depth[1])) continue;
      if (nearWater) {
        const d = map.waterDistanceAt(x, z);
        if (d < nearWater[0] || d > nearWater[1]) continue;
      }
      if (layer) {
        let ok = true;
        for (const [name, range] of Object.entries(layer)) {
          const v = terrain.layerAt(name, x, z);
          if (v < range[0] || v > range[1]) { ok = false; break; }
        }
        if (!ok) continue;
      }
      if (grass !== null) {
        const g = terrain.grassAt(x, z);
        if (grass ? g < 0.5 : g > 0.5) continue;
      }

      let p = pick, chosen = list[0];
      for (const item of list) { p -= item.weight ?? 1; if (p <= 0) { chosen = item; break; } }
      const info = assetInfo(chosen.name);
      const radius = info.radius * sc;
      const doCollide = collide ?? (info.category === 'tree' || info.category === 'rock' || info.category === 'bush');
      if (doCollide && !this.isFree(x, z, radius)) continue;
      if (spacing) {
        const cx = Math.floor(x / cellSize), cz = Math.floor(z / cellSize);
        let clash = false;
        for (let dz = -1; dz <= 1 && !clash; dz++) {
          for (let dx = -1; dx <= 1 && !clash; dx++) {
            const cellList = local.get(`${cx + dx},${cz + dz}`);
            if (cellList) for (const o of cellList) if ((o[0] - x) ** 2 + (o[1] - z) ** 2 < spacing * spacing) { clash = true; break; }
          }
        }
        if (clash) continue;
        const key = `${cx},${cz}`;
        const cellList = local.get(key);
        if (cellList) cellList.push([x, z]); else local.set(key, [[x, z]]);
      }
      const y = wet && float ? waterLevel : null;
      this.place(chosen.name, {
        x, z, y, rotation: rot, scale: sc, seed: vSeed, sink, align, params: chosen.params ?? params,
        collide: doCollide, tint: tint ? 1 + (tr - 0.5) * 2 * tint : null,
      });
      placed++;
    }
    return placed;
  }

  /** Build the instanced batches (scatterBatches.js). Returns a Group; call updateVisibility(camera) each frame. */
  build() {
    this.batches = new ScatterBatches(this.instances.filter((i) => !i.settle), { lod: this.lod !== false });
    this.object = this.batches.object;
    return this.object;
  }

  /** Let a sun shadow (shadows.js) pull its casters from the batches. */
  attachShadow(shadow) {
    shadow.casters.push((cascade, frustum, camera, texel) => this.batches.cullCasters(cascade, frustum, camera, texel));
  }

  updateVisibility(camera) {
    this.batches?.cull(camera);
  }

  /** Geometry knob 0.6..1: shorter level and draw distances (dynamic quality on phones). */
  setDetailScale(scale) {
    this.batches?.setDetailScale(scale);
  }

  /** Materials of the small plants, for the post pipeline's outline mask. */
  smallMaterials() {
    return this.batches ? this.batches.smallMaterials() : [];
  }

  counts() {
    const out = {};
    for (const i of this.instances) out[i.name] = (out[i.name] || 0) + 1;
    return out;
  }
}
