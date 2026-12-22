// Drawing animals: one lit program for every species, bent into shape in the vertex shader.
//
// A species is one geometry per detail level with a bone and a weight per vertex (assets/animals-kit.js); an
// instance is a transform, a tint and a pose of 16 channel values (one mat4 attribute). Everything shares the
// program `om-fauna` (the stylised lighting with the rig in front) and, for shadows, one raw depth program.
import {
  BufferAttribute, BufferGeometry, DoubleSide, DynamicDrawUsage, GLSL3, InstancedBufferAttribute, InstancedMesh, MeshToonMaterial, RawShaderMaterial, Vector4,
} from 'three';
import { PELT, animalModel, smallLifeModel } from '../assets/animals.js';
import { compactGeometry } from '../render/build.js';
import { applyLighting } from '../render/lighting.js';
import { litSettings } from '../render/materials.js';
import { RENDER_ORDER } from '../render/order.js';
import { nearShadow } from '../render/shadows.js';
import { occlusion, surfaceId } from '../render/surfaces.js';

export const MAX_BONES = 20;

export const RIG_GLSL = /* glsl */ `
attribute vec4 aRig;  // bone + 1, weight x 255, surface (render/surfaces.js), occlusion x 255
attribute mat4 aPose; // 16 channels
uniform vec4 uBoneA[${MAX_BONES}]; // pivot, gain
uniform vec4 uBoneB[${MAX_BONES}]; // parent + 1, channel, axis (0 x, 1 y, 2 z, 3 scale, 4 scale by 1 - value), weight shared with the parent
void omRig(inout vec3 p, inout vec3 n) {
  int b = int(aRig.x + 0.5) - 1;
  float w = aRig.y / 255.0;
  mat4 pose = aPose;
  for (int i = 0; i < 8; i++) {
    if (b < 0) break;
    vec4 A = uBoneA[b], B = uBoneB[b];
    int c = int(B.y + 0.5);
    float v = pose[c >> 2][c & 3];
    vec3 q = p - A.xyz;
    if (B.z > 2.5) {
      q *= 1.0 + ((B.z < 3.5 ? v : 1.0 - v) - 1.0) * w;
    } else {
      float a = v * A.w * w, co = cos(a), si = sin(a);
      if (B.z < 0.5) {
        q.yz = vec2(q.y * co - q.z * si, q.y * si + q.z * co);
        n.yz = vec2(n.y * co - n.z * si, n.y * si + n.z * co);
      } else if (B.z < 1.5) {
        q.xz = vec2(q.x * co + q.z * si, q.z * co - q.x * si);
        n.xz = vec2(n.x * co + n.z * si, n.z * co - n.x * si);
      } else {
        q.xy = vec2(q.x * co - q.y * si, q.x * si + q.y * co);
        n.xy = vec2(n.x * co - n.y * si, n.x * si + n.y * co);
      }
    }
    p = A.xyz + q;
    if (B.w < 0.5) w = 1.0;
    b = int(B.x + 0.5) - 1;
  }
}
`;

const CASTER_VERT = /* glsl */ `
#define attribute in
precision highp float;
precision highp int;
uniform mat4 projectionMatrix, viewMatrix, modelMatrix;
in vec3 position;
in mat4 instanceMatrix;
${RIG_GLSL}
void main() {
  vec3 p = position, n = vec3(0.0);
  omRig(p, n);
  gl_Position = projectionMatrix * viewMatrix * modelMatrix * instanceMatrix * vec4(p, 1.0);
}`;

/** Uniform values of a rig (makeRig). */
export function rigUniforms(rig) {
  if (rig.bones.length > MAX_BONES) throw new Error(`rig: ${rig.bones.length} bones, at most ${MAX_BONES}`);
  const A = Array.from({ length: MAX_BONES }, () => new Vector4()), B = Array.from({ length: MAX_BONES }, () => new Vector4());
  rig.bones.forEach((b, i) => {
    A[i].set(...b.pivot, b.gain);
    B[i].set(b.parent + 1, b.channel, b.axis, b.share ? 1 : 0);
  });
  return { uBoneA: { value: A }, uBoneB: { value: B } };
}

