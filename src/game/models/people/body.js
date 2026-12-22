// One person: measures and the body in modern clothes. face.js holds the head, hair.js the hair, wear.js and props.js the
// things people wear and carry, cast.js the specs. Looks towards +Z, left hand at +X, stands on y = 0.
//
// Cloth is made of folds, hems and thickness: every garment is a smooth shell with creases where the body bends it, and
// ends in a rolled edge. Its colour is painted from warm light (top) to a deep, saturated shade (creases, hem, inner sides).
import { Vector3 } from 'three';
import { merge } from '../../../modeler/index.js';
import { onBone } from '../../../assets/animals-kit.js';
import { CH, LID_GAIN, PROP_FIT, personRig } from './rig.js';
import { CLOTH, TAU, brick, clamp, color, lerp, made, mix, pad, roundBox, shade, skin, slip, smoothTable, smoothstep, strand, tone, tube, vert, wash } from './kit.js';
import { faceOf, head } from './face.js';

/** Size of a head against the measures in face.js: a little larger than life, so that faces read from afar. */
export const HEAD = 1.09;
const HANDS = 1.24;

/** Landmarks of a person in metres. height = crown with hair; all bodies keep about the same head. */
export function measure(s) {
  const hu = (s.head ?? 1) * HEAD, hh = 0.295 * hu, chin = s.height - 0.028 - hh, k = chin / 1.185, g = s.girth ?? 1, sh = (s.shoulder ?? 1) * 0.13 * k ** 0.7;
  const hipY = chin * 0.6, sy = chin * 0.912, splay = 0.15;
  const elbowY = sy - 0.212 * k, wristY = elbowY - 0.185 * k;
  const armX = (y) => sh + splay * (sy - y);
  const eyeY = chin + hh * (s.eyeAt ?? 0.4), eh = 0.0325 * hu * (s.eyes?.h ?? 1);
  const m = {
    k, g, hu, hh, chin, sh, splay, armX, wristY, fine: !!s.fine, // fine = a hero, seen close all the time
    hip: { x: 0.071 * k * (s.hips ?? 1), y: hipY }, waist: chin * 0.715, chest: chin * 0.76, knee: chin * 0.33, ankle: chin * 0.082,
    shoulder: { x: sh, y: sy, z: -0.005 }, elbow: { x: armX(elbowY), y: elbowY, z: -0.005 },
    hand: { x: armX(wristY - 0.055), y: wristY - 0.055, z: 0.004 },
    head: { y: chin, neck: chin + 0.02 }, eyeY, eh, sway: s.sway, long: (s.top?.hem ?? 1) < 0.45,
  };
  // What hangs from the left hand (props.js: hung) turns back as the elbow bends.
  if (s.hang) m.sway = { parent: 'elbowL', pivot: [m.hand.x, m.hand.y - 0.02, m.hand.z], axis: 'x', channel: CH.elbowL, gain: 1.2 };
  m.face = faceOf(s, m);
  const z = m.face.z(0.055 * hu, eyeY), r = (eh * 1.98) / LID_GAIN; // lids travel almost two half heights to close
  m.eye = {
    up: [0, eyeY + eh - 0.045 * hu, z - Math.sqrt(r * r - (0.045 * hu) ** 2)], laugh: [0, eyeY, 0],
    brow: [0, eyeY + 0.012 * hu, m.face.z(0.03 * hu, eyeY + eh * 1.9) + 0.006 * hu],
    mouth: [0, chin + hh * 0.165 + 0.03 * hu, m.face.z(0, chin + hh * 0.165) + 0.019 * hu],
  };
  return m;
}

/** The body under the clothes: rx, front, back, z per height. at(angle, y, lift) is the surface garments lie on. */
export function torsoOf(s, m) {
  const { k, g, chin, sh, hip, waist, shoulder } = m, b = s.belly ?? 1, c = s.chest ?? 1, t = s.top ?? {}, hem = t.hem ?? 0.565, flare = t.flare ?? 0.95, P = 2.35;
  const w = k ** 0.75 * g, d = k ** 0.75 * g ** 0.55, cinch = t.cinch ? 1 : 0;
  const rows = [ // y, half width, front, back
    [chin * hem, 0.152 * w * flare, 0.12 * d * flare, 0.126 * d * flare],
    [hip.y + 0.01, 0.143 * w * lerp(1, flare, 0.5), 0.109 * d * lerp(1, flare, 0.5), 0.114 * d * lerp(1, flare, 0.5)],
    [waist - 0.012, (0.126 - 0.004 * cinch) * w * lerp(1, b, 0.7), 0.1 * d * b, 0.087 * d],
    [chin * 0.8, (0.137 + 0.004 * cinch) * w * lerp(1, b, 0.3), 0.107 * d * lerp(c, b, 0.4), (0.093 + 0.004 * cinch) * d],
    [shoulder.y - 0.06 * k, sh * 1.0, 0.099 * d * c, 0.092 * d],
    [shoulder.y - 0.006, sh * 0.94, 0.083 * d, 0.084 * d],
    [shoulder.y + 0.026 * k, sh * 0.72, 0.068 * d, 0.074 * d],
    [chin * 0.968, 0.062 * w ** 0.5, 0.054 * d ** 0.5, 0.06 * d ** 0.5],
  ];
  const f = smoothTable(rows), e = 2 / P;
  return {
    rows, P,
    at(a, y, lift = 0) {
      const [rx, front, back] = f(y), si = Math.sin(a), co = Math.cos(a);
      return [Math.sign(si) * Math.abs(si) ** e * (rx + lift), y, Math.sign(co) * Math.abs(co) ** e * ((co > 0 ? front : back) + lift)];
    },
    radius: (y) => f(y)[0],
  };
}

