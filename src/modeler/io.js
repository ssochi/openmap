// Import / export: glTF 2.0 (GLB and .gltf with embedded data), Wavefront OBJ (import),
// PLY (ASCII + binary little-endian) and binary STL. Pure JavaScript: runs in Node and in
// the browser without a DOM, so models round-trip with Blender from scripts and tests.
//
//   const bytes = mesh.toGLB();                                    // Uint8Array (.glb)
//   const glb = toGLB([{ name: 'tree', mesh: a }, { name: 'rock', mesh: b, matrix }]);
//   const m = fromGLB(bytes, { quads: true });                     // PolyMesh (or { meshes })
//   const m2 = fromOBJ(objText, { mtl: mtlText });
//   const ply = toPLY(mesh, { binary: true }), stl = toSTL(mesh);
//
// Coordinates: glTF, OBJ (as Blender writes it by default) and our meshes are all Y-up,
// metres, so nothing is converted. Colours: vertex colours and material colours are stored
// linear in a PolyMesh (three.js Color); glTF wants linear, OBJ / PLY / MTL display sRGB.
import { Color, LinearSRGBColorSpace, Matrix4, Quaternion, SRGBColorSpace, Vector3 } from 'three';
import { PolyMesh, Vert, triangulateFace } from './PolyMesh.js';

const _v = new Vector3();
const _w = new Vector3();
const _n = new Vector3();

// =================================================================== helpers

const enc = new TextEncoder();
const dec = new TextDecoder();

function toBytes(data) {
  if (data instanceof Uint8Array) return data;
  if (data instanceof ArrayBuffer) return new Uint8Array(data);
  if (ArrayBuffer.isView(data)) return new Uint8Array(data.buffer, data.byteOffset, data.byteLength);
  throw new Error('expected an ArrayBuffer or Uint8Array');
}

const B64 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
function base64Encode(bytes) {
  let out = '';
  for (let i = 0; i < bytes.length; i += 3) {
    const a = bytes[i], b = bytes[i + 1] ?? 0, c = bytes[i + 2] ?? 0;
    const n = (a << 16) | (b << 8) | c;
    out += B64[(n >> 18) & 63] + B64[(n >> 12) & 63] + (i + 1 < bytes.length ? B64[(n >> 6) & 63] : '=') + (i + 2 < bytes.length ? B64[n & 63] : '=');
  }
  return out;
}
function base64Decode(str) {
  const clean = str.replace(/[^A-Za-z0-9+/]/g, '');
  const out = new Uint8Array(Math.floor((clean.length * 3) / 4));
  let o = 0;
  for (let i = 0; i < clean.length; i += 4) {
    const n = (B64.indexOf(clean[i]) << 18) | (B64.indexOf(clean[i + 1]) << 12) |
      ((clean[i + 2] ? B64.indexOf(clean[i + 2]) : 0) << 6) | (clean[i + 3] ? B64.indexOf(clean[i + 3]) : 0);
    if (o < out.length) out[o++] = (n >> 16) & 255;
    if (o < out.length) out[o++] = (n >> 8) & 255;
    if (o < out.length) out[o++] = n & 255;
  }
  return out;
}

/** Linear [r,g,b] of a descriptor colour (hex string etc.), or null. */
function linearRGB(c) {
  if (c === undefined || c === null) return null;
  const col = new Color(c);
  return [col.r, col.g, col.b];
}
/** '#rrggbb' (sRGB) from linear components. */
const hexFromLinear = (r, g, b) => '#' + new Color().setRGB(r, g, b, LinearSRGBColorSpace).getHexString();
/** '#rrggbb' from display (sRGB) components, as found in MTL files. */
const hexFromSRGB = (r, g, b) => '#' + new Color().setRGB(r, g, b, SRGBColorSpace).getHexString();

/** Normalise toGLB/toPLY inputs to [{ name, mesh, matrix }]. */
function entries(input, fallback = 'mesh') {
  const list = Array.isArray(input) ? input : [input];
  return list.map((e, i) => {
    if (e instanceof PolyMesh) return { name: e.name || (list.length > 1 ? `${fallback}.${i}` : fallback), mesh: e, matrix: null };
    return { name: e.name || e.mesh.name || `${fallback}.${i}`, mesh: e.mesh, matrix: e.matrix || null };
  });
}

// ============================================================= glTF export

const GL = { FLOAT: 5126, U8: 5121, U16: 5123, U32: 5125, ARRAY_BUFFER: 34962, ELEMENT_ARRAY_BUFFER: 34963 };

/** glTF material from an openmap material descriptor (see render/materials.js). */
function gltfMaterial(desc, index) {
  const base = linearRGB(desc.color) || [1, 1, 1];
  const mat = {
    name: desc.name || `mat${index}`,
    pbrMetallicRoughness: { baseColorFactor: [...base, desc.opacity ?? 1], metallicFactor: 0, roughnessFactor: 1 },
    extras: { openmap: desc },
  };
  if (desc.emissive) {
    const e = linearRGB(desc.emissive).map((x) => x * (desc.emissiveIntensity ?? 1));
    const peak = Math.max(...e);
    if (peak > 1) {
      mat.emissiveFactor = e.map((x) => x / peak);
      mat.extensions = { KHR_materials_emissive_strength: { emissiveStrength: peak } };
    } else mat.emissiveFactor = e;
  }
  if (desc.side === 'double' || desc.alpha || desc.foliage) mat.doubleSided = true;
  if (desc.alpha) { mat.alphaMode = 'MASK'; mat.alphaCutoff = desc.alphaTest ?? 0.5; }
  else if (desc.opacity !== undefined && desc.opacity < 1) mat.alphaMode = 'BLEND';
  return mat;
}

/**
 * Build the glTF JSON and binary payload. Returns { json, bin }.
 * input: PolyMesh | PolyMesh[] | [{ name, mesh, matrix: Matrix4 }]
 * opts: { name: scene name, yUp: true (false = the meshes are Z-up; a root node turns them Y-up),
 *         extras: object stored on the scene }
 */
