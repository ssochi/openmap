// Asset packs: the finished parts of assets (geometry + material descriptor) as compressed bytes, so a page
// can skip generating them. Building the rocks and trees of one map takes seconds on a phone, reading them
// back takes milliseconds. tools/asset-pack.mjs makes a pack; tools/artifact.mjs embeds it in the page.
//
//   const pack = await encodePack(entries)      // entries: [{ tier, key, name, parts }] (recordParts, registry.js)
//   const reader = openPack(pack);              // pack: plain JSON, chunks as base64
//   await reader.load(['rock.boulder', ...]);   // inflate what a map needs; assetParts() then finds it
//
// Nothing depends on a pack: whatever it does not hold (or a browser without DecompressionStream) is built
// as usual. Vertex data is that of render/build.js, rounded where nobody can see it: positions to 1/8191 of
// the part's box, colours to 8 bits on a square-root scale (even steps to the eye, no bands in dark
// gradients). Values are stored as deltas, in planes, for deflate.
import {
  Box3, BufferAttribute, BufferGeometry, Float16BufferAttribute, InterleavedBuffer, InterleavedBufferAttribute, Vector3,
} from 'three';
import { partMaterial } from '../render/build.js';
import { isMobileTier } from '../render/tier.js';
import { setPackedParts } from './registry.js';

const VERSION = 1;
const GRID = 8191;

// ------------------------------------------------------------------ numbers <-> bytes

/** Uint16 values with `lanes` per vertex -> per lane: deltas (zigzag), low bytes then high bytes. */
function writeLanes(out, values, lanes) {
  const n = values.length / lanes;
  for (let l = 0; l < lanes; l++) {
    const lo = new Uint8Array(n), hi = new Uint8Array(n);
    for (let i = 0, last = 0; i < n; i++) {
      const v = values[i * lanes + l], d = ((v - last) << 16) >> 16, z = ((d << 1) ^ (d >> 15)) & 0xffff;
      lo[i] = z & 255;
      hi[i] = z >> 8;
      last = v;
    }
    out.push(lo, hi);
  }
}
function readLanes(src, n, lanes, target = new Uint16Array(n * lanes)) {
  for (let l = 0; l < lanes; l++) {
    const lo = src.take(n), hi = src.take(n);
    for (let i = 0, k = l, last = 0; i < n; i++, k += lanes) {
      const z = lo[i] | (hi[i] << 8);
      last = (last + ((z >> 1) ^ -(z & 1))) & 0xffff;
      target[k] = last;
    }
  }
  return target;
}
class Bytes {
  constructor(data) { this.data = data; this.at = 0; }
  take(n) { const s = this.data.subarray(this.at, this.at + n); this.at += n; return s; }
}

/** unorm16 -> 8 bits on a square-root scale. */
const eye = (v) => Math.round(Math.sqrt(v / 65535) * 255);

const join = (list) => {
  const out = new Uint8Array(list.reduce((s, a) => s + a.length, 0));
  let at = 0;
  for (const a of list) { out.set(a, at); at += a.length; }
  return out;
};

// ------------------------------------------------------------------ parts

const KNOWN = new Set(['position', 'normal', 'color', 'wind', 'uv']);
const sameJson = (v) => { try { return v === undefined || JSON.stringify(JSON.parse(JSON.stringify(v))) === JSON.stringify(v) && plain(v); } catch { return false; } };
const plain = (v) => v === null || typeof v !== 'object' || ((Array.isArray(v) || Object.getPrototypeOf(v) === Object.prototype) && Object.values(v).every((x) => typeof x !== 'function' && x !== undefined && plain(x)));

/** { meta, bytes } of one part, or null when it holds something a pack cannot carry. */
export function encodePart({ geometry: g, desc }) {
  const A = g.attributes, n = A.position.count;
  if (Object.keys(A).some((k) => !KNOWN.has(k)) || g.groups.length || Object.keys(g.morphAttributes).length || !g.index || n > 65535 || !sameJson(desc)) return null;
  const out = [];
  const box = g.boundingBox || new Box3().setFromBufferAttribute(A.position), size = box.getSize(new Vector3());
  const P = new Uint16Array(n * 3), p = A.position.array;
  const lo = box.min.toArray(), ext = size.toArray();
  for (let i = 0; i < P.length; i++) P[i] = ext[i % 3] > 0 ? Math.min(GRID, Math.max(0, Math.round(((p[i] - lo[i % 3]) / ext[i % 3]) * GRID))) : 0;
  writeLanes(out, P, 3);
  if (A.normal) {
    const q = A.normal.array;
    for (let l = 0; l < 3; l++) out.push(Uint8Array.from({ length: n }, (_, i) => q[i * 4 + l] & 255));
  }
  const inter = A.color ?? A.wind;
  if (inter) {
    const v = inter.data.array, lanes = inter.data.stride;
    for (let l = 0; l < lanes; l++) out.push(Uint8Array.from({ length: n }, (_, i) => eye(v[i * lanes + l]) - (i ? eye(v[(i - 1) * lanes + l]) : 0)));
  }
  if (A.uv) writeLanes(out, A.uv.array, 2);
  writeLanes(out, g.index.array, 1);
  return {
    meta: {
      n, i: g.index.count, box: [...lo, ...box.max.toArray()], desc,
      has: (A.normal ? 1 : 0) | (A.color ? 2 : 0) | (A.wind ? 4 : 0) | (A.uv ? 8 : 0),
      ...(Object.keys(g.userData).length ? { data: g.userData } : {}),
    },
    bytes: join(out),
  };
}

