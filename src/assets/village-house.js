// The village building: one parametric house from which cottages, barns and sheds are made.
//
// Style: a foot of rough stones, a crooked timber frame with lime plaster (or upright boards), and above it a
// heavy thatched roof - steep, laid in ragged courses, sagging along the ridge and flaring at the eaves. Its
// ridge runs out past the gables like a prow and ends in crossed boards. The eave swells over the round-topped
// door. The door looks towards +Z, the ridge runs along X, the ground is y = 0 (the foot reaches 0.7 m below).
import { clamp, lerp, smoothstep } from '../modeler/math.js';
import { CLAY, CUT, GLASS, Kit, LEAF, PLANK, PLASTER, ROPE, STONE, STONES, THATCH, TIMBER, WOOD, col, mix, mul, patches } from './village-kit.js';

export const HOUSE_PARAMS = {
  width: 6.4, depth: 4.8, wall: 2.55, pitch: 1.36, // wall height; rise of the roof per metre of half depth
  walls: 'plaster', // or 'boards'
  door: 0.9, doorX: -0.8, double: 0, // door width (m), its place along the front, double doors
  chimney: 1, // side of the gable with the chimney: 1, -1, 0 = none
  windows: 1, // 0 = none
  leanTo: 0, // side with a low lean-to shed: 1, -1, 0
  hoist: 0, // 1 = hay loft hatch with a hoist beam in the gables
  plaster: '#e6d6b4', timber: TIMBER, thatch: ['#80693f', '#c2a263'], moss: '#6f8440', mossAmount: 0.45,
  paint: '#4f7a76', // door and shutters
};

/** Sizes that follow from the parameters: shared by the model and houseAnchors(). */
export function houseShape(p) {
  const over = 0.6, HD = p.depth / 2 + over, eave = p.wall - 0.16, ridge = eave + p.pitch * HD * 0.92;
  return { W: p.width, D: p.depth, H: p.wall, over, HW: p.width / 2 + 0.45, HD, eave, ridge, foot: 0.62, thick: 0.3, chimneyTop: ridge + 0.75 };
}

/** Points on a house in its own frame: { smoke: [x, y, z] | null, lamp: [x, y, z], door: [x, z] }. */
export function houseAnchors(params = {}) {
  const p = { ...HOUSE_PARAMS, ...params }, s = houseShape(p);
  return {
    smoke: p.chimney ? [p.chimney * (s.W / 2 + 0.3), s.chimneyTop + 0.2, 0] : null,
    lamp: [p.doorX + p.door / 2 + 0.42, 1.72, s.D / 2 + 0.25],
    door: [p.doorX, s.D / 2],
    half: [s.HW + (p.chimney ? 0.35 : 0), s.HD],
  };
}

/** The roof as a surface: x, y, z for u (-1..1 along the ridge), s (0 ridge .. 1 eave), side (+1 front). */
function roofSurface(p, S, rng) {
  const sag = 0.26 + rng() * 0.1, tilt = rng.range(-0.06, 0.06), bow = 0.42, brow = p.double ? 0.75 : 0.42, browW = p.door * 0.75 + 0.35;
  return (u, s, side) => {
    const e = 1 - u * u, f = 1 - s - bow * s * (1 - s);
    const ridge = S.ridge - sag * e + 0.22 * u ** 4 + tilt * u;
    let x = u * (S.HW + 0.42 * (1 - s) ** 1.6), eave = S.eave - 0.1 * e + 0.12 * Math.abs(u) ** 5, z = s * S.HD;
    if (side > 0) {
      const b = Math.exp(-(((x - p.doorX) / browW) ** 2));
      eave += brow * b * smoothstep(0.2, 1, s); z += 0.12 * b * s;
    }
    return [x, lerp(eave, ridge, f), z * side];
  };
}

