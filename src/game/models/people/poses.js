// How people move: the state of an actor -> the 16 channels of rig.js. Legs always come from two-bone IK, so feet stay
// on the ground whatever the body does; walking and running hold every foot where it was put down, at any speed.
import { rigPoint } from '../../../assets/animals-kit.js';
import { BODY } from '../../actors.js';
import { measure } from './body.js';
import { clamp, lerp, smoothstep } from './kit.js';
import { rideAnims } from './ride.js';
import { CH, LID_TURN, PROP, personRig } from './rig.js';

const { sin, cos, sqrt, acos, atan2, abs, min, max, PI } = Math, TAU = PI * 2;
export const SEAT = 0.44; // metres from the feet of a sitting person up to the seat

/** Smooth keys: [[time 0..1, value], ...]. */
const key = (keys, t) => {
  let i = 1;
  while (i < keys.length - 1 && t > keys[i][0]) i++;
  const [a, b] = [keys[i - 1], keys[i]];
  return lerp(a[1], b[1], smoothstep(a[0], b[0], t));
};
const wave = (t, a, b = 0) => sin(t * a + b);

// ---------------------------------------------------------------- walking

/** Metres per cycle (two steps), share of it a foot stands, height of the swinging foot and bounce, for a 0.7 m leg. */
const GAITS = [ // speed (m/s), stride, duty, foot lift, bounce, crouch, lean, arm swing, elbows, twist
  [0, 0.7, 0.68, 0.035, 0.006, 0.012, 0.0, 0.1, 0.22, 0.04],
  [1.4, 1.16, 0.6, 0.06, 0.016, 0.034, 0.035, 0.42, 0.34, 0.12],
  [2.6, 1.55, 0.48, 0.1, 0.022, 0.05, 0.09, 0.6, 0.8, 0.17],
  [4.5, 2.1, 0.34, 0.2, 0.034, 0.052, 0.17, 0.78, 1.35, 0.24],
  [7, 2.95, 0.245, 0.31, 0.046, 0.05, 0.3, 1.05, 1.62, 0.32],
];
const G = new Float32Array(9);
function gaitAt(v) {
  let i = 1;
  while (i < GAITS.length - 1 && v > GAITS[i][0]) i++;
  const a = GAITS[i - 1], b = GAITS[i], t = clamp((v - a[0]) / (b[0] - a[0]));
  for (let k = 0; k < 9; k++) G[k] = a[k + 1] + (b[k + 1] - a[k + 1]) * t;
  return G;
}

/** Where a foot is at cycle position p, relative to the hip: FOOT.z forward, FOOT.y above the ground. */
const FOOT = { z: 0, y: 0 };
function foot(p, sweep, duty, lift, front) {
  p -= Math.floor(p);
  if (p < duty) { FOOT.z = sweep * (front - p / duty); FOOT.y = 0; return; }
  const u = (p - duty) / (1 - duty), m = -sweep * ((1 - duty) / duty) * 0.55, u2 = u * u, u3 = u2 * u;
  FOOT.z = (2 * u3 - 3 * u2 + 1) * sweep * (front - 1) + (u3 - 2 * u2 + u) * m + (3 * u2 - 2 * u3) * sweep * front + (u3 - u2) * m;
  FOOT.y = lift * sin(PI * u ** 0.8) ** 1.15;
}

/** Shared state while one pose is written. */
const P = { out: null, hip: 0, thigh: 0, shin: 0, k: 1, lift: 0, own: false }; // own: an animation has placed the feet
const HEEL = 0.05, TOE = 0.125;

/** Puts a foot z metres in front of the hip and y above the ground, for the body lift P.lift. */
function leg(side, z, y) {
  const { out, hip, thigh, shin, k, lift } = P, h = hip + lift, toe = -TOE * smoothstep(0.008, 0.035, -lift / k); // almost upright the soles stay flat
  P.own = true;
  let up = y, tilt = 0, a = 0, b = 0;
  for (let i = 0; i < 3; i++) {
    const dy = h - up, d = clamp(sqrt(z * z + dy * dy), abs(thigh - shin) + 0.02, (thigh + shin) * 0.9995);
    b = PI - acos(clamp((thigh * thigh + shin * shin - d * d) / (2 * thigh * shin), -1, 1));
    a = atan2(z, dy) + acos(clamp((thigh * thigh + d * d - shin * shin) / (2 * thigh * d), -1, 1));
    tilt = a - b; // the sole turns with the shin: it rolls over heel and toe
    if (y < 0.03) up = y + k * (tilt > 0 ? HEEL : toe) * sin(tilt);
  }
  out[side ? CH.legR : CH.legL] = a;
  out[side ? CH.kneeR : CH.kneeL] = b;
}
const stand = (zl, zr) => { leg(0, zl, 0); leg(1, zr, 0); };

