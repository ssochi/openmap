// Wind-swept grass: instanced blades streamed in tiles around the camera.
import {
  BufferAttribute, DoubleSide, Group, InstancedBufferAttribute, InstancedBufferGeometry, Mesh, MeshToonMaterial, Sphere, Vector3,
} from 'three';
import { windUniforms } from '../render/materials.js';
import { applyLighting } from '../render/lighting.js';
import { Noise, rng } from '../modeler/math.js';
import { GROUND_GLSL } from './terrainMaterial.js';

export const GRASS_DEFAULTS = {
  density: 20, // blades per square metre at full coverage
  height: 0.52, // average blade height (m)
  width: 0.062, // blade base width (m)
  distance: 110, // draw distance (m)
  tile: 22, // tile size (m)
  tip: '#c9e27c', // tip colour (blended over the ground colour; the terrain's lawn picks it up too)
  tipBlend: 0.42,
  rootDarken: 0.82,
  bend: 0.26,
  translucency: 0.55, // light through the blades when looking towards the sun
  sheen: 1, // strength of the bright sheen that rolls over the field with the wind gusts
  // A second layer of fine blades right around the camera (false = off). Its density adds to `density`.
  detail: { density: 46, width: 0.034, height: 1.05, distance: 26, tile: 13 },
  colorFar: null, // distance over which blades take the terrain colour (default: distance)
  widen: 2.2, // how much blades widen towards the draw distance (hides the thinning)
  segments: 3, // quads along a blade (the detail layer uses 5 for a smooth arc)
};

const GRASS_PARS_VERT = /* glsl */ `
attribute vec3 iPos;
attribute vec4 iData; // yaw, height, width, random
attribute vec2 iNrm; // terrain normal xz at the root
uniform float uGrassFar, uGrassBend, uGrassColorFar, uGrassWiden; // uTime / uWind* come from SCENE_GLSL
varying float vBladeT;
varying vec2 vRootXZ;
varying float vGust;
varying float vGrassFar;
`;

// Normal: mostly up near the camera (blades light like a lawn, not like cards), the terrain's
// normal at distance so the field lights exactly like the ground it fades into.
const GRASS_NORMAL_VERT = /* glsl */ `
float gDist = distance(iPos.xz, cameraPosition.xz);
float gFar = smoothstep(uGrassColorFar * 0.3, uGrassColorFar * 0.8, gDist);
vec3 gTerrainN = vec3(iNrm.x, sqrt(max(0.0, 1.0 - dot(iNrm, iNrm))), iNrm.y);
vec3 objectNormal = normalize(mix(vec3(0.0, 1.0, 0.0), gTerrainN, 0.35 + 0.65 * gFar));
`;

const GRASS_BEGIN_VERT = /* glsl */ `
vec3 transformed;
{
  float t = position.y;
  float rnd = iData.w;
  float dist = gDist;
  float fade = 1.0 - smoothstep(uGrassFar * 0.72, uGrassFar, dist);
  float h = iData.y * fade;
  // Blades widen with distance so thinning them out is not noticeable.
  float w = iData.z * (1.0 + dist / uGrassFar * uGrassWiden);
  vec2 side = vec2(cos(iData.x), sin(iData.x));
  vec2 fwd = vec2(-side.y, side.x);

  // Rolling gusts: a slow travelling wave plus flutter.
  float ph = dot(iPos.xz, uWindDir) * 0.19;
  float cross_ = dot(iPos.xz, vec2(-uWindDir.y, uWindDir.x)) * 0.07;
  float gust = sin(uTime * 1.5 - ph + sin(cross_ + uTime * 0.3) * 1.7) * 0.5 + 0.5;
  gust = gust * gust;
  float flutter = sin(uTime * 5.3 + rnd * 40.0 + iPos.x * 0.9) * 0.12;
  vec2 lean = fwd * (uGrassBend * (0.35 + rnd * 0.65)) + uWindDir * (0.1 + gust * 0.55 + flutter) * uWindStrength;
  float bend = t * t;
  vec2 off = lean * bend * h;
  float drop = dot(off, off) / max(h, 0.001) * 0.45;
  vec3 p = iPos;
  p.xz += side * position.x * w + off;
  p.y += t * h - drop * t;
  transformed = p;
  vBladeT = t;
  vRootXZ = iPos.xz;
  vGust = gust;
  vGrassFar = gFar;
}
`;

