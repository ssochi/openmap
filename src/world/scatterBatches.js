// Map-wide instancing of scattered assets with CPU culling.
//
// One batch per (asset, geometry variant, detail level) holds the visible transforms of the whole map in a
// single dynamic instance buffer shared by the parts of the model, so a view costs one draw per distinct
// model part instead of one per part and 64 m chunk. Instances live in a static array sorted by cell
// (CELL metres); culling walks the cells near to far, picks a detail level per cell (per instance where a
// level boundary or the frustum edge crosses the cell) and copies the transforms. Buffers are uploaded only
// when their set of instances changed.
//
// Shadow casters are separate batches, one list per cascade (shadows.js calls cullCasters while it fits
// the cascades). They live on the SHADOW_LAYERS, so the camera never draws them, a cascade only draws its own list,
// and casters outside the view still cast into it. Farther cascades use lighter levels and skip small things.
import { DynamicDrawUsage, Frustum, Group, InstancedBufferAttribute, InstancedMesh, Matrix4, Vector3 } from 'three';
import { assetInfo, assetParts } from '../assets/index.js';
import { fadedMaterial } from '../render/materials.js';
import { RENDER_ORDER } from '../render/order.js';
import { isMobileTier } from '../render/tier.js';

const CELL = 32;
const CELL_R = CELL * Math.SQRT1_2;
/** Culling slack: the frustum is padded so a small camera move needs no new pass. */
const PAD = 2.5, PAD_ANGLE = 0.035, MOVE = 0.75, TURN = 0.014;

/** Draw distance and level distances of an asset; `size` = its largest dimension at scale 1. */
export function detailRules(info, size, mobile) {
  const cat = info.category;
  let far, lods = [];
  if (info.drawDistance) far = info.drawDistance;
  else if (cat === 'tree') far = 2000;
  else if (cat === 'rock') far = info.radius > 0.8 ? 1500 : 220;
  else if (cat === 'bush') far = 420;
  else far = 170;
  let lod = info.lodDistance;
  if (lod === undefined) lod = cat === 'tree' ? 150 : cat === 'rock' && info.radius > 0.8 ? 130 : cat === 'bush' ? 70 : 0;
  if (info.lod === false) lod = 0;
  if (mobile) {
    // On a phone a pixel is worth more metres: things leave when they are a few pixels tall.
    if (far < 1000) far = Math.min(far, Math.max(40, Math.min(220, size * 110)));
    lod *= cat === 'tree' ? 0.4 : 0.32;
  }
  if (lod > 0 && lod < far) {
    lods.push(lod);
    if (lod * 2.8 < far) lods.push(lod * 2.8);
    if (cat === 'tree' && lod * 6.5 < far) lods.push(lod * 6.5);
  }
  return { far, lods };
}

/** Geometry variants kept per detail level: far away nobody can tell the seeds of one asset apart. */
const variantLimit = (level, mobile) => (level >= 2 ? 1 : mobile ? (level === 1 ? 1 : 2) : Infinity);

/** Smallest caster (m) and geometry level per cascade. */
const CASTER_RULES = {
  full: [{ size: 0, level: 0 }, { size: 0.6, level: 1 }, { size: 1.4, level: 2 }],
  mobile: [{ size: 0.7, level: 1 }, { size: 2.2, level: 2 }],
};

class Batch {
  constructor(parts, total, { layer = null, tint = true, fadeFar = 0 }) {
    this.total = total;
    this.n = 0;
    this.hash = 0;
    this.uploaded = -1;
    this.uploadedN = -1;
    this.fadeFar = fadeFar;
    this.capacity = 0;
    this.meshes = parts.map((part) => {
      // Small things dissolve (screen-door) before their draw distance instead of popping.
      const material = layer === null && fadeFar ? fadedMaterial(part.material, fadeFar) : part.material;
      const im = new InstancedMesh(part.geometry, material, 0);
      im.frustumCulled = false; // culled here
      im.visible = false;
      im.castShadow = layer !== null;
      im.receiveShadow = layer === null;
      im.renderOrder = RENDER_ORDER.scatter;
      if (layer !== null) im.layers.set(layer);
      if (part.material.userData.depthMaterial) im.customDepthMaterial = part.material.userData.depthMaterial;
      return im;
    });
    this.tinted = tint && layer === null;
    this.reserve(Math.min(total, 16));
  }

  reserve(n) {
    if (n <= this.capacity) return;
    const cap = Math.min(this.total, Math.max(n, this.capacity * 2));
    const grow = (old, size) => {
      const a = new InstancedBufferAttribute(new Float32Array(cap * size), size);
      a.setUsage(DynamicDrawUsage);
      if (old) a.array.set(old.array);
      return a;
    };
    for (const im of this.meshes) if (this.capacity) im.dispose(); // frees the old GPU buffers
    this.matrix = grow(this.matrix, 16);
    if (this.tinted) this.color = grow(this.color, 3);
    for (const im of this.meshes) {
      im.instanceMatrix = this.matrix;
      if (this.tinted) im.instanceColor = this.color;
    }
    this.capacity = cap;
    this.uploaded = -1;
    this.uploadedN = -1;
  }

