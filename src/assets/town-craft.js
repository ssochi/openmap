// Shared pieces of the landmarks (town-hall.js) and the street furniture (town-street.js), made with town-kit.js: thick
// walls with openings, windows set back in them, round corners, laid stone, bare bricks, carved timber, tiled slopes,
// sacks and drying corn. Everything takes the detail level from the kit.
//
// A wall is a frame at(u, v, o) as in town-kit.js. An opening is { u, w, v0, v1, arch, door }: middle, width, foot, head,
// rise of a round head (0 = straight), door: 1 = it stands on the floor (no sill); or { u, v, round } for a moon window.
import { Vector3 } from 'three';
import {
  CLAY, GLASS, GLAZE, GLOW, PAINT, PANE, STONE, STRAW, TAU, WALL, WOOD,
  clamp, col, frame, lerp, mix, mul, panel, rect, smoothstep,
} from './town-kit.js';
import { CANVAS, tileRun } from './town-parts.js';

export const GOLD = ['#c9822a', '#f6c55c'], TEAL = ['#3f5f68', '#86a5a4'], OAK = ['#a5683a', '#e0a866'], LACQUER = ['#a03a28', '#d85f42'], JADE = '#3c8d80', GILT = '#e9b048', BRICK = '#c9583d', CREAM = '#fff0cf';

/** Paper: of lanterns (lit when it gets dark) and of windows with a lamp behind them (lit by day, too). */
export const PAPER = { ...GLASS, surface: 'paper' }, LIT = { ...GLOW, surface: 'paper' };

/** Runs fn as if everything were near: for the round things that people look at although they hang high. */
export function near(k, fn) { const c = k.close; k.close = Infinity; fn(); k.close = c; }

/** Directions of a wall frame: (right, up, out) -> vector. */
export const facing = (at) => { const z = at(0, 0, 0); return (u, v, o) => { const q = at(u, v, o); return [q[0] - z[0], q[1] - z[1], q[2] - z[2]]; }; };

/** Wall paint with broad hand-painted changes: rosy and honey-coloured clouds, darker and cooler under the eaves (top) and near the ground. */
export const washed = (color, { top = 4, seed = 1, eave = 0.2, foot = '#b0705a' } = {}) => { const c = col(color); return (u, v) => { const s = Math.sin(u * 1.05 + seed * 2.1 + v * 0.5) * Math.sin(v * 0.9 - u * 0.35 + seed), q = 1 - smoothstep(0.2, 1.5, v); return mul(mix(mix(c, s > 0 ? '#ffa374' : '#ffe8c0', Math.abs(s) * 0.36), foot, q * 0.4), (1 + 0.05 * s) * (1 - eave * smoothstep(top - 1.0, top, v))); }; };

/** Rows of [u, v, o, colour, [nu, nv, no]] joined to a skin that looks the way its normals do. */
export function quilt(k, desc, at, rows, { closed = false, smooth = true, dir = facing(at) } = {}) {
  const V = rows.map((r) => r.map(([u, v, o, c, n]) => k.vn(at(u, v, o), col(c), dir(...n)))), n = rows[0].length;
  for (let i = 0; i + 1 < V.length; i++) for (let j = 0; j < (closed ? n : n - 1); j++) { const q = (j + 1) % n; k.out(desc, [V[i][j], V[i][q], V[i + 1][q], V[i + 1][j]], smooth); }
  return V;
}

/** One quad that takes the light like a small cushion: its normals lean away from the middle. n: the way it looks. */
export function pillow(k, desc, pts, colors, n, lean = 0.22) {
  const m = [0, 1, 2].map((i) => pts.reduce((s, p) => s + p[i], 0) / pts.length), size = Math.hypot(...pts[0].map((v, i) => v - m[i])) || 1, N = new Vector3(...n).normalize();
  k.out(desc, pts.map((p, i) => k.vn(p, col(Array.isArray(colors) ? colors[i] : colors), [0, 1, 2].map((j) => N.getComponent(j) + ((p[j] - m[j]) / size) * lean))));
}

const flat = (P) => P.reduce((s, [x, y], i) => { const [a, b] = P[(i + 1) % P.length]; return s + x * b - a * y; }, 0);

/**
 * Board cut to an outline pts of [u, v], from o0 to o1, its rim rounded by r: brackets, scrolls, gable fields. both: also
 * finished at the back. The outline may have hollows.
 */
export function carve(k, desc, at, pts, o0, o1, color, { r = 0.025, both = false, side = 0.86, top = 1.05 } = {}) {
  const L = k.level, P = flat(pts) < 0 ? [...pts].reverse() : pts, n = P.length, dir = facing(at), c = col(color);
  if (k.high(at(P[0][0], P[0][1], o0))) r = 0;
  const N = P.map((_, i) => { const a = P[(i + n - 1) % n], b = P[(i + 1) % n], x = b[1] - a[1], y = a[0] - b[0], l = Math.hypot(x, y) || 1; return [x / l, y / l]; });
  const y0 = Math.min(...P.map((q) => q[1])), y1 = Math.max(...P.map((q) => q[1])), tone = (q) => lerp(0.93, top, (q[1] - y0) / (y1 - y0 || 1));
  const cap = (o, e, s) => k.out(desc, P.map((q, i) => k.vn(at(q[0] - N[i][0] * e, q[1] - N[i][1] * e, o), mul(c, tone(q)), dir(0, 0, s))), false);
  if (L) { cap(o1, 0, 1); if (both) cap(o0, 0, -1); if (L < 2 && Math.abs(o1 - o0) > 0.12) quilt(k, desc, at, [o0, o1].map((o) => P.map((q, i) => [q[0], q[1], o, mul(c, side * tone(q)), [N[i][0], N[i][1], 0]])), { closed: true }); return; }
  const ringAt = (o, e, z, t) => P.map((q, i) => [q[0] - N[i][0] * e, q[1] - N[i][1] * e, o, mul(c, t * tone(q)), [N[i][0] * (z ? 0.55 : 1), N[i][1] * (z ? 0.55 : 1), z]]);
  const rows = [ringAt(both && r ? o0 + r : o0, 0, 0, side), ringAt(o1 - r, 0, 0, side + 0.06)];
  if (r) { rows.push(ringAt(o1, r, 0.8, 1.12)); if (both) rows.unshift(ringAt(o0, r, -0.8, 1)); }
  quilt(k, desc, at, rows, { closed: true });
  cap(o1, r, 1); if (both) cap(o0, r, -1);
}

