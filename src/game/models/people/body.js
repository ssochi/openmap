// One person: measures, head with a face that moves, body in modern clothes. cast.js holds the specs, hair.js and
// wear.js the hair and the things people wear and carry. Looks towards +Z, left hand at +X, stands on y = 0.
import { Vector3 } from 'three';
import { merge } from '../../../modeler/index.js';
import { onBone } from '../../../assets/animals-kit.js';
import { CH, LID_ENDS, LID_GAIN, PROP_FIT, personRig } from './rig.js';
import { TAU, ball, brick, lerp, mix, oval, patch, skin, smoothstep, strand, table, tone, tube, vert } from './kit.js';

/** Landmarks of a person in metres. height = crown with hair; all bodies keep about the same head. */
export function measure(s) {
  const hu = s.head ?? 1, hh = 0.295 * hu, chin = s.height - 0.028 - hh, k = chin / 1.185, g = s.girth ?? 1, sh = (s.shoulder ?? 1) * 0.132 * k ** 0.8;
  const hipY = chin * 0.6, sy = chin * 0.915, splay = 0.13;
  const elbowY = sy - 0.215 * k, wristY = elbowY - 0.19 * k;
  const armX = (y) => sh + splay * (sy - y);
  const eyeY = chin + hh * (s.eyeAt ?? 0.4), eh = 0.031 * hu * (s.eyes?.h ?? 1);
  const m = {
    k, g, hu, hh, chin, sh, splay, armX, wristY, fine: !!s.fine, // fine = a hero, seen close all the time
    hip: { x: 0.068 * k * (s.hips ?? 1), y: hipY }, waist: chin * 0.715, chest: chin * 0.76, knee: chin * 0.33, ankle: chin * 0.082,
    shoulder: { x: sh, y: sy, z: -0.005 }, elbow: { x: armX(elbowY), y: elbowY, z: -0.005 },
    hand: { x: armX(wristY - 0.055), y: wristY - 0.055, z: 0.004 },
    head: { y: chin, neck: chin + 0.02 }, eyeY, eh, sway: s.sway, long: (s.top?.hem ?? 1) < 0.45,
  };
  // What hangs from the left hand (wear.js: hung) turns back as the elbow bends.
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

/** The surface of the head: at(angle, t 0 chin .. 1 crown, lift) and, for things on the face, z(x, y). */
function faceOf(s, m) {
  const { hu, hh, chin } = m, jaw = s.jaw ?? 1, cheek = s.cheek ?? 1, P = 2.3;
  const rows = [ // t, half width, depth in front, depth behind
    [0, 0.03 * jaw, 0.07, 0.012], [0.05, 0.062 * jaw, 0.094, 0.034], [0.14, 0.091 * jaw, 0.107, 0.062], [0.27, 0.114 * cheek, 0.1165, 0.092],
    [0.56, 0.126, 0.119, 0.13], [0.7, 0.124, 0.116, 0.135], [0.84, 0.106, 0.096, 0.122], [0.94, 0.069, 0.062, 0.08], [1, 0.002, 0.002, 0.002],
  ].map((r) => r.map((v, i) => (i ? v * hu : v)));
  const f = table(rows), c = new Vector3(0, chin + hh * 0.5, 0);
  return {
    rows, P, c,
    at(a, t, lift = 0) {
      const [w, front, back] = f(t), si = Math.sin(a), co = Math.cos(a), e = 2 / P;
      const p = new Vector3(Math.sign(si) * Math.abs(si) ** e * w, chin + t * hh, Math.sign(co) * Math.abs(co) ** e * (co > 0 ? front : back));
      return lift ? p.sub(c).multiplyScalar(1 + lift / (0.135 * hu)).add(c) : p;
    },
    z(x, y) {
      const [w, front] = f((y - chin) / hh);
      return front * Math.max(0, 1 - Math.min(1, Math.abs(x / w)) ** P) ** (1 / P);
    },
    /** Smooth normal of a skull that is flatter in front: no creases in the toon bands. */
    normal: (p) => new Vector3(p.x * 0.85, (p.y - c.y) * 0.5, p.z + 0.02).normalize(),
  };
}

const DARK = '#2b1d1c';

/** Head skin, ears, nose, eyes, lids, brows and mouth. */
function head(s, m, B, level) {
  const { face, hu, hh, chin, eyeY, eh } = m, skinCol = s.skin, warm = mix(skinCol, '#e8795e', 0.32), shade = mix(skinCol, '#a4553f', 0.35);
  const sides = [m.fine ? 20 : 16, m.fine ? 12 : 10, 7][level], all = [[0, 1, 2, 3, 4, 5, 6, 7], [0, 2, 4, 5, 6, 7], [0, 2, 4, 6, 7]][level], rows = s.hair.bald ? all : all.filter((i) => i < 6);
  const skull = skin(rows.map((i) => Array.from({ length: sides }, (_, k) => {
    const a = (k / sides) * TAU, v = vert(face.at(a, i === 5 && !s.hair.bald ? lerp(0.7, 0.5, smoothstep(0.9, 1.5, Math.min(a, TAU - a))) : face.rows[i][0]), i === 0 ? tone(shade, 0.95) : i === 1 ? mix(skinCol, shade, 0.35) : skinCol);
    v.n = face.normal(v.p);
    return v;
  })), { caps: [true, !!s.hair.bald] }); // under hair the crown is left open
  B(skull, 'head');
  B(tube([[0, m.shoulder.y - 0.01, -0.012, 0.047 * hu, 0.047 * hu], [0, chin + 0.05 * hu, -0.006, 0.041 * hu, 0.041 * hu]], mix(skinCol, shade, 0.55), { sides: [10, 6, 4][level], caps: [false, false] }), 'lean');
  for (const x of level === 2 ? [] : [1, -1]) {
    const e = ball([x * face.rows[4][1] * 0.985, chin + hh * 0.38, -0.012 * hu], [0.014 * hu, 0.033 * hu, 0.021 * hu], ({ s: si, c }) => (si * x > 0.3 && c > -0.5 ? mix(skinCol, warm, 0.7) : skinCol), { sides: level ? 4 : m.fine ? 7 : 6, rings: 2 });
    B(e, 'head');
  }
  const flat = (p) => face.normal(p), on = (lift) => (x, y) => face.z(x, y) + lift * hu;
  const iris = s.eyes?.color ?? '#6b4226', ex = 0.0545 * hu * (s.eyes?.apart ?? 1), ew = 0.0262 * hu * (s.eyes?.w ?? 1);

  if (level < 2) {
    // Nose: a small soft wedge, painted, not lit hard.
    const ny = chin + hh * 0.272, nz = face.z(0, ny), nw = 0.0125 * hu * (s.nose ?? 1), nose = skin([
      [[-nw * 0.4, 0.024], [0, 0.026], [nw * 0.4, 0.024]].map(([x, y]) => vert([x, ny + y * hu, face.z(x, ny + y * hu) - 0.001], skinCol)),
      [[-nw * 0.75, 0.004], [0, 0.005], [nw * 0.75, 0.004]].map(([x, y], i) => vert([x, ny + y * hu, nz + (i === 1 ? 0.0125 : 0.004) * hu * (s.nose ?? 1)], mix(skinCol, warm, 0.45))),
      [[-nw * 0.8, -0.005], [0, -0.0075], [nw * 0.8, -0.005]].map(([x, y]) => vert([x, ny + y * hu, face.z(x, ny + y * hu) - 0.001], mix(skinCol, shade, 0.75))),
    ], { closed: false });
    for (const v of nose.verts()) v.n = flat(v.p);
    for (const f of nose.faces) if (f.areaNormal(new Vector3()).z < 0) f.v.reverse();
    B(nose, 'head');
    for (const x of [1, -1]) {
      const c = patch(x * 0.077 * hu, chin + hh * 0.235, oval(0.021 * hu, 0.0125 * hu, 8), on(0.0012), (k) => (k < 0 ? mix(skinCol, s.blush ?? '#ee7a62', 0.55) : skinCol), flat);
      if (!level) B(c, 'head');
    }
  }
  for (const x of [1, -1]) {
    const cx = x * ex;
    if (level === 2) { B(patch(cx, eyeY, oval(0.019 * hu, 0.026 * hu, 5), on(0.002), DARK, flat), 'head'); continue; }
    // White, iris, pupil and lights: flat layers, a millimetre apart.
    const n = level ? 7 : 12;
    B(patch(cx, eyeY, oval(ew, eh, n, 2.5), on(0.001), (k, dx, dy) => mix('#fffdf8', '#b9b3bd', smoothstep(0.1, 1, dy / eh) * 0.85), flat), 'head');
    const ix = cx - x * 0.0022 * hu, iw = ew * 0.8, ih = eh * 0.86, iy = eyeY + eh * 0.02;
    B(patch(ix, iy, oval(iw, ih, n), on(0.0018), (k, dx, dy) => (k < 0 ? mix(iris, '#ffb870', 0.25) : mix(mix(iris, '#ffcf8a', 0.28), DARK, smoothstep(-0.75, 0.35, dy / ih))), flat), 'head');
    B(patch(ix, iy + eh * 0.08, oval(iw * 0.52, ih * 0.52, level ? 5 : 8), on(0.0025), DARK, flat), 'head');
    B(patch(ix + 0.0065 * hu, iy + eh * 0.42, oval(0.0062 * hu, 0.0075 * hu, level ? 4 : 7), on(0.0032), '#ffffff', flat), 'head');
    if (!level) B(patch(ix - 0.0075 * hu, iy - eh * 0.5, oval(0.0036 * hu, 0.004 * hu, 5), on(0.0032), mix(iris, '#fff3d8', 0.7), flat), 'head');
    lids(s, m, B, x, cx, ew, level);
    // Brow: a chunky stroke; its inner end goes down (angry) or up (sad) with the bone.
    const by = eyeY + eh * (s.brows?.at ?? 1.95), bw = 0.029 * hu * (s.brows?.w ?? 1), bh = 0.0052 * hu * (s.brows?.h ?? 1), cols = level ? 3 : 5;
    const col = s.brows?.color ?? mix(s.hair.color, '#6b4a3a', 0.25), rowsB = [1, 0, -1].map((r) => Array.from({ length: cols }, (_, i) => {
      const t = i / (cols - 1), px = cx + x * lerp(-bw * 0.95, bw, t), arch = Math.sin(t * Math.PI * 0.9 + 0.15) * 0.007 * hu * (s.brows?.arch ?? 1) - t * 0.003 * hu, h = bh * (1 - 0.72 * t ** 2.2) * (t === 0 ? 0.8 : 1);
      const v = vert([px, by + arch + r * h, 0], col);
      v.p.z = face.z(px, v.p.y) + (r === 0 ? 0.0055 : 0.0008) * hu;
      v.n = flat(v.p);
      v.k = 0.34 * (1 - t) ** 1.2;
      return v;
    }));
    const brow = skin(rowsB, { closed: false });
    for (const f of brow.faces) if (f.areaNormal(new Vector3()).z < 0) f.v.reverse();
    const ks = new Map(brow.verts().map((v) => [v.p, v.k]));
    B(brow, 'brow', (p) => ks.get(p) ?? 0);
  }
  mouth(s, m, B, level);
}

/** Upper lid with the lash line, and the arches of laughing eyes. */
function lids(s, m, B, x, cx, ew, level) {
  const { face, hu, eyeY, eh, eye } = m, n = level ? 4 : 6, lash = s.eyes?.lash ?? DARK, skinCol = s.skin, front = (rows) => {
    const mesh = skin(rows, { closed: false });
    for (const f of mesh.faces) if (f.areaNormal(new Vector3()).z < 0) f.v.reverse();
    for (const v of mesh.verts()) v.n = face.normal(v.p);
    return mesh;
  };
  const row = (fn) => Array.from({ length: n + 1 }, (_, i) => fn((i / n) * 2 - 1, i, i === 0 || i === n)); // u = -1 at the nose
  const px = (u, w) => cx + u * w * x;
  // Depth at which a lid vertex stays above the face while it comes down.
  const clear = (X, Y, over) => {
    let z = face.z(X, Y) + over;
    for (let j = 0; j < 4; j++) for (let i = 0; i <= 6; i++) {
      const a = (LID_GAIN * i) / 6, dy = Y - eye.up[1], dz = z - eye.up[2], y2 = eye.up[1] + dy * Math.cos(a) - dz * Math.sin(a), z2 = eye.up[2] + dy * Math.sin(a) + dz * Math.cos(a);
      z += Math.max(0, face.z(X, y2) + over - z2);
    }
    return z;
  };
  // Rows: skin (fixed), then the lash line, whose ends travel less: closed, it hangs in a soft bow.
  const top = row((u) => { const X = px(u, ew * 1.16), Y = eyeY + eh * (1.42 - 0.62 * Math.abs(u) ** 2.4); return vert([X, Y, face.z(X, Y) + 0.0012 * hu], skinCol); });
  const [upper, lower] = [0.0066, 0].map((h, r) => row((u, i, end) => {
    const X = px(u, ew * (i === n ? 1.2 : 1.07)), flick = i === n ? 0.005 * hu * (s.eyes?.flick ?? 1) : 0;
    const Y = end ? eyeY + eh * (i ? 0.16 : 0.02) + h * hu * 0.16 + flick : eyeY + eh * (1 - 0.3 * Math.abs(u) ** 2.4) - 0.001 * hu + h * hu * (u < -0.5 ? 0.6 : 1);
    return vert([X, Y, clear(X, Y, (0.0046 - r * 0.0004) * hu)], lash);
  }));
  const seam = upper.map((v) => vert(v.p.clone().add(new Vector3(0, -0.0008, -0.0004)), mix(skinCol, '#a4553f', 0.14)));
  for (const [a, b] of level ? [[upper, lower]] : [[top, seam], [upper, lower]]) {
    const moving = new Map([a, b].flatMap((r) => (r === top ? [] : r.map((v, i) => [v.p, i === 0 || i === n ? LID_ENDS : 1]))));
    B(front([a, b]), (p) => ['lidUp', moving.get(p) ?? 0]);
  }
  if (level) return;
  // Laughing: a skin patch over the eye with an arch on it, drawn in place at MOUTH = 1.
  const at = (X, Y, l) => [X, Y, face.z(X, Y) + l * hu], arch = (u) => eyeY + eh * (0.42 - 0.95 * u * u);
  B(front([1.95, 1.35, -0.4, -1.3].map((h, r) => row((u) => { const X = px(u, ew * (r % 3 ? 1.36 : 1.05)); return vert(at(X, eyeY + eh * h, r % 3 && Math.abs(u) < 0.99 ? [0, 0.0125, 0.0066][r] : -0.0005), skinCol); }))), 'laugh');
  B(front([0.0072, 0].map((h) => row((u, i, end) => vert(at(px(u, ew * 1.08), arch(u) + h * hu * (end ? 0.3 : 1), 0.0106), lash)))), 'laugh');
}

/**
 * A dark patch whose edges slide along lines through one point (rig.js: MOUTH). Given while shouting
 * and at the calm smile; the corners stay where they are.
 */
function mouth(s, m, B, level) {
  const { face, hu, eye } = m, [, my] = eye.mouth, half = 0.023 * hu * (s.mouth ?? 1), calm = 0.1, h = 0.03;
  // [x in half widths, y] at the calm smile, y while shouting; y in head units from the mouth line, `h` below the point.
  const upper = [[1, 0.0022, 0.0022], [0.78, 0.0004, -0.001], [0.42, -0.0022, -0.0052], [0, -0.003, -0.0064]], lower = [[1, -0.0008, -0.0008], [0.85, -0.0036, -0.0115], [0.5, -0.0072, -0.029], [0, -0.0086, -0.036]];
  const between = (f) => upper.map((u, i) => u.map((v, k) => lerp(v, lower[i][k], f)));
  const pick = level === 2 ? [0, 3] : level ? [0, 2, 3] : [0, 1, 2, 3], weights = new Map();
  const rows = (level ? [upper, lower] : [upper, between(0.45), between(0.62), lower]).map((pts, r, all) => {
    const half2 = pick.map((i) => pts[i]), line = [...half2.map(([x, y0, y1]) => [-x, y0, y1]), ...half2.slice(0, -1).reverse()];
    return line.map(([x, y0, y1]) => {
      const k = (y0 - h) / (y1 - h), X = (x * half) / k, Y = my + (y1 - h) * hu, v = vert([X, Y, lerp(eye.mouth[2], face.z(x * half, my + (y0 - h) * hu) + 0.0034 * hu, 1 / k)], r === 0 || r === all.length - 1 ? '#7a2c2e' : r === 1 ? '#5a1a20' : '#dd6f6c');
      weights.set(v.p, (1 - k) / (1 - calm));
      v.n = face.normal(v.p);
      return v;
    });
  });
  const mesh = skin(rows, { closed: false });
  for (const f of mesh.faces) if (f.areaNormal(new Vector3()).z < 0) f.v.reverse();
  B(mesh, 'mouth', (p) => weights.get(p) ?? 0);
}

// ---------------------------------------------------------------- body

/** The body under the clothes: rx, front, back, z per height. at(angle, y, lift) is the surface garments lie on. */
export function torsoOf(s, m) {
  const { k, g, chin, sh, hip, waist, shoulder } = m, b = s.belly ?? 1, c = s.chest ?? 1, hem = s.top?.hem ?? 0.565, flare = s.top?.flare ?? 0.95, P = 2.5;
  const w = k ** 0.75 * g, d = k ** 0.75 * g ** 0.55;
  const rows = [ // y, half width, front, back
    [chin * hem, 0.152 * w * flare, 0.118 * d * flare, 0.122 * d * flare],
    [hip.y + 0.01, 0.143 * w * lerp(1, flare, 0.5), 0.108 * d * lerp(1, flare, 0.5), 0.112 * d * lerp(1, flare, 0.5)],
    [waist, 0.126 * w * lerp(1, b, 0.7), 0.099 * d * b, 0.086 * d],
    [chin * 0.8, 0.136 * w * lerp(1, b, 0.3), 0.105 * d * lerp(c, b, 0.4), 0.092 * d],
    [shoulder.y - 0.055 * k, sh * 1.0, 0.098 * d * c, 0.09 * d],
    [shoulder.y - 0.004, sh * 0.93, 0.08 * d, 0.08 * d],
    [shoulder.y + 0.038 * k, sh * 0.6, 0.064 * d, 0.068 * d],
    [chin * 0.972, 0.056 * w ** 0.5, 0.054 * d ** 0.5, 0.056 * d ** 0.5],
  ];
  const f = table(rows), e = 2 / P;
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
    const side = p.x > -1e-4 ? 'L' : 'R', aside = smoothstep(0, 0.05, Math.abs(p.x)), down = smoothstep(hip.y + 0.02 * m.k, hip.y - 0.11 * m.k, p.y);
    if (!long) return [`leg${side}`, 0.88 * down * aside];
    // Skirts go all the way with the thighs, so that they lie on the lap; between the knees they sag a little.
    const fall = smoothstep(m.knee + 0.04, m.knee - 0.07, p.y);
    return fall ? [`knee${side}`, fall * lerp(0.5, 1, aside)] : [`leg${side}`, down * lerp(0.8, 1, aside)];
  }
  if (p.y < chest) return ['lean', smoothstep(hip.y + 0.02 * m.k, waist + 0.02, p.y)];
  return ['twist', smoothstep(chest, m.shoulder.y - 0.05 * m.k, p.y)];
};