const GRASS_PARS_FRAG = /* glsl */ `
${GROUND_GLSL}
uniform float uRootDarken, uGrassSheen; // uGrassTip / uTipBlend come from GROUND_GLSL
varying float vBladeT;
varying vec2 vRootXZ;
varying float vGust;
varying float vGrassFar;
`;

const GRASS_COLOR_FRAG = /* glsl */ `
{
  vec3 lawn = omLawnColor(vRootXZ);
  vec3 base = omGrassColor(vRootXZ) * (0.97 + 0.06 * fract(vRootXZ.x * 7.13 + vRootXZ.y * 3.71));
  vec3 tip = mix(base, uGrassTip, uTipBlend);
  vec3 c = mix(base * uRootDarken, tip, smoothstep(0.0, 1.0, vBladeT));
  // At distance the blades take the terrain's own colour: no visible grass boundary.
  diffuseColor.rgb = mix(c, lawn, vGrassFar);
}
`;

// After the key light: translucency fades out with distance (the ground has none), plus a sheen
// that rolls over the field with the gusts, brightest when looking along the light.
const GRASS_LIGHT_HOOK = /* glsl */ `
{
  float near = 1.0 - vGrassFar;
  float along = 0.45 + 0.55 * pow(clamp(dot(reflect(-uSunDir, olN), olV) * 0.5 + 0.5, 0.0, 1.0), 3.0);
  float sheen = vGust * vBladeT * vBladeT * along * uGrassSheen * near;
  reflectedLight.directDiffuse += uSunColor * olSunVis * sheen * 0.11 * (albedo * 0.6 + 0.25);
}
`;

function bladeGeometry(segments = 3) {
  // Tapered strip with a pointed tip. x = half-width factor, y = 0..1 along the blade.
  const pos = [], index = [];
  for (let i = 0; i < segments; i++) {
    const y = i / segments;
    const w = 1 - 0.55 * y ** 1.6; // slender taper, widest at the root
    pos.push(-0.5 * w, y, 0, 0.5 * w, y, 0);
    if (i > 0) { const a = (i - 1) * 2; index.push(a, a + 1, a + 3, a, a + 3, a + 2); }
  }
  pos.push(0, 1, 0);
  const a = (segments - 1) * 2;
  index.push(a, a + 1, a + 2);
  return { position: new Float32Array(pos), index };
}

export class Grass {
  /**
   * @param terrain  Terrain
   * @param options  see GRASS_DEFAULTS
   * @param hooks    { groundUniforms, isWet(x, z) }
   */
  constructor(terrain, options, hooks) {
    this.terrain = terrain;
    this.o = { ...GRASS_DEFAULTS, ...options };
    this.hooks = hooks;
    this.tiles = new Map();
    this.object = new Group();
    this.object.name = 'grass';
    this.noise = new Noise(`grass:${terrain.seed}`);
    this.blade = bladeGeometry(this.o.segments);
    this.uniforms = {
      uGrassFar: { value: this.o.distance },
      uGrassBend: { value: this.o.bend },
      uGrassColorFar: { value: this.o.colorFar ?? this.o.distance },
      uGrassWiden: { value: this.o.widen },
      uRootDarken: { value: this.o.rootDarken },
      uGrassSheen: { value: this.o.sheen },
    };
    this.material = this._material();
    this.pending = 0;
    this._cam = new Vector3();
    this._n = new Vector3();
    // Fine blades close to the camera: same look, denser and thinner, fading out early.
    this.near = null;
    const d = this.o.detail;
    if (d && d.density > 0) {
      this.near = new Grass(terrain, {
        ...this.o, detail: false, density: d.density, width: d.width, height: this.o.height * (d.height ?? 1),
        distance: Math.min(d.distance, this.o.distance), tile: d.tile, colorFar: this.o.distance, widen: 0.5, layer: 'detail', segments: d.segments ?? 5,
      }, hooks);
      this.object.add(this.near.object);
    }
  }

