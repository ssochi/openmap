// Hair in chunky locks: a shell over the skull, locks laid along it, buns and curls.
import { Vector3 } from 'three';
import { TAU, ball, clamp, lerp, mix, skin, smoothstep, strand, table, tone, tube, vert, wisp } from './kit.js';

/** Hair colour at a height of the head: darker at the ends, a soft light band around the crown, streaks between locks. */
function dye(color, light) {
  const hi = light ?? mix(color, '#c08a5c', 0.42);
  return (t, a, streak = 0) => tone(mix(color, hi, 0.2 + 0.8 * smoothstep(0.55, 0.7, t) * smoothstep(0.93, 0.8, t) * (0.7 + 0.3 * Math.cos(a * 7))), 1.04 - 0.12 * smoothstep(0.55, 0.2, t) - streak);
}

/** face.at, but below `fall` the hair hangs straight down. */
const hang = (face, m, fall) => (a, t, l) => { const p = face.at(a, Math.max(t, fall), l); p.y += Math.min(0, t - fall) * m.hh; return p; };

/** The closed shell: edge = [[angle from the front, t of the hair line], ...]. lift(a, t) = thickness in metres. */
export function shell({ face, B, level, m, s }, { edge, color, light, lift = 0.02, wave = 0, fall = 0, rough = false }) {
  const at = hang(face, m, fall), n = [m.fine ? 24 : rough ? 12 : 18, m.fine ? 12 : 10, 7][level], line = table(edge), paint = dye(color, light), rows = [];
  const steps = s.hat ? [[0, 0.35, 0.7, 1], [0, 1], [0, 1]][level] : [[0, 0.13, 0.33, 0.58, 0.82, 1], [0, 0.4, 0.75, 1], [0, 0.6, 1]][rough && !level ? 1 : level], high = s.hat ? 0.78 : 0.985; // open above, where a hat hides it
  for (const [r, f] of [...steps.entries(), ...(level || !m.fine ? [] : [[steps.length, 1]])]) {
    rows.push(Array.from({ length: n }, (_, k) => {
      const a = (k / n) * TAU, from = Math.min(a, TAU - a), low = line(from)[0], t = lerp(high, low, f ** 0.9), inside = r === steps.length;
      const L = ((typeof lift === 'function' ? lift(from, t) : lift) + (level === 2 && !s.hat ? 0.012 : 0)) * m.hu, groove = wave && level < 2 ? wave * m.hu * Math.cos(k * Math.PI) * smoothstep(0.1, 0.6, f) : 0;
      const v = vert(at(a, t, inside ? -0.004 : L * lerp(1, 0.75, f ** 4) + groove), inside ? tone(color, 0.6) : paint(t, a, groove < 0 ? 0.13 : 0));
      return v;
    }));
  }
  B(skin(rows, { caps: [!s.hat, false], dome: 0.004 }), 'head');
}

/** One lock along [[angle, t, lift], ...] (lift in head units); width and thickness in metres at its widest. */
export function lock({ face, B, level, m, s }, path, { width = 0.03, thick = 0.012, color, light, blunt = 0.25, n = 5, fall = 0 }) {
  if (level === 2) return;
  if (s.hat) path = path.map(([a, t, l]) => (t > 0.66 ? [a, 0.66, 0.01] : [a, t, l]));
  const at = hang(face, m, fall), T = table(path.map((p, i) => [i / (path.length - 1), ...p])), c = new Vector3(0, face.c.y, 0), paint = dye(color, light), steps = level ? 3 : n;
  const pts = Array.from({ length: steps }, (_, i) => { const [a, t, l] = smooth(T, i / (steps - 1)); return at(a, t, l * m.hu); });
  const wide = (t) => width * m.hu * (0.45 + 0.55 * Math.sin(Math.PI * clamp(t * 0.75 + 0.18))) * (t > 0.99 ? blunt : 1);
  const ts = path.map((p) => p[1]);
  B(wisp(pts, wide, (t) => thick * m.hu * (t > 0.99 ? blunt : lerp(1, 0.8, t)), (p) => new Vector3().subVectors(p, c).setY((p.y - c.y) * 0.4), (t, k) => paint(lerp(ts[0], ts[ts.length - 1], t), path[0][0], k * 0.13 + 0.05 * t)), 'head');
}
const smooth = (T, t) => { const e = 0.12, a = T(clamp(t - e)), b = T(t), c = T(clamp(t + e)); return b.map((v, i) => (a[i] + 2 * v + c[i]) / 4); };