const fold = (p, c, k) => tone(c, 1 - k * (0.5 + 0.5 * Math.sin(p.x * 60 + p.y * 34 + p.z * 47)) * 0.6);

function torso(s, m, B, level, T) {
  const t = s.top, sides = [m.fine ? 16 : 14, m.fine ? 10 : 9, 6][level], hemY = m.chin * (t.hem ?? 0.565);
  let ys = [hemY, m.hip.y + 0.01, m.waist, m.chin * 0.8, m.shoulder.y - 0.055 * m.k, m.shoulder.y - 0.002, m.shoulder.y + 0.034 * m.k, m.chin * 0.972];
  if (hemY < m.hip.y - 0.12) ys = [hemY, lerp(hemY, m.hip.y, 0.5), ...ys.slice(1)];
  if (level === 2) ys = ys.filter((_, i) => i !== ys.length - 5 && i !== ys.length - 2);
  for (const b of t.breaks ?? []) ys.push(m.chin * b - 0.001, m.chin * b + 0.001); // rows on both sides of a change of colour
  ys.sort((a, b) => a - b);
  const mesh = skin(ys.map((y, i) => Array.from({ length: sides }, (_, k) => {
    const a = (k / sides) * TAU, p = new Vector3(...T.at(a, y));
    if (y === hemY && p.z > 0) p.y += 0.016 * smoothstep(0.08, 0, Math.abs(p.x)); // the middle hangs while the sides ride on the legs
    const under = smoothstep(0.75, 1, Math.abs(Math.sin(a))) * smoothstep(m.waist, m.shoulder.y - 0.05, y) * 0.12; // under the arms
    const c = t.paint ? t.paint({ a, y: y / m.chin, p }) : t.color;
    return vert(p, tone(fold(p, c, 0.035), 1.02 - under - 0.09 * smoothstep(m.hip.y + 0.05, hemY, y)));
  })), { caps: [false, true] });
  B(mesh, onTorso(m));
  if (!level) { // the inside of the hem, dark
    const y2 = hemY + 0.045;
    B(skin([hemY, y2].map((y, i) => Array.from({ length: sides }, (_, k) => vert(T.at((k / sides) * TAU, y, i ? -0.03 : -0.002), tone(t.lining ?? t.color, 0.62)))), { caps: [false, false] }), onTorso(m));
  }
}