  begin() {
    this.n = 0;
    this.hash = 0;
  }

  push(src, tint, i) {
    const n = this.n;
    if (n >= this.capacity) this.reserve(n + 1);
    const a = this.matrix.array;
    for (let k = n * 16, s = i * 16, e = s + 16; s < e; k++, s++) a[k] = src[s];
    if (this.tinted) {
      const c = this.color.array, t = tint[i];
      c[n * 3] = t; c[n * 3 + 1] = t; c[n * 3 + 2] = t;
    }
    this.hash = Math.imul(this.hash ^ (i + 1), 16777619) + 1 | 0;
    this.n = n + 1;
  }

  end() {
    const { n } = this;
    for (const im of this.meshes) { im.count = n; im.visible = n > 0; }
    if (n === 0 || (this.uploaded === this.hash && this.uploadedN === n)) return false;
    this.uploaded = this.hash;
    this.uploadedN = n;
    this.matrix.clearUpdateRanges();
    this.matrix.addUpdateRange(0, n * 16);
    this.matrix.needsUpdate = true;
    if (this.tinted) {
      this.color.clearUpdateRanges();
      this.color.addUpdateRange(0, n * 3);
      this.color.needsUpdate = true;
    }
    return true;
  }
}

const _frustum = new Frustum(), _m = new Matrix4(), _p = new Vector3(), _s = new Vector3();

export class ScatterBatches {
  /** instances: Scatter's records. lod: false = full detail everywhere. */
  constructor(instances, { lod = true, mobile = isMobileTier() } = {}) {
    this.mobile = mobile;
    this.detail = 1;
    this.object = new Group();
    this.object.name = 'scatter';
    this.batches = [];
    this.casters = [[], [], []]; // batches per cascade
    this.stats = { culls: 0, uploads: 0, visible: 0 };
    this._pose = null;
    const byKey = new Map();
    const batch = (cascade, g, level, opts) => {
      const key = `${cascade}|${g.name}|${g.params}|${g.seed(level)}|${level}`;
      let b = byKey.get(key);
      if (!b) {
        const parts = cascade < 0 ? assetParts(g.name, g.opts(level), level) : casterParts(g.name, g.opts(level), level, cascade);
        byKey.set(key, (b = new Batch(parts, g.total(level), opts)));
        for (const im of b.meshes) { im.name = `${g.name}:${level}`; this.object.add(im); }
        (cascade < 0 ? this.batches : this.casters[cascade]).push(b);
      }
      return b;
    };

    // ---- groups: one per (asset, params, seed)
    const kinds = new Map(); // (asset, params) -> { seeds, counts }
    const groups = new Map();
    const keys = instances.map((inst) => {
      const params = JSON.stringify(inst.params ?? null);
      const kindKey = `${inst.name}|${params}`;
      let kind = kinds.get(kindKey);
      if (!kind) kinds.set(kindKey, (kind = { seeds: [], count: new Map() }));
      if (!kind.count.has(inst.variant)) kind.seeds.push(inst.variant);
      kind.count.set(inst.variant, (kind.count.get(inst.variant) || 0) + 1);
      const key = `${kindKey}|${inst.variant}`;
      if (!groups.has(key)) groups.set(key, { index: 0, name: inst.name, params, raw: inst.params, variant: inst.variant, kind });
      return key;
    });
    for (const kind of kinds.values()) kind.seeds.sort((a, b) => a - b);
    this.groups = [...groups.values()];
    const rules = CASTER_RULES[mobile ? 'mobile' : 'full'];
    this.groups.forEach((g, index) => {
      g.index = index;
      const { seeds, count } = g.kind;
      g.seed = (level) => seeds[seeds.indexOf(g.variant) % Math.min(seeds.length, variantLimit(level, mobile))];
      g.opts = (level) => ({ seed: g.seed(level), ...(g.raw || {}) });
      g.total = (level) => seeds.reduce((s, v, i) => s + (seeds[i % Math.min(seeds.length, variantLimit(level, mobile))] === g.seed(level) ? count.get(v) : 0), 0);
      const parts = assetParts(g.name, g.opts(0));
      g.bound = 0; g.size = 0;
      for (const { geometry } of parts) {
        if (!geometry.boundingBox) geometry.computeBoundingBox();
        const { min, max } = geometry.boundingBox;
        g.size = Math.max(g.size, max.x - min.x, max.y - min.y, max.z - min.z);
        g.bound = Math.max(g.bound, Math.hypot(Math.max(-min.x, max.x), Math.max(-min.y, max.y), Math.max(-min.z, max.z)));
      }
      const info = assetInfo(g.name);
      const r = detailRules(info, g.size, mobile);
      if (!lod) r.lods = [];
      g.far = r.far;
      g.levels = r.lods; // distance where level i + 1 starts
      const fadeFar = r.far < 1000 ? r.far : 0;
      g.batches = Array.from({ length: r.lods.length + 1 }, (_, level) => batch(-1, g, level, { fadeFar }));
      g.casters = [null, null, null];
      rules.forEach((rule, cascade) => {
        if (g.size < rule.size || parts.every((p) => p.desc.castShadow === false)) return;
        g.casters[cascade] = batch(cascade, g, Math.min(rule.level, info.lod === false ? 0 : r.lods.length), { layer: cascade + 1 });
      });
    });

    // ---- instances sorted by cell, then group
    const n = instances.length;
    const order = instances.map((inst, i) => ({ i, cx: Math.floor(inst.x / CELL), cz: Math.floor(inst.z / CELL), g: groups.get(keys[i]).index }));
    order.sort((a, b) => a.cz - b.cz || a.cx - b.cx || a.g - b.g || a.i - b.i);
    this.src = new Float32Array(n * 16);
    this.tint = new Float32Array(n);
    this.pos = new Float32Array(n * 4); // centre x, y, z and bounding radius
    this.cells = [];
    let cell = null, entry = null;
    order.forEach((o, k) => {
      const inst = instances[o.i], g = this.groups[o.g];
      _m.compose(_p.set(inst.x, inst.y, inst.z), inst.quaternion, _s.setScalar(inst.scale)).toArray(this.src, k * 16);
      this.tint[k] = inst.tint ?? 1;
      const r = g.bound * inst.scale;
      this.pos.set([inst.x, inst.y, inst.z, r], k * 4);
      if (!cell || cell.cx !== o.cx || cell.cz !== o.cz) {
        this.cells.push((cell = { cx: o.cx, cz: o.cz, x: (o.cx + 0.5) * CELL, z: (o.cz + 0.5) * CELL, y0: Infinity, y1: -Infinity, r: 0, far: 0, entries: [] }));
        entry = null;
      }
      cell.y0 = Math.min(cell.y0, inst.y);
      cell.y1 = Math.max(cell.y1, inst.y);
      cell.r = Math.max(cell.r, r);
      cell.far = Math.max(cell.far, g.far);
      if (!entry || entry.g !== g) cell.entries.push((entry = { g, start: k, end: k }));
      entry.end = k + 1;
    });
    for (const c of this.cells) {
      c.y = (c.y0 + c.y1) / 2;
      c.half = Math.hypot(CELL_R, (c.y1 - c.y0) / 2); // sphere around the instance origins
    }
    this._order = new Float64Array(this.cells.length);
  }