function thatchRoof(k, p, S, surf) {
  const { rng } = k, L = k.level, nu = k.pick(15, 7, 3), courses = k.pick(4, 2, 1), T = S.thick;
  const straw = [mul(p.thatch[0], 1), mul(p.thatch[1], 1)], moss = col(p.moss), mossy = patches(rng, 1.5, 0.55 - p.mossAmount, 0.3);
  const lip = k.pick(0.085, 0.07, 0);
  // [s, offset out of the surface, shade]
  const rows = [[0, 0, 1]];
  for (let c = 1; c <= courses; c++) {
    rows.push([c / courses, lip, 1.12]);
    if (c < courses) rows.push([c / courses - 0.012, 0, 0.62]);
  }
  for (const side of [1, -1]) {
    const streak = Array.from({ length: nu + 1 }, () => rng.range(-1, 1));
    const grid = rows.map(([s, off, shade], r) => {
      const drop = shade < 1;
      return Array.from({ length: nu + 1 }, (_, i) => {
        const u = (i / nu) * 2 - 1, ragged = !L && s > 0 && !drop && s < 1 ? rng.range(-0.018, 0.018) : 0;
        const q = surf(u, s + ragged, side), g = Math.hypot(S.HD, S.ridge - S.eave);
        const n = [0, S.HD / g, ((S.ridge - S.eave) / g) * side];
        const at = [q[0], q[1] + n[1] * off, q[2] + n[2] * off];
        const m = mossy(at[0], at[1], at[2] + side * 7) * lerp(0.45, 1, s) * (0.75 + 0.25 * streak[i]);
        const c = mix(mix(straw[0], straw[1], 0.5 + streak[i] * 0.28 + rng.range(-0.1, 0.1)), moss, m * 0.85);
        return k.vert(at, c.multiplyScalar(shade * lerp(0.92, 1.05, s) * (r === 0 ? 0.9 : 1)));
      });
    });
    // Eave: a thick cut edge, then the underside back to the ridge.
    const cut = mul(p.thatch[0], 0.72), under = mul(p.thatch[0], 0.4);
    const down = (s, dy, c) => Array.from({ length: nu + 1 }, (_, i) => { const q = surf((i / nu) * 2 - 1, s, side); return k.vert([q[0], q[1] - dy, q[2] - side * 0.02], c); });
    grid.push(down(0.985, T * 0.55, cut), down(0.95, T, under));
    if (L < 2) grid.push(down(0.5, T, under));
    grid.push(down(0, T, under));
    const m = k.mesh(THATCH);
    for (let r = 0; r < grid.length - 1; r++) for (let i = 0; i < nu; i++) {
      const f = [grid[r][i], grid[r + 1][i], grid[r + 1][i + 1], grid[r][i + 1]];
      m.addFace(side > 0 ? f : f.reverse(), { smooth: true });
    }
    // Verges: the cut ends of the thatch along the gables.
    const d = mul(p.thatch[0], 0.62), l = mul(p.thatch[1], 0.85), cs = [l, d, d, l];
    for (const e of [0, 1]) for (let r = 0; r < rows.length - 1; r++) {
      const at = (q) => grid[q][e * nu].p, low = (q) => surf(e * 2 - 1, Math.min(rows[q][0], 0.95), side), a = low(r), b = low(r + 1);
      const f = [at(r), [a[0], a[1] - T, a[2]], [b[0], b[1] - T, b[2]], at(r + 1)], rev = (side > 0) === (e === 1);
      k.face(THATCH, rev ? f.reverse() : f, cs);
    }
  }
  if (L > 1) return;
  // Ridge: a saddle of darker straw with a scalloped edge, pinned down by hazel rods.
  const nr = k.pick(16, 7), dark = mul(p.thatch[0], 0.78), pale = mul(p.thatch[1], 0.82);
  const at = (u, s, off) => { const side = s < 0 ? -1 : 1, q = surf(u, Math.abs(s), side); return [q[0] * 1.012, q[1] + off, q[2] + (Math.abs(s) > 0.01 ? side * off * 0.8 : 0)]; };
  for (const side of [1, -1]) {
    k.sheet(THATCH, nr, 2, (u, v, i, j) => {
      const s = j === 0 ? 0.0 : j === 1 ? 0.09 : (i % 2 ? 0.2 : 0.155) + (L ? 0 : rng.range(-0.008, 0.008));
      return { p: at(u * 2 - 1, side * Math.max(s, 1e-4), j === 2 ? 0.1 : 0.17), c: mul(mix(dark, pale, (i % 2) * 0.35 + rng() * 0.3), j === 2 ? 0.95 : 1.05) };
    }, { flip: side > 0 });
    for (const e of [-1, 1]) { // the ends of the saddle, closed both ways
      const f = [at(e, side * 1e-4, 0.17), at(e, side * 0.09, 0.17), at(e, side * 0.18, 0.1), at(e, side * 0.2, -0.05), at(e, side * 1e-4, -0.05)];
      k.face(THATCH, (side > 0) === (e > 0) ? f : f.reverse(), dark);
    }
    if (L) continue;
    k.sheet(THATCH, nr, 1, (u, v, i, j) => ({ p: at(u * 2 - 1, side * (i % 2 ? 0.2 : 0.155), j ? 0.0 : 0.1), c: mul(dark, j ? 0.45 : 0.7) }), { flip: side > 0 });
    const N = 5;
    for (let i = 0; i < N; i++) {
      const u0 = lerp(-0.94, 0.94, i / N), u1 = lerp(-0.94, 0.94, (i + 1) / N), flip = i % 2;
      k.beam(WOOD, at(flip ? u1 : u0, side * 0.035, 0.18), at(flip ? u0 : u1, side * 0.135, 0.13), 0.045, 0.035, { colors: [PLANK[0], PLANK[1]], end: null });
    }
  }
}

/** Boards along the gable edges that cross above the ridge. */
function gableBoards(k, p, S, surf) {
  if (k.level > 1) return;
  const N = k.pick(3, 1);
  for (const e of [-1, 1]) for (const side of [1, -1]) {
    const pts = [];
    for (let i = 0; i <= N; i++) { const q = surf(e, lerp(0.93, 0.0, i / N), side); pts.push([q[0] + e * 0.05, q[1] - 0.13, q[2]]); }
    for (let i = 0; i < N; i++) k.beam(WOOD, pts[i], pts[i + 1], 0.07, lerp(0.2, 0.25, i / N), { colors: p.timber, end: i ? null : CUT, tone: 0.65 });
    // The horn: carries on past the ridge.
    const a = pts[N], b = pts[N - 1], l = Math.hypot(a[1] - b[1], a[2] - b[2]), d = [(a[1] - b[1]) / l, (a[2] - b[2]) / l];
    k.beam(WOOD, a, [a[0] + e * (side > 0 ? 0.05 : 0), a[1] + d[0] * 0.95, a[2] + d[1] * 0.85], 0.09, 0.27, { colors: p.timber, taper: 0.5, tone: 0.65 });
  }
}