/** Paints whole faces, so that the edge is crisp: a stripe down the side x of a leg or sleeve, a cuff below y. */
function stripe(mesh, color, x, y = -1, cuff = null) {
  const n = new Vector3();
  for (const f of mesh.faces) {
    if (f.v.every((v) => v.p.y <= y)) f.col = tone(cuff, 1);
    else if (color && f.v.length === 4 && f.areaNormal(n).normalize().x * x > 0.9) f.col = tone(color, 1);
  }
  return mesh;
}

/** Trousers (or shorts with bare legs) and shoes. */
function legs(s, m, B, level) {
  const { hip, knee, ankle, k, g } = m, L = s.legs, sides = [8, L.stripe || m.fine ? 6 : 5, 4][level], turn = level === 1 ? 0 : 0.5, w = k ** 0.6 * (L.wide ?? 1) * g ** 0.6, crotch = hip.y - 0.045 * k;
  const end = m.chin * (L.end ?? 0.098), bare = end > ankle + 0.03;
  const pel = [[0, hip.y + 0.03 * k, 0, 0.11 * w, 0.08 * w], [0, crotch, 0, 0.12 * w, 0.088 * w], [0, crotch - 0.03, 0, 0.07 * w, 0.06 * w]];
  if (!level) B(tube(pel.map(([x, y, z, a, b]) => [x, y, z, Math.min(a, 0.13 * k * g), b]), L.color, { sides: 8, caps: [false, true] }), null);
  const soft = 0.05 * k;
  for (const [side, x] of [['L', 1], ['R', -1]]) {
    const bone = (p) => (p.y < knee + soft ? [`knee${side}`, smoothstep(knee + soft, knee - soft, p.y)] : [`leg${side}`, smoothstep(hip.y + 0.05 * k, hip.y - 0.02 * k, p.y)]);
    const X = (y) => x * (hip.x + (hip.y - y) * 0.012), paint = ({ p, s: si }) => tone(fold(p, L.dust && p.y < end + 0.05 ? L.dust : L.color, 0.08), (1 - 0.16 * smoothstep(0.2, -0.9, si * x)) * (0.92 + 0.1 * smoothstep(end, hip.y, p.y)));
    const st = [[X(hip.y), hip.y + 0.035 * k, 0, 0.05 * w, 0.06 * w], [X(crotch), crotch, 0, 0.07 * w, 0.078 * w], [X(knee), knee + 0.045 * k, 0.004, 0.062 * w, 0.065 * w], [X(knee), knee - 0.04 * k, 0.001, 0.059 * w, 0.061 * w],
      [X(ankle), end + 0.045 * k, -0.004, 0.057 * w * (L.cuff ?? 1), 0.06 * w * (L.cuff ?? 1)], [X(ankle), end, -0.002, 0.042 * w * (L.cuff ?? 1), 0.045 * w * (L.cuff ?? 1)]];
    let use = st.filter((q, i) => i === 0 || q[1] >= end - 1e-6);
    if (level === 1 && !bare) use = use.filter((_, i) => i !== 3);
    if (level === 2) use = [use[0], use[Math.floor(use.length * 0.55)], bare ? use[use.length - 1] : [X(ankle), ankle - 0.02, 0, 0.044 * w, 0.048 * w]];
    B(stripe(tube(use, paint, { sides, p: 2.2, turn }), level < 2 && L.stripe, x), bone);
    if (level < 2 || bare) B(tube([[X(end), end + 0.02, 0, 0.034 * k ** 0.5, 0.036 * k ** 0.5], ...(bare ? [[X(ankle), lerp(end, ankle, 0.45), -0.002, 0.034, 0.038]] : []), [X(ankle), ankle - 0.03, 0, 0.03, 0.033]], s.shoes.sock ?? s.skin, { sides: level ? 4 : m.fine || bare ? 7 : 5, caps: [false, false] }), bone);
    shoe(s, m, B, level, X(ankle), x, `knee${side}`);
  }
}