/** A bun with a wound band. */
export function bun({ B, level, m }, [x, y, z], r, color, light, { squash = 0.86, wound = true, bone = 'head' } = {}) {
  const c = [x, y, z], hi = light ?? mix(color, '#b98a64', 0.4), R = r * m.hu;
  B(ball(c, [R, R * squash, R], ({ a, i, t }) => tone(mix(color, hi, 0.15 + 0.8 * smoothstep(0.5, 0.7, t) * smoothstep(1, 0.75, t)), 1 - (wound && (i + Math.round(a * 1.6)) % 3 === 0 ? 0.2 : 0)), { sides: [11, 7, 5][level], rings: [5, 3, 2][level], p: 2.1 }), bone);
}

/** Round curls: [angle, t, radius] each. */
export function curls({ face, B, level, m }, list, color, light) {
  const paint = dye(color, light);
  if (level === 2) return;
  for (const [i, [a, t, r]] of list.entries()) {
    if (level && i % 2) continue;
    const p = face.at(a, t, 0.012), R = r * m.hu * (level ? 1.25 : 1);
    B(ball([p.x, p.y, p.z], [R, R * 0.92, R], ({ c }) => paint(t, a, 0.08 * (c < 0) + (i % 3) * 0.035), { sides: level ? 4 : 5, rings: 2, turn: i * 0.37 }), 'head');
  }
}

const EDGE = [[0, 0.72], [0.5, 0.7], [0.95, 0.6], [1.25, 0.46], [1.5, 0.42], [1.72, 0.4], [2.0, 0.3], [2.5, 0.13], [Math.PI, 0.1]];
const SHORT = [[0, 0.73], [0.5, 0.72], [0.95, 0.62], [1.25, 0.47], [1.5, 0.43], [1.75, 0.45], [2.1, 0.33], [2.6, 0.22], [Math.PI, 0.2]];

/** The bun of the two heroes: high at the back of the crown, big, with a wooden pin through it. */
function topknot(ctx, color, light, pin) {
  const { B, level, m } = ctx, c = [0, m.chin + m.hh * 1.185, -0.052 * m.hu];
  bun(ctx, c, 0.083, color, light, { squash: 0.88 });
  if (!level) B(tube([[0, c[1] - 0.068 * m.hu, c[2] + 0.004, 0.052 * m.hu, 0.052 * m.hu], [0, c[1] - 0.05 * m.hu, c[2], 0.056 * m.hu, 0.056 * m.hu], [0, c[1] - 0.038 * m.hu, c[2], 0.05 * m.hu, 0.05 * m.hu]], '#1f4f4a', { sides: 9, caps: [false, false] }), 'head');
  const d = [0.137 * m.hu, 0.022 * m.hu, 0.012];
  B(strand((level ? [-1, 1] : [-1, -0.94, 0.72, 0.8, 1]).map((u) => [u * d[0], c[1] - 0.004 + u * d[1], c[2] + u * d[2]]), (t) => (t < 0.05 ? 0.005 : t > 0.6 ? 0.0125 : 0.0075), (t) => (t < 0.05 ? 0.005 : t > 0.6 ? 0.0125 : 0.0075), [0, 0, 1], (t) => (t > 0.7 ? tone(pin, 1.12) : pin), { sides: level ? 3 : 5 }), 'head');
}

