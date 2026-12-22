// Shadow-only geometry and materials: what a shadow pass needs of a model and nothing else.
//
// casterParts() turns the parts of a model into as few draws as possible (one for everything solid, one per
// cut-out texture) with position, wind weight and, for cut-outs, uv. Vertices that only differ in normal,
// colour or material are shared (logs and rocks run the vertex shader up to four times less).
//
// casterMaterial() is a raw depth-only program with the wind of the lit materials. A caster mesh uses it both
// as `material` and as `customDepthMaterial`: renderer.compile() then builds exactly the program the shadow
// pass draws with (raw programs do not depend on lights or the target's colour space) and never a colour one.
import { BackSide, BufferAttribute, BufferGeometry, DoubleSide, GLSL3, RawShaderMaterial } from 'three';
import { alphaTexture, WIND_PARS, WIND_UNIFORMS, windUniforms } from './materials.js';

const VERT = /* glsl */ `
#define attribute in
precision highp float;
precision highp int;
uniform mat4 projectionMatrix, viewMatrix, modelMatrix;
in vec3 position;
in mat4 instanceMatrix;
#ifdef OM_CASTER_WIND
${WIND_UNIFORMS}
${WIND_PARS}
#endif
#ifdef OM_CASTER_CUTOUT
in vec2 uv;
out vec2 vUv;
#endif
void main() {
  vec4 p = modelMatrix * instanceMatrix * vec4(position, 1.0);
  #ifdef OM_CASTER_WIND
    p.xyz += omWindOffset(p.xyz, wind);
  #endif
  #ifdef OM_CASTER_CUTOUT
    vUv = uv;
  #endif
  gl_Position = projectionMatrix * viewMatrix * p;
}`;

const FRAG = /* glsl */ `
precision highp float;
#ifdef OM_CASTER_CUTOUT
uniform sampler2D uCutout;
uniform float uCutoff;
in vec2 vUv;
#endif
out vec4 omDepth;
void main() {
  #ifdef OM_CASTER_CUTOUT
    if (texture(uCutout, vUv).a < uCutoff) discard;
  #endif
  omDepth = vec4(1.0);
}`;

const _materials = new Map();

/** Depth-only material: { double: both sides, alpha: cut-out texture kind, alphaTest, wind: has wind weights }. */
export function casterMaterial({ double = false, alpha = null, alphaTest = 0.5, wind = false } = {}) {
  const key = `${double}|${alpha}|${alpha ? alphaTest : 0}|${wind}`;
  let m = _materials.get(key);
  if (m) return m;
  // Closed models cast with their back faces, as three does for single-sided materials. shadowSide is set
  // because the shadow pass derives `side` from it and here writes into the same material.
  const side = double ? DoubleSide : BackSide;
  m = new RawShaderMaterial({
    name: 'om-caster', glslVersion: GLSL3, vertexShader: VERT, fragmentShader: FRAG, side, shadowSide: side,
    defines: { ...(wind ? { OM_CASTER_WIND: '' } : null), ...(alpha ? { OM_CASTER_CUTOUT: '' } : null) },
    uniforms: {
      ...(wind ? { ...windUniforms, uWindScale: { value: 1 } } : null), // the multiplier is baked into the weights
      ...(alpha ? { uCutout: { value: alphaTexture(alpha) }, uCutoff: { value: alphaTest } } : null),
    },
  });
  _materials.set(key, m);
  return m;
}

const windOf = (part) => (part.geometry.attributes.wind && part.material.userData.windScale) || 0;
const _parts = new WeakMap(); // part list -> { key: merged parts }

/** [{ geometry, material }] that cast the shadow of `parts` (assetParts); cached per part list and `key`. */
export function casterParts(parts, keep = () => true, key = '') {
  let cached = _parts.get(parts);
  if (!cached) _parts.set(parts, (cached = {}));
  if (cached[key]) return cached[key];
  const groups = new Map();
  for (const part of parts) {
    if (!keep(part)) continue;
    const { desc, material } = part;
    const o = { double: desc.side === 'double', alpha: desc.alpha ?? null, alphaTest: material.alphaTest };
    const id = `${o.double}|${o.alpha}|${o.alphaTest}`;
    if (!groups.has(id)) groups.set(id, { ...o, parts: [] });
    groups.get(id).parts.push(part);
  }
  return (cached[key] = [...groups.values()].map((g) => {
    const wind = g.parts.some((p) => windOf(p) > 0);
    return { geometry: mergeCasters(g.parts, wind, !!g.alpha), material: casterMaterial({ ...g, wind }) };
  }));
}

/** One indexed geometry with position (+ wind, + uv) of all parts; equal vertices are shared. */
function mergeCasters(parts, wind, uv) {
  const stride = 3 + (wind ? 1 : 0) + (uv ? 2 : 0);
  let max = 0, corners = 0;
  for (const { geometry: g } of parts) { max += g.attributes.position.count; corners += g.index ? g.index.count : g.attributes.position.count; }
  const data = new Float32Array(max * stride), bits = new Uint32Array(data.buffer);
  const index = new Uint32Array(corners);
  const table = new Int32Array(2 ** Math.ceil(Math.log2(max * 2 + 2))).fill(-1), mask = table.length - 1;
  let n = 0, corner = 0;
  for (const part of parts) {
    const { position, wind: weight, uv: tex } = part.geometry.attributes, scale = windOf(part);
    const map = new Uint32Array(position.count);
    for (let i = 0; i < position.count; i++) {
      const o = n * stride;
      // + 0 turns -0 into 0, so equal positions have equal bits.
      data[o] = position.getX(i) + 0; data[o + 1] = position.getY(i) + 0; data[o + 2] = position.getZ(i) + 0;
      if (wind) data[o + 3] = scale ? weight.getX(i) * scale : 0;
      if (uv) { data[o + stride - 2] = tex.getX(i); data[o + stride - 1] = tex.getY(i); }
      let h = 2166136261;
      for (let k = 0; k < stride; k++) h = Math.imul(h ^ bits[o + k], 16777619) ^ (h >>> 15);
      for (h &= mask; ; h = (h + 1) & mask) {
        const j = table[h];
        if (j < 0) { table[h] = n; map[i] = n++; break; }
        let same = true;
        for (let k = 0; same && k < stride; k++) same = bits[j * stride + k] === bits[o + k];
        if (same) { map[i] = j; break; }
      }
    }
    const idx = part.geometry.index;
    const count = idx ? idx.count : position.count;
    for (let i = 0; i < count; i++) index[corner++] = map[idx ? idx.getX(i) : i];
  }
  const pick = (from, size) => {
    const a = new Float32Array(n * size);
    for (let i = 0; i < n; i++) for (let k = 0; k < size; k++) a[i * size + k] = data[i * stride + from + k];
    return new BufferAttribute(a, size);
  };
  const g = new BufferGeometry();
  g.setAttribute('position', pick(0, 3));
  if (wind) g.setAttribute('wind', pick(3, 1));
  if (uv) g.setAttribute('uv', pick(stride - 2, 2));
  g.setIndex(new BufferAttribute(n <= 65535 ? Uint16Array.from(index) : index, 1));
  return g;
}
