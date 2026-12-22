// Stylised toon materials shared by every asset.
//
// A material *descriptor* is a plain object stored on PolyMesh.materials. Every field is
// optional; the defaults keep existing assets looking right (docs/render.md has the full table):
//
//   color: '#ffffff'        base colour, multiplied with vertex colours (keep white, paint vertices)
//   wind: 1                 sway multiplier (needs wind weights on the mesh)
//   side: 'double'          render both sides
//   foliage: true           keep authored (spherised) normals on back faces; soft light, translucent
//   alpha: 'leaf' | 'fern' | 'petal' | 'blade'   procedural cut-out texture (uses UVs); alphaTest 0.5
//   opacity: 0.8            transparent
//   soft: true              soft terminator (default for foliage / alpha)
//   bands: 2                key-light bands: 0 smooth, 1 two-tone, 2 two-tone + highlight, 3 ...
//   softness: 0.04          band edge half-width in N.L (0.22 when soft)
//   rim: 1                  rim-light multiplier (0 = none)
//   specular: 0, gloss: 24  toon highlight strength / exponent ('glossy' things: berries, wet rock)
//   translucency: 0         back-light through the surface (0.6 for foliage / alpha cut-outs)
//   shadowTint: 0.25        0..1 how far shade drifts to the scene's shadow tint, or a colour override
//   detail: 'painterly'     'none' | 'painterly' | 'rock' | 'bark' | 'wood' | 'fabric' (procedural albedo
//                           variation); default picked from the asset category (rock / tree trunk ...)
//   detailStrength: 1
//   emissive: '#fff', emissiveIntensity: 1, pulse: 0 | { amount, speed }   glow, optionally pulsing
//   fade: true              screen-door fade before the draw distance (scattered instances); false
//                           disables, a number sets the fade band width in metres
//   unlit: false            flat colour (still fogged)
//   castShadow: true
// makeMaterial(desc, features) turns it into a cached THREE material.
import {
  Color, DataTexture, DoubleSide, FrontSide, LinearFilter, LinearMipmapLinearFilter, MeshDepthMaterial,
  MeshToonMaterial, RGBAFormat, RedFormat, RepeatWrapping, SRGBColorSpace, UnsignedByteType,
} from 'three';
import { TAU, clamp, rng, smoothstep } from '../modeler/math.js';
import { sceneUniforms } from './scene.js';
import { applyLighting } from './lighting.js';
import { defineBlock, shaderKey } from './tier.js';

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
/**
 * Legacy light ramps for stock MeshToonMaterials (gradientMap). The openmap lighting model
 * does not use them; stock toon materials found in the scene are adopted (adoptMaterials) and
 * a material using ramps().soft gets the soft preset.
 */
export function ramps() {
  if (!_ramps) {
    _ramps = {
      hard: rampTexture([[0, 0.0, 0], [0.52, 0.72, 0.025], [0.8, 1.0, 0.04]]),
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

// uTime / uWindDir / uWindStrength come from SCENE_GLSL (lit materials) or WIND_UNIFORMS (depth).
const WIND_UNIFORMS = 'uniform float uTime;\nuniform vec2 uWindDir;\nuniform float uWindStrength;\n';
const WIND_PARS = /* glsl */ `
attribute float wind;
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

const windPatch = (scale) => ({
  vertex: [['#include <common>', `#include <common>\n${WIND_PARS}`], ['#include <begin_vertex>', WIND_VERTEX]],
  uniforms: { ...windUniforms, uWindScale: { value: scale } },
});

const FOLIAGE_PATCH = [['#include <normal_fragment_begin>', '#include <normal_fragment_begin>\nnormal = normalize(vNormal);']];

/** Wind for non-lit materials (the depth material used for shadows). Carries the shader tier like the lit ones. */
function patchWind(material, scale) {
  const p = windPatch(scale);
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, p.uniforms);
    for (const [a, b] of p.vertex) shader.vertexShader = shader.vertexShader.replace(a, b);
    shader.vertexShader = shader.vertexShader.replace('#include <common>', `${WIND_UNIFORMS}#include <common>`);
    const defines = defineBlock();
    shader.vertexShader = defines + shader.vertexShader;
    shader.fragmentShader = defines + shader.fragmentShader;
  };
  material.customProgramCacheKey = () => `om-depth-w|${shaderKey()}`;
}

/** Default procedural detail for a part, from the asset category and the descriptor. */
function defaultDetail(desc, category) {
  if (desc.foliage || desc.alpha) return 'painterly';
  if (category === 'rock') return 'rock';
  if (category === 'tree' || category === 'stump' || category === 'log') return 'bark';
  return 'painterly';
}