const fringe = (ctx, list, o) => { for (const [a, t0, a1, t1, w, th = 0.013] of list) lock(ctx, [[a, t0, 0.022], [lerp(a, a1, 0.45), lerp(t0, t1, 0.4), 0.031], [a1, t1, 0.014]], { ...o, width: w, thick: th }); };

export const heroGirl = (color, light, pin) => ({ color, make(ctx) {
  const o = { color, light };
  shell(ctx, { edge: EDGE, ...o, lift: (a) => 0.021 + 0.006 * smoothstep(1.5, 3, a), wave: 0.004 });
  topknot(ctx, color, light, pin);
  // Fringe swept to one side, with a gap over the left brow.
  fringe(ctx, [[0.32, 0.93, 0.98, 0.52, 0.034], [0.2, 0.95, 0.56, 0.6, 0.032], [0.02, 0.95, 0.14, 0.6, 0.033], [-0.12, 0.94, -0.3, 0.575, 0.035], [-0.3, 0.93, -0.72, 0.55, 0.034], [-0.5, 0.92, -1.08, 0.47, 0.034]], o);
  for (const x of [1, -1]) {
    lock(ctx, [[x * 1.12, 0.7, 0.022], [x * 1.24, 0.42, 0.024], [x * 1.16, 0.16, 0.022], [x * 0.98, -0.06, 0.028]], { ...o, width: 0.024, thick: 0.013, blunt: 0.15, n: 7 });
    lock(ctx, [[x * 1.75, 0.5, 0.024], [x * 1.95, 0.26, 0.026], [x * 2.05, 0.04, 0.012]], { ...o, width: 0.03, thick: 0.014 });
  }
  for (const a of [2.45, Math.PI, -2.45]) lock(ctx, [[a, 0.42, 0.03], [a * 1.0, 0.2, 0.034], [a, -0.02, 0.01]], { ...o, width: 0.036, thick: 0.016 });
} });

export const heroBoy = (color, light, pin) => ({ color, make(ctx) {
  const o = { color, light };
  shell(ctx, { edge: SHORT, ...o, lift: (a) => 0.022 + 0.004 * smoothstep(1.5, 3, a), wave: 0.004 });
  topknot(ctx, color, light, pin);
  // Short choppy fringe, a few ends that stick out.
  fringe(ctx, [[0.62, 0.9, 1.0, 0.56, 0.03], [0.4, 0.93, 0.66, 0.63, 0.032], [0.18, 0.95, 0.24, 0.585, 0.031], [-0.02, 0.95, -0.1, 0.655, 0.03], [-0.2, 0.95, -0.42, 0.59, 0.033], [-0.44, 0.92, -0.8, 0.62, 0.031], [-0.66, 0.9, -1.08, 0.53, 0.028]], o);
  for (const x of [1, -1]) {
    lock(ctx, [[x * 1.16, 0.62, 0.02], [x * 1.28, 0.46, 0.022], [x * 1.3, 0.33, 0.012]], { ...o, width: 0.022, thick: 0.012 });
    lock(ctx, [[x * 1.75, 0.62, 0.024], [x * 1.9, 0.42, 0.034], [x * 2.02, 0.29, 0.036]], { ...o, width: 0.03, thick: 0.014, blunt: 0.1 });
    lock(ctx, [[x * 2.55, 0.48, 0.026], [x * 2.6, 0.3, 0.034], [x * 2.68, 0.15, 0.026]], { ...o, width: 0.034, thick: 0.014, blunt: 0.1 });
  }
  lock(ctx, [[Math.PI, 0.5, 0.028], [Math.PI, 0.3, 0.034], [Math.PI, 0.12, 0.02]], { ...o, width: 0.036, thick: 0.014 });
} });

// ---------------------------------------------------------------- townspeople: each returns { color, make(ctx) }

