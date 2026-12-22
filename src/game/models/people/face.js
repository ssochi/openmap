// The head: skull, neck, ears, nose and a face that moves (eyes, lids, brows, mouth). Everything on the face lies on
// one smooth surface, face.at / face.z, and wears its normals, so that light falls softly over it.
import { Vector3 } from 'three';
import { PolyMesh } from '../../../modeler/index.js';
import { LID_ENDS, LID_GAIN } from './rig.js';
import { TAU, ball, clamp, flow, lerp, made, mix, oval, patch, shade, skin, smoothTable, smoothstep, strand, tone, tube, vert } from './kit.js';

/** The surface of the head: at(angle, t 0 chin .. 1 crown, lift) and, for things on the face, z(x, y). */
export function faceOf(s, m) {
  const { hu, hh, chin } = m, jaw = s.jaw ?? 1, cheek = s.cheek ?? 1, P = 2.25;
  const rows = [ // t, half width, depth in front, depth behind
    [0, 0.026 * jaw, 0.062, 0.01], [0.05, 0.057 * jaw, 0.092, 0.034], [0.14, 0.0895 * jaw, 0.1075, 0.062], [0.27, 0.1155 * cheek, 0.1175, 0.092],
    [0.54, 0.1275, 0.119, 0.132], [0.7, 0.1245, 0.1165, 0.137], [0.84, 0.105, 0.097, 0.122], [0.94, 0.068, 0.063, 0.08], [1, 0.002, 0.002, 0.002],
  ].map((r) => r.map((v, i) => (i ? v * hu : v)));
  const f = smoothTable(rows), c = new Vector3(0, chin + hh * 0.5, 0);
  return {
    rows, P, c,
    at(a, t, lift = 0) {
      const [w, front, back] = f(t), si = Math.sin(a), co = Math.cos(a), e = 2 / P;
      const p = new Vector3(Math.sign(si) * Math.abs(si) ** e * w, chin + t * hh, Math.sign(co) * Math.abs(co) ** e * (co > 0 ? front : back));
      return lift ? p.sub(c).multiplyScalar(1 + lift / (0.135 * hu)).add(c) : p;
    },
    /** The point where a ray from the middle of the skull leaves it: for what is combed or stretched over the head. */
    ray(d, lift = 0) {
      const p = new Vector3();
      let lo = 0.04 * hu, hi = 0.26 * hu;
      for (let i = 0; i < 13; i++) {
        const r = (lo + hi) / 2, y = c.y + d.y * r, t = clamp((y - chin) / hh), q = t > 0.84 ? Math.sqrt(1 - ((t - 0.84) / 0.165) ** 2) : 1, [w, front, back] = f(Math.min(t, 0.84)).map((v) => v * q); // round on top
        if (y > chin && y < chin + hh && Math.abs((d.x * r) / w) ** P + Math.abs((d.z * r) / (d.z > 0 ? front : back)) ** P < 1) lo = r; else hi = r;
      }
      return p.copy(d).multiplyScalar(lo + lift).add(c);
    },
    z(x, y) {
      const [w, front] = f((y - chin) / hh);
      return front * Math.max(0, 1 - Math.min(1, Math.abs(x / w)) ** P) ** (1 / P);
    },
    /** Smooth normal of a skull that is flatter in front: no creases in the shade. */
    normal: (p) => { const low = smoothstep(chin + hh * 0.16, chin, p.y); return new Vector3(p.x * 0.85, (p.y - c.y) * (0.5 + 0.7 * low), p.z + 0.02).normalize(); }, // but the chin looks down
  };
}

const DARK = '#2a1a1c', WHITE = '#fffdf8';

