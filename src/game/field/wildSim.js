// Life of the wild yaoguai: who lives where, what they do all day, how they take the hero. Pure and seeded - no
// three.js, no DOM, no sound. wild.js draws what happens here; tests/game-field.test.js plays it through.
//
// Every habitat (REGIONS) has posts, each the home of one yaoguai. Those around the player are awake (up to `max`), the
// others are only a place on paper. One who was caught leaves its post; somebody of the same kind moves in elsewhere later.
//
// The hero: { x, y, z, vx, vz, speed, run, ride: comes on wheels, level, active: may be met, battle: a fight goes on
// around him }.
import { rng } from '../../modeler/math.js';
import { MARKERS, PAVILIONS, PEOPLE, REGIONS, ROAD, SPOTS, STEPS, TEA_ROAD, TRAILS, inTown, lineDistance, regionAt } from '../data/places.js';
import { YAO } from '../data/yao.js';
import { bodyState, clamp, damp, moveBody, turnTo, wrap } from './steer.js';

/** The chase, corrected numbers of docs/daoshi/research/mechanics.md 6.10: walking gets you caught, running never does. */
export const CHASE = Object.freeze({
  sight: 9, cone: (55 * Math.PI) / 180, hear: 3.5, hearRun: 6, // m, half angle
  warn: 0.7, // s of pawing before it goes
  sprint: 8, sprintTime: 2, speed: 6.5, // m/s, s
  time: 7, leash: 32, // gives up after this long, or this far from home
  forgive: 10, gap: 3, // s it ignores the hero afterwards; s until another one may start
  weaker: 5, // levels below the hero's: bounces off, never chases
});
/** What they are like: shy, curious or fierce. */
const TEMPER = (id) => YAO[id]?.temper ?? 'curious';
/** Deepest water a kind walks through (m); the others keep dry. */
const WET = { jieke: 0.4, dengdengta: 0.45 };
const GAIT = { shy: 1.1, curious: 1.3, fierce: 1.2 }; // m/s of a stroll
const REACH = 0.35 + 0.12; // body of the hero and a little

const HOME = 7; // m around its home where a yaoguai spends the day
const FAR = 35; // closer than this nobody appears before the player's eyes
const TRACKS = [STEPS, TEA_ROAD, ...Object.values(TRAILS)];
const AWAY = [...Object.values(PEOPLE), ...PAVILIONS, SPOTS.start, SPOTS.firstFight, SPOTS.firstPact, SPOTS.repeller];

const dist = (ax, az, bx, bz) => Math.sqrt((ax - bx) * (ax - bx) + (az - bz) * (az - bz));
const nothing = () => {};

/** Shares -> whole numbers that add up to n, at least one of each kind. */
export function quota(kinds, n) {
  const sum = kinds.reduce((s, k) => s + k[1], 0), exact = kinds.map((k) => (k[1] / sum) * n), out = exact.map((v) => Math.max(1, Math.floor(v)));
  let left = n - out.reduce((s, v) => s + v, 0);
  for (const [i] of exact.map((v, i) => [i, v - Math.floor(v)]).sort((a, b) => b[1] - a[1])) if (left-- > 0) out[i]++;
  return out;
}

export class WildSim {
  /**
   * ground: ground.js; max: how many are awake; radius: how far around the player (m); density: posts per `count` of
   * REGIONS; temper(id), bodyRadius(id): what is known about a kind; seen(x, z): is this place in the picture?
   */
  constructor({ ground, seed = 'wild', regions = REGIONS, max = 14, radius = 76, density = 1.7, temper = TEMPER, bodyRadius = () => 0.35, seen = () => false }) {
    Object.assign(this, { ground, regions, max, radius, density, temper, bodyRadius, seen });
    this.r = rng(seed);
    this.list = []; // awake
    this.posts = [];
    this.serial = 0;
    this.enabled = true;
    this.hour = 12;
    this.calmed = new Set();
    this.chaser = null;
    this.gap = 0; // s until the next chase
    this.quiet = 0; // s in which nobody is met: after a talk or a battle
    this.tick = 0;
    this.fresh = true; // first look at a place: fill it at once
    // What wild.js wants to know
    this.onContact = this.onBump = this.onWarn = this.onPaw = this.onCharge = this.onGiveUp = this.onGone = nothing;
    for (const region of regions) this.settle(region, rng(`${seed}:${region.id}`));
  }

