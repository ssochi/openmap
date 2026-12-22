// WorldMap - the high-level API an agent uses to assemble a map.
//
//   const map = new WorldMap({ size: 512, seed: 7 });
//   map.terrain.noise({ amplitude: 14, scale: 200 }).mountain({ x: -150, z: -120, radius: 130, height: 70 });
//   map.lake({ x: 40, z: 20, radius: 45, depth: 4 });
//   map.scatter('tree.oak', { density: 0.004, cluster: { scale: 60 } });
//   map.grass({ density: 16 });
//   const world = map.build(scene);   // -> three.js objects; world.update(camera, dt) every frame
import { Group, Vector3 } from 'three';
import { Environment } from '../render/environment.js';
import { RENDER_ORDER } from '../render/order.js';
import { isMobileTier } from '../render/tier.js';
import { smoothstep, lerp, Noise } from '../modeler/math.js';
import { Terrain } from './Terrain.js';
import { TerrainLod } from './TerrainChunks.js';
import {
  DEFAULT_PALETTE,
  createCanopyTexture, createGroundUniforms, createHeightTexture, createSplatTexture, createTerrainMaterial,
} from './terrainMaterial.js';
import { createWaterMaterial, createWaterMesh, floodFill, riverGeometry, seaGeometry, waterGeometry } from './Water.js';
import { spline } from '../modeler/curves.js';
import { GRASS_DEFAULTS, Grass } from './Grass.js';
import { Scatter } from './Scatter.js';
import { SiteFacts, createBloomTexture, createSwardTexture, crownRadius, growSward } from './ecology.js';
import { createBackdrop } from './Backdrop.js';
import { createLightShafts } from './LightShafts.js';
import { createAtmosphere } from './Atmosphere.js';
import { createSoundscape } from './Soundscape.js';
import * as features from './features.js';
import { dress } from './dress.js';
import { createWildlife } from './Wildlife.js';
import * as settle from './Settle.js';
import { lampLight, settleLayer } from './settleLayer.js';

// Nothing in the built world moves (wind and water animate in the shaders), so local matrices are composed
// once: three recomposes the matrix of every object with matrixAutoUpdate on every frame.
const freeze = (o) => {
  o.matrixAutoUpdate = false;
  o.updateMatrix();
};
const freezeAdded = (e) => e.child.traverse(freeze);

export class WorldMap {
  /**
   * @param {object} opts
   *   size        world size in metres (square), default 512
   *   resolution  heightfield samples per side, default size + 1 (1 m cells)
   *   seed        master seed
   */
  constructor({ size = 512, resolution = null, seed = 1 } = {}) {
    this.seed = seed;
    this.terrain = new Terrain({ size, resolution: resolution ?? Math.round(size) + 1, seed });
    this.scatterer = new Scatter(this);
    this.waters = []; // { kind: 'lake' | 'sea', level, mask, x, z, area }
    this.grassOptions = {};
    this.envOptions = {};
    this.palette = {};
    this.waterPalette = {};
    this.viewOptions = null;
    this.layerBuilders = [settleLayer]; // see layer(); the first one draws the villages
    this.smokes = []; // see smoke()
    this._waterDist = null;
  }

  get size() {
    return this.terrain.size;
  }

  // ------------------------------------------------------------------- water