/** Painted skin of a head: warm cheeks, nose and ears, a cool deep tone under the chin. Everything on the face uses it, so no edge shows. */
function complexion(s, m) {
  const { hu, hh, chin, eyeY } = m, base = mix(s.skin, '#fff3e2', 0.1), blush = s.blush ?? '#f2705a', deep = mix(shade(s.skin, 0.55), '#c25a48', 0.2);
  const spot = (x, y, w, h) => Math.exp(-(x * x) / (w * w) - (y * y) / (h * h));
  return (p) => {
    const x = Math.abs(p.x) / hu, y = (p.y - chin) / hh, front = smoothstep(-0.02, 0.06, p.z / hu);
    const c = mix(base, blush, front * (0.42 * spot(x - 0.076, (y - 0.225) * 0.32, 0.036, 0.024) + 0.1 * spot(x, (y - 0.25) * 0.32, 0.05, 0.03)));
    c.lerp(mix(base, '#d98a6a', 0.5), 0.2 * front * spot(x - 0.055, (p.y - eyeY) / hu - 0.02, 0.04, 0.03)); // the hollow of the eye
    return c.lerp(deep, 0.6 * smoothstep(0.075, 0, y) + 0.28 * smoothstep(0.05, -0.08, p.z / hu) * smoothstep(0.6, 0.2, y));
  };
}

/** A disc on the face in several rings: radii [0..1], paint(r, dx, dy, p), `up(r)` lifts it, bend = how round its normals are. */
function disc(m, x, y, rx, ry, { rings = [0.5, 1], n = 14, sq = 2, lift = 0.001, up = null, paint, bend = 0, form = null }) {
  const { face, hu } = m, at = (r, [dx, dy]) => {
    const X = x + dx * r, Y = y + dy * r, v = vert([X, Y, face.z(X, Y) + (lift + (up?.(r, dx / rx, dy / ry) ?? 0)) * hu], '#fff');
    v.col = tone(paint(r, (dx * r) / rx, (dy * r) / ry, v.p), 1);
    v.n = face.normal(v.p);
    if (bend) { v.n.x += (bend * dx * r) / rx; v.n.y += (bend * dy * r) / ry; v.n.normalize(); }
    return v;
  };
  const outline = oval(rx, ry, n, sq).map((p) => (form ? form(p) : p)), mid = at(0, [0, 0]), rows = rings.map((r) => outline.map((p) => at(r, p)));
  const mesh = skin([Array(n).fill(mid), ...rows], { caps: [false, false], outward: false });
  let sum = 0;
  for (const f of mesh.faces) sum += f.areaNormal(new Vector3()).z;
  return sum < 0 ? mesh.flip(true) : mesh;
}
const forward = (mesh) => { for (const f of mesh.faces) if (f.areaNormal(new Vector3()).z < 0) f.v.reverse(); return mesh; };

