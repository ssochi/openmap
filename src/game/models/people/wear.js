// Garments and headgear. Each is a function (ctx) => void that adds parts; ctx: { s, m, B, level, T, torso, face }.
// props.js holds what people carry. Every edge is rolled or has a second side: nothing is paper-thin.
import { Ray, Vector3 } from 'three';
import { rng } from '../../../modeler/math.js';
import { onTorso } from './body.js';
import { CLOTH, PLAIT, TAU, ball, band, clamp, flow, hoop, lerp, made, mix, outwards, oval, pad, roundBox, shade, skin, slip, smoothstep, strand, table, tone, tube, vert, wash } from './kit.js';

const from0 = (a) => Math.min(a, TAU - a);
/** Webbing and collars: rounded edges, a lighter middle. k = -1..1 across. */
const webbing = (color, base = 0) => (t, k) => wash(color, base + (Math.abs(k) > 0.9 ? -0.55 : Math.abs(k) > 0.7 ? -0.12 : 0.16));

/** A place on the torso as a flat sheet in metres: (u, v, lift) around angle a and height y, for pad(). */
export const spot = (T, a, y, lift = 0) => { const r = T.radius(y) * 0.92; return (u, v, l) => T.at(a + u / r, y + v, lift + l); };

/** Collar of a cross-over jacket: the wearer's left lapel runs over the right one, down to the hem. inner: a second collar that shows at its edge. */
export const crossCollar = (color, { width = 0.036, to = null, inner = null, tee = null } = {}) => ({ m, B, level, T, torso, s }) => {
  const top = m.chin * 0.955, cross = lerp(m.waist, m.shoulder.y, 0.42), hem = to ?? m.chin * (s.top.hem ?? 0.565) + 0.004, w = width * m.k ** 0.5, n = level || !m.fine ? 1 : 2;
  const line = (pts) => (n > 1 ? flow(pts, (pts.length - 1) * n + 1) : pts); // finer steps so that the band hugs the chest
  const lay = (pts, lift, c = color, ww = 1, du = 0, flat = level > 0) => {
    const use = (level === 2 ? [pts[1], pts[3], pts[pts.length - 1]] : line(pts)).map(([a, y, q]) => [a + du, y, q * ww]);
    B(made(CLOTH, band(use, T.at, webbing(c), { lift, edge: 0.002, scale: 0.13 * m.g, flat })), torso);
  };
  const right = [[-1.45, top - 0.004, w * 0.75], [-0.8, top - 0.045 * m.k, w], [-0.3, lerp(top, cross, 0.62), w], [0.02, cross + 0.01, w], [0.22, cross - 0.05 * m.k, w * 0.9]];
  const left = [[1.45, top - 0.004, w * 0.75], [0.8, top - 0.045 * m.k, w], [0.32, lerp(top, cross, 0.62), w], [-0.02, cross, w], [-0.4, m.waist, w], [-0.46, lerp(m.waist, hem, 0.45), w], [-0.47, hem, w]];
  if (tee && level < 2) { // what is worn underneath
    const half = table([[cross - 0.03, 0.1], [lerp(top, cross, 0.6), 0.34], [top - 0.045 * m.k, 0.8], [top - 0.004, 1.25]]), rows = level ? 3 : 5, cols = level ? 2 : 4;
    B(made(CLOTH, outwards(skin(Array.from({ length: rows }, (_, i) => Array.from({ length: cols + 1 }, (_, k) => { const y = lerp(cross - 0.02, top - 0.004, i / (rows - 1)), u = (k / cols) * 2 - 1; return vert(T.at(u * half(y)[0], y, 0.0075), wash(tee, -0.45 * (1 - i / (rows - 1)) - 0.2 * Math.abs(u))); })), { closed: false }))), torso);
  }
  if (level < 2) lay(right, 0.011);
  if (inner && !level) { lay(right.slice(0, 4), 0.0085, inner, 1.24, 0.03, true); lay(left.slice(0, 4), 0.0155, inner, 1.24, -0.03, true); }
  lay(left, 0.018);
  if (level === 2) return;
  // Standing part around the back of the neck, with a rolled top.
  if (inner && !level) neckRing(inner, { from: 1.05, low: -0.01, high: 0.036, r0: 0.0125, r1: 0.011, puff: 0 })({ m, B, level, torso });
  neckRing(color, { from: 0.98, low: -0.036, high: m.fine ? 0.027 : 0.022, r0: 0.024, r1: 0.0195, puff: m.fine ? 0.005 : 0.001 })({ m, B, level, torso });
};

/** Belt band with a buckle in front (or a knot). */
export const belt = (color, { y = 0, h = 0.03, buckle = '#3b3f4a', at = -0.12, metal = 'iron' } = {}) => ({ m, B, level, T, torso }) => {
  if (level === 2) return;
  const Y = m.waist - 0.012 + y, sides = [20, 10][level], rows = level ? [[-h, 0.002], [-h * 0.7, 0.012], [h, 0.01]] : [[-h, -0.002], [-h * 0.86, 0.01], [-h * 0.4, 0.014], [h * 0.4, 0.014], [h * 0.86, 0.01], [h, -0.002]];
  B(made(CLOTH, skin(rows.map(([dy, l]) => Array.from({ length: sides }, (_, k) => vert(T.at((k / sides) * TAU, Y + dy, l), wash(color, Math.abs(dy) > h * 0.9 ? -0.7 : 0.15 * (dy / h))))), { caps: [false, false] })), torso);
  if (!buckle || level) return;
  const on = spot(T, at, Y);
  B(made(metal, pad(on, slip(0.058, h * 2.3, 12, 6), buckle, { h: 0.022, bevel: 0.005, seat: 0.012 })), torso);
  B(made(CLOTH, pad(on, slip(0.036, h * 1.3, 8, 6), (r) => wash(color, r ? 0.1 : -0.6), { h: 0.024, bevel: 0.003, seat: 0.02 })), torso);
};

/** Sash of the heroes: soft folds, a knot at the wearer's left and two short ends that move with the leg. */
export const sash = (color, { h = 0.027, at = 0.62, charm = null } = {}) => ({ m, B, level, T, torso }) => {
  const Y = m.waist - 0.012, sides = [16, 10, 6][level], wave = (a) => 0.004 * Math.sin(a * 2 + 0.6);
  const rows = level ? [[-1, 0.003], [-0.7, 0.018], [0.7, 0.017], [1, 0.002]] : [[-1, -0.002], [-0.72, 0.0195], [-0.14, 0.0165], [0.3, 0.022], [1, 0]];
  B(made(CLOTH, skin(rows.map(([f, l], i) => Array.from({ length: sides }, (_, k) => { const a = (k / sides) * TAU; return vert(T.at(a, Y + f * h + wave(a), l), wash(color, Math.abs(f) === 1 ? -0.7 : i === 2 && !level ? -0.4 : 0.12 + 0.12 * f)); })), { caps: [false, false] })), torso);
  if (level) return;
  const c = T.at(at, Y + wave(at), 0.026), o = new Vector3(Math.sin(at), 0, Math.cos(at)), u = new Vector3(Math.cos(at), 0, -Math.sin(at)), p = (x, y, z) => [c[0] + u.x * x + o.x * z, c[1] + y, c[2] + u.z * x + o.z * z];
  const knot = roundBox([0, 0, 0], [0.036, 0.045, 0.026], ({ t, c: k }) => wash(color, 0.3 * t - 0.25 + 0.1 * k), { sides: 7, rings: 4, p: 2.6, q: 2.6 }).rotateZ(0.25).rotateY(at).translate(...c);
  B(made(CLOTH, knot), torso);
  for (const [x, l, w] of [[-0.02, 0.105, 0.0165], [0.017, 0.135, 0.0175]]) {
    const pts = flow([p(x * 0.3, -0.006, 0.004), p(x * 0.9, -0.03, 0.013), p(x * 1.25, -l * 0.62, 0.017), p(x * 1.5, -l, 0.02)], 5);
    B(made(CLOTH, strand(pts, (t) => w * (0.55 + 0.55 * t), 0.0042, o.toArray(), (t, k) => wash(color, 0.3 * Math.sin(t * 7 + x * 90) - 0.35 * k - 0.2 * (1 - t)), { sides: 4 })), torso);
  }
};

