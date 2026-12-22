// Construction kit of the modern mountain town (town-house.js, town-hall.js, town-street.js): the village kit with round
// edges, painted walls and soft shade. Bigger pieces (windows, roofs, plants, washing ...) are in town-parts.js.
//
// The finish comes from form and light, not from patterns:
//   * boxes, panels and timbers of the near level have round edges: one narrow strip whose normals run from face to face,
//     so an edge catches the light like a roll although it costs one quad;
//   * wall() paints big faces: sun-bleached above, darker and mossy at the foot, run-off under the sills;
//   * done() darkens what is closed in (under eaves, balconies, behind signs) in the vertex colours of every level.
//
// A wall is a frame `at(u, v, o)`: u metres to the right of its middle seen from outside, v up, o outwards.
// Extra fields of the asset definitions that src/game/town/ reads:
//   signs(p)  -> [{ id, at: [x, y, z], ry, w, h, glow, bend }]   painted panels of the sign layer, in the model's frame
//   steam(p)  -> [{ at: [x, y, z], height, width, strength }]    small plumes of steam
//   anchors(p).glow -> [[x, y, z, radius, strength]]             lamps: halos, and pools of light on the roads
import { Vector3 } from 'three';
import { TAU, clamp, lerp, rng as makeRng, smoothstep } from '../modeler/math.js';
import { occlusion } from '../render/surfaces.js';
import { defineAsset } from './registry.js';
import { Kit, col, mix, mul } from './village-kit.js';

// What things are made of. Every descriptor is one draw where a model stands alone; the settlement layer of a map draws all
// of them at once. `detail` stays 'none' and only surfaces without a pattern are used: on faces as big as a wall every
// pattern reads as dirt. Matte, soft, satin and mirror-like things are told apart by their light alone.
const made = (surface, o = {}) => ({ color: '#ffffff', detail: 'none', softness: 0.09, noise: 0.012, surface, ...o });
export const WALL = made('plain', { softness: 0.13 }); // plaster, concrete, foam: matte, perfectly clean faces
export const PAINT = made('paint'); // lacquer, painted sheet metal, plastic
export const METAL = made('enamel'); // bare steel: clean, it mirrors a little sky
export const BRASS = made('brass');
export const WOOD = made('horn', { softness: 0.12 }); // oiled timber: a faint sheen, no grain
export const STONE = made('plain', { softness: 0.12 });
export const CLAY = made('velvet', { softness: 0.12 }); // roof tiles, pots, food
export const GLAZE = made('paint', { softness: 0.1 }); // glazed tiles, china: enamel would mirror the sky so much that big tiled faces and the floor of the hall turn grey
export const STRAW = made('velvet', { softness: 0.14 });
export const CLOTH = made('velvet', { softness: 0.14, side: 'double', wind: 1 });
export const LEAF = made('velvet', { softness: 0.16, side: 'double', wind: 1 }); // single leaves and petals
export const BUSH = made('velvet', { softness: 0.16 }); // closed leafy masses
export const GLASS = made('glass', { glow: 'night' }); // panes and lamp shades: lit when it gets dark
export const GLOW = made('glow', { emissive: '#ffffff' }); // small signal lamps, always lit

export const STEEL = '#dce3e4', RUBBER = '#3a3b40', CONCRETE = '#d9d2c4', SLATE = ['#566871', '#8fa0a5'], LEAVES = ['#5c9a45', '#7fb450', '#4b8748'];
export const PANE = ['#3f7288', '#b4dde4']; // window glass by day, bottom to top

const _a = new Vector3(), _b = new Vector3(), _c = new Vector3();
const newell = (vs, out) => {
  out.set(0, 0, 0);
  for (let i = 0; i < vs.length; i++) {
    const a = vs[i].p, b = vs[(i + 1) % vs.length].p;
    out.x += (a.y - b.y) * (a.z + b.z); out.y += (a.z - b.z) * (a.x + b.x); out.z += (a.x - b.x) * (a.y + b.y);
  }
  return out;
};
const NAMES = [['x', 'X'], ['y', 'Y'], ['z', 'Z']], AXIS = { x: [0, -1], X: [0, 1], y: [1, -1], Y: [1, 1], z: [2, -1], Z: [2, 1] };

export class TownKit extends Kit {
  /** Height above which nobody comes near: edges there stay sharp and round things get fewer sides. */
  close = Infinity;
  high(p) { return !this.level && (this.m ? _c.set(p[0], p[1], p[2]).applyMatrix4(this.m).y : p[1]) > this.close; }

