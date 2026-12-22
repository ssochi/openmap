// Behaviour of the animals: fixed steps, seeded, no allocation while running.
//
// Ground animals are small state machines moved on the walkable grid (wildlifePlan.js Ground). Everything whose
// course can be written down (soaring, migrating, butterflies, dragonflies, fish) is a function of the clock.
// The threat is the player: { x, y, z, on }.
import { TAU, clamp, lerp, rng, smoothstep } from '../modeler/math.js';
import { BIRDS, QUADS, cycleLength } from './wildlifePoses.js';

/** Seconds per simulation step. */
export const STEP = 1 / 20;

const wrap = (a) => a - TAU * Math.round(a / TAU);
const ease = (v, to, rate) => v + (to - v) * Math.min(1, rate * STEP);

/** Seeded hash of two integers to [0, 1). */
export function hash2(a, b) {
  let h = Math.imul(a | 0, 0x9e3779b1) ^ Math.imul((b | 0) + 0x5bd1e995, 0x85ebca6b);
  h = Math.imul(h ^ (h >>> 15), 0x2c1b3c6d);
  h = Math.imul(h ^ (h >>> 13), 0x297a2d39);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

// ------------------------------------------------------------- ground animals

/** Position, heading and body state of one animal, with the values of the previous step for interpolation. */
class Mover {
  constructor(species, x, z, yaw, r) {
    this.species = species;
    this.x = this.px = x; this.z = this.pz = z;
    this.y = this.py = 0;
    this.yaw = this.pyaw = yaw;
    this.speed = 0;
    this.phase = this.pphase = r();
    this.seed = r();
    this.neck = this.pneck = 0; this.look = this.plook = 0;
    this.ear = 0; this.tail = 0; this.sit = 0;
    this.horns = 1; this.headSize = 1;
    this.scale = 1; this.sx = 1; this.sy = 1; this.sz = 1;
    this.tr = this.tg = this.tb = 1;
    this.state = 'graze';
    this.timer = r.range(0.5, 5);
    this.tx = x; this.tz = z; // where it wants to go
    this.want = 0; // speed it wants
    this.neckTo = 0; this.lookTo = 0;
    this.wait = 0; // reaction time left before it bolts
    this.dodge = 0; // side it last turned to at an obstacle
    this.fly = null; // Flight while in the air
  }

  remember() {
    this.px = this.x; this.py = this.y; this.pz = this.z; this.pyaw = this.yaw; this.pphase = this.phase; this.pneck = this.neck; this.plook = this.look;
  }
}

/** Walks towards (m.tx, m.tz) at m.want, around obstacles; never enters shut ground. */
function walk(world, m, cycle, turn, accel) {
  const { ground } = world, dx = m.tx - m.x, dz = m.tz - m.z, left = Math.hypot(dx, dz);
  let want = m.want;
  if (left < 0.4) want = 0;
  else {
    let yaw = Math.atan2(dx, dz);
    const ahead = 1.6 + m.speed * 0.35;
    if (!ground.free(m.x + Math.sin(yaw) * ahead, m.z + Math.cos(yaw) * ahead)) {
      // Feel for the nearest free heading, first on the side taken last time.
      const s = m.dodge || (m.seed < 0.5 ? 1 : -1);
      let found = false;
      for (let i = 1; i <= 10 && !found; i++) {
        const a = yaw + (i % 2 ? s : -s) * Math.ceil(i / 2) * 0.5;
        if (ground.free(m.x + Math.sin(a) * ahead, m.z + Math.cos(a) * ahead)) { yaw = a; m.dodge = i % 2 ? s : -s; found = true; }
      }
      if (!found) want = Math.min(want, 0.5);
    } else m.dodge = 0;
    const d = wrap(yaw - m.yaw), most = turn * STEP * (1 + m.speed * 0.12);
    m.yaw += clamp(d, -most, most);
    if (Math.abs(d) > 1.2) want *= 0.45; // turn first
  }
  m.speed += clamp(want - m.speed, -accel * 1.4 * STEP, accel * STEP);
  if (m.speed < 0.02) { m.speed = 0; return left; }
  const x = m.x + Math.sin(m.yaw) * m.speed * STEP, z = m.z + Math.cos(m.yaw) * m.speed * STEP;
  if (ground.free(x, z) || !ground.free(m.x, m.z)) { m.x = x; m.z = z; } else { m.speed *= 0.6; m.yaw += (m.dodge || 1) * 0.25; }
  m.phase += (m.speed * STEP) / cycle(m.speed);
  return left;
}

/** Best way out of (x, z) away from the threat: writes the end point to `out`; prefers long runs and the home side. */
function escape(world, x, z, home, dist, leash, out) {
  const { ground, threat } = world, away = Math.atan2(x - threat.x, z - threat.z), back = Math.atan2(home.x - x, home.z - z);
  const far = Math.hypot(home.x - x, home.z - z) / leash;
  let best = -Infinity;
  for (let i = 0; i < 13; i++) {
    const off = (i % 2 ? 1 : -1) * Math.ceil(i / 2) * 0.3, a = away + off, dx = Math.sin(a), dz = Math.cos(a);
    const run = ground.reach(x, z, dx, dz, dist);
    const score = run - Math.abs(off) * dist * 0.22 + Math.cos(a - back) * far * dist * 0.4;
    if (score > best) { best = score; out.x = x + dx * Math.max(2, run * 0.94); out.z = z + dz * Math.max(2, run * 0.94); }
  }
}

const spot = { x: 0, z: 0 };

/** Common base: a group with a home, its members and a level of alarm. */
class Group {
  constructor(world, home, reach) {
    this.world = world;
    this.home = { x: home.x, z: home.z };
    this.x = home.x; this.z = home.z;
    this.r = rng(`wildlife:group:${home.seed}`);
    this.reach = reach; // the members stay within this distance of (x, z)
    this.members = [];
    this.active = false;
    this.nearest = Infinity; // distance of the player
  }

  /** A free point within `d` of (x, z), or the point itself. */
  near(x, z, d) {
    const { ground } = this.world, r = this.r;
    spot.x = x; spot.z = z;
    for (let i = 0; i < 12; i++) {
      const a = r() * TAU, q = d * Math.sqrt(r()), nx = x + Math.cos(a) * q, nz = z + Math.sin(a) * q;
      if (ground.free(nx, nz)) { spot.x = nx; spot.z = nz; return spot; }
    }
    return spot;
  }

  sense() {
    const t = this.world.threat;
    let d = Infinity;
    if (t.on) for (const m of this.members) if (!m.fly) d = Math.min(d, Math.hypot(m.x - t.x, m.y - t.y, m.z - t.z));
    this.nearest = d / this.world.shy;
  }

  step() {
    for (const m of this.members) m.remember();
    this.sense();
    this.think();
    for (const m of this.members) if (!m.fly) m.y = this.world.ground.height(m.x, m.z);
  }
}

/** Grazers: spread out with their heads down, drift over the meadow, watch the player, bolt together. */
export class Herd extends Group {
  constructor(world, home) {
    super(world, home, 7 + home.size);
    const { r } = this, k = this.kind = QUADS.grazer, facing = r() * TAU;
    this.cycle = (v) => cycleLength(k, v) * 1.3;
    this.alarm = 0; // 0 calm, 1 watching, 2 running
    this.calm = 0; // s since the last one stopped running
    this.chased = 0; // s with the player at their heels
    this.drift = r.range(8, 30);
    const adults = Math.max(1, Math.round(home.size * 0.72));
    for (let i = 0; i < home.size; i++) {
      let x = home.x, z = home.z;
      for (let tries = 0; tries < 24; tries++) {
        const p = this.near(home.x, home.z, this.reach);
        if (this.members.every((o) => Math.hypot(o.x - p.x, o.z - p.z) > 2.9)) { x = p.x; z = p.z; break; }
      }
      const m = new Mover('grazer', x, z, facing + r.range(-1.1, 1.1) + (r() < 0.3 ? Math.PI : 0), r);
      m.scale = r.range(1.2, 1.38);
      const tone = r.range(0.86, 1.08);
      m.tr = tone; m.tg = tone * r.range(0.93, 1.02); m.tb = tone * r.range(0.86, 1.02);
      m.horns = i === 0 ? 1 : r.range(0.55, 0.95);
      if (i === 0) { m.scale = 1.42; m.tr *= 0.86; m.tg *= 0.82; m.tb *= 0.8; } // the dark lead animal
      m.sz = 0.9;
      if (i >= adults) { // calves: short, leggy, big heads, no horns
        m.young = true; m.scale = r.range(1.18, 1.36); m.horns = 0; m.headSize = 1.2;
        m.sx = 0.58; m.sy = 0.63; m.sz = 0.54; m.tr = 1.12; m.tg = 1.06; m.tb = 1;
        const mother = this.members[(i - adults) % adults], p = this.near(mother.x, mother.z, 2.5);
        m.x = m.px = p.x; m.z = m.pz = p.z; m.mother = mother;
      }
      this.calmDown(m, true);
      this.members.push(m);
    }
  }

  calmDown(m, start = false) {
    const { r } = this, q = r();
    m.want = 0;
    if (q < (start ? 0.62 : 0.56)) { m.state = 'graze'; m.timer = r.range(5, 15); m.neckTo = r.range(0.92, 1); m.lookTo = r.range(-0.15, 0.15); }
    else if (q < (start ? 0.8 : 0.72)) { m.state = 'look'; m.timer = r.range(2, 5); m.neckTo = r.range(0, 0.12); m.lookTo = r.range(-0.9, 0.9); }
    else {
      m.state = 'walk'; m.timer = r.range(4, 9); m.neckTo = r.range(0.1, 0.4); m.lookTo = 0; m.want = r.range(0.8, 1.2);
      const p = m.mother ? this.near(m.mother.x, m.mother.z, 3) : this.near(this.x, this.z, this.reach);
      m.tx = p.x; m.tz = p.z;
    }
    if (start) { m.neck = m.pneck = m.neckTo; m.look = m.plook = m.lookTo; m.speed = m.want; }
  }

  think() {
    const { r, world, members } = this, d = this.nearest, t = world.threat;
    if (this.alarm < 2 && d < 14) this.bolt();
    else if (this.alarm === 0 && d < 30) { this.alarm = 1; for (const m of members) { m.wait = r.range(0, 1.2); m.state = 'alert'; m.timer = r.range(4, 9); m.want = 0; } }
    else if (this.alarm === 1 && d > 36) { this.alarm = 0; for (const m of members) this.calmDown(m); }
    if (this.alarm === 0 && (this.drift -= STEP) <= 0) {
      this.drift = r.range(20, 45);
      const p = this.near(lerp(this.x, this.home.x, 0.25), lerp(this.z, this.home.z, 0.25), 16);
      this.x = p.x; this.z = p.z;
    }
    let running = 0;
    for (const m of members) {
      m.timer -= STEP;
      if (m.state === 'run') {
        running++;
        if (m.wait > 0) { m.wait -= STEP; m.neckTo = -0.05; } else m.want = m.top;
        const left = walk(world, m, this.cycle, 3.4, 13);
        m.neckTo = 0.02; m.lookTo = 0; m.ear = ease(m.ear, 0.6, 5); m.tail = ease(m.tail, 0.8, 6);
        if (left < 2.5 || m.timer < 0) { m.state = 'alert'; m.timer = r.range(3, 7); m.want = 0; }
      } else if (m.state === 'alert') {
        // Head up, ears forward, looking at the player.
        if (m.wait > 0) m.wait -= STEP;
        else {
          m.neckTo = -0.06;
          const a = wrap(Math.atan2(t.x - m.x, t.z - m.z) - m.yaw);
          m.lookTo = t.on ? clamp(a, -1.15, 1.15) : 0;
          if (Math.abs(a) > 1.5 && t.on && d < 40 && m.speed < 0.1) m.yaw += Math.sign(a) * 0.9 * STEP; // turn to face it
        }
        walk(world, m, this.cycle, 2, 9);
        if (m.timer < 0) { if (this.alarm === 1 && m.seed < 0.45 && d > 20) { m.state = 'graze'; m.timer = r.range(2, 4); m.neckTo = 0.9; m.lookTo = 0; } else if (this.alarm === 0) this.calmDown(m); else m.timer = r.range(2, 5); }
      } else {
        const left = walk(world, m, this.cycle, 1.5, 1.6);
        if (m.state === 'graze' && m.neck > 0.85 && m.want === 0 && r() < 0.012) { // a step or two while feeding
          m.want = 0.35; m.tx = m.x + Math.sin(m.yaw + r.range(-0.5, 0.5)) * 1.1; m.tz = m.z + Math.cos(m.yaw) * 1.1;
        }
        if (m.want > 0 && left < 0.5) { m.want = 0; if (m.state === 'walk') m.timer = Math.min(m.timer, 0.2); }
        if (m.timer < 0) { if (this.alarm === 1) { m.state = 'alert'; m.timer = r.range(4, 9); m.want = 0; } else this.calmDown(m); }
      }
      if (m.state !== 'run') { m.ear = ease(m.ear, m.state === 'alert' ? -0.15 : 0.1, 4); m.tail = ease(m.tail, 0, 2); }
      this.keepApart(m);
      m.neck = ease(m.neck, m.neckTo, m.state === 'run' ? 7 : m.neckTo < m.neck ? 3.2 : 1.7);
      m.look = ease(m.look, m.neck > 0.6 ? m.lookTo * 0.3 : m.lookTo, 3.4);
    }
    if (this.alarm === 2) {
      if (!running && d < 14 && this.calm > 0.6) this.bolt();
      else if (!running) { this.calm += STEP; if (this.calm > 3) { this.alarm = 0; this.drift = r.range(20, 40); for (const m of members) if (m.state !== 'alert') this.calmDown(m); } }
      else { this.calm = 0; if (d < 9 && (this.chased += STEP) > 1.5) this.bolt(); } // still followed
    }
  }

  bolt() {
    const { world, r, members } = this;
    let cx = 0, cz = 0;
    for (const m of members) { cx += m.x; cz += m.z; }
    escape(world, cx / members.length, cz / members.length, this.home, 62, 110, spot);
    const { x, z } = spot;
    this.x = x; this.z = z;
    this.alarm = 2;
    this.calm = this.chased = 0;
    for (const m of members) {
      const p = this.near(x, z, this.reach * 0.9);
      m.tx = p.x; m.tz = p.z;
      if (m.state !== 'run') m.wait = clamp((Math.hypot(m.x - world.threat.x, m.z - world.threat.z) - 12) * 0.03, 0, 0.5) + r.range(0, 0.25);
      m.state = 'run'; m.timer = 13;
      m.top = r.range(9.2, 10.8) * (m.young ? 0.94 : 1);
    }
  }

  keepApart(m) {
    const min = 2.3, { ground } = this.world;
    for (const o of this.members) {
      if (o === m) continue;
      const dx = m.x - o.x, dz = m.z - o.z, d2 = dx * dx + dz * dz;
      if (d2 >= min * min || d2 < 1e-6) continue;
      const d = Math.sqrt(d2), push = (min - d) * (m.speed > 1 ? 1.6 : 0.5) * STEP, x = m.x + (dx / d) * push, z = m.z + (dz / d) * push;
      if (ground.free(x, z)) { m.x = x; m.z = z; }
    }
  }
}

/** Hoppers: nibble, hop about, sit up to look, race off in zigzags. Also drives the lone prowler (`prowl`). */
export class Roamers extends Group {
  constructor(world, home, prowl = false) {
    super(world, home, prowl ? 34 : 7);
    const { r } = this, k = this.kind = prowl ? QUADS.prowler : QUADS.hopper;
    this.prowl = prowl;
    this.cycle = (v) => cycleLength(k, v) * 1.32;
    for (let i = 0; i < home.size; i++) {
      const p = this.near(home.x, home.z, prowl ? 1 : 3.5), m = new Mover(prowl ? 'prowler' : 'hopper', p.x, p.z, r() * TAU, r);
      m.scale = prowl ? r.range(1.3, 1.45) : r.range(1.2, 1.45) * (i > 1 ? 0.75 : 1);
      const tone = r.range(0.84, 1.1);
      m.tr = tone; m.tg = tone * r.range(0.94, 1); m.tb = tone * r.range(0.88, 1);
      this.rest(m, true);
      this.members.push(m);
    }
  }

  rest(m, start = false) {
    const { r, prowl } = this, q = r();
    m.want = 0; m.sit = m.sit || 0; m.sitTo = 0;
    if (q < (prowl ? 0.62 : 0.4)) { // go somewhere
      m.state = 'walk'; m.timer = prowl ? r.range(8, 20) : r.range(1.2, 3);
      const p = this.near(this.home.x, this.home.z, this.reach);
      m.tx = p.x; m.tz = p.z;
      m.want = prowl ? r.range(1.3, 1.9) : r.range(1.0, 1.7);
      m.neckTo = prowl ? 0.22 : 0; m.lookTo = 0;
    } else if (q < (prowl ? 0.82 : 0.75)) { m.state = 'graze'; m.timer = r.range(2, 6); m.neckTo = 1; m.lookTo = r.range(-0.3, 0.3); }
    else { m.state = 'look'; m.timer = r.range(1.5, 5); m.neckTo = 0; m.lookTo = r.range(-1, 1); m.sitTo = prowl ? 0 : r() < 0.6 ? 1 : 0; }
    if (start) { m.neck = m.pneck = m.neckTo; m.look = m.plook = m.lookTo; m.speed = m.want; m.sit = m.sitTo; }
  }

  think() {
    const { r, world, prowl } = this, t = world.threat;
    for (const m of this.members) {
      m.timer -= STEP;
      const d = t.on ? Math.hypot(m.x - t.x, m.y - t.y, m.z - t.z) / world.shy : Infinity;
      if (m.state !== 'run' && d < (prowl ? 14 : 7)) {
        escape(world, m.x, m.z, this.home, prowl ? 48 : 30, prowl ? 90 : 45, spot);
        m.tx = m.gx = spot.x; m.tz = m.gz = spot.z;
        m.state = 'run'; m.timer = prowl ? 9 : 5; m.want = prowl ? r.range(6.5, 7.5) : r.range(8, 9.5); m.wait = 0.4; m.sitTo = 0; m.neckTo = prowl ? 0.12 : 0.1; m.lookTo = 0;
      } else if (m.state !== 'run' && m.state !== 'alert' && d < (prowl ? 26 : 15)) {
        m.state = 'alert'; m.timer = r.range(2, 5); m.want = 0; m.neckTo = 0; m.sitTo = prowl ? 0 : 1;
      }
      let left;
      if (m.state === 'run') {
        if (!prowl && (m.wait -= STEP) <= 0) { // zigzag
          m.wait = r.range(0.45, 0.8);
          const side = (m.zig = -(m.zig || 1)) * r.range(1.5, 5), dx = m.gx - m.x, dz = m.gz - m.z, l = Math.hypot(dx, dz) || 1, f = Math.min(1, 8 / l);
          m.tx = m.x + dx * f - (dz / l) * side; m.tz = m.z + dz * f + (dx / l) * side;
          if (l < 6) { m.tx = m.gx; m.tz = m.gz; }
        }
        left = walk(world, m, this.cycle, 7, 26);
        m.ear = ease(m.ear, 0.8, 9); m.tail = ease(m.tail, 0.25, 5);
        if (m.timer < 0 || Math.hypot(m.gx - m.x, m.gz - m.z) < 2.5) { m.state = 'alert'; m.timer = r.range(2, 5); m.want = 0; m.sitTo = prowl ? 0 : 1; }
      } else {
        left = walk(world, m, this.cycle, prowl ? 2.6 : 5, m.state === 'alert' ? 14 : 5);
        if (m.state === 'alert') {
          const a = wrap(Math.atan2(t.x - m.x, t.z - m.z) - m.yaw);
          m.lookTo = t.on ? clamp(a, -1.2, 1.2) : 0;
          if (t.on && Math.abs(a) > 1.3) m.yaw += Math.sign(a) * 1.8 * STEP;
          if (m.timer < 0 && d > (prowl ? 28 : 17)) this.rest(m); else if (m.timer < 0) m.timer = 1;
        } else if (m.timer < 0 || (m.state === 'walk' && left < 0.6)) this.rest(m);
        m.ear = ease(m.ear, m.state === 'graze' ? 0.55 : 0, 5); m.tail = ease(m.tail, prowl && m.state === 'alert' ? 0.2 : 0, 3);
      }
      m.neck = ease(m.neck, m.neckTo, 5);
      m.look = ease(m.look, m.lookTo, 5);
      m.sit = ease(m.sit, m.sitTo || 0, 6);
    }
  }
}

// --------------------------------------------------------------------- flight

/** A flight from the ground to the ground: up in a burst, along an arc, glide in. at(t) fills x, y, z, yaw, pitch, roll, power. */
export class Flight {
  constructor() {
    this.on = false;
    this.x = this.y = this.z = this.yaw = this.pitch = this.roll = this.power = this.open = 0;
  }

  start(x0, y0, z0, x1, y1, z1, rise, side, speed, burst) {
    const d = Math.hypot(x1 - x0, z1 - z0);
    this.x0 = x0; this.y0 = y0; this.z0 = z0; this.x1 = x1; this.y1 = y1; this.z1 = z1;
    this.rise = rise; this.side = side; this.burst = burst;
    this.t = 0;
    this.time = Math.max(1.4, (d * 1.08) / speed);
    this.on = true;
    return this;
  }

  _point(s, out) {
    const f = s * s * (3 - 2 * s) * 0.45 + s * 0.55, dx = this.x1 - this.x0, dz = this.z1 - this.z0, l = Math.hypot(dx, dz) || 1, bow = 4 * f * (1 - f) * this.side;
    // Steep start, long glide down.
    const up = this.burst ? Math.min(1, s * 5.2) : Math.min(1, s * 3), h = this.rise * (1 - (1 - up) ** 2) * (1 - smoothstep(0.45, 1, s));
    out[0] = this.x0 + dx * f - (dz / l) * bow;
    out[1] = lerp(this.y0, this.y1, f) + h;
    out[2] = this.z0 + dz * f + (dx / l) * bow;
  }

  at(t) {
    const s = clamp(t / this.time), a = Flight.a, b = Flight.b;
    this._point(Math.min(s, 0.995), a);
    this._point(Math.min(s, 0.995) + 0.005, b);
    const dx = b[0] - a[0], dy = b[1] - a[1], dz = b[2] - a[2], h = Math.hypot(dx, dz) || 1e-6;
    this.x = a[0]; this.y = a[1]; this.z = a[2];
    this.yaw = Math.atan2(dx, dz);
    this.pitch = clamp(Math.atan2(dy, h), -0.5, 0.9) * 0.8 + 0.55 * smoothstep(0.9, 1, s);
    this.roll = clamp(this.side * 0.05, -0.5, 0.5) * Math.sin(Math.PI * s);
    this.power = Math.max(1 - smoothstep(0.4, 0.62, s), smoothstep(0.88, 0.95, s));
    this.open = Math.min(1, t / 0.12) * (1 - smoothstep(0.985, 1, s));
    return this;
  }
}
Flight.a = [0, 0, 0];
Flight.b = [0, 0, 0];

/** Birds on the ground: a covey in the grass (flushes under the player's feet) or waders in the shallows. */
export class GroundBirds extends Group {
  constructor(world, home, wade = false) {
    super(world, home, wade ? 9 : 4.5);
    const { r } = this;
    this.wade = wade;
    this.kind = BIRDS[wade ? 'wader' : 'groundbird'];
    this.spots = home.spots || [];
    this.flush = wade ? r.range(12, 16) : r.range(5.5, 8.5);
    this.settle = 0;
    this.cycle = () => this.kind.step;
    if (wade) { // waders walk where the others may not: in ankle-deep water
      const { ground } = world;
      this.water = { ground: { free: (x, z) => { const d = ground.map.waterLevelAt(x, z) - ground.height(x, z); return d > 0.01 && d < 0.45; } } };
    }
    for (let i = 0; i < home.size; i++) {
      const p = this.stand(home.x, home.z, i ? this.reach * 0.7 : 0.5), m = new Mover(wade ? 'wader' : 'groundbird', p.x, p.z, r() * TAU, r);
      m.scale = wade ? r.range(1.02, 1.2) : r.range(1.15, 1.35);
      const tone = r.range(0.9, 1.04);
      m.tr = tone; m.tg = tone; m.tb = tone;
      m.flight = new Flight();
      this.rest(m, true);
      this.members.push(m);
    }
  }

  /** A place to stand near (x, z): walkable ground, or shallow water for waders. */
  stand(x, z, d) {
    if (!this.wade) return this.near(x, z, d);
    const { ground } = this.world, r = this.r;
    spot.x = x; spot.z = z;
    for (let i = 0; i < 14; i++) {
      const a = r() * TAU, q = d * Math.sqrt(r()), nx = x + Math.cos(a) * q, nz = z + Math.sin(a) * q, deep = ground.map.waterLevelAt(nx, nz) - ground.height(nx, nz);
      if (deep > 0.02 && deep < 0.42) { spot.x = nx; spot.z = nz; break; }
    }
    return spot;
  }

  rest(m, start = false) {
    const { r, wade } = this, q = r();
    m.want = 0; m.peck = 0;
    if (q < (wade ? 0.3 : 0.42)) {
      const p = this.stand(m.x, m.z, wade ? 3 : 2);
      m.state = 'walk'; m.tx = p.x; m.tz = p.z; m.timer = r.range(2, 6); m.want = wade ? r.range(0.22, 0.4) : r.range(0.35, 0.8); m.lookTo = 0;
    } else if (q < (wade ? 0.55 : 0.85)) { m.state = 'peck'; m.timer = r.range(1.5, 5); m.lookTo = r.range(-0.3, 0.3); }
    else { m.state = 'look'; m.timer = r.range(1, wade ? 8 : 3); m.lookTo = r.range(-1.1, 1.1); }
    if (start) { m.neck = m.pneck = m.state === 'peck' && r() < 0.6 ? 0.9 : 0; m.look = m.plook = m.lookTo; }
  }

  takeOff() {
    const { r, world, wade, members } = this, { ground, threat } = world;
    let cx = 0, cz = 0;
    for (const m of members) { cx += m.x; cz += m.z; }
    cx /= members.length; cz /= members.length;
    let best = -Infinity, bx = this.home.x, bz = this.home.z;
    if (wade) {
      // Another shallow of the same shore, away from the player.
      for (const s of this.spots) {
        const d = Math.hypot(s.x - cx, s.z - cz), q = Math.hypot(s.x - threat.x, s.z - threat.z);
        const score = Math.min(q, 90) - Math.abs(d - 60) * 0.5 + r.range(0, 12) - (d < 18 ? 80 : 0);
        if (score > best) { best = score; bx = s.x; bz = s.z; }
      }
    } else {
      const away = Math.atan2(cx - threat.x, cz - threat.z);
      for (let i = 0; i < 16; i++) {
        const a = away + r.range(-0.9, 0.9), d = r.range(26, 48), x = cx + Math.sin(a) * d, z = cz + Math.cos(a) * d;
        if (!ground.free(x, z)) continue;
        const score = r.range(0, 10) - Math.hypot(x - this.home.x, z - this.home.z) * 0.12;
        if (score > best) { best = score; bx = x; bz = z; }
      }
    }
    this.x = bx; this.z = bz;
    this.settle = 1;
    for (const m of members) {
      const p = this.stand(bx, bz, this.reach);
      m.gx = p.x; m.gz = p.z;
      m.wait = wade ? r.range(0, 0.8) : r.range(0, 0.45);
      m.state = 'ready'; m.want = 0;
      // Clear the ground between here and there.
      let rise = wade ? r.range(5, 8) : r.range(2.6, 4.6);
      for (let i = 1; i < 6; i++) { const f = i / 6, x = lerp(m.x, p.x, f), z = lerp(m.z, p.z, f); rise = Math.max(rise, ground.height(x, z) - lerp(m.y, ground.height(p.x, p.z), f) + 3); }
      m.rise = rise;
      m.side = r.range(-1, 1) * (wade ? 9 : 5);
      m.fast = wade ? r.range(7.5, 8.5) : r.range(9.5, 12);
    }
  }

  think() {
    const { r, world, wade } = this;
    if (!this.settle && this.nearest < this.flush) this.takeOff();
    let flying = 0;
    for (const m of this.members) {
      m.timer -= STEP;
      if (m.state === 'ready') {
        flying++;
        if ((m.wait -= STEP) <= 0) {
          m.fly = m.flight.start(m.x, m.y, m.z, m.gx, world.ground.height(m.gx, m.gz), m.gz, m.rise, m.side, m.fast, !wade);
          m.state = 'fly'; m.speed = 0;
        } else m.neck = ease(m.neck, 0, 9);
        continue;
      }
      if (m.state === 'fly') {
        flying++;
        const f = m.fly;
        f.t += STEP;
        f.at(f.t);
        m.x = f.x; m.y = f.y; m.z = f.z; m.yaw = f.yaw;
        if (f.t >= f.time) { m.x = m.gx; m.z = m.gz; m.fly = null; f.on = false; m.neck = 0; this.rest(m); m.state = 'look'; m.timer = r.range(1, 3); }
        continue;
      }
      const wary = this.nearest < this.flush * 1.9;
      const left = walk(this.water ?? world, m, this.cycle, wade ? 1.4 : 5, wade ? 0.8 : 4);
      if (m.state === 'peck') {
        // Down fast, up slowly.
        if ((m.peck -= STEP) <= 0) { m.peck = wade ? r.range(1.4, 3) : r.range(0.35, 0.9); m.down = wade ? 0.55 : 0.2; }
        m.down -= STEP;
        m.neck = ease(m.neck, m.down > 0 ? 1 : wade ? 0.3 : 0.1, m.down > 0 ? 13 : 7);
      } else m.neck = ease(m.neck, 0, 6);
      m.look = ease(m.look, wary && world.threat.on ? clamp(wrap(Math.atan2(world.threat.x - m.x, world.threat.z - m.z) - m.yaw), -1.3, 1.3) : m.lookTo, 6);
      if (m.timer < 0 || (m.state === 'walk' && left < 0.3)) this.rest(m);
    }
    if (this.settle && !flying) this.settle = 0;
  }
}

/** Songbirds: a flock that sits in a crown, then swirls over to the next one. */
export class Flock extends Group {
  constructor(world, home) {
    super(world, home, 40);
    const { r } = this;
    this.trees = home.trees;
    this.at = 0;
    this.next = this.trees.length > 1 ? 1 : 0;
    this.color = home.color;
    for (let i = 0; i < home.size; i++) {
      const m = new Mover('songbird', home.x, home.z, r() * TAU, r);
      m.scale = r.range(1.7, 2.15);
      const k = r.range(0.9, 1.08), c = SONG_COLORS[home.color % SONG_COLORS.length];
      m.tr = c[0] * k; m.tg = c[1] * k; m.tb = c[2] * k;
      m.lag = r.range(0, 0.9); m.a = r() * TAU; m.w = r.range(1.6, 2.6) * r.sign(); m.d = r.range(0.7, 2.6); m.h = r.range(-1.1, 1.1);
      this.members.push(m);
      this.roost(m, 0);
    }
    this.time = 0;
    if (home.first || home.seed % 5 < 3) this.leave(home.first ? 0.05 : r.range(0.2, 0.6)); else { this.flying = false; this.timer = r.range(2, 9); this.sit(); }
  }

  /** Seat of a bird in tree i: somewhere on the upper crown. */
  roost(m, i) {
    const { r } = this, t = this.trees[i], a = r() * TAU, e = Math.acos(r.range(0.1, 0.95));
    m.gx = t.x + Math.cos(a) * Math.sin(e) * t.r; m.gz = t.z + Math.sin(a) * Math.sin(e) * t.r; m.gy = t.y + Math.cos(e) * t.h;
  }

  leave(ahead = 0) {
    const { r, trees } = this, from = trees[this.at], to = trees[this.next];
    this.from = from;
    this.to = to;
    this.flying = true;
    const d = Math.hypot(to.x - from.x, to.z - from.z);
    // A wide bend on the way (a full loop when the next tree is close by).
    this.loop = r.sign() * Math.max(9, 22 - d * 0.25);
    this.length = 4.2 + d * 0.09;
    this.time = ahead * this.length;
    this.top = 3 + r.range(0, 4);
    for (const m of this.members) { m.ox = m.gx; m.oy = m.gy; m.oz = m.gz; this.roost(m, this.next); }
  }

  sit() { for (const m of this.members) { m.x = m.gx; m.y = m.gy; m.z = m.gz; } }

  step() {
    const { r, world } = this, t = world.threat, tree = this.trees[this.at];
    this.nearest = Infinity;
    if (this.flying) {
      this.time += STEP;
      if (this.time > this.length + 1) {
        this.flying = false;
        this.at = this.next;
        this.x = this.trees[this.at].x; this.z = this.trees[this.at].z;
        this.timer = r.range(4, 11);
        this.sit();
      }
      return;
    }
    this.timer -= STEP;
    const scared = t.on && Math.hypot(tree.x - t.x, tree.y - t.y, tree.z - t.z) < 8 * world.shy;
    if (world.night > 0.5 && !scared) return; // asleep
    if (this.timer <= 0 || scared) {
      if (this.trees.length > 1) { const n = this.trees.length; this.next = (this.at + 1 + Math.floor(r() * (n - 1))) % n; }
      this.leave();
    }
  }

  /** Position of bird m `t` seconds after the flock left, into FLOCK; returns 0 while / once it sits. */
  place(m, t) {
    const { from, to, length } = this, s = clamp((t - m.lag * 0.6) / length), o = PATH;
    const f = s * s * (3 - 2 * s), arc = Math.sin(Math.PI * s), swing = Math.sin(TAU * s), dx = to.x - from.x, dz = to.z - from.z, l = Math.hypot(dx, dz) || 1;
    const px = l > 1 ? -dz / l : 1, pz = l > 1 ? dx / l : 0, qx = l > 1 ? dx / l : 0, qz = l > 1 ? dz / l : 1;
    const round = this.loop * arc, along = this.loop * 0.6 * swing * arc, a = m.a + m.w * t, spread = arc ** 0.5;
    o.x = lerp(m.ox, m.gx, f) + px * round + qx * along + Math.cos(a) * m.d * spread;
    o.z = lerp(m.oz, m.gz, f) + pz * round + qz * along + Math.sin(a) * m.d * spread;
    o.y = lerp(m.oy, m.gy, f) + (this.top + m.h + 0.6 * Math.sin(a * 1.3)) * spread * arc ** 0.5;
    return s > 0 && s < 1 ? 1 : 0;
  }
}
/** Tints of the songbird flocks: yellow, blue, rose, green. */
const SONG_COLORS = [[1.0, 0.72, 0.16], [0.3, 0.52, 0.95], [0.95, 0.42, 0.36], [0.62, 0.8, 0.28]];
export const PATH = { x: 0, y: 0, z: 0 };

// --------------------------------------------------------------------- closed forms

/** Bird i of a soaring group at time t, into SOAR: wide circles, slowly rising and sinking. */
export const SOAR = { x: 0, y: 0, z: 0, yaw: 0, roll: 0, phase: 0, power: 0 };
export function soar(g, i, t) {
  const h = hash2(g.seed, i), dir = g.seed % 2 ? 1 : -1, radius = g.radius * (1 - 0.22 * i), w = (dir * 8.5) / radius, a = h * 0.8 + (i * TAU) / g.size + g.seed * 0.7 + w * t;
  SOAR.x = g.x + Math.cos(a) * radius + Math.sin(t * 0.05 + h * 9) * 8;
  SOAR.z = g.z + Math.sin(a) * radius + Math.cos(t * 0.043 + h * 5) * 8;
  SOAR.y = g.y + (i - 0.5) * 6 + Math.sin(t * 0.11 + h * 20) * 4;
  SOAR.yaw = Math.atan2(-Math.sin(a) * dir, Math.cos(a) * dir);
  SOAR.roll = -dir * 0.4 + 0.08 * Math.sin(t * 0.7 + h * 12); // the inner wing low
  // A few slow wing beats now and then.
  const c = (t + h * 13) / 13, k = c - Math.floor(c);
  SOAR.power = smoothstep(0, 0.04, k) * (1 - smoothstep(0.2, 0.26, k));
  SOAR.phase = t * 1.25 + h;
}

/** Bird i of a V formation at time t, into SOAR. */
export function migrate(g, i, t) {
  const s = ((t * 11) / g.lap + 0.5) % 1 - 0.5, d = s * g.lap, row = Math.ceil(i / 2), side = i % 2 ? 1 : -1, h = hash2(g.seed, i);
  const back = row * 3.1 + 0.8 * Math.sin(t * 0.31 + h * 9), out = side * row * 2.7 + 0.5 * Math.sin(t * 0.23 + h * 17), fx = Math.sin(g.yaw), fz = Math.cos(g.yaw);
  SOAR.x = g.x + fx * (d - back) + fz * out;
  SOAR.z = g.z + fz * (d - back) - fx * out;
  SOAR.y = g.y + 0.9 * Math.sin(t * 0.5 - row * 0.5) + (h - 0.5) * 1.2;
  SOAR.yaw = g.yaw;
  SOAR.roll = 0.05 * Math.sin(t * 0.4 + h * 7);
  const c = (t + h * 2 + row * 0.35) / 9, k = c - Math.floor(c);
  SOAR.power = 1 - 0.85 * smoothstep(0.7, 0.75, k) * (1 - smoothstep(0.93, 1, k));
  SOAR.phase = t * 1.7 - row * 0.21 + h * 0.15;
}

/** Butterfly i of a patch at time t, into LIVE: from flower to flower, resting with slowly opening wings. */
export const LIVE = { x: 0, y: 0, z: 0, yaw: 0, pitch: 0, roll: 0, flap: 0, size: 1 };
export function flutter(g, i, t) {
  const n = g.stops.length / 3, own = hash2(g.seed, i), period = 4.6 + own * 3.4, c = t / period + own * 7, k = Math.floor(c), u = c - k;
  const a = Math.floor(hash2(g.seed + i * 131, k) * n) * 3, b = Math.floor(hash2(g.seed + i * 131, k + 1) * n) * 3, S = g.stops;
  const f = smoothstep(0, 0.68, u), air = Math.sin(Math.PI * Math.min(1, u / 0.68));
  const ax = S[a], ay = S[a + 1], az = S[a + 2], dx = S[b] - ax, dz = S[b + 2] - az, w = t * 2.3 + own * 20;
  LIVE.x = ax + dx * f + air * (0.75 * Math.sin(w) + 0.3 * Math.sin(w * 2.7));
  LIVE.z = az + dz * f + air * (0.75 * Math.cos(w * 0.83 + own * 5) + 0.3 * Math.cos(w * 2.3));
  LIVE.y = lerp(ay, S[b + 1], f) + 0.03 + air * (0.65 + own * 0.7 + 0.16 * Math.sin(t * 9 + own * 8));
  const vx = dx * 0.4 + 1.4 * Math.cos(w), vz = dz * 0.4 - 1.2 * Math.sin(w * 0.83 + own * 5);
  LIVE.yaw = air > 0 ? Math.atan2(vx, vz) : own * 9 + k;
  LIVE.pitch = 0.35 * air;
  LIVE.roll = 0.35 * air * Math.sin(w * 1.7);
  LIVE.flap = air > 0.02 ? 0.45 + 0.95 * Math.sin(t * 34 + own * 50) : 0.75 + 0.6 * Math.sin(t * 1.7 + own * 30);
  LIVE.size = 1;
}

/** Dragonfly i over water at time t, into LIVE: hovers, then darts to the next point. */
export function dart(g, i, t) {
  const own = hash2(g.seed, i + 40), period = 1.7 + own * 1.4, c = t / period + own * 11, k = Math.floor(c), u = c - k, s = g.seed + i * 977;
  const px = (q) => (hash2(s, q) - 0.5) * 5, pz = (q) => (hash2(s + 3, q) - 0.5) * 5, py = (q) => 0.45 + hash2(s + 7, q) * 0.9;
  const f = smoothstep(0.62, 0.92, u), dx = px(k + 1) - px(k), dz = pz(k + 1) - pz(k);
  LIVE.x = g.x + px(k) + dx * f + 0.05 * Math.sin(t * 2.9 + own * 9);
  LIVE.z = g.z + pz(k) + dz * f + 0.05 * Math.cos(t * 3.3 + own * 5);
  LIVE.y = g.y + lerp(py(k), py(k + 1), f) + 0.04 * Math.sin(t * 4 + own * 30);
  LIVE.yaw = u > 0.4 ? Math.atan2(dx, dz) : Math.atan2(px(k) - px(k - 1), pz(k) - pz(k - 1));
  LIVE.pitch = -0.3 * Math.sin(Math.PI * clamp((u - 0.62) / 0.3));
  LIVE.roll = 0;
  LIVE.flap = 0.1 + 0.42 * Math.sin(t * 71 + own * 60);
  LIVE.size = 1;
}

/** Fish i of a school at time t, into LIVE (y = the surface): circling under it. LIVE.flap = tail beat phase. */
export function swim(g, i, t) {
  const own = hash2(g.seed, i + 90), dir = g.seed % 2 ? 1 : -1, r = 1.6 + 3 * own, w = (dir * (0.55 + 0.25 * own)) / r, a = own * TAU * 3 + w * t + 0.4 * Math.sin(t * 0.21 + own * 9);
  LIVE.x = g.x + Math.cos(a) * r + Math.sin(t * 0.09 + g.seed) * 1.6;
  LIVE.z = g.z + Math.sin(a) * r * 0.8 + Math.cos(t * 0.07 + g.seed) * 1.6;
  LIVE.y = g.y;
  LIVE.yaw = Math.atan2(-Math.sin(a) * dir, Math.cos(a) * 0.8 * dir);
  LIVE.pitch = 0; LIVE.roll = 0;
  LIVE.flap = t * 1.1 + own * 6;
  LIVE.size = 1;
}

/**
 * Jump of a school at time t, into JUMP: every 7 to 12 s one fish leaves the water. `air` 0..1 through the arc (or
 * -1), ring0 / ring1 = age in seconds of the rings where it left and came back (or -1).
 */
export const JUMP = { air: -1, x: 0, y: 0, z: 0, yaw: 0, pitch: 0, x0: 0, z0: 0, x1: 0, z1: 0, ring0: -1, ring1: -1, y0: 0 };
export const RING_TIME = 2.6, AIR_TIME = 0.95;
export function jump(g, t) {
  const period = 7 + 5 * hash2(g.seed, 77), c = t / period + hash2(g.seed, 78), k = Math.floor(c), s = (c - k) * period, a = hash2(g.seed + 5, k) * TAU;
  const x = g.x + (hash2(g.seed + 6, k) - 0.5) * 3, z = g.z + (hash2(g.seed + 7, k) - 0.5) * 3, len = 1.5, dx = Math.sin(a) * len, dz = Math.cos(a) * len, f = s / AIR_TIME;
  JUMP.x0 = x; JUMP.z0 = z; JUMP.x1 = x + dx; JUMP.z1 = z + dz; JUMP.yaw = a; JUMP.y0 = g.y;
  JUMP.air = f < 1 ? f : -1;
  JUMP.ring0 = s < RING_TIME ? s : -1;
  JUMP.ring1 = s > AIR_TIME && s < AIR_TIME + RING_TIME ? s - AIR_TIME : -1;
  if (f < 1) {
    JUMP.x = x + dx * f; JUMP.z = z + dz * f;
    JUMP.y = g.y - 0.12 + 1.15 * 4 * f * (1 - f);
    JUMP.pitch = Math.atan2(1.15 * 4 * (1 - 2 * f), len);
  }
}