  /**
   * Dig a lake and fill it with water.
   *   lake({ x, z, radius: 40, depth: 4, level, irregularity: 0.3, shore: 8, sand: true, seed })
   * level defaults to slightly below the surrounding ground; the shore band is
   * graded so the water cannot spill out. Returns the water body record.
   */
  lake({ x = 0, z = 0, radius = 40, depth = 4, level = null, irregularity = 0.3, shore = 8, sand = true, seed = 0 } = {}) {
    const t = this.terrain;
    const nz = new Noise(`lake:${this.seed}:${seed}:${x}:${z}`);
    if (level === null) {
      // Lowest ground around the rim keeps the lake believable on slopes.
      let min = Infinity, sum = 0;
      const n = 24;
      for (let i = 0; i < n; i++) {
        const a = (i / n) * Math.PI * 2;
        const h = t.heightAt(x + Math.cos(a) * radius, z + Math.sin(a) * radius);
        min = Math.min(min, h); sum += h;
      }
      level = lerp(min, sum / n, 0.35) - 0.4;
    }
    const outer = radius * (1 + irregularity) + shore;
    const sandy = new Map();
    t._each({ x, z, radius: outer, falloff: 0 }, (k, px, pz) => {
      const dx = px - x, dz = pz - z;
      const d = Math.hypot(dx, dz);
      const ang = Math.atan2(dz, dx);
      // Wobbly outline: low-frequency noise around the circle.
      const wob = 1 + irregularity * (nz.fbm(Math.cos(ang) * 1.3 + 5, Math.sin(ang) * 1.3 + 5, 0, { octaves: 3 }) * 1.6);
      const rr = d / (radius * wob);
      const h = t.heights[k];
      if (rr < 1) {
        const bowl = Math.pow(1 - rr * rr, 0.85);
        const bed = level - 0.25 - depth * bowl + nz.noise3(px * 0.12, pz * 0.12, 0) * 0.25 * depth * bowl;
        t.heights[k] = Math.min(h, bed);
        sandy.set(k, smoothstep(0.55, 0.9, rr));
      } else {
        const s = (d - radius * wob) / shore; // 0 at the edge of the bed .. 1 at the end of the shore band
        if (s < 1) {
          // Beach profile: continues the bed, crosses the waterline and rises to a low bank.
          const beach = level - 0.25 + 1.65 * Math.pow(s, 1.2);
          t.heights[k] = lerp(beach, Math.max(h, beach), smoothstep(0, 1, s));
          sandy.set(k, 1 - smoothstep(0.3, 0.62 + nz.noise3(px * 0.08, pz * 0.08, 7) * 0.25, s));
        }
      }
    });
    t.smooth({ iterations: 2, area: { x, z, radius: outer + 4, falloff: 0.15 } });
    const body = this.water({ x, z, level });
    if (body && sand) {
      for (const [k, w] of sandy) t.layers.sand[k] = Math.max(t.layers.sand[k], w * (typeof sand === 'number' ? sand : 1));
      t.version++;
    }
    return body;
  }

  /**
   * Fill existing low ground with water: flood-fills from (x, z) up to `level`.
   * Use after sculpting your own basin or river bed.
   */
  water({ x = 0, z = 0, level }) {
    const fill = floodFill(this.terrain, x, z, level);
    if (!fill) {
      console.warn(`water(): the ground at (${x}, ${z}) is above level ${level}; nothing to fill.`);
      return null;
    }
    const body = { kind: 'lake', x, z, level, mask: fill.mask, area: fill.area, touchesEdge: fill.touchesEdge };
    this.waters.push(body);
    this._waterDist = null;
    return body;
  }