// ------------------------------------------------------------------ walls

const ROUND = 20, arcOf = (h) => (h.w > 2 ? 10 : 6);
/** Outline of an opening grown by e, from its lower left corner round. */
function rim(h, e) {
  if (h.round) return Array.from({ length: ROUND }, (_, i) => { const a = ((i + 0.5) / ROUND) * TAU; return [h.u + Math.cos(a) * (h.round + e), h.v + Math.sin(a) * (h.round + e)]; });
  const a = h.u - h.w / 2 - e, b = h.u + h.w / 2 + e, y0 = h.v0 - (h.door ? 0 : e), rise = h.arch ?? 0;
  if (!rise) return [[a, y0], [b, y0], [b, h.v1 + e], [a, h.v1 + e]];
  return [[a, y0], [b, y0], ...Array.from({ length: arcOf(h) + 1 }, (_, i) => { const q = (i / arcOf(h)) * Math.PI; return [h.u + Math.cos(q) * (h.w / 2 + e), h.v1 - rise + Math.sin(q) * (rise + e)]; })];
}

/**
 * Painted wall u0..u1, v0..v1 with openings cut into it: round edges, and reveals `deep` metres deep that fall into shade,
 * so that one sees how thick the wall is. From level 1 on a plain face.
 */
export function pierced(k, desc, at, u0, u1, v0, v1, paint, holes = [], { o = 0, step = 1.8, r = 0.05, deep = 0.17 } = {}) {
  const L = k.level;
  const cuts = (a, b, extra, most) => {
    const s = [a, ...extra.filter((q) => q > a + 0.02 && q < b - 0.02).sort((p, q) => p - q), b], out = [a];
    for (let i = 1; i < s.length; i++) { const from = s[i - 1]; if (s[i] - from < 0.012) continue; const n = Math.max(1, Math.round((s[i] - from) / most)); for (let j = 1; j <= n; j++) out.push(lerp(from, s[i], j / n)); }
    return out;
  };
  const H = L ? [] : holes.map((q) => { const h = q.round ? { ...q, w: q.round * 2, v0: q.v - q.round, v1: q.v + q.round } : q; return { h, b: [h.u - h.w / 2 - r, h.u + h.w / 2 + r, h.v0 - (h.door ? 0 : r), h.v1 + r] }; });
  const U = cuts(u0, u1, H.flatMap(({ b }) => [b[0], b[1]]), k.pick(step, 6, 1e9)), V = cuts(v0, v1, [...(L > 1 ? [] : [0, 0.9]), ...H.flatMap(({ b }) => [b[2], b[3]])], k.pick(step, 4, 1e9)), dir = facing(at), n = dir(0, 0, 1);
  const P = V.map((v, j) => U.map((u, i) => { const q = k.vn(at(u, v, o), paint(u, v), n); if (i && j && i < U.length - 1 && j < V.length - 1) q.open = 0.72; return q; }));
  for (let j = 0; j + 1 < V.length; j++) for (let i = 0; i + 1 < U.length; i++) {
    const x = (U[i] + U[i + 1]) / 2, y = (V[j] + V[j + 1]) / 2;
    if (!H.some(({ b }) => x > b[0] && x < b[1] && y > b[2] && y < b[3])) k.out(desc, [P[j][i], P[j][i + 1], P[j + 1][i + 1], P[j + 1][i]], false);
  }
  for (const { h } of H) {
    const A = rim(h, r), B = rim(h, 0), m = A.length, top = h.v1 + r, D = h.deep ?? deep, arc = (i) => h.round || (h.arch && i >= 2), mid = [h.u, h.round ? h.v : h.v1 - (h.arch ?? 0)];
    if (h.round) for (const [sx, sy] of [[1, 1], [-1, 1], [-1, -1], [1, -1]]) { // the four corners round the moon
      const Q = A.filter(([x, y]) => (x - h.u) * sx > 0 && (y - h.v) * sy > 0), g = h.round + r, f = [[h.u + sx * g, h.v + sy * g], [h.u + (sx * sy > 0 ? 0 : sx * g), h.v + (sx * sy > 0 ? sy * g : 0)], ...[...Q].reverse(), [h.u + (sx * sy > 0 ? sx * g : 0), h.v + (sx * sy > 0 ? 0 : sy * g)]];
      k.out(desc, f.map(([x, y]) => k.vn(at(x, y, o), paint(x, y), n)), false);
    }
    if (h.arch) for (let i = 2; i + 1 < m; i++) { // between the round head and the straight cut
      const p = A[i], q = A[i + 1], f = [p, [p[0], top], [q[0], top], q].filter(([x, y], j, a) => !a.slice(0, j).some(([s, t]) => Math.abs(s - x) + Math.abs(t - y) < 1e-3));
      if (f.length > 2) k.out(desc, f.map(([x, y]) => k.vn(at(x, y, o), paint(x, y), n)), false);
    }
    for (let i = h.door ? 1 : 0; i < m; i++) {
      const j = (i + 1) % m, e = [A[j][0] - A[i][0], A[j][1] - A[i][1]], l = Math.hypot(...e) || 1, own = [-e[1] / l, e[0] / l];
      const inward = [i, j].map((q) => { if (!(arc(i) && arc(j))) return own; const x = mid[0] - A[q][0], y = mid[1] - A[q][1], d = Math.hypot(x, y) || 1; return [x / d, y / d]; });
      const lit = own[1] > 0.5 ? 1.08 : own[1] < -0.3 ? 0.72 : 0.88, row = (Q, d, f, nz) => [i, j].map((q, s) => [Q[q][0], Q[q][1], o - d, mul(paint(A[q][0], A[q][1]), f), nz ? [0, 0, 1] : [inward[s][0], inward[s][1], 0]]);
      quilt(k, desc, at, [row(A, 0, 1.05, 1), row(B, r, 1.02 * (0.5 + lit / 2)), row(B, D, lit * 0.78)]);
    }
  }
}