  /** Vertex with a normal of its own. */
  vn(p, c, n, wind = 0) {
    const v = this.vert(p, c, wind);
    v.n = n.isVector3 ? n.clone() : new Vector3(n[0], n[1], n[2]);
    if (this.m) v.n.transformDirection(this.m); else v.n.normalize();
    return v;
  }

  /** Polygon of finished vertices, turned so that it looks the way their normals do. */
  out(desc, vs, smooth = true) {
    _b.set(0, 0, 0);
    for (const v of vs) _b.add(v.n);
    if (newell(vs, _a).dot(_b) < 0) vs.reverse();
    return this.mesh(desc).addFace(vs, { smooth });
  }

  /**
   * Block between lo and hi of the space map(x, y, z) -> point, its edges rounded by r where both faces are drawn.
   * shade(face, up) gives the colour of a corner of a face (up: is it one of the upper corners).
   */
  rounded(desc, map, lo, hi, faces, r, shade) {
    const has = new Set(faces), o = map(0, 0, 0), dir = [0, 1, 2].map((i) => { const q = map(i === 0 ? 1e-2 : 0, i === 1 ? 1e-2 : 0, i === 2 ? 1e-2 : 0); return new Vector3(q[0] - o[0], q[1] - o[1], q[2] - o[2]).normalize(); });
    const cache = new Map(), at = (f, sg) => {
      const key = f + sg.join();
      let v = cache.get(key);
      if (!v) {
        const [axis, s] = AXIS[f];
        const p = [0, 1, 2].map((i) => { const e = sg[i] > 0 ? hi[i] : lo[i]; return i !== axis && has.has(NAMES[i][sg[i] > 0 ? 1 : 0]) ? e - sg[i] * r : e; });
        cache.set(key, (v = this.vn(map(...p), shade(f, sg[1] > 0), dir[axis].clone().multiplyScalar(s))));
      }
      return v;
    };
    const sign = (i, s, j, t, k, q) => { const g = [0, 0, 0]; g[i] = s; g[j] = t; g[k] = q; return g; };
    for (const f of faces) {
      const [a, s] = AXIS[f], b = (a + 1) % 3, c = (a + 2) % 3;
      this.out(desc, [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([t, q]) => at(f, sign(a, s, b, t, c, q))), false);
      if (r) for (const t of [-1, 1]) { // edges with the next axis
        const g = NAMES[b][t > 0 ? 1 : 0];
        if (has.has(g)) this.out(desc, [at(f, sign(a, s, b, t, c, -1)), at(f, sign(a, s, b, t, c, 1)), at(g, sign(a, s, b, t, c, 1)), at(g, sign(a, s, b, t, c, -1))]);
      }
    }
    if (r) for (let i = 0; i < 8; i++) {
      const sg = [i & 1 ? 1 : -1, i & 2 ? 1 : -1, i & 4 ? 1 : -1], fs = sg.map((s, a) => NAMES[a][s > 0 ? 1 : 0]);
      if (fs.every((f) => has.has(f))) this.out(desc, fs.map((f) => at(f, sg)));
    }
    return this;
  }

  /** Kit.box() with round edges on the near level (r: radius, 0 = sharp). */
  box(desc, c, s, color, { faces = 'xXYzZ', jitter = 0, top = 1, vary = 0.02, tone = [1.06, 0.84], r = null } = {}) {
    const small = Math.min(...s);
    r ??= Math.min(0.035, small * 0.28);
    if (r < 0.06 && this.high(c)) r = 0;
    if (this.level || jitter || r < 0.004) return super.box(desc, c, s, color, { faces, jitter, top, vary, tone });
    const base = col(color), tones = {};
    for (const f of faces) { const v = 1 + this.rng.range(-vary, vary); tones[f] = [mul(base, v * (f === 'Y' ? tone[0] : f === 'y' ? tone[1] * 0.85 : tone[1])), mul(base, v * tone[0])]; }
    const map = (x, y, z) => { const k = lerp(1, top, clamp(y / s[1] + 0.5)); return [c[0] + x * k, c[1] + y, c[2] + z * k]; };
    return this.rounded(desc, map, s.map((v) => -v / 2), s.map((v) => v / 2), faces, r, (f, up) => tones[f][+(up && f !== 'y')]);
  }