/** Extra state of an actor: gait position and a smoothed speed. */
function gaitOf(a) {
  const g = a.gait ??= { v: 0, cycle: 0, at: a.phase ?? 0, time: a.time ?? 0, yaw: a.yaw ?? 0, turn: 0 };
  const past = (a.time ?? 0) - g.time, dt = clamp(past, 0, 0.1), way = (a.phase ?? 0) - g.at;
  let dy = (a.yaw ?? 0) - g.yaw;
  if (abs(dy) > PI) dy = 0;
  g.time = a.time ?? 0; g.at = a.phase ?? 0; g.yaw = a.yaw ?? 0;
  g.v += ((a.speed ?? 0) - g.v) * (1 - Math.exp(-dt * 11));
  if (dt > 0) g.turn += (min(1, abs(dy) / dt / 3) - g.turn) * (1 - Math.exp(-dt * 9));
  g.dt = dt; g.way = way; g.past = past;
  return g;
}

function walk(out, g, s, scale, weight) {
  const v = g.v, w = clamp(v / 0.7), G = gaitAt(v / sqrt(scale)), stride = G[0] * scale * (s.gait?.stride ?? 1), duty = G[1], run = smoothstep(2.4, 4.6, v / sqrt(scale));
  g.cycle += g.way / stride + (1 - w) * g.turn * g.dt * 1.5;
  const p = g.cycle, front = lerp(0.52, 0.4, run), sweep = stride * duty * w, turning = (1 - w) * g.turn;
  const bounce = G[3] * scale, f2 = cos(2 * TAU * (p - duty * 0.5)); // twice per cycle; 1 in the middle of a stance
  // Walking vaults over the standing leg, running sinks into it.
  P.lift += w * (-G[4] * scale + bounce * lerp(f2, -f2, run)) - turning * 0.012;
  const lift = max(G[2] * scale * w, 0.045 * turning);
  if (w > 0.01 || turning > 0.05) {
    foot(p, sweep, duty, lift, front);
    leg(0, FOOT.z + (1 - w) * P.k * 0.02, FOOT.y);
    foot(p + 0.5, sweep, duty, lift, front);
    leg(1, FOOT.z - (1 - w) * P.k * 0.02, FOOT.y);
  }
  const c = cos(TAU * p), arm = G[6] * w * (s.gait?.arms ?? 1) * weight;
  out[CH.lean] += G[5] * w;
  out[CH.nod] -= G[5] * w * 0.72;
  out[CH.twist] += G[8] * w * c * weight;
  out[CH.armL] += -arm * c + 0.18 * run * w;
  out[CH.armR] += arm * c + 0.18 * run * w;
  out[CH.elbowL] += (G[7] * (1 - 0.22 * c) - 0.1) * w * weight;
  out[CH.elbowR] += (G[7] * (1 + 0.22 * c) - 0.1) * w * weight;
  out[CH.outR] += 0.1 * run * w;
  BODY.roll += w * lerp(0.022, 0.03, run) * sin(TAU * p + 0.4) * (s.gait?.sway ?? 1);
  return w;
}

// ---------------------------------------------------------------- faces

const MOODS = { // lid, brow, mouth
  calm: [0.04, 0, 0.1], happy: [0.0, -0.35, 0.42], angry: [0.2, 1, -0.3], sad: [0.3, -1, -0.26], hurt: [0.45, -0.9, -0.3], closed: [1, -0.1, 0.1],
};
const syllables = (t, seed) => { const n = 0.5 + 0.5 * wave(t, 13.1, seed * 9) * wave(t, 5.3, seed * 5 + 1); return clamp(n * smoothstep(-0.75, -0.35, wave(t, 1.9, seed * 7))); };
const blink = (t, seed) => { // now and then twice
  const period = 2.7 + seed * 2.1, u = t % period, one = (x) => (x < 0 || x > 0.17 ? 0 : x < 0.05 ? x / 0.05 : 1 - (x - 0.05) / 0.12);
  return max(one(u), Math.floor(t / period) % 3 === 1 ? one(u - 0.24) : 0);
};

