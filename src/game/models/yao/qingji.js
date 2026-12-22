// 庆忌, called 黄盖儿: the courier. A tiny man in yellow under a yellow umbrella on a little horse, a parcel behind him.
import { makeRig } from '../../../assets/animals-kit.js';
import { defineYao } from './define.js';
import { PAIR, TAU, blob, blush, disc, faceBones, gaze, lerp, limb, locks, lod, made, mix, rolled, skin, smoothstep, spline, spot, stroke, turn, turned, twice } from './kit.js';
import { bump, habit, hold, key, max, wave } from './motion.js';

const COAT = '#ffc52b', COAT2 = '#dc8420', LIT = '#ffe27a', SKIN = '#ffe2bf', HAIR = '#5c3b34', HAIR2 = '#b07c5e', HORSE = '#fff3e0', HORSE2 = '#d9b294', MANE = '#a85a34', MANE2 = '#dd9459', HOOF = '#5d3b36', BOX = '#d0985c', TROUSER = '#3c5f86', RED = '#d8432f', CLOTH = '#2f7f86', BRASS = '#dba63f';

function build(level) {
  const parts = [], add = (what, m, bone) => parts.push([made(what, m), bone]), rich = level === 0;
  const face0 = (p) => mix(mix(SKIN, '#ffd6a8', smoothstep(0.02, 0.05, p.y)), '#f2ab80', smoothstep(0.02, -0.06, p.y)), faceAt = (p) => face0({ y: p.y - 0.318 });
  const head = blob([0, 0.318, 0.02], [0.067, 0.06, 0.06], { sides: lod(level, 13, 6), rings: lod(level, 6, 3), paint: face0 }), hit = skin(head);
  const eyes = [1, -1].map((s) => spot(hit, { yaw: s * 28, y: 0.313, axis: [0, 0.02] })), mouth = spot(hit, { y: 0.288 });
  const rig = makeRig({
    turn: { axis: 'y', channel: 4 },
    ...twice('front', (s) => ({ parent: 'turn', pivot: [s * 0.036, 0.1, 0.065], axis: 'x', channel: s > 0 ? 0 : 1 })),
    ...twice('back', (s) => ({ parent: 'turn', pivot: [s * 0.036, 0.1, -0.075], axis: 'x', channel: s > 0 ? 2 : 3 })),
    neck: { parent: 'turn', pivot: [0, 0.15, 0.09], axis: 'x', channel: 5 },
    man: { parent: 'turn', pivot: [0, 0.18, 0], axis: 'x', channel: 6 },
    look: { parent: 'man', axis: 'y', channel: 7 },
    arm: { parent: 'man', pivot: [0.04, 0.245, 0.015], axis: 'z', channel: 9 },
    canopy: { parent: 'man', pivot: [-0.03, 0.42, -0.005], axis: 'y', channel: 8 },
    ...faceBones('look', { eyes, mouth }),
  });
  add('skin', head, 'look');

  // Horse: a plump loaf with a rump and a chest, a big soft head on an arched neck.
  const hide = (y0, y1) => (t, p) => mix(HORSE2, HORSE, smoothstep(y0, y1, p.y));
  add('velvet', limb([[0, 0.142, -0.115, 0.05], [0, 0.138, -0.075, 0.064], [0, 0.131, -0.01, 0.0585], [0, 0.137, 0.055, 0.061], [0, 0.146, 0.092, 0.049]], { sides: lod(level, 11, 5), rings: lod(level, 5, 1), caps: level ? 1 : 2, both: true, paint: hide(0.07, 0.14) }), 'turn');
  add('velvet', limb([[0, 0.142, 0.062, 0.052], [0, 0.18, 0.108, 0.042], [0, 0.222, 0.138, 0.0345], [0, 0.25, 0.146, 0.034]], { sides: lod(level, 9, 5), rings: lod(level, 3, 1), caps: 1, paint: hide(0.1, 0.18) }), 'neck');
  const nag = limb([[0, 0.264, 0.128, 0.034], [0, 0.257, 0.16, 0.0405], [0, 0.24, 0.195, 0.0345], [0, 0.226, 0.224, 0.0325], [0, 0.219, 0.24, 0.029]], { sides: lod(level, 10, 5), rings: lod(level, 4, 1), caps: level ? 1 : 2, both: true, paint: (t, p, c) => mix(mix(HORSE, HORSE2, 0.5 * smoothstep(0, -1, c) * smoothstep(0.7, 0.2, t)), '#f2a78c', smoothstep(0.62, 0.92, t) * 0.8) });
  add('velvet', nag, 'neck');
  const nose = skin(nag);
  // Mane and tail in thick locks.
  const mane = [[0.297, 0.139, 0.062, 0.6], [0.29, 0.117, 0.062, 0.2], [0.268, 0.1, 0.062, 0.8], [0.242, 0.087, 0.06, 0.1], [0.214, 0.072, 0.056, 0.6]];
  if (level === 2) add('hair', limb([[0, 0.3, 0.158, 0.012], [0, 0.302, 0.118, 0.024], [0, 0.25, 0.088, 0.025], [0, 0.19, 0.068, 0.016]], { sides: 4, rings: 2, caps: 1, both: true, paint: MANE }), 'neck');
  else {
    add('velvet', limb([[0, 0.296, 0.15, 0.012], [0, 0.297, 0.12, 0.021], [0, 0.25, 0.094, 0.021], [0, 0.19, 0.07, 0.014]], { sides: lod(level, 5, 4), rings: lod(level, 4, 2), caps: 1, both: true, paint: MANE }), 'neck');
    const list = [{ p: [0.004, 0.302, 0.146], n: [0.15, 1, 0.5], dir: [-0.15, -0.3, 1], len: 0.055, w: 0.017, lift: 0.3, curl: 0.2, tone: 0.8 }];
    mane.forEach(([y, z, len, tone], i) => { for (const s of i % 2 ? [-1, 1] : [1, -1]) list.push({ p: [s * 0.008, y, z], n: [s, 0.35, -0.3], dir: [s * 0.35, -1, -0.45 + 0.1 * i], len: len * (s > 0 ? 1 : 0.85), w: 0.0165, lift: 0.3, curl: 0.4, tone: s > 0 ? tone : 1 - tone }); });
    for (const m of locks(level, level ? list.filter((_, i) => i % 2 === 0) : list, (t, tone) => mix(MANE, MANE2, 0.15 + 0.7 * tone * smoothstep(0.1, 0.9, t)))) add('velvet', m, 'neck');
  }
  // The tail: one full bunch that swings out and gathers to a point, two loose strands beside it.
  for (const [x, w, end, tone] of level === 2 ? [[0, 1.2, 0, 0.5]] : [[0, 1, 0, 0.5], [0.019, 0.72, 0.02, 0.95], [-0.02, 0.76, 0.01, 0.15]]) add('velvet', limb([[x * 0.2, 0.168, -0.146, 0.012 * w], [x * 0.6, 0.184, -0.174, 0.0175 * w], [x, 0.158, -0.203, 0.021 * w], [x * 1.25, 0.116 + end * 0.5, -0.205, 0.0205 * w], [x * 1.3, 0.083 + end, -0.194, 0.0145 * w], [x * 1.7, 0.056 + end, -0.198, 0.0012]], { sides: lod(level, 7, 3), rings: lod(level, 8, 2), caps: 1, paint: (t) => mix(MANE, MANE2, tone * smoothstep(0.1, 0.9, t)) }), 'turn');
  // Saddle cloth with a yellow hem, a brass bell on a red collar.
  add('velvet', limb([[0, 0.1385, -0.05, 0.0675], [0, 0.1375, 0, 0.0665], [0, 0.1395, 0.046, 0.0668]], { sides: lod(level, 11, 5), rings: lod(level, 2, 1), caps: 1, end: 0.12, both: true, paint: (t, p) => mix('#1e5661', CLOTH, smoothstep(0.09, 0.17, p.y)) }), 'turn');
  if (level < 2) {
    for (const z of [-0.0505, 0.0465]) add('velvet', turn(rolled(0.0672, 0, 0.0036, { sides: lod(level, 14), around: level ? 3 : 4, paint: COAT }), { x: 90, move: [0, 0.1385, z] }), 'turn');
    add('leather', turn(rolled(0.0395, 0, 0.0052, { sides: lod(level, 14), around: level ? 3 : 4, paint: RED }), { x: 38, move: [0, 0.187, 0.115] }), 'neck');
    add('brass', turned([[0.0135, 0], [0.0125, 0.004], [0.0095, 0.012], [0.006, 0.0175], [0, 0.019]], { sides: lod(level, 8, 6), rings: 0, at: [0, 0.139, 0.152], paint: BRASS }), 'neck');
  }
  for (const [n, s] of PAIR) {
    const e = spot(nose, { yaw: s * 62, y: 0.263, axis: [0, 0.165] });
    parts.push([disc(e, { rx: 0.0125, ry: 0.0155, lift: 0.0015, bulge: 0.003, rings: rich ? 2 : 1, sides: level ? 6 : 16, paint: (r, x, y) => mix('#241a1e', '#7a4a34', smoothstep(0.1, -0.7, y) * (r > 0.95 ? 0 : 1)) }), 'neck']);
    if (level < 2) parts.push([disc(e, { x: 0.0035, y: 0.0055, rx: 0.0046, lift: 0.0052, rings: 1, sides: level ? 5 : 10, paint: '#ffffff' }), 'neck']);
    if (rich) parts.push([disc(spot(nose, { yaw: s * 28, y: 0.229, axis: [0, 0.2] }), { rx: 0.0042, ry: 0.0055, tilt: s * -20, lift: 0.001, rings: 1, sides: 8, paint: '#a8594e' }), 'neck']);
    if (level < 2) add('velvet', limb([[s * 0.02, 0.286, 0.133, 0.01], [s * 0.029, 0.306, 0.133, 0.0145], [s * 0.034, 0.327, 0.136, 0.0105], [s * 0.035, 0.345, 0.141, 0.002]], { sides: level ? 4 : 6, rings: level ? 2 : 4, caps: 1, flat: 0.5, paint: (t, p, c) => mix(HORSE, '#f0a088', smoothstep(0.25, 0.8, c) * smoothstep(1, 0.7, t)) }), 'neck');
    for (const [bone, z] of [['front', 0.066], ['back', -0.078]]) add('velvet', limb([[s * 0.033, 0.122, z, 0.0295], [s * 0.0365, 0.085, z, 0.0225], [s * 0.038, 0.048, z + 0.001, 0.019], [s * 0.0385, 0.029, z + 0.002, 0.0235], [s * 0.0385, 0.009, z + 0.003, 0.0245]], { sides: lod(level, 7, 4), rings: lod(level, 5, 1), caps: 1, end: 0.3, paint: (t, p) => mix(mix(HORSE2, HORSE, smoothstep(0.04, 0.1, p.y)), HOOF, smoothstep(0.0265, 0.0235, p.y)) }), `${bone}${n}`);
    // His legs hang down the saddle: wide trousers, tucked into black cloth boots.
    add('velvet', limb([[s * 0.034, 0.197, 0.01, 0.0225], [s * 0.064, 0.182, 0.028, 0.0225], [s * 0.074, 0.152, 0.03, 0.0215], [s * 0.074, 0.134, 0.029, 0.0195]], { sides: lod(level, 6, 3), rings: lod(level, 4, 1), caps: 1, paint: (t) => mix('#5f86ad', TROUSER, smoothstep(0.1, 0.8, t)) }), 'man');
    add('horn', limb([[s * 0.074, 0.138, 0.028, 0.0145], [s * 0.074, 0.115, 0.03, 0.0155], [s * 0.076, 0.108, 0.048, 0.0155], [s * 0.077, 0.109, 0.062, 0.0125]], { sides: lod(level, 6, 3), rings: lod(level, 3, 1), caps: 1, paint: (t, p) => mix('#f4ead6', '#3a2f3c', smoothstep(0.101, 0.104, p.y)) }), 'man');
    if (level < 2) add('skin', blush(spot(hit, { yaw: s * 52, y: 0.293, axis: [0, 0.02] }), 0.016, '#ff7f66', faceAt, level, 0.8), 'look');
  }
  // Rain coat: it flares over the saddle, falls in folds and ends in a thick hem.
  const fold = (a) => Math.cos(a * 7 + 0.6);
  add('velvet', turned([[0, 0.172], [0.05, 0.172], [0.0705, 0.176], [0.069, 0.183], [0.062, 0.2], [0.05, 0.226], [0.041, 0.25], [0.031, 0.268], [0, 0.278]], {
    sides: lod(level, 17, 6), rings: lod(level, 6, 3), shape: (p, { a }) => { const k = level === 2 ? 0 : smoothstep(0.235, 0.18, p.y) * 0.055 * fold(a); p.x *= 1 + k; p.z *= 1 + k; },
    paint: (p, { a }) => mix(mix(COAT2, COAT, smoothstep(0.172, 0.21, p.y) * (0.72 + 0.28 * fold(a))), LIT, 0.55 * smoothstep(0.22, 0.262, p.y)),
  }), 'man');
  if (level < 2) {
    add('velvet', rolled(0.0315, 0.268, 0.0085, { h: 0.0075, sides: lod(level, 9), around: level ? 3 : 5, at: [0, 0, 0.004], paint: (p) => mix(COAT2, LIT, smoothstep(0.262, 0.274, p.y)) }), 'man');
    const front = skin(turned([[0.07, 0.175], [0.05, 0.226], [0.031, 0.268]], { sides: 16, rings: 6, paint: COAT }));
    for (const y of rich ? [0.246, 0.222, 0.198] : []) add('brass', blob(spot(front, { y, yaw: 8 }).centre.p.toArray(), 0.0052, { sides: rich ? 6 : 4, rings: 3, paint: BRASS }), 'man');
    // The strap of his bag.
    if (rich) add('leather', stroke(spot(front, { y: 0.222, yaw: 0 }), [[-0.034, 0.034], [-0.006, 0.006], [0.03, -0.028]], 0.0085, '#8c4a32', { lift: 0.0022, steps: 7 }), 'man');
  }
  // Sleeves with turned-up cuffs, mittens of hands.
  const sleeve = (rows, bone) => {
    add('velvet', limb(rows, { sides: lod(level, 6, 3), rings: lod(level, 3, 1), caps: 1, paint: (t) => mix(LIT, COAT, smoothstep(0, 0.5, t)) }), bone);
    const [x, y, z] = rows[rows.length - 1], [u, v, w] = spline(rows, 0.8), d = Math.hypot(x - u, y - v, z - w), at = (k) => [x + ((x - u) / d) * k, y + ((y - v) / d) * k, z + ((z - w) / d) * k];
    if (level < 2) add('velvet', limb([[...at(-0.004), 0.0195], [...at(0.004), 0.0205]], { sides: lod(level, 6), rings: 1, caps: rich ? 2 : 1, end: 0.35, both: true, paint: COAT2 }), bone);
    add('skin', limb([[...at(0.002), 0.0115], [...at(0.013), 0.0145], [...at(0.021), 0.0125]], { sides: lod(level, 7, 3), rings: lod(level, 2, 1), caps: rich ? 2 : 1, paint: SKIN }), bone);
  };
  sleeve([[0.03, 0.255, 0.012, 0.0165], [0.058, 0.236, 0.024, 0.018], [0.066, 0.216, 0.052, 0.0185]], 'arm');
  sleeve([[-0.03, 0.255, 0.01, 0.0165], [-0.062, 0.24, 0.018, 0.018], [-0.0715, 0.25, 0.034, 0.0185]], 'man');
  // Hair: one smooth head of it with a thick edge: a swept fringe over the brow, long in front of the ears and at the nape. A bun with a red cord.
  const brow = (a) => { const b = Math.abs(a); return lerp(0.021 - 0.05 * smoothstep(0.75, 1.25, b) + 0.012 * smoothstep(1.35, 1.7, b), -0.047, smoothstep(1.7, 2.6, b)) - (b < 1 ? 0.0115 * Math.abs(Math.sin((a + 0.25) * 3.6)) ** 1.5 * smoothstep(1, 0.7, b) : 0); };
  const comb = level === 2 ? [0, 0.5, 1] : level ? [0, 0.12, 0.5, 0.8, 1] : [0, 0.04, 0.1, 0.24, 0.42, 0.6, 0.78, 0.9, 1];
  add('velvet', turned(comb.map((t) => [1, t]), { sides: [40, 18, 8][level], rings: 0,
    shape: (p, { a, t }) => {
      const i = Math.round(t * (comb.length - 1)), u = comb[i], y0 = brow(a), y = 0.0605 - (0.0605 - y0) * (1 - u) ** 1.8, r = u === 1 ? 0.0001 : Math.sqrt(Math.max(0, 1 - (y / 0.0625) ** 2)), k = level === 2 ? 1.1 : i === 0 ? 0.98 : i === 1 && !level ? 1.1 : 1.13 - 0.03 * u;
      p.set(Math.sin(a) * r * 0.067 * k, 0.318 + y * 1.07, 0.02 + Math.cos(a) * r * 0.06 * k - 0.005 * smoothstep(0.3, -0.6, Math.cos(a)));
    },
    paint: (p) => mix(mix(HAIR, '#7a4f40', smoothstep(0.27, 0.34, p.y)), HAIR2, 0.8 * smoothstep(0.345, 0.385, p.y)) }), 'look');
  if (level < 2) {
    for (const s of rich ? [1, -1] : []) add('velvet', limb([[s * 0.069, 0.318, 0.036, 0.008], [s * 0.0735, 0.297, 0.041, 0.0095], [s * 0.0715, 0.277, 0.046, 0.0065], [s * 0.0665, 0.262, 0.05, 0.001]], { sides: 7, rings: 6, caps: 1, flat: 0.6, paint: (t) => mix('#7a4f40', HAIR, t) }), 'look');
    add('velvet', blob([0, 0.397, -0.014], [0.0245, 0.0215, 0.0245], { sides: lod(level, 7, 5), rings: lod(level, 4, 3), paint: (p) => mix(HAIR, HAIR2, 0.7 * smoothstep(-0.005, 0.018, p.y)) }), 'look');
    add('velvet', rolled(0.0165, 0.384, 0.0048, { sides: lod(level, 7), around: level ? 3 : 4, at: [0, 0, -0.013], paint: RED }), 'look');
  }

  // Parcel: a box with soft corners, paper tape, a knotted string and a red seal.
  const c = [0, 0.232, -0.1], w = (v, r) => Math.sign(v) * Math.abs(v / r) ** 0.45 * r;
  const crate = (r, paint, sides, rings) => blob(c, r, { sides, rings, pow: 0.28, shape: (p) => { p.x = w(p.x, r[0]); p.z = w(p.z, r[2]); }, paint });
  add('clay', crate([0.062, 0.049, 0.046], (p) => mix('#9c6436', mix(BOX, '#edc08a', 0.5 * smoothstep(0.03, 0.05, p.y)), smoothstep(-0.055, 0.02, p.y)), [20, 8, 4][level], [8, 5, 3][level]), 'turn');
  if (level < 2) {
    add('velvet', crate([0.0635, 0.0085, 0.0475], RED, level ? 8 : 20, level ? 3 : 4), 'turn');
    const pull = (v, e) => Math.sign(v) * Math.abs(v) ** e; // the same round trip over top and bottom
    add('velvet', turned([[1, -0.0078], [1.02, 0], [1, 0.0078]], { sides: rich ? 32 : 12, rings: 0, at: c, shape: (p, { a }) => { const x = p.y, k = Math.hypot(p.x, p.z); p.set(x, pull(Math.cos(a), 0.28) * 0.0502 * k, pull(Math.sin(a), 0.126) * 0.0468 * k); }, paint: RED }), 'turn');
    for (const s of rich ? [1, -1] : []) add('velvet', limb([[0, 0.284, -0.1, 0.004], [s * 0.012, 0.296, -0.098, 0.006], [s * 0.025, 0.292, -0.097, 0.0062], [s * 0.018, 0.283, -0.098, 0.004]], { sides: rich ? 6 : 4, rings: rich ? 5 : 2, caps: 1, paint: mix(RED, '#ff8a66', 0.35) }), 'turn');
  }

  // Umbrella of oiled paper: eight ribs, a scalloped edge with a rolled hem, bamboo below.
  const R = 0.168, H = 0.078, y0 = 0.424, cx = -0.03, ribs = 8, sides = [40, 16, 8][level], off = (m) => m.translate(cx, y0, -0.005);
  const dip = (a) => Math.abs(Math.sin((a * ribs) / 2)), sail = (p, a, under = 0) => { const r = Math.hypot(p.x, p.z) / R, q = dip(a), k = 1 - 0.05 * q * r; p.y = H * (1 - r ** 2.1) + 0.014 * q * r ** 3 - 0.006 * q * Math.sin(Math.PI * Math.min(1, r)) - under; p.x *= k; p.z *= k; };
  const rings = [[1, 0.95, 0.78, 0.52, 0.24, 0], [1, 0.6, 0.25, 0], [1, 0.6, 0]][level];
  add('horn', off(turned(rings.map((r) => [r * R, 0]), { sides, rings: 0, shape: (p, { a }) => sail(p, a), paint: (p, { a }) => { const r = Math.hypot(p.x, p.z) / R; return r > 0.93 ? (level ? mix(COAT, COAT2, 0.7) : '#c9651f') : mix(mix(mix(LIT, COAT, smoothstep(0, 0.6, r)), COAT2, 0.4 * smoothstep(0.55, 1, r)), COAT2, 0.42 * (1 - dip(a)) * smoothstep(0.04, 0.3, r)); } })), 'canopy');
  if (level < 2) {
    const low = turned((rich ? [0.985, 0.6, 0.05] : [0.97, 0.05]).map((r) => [r * R, 0]), { sides, rings: 0, shape: (p, { a }) => sail(p, a, 0.0045), paint: (p) => mix('#b8641f', '#f0a436', smoothstep(0.2, 1, Math.hypot(p.x, p.z) / R)) });
    add('horn', off(low.flip(true)), 'canopy');
    const hem = Array.from({ length: sides + 1 }, (_, i) => { const a = (i / sides) * TAU, p = { x: Math.sin(a) * R, y: 0, z: Math.cos(a) * R }; sail(p, a, 0.002); return [p.x, p.y, p.z, 0.0042]; });
    add('horn', off(limb(hem, { sides: rich ? 4 : 3, rings: sides, caps: 1, face: [0, 1, 0], paint: (t, p, k) => mix('#b8531c', '#ffb23a', 0.5 + 0.5 * k) })), 'canopy');
    for (let i = 0; i < ribs; i++) {
      const a = (i / ribs) * TAU, row = (r, dy, q) => [Math.sin(a) * r * R, H * (1 - r ** 2.1) - dy, Math.cos(a) * r * R, q];
      if (rich) add('wood', off(limb([row(0.1, 0.008, 0.003), row(0.45, 0.0075, 0.003), row(0.75, 0.0065, 0.0026), row(1, 0.004, 0.0024)], { sides: 3, rings: 3, caps: 1, paint: '#8a5230' })), 'canopy');
      add('brass', off(blob([Math.sin(a) * R * 1.012, -0.002, Math.cos(a) * R * 1.012], 0.0052, { sides: rich ? 6 : 3, rings: rich ? 3 : 2, paint: BRASS })), 'canopy');
    }
    add('brass', off(rolled(0.0145, H - 0.0005, 0.0045, { sides: lod(level, 7), around: level ? 3 : 4, paint: BRASS })), 'canopy');
  }
  add('paint', off(blob([0, H + 0.01, 0], [0.0135, 0.0145, 0.0135], { sides: lod(level, 8, 4), rings: lod(level, 5, 2), paint: (p) => mix('#a92a26', '#f0644a', smoothstep(-0.008, 0.01, p.y)) })), 'canopy');
  const pole = [[-0.0785, 0.222, 0.0545], [-0.084, 0.285, 0.05], [-0.072, 0.365, 0.033], [cx, y0 + H, -0.005]];
  add('horn', limb(pole.map((p) => [...p, 0.0062]), { sides: level === 2 ? 3 : level ? 4 : 7, rings: level ? 2 : 4, caps: 1, both: true, paint: (t) => mix('#b98a4a', '#e2c079', smoothstep(0, 0.4, t)) }), 'man');
  if (rich) for (const t of [0.03, 0.42, 0.62]) { const p = spline(pole, t); add('horn', blob(p, [0.0082, 0.0036, 0.0082], { sides: 7, rings: 3, paint: '#9a6a36' }), 'man'); }
  parts.push(...gaze(level, { eyes, mouth, rx: 0.0148, ry: 0.0198, iris: '#8a4a24', home: 'look', smile: [0.0115, 0.0055], open: [0.014, 0.013], lift: 0.0016, lash: 0.85 }));
  return { rig, parts };
}