/** Head skin, neck, ears, nose, eyes, lids, brows and mouth. */
export function head(s, m, B, level) {
  const { face, hu, hh, chin, eyeY, eh } = m, skinAt = complexion(s, m), bald = !!s.hair.bald;
  const sides = [m.fine ? 18 : 15, 14, 9][level], ts = [[0, 0.035, 0.085, 0.15, 0.24, 0.36, 0.52, 0.7], [0, 0.06, 0.16, 0.3, 0.5, 0.7], [0, 0.14, 0.4, 0.7]][level];
  const rows = bald ? [...ts, ...[[0.8, 0.88, 0.94, 0.98], [0.84, 0.94], [0.88]][level]] : ts;
  const skull = skin(rows.map((t, i) => Array.from({ length: sides }, (_, k) => {
    const a = (k / sides) * TAU, top = !bald && i === rows.length - 1, v = vert(face.at(a, top ? lerp(0.82, 0.5, smoothstep(0.8, 1.5, Math.min(a, TAU - a))) : t), '#fff');
    v.col = skinAt(v.p);
    v.n = face.normal(v.p);
    return v;
  })), { caps: [true, bald], dome: bald ? hh * [0.02, 0.06, 0.09][level] : 0.002 }); // under hair the crown is left open
  B(made('skin', skull), 'head');
  // Neck: rises out of the shoulders, in the shade of the chin.
  const ny = m.shoulder.y, neck = mix(shade(s.skin, 0.2), '#e0623e', 0.16), g = (m.g ** 0.35) * hu, up = chin + 0.05 * hu;
  B(made('skin', tube([[0, ny - 0.004, -0.014, 0.074 * g, 0.056 * g], [0, lerp(ny, up, 0.3), -0.012, 0.055 * g, 0.052 * g], [0, lerp(ny, up, 0.62), -0.01, 0.0485 * g, 0.049 * g], [0, up, -0.008, 0.049 * g, 0.049 * g]].filter((_, i) => level < 2 || i % 3 === 0),
    ({ t }) => mix(mix(s.skin, neck, 0.35), neck, smoothstep(0.2, 0.75, t)), { sides: [9, 7, 4][level], caps: [false, false] })), 'lean');
  if (level < 2 && !s.earless) ears(s, m, B, level);

  if (level < 2) { // nose: a small soft bump with a warm tip
    const n = s.nose ?? 1, y = chin + hh * 0.262, tip = mix(s.skin, s.blush ?? '#f2705a', 0.34);
    B(made('skin', disc(m, 0, y, 0.0175 * hu * n, 0.0215 * hu, {
      rings: level ? [0.55, 1] : [0.45, 1], n: level ? 7 : 11, lift: -0.0004, bend: 0.5,
      up: (r, dx, dy) => 0.0115 * n * (1 - r ** 1.8) * (1 - 0.35 * Math.max(0, dy)),
      paint: (r, dx, dy, p) => mix(mix(skinAt(p), tip, 0.85 * (1 - r ** 2)), shade(s.skin, 0.5), 0.5 * smoothstep(0.1, 0.8, -dy) * (1 - r)),
      form: ([a, b]) => [a * (b > 0 ? 1 - 0.45 * (b / (0.0215 * hu)) : 1), b],
    })), 'head');
  }
  const ex = 0.0545 * hu * (s.eyes?.apart ?? 1), ew = 0.0272 * hu * (s.eyes?.w ?? 1);
  for (const x of [1, -1]) {
    if (!level) { // cheek: finer than the skull can carry
      const r = 10;
      B(made('skin', disc(m, x * 0.078 * hu, chin + hh * 0.222, 0.036 * hu, 0.022 * hu, { rings: [0.45, 1], n: r, lift: 0.0006, paint: (q, a, b, p) => skinAt(p) })), 'head');
    }
    eye(s, m, B, x, x * ex, ew, level);
    if (level < 2) { lids(s, m, B, x, x * ex, ew, level, skinAt); brow(s, m, B, x, x * ex, level); }
  }
  mouth(s, m, B, level);
}

function ears(s, m, B, level) {
  const { face, hu, hh, chin } = m, warm = mix(s.skin, s.blush ?? '#f2705a', 0.4), deep = mix(shade(s.skin, 0.6), '#b8483a', 0.3);
  for (const x of [1, -1]) {
    const c = [x * face.rows[4][1] * 0.985, chin + hh * 0.36, -0.014 * hu], turn = (mesh) => mesh.translate(-c[0], -c[1], -c[2]).rotateY(x * 0.42).rotateX(-0.12).translate(...c);
    B(made('skin', turn(ball(c, [0.0135 * hu, 0.037 * hu, 0.0235 * hu], ({ s: si, t }) => mix(si * x > 0.2 ? deep : s.skin, warm, si * x > 0.2 ? 0.35 : 0.3 + 0.4 * t), { sides: level ? 5 : 6, rings: level ? 2 : 3 }))), 'head');
    if (level || (!m.fine && !s.hair.bald)) continue;
    // The rolled rim, from the lobe over the top to the front.
    const rim = flow([[0.2, -0.95], [-0.75, -0.5], [-0.98, 0.25], [-0.5, 0.92], [0.5, 0.8]].map(([z, y]) => [c[0] + x * 0.008 * hu, c[1] + y * 0.036 * hu, c[2] + z * 0.023 * hu]), 5);
    B(made('skin', turn(strand(rim, (t) => 0.0062 * hu * (0.75 + 0.35 * Math.sin(t * Math.PI)), 0.0062 * hu, [x, 0, 0], (t) => mix(s.skin, warm, 0.25 + 0.55 * Math.sin(t * Math.PI)), { sides: 3, caps: [true, false] }))), 'head');
  }
}