// ---------------------------------------------------------------- animations: (out, a, t, r) with r = reach of this person

/** Right arm to one of the solved places, k = 0..1. */
const reach = (out, r, k) => { out[CH.armR] = lerp(out[CH.armR], r[0], k); out[CH.outR] = lerp(out[CH.outR], r[1], k); out[CH.elbowR] = lerp(out[CH.elbowR], r[2], k); };
const set = (out, c, v, k = 1) => { out[c] = lerp(out[c], v, k); };
const legs = (out, zl, zr, w) => { if (w < 0.5) stand(zl * P.k, zr * P.k); };
const once = (a, fallback) => clamp(a.animTime / (a.duration < 60 ? a.duration : fallback));

// Curves over the length of an animation, for key().
const DRAW_X = [[0, 0], [0.14, 0.95], [0.32, -0.85], [0.42, -0.3], [0.62, 0.15], [0.76, -0.55], [0.86, -0.1], [1, 1]];
const DRAW_Y = [[0, 0], [0.14, 0.9], [0.32, 0.7], [0.42, 1], [0.64, -1], [0.76, -0.6], [0.86, 0.1], [1, 0.75]];
const STAMP_UP = [[0, 0], [0.3, 1], [0.38, 1], [0.5, 0], [1, 0]];
const STAMP_HIT = [[0, 0], [0.38, 0], [0.5, 1], [0.8, 0.92], [1, 0.1]];
const STAMP_MOUTH = [[0, 0.5], [0.12, 0.9], [0.86, 0.9], [1, 0.4]];
const CALL_BACK = [[0, 0], [0.24, 1], [0.32, 1], [0.48, 0], [1, 0]];
const CALL_GO = [[0, 0], [0.3, 0], [0.48, 1.08], [0.6, 1], [0.86, 1], [1, 0.2]];
const CALL_MOUTH = [[0, 0.2], [0.3, 0.3], [0.45, 0.66], [0.85, 0.6], [1, 0.2]];
const BOW = [[0, 0], [0.32, 1], [0.62, 1], [1, 0]];