  /**
   * Carve a river bed along a path and fill it with flowing water.
   *   river({ points: [[x, z], ...], width: 8, depth: 1.5, banks: 5 })
   * points run from the source to the mouth; route them downhill - the water
   * surface never rises, so uphill stretches become cuttings. The river stops
   * where it meets existing water (a lake or the sea), so end it inside one.
   */
  river({ points, width = 8, depth = 1.5, banks = 5, sand = 0.6, speed = 1 } = {}) {
    const t = this.terrain;
    const step = t.cell;
    const curve = spline(points.map(([px, pz]) => [px, 0, pz]), Math.max(8, points.length * 8));
    // Resample the smooth curve at roughly one-cell spacing.
    const line = [];
    for (let i = 0; i < curve.length - 1; i++) {
      const a = curve[i], b = curve[i + 1];
      const n = Math.max(1, Math.ceil(a.distanceTo(b) / step));
      for (let k = 0; k < n; k++) line.push([a.x + ((b.x - a.x) * k) / n, a.z + ((b.z - a.z) * k) / n]);
    }
    // A river may start inside a lake (an outflow); it ends a little after it reaches water again.
    const wetAt = (i) => !t.inBounds(line[i][0], line[i][1]) || this.waterLevelAt(line[i][0], line[i][1]) > -Infinity;
    let first = 0;
    while (first < line.length && wetAt(first)) first++;
    let end = line.length;
    for (let i = first; i < line.length; i++) if (wetAt(i)) { end = Math.min(line.length, i + 2); break; }
    const path = line.slice(Math.max(0, first - 2), end);
    if (path.length < 3) return null;
    // Water surface profile: follows the ground but never rises downstream.
    const surf = new Float32Array(path.length);
    for (let i = 0; i < path.length; i++) {
      const water = this.waterLevelAt(path[i][0], path[i][1]);
      const ground = water > -Infinity ? water - 0.06 : t.heightAt(path[i][0], path[i][1]) - 0.35;
      surf[i] = Math.min(i ? surf[i - 1] : Infinity, ground);
    }
    for (let pass = 0; pass < 8; pass++) for (let i = 1; i < path.length - 1; i++) surf[i] = (surf[i - 1] + surf[i] * 2 + surf[i + 1]) / 4;
    const half = width / 2;
    const mask = new Uint8Array(t.res * t.res);
    const levels = new Float32Array(t.res * t.res);
    const nz = new Noise(`river:${this.seed}:${points[0][0]}:${points[0][1]}`);
    t._each({ points: path, width: width + banks * 2, falloff: 0 }, (k, px, pz, w, b) => {
      if (this.waterLevelAt(px, pz) > -Infinity) return;
      const { d, t: along } = b.along(px, pz);
      const f = along * (path.length - 1);
      const i = Math.min(path.length - 2, Math.floor(f));
      const level = lerp(surf[i], surf[i + 1], f - i);
      const wob = 1 + nz.noise3(px * 0.05, pz * 0.05, 0) * 0.25; // uneven banks
      const hw = half * wob;
      const h = t.heights[k];
      if (d < hw) {
        const bed = level - 0.2 - depth * Math.pow(1 - (d / hw) ** 2, 0.7);
        t.heights[k] = Math.min(h, bed);
        if (sand) t.layers.sand[k] = Math.max(t.layers.sand[k], sand);
      } else {
        const s = (d - hw) / banks;
        if (s < 1) {
          const bank = level - 0.2 + 1.5 * Math.pow(s, 1.2);
          t.heights[k] = lerp(bank, Math.max(h, bank), smoothstep(0, 1, s));
          if (sand) t.layers.sand[k] = Math.max(t.layers.sand[k], sand * (1 - smoothstep(0.1, 0.45, s)));
        }
      }
      if (t.heights[k] < level) { mask[k] = 1; levels[k] = level; }
    });
    const samples = path.map(([px, pz], i) => {
      const a = path[Math.max(i - 1, 0)], b = path[Math.min(i + 1, path.length - 1)];
      const dx = b[0] - a[0], dz = b[1] - a[1];
      const l = Math.hypot(dx, dz) || 1;
      return { x: px, z: pz, y: surf[i], dx: dx / l, dz: dz / l, nx: -dz / l, nz: dx / l, half: half * 1.3 + 1.5 };
    });
    let cells = 0;
    for (let k = 0; k < mask.length; k++) cells += mask[k];
    const body = { kind: 'river', level: surf[0], levelEnd: surf[surf.length - 1], mask, levels, samples, speed, area: cells * t.cell * t.cell };
    this.waters.push(body);
    this._waterDist = null;
    return body;
  }