/** Round upright edge of a building at the corner (x, z) that points to (sx, sz). paint(v): colour at a height. */
export function corner(k, desc, x, z, sx, sz, r, v0, v1, paint, rows = 3) {
  if (k.level > 1) return;
  const n = k.pick(3, 1), m = k.pick(rows, 1);
  const V = Array.from({ length: m + 1 }, (_, i) => { const y = lerp(v0, v1, i / m); return Array.from({ length: n + 1 }, (_, j) => { const a = (j / n) * Math.PI / 2, c = Math.cos(a), s = Math.sin(a); return k.vn([x - sx * r + sx * c * r, y, z - sz * r + sz * s * r], mul(paint(y), 1.04), [sx * c, 0, sz * s]); }); });
  for (let i = 0; i < m; i++) for (let j = 0; j < n; j++) k.out(desc, [V[i][j], V[i][j + 1], V[i + 1][j + 1], V[i + 1][j]]);
}

/**
 * Window set back in an opening: thick moulded frame, stout bars, panes that each lean a little differently, a stone sill.
 * inside: 'curtain' | 'sacks' | 'jars' | 'lamp' | ''; leaf: -1 | 1 a casement of that side stands open; shutters: colour of
 * boards folded back against the wall (closed: 1 = pulled to); lit: 1 = a lamp burns behind it by day.
 */
