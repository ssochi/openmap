// The settlement layer: everything people built (assets with `settle: true`, src/assets/village.js) in one draw.
//
// A hamlet is a hundred different models that stand once each, so instancing would cost a draw per model part.
// Here the parts of all of them, in three detail levels, are baked once into one vertex buffer in world space.
// The index buffer is put together from the objects in view (near to far, each in its level) whenever the
// camera has moved or turned enough. Shadow casters share the vertices and have an index of their own per
// cascade, filled by the callbacks of shadows.js.
//
//   vertex   position f32x3 | normal snorm8x3 + stalk coordinate | colour unorm16x3 + wind | fx u8x4  = 28 bytes
//   fx       detail mode (lighting.js) x 32 + surface (render/surfaces.js), glow (128 = lamp, lit at night; 255 = always, in its own colour), mover, strands
//
// Moving parts (desc.move) are turned in the vertex shader: their pivot and axis sit in two uniform arrays. Cloth
// (detail 'fabric' with wind weights) ripples on top of the shared wind. One lit program, one existing caster program.
import {
  BufferAttribute, BufferGeometry, Color, DynamicDrawUsage, Frustum, Group, InstancedMesh, InterleavedBuffer, InterleavedBufferAttribute,
  Matrix4, Mesh, MeshToonMaterial, Quaternion, Sphere, Vector3, Vector4,
} from 'three';
import { assetInfo, assetParts } from '../assets/index.js';
import { casterMaterial, casterParts } from '../render/casters.js';
import { DETAIL_MODES, applyLighting } from '../render/lighting.js';
import { WIND_PARS, windUniforms } from '../render/materials.js';
import { RENDER_ORDER } from '../render/order.js';
import { sceneUniforms } from '../render/scene.js';
import { surfaceId, surfaceVertex } from '../render/surfaces.js';
import { createSmoke } from './smoke.js';

export const LEVELS = 3;
export const MAX_MOVERS = 16; // moving parts per map; further ones stand still
const MOVE = 1.5, TURN = 0.1; // camera motion that asks for a new index (m, change of the view direction)
const CAST_SHOWN = 40; // m: up to here things cast from level 0 in the second cascade of a computer
const PAD = 2.2, PAD_ANGLE = 0.16; // slack of the frustum test that covers it

/** Can the layer draw this asset? Cut-out cards and transparent parts stay with the scatter batches. */
export const canSettle = (parts) => parts.every(({ desc }) => !desc.alpha && !desc.foliage && !(desc.opacity < 1) && !desc.unlit);

/** Distances (m) where level 1 and 2 start and where an object of `size` (m) disappears. */
export function settleRules(size, mobile) {
  const k = mobile ? 0.42 : 1, near = (12 + size * 4.2) * k;
  return { near, mid: near * 2.6, far: size > 3.6 ? Infinity : size * (mobile ? 75 : 140) };
}

const _m = new Matrix4(), _v = new Vector3(), _n = new Vector3(), _q = new Quaternion(), _s = new Vector3();
const snorm = (v) => Math.max(-127, Math.min(127, Math.round(v * 127)));
const unorm = (v) => Math.round(Math.max(0, Math.min(1, v)) * 65535);

/**
 * Bake instances (Scatter records) into shared arrays.
 * Returns { position, normal, color, fx, index, objects, movers }: `index` holds the triangles of every object level
 * after level, objects: { x, y, z, r, size, cast, ranges: [[start, count], ...LEVELS] }, casters: ranges again.
 */