const ANIMS = {
  talk(out, a, t, r, w, face) {
    const beat = 0.5 + 0.5 * wave(t, 2.1, a.seed * 6), other = 0.5 + 0.5 * wave(t, 1.3, a.seed * 9 + 2);
    out[CH.armR] += 0.32 + 0.3 * beat; out[CH.elbowR] += 0.95 + 0.4 * beat * wave(t, 4.2); out[CH.outR] += 0.05 + 0.16 * beat;
    out[CH.armL] += 0.12 + 0.12 * other; out[CH.elbowL] += 0.3 + 0.5 * smoothstep(0.55, 1, other);
    out[CH.nod] += 0.05 * wave(t, 4.2) - 0.03; out[CH.twist] += 0.05 * wave(t, 1.1); out[CH.yaw] += 0.05 * wave(t, 0.9, 2);
    face.mouth = lerp(max(face.mouth, 0.02), 0.56, syllables(t, a.seed));
    face.brow -= 0.25 * smoothstep(0.7, 1, beat) * (face.brow < 0.5 ? 1 : 0.3);
  },
  wave(out, a, t, r, w, face) {
    const k = smoothstep(0, 0.22, t);
    set(out, CH.armR, 2.62, k); set(out, CH.elbowR, 0.42 + 0.18 * wave(t, 10.5), k); set(out, CH.outR, 0.5 + 0.24 * wave(t, 10.5, 0.6), k);
    out[CH.lean] -= 0.05 * k; out[CH.twist] += 0.12 * k; out[CH.armL] += 0.08; BODY.roll += 0.03 * k;
    face.mouth = max(face.mouth, 0.5); face.brow -= 0.3;
  },
  point(out, a, t, r) {
    const k = smoothstep(0, 0.2, t), over = 1 + 0.12 * sin(PI * clamp(t / 0.35));
    set(out, CH.armR, 1.5 * over, k); set(out, CH.elbowR, 0.06, k); set(out, CH.outR, 0.04, k);
    out[CH.twist] += 0.24 * k; out[CH.yaw] += 0.05 * k; out[CH.lean] += 0.05 * k; out[CH.armL] -= 0.12 * k;
  },
  phone(out, a, t, r, w, face) {
    reach(out, r.ear, 1);
    out[CH.nod] += 0.1 + 0.05 * wave(t, 1.7); out[CH.yaw] += 0.14 * wave(t, 0.6); out[CH.twist] += 0.06 * wave(t, 0.5, 1);
    out[CH.armL] += 0.2 + 0.1 * wave(t, 1.2); out[CH.elbowL] += 0.65 + 0.25 * wave(t, 1.7, 1);
    const talks = smoothstep(-0.1, 0.25, wave(t, 0.75, a.seed * 6)); // listens in between
    face.mouth = lerp(face.mouth, 0.5, syllables(t, a.seed) * talks);
    out[CH.nod] += 0.07 * (1 - talks) * max(0, wave(t, 6));
    face.prop = PROP.phone;
  },
  think(out, a, t, r, w, face) {
    reach(out, r.chin, smoothstep(0, 0.3, t));
    out[CH.elbowR] += 0.05 * wave(t, 3.2);
    out[CH.nod] += 0.12 + 0.03 * wave(t, 0.9); out[CH.yaw] += 0.16 + 0.12 * wave(t, 0.55); BODY.roll -= 0.03;
    out[CH.armL] += 0.32; out[CH.elbowL] += 1.25;
    face.brow += face.brow ? 0 : -0.45; face.lid += 0.12; face.mouth = min(face.mouth, -0.05);
  },
  /** A talisman in the air: raise, sweep across, down, a hook, and a flick to finish. Whole body behind the brush. */
  draw(out, a, t, r, w, face) {
    const D = a.duration < 60 ? a.duration : 1.5, u = (a.duration < 60 ? a.animTime : a.animTime % (D * 1.25)) / D;
    const x = key(DRAW_X, u), y = key(DRAW_Y, u);
    const k = smoothstep(0, 0.1, u);
    reach(out, r.air, k);
    out[CH.armR] += k * (0.34 * y + 0.05); out[CH.outR] += k * 0.36 * x; out[CH.elbowR] -= k * 0.22 * y - 0.1 * abs(x);
    out[CH.twist] += k * (-0.2 * x + 0.08); out[CH.lean] += k * (0.1 - 0.06 * y); out[CH.yaw] += k * -0.06 * x; out[CH.nod] -= k * 0.1 * y;
    out[CH.armL] -= 0.28 * k; out[CH.elbowL] += 0.5 * k;
    P.lift -= P.k * k * (0.035 - 0.02 * y);
    legs(out, 0.14 * k + 0.02, -0.16 * k - 0.02, w);
    face.prop = PROP.brush; face.brow += 0.35; face.lid += 0.08; face.mouth = min(face.mouth, 0);
  },
  /** The seal of the hall, or a brush: wound up high, brought down with the whole weight, held, let go. */
  stamp(out, a, t, r, w, face) {
    const u = once(a, 0.9), up = key(STAMP_UP, u), hit = key(STAMP_HIT, u);
    const shake = u > 0.5 ? sin((u - 0.5) * 60) * Math.exp(-(u - 0.5) * 16) : 0;
    out[CH.armR] = lerp(lerp(0.35, 2.55, up), r.press[0], hit) + 0.05 * shake; out[CH.outR] = lerp(lerp(0.05, 0.12, up), r.press[1], hit); out[CH.elbowR] = lerp(lerp(0.5, 1.15, up), r.press[2], hit);
    out[CH.lean] += -0.16 * up + 0.34 * hit + 0.03 * shake; out[CH.nod] += 0.1 * up - 0.12 * hit; out[CH.twist] += -0.32 * up + 0.34 * hit;
    out[CH.armL] += 0.35 * up - 0.4 * hit; out[CH.elbowL] += 0.6;
    P.lift -= P.k * (0.01 * up + 0.085 * hit);
    legs(out, 0.05 + 0.17 * hit, -0.05 - 0.17 * max(up * 0.5, hit), w);
    face.mouth = key(STAMP_MOUTH, u); face.brow = 0.6; face.lid = 0.05;
    if (s0.fine) face.prop = PROP.brush; // the heroes still hold the brush they drew with
  },
  /** Send the companion forward: the arm swings from the left hip up and out, open hand ahead. */
  call(out, a, t, r, w, face) {
    const u = once(a, 1), back = key(CALL_BACK, u), go = key(CALL_GO, u);
    out[CH.armR] = lerp(lerp(0.1, 0.55, back), 1.78, go); out[CH.outR] = lerp(lerp(0, -0.5, back), 0.16, go); out[CH.elbowR] = lerp(lerp(0.3, 1.5, back), 0.08, go);
    out[CH.twist] += 0.42 * back - 0.05 * go + 0.18 * go; out[CH.lean] += 0.08 * back + 0.14 * go; out[CH.nod] -= 0.12 * go;
    out[CH.armL] += 0.2 * back - 0.5 * go; out[CH.elbowL] += 0.45;
    P.lift -= P.k * (0.05 * back + 0.035 * go);
    legs(out, 0.03 + 0.24 * go, -0.03 - 0.16 * go, w);
    face.mouth = key(CALL_MOUTH, u); face.brow = 0.25 * go;
  },
  cheer(out, a, t, r, w, face) {
    const hop = abs(wave(t, 6.4)), up = hop ** 0.8, k = smoothstep(0, 0.16, t);
    set(out, CH.armR, 2.75 - 0.25 * (1 - up), k); set(out, CH.elbowR, 0.35 + 0.75 * (1 - up), k); set(out, CH.outR, 0.3, k);
    set(out, CH.armL, 2.75 - 0.25 * (1 - up), k); set(out, CH.elbowL, 0.35 + 0.75 * (1 - up), k);
    out[CH.nod] -= 0.16 * k; out[CH.lean] -= 0.05 * k;
    const air = 0.13 * max(0, up - 0.25) * (s0.spry ?? 1), sink = 0.07 * (1 - smoothstep(0, 0.45, hop));
    P.lift += P.k * k * (air - sink);
    if (w < 0.5) { leg(0, 0.02, air * k * 0.9 * P.k); leg(1, -0.05 * P.k, air * k * P.k); }
    face.mouth = 1; face.brow = -0.7; face.lid = 0;
  },
  sad(out, a, t, r, w, face) {
    const sigh = max(0, wave(t, 0.9)) ** 3;
    out[CH.lean] += 0.17 - 0.05 * sigh; out[CH.nod] += 0.24 - 0.08 * sigh; out[CH.yaw] += 0.06 * wave(t, 0.5);
    out[CH.armL] += 0.2; out[CH.armR] += 0.2; out[CH.elbowL] -= 0.1; out[CH.elbowR] -= 0.1; out[CH.outR] -= 0.04;
    P.lift -= 0.006;
    face.brow = -1; face.mouth = -0.26; face.lid = max(face.lid, 0.34);
  },
  sit(out, a, t, r, w, face) {
    P.lift = SEAT + 0.075 * P.k - P.hip;
    leg(0, 0.4 * P.k + 0.03 * wave(a.seed, 40), 0); leg(1, 0.4 * P.k + 0.03 * wave(a.seed, 70), 0);
    out[CH.lean] += 0.05 + 0.025 * wave(t, 0.7, a.seed * 9);
    out[CH.armL] = 0.62; out[CH.armR] = 0.6; out[CH.elbowL] = 0.62; out[CH.elbowR] = 0.66; out[CH.outR] = -0.02;
    BODY.roll = 0;
    if (a.mood === 'happy' && s0.busy) { // one hand is full: a fist in the air
      const c = 0.5 + 0.5 * wave(t, 7.5, a.seed * 20);
      out[CH.armR] = 2.1 + 0.45 * c; out[CH.elbowR] = 1.1 - 0.6 * c; out[CH.outR] = 0.16; out[CH.lean] += 0.04 * c; out[CH.nod] -= 0.08;
      face.mouth = 1;
    } else if (a.mood === 'happy') { // claps
      const c = 0.5 + 0.5 * wave(t, 15, a.seed * 20);
      out[CH.armL] = 0.85; out[CH.elbowL] = 1.5; out[CH.armR] = 0.85; out[CH.elbowR] = 1.5; out[CH.outR] = -0.5 + 0.35 * c; out[CH.lean] += 0.06 * wave(t, 2.4);
      face.mouth = wave(t, 0.8, a.seed * 30) > 0.2 ? 1 : 0.5;
    }
  },
  /** Deep lunge, hands on the front knee, a little spring in it; changes sides. */
  stretch(out, a, t) {
    const turn = smoothstep(0.15, -0.15, wave(t, 0.62)), low = 1 - 0.6 * smoothstep(0.35, 0, abs(wave(t, 0.62))), give = 0.5 + 0.5 * wave(t, 4.4), d = lerp(1, -1, turn) * low;
    P.lift -= P.k * low * (0.165 + 0.025 * give);
    leg(0, (0.05 + 0.36 * d) * P.k, 0); leg(1, (-0.05 - 0.36 * d) * P.k, 0);
    out[CH.lean] += low * (0.2 + 0.05 * give); out[CH.nod] -= low * 0.12; out[CH.twist] += 0.18 * d;
    out[CH.armL] = 0.62 + 0.12 * d; out[CH.elbowL] = 0.42; out[CH.armR] = 0.62 - 0.12 * d; out[CH.elbowR] = 0.42; out[CH.outR] = -0.12;
  },
  /** Sits (SEAT) and writes on something at the height of a small table. */
  write(out, a, t, r, w, face) {
    ANIMS.sit(out, a, t, r, w, face);
    const rest = smoothstep(0.75, 0.95, wave(t, 0.42, a.seed * 8)), n = 1 - rest;
    out[CH.lean] += 0.2 - 0.12 * rest; out[CH.nod] += 0.38 - 0.55 * rest; out[CH.yaw] += -0.1 + 0.3 * rest;
    reach(out, r.desk, 1);
    out[CH.outR] += n * (0.1 * wave(t, 0.8) + 0.03 * wave(t, 17)); out[CH.elbowR] += n * 0.035 * wave(t, 12.5) + 0.5 * rest;
    out[CH.armL] = 0.72; out[CH.elbowL] = 0.9;
    face.prop = PROP.brush; face.lid += 0.2 * n; face.mouth = lerp(0.02, -0.1, rest);
  },
  bow(out, a, t, r, w, face) {
    const u = once(a, 1.3), k = key(BOW, u);
    out[CH.lean] += 0.72 * k; out[CH.nod] += 0.22 * k; out[CH.armL] += 0.42 * k; out[CH.armR] += 0.42 * k; out[CH.elbowL] += 0.2 * k; out[CH.elbowR] += 0.2 * k; out[CH.outR] -= 0.1 * k;
    P.lift -= 0.012 * k;
    face.lid = max(face.lid, k); face.mouth = max(face.mouth, 0.12);
  },
};