function shoe(s, m, B, level, x, side, bone) {
  const q = s.shoes, h = q.h ?? 1, z0 = 0.012, len = (q.len ?? 1) * 0.118 * m.k ** 0.4, back = 0.066, wid = 0.051 * (q.wide ?? 1) * m.k ** 0.3, sole = 0.03 * h * (q.thick ?? 1), sides = [m.fine ? 10 : 8, m.fine ? 6 : 5, 4][level], p = 2.3;
  const t = (y, a, f, b) => [x + side * 0.004, y, z0, wid * a, len * f, back * b];
  if (level < 2) B(tube([t(0, 0.9, 0.93, 0.9), ...(level || !m.fine ? [] : [t(sole * 0.45, 1.06, 1.04, 1.04)]), t(sole, 1.03, 1.0, 1.02)], q.sole, { sides, p, caps: [true, false] }), bone);
  const y0 = level === 2 ? 0 : sole;
  const upper = q.clog
    ? [t(y0, 1, 0.98, 0.98), t(y0 + 0.032, 1, 0.92, 0.9), t(y0 + 0.052, 0.8, 0.62, 0.4)]
    : [t(y0, 0.98, 0.96, 0.98), t(y0 + 0.026, 0.99, 0.92, 0.98), t(y0 + 0.052, 0.86, 0.62, 0.92), t(y0 + 0.076, 0.68, 0.3, 0.78)];
  B(tube(level ? [upper[0], upper[upper.length - 2], upper[upper.length - 1]] : upper, ({ c, s: si, i, p: at }) => (q.toe && at.z > z0 + len * 0.52 && i <= 2 ? q.toe : q.heel && c < -0.6 ? q.heel : i === 3 ? tone(q.color, 0.86) : tone(q.color, 1 - 0.06 * Math.abs(si))), { sides, p, caps: [false, true] }), bone);
}