/** Combed back into a bun; at = [up, back] of the bun in head units from the middle of the skull, r its size. */
export const combedBun = (color, { light, up = 0.05, back = 0.17, r = 0.06, fringe: f = [], pin = null } = {}) => ({ color, make(ctx) {
  const { m, B, level } = ctx, o = { color, light }, c = [0, m.chin + m.hh * 0.5 + up * m.hu, -back * m.hu];
  shell(ctx, { edge: EDGE, ...o, lift: 0.017, wave: 0.003 });
  bun(ctx, c, r, color, light);
  if (f.length) fringe(ctx, f, o);
  for (const x of [1, -1]) lock(ctx, [[x * 0.35, 0.86, 0.018], [x * 0.95, 0.66, 0.024], [x * 1.5, 0.5, 0.02]], { ...o, width: 0.036, thick: 0.011, blunt: 0.6 });
  if (pin && level < 2) B(strand([[-0.1 * m.hu, c[1] + 0.02, c[2]], [0.1 * m.hu, c[1] - 0.01, c[2]]], 0.006, 0.006, [0, 0, -1], pin, { sides: 4 }), 'head');
} });

/** Two bunches at the sides that swing on the bone `sway` (rig: around the head's long axis). */
export const twinTails = (color, { light, tie = '#e0503c' } = {}) => ({ color, make(ctx) {
  const { m, B, level } = ctx, o = { color, light }, hu = m.hu;
  shell(ctx, { edge: EDGE, ...o, lift: 0.019, wave: 0.0035 });
  fringe(ctx, [[0.5, 0.93, 0.78, 0.6, 0.036], [0.22, 0.95, 0.36, 0.6, 0.036], [-0.04, 0.95, -0.02, 0.61, 0.036], [-0.28, 0.95, -0.4, 0.6, 0.036], [-0.52, 0.93, -0.82, 0.59, 0.036]], o);
  for (const x of [1, -1]) {
    lock(ctx, [[x * 1.15, 0.66, 0.02], [x * 1.27, 0.42, 0.022], [x * 1.22, 0.22, 0.012]], { ...o, width: 0.02 });
    const y = m.chin + m.hh * 0.72, tail = (px, py, pz) => [x * px * hu, y + py * hu, pz * hu];
    if (level < 2) B(ball(tail(0.146, 0.012, -0.045), [0.02 * hu, 0.02 * hu, 0.02 * hu], tie, { sides: level ? 5 : 7, rings: 3 }), 'head');
    const line = [[0.15, 0.03, -0.047, 0.012, 0.014], [0.182, 0.026, -0.052, 0.034, 0.038], [0.206, -0.03, -0.056, 0.046, 0.05], [0.206, -0.1, -0.056, 0.044, 0.048], [0.19, -0.16, -0.05, 0.028, 0.03], [0.18, -0.2, -0.046, 0.004, 0.004]];
    const stations = line.filter((_, r) => !level || r % 2 === 0 || r === 5).reverse().map(([a, b, c, rx, rz]) => [...tail(a, b, c), rx * hu, rz * hu]);
    const dyed = ({ t, a }) => tone(mix(color, light ?? '#c08a5c', 0.25 * smoothstep(0.4, 0.8, t)), 0.9 + 0.12 * t - 0.1 * (Math.round(a * 1.6) % 2));
    B(tube(stations, dyed, { sides: [7, 5, 4][level] }), 'sway', (p) => smoothstep(0.02, -0.12, (p.y - y) / hu) * 0.6 + 0.4);
  }
} });