const STEP = [0, 0.5, 0.5, 0];
function move(out, a, A) {
  const go = A.go, still = 1 - go, idle = a.anim === 'idle' || a.anim === 'talk' ? still : 0, f = A.phase, run = smoothstep(2, 5, A.speed);
  for (let i = 0; i < 4; i++) { const own = wave(f, 1, STEP[i]), pair = wave(f, 1, i < 2 ? 0 : 0.45); out[i] = go * 0.75 * (own + (pair - own) * run); }
  const bounce = go * Math.abs(wave(f, run > 0.5 ? 0.5 : 1));
  A.lift += bounce * (0.018 + 0.045 * run); A.pitch += go * run * 0.1 * wave(f, 1, 0.2);
  // The horse nods and paws, he lifts his hat hand, the umbrella turns all the time.
  const greet = max(idle * hold(habit(a, 6.2, 1.8, 0.2, 0.2), 0.2), a.anim === 'talk' ? 0.5 + 0.5 * wave(A.t, 0.5) : 0, a.anim === 'wave' ? 1 : 0), graze = idle * hold(habit(a, 8.9, 2.4, 0.65, 0.3), 0.25);
  out[1] -= 0.7 * idle * bump(habit(a, 5.1, 0.8, 0.5, 0.3)) * max(0, wave(a.time, 3));
  if (a.anim === 'paw') out[0] = 0.6 * wave(A.t, 2.2) - 0.2;
  if (a.anim === 'attack' || A.power) { const up = max(A.power, max(0, -A.strike)); A.pitch += 0.3 * up; out[0] -= 0.8 * up; out[1] -= 0.6 * up; }
  if (A.sit || A.doze) { const k = max(A.sit, A.doze); out[0] = out[1] = -1.4 * k; out[2] = out[3] = 1.4 * k; A.sink = 0.07 * k; }
  out[4] = A.twist;
  out[5] = 0.5 * A.bob + 0.1 * wave(a.time, 0.4, a.seed) + 0.75 * graze + 0.35 * A.doze + 0.3 * A.sit + 0.5 * A.munch + 0.18 * go * wave(f, 2, 0.2) - 0.25 * A.startle - 0.3 * A.power;
  out[6] = 0.3 * A.bob + 0.12 * go * run - 0.12 * A.gather + 0.25 * A.hide + 0.18 * A.doze + 0.15 * A.sit - 0.12 * A.power + 0.1 * A.strike;
  out[7] = A.look * 0.9 + 0.3 * A.sway + 0.45 * idle * (1 - greet) * key(habit(a, 7.3, 2.2, 0.45, 0.2), [0, 0, 0.12, 1, 0.45, 1, 0.57, -1, 0.88, -1, 1, 0]);
  out[8] = ((a.time * 0.5 + f * go) % 1) * (Math.PI / 2); // a quarter turn looks like none: the panels repeat
  out[9] = greet * (2.1 + 0.4 * wave(a.time, 2.4)) + 2 * A.cheer + 0.3 * A.cheer * wave(A.t, 3.8) + 1.8 * A.power + 0.8 * A.startle + 0.9 * max(0, A.strike) + 0.5 * A.hide + 0.15 * go * wave(f, 2);
}

defineYao({ id: 'qingji', height: 0.51, radius: 0.22, lean: 0.8, gait: { kind: 'walk', reach: [0.42, 1.9] }, build, move });