  /** Geometry knob 0.6..1: scales level and draw distances (dynamic quality on phones). */
  setDetailScale(s) {
    const d = Math.min(1, Math.max(0.3, s));
    if (d === this.detail) return;
    this.detail = d;
    for (const b of this.batches) {
      if (!b.fadeFar) continue;
      const far = b.fadeFar * d;
      for (const im of b.meshes) im.material.userData.lit?.uOmFade.value.set(far, Math.max(8, far * 0.15));
    }
    this._pose = null;
  }

  /** Has the camera moved more than the culling slack covers? */
  _moved(camera) {
    const e = camera.matrixWorld.elements, p = camera.projectionMatrix.elements, q = this._pose;
    if (q && q[16] === p[0] && q[17] === p[5]) {
      let same = Math.abs(e[12] - q[12]) < MOVE && Math.abs(e[13] - q[13]) < MOVE && Math.abs(e[14] - q[14]) < MOVE;
      for (let i = 0; same && i < 11; i++) if (Math.abs(e[i] - q[i]) > TURN) same = false;
      if (same) return false;
    }
    const pose = q || (this._pose = new Float64Array(18));
    pose.set(e);
    pose[16] = p[0];
    pose[17] = p[5];
    return true;
  }

  /** Choose what the camera sees. Cheap when it hardly moved. */
  cull(camera) {
    camera.updateMatrixWorld();
    if (!this._moved(camera)) return false;
    _p.setFromMatrixPosition(camera.matrixWorld);
    _m.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
    _frustum.setFromProjectionMatrix(_m, camera.coordinateSystem, camera.reversedDepth);
    const planes = _frustum.planes, cx = _p.x, cy = _p.y, cz = _p.z;
    const { cells, pos, src, tint, detail, _order: order } = this;
    for (const b of this.batches) b.begin();
    let visible = 0;
    for (let i = 0; i < cells.length; i++) {
      const c = cells[i];
      const d = Math.hypot(c.x - cx, c.y - cy, c.z - cz);
      if (d - c.half > c.far * (c.far < 1000 ? detail : 1)) continue;
      if (sphereSide(planes, c.x, c.y, c.z, c.half + c.r + PAD + d * PAD_ANGLE) < 0) continue;
      order[visible++] = Math.floor(d * 8) * 65536 + i;
    }
    order.subarray(0, visible).sort(); // near to far: early depth rejection
    for (let v = 0; v < visible; v++) {
      const c = cells[order[v] % 65536];
      const d = Math.hypot(c.x - cx, c.y - cy, c.z - cz);
      const d0 = d - c.half, d1 = d + c.half;
      const inside = d > 260 || sphereSide(planes, c.x, c.y, c.z, c.half + c.r) > 0;
      for (const { g, start, end } of c.entries) {
        const far = g.far < 1000 ? g.far * detail : g.far;
        if (d0 > far) continue;
        const L = g.levels, count = L.length;
        let a = 0, b = 0;
        while (a < count && d0 >= L[a] * detail) a++;
        while (b < count && d1 >= L[b] * detail) b++;
        if (inside && a === b && d1 <= far) {
          const batch = g.batches[a];
          for (let i = start; i < end; i++) batch.push(src, tint, i);
          continue;
        }
        for (let i = start; i < end; i++) {
          const k = i * 4, x = pos[k], y = pos[k + 1], z = pos[k + 2];
          const di = Math.hypot(x - cx, y - cy, z - cz);
          if (di > far + MOVE * 2) continue;
          if (!inside && sphereSide(planes, x, y, z, pos[k + 3] + PAD + di * PAD_ANGLE) < 0) continue;
          let l = a;
          while (l < b && di >= L[l] * detail) l++;
          g.batches[l].push(src, tint, i);
        }
      }
    }
    let uploads = 0;
    for (const b of this.batches) if (b.end()) uploads++;
    this.stats.culls++;
    this.stats.uploads = uploads;
    this.stats.visible = visible;
    return true;
  }