/** Sleeves, bare arms and mitten hands. kinds: long | short | rolled | wide. */
function arms(s, m, B, level) {
  const { shoulder, elbow, k, g, wristY, armX } = m, sides = [8, s.top.stripe || m.fine ? 6 : 5, 4][level], turn = level === 1 ? 0 : 0.5, w = k ** 0.7 * g ** 0.5 * (s.arms ?? 1);
  for (const [side, x] of [['L', 1], ['R', -1]]) {
    const kind = s.top[`sleeve${side}`] ?? s.top.sleeve ?? 'long', col = s.top.sleeveColor ?? s.top.color, elb = `elbow${side}`, up = side === 'R' ? 'outR' : 'armL', soft = 0.045 * k;
    const bone = (p) => (p.y < elbow.y + soft ? [elb, smoothstep(elbow.y + soft, elbow.y - soft, p.y)] : [up, 1]);
    const X = (y) => x * armX(y), at = (y, r, rz = r, z = -0.005, dx = 0) => [X(y) + x * dx, y, z, r * w, rz * w];
    const sleeve = ({ p, s: si }) => {
      return tone(fold(p, col, 0.035), 1.02 - 0.13 * smoothstep(0.1, -1, si * x));
    };
    const cap = [at(shoulder.y + 0.03 * k, 0.022, 0.03, -0.005, -0.02), at(shoulder.y + 0.008 * k, 0.047, 0.054, -0.005, -0.01), at(shoulder.y - 0.035 * k, 0.055, 0.062, -0.005, -0.002)];
    const list = level === 2 ? [cap[1]] : level ? cap.slice(1) : cap;
    let cut; // where the sleeve ends
    if (level === 2) { // one plain tube for every kind
      cut = kind === 'short' ? lerp(shoulder.y, elbow.y, 0.72) : kind === 'rolled' ? elbow.y : wristY;
      B(tube([...list, at(cut, kind === 'wide' ? 0.07 : 0.052, kind === 'wide' ? 0.09 : 0.056)], sleeve, { sides, turn }), bone);
    } else if (kind === 'wide') {
      cut = wristY - 0.004;
      const y2 = lerp(elbow.y, wristY, 0.45);
      B(tube([...list, at(elbow.y, 0.058, 0.066, -0.008), at(y2, 0.066, 0.084, -0.026), at(cut, 0.076, 0.106, -0.044)], sleeve, { sides: [m.fine ? 12 : 10, 7][level], caps: [false, false] }), bone);
      B(tube([at(cut, 0.076, 0.106, -0.044), at(cut + 0.012, 0.068, 0.097, -0.042), at(y2, 0.045, 0.05, -0.014)], ({ i }) => tone(s.top.lining, i === 2 ? 0.55 : i ? 0.92 : 1), { sides: [m.fine ? 12 : 10, 7][level], caps: [false, true] }), bone);
    } else if (kind === 'short') {
      cut = lerp(shoulder.y, elbow.y, 0.72);
      B(tube([...list, at(cut, 0.058, 0.062)], sleeve, { sides, caps: [true, true] }), bone);
    } else if (kind === 'rolled') {
      cut = elbow.y + 0.012;
      B(tube([...list, at(elbow.y + 0.05 * k, 0.054, 0.058)], sleeve, { sides, caps: [true, false] }), bone);
      B(tube([at(elbow.y + 0.062 * k, 0.054, 0.058), at(elbow.y + 0.05 * k, 0.064, 0.068), at(cut, 0.065, 0.069), at(cut - 0.01, 0.05, 0.054)], ({ i }) => tone(s.top.lining, i === 1 ? 1.12 : i === 3 ? 0.8 : 1), { sides, caps: [false, true] }), bone);
    } else {
      cut = wristY + 0.004;
      const cuff = s.top.cuff ?? tone(col, 0.9);
      B(stripe(tube([...list, at(elbow.y + 0.035 * k, 0.05, 0.054), at(elbow.y - 0.035 * k, 0.047, 0.05), at(cut + 0.03, 0.045, 0.047), ...(level || !m.fine ? [] : [at(cut + 0.028, 0.048, 0.05)]), at(cut, 0.04, 0.043)], sleeve, { sides, turn, caps: [true, true] }), level < 2 && s.top.stripe, x, cut + 0.031, cuff), bone);
    }
    // Bare arm under a short or rolled sleeve, or just the wrist.
    if (cut > elbow.y - 0.1) B(tube([at(cut + 0.03, 0.036, 0.038), ...(level === 2 ? [] : [at(elbow.y - 0.02, 0.036, 0.039)]), at(lerp(elbow.y, wristY, 0.5), 0.034, 0.036), at(wristY - 0.005, 0.025, 0.028)], ({ s: si }) => tone(s.skin, 1 - 0.1 * smoothstep(0, -1, si * x)), { sides: Math.max(4, sides - 3), caps: [false, false] }), bone);
    if (level < 2) hand(s, m, B, level, X(wristY), x, elb);
    else B(tube([at(wristY + 0.02, 0.026, 0.03), at(wristY - 0.1, 0.022, 0.036)], s.skin, { sides: 4, caps: [false, true] }), elb);
  }
}