/** Descriptor (+ context) -> lighting settings (LIT_DEFAULTS keys). Pure; used for the cache key. */
export function litSettings(desc = {}, features = {}) {
  const leafy = !!(desc.foliage || desc.alpha);
  const soft = desc.soft ?? leafy;
  const pulse = typeof desc.pulse === 'object' ? desc.pulse : { amount: desc.pulse ?? 0 };
  const tint = desc.shadowTint;
  const fade = desc.fade ?? true;
  return {
    bands: desc.bands ?? 2,
    softness: desc.softness ?? (soft ? 0.22 : 0.04),
    mid: desc.mid ?? (soft ? 0.62 : 0.72),
    noise: desc.noise ?? (leafy ? 0.14 : 0.06),
    shadowTint: typeof tint === 'number' ? tint : 0.25,
    tintColor: typeof tint === 'string' ? tint : null,
    rim: desc.rim ?? (leafy ? 0.8 : 1),
    specular: desc.specular ?? 0,
    gloss: desc.gloss ?? 24,
    translucency: desc.translucency ?? (leafy ? 0.6 : 0),
    detail: desc.detail ?? defaultDetail(desc, features.category),
    detailStrength: desc.detailStrength ?? 1,
    unlit: !!desc.unlit,
    pulse: pulse.amount ?? 0,
    pulseSpeed: pulse.speed ?? 2,
    fadeFar: fade !== false && features.fadeFar ? features.fadeFar : 0,
    fadeBand: typeof fade === 'number' ? fade : 0,
  };
}

const _cache = new Map();
const _depthCache = new Map();

/**
 * Create (or fetch from cache) the THREE material for a descriptor.
 * features: { vertexColors, wind } what the geometry provides,
 *           { category } asset category (picks the default detail),
 *           { fadeFar } draw distance for the screen-door fade (set by Scatter).
 * Materials differ only in uniforms; programs are shared by (wind, foliage, fade) + three's flags.
 */
export function makeMaterial(desc = {}, features = {}) {
  const lit = litSettings(desc, features);
  const key = JSON.stringify([desc, lit, !!features.vertexColors, !!features.wind]);
  let mat = _cache.get(key);
  if (mat) return mat;
  mat = new MeshToonMaterial({
    color: new Color(desc.color ?? '#ffffff'),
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
  const wind = windScale ? windPatch(windScale) : null;
  applyLighting(mat, {
    // Faded materials get their own program (key suffix -fade, defines.OM_FADE): only they contain the discard.
    key: `om-lit${windScale ? '-w' : ''}${desc.foliage ? '-f' : ''}`,
    lit,
    uniforms: wind ? wind.uniforms : {},
    vertex: wind ? wind.vertex : [],
    fragment: desc.foliage ? FOLIAGE_PATCH : [],
    fade: lit.fadeFar > 0,
  });

  // Matching depth material so shadows follow the wind and the cut-outs.
  if (windScale) {
    const dkey = `${windScale}|${desc.alpha || ''}|${mat.alphaTest}`;
    let depth = _depthCache.get(dkey);
    if (!depth) {
      depth = new MeshDepthMaterial();
      if (desc.alpha) { depth.map = mat.map; depth.alphaTest = mat.alphaTest; }
      patchWind(depth, windScale);
      _depthCache.set(dkey, depth);
    }
    mat.userData.depthMaterial = depth;
  }
  mat.userData.desc = desc;
  mat.userData.features = { vertexColors: !!features.vertexColors, wind: !!features.wind, category: features.category };
  _cache.set(key, mat);
  return mat;
}

/**
 * Same material with a screen-door fade at `fadeFar` metres. The faded variant compiles its own program
 * (defines.OM_FADE, cache key suffix -fade): the fade's discard never reaches the other programs.
 */
export function fadedMaterial(material, fadeFar) {
  const desc = material.userData.desc;
  if (!desc || desc.fade === false || !fadeFar) return material;
  return makeMaterial(desc, { ...material.userData.features, fadeFar });
}

/**
 * Give stock MeshToonMaterials found under `root` (e.g. a plain ground disc) the openmap
 * lighting. Materials are flagged once adopted. It traverses `root`: call it after building and
 * for objects added later, not every frame (Environment adopts what is added to its scene).
 */
export function adoptMaterials(root) {
  const soft = ramps().soft;
  root.traverse((o) => {
    const m = o.material;
    if (!m || Array.isArray(m) || !m.isMeshToonMaterial || m.userData.omLit || m.userData.omSkip) return;
    const isSoft = m.gradientMap === soft;
    m.gradientMap = null;
    applyLighting(m, {
      key: 'om-adopted',
      lit: litSettings({ soft: isSoft, detail: 'none', rim: 0 }),
    });
  });
}

export function disposeMaterials() {
  for (const m of _cache.values()) m.dispose();
  _cache.clear();
  for (const m of _depthCache.values()) m.dispose();
  _depthCache.clear();
}