function buildGLTF(input, { name = 'openmap', yUp = true, extras = null } = {}) {
  const list = entries(input);
  const json = {
    asset: { version: '2.0', generator: 'openmap modeler' },
    scene: 0,
    scenes: [{ name, nodes: [] }],
    nodes: [], meshes: [], materials: [], accessors: [], bufferViews: [], buffers: [],
  };
  if (extras) json.scenes[0].extras = extras;
  const chunks = [];
  let byteLength = 0;
  const view = (typed, target) => {
    const bytes = new Uint8Array(typed.buffer, typed.byteOffset, typed.byteLength);
    const pad = (4 - (byteLength % 4)) % 4;
    if (pad) { chunks.push(new Uint8Array(pad)); byteLength += pad; }
    json.bufferViews.push({ buffer: 0, byteOffset: byteLength, byteLength: bytes.length, target });
    chunks.push(bytes);
    byteLength += bytes.length;
    return json.bufferViews.length - 1;
  };
  const accessor = (typed, type, componentType, target, extra = {}) => {
    const count = typed.length / { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4 }[type];
    json.accessors.push({ bufferView: view(typed, target), componentType, count, type, ...extra });
    return json.accessors.length - 1;
  };
  const matIndex = new Map(); // JSON key -> glTF material index
  const material = (desc) => {
    const key = JSON.stringify(desc || {});
    if (!matIndex.has(key)) {
      matIndex.set(key, json.materials.length);
      json.materials.push(gltfMaterial(desc || {}, json.materials.length));
    }
    return matIndex.get(key);
  };

  const meshIndex = new Map(); // PolyMesh -> glTF mesh index
  const exportMesh = (mesh, meshName) => {
    if (meshIndex.has(mesh)) return meshIndex.get(mesh);
    const g = mesh.toGeometry();
    const pos = g.attributes.position.array, nor = g.attributes.normal.array;
    const uv = g.attributes.uv?.array, col = g.attributes.color?.array, wind = g.attributes.wind?.array;
    const index = g.index.array;
    const primitives = [];
    for (const group of g.groups) {
      if (!group.count) continue;
      // Compact the vertices this material group uses.
      const remap = new Map();
      const idx = [];
      for (let i = group.start; i < group.start + group.count; i++) {
        const o = index[i];
        let k = remap.get(o);
        if (k === undefined) remap.set(o, (k = remap.size));
        idx.push(k);
      }
      const n = remap.size;
      const P = new Float32Array(n * 3), N = new Float32Array(n * 3);
      const T = uv ? new Float32Array(n * 2) : null, C = col ? new Float32Array(n * 3) : null, W = wind ? new Float32Array(n) : null;
      const min = [Infinity, Infinity, Infinity], max = [-Infinity, -Infinity, -Infinity];
      for (const [o, k] of remap) {
        for (let c = 0; c < 3; c++) {
          const p = (P[k * 3 + c] = pos[o * 3 + c]);
          if (p < min[c]) min[c] = p;
          if (p > max[c]) max[c] = p;
          N[k * 3 + c] = nor[o * 3 + c];
          if (C) C[k * 3 + c] = col[o * 3 + c];
        }
        // glTF puts the UV origin top-left: v' = 1 - v (Blender flips it back on import).
        if (T) { T[k * 2] = uv[o * 2]; T[k * 2 + 1] = 1 - uv[o * 2 + 1]; }
        if (W) W[k] = wind[o];
      }
      // Re-normalise in float32 (validators reject normals that are not unit length).
      for (let k = 0; k < n; k++) {
        const x = N[k * 3], y = N[k * 3 + 1], z = N[k * 3 + 2];
        const l = Math.hypot(x, y, z) || 1;
        if (l === 1 && x === 0 && y === 0 && z === 0) N[k * 3 + 1] = 1;
        else { N[k * 3] = x / l; N[k * 3 + 1] = y / l; N[k * 3 + 2] = z / l; }
      }
      const attributes = {
        POSITION: accessor(P, 'VEC3', GL.FLOAT, GL.ARRAY_BUFFER, { min, max }),
        NORMAL: accessor(N, 'VEC3', GL.FLOAT, GL.ARRAY_BUFFER),
      };
      if (T) attributes.TEXCOORD_0 = accessor(T, 'VEC2', GL.FLOAT, GL.ARRAY_BUFFER);
      if (C) attributes.COLOR_0 = accessor(C, 'VEC3', GL.FLOAT, GL.ARRAY_BUFFER);
      if (W) attributes._WIND = accessor(W, 'SCALAR', GL.FLOAT, GL.ARRAY_BUFFER);
      const I = n > 65535 ? new Uint32Array(idx) : new Uint16Array(idx);
      const indices = accessor(I, 'SCALAR', n > 65535 ? GL.U32 : GL.U16, GL.ELEMENT_ARRAY_BUFFER);
      primitives.push({ attributes, indices, material: material(mesh.materials[group.materialIndex]), mode: 4 });
    }
    g.dispose();
    const out = { name: meshName, primitives };
    if (mesh.autoSmoothAngle !== null) out.extras = { openmap: { autoSmoothAngle: mesh.autoSmoothAngle } };
    json.meshes.push(out);
    meshIndex.set(mesh, json.meshes.length - 1);
    return json.meshes.length - 1;
  };

  let parent = json.scenes[0].nodes;
  if (!yUp) {
    // Z-up input: one root node rotating -90 degrees about X maps +Z to +Y.
    json.nodes.push({ name: 'Z-up', rotation: [-Math.SQRT1_2, 0, 0, Math.SQRT1_2], children: [] });
    parent.push(0);
    parent = json.nodes[0].children;
  }
  for (const e of list) {
    const node = { name: e.name };
    if (e.mesh.faces.length) node.mesh = exportMesh(e.mesh, e.name);
    if (e.matrix && !e.matrix.equals(new Matrix4())) node.matrix = [...e.matrix.elements];
    json.nodes.push(node);
    parent.push(json.nodes.length - 1);
  }
  for (const k of ['meshes', 'materials', 'accessors', 'bufferViews']) if (!json[k].length) delete json[k];
  const pad = (4 - (byteLength % 4)) % 4;
  if (pad) { chunks.push(new Uint8Array(pad)); byteLength += pad; }
  const bin = new Uint8Array(byteLength);
  let o = 0;
  for (const c of chunks) { bin.set(c, o); o += c.length; }
  if (byteLength) json.buffers.push({ byteLength });
  else delete json.buffers;
  return { json, bin };
}

/**
 * Export one or several meshes to a binary glTF 2.0 file (.glb). Returns a Uint8Array.
 *   toGLB(mesh) | toGLB([meshA, meshB]) | toGLB([{ name, mesh, matrix }], { name: 'scene' })
 * One primitive per material slot with POSITION, NORMAL (split normals as toGeometry() bakes
 * them: smooth / flat / auto-smooth / sharp edges / custom), TEXCOORD_0, COLOR_0 (linear vertex
 * or face colours), _WIND. Materials become pbrMetallicRoughness (base colour, emissive,
 * double sided, MASK for cut-outs, BLEND for opacity < 1) and keep the descriptor in
 * extras.openmap, so fromGLB() restores it exactly. A mesh used by several entries is stored once.
 */