  /** Kit.beam() with round edges and calm colours. */
  beam(desc, a, b, w, h, o = {}) {
    const { colors = ['#5a4938', '#86705a'], end = '#cdb389', up = null, taper = 1, back = true, tone = 0.55 } = o;
    const r = this.high(a) && this.high(b) ? 0 : o.r ?? Math.min(0.03, Math.min(w, h) * 0.3);
    if (this.level || r < 0.008 || Math.min(w, h) < 0.045) return super.beam(desc, a, b, w, h, { vary: 0.03, tone, ...o });
    const A = new Vector3(...a), B = new Vector3(...b), dir = B.clone().sub(A).normalize(), U = up ? new Vector3(...up) : new Vector3(0, 1, 0);
    if (Math.abs(U.dot(dir)) > 0.98) U.set(0, 0, 1);
    const S = new Vector3().crossVectors(U, dir).normalize();
    U.crossVectors(dir, S);
    const x = w / 2, y = h / 2, N = [U.clone().negate(), S, U, S.clone().negate()];
    const ring = [[-x + r, -y, 0], [x - r, -y, 0], [x, -y + r, 1], [x, y - r, 1], [x - r, y, 2], [-x + r, y, 2], [-x, y - r, 3], [-x, -y + r, 3]];
    const shade = mix(colors[0], colors[1], 0.2 + tone * 0.6), rows = [0, 1].map((t) => { const P = t ? B : A, k = t ? taper : 1; return ring.map(([p, q, n]) => this.vn(P.clone().addScaledVector(S, p * k).addScaledVector(U, q * k), mul(shade, (1 + N[n].y * 0.08) * (t ? 1.03 : 0.97)), N[n])); });
    for (let j = 0; j < 8; j++) { if (!back && (j === 0 || j === 7 || j === 1)) continue; const q = (j + 1) % 8; this.out(desc, [rows[0][j], rows[0][q], rows[1][q], rows[1][j]]); }
    if (end) for (const t of [0, 1]) { const n = dir.clone().multiplyScalar(t ? 1 : -1), c = col(end), k = t ? taper : 1, P = t ? B : A; this.out(desc, ring.map(([p, q]) => this.vn(P.clone().addScaledVector(S, p * k).addScaledVector(U, q * k), c, n)), false); }
    return this;
  }

  /** Round pole through points; darker below, no wobble. */
  rod(desc, pts, r0, r1 = r0, { sides = 8, colors = ['#75614b', '#a48d70'], end = '#cdb389', caps = [true, true], wind = 0 } = {}) {
    const P = pts.map((p) => new Vector3(...p)), n = P.length, d = col(colors[0]), l = col(colors[1]), m = this.mesh(desc), rows = [];
    if (!this.level) sides = Math.min(sides, Math.round(4 + 60 * Math.max(r0, r1)));
    sides = Math.max(3, this.level ? Math.ceil(sides * 0.55) : sides > 4 && this.high(pts[0]) ? Math.ceil(sides * 0.7) : sides);
    let u = null;
    for (let i = 0; i < n; i++) {
      const tan = P[Math.min(i + 1, n - 1)].clone().sub(P[Math.max(i - 1, 0)]).normalize();
      if (!u) { u = new Vector3(0, 1, 0).cross(tan); if (u.lengthSq() < 1e-3) u.set(1, 0, 0); }
      u.addScaledVector(tan, -u.dot(tan)).normalize();
      const w = tan.clone().cross(u), r = lerp(r0, r1, i / (n - 1));
      rows.push(Array.from({ length: sides }, (_, j) => {
        const a = ((j + 0.5) / sides) * TAU, up = Math.cos(a) * u.y + Math.sin(a) * w.y;
        return this.vert(P[i].clone().addScaledVector(u, Math.cos(a) * r).addScaledVector(w, Math.sin(a) * r), mix(d, l, 0.6 + up * 0.35 + (i / (n - 1) - 0.5) * 0.2), wind);
      }));
    }
    for (let i = 0; i < n - 1; i++) for (let j = 0; j < sides; j++) { const q = (j + 1) % sides; m.addFace([rows[i][j], rows[i][q], rows[i + 1][q], rows[i + 1][j]], { smooth: true }); }
    const e = col(end ?? colors[1]);
    if (caps[0] && this.level < 2) m.addFace([...rows[0]].reverse(), { col: mul(e, 0.85) });
    if (caps[1]) m.addFace([...rows[n - 1]], { col: e });
    return this;
  }