/** Model -> compact geometry with the aRig attribute. Surfaces come from the materials of its faces. */
export function creatureGeometry(mesh) {
  // The corner uv carries bone, surface and weight through toGeometry(): corners of two surfaces are split.
  const surfaces = mesh.materials.map((m) => surfaceId(m?.surface));
  for (const f of mesh.faces) f.uv = f.v.map((v) => [(v.g?.bone ?? 0) + 64 * (surfaces[f.mat] ?? 0), v.g?.bw ?? 0]);
  const raw = mesh.toGeometry(), uv = raw.attributes.uv, n = uv.count;
  raw.deleteAttribute('uv');
  const g = compactGeometry(raw);
  const rig = new Uint8Array(n * 4);
  const ao = surfaces.some(Boolean) ? occlusion({ position: raw.attributes.position.array, normal: raw.attributes.normal.array, index: raw.index?.array }) : null;
  for (let i = 0; i < n; i++) {
    const id = Math.round(uv.getX(i));
    rig[i * 4] = id % 64; rig[i * 4 + 1] = Math.round(uv.getY(i) * 255); rig[i * 4 + 2] = id >> 6; rig[i * 4 + 3] = ao ? Math.round(ao[i] * 255) : 255;
  }
  g.userData.surfaces = !!ao;
  g.setAttribute('aRig', new BufferAttribute(rig, 4));
  return g;
}

/**
 * Figures with surfaces only: light that comes back from the sunlit ground lifts and warms what lies in the shade (most on
 * skin: a face under a brim, a neck), and where hardly any light is left a soft one from the eye keeps the shape readable.
 */
const FIGURE_LIGHT = /* glsl */ `
{
  float omSkin = smoothstep(0.5, 0.72, olSurfB.y), omOpen = mix(0.55, 1.0, vOmAo), omShade = 1.0 - olKey;
  float omFace = clamp(dot(olN, olV), 0.0, 1.0), omShine = 1.0 - max(olSurfA.w, -olSurfA.w);
  vec3 omBack = uSunColor * vec3(0.30, 0.20, 0.13) * (0.35 + 0.65 * smoothstep(0.0, 0.5, L.y)) * (0.75 - 0.25 * olN.y) * mix(0.4, 1.0, cloud);
  // Never darker than a dim evening: what is missing comes from the side of the eye, in the hue of the hour.
  // Skin takes more of it, and warmer: under a blue moon it would go the grey of clay.
  vec3 omHue = mix(mix(uAmbientSky / max(olLuma(uAmbientSky), 0.02), vec3(1.14, 0.97, 0.84), 0.72), vec3(1.5, 0.9, 0.58), omSkin * 0.85);
  float omMissing = max(0.0, 0.66 + 0.24 * omSkin - olLuma(hemi) - olLuma(uSunColor) * (0.25 + 0.75 * olKey));
  vec3 omFill = omBack * omShade * mix(0.4, 1.0, omSkin) + omHue * omMissing * (0.3 + 0.7 * omFace);
  reflectedLight.indirectDiffuse += omFill * omOpen * max(omShine, 0.0) * BRDF_Lambert(albedo);
}
`;

function litMaterial(rig, fadeFar, surfaces) {
  const m = new MeshToonMaterial({ color: '#ffffff', vertexColors: true, side: DoubleSide });
  applyLighting(m, {
    key: surfaces ? 'om-actor' : 'om-fauna', surface: surfaces ? 'vertex' : 0, lit: litSettings(PELT, { category: 'animal', fadeFar }), uniforms: rig, fade: true, lightHook: surfaces ? FIGURE_LIGHT : '',
    vertex: [
      ['#include <common>', `#include <common>\n${RIG_GLSL}`],
      ['#include <beginnormal_vertex>', '#include <beginnormal_vertex>\nvec3 omPosed = position;\nomRig(omPosed, objectNormal);'],
      ['#include <begin_vertex>', 'vec3 transformed = omPosed;'],
    ],
  });
  return m;
}

const depthMaterial = (rig) => new RawShaderMaterial({
  name: 'om-fauna-caster', glslVersion: GLSL3, side: DoubleSide, shadowSide: DoubleSide, uniforms: rig,
  vertexShader: CASTER_VERT, fragmentShader: 'precision highp float;\nout vec4 omDepth;\nvoid main() { omDepth = vec4(1.0); }',
});

const SELF_SHADE = 14; // m: nearer than this a body that moves shows that its own shade is a frame late