/** White, iris with a deep limbus and a glowing lower half, pupil, two lights: thin layers, a millimetre apart. */
function eye(s, m, B, x, cx, ew, level) {
  const { hu, eyeY, eh } = m, iris = s.eyes?.color ?? '#6b4226', glow = s.eyes?.glow ?? mix(iris, '#ffb45e', 0.55);
  if (level === 2) { B(patch(cx, eyeY, oval(0.02 * hu, 0.0285 * hu, 6), (X, Y) => m.face.z(X, Y) + 0.002 * hu, (k) => (k < 0 ? DARK : mix(DARK, iris, 0.35)), (p) => m.face.normal(p)), 'head'); return; }
  const n = level ? 9 : m.fine ? 15 : 13;
  B(made('wet', disc(m, cx, eyeY, ew, eh, { rings: level || !m.fine ? [1] : [0.72, 1], n, sq: 2.35, lift: 0.001, bend: 0.25, paint: (r, dx, dy) => mix(mix(WHITE, '#a9a2b8', smoothstep(0.15, 1, dy) * 0.85), '#e9b7a8', 0.4 * smoothstep(0.75, 1, Math.abs(dx))) })), 'head');
  // White shows beside the iris, hardly above and below it: a ring of white all around stares like a doll.
  const ix = cx - x * 0.0015 * hu, iw = ew * (s.eyes?.iris ?? 0.84), ih = eh * 0.965, iy = eyeY + eh * 0.03;
  B(made('wet', disc(m, ix, iy, iw, ih, {
    rings: level ? [0.5, 0.56, 1] : !m.fine ? [0.48, 0.55, 0.86, 1] : [0.48, 0.54, 0.88, 1], n, lift: 0.0018, bend: 0.55,
    paint: (r, dx, dy) => {
      if (r < 0.5) return mix(DARK, iris, 0.12 * smoothstep(0.2, -0.4, dy));
      const low = smoothstep(0.35, -0.72, dy), c = mix(mix(iris, DARK, 0.72 * smoothstep(-0.35, 0.65, dy)), glow, 0.85 * low * low * (r < 0.9 ? 1 : 0.4));
      return r > 0.9 ? mix(c, DARK, level ? 0.6 : (r - 0.9) * 8.5) : c;
    },
  })), 'head');
  B(disc(m, ix + 0.0078 * hu, iy + eh * 0.4, 0.0074 * hu, 0.0088 * hu, { rings: [1], n: level ? 6 : 11, lift: 0.0032, paint: () => '#ffffff' }), 'head');
  if (!level) B(disc(m, ix - 0.0088 * hu, iy - eh * 0.46, 0.004 * hu, 0.0046 * hu, { rings: [1], n: 8, lift: 0.0032, paint: () => mix(glow, '#fff6e0', 0.75) }), 'head');
}

/** Brow: a chunky stroke; its inner end goes down (angry) or up (sad) with the bone. */
function brow(s, m, B, x, cx, level) {
  const { face, hu, eyeY, eh } = m, by = eyeY + eh * (s.brows?.at ?? 1.86) + (x > 0 ? 0.006 * hu * (s.brows?.raised ?? 0) : 0), bw = 0.03 * hu * (s.brows?.w ?? 1), bh = 0.0056 * hu * (s.brows?.h ?? 1), cols = level ? 3 : 5;
  const col = s.brows?.color ?? mix(s.hair.color, '#6b4a3a', 0.25), rows = [1, 0, -1].map((r) => Array.from({ length: cols }, (_, i) => {
    const t = i / (cols - 1), px = cx + x * lerp(-bw * 0.95, bw, t), arch = Math.sin(t * Math.PI * 0.9 + 0.15) * 0.007 * hu * (s.brows?.arch ?? 1) - t * 0.003 * hu, h = bh * (1 - 0.78 * t ** 2.2) * (t === 0 ? 0.62 : 1);
    const v = vert([px, by + arch + r * h, 0], r ? mix(col, s.skin, 0.12) : col);
    v.p.z = face.z(px, v.p.y) + (r === 0 ? 0.0055 : 0.0006) * hu;
    v.n = face.normal(v.p);
    v.k = 0.34 * (1 - t) ** 1.2;
    return v;
  }));
  const mesh = forward(skin(rows, { closed: false })), ks = new Map(mesh.verts().map((v) => [v.p, v.k]));
  B(mesh, 'brow', (p) => ks.get(p) ?? 0);
}