/** The part back: { geometry, material, desc }, as polyToParts() made it. */
export function decodePart(meta, bytes, category = null) {
  const src = new Bytes(bytes), { n, box, has } = meta, g = new BufferGeometry();
  const q = readLanes(src, n, 3), p = new Float32Array(n * 3);
  for (let i = 0; i < p.length; i++) p[i] = box[i % 3] + (q[i] / GRID) * (box[(i % 3) + 3] - box[i % 3]);
  g.setAttribute('position', new BufferAttribute(p, 3));
  if (has & 1) {
    const a = new Int8Array(n * 4);
    for (let l = 0; l < 3; l++) { const s = src.take(n); for (let i = 0; i < n; i++) a[i * 4 + l] = s[i]; }
    g.setAttribute('normal', new BufferAttribute(a, 4, true));
  }
  if (has & 6) {
    const lanes = has & 2 ? 4 : 2, v = new Uint16Array(n * lanes), buffer = new InterleavedBuffer(v, lanes);
    for (let l = 0; l < lanes; l++) {
      const s = src.take(n);
      for (let i = 0, last = 0; i < n; i++) { last = (last + s[i]) & 255; v[i * lanes + l] = Math.round((last * last * 65535) / 65025); }
    }
    if (has & 2) g.setAttribute('color', new InterleavedBufferAttribute(buffer, 3, 0, true));
    if (has & 4) g.setAttribute('wind', new InterleavedBufferAttribute(buffer, 1, has & 2 ? 3 : 0, true));
  }
  if (has & 8) { const uv = new Float16BufferAttribute(n * 2, 2); readLanes(src, n, 2, uv.array); g.setAttribute('uv', uv); }
  g.setIndex(new BufferAttribute(readLanes(src, meta.i, 1), 1));
  g.userData = { ...meta.data };
  g.boundingBox = new Box3(new Vector3(...box.slice(0, 3)), new Vector3(...box.slice(3)));
  g.computeBoundingSphere();
  // assetParts() marks levels that stop casting after their material is made: look it up without the marks.
  const { casts, castShadow, ...plainDesc } = meta.desc;
  return { geometry: g, material: partMaterial(casts ? plainDesc : meta.desc, g, category), desc: meta.desc };
}

// ------------------------------------------------------------------ packs

const pipe = async (bytes, stream) => new Uint8Array(await new Response(new Blob([bytes]).stream().pipeThrough(stream)).arrayBuffer());
const toBase64 = (b) => { let s = ''; for (let i = 0; i < b.length; i += 0x8000) s += String.fromCharCode(...b.subarray(i, i + 0x8000)); return btoa(s); };
const fromBase64 = (s) => { const t = atob(s), b = new Uint8Array(t.length); for (let i = 0; i < b.length; i++) b[i] = t.charCodeAt(i); return b; };

/**
 * Pack entries [{ tier: 'full' | 'mobile', key, name, parts }]. One compressed chunk per asset name; parts
 * that are the same bytes (most are, between the tiers) are stored once. Returns { version, assets, skipped }.
 */
export async function encodePack(entries) {
  const assets = {}, skipped = [], work = new Map();
  for (const e of entries) {
    const enc = e.parts.map(encodePart);
    if (enc.some((x) => !x)) { skipped.push(e.key); continue; }
    if (!work.has(e.name)) work.set(e.name, { list: [], at: 0, seen: new Map(), metas: [], keys: { full: {}, mobile: {} } });
    const w = work.get(e.name);
    w.keys[e.tier][e.key] = enc.map(({ meta, bytes }) => {
      const id = `${JSON.stringify(meta)}|${bytes.length}|${toBase64(bytes)}`;
      if (!w.seen.has(id)) {
        w.seen.set(id, w.metas.length);
        w.metas.push({ ...meta, at: w.at, len: bytes.length });
        w.list.push(bytes);
        w.at += bytes.length;
      }
      return w.seen.get(id);
    });
  }
  for (const [name, w] of work) {
    assets[name] = { parts: w.metas, keys: w.keys, data: toBase64(await pipe(join(w.list), new CompressionStream('deflate-raw'))) };
  }
  return { version: VERSION, assets, skipped };
}

/** Reader of a pack for the current shader tier. load(names) resolves to the number of entries made available. */
export function openPack(pack) {
  const usable = pack?.version === VERSION && typeof DecompressionStream === 'function';
  const done = new Set();
  return {
    async load(names) {
      if (!usable) return 0;
      const todo = [...new Set(names)].filter((n) => pack.assets[n] && !done.has(n));
      let count = 0;
      await Promise.all(todo.map(async (name) => {
        const a = pack.assets[name], keys = a.keys[isMobileTier() ? 'mobile' : 'full'], category = name.split('.')[0];
        try {
          const bytes = await pipe(fromBase64(a.data), new DecompressionStream('deflate-raw'));
          for (const [key, ids] of Object.entries(keys)) {
            // Decoded when assetParts() first asks for it.
            setPackedParts(key, () => ids.map((i) => decodePart(a.parts[i], bytes.subarray(a.parts[i].at, a.parts[i].at + a.parts[i].len), category)));
            count++;
          }
          done.add(name);
        } catch (e) { console.warn(`asset pack: ${name} is unreadable, it will be built instead`, e); }
      }));
      return count;
    },
  };
}