/** Straight hair cut at `len` (t of the head), with a fringe; ends turn in. */
export const bob = (color, { light, len = 0.05, part = 0.25, tips = 0.02, fringeAt = 0.6, short = 0 } = {}) => ({ color, make(ctx) {
  const o = { color, light, fall: 0.24 }, back = lerp(len, 0.2, short);
  shell(ctx, { edge: [[0, 0.72], [0.55, 0.7], [0.92, 0.62], [1.1, 0.3], [1.3, len + 0.05], [1.9, len], [Math.PI, back]], ...o, lift: (a, t) => 0.021 + 0.013 * smoothstep(0.7, 1.4, a) * smoothstep(0.75, 0.4, t) - 0.012 * smoothstep(0.2, 0.05, t), wave: 0.0035 });
  fringe(ctx, [[part + 0.02, 0.95, 0.92, fringeAt - 0.05, 0.04], [part - 0.05, 0.96, 0.5, fringeAt + 0.02, 0.036], [part - 0.12, 0.96, 0.08, fringeAt, 0.038], [part - 0.2, 0.96, -0.36, fringeAt + 0.01, 0.038], [part - 0.3, 0.95, -0.82, fringeAt - 0.05, 0.042]], o);
  for (const x of [1, -1]) lock(ctx, [[x * 1.05, 0.68, 0.024], [x * 1.12, 0.36, 0.034], [x * 1.02, len, tips]], { ...o, width: 0.034, thick: 0.014, blunt: 0.3 });
  for (const a of [1.7, 2.3, Math.PI, -2.3, -1.7]) lock(ctx, [[a, back + 0.32, 0.028], [a, back + 0.13, 0.036], [a, back - 0.07, 0.012]], { ...o, width: 0.042, thick: 0.013, blunt: 0.3 });
} });

/** Short hair: up = spikes standing up in front, side = parting. */
export const crop = (color, { light, spiky = 0, sweep = 0.4, edge = SHORT, lift = 0.018, long = 0 } = {}) => ({ color, make(ctx) {
  const o = { color, light };
  shell(ctx, { edge, ...o, lift, wave: 0.003 });
  if (spiky) for (const [a, t, w] of [[0.62, 0.8, 0.03], [0.3, 0.84, 0.034], [0, 0.86, 0.036], [-0.3, 0.84, 0.034], [-0.62, 0.8, 0.03], [0.2, 0.93, 0.03], [-0.2, 0.93, 0.03]]) lock(ctx, [[a, t - 0.08, 0.01], [a * 0.95, t, 0.03], [a * 0.8, t + 0.05, 0.03 + 0.045 * spiky]], { ...o, width: w, thick: 0.016, blunt: 0.2 });
  else fringe(ctx, [[0.5, 0.92, 0.5 + sweep, 0.6 - long, 0.034], [0.22, 0.95, 0.2 + sweep, 0.63 - long, 0.036], [-0.06, 0.95, -0.12 + sweep, 0.65 - long, 0.036], [-0.32, 0.94, -0.5 + sweep * 0.8, 0.64 - long, 0.036], [-0.58, 0.9, -0.9 + sweep * 0.4, 0.6 - long, 0.034]], o);
  for (const x of [1, -1]) {
    lock(ctx, [[x * 1.1, 0.7, 0.016], [x * 1.27, 0.5, 0.019], [x * 1.33, 0.36, 0.008]], { ...o, width: 0.024, thick: 0.011 });
    lock(ctx, [[x * 2.3, 0.5, 0.022], [x * 2.35, 0.32, 0.026], [x * 2.4, 0.2 - long, 0.016]], { ...o, width: 0.036 });
  }
} });

/** A perm: a shell under round curls; size of the curls in head units. */
export const perm = (color, { light, r = 0.058, low = 0.3 } = {}) => ({ color, make(ctx) {
  const { level } = ctx;
  shell(ctx, { edge: EDGE, color, light, rough: true, lift: [0.022, 0.03, 0.05][level] });
  const list = [];
  for (const [t, n, from] of [[0.83, 5, -1], [0.6, 5, 1.12], [0.42, 4, 1.35], [low - 0.05, 2, 2.3]]) {
    for (let i = 0; i < n; i++) { const a = from < 0 ? lerp(-Math.PI, Math.PI, (i + 0.5) / n) : lerp(from, TAU - from, i / (n - 1)); list.push([a, t + (i % 2 ? 0.02 : -0.02), r * (1 + 0.12 * ((i * 7 + n) % 3 - 1))]); }
  }
  list.push([0.9, 0.95, r * 1.1], [-0.9, 0.95, r * 1.1], [Math.PI, 0.93, r * 1.1], [0.42, 0.78, r], [-0.42, 0.79, r], [0.88, 0.7, r * 0.92], [-0.88, 0.7, r * 0.92]);
  curls(ctx, list, color, light);
} });