  turn(desc, profile, sides, color, o = {}) {
    if (!this.level) { sides = Math.min(sides, Math.round(9 + 30 * Math.max(...profile.map((q) => q[0])))); if (sides > 6 && this.high([0, profile[0][1], 0])) sides = Math.ceil(sides * 0.72); } // small things need few
    return super.turn(desc, profile, sides, typeof color === 'function' ? color : () => mul(color, 1), { phase: 0.3, ...o });
  }

  /** Soft round body of size s standing at c: leafy mass, fruit, lamp. dark, light: shade at foot and top. */
  ball(desc, c, s, color, { sides = 8, rows = 3, dark = 0.66, light = 1.14, lump = 0 } = {}) {
    const n = this.pick(this.high(c) ? Math.max(6, sides - 2) : sides, Math.max(5, sides - 2), 5), m = this.pick(this.high(c) ? 2 : rows, Math.min(rows, 2), 2), prof = [];
    for (let i = 0; i <= m + 1; i++) { const a = lerp(-1.15, Math.PI / 2, i / (m + 1)); prof.push([i > m ? 0 : Math.cos(a) * 0.5, 0.5 + Math.sin(a) * 0.5]); }
    const { rng } = this, tone = rng.range(0.96, 1.04), wob = prof.map(() => Array.from({ length: n }, () => 1 + (this.level ? 0 : rng.range(-lump, lump)))), ph = rng() * TAU, M = this.mesh(desc);
    const V = prof.map(([r, y], i) => (r ? Array.from({ length: n }, (_, j) => { const a = ph + (j / n) * TAU, k = r * wob[i][j]; return this.vn([c[0] + Math.cos(a) * k * s[0], c[1] + y * s[1], c[2] + Math.sin(a) * k * s[2]], mul(color, tone * lerp(dark, light, smoothstep(0, 1, y))), [(Math.cos(a) * r) / s[0], (y - 0.5) / s[1], (Math.sin(a) * r) / s[2]]); }) : [this.vn([c[0], c[1] + s[1], c[2]], mul(color, tone * light), [0, 1, 0])]));
    for (let i = 0; i + 1 < V.length; i++) for (let j = 0; j < n; j++) { const q = (j + 1) % n, a = V[i], b = V[i + 1]; M.addFace(b.length > 1 ? [a[q], a[j], b[j], b[q]] : [a[q], a[j], b[0]], { smooth: true }); }
    return this;
  }
  cobble(desc, c, s, color, o = {}) { return desc.surface === 'stone' ? super.cobble(desc, c, s, color, o) : this.ball(desc, c, s, color, { sides: o.sides ?? 7, rows: o.simple ? 2 : 3 }); }

  done(shade = {}) {
    const out = super.done();
    out.autoSmoothAngle = this.pick(0.95, 1.2, null); // lips of turned things stay crisp
    if (shade) closeIn(out, this.level, shade);
    return out;
  }
}

/** Soft shade between the parts, multiplied into the vertex colours. ground: the model stands on y = 0. */
export function closeIn(mesh, level, { strength = 0.72, ground = true, cells = [56, 34, 20][level], reach = 0.16 } = {}) {
  const seen = new Map(), verts = [], position = [], normal = [], index = [], n = new Vector3();
  for (const f of mesh.faces) {
    f.normal(n);
    const ids = f.v.map((v) => {
      let i = seen.get(v);
      if (i === undefined) { seen.set(v, (i = verts.length)); verts.push(v); position.push(v.p.x, ground ? Math.max(0, v.p.y) : v.p.y, v.p.z); normal.push(0, 0, 0); }
      const q = v.n ?? n;
      normal[i * 3] += q.x; normal[i * 3 + 1] += q.y; normal[i * 3 + 2] += q.z;
      return i;
    });
    for (let i = 1; i + 1 < ids.length; i++) index.push(ids[0], ids[i], ids[i + 1]);
  }
  if (!verts.length) return;
  for (let i = 0; i < normal.length; i += 3) { const l = Math.hypot(normal[i], normal[i + 1], normal[i + 2]) || 1; normal[i] /= l; normal[i + 1] /= l; normal[i + 2] /= l; }
  const ao = occlusion({ position, normal, index, count: verts.length }, { reach, cells, ground, strength });
  const lit = new Set();
  for (const f of mesh.faces) if (mesh.materials[f.mat].glow || mesh.materials[f.mat].emissive) for (const v of f.v) lit.add(v);
  verts.forEach((v, i) => {
    if (!v.col) return;
    const k = Math.max(v.open ?? 0, lerp(1, ao[i], lit.has(v) ? 0.35 : 1));
    v.col = v.col.clone();
    v.col.r *= lerp(0.44, 1, k); v.col.g *= lerp(0.42, 1, k); v.col.b *= lerp(0.5, 1, k);
  });
}