function hand(s, m, B, level, x0, x, bone) {
  const y = m.wristY, w = (s.hands ?? 1) * 1.1, sides = [m.fine ? 8 : 7, 5][level], c = s.skin, dim = mix(c, '#a4553f', 0.22), X = (d) => x0 + x * d;
  const st = [[X(0), y + 0.012, 0, 0.022, 0.026], [X(0.002), y - 0.012, 0.002, 0.026 * w, 0.034 * w], [X(0.003), y - 0.045 * w, 0.003, 0.0265 * w, 0.041 * w], [X(-0.001), y - 0.078 * w, 0.006, 0.022 * w, 0.038 * w], [X(-0.009), y - 0.104 * w, 0.01, 0.015 * w, 0.026 * w]];
  B(tube(level ? [st[0], st[2], st[4]] : st, ({ s: si, i }) => (si * x < -0.2 && i > 1 ? mix(c, dim, 0.6) : c), { sides, p: 2.3 }), bone);
  B(strand([[X(-0.002), y - 0.014, 0.022], ...(level ? [] : [[X(-0.012), y - 0.034 * w, 0.046 * w]]), [X(-0.02), y - 0.062 * w, 0.05 * w]], (t) => (0.0145 - 0.003 * t * t) * w, (t) => (0.0145 - 0.003 * t * t) * w, [x, 0, 0.3], c, { sides: level ? 3 : m.fine ? 5 : 4, caps: [false, true] }), bone);
}

