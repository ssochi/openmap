// 灶蹦 and its grown form 掀盖蹦: a stove cricket that is a clay pot. Hops on two big folded legs, wears the lid as a hat,
// and the fire inside shines out of the gap. When it grows up the lid stays open and the fire comes out.
import { makeRig } from '../../../assets/animals-kit.js';
import { defineYao } from './define.js';
import { PAIR, blob, blush, disc, faceBones, gaze, girth, limb, lod, made, mix, rolled, skin, smoothstep, spline, spot, tongue, turn, turned, twice } from './kit.js';
import { bump, clamp, habit, hold, key, lerp, max, sin, wave } from './motion.js';

const SMALL = {
  id: 'zaobeng', height: 0.56, radius: 0.24, k: 1,
  pot: [[0, 0.06], [0.078, 0.06], [0.106, 0.078], [0.15, 0.125], [0.174, 0.2], [0.168, 0.275], [0.143, 0.335], [0.128, 0.366]],
  rim: [0.13, 0.372], lid: 0.172, dome: 0.082, eye: [0.042, 0.056], eyeY: 0.25, eyeYaw: 28, mouthY: 0.187, flame: 0.55, arms: 1, rest: 0,
  // Glaze: lower edge, then its drips [angle, length, width].
  glaze: 0.33, drips: [[0.1, 0.034, 0.15], [-0.62, 0.012, 0.2], [0.98, 0.05, 0.16], [-1.18, 0.092, 0.17], [1.62, 0.115, 0.19], [2.25, 0.05, 0.17], [2.85, 0.12, 0.2], [-1.85, 0.045, 0.18], [-2.45, 0.1, 0.18]],
  coat: '#ec7440', dark: '#a93f2c', light: '#f9a35c', belly: '#ffe3b4', legs: '#cf5230', feet: '#8a3a30', iron: '#545a6e', blush: '#ff6f61', gloss: '#8e3029', thin: '#d8752f',
};
const BIG = {
  id: 'zaobeng2', height: 0.98, radius: 0.36, k: 1.42,
  pot: [[0, 0.075], [0.074, 0.075], [0.1, 0.088], [0.142, 0.125], [0.17, 0.19], [0.176, 0.27], [0.156, 0.345], [0.136, 0.378]],
  rim: [0.138, 0.385], lid: 0.182, dome: 0.078, eye: [0.038, 0.049], eyeY: 0.262, eyeYaw: 27, mouthY: 0.2, flame: 1, arms: 1.35, rest: -1.72,
  glaze: 0.322, drips: [[0, 0.028, 0.1], [0.92, 0.075, 0.15], [-0.98, 0.05, 0.14], [1.42, 0.15, 0.17], [-1.5, 0.12, 0.18], [1.95, 0.06, 0.16], [2.45, 0.14, 0.18], [3.05, 0.08, 0.17], [-2.1, 0.07, 0.16], [-2.6, 0.16, 0.18]],
  coat: '#cf4f30', dark: '#7c2528', light: '#ee8240', belly: '#ffcf8e', legs: '#a93a2a', feet: '#662a2b', iron: '#474c5e', blush: '#ff8a4c', gloss: '#5f2027', thin: '#b9502a',
};