/** Frame of one outer wall: at(u, v, d) = along (left to right seen from outside), up, outwards. */
function wallFrames(S) {
  const w = S.W / 2, d = S.D / 2;
  return {
    front: { len: S.W, at: (u, v, o = 0) => [u - w, v, d + o], n: 'front' },
    back: { len: S.W, at: (u, v, o = 0) => [w - u, v, -d - o], n: 'back' },
    right: { len: S.D, at: (u, v, o = 0) => [w + o, v, d - u], n: 'right' },
    left: { len: S.D, at: (u, v, o = 0) => [-w - o, v, u - d], n: 'left' },
  };
}

/** Upright board, slightly proud: front, two edges. */
function plank(k, at, u0, u1, v0, v1, d, c, top = null) {
  const lo = mul(c, 0.78), hi = mul(c, 1.05), e = mul(c, 0.5), t = top ?? [v1, v1];
  k.face(WOOD, [at(u0, v0, d), at(u1, v0, d), at(u1, t[1], d), at(u0, t[0], d)], [lo, lo, hi, hi]);
  if (k.level) return;
  k.face(WOOD, [at(u0, v0, 0), at(u0, v0, d), at(u0, t[0], d), at(u0, t[0], 0)], e);
  k.face(WOOD, [at(u1, v0, d), at(u1, v0, 0), at(u1, t[1], 0), at(u1, t[1], d)], e);
}

/** Round-topped door with a stone surround, plank leaves and iron straps. */
function door(k, at, u, w, h, paint, { double = false, base = 0 } = {}) {
  const { rng } = k, L = k.level, r = w / 2, spring = base + h - r * 0.9, arc = (t, rr) => [u - Math.cos(t * Math.PI) * rr, spring + Math.sin(t * Math.PI) * rr * 0.9];
  const top = (x) => spring + Math.sqrt(Math.max(0, 1 - ((x - u) / r) ** 2)) * r * 0.9;
  if (L > 1) { k.face(WOOD, [at(u - r, base, 0.06), at(u + r, base, 0.06), at(u + r, spring, 0.06), at(u, base + h, 0.06), at(u - r, spring, 0.06)], mul(paint, 0.7)); return; }
  // Leaves.
  const n = double ? k.pick(8, 4) : k.pick(5, 3), dark = mul(paint, 0.3);
  k.face(WOOD, [at(u - r, base, 0.015), at(u + r, base, 0.015), at(u + r, spring, 0.015), at(u + r * 0.6, top(u + r * 0.6), 0.015), at(u, base + h, 0.015), at(u - r * 0.6, top(u - r * 0.6), 0.015), at(u - r, spring, 0.015)], dark);
  for (let i = 0; i < n; i++) {
    const a = u - r + (i / n) * w + 0.012, b = u - r + ((i + 1) / n) * w - 0.012;
    plank(k, at, a, b, base + 0.02, 0, 0.06 + rng.range(-0.008, 0.008), mul(paint, rng.range(0.82, 1.12)), [top(a) - 0.01, top(b) - 0.01]);
  }
  // Surround: jambs and arch stones.
  const wd = double ? 0.26 : 0.22, seg = k.pick(double ? 9 : 7, 5), out = 0.17, stone = () => mul(mix(rng.pick(STONES), '#c9bda2', 0.45), rng.range(0.9, 1.1));
  const block = (q, c) => { // q: 4 outline points (counter-clockwise), proud of the wall
    const lo = mul(c, 0.6), cx = (q[0][0] + q[1][0] + q[2][0] + q[3][0]) / 4, cy = (q[0][1] + q[1][1] + q[2][1] + q[3][1]) / 4;
    const inn = q.map(([x, y]) => [lerp(x, cx, 0.13), lerp(y, cy, 0.1)]);
    k.face(STONE, inn.map((v) => at(v[0], v[1], out)), [mul(c, 0.95), mul(c, 0.95), mul(c, 1.12), mul(c, 1.12)]);
    for (let i = 0; i < 4; i++) { const j = (i + 1) % 4; if (L && i !== 1 && i !== 3) continue; k.face(STONE, [at(...q[i], 0), at(...q[j], 0), at(...inn[j], out), at(...inn[i], out)], [lo, lo, mul(c, 1.05), mul(c, 1.05)]); }
  };
  const nj = k.pick(3, 1);
  for (const s of [-1, 1]) for (let i = 0; i < nj; i++) {
    const v0 = lerp(base - 0.25, spring, i / nj), v1 = lerp(base - 0.25, spring, (i + 1) / nj) - 0.015, x0 = u + s * r, x1 = u + s * (r + wd * (i % 2 ? 0.95 : 1.25));
    block(s > 0 ? [[x0, v0], [x1, v0], [x1, v1], [x0, v1]] : [[x1, v0], [x0, v0], [x0, v1], [x1, v1]], stone());
  }
  for (let i = 0; i < seg; i++) {
    const t0 = i / seg + 0.006, t1 = (i + 1) / seg - 0.006, key = i === (seg >> 1) ? 1.35 : 1 + (i % 2) * 0.12;
    block([arc(t1, r), arc(t0, r), arc(t0, r + wd * key), arc(t1, r + wd * key)].reverse(), stone());
  }
  if (L) return;
  const iron = '#3a3734';
  for (const v of [0.3, 0.72]) for (const s of double ? [-1, 1] : [-1]) {
    const y = base + h * v * 0.9, x0 = s < 0 ? u - r + 0.02 : u + r - 0.02, x1 = x0 - s * w * (double ? 0.36 : 0.72);
    k.face(WOOD, (s < 0 ? [[x0, -0.03], [x1, -0.018], [x1, 0.018], [x0, 0.03]] : [[x1, -0.018], [x0, -0.03], [x0, 0.03], [x1, 0.018]]).map(([x, d]) => at(x, y + d, 0.078)), mul(iron, 1.1));
  }
  const hx = double ? u + 0.09 : u + r - 0.14;
  k.beam(WOOD, at(hx, base + 0.95, 0.1), at(hx, base + 1.12, 0.1), 0.035, 0.05, { colors: ['#6d6557', '#8d8474'], end: '#8d8474' });
}