/** Weight function of everything that lies on the torso: hips still, spine bends, shoulders twist, hem follows the legs. */
export const onTorso = (m, long = m.long) => (p) => {
  const { hip, waist, chest } = m;
  if (p.y < hip.y + 0.02 * m.k) {
    const side = p.x > -1e-4 ? 'L' : 'R', aside = smoothstep(0, 0.035, Math.abs(p.x)), down = smoothstep(hip.y + 0.02 * m.k, hip.y - (long ? 0.11 : 0.055) * m.k, p.y);
    if (!long) return [`leg${side}`, 0.97 * down * lerp(0.62, 1, aside)]; // the middle comes along as well, or it would hang between the legs of who sits
    // Skirts go all the way with the thighs, so that they lie on the lap; between the knees they sag a little.
    const fall = smoothstep(m.knee + 0.04, m.knee - 0.07, p.y);
    return fall ? [`knee${side}`, fall * lerp(0.5, 1, aside)] : [`leg${side}`, down * lerp(0.8, 1, aside)];
  }
  if (p.y < chest) return ['lean', smoothstep(hip.y + 0.02 * m.k, waist + 0.02, p.y)];
  return ['twist', smoothstep(chest, m.shoulder.y - 0.05 * m.k, p.y)];
};

const from0 = (a) => Math.min(a, TAU - a); // angle from the front, 0 .. pi

/**
 * Creases of a garment on the torso: metres inwards at an angle and a height. Every third column of the mesh is a valley.
 *   gather: how strongly the belt or the ribbing pleats it;  skirt: depth of the pleats at the hem
 */
export function creases(s, m, columns, hemY, { gather = 0.5, skirt = 0.5 } = {}) {
  const n = columns / 3, belt = m.waist - 0.012, { k } = m;
  const line = (a, y, a0, y0, a1, y1, w) => { // soft valley from one point to another, on both sides
    const x = (from0(a) - a0) * 0.13, h = y - y0, dx = (a1 - a0) * 0.13, dy = y1 - y0, t = clamp((x * dx + h * dy) / (dx * dx + dy * dy)), q = Math.hypot(x - dx * t, h - dy * t);
    return Math.exp(-((q / w) ** 2)) * Math.sin(Math.PI * clamp(0.12 + 0.76 * t));
  };
  return (a, y, col) => {
    const own = 0.65 + 0.35 * Math.sin(col * 2.3 + 1), valley = (col % 3 === 0 ? own : col % 3 === 1 ? -0.35 : 0) * smoothstep(0.2, 0.9, from0(a)), down = smoothstep(belt, hemY, y);
    let d = valley * (y > belt ? gather * 0.018 * Math.exp(-(((y - belt) / ((0.07 + 0.04 * own) * k)) ** 2)) : gather * 0.014 * (1 - down) + skirt * 0.02 * down);
    d += 0.007 * line(a, y, 1.25, m.shoulder.y - 0.085 * k, 0.6, m.waist + 0.075 * k, 0.026); // from the armpits down
    d += 0.008 * line(a, y, 2.0, m.shoulder.y - 0.09 * k, 2.75, m.waist + 0.07 * k, 0.026);
    return d * (n > 3 ? 1 : 0);
  };
}