export function toGLB(input, opts = {}) {
  const { json, bin } = buildGLTF(input, opts);
  if (json.buffers) json.buffers[0].byteLength = bin.length;
  let text = enc.encode(JSON.stringify(json));
  const jsonPad = (4 - (text.length % 4)) % 4;
  const jsonLen = text.length + jsonPad;
  const total = 12 + 8 + jsonLen + (bin.length ? 8 + bin.length : 0);
  const out = new Uint8Array(total);
  const dv = new DataView(out.buffer);
  dv.setUint32(0, 0x46546c67, true); // 'glTF'
  dv.setUint32(4, 2, true);
  dv.setUint32(8, total, true);
  dv.setUint32(12, jsonLen, true);
  dv.setUint32(16, 0x4e4f534a, true); // 'JSON'
  out.set(text, 20);
  out.fill(0x20, 20 + text.length, 20 + jsonLen);
  if (bin.length) {
    dv.setUint32(20 + jsonLen, bin.length, true);
    dv.setUint32(24 + jsonLen, 0x004e4942, true); // 'BIN\0'
    out.set(bin, 28 + jsonLen);
  }
  text = null;
  return out;
}

/** Same as toGLB but returns a .gltf JSON object (buffer embedded as a base64 data URI). */
export function toGLTF(input, opts = {}) {
  const { json, bin } = buildGLTF(input, opts);
  if (json.buffers) json.buffers[0].uri = 'data:application/octet-stream;base64,' + base64Encode(bin);
  return json;
}

PolyMesh.prototype.toGLB = function (opts = {}) {
  return toGLB({ name: opts.name || this.name || 'mesh', mesh: this }, opts);
};

// ============================================================= glTF import

const COMPONENTS = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4, MAT2: 4, MAT3: 9, MAT4: 16 };
const READERS = {
  5120: ['getInt8', 1, 127], 5121: ['getUint8', 1, 255], 5122: ['getInt16', 2, 32767],
  5123: ['getUint16', 2, 65535], 5125: ['getUint32', 4, 0], 5126: ['getFloat32', 4, 0],
};

/** Parse a GLB / glTF payload into { json, buffers: Uint8Array[] }. */
function parseGLTF(data, resources = {}) {
  let json, bin = null;
  if (typeof data === 'string') json = JSON.parse(data);
  else if (data && !ArrayBuffer.isView(data) && !(data instanceof ArrayBuffer)) json = data;
  else {
    const bytes = toBytes(data);
    const dv = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    if (dv.getUint32(0, true) !== 0x46546c67) json = JSON.parse(dec.decode(bytes)); // plain .gltf text
    else {
      if (dv.getUint32(4, true) !== 2) throw new Error('fromGLB: only glTF 2.0 is supported');
      const total = Math.min(dv.getUint32(8, true), bytes.length);
      for (let o = 12; o + 8 <= total;) {
        const len = dv.getUint32(o, true), type = dv.getUint32(o + 4, true);
        const chunk = bytes.subarray(o + 8, o + 8 + len);
        if (type === 0x4e4f534a) json = JSON.parse(dec.decode(chunk));
        else if (type === 0x004e4942 && !bin) bin = chunk;
        o += 8 + len + ((4 - (len % 4)) % 4);
      }
    }
  }
  if (!json) throw new Error('fromGLB: no JSON chunk');
  for (const ext of json.extensionsRequired || []) {
    if (!['KHR_mesh_quantization', 'KHR_materials_emissive_strength'].includes(ext)) throw new Error(`fromGLB: required extension ${ext} is not supported`);
  }
  const buffers = (json.buffers || []).map((b, i) => {
    if (b.uri === undefined) return bin;
    if (b.uri.startsWith('data:')) return base64Decode(b.uri.slice(b.uri.indexOf(',') + 1));
    const r = resources[b.uri] ?? resources[i];
    if (!r) throw new Error(`fromGLB: external buffer "${b.uri}" - pass it in opts.resources`);
    return toBytes(r);
  });
  return { json, buffers };
}

/** Read an accessor into a flat Float64Array / Uint32Array (normalised integers become 0..1). */
function readAccessor(gltf, index) {
  const acc = gltf.json.accessors[index];
  const nc = COMPONENTS[acc.type];
  const out = new Float64Array(acc.count * nc);
  if (acc.bufferView !== undefined) {
    const bv = gltf.json.bufferViews[acc.bufferView];
    const buf = gltf.buffers[bv.buffer];
    const [fn, size, norm] = READERS[acc.componentType];
    const stride = bv.byteStride || size * nc;
    const dv = new DataView(buf.buffer, buf.byteOffset + (bv.byteOffset || 0) + (acc.byteOffset || 0));
    for (let i = 0; i < acc.count; i++) {
      for (let c = 0; c < nc; c++) {
        let x = dv[fn](i * stride + c * size, true);
        if (acc.normalized && norm) x = Math.max(x / norm, -1);
        out[i * nc + c] = x;
      }
    }
  }
  if (acc.sparse) {
    const s = acc.sparse;
    const idx = readRaw(gltf, s.indices.bufferView, s.indices.byteOffset, s.indices.componentType, s.count, 1);
    const val = readRaw(gltf, s.values.bufferView, s.values.byteOffset, acc.componentType, s.count, nc, acc.normalized);
    for (let i = 0; i < s.count; i++) for (let c = 0; c < nc; c++) out[idx[i] * nc + c] = val[i * nc + c];
  }
  return { data: out, nc, count: acc.count };
}
function readRaw(gltf, bvIndex, offset = 0, componentType, count, nc, normalized = false) {
  const bv = gltf.json.bufferViews[bvIndex];
  const buf = gltf.buffers[bv.buffer];
  const [fn, size, norm] = READERS[componentType];
  const dv = new DataView(buf.buffer, buf.byteOffset + (bv.byteOffset || 0) + offset);
  const out = new Float64Array(count * nc);
  for (let i = 0; i < count * nc; i++) {
    let x = dv[fn](i * size, true);
    if (normalized && norm) x = Math.max(x / norm, -1);
    out[i] = x;
  }
  return out;
}

/** Material descriptor from a glTF material (extras.openmap wins when present). */
function descriptorFrom(mat) {
  if (!mat) return {};
  if (mat.extras?.openmap) return { ...mat.extras.openmap };
  const desc = {};
  const pbr = mat.pbrMetallicRoughness || {};
  const f = pbr.baseColorFactor || [1, 1, 1, 1];
  const hex = hexFromLinear(f[0], f[1], f[2]);
  if (hex !== '#ffffff') desc.color = hex;
  if (mat.alphaMode === 'BLEND' && f[3] < 1) desc.opacity = Number(f[3].toFixed(4));
  if (mat.doubleSided) desc.side = 'double';
  const e = mat.emissiveFactor;
  if (e && (e[0] || e[1] || e[2])) {
    desc.emissive = hexFromLinear(e[0], e[1], e[2]);
    const s = mat.extensions?.KHR_materials_emissive_strength?.emissiveStrength;
    if (s && s !== 1) desc.emissiveIntensity = s;
  }
  if (mat.name) desc.name = mat.name;
  return desc;
}