/** Small window: glowing panes behind a cross of glazing bars, thick frame, sill, optional shutters and flowers. */
function casement(k, wall, u, v, w, h, p, { shutters = true, flowers = false, round = false } = {}) {
  const at = p.walls === 'boards' ? (a, b, o) => wall(a, b, o + 0.045) : wall; // in front of the boards
  const { rng } = k, L = k.level, x0 = u - w / 2, x1 = u + w / 2, y0 = v - h / 2, y1 = v + h / 2, arch = round ? w * 0.42 : w * 0.16;
  const pane = [mul('#4a5a5e', 0.75), mul('#4a5a5e', 0.75), mul('#7f979c', 0.95), mul('#7f979c', 1.05), mul('#7f979c', 0.95)];
  k.face(GLASS, [at(x0, y0, 0.02), at(x1, y0, 0.02), at(x1, y1, 0.02), at(u, y1 + arch, 0.02), at(x0, y1, 0.02)], pane);
  if (L > 1) return;
  const f = 0.085, colors = p.timber, up = at(0, 0, 1).map((a, i) => a - at(0, 0, 0)[i]);
  const bar = (a, b, ww, d, o = {}) => k.beam(WOOD, at(a[0], a[1], d), at(b[0], b[1], d), ww, 0.1, { colors, up, end: null, back: false, ...o });
  bar([x0 - f / 2, y0 - 0.02], [x0 - f / 2, y1], f, 0.06); bar([x1 + f / 2, y1], [x1 + f / 2, y0 - 0.02], f, 0.06);
  bar([x0 - f, y1 - 0.01], [u, y1 + arch + 0.04], f * 1.15, 0.062); bar([u, y1 + arch + 0.04], [x1 + f, y1 - 0.01], f * 1.15, 0.062);
  k.beam(WOOD, at(x0 - 0.16, y0 - 0.05, 0.08), at(x1 + 0.16, y0 - 0.05, 0.08), 0.2, 0.08, { colors: [mul(colors[0], 1.2), mul(colors[1], 1.2)] });
  if (!L) {
    bar([u, y0], [u, y1 + arch], 0.035, 0.03, { colors: ['#8a7558', '#a89270'] });
    bar([x0, lerp(y0, y1, 0.55)], [x1, lerp(y0, y1, 0.55)], 0.035, 0.03, { colors: ['#8a7558', '#a89270'] });
  }
  if (shutters) for (const s of [-1, 1]) {
    const a = s < 0 ? x0 - f - w * 0.55 : x1 + f + 0.02, b = a + w * 0.52, n = k.pick(3, 1), o = 0.045 + rng() * 0.03;
    for (let i = 0; i < n; i++) plank(k, at, lerp(a, b, i / n) + 0.006, lerp(a, b, (i + 1) / n) - 0.006, y0, y1 + (s < 0 ? i : n - 1 - i) * 0.03, o, mul(p.paint, rng.range(0.85, 1.12)));
    if (!L) for (const t of [0.2, 0.78]) k.face(WOOD, [[a, -0.03], [b, -0.03], [b, 0.03], [a, 0.03]].map(([x, d]) => at(x, lerp(y0, y1, t) + d, o + 0.022)), mul(p.paint, 0.72));
  }
  if (flowers) {
    const y = y0 - 0.2;
    k.beam(WOOD, at(x0 - 0.1, y, 0.2), at(x1 + 0.1, y, 0.2), 0.2, 0.18, { colors: PLANK });
    const n = k.pick(8, 3), cs = ['#d8604f', '#e8b94c', '#e9e2d0', '#c9687f'];
    for (let i = 0; i < n; i++) {
      const c = at(lerp(x0 - 0.04, x1 + 0.04, (i + 0.5) / n), y + 0.12 + rng.range(0, 0.05), 0.2 + rng.range(-0.05, 0.07));
      k.cobble(LEAF, c, L ? [0.3, 0.2, 0.26] : [0.17, 0.15, 0.17], i % 2 || L ? '#5f8a3e' : rng.pick(cs), { sides: 5, simple: true });
    }
  }
}

