// How the heroes ride (animations 'ride-bike' and 'ride-moto'): hands on the grips and feet on the pedals by two-bone IK,
// whatever the handlebar, the crank and the springs do. The actor stands where vehicles.js: mount() puts it, with its
// hips on the saddle, and carries actor.ride:
//   pedal  angle of the crank (rad);  steer -1..1;  lean, pitch  rad;  susp  m;  bump  0..1 a jolt that lifts it off the saddle
//   brake  0..1;  speed  m/s (measured from its way when not given);  roll  its own roll (mount() sets it)
import { BODY } from '../../actors.js';
import { VEHICLES } from '../vehicles.js';
import { measure } from './body.js';
import { clamp, lerp, smoothstep } from './kit.js';
import { CH } from './rig.js';

const { sin, cos, acos, atan2, abs, hypot, max, min } = Math;
const bodies = new WeakMap(); // measures per person

/** Speed and effort of the rider, smoothed: ride.speed, or the way it went since the last frame. */
function motion(a, ride) {
  const s = (a.riding ??= { x: a.x ?? 0, z: a.z ?? 0, time: a.time ?? 0, v: ride.speed ?? 0, push: 0, pedal: ride.pedal ?? 0 }), dt = (a.time ?? 0) - s.time;
  if (dt > 0) {
    const way = hypot((a.x ?? 0) - s.x, (a.z ?? 0) - s.z), k = 1 - Math.exp(-dt * 9);
    if (ride.speed !== undefined || way < 3) s.v += ((ride.speed ?? way / dt) - s.v) * k; // 3 m in a frame: it was put somewhere else
    const turn = clamp(((ride.pedal ?? 0) - s.pedal) / dt / 9, 0, 1);
    s.push += ((dt < 0.2 ? turn : s.push) - s.push) * k;
  }
  s.x = a.x ?? 0; s.z = a.z ?? 0; s.time = a.time ?? 0; s.pedal = ride.pedal ?? 0;
  return s;
}