function build(S, level) {
  const { k } = S, [rr, ry] = S.rim, parts = [], big = S.rest !== 0;
  const s3 = (p) => p.map((v) => v * k), hinge = s3([0, ry + 0.02, -rr * 0.95]), wide = girth(S.pot);
  const bellyAt = (p) => smoothstep(1.1, 0.55, Math.hypot(p.x / (0.13 * k), (p.y - 0.125 * k) / (0.112 * k))) * smoothstep(0, 0.07 * k, p.z);
  const coat = (p) => mix(mix(mix(S.dark, S.coat, smoothstep(0.055 * k, 0.19 * k, p.y)), S.light, 0.6 * smoothstep(0.17 * k, 0.33 * k, p.y)), S.belly, bellyAt(p));
  const body = turned(S.pot.map(([r, y]) => [r * k, y * k]), { sides: lod(level, 23, 8), rings: lod(level, 9, 4), sz: 0.96, paint: coat });
  const hit = skin(body);
  const eyes = [1, -1].map((s) => spot(hit, { yaw: s * S.eyeYaw, y: S.eyeY * k })), mouth = spot(hit, { y: S.mouthY * k });
  const rig = makeRig({
    turn: { axis: 'y', channel: 4 },
    torso: { parent: 'turn', axis: 'y', channel: 7 },
    pot: { parent: 'torso', pivot: s3([0, 0.1, 0]), axis: 'x', channel: 8 },
    lid: { parent: 'pot', pivot: hinge, axis: 'x', channel: 3 },
    flame: { parent: 'pot', pivot: s3([0, ry - 0.03, 0]), axis: 'scale', channel: 9 },
    feeler: { parent: 'pot', pivot: s3([0, ry, 0.12]), axis: 'x', channel: 6 },
    ...twice('arm', (s) => ({ parent: 'pot', pivot: s3([s * 0.15, 0.205, 0.06]), axis: 'z', channel: 5, gain: s })),
    ...twice('hip', (s) => ({ parent: 'turn', pivot: s3([s * 0.125, 0.15, -0.045]), axis: 'x', channel: s > 0 ? 0 : 1 })),
    ...twice('knee', (s, n) => ({ parent: `hip${n}`, pivot: s3([s * 0.21, 0.29, -0.135]), axis: 'x', channel: 2 })),
    ...faceBones('pot', { eyes, mouth }),
  });
  parts.push([made('clay', body), 'pot']);

  // Glaze that ran down from the rim while the pot was fired, and stopped in fat drops: it wears it like a fringe.
  const far = (a, b) => { const d = Math.abs(a - b) % (Math.PI * 2); return Math.min(d, Math.PI * 2 - d); }, glazed = (y) => mix(S.gloss, S.thin, smoothstep(0.3 * k, ry * k, y) * 0.85);
  const edge = (a) => S.drips.reduce((y, [at, len, w]) => y - 0.42 * len * Math.exp(-((far(a, at) / (w * 1.05)) ** 2)), S.glaze - 0.003 * Math.sin(a * 3 + 1));
  const rows = level === 2 ? [[0, 0.004], [1, 0.005]] : level ? [[0, -0.004], [0.16, 0.0065], [1, 0.005]] : [[0, -0.004], [0.07, 0.0045], [0.2, 0.0085], [0.5, 0.0055], [1, 0.005]];
  const glaze = turned(rows.map(([t]) => [1, t]), {
    sides: level === 2 ? 8 : level ? 18 : 38, rings: 0, sz: 0.96,
    shape: (p, { a, t }) => { const y0 = level === 2 ? S.glaze - 0.02 : edge(a), i = Math.round(t * (rows.length - 1)), y = lerp(y0, ry - 0.004, rows[i][0]), r = wide(y) + rows[i][1]; p.set(Math.sin(a) * r * k, y * k, Math.cos(a) * r * 0.96 * k); },
    paint: (p) => glazed(p.y),
  });
  parts.push([made('enamel', glaze), 'pot']);
  if (level < 2) for (const [a, len, w] of S.drips) {
    if (len < 0.03) continue;
    const y1 = S.glaze - len, wr = w * 0.115, top = S.glaze + 0.006, end = y1 + wr * 0.7, dx = Math.sin(a), dz = Math.cos(a), at = (y, r, out) => { const q = wide(y) + out; return [dx * q, y, dz * q * 0.96, r]; };
    parts.push([made('enamel', limb([at(top, wr * 1.5, -0.008), at(lerp(top, end, 0.4), wr * 1.08, 0.0025), at(lerp(top, end, 0.75), wr * 0.92, 0.0025), at(end, wr * 1.02, 0.003)].map((v) => s3(v)), { sides: level ? 4 : 6, rings: level ? 2 : 4, caps: level ? 1 : 2, flat: 0.5, face: [dx, 0, dz], paint: (t, p) => mix(glazed(p.y), '#5c1f22', 0.35 * smoothstep(0.5, 1, t)) })), 'pot']);
  }
  // The lip is rolled over; the glaze wore thin on it.
  parts.push([made('enamel', rolled(rr * k, (ry + 0.004) * k, 0.017 * k, { h: 0.0135 * k, sides: lod(level, 21, 8), around: [6, 4, 3][level], sz: 0.96, paint: (p) => mix(S.gloss, mix(S.thin, '#ffb35a', 0.5), smoothstep((ry - 0.006) * k, (ry + 0.016) * k, p.y)) })), 'pot']);
  // Embers: a bed of coals that shows in the gap.
  const y0 = ry + 0.042, R = S.lid;
  parts.push([made('glow', turned([[rr - 0.012, ry - 0.004], [rr - 0.02, ry + 0.016], [rr - 0.036, ry + (big ? 0.022 : 0.036)], [rr * 0.45, ry + (big ? 0.022 : 0.047)], [0, ry + (big ? 0.02 : 0.05)]].map((v) => s3(v)), { sides: lod(level, big ? 11 : 13, 6), rings: 0, paint: (p, f) => mix('#e2441c', '#ffc848', smoothstep(0, 0.6, f.t)) })), 'pot']);
  if (big && !level) for (let i = 0; i < 8; i++) {
    const a = i * 0.785 + 0.3, r = 0.098 + 0.008 * Math.sin(i * 5);
    parts.push([made('glow', blob(s3([Math.sin(a) * r, ry + 0.024, Math.cos(a) * r]), s3([0.026 + 0.004 * Math.sin(i * 3), 0.017, 0.022]), { sides: 6, rings: 3, pow: 0.8, paint: (p) => mix('#ff9a28', '#6e2420', smoothstep(-0.006 * k, 0.014 * k, p.y)) })), 'pot']);
  }
  // The stove mouth in its back: a clay arch, the fire behind two iron bars.
  if (level < 2) {
    const m = spot(hit, { yaw: 180, y: 0.155 * k }), arch = (a) => (Math.cos(a) < -0.35 ? 0.35 / -Math.cos(a) * 1.35 : 1), w = (big ? 0.056 : 0.05) * k, rim = [];
    for (let i = 0; i <= 12; i++) { const a = Math.PI + (i / 12) * Math.PI * 2, q = arch(a); rim.push([Math.sin(a) * w * q, Math.cos(a) * w * q]); }
    parts.push([made('clay', disc(m, { rx: w * 1.06, lift: 0.001, rings: 1, sides: level ? 10 : 18, form: arch, paint: '#4a1c20' })), 'pot'], [made('glow', disc(m, { rx: w * 0.9, lift: 0.003, rings: 1, sides: level ? 10 : 18, form: arch, paint: (r, x, y) => mix('#ffdf74', '#ea4a1c', smoothstep(-0.5, 0.9, y + r * 0.25)) })), 'pot']);
    const P = rim.map(([x, y]) => { const v = m(x, y, 0.004 * k); return [v.p.x, v.p.y, v.p.z, 0.0125 * k]; });
    parts.push([made('clay', limb(P, { sides: level ? 4 : 6, rings: level ? 10 : 18, caps: 1, face: [0, 0, -1], paint: (t, p, c) => mix(S.dark, S.light, 0.5 + 0.5 * c) })), 'pot']);
    for (const x of [-0.34, 0.34]) { const a = m(x * w, -0.5 * w, 0.005 * k).p, b = m(x * w, 0.95 * w, 0.005 * k).p; parts.push([made('iron', limb([[...a.toArray(), 0.0062 * k], [(a.x + b.x) / 2, (a.y + b.y) / 2, (a.z + b.z) / 2 - 0.004 * k, 0.0062 * k], [...b.toArray(), 0.0062 * k]], { sides: level ? 4 : 6, rings: level ? 1 : 3, caps: 1, paint: '#4a4f63' })), 'pot']); }
  }

  // The lid: a domed cast iron hat with a rolled brim and a turned wooden knob; a little crooked on the small one.
  const D = S.dome, tilt = (m) => (big ? m : turn(m, { z: 4, about: [0, y0, 0] }));
  const hat = level === 2 ? [[0, y0 + 0.018], [R * 1.06, y0 + 0.006], [R, y0 + 0.023], [R * 0.42, y0 + D * 0.94], [0, y0 + D]]
    : [[0, y0 + D * 0.55], [R * 0.45, y0 + D * 0.42], [R * 0.86, y0 + 0.012], [R * 0.95, y0 - 0.003], [R * 1.02, y0 - 0.006], [R * 1.075, y0 + 0.001], [R * 1.085, y0 + 0.01], [R * 1.05, y0 + 0.0185], [R * 0.99, y0 + 0.0225], [R * 0.95, y0 + 0.0245], [R * 0.86, y0 + D * 0.53],
      [R * 0.76, y0 + D * 0.69], [R * 0.63, y0 + D * 0.82], [R * 0.46, y0 + D * 0.92], [R * 0.24, y0 + D * 0.985], [0, y0 + D]].filter((_, i) => !(level ? [2, 4, 5, 8, 9, 11, 13] : [2, 9]).includes(i));
  const inner = level === 2 ? 0.2 : level ? 0.23 : 0.17;
  const cap = turned(hat.map((v) => s3(v)), { sides: [big ? 36 : 38, 16, 8][level], rings: 0, sz: 0.98, paint: (p, { t }) => {
    const y = p.y / k - y0, r = Math.hypot(p.x, p.z) / (R * k);
    if (t < inner) return mix(big ? '#5a2a2c' : '#ff9a34', '#2c2430', smoothstep(0.1, 0.95, r)); // soot, and the fire on it
    return y < 0.023 && r > 0.9 ? mix(S.iron, '#9aa3bb', smoothstep(0.004, 0.018, y)) : mix(mix('#343a4e', S.iron, smoothstep(0.02, D * 0.5, y)), '#7c87a3', smoothstep(D * 0.5, D, y) * 0.75);
  } });
  parts.push([tilt(made('brass', cap)) /* polished and clean: the hammered pattern of 'iron' reads as dirt on so big a face */, 'lid']);
  // Vents: the fire shows through the iron from above, too.
  if (level < 2) {
    const top = skin(cap);
    for (const yaw of [0, 72, -72, 144, -144]) {
      const at = spot(top, { yaw, y: (y0 + D * 0.5) * k, tip: 62, out: R * 0.77 * k });
      parts.push([made('iron', disc(at, { rx: 0.026 * k, ry: 0.02 * k, rings: 1, sides: level ? 7 : 14, lift: 0.0015, bulge: 0.0025, paint: '#6d7690' })), 'lid']);
      parts.push([made('glow', disc(at, { rx: 0.019 * k, ry: 0.013 * k, rings: 1, sides: level ? 6 : 12, lift: 0.0042, paint: (r) => mix('#ffe98a', '#ff8a1e', r) })), 'lid']);
    }
  }
  const knob = [[0, 0], [0.026, 0.0], [0.026, 0.006], [0.015, 0.012], [0.014, 0.018], [0.027, 0.026], [0.033, 0.038], [0.028, 0.051], [0.014, 0.058], [0, 0.06]].map(([r, y]) => s3([r, y0 + D - 0.004 + y * 0.82]));
  parts.push([tilt(made('wood', level === 2 ? blob(s3([0, y0 + D + 0.02, 0]), 0.03 * k, { sides: 5, rings: 3, paint: '#c98a48' }) : turned(knob, { sides: lod(level, 11, 6), rings: level ? 4 : big ? 9 : 13, paint: (p) => mix('#8a4a2a', '#eab06a', smoothstep((y0 + D + 0.006) * k, (y0 + D + 0.044) * k, p.y)) }))), 'lid']);
  if (level < 2) parts.push([tilt(made('brass', rolled(0.026 * k, (y0 + D + 0.001) * k, 0.006 * k, { sides: lod(level, 9, 6), around: level ? 3 : 4, paint: '#d9a13f' }))), 'lid']);

  // Fire: a crown of tongues round a tall one.
  const F = big ? 1 : 0.8, fire = big
    ? [[0, 0, 0.29, 0.082, [0.045, -0.02]], [0.062, 0.03, 0.17, 0.05, [0.04, 0.02]], [-0.066, 0.02, 0.2, 0.052, [-0.035, 0]], [0.02, -0.055, 0.22, 0.052, [0.06, -0.05]], [-0.01, 0.068, 0.11, 0.04, [-0.03, 0.03]], [-0.05, -0.05, 0.15, 0.045, [-0.05, -0.04]]]
    : [[0, 0, 0.27, 0.08, [0.04, 0]], [0.055, 0.02, 0.15, 0.048, [0.03, 0.02]], [-0.06, -0.01, 0.17, 0.05, [-0.03, 0]]];
  for (const [x, z, h, r, lean] of level === 2 ? fire.slice(0, 1) : level ? fire.slice(0, 3) : fire) parts.push([tongue(level, { at: s3([x, ry - 0.016, z]), h: (h * F + 0.004) * k, hot: z > 0.05 ? 1.7 : 1, small: h < 0.21, r: r * k * (level === 2 ? 1.25 : 1), lean: lean.map((v) => v * k) }), 'flame']);

  // Feelers: ringed whips with an ember in a little cup at the end (they carry the outline of a cricket).
  for (const s of [1, -1]) {
    const path = (big ? [[s * 0.088, ry - 0.022, 0.108, 0.016], [s * 0.15, ry + 0.02, 0.185, 0.0135], [s * 0.215, ry + 0.115, 0.2, 0.0105], [s * 0.245, ry + 0.185, 0.14, 0.0085]]
      : [[s * 0.082, ry - 0.022, 0.105, 0.0155], [s * 0.15, ry + 0.022, 0.185, 0.0125], [s * 0.21, ry + 0.112, 0.2, 0.0095], [s * 0.235, ry + 0.182, 0.14, 0.0075]]).map((v) => s3(v)), tip = path[3].slice(0, 3);
    parts.push([made('horn', limb(path, { sides: lod(level, 5, 3), rings: lod(level, 9, 2), caps: 1, paint: (t) => mix(S.coat, S.legs, smoothstep(0, 0.6, t)) })), 'feeler']);
    if (level < 2) { parts.push([made('horn', blob(spline(path, 0.05).slice(0, 3), 0.022 * k, { sides: lod(level, 5, 4), rings: lod(level, 3, 2), paint: S.coat })), 'feeler']); parts.push([made('horn', turned([[0.007, -0.016], [0.02, -0.01], [0.0275, 0.002], [0.0285, 0.007], [0.025, 0.008]].map((v) => s3(v)), { at: tip, sides: lod(level, 6, 5), rings: 0, paint: (p) => mix(S.feet, S.legs, smoothstep(-0.012 * k, 0.008 * k, p.y)) })), 'feeler']); }
    parts.push([made('glow', blob([tip[0], tip[1] + 0.016 * k, tip[2]], s3([0.025, 0.034, 0.025]), { sides: lod(level, 6, 4), rings: lod(level, 5, 3), shape: (p) => { const u = smoothstep(0, 0.036 * k, p.y); p.x *= 1 - 0.45 * u; p.z *= 1 - 0.45 * u; }, paint: (p) => mix(mix('#ff7a1c', '#ffdc70', smoothstep(-0.03 * k, -0.006 * k, p.y)), '#ff6a20', smoothstep(0.008 * k, 0.034 * k, p.y)) })), 'feeler']);
  }

  for (const [n, s] of PAIR) {
    // Limbs of the same fired clay as the pot; hands, shins and feet were longer in the fire and came out darker.
    const q = S.arms, burnt = (t, from, to) => mix(S.legs, S.feet, smoothstep(from, to, t));
    const part = (rows, sides, rings, o) => made('clay', limb(rows.map((v) => s3(v)), { sides, rings, ...o }));
    // Arms: thin at the shoulder, swelling into a round paw that was dipped deeper into the fire.
    parts.push([part([[s * 0.138, 0.222, 0.05, 0.021], [s * 0.175, 0.216, 0.072, 0.019 * q], [s * 0.2, 0.188, 0.1, 0.022 * q], [s * 0.202, 0.156, 0.126, 0.031 * q], [s * 0.19, 0.138, 0.143, 0.0325 * q]], lod(level, 8, 3), lod(level, 6, 1), { caps: level ? 1 : 3, paint: (t, p, c) => mix(mix(S.coat, S.light, 0.3 * smoothstep(0, 1, c)), S.feet, 0.85 * smoothstep(0.5, 0.78, t)) }), `arm${n}`]);
    // Hind legs: a fat drumstick up to the knee, the shin behind it down again with its spurs, a long foot.
    const thigh = [[s * 0.112, 0.118, -0.006, 0.045], [s * 0.15, 0.147, -0.024, 0.068], [s * 0.182, 0.204, -0.062, 0.057], [s * 0.202, 0.262, -0.106, 0.0375], [s * 0.21, 0.297, -0.139, 0.031]];
    parts.push([part(thigh, lod(level, 9, 4), lod(level, 7, 2), { caps: level ? 1 : 2, paint: (t, p, c) => mix(mix(S.coat, S.light, 0.35 * smoothstep(0.1, 1, c)), S.legs, Math.max(smoothstep(0.55, 1, t), 0.55 * smoothstep(0.2, -0.9, c))) }), `hip${n}`]);
    parts.push([part([[s * 0.21, 0.294, -0.142, 0.0285], [s * 0.213, 0.225, -0.15, 0.0195], [s * 0.211, 0.13, -0.139, 0.0185], [s * 0.208, 0.05, -0.115, 0.027]], lod(level, 6, 3), lod(level, 5, 1), { caps: 1, paint: (t) => burnt(t, 0.25, 0.95) }), `knee${n}`]);
    if (level < 2) for (const [y, l] of big ? [[0.225, 0.034], [0.178, 0.034], [0.13, 0.028]] : [[0.205, 0.024], [0.15, 0.024]]) parts.push([made('horn', limb([[s * 0.212, y, -0.15, 0.0125], [s * 0.214, y + 0.004, -0.165 - l * 0.4, 0.0092], [s * 0.216, y + 0.016, -0.163 - l, 0.0015]].map((v) => s3(v)), { sides: lod(level, 5, 3), rings: level ? 1 : 3, caps: 1, paint: (t) => mix(S.legs, '#f6cf9c', smoothstep(0.15, 0.9, t)) })), `knee${n}`]);
    parts.push([part([[s * 0.205, 0.032, -0.132, 0.026], [s * 0.21, 0.035, -0.072, 0.033], [s * 0.218, 0.036, 0, 0.037], [s * 0.228, 0.034, 0.05, 0.036]], lod(level, 8, 4), lod(level, 4, 1), { caps: level ? 1 : 3, both: true, paint: (t, p) => mix(mix('#4a1d22', S.feet, smoothstep(0, 0.04 * k, p.y)), S.legs, 0.6 * smoothstep(0.03 * k, 0.07 * k, p.y)) }), `knee${n}`]);
  }

  if (big && level < 2) {
    // Grown up: an iron collar with brass rivets.
    const y = 0.349, r = wide(y) + 0.008;
    parts.push([made('iron', rolled(r * k, y * k, 0.0075 * k, { h: 0.0125 * k, sides: [30, 13, 8][level], around: level ? 3 : 5, sz: 0.96, paint: (p) => mix('#2f3447', '#717b96', smoothstep((y - 0.01) * k, (y + 0.012) * k, p.y)) })), 'pot']);
    if (!level) for (let i = 0; i < 9; i++) { const a = ((i + 0.5) / 9) * Math.PI * 2; parts.push([made('brass', blob(s3([Math.sin(a) * (r + 0.0075), y, Math.cos(a) * (r + 0.0075) * 0.96]), 0.0068 * k, { sides: 6, rings: 3, paint: '#dba447' })), 'pot']); }
  }

  parts.push(...gaze(level, { eyes, mouth, rx: S.eye[0] * k, ry: S.eye[1] * k, iris: big ? '#f08a24' : '#e0702a', home: 'pot', smile: [0.02 * k, 0.012 * k], open: [0.027 * k, 0.026 * k], tilt: big ? 6 : -4, brow: big ? 1.25 : 1, lash: big ? 1.35 : 0.85 }));
  if (level < 2) for (const s of [1, -1]) parts.push([made('clay', blush(spot(hit, { yaw: s * 49, y: (S.mouthY + 0.006) * k }), 0.04 * k, S.blush, coat, level)), 'pot']);
  return { rig, parts };
}