  // ------------------------------------------------------------------ who lives where

  /** Homes for a habitat: `count` or more, spread out, more of them where people pass. */
  settle(region, r) {
    const n = Math.max(region.count, Math.round(region.count * this.density)), numbers = quota(region.kinds, n);
    region.kinds.forEach(([species, , lo, hi], k) => {
      let left = numbers[k];
      while (left > 0) {
        const post = { region, species, lo, hi, x: 0, z: 0, level: r.int(lo, hi), herd: null, w: null, cool: 0 };
        if (!this.seat(post, r)) { left--; continue; }
        this.posts.push(post);
        left--;
        if (this.temper(species) === 'fierce' || !r.chance(0.4)) continue;
        post.herd = post; // a few of a kind live together
        for (let more = Math.min(left, r.int(1, 2)); more > 0; more--) {
          const mate = { ...post, level: r.int(lo, hi) };
          for (let t = 0; t < 12; t++) {
            mate.x = post.x + r.range(-3.5, 3.5); mate.z = post.z + r.range(-3.5, 3.5);
            if (dist(mate.x, mate.z, post.x, post.z) > 1.4 && this.fits(region, species, mate.x, mate.z)) { this.posts.push(mate); left--; break; }
          }
        }
      }
    });
  }

  fits(region, species, x, z) { return regionAt(x, z) === region && this.ground.isOpen(x, z, WET[species] ?? 0.05); }

  /** Finds a home: the best of some open places, away from others of its habitat. */
  seat(post, r = this.r) {
    const { region, species } = post, wet = species in WET, fierce = this.temper(species) === 'fierce', total = region.at.reduce((s, c) => s + c[2] * c[2], 0);
    let best = -Infinity;
    for (let t = 0, found = 0; t < 150 && found < 10; t++) {
      let pick = r() * total, core = region.at[0];
      for (const c of region.at) if ((pick -= c[2] * c[2]) <= 0) { core = c; break; }
      const a = r.range(0, Math.PI * 2), d = Math.sqrt(r()) * (core[2] + (r.chance(0.2) ? region.reach * 0.5 : 0));
      const x = core[0] + Math.sin(a) * d, z = core[1] + Math.cos(a) * d;
      if (!this.fits(region, species, x, z)) continue;
      let near = Infinity, track = Infinity;
      for (const p of this.posts) if (p !== post && p.region === region) near = Math.min(near, dist(p.x, p.z, x, z));
      if (AWAY.some((p) => dist(p.x, p.z, x, z) < (fierce ? 22 : 9))) continue;
      for (const line of TRACKS) track = Math.min(track, lineDistance(line, x, z));
      if (fierce && (track < 5 || lineDistance(ROAD, x, z) < 14)) continue;
      found++;
      const score = Math.min(near, 26) + (track > 4 && track < 18 ? 9 : 0) + (wet && this.shore(x, z) ? 14 : 0) + r() * 5;
      if (score > best) { best = score; post.x = x; post.z = z; }
    }
    return best > -Infinity;
  }

  shore(x, z) {
    for (let i = 0; i < 8; i++) if (this.ground.waterAt(x + Math.sin(i * 0.785) * 5, z + Math.cos(i * 0.785) * 5) > -Infinity) return true;
    return false;
  }

  /** Keeps those around the player awake. */
  populate(p) {
    const { posts, list, max, radius } = this;
    let near = null, least = Infinity, awake = 0, far = null, most = 0;
    const ax = p.x + (p.ride ? p.vx * 1.6 : 0), az = p.z + (p.ride ? p.vz * 1.6 : 0); // on wheels: around where he will be
    for (const w of list) {
      if (!w.post || w.leaving) continue;
      awake++;
      const d = dist(w.x, w.z, ax, az);
      if (d > radius + 14 && w.state !== 'fight') { this.drop(w); awake--; } else if (d > most && w.state !== 'fight' && w !== this.chaser) { most = d; far = w; }
    }
    if (!this.enabled) return false;
    for (const post of posts) {
      if (post.w || post.cool > 0) continue;
      const d = dist(post.x, post.z, ax, az), from = p.ride ? dist(post.x, post.z, p.x, p.z) : d;
      if (d < radius && d < least && (this.fresh ? from > 7 : from > FAR || (from > 14 && !this.seen(post.x, post.z)))) { least = d; near = post; }
    }
    if (!near) return false;
    if (awake >= max) {
      if (this.fresh || !far || most < least + 12 || this.seen(far.x, far.z)) return false;
      this.drop(far);
    }
    this.wake(near);
    return true;
  }