/** P and leg() are those of poses.js, who() gives the person being posed. */
export function rideAnims(P, leg, who) {
  const T = [0, 0, 0];
  /** Point (x, y, z) of the vehicle in the frame of the rider, whose hips sit at V.seat and who may lean on his own. */
  const own = (V, x, y, z, turn) => { const X = x - V.seat[0], Y = y - V.seat[1], c = cos(turn), s = sin(turn); T[0] = X * c + Y * s; T[1] = P.hip + Y * c - X * s; T[2] = z - V.seat[2]; return T; };
  /** Bends an arm so that the hand lies on T: undoes lean and twist, then solves elbow and shoulder in their plane. */
  const arm = (out, m, side) => {
    const l = out[CH.lean], w = out[CH.twist];
    let x = T[0], y = T[1] - m.hip.y - P.lift, z = T[2];
    [y, z] = [y * cos(l) + z * sin(l), z * cos(l) - y * sin(l)];
    [x, z] = [x * cos(w) - z * sin(w), z * cos(w) + x * sin(w)];
    y -= m.shoulder.y - m.hip.y; z -= m.shoulder.z;
    const U = m.shoulder.y - m.elbow.y, F = m.elbow.y - m.hand.y;
    if (side < 0) { // the right arm can also swing outwards
      const o = clamp(atan2(-x - m.hand.x, max(0.08, hypot(y, z))) * 0.9, -0.3, 0.5);
      out[CH.outR] = o * 0.6;
    }
    const d = clamp(hypot(y, z), abs(U - F) + 0.02, (U + F) * 0.998), b = acos(clamp((d * d - U * U - F * F) / (2 * U * F), -1, 1));
    out[side > 0 ? CH.elbowL : CH.elbowR] = b;
    out[side > 0 ? CH.armL : CH.armR] = atan2(z, -y) - atan2(F * sin(b), U + F * cos(b));
  };
  const hands = (out, m, V, steer, turn) => {
    const [gx, gy, gz] = V.bars, q = steer * V.barTurn;
    for (const s of [1, -1]) { const dz = gz - V.head; own(V, s * gx * cos(q) + dz * sin(q), gy, V.head + dz * cos(q) - s * gx * sin(q), turn); arm(out, m, s); }
  };
  const start = (out, a) => {
    const ride = a.ride ?? {}, s = who();
    let m = bodies.get(s);
    if (!m) bodies.set(s, (m = measure(s)));
    BODY.roll = ride.roll ?? ride.lean ?? 0; BODY.pitch = ride.pitch ?? 0;
    out[CH.outR] = 0; out[CH.twist] = 0; out[CH.yaw] = 0;
    return { ride, m, g: motion(a, ride), steer: clamp(ride.steer ?? 0, -1, 1), bump: clamp(ride.bump ?? 0), brake: clamp(ride.brake ?? 0), lean: ride.lean ?? 0 };
  };

  return {
    'ride-bike'(out, a, t, r, w, face) {
      const { ride, m, g, steer, bump, brake, lean } = start(out, a), V = VEHICLES.bike, T0 = a.time ?? 0, v = g.v, own0 = (ride.roll ?? lean) - lean;
      const stop = smoothstep(1.1, 0.15, v), race = smoothstep(8.4, 10.2, v) * g.push * (1 - brake), f = (ride.pedal ?? 0), beat = sin(f);
      // Upright and easy; at full speed out of the saddle, weight on the pedal that goes down.
      P.lift = 0.045 * race + 0.012 * race * abs(beat) + 0.055 * bump - 0.062 * stop + 0.05 * brake * (1 - stop);
      out[CH.lean] = 0.1 + 0.15 * smoothstep(3, 9, v) + 0.14 * race + 0.1 * bump - 0.1 * brake + 0.012 * sin(T0 * 1.8) * stop + 0.05 * max(0, (ride.pitch ?? 0) * 2);
      out[CH.twist] = 0.05 * beat * g.push * (0.4 + race) - 0.21 * steer;
      BODY.roll += 0.012 * beat * g.push * (1 + race);
      out[CH.nod] = -0.75 * out[CH.lean] - 0.05 * bump + 0.05 * brake; out[CH.yaw] = 0.34 * steer - 0.4 * out[CH.twist] + clamp(lean, -0.4, 0.4) * 0.25;
      hands(out, m, V, steer, own0);
      // The ball of the foot is on the pedal; at a halt the left one is on the ground.
      const c = V.crank, foot = (s) => { const at = own(V, s * V.feet, V.pedals[1] - s * c * cos(f) + 0.012, V.pedals[2] - s * c * sin(f), own0); return [at[2] - 0.05, at[1]]; };
      const roll = ride.roll ?? lean, floor = P.hip - V.seat[1] + 0.09 * Math.tan(roll) + (ride.susp ?? 0);
      const [rz, ry] = foot(-1); leg(1, rz, ry);
      const [lz, ly] = foot(1); leg(0, lerp(lz, 0.09, stop), lerp(ly, floor, smoothstep(0, 1, stop)) + 0.06 * sin(Math.PI * stop) * (stop < 1 ? 1 : 0));
      face.mouth = max(face.mouth, 0.42 * smoothstep(6, 10, v), 0.7 * bump); face.brow -= 0.35 * bump - 0.3 * race; face.lid += 0.1 * race;
    },
    'ride-moto'(out, a, t, r, w, face) {
      const { ride, m, g, steer, bump, brake, lean } = start(out, a), V = VEHICLES.moto, T0 = a.time ?? 0, v = g.v, stop = smoothstep(1.2, 0.2, v), fast = smoothstep(9, 16, v), own0 = (ride.roll ?? 0) - (ride.base ?? 0);
      const putt = lerp(1, 0.35, smoothstep(0, 6, v)) * sin(T0 * 31);
      P.lift = 0.06 * bump + 0.0016 * putt;
      out[CH.lean] = 0.06 + 0.24 * fast + 0.12 * bump - 0.12 * brake - 0.03 * stop;
      out[CH.twist] = -0.26 * steer; // the grips lie behind the axis they turn about: they swing the other way
      out[CH.nod] = -0.8 * out[CH.lean] - 0.06 * bump + 0.006 * putt + 0.06 * brake; out[CH.yaw] = 0.34 * steer - 0.4 * out[CH.twist] + clamp(lean, -0.4, 0.4) * 0.3;
      hands(out, m, V, steer, own0);
      for (const s of [1, -1]) { const at = own(V, s * V.feet, V.pedals[1], V.pedals[2], own0); leg(s > 0 ? 0 : 1, at[2] - 0.06, at[1]); }
      face.mouth = max(face.mouth, 0.42 * fast, 0.8 * bump); face.brow += 0.25 * fast - 0.4 * bump; face.lid += 0.12 * fast;
    },
  };
}
