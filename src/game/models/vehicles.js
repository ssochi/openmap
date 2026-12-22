// What the hero rides: 'bike', an old black roadster with a wicker basket, and 'moto', a cream sidecar motorcycle that
// has been mended more often than washed. Both live folded in a paper talisman ('ride-slip').
//
// Origin on the ground below the middle of the two wheels in line, front +Z, left +X (the sidecar is on the right).
// State read from the actor `a`:
//   roll   angle of the wheels (rad, grows with the distance: metres / VEHICLES[kind].wheel);  pedal  the crank, if it is not to follow them
//   steer  -1 .. 1, + = to its left;   lean  rad, + = to its left;   pitch  rad, + = nose up;   susp  m, + = pressed down
//   fold   0 = a slip of paper .. 1 = unfolded (undefined = 1)
// Neither takes the slope of the ground by itself (lean: 0 in the definition): that is `pitch` and `lean`.
import { Vector3 } from 'three';
import { merge } from '../../modeler/index.js';
import { onBone, makeRig, hull } from '../../assets/animals-kit.js';
import { writeTransform } from '../../world/wildlifePoses.js';
import { BODY, defineActor } from '../actors.js';
import { TAU, ball, brick, clamp, flow, hoop, lerp, made, mix, pad, roundBox, shade, skin, smoothstep, strand, tube, vert, wash } from './people/kit.js';
import { leanOut } from './yao/ride.js';

const { sin, cos, abs, max, min, PI } = Math;

/**
 * Where people and things sit, in metres in the frame of the vehicle.
 *   head, turn, barTurn   where the front turns, how far (rad) its wheel and its bars go
 *   seat    the hips of the rider;  bars  the left grip (the right one is its mirror image), turning with them
 *   pedals  middle of the crank (or of the foot boards), crank: its length, feet: x of a foot
 *   guest   the ground of whoever rides along;  guestSize  how tall it should be;  exhaust  where the puffs come out
 *   half    how far the vehicle reaches to its left and to its right
 */
export const VEHICLES = {
  bike: { seat: [0, 0.735, -0.25], bars: [0.2, 0.905, 0.13], head: 0.4, turn: 0.6, barTurn: 0.24, pedals: [0, 0.275, -0.05], crank: 0.1, feet: 0.1, guest: [0, 0.665, 0.625], guestSize: 0.5, length: 1.6, wheel: 0.285, half: [0.25, 0.25] },
  moto: { seat: [0, 0.8, -0.22], bars: [0.2, 0.985, 0.165], head: 0.52, turn: 0.46, barTurn: 0.22, pedals: [0, 0.235, 0.07], crank: 0, feet: 0.1, guest: [-0.76, 0.4, -0.13], guestSize: 0.7, length: 1.95, wheel: 0.31, half: [0.3, 1.2], exhaust: [0.17, 0.27, -0.86] },
};

// ------------------------------------------------------------------ shapes

const LOD = [1, 0.52, 0.27];
const seg = (level, n, least = 3) => max(least, Math.round(n * LOD[level]));
const pair = [1, -1];

/** Turned about a line along x: profile [[x, radius], ...]. closed: the profile is a loop (tyres). */
function lathe([x, y, z], profile, paint, { sides = 24, closed = false, caps = !closed } = {}) {
  const rows = closed ? [...profile, profile[0]] : profile, keep = [];
  const rings = rows.map(([dx, r], i) => (closed && i === rows.length - 1 ? keep[0] : (keep[i] = Array.from({ length: sides }, (_, k) => {
    const a = (k / sides) * TAU;
    return vert([x + dx, y + cos(a) * r, z + sin(a) * r], typeof paint === 'function' ? paint(i, a, r) : paint);
  }))));
  return skin(rings, { caps: [caps && profile[0][1] > 1e-3, caps && profile[profile.length - 1][1] > 1e-3] });
}

/** A pipe through points, smoothed; r a radius or r(t); ends rounded off a little. */
function pipe(points, r, paint, { n = 0, sides = 8, caps = true, up = [0, 1, 0.01] } = {}) {
  const P = n ? flow(points, n) : points.map((p) => [...p]), R = typeof r === 'function' ? r : () => r;
  return strand(P, R, R, up, paint, { sides, caps: [caps, caps] });
}

/** Sheet metal bent round a wheel: section [[x, dr], ...] (a loop) swept from angle a0 to a1; 0 = on top, + = to the front. */
function guard([x, y, z], R, section, a0, a1, paint, { n = 12, end = 0.5 } = {}) {
  const rings = Array.from({ length: n + 1 }, (_, i) => {
    const t = i / n, a = lerp(a0, a1, t), q = lerp(end, 1, smoothstep(0, 0.1, t) * smoothstep(1, 0.9, t)); // the ends are rounded in plan
    return section.map(([dx, dr], k) => vert([x + dx * q, y + (R + dr) * cos(a), z + (R + dr) * sin(a)], paint(t, k, dx)));
  });
  return skin(rings, { caps: [true, true] });
}

/** A painted line: a flat ribbon along points, `out` the way its face looks (a vector or (p) => vector). */
function tape(points, width, out, col, bend = 1) {
  const P = points.map((p) => new Vector3(...(p.isVector3 ? p.toArray() : p))), d = new Vector3(), n = P.length;
  return skin(P.map((p, i) => {
    const o = typeof out === 'function' ? out(p) : new Vector3(...out), side = d.subVectors(P[min(i + 1, n - 1)], P[max(i - 1, 0)]).cross(o).normalize().clone();
    return [-1, 1].map((k) => { const v = vert(p.clone().addScaledVector(side, k * width * bend), col); v.n = o.clone().normalize(); return v; });
  }), { closed: false });
}

/** A coil about the line from a to b. */
function spring(a, b, r, wire, turns, col, level) {
  const A = new Vector3(...a), D = new Vector3(...b).sub(A), U = new Vector3(1, 0, 0), W = new Vector3().crossVectors(D, U).normalize(), n = Math.round(turns * 5);
  U.crossVectors(W, D).normalize();
  if (level) return pipe([a, b], r * 0.8, shade(col, 0.3), { sides: 5 });
  return strand(Array.from({ length: n + 1 }, (_, i) => { const t = i / n, q = t * turns * TAU; return A.clone().addScaledVector(D, t).addScaledVector(U, cos(q) * r).addScaledVector(W, sin(q) * r); }), wire, wire, (p) => [p.x - a[0], 0.02, p.z - a[2]].reduce((v, c, i) => v.setComponent(i, c), new Vector3()), (t, k) => wash(col, 0.3 - 0.8 * k), { sides: 3, caps: [false, false] });
}

/** Tyre, rim, spokes and hub. */
function wheel(put, level, at, R, { r, bone, rim = '#c9ced2', tyre = '#34302f', spokes = 16, hub = 0.05, hubR = 0.022, wide = 1, rubber = null, ring = null, thick = 0.0024 }) {
  const n = level === 2 ? (wide < 1 ? 8 : 6) : [23, 12][level], [x, y, z] = at, K = R - r;
  // Tyre with a flat tread, a shoulder and a wall in its own colour.
  const wall = rubber ?? wash(tyre, 0.35), sec = level === 2 ? [[-0.95, -0.4], [0, 1], [0.95, -0.4]] : level ? [[-0.9, -0.6], [-0.66, 0.84], [0.66, 0.84], [0.9, -0.6]] : wide < 1 ? [[-0.7, -0.75], [-1, 0], [-0.55, 0.84], [0.55, 0.84], [1, 0], [0.7, -0.75]] : [[-0.7, -0.75], [-1, 0.02], [-0.52, 0.88], [0.52, 0.88], [1, 0.02], [0.7, -0.75]];
  put('rubber', lathe(at, sec.map(([a, b]) => [a * r, K + b * r]), (i) => { const b = sec[i][1]; return b > 0.5 ? tyre : b > 0 ? wash(tyre, 0.15) : wall; }, { sides: n, caps: false }), bone);
  const q = K - r * 0.72, w = r * 0.72;
  if (level === 2) { put('iron', lathe(at, [[-w, q], [w, q]], shade(rim, 0.25), { sides: n }), bone); return; }
  const f = level ? [[-w, q], [w, q]] : [[-w * 1.02, q + 0.004], [0, q - 0.016], [w * 1.02, q + 0.004]];
  const band = lathe(at, f, (i) => wash(rim, level ? 0 : i === 1 ? -0.2 : 0.3), { sides: n, caps: false });
  put('brass', band, bone);
  put('brass', lathe(at, (level ? [[-hub, hubR], [hub, hubR]] : [[-hub, hubR * 1.35], [0, hubR * 0.75], [hub, hubR * 1.35]]), rim, { sides: seg(level, 6, 4) }), bone);
  if (ring && !level) put('velvet', lathe(at, [[-0.015, hubR * 0.9], [0, hubR * 1.85], [0.015, hubR * 0.9]], (i) => wash(ring, i === 1 ? 0.15 : -0.3), { sides: 10, caps: false }), bone);
  const m = level ? Math.round(spokes * 0.4) : spokes, t = level ? thick * 2 : thick;
  for (let i = 0; i < m; i++) { // laced: each leaves the hub at a slant
    const a = (i / m) * TAU, s = i % 2 ? 1 : -1, b = a + (i % 4 < 2 ? 0.55 : -0.55);
    put('iron', strand([[x + s * hub * 0.8, y + cos(b) * hubR * 1.25, z + sin(b) * hubR * 1.25], [x, y + cos(a) * (q - 0.004), z + sin(a) * (q - 0.004)]], t, t, [1, 0, 0], '#d8dcdd', { sides: 3, caps: [false, false] }), bone);
  }
}