function torso(s, m, B, level, T) {
  const t = s.top, sides = [m.fine ? 21 : 15, 12, 9][level], hemY = m.chin * (t.hem ?? 0.565), belt = m.waist - 0.012, { k } = m, what = t.surface ?? CLOTH;
  const fold = creases(s, m, sides, hemY, { gather: t.cinch ? 0.7 : t.gather ?? 0.35, skirt: t.pleats ?? (t.cinch ? 0.45 : 0.3) });
  const tail = T.tail = (a) => (t.tail ?? 0) * smoothstep(1.7, 2.6, from0(a)) + 0.012 * Math.cos(from0(a) * 2) * -0.5;
  const trimH = t.trimH ?? (t.rib ? 0.03 : 0.016), rim = t.rib ?? t.trim, up = m.shoulder.y;
  // y, lift, kind: 0 cloth, 1 trim, 2 lining
  const list = [[hemY + 0.05, -0.034, 2], [hemY + 0.004, -0.01, 2], [hemY - 0.001, 0, rim ? 1 : 0], [hemY + 0.004, 0.0025, rim ? 1 : 0], ...(rim ? [[hemY + trimH, 0.0025, 1], [hemY + trimH + 0.0015, 0, 0]] : [[hemY + 0.016, 0.001, 0]])];
  const inner = [lerp(hemY + 0.02, belt, 0.55), belt - 0.004, belt + 0.034 * k, belt + 0.08 * k, lerp(belt, up, 0.62), up - 0.06 * k, up - 0.014 * k, up + 0.024 * k];
  let mid = [inner, [inner[1], inner[3], inner[5], inner[7]], [belt, up - 0.05 * k, up + 0.03 * k]][level];
  if (t.rib && !level) mid = [hemY + trimH + 0.022, hemY + trimH + 0.055, ...mid.filter((y) => y > hemY + trimH + 0.075)];
  if (hemY < m.hip.y - 0.12) mid = [...(level === 2 ? [m.hip.y] : [lerp(hemY, m.hip.y, 0.33), lerp(hemY, m.hip.y, 0.7)]), ...mid];
  if (level) list.splice(0, list.length, [hemY + 0.03, -0.03, 2], ...(level === 1 && rim ? [[hemY, 0.002, 1], [hemY + trimH, 0.002, 1], [hemY + trimH + 0.001, 0.001, 0]] : [[hemY, 0.002, 0]]));
  // Cinched cloth is pulled up a little over the belt and falls over it.
  const blouse = (y, a) => (t.cinch && !level ? 0.03 * smoothstep(0.7, 1.7, from0(a)) * smoothstep(belt, belt + 0.03 * k, y) * smoothstep(belt + 0.15 * k, belt + 0.035 * k, y) : 0);
  // A ribbed hem holds a jacket together: the cloth swells above it and hangs over it.
  const swell = (y, a) => (t.rib && !level ? 0.024 * (0.45 + 0.55 * smoothstep(0.15, 0.7, from0(a))) * smoothstep(hemY + trimH - 0.002, hemY + trimH + 0.02, y) * smoothstep(hemY + trimH + 0.13 * k, hemY + trimH + 0.03, y) : 0), loose = (y, a) => blouse(y, a) + swell(y, a);
  T.puff = (a, y) => loose(y, a);
  for (const y of mid) if (y > hemY + 0.022) list.push([y, 0, 0]);
  for (const b of level < 2 ? t.breaks ?? [] : []) list.push([m.chin * b - 0.001, 0, 0], [m.chin * b + 0.001, 0, 0]); // rows on both sides of a change of colour
  const edge = list.filter((q) => q[0] <= hemY + 0.05 && (q[2] || q[0] <= hemY + 0.0165)), rest = list.filter((q) => !edge.includes(q)).sort((a, b) => a[0] - b[0]);
  const deep = (y) => (level === 1 ? 0.007 * smoothstep(m.hip.y, m.waist, y) * smoothstep(up + 0.02 * k, up - 0.05 * k, y) : 0); // the caster of the shadows lies below the folds of level 0
  const mesh = skin([...edge, ...rest].map(([y, lift, kind]) => Array.from({ length: sides }, (_, i) => {
    const a = (i / sides) * TAU, down = smoothstep(belt, hemY, y), d = level ? 0 : fold(a, y, i), y1 = y - tail(a) * down - (kind === 0 ? 0.55 * loose(y, a) : 0), p = new Vector3(...T.at(a, y, lift - deep(y) + (kind ? 0 : loose(y, a)) - d + tail(a) * down * 0.25));
    p.y = y1;
    if (p.z > 0) p.y += 0.014 * down * smoothstep(0.08, 0, Math.abs(p.x)); // the middle hangs while the sides ride on the legs
    if (kind === 2) return vert(p, shade(t.lining ?? t.color, lift < -0.02 ? 1 : 0.6));
    const under = smoothstep(0.72, 1, Math.abs(Math.sin(a))) * smoothstep(m.waist, up - 0.05, y) * smoothstep(up + 0.01, up - 0.05, y);
    const c = kind === 1 ? rim : t.paint ? t.paint({ a, y: level === 2 && t.breaks?.length === 2 ? 1 : y / m.chin, p }) : t.color; // no belt in the distance
    return vert(p, wash(c, 0.4 * smoothstep(up - 0.1 * k, up, y) - 0.42 * under - (t.cinch ? 0.12 : 0.3) * down - clamp(d * 46, -0.22, t.cinch ? 0.3 : 0.6) - (t.cinch ? 0.55 * Math.exp(-(((y - belt) / 0.014) ** 2)) : 0)));
  })).concat([[0.957, 0.0095, 0.35], [0.962, 0.004, 0.1], [0.945, -0.012, -0.9]].slice(0, level === 2 || m.fine ? 1 : 3).map(([y, l, w]) => Array.from({ length: sides }, (_, i) => { // a neckline with a rolled edge
    const a = (i / sides) * TAU, g = m.g ** 0.4;
    return vert([Math.sin(a) * (0.0625 + l) * g, m.chin * y, -0.008 + Math.cos(a) * (0.06 + l) * g], wash(t.neck ?? (t.paint ? t.paint({ a, y, p: new Vector3(0, m.chin * y, 0) }) : t.color), w));
  }))), { caps: [false, level === 2] });
  T.cloth = mesh.clone(); // what is printed on the garment lies on these very faces (wear.js: sprinkle)
  B(made(what, mesh), onTorso(m));
}

/** Paints whole faces, so that the edge is crisp: a stripe down the side x of a leg or sleeve. */
function stripe(mesh, color, x) {
  const n = new Vector3();
  if (color) for (const f of mesh.faces) if (f.v.length === 4 && f.areaNormal(n).setY(0).normalize().x * x > 0.9) f.col = tone(color, 1);
  return mesh;
}