export function bakeSettlement(instances, { maxMovers = MAX_MOVERS } = {}) {
  const models = new Map(); // asset + params + seed + level -> { parts, vertices, corners }
  const model = (inst, level) => {
    const opts = { seed: inst.variant, ...(inst.params || {}) }, key = `${inst.name}|${JSON.stringify(opts)}|${level}`;
    let m = models.get(key);
    if (!m) {
      const parts = assetParts(inst.name, opts, level);
      m = { parts, vertices: 0, corners: 0 };
      for (const { geometry: g, desc } of parts) {
        const k = desc.side === 'double' ? 2 : 1;
        m.vertices += g.attributes.position.count * k;
        m.corners += (g.index ? g.index.count : g.attributes.position.count) * k;
      }
      models.set(key, m);
    }
    return m;
  };
  let vertices = 0, corners = 0;
  for (const inst of instances) for (let l = 0; l < LEVELS; l++) { const m = model(inst, l); vertices += m.vertices; corners += m.corners; }

  const position = new Float32Array(vertices * 3), normal = new Int8Array(vertices * 4), color = new Uint16Array(vertices * 4), fx = new Uint8Array(vertices * 4);
  const index = new Uint32Array(corners), objects = [], movers = [];
  let v = 0, c = 0;
  for (const inst of instances) {
    const s = inst.scale ?? 1;
    _m.compose(_v.set(inst.x, inst.y, inst.z), inst.quaternion, _s.setScalar(s));
    const o = { name: inst.name, x: 0, y: 0, z: 0, r: 0, size: 0, levels: [], moverId: 0 };
    const tone = inst.tint ?? 1;
    for (let l = 0; l < LEVELS; l++) {
      // Solid triangles first, then what throws no shadow of its own (panes, sails: the caster of the mover does).
      const m = model(inst, l), start = c, order = [...m.parts].sort((a, b) => casts(b) - casts(a));
      let solid = 0;
      if (l === 0) bounds(m.parts, o, inst, s);
      for (const part of order) {
        const { geometry: g, desc, material } = part, A = g.attributes, n = A.position.count, base = v;
        const cs = g.userData.colorScale ?? 1, ws = material.userData.windScale ?? 0, tint = new Color(desc.color ?? '#ffffff');
        const glow = desc.glow === 'night' ? 128 : desc.emissive ? 255 : 0, boost = glow === 255 ? 1.6 : 1;
        const mode = DETAIL_MODES[desc.detail ?? 'painterly'] ?? 1, strands = desc.strands ?? 0, surface = surfaceId(desc.surface);
        let mover = 0;
        if (desc.move) {
          if (!o.moverId && movers.length < maxMovers) {
            const mv = desc.move, pivot = new Vector3(...mv.pivot).applyMatrix4(_m), axis = new Vector3(...mv.axis).normalize().applyQuaternion(inst.quaternion);
            movers.push({ pivot, axis, spin: mv.kind === 'spin' ? mv.speed : 0, amp: mv.kind === 'rock' ? mv.amp : 0, phase: (movers.length * 2.4 + 0.35) % (2 * Math.PI), inst, scale: s });
            o.moverId = movers.length;
          }
          mover = o.moverId;
        }
        for (let side = 0; side < (desc.side === 'double' ? 2 : 1); side++) {
          const sign = side ? -1 : 1;
          for (let i = 0; i < n; i++, v++) {
            const lx = A.position.getX(i), ly = A.position.getY(i), lz = A.position.getZ(i), nx = A.normal.getX(i), nz = A.normal.getZ(i);
            _v.set(lx, ly, lz).applyMatrix4(_m).toArray(position, v * 3);
            _n.set(nx, A.normal.getY(i), nz).applyQuaternion(inst.quaternion).multiplyScalar(sign);
            normal[v * 4] = snorm(_n.x); normal[v * 4 + 1] = snorm(_n.y); normal[v * 4 + 2] = snorm(_n.z);
            // Where the stalks of thatch lie side by side: along the ridge, or round the axis (mirrored, so without a seam).
            if (strands) normal[v * 4 + 3] = snorm((strands > 1 ? Math.abs(Math.atan2(lz, lx)) * 1.4 : Math.abs(nx) < 0.6 ? lx : lz) / 8);
            const k = cs * tone * boost;
            color[v * 4] = unorm((A.color ? A.color.getX(i) : 1) * k * tint.r);
            color[v * 4 + 1] = unorm((A.color ? A.color.getY(i) : 1) * k * tint.g);
            color[v * 4 + 2] = unorm((A.color ? A.color.getZ(i) : 1) * k * tint.b);
            color[v * 4 + 3] = unorm((A.wind && ws ? A.wind.getX(i) * ws : 0) * s);
            fx[v * 4] = mode * 32 + surface; fx[v * 4 + 1] = glow; fx[v * 4 + 2] = mover; fx[v * 4 + 3] = strands ? 255 : 0;
          }
          const count = g.index ? g.index.count : n, at = base + side * n;
          for (let i = 0; i < count; i += 3) {
            const a = g.index ? g.index.getX(i) : i, b = g.index ? g.index.getX(i + 1) : i + 1, d = g.index ? g.index.getX(i + 2) : i + 2;
            index[c++] = at + a; index[c++] = at + (side ? d : b); index[c++] = at + (side ? b : d);
          }
          if (casts(part)) solid = c - start;
        }
      }
      o.levels.push({ start, count: c - start, solid });
    }
    objects.push(o);
  }
  return { position, normal, color, fx, index, objects, movers };
}