  /** A sea at `level`: everything lower is under water, out to the horizon. */
  sea(level = 0) {
    const t = this.terrain;
    const mask = new Uint8Array(t.res * t.res);
    let cells = 0;
    for (let k = 0; k < mask.length; k++) if (t.heights[k] < level) { mask[k] = 1; cells++; }
    const body = { kind: 'sea', level, mask, area: cells * t.cell * t.cell };
    this.waters.push(body);
    this._waterDist = null;
    return body;
  }

  /** Water surface height at (x, z), or -Infinity on dry land. */
  waterLevelAt(x, z) {
    const t = this.terrain;
    const i = Math.round((x + t.size / 2) / t.cell), j = Math.round((z + t.size / 2) / t.cell);
    if (i < 0 || j < 0 || i >= t.res || j >= t.res) return -Infinity;
    const k = j * t.res + i;
    let level = -Infinity;
    for (const w of this.waters) {
      if (!w.mask[k]) continue;
      const l = w.levels ? w.levels[k] : w.level;
      if (l > level) level = l;
    }
    return level > t.heightAt(x, z) ? level : -Infinity;
  }

  /** Distance in metres to the nearest water (0 inside water). Infinity if there is none. */
  waterDistanceAt(x, z) {
    const t = this.terrain;
    if (!this._waterDist) this._waterDist = this._computeWaterDistance();
    const i = Math.round((x + t.size / 2) / t.cell), j = Math.round((z + t.size / 2) / t.cell);
    if (i < 0 || j < 0 || i >= t.res || j >= t.res) return Infinity;
    return this._waterDist[j * t.res + i];
  }

  _computeWaterDistance() {
    // Two-pass chamfer distance transform over the grid.
    const { res, cell } = this.terrain;
    const d = new Float32Array(res * res).fill(Infinity);
    for (const w of this.waters) for (let k = 0; k < d.length; k++) if (w.mask[k]) d[k] = 0;
    const a = cell, b = cell * Math.SQRT2;
    for (let j = 0; j < res; j++) {
      for (let i = 0; i < res; i++) {
        const k = j * res + i;
        let v = d[k];
        if (i > 0) v = Math.min(v, d[k - 1] + a);
        if (j > 0) v = Math.min(v, d[k - res] + a);
        if (i > 0 && j > 0) v = Math.min(v, d[k - res - 1] + b);
        if (i < res - 1 && j > 0) v = Math.min(v, d[k - res + 1] + b);
        d[k] = v;
      }
    }
    for (let j = res - 1; j >= 0; j--) {
      for (let i = res - 1; i >= 0; i--) {
        const k = j * res + i;
        let v = d[k];
        if (i < res - 1) v = Math.min(v, d[k + 1] + a);
        if (j < res - 1) v = Math.min(v, d[k + res] + a);
        if (i < res - 1 && j < res - 1) v = Math.min(v, d[k + res + 1] + b);
        if (i > 0 && j < res - 1) v = Math.min(v, d[k + res - 1] + b);
        d[k] = v;
      }
    }
    return d;
  }

  // ------------------------------------------------------------------ assets

  /** Place a single asset: place('tree.oak', { x, z, rotation, scale, seed, sink, align, params }). */
  place(name, opts) {
    return this.scatterer.place(name, opts);
  }

  /** Rule-based scattering - see docs/world.md. Returns the number placed. */
  scatter(names, opts) {
    return this.scatterer.scatter(names, opts);
  }

  // ---------------------------------------------------------------- recipes

  /** Woodland with undergrowth: forest({ area, kind: 'oak'|'birch'|'pine'|'mixed'|'dead', density, undergrowth, floor, seed }). */
  forest(opts) { return features.forest(this, opts); }

  /** Flower meadow: meadow({ area, flowers, density, tufts, seed }). */
  meadow(opts) { return features.meadow(this, opts); }

  /** Reeds, lily pads and bank stones along lakes and rivers: shore({ area, reeds, lilies, stones, seed }). */
  shore(opts) { return features.shore(this, opts); }