/** Instances of one geometry: fixed capacity, buffers rewritten in place. */
class CreatureMesh {
  constructor(geometry, material, capacity, layer = null) {
    const attribute = (size) => new InstancedBufferAttribute(new Float32Array(capacity * size), size).setUsage(DynamicDrawUsage);
    const g = new BufferGeometry(); // shares the vertex buffers, has its own poses
    g.setIndex(geometry.index);
    for (const [k, a] of Object.entries(geometry.attributes)) g.setAttribute(k, a);
    g.setAttribute('aPose', (this.pose = attribute(16)));
    const im = (this.mesh = new InstancedMesh(g, material, 0));
    im.instanceMatrix = this.matrix = attribute(16);
    this.tint = null;
    if (layer === null) im.instanceColor = this.tint = attribute(3);
    im.frustumCulled = false; // culled per animal
    im.visible = false;
    im.matrixAutoUpdate = false;
    im.castShadow = layer !== null;
    im.receiveShadow = layer === null;
    im.renderOrder = RENDER_ORDER.scatter;
    if (layer !== null) {
      im.layers.set(layer);
      im.customDepthMaterial = material;
    }
    this.capacity = capacity;
    this.triangles = g.index.count / 3;
    this.n = 0;
  }

  begin() { this.n = 0; }

  /** Copies record i of a species. */
  push(src, i) {
    const n = this.n;
    if (n >= this.capacity) return;
    const m = this.matrix.array, p = this.pose.array;
    for (let k = 0, a = n * 16, b = i * 16; k < 16; k++, a++, b++) { m[a] = src.matrix[b]; p[a] = src.pose[b]; }
    if (this.tint) { const t = this.tint.array; t[n * 3] = src.tint[i * 3]; t[n * 3 + 1] = src.tint[i * 3 + 1]; t[n * 3 + 2] = src.tint[i * 3 + 2]; }
    this.n = n + 1;
  }

  end() {
    this.mesh.count = this.n;
    this.mesh.visible = this.n > 0;
    if (!this.n) return;
    this.matrix.needsUpdate = true;
    this.pose.needsUpdate = true;
    if (this.tint) this.tint.needsUpdate = true;
  }

  dispose() {
    this.mesh.geometry.dispose();
    this.mesh.dispose();
  }
}

/** What a species casts into one cascade: a mesh for every level it may cast from. */
class CasterSet {
  constructor(geometries, material, capacity, layer, first) {
    this.first = first; // lightest detail allowed: records of a finer level cast from this one
    this.levels = geometries.slice(first).map((g) => new CreatureMesh(g, material, capacity, layer));
  }

  get n() { return this.levels.reduce((s, m) => s + m.n, 0); }
  /** Triangles of one animal, on average over what is in the list. */
  get triangles() { return this.n ? this.levels.reduce((s, m) => s + m.n * m.triangles, 0) / this.n : 0; }
  begin() { for (const m of this.levels) m.begin(); }
  push(src, i, level) { this.levels[Math.max(0, level - this.first)].push(src, i); }
  end() { for (const m of this.levels) m.end(); }
}

/**
 * One species on screen. Each frame: begin(), then for every animal near enough the arrays matrix, pose and
 * tint are filled at index n and add() is called, then commit().
 *   size       metres, decides the level distances;   far  draw distance
 *   casters    layers of the shadow cascades it casts into
 *   build      (level) => { mesh, rig } for creatures that are no registered animal (src/game/actors.js)
 */
export class CreatureSpecies {
  constructor(name, { size, far, capacity, mobile = false, casters = [], levels = [0, 1, 2], build = null }) {
    this.name = name;
    this.size = size;
    this.far = far;
    this.mobile = mobile;
    this.capacity = capacity;
    this.detail = 1;
    const small = name === 'small', model = build ?? ((l) => (small ? smallLifeModel(l) : animalModel(`animal.${name}`, l)));
    const models = levels.map(model), rig = rigUniforms(models[0].rig), geometries = models.map((m) => creatureGeometry(m.mesh));
    this.rig = rig; // its uniforms, for whoever draws one of them alone (src/game/ui/figure.js)
    this.material = litMaterial(rig, far, geometries.some((g) => g.userData.surfaces));
    this.levels = geometries.map((g) => new CreatureMesh(g, this.material, capacity));
    this.reach = mobile ? [7 * size, 24 * size + 6] : [15 * size + 5, 45 * size + 12];
    if (levels.length < 3) this.reach = [mobile ? 6 : 14];
    const depth = casters.length ? depthMaterial(rig) : null;
    this.depth = depth;
    // An animal casts from the level it is drawn in: another one would throw its own shape over it as dark blotches.
    // Where the texels are wider than the levels differ (further cascades, phones) level 0 is not worth its triangles;
    // the wild animals of a phone stay with the lightest.
    this.casters = casters.map((layer, c) => new CasterSet(geometries, depth, capacity, layer, Math.min(mobile && !build ? 2 : mobile || c ? 1 : 0, geometries.length - 1)));
    // Records of this frame.
    this.n = 0;
    this.matrix = new Float32Array(capacity * 16);
    this.pose = new Float32Array(capacity * 16);
    this.tint = new Float32Array(capacity * 3).fill(1);
    this.sphere = new Float32Array(capacity * 4);
    this.seen = new Uint8Array(capacity); // 1 = in the view
    this.distance = new Float32Array(capacity);
    this.level = new Uint8Array(capacity); // detail level each one is drawn in
    this.castFrom = casters.length ? new Float32Array(capacity * 4) : null; // where they were when cascade 0 was drawn
    this.castPose = casters.length ? new Float32Array(capacity * 16) : null;
    this.nearest = Infinity;
    this.visible = 0;
  }