/** Parts whose triangles go into the shared shadow casters. */
const casts = ({ desc }) => (desc.castShadow !== false && !desc.glow && !desc.emissive && desc.move?.kind !== 'spin' ? 1 : 0);

function bounds(parts, o, inst, s) {
  const lo = new Vector3(Infinity, Infinity, Infinity), hi = lo.clone().negate();
  for (const { geometry: g } of parts) { if (!g.boundingBox) g.computeBoundingBox(); lo.min(g.boundingBox.min); hi.max(g.boundingBox.max); }
  const c = lo.clone().add(hi).multiplyScalar(0.5);
  o.r = hi.clone().sub(lo).length() * 0.5 * s;
  o.size = Math.max(hi.x - lo.x, hi.y - lo.y, hi.z - lo.z) * s;
  c.applyMatrix4(_m);
  o.x = c.x; o.y = c.y; o.z = c.z;
}

// ------------------------------------------------------------------ material

const VERTEX_PARS = /* glsl */ `
#include <common>
${WIND_PARS}
attribute vec4 aFx;
attribute float aStalk; // eighths of a metre
uniform vec4 uMovePivot[${MAX_MOVERS}]; // xyz pivot, w phase
uniform vec4 uMoveAxis[${MAX_MOVERS}]; // xyz axis, w > 0: turns with w rad/s, w < 0: rocks by -w rad
varying vec4 vOmFx; // detail mode, glow, stalk coordinate (m), strands
float omMoveAngle(vec4 p, vec4 a) { return a.w > 0.0 ? p.w + uTime * a.w : sin(uTime * 1.15 + p.w) * -a.w; }
vec3 omTurn(vec3 v, vec3 k, float a) { float c = cos(a), s = sin(a); return v * c + cross(k, v) * s + k * (dot(k, v) * (1.0 - c)); }
`;
const NORMAL_VERTEX = /* glsl */ `
#include <beginnormal_vertex>
int omMover = int(aFx.z * 255.0 + 0.5) - 1;
vec4 omP = vec4(0.0), omA = vec4(0.0);
float omAng = 0.0;
if (omMover >= 0) {
  omP = uMovePivot[omMover];
  omA = uMoveAxis[omMover];
  omAng = omMoveAngle(omP, omA);
  objectNormal = omTurn(objectNormal, omA.xyz, omAng);
}
vOmFx = vec4(floor((aFx.x * 255.0 + 0.5) / 32.0), aFx.y, aStalk * 8.0, aFx.w);
`;
const BEGIN_VERTEX = /* glsl */ `
#include <begin_vertex>
if (omMover >= 0) {
  transformed = omP.xyz + omTurn(transformed - omP.xyz, omA.xyz, omAng);
  if (omA.w < 0.0) transformed.y += sin(uTime * 0.8 + omP.w * 2.0) * 0.035;
}
if (wind > 0.0) {
  transformed += omWindOffset(transformed, wind);
  // Cloth ripples: small waves running down the sheet.
  if (vOmFx.x == 5.0) transformed += objectNormal * (sin(uTime * 5.2 - dot(position, vec3(2.9, -4.7, 2.3))) * 0.13 * wind * uWindStrength);
}
`;
const COLOR_FRAGMENT = /* glsl */ `
#include <color_fragment>
if (vOmFx.w > 0.5) {
  // Thatch: stalks side by side, finer ones only near the camera.
  float omU = vOmFx.z, omY = vOmLocal.y;
  float omS = olNoise3(vec3(omU * 9.0, omY * 0.9, 3.0)) - 0.5;
  float omFine = olNoise3(vec3(omU * 31.0, omY * 1.9, 11.0)) - 0.5;
  diffuseColor.rgb *= 1.0 + omS * 0.32 + omFine * 0.5 * (1.0 - smoothstep(14.0, 42.0, vViewPosition.z));
}
`;
const GLOW_FRAGMENT = /* glsl */ `
#include <emissivemap_fragment>
if (vOmFx.y > 0.75) totalEmissiveRadiance += diffuseColor.rgb * (1.0 + 0.06 * sin(uTime * 5.5 + vOmLocal.x));
else if (vOmFx.y > 0.25) {
  // Lamp light behind the panes: no two rooms alike, a slow breath of the flame.
  float omRoom = olHash3(floor(vOmLocal * 0.6));
  totalEmissiveRadiance += vec3(1.0, 0.5, 0.15) * (uOmNight * (0.85 + 0.55 * omRoom) * (1.0 + 0.06 * sin(uTime * 3.1 + omRoom * 40.0)));
  diffuseColor.rgb *= 1.0 - 0.7 * uOmNight;
}
`;