  /** Boulder field: rocks({ area, density, big, kinds, seed }). */
  rocks(opts) { return features.rocks(this, opts); }

  /**
   * Dress the whole map in one call, plants in the communities the terrain asks for (dress.js); call it last:
   *   dress({ biome: 'auto' | 'meadow' | 'forest' | 'alpine' | 'shore', density: 1, seed, area, keep: [areas], trees })
   */
  dress(opts) { return dress(this, opts); }

  /**
   * Animals: herds, small game, birds, butterflies, dragonflies and fish where the terrain, water, flowers and trees
   * suit them. wildlife() alone is a sensible population; docs/wildlife.md lists the options:
   *   wildlife({ density: 1, area, seed, shy: 1, herds: 3, birds: false, butterflies: { scale: 2 }, ... })
   */
  wildlife(options = {}) { return this.layer((ctx) => createWildlife(ctx, options)); }

  /**
   * A hamlet on the terrain as it is: houses round a common place and along a lane, with yards, props, lamps, smoke.
   *   hamlet({ x, z, radius: 34, houses: 5, seed, rotation, mill, farm, jetty })   (docs/world.md; before the trees)
   */
  hamlet(opts) { return settle.hamlet(this, opts); }

  /** Field of crop rows with a barn, hay and a scarecrow: farm({ x, z, size: [24, 14], crops, rotation, barn, seed }). */
  farm(opts) { return settle.farm(this, opts); }

  /** Plume of smoke that bends with the wind: smoke({ x, z, y | above: 0, height, width, strength, life, tone }). */
  smoke({ x = 0, z = 0, y = null, above = 0, ...opts } = {}) {
    this.smokes.push({ x, y: y ?? this.terrain.heightAt(x, z) + above, z, ...opts });
    return this;
  }

  /**
   * Add something that lives on top of the finished world (animals, smoke, sound ...). `build(ctx)` runs at the end of
   * map.build() with { map, terrain, env, group, mobile, groundAt(x, z), waterAt(x, z) } and returns null or a layer:
   *   { name, object, update(camera, dt, view), start(), setDetail(0.6..1), dispose() }     (all optional)
   * `object` is added to the world; the layer owns its matrices. update() runs once per frame before the shadows,
   * start() once after the first user gesture (sound), setDetail() when the dynamic quality changes.
   */
  layer(build) {
    this.layerBuilders.push(build);
    return this;
  }

  /**
   * Moving air and water life (Atmosphere.js): wind streaks, seeds and pollen, falling leaves, fireflies, mist, rain in a
   * storm, spray at falls, foam at stones, rings and sparkles. Picks by itself; every option is a multiplier:
   *   atmosphere({ mist: 1.4, streaks: 0.5, leaves: 0, falls: [...] })
   */
  atmosphere(options = {}) { return this._life('atmosphere', createAtmosphere, options); }

  /** Synthesised ambient sound (Soundscape.js), silent until world.start(): sound({ volume: 0.7, birds: 1, wind: 1, ... }). */
  sound(options = {}) { return this._life('sound', createSoundscape, options); }

  /** One layer per name; later calls add options. */
  _life(name, create, options) {
    const known = (this.lifeOptions ||= {})[name];
    if (known) Object.assign(known, options);
    else {
      this.lifeOptions[name] = { ...options };
      this.layer((ctx) => create(ctx, this.lifeOptions[name]));
    }
    return this;
  }

  // ---------------------------------------------------------------- settings

  /** Grass blade settings (see GRASS_DEFAULTS in Grass.js). grass(false) disables blades. */
  grass(options = {}) {
    this.grassOptions = options === false ? { enabled: false } : { ...this.grassOptions, ...options };
    return this;
  }

  /**
   * Sky / light / fog: environment({ preset: 'day', time, weather, elevation, azimuth, fogNear, fogFar,
   * fogDensity, cloudCover, shadowRange, shadowFar, lights: [{ position, color, intensity, distance }],
   * particles: 'motes' | 'fireflies' | 'petals' | 'leaves' (or a list) }).
   * See docs/render.md.
   */
  environment(options = {}) {
    this.envOptions = { ...this.envOptions, ...options };
    return this;
  }

