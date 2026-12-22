// How yaoguai move. pose() of a species calls act(a, gait): it keeps the memory of the actor (own gait phase, springs,
// blinking), plays the shared body language of the contract's animations and leaves the result in ACT. The species then
// maps ACT to its own bones and adds what only it does; finish(out, a) writes the body and the face.
//
// Timing for whoever stages a battle: attack lands at STRIKE of its duration, cast lets go at RELEASE, bite snaps at SNAP.
import { flutter, rideAlong } from './ride.js';
import { clamp, lerp, smoothstep } from '../../../modeler/math.js';
import { BODY } from '../../actors.js';
import { FACE } from './kit.js';

export const STRIKE = 0.45, RELEASE = 0.5, SNAP = 0.42;
/** Natural length of the one-shot animations in seconds (used when play() got no duration). */
export const LENGTH = { attack: 0.7, cast: 1, hurt: 0.55, bite: 0.9 };

const { sin, cos, abs, exp, floor, max, min, PI } = Math, TAU = PI * 2;
export const wave = (t, hz = 1, shift = 0) => sin((t * hz + shift) * TAU);
/** Eased curve through [t0, v0, t1, v1, ...]. */
export function key(t, k) {
  if (t <= k[0]) return k[1];
  for (let i = 2; i < k.length; i += 2) {
    if (t < k[i]) { const u = (t - k[i - 2]) / (k[i] - k[i - 2]); return k[i - 1] + (k[i + 1] - k[i - 1]) * u * u * (3 - 2 * u); }
  }
  return k[k.length - 1];
}
/** 0..1..0 bump of a slow, irregular habit: once every `every` seconds for `last` seconds; ~`share` of the turns are skipped. */
export function habit(a, every, last, shift = 0, share = 0) {
  if (a.mood === 'hurt' && last > 1) return 0; // nobody plays about while it hurts
  const t = a.time / every + a.seed * 7.3 + shift, n = floor(t), u = ((t - n) * every) / last;
  if (u >= 1 || (share && abs(sin(n * 12.9898 + a.seed * 78.2)) < share)) return 0;
  return u;
}
export const bump = (u) => (u <= 0 || u >= 1 ? 0 : sin(u * PI) ** 2);
/** Up quickly, stay, down quickly. */
export const hold = (u, edge = 0.2) => smoothstep(0, edge, u) * (1 - smoothstep(1 - edge, 1, u));

/** The body language of this frame. All values are 0 at rest except squash. */
export const ACT = {
  u: 0, t: 0, dt: 0, // progress of a one-shot 0..1, seconds in the animation, frame
  go: 0, speed: 0, phase: 0, freq: 0, // moving 0..1, smoothed m/s, own gait cycles, cycles per second
  squash: 1, lift: 0, pitch: 0, roll: 0, twist: 0, // whole body: pitch > 0 leans back, twist turns it
  power: 0, // cast: 0 -> 1 when it lets go; opens lids, wings, fans
  gather: 0, // building up before that (trembling)
  strike: 0, // attack: -1 drawn back .. 1 hitting
  reach: 0, // arms forward and up
  hide: 0, // guard, shy: closed up
  sit: 0, // down: on its bottom, tired
  doze: 0, // sleep
  bite: 0, // mouth to the front
  munch: 0, cheer: 0, startle: 0, paw: 0, shake: 0,
  bob: 0, sway: 0, // springs: loose parts trail behind the body's rise (+ = pushed down) and its turn
  sink: 0, mouth: 0, look: 0, nod: 0, face: 'calm', wide: 0,
};
const A = ACT;

const HOP_SQUASH = [0, 1, 0.1, 0.8, 0.24, 1.14, 0.42, 1.05, 0.6, 0.98, 0.84, 1.08, 0.94, 0.94, 1, 1];
const FACES = { attack: 'angry', cast: 'angry', guard: 'angry', hurt: 'hurt', happy: 'happy', sleep: 'closed', paw: 'angry', bite: 'angry', eat: 'happy' };

