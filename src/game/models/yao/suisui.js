// 穗穗猪: a fat little pig with two teeth like grains of rice and a row of young rice along its back. A good year follows it.
import { makeRig } from '../../../assets/animals-kit.js';
import { rng } from '../../../modeler/math.js';
import { defineYao } from './define.js';
import { PAIR, cheek, clamp, disc, face, faceBones, limb, lod, made, mix, skin, smoothstep, spot, turned, twice } from './kit.js';
import { bump, habit, hold, max, wave } from './motion.js';

const PIG = '#ffc183', LOW = '#e08a55', SNOUT = '#ff9f86', SOIL = '#7d5138', SOIL2 = '#a87047', SPROUT = '#8fd04c', STEM = '#4e9e3e', GRAIN = '#ffd257', TROTTER = '#8a4f42';

function build(level) {
  const parts = [];
  const coat = (p) => mix(mix(LOW, PIG, smoothstep(0.14, 0.36, p.y)), '#ffe9c4', 0.9 * smoothstep(1.1, 0.5, Math.hypot(p.x / 0.2, (p.y - 0.3) / 0.16)) * smoothstep(0.05, 0.25, p.z));
  const body = turned([[0, 0.12], [0.17, 0.13], [0.285, 0.23], [0.325, 0.37], [0.29, 0.51], [0.18, 0.61], [0, 0.64]], { sides: lod(level, 20, 8), rings: lod(level, 8, 4), sx: 0.98, sz: 1.14, paint: coat });
  const hit = skin(body);
  const eyes = [1, -1].map((s) => spot(hit, { yaw: s * 29, y: 0.435 })), mouth = spot(hit, { y: 0.255 });
  const back = (z) => 0.615 - 0.36 * z * z - (z < -0.2 ? (z + 0.2) ** 2 * 1.2 : 0);
  const rig = makeRig({
    turn: { axis: 'y', channel: 4 },
    ...twice('front', (s) => ({ parent: 'turn', pivot: [s * 0.16, 0.2, 0.17], axis: 'x', channel: s > 0 ? 0 : 1 })),
    ...twice('back', (s) => ({ parent: 'turn', pivot: [s * 0.16, 0.2, -0.17], axis: 'x', channel: s > 0 ? 2 : 3 })),
    torso: { parent: 'turn', axis: 'y', channel: 7 },
    body: { parent: 'torso', pivot: [0, 0.22, -0.08], axis: 'x', channel: 8 },
    ...twice('ear', (s) => ({ parent: 'body', pivot: [s * 0.17, 0.565, 0.13], axis: 'z', channel: 5, gain: s })),
    crop: { parent: 'body', pivot: [0, 0.6, -0.02], axis: 'z', channel: 6 },
    grain: { parent: 'crop', pivot: [0, 0.64, -0.02], axis: 'scale', channel: 9 },
    ...faceBones('body', { eyes, mouth }),
  });
  parts.push([body, 'body']);

  // The furrow over its back and the rice on it: five clumps, ears of grain at their tips.
  parts.push([limb([[0, back(0.2) - 0.03, 0.2, 0.05], [0, back(0.1), 0.1, 0.078], [0, back(-0.05), -0.05, 0.084], [0, back(-0.2), -0.2, 0.076], [0, back(-0.3) - 0.03, -0.3, 0.045]], { sides: lod(level, 7, 4), rings: lod(level, 6, 3), caps: 1, both: true, flat: 0.62, face: [0, 1, 0], paint: (t, p, c) => mix(SOIL, SOIL2, 0.5 + 0.5 * Math.sin(p.z * 95) * (level < 2 ? 1 : 0)) }), 'body']);
  const r = rng(21), clumps = level === 2 ? [0.13, -0.05, -0.23] : [0.15, 0.05, -0.06, -0.17, -0.27];
  clumps.forEach((z, i) => {
    const y = back(z) + 0.025, tall = 0.27 + 0.045 * Math.sin(1 + i * 1.5), fat = level === 2 ? 1.8 : 1.12, blades = level === 0 ? 4 : 3;
    for (let b = 0; b < blades - (i % 2); b++) {
      const a = (b / blades) * Math.PI * 2 + i * 0.9 + r() * 0.5, out = 0.075 + 0.05 * r(), h = tall * (b ? 0.72 + 0.25 * r() : 1), x = Math.sin(a), d = Math.cos(a) * 0.7;
      parts.push([limb([[x * 0.018, y, z + d * 0.02, 0.013 * fat], [x * 0.03, y + h * 0.5, z + d * 0.03, 0.025 * fat], [x * out * 0.8, y + h * 0.9, z + d * out * 0.8, 0.019 * fat], [x * out * 1.7, y + h * 0.92, z + d * out * 1.6, 0.004]], {
        sides: 3, rings: [3, 2, 1][level], caps: 1, flat: 0.5, face: [x, 0.2, d + 0.01], paint: (t) => mix(mix(STEM, SPROUT, smoothstep(0.05, 0.45, t)), '#e6ee8a', smoothstep(0.75, 1, t)),
      }), 'crop']);
    }
    // Ears of rice: only when it calls the harvest.
    if (level < 2) {
      const s = i % 2 ? 1 : -1;
      if (level && i % 2) return;
      parts.push([limb([[s * 0.01, y + tall * 0.8, z, 0.009], [s * 0.05, y + tall * 1.12, z + 0.01, 0.024], [s * 0.12, y + tall * 1.08, z + 0.02, 0.032], [s * 0.165, y + tall * 0.8, z + 0.025, 0.018]], { sides: level ? 4 : 5, rings: level ? 1 : 3, caps: 1, paint: (t) => mix(GRAIN, '#e79a2e', 0.5 + 0.5 * Math.sin(t * 34)) }), 'grain']);
    }
  });

  // Snout, teeth, ears, trotters, a curl of a tail.
  const nose = turned([[0, 0], [0.078, 0.002], [0.088, 0.02], [0.084, 0.05], [0.066, 0.058], [0, 0.056]], { sides: lod(level, 14, 7), rings: 0, sz: 0.76, paint: (p) => mix(LOW, SNOUT, smoothstep(0, 0.045, p.y)) }).rotateX(Math.PI / 2 - 0.06).translate(0, 0.342, 0.335);
  parts.push([nose, 'body']);
  if (level < 2) for (const s of [1, -1]) parts.push([disc(spot(skin(nose), { y: 0.345, side: s * 0.03 }), { rx: 0.013, ry: 0.021, lift: 0.004, rings: 1, sides: 7, paint: '#a8483f' }), 'body']);
  for (const [n, s] of PAIR) {
    parts.push([limb([[s * 0.072, 0.262, 0.318, 0.013], [s * 0.08, 0.294, 0.345, 0.0205], [s * 0.088, 0.328, 0.35, 0.0075]], { sides: lod(level, 7, 4), rings: lod(level, 4, 2), caps: 1, paint: (t) => mix('#ffeec2', '#ffffff', t) }), 'body']);
    parts.push([limb([[s * 0.145, 0.555, 0.13, 0.05], [s * 0.215, 0.6, 0.165, 0.078], [s * 0.29, 0.54, 0.215, 0.06], [s * 0.315, 0.45, 0.24, 0.016]], { sides: lod(level, 7, 4), rings: lod(level, 5, 2), caps: 1, flat: 0.32, face: [s * 0.2, 0.5, 1], paint: (t, p, c) => mix(mix(PIG, LOW, smoothstep(0.5, 1, t)), SNOUT, 0.75 * smoothstep(0.3, 0.8, c)) }), `ear${n}`]);
    for (const [bone, z] of [['front', 0.17], ['back', -0.18]]) parts.push([limb([[s * 0.135, 0.32, z * 0.85, 0.07], [s * 0.155, 0.215, z, 0.09], [s * 0.165, 0.12, z + 0.005, 0.074], [s * 0.168, 0.03, z + 0.01, 0.07]], { sides: lod(level, 9, 4), rings: lod(level, 3, 1), caps: level === 2 ? 1 : 2, end: 0.35, paint: (t, p) => mix(mix(LOW, PIG, smoothstep(0.08, 0.2, p.y)), TROTTER, smoothstep(0.07, 0.05, p.y)) }), `${bone}${n}`]);
    if (level < 2) parts.push([cheek(spot(hit, { yaw: s * 46, y: 0.345 }), 0.056, '#ff7f6c', coat, level, 0.85), 'body']);
  }
  if (level < 2) parts.push([limb(Array.from({ length: 8 }, (_, i) => { const k = i / 7, q = k * 8.5; return [0.036 * Math.sin(q) * Math.min(1, k * 3), 0.4 + 0.036 * (1 - Math.cos(q)) + 0.015 * k, -0.35 - 0.13 * k, 0.025 - 0.011 * k]; }), { sides: level ? 3 : 4, rings: level ? 6 : 9, caps: 1, paint: (t) => mix(PIG, SNOUT, t) }), 'body']);
  for (const p of parts) made('fur', p[0]);
  parts.push(...face(level, { eyes, mouth, rx: 0.047, ry: 0.062, iris: '#8a6a22', home: 'body', smile: [0.03, 0.012], open: [0.036, 0.034], tilt: -6 }));
  return { rig, parts };
}