/** Collects the parts of one level: put(surface, mesh, bone). */
function kit(rig, home) {
  const parts = [];
  const put = (surface, mesh, bone = home) => { parts.push(onBone(rig, made(surface, mesh), bone)); return mesh; };
  return { put, done: () => ({ rig, mesh: merge(...parts) }) };
}

const CH = { roll: 0, steer: 1, pedal: 2, susp: 3, all: 4, front: 5, car: 6, shake: 7 };
const FAR = 40; // a turn about an axis so far behind is a shift up and down
const lift = (parent, channel = CH.susp, gain = 1) => ({ parent, pivot: [0, 0, -FAR], axis: 'x', channel, gain: gain / FAR });

// ------------------------------------------------------------------ the bicycle

const BLACK = '#26292e', GOLD = '#d9a441', CHROME = '#ccd2d6', TAN = '#a8622f', WICKER = '#d6a35c';
const BIKE = { rear: [0, 0.285, -0.5], front: [0, 0.285, 0.48], fold: 0.08 };

const bikeRig = makeRig({
  all: { axis: 'scale', pivot: [0, 0, 0], channel: CH.all },
  front: { parent: 'all', pivot: [0, 0, BIKE.fold], axis: 'y', channel: CH.front },
  fork: { parent: 'front', pivot: [0, 0, VEHICLES.bike.head], axis: 'y', channel: CH.steer },
  bars: { parent: 'front', pivot: [0, 0, VEHICLES.bike.head], axis: 'y', channel: CH.steer, gain: VEHICLES.bike.barTurn / VEHICLES.bike.turn }, // less than the wheel, or no arm could follow them
  wheelF: { parent: 'fork', pivot: BIKE.front, axis: 'x', channel: CH.roll },
  wheelB: { parent: 'all', pivot: BIKE.rear, axis: 'x', channel: CH.roll },
  crank: { parent: 'all', pivot: VEHICLES.bike.pedals, axis: 'x', channel: CH.pedal },
  pedalL: { parent: 'crank', pivot: [0, VEHICLES.bike.pedals[1] - VEHICLES.bike.crank, VEHICLES.bike.pedals[2]], axis: 'x', channel: CH.pedal, gain: -1 },
  pedalR: { parent: 'crank', pivot: [0, VEHICLES.bike.pedals[1] + VEHICLES.bike.crank, VEHICLES.bike.pedals[2]], axis: 'x', channel: CH.pedal, gain: -1 },
  saddle: lift('all'),
});
/** Tubes that run from the rear half to the front half bend where the frame folds. */
const bikeBone = (p) => (p.z > BIKE.fold - 0.02 ? ['front', smoothstep(BIKE.fold - 0.02, BIKE.fold + 0.03, p.z)] : ['all', 1]);

function saddleShape(put, level, y, z, bone) {
  const S = seg(level, 11, 5), rows = [[-0.142, 0.075, 0.016, 0.022], [-0.09, 0.105, 0.03, 0.036], [-0.03, 0.082, 0.026, 0.036], [0.04, 0.045, 0.02, 0.034], [0.1, 0.028, 0.017, 0.028], [0.14, 0.018, 0.008, 0.014]];
  put('leather', hull((level === 2 ? rows.filter((_, i) => i % 3 === 1) : level ? rows.filter((_, i) => i % 2 === 0 || i === 5) : rows).map(([dz, w, up, down]) => [z + dz, y + 0.02 * smoothstep(-0.02, -0.14, dz) + 0.012 * smoothstep(0.05, 0.14, dz), 0, w, up, down]), ({ s, side }) => wash(TAN, 0.45 * max(0, s) - 0.6 * max(0, -s) - 0.15 * abs(side)), { sides: S, square: 0.8 }), bone);
}

/** A plaited tub: staves behind, withies that go in and out between them, a rolled rim. */
function basket(put, level, [x, y, z], [w, h, d], bone) {
  const cols = [24, 10, 6][level], rows = level ? 1 : 10, p = 3.4, e = 2 / p;
  const ring = (t, off, paint) => Array.from({ length: cols }, (_, k) => {
    const a = ((k + 0.5) / cols) * TAU, s = sin(a), c = cos(a), g = lerp(0.8, 1, t ** 0.7), o = typeof off === 'function' ? off(k) : off;
    return vert([x + Math.sign(s) * abs(s) ** e * (w / 2 * g + o), y + h * t + 0.012 * t * abs(c) ** 3, z + Math.sign(c) * abs(c) ** e * (d / 2 * g + o)], paint(k));
  });
  const outer = Array.from({ length: rows + 1 }, (_, i) => ring(i / rows, level ? 0 : (k) => (i % 2 ? ((k + (i >> 1)) % 2 ? 0.0085 : 0.0005) : -0.0045), (k) => wash(WICKER, level ? -0.05 : (i % 2 ? ((k + (i >> 1)) % 2 ? 0.3 : -0.05) : -0.5) - 0.2 * (1 - i / rows))));
  const inner = [ring(1, -0.012, () => shade(WICKER, 0.35)), ring(0.06, -0.014, () => shade(WICKER, 0.75))];
  put('straw', skin([...outer, ...(level === 2 ? [inner[1]] : inner)], { caps: [true, true] }), bone);
  if (level === 2) return;
  const n = level ? 11 : 26, rim = Array.from({ length: n }, (_, k) => { const a = (k / n) * TAU, s = sin(a), c = cos(a); return [x + Math.sign(s) * abs(s) ** e * (w / 2 + 0.002), y + h + 0.004 + 0.012 * abs(c) ** 3 + 0, z + Math.sign(c) * abs(c) ** e * (d / 2 + 0.002)]; });
  rim.push(rim[0], rim[1]);
  for (const s of level ? [0] : [0, PI]) { // two cords wound round each other
    const path = level ? rim : rim.map(([a, b, c], i) => { const q = i * 1.3 + s, m = new Vector3(a - x, 0, c - z).normalize(); return [a + m.x * cos(q) * 0.008, b + sin(q) * 0.008, c + m.z * cos(q) * 0.008]; });
    put('straw', strand(path, level ? 0.013 : 0.0105, level ? 0.013 : 0.0105, [0, 1, 0], (t, k) => wash(WICKER, 0.4 - 0.7 * k), { sides: level ? 3 : 4, caps: [false, false] }), bone);
  }
}

