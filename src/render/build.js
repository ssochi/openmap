// Turning PolyMesh models into renderable three.js objects.
//
// Parts are stored in a compact vertex format. The GPU decodes every attribute (normalised integers,
// half floats), so shaders read the same vec3 / float values as from Float32 data. Every per-vertex
// stride is a multiple of 4 bytes (back ends that need aligned strides do not have to copy):
//
//   attribute  storage                                                            bytes per vertex
//   position   Float32Array, itemSize 3 (exact)                                    12
//   normal     Int8Array (x, y, z, 0), itemSize 4, normalised (snorm8)               4
//   color      Uint16Array (r, g, b, wind) in one InterleavedBuffer of stride 4,     8
//              normalised (unorm16): color = itemSize 3 at offset 0,
//   wind       wind = itemSize 1 at offset 3 (stride 2, offset 0 without colours)
//   uv         Float16BufferAttribute (IEEE half bits in a Uint16Array), itemSize 2   4
//              - only when the part's material samples a texture
//   index      Uint16Array (Uint32Array above 65,535 vertices)
//
// = 24 B per vertex, 28 B with uv (36-48 B as Float32). 8-bit colours would band dark AO gradients;
// unorm16 steps are 1.5e-5. Values above 1 (bright vertex colours, strong wind weights) are stored
// divided by a power of two, geometry.userData.colorScale / windScale, that partMaterial() folds into
// the material colour / wind multiplier, so the product the shader computes is unchanged.
import {
  BufferAttribute, BufferGeometry, Color, DataUtils, Float16BufferAttribute, Group, InstancedMesh,
  InterleavedBuffer, InterleavedBufferAttribute, Mesh,
} from 'three';
import { PolyMesh } from '../modeler/PolyMesh.js';
import { makeMaterial } from './materials.js';

const snorm8 = (v) => Math.max(-127, Math.min(127, Math.round(v * 127)));
const unorm16 = (v) => Math.round(Math.min(1, Math.max(0, v)) * 65535);

/** Nearest IEEE half float (bits). three's DataUtils.toHalfFloat truncates the mantissa. */
function half(v) {
  let h = DataUtils.toHalfFloat(v);
  if ((h & 0x7c00) !== 0x7c00 && Math.abs(DataUtils.fromHalfFloat(h + 1) - v) < Math.abs(DataUtils.fromHalfFloat(h) - v)) h++;
  return h;
}

/** Smallest power of two >= max (1 when the values already fit 0..1). */
const fitScale = (max) => (max > 1 && Number.isFinite(max) ? 2 ** Math.ceil(Math.log2(max)) : 1);

/**
 * Convert a geometry (Float32 attributes, e.g. PolyMesh.toGeometry()) to the compact vertex format
 * above. Positions, groups and bounds are kept as they are; attributes other than normal / color /
 * wind / uv are kept unchanged. Compacting a compact geometry again gives the same data.
 */
export function compactGeometry(source) {
  const A = source.attributes;
  const n = A.position.count;
  const g = new BufferGeometry();
  g.name = source.name;
  g.userData = { ...source.userData };
  delete g.userData.colorScale;
  delete g.userData.windScale;
  g.setAttribute('position', A.position);

  const nrm = A.normal?.itemSize >= 3 ? A.normal : null;
  if (nrm) {
    const q = new Int8Array(n * 4);
    for (let i = 0, k = 0; i < n; i++, k += 4) {
      q[k] = snorm8(nrm.getX(i));
      q[k + 1] = snorm8(nrm.getY(i));
      q[k + 2] = snorm8(nrm.getZ(i));
    }
    g.setAttribute('normal', new BufferAttribute(q, 4, true));
  }

  // RGB colours and wind weights (an RGBA colour attribute is kept as it is).
  const col = A.color?.itemSize === 3 ? A.color : null, wind = A.wind?.itemSize === 1 ? A.wind : null;
  if (col || wind) {
    const cIn = source.userData.colorScale ?? 1, wIn = source.userData.windScale ?? 1;
    let cMax = 0, wMax = 0;
    if (col) for (let i = 0; i < n; i++) cMax = Math.max(cMax, col.getX(i), col.getY(i), col.getZ(i));
    if (wind) for (let i = 0; i < n; i++) wMax = Math.max(wMax, wind.getX(i));
    const cs = fitScale(cMax * cIn), ws = fitScale(wMax * wIn);
    const kc = cIn / cs, kw = wIn / ws;
    // r, g, b, wind (or r, g, b, 0) - or wind, 0 without colours: 4-byte strides either way.
    const lanes = col ? 4 : 2, w = col ? 3 : 0;
    const q = new Uint16Array(n * lanes);
    for (let i = 0, k = 0; i < n; i++, k += lanes) {
      if (col) {
        q[k] = unorm16(col.getX(i) * kc);
        q[k + 1] = unorm16(col.getY(i) * kc);
        q[k + 2] = unorm16(col.getZ(i) * kc);
      }
      if (wind) q[k + w] = unorm16(wind.getX(i) * kw);
    }
    const buffer = new InterleavedBuffer(q, lanes);
    if (col) g.setAttribute('color', new InterleavedBufferAttribute(buffer, 3, 0, true));
    if (wind) g.setAttribute('wind', new InterleavedBufferAttribute(buffer, 1, w, true));
    if (col && cs !== 1) g.userData.colorScale = cs;
    if (wind && ws !== 1) g.userData.windScale = ws;
  }

  const uv = A.uv?.itemSize === 2 ? A.uv : null;
  if (uv) {
    const a = new Float16BufferAttribute(n * 2, 2);
    for (let i = 0, k = 0; i < n; i++, k += 2) {
      a.array[k] = half(uv.getX(i));
      a.array[k + 1] = half(uv.getY(i));
    }
    g.setAttribute('uv', a);
  }

  for (const name of Object.keys(A)) if (!g.hasAttribute(name)) g.setAttribute(name, A[name]);
  g.morphAttributes = source.morphAttributes;
  g.morphTargetsRelative = source.morphTargetsRelative;
  const index = source.index;
  if (index) g.setIndex(n <= 65535 && !(index.array instanceof Uint16Array) ? new BufferAttribute(Uint16Array.from(index.array), 1) : index);
  for (const gr of source.groups) g.addGroup(gr.start, gr.count, gr.materialIndex);
  g.setDrawRange(source.drawRange.start, source.drawRange.count);
  if (source.boundingBox) g.boundingBox = source.boundingBox.clone(); else g.computeBoundingBox();
  if (source.boundingSphere) g.boundingSphere = source.boundingSphere.clone(); else g.computeBoundingSphere();
  return g;
}