export function sash(k, at, h, { deep = 0.17, tone = '#f7ecd0', bars = [2, 2], inside = '', curtain = '#f6e2bd', glass = PANE, leaf = 0, sill = '#efe2c8', shutters = null, closed = 0, lit = 0 } = {}) {
  const { rng } = k, L = k.level, B = rim(h, 0), x0 = h.u - h.w / 2, x1 = h.u + h.w / 2, top = h.v1 - (h.arch ?? 0), o = -deep, lo = col(glass[0]), hi = col(glass[1]), tint = (y) => mix(lo, hi, smoothstep(0, 1, (y - h.v0) / (h.v1 - h.v0)));
  if (shutters && L < 2) for (const s of [-1, 1]) { // closed: they are pulled to, nothing to see behind them
    const w = h.w * 0.5, a = closed ? (s < 0 ? x0 : h.u) : s < 0 ? x0 - 0.1 - w : x1 + 0.1, H = top - h.v0;
    if (L) { rect(k, PAINT, at, a, a + w, h.v0, top, 0.05, mul(shutters, 0.9), shutters); continue; }
    for (let i = 0; i < 3; i++) panel(k, WOOD, at, a + (w * i) / 3 + 0.006, a + (w * (i + 1)) / 3 - 0.006, h.v0, top, 0, 0.045, mul(shutters, [1, 0.93, 1.06][i]), 'fu' + (i ? '' : 'l') + (i > 1 ? 'r' : ''), 0);
    for (const y of [0.2, 0.8]) panel(k, WOOD, at, a + 0.03, a + w - 0.03, h.v0 + H * y - 0.045, h.v0 + H * y + 0.045, 0.04, 0.075, mul(shutters, 1.14), 'fu', 0);
  }
  if (L) {
    k.face(PAINT, rim(h, 0.05).map(([u, v]) => at(u, v, 0.012)), mul(tone, 0.9));
    if (L < 2) k.face(GLASS, B.map(([u, v]) => at(u, v, 0.024)), B.map(([, v]) => tint(v)));
    if (sill && L < 2) rect(k, STONE, at, x0 - 0.12, x1 + 0.12, h.v0 - 0.13, h.v0, 0.1, sill);
    return;
  }
  const GL = lit ? LIT : GLASS;
  if (closed) { if (sill) panel(k, STONE, at, x0 - 0.13, x1 + 0.13, h.v0 - 0.14, h.v0 + 0.006, -0.06, 0.13, sill, 'fulr', 0.03); return; }
  const f = 0.075, g = o + 0.012, nu = bars[0] + 1, nv = bars[1] + 1, U = (i) => lerp(x0 + f * 0.6, x1 - f * 0.6, i / nu), V = (j) => lerp(h.v0 + f * 0.6, top - (h.arch ? 0 : f * 0.6), j / nv), open = (i) => leaf && (leaf < 0 ? i < nu / 2 : i >= nu / 2);
  for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) {
    const a = U(i), b = U(i + 1), c = V(j), d = V(j + 1);
    if (open(i)) { k.face(GLASS, [at(a, c, g), at(b, c, g), at(b, d, g), at(a, d, g)], [c, c, d, d].map((y) => mix('#7a4a2c', '#d99a55', (y - h.v0) / (top - h.v0) * 0.8 + 0.1))); continue; }
    const t = rng.range(0.9, 1.07), s = rng.range(-0.12, 0.12), at4 = [[a, c, -s], [b, c, s], [b, d, s], [a, d, -s]]; // every pane hangs a little differently in its putty
    k.face(GL, at4.map(([u, v]) => at(u, v, g)), at4.map(([, v, q]) => mul(mix(tint(v), v > c + 0.01 ? '#ffffff' : lo, 0.16 + q * 0.5), t)));
  }
  if (h.arch) { const m = (B.length - 3) / 2, c = at(h.u, top, g); for (let s = 0; s < 2; s++) { const A = B.slice(2 + s * m, 3 + (s + 1) * m), t = rng.range(0.94, 1.08); k.face(GLASS, [c, ...A.map(([u, v]) => at(u, v, g))], [mul(tint(top), t), ...A.map(([, v]) => mul(mix(tint(v), '#ffffff', 0.12), t))]); } }
  if (inside === 'curtain') for (const s of [-1, 1]) {
    const e = s < 0 ? x0 : x1, wide = rng.range(0.24, 0.34) * h.w, c = mix(curtain, hi, 0.16);
    k.sheet(CANVAS, 4, 3, (a, b) => { const t = 1 - b, q = wide * [1, 0.72, 0.42, 0.6][Math.round(b * 3)]; return { p: at(e - s * a * q, lerp(h.v0, top, t), g + 0.012 + 0.012 * Math.sin(a * Math.PI * 4)), c: mul(c, (Math.round(a * 4) % 2 ? 0.86 : 1.05) * lerp(0.84, 1.02, t)) }; }, { flip: s < 0 });
  } else if (inside === 'sacks' || inside === 'jars') {
    const n = inside === 'jars' ? 4 : 3, w = (x1 - x0) / n;
    for (let i = 0; i < n; i++) {
      const u = x0 + w * (i + 0.5), y = inside === 'jars' ? w * rng.range(0.8, 1.15) : h.w * rng.range(0.24, 0.36), q = w * (inside === 'jars' ? 0.34 : 0.56), c = mix(inside === 'jars' ? rng.pick(['#d98a5c', '#efd9a4', '#7ba58c', '#c9705c']) : rng.pick(['#e6c184', '#d9ad6c', '#efd3a0']), lo, 0.2);
      const S = inside === 'jars' ? [[-0.7, 0], [0.7, 0], [1, 0.4], [0.5, 0.84], [0.55, 1], [-0.55, 1], [-0.5, 0.84], [-1, 0.4]] : [[-0.95, 0], [0.95, 0], [1, 0.45], [0.55, 0.9], [0.25, 1], [0.4, 1.18], [-0.35, 1.18], [-0.25, 1], [-0.6, 0.88], [-1, 0.4]];
      k.face(PAINT, S.map(([a, b]) => at(u + a * q, h.v0 + b * y, g + 0.008 + i * 0.002)), S.map(([, b]) => mul(c, lerp(0.72, 1.05, b))));
    }
  } else if (inside === 'lamp') { const u = h.u + h.w * 0.12, v = lerp(h.v0, top, 0.72), q = h.w * 0.13; k.face(GLASS, Array.from({ length: 10 }, (_, i) => at(u + Math.cos((i / 10) * TAU) * q, v + Math.sin((i / 10) * TAU) * q, g + 0.01)), mul('#ffe9b0', 1.05)); k.face(PAINT, [at(u - q * 1.5, v + q * 0.6, g + 0.014), at(u + q * 1.5, v + q * 0.6, g + 0.014), at(u + q * 0.4, v + q * 1.8, g + 0.014), at(u - q * 0.4, v + q * 1.8, g + 0.014)], mix(JADE, lo, 0.3)); }
  // Frame along the outline, then the bars.
  const C = rim(h, -f), m = B.length;
  for (let i = h.door ? 1 : 0; i < m; i++) { const j = (i + 1) % m, e = [B[j][0] - B[i][0], B[j][1] - B[i][1]], l = Math.hypot(...e) || 1, q = [-e[1] / l, e[0] / l]; quilt(k, PAINT, at, [[i, j].map((s) => [B[s][0], B[s][1], o + 0.085, mul(tone, q[1] < -0.3 ? 0.86 : 1.02), [0, 0, 1]]), [i, j].map((s) => [C[s][0], C[s][1], o + 0.075, mul(tone, q[1] > 0.5 ? 1.08 : 0.98), [q[0] * 0.5, q[1] * 0.5, 1]]), [i, j].map((s) => [C[s][0], C[s][1], g, mul(tone, 0.7), [q[0], q[1], 0]])]); }
  for (let i = 1; i < nu; i++) { const x = U(i), e = i * 2 === nu ? 0.036 : 0.024; panel(k, PAINT, at, x - e, x + e, h.v0, top, g, o + (e > 0.03 ? 0.08 : 0.062), tone, 'flr', 0); }
  for (let j = 1; j < nv + (h.arch ? 1 : 0); j++) { const y = V(j), e = j === nv ? 0.036 : 0.022; panel(k, PAINT, at, x0, x1, y - e, y + e, g, o + (e > 0.03 ? 0.08 : 0.058), tone, 'fud', 0); }
  if (h.arch) for (const a of [0.27, 0.5, 0.73]) { const q = a * Math.PI; k.beam(PAINT, at(h.u, top, o + 0.04), at(h.u + Math.cos(q) * (h.w / 2 - 0.04), top + Math.sin(q) * (h.arch - 0.04), o + 0.04), 0.045, 0.045, { colors: [tone, tone], end: null, r: 0 }); }
  if (leaf) { // the open casement, seen from both sides
    const w = h.w / 2 - 0.02, s = leaf, ex = s < 0 ? x0 : x1, a = 1.95, cu = Math.cos(a) * -s, su = Math.sin(a), Q = (x, v, t) => at(ex + cu * x + su * t * -s, v, 0.02 + su * x - Math.cos(a) * t), y0 = h.v0 + 0.03, y1 = top - 0.03;
    for (const [p, q] of [[[0.03, y0], [0.03, y1]], [[w, y0], [w, y1]], [[0, y0 + 0.03], [w, y0 + 0.03]], [[0, y1 - 0.03], [w, y1 - 0.03]], [[0, (y0 + y1) / 2], [w, (y0 + y1) / 2]]]) k.beam(PAINT, Q(p[0], p[1], 0), Q(q[0], q[1], 0), 0.06, 0.05, { colors: [mul(tone, 0.95), tone], end: null, r: 0 });
    const P = [[0.03, y0], [w, y0], [w, y1], [0.03, y1]].map(([x, v]) => Q(x, v, 0)); k.face(GLASS, P, [lo, lo, hi, hi]); k.face(GLASS, [...P].reverse(), [hi, hi, lo, lo]);
  }
  if (sill && !h.door) panel(k, STONE, at, x0 - 0.13, x1 + 0.13, h.v0 - 0.14, h.v0 + 0.006, -0.06, 0.13, sill, 'fudlr', 0.03);
}

/** Courses of laid stones, each a cushion of its own, from u0 to u1. */
export function stones(k, at, u0, u1, v0, v1, { rows = 1, size = 0.7, proud = 0.07, o = 0, color = '#dcc79c', tones = ['#e6cfa2', '#d3bb8e', '#eedab0', '#cbb68c'], desc = STONE } = {}) {
  const { rng } = k;
  if (k.level) { rect(k, desc, at, u0, u1, v0, v1, o + proud, mul(color, 0.82), mul(color, 1.02)); if (k.level < 2) k.face(desc, [at(u0, v1, o + proud), at(u1, v1, o + proud), at(u1, v1, o), at(u0, v1, o)], mul(color, 1.08)); return; }
  const g = 0.012, e = Math.min(0.045, ((v1 - v0) / rows) * 0.22);
  for (let r = 0; r < rows; r++) {
    const y0 = lerp(v0, v1, r / rows), y1 = lerp(v0, v1, (r + 1) / rows), n = Math.max(1, Math.round((u1 - u0) / size)), T = Array.from({ length: n + 1 }, (_, i) => (i % n === 0 ? i / n : (i + rng.range(-0.16, 0.16) + (r % 2 ? 0.5 / n : 0)) / n));
    for (let i = 0; i < n; i++) {
      const a = lerp(u0, u1, T[i]) + g, b = lerp(u0, u1, T[i + 1]) - g, c = mul(rng.pick(tones), rng.range(0.96, 1.04)), p = o + proud * rng.range(0.85, 1.15), lo = mul(c, lerp(0.84, 0.98, r / rows)), hi = mul(c, 1.05);
      quiltRing(k, desc, at, [[a, y0 + g / 2], [b, y0 + g / 2], [b, y1 - g / 2], [a, y1 - g / 2]], [[a + e, y0 + e], [b - e, y0 + e], [b - e, y1 - e], [a + e, y1 - e]], o, p, lo, hi);
    }
  }
}