function bike(level) {
  const { put, done } = kit(bikeRig, 'all'), V = VEHICLES.bike, L = (n, least) => seg(level, n, least), [, py, pz] = V.pedals;
  for (const [at, bone] of [[BIKE.rear, 'wheelB'], [BIKE.front, 'wheelF']]) wheel(put, level, at, V.wheel, { r: 0.026, wide: 0, bone, rubber: '#5a4a40', hub: 0.042, ring: bone === 'wheelF' ? '#e2553c' : '#f2b63c' });
  // Frame: two top tubes, as carts of iron have them.
  const S = [0, 0.612, -0.215], H1 = [0, 0.7, 0.315], H2 = [0, 0.5, 0.372], BB = [0, py, pz], tubes = 0.0165;
  const on = (a, b, t) => a.map((v, i) => lerp(v, b[i], t)), paint = (t, k) => wash(BLACK, 0.35 - 0.7 * k), sides = L(8, 3);
  const line = (a, b, r = tubes) => put('paint', pipe([a, on(a, b, 0.5), on(a, b, 0.6), b].filter((_, i) => level < 2 || i % 3 === 0), r, paint, { sides, caps: false }), bikeBone);
  line(on(S, BB, 0.1), on(H1, H2, 0.12)); line(on(S, BB, 0.36), on(H1, H2, 0.46), 0.014); line(BB, on(H1, H2, 0.9), 0.0185);
  put('paint', pipe([BB, S], 0.018, paint, { sides }));
  put('paint', pipe([H2, H1], 0.024, paint, { sides }), 'front');
  if (level < 2) for (const [p, q] of level ? [] : [[H1, H2], [H2, H1]]) { const d = on(p, q, 0.06); put('brass', pipe([p, d], 0.0275, GOLD, { sides }), 'front'); }
  for (const s of pair) {
    put('paint', pipe([[s * 0.03, py, pz - 0.03], [s * 0.052, 0.28, -0.24], [s * 0.05, 0.285, -0.5]], 0.0105, paint, { sides: L(6), n: level ? 2 : 3, caps: false }));
    put('paint', pipe([[s * 0.015, 0.585, -0.225], [s * 0.052, 0.5, -0.31], [s * 0.05, 0.285, -0.5]], 0.0095, paint, { sides: L(6), n: level ? 2 : 5, caps: false }));
    put('paint', pipe([[s * 0.018, 0.512, 0.372], [s * 0.044, 0.492, 0.378], [s * 0.048, 0.42, 0.4], [s * 0.046, 0.33, 0.44], [s * 0.044, 0.285, 0.48]], (t) => lerp(0.0165, 0.0095, t), paint, { sides: L(6), n: level === 2 ? 3 : level ? 4 : 6, caps: false }), 'fork');
    if (!level) for (const [z, bone] of [[-0.5, 'all'], [0.48, 'fork']]) put('brass', lathe([s * 0.056, 0.285, z], [[-0.006 * s, 0.014], [0.009 * s, 0.013]], CHROME, { sides: 6 }), bone);
  }
  // Mudguards; the tail of the rear one is white so that it is seen at night.
  const sec = level ? [[-0.036, -0.006], [0, 0.014], [0.036, -0.006]] : [[-0.037, -0.012], [-0.03, 0.007], [0, 0.016], [0.03, 0.007], [0.037, -0.012], [0, 0.006]];
  const flat = (t, k, dx) => wash(BLACK, 0.4 - 12 * abs(dx)), tail = (t, k, dx) => (t < 0.2 ? wash('#f1ece0', -6 * abs(dx)) : flat(t, k, dx));
  put('paint', guard(BIKE.rear, 0.302, sec, -2.05, 0.62, tail, { n: L(17, 4) }));
  put('paint', guard(BIKE.front, 0.302, sec, -1.75, 0.5, flat, { n: L(14, 4) }), 'fork');
  if (!level) { put('leather', pad((u, v, l) => [u, 0.33 + v, 0.18 - l + v * 0.12], [[-0.03, 0.04], [0.03, 0.04], [0.04, -0.045], [0, -0.055], [-0.04, -0.045]], shade(TAN, 0.35), { h: 0.006 }), 'fork'); put('glass', pad((u, v, l) => [u, 0.505 + v, -0.745 - l], Array.from({ length: 9 }, (_, i) => [sin(i * TAU / 9) * 0.02, cos(i * TAU / 9) * 0.02]), '#e23c2c', { h: 0.012 })); }
  // Chain case on the right, with a gold line, and the crank.
  const X = -0.056, r1 = 0.088, r2 = 0.05, D = pz + 0.5, tilt = Math.asin((r1 - r2) / D), N = L(14, 5);
  const outline = (g) => [...Array.from({ length: N + 1 }, (_, i) => { const a = lerp(-tilt, PI + tilt, i / N) - 0; return [pz + sin(a + 0) * (r1 - g) * 1, py + cos(a) * (r1 - g)]; }), ...Array.from({ length: Math.ceil(N / 2) + 1 }, (_, i) => { const a = PI + tilt + (i / Math.ceil(N / 2)) * (PI - 2 * tilt); return [-0.5 + sin(a) * (r2 - g), 0.285 + cos(a) * (r2 - g)]; })];
  const wall = (g, x, c) => outline(g).map(([z, y]) => vert([x, y, z], c));
  put('paint', skin([wall(0.002, X + 0.01, BLACK), wall(0.0, X - 0.01, wash(BLACK, 0.25)), wall(0.013, X - 0.018, wash(BLACK, 0.35)), ...(level ? [] : [wall(0.036, X - 0.015, wash(BLACK, 0.1))])], { caps: [true, true] }));
  if (!level) { const o = outline(0.0215).map(([z, y]) => [X - 0.0184, y, z]); put('print', tape([...o, o[0]], 0.0026, [-1, 0, 0], GOLD)); }
  put('brass', lathe([0, py, pz], [[-0.082, 0.012], [-0.082, 0.02], [0.062, 0.02], [0.062, 0.012]], CHROME, { sides: L(9, 4) }), 'crank');
  for (const s of pair) {
    const y = py - s * V.crank, x = s * 0.072, bone = s > 0 ? 'pedalL' : 'pedalR';
    put('brass', pipe([[x, py + s * 0.012, pz], [x, y - s * 0.012, pz]], 0.0095, CHROME, { sides: L(6) }), 'crank');
    if (level === 2) { put('rubber', brick([s * 0.112, y, pz], [0.075, 0.018, 0.07], '#3a3534'), bone); continue; }
    put('iron', pipe([[x, y, pz], [s * 0.158, y, pz]], 0.006, CHROME, { sides: 4 }), bone);
    if (level) put('rubber', brick([s * 0.118, y, pz], [0.075, 0.02, 0.07], '#3a3534'), bone);
    else for (const z of [-0.024, 0.024]) put('rubber', roundBox([s * 0.118, y, pz + z], [0.074, 0.022, 0.024], (f) => wash('#4a4240', 0.3 * f.c), { sides: level ? 4 : 6, rings: 3, p: 4 }), bone);
  }
  // Saddle on two coils.
  saddleShape(put, level, 0.655, -0.265, 'saddle');
  if (level < 2) {
    for (const s of pair) put('brass', spring([s * 0.05, 0.585, -0.36], [s * 0.055, 0.65, -0.365], 0.017, 0.0046, 2.4, CHROME, level), 'saddle');
    put('iron', pipe([[0, 0.6, -0.217], [0, 0.625, -0.225]], 0.0125, CHROME, { sides: 6 }));
    put('iron', pipe([[0.05, 0.583, -0.362], [0.012, 0.59, -0.24], [0, 0.635, -0.14], [-0.012, 0.59, -0.24], [-0.05, 0.583, -0.362]], 0.005, CHROME, { sides: 4, n: level ? 5 : 11 }), 'saddle');
  }
  // Rack.
  const RY = 0.622;
  if (level === 2) put('iron', brick([0, RY, -0.54], [0.12, 0.012, 0.3], BLACK));
  else {
    put('iron', pipe([[0.035, RY - 0.03, -0.31], [0.055, RY, -0.38], [0.062, RY, -0.62], [0.045, RY, -0.695], [-0.045, RY, -0.695], [-0.062, RY, -0.62], [-0.055, RY, -0.38], [-0.035, RY - 0.03, -0.31]], 0.0068, wash(BLACK, 0.2), { sides: L(5, 3), n: level ? 7 : 15, caps: false }));
    for (const x of level ? [] : [-0.02, 0.02]) put('iron', pipe([[x, RY, -0.4], [x, RY, -0.695]], 0.005, wash(BLACK, 0.2), { sides: 4, caps: false }));
    for (const s of pair) put('iron', pipe([[s * 0.062, RY, -0.6], [s * 0.054, 0.285, -0.505]], 0.005, wash(BLACK, 0.2), { sides: 4 }));
    // The spring clip, with something under it: a folded umbrella.
    put('cloth', pipe([[0.03, RY + 0.03, -0.32], [0.03, RY + 0.031, -0.4], [0.026, RY + 0.032, -0.55], [0.018, RY + 0.033, -0.72], [0.015, RY + 0.033, -0.8]], (t) => [0.012, 0.021, 0.024, 0.018, 0.007][Math.round(t * 4)], (t, k) => wash('#2f7f78', 0.25 - 0.8 * k), { sides: L(8, 5) }));
    put('wood', pipe([[0.03, RY + 0.03, -0.34], [0.03, RY + 0.03, -0.27]], 0.009, '#b9793f', { sides: L(7, 4) }));
    if (!level) put('iron', pipe([[0.045, RY + 0.012, -0.43], [0.04, RY + 0.056, -0.46], [0.01, RY + 0.056, -0.47], [-0.03, RY + 0.014, -0.44]], 0.0045, CHROME, { sides: 4, n: 8 }));
  }
  // Bars that sweep back to the rider.
  const bar = (s) => [[0, 0.852, 0.306], [s * 0.07, 0.858, 0.328], [s * 0.15, 0.884, 0.318], [s * 0.197, 0.905, 0.275], [s * 0.203, 0.908, 0.2], [s * 0.203, 0.904, 0.075]];
  put('brass', pipe([[0, 0.66, 0.327], [0, 0.8, 0.29], [0, 0.852, 0.306]], 0.0125, CHROME, { sides: L(8, 4), n: level ? 3 : 6 }), 'bars');
  if (!level) put('brass', lathe([0, 0.852, 0.306], [[-0.03, 0.014], [-0.026, 0.02], [0.026, 0.02], [0.03, 0.014]], CHROME, { sides: 8 }), 'bars');
  for (const s of pair) {
    put('brass', pipe(bar(s), 0.0108, CHROME, { sides: L(6, 3), n: level === 2 ? 4 : level ? 5 : 10, caps: false }), 'bars');
    put('rubber', pipe([0.18, 0.173, 0.155, 0.075, 0.065].map((z, i) => [s * 0.203, 0.9072 - 0.03 * (0.18 - z) , z, i]).filter((_, i) => level < 2 || i % 4 === 0).map((q) => q.slice(0, 3)), level ? 0.018 : (t) => [0.0155, 0.0205, 0.0178, 0.0185, 0.014][Math.round(t * 4)], (t, k) => wash('#7a3b2a', 0.25 - 0.7 * k), { sides: L(8, 4) }), 'bars');
    if (!level) { // rod brakes, as such machines have them
      put('brass', pipe([[s * 0.196, 0.878, 0.265], [s * 0.2, 0.872, 0.19], [s * 0.212, 0.872, 0.09]], 0.0052, CHROME, { sides: 4, n: 4 }), 'bars');
      put('brass', pipe([[s * 0.196, 0.878, 0.265], [s * 0.05, 0.838, 0.32], [s * 0.03, 0.8, 0.327], [s * 0.035, 0.56, 0.4]], 0.0035, CHROME, { sides: 3, n: 7 }), 'bars');
    }
  }
  // The bell, polished by many thumbs.
  if (level < 2) put('brass', tube([[0.118, 0.9, 0.327, 0.012, 0.012], [0.118, 0.902, 0.327, 0.029, 0.029], [0.118, 0.91, 0.327, 0.03, 0.03], [0.118, 0.924, 0.327, 0.023, 0.023], [0.118, 0.934, 0.327, 0.008, 0.008]].filter((_, i) => !level || i % 2), ({ t }) => wash('#eab84a', 0.3 * t), { sides: L(11, 6) }), 'bars');
  // The carrier in front is part of the frame: whoever sits in the basket keeps looking ahead in a bend.
  const [, gy, gz] = V.guest, B = gy - 0.03;
  if (level < 2) {
    for (const s of pair) {
      put('iron', pipe([[s * 0.022, 0.52, 0.37], [s * 0.1, 0.575, 0.5], [s * 0.11, B - 0.006, 0.6], [s * 0.11, B - 0.006, 0.75]], 0.0075, paint, { sides: L(5, 3), n: level ? 4 : 7 }), 'front');
      put('iron', pipe([[s * 0.02, 0.675, 0.325], [s * 0.08, B + 0.05, gz - 0.16]], 0.0065, paint, { sides: L(5, 3), caps: false }), 'front');
    }
    for (const z of [0.53, 0.72]) put('iron', pipe([[-0.13, B - 0.006, z], [0.13, B - 0.006, z]], 0.0065, paint, { sides: L(5, 3), caps: false }), 'front');
    // A round lamp under it.
    put('iron', pipe([[0, B - 0.006, 0.72], [0, 0.6, 0.765]], 0.007, paint, { sides: 4 }), 'front');
    put('paint', hull([[0.735, 0, 0, 0.012, 0.012], [0.745, 0, 0, 0.03, 0.03], [0.775, 0, 0, 0.041, 0.041], [0.8, 0, 0, 0.044, 0.044]].map((q) => [q[0], 0.575, ...q.slice(2)]), () => wash(BLACK, 0.2), { sides: L(11, 6) }), 'front');
    put('brass', hoop([0, 0.575, 0.8], 0.043, 0.0055, CHROME, { n: L(12, 6), sides: 4 }), 'front');
    put('glow', ball([0, 0.575, 0.797], [0.041, 0.041, 0.016], '#ffe9b4', { sides: L(10, 6), rings: 2 }), 'front');
  }
  basket(put, level, [0, B, gz], [0.43, 0.215, 0.335], 'front');
  return done();
}