/** Registers an asset from build(kit, params, rng): one builder for all detail levels. shade: options of closeIn(); close: see TownKit. */
export function define(name, { build, shade, close = Infinity, ...def }) {
  const make = (p, rng, level) => { const k = new TownKit(rng, level); k.close = close; build(k, p, rng); return k.done(shade); };
  defineAsset(name, {
    settle: true, ...def,
    lod: { levels: [1, 2].map((level) => (_, p, __, ctx) => make(p, makeRng(`${name}:${ctx.seed}`), level)) },
    build: (p, rng) => make(p, rng, 0),
  });
}

// ------------------------------------------------------------------ walls

/** The four outer walls of a w x d box. */
export function walls(w, d) {
  const x = w / 2, z = d / 2;
  return {
    front: Object.assign((u, v, o = 0) => [u, v, z + o], { half: x }),
    back: Object.assign((u, v, o = 0) => [-u, v, -z - o], { half: x }),
    right: Object.assign((u, v, o = 0) => [x + o, v, -u], { half: z }),
    left: Object.assign((u, v, o = 0) => [-x - o, v, u], { half: z }),
  };
}

/** Upright rectangle in a wall, lo / hi: colours at its foot and top. */
export const rect = (k, desc, at, u0, u1, v0, v1, o, lo, hi = lo) => { const a = col(lo), b = col(hi); return k.face(desc, [at(u0, v0, o), at(u1, v0, o), at(u1, v1, o), at(u0, v1, o)], [a, a, b, b]); };

const FACE = { f: 'Z', u: 'Y', d: 'y', l: 'x', r: 'X' };
/** Box standing on a wall from o0 to o1. faces: f front, u up, d down, l left, r right; r: radius of its edges (near level). */
export function panel(k, desc, at, u0, u1, v0, v1, o0, o1, color, faces = 'fudlr', r = null) {
  const c = col(color), hi = mul(c, 1.03), lo = mul(c, 0.95), side = 0.93;
  const tone = { f: [lo, hi], u: [mul(c, 1.06), mul(c, 1.06)], d: [mul(c, 0.7), mul(c, 0.7)], l: [mul(lo, side), mul(hi, side)], r: [mul(lo, side), mul(hi, side)] };
  r ??= Math.min(0.03, Math.min(Math.abs(u1 - u0), Math.abs(v1 - v0), Math.abs(o1 - o0) * 1.4) * 0.3);
  if (k.high(at(u0, v0, o0))) r = 0;
  if (!k.level && r >= 0.005 && faces.length > 1) {
    const back = { Z: 'f', Y: 'u', y: 'd', x: 'l', X: 'r' };
    k.rounded(desc, at, [u0, v0, o0], [u1, v1, o1], [...faces].map((f) => FACE[f]), r, (f, up) => tone[back[f]][+up]);
    return;
  }
  for (const f of faces) {
    const [a, b] = tone[f];
    if (f === 'f') rect(k, desc, at, u0, u1, v0, v1, o1, a, b);
    else if (f === 'u') k.face(desc, [at(u0, v1, o1), at(u1, v1, o1), at(u1, v1, o0), at(u0, v1, o0)], a);
    else if (f === 'd') k.face(desc, [at(u0, v0, o0), at(u1, v0, o0), at(u1, v0, o1), at(u0, v0, o1)], a);
    else if (f === 'l') k.face(desc, [at(u0, v0, o0), at(u0, v0, o1), at(u0, v1, o1), at(u0, v1, o0)], [a, a, b, b]);
    else k.face(desc, [at(u1, v0, o1), at(u1, v0, o0), at(u1, v1, o0), at(u1, v1, o1)], [a, a, b, b]);
  }
}

const wave = (x, y, s) => Math.sin(x * 0.71 + s) * Math.sin(y * 0.53 + s * 1.7 + 0.4 * Math.sin(x * 0.31)) * 0.6 + Math.sin(x * 0.27 - y * 0.41 + s * 2.3) * 0.4;