/** Per actor memory, made on its first frame. */
function memory(a) {
  return (a.life ??= { t: a.time, speed: 0, go: 0, phase: 0, freq: 2, yaw: a.yaw ?? 0, lift: 0, bob: 0, bobV: 0, sway: 0, swayV: 0, extra: 0, extraV: 0 });
}

/**
 * gait: { kind: 'hop' | 'roll' | 'walk', reach: [m per cycle slow, at 8 m/s], height: [m slow, at 8 m/s] }.
 * Hops and rolls always finish: the phase stops at whole numbers. Walks fade in and out.
 */
export function act(a, gait) {
  const s = memory(a), dt = clamp(a.time - s.t, 0, 0.1), free = a.anim === 'idle' || a.anim === 'alert' || a.anim === 'happy' || a.anim === 'talk';
  s.t = a.time;
  A.dt = dt; A.t = a.animTime;
  A.u = clamp(a.animTime / (a.duration < 1e6 ? a.duration : LENGTH[a.anim] ?? 1));
  A.squash = 1;
  A.lift = A.pitch = A.roll = A.twist = A.power = A.gather = A.strike = A.reach = A.hide = A.sit = A.doze = A.bite = A.munch = A.cheer = A.startle = A.paw = A.shake = A.sink = A.mouth = A.nod = A.wide = 0;
  A.look = clamp(a.look?.yaw ?? 0, -1, 1);
  A.nod = -clamp(a.look?.pitch ?? 0, -0.6, 0.6);

  // Gait
  const want = free ? a.speed : 0;
  s.speed += (want - s.speed) * (1 - exp(-dt * 9));
  if (want > 0.05) s.freq = max(1.2, want / lerp(gait.reach[0], gait.reach[1], clamp(want / 8)));
  if (gait.kind === 'walk') {
    s.go += ((want > 0.05 ? 1 : 0) - s.go) * (1 - exp(-dt * 10));
    s.phase += dt * s.freq * (s.go > 0.02 ? 1 : 0);
  } else {
    const next = s.phase + dt * (want > 0.05 ? s.freq : max(2.2, s.freq)), end = floor(s.phase - 1e-6) + 1;
    if (want > 0.05) s.phase = next; else if (s.phase !== floor(s.phase)) s.phase = min(end, next);
    s.go = s.phase === floor(s.phase) && want <= 0.05 ? 0 : 1;
  }
  if (s.phase > 4096) s.phase -= 4096;
  A.go = s.go; A.speed = s.speed; A.phase = s.phase; A.freq = s.freq;
  if (gait.kind === 'hop' && s.go) {
    const f = s.phase - floor(s.phase), u = clamp((f - 0.22) / 0.68);
    A.squash = key(f, HOP_SQUASH);
    A.lift = 4 * u * (1 - u) * lerp(gait.height[0], gait.height[1], clamp(s.speed / 8));
    A.pitch = (0.16 * (0.5 - u) - 0.04) * smoothstep(0.12, 0.22, f) * (1 - smoothstep(0.9, 1, f)) - 0.01 * s.speed;
  }

  // Body language
  const { u, t } = A, still = 1 - s.go;
  A.squash += 0.014 * still * wave(a.time, 0.42, a.seed);
  switch (a.anim) {
    case 'alert':
      A.startle = key(t, [0, 0, 0.09, 1, 0.5, 0.35]);
      A.squash *= key(t, [0, 1, 0.07, 0.82, 0.19, 1.2, 0.34, 0.95, 0.46, 1.04]);
      A.lift += key(t, [0.05, 0, 0.18, 0.13, 0.32, 0]);
      A.wide = key(t, [0, 0, 0.1, 0.28, 0.6, 0.12]);
      A.mouth = key(t, [0, 0, 0.1, 0.8, 0.4, 0]);
      break;
    case 'paw':
      A.paw = t;
      A.squash *= 0.92; A.pitch -= 0.1; A.roll += 0.05 * wave(t, 2.6);
      break;
    case 'attack':
      A.strike = key(u, [0, 0, 0.3, -1, STRIKE, 1, 0.6, 0.8, 1, 0]);
      A.squash *= key(u, [0, 1, 0.27, 0.78, STRIKE, 1.2, 0.58, 0.88, 0.76, 1.06, 1, 1]);
      A.pitch += key(u, [0, 0, 0.27, 0.26, STRIKE, -0.42, 0.62, -0.2, 1, 0]);
      A.lift += key(u, [0.3, 0, STRIKE - 0.03, 0.14, 0.6, 0]);
      A.mouth = hold((u - 0.3) / 0.4);
      break;
    case 'cast':
      A.gather = key(u, [0, 0, 0.34, 1, RELEASE, 0]);
      A.power = key(u, [RELEASE - 0.1, 0, RELEASE + 0.04, 1.15, 0.66, 0.96, 0.82, 1, 1, 0]);
      A.squash *= key(u, [0, 1, 0.36, 0.78, RELEASE + 0.02, 1.24, 0.66, 0.96, 0.8, 1.02, 1, 1]);
      A.lift += key(u, [RELEASE - 0.06, 0, RELEASE + 0.08, 0.1, 0.72, 0]);
      A.pitch += 0.12 * A.power - 0.1 * A.gather;
      A.shake = A.gather * wave(t, 17) * 0.045;
      A.mouth = clamp(A.power);
      break;
    case 'guard':
      A.hide = key(t, [0, 0, 0.13, 1.08, 0.24, 1]);
      A.squash *= key(t, [0, 1, 0.13, 0.8, 0.3, 0.88]);
      A.pitch += 0.05 * A.hide;
      A.shake = 0.012 * wave(t, 9);
      break;
    case 'hurt':
      A.pitch += key(u, [0, 0, 0.14, 0.4, 0.5, 0.1, 1, 0]);
      A.squash *= key(u, [0, 1, 0.1, 0.76, 0.32, 1.12, 0.55, 0.96, 1, 1]);
      A.lift += key(u, [0, 0, 0.18, 0.1, 0.42, 0]);
      A.shake = 0.14 * (1 - u) * wave(t, 9);
      A.mouth = hold(u, 0.12) * 0.7;
      break;
    case 'down':
      A.sit = key(t, [0, 0, 0.22, 1.12, 0.4, 0.96, 0.55, 1]);
      A.squash *= key(t, [0, 1, 0.14, 1.06, 0.3, 0.74, 0.5, 0.9, 0.7, 0.86]) + 0.025 * wave(t, 0.7);
      A.pitch -= 0.06 * A.sit; A.roll += 0.05 * A.sit * wave(t, 0.35);
      A.nod += 0.12 * A.sit;
      A.mouth = 0.45 * smoothstep(0.7, 1, t) * (0.6 + 0.4 * wave(t, 0.7));
      break;
    case 'happy': {
      const f = (t * 1.9) % 1, v = clamp((f - 0.2) / 0.62);
      A.cheer = 1;
      A.squash *= key(f, HOP_SQUASH);
      A.lift += 4 * v * (1 - v) * 0.16;
      A.roll += 0.12 * wave(t, 0.95);
      A.twist = 0.35 * wave(t, 0.475);
      A.mouth = 0.75;
      break;
    }
    case 'sleep':
      A.doze = smoothstep(0, 0.6, t);
      A.squash *= lerp(1, 0.86 + 0.045 * wave(a.time, 0.24), A.doze);
      A.nod += 0.25 * A.doze; A.roll += 0.04 * A.doze;
      break;
    case 'eat':
      A.munch = 0.5 + 0.5 * wave(t, 3.2);
      A.squash *= 0.97 + 0.03 * A.munch; A.nod += 0.12 + 0.08 * A.munch;
      A.mouth = 0.55 * A.munch;
      break;
    case 'shy':
      A.hide = 0.85 * smoothstep(0, 0.25, t);
      A.squash *= 0.94; A.twist = 0.3 * A.hide + 0.1 * wave(t, 0.8); A.roll += 0.07 * wave(t, 0.8);
      A.nod += 0.15 * A.hide;
      break;
    case 'bite':
      A.bite = key(u, [0, 0, 0.26, 0.35, SNAP, 1, 0.74, 0.8, 1, 0]);
      A.pitch += key(u, [0, 0, 0.22, 0.2, SNAP, -0.36, 0.56, 0.1, 0.7, 0.16, 1, 0]);
      A.squash *= key(u, [0, 1, 0.22, 0.84, SNAP, 1.14, 0.54, 0.92, 0.72, 1.04, 1, 1]);
      A.mouth = key(u, [0.1, 0, 0.32, 1.15, SNAP, 0]);
      A.shake = 0.1 * hold((u - 0.5) / 0.35) * wave(t, 7); // tugs its half off
      break;
    case 'talk':
      A.mouth = max(0, wave(t, 4.1)) * 0.6; A.nod += 0.06 * wave(t, 1.3); A.squash *= 1 + 0.02 * wave(t, 2.6);
      break;
    default:
  }
  A.face = a.mood && a.mood !== 'calm' ? a.mood : FACES[a.anim] ?? 'calm';
  const wind = a.anim === 'ride' ? rideAlong(A, a) : 0; // in the basket or the sidecar
  if (a.anim === 'hurt') A.face = 'hurt'; else if (a.anim === 'sleep') A.face = 'closed';
  else if (a.anim === 'down') A.face = t < 0.55 ? 'hurt' : 'closed';
  if (a.anim === 'cast' && u < 0.36) A.face = 'closed'; // gathers with its eyes shut

  // Springs: loose parts follow the body's rise and turn, a little late.
  if (dt > 0) {
    const yaw = a.yaw ?? 0;
    let d = yaw - s.yaw;
    d -= TAU * Math.round(d / TAU);
    const rise = clamp((A.lift + (A.squash - 1) * 0.3 - s.lift) / dt, -3, 3), spin = clamp(d / dt, -9, 9);
    s.yaw = yaw; s.lift = A.lift + (A.squash - 1) * 0.3;
    for (let n = Math.ceil(dt * 60), h = dt / n, i = 0; i < n; i++) {
      s.bobV += (260 * (rise * 0.28 - s.bob) - 13 * s.bobV) * h; s.bob += s.bobV * h;
      s.swayV += (150 * (-spin * 0.06 - s.sway) - 9 * s.swayV) * h; s.sway += s.swayV * h;
    }
  }
  A.bob = clamp(s.bob + (wind ? flutter(a, wind) : 0), -0.9, 0.9); A.sway = clamp(s.sway, -0.6, 0.6);
  return A;
}