/** Trousers (or shorts with bare legs) and shoes. */
function legs(s, m, B, level) {
  const { hip, knee, ankle, k, g } = m, L = s.legs, sides = [L.stripe ? 10 : 9, 7, 5][level], w = k ** 0.6 * (L.wide ?? 1) * g ** 0.6, crotch = hip.y - 0.045 * k, what = L.surface ?? CLOTH;
  const end = m.chin * (L.end ?? 0.098), bare = end > ankle + 0.06, calf = lerp(knee, end, 0.5), q = L.cuff ?? 1;
  const pel = [[0, hip.y + 0.03 * k, 0, 0.11 * w, 0.08 * w], [0, crotch, 0, 0.12 * w, 0.088 * w], [0, crotch - 0.03, 0, 0.07 * w, 0.06 * w]];
  const coat = shade(s.top?.color ?? L.color, 0.12); // who sits pushes hips and thighs out through the back of the shirt: there they are cloth of the shirt
  if (!level && !bare && !m.long) B(made(what, tube(pel.map(([x, y, z, a, b]) => [x, y, z, Math.min(a, 0.13 * k * g), b]), coat, { sides: 6, caps: [false, true] })), null);
  const soft = 0.05 * k, pale = 1 - 0.55 * smoothstep(0.45, 0.8, color(L.color).g); // painted shade looks like dirt on white trousers
  for (const [side, x] of [['L', 1], ['R', -1]]) {
    const bone = (p) => (p.y < knee + soft ? [`knee${side}`, smoothstep(knee + soft, knee - soft, p.y)] : [`leg${side}`, smoothstep(hip.y + 0.05 * k, hip.y - 0.02 * k, p.y)]);
    const X = (y) => x * (hip.x + (hip.y - y) * 0.036), row = (y, r, rz = r * 1.06, z = 0, i = 0) => [X(y), y, z, r * w, rz * w, rz * w, i];
    // Heavy thighs, a soft knee, cloth that piles up over the cuff.
    const st = [row(hip.y + 0.035 * k, 0.052, 0.062), row(crotch, 0.079, 0.086), row(lerp(crotch, knee, 0.45), 0.0755, 0.081, 0.002), row(knee + 0.052 * k, 0.067, 0.073, 0.007), row(knee + 0.018 * k, 0.0645, 0.071, 0.009), row(knee - 0.018 * k, 0.062, 0.068, 0.006), row(calf, 0.0585, 0.066, 0.002),
      ...(bare ? [] : [row(end + 0.062 * k, 0.056 * q, 0.062 * q, 0.003), row(end + 0.036 * k, 0.0595 * q, 0.065 * q, 0.004), row(end + 0.014 * k, 0.055 * q, 0.06 * q, 0.004), row(end + 0.004, 0.047 * q, 0.051 * q)])];
    if (bare) st.splice(0, st.length, ...st.filter((r) => r[1] > end + 0.02), row(end + 0.012, 0.069 * q * (end > knee ? 1.06 : 1), 0.076 * q * (end > knee ? 1.06 : 1)), row(end, 0.066 * q * (end > knee ? 1.06 : 1), 0.073 * q * (end > knee ? 1.06 : 1)), row(end + 0.006, 0.056 * q, 0.063 * q));
    if (m.long && !level && !bare) st.splice(0, 3, st[1]);
    const use = level === 1 ? st.filter((_, i) => (bare ? i % 2 === 0 || i === st.length - 1 : [1, 3, 5, 6, 8, 10].includes(i) || i === 0)) : level === 2 ? [st[0], ...(bare || m.long ? [] : [st[1]]), st[Math.floor(st.length / 2)], bare ? st[st.length - 1] : row(ankle - 0.01, 0.056, 0.06)] : st;
    if (level === 1) for (const r of use) if (r[1] >= crotch - 0.001) for (const i of [3, 4, 5]) r[i] *= 0.88; // the plain shirt of level 1 has no room to spare
    const crease = (p, a) => { // the cloth breaks at the knee, more behind than in front, and piles up over the cuff; the rings lean
      const e = (p.y - knee) / k + 0.008 * Math.sin(a + x), g = (p.y - end) / k - 0.036;
      return 0.0052 * Math.cos((e - 0.018) * 90) * Math.exp(-(((e - 0.015) / 0.05) ** 2)) * (0.7 - 0.3 * Math.cos(a)) + (bare ? 0 : 0.0045 * Math.cos(g * 135) * Math.exp(-((g / 0.035) ** 2)) * (0.85 + 0.35 * Math.cos(a + x * 0.8)));
    }, around = (p) => Math.atan2(p.x - X(p.y), p.z);
    const leg = tube(use, ({ p, s: si, f, i }) => {
      if (!bare && !m.long && p.z < 0 && p.y > crotch - 0.004) return coat;
      const top = L.dust && p.y < end + 0.05 ? L.dust : L.color, d = level ? 0 : crease(p, around(p));
      return wash(top, 0.3 * smoothstep(0.1, 1, si * x) - pale * (0.42 * smoothstep(0.1, -0.9, si * x) + 0.22 * smoothstep(knee, end, p.y) - clamp(d * 62, -0.4, 0.3)) - pale * 0.4 * smoothstep(crotch - 0.03, crotch + 0.02, p.y) * (p.y > crotch - 0.03 ? 1 : 0));
    }, { sides, p: 2.15, turn: level === 1 ? 0 : 0.5, caps: [bare || level === 2, true], shape: level ? null : (p, f) => { const d = crease(p, f.a) * (f.i ? 1 : 0); p.x += f.s * d; p.z += f.c * d; } });
    B(made(what, stripe(leg, level < 2 && L.stripe, x)), bone);
    if (!bare && !level) { // ribbed cuff with thickness
      const y = end, c = L.cuffColor ?? shade(L.color, 0.3);
      B(made(what, tube([row(y + 0.012 * k, 0.051 * q, 0.055 * q), row(y - 0.012 * k, 0.052 * q, 0.056 * q), row(y - 0.018 * k, 0.046 * q, 0.049 * q), row(y - 0.01 * k, 0.038 * q, 0.041 * q)], ({ i }) => (i > 2 ? shade(c, 0.8) : wash(c, [0.25, 0, -0.35][i])), { sides, p: 2.15, turn: 0.5, caps: [false, false] })), `knee${side}`);
    }
    if (L.cargo && level < 2) { // flap pockets on the outer thigh
      const y = lerp(crotch, knee, 0.5), on = (y0) => (u, v, l) => { const a = x * (1.45 + 0) + u / 0.075, r = 0.0735 * w + l; return [X(y0 + v) + Math.sin(a) * r, y0 + v, Math.cos(a) * r * 1.08]; };
      B(made(what, pad(on(y - 0.012), slip(0.076, 0.084, level ? 6 : 8), (r) => wash(L.color, [-0.7, 0.1, 0.12, 0][r]), { h: 0.011, bevel: 0.007 })), `leg${side}`);
      if (!level) {
        B(made(what, pad(on(y + 0.026), slip(0.084, 0.032, 8), (r) => wash(L.color, [-0.75, 0.35, 0.28, 0.2][r]), { h: 0.017, bevel: 0.006, seat: 0.009 })), `leg${side}`);
      }
    }
    if (bare) {
      const c = s.skin, knees = mix(c, s.blush ?? '#f2705a', 0.28), r = k ** 0.5 * g ** 0.4;
      const low = [[end + 0.03, 0.049, 0.052, 0], ...(end > knee ? [[knee + 0.03 * k, 0.046, 0.049, 0], [knee, 0.045, 0.05, 0.004], [knee - 0.035 * k, 0.041, 0.045, 0]] : []), [lerp(knee, ankle, 0.35), 0.043, 0.05, -0.008], [lerp(knee, ankle, 0.7), 0.034, 0.039, -0.005], [ankle, 0.029, 0.033, 0], [ankle - 0.035, 0.03, 0.034, 0]].filter((q) => q[0] <= end + 0.031);
      const pick = level ? low.filter((_, i) => i === 0 || i === low.length - 1 || (level === 1 && i % 2 === 0)) : low;
      B(made('skin', tube(pick.map(([y, a, b, z]) => [X(y), y, z, a * r, b * r]), ({ p, c: co, s: si }) => mix(mix(c, knees, Math.exp(-(((p.y - knee) / 0.035) ** 2)) * smoothstep(0, 0.6, co)), shade(c, 0.5), 0.6 * smoothstep(0.2, -1, si * x) + 0.4 * smoothstep(end - 0.02, end + 0.02, p.y)), { sides: [10, 5, 4][level], caps: [false, false] })), bone);
    }
    const sock = s.shoes.sock;
    if (level < 2 && (!bare || sock)) B(made(CLOTH, tube([bare ? [X(ankle), ankle + 0.058, 0, 0.0375 * k ** 0.4, 0.044 * k ** 0.4] : [X(end), Math.max(end, ankle) + 0.02, 0, 0.036 * k ** 0.5, 0.039 * k ** 0.5], ...(bare ? [[X(ankle), ankle + 0.052, -0.001, 0.0395 * k ** 0.4, 0.046 * k ** 0.4]] : []), [X(ankle), ankle - 0.035, 0, 0.033, 0.037]], ({ t: u }) => shade(sock ?? s.skin, bare ? 0.3 * u : 0.5 - 0.3 * u), { sides: level ? 4 : m.fine ? 6 : 5, caps: [false, false] })), bone);
    shoe(s, m, B, level, X(ankle), x, `knee${side}`);
  }
}