/** Upper lid with the lash line, and the arches of laughing eyes. */
function lids(s, m, B, x, cx, ew, level, skinAt) {
  const { face, hu, eyeY, eh, eye: place } = m, n = level ? 4 : 6, lash = s.eyes?.lash ?? DARK, front = (rows) => {
    const mesh = forward(skin(rows, { closed: false }));
    for (const v of mesh.verts()) v.n = face.normal(v.p);
    return mesh;
  };
  const row = (fn) => Array.from({ length: n + 1 }, (_, i) => fn((i / n) * 2 - 1, i, i === 0 || i === n)); // u = -1 at the nose
  const px = (u, w) => cx + u * w * x, skinned = (p) => { const v = vert(p, '#fff'); v.col = skinAt(v.p); return v; };
  // Depth at which a lid vertex stays above the face while it comes down.
  const clear = (X, Y, over) => {
    let z = face.z(X, Y) + over;
    for (let j = 0; j < 4; j++) for (let i = 0; i <= 6; i++) {
      const a = (LID_GAIN * i) / 6, dy = Y - place.up[1], dz = z - place.up[2], y2 = place.up[1] + dy * Math.cos(a) - dz * Math.sin(a), z2 = place.up[2] + dy * Math.sin(a) + dz * Math.cos(a);
      z += Math.max(0, face.z(X, y2) + over - z2);
    }
    return z;
  };
  // Rows: skin (fixed), then the lash line, whose ends travel less: closed, it hangs in a soft bow.
  const top = row((u) => { const X = px(u, ew * 1.16), Y = eyeY + eh * (1.42 - 0.62 * Math.abs(u) ** 2.4); return skinned([X, Y, face.z(X, Y) + 0.0012 * hu]); });
  const [upper, lower] = [0.0068, 0].map((h, r) => row((u, i, end) => {
    const X = px(u, ew * (i === n ? 1.22 : 1.07)), flick = i === n ? 0.005 * hu * (s.eyes?.flick ?? 1) : 0;
    const Y = end ? eyeY + eh * (i ? 0.16 : 0.02) + h * hu * 0.16 + flick : eyeY + eh * (1 - 0.3 * Math.abs(u) ** 2.4) - 0.001 * hu + h * hu * (u < -0.5 ? 0.6 : 1);
    return vert([X, Y, clear(X, Y, (0.0046 - r * 0.0004) * hu)], lash);
  }));
  const seam = upper.map((v) => { const q = skinned(v.p.clone().add(new Vector3(0, -0.0008, -0.0004))); q.col = mix(q.col, shade(s.skin, 0.8), 0.45); return q; });
  for (const [a, b, what] of level ? [[upper, lower]] : [[top, seam, 'skin'], [upper, lower]]) {
    const moving = new Map([a, b].flatMap((r) => (r === top ? [] : r.map((v, i) => [v.p, i === 0 || i === n ? LID_ENDS : 1])))), mesh = front([a, b]);
    B(what ? made(what, mesh) : mesh, (p) => ['lidUp', moving.get(p) ?? 0]);
  }
  if (level) return;
  // Laughing: a skin patch over the eye with an arch on it, drawn in place at MOUTH = 1.
  const at = (X, Y, l) => [X, Y, face.z(X, Y) + l * hu], arch = (u) => eyeY + eh * (0.42 - 0.95 * u * u);
  B(made('skin', front([1.95, 1.35, -0.4, -1.3].map((h, r) => row((u) => { const X = px(u, ew * (r % 3 ? 1.36 : 1.05)); return skinned(at(X, eyeY + eh * h, r % 3 && Math.abs(u) < 0.99 ? [0, 0.0125, 0.0066][r] : -0.0005)); })))), 'laugh');
  B(front([0.0078, 0].map((h) => row((u, i, end) => vert(at(px(u, ew * 1.08), arch(u) + h * hu * (end ? 0.3 : 1), 0.0106), lash)))), 'laugh');
}