function nodeMatrix(node) {
  const m = new Matrix4();
  if (node.matrix) return m.fromArray(node.matrix);
  const t = node.translation || [0, 0, 0], r = node.rotation || [0, 0, 0, 1], s = node.scale || [1, 1, 1];
  return m.compose(new Vector3(...t), new Quaternion(...r), new Vector3(...s));
}

/**
 * Collects triangles / polygons with per-corner attributes and welds them into a PolyMesh.
 * Vertices are welded by position (so glTF / PLY / STL seams close up again); UVs stay per
 * corner, colours that differ per corner become face colours where possible.
 */
class MeshBuilder {
  constructor({ weld = true } = {}) {
    this.mesh = new PolyMesh();
    this.weld = weld;
    this.map = new Map();
    this.cornerNormals = new Map(); // Face -> Vector3[]
    this.cornerColors = new Map(); // Face -> Color[]
  }

  vert(x, y, z, uid) {
    const key = this.weld ? `${Math.round(x * 1e6)}_${Math.round(y * 1e6)}_${Math.round(z * 1e6)}` : uid;
    let v = this.map.get(key);
    if (!v) this.map.set(key, (v = new Vert(new Vector3(x, y, z))));
    return v;
  }

  face(verts, { uv = null, normals = null, colors = null, mat = 0, smooth = false } = {}) {
    // Drop degenerate corners (welding can collapse an edge).
    for (let k = 0; k < verts.length && verts.length > 2; k++) {
      if (verts[k] === verts[(k + 1) % verts.length]) {
        verts.splice(k, 1); uv?.splice(k, 1); normals?.splice(k, 1); colors?.splice(k, 1); k--;
      }
    }
    if (verts.length < 3 || new Set(verts).size !== verts.length) return null;
    const f = this.mesh.addFace(verts, { mat, smooth, uv });
    if (normals) this.cornerNormals.set(f, normals);
    if (colors) this.cornerColors.set(f, colors);
    return f;
  }

  /** Resolve per-corner colours into vertex colours (+ face colours where corners disagree). */
  resolveColors() {
    if (!this.cornerColors.size) return;
    for (const [f, cols] of this.cornerColors) f.v.forEach((v, k) => { if (!v.col) v.col = cols[k].clone(); });
    const same = (a, b) => Math.abs(a.r - b.r) < 2e-3 && Math.abs(a.g - b.g) < 2e-3 && Math.abs(a.b - b.b) < 2e-3;
    for (const [f, cols] of this.cornerColors) {
      if (f.v.every((v, k) => same(v.col, cols[k]))) continue;
      if (cols.every((c) => same(c, cols[0]))) f.col = cols[0].clone(); // flat face colour
      // else: a gradient that conflicts with a neighbour - keep the shared vertex colour (lossy)
    }
  }

  finish({ normals = 'auto' } = {}) {
    this.resolveColors();
    if (this.cornerNormals.size && normals !== 'none') applyCornerNormals(this.mesh, this.cornerNormals, normals);
    return this.mesh;
  }
}

/**
 * Turn per-corner normals (as stored in glTF / OBJ files) back into Blender-style shading data:
 * faces whose corners all carry the face normal become flat, the rest smooth; an edge between
 * two smooth faces whose corner normals differ is marked sharp. mode 'auto' additionally keeps
 * custom normals (Vert.n) where the file's normals deviate > 10 degrees from the computed
 * ones (e.g. spherised foliage); 'custom' keeps every vertex normal that is consistent per vertex.
 */
function applyCornerNormals(mesh, cornerNormals, mode) {
  const fnorm = new Map();
  for (const f of mesh.faces) {
    const ns = cornerNormals.get(f);
    if (!ns) continue;
    const n = f.normal(new Vector3());
    fnorm.set(f, n);
    // Flat: every corner carries the same normal, close to the face's own (non-planar quads that
    // were triangulated on export carry the quad normal, a few degrees off the triangle's).
    const flat = ns.every((x) => x.dot(ns[0]) > 0.99995) && ns[0].dot(n) > 0.95;
    f.smooth = !flat;
  }
  const verts = mesh.verts();
  // Sharp edges between smooth faces.
  for (const e of mesh.edges().values()) {
    if (e.faces.length !== 2) continue;
    const [A, B] = e.faces;
    if (!A.f.smooth || !B.f.smooth) continue;
    const na = cornerNormals.get(A.f), nb = cornerNormals.get(B.f);
    if (!na || !nb) continue;
    let sharp = false;
    for (const v of [e.a, e.b]) {
      const ka = A.f.v.indexOf(v), kb = B.f.v.indexOf(v);
      if (na[ka].dot(nb[kb]) < 0.9999) sharp = true;
    }
    if (sharp) mesh.edgeInfo(e.a, e.b, true).sharp = true;
  }
  // Custom normals where the file's normals are per-vertex but differ from ours.
  const per = verts.map(() => null);
  const consistent = verts.map(() => true);
  for (const f of mesh.faces) {
    const ns = cornerNormals.get(f);
    if (!ns || !f.smooth) { for (const v of f.v) consistent[v.i] = false; continue; }
    f.v.forEach((v, k) => {
      if (!per[v.i]) per[v.i] = ns[k];
      else if (per[v.i].dot(ns[k]) < 0.9999) consistent[v.i] = false;
    });
  }
  const computed = mesh.vertexNormals();
  const limit = mode === 'custom' ? 1.1 : Math.cos((10 * Math.PI) / 180);
  verts.forEach((v, i) => {
    if (consistent[i] && per[i] && per[i].dot(computed[i]) < limit) v.n = per[i].clone().normalize();
  });
}

/**
 * Import a glTF 2.0 file (GLB bytes, .gltf text or parsed JSON with embedded buffers).
 * Returns a PolyMesh when the scene holds a single mesh node (node transform applied), else
 * { meshes: [{ name, mesh, matrix }], merged() } with meshes in local space and world matrices.
 * opts: { quads: false  merge triangle pairs back into quads (see trisToQuadsSimple),
 *         weld: true    weld vertices by position (glTF splits them at UV / normal seams),
 *         normals: 'auto' | 'custom' | 'none'  (see applyCornerNormals),
 *         merge: false  always return a single PolyMesh with all nodes joined in world space,
 *         resources: { uri: bytes } for external buffers }
 * Supports indexed and non-indexed TRIANGLES / TRIANGLE_STRIP / TRIANGLE_FAN, normalised and
 * quantised attributes, sparse accessors, TEXCOORD_0, COLOR_0 (RGB / RGBA), _WIND, materials.
 * Not supported: Draco / meshopt compression, morph targets, skins, textures (images ignored).
 */