/** Paint of a wall that has stood for a while. top: height where it is bleached most; stains: [{ u, w, v }] sills above it. */
export function weathered(color, { top = 6, seed = 0, stains = [], moss = '#8d9468', foot = 0.9 } = {}) {
  const base = col(color), cool = mix(mul(base, 0.86), '#b08f8a', 0.09), warm = mul(mix(base, '#fff1cf', 0.2), 1.04);
  return (u, v) => {
    const c = mix(cool, warm, smoothstep(-0.1, 1.05, v / top)).multiplyScalar(1 + wave(u, v, seed) * 0.028);
    if (v < foot) { const k = (1 - Math.max(0, v) / foot) ** 1.4; c.lerp(mul(mix(base, moss, 0.6), 0.72), k * (0.4 + 0.12 * wave(u * 2.3, 0, seed + 2))); }
    for (const s of stains) { const d = s.v - v, side = Math.abs(u - s.u) - s.w / 2; if (d > -0.05 && d < 1.3 && side < 0.12) c.multiplyScalar(1 - 0.12 * (1 - Math.max(0, d) / 1.3) * (1 - smoothstep(-0.3, 0.12, side))); }
    return c;
  };
}

/** Big face painted by paint(u, v), fine enough for soft shade; lines: extra cuts [us, vs]. */
export function wall(k, desc, at, u0, u1, v0, v1, paint, { o = 0, step = 1.7, lines = [[], []] } = {}) {
  const cuts = (a, b, extra, most) => {
    const at = [a, ...extra.filter((q) => q > a + 0.12 && q < b - 0.12).sort((p, q) => p - q), b], out = [a];
    for (let i = 1; i < at.length; i++) { if (at[i] - out[out.length - 1] < 0.12 && i < at.length - 1) continue; const from = out[out.length - 1], n = Math.max(1, Math.round((at[i] - from) / most)); for (let j = 1; j <= n; j++) out.push(lerp(from, at[i], j / n)); }
    return out;
  };
  const L = k.level, U = cuts(u0, u1, L ? [] : lines[0], k.pick(step, 1e9)), V = cuts(v0, v1, L > 1 ? [] : [0, 0.85, ...(L ? [] : lines[1])], k.pick(step, 4.2, 1e9));
  const rows = k.sheet(desc, U.length - 1, V.length - 1, (_, __, i, j) => ({ p: at(U[i], V[j], o), c: paint(U[i], V[j]) }), { smooth: false });
  rows.forEach((r, j) => { if (j && j < rows.length - 1) for (const v of r) v.open = L ? 0.9 : 0.72; }); // so few corners would smear the shade of small things over the wall
}

/**
 * Moulded frame round an opening u0..u1, v0..v1: width w, standing out from o0 to o1, falling to `inner` at the opening.
 * The profile is rounded on both sides.
 */
export function frame(k, desc, at, u0, u1, v0, v1, w, o0, o1, color, { inner = o0, bevel = 0.02, foot = true } = {}) {
  const c = col(color), L = k.level, b = Math.min(bevel, w * 0.3);
  if (L > 1) return;
  const far = k.high(at(u0, v0, 0));
  const prof = L ? [[w, o1], [0, o1]] : [[w, o0], [w - b, o1], [b, o1], [0, inner]];
  const tone = L ? [1, 1] : [0.9, 1.05, 1.03, 0.72], O = at(0, 0, 0), dir = (u, v, o) => { const q = at(u, v, o); return new Vector3(q[0] - O[0], q[1] - O[1], q[2] - O[2]).normalize(); };
  const corner = (i, e, s) => { const x = i === 0 || i === 3 ? u0 - e : u1 + e, y = i < 2 ? v0 - (foot ? e : 0) : v1 + e; return at(x, y, s); };
  for (let i = foot ? 0 : 1; i < 4; i++) {
    const j = (i + 1) % 4, away = [[0, -1], [1, 0], [0, 1], [-1, 0]][i], up = [0.92, 1, 1.05, 1][i];
    const n = L ? [dir(0, 0, 1), dir(0, 0, 1)] : [dir(...away, 0), dir(0, 0, 1), dir(0, 0, 1), dir(-away[0], -away[1], 0)];
    const row = prof.map(([e, s], q) => [corner(i, e, s), corner(j, e, s)].map((p) => k.vn(p, mul(c, tone[q] * up), n[q])));
    for (let q = far ? 1 : 0; q + 1 < row.length; q++) k.out(desc, [row[q][0], row[q][1], row[q + 1][1], row[q + 1][0]]);
  }
}