/** Brush and phone that come out of the right hand (rig.js), and the seal of the heroes. */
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
  put(merge(
    strand([at(-0.13), at(0.075)], 0.0085, 0.0085, [1, 0, 0], (t) => (t < 0.5 ? '#b9502f' : '#8a5a34'), { sides: 4 }),
    strand([at(0.07), at(0.1), at(0.125), at(0.158)], (t) => [0.009, 0.0145, 0.011, 0.0012][Math.round(t * 3)], (t) => [0.009, 0.0145, 0.011, 0.0012][Math.round(t * 3)], [1, 0, 0], (t) => (t > 0.4 ? '#d2452f' : '#f6ecd8'), { sides: m.fine ? 6 : 4, caps: [true, false] }),
  ), 'brush');
  put(merge(brick([hx + 0.028, hy - 0.035, hz + 0.004], [0.012, 0.15, 0.074], s.phone ?? '#2f3a44'), brick([hx + 0.0215, hy - 0.035, hz + 0.004], [0.002, 0.134, 0.064], '#9fd4e6')), 'phone');
  if (m.sway === 'seal') {
    const b = [hx + 0.004, hy - 0.075, hz + 0.004];
    B(merge(brick(b, [0.046, 0.05, 0.046], '#c8402f'), brick([b[0], b[1] - 0.028, b[2]], [0.04, 0.008, 0.04], '#8e2018'), ball([b[0], b[1] + 0.036, b[2]], [0.019, 0.017, 0.019], '#e0a53c', { sides: 6, rings: 2 })), 'seal');
  }
}

/** Builds a person: { mesh, rig }. */
export function person(s, level) {
  const m = measure(s), rig = personRig(m), parts = [], T = torsoOf(s, m);
  const B = (mesh, bone, weight = 1) => { parts.push(onBone(rig, mesh, bone, weight)); return mesh; };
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