export function fromGLB(data, opts = {}) {
  const { quads = false, weld = true, normals = 'auto', merge = false, resources } = opts;
  const gltf = parseGLTF(data, resources);
  const { json } = gltf;
  const descs = (json.materials || []).map(descriptorFrom);

  const buildMesh = (gmesh) => {
    const b = new MeshBuilder({ weld });
    let uid = 0;
    const slotOf = new Map();
    for (const prim of gmesh.primitives) {
      const mode = prim.mode ?? 4;
      if (mode < 4) continue; // points / lines
      const A = prim.attributes;
      if (A.POSITION === undefined) continue;
      const P = readAccessor(gltf, A.POSITION);
      const N = A.NORMAL !== undefined ? readAccessor(gltf, A.NORMAL) : null;
      const T = A.TEXCOORD_0 !== undefined ? readAccessor(gltf, A.TEXCOORD_0) : null;
      const C = A.COLOR_0 !== undefined ? readAccessor(gltf, A.COLOR_0) : null;
      const W = A._WIND !== undefined ? readAccessor(gltf, A._WIND) : null;
      const idx = prim.indices !== undefined ? readAccessor(gltf, prim.indices).data : Uint32Array.from({ length: P.count }, (_, i) => i);
      let mat = 0;
      const mi = prim.material ?? -1;
      if (!slotOf.has(mi)) slotOf.set(mi, b.mesh.materialSlot(mi >= 0 ? descs[mi] : {}));
      mat = slotOf.get(mi);
      const base = uid;
      uid += P.count;
      const vs = [];
      for (let i = 0; i < P.count; i++) {
        const v = b.vert(P.data[i * 3], P.data[i * 3 + 1], P.data[i * 3 + 2], base + i);
        if (W && W.data[i] > v.wind) v.wind = W.data[i];
        vs.push(v);
      }
      const tri = (i0, i1, i2) => {
        const ids = [i0, i1, i2];
        b.face(ids.map((i) => vs[i]), {
          mat,
          uv: T ? ids.map((i) => [T.data[i * 2], 1 - T.data[i * 2 + 1]]) : null,
          normals: N ? ids.map((i) => new Vector3(N.data[i * 3], N.data[i * 3 + 1], N.data[i * 3 + 2]).normalize()) : null,
          colors: C ? ids.map((i) => new Color(C.data[i * C.nc], C.data[i * C.nc + 1], C.data[i * C.nc + 2])) : null,
        });
      };
      if (mode === 4) for (let i = 0; i + 2 < idx.length; i += 3) tri(idx[i], idx[i + 1], idx[i + 2]);
      else if (mode === 5) for (let i = 0; i + 2 < idx.length; i++) (i % 2 ? tri(idx[i + 1], idx[i], idx[i + 2]) : tri(idx[i], idx[i + 1], idx[i + 2]));
      else if (mode === 6) for (let i = 1; i + 1 < idx.length; i++) tri(idx[0], idx[i], idx[i + 1]);
    }
    // Unused default slot: materialSlot() keeps slot 0 = {} when the first primitive had none.
    const mesh = b.finish({ normals });
    mesh.name = gmesh.name || '';
    const as = gmesh.extras?.openmap?.autoSmoothAngle;
    if (as !== undefined) mesh.autoSmoothAngle = as;
    if (quads) trisToQuadsSimple(mesh, typeof quads === 'object' ? quads : {});
    return mesh;
  };

  // Walk the scene graph.
  const found = [];
  const built = new Map();
  const visit = (ni, parentM) => {
    const node = json.nodes[ni];
    const m = parentM.clone().multiply(nodeMatrix(node));
    if (node.mesh !== undefined) {
      if (!built.has(node.mesh)) built.set(node.mesh, buildMesh(json.meshes[node.mesh]));
      found.push({ name: node.name || json.meshes[node.mesh].name || `mesh${node.mesh}`, mesh: built.get(node.mesh), matrix: m });
    }
    for (const c of node.children || []) visit(c, m);
  };
  if (json.nodes?.length) {
    let roots = json.scenes?.[json.scene ?? 0]?.nodes;
    if (!roots) {
      const child = new Set(json.nodes.flatMap((n) => n.children || []));
      roots = json.nodes.map((_, i) => i).filter((i) => !child.has(i));
    }
    for (const r of roots) visit(r, new Matrix4());
  } else (json.meshes || []).forEach((gm, i) => found.push({ name: gm.name || `mesh${i}`, mesh: buildMesh(gm), matrix: new Matrix4() }));

  // Several nodes may share a mesh: give each entry its own copy.
  const seen = new Set();
  for (const e of found) { if (seen.has(e.mesh)) e.mesh = e.mesh.clone(); seen.add(e.mesh); }
  const mergedFn = () => {
    const out = new PolyMesh();
    for (const e of found) out.join(e.mesh, e.matrix);
    return out;
  };
  if (found.length === 1 || merge) {
    const out = found.length === 1 ? found[0].mesh.applyMatrix(found[0].matrix) : mergedFn();
    if (found.length === 1) out.name = found[0].name;
    return out;
  }
  return { meshes: found, merged: mergedFn };
}

// ======================================================= triangles -> quads

/**
 * Join pairs of triangles into quads (simplified Blender "Tris to Quads"): candidates share a
 * manifold, non-sharp, non-seam edge, have the same material, smooth flag and UVs along the
 * shared edge, the quad is convex, the normals differ by < faceAngle degrees and every quad
 * corner is within shapeAngle degrees of 90. Pairs are taken greedily, best first.
 */