/** Small habits while standing about, one per person: (out, k 0..1, t, r, face). */
const HABITS = {
  strap(out, k, t, r) { reach(out, r.strap, k); out[CH.nod] += 0.16 * k; out[CH.yaw] += 0.12 * k; },
  sip(out, k, t, r, face) { out[CH.armL] += 0.95 * k; out[CH.elbowL] += 1.55 * k; out[CH.nod] -= 0.16 * k; face.lid = max(face.lid, 0.75 * k); },
  roll(out, k, t) { const c = wave(t, 5); out[CH.armL] += k * (0.25 + 0.25 * c); out[CH.armR] += k * (0.25 - 0.25 * c); out[CH.elbowL] += 1.5 * k; out[CH.elbowR] += 1.5 * k; out[CH.twist] += 0.3 * k * c; },
  wrist(out, k) { out[CH.armL] += 0.75 * k; out[CH.elbowL] += 1.35 * k; out[CH.nod] += 0.3 * k; out[CH.yaw] += 0.3 * k; },
  back(out, k, t) { out[CH.lean] -= 0.14 * k; out[CH.armR] -= 0.5 * k; out[CH.elbowR] += 0.9 * k; out[CH.nod] -= 0.1 * k + 0.04 * k * wave(t, 6); },
  bounce(out, k, t) { P.lift += k * 0.03 * max(0, wave(t, 9)); out[CH.twist] += 0.16 * k * wave(t, 4.5); out[CH.armL] += 0.2 * k * wave(t, 4.5); out[CH.armR] -= 0.2 * k * wave(t, 4.5); },
  scratch(out, k, t, r) { reach(out, r.crown, k); out[CH.elbowR] += 0.07 * k * wave(t, 17); out[CH.nod] += 0.12 * k; out[CH.yaw] -= 0.12 * k; },
  taiji(out, k, t) { const c = wave(t, 0.9); out[CH.armL] = 1.05 + 0.35 * c; out[CH.armR] = 1.05 - 0.35 * c; out[CH.elbowL] = 0.75; out[CH.elbowR] = 0.75; out[CH.outR] = 0.25 * c; out[CH.twist] += 0.3 * c; P.lift -= 0.07 * P.k + 0.02 * c; },
};
let s0 = {}; // the person being posed
Object.assign(ANIMS, rideAnims(P, leg, () => s0));