/** The back of the heroes' jacket is slit: its right half laps over the left one, with a bound edge. */
export const lapped = (color, trim) => ({ s, m, B, level, T, torso }) => {
  if (level) return;
  const y0 = m.chin * s.top.hem, y1 = m.waist - 0.03, h = s.top.trimH + 0.002, n = 7, a0 = Math.PI - 0.16, a1 = Math.PI + 1.25;
  // From the belt to the hem; the last row turns under. [height, lift, trim]
  const rows = [[y1, -0.004, 0], [lerp(y1, y0, 0.4), 0.011, 0], [y0 + h + 0.0015, 0.016, 0], [y0 + h, 0.019, 1], [y0 + 0.003, 0.0195, 1], [y0 - 0.002, 0.015, 1], [y0 + 0.012, 0.004, 2]];
  const cols = [[a0 + 0.02, -0.013, 2], [a0, -0.002, 1], [a0 + 0.012, 0.002, 1], [a0 + 0.12, 0.002, 1], [a0 + 0.132, 0, 0], ...Array.from({ length: n - 1 }, (_, k) => [lerp(a0 + 0.13, a1, (k + 1) / (n - 1)), 0, 0])];
  const mesh = skin(rows.map(([y, l, e]) => cols.map(([a, d, c], k) => {
    const down = smoothstep(m.waist, y0, y), wave = c || e ? 0 : 0.005 * Math.sin((a - a0) * 6.5) * down, end = k === cols.length - 1 ? -0.02 : 0, p = T.at(a, y, l + d + wave + end + T.tail(a) * down * 0.25);
    const K = 0.12 - 0.34 * down + wave * 45;
    return vert([p[0], y - T.tail(a) * down, p[2]], c === 2 || e === 2 ? shade(trim, 0.8) : wash(c || e ? trim : color, c || e ? 0.1 - 0.25 * down : K));
  })), { closed: false });
  B(made(CLOTH, outwards(mesh)), torso);
};

/** Strap around the chest from a shoulder (side 1 = left) to the opposite hip; end = how far around it goes behind. */
export const strap = (color, side, { w = 0.017, low = null, end = 1.25, lift = 0.02, buckle = null } = {}) => ({ m, B, T, torso, level }) => {
  const top = m.shoulder.y + 0.02 * m.k, bot = low ?? m.hip.y + 0.02, line = (n, to = 1.25) => Array.from({ length: n + 1 }, (_, i) => { const t = i / n; return [lerp(1.18, -to, t) * side, lerp(top, bot, t ** 1.1), w]; }), pts = line([m.fine ? 5 : 7, 4, 2][level]), back = line([m.fine ? 9 : 7, 4, 2][level], end);
  if (m.fine && !level) for (const y of [0.034, 0.012]) { const t = ((top - m.waist + 0.012 - y) / (top - bot)) ** (1 / 1.1); back.push([lerp(1.18, -end, t) * side, m.waist - 0.012 + y, w]); back.sort((p, q) => q[1] - p[1]); } // round the fold over the belt
  // One piece: up the front, over the shoulder and down the back.
  const path = [...pts.slice().reverse(), [Math.PI / 2 * side, top + 0.008 * m.k, w], ...back.map(([a, y, ww]) => [Math.PI * side - a, y, ww])];
  const on = (u, v, l) => T.at(u, v, l + (T.puff?.(((u % TAU) + TAU) % TAU, v + 0.018) ?? 0) + 0.009 * smoothstep(top - 0.06, top - 0.02, v)); // the fold over the belt sags; clear of the sleeve on the shoulder
  B(made(CLOTH, band(path, on, webbing(color), { lift, edge: lift * 0.35, scale: 0.13, flat: level > 0 })), torso);
  if (buckle && !level) { // slider on the back, where it shows
    const [a, y] = back[Math.round((back.length - 1) * 0.42)], on = spot(T, Math.PI - a, y, T.puff?.(Math.PI - a, y) ?? 0), q = -0.72 * side, turn = (u, v) => [u * Math.cos(q) - v * Math.sin(q), u * Math.sin(q) + v * Math.cos(q)];
    B(made('brass', pad(on, slip(w * 2.9, 0.026, 8, 6).map(([u, v]) => turn(v, u)), buckle, { h: lift + 0.008, bevel: 0.005, seat: lift - 0.004 })), torso);
    B(made(CLOTH, pad(on, slip(w * 1.75, 0.011, 6, 6).map(([u, v]) => turn(v, u)), (r) => wash(color, r ? 0.1 : -0.6), { h: lift + 0.0095, bevel: 0.002, seat: lift + 0.004 })), torso);
  }
};

// ---------------------------------------------------------------- garments of the townspeople

/**
 * A second layer over the body: vests, open jackets, coats. gap = half angle of the opening in front (0 = closed),
 * hem = share of the chin height, puff = quilted rings, up = how high its neckline lies over the shoulders, trim = colour of the edges, bands = [y share, colour, half height].
 */