// ------------------------------------------------------------------ folding and driving

/** Eased value on [t0, v0, t1, v1, ...]. */
function key(t, k) {
  if (t <= k[0]) return k[1];
  for (let i = 2; i < k.length; i += 2) if (t < k[i]) return lerp(k[i - 1], k[i + 1], smoothstep(k[i - 2], k[i], t));
  return k[k.length - 1];
}
/** What `fold` does to both: a flat packet that swells, opens its halves and settles with a bounce. */
function unfold(out, a) {
  const f = clamp(a.fold ?? 1);
  out[CH.all] = 1;
  if (f >= 1) return 1;
  out[CH.all] = key(f, [0, 0.03, 0.2, 0.3, 0.62, 1.04, 0.82, 0.97, 1, 1]);
  out[CH.front] = 2.75 * (1 - smoothstep(0.2, 0.66, f));
  BODY.squash = key(f, [0, 0.62, 0.3, 1.3, 0.6, 0.84, 0.8, 1.05, 1, 1]);
  BODY.lift += 0.34 * sin(PI * clamp((f - 0.05) / 0.62)) ** 0.8;
  a.flash = max(a.flash ?? 0, 0.55 * (1 - smoothstep(0.1, 0.6, f)));
  return f;
}
/** How far the front wheel turns: less than the wish, or it looks broken. */
const turned = (a, V) => clamp(a.steer ?? 0, -1, 1) * V.turn;
const ROAD = 0.022; // the drawn roads lie this far over the ground everybody walks on; a tyre shows it, a sole does not
const GEAR = 0.42; // turns of the crank for one of the wheel

defineActor({
  id: 'bike', size: 1.35, height: 1.0, radius: 0.55, lean: 0, stride: 1, far: 110, capacity: 4, model: bike,
  pose(out, a) {
    unfold(out, a);
    out[CH.roll] = (a.roll ?? 0) % TAU;
    out[CH.pedal] = (a.pedal ?? (a.roll ?? 0) * GEAR) % TAU;
    out[CH.steer] = turned(a, VEHICLES.bike);
    out[CH.susp] = a.susp ?? 0;
    BODY.roll += a.lean ?? 0; BODY.pitch += a.pitch ?? 0; BODY.lift += ROAD;
  },
});

// ------------------------------------------------------------------ the motorcycle with its sidecar

const CREAM = '#efe0bd', OLIVE = '#7d8a5a', RED = '#c8402f', STEEL = '#aab0b2', SOOT = '#33353a';
const MOTO = { rear: [0, 0.31, -0.62], front: [0, 0.31, 0.66], side: [-1.165, 0.285, -0.3], fold: 0.13, hinge: [-0.32, 0.4, 0] };

const motoRig = makeRig({
  all: { axis: 'scale', pivot: [0, 0, 0], channel: CH.all },
  body: lift('all'), // hangs on its springs, the wheels do not
  engine: lift('body', CH.shake, -1),
  front: { parent: 'body', pivot: [0, 0, MOTO.fold], axis: 'y', channel: CH.front },
  fork: { parent: 'front', pivot: [0, 0, VEHICLES.moto.head], axis: 'y', channel: CH.steer },
  bars: { parent: 'front', pivot: [0, 0, VEHICLES.moto.head], axis: 'y', channel: CH.steer, gain: VEHICLES.moto.barTurn / VEHICLES.moto.turn },
  frontW: { parent: 'all', pivot: [0, 0, MOTO.fold], axis: 'y', channel: CH.front },
  forkW: { parent: 'frontW', pivot: [0, 0, VEHICLES.moto.head], axis: 'y', channel: CH.steer },
  wheelF: { parent: 'forkW', pivot: MOTO.front, axis: 'x', channel: CH.roll },
  wheelB: { parent: 'all', pivot: MOTO.rear, axis: 'x', channel: CH.roll },
  car: { parent: 'body', pivot: MOTO.hinge, axis: 'z', channel: CH.car },
  carW: { parent: 'all', pivot: MOTO.hinge, axis: 'z', channel: CH.car },
  wheelS: { parent: 'carW', pivot: MOTO.side, axis: 'x', channel: CH.roll, gain: VEHICLES.moto.wheel / 0.285 },
});