function move(S, out, a, A) {
  const f = A.phase % 1, go = A.go, air = go * hold((f - 0.2) / 0.72, 0.22), crouch = max(0, 1 - A.squash) * 2.2 + 0.5 * go * bump((f + 0.12) / 0.3);
  const big = S.rest !== 0, still = go ? 0 : 1, idle = a.anim === 'idle' ? still : 0;
  // Legs: folded on the ground, thrown back in the air, stuck out in front when it sits.
  const fly = clamp((A.lift / S.k) * 5.5), sit = A.sit;
  const legs = -1.15 * fly + 0.32 * crouch * (1 - fly) + 0.75 * sit, tap = idle * bump(habit(a, 5.3, 0.9, 0.3, 0.3)) * max(0, wave(a.time, 5));
  out[0] = legs - 0.16 * A.gather; out[1] = legs - 0.12 * tap - 0.16 * A.gather;
  out[2] = 1.75 * fly - 0.42 * crouch * (1 - fly) - 1.55 * sit + (a.anim === 'paw' ? 0.35 * max(0, wave(A.t, 2.6)) : 0);
  // Hiccup: pressure, rattle, the lid pops up and a flame looks out.
  const h = idle * habit(a, 6.4, 1.5, 0.1), rattle = h > 0 && h < 0.45 ? h / 0.45 : 0, pop = h ? key(h, [0.42, 0, 0.5, 1, 0.62, 0.7, 0.8, 0]) : 0;
  A.squash *= 1 - 0.1 * rattle + 0.12 * pop - 0.16 * (h ? key(h, [0.62, 0, 0.72, 1, 0.9, 0]) : 0);
  A.lift += 0.05 * pop;
  A.wide += 0.2 * pop;
  if (pop > 0.3 && A.mouth < 0.7) A.mouth = 0.8 * pop;
  const shut = A.hide + A.doze * 0.6, open = max(pop * 0.5, A.power * 1.15, 0.5 * A.startle, 0.35 * A.cheer * (0.5 + 0.5 * wave(A.t, 1.9)), 0.3 * hold(A.strike));
  const clink = 0.05 * (rattle + A.gather * 1.5) * sin(a.time * 58) + 0.12 * max(0, -A.bob) * (1 - shut);
  if (big) {
    // The lid hangs in its neck like a hat; it only comes down for cover.
    out[3] = S.rest * (1 - max(A.hide, 0.8 * A.doze)) + 0.35 * A.bob - 0.25 * A.power + clink;
    out[9] = (1 + 0.07 * wave(a.time, 2.3) + 0.05 * wave(a.time, 3.7, 0.2) + 0.25 * max(0, A.bob)) * (1 - 0.62 * A.hide) * lerp(1, 0.4, A.doze) * lerp(1, 0.55, sit) + 0.45 * A.power - 0.25 * A.gather + 0.12 * A.strike;
  } else {
    out[3] = -0.07 - open - clink;
    out[9] = clamp(open * 1.5) * S.flame * (1.1 + 0.12 * wave(a.time, 4.1)) * (A.power > 0.1 ? 1.7 : 1);
  }
  A.sink = 0.055 * S.k * max(sit, 0.4 * A.doze); // the pot comes down on its bottom
  out[4] = A.twist;
  out[5] = 0.25 * wave(a.time, 0.42, a.seed) * still + 0.75 * air + 1.5 * A.cheer + 1.35 * A.power + 0.6 * A.startle - 0.3 * A.strike - 0.35 * sit + 0.9 * A.hide + 0.5 * A.munch;
  out[6] = 0.7 * A.bob + 0.35 * A.sit + 0.3 * A.doze - 0.35 * A.startle - 0.3 * A.power + 0.12 * wave(a.time, 0.55, a.seed) + 0.25 * bump(habit(a, 4.1, 0.5, 0.6)) * wave(a.time, 6);
  out[7] = A.look * 0.9 + 0.4 * A.sway + idle * 0.35 * (key(habit(a, 7.9, 2.4, 0.55, 0.35), [0, 0, 0.12, 1, 0.45, 1, 0.58, -1, 0.88, -1, 1, 0]));
  out[8] = A.nod * 0.6 - 0.1 * A.strike;
}

for (const S of [SMALL, BIG]) {
  defineYao({
    id: S.id, height: S.height, radius: S.radius, lean: 0.35,
    gait: { kind: 'hop', reach: [0.55 * S.k ** 0.5, 2.3 * S.k ** 0.5], height: [0.13 * S.k, 0.3 * S.k] },
    build: (level) => build(S, level),
    move: (out, a, A) => move(S, out, a, A),
  });
}