export function trisToQuadsSimple(mesh, { faceAngle = 40, shapeAngle = 40 } = {}) {
  const cosFace = Math.cos((faceAngle * Math.PI) / 180);
  const cand = [];
  const sameUV = (a, b) => (!a && !b) || (a && b && Math.abs(a[0] - b[0]) < 1e-5 && Math.abs(a[1] - b[1]) < 1e-5);
  for (const e of mesh.edges().values()) {
    if (e.faces.length !== 2) continue;
    const [A, B] = e.faces;
    const f = A.f, g = B.f;
    if (f.v.length !== 3 || g.v.length !== 3 || f.mat !== g.mat || f.smooth !== g.smooth) continue;
    if (e.data && (e.data.sharp || e.data.seam)) continue;
    if (!!f.uv !== !!g.uv) continue;
    // f: a b x (edge a->b at A.i), g: b a y
    const ia = A.i, a = f.v[ia], b = f.v[(ia + 1) % 3], x = f.v[(ia + 2) % 3];
    const jb = B.i, y = g.v[(jb + 2) % 3];
    if (g.v[jb] !== b) continue; // inconsistent winding
    if (f.uv && (!sameUV(f.uv[ia], g.uv[(jb + 1) % 3]) || !sameUV(f.uv[(ia + 1) % 3], g.uv[jb]))) continue;
    if (f.col !== g.col && !(f.col && g.col && f.col.equals(g.col))) continue;
    const nf = f.normal(new Vector3()), ng = g.normal(new Vector3());
    const dot = nf.dot(ng);
    if (dot < cosFace) continue;
    // Quad a y b x  (keeps f's winding: a -> b via y on g's side).
    const quad = [a, y, b, x];
    const n = nf.clone().add(ng).normalize();
    let worst = 0, convex = true;
    for (let k = 0; k < 4; k++) {
      const p = quad[(k + 3) % 4].p, q = quad[k].p, r = quad[(k + 1) % 4].p;
      _v.subVectors(p, q); _w.subVectors(r, q);
      const ang = _v.angleTo(_w);
      if (_n.crossVectors(_w, _v).dot(n) <= 0) convex = false;
      worst = Math.max(worst, Math.abs(ang - Math.PI / 2));
    }
    if (!convex || (worst * 180) / Math.PI > shapeAngle) continue;
    const cost = (1 - dot) * 4 + worst;
    cand.push({ cost, f, g, quad, uv: f.uv ? [f.uv[ia], g.uv[(jb + 2) % 3], f.uv[(ia + 1) % 3], f.uv[(ia + 2) % 3]] : null });
  }
  cand.sort((p, q) => p.cost - q.cost);
  const used = new Set();
  const replace = new Map();
  for (const c of cand) {
    if (used.has(c.f) || used.has(c.g)) continue;
    used.add(c.f); used.add(c.g);
    const q = c.f.like(c.quad, c.uv ? c.uv.map((u) => [u[0], u[1]]) : null);
    replace.set(c.f, q);
    replace.set(c.g, null);
  }
  if (replace.size) mesh.faces = mesh.faces.map((f) => (replace.has(f) ? replace.get(f) : f)).filter(Boolean);
  return mesh;
}

// ============================================================== OBJ import

/** Parse an MTL file into { name: descriptor }. Kd / d / Tr / Ke are understood. */
export function parseMTL(text) {
  const out = {};
  let cur = null;
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.trim();
    if (!line || line[0] === '#') continue;
    const [k, ...rest] = line.split(/\s+/);
    const nums = rest.map(Number);
    if (k === 'newmtl') { cur = rest.join(' '); out[cur] = { name: cur }; }
    else if (!cur) continue;
    else if (k === 'Kd') { const hex = hexFromSRGB(nums[0], nums[1] ?? nums[0], nums[2] ?? nums[0]); if (hex !== '#ffffff') out[cur].color = hex; }
    else if (k === 'd' && nums[0] < 1) out[cur].opacity = nums[0];
    else if (k === 'Tr' && nums[0] > 0) out[cur].opacity = 1 - nums[0];
    else if (k === 'Ke' && (nums[0] || nums[1] || nums[2])) out[cur].emissive = hexFromSRGB(nums[0], nums[1], nums[2]);
  }
  return out;
}

/**
 * Import Wavefront OBJ text. n-gons are kept; `v x y z r g b` vertex colours (sRGB, as toOBJ and
 * Blender write them) are converted to linear; `vt` become per-corner UVs; `usemtl` groups become
 * material slots (descriptors from the MTL text when given: Kd -> color, d -> opacity, Ke ->
 * emissive; else { name }); `s` smoothing groups set Face.smooth; `vn` normals mark sharp edges /
 * custom normals like fromGLB; `o` / `g` names become face tags.
 * opts: { mtl: string | { name: descriptor }, normals: 'auto' | 'custom' | 'none', weld: false,
 *         quads: false (join triangle pairs, for triangulated files) }
 */
export function fromOBJ(text, opts = {}) {
  const { normals = 'auto', weld = false, quads = false } = opts;
  const mtl = typeof opts.mtl === 'string' ? parseMTL(opts.mtl) : opts.mtl || {};
  const b = new MeshBuilder({ weld });
  const P = [], T = [], N = [], verts = [];
  let mat = 0, smooth = null, anyS = false, tags = null, objName = '';
  const slots = new Map();
  const faces = [];
  let pending = null; // material of the current group (lazily created)
  const slot = (name) => {
    if (!slots.has(name)) slots.set(name, b.mesh.materialSlot(mtl[name] ? { ...mtl[name] } : { name }));
    return slots.get(name);
  };
  const vertAt = (i) => {
    if (!verts[i]) {
      const p = P[i];
      if (!p) throw new Error(`fromOBJ: vertex index ${i + 1} out of range`);
      const v = (verts[i] = b.vert(p[0], p[1], p[2], `v${i}`));
      if (p.length >= 6) v.col = new Color().setRGB(p[3], p[4], p[5], SRGBColorSpace);
    }
    return verts[i];
  };
  for (const raw of text.split(/\r?\n/)) {
    let line = raw.trim();
    if (!line || line[0] === '#') continue;
    while (line.endsWith('\\')) line = line.slice(0, -1); // (continuation lines are rare; ignore)
    const sp = line.indexOf(' ');
    const k = sp < 0 ? line : line.slice(0, sp);
    const rest = sp < 0 ? '' : line.slice(sp + 1).trim();
    if (k === 'v') P.push(rest.split(/\s+/).map(Number));
    else if (k === 'vt') { const t = rest.split(/\s+/).map(Number); T.push([t[0], t[1] ?? 0]); }
    else if (k === 'vn') { const t = rest.split(/\s+/).map(Number); N.push(new Vector3(t[0], t[1], t[2]).normalize()); }
    else if (k === 'usemtl') pending = rest;
    else if (k === 's') { anyS = true; smooth = !(rest === 'off' || rest === '0'); }
    else if (k === 'o') { objName = objName || rest; tags = [rest]; }
    else if (k === 'g') tags = rest ? rest.split(/\s+/) : null;
    else if (k === 'f') {
      if (pending !== null) { mat = slot(pending); pending = null; }
      const items = rest.split(/\s+/);
      const vs = [], uv = [], ns = [];
      let hasT = true, hasN = true;
      for (const it of items) {
        const [a, t, n] = it.split('/');
        const res = (s, len) => { const i = parseInt(s, 10); return i < 0 ? len + i : i - 1; };
        vs.push(vertAt(res(a, P.length)));
        if (t) uv.push([...T[res(t, T.length)]]); else hasT = false;
        if (n) ns.push(N[res(n, N.length)].clone()); else hasN = false;
      }
      const f = b.face(vs, { mat, smooth: !!smooth, uv: hasT ? uv : null, normals: hasN ? ns : null });
      if (f) { if (tags) f.tags = [...tags]; faces.push([f, smooth]); }
    }
  }
  const mesh = b.finish({ normals: N.length ? normals : 'none' });
  // Explicit smoothing groups win over what the normals suggest.
  if (anyS) for (const [f, s] of faces) f.smooth = !!s;
  mesh.name = objName;
  if (quads) trisToQuadsSimple(mesh, typeof quads === 'object' ? quads : {});
  return mesh;
}