/**
 * Field of glazed tiles in a darker bed. bands: every so many courses one in the second colour; check: soft chequers.
 * One quad from level 1 on.
 */
export function tiles(k, at, u0, u1, v0, v1, o, color, { size = [0.42, 0.3], vary = 0.025, second = null, bands = 0, check = false } = {}) {
  const { rng } = k, other = second && mix(second, color, 0.35), mean = mul(second ? mix(color, other, check ? 0.5 : bands ? 1 / bands : 0) : color, 0.97);
  if (k.level) { rect(k, GLAZE, at, u0, u1, v0, v1, o, mul(mean, 0.97), mean); return; }
  const big = !check && k.high(at(u0, v0 + 1, o)) ? 1.45 : 1, nu = Math.max(1, Math.round((u1 - u0) / size[0] / big)), nv = Math.max(1, Math.round((v1 - v0) / size[1] / big)), g = 0.009;
  rect(k, GLAZE, at, u0, u1, v0, v1, o - 0.012, mul(mean, 0.62));
  for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) {
    const c = mul((check ? (i + j) % 2 : bands && j % bands === bands - 1) ? other : color, 1 + rng.range(-vary, vary));
    rect(k, GLAZE, at, lerp(u0, u1, i / nu) + g, lerp(u0, u1, (i + 1) / nu) - g, lerp(v0, v1, j / nv) + g, lerp(v0, v1, (j + 1) / nv) - g, o, mul(c, 0.96), mul(c, 1.05));
  }
}

/** Lying cylinder from a to b with closed ends. */
export function drum(k, desc, a, b, r, color, sides = 12) {
  k.rod(desc, [a, b], r, r, { sides, colors: [mul(color, 0.72), mul(color, 1.1)], end: mul(color, 0.92) });
}

/**
 * Skin over cross sections: rings[i] = points of one section, all of the same length. paint(i, j) colours; skip(i, j) leaves
 * faces out; caps close the ends. It turns itself so that it looks outwards.
 */
export function loft(k, desc, rings, paint, { caps = [true, true], skip = null, closed = true, smooth = true } = {}) {
  const n = rings[0].length, rows = rings.map((r, i) => r.map((p, j) => k.vert(p, col(paint(i, j))))), mid = rows.map((r) => r.reduce((a, v) => a.add(v.p), new Vector3()).divideScalar(n)), quads = [], m = k.mesh(desc);
  let out = 0;
  for (let i = 0; i + 1 < rows.length; i++) for (let j = 0; j < (closed ? n : n - 1); j++) {
    const q = (j + 1) % n, f = [rows[i][j], rows[i][q], rows[i + 1][q], rows[i + 1][j]];
    newell(f, _a); _b.copy(f[0].p).add(f[2].p).multiplyScalar(0.5).sub(mid[i].clone().add(mid[i + 1]).multiplyScalar(0.5));
    out += _a.dot(_b);
    if (!skip?.(i, j)) quads.push(f);
  }
  for (const f of quads) m.addFace(out < 0 ? f.reverse() : f, { smooth });
  for (const [e, i] of [[0, 0], [1, rings.length - 1]]) if (caps[e]) {
    const f = rows[i].map((v) => v.clone()), away = mid[i].clone().sub(mid[e ? i - 1 : 1]);
    if (newell(f, _a).dot(away) < 0) f.reverse();
    m.addFace(f, { smooth: false });
  }
}

/** Rounded section in the plane at(x, y): half width w, from y0 to y1; e = 2 is an ellipse, more is boxier. */
export const oval = (at, w, y0, y1, n = 12, e = 3) => Array.from({ length: n }, (_, i) => { const a = ((i + 0.5) / n) * TAU, c = Math.cos(a), s = Math.sin(a), q = 2 / e; return at(Math.sign(c) * Math.abs(c) ** q * w, (y0 + y1) / 2 + Math.sign(s) * Math.abs(s) ** q * (y1 - y0) / 2); });

export { col, mix, mul } from './village-kit.js';
export { TAU, clamp, lerp, smoothstep } from '../modeler/math.js';
export const ring = (n, fn) => Array.from({ length: n }, (_, i) => fn((i / n) * TAU, i));