/** A shoe: thick sole with a bumper, round toe, tongue and laces; `clog` = open at the heel, `flat` = a cloth slipper. */
function shoe(s, m, B, level, x, side, bone) {
  const q = s.shoes, h = q.h ?? 1, z0 = 0.012, len = (q.len ?? 1) * 0.128 * m.k ** 0.4, back = 0.068, wid = 0.055 * (q.wide ?? 1) * m.k ** 0.3, sole = 0.031 * h * (q.thick ?? 1), sides = [10, 8, 5][level], p = 2.25;
  const what = q.surface ?? 'leather', turn = (mesh) => { for (const v of mesh.verts()) v.p.y += 0.012 * smoothstep(z0 + len * 0.45, z0 + len, v.p.z); return mesh.translate(-x, 0, 0).rotateY(side * 0.2).translate(x, 0, 0); };
  const t = (y, a, f, b, dz = 0) => [x, y, z0 + dz, wid * a, len * f, back * b];
  if (level < 2) B(made('rubber', turn(tube([t(0, 0.88, 0.92, 0.9), t(sole * 0.45, 1.07, 1.035, 1.06), t(sole, 1.0, 0.98, 1.0)], ({ i, t: u }) => wash(q.sole, i === 0 ? -0.6 : u < 0.5 ? -0.12 : 0.2), { sides, p, caps: [!level && false, false] }))), bone);
  const y0 = level === 2 ? 0 : sole - 0.003, H = q.flat ? 0.74 : 1;
  const upper = (q.clog
    ? [[0, 1, 0.97, 0.96], [0.022, 1.02, 0.96, 0.95], [0.043, 0.95, 0.84, 0.8], [0.058, 0.74, 0.6, 0.5]]
    : [[0, 1.0, 0.97, 1.0], [0.024, 1.02, 0.955, 1.02], [0.042, 0.95, 0.81, 0.99], [0.06, 0.84, 0.57, 0.95], [0.082, 0.74, 0.4, 0.9]]).map(([y, a, f, b]) => [y * H, a, f, b]);
  const top = upper[upper.length - 1], paint = ({ c, s: si, i, p: at }) => {
    const toe = at.z > z0 + len * 0.55, col = q.toe && toe ? q.toe : q.heel && c < -0.62 ? q.heel : q.color;
    return wash(col, 0.25 * smoothstep(0.02, 0.05, at.y - y0) * c - 0.45 * smoothstep(0.02, 0, at.y - y0) - 0.15 * Math.abs(si));
  };
  const pick = level === 2 ? [upper[0], upper[2], top] : level ? [upper[0], upper[2], upper[3], top] : upper;
  B(made(what, turn(tube([...pick.map((r) => t(y0 + r[0], ...r.slice(1))), ...(level ? [] : [t(y0 + top[0] + 0.002, top[1] - 0.13, top[2] - 0.09, top[3] - 0.13)])], (f) => (f.i >= pick.length ? shade(q.sock ?? q.color, q.sock ? 0.2 : 1) : paint(f)), { sides, p, caps: [false, true] }))), bone);
  if (level || q.clog || q.flat) return;
  // Laces over the instep.
  const front = smoothTable(upper.map(([y, , f]) => [y, f]));
  for (const [i, y] of ([0.047, 0.065]).entries()) {
    const z = z0 + len * front(y)[0], w = 0.022 - i * 0.002;
    B(made(CLOTH, turn(strand([[x - w, y0 + y - 0.003, z - 0.008], [x, y0 + y + 0.004, z + 0.005], [x + w, y0 + y - 0.003, z - 0.008]], 0.0052, 0.0038, [0, 0.7, 0.7], q.lace ?? '#fffdf6', { sides: 3, caps: [false, false] }))), bone);
  }
}