/** The lit material of the layer; uniforms: uMovePivot, uMoveAxis (Vector4 arrays), uOmNight. */
export function settleMaterial() {
  const uniforms = {
    ...windUniforms, uWindScale: { value: 1 }, uOmNight: { value: 0 },
    uMovePivot: { value: Array.from({ length: MAX_MOVERS }, () => new Vector4()) },
    uMoveAxis: { value: Array.from({ length: MAX_MOVERS }, () => new Vector4(0, 1, 0, 0)) },
  };
  const mat = new MeshToonMaterial({ vertexColors: true });
  applyLighting(mat, {
    key: 'om-settle', uniforms, surface: 'vertex',
    lit: { bands: 2, softness: 0.09, mid: 0.7, noise: 0.012, shadowTint: 0.25, rim: 0.8, detail: 'painterly' },
    vertex: [['#include <common>', VERTEX_PARS], ['#include <beginnormal_vertex>', NORMAL_VERTEX], ['#include <begin_vertex>', BEGIN_VERTEX]],
    fragment: [['#include <common>', '#include <common>\nvarying vec4 vOmFx;\nuniform float uOmNight;'], ['#include <color_fragment>', COLOR_FRAGMENT], ['#include <emissivemap_fragment>', GLOW_FRAGMENT]],
  });
  const patch = mat.onBeforeCompile;
  mat.onBeforeCompile = (shader, renderer) => {
    patch(shader, renderer);
    // Detail mode and surface come with the vertex instead of the material; occlusion is in the vertex colours.
    shader.vertexShader = shader.vertexShader.replace(surfaceVertex(true), 'vOmSurface = int(mod(aFx.x * 255.0 + 0.5, 32.0)); vOmAo = 1.0;');
    shader.fragmentShader = shader.fragmentShader.replace('uOmSurf.x, uOmSurf.y)', 'floor(vOmFx.x + 0.5), uOmSurf.y)');
  };
  mat.name = 'settlement';
  mat.userData.settle = uniforms;
  return mat;
}

/** 0 by day, 1 when lamps are lit: follows the stars and the strength of the key light. */
export function lampLight(u = sceneUniforms) {
  const s = u.uStars.value, sun = u.uSunColor.value, dim = 1 - Math.min(1, (sun.r + sun.g + sun.b) / 3 / 0.9);
  const t = Math.max(Math.min(1, Math.max(0, (s - 0.02) / 0.4)), u.uSunDir.value.y < 0.12 ? Math.max(0, dim) * 0.6 : 0);
  return t * t * (3 - 2 * t);
}