export const over = (color, { gap = 0.35, hem = 0.55, lift = 0.014, puff = 0, trim = null, bands = [], collar = 0.03, flare = 0, surface = CLOTH, trimW = 0.012, lining = null, up = 0.034 } = {}) => ({ m, B, level, T, torso }) => {
  const y0 = m.chin * hem, y1 = m.shoulder.y + up * m.k, long = hem < 0.5, quilt = puff && !level, back = lining ?? shade(trim ?? color, 0.7);
  const at = (a, y, l) => { // below the garment it hangs over: continue the hips downwards
    const low = Math.max(y, T.rows[0][0]), p = T.at(a, low, l + (low - y) * (0.12 + flare));
    return [p[0], y, p[2]];
  };
  // Rows from the hem to the shoulders: [y, extra lift, kind (0 cloth, 1 edge, 2 inside, 3.. a band)].
  const rows = level === 2 ? [[y0, 0, 0], [lerp(y0, y1, 0.55), 0, 0], [y1, 0, 0]] : [...(level ? [] : [[y0 + 0.035, -0.012, 2]]), [y0 - 0.001, -0.003, trim ? 1 : 0], [y0 + 0.005, 0.0035, trim ? 1 : 0], ...(level || !trim ? [] : [[y0 + trimW, 0.0035, 1], [y0 + trimW + 0.0015, 0, 0]])];
  const y2 = y0 + (trim ? trimW + 0.002 : 0.012), count = quilt ? 4 : [bands.length > 1 ? 3 : 5, 3][level] ?? 0;
  if (quilt) for (let i = 0; i < count; i++) for (const [f, l] of [[0.05, 0], [0.32, 0.9], [0.72, 0.9]]) rows.push([lerp(y2, y1, (i + f) / count), puff * l, 0]);
  else if (level < 2) for (let i = 1; i <= count; i++) rows.push([lerp(y2, y1, i / count), 0, 0]);
  if (quilt) rows.push([y1, 0, 0]);
  if (long && !level) rows.push([lerp(y0, m.hip.y, 0.3), 0, 0], [lerp(y0, m.hip.y, 0.62), 0, 0]);
  if (level < 2) for (const [i, [b, , h = 0.02]] of bands.entries()) rows.push([m.chin * b - h - 0.0015, 0, 0], [m.chin * b - h, 0.0025, 3 + i], [m.chin * b + h, 0.0025, 3 + i], [m.chin * b + h + 0.0015, 0, 0]);
  const keep = rows.filter((r) => r[2] || !bands.some(([b, , h = 0.02]) => Math.abs(r[0] - m.chin * b) < h)), first = level ? 0 : 1, body = keep.slice(first).sort((p, q) => p[0] - q[0]);
  const list = [...keep.slice(0, first), ...body], n = [quilt ? 12 : 14, 8, 7][level], c = trim ?? color;
  const mesh = skin(list.map(([y, l, kind]) => {
    const open = gap * (0.55 + 0.45 * smoothstep(m.shoulder.y, m.waist, y)), dw = trimW / 0.125, ends = gap ? (level ? [[0, 0.003, 1]] : [[0.02, -0.01, 2], [-0.015, 0.0015, 1], [dw, 0.0045, 1], [dw + 0.012, 0, 0]]) : [[0, 0, 0]];
    const cols = [...ends.map(([d, q, e]) => [open + d, q, e]), ...Array.from({ length: n - 1 }, (_, k) => [lerp(open + (gap ? dw : 0), TAU - open - (gap ? dw : 0), (k + 1) / n), 0, 0]), ...ends.map(([d, q, e]) => [TAU - open - d, q, e]).reverse()];
    const down = smoothstep(m.waist, y0, y);
    return cols.map(([a, q, e], k) => {
      const wave = level || quilt || e ? 0 : 0.0045 * Math.sin(a * 6 + 1) * (0.35 + 0.65 * down) - 0.004 * Math.exp(-(((from0(a) - 2.4) / 0.25) ** 2)) * smoothstep(m.waist, m.waist + 0.08, y)
        - (long && !level ? 0.024 * Math.cos((a - Math.PI) * 8) * down * smoothstep(1.5, 2, from0(a)) : 0); // a long coat falls in a few deep folds behind
      const p = at(a, y, lift + (level === 2 ? 0.024 : 0) + (e ? 0 : l) + q + wave + 0.008 * smoothstep(m.chest, m.shoulder.y, y));
      const under = smoothstep(0.75, 1, Math.abs(Math.sin(a))) * smoothstep(m.waist, m.shoulder.y - 0.05, y) * smoothstep(m.shoulder.y + 0.01, m.shoulder.y - 0.05, y);
      const k0 = 0.35 * smoothstep(m.shoulder.y - 0.1, m.shoulder.y, y) - 0.25 * smoothstep(m.hip.y + 0.04, y0, y) - 0.35 * under + Math.min(0, wave) * 60 + (quilt && !e ? (l > 0 ? 0.12 : -0.5) : 0);
      return vert(p, kind === 2 || e === 2 ? back : kind >= 3 ? wash(bands[kind - 3][1], k0 * 0.5) : wash(e === 1 || kind === 1 ? c : color, k0 + (e === 1 && k % (cols.length - 1) ? 0.1 : 0)));
    });
  }), { closed: false });
  B(made(surface, outwards(mesh)), long ? onTorso(m, true) : torso);
  if (level < 2 && collar) neckRing(c, { from: gap * 1.5 + 0.12, low: -0.034, high: collar, r0: 0.03, r1: 0.017, surface, puff: quilt ? 0.008 : 0.003 })({ m, B, level, torso });
};

/** A standing collar, open in front between -from and +from, with thickness. */
export const neckRing = (color, { from, low, high, r0, r1, surface = CLOTH, puff = 0.003, y = 0.952 }) => ({ m, B, level, torso }) => {
  const Y = m.chin * y, g = m.g ** 0.4, n = level ? 8 : 10, prof = level ? [[low, r0], [high, r1], [high - 0.004, r1 - 0.006]] : [[low, r0], [lerp(low, high, 0.5), lerp(r0, r1, 0.5) + puff], [high - 0.003, r1 + 0.001], [high - 0.003, r1 - 0.007], [low * 0.4, r1 - 0.01]];
  B(made(surface, outwards(skin(prof.map(([dy, l], i) => Array.from({ length: n }, (_, k) => {
    const a = lerp(from, TAU - from, k / (n - 1)), end = k === 0 || k === n - 1;
    return vert([Math.sin(a) * (0.0625 + l - (end ? 0.004 : 0)) * g, Y + dy - (end && dy > 0 ? 0.006 : 0), -0.008 + Math.cos(a) * (0.06 + l - (end ? 0.004 : 0)) * g], wash(color, i === prof.length - 1 ? -0.9 : 0.25 * (i / 2) - 0.2));
  })), { closed: false }))), torso);
};

/** Turn-down collar of a shirt or work jacket: stands up, folds over and ends in two points; lift = what it is worn over. */
export const shirtCollar = (color, { drop = 0.05, spread = 0.2, lift = 0 } = {}) => ({ m, B, level, torso, T }) => {
  if (level === 2) return;
  const y = m.chin * 0.955, n = level ? 8 : 12, g = m.g ** 0.4;
  const prof = level ? [[-drop, 0.034], [0.016, 0.014], [0, 0.004]] : [[-drop + 0.004, 0.03], [-drop, 0.036], [0.006, 0.0195], [0.016, 0.0115], [-0.01, 0.0045]];
  const mesh = skin(prof.map(([dy, l], i) => Array.from({ length: n + 1 }, (_, k) => {
    const a = lerp(spread, TAU - spread, k / n), end = Math.abs(k / n - 0.5) * 2, tip = dy < 0 && i < 2 ? 1 + 0.75 * smoothstep(0.62, 0.96, end) - 0.5 * smoothstep(0.96, 1, end) : 1;
    const p = [Math.sin(a) * (0.0625 + l) * g, y + dy * tip, -0.008 + Math.cos(a) * (0.06 + l + 0.02 * smoothstep(0.55, 0.95, end) * (i < 2 ? 1 : 0)) * g];
    // The points lie on the chest, whatever its shape: never inside it.
    if (i < 2) { const q = T.at(a, p[1], lift + (i ? 0.013 : 0.006)), k2 = Math.max(1, Math.hypot(q[0], q[2]) / Math.hypot(p[0], p[2])); p[0] *= k2; p[2] *= k2; }
    return vert(p, wash(color, level ? [-0.1, 0.25, -0.8][i] : [-0.8, 0, 0.25, 0.25, -1][i]));
  })), { closed: false });
  B(made(CLOTH, outwards(mesh)), torso);
};

/** Drops points onto the outside of a garment's mesh, straight towards the body's axis. */
function printer(mesh) {
  const ray = new Ray(), hit = new Vector3(), tris = mesh.faces.flatMap((f) => f.v.slice(2).map((v, i) => [f.v[0].p, f.v[i + 1].p, v.p]));
  return (p, lift) => {
    const far = Math.hypot(p.x, p.z) || 1;
    ray.direction.set(-p.x / far, 0, -p.z / far); ray.origin.copy(p).addScaledVector(ray.direction, -0.3);
    let best = Infinity;
    for (const [a, b, c] of tris) if (Math.max(a.y, b.y, c.y) >= p.y && Math.min(a.y, b.y, c.y) <= p.y && ray.intersectTriangle(a, b, c, false, hit)) best = Math.min(best, hit.distanceTo(ray.origin));
    return best < 0.45 ? ray.at(best - lift, new Vector3()) : null;
  };
}

