// Things that change in the story, drawn as actors (../actors.js): what stands in the two yards of the hall, and what the
// inn keeps by its door. Fields the poses read: k = how far it has changed (0..1), stone, variant.
import { PolyMesh, box, cone, cylinder, merge } from '../../modeler/index.js';
import { bead, horn, limb, makeRig, onBone } from '../../assets/animals-kit.js';
import { BODY, defineActor } from '../actors.js';

const { sin, cos, max, min, PI } = Math;
const smooth = (a, b, x) => { const t = min(1, max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const shade = (a, b) => ({ s, t }) => (s > 0.2 ? a : t > 0.96 ? a : b);
/** A turned shape: rings [y, radius] from the bottom to the top. */
const turned = (rings, paint, sides = 14) => limb([...rings].reverse().map(([y, r, rz = r, z = 0]) => [y, z, r, rz]), paint, { sides });
const block = (w, h, d, c, [x, y, z] = [0, 0, 0], turn = 0) => { const m = box({ size: [w, h, d] }); if (turn) m.rotateY(turn); return m.bevel({ width: min(w, h, d) * 0.14, angle: 40 }).color(c).translate(x, y, z); };
const plain = (w, h, d, c, [x, y, z] = [0, 0, 0]) => box({ size: [w, h, d] }).color(c).translate(x, y, z);

/** parts(level) -> [[mesh, bone], …]; the rig always starts with the resting bone `root`. */
function prop(id, { height, radius, bones = {}, parts, pose, size = height }) {
  const rig = makeRig({ root: { pivot: [0, 0, 0], axis: 'y', channel: 15 }, ...bones });
  defineActor({
    id, size, height, radius, stride: 1, lean: 0, far: 70, capacity: 6,
    model: (level) => ({ rig, mesh: merge(...parts(level).map(([mesh, bone = 'root']) => onBone(rig, mesh, bone))) }),
    pose(out, a) { pose?.(out, a, a.k ?? 0); },
  });
}
/** How it jumps when somebody tries something on it. */
const nudge = (a) => (a.anim === 'bump' ? sin(min(1, a.animTime / 0.6) * PI * 4) * (1 - min(1, a.animTime / 0.6)) : 0);

// ------------------------------------------------------------------ west yard

const flame = (x, z, h, r, c) => limb([[0.95 + h, z, 0.01, 0.01], [0.95 + h * 0.72, z, r * 0.42, r * 0.36], [0.95 + h * 0.36, z, r, r * 0.86], [0.95 + h * 0.1, z, r * 0.8, r * 0.7], [0.93, z, r * 0.3, r * 0.3]], ({ t }) => c[t < 0.35 ? 0 : t < 0.7 ? 1 : 2], { sides: 7, x: x || 1e-6 });
prop('prop-stove', {
  height: 1.9, radius: 0.62,
  bones: {
    fa: { pivot: [0, 0.95, 0], axis: 'scale', channel: 0 }, fb: { pivot: [0.2, 0.95, 0.1], axis: 'scale', channel: 1 }, fc: { pivot: [-0.2, 0.95, -0.04], axis: 'scale', channel: 2 },
    steam: { pivot: [0, 1, 0], axis: 'scale', channel: 3 }, glow: { pivot: [0, 0.4, 0.52], axis: 'scale', channel: 4 },
  },
  parts(level) {
    const n = [16, 11, 7][level], list = [
      [turned([[0, 0.46], [0.1, 0.52], [0.16, 0.47], [0.4, 0.6], [0.66, 0.62], [0.84, 0.54], [0.92, 0.58], [0.98, 0.56], [0.98, 0.42], [0.8, 0.36]], ({ y, s }) => (y > 0.86 ? '#d98f62' : y < 0.14 ? '#8c4f38' : s > 0.3 ? '#cf7a50' : '#bd6844'), n)],
      [block(0.46, 0.36, 0.14, '#5b352a', [0, 0.4, 0.53])], [plain(0.34, 0.24, 0.05, '#ffb03a', [0, 0.38, 0.6]), 'glow'],
      [flame(0, 0, 0.82, 0.3, ['#ffd257', '#ff8f2e', '#f1602a']), 'fa'], [flame(0.2, 0.1, 0.56, 0.2, ['#ffe58a', '#ffb23c', '#f57a2c']), 'fb'], [flame(-0.2, -0.04, 0.62, 0.2, ['#ffdf74', '#ffa233', '#f16a28']), 'fc'],
      [merge(...[[0, 1.15, 0, 0.3], [0.22, 1.42, 0.05, 0.24], [-0.18, 1.55, -0.04, 0.27], [0.06, 1.8, 0, 0.2]].map(([x, y, z, r]) => bead([x, y, z], r, '#f4f6f4', level < 2))), 'steam'],
    ];
    if (level < 2) for (const s of [-1, 1]) list.push([horn([[s * 0.58, 0.72, 0.1], [s * 0.76, 0.76, 0], [s * 0.58, 0.72, -0.1]], () => 0.045, () => '#7a4531', 5)]);
    return list;
  },
  pose(out, a, k) {
    const t = a.time, big = a.anim === 'feed' ? 1 + 0.5 * sin(min(1, a.animTime / 1.2) * PI) : 1, on = (1 - smooth(0, 0.3, k)) * big;
    out[0] = on * (0.92 + 0.1 * sin(t * 9) + 0.06 * sin(t * 23)); out[1] = on * (0.86 + 0.18 * sin(t * 11 + 2)); out[2] = on * (0.86 + 0.18 * sin(t * 13 + 4));
    out[3] = smooth(0.1, 0.5, k) * (1 - smooth(0.6, 1, k)) * 1.3; out[4] = 1 - smooth(0, 0.6, k);
    BODY.roll = nudge(a) * 0.06; BODY.squash = 1 + 0.02 * sin(t * 9) * on;
  },
});

const SLATS = 6, SLAT = 0.31, TOP = 2.02;
prop('prop-shutter', {
  height: 2.45, radius: 0.7,
  bones: Object.fromEntries(Array.from({ length: SLATS }, (_, i) => [`s${i}`, { parent: i ? `s${i - 1}` : null, pivot: [0, TOP - i * SLAT, 0.06], axis: 'x', channel: i ? 1 : 0, gain: i ? 1.25 : 1 }])),
  parts(level) {
    const rust = ['#b3683e', '#a55a36', '#bd7748', '#9c5233', '#b06640', '#a86038'], list = [];
    for (const s of [-1, 1]) { list.push([block(0.2, 2.2, 0.24, '#6f8a8d', [s * 1.12, 1.1, 0])]); list.push([block(0.4, 0.12, 0.5, '#8f9a98', [s * 1.12, 0.06, 0])]); }
    list.push([block(2.6, 0.36, 0.5, '#7e999b', [0, 2.22, 0])]);
    if (level < 2) list.push([plain(1.3, 0.2, 0.03, '#f2c14c', [0, 2.22, 0.26])]);
    for (let i = 0; i < SLATS; i++) {
      list.push([plain(2.04, SLAT * 0.98, 0.07, rust[i], [0, TOP - (i + 0.5) * SLAT, 0.03]), `s${i}`]);
      if (level < 2) { list.push([plain(2.04, 0.06, 0.05, '#8a4a30', [0, TOP - (i + 1) * SLAT + 0.05, 0.085]), `s${i}`]); list.push([plain(0.3 + (i % 3) * 0.14, 0.09, 0.02, '#cf8a52', [((i * 0.63) % 1.4) - 0.7, TOP - (i + 0.4) * SLAT, 0.075]), `s${i}`]); }
    }
    return list;
  },
  pose(out, a, k) { const e = smooth(0.25, 1, k); out[0] = -1.35 * e + nudge(a) * 0.05; out[1] = -1.0 * e + nudge(a) * 0.03; },
});

const sprout = (x, z, h, c, flower) => [
  horn([[x, 0.1, z], [x * 1.2, h * 0.5, z * 1.2], [x * 1.45, h, z * 1.45]], (t) => 0.035 * (1.2 - t), () => '#5d9a48', 5),
  ...[-1, 1].map((s) => limb([[h * 0.95, z * 1.3 + s * 0.02, 0.01, 0.01], [h * 0.78, z * 1.3 + s * 0.1, 0.09, 0.03], [h * 0.55, z * 1.2, 0.02, 0.02]], () => c, { sides: 5, x: x * 1.3 + s * 0.1 || 1e-6 })),
  ...(flower ? [bead([x * 1.45, h + 0.05, z * 1.45], [0.13, 0.1, 0.13], flower, true), bead([x * 1.45, h + 0.12, z * 1.45], 0.05, '#ffe08a', false)] : []),
];
prop('prop-heap', {
  height: 1.3, radius: 0.95,
  bones: { mound: { pivot: [0, 0, 0], axis: 'scale', channel: 0 }, green: { pivot: [0, 0.05, 0], axis: 'scale', channel: 1 } },
  parts(level) {
    const n = [16, 11, 7][level], lump = (a) => 1 + 0.07 * sin(a * 3 + 1) + 0.05 * sin(a * 5);
    const mound = turned([[-0.12, 1.12], [0.05, 1.08], [0.3, 0.9], [0.62, 0.66], [0.9, 0.38], [1.06, 0.14]], ({ y, s, p }) => (y > 0.8 ? '#c89a62' : s > 0.1 ? '#b98550' : sin(p.x * 7 + p.y * 5) > 0.2 ? '#a87446' : '#9f6c40'), n);
    mound.warp((p) => { const a = Math.atan2(p.x, p.z), k = p.y < 1 ? lump(a) : 1; p.x *= k; p.z *= k; return p; });
    const list = [[mound, 'mound']];
    if (level < 2) for (const [x, y, z, r] of [[0.7, 0.36, 0.5, 0.16], [-0.55, 0.5, 0.52, 0.13], [0.1, 0.24, 1, 0.12], [-0.9, 0.16, -0.1, 0.15], [0.35, 0.86, 0.2, 0.09]]) list.push([bead([x, y, z], [r, r * 0.75, r], '#d8c3a0', true), 'mound']);
    const buds = [[0, 0, 1.05, '#6fb352', '#f2788c'], [0.42, 0.3, 0.86, '#83c25c', '#ffd05a'], [-0.44, 0.26, 0.9, '#5fa84e', '#ff9d6b'], [0.3, -0.42, 0.8, '#77ba58', '#ffffff'], [-0.36, -0.38, 0.84, '#69b04f', '#f2a0c8'], [0.02, 0.52, 0.62, '#8ccb62', '#fff0a8']];
    for (const [x, z, h, c, f] of buds.slice(0, level > 1 ? 3 : 6)) for (const m of sprout(x || 0.01, z || 0.01, h, c, f)) list.push([m, 'green']);
    list.push([merge(...[[0.3, 0.3], [-0.32, 0.22], [0, -0.35], [-0.1, 0.5]].map(([x, z]) => bead([x, 0.34, z], [0.36, 0.24, 0.34], '#5f9f4a', level < 2))), 'green']);
    return list;
  },
  pose(out, a, k) { out[0] = 1 - 0.52 * smooth(0.1, 0.6, k); out[1] = smooth(0.15, 0.9, k) * (1 + 0.12 * sin(k * PI)); BODY.roll = nudge(a) * 0.05; BODY.squash = a.anim === 'bump' ? 1 - 0.1 * Math.abs(nudge(a)) : 1; },
});

// ------------------------------------------------------------------ east yard

const ORDER = ['mu', 'huo', 'tu', 'jin', 'shui'];
/** The five stones: colour and shape, about 0.6 m high, standing on y. */
function stone(id, y, level) {
  const n = level > 1 ? 7 : 11;
  if (id === 'mu') return merge(limb([[y + 0.74, 0, 0.01, 0.01], [y + 0.6, 0, 0.14, 0.08], [y + 0.36, 0, 0.27, 0.13], [y + 0.14, 0, 0.2, 0.12], [y, 0, 0.08, 0.08]], shade('#6fc06a', '#46975a'), { sides: n }), box({ size: [0.035, 0.52, 0.03] }).color('#d3efb4').translate(0, y + 0.36, 0.125));
  if (id === 'huo') return merge(limb([[y + 0.8, 0.02, 0.01, 0.01], [y + 0.6, 0.02, 0.1, 0.09], [y + 0.36, 0, 0.23, 0.19], [y + 0.15, 0, 0.27, 0.22], [y, 0, 0.16, 0.14]], shade('#ff9a4a', '#e6582f'), { sides: n }), limb([[y + 0.42, 0.19, 0.01, 0.01], [y + 0.24, 0.2, 0.09, 0.05], [y + 0.12, 0.19, 0.05, 0.03]], () => '#ffe38a', { sides: 6 }));
  if (id === 'tu') return box({ size: [0.46, 0.46, 0.46] }).bevel({ width: 0.08, angle: 40 }).gradient('y', [[0, '#a8713a'], [1, '#dcae68']]).translate(0, y + 0.23, 0);
  if (id === 'jin') return cylinder({ radius: 0.34, radiusTop: 0.05, height: 0.62, segments: 3, origin: 'base', smooth: false, phase: PI / 6 }).bevel({ width: 0.05, angle: 40 }).gradient('y', [[0, '#8f9aa8'], [1, '#f1f4f6']]).translate(0, y, 0);
  return limb([[y + 0.78, 0, 0.01, 0.01], [y + 0.6, 0, 0.09, 0.09], [y + 0.36, 0, 0.23, 0.23], [y + 0.18, 0, 0.26, 0.26], [y + 0.03, 0, 0.15, 0.15]], shade('#8fd3f0', '#4a9fd2'), { sides: n });
}
prop('prop-seat', {
  height: 1.1, radius: 0.5,
  bones: Object.fromEntries(ORDER.map((id, i) => [id, { pivot: [0, 0.26, 0], axis: 'scale', channel: i }])),
  parts(level) {
    const n = [18, 12, 8][level];
    return [
      [turned([[-0.1, 0.62], [0.1, 0.62], [0.16, 0.56], [0.17, 0.42], [0.1, 0.38]], ({ y }) => (y > 0.12 ? '#efe6d2' : '#c9bda5'), n)],
      [turned([[0.05, 0.4], [0.12, 0.36], [0.14, 0.1]], () => '#8d8474', n)],
      ...ORDER.map((id) => [stone(id, 0.2, level), id]),
    ];
  },
  pose(out, a, k) {
    const i = ORDER.indexOf(a.stone);
    if (i >= 0) out[i] = k * (1 + 0.25 * sin(min(1, k) * PI)) * (1 + 0.03 * sin(a.time * 2.2 + i));
    BODY.lift = 0;
  },
});

/** The rack in front of a yard: three cards, or three stones that go one by one. */
prop('prop-rack', {
  height: 1.5, radius: 0.55,
  bones: { cards: { pivot: [0, 0.8, 0], axis: 'scale', channel: 0 }, huo: { pivot: [-0.52, 0.5, 0], axis: 'scale', channel: 1 }, tu: { pivot: [0, 0.5, 0], axis: 'scale', channel: 2 }, shui: { pivot: [0.52, 0.5, 0], axis: 'scale', channel: 3 } },
  parts(level) {
    const wood = '#a8713f', list = [[block(1.9, 0.1, 0.5, '#c08a54', [0, 0.46, 0])]];
    for (const s of [-1, 1]) list.push([block(0.12, 1.5, 0.12, wood, [s * 0.92, 0.75, -0.16])], [block(0.1, 0.46, 0.42, '#96622f', [s * 0.8, 0.23, 0])]);
    list.push([block(2.06, 0.12, 0.14, wood, [0, 1.42, -0.16])]);
    [['#4a9fd2', '#e3f2f8'], ['#e6582f', '#fdeadb'], ['#46975a', '#e8f4dc']].forEach(([c, light], i) => {
      const x = (i - 1) * 0.56;
      list.push([plain(0.42, 0.62, 0.04, '#f6d77a', [x, 0.98, -0.1]), 'cards'], [plain(0.3, 0.44, 0.02, light, [x, 0.98, -0.07]), 'cards']);
      if (level < 2) list.push([bead([x, 0.98, -0.06], [0.1, 0.13, 0.03], c, true), 'cards'], [plain(0.03, 0.18, 0.02, '#7a5230', [x, 1.34, -0.1]), 'cards']);
    });
    for (const [id, x] of [['huo', -0.52], ['tu', 0], ['shui', 0.52]]) list.push([stone(id, 0, level).scale(0.8, 0.8, 0.8).translate(x, 0.5, 0), id]);
    return list;
  },
  pose(out, a) { const left = a.left; out[0] = left ? 0 : 1; if (left) { out[1] = left.huo ?? 1; out[2] = left.tu ?? 1; out[3] = left.shui ?? 1; } },
});

// ------------------------------------------------------------------ the inn's door

prop('prop-deal', {
  height: 1.1, radius: 0.4,
  bones: { move: { pivot: [0, 0, 0], axis: 'scale', channel: 0 }, timer: { pivot: [0, 0, 0], axis: 'scale', channel: 1 }, song: { pivot: [0, 0, 0], axis: 'scale', channel: 2 }, hand: { parent: 'timer', pivot: [0, 0.78, 0.2], axis: 'z', channel: 3 } },
  parts(level) {
    const n = level > 1 ? 7 : 12, legs = (x, z, h, w, c) => [-1, 1].flatMap((a) => [-1, 1].map((b) => plain(0.06, h, 0.06, c, [x + a * w, h / 2, z + b * w])));
    const list = [ // the empty box of the repeller with a pot of flowers on it
      [block(0.62, 0.62, 0.44, '#aab4b6', [0, 0.33, 0]), 'move'], [plain(0.36, 0.05, 0.02, '#6d797c', [0, 0.46, 0.225]), 'move'], [plain(0.36, 0.05, 0.02, '#6d797c', [0, 0.36, 0.225]), 'move'], [plain(0.2, 0.12, 0.02, '#f6d77a', [0.14, 0.2, 0.225]), 'move'],
      [turned([[0.63, 0.13], [0.84, 0.19], [0.88, 0.19], [0.86, 0.1]], () => '#d1754a', n), 'move'],
      // an alarm clock on a stool
      [block(0.62, 0.08, 0.5, '#c08a54', [0, 0.42, 0]), 'timer'], ...legs(0, 0, 0.4, 0.2, '#96622f').map((m) => [m, 'timer']),
      [cylinder({ radius: 0.3, height: 0.2, segments: n * 2 }).rotateX(PI / 2).color('#e2604a').translate(0, 0.78, 0.04), 'timer'], [cylinder({ radius: 0.25, height: 0.04, segments: n * 2 }).rotateX(PI / 2).color('#fffaec').translate(0, 0.78, 0.15), 'timer'],
      ...[-1, 1].map((s) => [bead([s * 0.2, 1.06, 0.04], [0.12, 0.09, 0.1], '#f2c14c', level < 2), 'timer']), [plain(0.05, 0.05, 0.03, '#2a2523', [0, 0.78, 0.19]), 'timer'], [plain(0.17, 0.035, 0.02, '#2a2523', [-0.075, 0.78, 0.185]), 'timer'], [plain(0.03, 0.2, 0.02, '#c8402f', [0, 0.87, 0.195]), 'hand'],
      // small stools in a row, and a lantern
      ...[[-0.42, 0.1, '#e98a9b'], [0, 0.22, '#5fae57'], [0.42, 0.1, '#4f9fd3']].flatMap(([x, z, c]) => [[block(0.3, 0.07, 0.3, c, [x, 0.3, z]), 'song'], ...legs(x, z, 0.28, 0.1, '#96622f').map((m) => [m, 'song'])]),
      [plain(0.05, 1.05, 0.05, '#7a5230', [0, 0.52, -0.3]), 'song'], [turned([[0.72, 0.08], [0.8, 0.17], [0.92, 0.2], [1.02, 0.15], [1.08, 0.07]], ({ y }) => (y < 0.76 || y > 1.05 ? '#8a5a2c' : '#ffb84a'), n), 'song'],
    ];
    for (const [x, z, h, c] of [[0, 0, 0.3, '#f2788c'], [0.1, 0.05, 0.22, '#ffd05a'], [-0.1, 0.04, 0.24, '#ff9d6b']]) list.push([horn([[x * 0.4, 0.86, z], [x, 0.86 + h, z]], () => 0.016, () => '#5d9a48', 4), 'move'], [bead([x, 0.88 + h, z], [0.08, 0.07, 0.08], c, level < 2), 'move']);
    if (level < 2) list.push([cone({ radius: 0.09, height: 0.1, segments: 8 }).color('#f2c14c').translate(0, 1.12, 0.04), 'timer']);
    return list;
  },
  pose(out, a) { const i = ['move', 'timer', 'song'].indexOf(a.variant); if (i >= 0) out[i] = 1; out[3] = -Math.floor(a.time) * (PI / 30); },
});

/** A stool and a low table for those who write: the person sits at the origin and looks along +Z. */
prop('prop-desk', {
  height: 0.8, radius: 0.5,
  parts(level) {
    const legs = [-1, 1].flatMap((a) => [-1, 1].map((b) => [plain(0.05, 0.5, 0.05, '#7f5a34', [a * 0.36, 0.25, 0.56 + b * 0.16])]));
    const list = [[turned([[0, 0.17], [0.05, 0.19], [0.3, 0.15], [0.36, 0.2], [0.41, 0.19]], ({ y }) => (y > 0.32 ? '#e98a5a' : '#b9824a'), [12, 8, 6][level])], [block(0.88, 0.06, 0.46, '#d3a066', [0, 0.53, 0.56])], ...legs];
    list.push([plain(0.3, 0.015, 0.22, '#fffaec', [-0.06, 0.568, 0.5])], [block(0.24, 0.06, 0.18, '#4f9fd3', [0.3, 0.59, 0.58])], [block(0.22, 0.05, 0.16, '#5fae57', [0.31, 0.645, 0.58])]);
    if (level < 2) list.push([turned([[0.56, 0.05], [0.68, 0.055]], () => '#c8402f', 8).translate(-0.32, 0, 0.62)]);
    return list;
  },
});

// ------------------------------------------------------------------ the paper crane that leads the way (guide.js)

/** A folded facet: corners in order, seen from both sides, a little thick. */
const fold = (corners, c, under = c) => {
  const n = corners.length, [a, b, d] = corners, u = b.map((v, i) => v - a[i]), w = d.map((v, i) => v - a[i]);
  const k = [u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]], l = Math.hypot(...k) / 0.006, off = (p, s) => p.map((v, i) => v + (s * k[i]) / l);
  const top = PolyMesh.fromData(corners.map((p) => off(p, 1)), [[...Array(n).keys()]]).color(c), low = PolyMesh.fromData(corners.map((p) => off(p, -1)), [[...Array(n).keys()].reverse()]).color(under);
  return merge(top, low);
};
const PAPER = ['#ffe28a', '#f6cf62', '#fff0b8'], SEAL = '#c8402f';
prop('prop-crane', {
  height: 0.5, radius: 0.3, size: 0.8,
  bones: Object.fromEntries([1, -1].flatMap((s) => [[`w${s}`, { pivot: [s * 0.03, 0.2, 0], axis: 'z', channel: s > 0 ? 0 : 1 }], [`t${s}`, { parent: `w${s}`, pivot: [s * 0.24, 0.2, 0], axis: 'z', channel: s > 0 ? 2 : 3 }]])),
  parts() {
    const list = [], nose = [0, 0.36, 0.42], tail = [0, 0.44, -0.44], keel = [0, 0.04, 0], back = [0, 0.24, 0];
    for (const s of [1, -1]) {
      const side = [s * 0.075, 0.17, 0];
      list.push([fold([[0, 0.12, 0.17], side, back], PAPER[0])], [fold([[0, 0.12, -0.17], side, back], PAPER[1])], [fold([keel, side, [0, 0.12, 0.17]], PAPER[1])], [fold([keel, side, [0, 0.12, -0.17]], PAPER[1])]);
      list.push([fold([[s * 0.03, 0.12, 0.14], nose, [0, 0.2, 0.1]], PAPER[0])], [fold([[s * 0.03, 0.12, -0.14], tail, [0, 0.2, -0.1]], PAPER[1])]); // neck and tail
      list.push([fold([nose, [s * 0.02, 0.34, 0.4], [0, 0.27, 0.53]], SEAL)]);
      const x = (v) => s * v;
      list.push([fold([[x(0.03), 0.2, 0.15], [x(0.24), 0.2, 0.13], [x(0.24), 0.2, -0.13], [x(0.03), 0.2, -0.15]], PAPER[2], PAPER[0]), `w${s}`]);
      list.push([fold([[x(0.24), 0.2, 0.13], [x(0.58), 0.2, -0.1], [x(0.24), 0.2, -0.13]], PAPER[0], PAPER[1]), `t${s}`]);
      list.push([fold([[x(0.15), 0.208, 0.055], [x(0.21), 0.208, 0], [x(0.15), 0.208, -0.055], [x(0.09), 0.208, 0]], SEAL), `w${s}`]);
    }
    return list;
  },
  pose(out, a) {
    const beat = a.beat ?? 0, f = a.flap ?? 1, w = 0.32 + sin(beat) * 0.62 * f, t = 0.1 + sin(beat - 0.9) * 0.5 * f;
    out[0] = w; out[1] = -w; out[2] = t; out[3] = -t;
    BODY.pitch = a.nose ?? 0; BODY.roll = a.bank ?? 0; BODY.lift = -sin(beat) * 0.03 * f;
  },
});

export const PROPS = ['prop-crane', 'prop-desk', 'prop-stove', 'prop-shutter', 'prop-heap', 'prop-seat', 'prop-rack', 'prop-deal'];