function moto(level) {
  const { put, done } = kit(motoRig, 'body'), L = (n, least) => seg(level, n, least), full = level === 0, near = level < 2;
  const dark = (t, k) => wash(SOOT, 0.3 - 0.7 * k), frame = (p) => (p.z > MOTO.fold - 0.02 ? ['front', smoothstep(MOTO.fold - 0.02, MOTO.fold + 0.03, p.z)] : ['body', 1]);
  const carBone = (p) => (p.x < MOTO.hinge[0] + 0.03 ? ['car', smoothstep(MOTO.hinge[0] + 0.03, MOTO.hinge[0] - 0.03, p.x)] : ['body', 1]);
  for (const [at, R, bone] of [[MOTO.rear, 0.31, 'wheelB'], [MOTO.front, 0.31, 'wheelF'], [MOTO.side, 0.285, 'wheelS']]) wheel(put, level, at, R, { r: 0.062, bone, rim: '#d3d6d4', hub: 0.06, hubR: 0.034, spokes: 9, thick: 0.0036 });

  // Mudguards: deep, round, with a rolled lip and a red line.
  const sec = full ? [[-0.086, -0.05], [-0.076, 0.016], [-0.032, 0.052], [0.032, 0.052], [0.076, 0.016], [0.086, -0.05]] : near ? [[-0.082, -0.045], [-0.055, 0.032], [0.055, 0.032], [0.082, -0.045]] : [[-0.082, -0.045], [0, 0.05], [0.082, -0.045]];
  const guards = (at, R, a0, a1, bone, n) => {
    put('paint', guard(at, R, sec, a0, a1, (t, k, dx) => wash(OLIVE, 0.38 - 8 * dx * dx * 12), { n: L(n, 4), end: 0.62 }), bone);
    if (full) for (const s of pair) put('print', tape(Array.from({ length: n + 1 }, (_, i) => { const a = lerp(a0, a1, i / n), q = lerp(0.62, 1, smoothstep(0, 0.1, i / n) * smoothstep(1, 0.9, i / n)); return [at[0] + s * 0.05 * q, at[1] + (R + 0.0395) * cos(a), at[2] + (R + 0.0395) * sin(a)]; }), 0.0036, (p) => new Vector3(s * 0.25, p.y - at[1], p.z - at[2]), RED), bone);
  };
  guards(MOTO.rear, 0.33, -1.95, 0.75, 'all', 13);
  guards(MOTO.front, 0.33, -1.3, 0.95, 'forkW', 11);
  guards(MOTO.side, 0.305, -1.45, 1.2, 'carW', 11);

  // Tank with a red line; its slim end goes between the knees.
  const tank = [[-0.05, 0.665, 0.032, 0.03, 0.03], [0.05, 0.695, 0.07, 0.08, 0.075], [0.14, 0.712, 0.114, 0.102, 0.094], [0.25, 0.72, 0.142, 0.112, 0.104], [0.35, 0.724, 0.138, 0.108, 0.1], [0.42, 0.726, 0.106, 0.088, 0.08], [0.455, 0.728, 0.062, 0.05, 0.04], [0.465, 0.728, 0.03, 0.022, 0.02]];
  put('paint', hull((near ? tank : tank.filter((_, i) => i % 2)).filter((_, i) => near && (full || i % 2 === 0) || !near).map(([z, y, w, u, d]) => [z, y, 0, w, u, d]), ({ s }) => wash(CREAM, 0.3 * s - (s < 0 ? 0.35 : 0)), { sides: L(12, 6), square: 0.88 }), frame);
  if (full) for (const s of pair) {
    const line = (h) => tank.slice(1, 7).map(([z, y, w, u]) => [s * (w * (1 - (abs(h) / u) ** 2.27) ** 0.44 + 0.0005), y + h, z]);
    put('print', tape(flow(line(0.036), 10).map(([x, y, z]) => [x + s * 0.002, y, z]), 0.004, [s, 0.45, 0], RED), 'front');
  }
  if (full) put('brass', tube([[0, 0.822, 0.2, 0.031, 0.031], [0, 0.843, 0.2, 0.03, 0.03]], ({ t }) => wash('#d8a94a', 0.3 * t), { sides: 9, caps: [false, true], dome: 0.006 }), 'front');

  // Frame and engine: a flat twin whose cylinders stand out to both sides, in front of the feet.
  if (near) put('iron', pipe([[0, 0.8, 0.47], [0, 0.66, 0.49], [0, 0.5, 0.5]], 0.034, dark, { sides: L(9, 4) }), 'front');
  for (const s of pair) {
    if (near) put('iron', pipe([[s * 0.02, 0.56, 0.49], [s * 0.055, 0.32, 0.45], [s * 0.06, 0.2, 0.34], [s * 0.06, 0.195, 0], [s * 0.07, 0.22, -0.3], [s * 0.095, 0.31, -0.62]], 0.0165, dark, { sides: L(5, 3), n: level ? 5 : 8, caps: false }), frame);
    if (near) put('iron', pipe([[s * 0.03, 0.66, -0.03], [s * 0.06, 0.64, -0.3], [s * 0.095, 0.5, -0.5], [s * 0.1, 0.31, -0.62]], 0.0145, dark, { sides: L(5, 3), n: level ? 3 : 6, caps: false }));
    if (full) put('iron', lathe([s * 0.1, 0.31, -0.62], [[-0.012, 0.03], [0.012, 0.03], [0.02, 0.014]].slice(1).map(([x, r]) => [x * s, r]), STEEL, { sides: 7 }), 'all');
  }
  put('iron', roundBox([0, 0.36, 0.29], [0.17, 0.3, 0.29], ({ t, c }) => wash(STEEL, 0.3 * t - 0.25), { sides: L(12, 5), rings: full ? 4 : 3, p: 3.4, q: 3.4 }), 'engine');
  if (near) put('iron', roundBox([0, 0.34, 0.06], [0.1, 0.2, 0.24], ({ t }) => wash(STEEL, 0.2 * t - 0.4), { sides: L(8, 5), rings: 3, p: 4, q: 5 }), 'engine');
  for (const s of pair) {
    const fins = full ? [0, 1, 2].flatMap((i) => [[0.082 + i * 0.042, 0.052], [0.103 + i * 0.042, 0.081]]).concat([[0.21, 0.052]]) : [[0.08, 0.075], [0.26, 0.07]];
    if (near || s > 0) put('iron', lathe([0, 0.37, 0.3], fins.map(([x, r]) => [s * x, r]), (i, a, r) => wash('#8f9698', r > 0.06 ? 0.2 : -0.7), { sides: L(s > 0 ? 10 : 7, 5), caps: false }), 'engine');
    if (near) put('brass', lathe([0, 0.37, 0.3], (near ? [[0.215, 0.066], [0.248, 0.062], [0.27, 0.036]] : [[0.21, 0.066], [0.26, 0.05]]).map(([x, r]) => [s * x, r]), '#cfd4d3', { sides: L(s > 0 ? 10 : 7, 5) }), 'engine');
    if (near) {
      if (full && s > 0) put('brass', lathe([0, 0.37, 0.3], [[0.26, 0.021], [0.281, 0.017]].map(([x, r]) => [s * x, r]), GOLD, { sides: 5 }), 'engine');
      put('brass', pipe(s > 0 ? [[0.19, 0.31, 0.335], [0.195, 0.25, 0.355], [0.175, 0.2, 0.28], [0.168, 0.185, 0.1], [0.168, 0.195, -0.2], [0.17, 0.225, -0.36]] : [[-0.19, 0.31, 0.335], [-0.17, 0.2, 0.31], [0.0, 0.155, 0.18], [0.15, 0.175, 0.04]], 0.0165, (t, k) => wash('#c7b9a0', 0.2 - 0.8 * k), { sides: L(5, 3), n: s < 0 ? 4 : level ? 5 : 8, caps: false }), 'engine');
    }
    // Boards for the feet.
    if (near) put('rubber', roundBox([s * 0.115, 0.222, 0.06], [0.1, 0.022, 0.23], ({ t }) => wash('#4a4240', 0.4 * t - 0.2), { sides: L(7, 4), rings: 3, p: 4 }));
  }
  // Silencer with a tail like a fish.
  if (near) put('brass', hull((near ? [[-0.34, 0.225, 0.018, 0.018], [-0.4, 0.228, 0.042, 0.042], [-0.64, 0.24, 0.044, 0.044], [-0.72, 0.246, 0.022, 0.03], [-0.84, 0.265, 0.014, 0.054], [-0.855, 0.268, 0.01, 0.05]] : [[-0.34, 0.225, 0.04, 0.04], [-0.84, 0.265, 0.02, 0.05]]).map(([z, y, w, h]) => [z, y, 0, w, h]).map((q) => [q[0], q[1], 0, q[3], q[4]]), ({ s }) => wash('#c7b9a0', 0.25 * s), { sides: L(9, 4), x: 0.17 }), 'engine');

  // Under the saddle: the tool box. On the saddle: two coils and old leather. Behind it: a rack with a blanket roll.
  put('paint', roundBox([0, 0.48, -0.22], [0.17, 0.2, 0.24], ({ t }) => wash(OLIVE, 0.4 * t - 0.2), { sides: L(9, 4), rings: 3, p: 4, q: 5 }));
  if (full) for (const s of pair) put('brass', brick([s * 0.087, 0.5, -0.22], [0.012, 0.034, 0.03], GOLD));
  saddleShape(put, level, 0.722, -0.235, 'body');
  if (full) for (const s of pair) put('brass', spring([s * 0.06, 0.63, -0.34], [s * 0.06, 0.712, -0.345], 0.021, 0.0064, 1.6, CHROME, level));
  if (near) for (const s of pair) put('iron', pipe([[s * 0.06, 0.66, -0.36], [s * 0.075, 0.73, -0.44], [s * 0.075, 0.735, -0.8], [s * 0.07, 0.6, -0.86]], 0.0085, dark, { sides: L(4, 3), n: level ? 4 : 6, caps: false }));
  const roll = L(10, 5), R = 0.075;
  put('velvet', lathe([0, 0.735 + R, -0.6], (full ? [[-0.198, R * 0.72], [-0.178, R], [-0.094, R * 0.92], [0, R * 1.05], [0.094, R * 0.92], [0.178, R], [0.198, R * 0.72]] : [[-0.2, R * 0.9], [0.2, R * 0.9]]), (i, a) => wash(full && (i < 1 || i > 5) ? '#e8d3a8' : '#3f8a84', 0.25 * cos(a) - 0.1), { sides: roll }));
  if (full) for (const s of pair) put('leather', lathe([s * 0.094, 0.735 + R, -0.6], [[-0.0095, R * 0.95], [0.0095, R * 0.95]], () => wash(TAN, 0.1), { sides: roll, caps: false }));

  // Fork, lamp, bars.
  for (const s of pair) {
    const at = (t) => [s * 0.098, lerp(0.9, 0.31, t), lerp(0.5, 0.66, t)], cover = full ? [[0, 0.028], [0.05, 0.034], [0.42, 0.036], [0.47, 0.031]] : [[0, 0.034], [0.47, 0.034]];
    put('paint', strand(cover.map(([t]) => at(t)), (t) => cover[Math.round(t * (cover.length - 1))][1], (t) => cover[Math.round(t * (cover.length - 1))][1], [1, 0, 0], (t, k) => wash(OLIVE, 0.3 - 0.7 * abs(k - 0.4)), { sides: L(7, 3), caps: [true, false] }), 'fork');
    put('iron', pipe([at(0.45), at(1)], 0.0205, (t, k) => wash(STEEL, 0.1 - 0.6 * k), { sides: L(7, 3), caps: false }), 'forkW');
    if (full) put('iron', lathe([s * 0.098, 0.31, 0.66], [[-0.02, 0.026], [0.026, 0.024]].map(([x, r]) => [x * s, r]), STEEL, { sides: 6 }), 'forkW');
    put('brass', pipe([[0, 0.93, 0.47], [s * 0.05, 0.945, 0.468], [s * 0.13, 0.985, 0.42], [s * 0.19, 1.0, 0.335], [s * 0.204, 0.994, 0.24], [s * 0.206, 0.984, 0.095]].filter((_, i) => near || i % 2 === 1), 0.0125, CHROME, { sides: L(6, 3), n: level === 2 ? 0 : level ? 5 : 8, caps: false }), 'bars');
    if (near) put('rubber', pipe([[s * 0.2055, 0.99, 0.212], [s * 0.2055, 0.988, 0.19], [s * 0.206, 0.984, 0.105], [s * 0.206, 0.982, 0.082]].filter((_, i) => full || i % 3 === 0), full ? (t) => [0.0225, 0.0195, 0.0195, 0.0225][Math.round(t * 3)] : 0.02, (t, k) => wash('#4a4240', 0.25 - 0.6 * k), { sides: L(7, 3) }), 'bars');
    if (full) put('brass', pipe([[s * 0.2, 0.975, 0.265], [s * 0.225, 0.972, 0.2], [s * 0.235, 0.968, 0.1]], 0.006, CHROME, { sides: 4 }), 'bars');
    if (full) { put('iron', pipe([[s * 0.17, 0.99, 0.36], [s * 0.235, 1.09, 0.375]], 0.005, CHROME, { sides: 4 }), 'bars'); put('paint', roundBox([s * 0.262, 1.115, 0.375], [0.085, 0.056, 0.022], (f) => (f.c < -0.5 && abs(f.t - 0.5) < 0.2 ? '#cfe9ee' : OLIVE), { sides: 6, rings: 3, p: 2.6, q: 2.6 }), 'bars'); }
  }
  if (near) put('paint', roundBox([0, 0.905, 0.495], [0.25, 0.05, 0.085], wash(OLIVE, 0.1), { sides: L(10, 4), rings: 3, p: 3 }), 'bars');
  put('paint', hull([[0.503, 0.83, 0.045], [0.53, 0.833, 0.075], [0.59, 0.838, 0.094], [0.665, 0.84, 0.1]].filter((_, i) => full || i % 2 === 1).map(([z, y, r]) => [z, y, 0, r, r]), ({ s }) => wash(CREAM, 0.25 * s), { sides: L(12, 6) }), 'bars');
  put('glow', hull((full ? [[0.664, 0.09], [0.682, 0.065], [0.691, 0.025]] : [[0.664, 0.085], [0.69, 0.03]]).map(([z, r]) => [z, 0.84, 0, r, r]), () => '#ffe9b4', { sides: L(12, 6) }), 'bars');
  if (near) put('brass', hoop([0, 0.84, 0.667], 0.094, 0.0105, CHROME, { n: L(12, 6), sides: L(4, 3) }), 'bars');
  if (full) { // mended with sticking plaster
    for (const r of [0.7, -0.7]) put('paper', strand([[-cos(r) * 0.034, 0.868 - sin(r) * 0.034, 0.689], [0, 0.868, 0.691], [cos(r) * 0.034, 0.868 + sin(r) * 0.034, 0.689]].map(([x, y, z]) => [x + 0.03, y, z - 0.004]), 0.0095, 0.0022, [0, 0.3, 1], '#e9b98d', { sides: 4 }), 'bars');
  }

  // The sidecar: a tub drawn out to a nose, the open part behind; leather roll, line, spare wheel, a patch by 老倪.
  const [cx] = [VEHICLES.moto.guest[0]], cz = -0.06, seam = 0.485;
  const rows = [[0.205, 0.13, 0.4, 0.33], [0.255, 0.222, 0.565, 0.455], [0.39, 0.273, 0.698, 0.54], [seam, 0.27, 0.69, 0.542], [0.54, 0.255, 0.625, 0.53], [0.585, 0.231, 0.49, 0.5], [0.615, 0.21, 0.335, 0.47]];
  const nose = (p) => { const z = p.z - cz; p.y += 0.1 * smoothstep(0.2, 0.72, z) * (1 - 0.35 * smoothstep(0.3, 0.6, p.y)) - 0.012 * smoothstep(-0.25, 0.05, z) * smoothstep(0.55, 0.62, p.y) + 0.03 * smoothstep(-0.3, -0.52, z) * smoothstep(0.25, 0.6, p.y); };
  const pick = full ? rows : level === 1 ? rows.filter((_, i) => [0, 2, 4, 6].includes(i)) : rows.filter((_, i) => [0, 3, 6].includes(i));
  const inner = full ? [[0.6, 0.186, 0.3, 0.44], [0.41, 0.17, 0.25, 0.4]] : [[0.5, 0.17, 0.27, 0.4]];
  const N = [22, 12, 7][level], st = [...pick, ...inner].map(([y, w, f, b]) => [cx, y, cz, w, f, b]);
  put('paint', tube(st, ({ i, p }) => (i >= pick.length ? shade('#a9683c', 0.25 + 0.25 * (i - pick.length)) : p.y > 0.6 ? wash(CREAM, 0.3) : wash(CREAM, -0.05 - 0.5 * smoothstep(0.42, 0.2, p.y))), { sides: N, p: 2.35, caps: [true, true], shape: nose }), 'car');
  if (full) { const e = 2 / 2.35, w = 0.2715, line = Array.from({ length: 27 }, (_, k) => { const a = (((k % 26)) / 26) * TAU, s = sin(a), c = cos(a), p = new Vector3(cx + Math.sign(s) * abs(s) ** e * w, seam, cz + Math.sign(c) * abs(c) ** e * (c > 0 ? 0.6925 : 0.5445)); nose(p); return p; }); put('print', tape(line, 0.0052, (p) => new Vector3(p.x - cx, 0.05, (p.z - cz) * 0.3), RED), 'car'); }
  if (near) { // the padded edge
    const e = 2 / 2.35, rim = Array.from({ length: L(19, 9) }, (_, k, n = L(19, 9)) => { const a = (k / n) * TAU, s = sin(a), c = cos(a), p = new Vector3(cx + Math.sign(s) * abs(s) ** e * 0.2, 0.617, cz + Math.sign(c) * abs(c) ** e * (c > 0 ? 0.32 : 0.457)); nose(p); return p; });
    rim.push(rim[0], rim[1]);
    put('leather', strand(rim, 0.022, 0.019, [0, 1, 0], (t, k) => wash(TAN, 0.4 - 0.7 * k), { sides: L(5, 3), caps: [false, false] }), 'car');
    // Grab rail in front of the seat.
    put('brass', pipe([[cx + 0.14, 0.6, 0.27], [cx + 0.135, 0.69, 0.3], [cx + 0.08, 0.72, 0.315], [cx - 0.08, 0.72, 0.315], [cx - 0.135, 0.69, 0.3], [cx - 0.14, 0.6, 0.27]], 0.0105, CHROME, { sides: L(4, 3), n: level ? 5 : 8, caps: false }), 'car');
  }
  for (const [z, y] of near ? [[0.34, 0.3], [-0.34, 0.3]] : [[-0.1, 0.3]]) put('iron', pipe([[-0.05, y - 0.02, z], [MOTO.hinge[0] + 0.03, y, z], [MOTO.hinge[0] - 0.03, y, z], [cx + 0.2, y + 0.02, z]], 0.019, dark, { sides: L(6, 3), caps: false }), carBone);
  if (near) put('iron', pipe([[-0.04, 0.6, 0.02], [MOTO.hinge[0] + 0.03, 0.46, 0.05], [MOTO.hinge[0] - 0.03, 0.43, 0.055], [cx + 0.24, 0.36, 0.07]], 0.013, dark, { sides: L(5, 3), caps: false }), carBone);
  if (near) put('iron', pipe([[cx - 0.18, 0.28, -0.3], [-1.1, 0.285, -0.3]], 0.02, dark, { sides: L(7, 4) }), 'carW');
  { // spare wheel on its back
    const m = lathe([0, 0, 0], (full ? [[-0.04, -0.03], [-0.044, 0.015], [-0.02, 0.04], [0.02, 0.04], [0.044, 0.015], [0.04, -0.03]] : [[-0.04, 0.03], [0.04, 0.03]]).map(([a, b]) => [a, 0.155 + b]), () => wash('#34302f', 0.05), { sides: L(14, 6), caps: !full });
    const lid = lathe([0, 0, 0], (full ? [[-0.02, 0.138], [0.022, 0.125], [0.042, 0.05], [0.048, 0]] : [[0.04, 0.12], [0.045, 0]]), (i) => wash(OLIVE, [0, 0.3, 0.1, 0.3][i]), { sides: L(12, 5), caps: false });
    for (const q of [m, lid]) q.rotateY(PI / 2 + 0.0).rotateX(0.16).translate(cx, 0.5, -0.655);
    put('rubber', m, 'car'); put('paint', lid, 'car');
  }
  if (full) {
    // The patch: another paint, four rivets, not quite straight.
    const on = (u, v, l) => { const z = 0.3 + u, w = 0.27 * (1 - (abs(z - cz) / 0.7) ** 2.35) ** (1 / 2.35); return [cx - w - l - 0.001, 0.4 + v + 0.1 * smoothstep(0.2, 0.72, z - cz) * 0.9 + u * 0.12, z]; };
    put('paint', pad(on, [[-0.07, -0.045], [-0.07, 0.045], [-0.064, 0.052], [0.064, 0.052], [0.07, 0.045], [0.07, -0.045], [0.064, -0.052], [-0.064, -0.052]], (r) => wash('#5f9a94', [-0.3, 0.25, 0.1, 0.1][r]), { h: 0.009, bevel: 0.006 }), 'car');
    for (const [u, v] of [[-0.053, 0.036], [0.053, 0.036], [-0.053, -0.036], [0.053, -0.036]]) put('brass', brick(on(u, v, 0.009), [0.01, 0.013, 0.013], GOLD), 'car');
    // Lamps on the mudguard and at the tail.
    for (const [x, y, z, c, bone] of [[-1.165, 0.632, -0.12, '#fff0c4', 'carW'], [0, 0.585, -0.94, '#e23c2c', 'all']]) { const s = z < -0.4 ? -1 : 1; put('paint', hull([[z - s * 0.028, y, 0, 0.02, 0.02], [z + s * 0.012, y, 0, 0.032, 0.032]], () => OLIVE, { sides: 6, x }), bone); put('glow', ball([x, y, z + s * 0.012], [0.028, 0.028, 0.014], c, { sides: 6, rings: 2 }), bone); }
  }
  return done();
}