  /** Fill the caster list of a cascade from its light camera's frustum (called by the sun shadow). */
  cullCasters(cascade, frustum, viewCamera) {
    const list = this.casters[cascade];
    if (!list) return;
    for (const b of list) b.begin();
    const planes = frustum.planes, { pos, src, tint } = this;
    const e = viewCamera.matrixWorld.elements, vx = e[12], vy = e[13], vz = e[14];
    for (const c of this.cells) {
      const side = sphereSide(planes, c.x, c.y, c.z, c.half + c.r);
      if (side < 0) continue;
      const inside = side > 0 && sphereSide(planes, c.x, c.y, c.z, c.half) > 0;
      for (const { g, start, end } of c.entries) {
        const batch = g.casters[cascade];
        if (!batch) continue;
        const far = (g.far < 1000 ? g.far * this.detail : g.far) + 8; // nothing invisible casts
        for (let i = start; i < end; i++) {
          const k = i * 4;
          if (!inside && sphereSide(planes, pos[k], pos[k + 1], pos[k + 2], pos[k + 3]) < 0) continue;
          if (g.far < 1000 && Math.hypot(pos[k] - vx, pos[k + 1] - vy, pos[k + 2] - vz) > far) continue;
          batch.push(src, tint, i);
        }
      }
    }
    for (const b of list) b.end();
  }

  /** Materials of the small plants (noisy depth: the post pipeline draws no outlines on them). */
  smallMaterials() {
    const big = new Set(), small = new Set();
    for (const g of this.groups) for (const b of g.batches) for (const im of b.meshes) (g.far > 170 && g.size > 1 ? big : small).add(im.material);
    return [...small].filter((m) => !big.has(m));
  }

  dispose() {
    for (const list of [this.batches, ...this.casters]) for (const b of list) for (const im of b.meshes) im.dispose();
  }
}

/** Parts that cast at a level. Light levels drop the leaf cards when something solid stands in for them. */
function casterParts(name, opts, level, cascade) {
  const parts = assetParts(name, opts, level).filter((p) => p.desc.casts ?? p.desc.castShadow !== false);
  if (level === 0 || cascade === 0) return parts;
  const solid = parts.filter((p) => !p.desc.alpha);
  return solid.length && level >= 2 ? solid : parts;
}

/** -1 outside, 0 crossing, 1 inside the six planes. */
function sphereSide(planes, x, y, z, r) {
  let side = 1;
  for (let i = 0; i < 6; i++) {
    const { normal: n, constant } = planes[i];
    const d = n.x * x + n.y * y + n.z * z + constant;
    if (d < -r) return -1;
    if (d < r) side = 0;
  }
  return side;
}