/** Hems that turn inside out have as much surface within as without: the first ring of faces, which is outside, decides. */
function facing(mesh, [x, , z]) {
  const n = new Vector3(), c = new Vector3();
  let sum = 0;
  for (const f of mesh.faces.slice(0, 5)) { f.areaNormal(n); f.center(c); sum += n.x * (c.x - x) + n.z * (c.z - z); }
  return sum < 0 ? mesh.flip(true) : mesh;
}

/** Sleeves, bare arms and hands. kinds: long | short | rolled | wide. */
function arms(s, m, B, level) {
  const { shoulder, elbow, k, g, wristY, armX } = m, top = s.top, w = k ** 0.7 * g ** 0.5 * (s.arms ?? 1), what = top.surface ?? CLOTH;
  const S = shoulder.y, E = elbow.y, W = wristY, half = lerp(E, W, 0.5);
  for (const [side, x] of [['L', 1], ['R', -1]]) {
    const kind = top[`sleeve${side}`] ?? top.sleeve ?? 'long', col = top.sleeveColor ?? top.color, elb = `elbow${side}`, up = side === 'R' ? 'outR' : 'armL', soft = 0.045 * k, wide = kind === 'wide';
    const sides = [wide ? (m.fine ? 12 : 10) : top.stripe || m.fine ? 10 : 9, wide ? 8 : 7, 5][level], turn = level === 1 && !wide ? 0 : 0.5;
    const bone = (p) => (p.y < E + soft ? [elb, smoothstep(E + soft, E - soft, p.y)] : [up, 1]);
    const X = (y) => x * armX(y), at = (y, r, rz = r * 1.06, z = -0.005, dx = 0) => [X(y) + x * dx, y, z, r * w, rz * w];
    // The inside of the elbow crumples, the rest of the sleeve twists a little.
    const crease = (y, a) => { const e = (y - E) / k; return 0.0052 * k * Math.sin(e * 150 + 0.4 * Math.sin(a)) * Math.exp(-((e / 0.05) ** 2)) * (0.65 + 0.35 * Math.cos(a)) * (wide ? 0.8 : 1) + 0.003 * Math.sin(2 * a + y * 34 + x) * smoothstep(S, S - 0.08, y); };
    const sag = m.fine ? 0.0125 : 0.0085, drop = (y) => (wide ? smoothstep(E + 0.02, W, y) : 0);
    const shape = level ? (p, f) => { p.y -= 0.022 * drop(p.y) * Math.max(0, -f.c); } : (p, f) => {
      const d = (f.i > 1 ? crease(p.y, f.a) : 0) + sag * drop(p.y) * Math.cos(4 * f.a + 0.7);
      p.x += f.s * d; p.z += f.c * d; p.y -= 0.022 * drop(p.y) * Math.max(0, -f.c);
    };
    const sleeve = ({ p, a, s: si }) => wash(col, 0.42 * smoothstep(S - 0.07, S + 0.01, p.y) + 0.12 * si * x - 0.4 * smoothstep(0.1, -1, si * x) - 0.12 * smoothstep(E, W, p.y) + (level ? 0 : clamp((crease(p.y, a) + sag * drop(p.y) * Math.cos(4 * a + 0.7)) * 40, -0.3, 0.14)));
    const cap = [at(S + 0.03 * k, 0.014, 0.03, -0.006, -0.056), at(S + 0.016 * k, 0.041, 0.048, -0.006, -0.034), at(S - 0.012 * k, 0.0555, 0.061, -0.006, -0.0145), at(S - 0.05 * k, 0.0585, 0.065, -0.005, -0.004), at(S - 0.1 * k, 0.056, 0.061)];
    const start = level === 2 ? [cap[1], cap[3]] : level ? [cap[0], cap[2], cap[4]] : m.fine ? cap : cap.slice(0, 4), bend = m.fine ? [0.0314, 0.0105, -0.0105, -0.0314] : [0.0314, 0.0105, -0.0105], tubeOf = (rows, paint, o = {}) => B(made(what, facing(tube(rows, paint, { sides, turn, ...o }), rows[0])), bone);
    let cut; // where the sleeve ends
    if (level === 2) { // one plain tube for every kind
      cut = kind === 'short' ? lerp(S, E, 0.72) : kind === 'rolled' ? E : W;
      tubeOf([...start, at(cut, wide ? 0.074 : 0.052, wide ? 0.098 : 0.056, wide ? -0.035 : -0.005)], (f) => (f.i > 1 && top.cuff ? mix(sleeve(f), top.cuff, 0.4) : sleeve(f)));
    } else if (wide) {
      cut = W - 0.004;
      const y2 = lerp(E, W, 0.45), band = top.trim, h = 0.03 * k;
      tubeOf([...start, ...(level ? [] : bend.slice(0, 2).map((d) => at(E + d * k, 0.0575, 0.066, -0.008))), at(E - 0.02 * k, 0.0595, 0.071, -0.014), at(y2, 0.066, 0.085, -0.026), at(W + h, 0.074, 0.101, -0.04)], sleeve, { shape, caps: [false, false] });
      const edge = band ?? col, rim = [at(W + h + 0.002, 0.0735, 0.1005, -0.04), at(W + h, 0.077, 0.1045, -0.0405), at(W + 0.003, 0.08, 0.1085, -0.044), at(cut, 0.0775, 0.1055, -0.0445), at(W + 0.004, level ? 0.056 : 0.0715, level ? 0.083 : 0.099, -0.044), at(W + h, 0.067, 0.094, -0.04), at(y2, 0.044, 0.05, -0.014)].filter((_, i) => !level || i % 2 === 0 || i === 3);
      tubeOf(rim, ({ i, s: si }) => { const j = level ? [0, 2, 3, 4, 6][i] : i; return j < 4 ? wash(edge, [-0.3, 0.3, 0.05, -0.2][j] - 0.25 * smoothstep(0, -1, si * x)) : shade(top.lining ?? col, [0.12, 0.35, 0.9][j - 4]); }, { shape, caps: [false, true] });
    } else if (kind === 'short') {
      cut = lerp(S, E, 0.74);
      tubeOf([...start, at(lerp(S, E, 0.62), 0.058, 0.063), at(cut + 0.006, 0.0615, 0.0665), at(cut, 0.0595, 0.0645), at(cut + 0.006, 0.052, 0.057)], (f) => (f.i >= start.length + 3 ? shade(col, 0.8) : sleeve(f)), { shape });
    } else if (kind === 'rolled') {
      cut = E + 0.004;
      const c = top.lining ?? col, rolls = level ? [[0.066, 0.055], [0.046, 0.068], [0.012, 0.068], [0, 0.052]] : [[0.07, 0.055], [0.06, 0.0665], [0.038, 0.0638], [0.026, 0.0685], [0.003, 0.0645], [-0.003, 0.052]];
      tubeOf([...start, at(E + 0.06 * k, 0.0555, 0.0605)], sleeve, { shape, caps: [true, false] });
      tubeOf(rolls.map(([d, r]) => at(E + d * k, r, r * 1.07)), ({ i, s: si }) => wash(c, (level ? [-0.4, 0.2, 0.1, -0.7] : [-0.45, 0.25, -0.5, 0.25, -0.05, -0.8])[i] - 0.25 * smoothstep(0.1, -1, si * x)), { caps: [false, true] });
    } else {
      cut = W + 0.004;
      const cuff = top.cuff ?? shade(col, 0.25), body = tube([...start, ...(level ? [at(E + 0.012 * k, 0.047)] : bend.map((d) => at(E + d * k, 0.0525))), ...(level || !m.fine ? [] : [at(half, 0.0485)]), at(W + 0.05 * k, 0.0515, 0.0545), at(W + 0.028 * k, 0.043)], sleeve, { sides, turn, shape: level ? null : shape, caps: [true, false] });
      B(made(what, stripe(body, level < 2 && top.stripe, x)), bone);
      tubeOf((level ? [[0.032, 0.046], [0.002, 0.045]] : [[0.034, 0.0465], [0.006, 0.047], [0, 0.042], [0.006, 0.033]]).map(([d, r]) => at(W + d * k, r)), ({ i, s: si }) => wash(cuff, (level ? [0.1, -0.1] : [0.2, 0.05, -0.35, -1])[i] - 0.2 * smoothstep(0.1, -1, si * x)), { caps: [false, level > 0] });
    }
    // Bare arm under a short or rolled sleeve, or just the wrist.
    const bareArm = ({ s: si, p }) => mix(mix(s.skin, s.blush ?? '#f2705a', 0.2 * Math.exp(-(((p.y - E) / 0.03) ** 2))), shade(s.skin, 0.5), 0.55 * smoothstep(0.2, -1, si * x) + 0.35 * smoothstep(cut - 0.03, cut + 0.01, p.y));
    if (cut > E - 0.1) B(made('skin', tube([at(cut + 0.03, 0.04, 0.042), ...(level === 2 ? [] : [...(cut > E + 0.03 ? [at(E + 0.012, 0.0385, 0.041)] : []), at(E - 0.032 * k, 0.0405, 0.044), at(lerp(E, W, 0.62), 0.0355, 0.039)]), at(W - 0.005, 0.027, 0.031)], bareArm, { sides: [10, 5, 4][level], caps: [false, false] })), bone);
    hand(s, m, B, level, X(W), x, elb, s.busy && side === 'L' ? (s.hang ? 1.75 : 1.35) : 0.42);
  }
}