function move(out, a, A) {
  const go = A.go, still = 1 - go, idle = a.anim === 'idle' ? still : 0, f = A.phase, run = smoothstep(3.5, 7, A.speed);
  // A quick trot, belly swinging from side to side.
  for (let i = 0; i < 4; i++) out[i] = go * (0.62 + 0.2 * run) * wave(f, 1, i === 0 || i === 3 ? 0 : 0.5);
  A.lift += go * (0.025 + 0.05 * run) * Math.abs(wave(f, 1, 0.08)); A.roll += go * 0.085 * wave(f); A.twist += go * 0.07 * wave(f, 1, 0.2);
  A.squash *= 1 + 0.045 * go * wave(f, 2, 0.05);
  // Shakes itself so that the rice rustles; sniffs at the ground; a slow happy sway.
  const shake = idle * habit(a, 8.7, 0.9, 0.35), rustle = hold(shake, 0.2) * wave(a.time, 5.5), sniff = idle * hold(habit(a, 6.9, 1.8, 0.8, 0.2), 0.25);
  A.roll += 0.06 * rustle; A.pitch -= 0.14 * sniff;
  if (shake > 0.05 && shake < 0.95 && A.face === 'calm') A.face = 'happy';
  if (A.sit) { out[0] = out[1] = -1.25 * A.sit; out[2] = out[3] = -1.3 * A.sit; A.pitch += 0.12 * A.sit; A.sink = 0.1 * A.sit; }
  if (A.doze) { out[0] = out[1] = -1.35 * A.doze; out[2] = out[3] = 1.35 * A.doze; A.sink = 0.115 * A.doze; }
  if (a.anim === 'paw') out[0] = 0.6 * wave(A.t, 2.2) - 0.2;
  const air = clamp(A.lift * 5) * still;
  out[0] -= 0.6 * air; out[1] -= 0.6 * air; out[2] += 0.6 * air; out[3] += 0.6 * air;
  out[4] = A.twist;
  out[5] = 0.8 * A.bob - 0.25 * A.sit - 0.2 * A.doze - 0.55 * A.hide + 0.55 * A.startle + 0.5 * A.cheer * (0.5 + 0.5 * wave(A.t, 3.8)) + 0.45 * rustle + 0.4 * bump(habit(a, 3.9, 0.35, 0.15, 0.2)) + 0.2 * go * wave(f, 2);
  out[6] = 0.75 * A.sway + 0.13 * wave(a.time, 0.35, a.seed) + 0.32 * rustle - 0.7 * (A.roll + A.shake) + 0.16 * go * wave(f, 1, -0.15) + 0.2 * A.gather * wave(A.t, 8) + 0.25 * A.cheer * wave(A.t, 1.9);
  out[7] = A.look * 0.7 + 0.25 * A.sway + 0.18 * sniff * wave(a.time, 1.1);
  out[8] = A.nod * 0.6 + 0.18 * max(0, -A.strike) - 0.22 * max(0, A.strike) - 0.12 * A.power;
  out[9] = clamp(max(A.power, 0.95 * A.cheer), 0, 1.2) + 0.05 * A.cheer * wave(A.t, 3.8);
}

defineYao({ id: 'suisui', height: 0.95, radius: 0.42, lean: 0.8, far: 110, gait: { kind: 'walk', reach: [0.62, 2.4] }, build, move });