/** Printed flowers scattered over the mesh of a garment: at(a, y) is roughly where its surface is, width(y) the half angle they may cover. */
function sprinkle({ B, level, torso }, cloth, at, color, { y0, y1, width, n = 24, r = 0.013, heart = null, clear = null }) {
  if (level === 2) return;
  const N = level ? 5 : 15, next = rng(n * 31 + 7), core = heart ?? wash(color, -0.45), print = printer(cloth), up = new Vector3(0, 1, 0);
  for (let i = 0; i < n; i++) { // rows of a brick wall, shaken
    const f = (i + 0.5) / n, y = lerp(y0, y1, f) + 0.012, a = (((i * 0.618034) % 1) * 2 - 1) * width(y) + (next() - 0.5) * 0.1, q = r * (0.8 + 0.5 * next()), turn = next() * TAU;
    if (clear?.(a, y)) continue;
    const c = new Vector3(...at(a, y, 0)), side = new Vector3(c.z, 0, -c.x).normalize();
    const p = (k, d) => print(c.clone().addScaledVector(side, Math.cos(turn + (k * TAU) / N) * q * d).addScaledVector(up, Math.sin(turn + (k * TAU) / N) * q * d), level ? 0.004 : 0.0022);
    const mid = p(0, 0), ring = Array.from({ length: N }, (_, k) => p(k, level || k % 3 ? 1.1 : 0.62)); // five round petals
    if (!mid || ring.includes(null)) continue; // over the edge of the cloth
    B(made(CLOTH, outwards(skin([ring.map((v) => vert(v, color)), Array(N).fill(vert(mid, core))], { caps: [false, false], outward: false }))), torso);
  }
}
export const flowers = (color, { n = 30, r = 0.013, heart = null } = {}) => (ctx) => sprinkle(ctx, ctx.T.cloth, ctx.T.at, color, { y0: ctx.T.rows[0][0] + 0.04, y1: ctx.m.shoulder.y - 0.03, width: () => Math.PI, n, r, heart });

/** Apron from the chest to the thighs, with a pattern, a band around the waist and a bow behind. */
export const apron = (color, { hem = 0.42, top = 0.86, dots = null, tie = null, pocket = null, frill = null } = {}) => (ctx) => {
  const { m, B, level, T, torso } = ctx, lap = onTorso(m, true);
  const n = [10, 5, 4][level], t = tie ?? shade(color, 0.35), width = (f) => lerp(0.66, 1.5, smoothstep(0.24, 0.5, f)), H = m.chin * (top - hem);
  const at = (a, y, l) => { const low = Math.max(y, T.rows[0][0]), p = T.at(a, low, l + (low - y) * 0.1); return [p[0], y, p[2]]; };
  const fs = level ? [0, 0.33, 0.66, 1] : [0.03, 0, 0.015, 0.24, 0.42, 0.6, 0.82, 1, 0.985], last = fs.length - 1;
  const sheet = outwards(skin(fs.map((f, i) => Array.from({ length: n + 1 }, (_, k) => {
    const y = m.chin * top - H * f, end = k === 0 || k === n, u = (k / n) * 2 - 1, a = u * width(f), down = smoothstep(0.45, 1, f), wave = level ? 0 : 0.006 * Math.sin(u * 9 + 0.5) * down, inside = !level && (i === 0 || i === last);
    return vert(at(a, y, (inside ? 0.01 : 0.02) + wave - (end ? 0.007 : 0)), inside ? shade(color, 0.7) : wash(color, 0.2 - 0.35 * f + Math.min(0, wave) * 60 - (end ? 0.25 : 0)));
  })), { closed: false })), printed = sheet.clone();
  B(made(CLOTH, sheet), lap);
  if (frill && !level) for (const x of [1, -1]) B(made(CLOTH, strand(flow([[x * 0.6, m.chin * top - 0.004], [x * 0.72, m.shoulder.y - 0.01], [x * 1.25, m.shoulder.y + 0.026 * m.k]], 7).map(([a, y]) => T.at(a, y, 0.026)), (q) => 0.02 + 0.008 * Math.sin(q * 3.1), (q) => 0.006 + 0.004 * Math.sin(q * 20), (p) => new Vector3(p.x * 0.6, 0.8, p.z), (q, k) => wash(frill, 0.2 * Math.sin(q * 20) - 0.3 * k), { sides: 6 })), torso);
  if (dots) sprinkle({ ...ctx, torso: lap }, printed, (a, y) => at(a, y, 0.02), dots, { y0: m.chin * hem + 0.03, y1: m.chin * (top - 0.02), width: (y) => width((m.chin * top - y) / H) * 0.8, n: 15, r: 0.0175, clear: (a, y) => Math.abs(y - m.waist) < 0.04 || (pocket && Math.abs(a) < 0.72 && y > m.chin * 0.52 - 0.07 && y < m.chin * 0.52 + 0.072) }); // whole flowers only: none under the band or the pocket
  if (level === 2) return;
  const rows = level ? [[-0.016, 0.014], [0.016, 0.014]] : [[-0.018, 0.004], [-0.015, 0.0245], [0.015, 0.0245], [0.018, 0.004]];
  B(made(CLOTH, skin(rows.map(([d, l]) => Array.from({ length: 16 }, (_, k) => vert(T.at((k / 16) * TAU, m.waist + d, l), wash(t, Math.abs(d) > 0.016 ? -0.6 : 0.15)))), { caps: [false, false] })), torso);
  for (const x of [1, -1]) {
    B(made(CLOTH, band([[x * 0.5, m.chin * top - 0.012, 0.0125], [x * 0.75, m.shoulder.y + 0.006, 0.0125], [x * 1.3, m.shoulder.y + 0.024 * m.k, 0.0125], [x * 1.8, m.shoulder.y + 0.028 * m.k, 0.0125]], T.at, webbing(t), { lift: 0.024, edge: 0.012, scale: 0.1, flat: level > 0 })), torso);
    if (level) continue;
    const b = T.at(Math.PI, m.waist, 0.028);
    B(made(CLOTH, strand(flow([[0, b[1], b[2]], [x * 0.036, b[1] + 0.03, b[2] - 0.012], [x * 0.078, b[1] + 0.018, b[2] - 0.012], [x * 0.07, b[1] - 0.014, b[2] - 0.01], [x * 0.012, b[1] - 0.004, b[2] - 0.004]], 7), (q) => 0.01 + 0.012 * Math.sin(q * Math.PI), 0.0048, [0, 0.2, -1], (q, k) => wash(t, 0.35 * Math.sin(q * 5) - 0.3 * k), { sides: 4 })), torso);
    B(made(CLOTH, strand(flow([[0, b[1], b[2]], [x * 0.024, b[1] - 0.06, b[2] - 0.014], [x * 0.036, b[1] - 0.13, b[2] - 0.012]], 5), (q) => 0.01 + 0.006 * q, 0.0042, [0, 0, -1], (q, k) => wash(t, 0.1 - 0.35 * k - 0.2 * q), { sides: 4 })), torso);
  }
  if (!level) B(made(CLOTH, ball(T.at(Math.PI, m.waist, 0.032), [0.014, 0.016, 0.011], wash(t, 0.1), { sides: 8, rings: 4 })), torso);
  if (pocket && !level) {
    const on = (y) => (u, v, l) => at(u / 0.14, y + v, 0.023 + l);
    B(made(CLOTH, pad(on(m.chin * 0.52), slip(0.13, 0.088, 14, 5), (r) => wash(pocket, [-0.7, 0.05, 0.1, 0][r]), { h: 0.01, bevel: 0.006 })), lap);
    B(made(CLOTH, pad(on(m.chin * 0.52 + 0.036), slip(0.136, 0.018, 12, 6), (r) => wash(pocket, [-0.6, 0.4, 0.4, 0.4][r]), { h: 0.014, bevel: 0.004, seat: 0.006 })), lap);
  }
};

