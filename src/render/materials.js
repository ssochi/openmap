// Stylised toon materials shared by every asset.
//
// A material *descriptor* is a plain object stored on PolyMesh.materials:
//   { color: '#7a5',         base colour, multiplied with vertex colours
//     wind: 1,               sway strength multiplier (needs wind weights on the mesh)
//     side: 'double',        render both sides
//     foliage: true,         do not flip normals on back faces (use with custom normals)
//     alpha: 'leaf' | 'fern' | 'petal', procedural cut-out texture, uses the UVs
//     emissive: '#fff', emissiveIntensity: 1,
//     opacity: 0.8,          transparent
//     soft: true }           softer light ramp (foliage, grass)
// makeMaterial(desc) turns it into a cached THREE material.
import {
  Color, DataTexture, DoubleSide, FrontSide, LinearFilter, LinearMipmapLinearFilter, MeshDepthMaterial,
  MeshToonMaterial, RGBAFormat, RedFormat, RepeatWrapping, SRGBColorSpace, UnsignedByteType, Vector2,
} from 'three';
import { TAU, clamp, rng, smoothstep } from '../modeler/math.js';
import { sceneUniforms } from './scene.js';

/** Global wind state: the same uniform objects as sceneUniforms (see scene.js). */
export const windUniforms = {
  uTime: sceneUniforms.uTime,
  uWindDir: sceneUniforms.uWindDir,
  uWindStrength: sceneUniforms.uWindStrength,
};

function rampTexture(stops) {
  // stops: [[position 0..1, value 0..1]...] sampled with dot(N,L) * 0.5 + 0.5
  const w = 128;
  const data = new Uint8Array(w);
  for (let i = 0; i < w; i++) {
    const t = i / (w - 1);
    let v = stops[0][1];
    for (let k = 1; k < stops.length; k++) {
      v += (stops[k][1] - stops[k - 1][1]) * smoothstep(stops[k][0] - stops[k][2], stops[k][0] + stops[k][2], t);
    }
    data[i] = Math.round(clamp(v) * 255);
  }
  const tex = new DataTexture(data, w, 1, RedFormat, UnsignedByteType);
  tex.minFilter = tex.magFilter = LinearFilter;
  tex.needsUpdate = true;
  return tex;
}

let _ramps = null;
/** Light ramps: [position, value, softness] steps over dot(N,L)*0.5+0.5. */
export function ramps() {
  if (!_ramps) {
    _ramps = {
      // Two crisp bands with a hint of a third - rocks, trunks, props.
      hard: rampTexture([[0, 0.0, 0], [0.52, 0.72, 0.025], [0.8, 1.0, 0.04]]),
      // Wide soft terminator - foliage, grass, terrain.
      soft: rampTexture([[0, 0.0, 0], [0.5, 0.6, 0.12], [0.78, 1.0, 0.12]]),
    };
  }
  return _ramps;
}

// ------------------------------------------------------------ alpha textures

function leafShape(x, y, len, width) {
  // Pointed leaf along +x from the origin; returns signed "inside" amount.
  const l = x / len;
  if (l < 0 || l > 1) return -1;
  const half = width * Math.pow(Math.sin(Math.PI * Math.pow(l, 0.8)), 0.9);
  return 1 - Math.abs(y) / Math.max(half, 1e-5);
}

function makeAlphaTexture(kind) {
  const size = 128;
  const data = new Uint8Array(size * size * 4);
  const r = rng(`tex-${kind}`);
  let leaves = [];
  if (kind === 'leaf') {
    // A rosette of leaves filling the card: fluffy canopy clusters.
    for (let i = 0; i < 11; i++) {
      const a = (i / 11) * TAU + r.range(-0.2, 0.2);
      leaves.push({ ox: 0, oy: 0, a, len: r.range(0.62, 0.98), w: r.range(0.16, 0.24) });
    }
    for (let i = 0; i < 6; i++) leaves.push({ ox: 0, oy: 0, a: r() * TAU, len: r.range(0.35, 0.55), w: 0.2 });
  } else if (kind === 'fern') {
    // A single frond: a stem along +v with paired leaflets.
    for (let i = 0; i < 12; i++) {
      const t = i / 11;
      const len = 0.42 * Math.sin(Math.PI * (0.15 + 0.8 * (1 - t))) + 0.06;
      for (const s of [-1, 1]) leaves.push({ ox: 0, oy: -0.92 + t * 1.8, a: Math.PI / 2 - s * (1.15 - t * 0.35), len, w: 0.075 });
    }
    leaves.push({ ox: 0, oy: -1, a: Math.PI / 2, len: 2, w: 0.035 });
  } else if (kind === 'petal') {
    leaves.push({ ox: 0, oy: -1, a: Math.PI / 2, len: 2, w: 0.62 });
  } else if (kind === 'blade') {
    // A tuft of grass blades fanning out from the bottom centre.
    for (let i = 0; i < 7; i++) {
      const a = Math.PI / 2 + (i - 3) * 0.2 + r.range(-0.06, 0.06);
      leaves.push({ ox: (i - 3) * 0.05, oy: -1, a, len: r.range(1.3, 1.95), w: 0.07 });
    }
  }
  for (let j = 0; j < size; j++) {
    for (let i = 0; i < size; i++) {
      const x = ((i + 0.5) / size) * 2 - 1, y = ((j + 0.5) / size) * 2 - 1;
      let best = -1, shade = 1;
      for (const L of leaves) {
        const dx = x - L.ox, dy = y - L.oy;
        const c = Math.cos(L.a), s = Math.sin(L.a);
        const lx = dx * c + dy * s, ly = -dx * s + dy * c;
        const d = leafShape(lx, ly, L.len, L.w);
        if (d > best) { best = d; shade = 0.86 + 0.14 * clamp(lx / L.len); }
      }
      const k = (j * size + i) * 4;
      const v = Math.round(255 * shade);
      data[k] = data[k + 1] = data[k + 2] = v;
      data[k + 3] = Math.round(255 * clamp(0.5 + best * 2.5));
    }
  }
  const tex = new DataTexture(data, size, size, RGBAFormat, UnsignedByteType);
  tex.colorSpace = SRGBColorSpace;
  tex.wrapS = tex.wrapT = RepeatWrapping;
  tex.magFilter = LinearFilter;
  tex.minFilter = LinearMipmapLinearFilter;
  tex.generateMipmaps = true;
  tex.needsUpdate = true;
  return tex;
}