defineActor({
  id: 'moto', size: 1.5, height: 1.15, radius: 0.95, lean: 0, stride: 1, far: 120, capacity: 4, model: moto,
  pose(out, a) {
    const f = unfold(out, a), V = VEHICLES.moto, T = a.time ?? 0;
    if (f < 1) out[CH.car] = -2.7 * (1 - smoothstep(0.36, 0.8, f));
    out[CH.roll] = (a.roll ?? 0) % TAU;
    out[CH.steer] = turned(a, V);
    const putt = a.engine ?? 1; // the engine shakes in its frame
    out[CH.susp] = (a.susp ?? 0) + 0.0022 * putt * sin(T * 31);
    out[CH.shake] = 0.0035 * putt * sin(T * 47 + 1);
    BODY.roll += rollOf(a); BODY.pitch += a.pitch ?? 0; BODY.lift += ROAD;
  },
});

// ------------------------------------------------------------------ who sits where

/** Roll of the whole vehicle in the frame of the ground. A sidecar cannot lean into a bend: it only gives a little, and lifts its wheel in a sharp right turn. */
export function rollOf(vehicle) {
  const lean = vehicle.lean ?? 0;
  return (vehicle.kind ?? vehicle.def?.id) === 'moto' ? (lean < 0 ? -0.2 * lean : -0.04 * lean) + (vehicle.tilt ?? 0) : lean;
}