/** Bevelled cushion between an outer ring at o and an inner one at p. */
function quiltRing(k, desc, at, A, B, o, p, lo, hi) {
  const N = [[0, -1], [1, 0], [0, 1], [-1, 0]], dir = facing(at), I = B.map(([u, v], i) => k.vn(at(u, v, p), i > 1 ? hi : lo, dir(0, 0, 1)));
  k.out(desc, I.slice(), false);
  for (let i = 0; i < 4; i++) { const j = (i + 1) % 4, n = dir(N[i][0], N[i][1], 0.35), t = i === 2 ? 1.12 : i === 0 ? 0.7 : 0.88, O = [i, j].map((q) => k.vn(at(A[q][0], A[q][1], o), mul(i > 1 ? hi : lo, t * 0.9), n)); k.out(desc, [O[0], O[1], I[j], I[i]]); }
}

const blob = (k, u, v, w, h, n = 11) => { const ph = k.rng() * TAU; return Array.from({ length: n }, (_, i) => { const a = (i / n) * TAU, q = 1 + 0.12 * Math.sin(a * 2 + ph) + 0.07 * Math.sin(a * 3 + ph * 2); return [Math.cos(a) * (w / 2) * q, Math.sin(a) * (h / 2) * q, u, v]; }); };
const ringOf = (B, e, o, c, z) => B.map(([x, y, u, v]) => { const l = Math.hypot(x, y); return [u + x + (x / l) * e, v + y + (y / l) * e, o, c, [(x / l) * z[0], (y / l) * z[0], z[1]]]; });

/** Patch where the plaster came off: a handful of real bricks in their courses, the edge of the plaster round them. */
export function bare(k, at, u, v, w, h, wall, { o = 0, brick = '#cf7352' } = {}) {
  if (k.level) return;
  const { rng } = k, n = facing(at)(0, 0, 1), bw = 0.34, bh = 0.155, m = Math.max(3, Math.round(h / bh)), slant = rng.range(-0.5, 0.5);
  for (let j = 0; j < m; j++) {
    const t = ((j + 0.5) / m) * 2 - 1, half = (w / 1.7) * Math.sqrt(1 - t * t * 0.7) * rng.range(0.7, 1.08), mid = slant * t * w * 0.35, off = j % 2 ? 0.5 : 0;
    const a = Math.round((mid - half) / bw - off), b = Math.max(a + 1, Math.round((mid + half) / bw - off)), x0 = u + (a + off) * bw, x1 = u + (b + off) * bw, y0 = v + (j - m / 2) * bh, y1 = y0 + bh;
    rect(k, WALL, at, x0 - 0.04, x1 + 0.04, y0 - 0.035, y1 + 0.035, o + 0.005, mul(wall, 1.04), mul(wall, 0.9)); // broken edge of the plaster
    rect(k, WALL, at, x0 - 0.014, x1 + 0.014, y0 - 0.01, y1 + 0.012, o + 0.01, mul(brick, 0.74), mul(brick, 0.56));
    for (let i = a; i < b; i++) {
      const p = u + (i + off) * bw + 0.012, q = p + bw - 0.024, c = mul(mix(brick, rng.pick(['#e2936c', '#bd5f46', '#dd8262']), 0.55), rng.range(0.97, 1.05)), z = o + 0.018 + rng.range(0, 0.014);
      pillow(k, WALL, [at(p, y0 + 0.01, z), at(q, y0 + 0.01, z), at(q, y1 - 0.01, z), at(p, y1 - 0.01, z)], [mul(c, 0.9), mul(c, 0.9), mul(c, 1.08), mul(c, 1.08)], n, 0.35);
    }
  }
}

/** A mended place: smooth new plaster in its own tone, a little proud of the wall. */
export function mended(k, at, u, v, w, h, color, o = 0) {
  if (k.level) return;
  const B = blob(k, u, v, w, h, 12);
  k.face(WALL, B.map(([x, y]) => at(u + x, v + y, o + 0.014)), B.map(([, y]) => mul(color, 1 + (y / h) * 0.08)));
  quilt(k, WALL, at, [ringOf(B, 0.045, o + 0.001, mul(color, 0.97), [0.5, 1]), ringOf(B, 0, o + 0.014, mul(color, 1.05), [0.2, 1])], { closed: true });
}

/** Ring of wedge-shaped bricks round the head of an opening, the key stone in the middle. */
export function voussoirs(k, at, h, color, { wide = 0.26, proud = 0.05, key = CREAM, o = 0, n = 7 } = {}) {
  const rise = h.arch, L = k.level, dir = facing(at), P = (a, e, q) => at(h.u - Math.cos(a) * (h.w / 2 + e), h.v1 - rise + Math.sin(a) * (rise + e), o + q);
  if (L > 1) return;
  const m = L ? 5 : n;
  for (let i = 0; i < m; i++) {
    const mid = i === m >> 1, g = L ? 0 : 0.012, a = ((i + g) / m) * Math.PI, b = ((i + 1 - g) / m) * Math.PI, c = mul(mid ? key : color, [1, 0.94, 1.05][i % 3]), q = mid ? proud * 1.7 : proud, e = wide * (mid ? 1.25 : 1), t = (a + b) / 2, nn = dir(-Math.cos(t), Math.sin(t), 0);
    pillow(k, WALL, [P(a, 0.03, q), P(b, 0.03, q), P(b, e, q), P(a, e, q)], [mul(c, 0.92), mul(c, 0.92), mul(c, 1.06), mul(c, 1.06)], dir(0, 0, 1), 0.2);
    if (!L) { k.out(WALL, [P(a, e, q), P(b, e, q), P(b, e, 0), P(a, e, 0)].map((p) => k.vn(p, mul(c, 0.95), nn)), false); k.out(WALL, [P(a, 0.03, q), P(b, 0.03, q), P(b, 0.03, 0), P(a, 0.03, 0)].map((p) => k.vn(p, mul(c, 0.66), nn.map((x) => -x))), false); }
  }
}