const _textures = new Map();
export function alphaTexture(kind) {
  if (!_textures.has(kind)) _textures.set(kind, makeAlphaTexture(kind));
  return _textures.get(kind);
}

// ------------------------------------------------------------ shader patches

const WIND_PARS = /* glsl */ `
attribute float wind;
uniform float uTime;
uniform vec2 uWindDir;
uniform float uWindStrength;
uniform float uWindScale;
vec3 omWindOffset(vec3 worldPos, float weight) {
  float phase = dot(worldPos.xz, vec2(0.071, 0.113));
  float gust = sin(uTime * 1.1 + phase) * 0.55 + sin(uTime * 2.3 + phase * 2.7 + worldPos.y * 0.4) * 0.3
    + sin(uTime * 5.1 + worldPos.x * 1.7 + worldPos.z * 1.3) * 0.12;
  float lean = 0.35 + gust;
  vec2 xz = uWindDir * lean * weight * uWindStrength * uWindScale;
  return vec3(xz.x, -abs(lean) * weight * 0.15 * uWindStrength * uWindScale, xz.y);
}
`;

const WIND_VERTEX = /* glsl */ `
#include <begin_vertex>
{
  mat4 omModel = modelMatrix;
  #ifdef USE_INSTANCING
    omModel = modelMatrix * instanceMatrix;
  #endif
  vec3 omWorld = (omModel * vec4(transformed, 1.0)).xyz;
  mat3 omM3 = mat3(omModel);
  vec3 omOff = omWindOffset(omWorld, wind);
  transformed += (transpose(omM3) * omOff) / dot(omM3[0], omM3[0]);
}
`;

function patchWind(material, scale) {
  material.defines = { ...(material.defines || {}), USE_WIND: '' };
  const prev = material.onBeforeCompile;
  material.onBeforeCompile = (shader, renderer) => {
    if (prev) prev(shader, renderer);
    Object.assign(shader.uniforms, windUniforms, { uWindScale: { value: scale } });
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>\n${WIND_PARS}`)
      .replace('#include <begin_vertex>', WIND_VERTEX);
  };
}

function patchFoliage(material) {
  const prev = material.onBeforeCompile;
  material.onBeforeCompile = (shader, renderer) => {
    if (prev) prev(shader, renderer);
    // Keep the authored (spherised) normal on back faces too.
    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <normal_fragment_begin>',
      '#include <normal_fragment_begin>\nnormal = normalize(vNormal);',
    );
  };
}

const _cache = new Map();

/**
 * Create (or fetch from cache) the THREE material for a descriptor.
 * features: { vertexColors, wind } describe what the geometry provides.
 */
export function makeMaterial(desc = {}, features = {}) {
  const key = JSON.stringify([desc, !!features.vertexColors, !!features.wind]);
  let mat = _cache.get(key);
  if (mat) return mat;
  const r = ramps();
  const soft = desc.soft ?? !!(desc.foliage || desc.alpha);
  mat = new MeshToonMaterial({
    color: new Color(desc.color ?? '#ffffff'),
    gradientMap: soft ? r.soft : r.hard,
    vertexColors: !!features.vertexColors,
    side: desc.side === 'double' ? DoubleSide : FrontSide,
  });
  if (desc.emissive) {
    mat.emissive = new Color(desc.emissive);
    mat.emissiveIntensity = desc.emissiveIntensity ?? 1;
  }
  if (desc.opacity !== undefined && desc.opacity < 1) {
    mat.transparent = true;
    mat.opacity = desc.opacity;
    mat.depthWrite = false;
  }
  if (desc.alpha) {
    mat.map = alphaTexture(desc.alpha);
    mat.alphaTest = desc.alphaTest ?? 0.5;
  }
  const windScale = features.wind ? (desc.wind ?? 1) : 0;
  if (windScale) patchWind(mat, windScale);
  if (desc.foliage) patchFoliage(mat);
  mat.customProgramCacheKey = () => `om-${windScale ? 'w' : ''}${desc.foliage ? 'f' : ''}`;

  // Matching depth material so shadows follow the wind and the cut-outs.
  if (windScale) {
    const depth = new MeshDepthMaterial();
    if (desc.alpha) { depth.map = mat.map; depth.alphaTest = mat.alphaTest; }
    patchWind(depth, windScale);
    depth.customProgramCacheKey = () => 'om-depth-w';
    mat.userData.depthMaterial = depth;
  }
  mat.userData.desc = desc;
  _cache.set(key, mat);
  return mat;
}

export function disposeMaterials() {
  for (const m of _cache.values()) m.dispose();
  _cache.clear();
}