// ================================================================== PLY

/** Corner-split vertex table: a vertex is duplicated only where UVs or face colours differ. */
function cornerTable(mesh, { uv = true, colors = true } = {}) {
  const verts = mesh.verts();
  const hasUV = uv && mesh.faces.some((f) => f.uv);
  const hasCol = colors && (mesh.faces.some((f) => f.col) || verts.some((v) => v.col));
  const table = [];
  const keyed = new Map();
  const faces = mesh.faces.filter((f) => f.v.length >= 3).map((f) => f.v.map((v, k) => {
    const t = hasUV ? (f.uv ? f.uv[k] : [0, 0]) : null;
    const c = hasCol ? (f.col || v.col || new Color(1, 1, 1)) : null;
    const key = `${v.i}|${t ? t[0].toFixed(6) + ',' + t[1].toFixed(6) : ''}|${c ? c.getHexString() : ''}`;
    let id = keyed.get(key);
    if (id === undefined) { keyed.set(key, (id = table.length)); table.push({ p: v.p, uv: t, col: c }); }
    return id;
  }));
  return { table, faces, hasUV, hasCol };
}

/**
 * Export to PLY. binary: true (default) -> Uint8Array (binary_little_endian), false -> string.
 * Polygons are kept (n-gons as `list uchar int`); vertex colours as uchar sRGB red/green/blue/alpha;
 * UVs as float s/t. Vertices are split only where per-corner UVs or face colours require it.
 * opts: { binary: true, uv: true, colors: true, normals: false (writes nx/ny/nz vertex normals) }
 */
export function toPLY(mesh, { binary = true, uv = true, colors = true, normals = false } = {}) {
  if (!(mesh instanceof PolyMesh)) { const m = new PolyMesh(); for (const e of entries(mesh)) m.join(e.mesh, e.matrix); mesh = m; }
  const { table, faces, hasUV, hasCol } = cornerTable(mesh, { uv, colors });
  const vn = normals ? mesh.vertexNormals() : null;
  const vIndex = normals ? table.map(() => null) : null;
  if (normals) mesh.faces.filter((f) => f.v.length >= 3).forEach((f, fi) => f.v.forEach((v, k) => { vIndex[faces[fi][k]] = vn[v.i]; }));
  const props = ['float x', 'float y', 'float z'];
  if (normals) props.push('float nx', 'float ny', 'float nz');
  if (hasUV) props.push('float s', 'float t');
  if (hasCol) props.push('uchar red', 'uchar green', 'uchar blue', 'uchar alpha');
  const header = ['ply', `format ${binary ? 'binary_little_endian' : 'ascii'} 1.0`, 'comment openmap modeler export',
    `element vertex ${table.length}`, ...props.map((p) => `property ${p}`),
    `element face ${faces.length}`, 'property list uchar int vertex_indices', 'end_header'].join('\n') + '\n';
  const srgb = (c) => { const s = c.clone().convertLinearToSRGB(); return [s.r, s.g, s.b].map((x) => Math.round(Math.min(1, Math.max(0, x)) * 255)); };
  if (!binary) {
    const lines = [];
    table.forEach((t, i) => {
      const row = [t.p.x, t.p.y, t.p.z].map((x) => Number(x.toFixed(6)));
      if (normals) row.push(...[vIndex[i].x, vIndex[i].y, vIndex[i].z].map((x) => Number(x.toFixed(6))));
      if (hasUV) row.push(Number(t.uv[0].toFixed(6)), Number(t.uv[1].toFixed(6)));
      if (hasCol) row.push(...srgb(t.col), 255);
      lines.push(row.join(' '));
    });
    for (const f of faces) lines.push(`${f.length} ${f.join(' ')}`);
    return header + lines.join('\n') + '\n';
  }
  const vsize = 12 + (normals ? 12 : 0) + (hasUV ? 8 : 0) + (hasCol ? 4 : 0);
  let fsize = 0;
  for (const f of faces) fsize += 1 + 4 * f.length;
  const head = enc.encode(header);
  const out = new Uint8Array(head.length + vsize * table.length + fsize);
  out.set(head);
  const dv = new DataView(out.buffer);
  let o = head.length;
  table.forEach((t, i) => {
    dv.setFloat32(o, t.p.x, true); dv.setFloat32(o + 4, t.p.y, true); dv.setFloat32(o + 8, t.p.z, true); o += 12;
    if (normals) { dv.setFloat32(o, vIndex[i].x, true); dv.setFloat32(o + 4, vIndex[i].y, true); dv.setFloat32(o + 8, vIndex[i].z, true); o += 12; }
    if (hasUV) { dv.setFloat32(o, t.uv[0], true); dv.setFloat32(o + 4, t.uv[1], true); o += 8; }
    if (hasCol) { const c = srgb(t.col); out[o] = c[0]; out[o + 1] = c[1]; out[o + 2] = c[2]; out[o + 3] = 255; o += 4; }
  });
  for (const f of faces) {
    out[o++] = f.length;
    for (const i of f) { dv.setInt32(o, i, true); o += 4; }
  }
  return out;
}

const PLY_TYPES = {
  char: ['getInt8', 1], int8: ['getInt8', 1], uchar: ['getUint8', 1], uint8: ['getUint8', 1],
  short: ['getInt16', 2], int16: ['getInt16', 2], ushort: ['getUint16', 2], uint16: ['getUint16', 2],
  int: ['getInt32', 4], int32: ['getInt32', 4], uint: ['getUint32', 4], uint32: ['getUint32', 4],
  float: ['getFloat32', 4], float32: ['getFloat32', 4], double: ['getFloat64', 8], float64: ['getFloat64', 8],
};