/** Moulded ring round a moon window of radius R at (u, v). */
export function moonRing(k, at, u, v, R, color) {
  if (k.level > 1) return;
  const n = k.pick(20, R < 0.7 ? 7 : 12), rows = k.level ? [[R, 0.03, 1, [0, 1]], [R + 0.16, 0.03, 1, [0, 1]]] : [[R + 0.01, -0.02, 0.72, [-1, 0.3]], [R + 0.05, 0.085, 1.12, [-0.35, 1]], [R + 0.14, 0.075, 1.08, [0.4, 1]], [R + 0.18, 0, 0.85, [1, 0.3]]];
  quilt(k, STONE, at, rows.map(([r, o, t, z]) => Array.from({ length: n }, (_, i) => { const a = (i / n) * TAU, x = Math.cos(a), y = Math.sin(a); return [u + x * r, v + y * r, o, mul(color, t * (1 + 0.04 * Math.sin(i * 2.1))), [x * z[0], y * z[0], z[1]]]; })), { closed: true });
}
/** Paper behind the lattice of a moon window, a bough and a vase drawn on it by the light of the room. */
export function moonPane(k, at, u, v, R, o, side = 1) {
  const n = k.pick(20, 12);
  k.face(LIT, Array.from({ length: n }, (_, i) => { const a = (i / n) * TAU; return at(u + Math.cos(a) * (R + 0.02), v + Math.sin(a) * (R + 0.02), o); }), Array.from({ length: n }, (_, i) => mix('#b0743a', '#d9a868', 0.5 + 0.5 * Math.sin((i / n) * TAU))));
  if (k.level) return;
  const S = (pts, c) => k.face(PAINT, pts.map(([x, y]) => at(u + x * side * R, v + y * R, o + 0.012))[side > 0 ? 'slice' : 'reverse'](), mul(c, 1));
  S([[-0.6, -0.72], [-0.28, -0.72], [-0.22, -0.5], [-0.34, -0.3], [-0.54, -0.3], [-0.66, -0.5]], '#c98a52');
  S([[-0.46, -0.3], [-0.4, -0.3], [-0.18, 0.2], [0.2, 0.42], [0.18, 0.47], [-0.24, 0.25]], '#b87a46');
  for (const [x, y, r] of [[0.22, 0.46, 0.13], [-0.02, 0.4, 0.1], [-0.3, 0.1, 0.12], [-0.12, 0.14, 0.09]]) S(Array.from({ length: 7 }, (_, i) => [x + Math.cos((i / 7) * TAU) * r, y + Math.sin((i / 7) * TAU) * r]), '#e59a72');
}
/** Lattice of a moon window: a square set in the round, bars that reach out from it. */
export function moonLattice(k, at, u, v, R, color) {
  if (k.level) return;
  const q = R * 0.46, e = Math.sqrt(R * R - q * q) - 0.01, bar = (a, b) => k.beam(WOOD, at(u + a[0], v + a[1], 0), at(u + b[0], v + b[1], 0), 0.045, 0.055, { colors: [mul(color, 0.9), mul(color, 1.15)], end: null, r: 0 });
  for (const s of [-1, 1]) { bar([s * q, -e], [s * q, e]); bar([-e, s * q], [e, s * q]); bar([0, s * q], [0, s * (R - 0.01)]); bar([s * q, 0], [s * (R - 0.01), 0]); }
}

// ------------------------------------------------------------------ timber

/** Painted beam on a frame: jade fields between gilt bands, a blossom in the middle of each. */
export function paintedBeam(k, at, u0, u1, v0, v1, o0, o1, n, { field = JADE, ground = LACQUER[0], faces = 'fud', blossom = 1 } = {}) {
  const L = k.level, y = (v0 + v1) / 2, h = v1 - v0;
  panel(k, PAINT, at, u0, u1, v0, v1, o0, o1, L ? field : ground, faces, Math.min(0.03, h * 0.1));
  if (L) return;
  for (let i = 0; i < n; i++) {
    const a = lerp(u0, u1, i / n), b = lerp(u0, u1, (i + 1) / n), m = (a + b) / 2, e = (b - a) / 2 - h * 0.42, q = h * 0.36;
    k.face(PAINT, [[m - e, y - q], [m + e, y - q], [m + e + h * 0.24, y], [m + e, y + q], [m - e, y + q], [m - e - h * 0.24, y]].map(([u, v]) => at(u, v, o1 + 0.006)), mul(GILT, 1.0));
    const f = q * 0.76, w = e - h * 0.03; k.face(PAINT, [[m - w, y - f], [m + w, y - f], [m + w + h * 0.19, y], [m + w, y + f], [m - w, y + f], [m - w - h * 0.19, y]].map(([u, v]) => at(u, v, o1 + 0.011)), [0.82, 0.82, 0.95, 1.12, 1.12, 0.95].map((t) => mul(field, t)));
    if (blossom) for (const [r, c, d, s] of [[q * 0.72, GILT, 0.016, 10], [q * 0.52, '#e2694a', 0.02, 8], [q * 0.22, '#ffe9b0', 0.024, 6]]) k.face(PAINT, Array.from({ length: s }, (_, j) => at(m + Math.cos((j / s) * TAU) * r * 1.35, y + Math.sin((j / s) * TAU) * r, o1 + d)), mul(c, 1.03));
  }
}