/** Hand hanging down, palm inwards: palm, four fingers curled by `curl`, thumb in front. Knuckles and tips are warmer. */
function hand(s, m, B, level, x0, x, bone, curl) {
  const y = m.wristY, w = (s.hands ?? 1) * HANDS, c = s.skin, warm = mix(c, s.blush ?? '#f2705a', 0.3), dim = shade(c, 0.45), X = (d) => x0 + x * d;
  if (level === 2) { B(made('skin', tube([[X(0), y + 0.02, 0, 0.026, 0.03], [X(0), y - 0.045, 0.004, 0.026 * w, 0.038 * w], [X(-0.012), y - 0.1 * w, 0.006, 0.016 * w, 0.028 * w]], c, { sides: 4, caps: [false, true] })), bone); return; }
  const st = [[X(0), y + 0.014, 0, 0.022, 0.027], ...(m.fine ? [[X(0.001), y - 0.008, 0.001, 0.0225 * w, 0.0275 * w]] : []), [X(0.003), y - 0.03 * w, 0.002, 0.0225 * w, 0.0375 * w], [X(0.002), y - 0.052 * w, 0.002, 0.0195 * w, 0.0385 * w]];
  const paint = ({ s: si, t }) => mix(mix(c, warm, 0.6 * t), dim, 0.7 * smoothstep(0.1, -1, si * x));
  if (level) {
    B(made('skin', tube([st[0], st[st.length - 2], [X(-0.012 * curl), y - 0.082 * w, 0.004, 0.02 * w, 0.036 * w], [X(-0.03 * curl), y - 0.108 * w + 0.03 * curl, 0.004, 0.013 * w, 0.026 * w]], paint, { sides: 6, p: 2.4, caps: [false, true] })), bone);
  } else {
    B(made('skin', tube([...st, [X(0), y - 0.064 * w, 0.002, 0.012 * w, 0.032 * w]], paint, { sides: m.fine ? 8 : 7, p: 2.4, caps: [false, true] })), bone);
    for (const [i, [z, l]] of [[0.0275, 0.9], [0.0095, 1], [-0.0085, 0.95], [-0.0255, 0.78]].entries()) {
      const pts = [[X(0.002), y - 0.046 * w, z * w]], r = (0.0098 - 0.0006 * i) * w;
      let a = curl * 0.35 + 0.05 * i * curl;
      for (const d of [0.036, 0.026]) { const q = pts[pts.length - 1]; pts.push([q[0] - x * Math.sin(a) * d * l * w, q[1] - Math.cos(a) * d * l * w, q[2] * 0.985]); a += curl * 0.75; }
      B(made('skin', strand(pts, (t) => r * (t > 0.99 ? 0.55 : 1 - 0.12 * t), (t) => r * (t > 0.99 ? 0.55 : 1 - 0.12 * t), [x, 0, 0], (t) => mix(mix(c, warm, 0.35 + 0.65 * t), dim, 0.12), { sides: 4, caps: [false, true] })), bone);
    }
  }
  const grip = smoothstep(0.8, 1.3, curl), thumb = [[X(0), y - 0.008 * w, 0.014 * w], [X(-0.007), y - 0.028 * w, 0.035 * w], [X(-0.013 - 0.012 * grip), y - 0.048 * w, 0.044 * w], [X(-0.02 - 0.022 * grip), y - 0.066 * w, 0.043 * w]];
  B(made('skin', strand(level || !m.fine ? [thumb[0], thumb[1], thumb[3]] : thumb, (t) => (t > 0.99 ? 0.007 : 0.0118) * w, (t) => (t > 0.99 ? 0.007 : 0.0118) * w, [x, 0, 0.3], (t) => mix(c, warm, 0.2 + 0.6 * t), { sides: level ? 3 : 4, caps: [false, true] })), bone);
}