/** Backpack with straps, a front pocket, a grab loop and a charm; size [w, h, d]. box = a delivery box. */
export const backpack = (color, { size = [0.26, 0.3, 0.13], y = 0.8, trim = null, pocket = null, box = false, lift = 0.016, charm = null } = {}) => ({ m, B, level, T, torso }) => {
  const [w, h, d] = size, back = T.at(Math.PI, m.chin * y, 0.01), c = [0, m.chin * y, back[2] - d / 2], t = trim ?? shade(color, 0.4), what = box ? 'paint' : CLOTH;
  const bag = ({ t: u, s: si, c: co }) => wash(color, 0.35 * smoothstep(0.55, 1, u) - 0.4 * smoothstep(0.45, 0, u) - 0.15 * smoothstep(-0.2, 1, co));
  B(made(what, roundBox(c, size, bag, { sides: [box ? 16 : 14, 8, 4][level], rings: [box ? 4 : 6, 4, 3][level], p: level === 2 ? 40 : box ? 9 : 4, q: box ? 10 : 3.6 })), 'twist');
  if (level === 2) return;
  const front = c[2] - d / 2;
  if (box) { // delivery box: a lid with a dark joint, a label, a light strip
    B(made('rubber', roundBox([0, c[1] + h * 0.27, c[2]], [w * 1.03, 0.02, d * 1.04], t, { sides: level ? 8 : 16, rings: 3, p: 9 })), 'twist');
    if (pocket && !level) B(made('paint', pad((u, v, l) => [-u, c[1] - h * 0.12 + v, front - l], slip(w * 0.5, h * 0.36, 10, 6), (r) => wash(pocket, r ? 0.1 : -0.6), { h: 0.005, bevel: 0.004 })), 'twist');
    if (!level) for (const x of [1, -1]) B(made('paint', roundBox([x * w * 0.43, c[1] - h * 0.42, front + 0.004], [0.03, 0.03, 0.02], '#d8442f', { sides: 6, rings: 2, p: 8 })), 'twist');
  } else {
    if (pocket) B(made(CLOTH, roundBox([0, c[1] - h * 0.2, front - 0.004], [w * 0.74, h * 0.42, 0.075], ({ t: u, c: co }) => wash(pocket, 0.45 * u - 0.25 - 0.2 * smoothstep(0, 1, co)), { sides: level ? 6 : 12, rings: level ? 4 : 5, p: 4, q: 3.6 })), 'twist');
    if (!level) {
      const zip = flow([[-w * 0.41, c[1] - h * 0.02], [-w * 0.38, c[1] + h * 0.24], [-w * 0.2, c[1] + h * 0.35], [w * 0.2, c[1] + h * 0.35], [w * 0.38, c[1] + h * 0.24], [w * 0.41, c[1] - h * 0.02]], 9);
      B(made(CLOTH, strand(zip.map(([x, yy]) => [x, yy, front + d * 0.5 * (1 - (1 - Math.abs((yy - c[1]) / (h / 2)) ** 3.6) ** (1 / 3.6) * (1 - Math.abs(x / (w / 2)) ** 4) ** 0.25) - 0.001]), 0.0055, 0.0045, [0, 0, -1], t, { sides: 3 })), 'twist');
      B(made('brass', roundBox([w * 0.2, c[1] + h * 0.33 - 0.012, front + 0.004], [0.009, 0.026, 0.007], '#e8b652', { sides: 4, rings: 2 })), 'twist');
      B(made(CLOTH, hoop([0, c[1] + h * 0.46, c[2] + d * 0.2], 0.032, 0.0062, t, { from: -0.25, to: 0.25, n: 7, sides: 5, squash: 1.7 })), 'twist');
    }
  }
  if (charm && !level) B(made('paint', ball([-w * 0.3, c[1] - h * 0.02, front - 0.022], [0.017, 0.017, 0.012], charm, { sides: 6, rings: 3 })), 'twist');
  for (const x of [1, -1]) B(made(CLOTH, band(flow([[x * 0.86, m.waist + 0.03, 0.016], [x * 0.6, m.chin * 0.82, 0.018], [x * 0.64, m.shoulder.y - 0.02, 0.019], [x * 1.15, m.shoulder.y + 0.024 * m.k, 0.022], [x * 2.3, m.shoulder.y, 0.02]], level ? 5 : 6), T.at, webbing(t), { lift: lift + 0.004, edge: lift - 0.012, scale: 0.12, flat: level > 0 })), torso);
};

/** Cord around the neck with a whistle (or a badge when `card`). */
export const whistle = (cord, color, { card = null } = {}) => ({ m, B, T, torso, level }) => {
  if (level === 2) return;
  const y0 = m.chin * 0.95, y1 = m.chin * (card ? 0.78 : 0.81), lift = card ? 0.032 : 0.018;
  const at = (a, y, l) => T.at(a, y, l + 0.026 * smoothstep(0.2, 0.5, Math.abs(a)) * smoothstep(m.shoulder.y + 0.03, m.shoulder.y, y) * (1 - 0.7 * smoothstep(0.7, 1.4, Math.abs(a)))); // over the edges of a jacket
  for (const x of [1, -1]) B(made(CLOTH, band([[x * 1.5, y0, 0.006], [x * 0.75, m.shoulder.y + 0.014, 0.006], [x * 0.5, lerp(m.shoulder.y, y1, 0.5), 0.006], [x * 0.05, y1, 0.006]], at, cord, { lift, edge: lift - 0.006, scale: 0.12, flat: level > 0 })), torso);
  const p = T.at(0, y1 - 0.012, lift + 0.006);
  if (card) {
    B(made('paint', roundBox([p[0], p[1] - 0.044, p[2]], [0.066, 0.09, 0.008], card, { sides: 8, rings: 2, p: 8, q: 8 })), torso);
    if (!level) B(made('paint', roundBox([p[0], p[1] - 0.034, p[2] + 0.004], [0.034, 0.036, 0.005], '#7fb0c8', { sides: 6, rings: 2, p: 8, q: 8 })), torso);
  } else {
    B(made('brass', ball([p[0], p[1] - 0.012, p[2] + 0.002], [0.0135, 0.0195, 0.0195], color, { sides: level ? 6 : 9, rings: level ? 3 : 4 })), torso);
    B(made('brass', roundBox([p[0], p[1] - 0.001, p[2] + 0.022], [0.02, 0.014, 0.034], color, { sides: 8, rings: 4 })), torso);
  }
};