// ------------------------------------------------------------------ index picking

/** A dynamic index buffer over the baked triangles, refilled from chosen object levels. */
class Picker {
  constructor(baked, geometry, corners) {
    this.src = baked.index;
    this.attribute = new BufferAttribute(new Uint32Array(corners), 1);
    this.attribute.setUsage(DynamicDrawUsage);
    this.geometry = geometry;
    geometry.setIndex(this.attribute);
    this.n = 0;
    this.hash = 0;
    this.uploaded = 0;
  }

  begin() { this.n = 0; this.hash = 17; this.runs = 0; }

  add(start, count, id) {
    if (!count) return;
    this.hash = (Math.imul(this.hash ^ (id + 1), 16777619) + 1) | 0;
    this.list ||= new Uint32Array(4096);
    if (this.runs * 2 >= this.list.length) { const a = new Uint32Array(this.list.length * 2); a.set(this.list); this.list = a; }
    this.list[this.runs * 2] = start; this.list[this.runs * 2 + 1] = count;
    this.runs++;
    this.n += count;
  }

  /** Copies and uploads only when the set changed. */
  end() {
    if (this.hash === this.uploaded) return false;
    this.uploaded = this.hash;
    const { list, src } = this, out = this.attribute.array;
    let n = 0;
    for (let r = 0; r < this.runs; r++) {
      const start = list[r * 2], end = start + list[r * 2 + 1];
      for (let i = start; i < end; i++) out[n++] = src[i];
    }
    this.attribute.clearUpdateRanges();
    if (n) this.attribute.addUpdateRange(0, n);
    this.attribute.needsUpdate = true;
    this.geometry.setDrawRange(0, n);
    return true;
  }
}

/** Plumes and lamp halos of a map: map.smoke() calls plus what the assets bring (`anchors` in their definition). */
export function lampsAndSmoke(map, instances) {
  const smokes = [...(map.smokes || [])], halos = [];
  for (const inst of instances) {
    const def = assetInfo(inst.name), a = def.anchors?.({ ...def.params, ...(inst.params || {}) });
    if (!a) continue;
    const at = (p) => { _v.set(...p).multiplyScalar(inst.scale).applyQuaternion(inst.quaternion); return { x: _v.x + inst.x, y: _v.y + inst.y, z: _v.z + inst.z }; };
    if (a.smoke && inst.smoke !== false) smokes.push(at(a.smoke));
    for (const g of a.glow || []) halos.push({ ...at(g), r: g[3], strength: g[4] ?? 1 });
  }
  return { smokes, halos };
}

const _frustum = new Frustum(), _pv = new Matrix4(), _eye = new Vector3(), _dir = new Vector3(), _spin = new Quaternion();