/**
 * A dark patch whose edges slide along lines through one point (rig.js: MOUTH). Given while shouting
 * and at the calm smile; the corners stay where they are.
 */
function mouth(s, m, B, level) {
  const { face, hu, eye: place } = m, [, my] = place.mouth, half = 0.0245 * hu * (s.mouth ?? 1), calm = 0.1, h = 0.03, lip = mix('#7a2c2e', s.skin, 0.12);
  // [x in half widths, y] at the calm smile, y while shouting; y in head units from the mouth line, `h` below the point.
  const upper = [[1, 0.003, 0.003], [0.78, 0.0004, -0.001], [0.42, -0.0024, -0.0052], [0, -0.0032, -0.0064]], lower = [[1, 0, 0], [0.85, -0.0034, -0.0115], [0.5, -0.0072, -0.029], [0, -0.0086, -0.036]];
  // A broader smile pulls the corners up, the left one a little more (smirk): alive, not printed on.
  const pull = (x) => (s.smile ?? 0) * 0.0045 * x * x + (s.smirk ?? 0) * 0.0032 * x;
  const between = (f) => upper.map((u, i) => u.map((v, k) => lerp(v, lower[i][k], f)));
  const pick = level === 2 ? [0, 3] : level ? [0, 2, 3] : [0, 1, 2, 3], weights = new Map();
  const rows = (level ? [upper, lower] : [upper, between(0.45), between(0.62), lower]).map((pts, r, all) => {
    const half2 = pick.map((i) => pts[i]), line = [...half2.map(([x, y0, y1]) => [-x, y0, y1]), ...half2.slice(0, -1).reverse()];
    return line.map(([x, y2, y3]) => {
      const y0 = y2 + pull(x), y1 = y3 + pull(x);
      const k = (y0 - h) / (y1 - h), X = (x * half) / k, Y = my + (y1 - h) * hu, v = vert([X, Y, lerp(place.mouth[2], face.z(x * half, my + (y0 - h) * hu) + 0.0034 * hu, 1 / k)], r === 0 || r === all.length - 1 ? lip : r === 1 ? '#5a1a20' : '#e27a72');
      weights.set(v.p, (1 - k) / (1 - calm));
      v.n = face.normal(v.p);
      return v;
    });
  });
  B(forward(skin(rows, { closed: false })), 'mouth', (p) => weights.get(p) ?? 0);
  if (s.tooth && !level) { // a cheeky corner tooth that hangs on the upper lip
    const tooth = [[0.4, -0.0022, -0.005], [0.72, 0, -0.0018], [0.56, -0.0082, -0.0145]].map(([x, y2, y3]) => {
      const y0 = y2 + pull(x), y1 = y3 + pull(x), k = (y0 - h) / (y1 - h), v = vert([(x * half) / k, my + (y1 - h) * hu, lerp(place.mouth[2], face.z(x * half, my + (y0 - h) * hu) + 0.0044 * hu, 1 / k)], WHITE);
      weights.set(v.p, (1 - k) / (1 - calm)); v.n = face.normal(v.p);
      return v;
    }), mesh = new PolyMesh();
    mesh.addFace(tooth, { smooth: true });
    B(forward(mesh), 'mouth', (p) => weights.get(p) ?? 0);
  }
  if (level || (s.mouth ?? 1) > 1.4) return;
  // A little shade under the lower lip gives the mouth its place in the face.
  const y = my - 0.0195 * hu;
  B(made('skin', disc(m, 0, y, 0.013 * hu, 0.0034 * hu, { rings: [1], n: 8, lift: 0.0011, paint: (r) => mix(s.skin, shade(s.skin, 0.6), clamp(0.4 * (1 - r))) })), 'head');
}