  _material() {
    const mat = new MeshToonMaterial({ color: 0xffffff, side: DoubleSide });
    const g = this.hooks.groundUniforms;
    return applyLighting(mat, {
      key: 'om-grass',
      uniforms: { ...windUniforms, ...this.uniforms, uGrassA: g.uGrassA, uGrassB: g.uGrassB, uGrassDry: g.uGrassDry, uGrassTip: g.uGrassTip, uTipBlend: g.uTipBlend, uCanopy: g.uCanopy, uForestFloor: g.uForestFloor, uCanopyParams: g.uCanopyParams },
      // Same band / tint settings as the terrain so the far field matches the ground.
      lit: { bands: 2, softness: 0.2, mid: 0.66, noise: 0.05, rim: 0.15, detail: 'none', shadowTint: 0.25, translucency: this.o.translucency },
      vertex: [
        ['#include <common>', `#include <common>\n${GRASS_PARS_VERT}`],
        ['#include <beginnormal_vertex>', GRASS_NORMAL_VERT],
        ['#include <begin_vertex>', GRASS_BEGIN_VERT],
      ],
      fragment: [
        ['#include <common>', `#include <common>\n${GRASS_PARS_FRAG}`],
        ['#include <color_fragment>', GRASS_COLOR_FRAG],
        ['#include <normal_fragment_begin>', '#include <normal_fragment_begin>\nnormal = normalize(vNormal);'],
      ],
      lightHook: GRASS_LIGHT_HOOK,
    });
  }

  _buildTile(tx, tz) {
    const { terrain, o } = this;
    const size = o.tile;
    const x0 = tx * size, z0 = tz * size;
    const perSide = Math.ceil(size * Math.sqrt(o.density));
    const step = size / perSide;
    const r = rng(`grass:${o.layer || 'base'}:${terrain.seed}:${tx}:${tz}`);
    const pos = [], data = [], nrm = [];
    let minY = Infinity, maxY = -Infinity;
    for (let j = 0; j < perSide; j++) {
      for (let i = 0; i < perSide; i++) {
        const x = x0 + (i + r()) * step, z = z0 + (j + r()) * step;
        const keep = r(), yaw = r() * Math.PI * 2, rh = r(), rw = r(), rr = r();
        if (!terrain.inBounds(x, z, 0.5)) continue;
        const g = terrain.grassAt(x, z);
        if (g <= 0.02 || keep > g) continue;
        if (this.hooks.isWet && this.hooks.isWet(x, z)) continue;
        const y = terrain.heightAt(x, z);
        // Patches of taller and shorter grass.
        const patch = 0.75 + 0.6 * (this.noise.fbm(x * 0.06, z * 0.06, 0, { octaves: 2 }) * 0.5 + 0.5);
        const h = o.height * patch * (0.65 + rh * 0.7) * Math.min(1, 0.4 + g);
        pos.push(x, y - 0.02, z);
        data.push(yaw, h, o.width * (0.75 + rw * 0.6), rr);
        const n = terrain.normalAt(x, z, this._n);
        nrm.push(n.x, n.z);
        if (y < minY) minY = y;
        if (y > maxY) maxY = y;
      }
    }
    const count = pos.length / 3;
    if (count === 0) return { mesh: null, count: 0 };
    // Shuffle so drawing only the first N instances thins the tile evenly (LOD).
    for (let i = count - 1; i > 0; i--) {
      const j = Math.floor(r() * (i + 1));
      for (let c = 0; c < 3; c++) { const t = pos[i * 3 + c]; pos[i * 3 + c] = pos[j * 3 + c]; pos[j * 3 + c] = t; }
      for (let c = 0; c < 4; c++) { const t = data[i * 4 + c]; data[i * 4 + c] = data[j * 4 + c]; data[j * 4 + c] = t; }
      for (let c = 0; c < 2; c++) { const t = nrm[i * 2 + c]; nrm[i * 2 + c] = nrm[j * 2 + c]; nrm[j * 2 + c] = t; }
    }
    const geo = new InstancedBufferGeometry();
    geo.setAttribute('position', new BufferAttribute(this.blade.position, 3));
    geo.setIndex(this.blade.index);
    geo.setAttribute('iPos', new InstancedBufferAttribute(new Float32Array(pos), 3));
    geo.setAttribute('iData', new InstancedBufferAttribute(new Float32Array(data), 4));
    geo.setAttribute('iNrm', new InstancedBufferAttribute(new Float32Array(nrm), 2));
    geo.instanceCount = count;
    const center = new Vector3(x0 + size / 2, (minY + maxY) / 2, z0 + size / 2);
    geo.boundingSphere = new Sphere(center, Math.hypot(size * 0.71, (maxY - minY) / 2 + 1.5));
    const mesh = new Mesh(geo, this.material);
    mesh.receiveShadow = true;
    mesh.castShadow = false;
    mesh.frustumCulled = true;
    return { mesh, count, center };
  }