  wake(post) {
    const w = this.make(post.species, post.level, post.x, post.z, post.region);
    w.post = post;
    w.herd = post.herd;
    post.w = w;
    w.fade = this.fresh ? 1 : 0;
    return w;
  }

  make(species, level, x, z, region) {
    const { r } = this;
    const w = {
      ...bodyState(x, z, r.range(-Math.PI, Math.PI)), id: ++this.serial, species, level, region, actor: null,
      temper: this.temper(species) ?? 'curious', radius: this.bodyRadius(species), home: { x, z }, y: this.ground.heightAt(x, z),
      state: 'idle', t: 0, left: r.range(0.5, 4), anim: 'idle', mood: 'calm', icon: null, watch: false,
      gx: x, gz: z, want: 0, forgive: 0, bored: 0, nerve: 0, check: r.range(0, 0.15), behind: false, still: false,
      fade: 0, fadeTo: 1, fadeRate: 1.2, leaving: false, post: null, herd: null, shut: false,
      walk: { turn: 5, accel: 9, depth: WET[species] ?? 0.05, slope: 0.85, arrive: 0.8, allowed: nothing },
    };
    w.walk.allowed = (ax, az) => !inTown(ax, az) || inTown(w.x, w.z);
    this.list.push(w);
    return w;
  }

  /** Asleep again, far away: only the post stays. */
  drop(w) {
    if (w.post) { w.post.w = null; w.post = null; }
    this.forget(w);
  }

  forget(w) {
    const i = this.list.indexOf(w);
    if (i >= 0) this.list.splice(i, 1);
    if (this.chaser === w) this.chaser = null;
    this.onGone(w);
  }

  // ------------------------------------------------------------------ for the story and the battle stage

  spawn({ species, level = 3, x, z, still = false, yaw }) {
    const w = this.make(species, level, x, z, regionAt(x, z));
    if (yaw !== undefined) w.yaw = yaw;
    w.still = still;
    w.fadeRate = 3;
    if (still) this.enter(w, 'still');
    return w;
  }

  /** It leaves for good; its post is taken by another one of the kind, elsewhere, after a while. */
  remove(w, { seconds = 0.5 } = {}) {
    if (w.leaving) return;
    if (this.chaser === w) this.chaser = null;
    w.leaving = true;
    w.fadeTo = 0;
    w.fadeRate = 1 / Math.max(seconds, 0.02);
    const { post } = w;
    if (post) {
      w.post = null;
      post.w = null;
      post.herd = null;
      post.cool = this.r.range(70, 120);
      post.level = this.r.int(post.lo, post.hi);
      this.seat(post);
    }
  }

  /** After a battle: it goes home and wants no more of it for a while. */
  release(w) {
    if (w.leaving) return;
    w.forgive = Math.max(w.forgive, CHASE.forgive);
    this.enter(w, 'home');
  }

  /** The kinds of this habitat keep the peace from now on. */
  calm(id) {
    this.calmed.add(id);
    for (const w of this.list) if (w.region?.id === id && (w.state === 'charge' || w.state === 'warn')) this.giveUp(w);
  }

  /** The hero was put somewhere else: the next look finds everybody in place. */
  moved() { this.fresh = true; this.tick = 0; }

  isFierce(w, p) { return w.temper === 'fierce' && !this.calmed.has(w.region?.id) && !w.still && p.level - w.level < CHASE.weaker; }

  // ------------------------------------------------------------------ time goes by

  update(dt, p) {
    for (let left = Math.min(dt, 0.25); left > 1e-6; left -= 0.05) this.step(Math.min(left, 0.05), p);
  }