/** A pocket, name plate or badge on the chest: side 1 = the wearer's left. */
export const plate = (color, side = 1, { y = 0.82, w = 0.05, h = 0.026, lift = 0.02, a = 0.42, thick = 0.006, surface = 'paint' } = {}) => ({ m, B, T, torso, level }) => {
  if (level) return;
  B(made(surface, pad(spot(T, side * a, m.chin * y, lift - 0.01), slip(w * 1.1, h * 1.1, 9, 5), (r) => wash(color, r ? 0.12 : -0.6), { h: 0.01 + thick, bevel: 0.004 })), torso);
};
/** Chest or hip pocket with a turned hem. */
export const pocket = (color, a, y, { w = 0.085, h = 0.09, lift = 0.0 } = {}) => ({ m, B, T, level }) => {
  if (level) return;
  const on = spot(T, a, m.chin * y, lift), lap = onTorso(m);
  B(made(CLOTH, pad(on, slip(w, h, 10, 5), (r) => wash(color, [-0.75, 0.08, 0.1, 0][r]), { h: 0.008, bevel: 0.006 })), lap);
  B(made(CLOTH, pad((u, v, l) => on(u, v + h * 0.42, l), slip(w * 1.05, h * 0.2, 9, 5), (r) => wash(color, [-0.75, 0.35, 0.32, 0.3][r]), { h: 0.0125, bevel: 0.004, seat: 0.005 })), lap);
};

/** Buttons (cloth knots when `knot`) down the middle. */
export const buttons = (color, { from = 0.88, to = 0.6, n = 4, knot = false, lift = 0.006, x = 0 } = {}) => ({ m, B, T, torso, level }) => {
  if (level) return;
  for (let i = 0; i < n; i++) {
    const y = m.chin * lerp(from, to, i / (n - 1)), p = T.at(x, y, lift);
    if (knot) {
      for (const d of [1, -1]) B(made(CLOTH, strand([-1, 0, 1].map((u) => T.at(x + d * (0.13 + 0.14 * u), y, lift + 0.002)), (t) => 0.0062, 0.005, [0, 0, 1], wash(color, 0.05), { sides: 4, caps: [false, false] })), torso);
      B(made('brass', ball(T.at(x, y, lift + 0.005), [0.0105, 0.01, 0.009], color, { sides: 6, rings: 3 })), torso);
    } else B(made('horn', ball(p, [0.0105, 0.0105, 0.006], ({ s: si, t }) => wash(color, t - 0.45), { sides: 7, rings: 3 })), torso);
  }
};
/** A line down the middle: zip with a puller, or a placket. */
export const zip = (color, { from = 0.94, to = null, w = 0.006, lift = 0.004, puller = '#d9b25a' } = {}) => ({ m, B, T, torso, s, level }) => {
  if (level) return;
  const end = m.chin * (to ?? s.top.hem ?? 0.565) + (to ? 0.004 : 0.02), n = 7, ys = Array.from({ length: n }, (_, i) => lerp(m.chin * from, end, i / (n - 1)));
  B(made(CLOTH, band(ys.map((y) => [0, y, w * 1.7]), T.at, (t, k) => wash(s.top.color, Math.abs(k) > 0.9 ? -0.7 : -0.25), { lift, edge: -0.001, scale: 0.12 })), torso);
  B(made('horn', band(ys.map((y) => [0, y, w * 0.55]), T.at, color, { lift: lift + 0.003, edge: lift - 0.001, scale: 0.12, flat: true })), torso);
  const p = T.at(0, m.chin * (from - 0.022), lift + 0.008);
  B(made('brass', roundBox(p, [0.01, 0.026, 0.007], puller, { sides: 6, rings: 4 })), torso);
};
/** A thick towel round the neck, its two ends on the chest. */
export const towel = (color, stripe) => ({ m, B, T, torso, level }) => {
  if (level === 2) return;
  const y = m.shoulder.y, k = m.k, half = [[0.4, m.chin * 0.72, 0.028], [0.44, m.chin * 0.76, 0.026], [0.5, m.chin * 0.83, 0.024], [0.72, y - 0.01 * k, 0.026], [1.35, y + 0.032 * k, 0.034], [2.3, y + 0.03 * k, 0.046], [Math.PI, y + 0.012 * k, 0.05]];
  const path = [...half, ...half.slice(0, -1).reverse().map(([a, h, l]) => [TAU - a, h + (a < 0.6 ? 0.03 : 0), l])], pts = flow(path, level ? 9 : 19), n = pts.length - 1;
  const roll = strand(pts.map(([a, h, l]) => T.at(a, h, l)), (t) => (0.045 - 0.012 * Math.sin(t * Math.PI)) * (t < 0.01 || t > 0.99 ? 0.9 : 1), (t) => 0.012 + 0.011 * Math.sin(t * Math.PI), (p) => new Vector3(p.x, 0.02 + 0.05 * smoothstep(y - 0.05, y + 0.03, p.y), p.z), (t, q) => wash(color, 0.15 - 0.55 * q), { sides: level ? 4 : 6 });
  if (!level && stripe) for (const i of [1, n - 2]) for (const f of roll.faces.slice(i * 6, i * 6 + 6)) f.col = tone(stripe, 1); // whole faces: a woven band has a crisp edge
  B(made(CLOTH, roll), torso);
};

/** A plump pouch on the hip with a flap and a button, for a strap: a = its angle, y = share of the chin height. */
export const pouch = (color, a, y, { w = 0.12, h = 0.1, trim = null } = {}) => ({ m, B, T, level }) => {
  if (level === 2) return;
  const on = spot(T, a, m.chin * y, 0.012), lap = onTorso(m), t = trim ?? shade(color, 0.35);
  B(made(CLOTH, pad(on, slip(w, h, level ? 6 : 8, 4), (r) => wash(color, [-0.75, -0.2, -0.05, 0][r]), { h: 0.046, bevel: 0.016 })), lap);
  if (level) return;
  B(made(CLOTH, pad((u, v, l) => on(u, v + h * 0.24, l), slip(w * 1.1, h * 0.58, 8, 4), (r) => (r === 1 ? wash(t, 0.1) : wash(color, [-0.8, 0, 0.35, 0.3][r])), { h: 0.058, bevel: 0.01, seat: 0.034 })), lap);
  B(made('brass', ball(on(0, h * 0.02, 0.06), [0.0095, 0.0095, 0.0095], '#e8c25a', { sides: 5, rings: 2 })), lap);
};

/** Hood lying on the back: a fat, soft roll with a lining inside. */
export const hood = (color, lining) => ({ m, B, level, torso }) => {
  if (level === 2) return;
  const y = m.chin * 0.93, n = level ? 6 : 13, g = m.g ** 0.4;
  const roll = Array.from({ length: n + 1 }, (_, i) => {
    const a = lerp(0.62, TAU - 0.62, i / n), back = smoothstep(1.2, Math.PI, from0(a));
    return [Math.sin(a) * (0.088 + 0.02 * back) * g, y + 0.012 - 0.045 * back, (Math.cos(a) * 0.084 - 0.012 - 0.036 * back) * g];
  });
  const fat = (a, b) => (t) => a + b * Math.sin(t * Math.PI);
  B(made(CLOTH, strand(roll, fat(0.022, 0.046), fat(0.016, 0.02), (p) => new Vector3(p.x, 0.02, p.z), (t, k) => (k > 0.6 ? lining : wash(color, 0.3 - 0.8 * k + 0.12 * Math.sin(t * 22))), { sides: level ? 5 : 7 })), torso);
  if (level) return;
  // The bag of the hood, sagging between the shoulders, and its cords in front.
  const b = [0, y - 0.085, (-0.084 - 0.05) * g];
  B(made(CLOTH, ball(b, [0.108 * g, 0.105, 0.05], ({ t }) => wash(color, 0.55 * t - 0.4), { sides: 12, rings: 5 })), torso);
};