/**
 * Material for a part with this desc and (compact) geometry: makeMaterial() with the features the
 * geometry provides. A colour / wind scale of the compact format (geometry.userData.colorScale,
 * windScale) is folded into the material colour / wind multiplier. Use this to rebuild parts from
 * stored geometry (asset packs) so they match polyToParts().
 */
export function partMaterial(desc, geometry, category = null) {
  const { colorScale = 1, windScale = 1 } = geometry.userData;
  let d = desc;
  // colorBase keeps the cache key exact (a Color serialises to a clamped hex).
  if (colorScale !== 1) d = { ...d, color: new Color(desc.color ?? '#ffffff').multiplyScalar(colorScale), colorScale, colorBase: desc.color ?? null };
  if (windScale !== 1) d = { ...d, wind: (desc.wind ?? 1) * windScale };
  return makeMaterial(d, { vertexColors: geometry.hasAttribute('color'), wind: geometry.hasAttribute('wind'), category });
}

// Texture slots that are looked up with the `uv` attribute.
const UV_TEXTURES = ['map', 'alphaMap', 'aoMap', 'bumpMap', 'normalMap', 'displacementMap', 'emissiveMap', 'lightMap', 'specularMap', 'roughnessMap', 'metalnessMap'];
const samplesUv = (m) => !!m && UV_TEXTURES.some((k) => m[k]?.isTexture === true);

/** GPU bytes of a geometry: vertex buffers (an interleaved buffer counted once), index, per vertex. */
export function geometryBytes(geometry) {
  const seen = new Set();
  let vertex = 0;
  for (const a of Object.values(geometry.attributes)) {
    const array = a.isInterleavedBufferAttribute ? a.data.array : a.array;
    if (seen.has(array)) continue;
    seen.add(array);
    vertex += array.byteLength;
  }
  const count = geometry.attributes.position?.count ?? 0;
  return { vertex, index: geometry.index ? geometry.index.array.byteLength : 0, perVertex: count ? vertex / count : 0 };
}

/**
 * Split a PolyMesh into one { geometry, material, desc } part per material slot.
 * Parts are what gets drawn: one draw call each (or one InstancedMesh each).
 * Geometry is in the compact vertex format (see the top of this file).
 */
export function polyToParts(poly) {
  const parts = [];
  const category = poly.name ? poly.name.split('.')[0] : null;
  poly.materials.forEach((desc, slot) => {
    const faces = poly.faces.filter((f) => f.mat === slot);
    if (faces.length === 0) return;
    const sub = new PolyMesh();
    sub.faces = faces;
    sub.autoSmoothAngle = poly.autoSmoothAngle;
    const source = sub.toGeometry();
    source.clearGroups();
    const geometry = compactGeometry(source);
    const material = partMaterial(desc, geometry, category);
    // UVs only feed texture lookups: parts whose material samples no texture do not carry them.
    if (geometry.hasAttribute('uv') && !samplesUv(material) && !samplesUv(material.userData.depthMaterial)) geometry.deleteAttribute('uv');
    parts.push({ geometry, material, desc });
  });
  return parts;
}

function setup(mesh, part, opts) {
  mesh.castShadow = opts.castShadow ?? (part.desc.castShadow !== false);
  mesh.receiveShadow = opts.receiveShadow ?? true;
  if (part.material.userData.depthMaterial) mesh.customDepthMaterial = part.material.userData.depthMaterial;
  return mesh;
}

/** PolyMesh -> THREE.Group with one Mesh per material. */
export function polyToObject(poly, opts = {}) {
  const group = new Group();
  group.name = poly.name || '';
  for (const part of polyToParts(poly)) group.add(setup(new Mesh(part.geometry, part.material), part, opts));
  return group;
}

/** PolyMesh parts -> one InstancedMesh per material, sharing `matrices` (Matrix4[]). */
export function partsToInstanced(parts, matrices, opts = {}) {
  const group = new Group();
  for (const part of parts) {
    const im = new InstancedMesh(part.geometry, part.material, matrices.length);
    for (let i = 0; i < matrices.length; i++) im.setMatrixAt(i, matrices[i]);
    im.instanceMatrix.needsUpdate = true;
    im.computeBoundingSphere();
    im.computeBoundingBox();
    group.add(setup(im, part, opts));
  }
  return group;
}