/** Hair only at the sides and behind, and a few strands over the top. */
export const balding = (color, { light } = {}) => ({ color, bald: true, make(ctx) {
  const { face, B, level, m } = ctx, n = [14, 9, 6][level];
  B(skin([0.2, 0.34, 0.5, 0.64, 0.7].filter((_, i) => !level || i % 2 === 0).map((t, r, all) => Array.from({ length: n + 1 }, (_, k) => {
    const a = lerp(1.28, TAU - 1.28, k / n), side = smoothstep(0.7, 0, Math.min(k, n - k) / n * 2), tt = lerp(t, 0.42 + (t - 0.42) * 0.5, side);
    return vert(face.at(a, tt, (r === all.length - 1 ? 0.002 : (0.02 + 0.006 * (k % 2)) * (1 - 0.85 * side)) * m.hu), tone(color, (k % 2 ? 0.9 : 1.03) - 0.1 * (t < 0.3)));
  })), { closed: false }), 'head');
  B(skin([0.8, 1].map((f, r) => Array.from({ length: level === 2 ? 6 : 10 }, (_, k, q = level === 2 ? 6 : 10) => vert(face.at((k / q) * TAU, r ? 0.99 : 0.83, 0.001), mix(ctx.s.skin, '#fff2dd', 0.15)))), { caps: [false, true] }), 'head');
  for (const a of [0.3, 0, -0.3]) lock(ctx, [[a + 2.6, 0.72, 0.01], [a * 2, 0.97, 0.012], [a * 1.5 - 0.5, 0.8, 0.004]], { color, light, width: 0.016, thick: 0.005 });
} });

/** Ponytail behind (under a cap when there is no fringe). */
export const ponytail = (color, { light, tie = '#f0803c', y = 0.62, len = 0.2, fringed = true } = {}) => ({ color, make(ctx) {
  const { m, B, level } = ctx, o = { color, light }, hu = m.hu, c = [0, m.chin + m.hh * y, -0.15 * hu];
  shell(ctx, { edge: EDGE, ...o, lift: 0.018, wave: 0.0035 });
  if (fringed) fringe(ctx, [[0.45, 0.92, 0.95, 0.52, 0.036], [0.2, 0.95, 0.5, 0.6, 0.036], [0, 0.95, 0.06, 0.61, 0.036], [-0.2, 0.95, -0.42, 0.6, 0.036], [-0.45, 0.92, -0.92, 0.54, 0.036]], o);
  for (const x of [1, -1]) lock(ctx, [[x * 1.12, 0.6, 0.02], [x * 1.22, 0.36, 0.022], [x * 1.12, 0.12, 0.012]], { ...o, width: 0.022, thick: 0.012, blunt: 0.15 });
  if (level < 2) B(ball([0, c[1], c[2] - 0.004], [0.022 * hu, 0.022 * hu, 0.018 * hu], tie, { sides: level ? 5 : 7, rings: 2 }), 'head');
  const q = len / 0.2;
  const line = [[0, 0], [0.012, -0.045], [-0.045 * q, -0.08], [-0.13 * q, -0.074], [-0.2 * q, -0.05]].filter((_, i) => level < 2 || i % 2 === 0).map(([dy, dz]) => [0, c[1] + dy, c[2] + dz]);
  const swell = (a, b) => (t) => (a + b * Math.sin(Math.min(1, t * 1.15 + 0.12) * Math.PI)) * hu;
  const dyed = (t, k) => tone(mix(color, light ?? '#c08a5c', 0.3 * smoothstep(0.1, 0.35, t) * smoothstep(0.7, 0.4, t)), 1 - 0.14 * k);
  B(strand(line, swell(0.012, 0.034), swell(0.01, 0.026), [0, 0.15, -1], dyed, { sides: [6, 4, 3][level] }), ctx.s.sway ? 'sway' : 'head');
} });