/** Arm channels that bring the right hand to a place of the resting body; `low` keeps the elbow down and to the side, `across` lets it swing in front of the chest. */
export function solve(rig, m, target, low = 0, across = 0.6) {
  const bone = rig.index.elbowR, pose = new Float32Array(16), p = [0, 0, 0], e = [0, 0, 0];
  const cost = (q) => {
    pose[CH.armR] = q[0]; pose[CH.outR] = q[1]; pose[CH.elbowR] = q[2];
    p[0] = -m.hand.x; p[1] = m.hand.y; p[2] = m.hand.z;
    rigPoint(rig, p, bone, 1, pose);
    e[0] = -m.elbow.x; e[1] = m.elbow.y; e[2] = m.elbow.z;
    rigPoint(rig, e, rig.index.outR, 1, pose);
    const over = low * (0.02 * max(0, e[2]) + 0.01 * max(0, e[1] - m.shoulder.y + 0.05)) + max(0, -0.4 - q[0]) + max(0, -q[1] - across) + max(0, q[1] - (low ? 1.7 : 1)) + max(0, q[2] - 2.55) + max(0, -q[2]) + max(0, q[0] - 2.9);
    return (p[0] - target[0]) ** 2 + (p[1] - target[1]) ** 2 + (p[2] - target[2]) ** 2 + 0.0004 * (q[1] * q[1] + 0.15 * q[0] * q[0]) + over;
  };
  let best = [1, 0, 1], c = Infinity;
  for (let a = -0.3; a < 2.9; a += 0.3) for (let o = -0.9; o < 1.7; o += 0.3) for (let e = 0; e < 2.6; e += 0.3) { const q = [a, o, e], v = cost(q); if (v < c) { c = v; best = q; } }
  for (let step = 0.15; step > 0.004; step *= 0.6) for (let n = 0; n < 6; n++) for (let i = 0; i < 3; i++) for (const d of [-step, step]) { const q = [...best]; q[i] += d; const v = cost(q); if (v < c) { c = v; best = q; } }
  return best;
}

