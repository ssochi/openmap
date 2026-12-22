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
// and casters outside the view still cast into it. They draw depth-only copies of the models (render/casters.js).
// Farther cascades use lighter levels and skip small things, and so do things farther from the eye.
import { Box3, DynamicDrawUsage, Frustum, Group, InstancedBufferAttribute, InstancedMesh, Matrix4, Vector3 } from 'three';
import { assetInfo, assetParts } from '../assets/index.js';
import { casterParts } from '../render/casters.js';
import { fadedMaterial } from '../render/materials.js';
import { RENDER_ORDER } from '../render/order.js';
import { isMobileTier } from '../render/tier.js';

const CELL = 32;
const CELL_R = CELL * Math.SQRT1_2;
/** Culling slack: the frustum is padded so a small camera move needs no new pass. */
const PAD = 2.5, PAD_ANGLE = 0.035, MOVE = 0.75, TURN = 0.014;

/**
 * Desktop: each step of `levels` starts where a model is `at` times its size away (24 times: 48 pixels tall in a
 * 1080p view of 50 degrees), within `min` .. `max` metres. Level 0.5 (trees) thins the leaf cards, 1 keeps some
 * cards or boughs, 2 is the outline, 2.5 (trees) a rough outline with a trunk, 3 a few faces. Assets with a lodDistance of their own keep theirs.
 */
const LEVELS_AT = {
  tree: { levels: [0.5, 1, 2, 2.5, 3], at: [7, 16, 28, 40, 85], min: [35, 60, 110, 170, 320], max: [80, 170, 330, 470, 975] },
  rock: { levels: [1, 2], at: [28, 75], min: [40, 110], max: [130, 340] },
  bush: { levels: [1, 2], at: [24, 64], min: [30, 80], max: [55, 150] },
};

/** Draw distance, level distances and the levels that start there of an asset; `size` = its largest dimension at scale 1. */
export function detailRules(info, size, mobile) {
  const cat = info.category;
  let far, lods = [], levels = [];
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
  const by = !mobile && lod > 0 && info.lodDistance === undefined && LEVELS_AT[cat];
  if (by) {
    by.at.forEach((k, i) => {
      const d = Math.min(by.max[i], Math.max(by.min[i], size * k));
      if (d < far) { lods.push(d); levels.push(by.levels[i]); }
    });
  } else if (lod > 0 && lod < far) {
    lods.push(lod);
    if (lod * 2.8 < far) lods.push(lod * 2.8);
    if (cat === 'tree' && lod * 6.5 < far) lods.push(lod * 6.5);
    levels = lods.map((_, i) => i + 1);
  }
  return { far, lods, levels };
}

/** Geometry variants kept per detail level: far away nobody can tell the seeds of one asset apart (small plants: already at level 1). */
const variantLimit = (level, mobile, size) => (level >= 2 ? 1 : mobile ? (level === 1 ? 1 : 2) : level === 1 && size < SMALL ? 1 : Infinity);
const SMALL = 1.2; // m

/**
 * Casters per cascade: smallest size (m, and in shadow texels) and the geometry level. Only trees take the lighter
 * `steps`, the rest would trade few triangles for draws. A step: [level, from this distance to the eye on (m), or
 * from this texel size on (m; a box stretched for a high camera), view level it goes with (default: the same)].
 * `follow`: near the eye a caster is the seed the eye sees, and it takes a step where the visible object changes to
 * the view level of that step, so a shadow only changes with its object (things other than trees have one step, `light`).
 * In every cascade, things without view levels cast with their own seed at all distances.
 */