  /** Override ground colours (see DEFAULT_PALETTE in terrainMaterial.js) and water colours. */
  colors(palette = {}, water = {}) {
    this.palette = { ...this.palette, ...palette };
    this.waterPalette = { ...this.waterPalette, ...water };
    return this;
  }

  /**
   * Post-processing wishes of this map, applied by the viewer unless the URL overrides them:
   *   post({ shafts: 1, bloom: 1.3, outline: 0.4, ao: 1, dof: 40, vignette: 0.2 })   (see docs/render-post.md)
   */
  post(options = {}) {
    this.postOptions = { ...this.postOptions, ...options };
    return this;
  }

  /**
   * Far backdrop outside the map: layered mountain ranges fading into the haze, plus rolling land
   * between the map border and the first range (see BACKDROP_DEFAULTS in Backdrop.js).
   *   horizon({ layers: 3, distance: [1500, 5500], height: [170, 620], roughness: 0.6, gaps: 0.35,
   *             arc: [from, to], snowLine, forest: 0.5, haze: [0.1, 0.62], colors, seed })
   * horizon(false) removes it.
   */
  horizon(options = {}) {
    this.horizonOptions = options === false ? false : { ...this.horizonOptions, ...options };
    return this;
  }

  /**
   * Sunbeams between the trees (cheap world geometry, also on phones); may be called for several places:
   *   lightShafts({ area: { x, z, radius }, count: 14, length: [14, 22], width: [1.2, 3.6], strength: 0.5, mask, seed })
   */
  lightShafts(options = {}) {
    (this.shaftOptions ||= []).push({ seed: this.shaftOptions?.length + 1 || 1, ...options });
    return this;
  }

  /**
   * A warm local light without shadows (camp fire, lantern), flickering unless flicker is 0:
   *   light({ x, z, height: 0.9, color: '#ff9a4c', intensity: 5, range: 13, flicker: 0.22, night: false })
   * night: true lights it only in the dark. Every light costs all lit pixels a little: a few per map (phones use the first two).
   */
  light(options = {}) {
    (this.lightOptions ||= []).push({ x: 0, z: 0, height: 0.9, color: '#ff9a4c', intensity: 5, range: 13, flicker: 0.22, ...options });
    return this;
  }

  /** Default camera for the viewer: view({ position: [x,y,z], target: [x,y,z] }). */
  view(options) {
    this.viewOptions = options;
    return this;
  }

  /**
   * The sward as the map stands now (ecology.js growSward: height, tone, bare earth, litter, flower drifts), from
   * the terrain, the water, the paths and everything placed so far. null with grass({ patches: false }).
   */
  sward() {
    if (this.grassOptions.patches === false) return null;
    return growSward(new SiteFacts(this), this.grassOptions.patches || {}, this.terrain.seed);
  }

  // ------------------------------------------------------------------- build

  /** Summary of the map for logs and sanity checks. */
  describe() {
    const { min, max } = this.terrain.minMax();
    return {
      size: this.size,
      resolution: this.terrain.res,
      heightRange: [Number(min.toFixed(1)), Number(max.toFixed(1))],
      waters: this.waters.map((w) => ({ kind: w.kind, level: Number(w.level.toFixed(2)), area: Math.round(w.area), ...(w.kind === 'lake' ? { x: w.x, z: w.z, touchesEdge: w.touchesEdge } : {}), ...(w.kind === 'river' ? { levelEnd: Number(w.levelEnd.toFixed(2)) } : {}) })),
      instances: this.scatterer.instances.length,
      assets: this.scatterer.counts(),
    };
  }

