// WorldMap - the high-level API an agent uses to assemble a map.
//
//   const map = new WorldMap({ size: 512, seed: 7 });
//   map.terrain.noise({ amplitude: 14, scale: 200 }).mountain({ x: -150, z: -120, radius: 130, height: 70 });
//   map.lake({ x: 40, z: 20, radius: 45, depth: 4 });
//   map.scatter('tree.oak', { density: 0.004, cluster: { scale: 60 } });
//   map.grass({ density: 16 });
//   const world = map.build(scene);   // -> three.js objects; world.update(camera, dt) every frame
import { Group, Mesh, Vector3 } from 'three';
import { Environment } from '../render/environment.js';
import { smoothstep, lerp, Noise } from '../modeler/math.js';
import { Terrain } from './Terrain.js';
import {
  createGroundUniforms, createHeightTexture, createSplatTexture, createTerrainMaterial,
} from './terrainMaterial.js';
import { createWaterMaterial, createWaterMesh, floodFill, seaGeometry, waterGeometry } from './Water.js';
import { Grass } from './Grass.js';
import { Scatter } from './Scatter.js';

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
    for (const w of this.waters) if (w.mask[k] && w.level > level) level = w.level;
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

  // ---------------------------------------------------------------- settings

  /** Grass blade settings (see GRASS_DEFAULTS in Grass.js). grass(false) disables blades. */
  grass(options = {}) {
    this.grassOptions = options === false ? { enabled: false } : { ...this.grassOptions, ...options };
    return this;
  }

  /** Sky / light / fog: environment({ preset: 'day', elevation, azimuth, fogNear, fogFar, shadowRange }). */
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

  /** Default camera for the viewer: view({ position: [x,y,z], target: [x,y,z] }). */
  view(options) {
    this.viewOptions = options;
    return this;
  }

  // ------------------------------------------------------------------- build

  /** Summary of the map for logs and sanity checks. */
  describe() {
    const { min, max } = this.terrain.minMax();
    return {
      size: this.size,
      resolution: this.terrain.res,
      heightRange: [Number(min.toFixed(1)), Number(max.toFixed(1))],
      waters: this.waters.map((w) => ({ kind: w.kind, level: Number(w.level.toFixed(2)), area: Math.round(w.area), ...(w.kind === 'lake' ? { x: w.x, z: w.z, touchesEdge: w.touchesEdge } : {}) })),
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

    const env = environment ? new Environment(scene, { fogNear: 30, fogFar: terrain.size * 1.6, ...this.envOptions }) : null;

    const ground = createGroundUniforms(this.palette);
    ground.uSplat.value = createSplatTexture(terrain);
    ground.uHeightMap.value = createHeightTexture(terrain);
    ground.uTerrainSize.value = terrain.size;
    ground.uTerrainRes.value = terrain.res;
    ground.uRockSlope.value = 1 - Math.cos((terrain.rockSlope * Math.PI) / 180);
    ground.uSnowLine.value = terrain.snowLine ?? 1e6;

    const terrainMesh = new Mesh(terrain.toGeometry(), createTerrainMaterial(ground));
    terrainMesh.name = 'terrain';
    terrainMesh.receiveShadow = true;
    terrainMesh.castShadow = true;
    group.add(terrainMesh);

    if (this.waters.length) {
      const material = createWaterMaterial(ground, env, this.waterPalette);
      for (const w of this.waters) {
        const geo = w.kind === 'sea' ? seaGeometry(terrain, w.level) : waterGeometry(terrain, w.mask, w.level);
        const mesh = createWaterMesh(geo, material);
        mesh.name = w.kind;
        group.add(mesh);
      }
    }

    group.add(this.scatterer.build());

    let grass = null;
    if (this.grassOptions.enabled !== false) {
      grass = new Grass(terrain, this.grassOptions, {
        groundUniforms: ground,
        isWet: (x, z) => this.waterLevelAt(x, z) > -Infinity,
      });
      group.add(grass.object);
    }

    scene.add(group);
    const focus = new Vector3();
    const dir = new Vector3();
    const world = {
      group, env, grass, terrainMesh, map: this,
      info: this.describe(),
      /** Per-frame upkeep: grass streaming, draw-distance culling, sky + shadows. */
      update: (camera, dt = 0, { grassBudget = 2 } = {}) => {
        // Keep the camera out of the ground.
        if (terrain.inBounds(camera.position.x, camera.position.z)) {
          const floor = Math.max(terrain.heightAt(camera.position.x, camera.position.z), this.waterLevelAt(camera.position.x, camera.position.z)) + 0.4;
          if (camera.position.y < floor) camera.position.y = floor;
        }
        if (grass) grass.update(camera, grassBudget);
        this.scatterer.updateVisibility(camera);
        if (env) {
          // Centre the shadow area on the ground ahead of the camera.
          camera.getWorldDirection(dir);
          const reach = env.shadowRange * 0.75;
          focus.copy(camera.position).addScaledVector(dir, reach);
          if (terrain.inBounds(focus.x, focus.z)) focus.y = terrain.heightAt(focus.x, focus.z);
          env.update(camera, focus);
        }
      },
      /** Build everything needed for a still frame right now. */
      settle: (camera) => {
        world.update(camera, 0, { grassBudget: Infinity });
      },
    };
    return world;
  }
}