  step(dt, p) {
    this.quiet = p.active ? Math.max(0, this.quiet - dt) : this.quiet;
    if (!this.chaser) this.gap = Math.max(0, this.gap - dt);
    for (const post of this.posts) if (post.cool > 0) post.cool -= dt;
    if ((this.tick -= dt) <= 0) {
      this.tick = p.ride ? 0.2 : 0.4;
      let n = this.fresh ? this.max : 1;
      while (n-- > 0 && this.populate(p));
      if (this.enabled) this.fresh = false;
    }
    const { list } = this;
    for (let i = list.length - 1; i >= 0; i--) {
      const w = list[i];
      w.fade += clamp(w.fadeTo - w.fade, -w.fadeRate * dt, w.fadeRate * dt);
      if (w.leaving && w.fade <= 0) { this.forget(w); continue; }
      if (w.state === 'fight') continue; // the stage has it
      w.t += dt;
      w.forgive = Math.max(0, w.forgive - dt);
      w.bored = Math.max(0, w.bored - dt);
      w.nerve = Math.max(0, w.nerve - dt * 0.12);
      if (w.leap > 0) w.leap = Math.max(0, w.leap - dt / 0.42);
      if (!w.leaving) this.think(w, dt, p);
      this.move(w, dt, p);
    }
    this.part();
    if (p.active && this.enabled && this.quiet <= 0) for (const w of list) if (this.touch(w, p)) break;
  }

  enter(w, state, seconds = Infinity) {
    w.state = state;
    w.t = 0;
    w.left = seconds;
    w.icon = null;
    w.mood = 'calm';
    w.want = 0;
    w.watch = false;
    w.anim = 'idle';
    w.stuck = 0;
    switch (state) {
      case 'eat': w.anim = 'eat'; break;
      case 'sleep': w.anim = 'sleep'; w.mood = 'closed'; w.icon = 'zzz'; break;
      case 'play': w.anim = 'happy'; w.mood = 'happy'; w.icon = this.r.chance(0.5) ? '♪' : null; break;
      case 'hide': w.anim = 'shy'; w.watch = true; break;
      case 'look': case 'follow': w.watch = true; w.icon = w.temper === 'curious' ? '?' : null; break;
      case 'warn': w.anim = 'paw'; w.mood = 'angry'; w.watch = true; w.icon = '!'; break;
      case 'charge': w.mood = 'angry'; w.watch = true; w.icon = '!'; break;
      case 'huff': w.anim = 'alert'; w.mood = 'angry'; w.watch = true; w.icon = '…'; break;
      case 'still': w.watch = true; break;
      default:
    }
  }

  /** A place within `reach` of (x, z) it could go to, into w.gx, w.gz. */
  goal(w, x, z, reach) {
    const { r } = this;
    for (let t = 0; t < 6; t++) {
      const a = r.range(-Math.PI, Math.PI), d = reach * (0.35 + 0.65 * r()), gx = x + Math.sin(a) * d, gz = z + Math.cos(a) * d;
      if (!inTown(gx, gz) && this.ground.isOpen(gx, gz, w.walk.depth)) { w.gx = gx; w.gz = gz; return true; }
    }
    return false;
  }

  /** What a yaoguai does when nobody is about. */
  day(w) {
    const { r } = this, night = this.hour > 20.5 || this.hour < 5.5, x = r();
    const mates = w.herd && this.list.some((o) => o !== w && o.herd === w.herd && dist(o.x, o.z, w.x, w.z) < 7);
    if (x < (night ? 0.4 : 0.06)) return this.enter(w, 'sleep', r.range(12, 26));
    if (x < 0.4) return this.enter(w, 'eat', r.range(3, 7));
    if (x < (mates ? 0.62 : 0.48)) {
      this.enter(w, 'play', r.range(1.6, 3));
      if (mates && this.goal(w, w.x, w.z, 3)) w.want = 2.2;
      return undefined;
    }
    if (x < 0.62) return this.enter(w, 'idle', r.range(1.5, 4));
    if (!this.goal(w, w.home.x, w.home.z, HOME)) return this.enter(w, 'idle', 2);
    this.enter(w, 'wander', 12);
    w.want = GAIT[w.temper] * r.range(0.8, 1.2);
    return undefined;
  }