const M = new Float32Array(16), HIP = 0.6787; // hips of both heroes above their feet (people/body.js: measure)
/** Moves (x, y, z) of the frame of `a` into the world: M holds its axes (left, up, forward). */
function axes(yaw, pitch, roll) { writeTransform(M, 0, 0, 0, 0, yaw, 0, 1, 0, pitch, roll, 1, 1, 1); return M; }
const seat = { x: 0, y: 0, z: 0 };
function world(v, x, y, z) {
  axes(v.yaw, v.pitch ?? 0, rollOf(v));
  const k = v.scale ?? 1;
  y += ROAD / k;
  seat.x = v.x + (M[0] * x + M[4] * y + M[8] * z) * k; seat.y = v.y + (M[1] * x + M[5] * y + M[9] * z) * k; seat.z = v.z + (M[2] * x + M[6] * y + M[10] * z) * k;
  return seat;
}

/**
 * Puts the hero on the vehicle for this frame. Call it after the state of the vehicle is set and before actors.update():
 * hero.ride gets { steer, lean, pitch, susp, pedal, roll } from the vehicle; bump, brake, speed and helmet stay the caller's.
 */
export function mount(vehicle, hero) {
  const V = VEHICLES[vehicle.kind], r = (hero.ride ??= {}), moto = vehicle.kind === 'moto';
  r.kind = vehicle.kind; r.steer = vehicle.steer ?? 0; r.lean = vehicle.lean ?? 0; r.pitch = vehicle.pitch ?? 0; r.susp = vehicle.susp ?? 0;
  r.pedal = vehicle.pedal ?? (vehicle.roll ?? 0) * GEAR;
  // On three wheels it is the rider who hangs into the bend.
  r.base = rollOf(vehicle);
  r.roll = r.base + (moto ? clamp(r.lean * 0.4, -0.11, 0.11) : 0);
  const p = world(vehicle, V.seat[0], V.seat[1] - r.susp, V.seat[2]);
  axes(vehicle.yaw, r.pitch, r.roll);
  hero.x = p.x - M[4] * HIP; hero.y = p.y - M[5] * HIP; hero.z = p.z - M[6] * HIP;
  hero.yaw = hero.heading = vehicle.yaw;
  return hero;
}

/**
 * Who fits: `at` metres added to VEHICLES[kind].guest, scale (their usual size is 1), turn (rad) to sit comfortably;
 * null = too big, hops along behind. Their animation is 'ride' (yao/ride.js).
 */
const GUESTS = {
  zaobeng: { bike: { scale: 0.74, at: [0, 0.085, 0.01] }, moto: {} },
  zaobeng2: { bike: null, moto: { scale: 0.8 } },
  weishan: { bike: { scale: 0.8, at: [0, 0.03, 0] }, moto: {} },
  jieke: { bike: { scale: 0.74, at: [0, 0.1, -0.01] }, moto: { at: [0, 0.08, 0] } },
  wulian: { bike: { scale: 0.75, at: [0, 0.06, 0] }, moto: { at: [0, 0.05, 0] } },
  dingdang: { bike: { scale: 0.8, at: [0, 0.05, 0] }, moto: { at: [0, 0.05, 0] } },
  juedun: { bike: null, moto: { scale: 0.72, at: [0, 0.02, 0] } },
  dengdengta: { bike: { scale: 0.7, at: [0, 0, 0] }, moto: { scale: 0.85 } },
  dudeng: { bike: { scale: 0.8, at: [0, 0, 0] }, moto: {} },
  suisui: { bike: null, moto: { scale: 0.75 } },
  qingji: { bike: { scale: 0.9, at: [0, 0, 0] }, moto: { at: [0, 0.02, 0] } },
};
for (const k of ['bike', 'moto']) VEHICLES[k].guests = Object.fromEntries(Object.entries(GUESTS).map(([id, g]) => [id, g[k] ?? null]));

/** Puts a companion in the basket or the sidecar; false when it does not fit. It turns and leans with the vehicle (vehicle.bump, 0..1, tosses it up). */
export function seatGuest(vehicle, guest) {
  const V = VEHICLES[vehicle.kind], g = V.guests[guest.kind];
  if (!g) return false;
  const out = vehicle.kind === 'bike' ? leanOut(guest, guest.along?.v ?? 0) : 0;
  const [x, y, z] = V.guest, [dx, dy, dz] = g.at ?? [0, 0, 0], p = world(vehicle, x + dx + out * 0.11, y + dy + abs(out) * 0.05 - (vehicle.susp ?? 0) * (vehicle.kind === 'moto' ? 1 : 0), z + dz);
  guest.x = p.x; guest.y = p.y; guest.z = p.z;
  guest.yaw = guest.heading = vehicle.yaw + (g.turn ?? 0);
  guest.scale = g.scale ?? 1;
  const r = (guest.ride ??= {});
  r.way = (vehicle.roll ?? 0) * V.wheel; r.roll = rollOf(vehicle); r.pitch = vehicle.pitch ?? 0; r.bump = vehicle.bump ?? 0; r.out = out;
  return true;
}

// ------------------------------------------------------------------ the helmet

const HEAD = { neck: 1.1512, hip: HIP, z: -0.01 }, ROUND = 1.1554; // head of the heroes: pivot of the neck, size
const helmetRig = makeRig({ strap: { axis: 'x', pivot: [0, 1.31, 0], channel: 0 } });

