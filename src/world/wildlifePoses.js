// Procedural motion: gait phase and state of an animal -> the 16 channels of its rig (assets/animals.js).
// Pure functions writing into a Float32Array at an offset; `lift` and `pitch` of the body come back in BODY.
import { clamp, lerp, smoothstep } from '../modeler/math.js';

const TAU = Math.PI * 2, { sin, cos } = Math;

/** Body motion of the last pose: metres up, radians nose up, radians leaning to its left. */
export const BODY = { lift: 0, pitch: 0, roll: 0 };

/**
 * Four-legged species: leg = hip height (m), walk / run = metres per gait cycle, duty = share of the cycle a hoof
 * stands [walk, run], lift = height of a bound, graze = neck angle that brings the mouth to the ground.
 */
export const QUADS = {
  grazer: { leg: 0.86, walk: 1.25, run: 4.4, duty: [0.62, 0.3], lift: 0.16, graze: 1.75, nose: -0.35, flex: 0.2, from: 2.4, to: 5.5 },
  hopper: { leg: 0.21, walk: 0.62, run: 2.0, duty: [0.5, 0.35], lift: 0.2, graze: 0.8, nose: 0, flex: 0.5, from: 0, to: 0.3, hop: true },
  prowler: { leg: 0.42, walk: 0.82, run: 2.3, duty: [0.58, 0.32], lift: 0.09, graze: 0.85, nose: 0.05, flex: 0.28, from: 2.6, to: 5 },
};

/** Metres per gait cycle at a speed: feet stay put on the ground. */
export function cycleLength(k, speed) {
  return lerp(k.walk * (0.75 + 0.25 * clamp(speed / 1.2)), k.run, smoothstep(k.from, k.to + 3, speed));
}

// Hip angle and knee bend of one leg at phase f (0..1): stands from -A to A, then swings back over the ground.
let hip = 0, bend = 0;
function step(f, duty, A) {
  f -= Math.floor(f);
  if (f < duty) { hip = A * (2 * f / duty - 1); bend = 0; return; }
  const u = (f - duty) / (1 - duty);
  hip = A * (1 - 2 * u * u * (3 - 2 * u));
  bend = sin(Math.PI * u);
}

// Footfall order: front left, front right, hind left, hind right (walk: hind foot, then the front one on its side).
const WALK = [0.25, 0.75, 0, 0.5], RUN = [0.5, 0.62, 0, 0.1];

/**
 * a: { speed, phase, neck 0..1 (1 = mouth on the ground), look (rad), ear (rad back), tail, sit 0..1, horns, headSize }
 * t: seconds, seed: 0..1.
 */
export function quadPose(out, o, k, a, t, seed) {
  const { speed, phase } = a, run = smoothstep(k.from, k.to, speed), move = clamp(speed / 0.35);
  const neck = a.neck, sit = a.sit ?? 0;
  if (k.hop) {
    // Hops: both hind legs together, stretched in the air, gathered at the landing.
    const f = phase * TAU, big = smoothstep(1.5, 6, speed), up = Math.max(0, sin(f + 0.5));
    out[o] = move * (0.75 * sin(f + 2.5) + 0.1);
    out[o + 1] = move * (0.75 * sin(f + 2.2) + 0.1);
    out[o + 2] = out[o + 3] = move * (0.85 + 0.25 * big) * sin(f + 5.6) - 0.1 * move;
    out[o + 4] = out[o + 5] = move * 0.7 * Math.max(0, sin(f + 0.8));
    out[o + 6] = out[o + 7] = move * (0.5 * Math.max(0, sin(f + 5.9)) + 0.2);
    BODY.lift = move * lerp(0.45, 1, big) * k.lift * up;
    BODY.pitch = -move * 0.24 * sin(f + 1.9);
    out[o + 14] = move * k.flex * 0.55 * sin(f + 5.2);
  } else {
    const duty = lerp(k.duty[0], k.duty[1], run), reach = Math.asin(Math.min(0.88, (cycleLength(k, speed) * duty) / 2 / k.leg)) * move;
    for (let i = 0; i < 4; i++) {
      step(phase + lerp(WALK[i], RUN[i], run), duty, reach);
      out[o + i] = hip - (i < 2 ? 0.1 * run : -0.06 * run);
      out[o + 4 + i] = bend * move * (i < 2 ? lerp(0.85, 1.7, run) : -lerp(0.4, 0.75, run)) + (i > 1 ? 0.25 * run * Math.max(0, hip) : 0);
    }
    const f = phase * TAU;
    BODY.lift = run * k.lift * (0.5 + 0.5 * sin(f - 0.9)) + move * (1 - run) * 0.012 * sin(2 * f);
    BODY.pitch = run * 0.09 * sin(f + 0.5);
    out[o + 14] = run * k.flex * sin(f - 0.4);
  }
  // Grazing: legs a little apart, small tugs at the grass.
  const still = 1 - move;
  out[o] -= 0.2 * neck * still; out[o + 1] += 0.13 * neck * still;
  const munch = neck * sin(t * 5.3 + seed * 40) * smoothstep(-0.2, 0.6, sin(t * 0.9 + seed * 17));
  out[o + 8] = k.graze * neck + 0.22 * run + 0.05 * move * sin(phase * TAU * 2) + 0.03 * munch;
  out[o + 9] = a.look;
  out[o + 10] = k.nose * neck - 0.12 * run + 0.07 * munch;
  const flick = Math.max(0, sin(t * 0.8 + seed * 31)) ** 10;
  out[o + 11] = a.tail + 0.5 * flick * sin(t * 15);
  out[o + 12] = a.horns;
  out[o + 13] = a.ear + 0.35 * Math.max(0, sin(t * 1.1 + seed * 53)) ** 16 * sin(t * 22);
  out[o + 15] = a.headSize;
  // Upright on the hind legs (hopper on the watch).
  if (sit > 0) {
    BODY.pitch += 0.85 * sit; BODY.lift += 0.06 * sit;
    out[o + 2] += 0.85 * sit; out[o + 3] += 0.85 * sit;
    out[o] += 0.15 * sit; out[o + 1] += 0.3 * sit; out[o + 4] += 0.9 * sit; out[o + 5] += 0.8 * sit;
    out[o + 8] += 0.5 * sit; out[o + 10] += 0.3 * sit;
  }
}