const ARM = [[-0.5, 0.16], [-0.5, 0.04], [-0.42, -0.05], [-0.28, -0.12], [0.28, -0.12], [0.42, -0.05], [0.5, 0.04], [0.5, 0.16]];
/** Chubby bracket cluster on the head of a post at p: a cushion block, two crossed boat-shaped arms, small blocks on their ends. */
export function brackets(k, p, s = 1, { colors = ['#d85f42', JADE], ry = 0, r = 0.02 } = {}) {
  if (k.level > 1) return;
  k.at(p, { ry, s }, () => {
    if (!k.level) k.box(WOOD, [0, 0.09, 0], [0.34, 0.2, 0.34], colors[0], { faces: 'xXzZy', top: 1.3, r: 0 });
    if (k.level) { k.box(WOOD, [0, 0.3, 0], [1, 0.22, 0.2], colors[1], { faces: 'xXyzZ' }); return; }
    for (const q of [0, 1]) { const at = q ? (u, v, o) => [o, v + 0.31, -u] : (u, v, o) => [u, v + 0.31, o]; carve(k, WOOD, at, ARM, -0.085, 0.085, colors[1], { r, both: true }); for (const e of [-0.42, 0.42]) k.box(WOOD, at(e, 0.225, 0), [0.2, 0.13, 0.2], colors[0], { faces: 'xXzZ', top: 1.25, r: 0 }); }
  });
}

// ------------------------------------------------------------------ roofs

/**
 * Slope of a tiled roof over P(u, s, up) -> point: u 0..1 along the eaves, s 0 at the ridge .. 1 at the eaves. Courses that
 * lie on each other, half-round rows that end in discs, drip tiles, boards under the eaves and a warm underside.
 */
export function slope(k, P, across, { colors, rolls = 12, r = 0.09, nu = 6, nv = 3, lap = 0.04, seg = 2, disc = 1, drip = true, soffit = '#c98c58', board = '#c9583d', thick = 0.14, moss = 0 } = {}) {
  const { rng } = k, L = k.level, dark = col(colors[0]), pale = col(colors[1]), broad = (u, s) => Math.sin(u * 7 + colors[0].length) * Math.sin(s * 3 + u * 5) * 0.5;
  nu = k.pick(nu, Math.max(1, nu >> 1), Math.max(1, nu >> 2)); nv = k.pick(nv, 1); rolls = k.pick(rolls, Math.round(rolls / 2.4), 0);
  const V = (a) => new Vector3(...a), N = (u, s) => { const e = 0.02, a = V(P(Math.min(1, u + e), s)).sub(V(P(Math.max(0, u - e), s))), b = V(P(u, Math.min(1, s + e))).sub(V(P(u, Math.max(0, s - e)))), n = a.cross(b).normalize(); return n.y < 0 ? n.negate() : n; };
  const vert = (u, s, up, c, sign = 1) => k.vn(P(u, s, up), c, N(u, s).multiplyScalar(sign));
  for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) {
    const u0 = i / nu, u1 = (i + 1) / nu, s0 = j / nv, s1 = (j + 1) / nv, up = L ? 0 : lap, C = (u, s, q) => mul(mix(dark, pale, (L ? 0.55 : 0.18) + 0.14 * broad(u, s)), q);
    k.out(CLAY, [vert(u0, s1, up, C(u0, s1, L ? 1.02 : 1.12)), vert(u1, s1, up, C(u1, s1, L ? 1.02 : 1.12)), vert(u1, s0, 0, C(u1, s0, L ? 0.92 : 0.82)), vert(u0, s0, 0, C(u0, s0, L ? 0.92 : 0.82))]);
    if (!L) k.face(CLAY, twist([P(u0, s1), P(u1, s1), P(u1, s1, up), P(u0, s1, up)], P(0.5, 0), P(0.5, 1)), mul(dark, 0.6));
  }
  if (L > 1) return;
  const on = (u, s, up = 0) => { const i = clamp(Math.floor(u * nu), 0, nu - 1), t = u * nu - i, a = P(i / nu, s, up), b = P((i + 1) / nu, s, up); return a.map((v, j) => lerp(v, b[j], t)); }; // on the faces, not on the curve they stand for: no row sinks in
  for (let i = 0; i <= rolls; i++) {
    const u = lerp(0.012, 0.988, i / rolls), c = mul(mix(dark, pale, 0.72 + 0.24 * broad(u, 0.7)), 1 + rng.range(-0.06, 0.05)), m = k.pick(seg, 1);
    tileRun(k, Array.from({ length: m + 1 }, (_, j) => on(u, lerp(1.012, 0.02, j / m), 0.02)), across, L ? r * 1.7 : r, c, { disc, moss: moss * Math.max(0, broad(u * 1.7, 0.4)) });
    if (!L && drip && i < rolls) { const v = lerp(0.012, 0.988, (i + 1) / rolls), D = (t, y) => { const q = on(lerp(u, v, t), 1.008); return [q[0], q[1] + y, q[2]]; }; k.face(CLAY, twist([D(0.16, 0.03), D(0.3, -0.05), D(0.5, -0.1), D(0.7, -0.05), D(0.84, 0.03)], P(0.5, 0), P(0.5, 1)), [0.8, 0.98, 1.1, 0.98, 0.8].map((t) => mul(c, t))); }
  }
  for (let i = 0; i < nu; i++) {
    const u0 = i / nu, u1 = (i + 1) / nu;
    if (board) k.face(WOOD, twist([P(u0, 1, -thick), P(u1, 1, -thick), P(u1, 1), P(u0, 1)], P(0.5, 0), P(0.5, 1)), [mul(board, 0.82), mul(board, 0.82), mul(board, 1.05), mul(board, 1.05)]);
    if (soffit) for (let j = 0; j < nv; j++) { const s0 = j / nv, s1 = (j + 1) / nv, a = mul(soffit, lerp(0.88, 1.04, s0)), b = mul(soffit, lerp(0.88, 1.04, s1)); k.out(WOOD, [vert(u0, s0, -thick, a, -1), vert(u1, s0, -thick, a, -1), vert(u1, s1, -thick, b, -1), vert(u0, s1, -thick, b, -1)]); } // it bends with the tiles
  }
}
/** The polygon turned so that it looks the way from a to b (level part of it). */
function twist(f, a, b) {
  const n = new Vector3(); for (let i = 0; i < f.length; i++) { const p = f[i], q = f[(i + 1) % f.length]; n.x += (p[1] - q[1]) * (p[2] + q[2]); n.z += (p[0] - q[0]) * (p[1] + q[1]); }
  return n.x * (b[0] - a[0]) + n.z * (b[2] - a[2]) < 0 ? [...f].reverse() : f;
}