  get meshes() { return [...this.levels, ...this.casters.flatMap((c) => c.levels)].map((c) => c.mesh); }

  begin() {
    this.n = 0;
    this.visible = 0;
    this.nearest = Infinity;
  }

  /** Adds the record just written at index n. */
  add(x, y, z, r, distance, seen) {
    const i = this.n++, s = this.sphere;
    s[i * 4] = x; s[i * 4 + 1] = y; s[i * 4 + 2] = z; s[i * 4 + 3] = r;
    this.distance[i] = distance;
    this.seen[i] = seen ? 1 : 0;
    if (seen) { this.visible++; if (distance < this.nearest) this.nearest = distance; }
  }

  /**
   * Hands the records to the levels. On phones the whole species uses the level of its nearest animal (one draw), or
   * a lighter one if it would take more than `budget` triangles. Returns the triangles drawn.
   */
  commit(show = true, budget = Infinity) {
    const { levels, reach, detail } = this, last = levels.length - 1;
    for (let l = 0; l <= last; l++) levels[l].begin();
    let all = 0, triangles = 0;
    if (this.mobile) while (all < last && (this.nearest > reach[all] * detail || this.visible * levels[all].triangles > budget)) all++;
    for (let i = 0; i < this.n; i++) {
      let l = all;
      if (!this.mobile) while (l < last && this.distance[i] > reach[l] * detail) l++;
      this.level[i] = l;
      if (!show || !this.seen[i]) continue;
      levels[l].push(this, i);
      triangles += levels[l].triangles;
      if (this.castFrom && this.distance[i] < SELF_SHADE && this._moved(i)) nearShadow.stale = true;
    }
    for (let l = 0; l <= last; l++) levels[l].end();
    return triangles;
  }

  /** Has it moved out of the shadow it throws on itself since that was drawn? (Kept cascades: shadows.js.) */
  _moved(i) {
    const k = i * 4, s = this.sphere, c = this.castFrom, a = this.pose, b = this.castPose;
    let d = (Math.abs(s[k] - c[k]) + Math.abs(s[k + 1] - c[k + 1]) + Math.abs(s[k + 2] - c[k + 2])) * 20;
    for (let j = i * 16; d < 0.2 && j < i * 16 + 16; j++) d += Math.abs(a[j] - b[j]);
    return d >= 0.2;
  }

  /** Fills the caster list of a cascade with the animals that touch its volume. */
  cast(cascade, planes, limit = Infinity) {
    const c = this.casters[cascade];
    if (!c) return;
    c.begin();
    const s = this.sphere;
    for (let i = 0; i < this.n; i++) {
      if (this.distance[i] > limit) continue;
      const k = i * 4;
      if (outside(planes, s[k], s[k + 1], s[k + 2], s[k + 3])) continue;
      c.push(this, i, this.level[i]);
    }
    c.end();
    if (cascade) return;
    this.castFrom.set(s.subarray(0, this.n * 4));
    this.castPose.set(this.pose.subarray(0, this.n * 16));
  }

  setDetail(d) {
    this.detail = d;
    const far = this.far * d;
    this.material.userData.lit.uOmFade.value.set(far, Math.max(6, far * 0.12));
  }

  dispose() {
    for (const c of [...this.levels, ...this.casters.flatMap((s) => s.levels)]) c.dispose();
    this.material.dispose();
    this.depth?.dispose();
  }
}

export function outside(planes, x, y, z, r) {
  for (let i = 0; i < planes.length; i++) {
    const n = planes[i].normal;
    if (n.x * x + n.y * y + n.z * z + planes[i].constant < -r) return true;
  }
  return false;
}