/** The whole building as a PolyMesh. */
export function building(params, rng, level = 0) {
  const p = { ...HOUSE_PARAMS, ...params }, k = new Kit(rng, level), S = houseShape(p), L = level;
  const surf = roofSurface(p, S, rng), F = wallFrames(S), boards = p.walls === 'boards';
  thatchRoof(k, p, S, surf);
  gableBoards(k, p, S, surf);

  // ---- foot: rough stones, reaching into the ground
  for (const f of Object.values(F)) {
    const at = (u, v, o) => f.at(clamp(u, 0, f.len) + (u <= 0 ? -o : u >= f.len ? o : 0), v, o);
    const gap = f.n === 'front' ? [p.doorX + S.W / 2 - p.door / 2 - 0.16, p.doorX + S.W / 2 + p.door / 2 + 0.16] : null;
    const o = { size: 0.68, rows: 1, split: 0.4, proud: 0.09, moss: 0.22 };
    if (!L) k.face(STONE, [f.at(0, -0.7, 0.03), f.at(f.len, -0.7, 0.03), f.at(f.len, S.foot, 0.03), f.at(0, S.foot, 0.03)], mul('#8d8268', 0.8));
    if (gap && L < 2) { k.laid(at, 0, gap[0], -0.7, S.foot, o); k.laid(at, gap[1], f.len, -0.7, S.foot, o); } else k.laid(at, 0, f.len, -0.7, S.foot, o);
    // Ledge on top of the stones.
    if (L < 2) k.face(STONE, [f.at(-0.06, S.foot, 0.1), f.at(f.len + 0.06, S.foot, 0.1), f.at(f.len, S.foot + 0.03, 0), f.at(0, S.foot + 0.03, 0)], mul(STONES[1], 0.95));
  }

  // ---- walls
  const lime = col(p.plaster), worn = patches(rng, 1.1, 0.12, 0.3);
  const plasterAt = (q, v, top) => {
    const g = smoothstep(S.foot, S.foot + 0.7, v), e = smoothstep(top, top - 0.7, v), w = worn(q[0] * 1.4, q[1], q[2] * 1.4);
    return mix(lime, '#b79f78', w * 0.5 + (1 - g) * 0.42).multiplyScalar(lerp(0.72, 1, e) * lerp(0.86, 1, g));
  };
  const under = (z, u = S.W / 2 / S.HW) => { const s = Math.abs(z) / S.HD; return surf(u, s, z < 0 ? -1 : 1)[1] - S.thick * 0.85; }; // hidden inside the thatch
  for (const f of Object.values(F)) {
    const gable = f.n === 'left' || f.n === 'right', nu = k.pick(gable ? 6 : 8, gable ? 4 : 2, gable ? 2 : 1), nv = k.pick(3, 1, 1);
    const top = (u) => (gable ? under(S.D / 2 - u) : f.n === 'front' ? Math.max(S.H + 0.12, under(S.D / 2, (u - S.W / 2) / S.HW) - 0.02) : S.H + 0.12); // up into the brow over the door
    if (boards) {
      const n = Math.round(f.len / k.pick(0.3, 0.8, 3));
      for (let i = 0; i < n; i++) {
        const a = (i / n) * f.len, b = ((i + 1) / n) * f.len, c = mix(PLANK[0], PLANK[1], rng()).multiplyScalar(rng.range(0.82, 1.08));
        plank(k, f.at, a + 0.006, b - 0.006, S.foot, 0, 0.02 + rng() * 0.03, c, [top(a), top(b)]);
      }
      if (gable && L > 1) continue;
      k.face(WOOD, [f.at(0, S.foot, 0), f.at(f.len, S.foot, 0), f.at(f.len, top(f.len) - 0.1, 0), ...(gable ? [f.at(f.len / 2, top(f.len / 2) - 0.1, 0)] : []), f.at(0, top(0) - 0.1, 0)], mul(PLANK[0], 0.35));
      continue;
    }
    k.sheet(PLASTER, nu, nv, (a, b) => {
      const u = a * f.len, t = top(u), v = lerp(S.foot, t, b), q = f.at(u, v, 0);
      return { p: q, c: plasterAt(q, v, gable ? Math.min(t, 9) : Math.max(S.H, t - 0.1)) };
    });
  }

  /** Half length of a gable timber at height y: it ends inside the thatch. */
  const span = (y) => { let z = 0; while (z < S.D / 2 && under(z) > y + 0.12) z += 0.04; return z; };

  // ---- timber frame
  if (L < 2) {
    const T = 0.17, d = 0.045, colors = p.timber, o = { colors, chamfer: 0.022, end: null, back: false };
    const post = (f, u, v0, v1, w = T) => k.beam(WOOD, f.at(u + rng.range(-0.025, 0.025), v0, d), f.at(u + rng.range(-0.02, 0.02), v1, d), w, 0.1, { ...o, up: normalOf(f) });
    const rail = (f, u0, u1, v, w = T) => k.beam(WOOD, f.at(u0, v + rng.range(-0.02, 0.02), d), f.at(u1, v + rng.range(-0.02, 0.02), d), w, 0.1, { ...o, up: normalOf(f) });
    const brace = (f, u0, v0, u1, v1) => {
      // Curved: two pieces with a knee.
      const m = [(u0 + u1) / 2 + (v1 - v0) * 0.07 * Math.sign(u1 - u0), (v0 + v1) / 2 + 0.07];
      const seg = L ? [[u0, v0, u1, v1]] : [[u0, v0, ...m], [...m, u1, v1]];
      for (const [a, b, c, e] of seg) k.beam(WOOD, f.at(a, b, d - 0.008), f.at(c, e, d - 0.008), 0.13, 0.09, { colors, end: null, back: false, up: normalOf(f) });
    };
    for (const f of Object.values(F)) {
      const gable = f.n === 'left' || f.n === 'right', top = S.H - 0.02, stack = p.chimney && f.n === (p.chimney > 0 ? 'right' : 'left');
      if (f.n === 'front') { rail(f, -0.03, p.doorX + S.W / 2 - p.door / 2 - 0.1, S.foot + 0.1, 0.18); rail(f, p.doorX + S.W / 2 + p.door / 2 + 0.1, f.len + 0.03, S.foot + 0.1, 0.18); } else rail(f, -0.03, f.len + 0.03, S.foot + 0.1, 0.18);
      if (!L || gable) rail(f, -0.02, f.len + 0.02, top - 0.05, 0.2);
      if (boards) { if (gable && !L) { const y = S.H + (S.ridge - S.H) * 0.33; rail(f, f.len / 2 - span(y), f.len / 2 + span(y), y, 0.16); } continue; }
      const doorU = p.doorX + S.W / 2, edge = p.door / 2 + 0.42;
      const us = f.n === 'front' ? [doorU - edge, doorU + edge, doorU > f.len / 2 ? (doorU - edge) / 2 : (doorU + edge + f.len) / 2]
        : gable ? (stack ? [] : [f.len * 0.32, f.len * 0.68]) : [f.len * 0.27, f.len * 0.5, f.len * 0.73];
      for (const u of us) if (u > 0.5 && u < f.len - 0.5) post(f, u, S.foot + 0.1, top, 0.14);
      if (!stack) {
        brace(f, 0.1, S.foot + 0.95, Math.min(0.95, f.len * 0.25), S.foot + 0.16);
        brace(f, f.len - 0.1, S.foot + 0.95, f.len - Math.min(0.95, f.len * 0.25), S.foot + 0.16);
      }
      if (gable && !stack) {
        const y1 = S.H + (S.ridge - S.H) * 0.42, z = span(y1);
        rail(f, f.len / 2 - z, f.len / 2 + z, y1, 0.15);
        for (const s of [-1, 1]) brace(f, f.len / 2 + s * 0.9, S.H + 0.08, f.len / 2 + s * 0.38, y1 - 0.05);
        post(f, f.len / 2, y1, under(0) - 0.05, 0.15);
      }
    }
    // Corner posts stand proud on both sides.
    for (const x of [-1, 1]) for (const z of [-1, 1]) k.beam(WOOD, [x * (S.W / 2 - 0.02), S.foot, z * (S.D / 2 - 0.02)], [x * (S.W / 2 - 0.02) + rng.range(-0.02, 0.02), S.H + 0.1, z * (S.D / 2 - 0.02)], 0.25, 0.25, { ...o, chamfer: 0.04, back: true });
  }

  // ---- openings
  const paint = col(p.paint), dh = p.double ? 2.3 : 1.92, doorU = p.doorX + S.W / 2;
  door(k, F.front.at, doorU, p.door, dh, paint, { double: !!p.double, base: 0.12 });
  if (p.windows) {
    const mid = S.foot + (S.H - S.foot) * 0.54, sz = [0.62, 0.74];
    const edge = p.door / 2 + 0.42, right = doorU <= S.W / 2, uw = right ? (doorU + edge + S.W) / 2 : (doorU - edge) / 2;
    const span = right ? S.W - doorU - edge : doorU - edge;
    for (const s of span > 3.2 ? [-0.24, 0.24] : [0]) casement(k, F.front.at, uw + s * span + (s ? 0 : (right ? 1 : -1) * Math.min(0.42, span * 0.12)), mid, ...sz, p, { shutters: true, flowers: true });
    const small = right ? doorU - edge : S.W - doorU - edge;
    if (small > 1.2) casement(k, F.front.at, right ? small / 2 : S.W - small / 2, mid + 0.05, 0.42, 0.5, p, { shutters: false });
    casement(k, F.back.at, S.W * 0.385, mid, ...sz, p, { shutters: false });
    casement(k, F.back.at, S.W * 0.615, mid, ...sz, p, { shutters: false });
    for (const f of [F.left, F.right]) {
      const stack = p.chimney && f.n === (p.chimney > 0 ? 'right' : 'left');
      if (stack) continue;
      if (!p.leanTo) casement(k, f.at, S.D / 2, mid, ...sz, p); // the shed roof covers it
      casement(k, f.at, S.D / 2, S.H + (S.ridge - S.H) * 0.2, 0.42, 0.36, p, { shutters: false, round: true });
    }
  }
  if (p.hoist) for (const f of [F.left, F.right]) {
    const y = S.H + (S.ridge - S.H) * 0.3;
    door(k, f.at, S.D / 2, 1.0, 1.25, mix(paint, PLANK[1], 0.4), { base: y - 0.62 });
    if (L < 2) {
      const a = f.at(S.D / 2, y + 1.05, -0.2), b = f.at(S.D / 2, y + 1.12, 1.15), r = f.at(S.D / 2, y + 1.0, 1.02);
      k.beam(WOOD, a, b, 0.16, 0.18, { colors: p.timber, chamfer: 0.02 });
      if (!L) { k.rod(CLAY, [r, [r[0], y - 0.35, r[2]]], 0.018, 0.018, { sides: 4, colors: ROPE }); k.rod(CLAY, [[r[0], y - 0.35, r[2]], [r[0], y - 0.5, r[2]]], 0.05, 0.03, { sides: 5, colors: ['#4b4640', '#6d655a'] }); }
    }
  }

  // ---- chimney: a tapering stack of rough stone against the gable
  if (p.chimney) {
    const x = p.chimney * (S.W / 2 + 0.3), n = k.pick(13, 5, 2), top = S.chimneyTop, shoulder = 1.9;
    let y = -0.7;
    const prof = (h) => { const t = smoothstep(shoulder - 0.5, shoulder + 0.7, h); return [lerp(0.95, 0.7, t), lerp(1.55, 0.78, t)]; };
    for (let i = 0; i < n; i++) {
      const y1 = lerp(-0.7, top - 0.12, ((i + 1) / n) ** 1.05), [a, b] = prof(y1), [a0, b0] = prof(y), j = L ? 0 : 0.03;
      const hw = a / 2 + rng.range(-j, j), hz = b / 2 + rng.range(-j, j), hw0 = L ? a0 / 2 : hw + 0.02, hz0 = L ? b0 / 2 : hz + 0.02, ox = rng.range(-j, j), oz = rng.range(-j, j);
      const P = (sx, sz, u, yy) => [x + ox + sx * (u ? hw : hw0), yy, oz + sz * (u ? hz : hz0)];
      const sides = [[[-1, 1], [1, 1]], [[1, 1], [1, -1]], [[1, -1], [-1, -1]], [[-1, -1], [-1, 1]]];
      for (const [q, r] of sides) {
        const wide = !L && Math.abs(q[0] - r[0]) * hw + Math.abs(q[1] - r[1]) * hz > 0.9 ? 2 : 1;
        for (let w = 0; w < wide; w++) {
          const c = mul(mix(rng.pick(STONES), '#7d8f4b', rng() < 0.15 ? 0.35 : 0), rng.range(0.82, 1.1) * lerp(1, 0.8, smoothstep(top - 0.8, top, y1)));
          const cut = wide > 1 ? rng.range(0.4, 0.6) : 1, t0 = w ? (i % 2 ? 0.42 : 0.58) : 0, t1 = wide > 1 && !w ? (i % 2 ? 0.42 : 0.58) : 1;
          const at = (t, u, yy) => { const A = P(q[0], q[1], u, yy), B = P(r[0], r[1], u, yy); return [lerp(A[0], B[0], t), yy, lerp(A[2], B[2], t)]; };
          const gap = L ? 0 : 0.02 * cut;
          k.face(STONE, [at(t0, 0, y + gap), at(t1, 0, y + gap), at(t1, 1, y1), at(t0, 1, y1)], [mul(c, 0.72), mul(c, 0.72), mul(c, 1.1), mul(c, 1.1)]);
        }
      }
      if (!L || i === n - 1) k.face(STONE, [P(-1, 1, 1, y1), P(1, 1, 1, y1), P(1, -1, 1, y1), P(-1, -1, 1, y1)], mul(STONES[1], 0.95));
      y = y1;
    }
    if (L < 2) {
      k.box(STONE, [x, top - 0.06, 0], [0.92, 0.13, 1.0], STONES[1], { faces: 'xXyYzZ', jitter: 0.02 });
      if (!L) k.at([x, top, 0], {}, () => k.turn(CLAY, [[0.2, 0], [0.17, 0.12], [0.19, 0.3], [0.13, 0.3], [0.1, 0.1]], 8, (i) => mul('#a8694a', [0.8, 1, 1.1, 0.5, 0.2][i]), { cap: true }));
    }
  }

  // ---- lean-to: a low shed roof on posts with firewood below
  if (p.leanTo) {
    const s = p.leanTo, x0 = s * (S.W / 2 - 0.05), x1 = s * (S.W / 2 + 1.55), z = S.D / 2 - 0.15, y0 = 2.35, y1 = 1.62;
    const nu = k.pick(8, 3, 1), straw = p.thatch;
    const rows = k.pick([[0, 0], [0.5, 0.06], [0.48, 0], [1, 0.07]], [[0, 0], [1, 0.05]], [[0, 0], [1, 0]]);
    const pt = (u, t, o) => [lerp(x0, x1 + s * 0.22, t), lerp(y0 + 0.16, y1, t) + o - 0.08 * Math.sin(u * Math.PI), (u * 2 - 1) * (z + 0.3)];
    const cs = Array.from({ length: nu + 1 }, () => rng.range(0.85, 1.1));
    k.sheet(THATCH, nu, rows.length - 1, (u, v, i, j) => ({ p: pt(u, rows[j][0], rows[j][1]), c: mul(mix(mix(straw[0], straw[1], 0.45), p.moss, p.mossAmount * 0.8 * rng()), cs[i] * (j === 2 ? 0.6 : 1)) }), { flip: s < 0 });
    k.sheet(THATCH, nu, 1, (u, v, i, j) => ({ p: pt(u, 1, j ? -0.16 : 0.07), c: mul(straw[0], j ? 0.5 : 0.8) }), { flip: s < 0 });
    k.sheet(THATCH, 1, 1, (u, v) => ({ p: pt(u, v, -0.16), c: mul(straw[0], 0.4) }), { flip: s > 0 });
    for (const e of [0, 1]) k.sheet(THATCH, 1, 1, (u, v) => ({ p: pt(e, u, v ? 0.05 : -0.16), c: mul(straw[0], v ? 0.85 : 0.6) }), { flip: (s > 0) === (e === 0) });
    if (L < 2) {
      for (const q of [-1, 1]) k.beam(WOOD, [x1 - s * 0.08, -0.4, q * z], [x1 - s * 0.05, y1 - 0.02, q * z], 0.15, 0.15, { colors: p.timber, chamfer: 0.025, end: null });
      k.beam(WOOD, [x1 - s * 0.05, y1 - 0.06, -z - 0.2], [x1 - s * 0.05, y1 - 0.06, z + 0.2], 0.13, 0.13, { colors: p.timber });
    }
    // Firewood stacked against the wall.
    const nz = k.pick(8, 2, 1), ny = k.pick(3, 1, 1), sy = 1.05 / ny, sz = (z * 1.7) / nz;
    for (let j = 0; j < ny; j++) for (let i = 0; i < nz; i++) {
      const c = [s * (S.W / 2 + 0.5), 0.02 + (j + 0.5) * sy, (i + 0.5) * sz - z * 0.85], tone = rng.range(0.78, 1.1);
      if (L) k.box(WOOD, c, [0.55, sy, sz], mul('#a98f69', tone), {});
      else k.rod(WOOD, [[c[0] - 0.27, c[1], c[2]], [c[0] + 0.27 + rng.range(-0.05, 0.05), c[1], c[2]]], sy * 0.5, sy * 0.48, { sides: 5, colors: ['#5d4d3c', '#87745a'], end: mul('#d7bd90', tone), caps: [s < 0, s > 0] });
    }
  }

  // ---- by the door: steps, a lamp, a bench or a barrel
  const front = S.D / 2, dx = p.doorX;
  if (L < 2) {
    k.box(STONE, [dx, -0.13, front + 0.38], [p.door + 0.5, 0.4, 0.62], STONES[1], { faces: 'xXYzZ', jitter: 0.03, top: 0.94 });
    if (!p.double) k.box(STONE, [dx + 0.05, -0.2, front + 0.86], [p.door + 0.7, 0.34, 0.5], STONES[3], { faces: 'xXYzZ', jitter: 0.04, top: 0.93 });
    const lamp = houseAnchors(p).lamp;
    k.beam(WOOD, [lamp[0], lamp[1] + 0.3, front], [lamp[0], lamp[1] + 0.34, lamp[2] + 0.06], 0.05, 0.05, { colors: p.timber });
    lantern(k, lamp, 0.8);
  }
  return k.done();
}