  /**
   * Create the three.js objects and add them to `scene`.
   * Returns { group, env, update(camera, dt), settle(camera), info }.
   */
  build(scene, { environment = true } = {}) {
    const terrain = this.terrain;
    const group = new Group();
    group.name = 'world';

    // Fog density of the presets is tuned for a 512 m map; larger maps get thinner fog (as before).
    const env = environment ? new Environment(scene, { fogScale: 849 / (30 + terrain.size * 1.6), terrain, ...this.envOptions }) : null;

    const ground = createGroundUniforms(this.palette);
    ground.uSplat.value = createSplatTexture(terrain);
    ground.uHeightMap.value = createHeightTexture(terrain);
    ground.uTerrainSize.value = terrain.size;
    ground.uTerrainRes.value = terrain.res;
    ground.uRockSlope.value = 1 - Math.cos((terrain.rockSlope * Math.PI) / 180);
    ground.uSnowLine.value = terrain.snowLine ?? 1e6;
    ground.uGrassTip.value.set(this.grassOptions.tip ?? GRASS_DEFAULTS.tip);
    ground.uTipBlend.value = this.grassOptions.tipBlend ?? GRASS_DEFAULTS.tipBlend;
    ground.uRockStyle.value.set(terrain.rockStyle?.strata ?? 0.6, terrain.rockStyle?.blocks ?? 0.6);

    const terrainLod = new TerrainLod(terrain, { waters: this.waters });
    const terrainMesh = terrainLod.createMesh(createTerrainMaterial(ground, { lod: terrainLod }));
    terrainMesh.name = 'terrain';
    terrainMesh.receiveShadow = true;
    terrainMesh.castShadow = true;
    // After grass and scattered objects (they fill the depth buffer cheaply), before the backdrop and the sky.
    terrainMesh.renderOrder = RENDER_ORDER.terrain;
    group.add(terrainMesh);

    if (this.waters.length) {
      const material = createWaterMaterial(ground, env, this.waterPalette);
      for (const w of this.waters) {
        const geo = w.kind === 'sea' ? seaGeometry(terrain, w.level) : w.kind === 'river' ? riverGeometry(w.samples, w.speed) : waterGeometry(terrain, w.mask, w.level);
        const mesh = createWaterMesh(geo, material);
        mesh.name = w.kind;
        group.add(mesh);
      }
    }

    group.add(this.scatterer.build());
    if (env) this.scatterer.attachShadow(env.sun.shadow);

    // Tree cover darkens the ground (and the grass blades) below the crowns.
    const footprint = (inst) => crownRadius(inst.name) * inst.scale;
    ground.uCanopy.value = createCanopyTexture(terrain, this.scatterer.instances, footprint, Math.min(1024, Math.max(256, Math.round(terrain.size / 2))));
    ground.uCanopyParams.value.set(1 / terrain.size, this.forestShade ?? 1);

    // The living cover of the open ground: patches of height, tone and flowers that terrain and blades share.
    const sward = this.sward();
    if (sward) {
      ground.uSward.value = createSwardTexture(sward);
      ground.uBloom.value = createBloomTexture(sward, this.scatterer.instances);
      ground.uSwardParams.value.set((sward.res - 1) / (terrain.size * sward.res), 0.5);
    }

    const sea = this.waters.find((w) => w.kind === 'sea');
    // Without a horizon of its own a map still gets rolling ground beyond its border (horizon(false): nothing).
    const horizon = this.horizonOptions ?? (sea || this.horizonOptions === false ? null : { ranges: false, layers: 1 });
    if (horizon) {
      let level = sea ? sea.level - 0.5 : 0;
      if (!sea) {
        // Mean height of the map border.
        let sum = 0;
        const n = terrain.res;
        for (let i = 0; i < n; i++) sum += terrain.heights[i] + terrain.heights[(n - 1) * n + i] + terrain.heights[i * n] + terrain.heights[i * n + n - 1];
        level = sum / (4 * n);
      }
      group.add(createBackdrop({
        size: terrain.size, level, hasSea: !!sea, palette: { ...DEFAULT_PALETTE, ...this.palette },
        edgeHeight: (x, z) => terrain.heightAt(x, z),
      }, horizon));
    }

    let grass = null;
    if (this.grassOptions.enabled !== false) {
      grass = new Grass(terrain, this.grassOptions, {
        groundUniforms: ground,
        isWet: (x, z) => this.waterLevelAt(x, z) > -Infinity,
        cover: sward ? sward.cover : null,
      });
      group.add(grass.object);
    }

    for (const o of this.shaftOptions || []) {
      const beams = createLightShafts(terrain, o);
      if (beams) group.add(beams);
    }

    const nightLights = [];
    if (env) {
      for (const o of (this.lightOptions || []).slice(0, isMobileTier() ? 2 : 8)) {
        const light = env.addLight({ position: [o.x, o.y ?? terrain.heightAt(o.x, o.z) + o.height, o.z], color: o.color, intensity: o.intensity, distance: o.range, flicker: o.flicker });
        if (o.night) nightLights.push({ om: light.userData.om, full: o.intensity });
      }
    }

    group.traverse(freeze);
    // Grass tiles stream in and out: freeze them as they arrive.
    if (grass) for (const g of [grass.object, grass.near?.object]) g?.addEventListener('childadded', freezeAdded);
    const layers = [];
    for (const build of this.layerBuilders) {
      const made = build({
        map: this, terrain, env, group, mobile: isMobileTier(),
        groundAt: (x, z) => terrain.heightAt(x, z), waterAt: (x, z) => this.waterLevelAt(x, z),
      });
      if (!made) continue;
      if (made.object) group.add(made.object);
      layers.push(made);
    }
    scene.add(group);
    const seaLevel = sea ? sea.level : -Infinity;
    const focus = new Vector3();
    const dir = new Vector3();
    const view = { dir, altitude: 0 };
    const world = {
      group, env, grass, terrainMesh, terrainLod, layers, map: this,
      info: this.describe(),
      /** Per-frame upkeep: grass streaming, draw-distance culling, sky + shadows. */
      update: (camera, dt = 0, { grassBudget = 2 } = {}) => {
        const p = camera.position;
        // Ground under the camera: terrain or water (outside the map: the border height or the sea).
        let groundY;
        if (terrain.inBounds(p.x, p.z)) {
          groundY = Math.max(terrain.heightAt(p.x, p.z), this.waterLevelAt(p.x, p.z));
          // Keep the camera out of the ground.
          if (p.y < groundY + 0.4) p.y = groundY + 0.4;
        } else groundY = Math.max(terrain.heightAt(p.x, p.z), seaLevel);
        terrainLod.update(camera);
        if (grass) grass.update(camera, grassBudget);
        this.scatterer.updateVisibility(camera);
        for (const l of layers) l.update?.(camera, dt, view);
        if (env) {
          // Centre the shadow area on the ground ahead of the camera (direction computed once per frame).
          camera.getWorldDirection(dir);
          const reach = env.shadowRange * 0.75;
          focus.copy(p).addScaledVector(dir, reach);
          if (terrain.inBounds(focus.x, focus.z)) focus.y = terrain.heightAt(focus.x, focus.z);
          view.altitude = p.y - groundY;
          if (nightLights.length) { const k = lampLight(); for (const l of nightLights) l.om.intensity = l.full * k; }
          env.update(camera, focus, view);
        }
      },
      /** After the first user gesture: layers may start their sound. */
      start: () => { for (const l of layers) l.start?.(); },
      /** Geometry knob of the dynamic quality (0.6..1) for the layers. */
      setLayerDetail: (d) => { for (const l of layers) l.setDetail?.(d); },
      /** Build everything needed for a still frame right now. */
      settle: (camera) => {
        world.update(camera, 0, { grassBudget: Infinity });
      },
    };
    return world;
  }
}