/**
 * Import PLY (ASCII or binary little / big endian): positions, polygons, vertex colours
 * (uchar 0..255 or float 0..1, sRGB), UVs (s/t, u/v, texture_u/texture_v). Vertices are welded
 * by position (opts.weld, default true) so split seams close up; UVs move to the face corners.
 */
export function fromPLY(data, { weld = true } = {}) {
  const bytes = typeof data === 'string' ? enc.encode(data) : toBytes(data);
  let end = -1;
  for (let i = 0; i < Math.min(bytes.length, 65536) - 10; i++) {
    if (bytes[i] === 101 && dec.decode(bytes.subarray(i, i + 10)) === 'end_header') { end = i + 10; break; }
  }
  if (end < 0) throw new Error('fromPLY: no end_header');
  while (bytes[end] === 13 || bytes[end] === 10) { end++; if (bytes[end - 1] === 10) break; }
  const header = dec.decode(bytes.subarray(0, end)).split(/\r?\n/);
  let format = 'ascii';
  const elements = [];
  for (const line of header) {
    const t = line.trim().split(/\s+/);
    if (t[0] === 'format') format = t[1];
    else if (t[0] === 'element') elements.push({ name: t[1], count: Number(t[2]), props: [] });
    else if (t[0] === 'property') {
      const el = elements[elements.length - 1];
      if (t[1] === 'list') el.props.push({ list: true, countType: t[2], type: t[3], name: t[4] });
      else el.props.push({ type: t[1], name: t[2] });
    }
  }
  const rows = {};
  if (format === 'ascii') {
    const tokens = dec.decode(bytes.subarray(end)).split(/\s+/).filter(Boolean).map(Number);
    let o = 0;
    for (const el of elements) {
      const list = (rows[el.name] = []);
      for (let i = 0; i < el.count; i++) {
        const r = {};
        for (const p of el.props) {
          if (p.list) { const n = tokens[o++]; r[p.name] = tokens.slice(o, o + n); o += n; }
          else r[p.name] = tokens[o++];
        }
        list.push(r);
      }
    }
  } else {
    const le = format === 'binary_little_endian';
    const dv = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    let o = end;
    const read = (type) => { const [fn, s] = PLY_TYPES[type]; const x = dv[fn](o, le); o += s; return x; };
    for (const el of elements) {
      const list = (rows[el.name] = []);
      for (let i = 0; i < el.count; i++) {
        const r = {};
        for (const p of el.props) {
          if (p.list) { const n = read(p.countType); const a = new Array(n); for (let k = 0; k < n; k++) a[k] = read(p.type); r[p.name] = a; }
          else r[p.name] = read(p.type);
        }
        list.push(r);
      }
    }
  }
  const vel = elements.find((e) => e.name === 'vertex');
  const vrows = rows.vertex || [];
  const has = (n) => vel?.props.some((p) => p.name === n);
  const ukey = ['s', 'u', 'texture_u', 'texture_s'].find(has), vkey = ['t', 'v', 'texture_v', 'texture_t'].find(has);
  const ckey = ['red', 'r'].find(has);
  const cscale = ckey && ['float', 'float32', 'double', 'float64'].includes(vel.props.find((p) => p.name === ckey).type) ? 1 : 1 / 255;
  const b = new MeshBuilder({ weld });
  const vs = vrows.map((r, i) => b.vert(r.x, r.y, r.z, i));
  const cols = ckey ? vrows.map((r) => new Color().setRGB(r[ckey] * cscale, (r.green ?? r.g) * cscale, (r.blue ?? r.b) * cscale, SRGBColorSpace)) : null;
  for (const r of rows.face || []) {
    const ids = r.vertex_indices || r.vertex_index;
    if (!ids) continue;
    b.face(ids.map((i) => vs[i]), {
      uv: ukey ? ids.map((i) => [vrows[i][ukey], vrows[i][vkey]]) : null,
      colors: cols ? ids.map((i) => cols[i]) : null,
    });
  }
  return b.finish({ normals: 'none' });
}

// ================================================================== STL

/** Export to binary STL (triangles with facet normals). Returns a Uint8Array. */
export function toSTL(mesh) {
  if (!(mesh instanceof PolyMesh)) { const m = new PolyMesh(); for (const e of entries(mesh)) m.join(e.mesh, e.matrix); mesh = m; }
  const tris = [];
  for (const f of mesh.faces) {
    if (f.v.length < 3) continue;
    const n = f.normal(new Vector3());
    for (const t of triangulateFace(f, n)) tris.push([n, f.v[t[0]].p, f.v[t[1]].p, f.v[t[2]].p]);
  }
  const out = new Uint8Array(84 + 50 * tris.length);
  out.set(enc.encode('openmap modeler binary STL'.padEnd(80, ' ')));
  const dv = new DataView(out.buffer);
  dv.setUint32(80, tris.length, true);
  let o = 84;
  for (const t of tris) {
    for (const v of t) { dv.setFloat32(o, v.x, true); dv.setFloat32(o + 4, v.y, true); dv.setFloat32(o + 8, v.z, true); o += 12; }
    o += 2;
  }
  return out;
}

/** Import STL (binary or ASCII). Vertices are welded by position (opts.weld, default true). */
export function fromSTL(data, { weld = true, quads = false } = {}) {
  const bytes = typeof data === 'string' ? enc.encode(data) : toBytes(data);
  const dv = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const b = new MeshBuilder({ weld });
  let uid = 0;
  const isBinary = bytes.length >= 84 && 84 + 50 * dv.getUint32(80, true) === bytes.length;
  if (isBinary) {
    const n = dv.getUint32(80, true);
    for (let i = 0, o = 84; i < n; i++, o += 50) {
      const v = [0, 1, 2].map((k) => b.vert(dv.getFloat32(o + 12 + k * 12, true), dv.getFloat32(o + 16 + k * 12, true), dv.getFloat32(o + 20 + k * 12, true), uid++));
      b.face(v);
    }
  } else {
    const nums = [];
    const re = /vertex\s+(\S+)\s+(\S+)\s+(\S+)/g;
    const text = dec.decode(bytes);
    let m;
    while ((m = re.exec(text))) nums.push(b.vert(Number(m[1]), Number(m[2]), Number(m[3]), uid++));
    for (let i = 0; i + 2 < nums.length; i += 3) b.face([nums[i], nums[i + 1], nums[i + 2]]);
  }
  const mesh = b.finish();
  if (quads) trisToQuadsSimple(mesh, typeof quads === 'object' ? quads : {});
  return mesh;
}

PolyMesh.prototype.toPLY = function (opts) { return toPLY(this, opts); };
PolyMesh.prototype.toSTL = function () { return toSTL(this); };