  /**
   * Stream tiles around the camera. budget = max tiles built per call
   * (Infinity for stills). Returns the number of tiles still missing.
   */
  update(camera, budget = 2) {
    const { o } = this;
    const cam = this._cam.copy(camera.position);
    const groundY = this.terrain.heightAt(cam.x, cam.z);
    // High above the ground the grass is not visible: shrink the radius.
    const alt = Math.max(0, cam.y - groundY);
    const reach = Math.sqrt(Math.max(0, o.distance * o.distance - alt * alt));
    const size = o.tile;
    const needed = new Set();
    const missing = [];
    if (reach > 0) {
      const t0x = Math.floor((cam.x - reach) / size), t1x = Math.floor((cam.x + reach) / size);
      const t0z = Math.floor((cam.z - reach) / size), t1z = Math.floor((cam.z + reach) / size);
      for (let tz = t0z; tz <= t1z; tz++) {
        for (let tx = t0x; tx <= t1x; tx++) {
          const cx = (tx + 0.5) * size, cz = (tz + 0.5) * size;
          const d = Math.hypot(cx - cam.x, cz - cam.z);
          if (d > reach + size * 0.71) continue;
          if (!this.terrain.inBounds(cx, cz, -size)) continue;
          const key = `${tx},${tz}`;
          needed.add(key);
          const tile = this.tiles.get(key);
          if (!tile) missing.push({ key, tx, tz, d });
          else if (tile.mesh) {
            // Thin out far tiles.
            const lod = d < o.distance * 0.3 ? 1 : Math.max(0.28, 1 - ((d - o.distance * 0.3) / (o.distance * 0.7)) * 0.72);
            tile.mesh.geometry.instanceCount = Math.max(1, Math.floor(tile.count * lod));
          }
        }
      }
    }
    missing.sort((a, b) => a.d - b.d);
    let built = 0;
    for (const m of missing) {
      if (built >= budget) break;
      const tile = this._buildTile(m.tx, m.tz);
      this.tiles.set(m.key, tile);
      if (tile.mesh) this.object.add(tile.mesh);
      built++;
    }
    for (const [key, tile] of this.tiles) {
      if (needed.has(key)) continue;
      if (tile.mesh) { this.object.remove(tile.mesh); tile.mesh.geometry.dispose(); }
      this.tiles.delete(key);
    }
    this.pending = missing.length - built;
    if (this.near) this.pending += this.near.update(camera, budget);
    return this.pending;
  }

  bladeCount() {
    let n = 0;
    for (const t of this.tiles.values()) if (t.mesh) n += t.mesh.geometry.instanceCount;
    return n + (this.near ? this.near.bladeCount() : 0);
  }
}