/** Brush and phone that come out of the right hand (rig.js). */
function hidden(s, m, B, level) {
  if (level) return;
  const [hx, hy, hz] = [-m.hand.x, m.hand.y, m.hand.z];
  const put = (mesh, name) => {
    const { size, weight } = PROP_FIT[name];
    mesh.translate(-hx, -hy, -hz).scale(size).translate(hx, hy, hz);
    B(mesh, 'keep', weight);
  };
  // The hand points down in the model. The brush lies across it: tip towards -z and down, tail towards the thumb.
  const d = new Vector3(0.12, -0.42, -0.9).normalize(), at = (l, y = 0) => [hx + 0.006 + d.x * l, hy - 0.022 + d.y * l + y, hz + 0.012 + d.z * l];
  // The heroes' brush ends in the seal: a small red stone, so that one tool draws the talisman and stamps it.
  const w = s.fine ? [0.019, 0.019, 0.0088, 0.0088] : [0.0088, 0.0088, 0.0088], shaft = (t) => w[Math.round(t * (w.length - 1))];
  put(made('wood', strand(s.fine ? [at(-0.155), at(-0.115), at(-0.108), at(0.075)] : [at(-0.13), at(0.055), at(0.075)], shaft, shaft, [1, 0, 0], (t) => (s.fine ? (t < 0.5 ? '#c8402f' : '#8a5a34') : t < 0.7 ? '#b9502f' : '#8a5a34'), { sides: 4 })), 'brush');
  put(made('velvet', strand([at(0.07), at(0.1), at(0.125), at(0.158)], (t) => [0.009, 0.0155, 0.012, 0.0012][Math.round(t * 3)], (t) => [0.009, 0.0155, 0.012, 0.0012][Math.round(t * 3)], [1, 0, 0], (t) => (t > 0.4 ? '#d2452f' : '#f6ecd8'), { sides: 5, caps: [false, false] })), 'brush');
  put(made('paint', roundBox([hx + 0.028, hy - 0.035, hz + 0.004], [0.012, 0.15, 0.074], s.phone ?? '#2f3a44', { sides: 6, rings: 3, p: 9 })), 'phone');
  put(made('glass', brick([hx + 0.0215, hy - 0.035, hz + 0.004], [0.002, 0.134, 0.064], '#9fd4e6')), 'phone');
}

/**
 * The lighter levels also cast the shadows that fall on level 0 (world/wildlifeRender.js). Wherever such a coarse surface
 * stood out of the fine one it would draw dark, ragged smudges on faces, hair and clothes: so it lies a little inside.
 */
function sink(mesh, d) {
  const n = mesh.vertexNormals();
  for (const v of mesh.verts()) v.p.addScaledVector(n[v.i], -d);
}

/** Builds a person: { mesh, rig }. */
export function person(s, level) {
  const m = measure(s), rig = personRig(m), parts = [], T = torsoOf(s, m);
  const B = (mesh, bone, weight = 1) => { if (level) sink(mesh, [0, 0.0055, 0.0065][level] * m.k ** 0.5); parts.push(onBone(rig, mesh, bone, weight)); return mesh; };
  const ctx = { s, m, B, level, T, face: m.face, torso: onTorso(m) };
  head(s, m, B, level);
  s.hair.make(ctx);
  torso(s, m, B, level, T);
  arms(s, m, B, level);
  legs(s, m, B, level);
  hidden(s, m, B, level);
  for (const wear of s.wear ?? []) wear(ctx);
  return { mesh: merge(...parts), rig };
}