// ---------------------------------------------------------------- on the head

/** Glasses on the nose, real wire; slip = how far down they sit (head units). */
export const glasses = (color, { slip: down = 0, r = 0.033, round = 2.2, surface = 'horn' } = {}) => ({ m, B, level, face }) => {
  if (level === 2) return;
  const { hu, eyeY } = m, n = level ? 10 : 14, y0 = eyeY - down * hu, z = (x, y) => Math.max(face.z(x, y), face.z(0.05 * hu, y0)) + 0.013 * hu, w = 0.0034 * hu;
  if (level) { // a line that lies on the face: level 1 casts the shadows, and a wire would scratch the cheeks of level 0
    for (const x of [1, -1]) {
      const rows = [-1, 1].map((q) => oval(r * hu + q * w, r * hu * 0.9 + q * w, n, round).map(([a, b]) => vert([x * 0.0545 * hu + a, y0 + b, face.z(x * 0.0545 * hu + a, y0 + b) + 0.0052 * hu], color))), ring = skin(rows, { caps: [false, false], outward: false });
      for (const f of ring.faces) if (f.areaNormal(new Vector3()).z < 0) f.v.reverse();
      B(made(surface, ring), 'head');
    }
    return;
  }
  for (const x of [1, -1]) {
    const cx = x * 0.0545 * hu, pts = oval(r * hu, r * hu * 0.9, n, round).map(([a, b]) => new Vector3(cx + a, y0 + b, z(cx + a, y0 + b)));
    const rim = skin([...pts, pts[0]].reduce((rows, p, i) => { if (i === n) { rows.push(rows[0]); return rows; } const o = new Vector3(p.x - cx, p.y - y0, 0).normalize(); rows.push(Array.from({ length: 4 }, (_, k) => { const b = (k / 4) * TAU; return vert(p.clone().addScaledVector(o, Math.cos(b) * w).add(new Vector3(0, 0, Math.sin(b) * w)), color); })); return rows; }, []), { caps: [false, false], outward: false });
    B(made(surface, rim), 'head');
    const q = face.rows[4][1];
    B(made(surface, strand([[x * (0.0545 * hu + r * hu * 0.98), y0 + 0.006, z(x * 0.085 * hu, y0)], [x * (q + 0.006), lerp(y0, eyeY, 0.6) + 0.006, 0.035], [x * (q + 0.008), eyeY + 0.004, -0.03]], 0.0032, 0.0032, [x, 0, 0.2], color, { sides: 4 })), 'head');
  }
  B(made(surface, strand([[-0.025 * hu, y0 + 0.004, z(0.02, y0)], [0, y0 + 0.009, z(0, y0) + 0.003], [0.025 * hu, y0 + 0.004, z(0.02, y0)]], 0.0034, 0.0034, [0, 0, 1], color, { sides: 4 })), 'head');
};

/** Height on the skull (t) a share f of the way down from the crown to `low`, measured along its curve, so that a shell is round on top. */
const arc = (low, f) => { const a = Math.acos(0.97), b = Math.acos(clamp(low * 2 - 1, -1, 1)); return (1 + Math.cos(lerp(a, b, f))) / 2; };

/** Cap or helmet: a shell down to `edge` with a rolled rim, a brim that has two sides, a button; `shell` = a hard one. */
export const cap = (color, { edge = 0.68, back = 0.5, lift = 0.036, brim = 0.075, trim = null, stripe = null, top = 0, shell = false, badge = null, chinStrap = null, seams = 6 } = {}) => ({ m, B, level, face }) => {
  if (level === 2) lift += 0.016;
  const what = shell ? 'paint' : CLOTH, n = [18, 12, 7][level], steps = [[0, 0.26, 0.5, 0.74, 0.93], [0, 0.45, 0.93], [0.16, 0.6, 1]][level], low = (a) => lerp(edge, back, smoothstep(0.6, 2, Math.min(Math.abs(a), TAU - Math.abs(a))));
  const down = (a, f) => arc(low(a), f);
  const at = (a, t, l) => { const p = face.at(a, t, l * m.hu); p.y += top * m.hu * smoothstep(0.7, 1, t); return p; };
  const seam = (k) => (!shell && !level && k % (n / seams) === 0 ? 1 : 0);
  const dome = skin(steps.map((f) => Array.from({ length: n }, (_, k) => { const a = ((k + (seams && !level ? 0 : 0.5)) / n) * TAU; return vert(at(a, down(a, f), lift - 0.004 * seam(k) + (shell ? 0 : 0.003 * Math.sin(a * 3) * f)), wash(color, 0.35 * (1 - f) - 0.25 * f ** 3 - 0.45 * seam(k))); })), { caps: [true, false], dome: 0.003 });
  B(made(what, dome), 'head');
  if (level === 2) return;
  if (stripe && !level) B(made(what, band([-0.93, -0.74, -0.5, -0.26, 0, 0.26, 0.5, 0.74, 0.93].map((q) => [q, 0, 0.018]), (q, v, l) => { const p = at(q < 0 ? 0 : Math.PI, down(q < 0 ? 0 : Math.PI, Math.abs(q)), lift + l / m.hu + (q ? 0 : 0.004)); return [v, p.y, p.z]; }, stripe, { lift: 0.006, edge: 0.001, scale: 1 })), 'head');
  // Rolled rim.
  const c = trim ?? color, rim = level ? [[0.9, 0.002], [1, 0.004]] : [[0.9, 0.001], [0.92, 0.008], [1.0, 0.006], [0.985, -0.012]];
  B(made(what, skin(rim.map(([f, l], i) => Array.from({ length: n }, (_, k) => { const a = ((k + (seams && !level ? 0 : 0.5)) / n) * TAU; return vert(at(a, down(a, f), lift + l), wash(c, level ? 0 : [-0.5, 0.25, -0.1, -1][i])); })), { caps: [false, false] })), 'head');
  if (!shell && !level) B(made(what, ball(at(0, 1, lift - 0.006).toArray(), [0.013, 0.008, 0.013], wash(c, 0.2), { sides: 8, rings: 4 })), 'head');
  if (badge && !level) { const p = lerp(0.985, low(0), 0.62); B(made('paint', pad((u, v, l) => { const q = at(u / 0.13, p + v / m.hh, lift); q.z += l; return q.toArray(); }, slip(0.05, 0.034, 12, 4), (r) => wash(badge, r ? 0.1 : -0.6), { h: 0.008, bevel: 0.004 })), 'head'); }
  if (chinStrap && !level) for (const x of [1, -1]) B(made(CLOTH, strand(flow([[1.75, 0.5], [1.45, 0.28], [1.2, 0.06], [0.75, -0.015], [0, -0.03]], 6).map(([a, t]) => { const p = at(x * a, Math.max(t, 0), 0.008); p.y += Math.min(0, t) * m.hh; return p; }), 0.0085, 0.003, (p) => new Vector3(p.x, -0.02, p.z), chinStrap, { sides: 3 })), 'head');
  if (!brim) return;
  const cols = level ? 5 : 8, row = (out, dy) => Array.from({ length: cols + 1 }, (_, k) => {
    const a = lerp(-1.05, 1.05, k / cols), p = at(a, low(a) + 0.012, lift), f = Math.max(0, Math.cos(a * 1.496)) ** 0.75, droop = -0.02 * Math.sin(a) ** 2 * (out / 0.1);
    return vert([p.x * (1 + out * 0.55 * f), p.y + (dy + droop) * m.hu, p.z + out * m.hu * f * (brim / 0.1)], wash(c, out > 0.08 ? 0.2 : dy < -0.012 && out < 0.05 ? -0.8 : -0.05));
  });
  const prof = level ? [[0, 0], [0.1, -0.012]] : [[-0.01, 0.004], [0.05, 0.002], [0.095, -0.008], [0.098, -0.016], [0.05, -0.009], [0, -0.012]];
  const b = skin(prof.map(([o, d]) => row(o, d)), { closed: false }), q = new Vector3();
  let sum = 0;
  for (const f of b.faces.slice(0, cols * 2)) sum += f.areaNormal(q).y;
  if (sum < 0) b.flip(true);
  B(made(shell ? 'paint' : CLOTH, b), 'head');
};