function helmet(level) {
  const { put, done } = kit(helmetRig, null), k = ROUND, L = (n, least) => seg(level, n, least), full = level === 0;
  // y, middle z, half width, front, back: a bowl, and at its top the hole the knot of hair looks out of.
  const rows = [[1.302, 0.0, 0.18, 0.166, 0.182], [1.3, 0.0, 0.191, 0.177, 0.194], [1.34, 0.0, 0.1965, 0.182, 0.199], [1.39, -0.002, 0.196, 0.182, 0.197], [1.435, -0.006, 0.187, 0.174, 0.187], [1.475, -0.014, 0.168, 0.158, 0.165], [1.505, -0.03, 0.142, 0.137, 0.132], [1.52, -0.048, 0.115, 0.116, 0.104], [1.522, -0.056, 0.102, 0.103, 0.092]];
  const pick = full ? rows : rows.filter((_, i) => (level === 1 ? i % 2 === 0 : i % 4 === 0));
  const tilt = (p) => { p.y += 0.055 * smoothstep(-0.02, 0.17, p.z) - 0.02 * smoothstep(0, -0.17, p.z) * smoothstep(1.45, 1.34, p.y); };
  put('enamel', tube(pick.map(([y, z, w, f, b]) => [0, y, z, w * k, f * k, b * k]), ({ s, i, p }) => (wash(RED, 0.25 * smoothstep(1.35, 1.5, p.y) - (i === 0 ? 0.6 : 0))), { sides: L(30, 8), caps: [false, false], shape: tilt }));
  if (full) put('print', tape(rows.slice(2).map(([y, z, , f]) => { const p = new Vector3(0, y, z + f * k); tilt(p); p.z += 0.0025; p.y += 0.0015; return p; }), 0.021, (p) => new Vector3(0, p.y - 1.3, p.z + 0.02), '#f6ecd6'), null);
  const e = (y, z, w, f, b, r, col, surface, n) => { const P = Array.from({ length: n }, (_, i) => { const a = (i / n) * TAU, s = sin(a), c = cos(a), p = new Vector3(s * w * k, y, z + c * (c > 0 ? f : b) * k); tilt(p); return p; }); P.push(P[0], P[1]); put(surface, strand(P, r, r, [0, 1, 0], (t, q) => wash(col, 0.3 - 0.7 * q), { sides: L(6, 3), caps: [false, false] })); };
  e(1.301, 0, 0.192, 0.178, 0.195, 0.0085, '#4a4240', 'rubber', L(30, 8));
  if (level < 2) {
    e(1.522, -0.057, 0.102, 0.103, 0.092, 0.0095, '#4a4240', 'rubber', L(22, 9));
    // Goggles pushed up on the forehead, and their band.
    const band = Array.from({ length: L(26, 11) }, (_, i, all) => { const a = (i / L(26, 11)) * TAU, s = sin(a), c = cos(a), p = new Vector3(s * 0.1995 * k, 1.352, c * (c > 0 ? 0.185 : 0.202) * k); tilt(p); return p; });
    band.push(band[0], band[1]);
    put('leather', strand(band, 0.0135, 0.0035, (p) => new Vector3(p.x, 0, p.z), (t, q) => wash(TAN, 0.1 - 0.4 * q), { sides: 4, caps: [false, false] }));
    for (const s of pair) {
      const at = [s * 0.06, 1.432, 0.203], u = [cos(0.3 * s), 0, -sin(0.3 * s)], v = [0, 0.94, -0.34];
      put('brass', hoop(at, 0.044, 0.0125, '#e0b050', { u, v, n: L(18, 8), sides: L(7, 4) }));
      const U = new Vector3(...u), W = new Vector3(...v), N = new Vector3().crossVectors(U, W).normalize(), ring = (r, h) => Array.from({ length: L(14, 7) }, (_, i) => { const a = (i / L(14, 7)) * TAU, q = new Vector3(...at).addScaledVector(U, sin(a) * r).addScaledVector(W, cos(a) * r).addScaledVector(N, h); return vert(q, mix('#6fb7c4', '#e9fbff', 0.5 + 0.5 * cos(a - 0.6))); });
      put('glass', skin([ring(0.042, 0.004), ring(0.026, 0.012), ring(0.008, 0.016)], { caps: [false, true] }));
    }
    put('leather', pipe([[-0.018, 1.436, 0.214], [0.018, 1.436, 0.214]], 0.008, TAN, { sides: 5 }));
    for (const s of pair) put('leather', strand(flow([[s * 0.21, 1.32, 0.01], [s * 0.186, 1.24, 0.035], [s * 0.133, 1.15, 0.072], [s * 0.055, 1.114, 0.106], [0, 1.109, 0.115]], full ? 10 : 5), 0.0105, 0.0035, (p) => new Vector3(p.x, -0.1, p.z * 0.5), (t, q) => wash(TAN, 0.1 - 0.4 * q), { sides: 4, caps: [false, false] }));
  }
  return done();
}

/** A round half shell on the hero's head. Set a.on = hero and add it after the hero; it follows by itself. */
defineActor({
  id: 'ride-helmet', size: 1.5, height: 1.6, radius: 0.2, lean: 0, far: 60, capacity: 2, model: helmet,
  pose(out, a) {
    const h = a.on;
    if (!h) return;
    const lean = h.pose[0], yaw = h.pose[2], nod = h.pose[3], b = h.body, k = h.scale * h.fade;
    axes(h.yaw, b.pitch, b.roll);
    // Neck: turned forward about the hips, then the head about the neck.
    const cy = cos(lean), sy = sin(lean), dy = (HEAD.neck - HEAD.hip), ny = HEAD.hip + dy * cy - HEAD.z * sy, nz = dy * sy + HEAD.z * cy;
    const col = (x, y, z) => { // a direction of the head in the world
      let Y = y * cos(nod) - z * sin(nod), Z = y * sin(nod) + z * cos(nod), X = x;
      [X, Z] = [X * cos(yaw) + Z * sin(yaw), Z * cos(yaw) - X * sin(yaw)];
      [Y, Z] = [Y * cy - Z * sy, Y * sy + Z * cy];
      return [M[0] * X + M[4] * Y + M[8] * Z, M[1] * X + M[5] * Y + M[9] * Z, M[2] * X + M[6] * Y + M[10] * Z];
    };
    const l = col(1, 0, 0), n = col(0, 1, 0), f = col(0, 0, 1), px = [M[4] * ny + M[8] * nz, M[5] * ny + M[9] * nz, M[6] * ny + M[10] * nz];
    a.scale = h.scale; a.shade = h.shade; a.visible = h.visible;
    a.x = h.x + (px[0] - n[0] * HEAD.neck - f[0] * HEAD.z) * k; a.y = h.y + b.lift * k + (px[1] - n[1] * HEAD.neck - f[1] * HEAD.z) * k; a.z = h.z + (px[2] - n[2] * HEAD.neck - f[2] * HEAD.z) * k;
    a.yaw = a.heading = Math.atan2(f[0], f[2]);
    BODY.pitch = Math.asin(clamp(f[1], -1, 1)); BODY.roll = Math.atan2(-l[1], n[1]);
  },
});

// ------------------------------------------------------------------ the slip of paper both come out of

const slipRig = makeRig({
  all: { axis: 'scale', pivot: [0, 0.25, 0], channel: 0 },
  up: { parent: 'all', pivot: [0, 0.29, 0], axis: 'x', channel: 1 }, tip: { parent: 'up', pivot: [0, 0.4, 0], axis: 'x', channel: 2 },
  low: { parent: 'all', pivot: [0, 0.21, 0], axis: 'x', channel: 1, gain: -1 }, end: { parent: 'low', pivot: [0, 0.1, 0], axis: 'x', channel: 2, gain: -1 },
});
function slipOf(level) {
  const { put, done } = kit(slipRig, null), n = level ? 5 : 12, w = 0.135, bone = (p) => (p.y > 0.4 ? ['tip', smoothstep(0.4, 0.47, p.y)] : p.y > 0.26 ? ['up', smoothstep(0.26, 0.36, p.y)] : p.y < 0.1 ? ['end', smoothstep(0.1, 0.03, p.y)] : ['low', smoothstep(0.24, 0.14, p.y)]);
  const rows = Array.from({ length: n + 1 }, (_, i) => [1, 0.86, 0, -0.86, -1].map((s) => vert([s * w, 0.5 * (i / n), 0], abs(s) === 1 ? '#e0a93c' : '#f8d977')));
  put('paper', skin(rows, { closed: false }), bone);
  for (const side of level ? [] : [0.003, -0.003]) { // the picture: two wheels and a frame between them
    const ink = (pts, r) => put('print', strand(pts.map(([x, y]) => [x, y, side]), r, 0.0015, [0, 0, 1], '#c0301f', { sides: 4, caps: [false, false] }), bone);
    for (const x of [-0.056, 0.056]) ink(Array.from({ length: 13 }, (_, i) => [x + sin(i * TAU / 12) * 0.038, 0.2 + cos(i * TAU / 12) * 0.038]), 0.0065);
    ink([[-0.056, 0.2], [-0.03, 0.27], [0.036, 0.275], [0.0, 0.2], [-0.056, 0.2]], 0.006); ink([[0.056, 0.2], [0.032, 0.31], [0.012, 0.318]], 0.006); ink([[-0.05, 0.295], [-0.012, 0.298]], 0.009);
    ink([[0, 0.46], [0, 0.375]], 0.007); ink([[-0.055, 0.42], [0, 0.4], [0.055, 0.42]], 0.007); ink([[-0.08, 0.1], [-0.02, 0.085], [0.03, 0.1], [0.085, 0.088]], 0.0065); ink([[-0.05, 0.05], [0.0, 0.04], [0.05, 0.052]], 0.0065);
  }
  return done();
}
/** With the same `fold` and place as the vehicle it flutters up, turns and is gone when the vehicle opens. Without a fold it
 *  is a slip in the air: place, yaw, pitch, lean and fade are whoever's who throws it. */
defineActor({
  id: 'ride-slip', size: 0.8, height: 0.5, radius: 0.2, lean: 0, far: 60, capacity: 2, model: slipOf,
  pose(out, a) {
    const f = clamp(a.fold ?? 0), T = a.time ?? 0;
    if (a.fold === undefined) { out[0] = 1; out[1] = 0.45 * sin(T * 23); out[2] = 0.6 * sin(T * 23 - 1.1); BODY.pitch = a.pitch ?? 0; BODY.roll = a.lean ?? 0; return; }
    out[0] = key(f, [0, 0.35, 0.14, 1.25, 0.26, 1.1, 0.42, 0]);
    out[1] = 0.55 * sin(T * 23); out[2] = 0.75 * sin(T * 23 - 1.1);
    BODY.lift = 0.35 + 0.55 * smoothstep(0, 0.25, f); BODY.roll = 0.35 * sin(T * 9); BODY.pitch = 0.3 * sin(T * 13);
    a.yaw = (a.spin ?? a.heading) + f * 14;
  },
});