  think(w, dt, p) {
    if (w.still) { w.watch = true; return; }
    const d = dist(w.x, w.z, p.x, p.z), dh = Math.abs(p.y - w.y);
    if (p.battle) { // makes room and looks on
      if (w.state === 'warn' || w.state === 'charge') this.giveUp(w);
      if (d < 12 && w.state !== 'room') { this.enter(w, 'room'); this.awayFrom(w, p.x, p.z, 14); w.want = 4; } else if (w.state === 'room' && (d > 13 || w.stuck > 0.6 || w.t > 4)) this.enter(w, 'look', 5);
      if (d < 22) { if (w.state !== 'room') w.watch = true; return; }
    }
    switch (w.state) {
      case 'warn': return this.warn(w, d, p);
      case 'charge': return this.charge(w, dt, d, p);
      case 'huff': if (w.t > w.left) this.enter(w, 'home'); return undefined;
      case 'home':
        w.gx = w.home.x; w.gz = w.home.z; w.want = w.temper === 'fierce' ? 3 : 2.2;
        if (dist(w.x, w.z, w.gx, w.gz) < 2.5 || w.stuck > 1.5 || w.t > 40) this.day(w); else w.forgive = Math.max(w.forgive, 1);
        return undefined;
      case 'bounce': if (w.t > w.left || w.stuck > 0.6) this.enter(w, 'home'); return undefined;
      default:
    }
    if (p.active && this.enabled && w.forgive <= 0 && d < (p.ride ? 20 : 14) && dh < 6) {
      if (this.isFierce(w, p)) { if (this.notice(w, dt, d, p)) return undefined; } else if (this.react(w, d, p)) return undefined;
    }
    if (w.state === 'follow') this.enter(w, 'idle', 1.5);
    if (w.t > w.left || ((w.state === 'wander' || w.state === 'aside') && (w.stuck > 0.7 || dist(w.x, w.z, w.gx, w.gz) < 0.4))) {
      if (w.state === 'aside') this.enter(w, 'look', this.r.range(1.5, 3)); else this.day(w);
    }
    return undefined;
  }

  /** Points w at a place `d` m away from (x, z), on open ground. */
  awayFrom(w, x, z, d) {
    const a = Math.atan2(w.x - x, w.z - z);
    for (const off of [0, 0.6, -0.6, 1.2, -1.2, 1.8, -1.8]) {
      w.gx = x + Math.sin(a + off) * d; w.gz = z + Math.cos(a + off) * d;
      if (!inTown(w.gx, w.gz) && this.ground.isOpen(w.gx, w.gz, w.walk.depth)) return true;
    }
    return false;
  }

  /** Out of the way of somebody on wheels: a jump to the side, in good time. */
  jumpAside(w, d, p) {
    const v = Math.max(p.speed, 0.1), ux = p.vx / v, uz = p.vz / v, dx = w.x - p.x, dz = w.z - p.z, ahead = dx * ux + dz * uz, across = dx * uz - dz * ux;
    if (ahead < -0.5 || ahead > 2.5 + p.speed * 0.8 || Math.abs(across) > 2.2) return false;
    const side = across >= 0 ? 1 : -1;
    for (const k of [side, -side]) {
      w.gx = w.x + uz * k * 3.2; w.gz = w.z - ux * k * 3.2;
      if (!inTown(w.gx, w.gz) && this.ground.isOpen(w.gx, w.gz, w.walk.depth)) break;
    }
    this.enter(w, 'aside', 0.9);
    w.want = 6.5;
    w.leap = 1;
    w.bored = 2.5;
    return true;
  }
  /** A bell or a horn: sleepers wake, everybody who is not cross looks up. */
  heard(x, z) { for (const w of this.list) if (dist(w.x, w.z, x, z) < 16 && ['sleep', 'idle', 'eat'].includes(w.state)) this.enter(w, 'look', 2.5); }