/** Straw hat: a crown, a wide wavy brim with turns of plait and a braided edge, a cloth ribbon. */
export const strawHat = (color, { r = 0.24, ribbon = '#9a4a3a', tilt = 0.06 } = {}) => ({ m, B, level }) => {
  const y = m.chin + m.hh * 0.8, s = [22, 12, 7][level], hu = m.hu, bend = (mesh) => { for (const v of mesh.verts()) { const d = Math.hypot(v.p.x, v.p.z + 0.01) / hu; v.p.y += (v.p.z + 0.01) * -tilt + (d > 0.165 && level < 2 ? 0.05 * (d - 0.165) * Math.cos(Math.atan2(v.p.x, v.p.z) * 3 + 0.6) : 0); } return mesh; };
  const st = level ? [[r, -0.018], [0.152, 0.008], [0.148, 0.04], [0.124, 0.092], [0.07, 0.112]] : [[r, -0.02], [lerp(0.16, r, 0.74), -0.007], [lerp(0.16, r, 0.48), -0.003], [lerp(0.16, r, 0.22), 0.003], [0.156, 0.01], [0.153, 0.045], [0.144, 0.08], [0.122, 0.103], [0.07, 0.117]];
  B(made(PLAIT, bend(tube(st.map(([q, h]) => [0, y + h * hu, -0.01, q * hu, q * 1.03 * hu]), ({ i, t }) => wash(color, (level ? 0 : i % 2 ? 0.25 : -0.12) - 0.35 * Math.exp(-(((t - 0.45) / 0.09) ** 2)) + 0.15 * t), { sides: s, caps: [false, true], dome: 0.004 }))), 'head');
  if (level === 2) return;
  B(made(CLOTH, bend(tube((level ? [[0.155, 0.01], [0.153, 0.042]] : [[0.158, 0.009], [0.161, 0.013], [0.159, 0.041], [0.153, 0.045]]).map(([q, h]) => [0, y + h * hu, -0.01, q * hu, q * 1.03 * hu]), ({ i }) => wash(ribbon, level ? 0 : [-0.6, 0, 0.2, -0.4][i]), { sides: s, caps: [false, false] }))), 'head');
  if (level) return;
  const n = 32, edge = Array.from({ length: n }, (_, i) => { const a = (i / n) * TAU, q = (r + 0.002 * (i % 2)) * hu; return Array.from({ length: 3 }, (_, k) => { const b = (k / 3) * TAU, w = (i % 2 ? 0.0085 : 0.0055) * hu; return vert([Math.sin(a) * (q + Math.cos(b) * w), y - 0.02 * hu + Math.sin(b) * w, -0.01 + Math.cos(a) * 1.03 * (q + Math.cos(b) * w)], wash(color, i % 2 ? 0.35 : -0.35)); }); });
  B(made(PLAIT, bend(skin([...edge, edge[0]], { caps: [false, false], outward: false }))), 'head');
};

/** Lines of age: folds beside the mouth, crow's feet, bags under the eyes. */
export const age = (k = 1) => ({ m, B, level, face, s }) => {
  if (level) return;
  const { hu, eyeY, chin, hh, eh } = m, c = mix(shade(s.skin, 0.45 * k), '#c2604a', 0.18), line = (pts, w) => {
    const P = flow(pts, 5).map(([x, y]) => [x * hu, y]), rows = [-1, 1].map((q) => P.map(([x, y], i) => { const v = vert([x, y + q * w * hu * Math.sin(((i + 0.25) / 4.5) * Math.PI), 0], c); v.p.z = face.z(x, v.p.y) + 0.0016 * hu; v.n = face.normal(v.p); return v; }));
    const mesh = skin(rows, { closed: false });
    for (const f of mesh.faces) if (f.areaNormal(new Vector3()).z < 0) f.v.reverse();
    B(made('skin', mesh), 'head');
  };
  const my = chin + hh * 0.165;
  for (const x of [1, -1]) {
    line([[x * 0.027, my + 0.036 * hu], [x * 0.038, my + 0.017 * hu], [x * 0.038, my - 0.004 * hu]], 0.0022);
    line([[x * 0.034, eyeY - eh * 1.3], [x * 0.054, eyeY - eh * 1.52], [x * 0.074, eyeY - eh * 1.24]], 0.0019);
    line([[x * 0.0865, eyeY - eh * 0.1], [x * 0.092, eyeY - eh * 0.05], [x * 0.097, eyeY + eh * 0.08]], 0.0015);
  }
};

/** Cloth tied over the hair, with soft folds and a knot in the neck. */
export const kerchief = (color, edge = null) => ({ m, B, level, face }) => {
  const n = [15, 10, 6][level], low = (a) => lerp(0.76, 0.36, smoothstep(0.5, 1.9, from0(a)));
  const steps = [[0, 0.28, 0.58, 0.86, 0.88, 1, 0.985], [0, 0.45, 0.86, 0.88, 1], [0.16, 0.6, 1]][level];
  B(made(CLOTH, skin(steps.map((f, i) => Array.from({ length: n }, (_, k) => {
    const a = (k / n) * TAU, back = smoothstep(1.6, 3, from0(a)), folds = level ? 0 : 0.006 * back * Math.sin(k * Math.PI * 0.66) * smoothstep(0.1, 0.8, f), hem = level < 2 && f > 0.87 && edge;
    return vert(face.at(a, arc(low(a), f), (0.034 - (level === 1 ? 0.007 : 0) + 0.012 * back * smoothstep(0.2, 0.7, f) + folds + (hem ? 0.003 : 0) - (!level && i === steps.length - 1 ? 0.018 : 0)) * m.hu), !level && i === steps.length - 1 ? shade(edge ?? color, 0.8) : wash(hem ? edge : color, 0.3 - 0.5 * f + folds * 70));
  })), { caps: [true, false], dome: 0.004 })), 'head');
  if (level) return;
  const k = face.at(Math.PI, 0.35, 0.056 * m.hu);
  B(made(CLOTH, ball(k.toArray(), [0.02, 0.016, 0.014], wash(color, 0.1), { sides: 7, rings: 3 })), 'head');
  for (const x of [1, -1]) B(made(CLOTH, strand(flow([k, face.at(Math.PI + x * 0.24, 0.24, 0.06 * m.hu), face.at(Math.PI + x * 0.36, 0.05, 0.07 * m.hu)], 5), (t) => 0.012 + 0.018 * t, 0.0045, [0, 0.1, -1], (t, q) => wash(color, 0.3 * Math.sin(t * 6) - 0.4 * q), { sides: 4 })), 'head');
};