/** Writes ACT into BODY and the face channels. */
export function finish(out, a) {
  BODY.lift = max(0, A.lift) - A.sink;
  BODY.pitch = A.pitch;
  BODY.roll = A.roll + A.shake;
  BODY.squash = clamp(A.squash, 0.6, 1.4);
  const f = A.face, blink = f === 'calm' || f === 'angry' ? bump(habit(a, 3.1, 0.16, 0, 0.12)) > 0.3 || bump(habit(a, 3.1, 0.16, 0.09, 0.7)) > 0.3 : false;
  const shut = f === 'closed' || blink, joy = f === 'happy', ouch = f === 'hurt';
  out[FACE.EYE] = shut || joy || ouch ? 1 : -A.wide;
  out[FACE.SHUT] = shut ? 1 : 0;
  out[FACE.JOY] = joy ? 1 : 0;
  out[FACE.OUCH] = ouch ? 1 : 0;
  out[FACE.BROW] = f === 'angry' ? 1 : 0;
  out[FACE.MOUTH] = clamp(A.mouth, 0, 1.2);
  // Expressions switch at once: half an eye is no eye.
  if (a.from) for (let c = FACE.EYE; c < FACE.MOUTH; c++) a.from[c] = out[c];
}
export { clamp, lerp, smoothstep, sin, cos, abs, max, min, floor, PI, TAU };