  /** Shy and curious ones (and fierce ones that know better) take note of the hero. */
  react(w, d, p) {
    const shy = w.temper !== 'curious';
    if (p.ride && w.state !== 'aside' && this.jumpAside(w, d, p)) return true;
    if (p.ride && w.state !== 'aside') return false; // too quick to be shy of, or to follow
    if (w.state === 'sleep') { // running wakes it
      if (!(p.run && d < 5)) return false;
      this.enter(w, 'look', 1.5);
      w.bored = 1;
      return true;
    }
    if (w.state === 'aside' || w.state === 'hide') return w.t < w.left;
    // Behind its back only steps are heard: one can sneak up.
    const seen = Math.abs(wrap(Math.atan2(p.x - w.x, p.z - w.z) - w.yaw)) < 1.9;
    if (!seen && w.state !== 'follow' && d > (p.run ? 7.5 : p.speed > 0.5 ? 1.5 : 0)) return false;
    const scared = d < (p.run ? 7.5 : 4.6) && p.speed > 0.5 && w.bored <= 0;
    if (shy ? scared : p.run && d < 4 && w.bored <= 0) {
      // Out of the way to the side he does not walk to; after that, or when it is that kind, it stays and covers its face.
      w.nerve += 1;
      if (w.nerve > 1.6 || (w.species === 'wulian' && this.r.chance(0.6))) { this.enter(w, 'hide', 3.4); w.nerve = 0; w.bored = 7; return true; }
      const v = Math.max(p.speed, 0.1), ux = p.vx / v, uz = p.vz / v, side = (w.x - p.x) * uz - (w.z - p.z) * ux >= 0 ? 1 : -1;
      const k = 3.4, away = Math.max(d, 0.5);
      w.gx = w.x + uz * side * k + ((w.x - p.x) / away) * 1.2; w.gz = w.z - ux * side * k + ((w.z - p.z) / away) * 1.2;
      if (inTown(w.gx, w.gz) || !this.ground.isOpen(w.gx, w.gz, w.walk.depth)) this.awayFrom(w, p.x, p.z, d + 3);
      this.enter(w, 'aside', 1.6);
      w.want = 3.3;
      w.bored = 2.6;
      return true;
    }
    if (shy) {
      if (d < 7 && (w.state === 'idle' || w.state === 'eat')) { this.enter(w, 'look', this.r.range(1.5, 3)); return true; }
      return false;
    }
    // Curious: comes, looks, tags along for a while.
    if (w.state === 'follow') {
      if (w.t > 9 || d > 13 || w.stuck > 1 || dist(w.x, w.z, w.home.x, w.home.z) > 24) { w.bored = 14; this.enter(w, 'home'); w.forgive = 0; return true; }
      const a = Math.atan2(w.x - p.x, w.z - p.z);
      w.gx = p.x + Math.sin(a) * 2.3; w.gz = p.z + Math.cos(a) * 2.3;
      w.want = d > 2.7 ? clamp(d * 0.55, 1.4, 3.6) : 0;
      w.icon = w.t < 2.5 ? '?' : null;
      return true;
    }
    if (d < 11 && w.bored <= 0 && !p.run) { this.enter(w, 'follow'); return true; }
    return false;
  }

  /** Fierce ones: seen in front, heard behind. */
  notice(w, dt, d, p) {
    if (this.chaser || this.gap > 0 || this.quiet > 0 || (w.check -= dt) > 0) return false;
    w.check = 0.12;
    if (d > CHASE.sight || inTown(p.x, p.z) || dist(p.x, p.z, w.home.x, w.home.z) > CHASE.leash - 4 || this.border(p.x, p.z)) return false;
    const off = Math.abs(wrap(Math.atan2(p.x - w.x, p.z - w.z) - w.yaw)), awake = w.state !== 'sleep';
    const heard = d < (p.run ? CHASE.hearRun : p.speed > 0.4 ? CHASE.hear : 1.6) * (awake ? 1 : 0.6);
    if (!heard && !(awake && off < CHASE.cone)) return false;
    if (this.ground.sight(w.x, w.y + 0.7, w.z, p.x, p.y + 1, p.z, false) < 1) return false;
    this.enter(w, 'warn');
    w.behind = off > 1.9; // it has not turned round yet: whoever touches it now surprises it
    this.chaser = w;
    this.onWarn(w);
    return true;
  }

  warn(w, d, p) {
    w.gx = p.x; w.gz = p.z;
    if (!p.active) return this.giveUp(w);
    if (w.t < CHASE.warn) return undefined;
    const { behind } = w;
    this.enter(w, 'charge');
    w.behind = behind;
    this.onCharge(w);
    return undefined;
  }

  charge(w, dt, d, p) {
    w.gx = p.x; w.gz = p.z;
    w.want = w.t < CHASE.sprintTime ? CHASE.sprint : CHASE.speed;
    if (!p.active || w.t > CHASE.time || w.stuck > 0.45 || dist(w.x, w.z, w.home.x, w.home.z) > CHASE.leash || this.border(w.x + Math.sin(w.yaw), w.z + Math.cos(w.yaw)) || inTown(p.x, p.z) && dist(w.x, w.z, p.x, p.z) < 3) this.giveUp(w);
  }

  /** At the stone markers and the edge of town. */
  border(x, z) {
    if (inTown(x, z)) return true;
    for (const [mx, mz] of MARKERS) if (dist(mx, mz, x, z) < 4.5) return true;
    return false;
  }