/** WorldMap layer builder (map.layer contract): draws every instance with `settle`. null when there is none. */
export function settleLayer(ctx) {
  const { map, env, mobile } = ctx, instances = map.scatterer.instances.filter((i) => i.settle);
  const glow = lampsAndSmoke(map, instances), lamp = { value: 0 };
  const air = createSmoke(glow.smokes, glow.halos, { mobile, lamp });
  if (!instances.length) return air && { name: 'smoke', object: air, update() { lamp.value = lampLight(); }, dispose() { air.geometry.dispose(); air.material.dispose(); } };
  const baked = bakeSettlement(instances), { objects, movers } = baked;
  const group = new Group();
  group.name = 'settlement';
  if (air) group.add(air);

  // ---- shared vertices
  const A = {}, paint = new InterleavedBuffer(baked.color, 4), dir = new InterleavedBuffer(baked.normal, 4);
  A.position = new BufferAttribute(baked.position, 3);
  A.normal = new InterleavedBufferAttribute(dir, 3, 0, true);
  A.aStalk = new InterleavedBufferAttribute(dir, 1, 3, true);
  A.color = new InterleavedBufferAttribute(paint, 3, 0, true);
  A.wind = new InterleavedBufferAttribute(paint, 1, 3, true);
  A.aFx = new BufferAttribute(baked.fx, 4, true);
  const geometryWith = (names) => { const g = new BufferGeometry(); for (const n of names) g.setAttribute(n, A[n]); g.boundingSphere = new Sphere(new Vector3(), Infinity); return g; };

  const material = settleMaterial(), u = material.userData.settle;
  movers.forEach((m, i) => {
    u.uMovePivot.value[i].set(m.pivot.x, m.pivot.y, m.pivot.z, m.phase);
    u.uMoveAxis.value[i].set(m.axis.x, m.axis.y, m.axis.z, m.spin || -m.amp);
  });
  const most = objects.reduce((s, o) => s + Math.max(...o.levels.map((l) => l.count)), 0);
  const geometry = geometryWith(['position', 'normal', 'aStalk', 'color', 'wind', 'aFx']);
  const view = new Picker(baked, geometry, most);
  const mesh = new Mesh(geometry, material);
  mesh.name = 'settlement';
  mesh.frustumCulled = false;
  mesh.receiveShadow = true;
  mesh.renderOrder = RENDER_ORDER.scatter;
  mesh.matrixAutoUpdate = false;
  group.add(mesh);

  // ---- casters: one mesh per cascade over the same vertices
  const cascades = mobile ? 2 : 3, casters = [], solid = objects.reduce((s, o) => s + Math.max(...(mobile ? o.levels.slice(1) : o.levels).map((l) => l.solid)), 0);
  const identity = new Matrix4();
  const asCaster = (g, mat, layer, name) => {
    const im = new InstancedMesh(g, mat, 1);
    im.setMatrixAt(0, identity);
    im.name = name;
    im.frustumCulled = false;
    im.castShadow = true;
    im.layers.set(layer);
    im.customDepthMaterial = mat;
    group.add(im);
    return im;
  };
  if (env) {
    // Both sides: the map holds what the sun sees first. With only the far sides in it (casterMaterial's way for closed
    // models) a bright line stays open along the foot of a wall that the light skims, and a row of dots along its ledges.
    const depth = casterMaterial({ wind: true, double: true });
    for (let i = 0; i < cascades; i++) {
      const g = geometryWith(['position', 'wind']);
      const c = { pick: new Picker(baked, g, solid), mesh: asCaster(g, depth, i + 1, `settlement:shadow${i}`), sails: [] };
      if (!(mobile && i)) for (const m of movers) {
        if (!m.spin) continue; // the far phone cascade is kept between frames: no turning shadows in it
        const parts = assetParts(m.inst.name, { seed: m.inst.variant, ...(m.inst.params || {}) }, 1).map((p) => ({ ...p, desc: { ...p.desc, side: 'double' } })); // spars and cloth in one draw
        for (const p of casterParts(parts, (q) => q.desc.move?.kind === 'spin', 'spin')) c.sails.push({ m, mesh: asCaster(p.geometry, p.material, i + 1, 'settlement:sails') });
      }
      casters.push(c);
    }
    env.sun.shadow.casters.push((cascade, volume, camera, texel) => fillCasters(cascade, volume, camera, texel));
  }

  let detail = 1, stale = true;
  const pose = { x: 0, y: 0, z: 0, dx: 0, dy: 0, dz: 0, fov: 0 };
  const rules = objects.map((o) => settleRules(o.size, mobile));
  const order = new Float64Array(objects.length);

  function pickView(camera) {
    _eye.setFromMatrixPosition(camera.matrixWorld);
    _frustum.setFromProjectionMatrix(_pv.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse), camera.coordinateSystem, camera.reversedDepth);
    let n = 0;
    for (let i = 0; i < objects.length; i++) {
      const o = objects[i], d = Math.hypot(o.x - _eye.x, o.y - _eye.y, o.z - _eye.z);
      if (d - o.r > rules[i].far * detail) continue;
      let seen = true;
      for (const { normal: q, constant } of _frustum.planes) if (q.x * o.x + q.y * o.y + q.z * o.z + constant < -(o.r + PAD + d * PAD_ANGLE)) { seen = false; break; }
      if (seen) order[n++] = Math.floor(d * 16) * 65536 + i;
    }
    order.subarray(0, n).sort(); // near to far: early depth rejection
    view.begin();
    for (let k = 0; k < n; k++) {
      const i = order[k] % 65536, d = Math.max(0, Math.floor(order[k] / 65536) / 16 - objects[i].r * 0.6), r = rules[i];
      const l = d < r.near * detail ? 0 : d < r.mid * detail ? 1 : 2, q = objects[i].levels[l];
      view.add(q.start, q.count, i * 4 + l);
    }
    view.end();
    mesh.visible = view.n > 0;
  }

  function fillCasters(cascade, volume, camera, texel = 0) {
    const c = casters[cascade];
    if (!c) return;
    const planes = volume.planes, e = camera.matrixWorld.elements;
    c.pick.begin();
    for (let i = 0; i < objects.length; i++) {
      const o = objects[i];
      if (o.size < (cascade ? 1.2 : 0.4) || o.size < texel * 3) continue;
      const d = Math.hypot(o.x - e[12], o.y - e[13], o.z - e[14]) - o.r;
      if (o.size < 3.6 && d > rules[i].far * detail) continue;
      if (outside(planes, o.x, o.y, o.z, o.r)) continue;
      // Computers: near the eye a thing casts from the model on screen (the same distance rule as pickView). A simpler one
      // throws the difference between the two over the thing itself, and leaves out what makes a wall: sills, boxes, hems.
      const shown = !mobile && cascade < 2 && texel < 0.12 && d + o.r * 0.4 < Math.min(rules[i].near * detail, cascade ? CAST_SHOWN : Infinity);
      const l = shown ? 0 : (mobile ? d < 12 && !cascade : cascade === 0 || (cascade === 1 && texel < 0.12)) ? 1 : 2, q = o.levels[l];
      c.pick.add(q.start, q.solid, i * 4 + l);
    }
    c.pick.end();
    c.mesh.visible = c.pick.n > 0;
    for (const s of c.sails) {
      const { m } = s;
      s.mesh.visible = !outside(planes, m.pivot.x, m.pivot.y, m.pivot.z, 5 * m.scale);
      if (!s.mesh.visible) continue;
      // The same turn as in the vertex shader, about the pivot.
      _spin.setFromAxisAngle(m.axis, m.phase + sceneUniforms.uTime.value * m.spin);
      _q.copy(_spin).multiply(m.inst.quaternion);
      _v.set(m.inst.x, m.inst.y, m.inst.z).sub(m.pivot).applyQuaternion(_spin).add(m.pivot);
      _m.compose(_v, _q, _s.setScalar(m.scale));
      s.mesh.setMatrixAt(0, _m);
      s.mesh.instanceMatrix.needsUpdate = true;
    }
  }

  return {
    name: 'settlement', object: group, objects, movers, material, view, casters,
    update(camera) {
      u.uOmNight.value = lamp.value = lampLight();
      camera.getWorldDirection(_dir);
      const p = camera.position, f = camera.projectionMatrix.elements[5];
      if (!stale && f === pose.fov && Math.hypot(p.x - pose.x, p.y - pose.y, p.z - pose.z) < MOVE && Math.hypot(_dir.x - pose.dx, _dir.y - pose.dy, _dir.z - pose.dz) < TURN) return;
      stale = false;
      pose.x = p.x; pose.y = p.y; pose.z = p.z; pose.dx = _dir.x; pose.dy = _dir.y; pose.dz = _dir.z; pose.fov = f;
      camera.updateMatrixWorld();
      pickView(camera);
    },
    setDetail(d) { if (d !== detail) { detail = d; stale = true; } },
    dispose() { air?.geometry.dispose(); air?.material.dispose(); geometry.dispose(); material.dispose(); for (const c of casters) { c.pick.geometry.dispose(); c.mesh.dispose(); for (const s of c.sails) s.mesh.dispose(); } },
  };
}

function outside(planes, x, y, z, r) {
  for (let i = 0; i < planes.length; i++) { const { normal: n, constant } = planes[i]; if (n.x * x + n.y * y + n.z * z + constant < -r) return true; }
  return false;
}