/** Ridge or hip along pts: a fat round roll on a flat course, r its radius. */
export function ridge(k, pts, r, colors, { sides = 8, end = null } = {}) {
  const [d, l] = colors;
  if (k.level > 1) return;
  if (k.level) { for (let i = 0; i + 1 < pts.length; i++) k.beam(CLAY, pts[i], pts[i + 1], r * 2, r * 2, { colors: [d, l], end: end ?? null }); return; }
  k.rod(CLAY, pts, r, r, { sides, colors: [mul(d, 0.95), mix(d, l, 0.75)], end: end ?? l });
}

// ------------------------------------------------------------------ the harvest

/** Plump sack of grain standing at p; open: rolled down, heaped with grain; lie: on its side. */
export function sack(k, p, { s = 1, ry = 0, color = '#e2bd82', open = 0, grain = '#f2b93f', lie = 0 } = {}) {
  if (k.level > 1) return;
  k.at(p, { ry, s, rx: lie ? Math.PI / 2 : 0 }, () => {
    if (k.level) { k.box(CANVAS, [0, 0.3, 0], [0.52, 0.6, 0.4], color, { faces: 'xXYzZ', top: 0.6 }); return; }
    const n = 7, ph = k.rng() * TAU, P = open ? [[0.86, 0, 0.66], [1.12, 0.12, 0.86], [1.06, 0.34, 1.02], [1.14, 0.45, 1.12], [1.1, 0.51, 1.2], [0.9, 0.5, 0.95]] : [[0.86, 0, 0.66], [1.16, 0.11, 0.86], [1.04, 0.32, 1.02], [0.68, 0.5, 1.1], [0.2, 0.58, 0.85], [0.42, 0.7, 1.14]];
    const V = P.map(([R, y, t], i) => Array.from({ length: n }, (_, j) => { let r = R; const a = ((j + 0.5) / n) * TAU, c = Math.cos(a), z = Math.sin(a), e = Math.sign(c) * Math.abs(c) ** 0.75, f = Math.sign(z) * Math.abs(z) ** 0.75; r = r * (1 + 0.07 * Math.sin(a * 2 + ph)); return k.vn([e * 0.28 * r + 0.05 * y * Math.sin(ph), y * (1 + 0.05 * Math.sin(a + ph)), f * 0.22 * r], mul(!open && i === 4 ? BRICK : color, t * (i > 2 && j % 2 ? 0.95 : 1)), [c, [-0.6, -0.1, 0.15, 0.6, 0.5, 1][i], z]); }));
    for (let i = 0; i + 1 < V.length; i++) for (let j = 0; j < n; j++) { const q = (j + 1) % n; k.out(CANVAS, [V[i][j], V[i][q], V[i + 1][q], V[i + 1][j]]); }
    if (open) k.turn(STRAW, [[0.27, 0.46], [0.15, 0.56], [0, 0.6]], 7, (i) => mul(grain, [0.86, 1.04, 1.14][i]), { cap: false });
    else k.out(CANVAS, V[5]);
  });
}

/** String of drying maize (or chillies: kind 'chilli') hanging from p, len long. */
export function drying(k, p, len = 0.9, kind = 'maize') {
  const { rng } = k, L = k.level, maize = kind === 'maize';
  if (L > 1) return;
  if (L) { k.at(p, {}, () => k.turn(CLAY, [[0.05, -len], [0.15, -len * 0.6], [0.05, 0]], 4, maize ? '#f2b53a' : '#d8452e', { cap: false })); return; }
  const n = Math.round(len * (maize ? 9 : 11)), l = maize ? 0.24 : 0.19, w = maize ? 0.062 : 0.032, m = maize ? 4 : 3;
  k.at(p, {}, () => k.turn(CLAY, [[0.02, 0], [0.07, -0.14], [0.07, -len + 0.14], [0.01, -len]].reverse(), 4, mul(maize ? '#e59a30' : '#b83a28', 0.95), { cap: false }));
  for (let i = 0; i < n; i++) { // plump cobs with blunt ends lie against each other all round the cord, layer over layer
    const a = i * 2.4, y = p[1] - 0.02 - (i / n) * (len - 0.2), c = mul(maize ? rng.pick(['#f8bd40', '#ffd468', '#f0a932']) : '#e8503a', rng.range(0.96, 1.05)), ca = Math.cos(a), sa = Math.sin(a);
    const S = [[0, 0.05, 0.8, 0.86], [0.4, 0.088, 1.05, 1.04], [1, 0.092, maize ? 0.62 : 0.1, 0.94]].map(([t, o, q, s]) => Array.from({ length: m }, (_, j) => { const b = a + ((j + 0.5) / m) * TAU; return k.vn([p[0] + ca * o + Math.cos(b) * w * q, y - t * l, p[2] + sa * o + Math.sin(b) * w * q], mul(c, s), [Math.cos(b) + ca * 0.6, 0.35 - t * 0.9, Math.sin(b) + sa * 0.6]); }));
    for (let r = 0; r < 2; r++) for (let j = 0; j < m; j++) { const q = (j + 1) % m; if (j !== m >> 1) k.out(CLAY, [S[r][j], S[r][q], S[r + 1][q], S[r + 1][j]]); } // the side against the cord stays open
    if (maize) k.out(CLAY, S[2].slice());
  }
}

/** Flat round basket at p, leaning by rx; full of `grain`. */
export function basket(k, p, r = 0.4, { rx = 0, ry = 0, grain = '#f2b93f', color = '#cf9a55' } = {}) {
  if (k.level > 1) return;
  k.at(p, { rx, ry }, () => { k.turn(STRAW, k.level ? [[r * 0.9, 0], [r, 0.09]] : [[r * 0.86, 0], [r, 0.03], [r * 1.03, 0.09], [r * 0.97, 0.11], [r * 0.93, 0.06]], k.pick(14, 7), (i, j) => mul(color, [0.72, 0.95, 1.12, 1.15, 0.8][i] * (j % 2 ? 0.95 : 1.03)), { cap: false }); k.turn(STRAW, k.level ? [[r * 0.94, 0.07]].concat([[0, 0.1]]) : [[r * 0.94, 0.05], [r * 0.6, 0.085], [0, 0.1]], k.pick(12, 6), (i) => mul(grain, [0.8, 1, 1.12][i]), { cap: false }); });
}

export { GLAZE, frame, mix, mul, col };