  giveUp(w) {
    if (this.chaser === w) { this.chaser = null; this.gap = CHASE.gap; }
    w.forgive = CHASE.forgive;
    this.enter(w, 'huff', 1.1);
    this.onGiveUp(w);
  }

  move(w, dt, p) {
    const { ground } = this, P = w.walk, fast = w.state === 'charge';
    if (w.want > 0) {
      let v = w.want;
      const h = ground.heightAt(w.x, w.z), up = (ground.heightAt(w.x + Math.sin(w.yaw), w.z + Math.cos(w.yaw)) - h);
      if (up > 0.35) v *= clamp(1.25 - up * 0.7, 0.35, 1); // uphill costs it more than it costs the hero
      if (P.depth > 0.1) v *= 1 - 0.45 * clamp((ground.depthAt(w.x, w.z) - 0.08) / 0.45, 0, 1);
      P.turn = fast ? (w.t < CHASE.sprintTime ? 4 : 5.5) : 5;
      P.accel = fast || w.leap > 0 ? 60 : 9;
      P.arrive = fast ? 0 : 0.8;
      moveBody(w, ground, w.gx, w.gz, v, dt, P);
    } else {
      moveBody(w, ground, w.x, w.z, 0, dt, P);
      if (w.watch) { // turns round to the hero when he is far off its nose
        const to = Math.atan2(p.x - w.x, p.z - w.z), off = Math.abs(wrap(to - w.yaw)), d = dist(w.x, w.z, p.x, p.z);
        if (d < 24 && (off > 0.7 || w.state === 'warn' || w.state === 'huff' || w.turning)) { w.yaw = turnTo(w.yaw, to, (w.state === 'warn' ? 5.5 : 3.2) * dt); w.turning = off > 0.15; }
      }
    }
    w.y += (ground.heightAt(w.x, w.z) - w.y) * damp(dt, 0.04);
  }

  /** They keep out of each other. */
  part() {
    const { list } = this;
    for (let i = 0; i < list.length; i++) for (let k = i + 1; k < list.length; k++) {
      const a = list[i], b = list[k], r = (a.radius + b.radius) * 1.15, dx = b.x - a.x, dz = b.z - a.z, d2 = dx * dx + dz * dz;
      if (d2 >= r * r || d2 < 1e-8 || a.state === 'fight' || b.state === 'fight') continue;
      const d = Math.sqrt(d2), push = ((r - d) / d) * 0.2, fa = a.still || a.state === 'sleep' ? 0 : 1, fb = b.still || b.state === 'sleep' ? 0 : 1;
      a.x -= dx * push * fa; a.z -= dz * push * fa; b.x += dx * push * fb; b.z += dz * push * fb;
    }
  }

  /** The hero reaches a yaoguai, or the other way round. */
  touch(w, p) {
    if (w.leaving || w.fade < 0.8 || w.state === 'fight' || w.state === 'bounce') return false;
    const reach = w.radius + REACH, dx = w.x - p.x, dz = w.z - p.z, d = Math.sqrt(dx * dx + dz * dz);
    if (d > reach || p.y - w.y > 0.75 || w.y - p.y > 1.6) return false; // one can jump over it
    if (w.forgive > 0) { // steps aside for him instead
      if (d > 1e-4 && !w.still) { w.x += (dx / d) * (reach - d) * 0.3; w.z += (dz / d) * (reach - d) * 0.3; }
      return false;
    }
    if (p.level - w.level >= CHASE.weaker && !w.still) {
      this.enter(w, 'bounce', 1.8);
      this.awayFrom(w, p.x, p.z, 7);
      w.want = 4.4;
      w.forgive = 6;
      this.onBump(w);
      return false;
    }
    const opening = this.opening(w, p);
    if (this.chaser === w) { this.chaser = null; this.gap = CHASE.gap; }
    this.enter(w, 'fight');
    w.speed = 0;
    this.onContact(w, opening);
    return true;
  }

  opening(w, p) {
    if (w.still) return 'normal';
    if (w.state === 'charge') return 'chased';
    if (w.state === 'sleep' || (w.state === 'warn' && w.behind)) return 'ambush';
    const off = Math.abs(wrap(Math.atan2(p.x - w.x, p.z - w.z) - w.yaw));
    return off > 1.9 && w.state !== 'warn' ? 'ambush' : 'normal';
  }
}