export function reaches(s, m, rig) {
  const { hu, eyeY, chin, shoulder, hip, k, face } = m, w = face.rows[4][1];
  return {
    ear: solve(rig, m, [-w - 0.035, eyeY - 0.05 * hu, 0.03], 1), chin: solve(rig, m, [-0.035, chin - 0.07, face.z(0, chin + 0.02) + 0.03], 0, 1.05), crown: solve(rig, m, s.fine ? [-w * 1.42, chin + 0.2 * hu, -0.05] : [-w * 0.8, chin + 0.28 * hu, -0.04], 1),
    air: solve(rig, m, [-0.12, shoulder.y + 0.06, 0.36 * k]), press: solve(rig, m, [-0.06, shoulder.y - 0.13, 0.43 * k]), desk: solve(rig, m, [-0.09, hip.y + 0.12, 0.3]), strap: solve(rig, m, [-0.05, shoulder.y - 0.1, 0.16], 0, 1.05),
  };
}

const BLEND = 0.16; // seconds actors.js takes from one animation to the next, eased like smoothstep
/** What the hand holds must not fade: LID would turn the lids round and round. This is the value that comes out as `prop` after the blend. */
function held(a, prop, past) {
  const k = smoothstep(0, 1, (a.blend ?? 1) + past / BLEND), from = k < 1 ? Math.round(a.from[CH.lid] / LID_TURN) * LID_TURN : 0;
  return k >= 1 ? prop : k > 0 ? from + (prop - from) / k : from;
}