const CASTER_RULES = {
  full: [
    { size: 0, texels: 1.5, level: 0, follow: true, light: 1, steps: [[1, Infinity, 0.09], [2, Infinity, 0.22], [3, Infinity, 0.5]] },
    { size: 0.6, texels: 3, level: 1, follow: true, light: 2, steps: [[2, Infinity, 0.3, 1], [3, Infinity, 0.6, 2.5]] },
    { size: 2.2, texels: 3, level: 2, steps: [[3, 230, 1.2]] },
  ],
  mobile: [
    { size: 0.7, level: 1, follow: true, light: 1, steps: [[2, Infinity, 0.12, 1], [3, Infinity, 0.24, 2]] },
    { size: 2.2, texels: 3, level: 2, steps: [[3, 65]] },
  ],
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
      if (layer !== null) {
        im.layers.set(layer);
        im.customDepthMaterial = material;
      }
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

/** Largest distance of the vertices from (0, y, 0). */
function reachFrom(y, geometry) {
  const p = geometry.attributes.position;
  let d = 0;
  for (let i = 0; i < p.count; i++) d = Math.max(d, p.getX(i) ** 2 + (p.getY(i) - y) ** 2 + p.getZ(i) ** 2);
  return Math.sqrt(d);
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
    const batch = (cascade, g, level, opts, seeds = level) => {
      const key = `${cascade}|${g.name}|${g.params}|${g.seed(seeds)}|${level}`;
      let b = byKey.get(key);
      if (!b) {
        const parts = assetParts(g.name, g.opts(seeds), level);
        // Casters of one level may stand for several view levels: sized for the whole kind.
        byKey.set(key, (b = new Batch(cascade < 0 ? parts : casterParts(parts, casts), cascade < 0 ? g.total(seeds) : g.total(Infinity), opts)));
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
      if (!kind) kinds.set(kindKey, (kind = { seeds: [], count: new Map(), size: 0 }));
      if (!kind.count.has(inst.variant)) kind.seeds.push(inst.variant);
      kind.count.set(inst.variant, (kind.count.get(inst.variant) || 0) + 1);
      const key = `${kindKey}|${inst.variant}`;
      if (!groups.has(key)) groups.set(key, { index: 0, name: inst.name, params, raw: inst.params, variant: inst.variant, kind });
      return key;
    });
    for (const kind of kinds.values()) kind.seeds.sort((a, b) => a - b);
    this.groups = [...groups.values()];
    const rules = this.rules = CASTER_RULES[mobile ? 'mobile' : 'full'];
    this.groups.forEach((g, index) => {
      g.index = index;
      const { kind } = g, { seeds, count } = kind;
      g.seed = (level) => seeds[seeds.indexOf(g.variant) % Math.min(seeds.length, variantLimit(level, mobile, kind.size))];
      g.opts = (level) => ({ seed: g.seed(level), ...(g.raw || {}) });
      g.total = (level) => seeds.reduce((s, v, i) => s + (seeds[i % Math.min(seeds.length, variantLimit(level, mobile, kind.size))] === g.seed(level) ? count.get(v) : 0), 0);
      g.bound = 0;
      const parts = assetParts(g.name, g.opts(0));
      g.casts = parts.some(casts);
      for (const { geometry } of parts) {
        if (!geometry.boundingBox) geometry.computeBoundingBox();
        const { min, max } = geometry.boundingBox;
        kind.size = Math.max(kind.size, max.x - min.x, max.y - min.y, max.z - min.z);
        g.bound = Math.max(g.bound, Math.hypot(Math.max(-min.x, max.x), Math.max(-min.y, max.y), Math.max(-min.z, max.z)));
      }
    });
    for (const g of this.groups) {
      // One size per kind, not per seed: its seeds share batches, so they must share draw distance, fade and levels.
      const info = assetInfo(g.name);
      g.size = g.kind.size;
      const r = detailRules(info, g.size, mobile);
      if (!lod) r.lods = r.levels = [];
      g.far = r.far;
      g.levels = r.lods; // distance where batch i + 1 takes over
      const fadeFar = r.far < 1000 ? r.far : 0;
      g.batches = [0, ...r.levels].map((level) => batch(-1, g, level, { fadeFar }));
      // Lightest level a caster may use; on phones props that have no view levels still cast with light ones.
      const top = info.lod === false || !lod ? 0 : Math.max(mobile ? 2 : 0, ...r.levels);
      g.casters = rules.map((rule, cascade) => {
        if (g.size < rule.size || !g.casts) return null;
        const list = []; // distance bands: { from, coarse, view: `from` is a view level's distance, batch }
        const own = !r.lods.length, follow = rule.follow && !own;
        const add = (level, seeds, from, coarse, view) => {
          const b = batch(cascade, g, Math.min(level, top), { layer: cascade + 1 }, seeds);
          if (b !== list[list.length - 1]?.batch) list.push({ from, coarse, view, batch: b });
        };
        add(rule.level, own ? 0 : mobile && follow ? 0 : rule.level, 0, Infinity, false);
        const steps = (info.category === 'tree' && rule.steps) || (follow ? [[rule.light]] : []);
        steps.forEach(([level, from, coarse = Infinity, view = level]) => {
          if (follow) add(level, view, r.lods[r.levels.indexOf(view)] ?? Infinity, coarse, true);
          else add(level, own ? 0 : level, from, coarse, false);
        });
        return list;
      });
      // Sphere of the shadow casters around the middle of the model: much tighter than one around its foot.
      const box = new Box3();
      for (const { geometry } of assetParts(g.name, g.opts(0))) box.union(geometry.boundingBox);
      g.middle = (box.min.y + box.max.y) / 2;
      g.reach = Math.max(0, ...g.casters.flatMap((list) => (list || []).flatMap((c) => c.batch.meshes.map((m) => reachFrom(g.middle, m.geometry)))));
    }

    // ---- instances sorted by cell, then group
    const n = instances.length;
    const order = instances.map((inst, i) => ({ i, cx: Math.floor(inst.x / CELL), cz: Math.floor(inst.z / CELL), g: groups.get(keys[i]).index }));
    order.sort((a, b) => a.cz - b.cz || a.cx - b.cx || a.g - b.g || a.i - b.i);
    this.src = new Float32Array(n * 16);
    this.tint = new Float32Array(n);
    this.pos = new Float32Array(n * 4); // centre x, y, z and bounding radius
    this.casts = new Float32Array(n * 4); // the same for its shadow casters
    this.cells = [];
    let cell = null, entry = null;
    order.forEach((o, k) => {
      const inst = instances[o.i], g = this.groups[o.g];
      _m.compose(_p.set(inst.x, inst.y, inst.z), inst.quaternion, _s.setScalar(inst.scale)).toArray(this.src, k * 16);
      this.tint[k] = inst.tint ?? 1;
      const r = g.bound * inst.scale;
      this.pos.set([inst.x, inst.y, inst.z, r], k * 4);
      const up = _p.set(0, g.middle * inst.scale, 0).applyQuaternion(inst.quaternion);
      this.casts.set([inst.x + up.x, inst.y + up.y, inst.z + up.z, g.reach * inst.scale], k * 4);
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

  /** Fill the caster list of a cascade with what touches the volume ({ planes }, from the sun shadow); `texel`: size of a shadow texel (m). */
  cullCasters(cascade, frustum, viewCamera, texel = 0) {
    const list = this.casters[cascade];
    if (!list) return;
    for (const b of list) b.begin();
    const planes = frustum.planes, { pos, casts: at, src, tint } = this;
    const small = (this.rules[cascade].texels || 0) * texel;
    // Distances are measured from where the view was last culled: a caster changes together with its object.
    const e = this._pose ?? viewCamera.matrixWorld.elements, vx = e[12], vy = e[13], vz = e[14];
    for (const c of this.cells) {
      const side = sphereSide(planes, c.x, c.y, c.z, c.half + c.r);
      if (side < 0) continue;
      const inside = side > 0 && sphereSide(planes, c.x, c.y, c.z, c.half) > 0;
      for (const { g, start, end } of c.entries) {
        const levels = g.casters[cascade];
        if (!levels || g.size < small) continue;
        const far = g.far < 1000 ? g.far * this.detail + 8 : Infinity; // nothing invisible casts
        let first = 0;
        while (first + 1 < levels.length && texel >= levels[first + 1].coarse) first++;
        const measure = levels.length > first + 1 || far < Infinity;
        for (let i = start; i < end; i++) {
          const k = i * 4;
          if (!inside && sphereSide(planes, at[k], at[k + 1], at[k + 2], at[k + 3]) < 0) continue;
          let l = first;
          if (measure) {
            const d = Math.hypot(pos[k] - vx, pos[k + 1] - vy, pos[k + 2] - vz);
            if (d > far) continue;
            while (l + 1 < levels.length && d >= levels[l + 1].from * (levels[l + 1].view ? this.detail : 1)) l++;
          }
          levels[l].batch.push(src, tint, i);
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
    for (const list of [this.batches, ...this.casters]) for (const b of list) for (const im of b.meshes) {
      im.dispose();
      if (im.castShadow) im.geometry.dispose(); // caster copies; the models' own geometries belong to the registry
    }
  }
}

/** Does a part cast at its level? Shadow-only batches choose their own levels, so level 0's flag counts. */
const casts = (part) => part.desc.casts ?? part.desc.castShadow !== false;

/** -1 outside, 0 crossing, 1 inside the planes. */
function sphereSide(planes, x, y, z, r) {
  let side = 1;
  for (let i = 0; i < planes.length; i++) {
    const { normal: n, constant } = planes[i];
    const d = n.x * x + n.y * y + n.z * z + constant;
    if (d < -r) return -1;
    if (d < r) side = 0;
  }
  return side;
}