const normalOf = (f) => { const a = f.at(0, 0, 1), b = f.at(0, 0, 0); return [a[0] - b[0], a[1] - b[1], a[2] - b[2]]; };

/** Hanging lantern: a small caged light under a pointed cap; `at` is the middle of the light. */
export function lantern(k, at, s = 1) {
  const iron = '#3f3a34', r = 0.085 * s, h = 0.13 * s;
  k.at(at, { ry: 0.4 }, () => {
    k.turn(GLASS, [[r * 0.8, -h], [r, 0], [r * 0.8, h]], k.pick(6, 4), (i) => mul('#d9b877', 0.8 + i * 0.1), { cap: false });
    k.turn(WOOD, [[r * 1.35, h * 0.95], [r * 1.2, h * 1.15], [0, h * 2]], k.pick(6, 4), iron, { smooth: false });
    k.turn(WOOD, [[r * 0.9, -h * 1.25], [r * 1.05, -h]], k.pick(6, 4), iron, { smooth: false, bottom: true });
    if (!k.level) {
      for (let i = 0; i < 3; i++) { const a = (i / 3) * Math.PI * 2; k.beam(WOOD, [Math.cos(a) * r * 1.08, -h, Math.sin(a) * r * 1.08], [Math.cos(a) * r * 1.12, h, Math.sin(a) * r * 1.12], 0.014 * s, 0.014 * s, { colors: [iron, iron], end: null }); }
      k.beam(WOOD, [0, h * 1.9, 0], [0, h * 1.9 + 0.12 * s, 0], 0.014, 0.014, { colors: [iron, iron], end: null });
    }
  });
}