/** The pose function of a person, for defineActor. */
export function personPose(s) {
  const m = measure(s), rig = personRig(m), scale = m.hip.y / 0.705, face = { lid: 0, brow: 0, mouth: 0, prop: 0 }, pos = s.posture ?? {};
  let r = null;
  return (out, a) => {
    r ??= reaches(s, m, rig);
    s0 = s;
    const t = a.animTime ?? 0, T = a.time ?? 0, seed = a.seed ?? 0, anim = ANIMS[a.anim], mood = MOODS[a.mood] ?? MOODS.calm, look = a.look, g = gaitOf(a);
    P.out = out; P.hip = m.hip.y; P.thigh = m.hip.y - m.knee; P.shin = m.knee; P.k = scale; P.lift = -(pos.knee ?? 0) * scale;
    face.lid = mood[0] + (s.eyes?.lid ?? 0); face.brow = mood[1]; face.mouth = mood[2];
    face.prop = 0;
    // Standing: breath, a hand's breadth of weight from one leg to the other, a glance now and then.
    const still = 1 - clamp(g.v / 0.5), breath = wave(T, 1.7 + seed * 0.4), shift = smoothstep(-0.35, 0.35, wave(T, 0.42 + seed * 0.1, seed * 9)) * 2 - 1, idle = !anim;
    out[CH.lean] = (pos.lean ?? 0) + 0.012 * breath;
    out[CH.nod] = (pos.nod ?? 0) - 0.01 * breath;
    out[CH.armL] = 0.03 + 0.02 * breath + (pos.arm ?? 0); out[CH.armR] = 0.03 + 0.02 * breath + (pos.arm ?? 0);
    out[CH.elbowL] = 0.2 + (pos.elbow ?? 0) + (pos.elbowL ?? 0); out[CH.elbowR] = 0.2 + (pos.elbow ?? 0) + (pos.elbowR ?? 0);
    out[CH.armL] += pos.armL ?? 0;
    out[CH.outR] = -0.02 + 0.012 * breath;
    const hero = s.fine ? 1 : 0; // seen all day: they stand with their weight on one leg, never like a post
    BODY.roll += (0.02 + 0.012 * hero) * shift * still; P.lift -= 0.003 * still * P.k; // knees bend a lot for little
    out[CH.twist] = (0.04 + 0.06 * hero) * shift * still;
    if (idle && still > 0) {
      const glance = smoothstep(0.35, 0.8, abs(wave(T, 0.31, seed * 20))) * Math.sign(wave(T, 0.31, seed * 20));
      out[CH.yaw] += 0.34 * glance * still; out[CH.nod] -= 0.05 * abs(glance) * still; out[CH.twist] += 0.06 * glance * still;
      const u = (T + seed * 11) % (s.habitEvery ?? 11), habit = HABITS[s.habit];
      if (habit) { const k = still * (s.habit === 'taiji' ? 1 : smoothstep(0, 0.45, u) * smoothstep(3, 2.5, u)); if (k > 0) habit(out, k, T, r, face); }
    }
    const w = walk(out, g, s, scale, anim ? 0.45 : 1);
    P.own = w > 0.01 || g.turn > 0.05;
    anim?.(out, a, t, r, w, face);
    if (look) { out[CH.yaw] += clamp(look.yaw, -1.1, 1.1); out[CH.nod] += clamp(look.pitch, -0.5, 0.5); }
    if (!P.own) stand((0.03 + (0.03 + 0.035 * hero) * shift) * P.k, (-0.03 + 0.03 * shift - 0.035 * hero) * P.k);
    BODY.lift = P.lift;
    const shut = a.mood === 'closed' || face.mouth >= 0.97 ? 0 : blink(T, seed);
    out[CH.lid] = max(clamp(face.lid), shut) + held(a, face.prop, g.past);
    out[CH.brow] = clamp(face.brow, -1.1, 1.1) + 0.12 * shut;
    out[CH.mouth] = face.mouth;
  };
}