/** Birds: leg = hip height, step = metres per two steps, fly = [neck low, neck high, head] in flight, beat = flaps per second. */
export const BIRDS = {
  wader: { leg: 0.7, step: 0.62, peck: [1.35, 0.85, -0.2], fly: [0.55, 0.6, -0.95], beat: 1.9, flap: 0.62 },
  groundbird: { leg: 0.085, step: 0.13, peck: [1.1, 0.5, 0.2], fly: [0.35, 0.2, -0.3], beat: 8.5, flap: 0.95 },
  soarer: { fly: [0, 0, 0], beat: 1.5, flap: 0.5 },
  songbird: { leg: 0.042, step: 0.05, peck: [0.7, 0.4, 0.1], fly: [0.3, 0.2, -0.3], beat: 9, flap: 0.95 },
};

/** a: { speed, phase, neck 0..1 (pecking), look }. Standing, walking or pecking bird with folded wings. */
export function birdStandPose(out, o, k, a, t, seed) {
  const move = clamp(a.speed / 0.12), f = a.phase;
  const reach = Math.asin(Math.min(0.8, (k.step * 0.55) / 2 / k.leg)) * move;
  for (let i = 0; i < 16; i++) out[o + i] = 0;
  step(f, 0.55, reach);
  out[o + 3] = hip - 0.5 * bend * move; out[o + 5] = 1.0 * bend * move;
  step(f + 0.5, 0.55, reach);
  out[o + 4] = hip - 0.5 * bend * move; out[o + 6] = 1.0 * bend * move;
  const nod = move * 0.12 * sin(f * TAU * 2);
  out[o + 7] = k.peck[0] * a.neck + nod;
  out[o + 8] = k.peck[1] * a.neck - nod;
  out[o + 10] = k.peck[2] * a.neck;
  out[o + 9] = a.look;
  out[o + 11] = 0.12 * Math.max(0, sin(t * 0.7 + seed * 20)) ** 6 * sin(t * 12);
  BODY.lift = 0; BODY.pitch = -0.28 * a.neck; BODY.roll = 0;
}

/** Flying bird: power 0 (gliding) .. 1 (full wing beats), open = wings spread 0..1, phase in wing beats. */
export function birdFlyPose(out, o, k, phase, power, open) {
  const f = phase * TAU, beat = k.flap * power;
  for (let i = 0; i < 16; i++) out[o + i] = 0;
  out[o] = 0.16 + beat * sin(f) + 0.1 * power;
  out[o + 1] = -0.05 + beat * 0.75 * sin(f - 1.1);
  out[o + 2] = open;
  out[o + 12] = -0.18 * power * cos(f);
  out[o + 3] = out[o + 4] = 1.4;
  out[o + 5] = out[o + 6] = 0.1;
  out[o + 7] = k.fly[0]; out[o + 8] = k.fly[1]; out[o + 10] = k.fly[2];
  out[o + 11] = 0.05;
  BODY.lift = -0.06 * beat * sin(f - 0.3) * k.flap;
  BODY.pitch = 0;
  BODY.roll = 0;
}

/**
 * Writes the transform of an animal at (x, y, z) facing yaw (0 = +Z, growing to the left / +X) on ground with the
 * normal (nx, ny, nz); pitch = nose up, roll = lean to its left. sx / sy / sz scale the body.
 */
export function writeTransform(m, o, x, y, z, yaw, nx, ny, nz, pitch, roll, sx, sy, sz) {
  // Forward along the ground, left = up x forward.
  let fx = sin(yaw), fz = cos(yaw);
  const d = fx * nx + fz * nz;
  fx -= nx * d; let fy = -ny * d; fz -= nz * d;
  const fl = 1 / Math.hypot(fx, fy, fz);
  fx *= fl; fy *= fl; fz *= fl;
  let lx = ny * fz - nz * fy, ly = nz * fx - nx * fz, lz = nx * fy - ny * fx;
  if (pitch) {
    const c = cos(pitch), s = sin(pitch), ax = fx * c + nx * s, ay = fy * c + ny * s, az = fz * c + nz * s;
    nx = nx * c - fx * s; ny = ny * c - fy * s; nz = nz * c - fz * s;
    fx = ax; fy = ay; fz = az;
  }
  if (roll) {
    const c = cos(roll), s = sin(roll), ax = lx * c - nx * s, ay = ly * c - ny * s, az = lz * c - nz * s;
    nx = nx * c + lx * s; ny = ny * c + ly * s; nz = nz * c + lz * s;
    lx = ax; ly = ay; lz = az;
  }
  m[o] = lx * sx; m[o + 1] = ly * sx; m[o + 2] = lz * sx; m[o + 3] = 0;
  m[o + 4] = nx * sy; m[o + 5] = ny * sy; m[o + 6] = nz * sy; m[o + 7] = 0;
  m[o + 8] = fx * sz; m[o + 9] = fy * sz; m[o + 10] = fz * sz; m[o + 11] = 0;
  m[o + 12] = x; m[o + 13] = y; m[o + 14] = z; m[o + 15] = 1;
}
