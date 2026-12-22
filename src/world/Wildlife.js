// Animals on a finished map: map.wildlife(options) (docs/wildlife.md).
//
//   wildlifePlan.js    where every group lives, read from terrain, water, plants and trees
//   wildlifeSim.js     what the animals do, in fixed seeded steps
//   wildlifePoses.js   gaits and wing beats -> rig channels
//   wildlifeRender.js  instanced drawing with the rig in the vertex shader
//
// This file is the layer (WorldMap.layer) that ties them together: it wakes the groups near the camera, steps
// them, writes what is near enough into the species' records and fills the shadow casters. Time is the shared
// clock (sceneUniforms.uTime), so a frozen clock is a frozen picture.
import { Frustum, Group, Matrix4, Vector3 } from 'three';
import { clamp, lerp, smoothstep } from '../modeler/math.js';
import { sceneUniforms } from '../render/scene.js';
import { SHADOW_LAYERS } from '../render/order.js';
import { Ground, planWildlife } from './wildlifePlan.js';
import {
  Flock, GroundBirds, Herd, JUMP, LIVE, PATH, RING_TIME, Roamers, SOAR, STEP, dart, flutter, jump, migrate, soar, swim,
} from './wildlifeSim.js';
import { BIRDS, BODY, QUADS, birdFlyPose, birdStandPose, quadPose, writeTransform } from './wildlifePoses.js';
import { CreatureSpecies, outside } from './wildlifeRender.js';

/** Per species: size (m, for the level distances), draw distance, instances on desktop / phone, shadow cascades. */
export const SPECIES = {
  grazer: { size: 2.4, far: 320, capacity: [44, 22], casts: 2 },
  hopper: { size: 0.9, far: 120, capacity: [24, 12], casts: 1 },
  prowler: { size: 1.4, far: 170, capacity: [6, 4], casts: 2 },
  wader: { size: 1.5, far: 430, capacity: [40, 24], casts: 2 },
  groundbird: { size: 0.45, far: 90, capacity: [40, 18], casts: 1 },
  soarer: { size: 4.2, far: 560, capacity: [14, 8], casts: 2 },
  songbird: { size: 0.6, far: 170, capacity: [64, 26], casts: 1 },
  small: { size: 0.24, far: 52, capacity: [110, 44], casts: 0 },
};

/** Phones: draws of the whole layer (view + shadow) and how many of them go to shadows. */
export const PHONE_DRAWS = 8, PHONE_SHADOWS = 2;
/** Phones: triangles in the view; what is large on screen may take most of them. */
const PHONE_TRIANGLES = 28000;
const PHONE_FAR = 0.62, PHONE_SHADOW_RANGE = 30;
/** Above this height over the ground (m) the camera is no player: nobody runs from it. */
const THREAT_HEIGHT = 14;
const START_CLOCK = 40, WARM_UP = 3; // s

const WING_COLORS = [[1.35, 0.78, 0.14], [1.3, 1.26, 1.15], [0.46, 0.8, 1.4], [1.35, 1.15, 0.28], [1.3, 0.5, 0.36], [0.95, 0.66, 1.3]];
const FISH_SHADE = [0.07, 0.3, 0.42];

const _frustum = new Frustum(), _m = new Matrix4(), _n = new Vector3(), _p = new Vector3();

/** The animals without any drawing: groups, clock and threat. advance(seconds) moves them in whole steps. */
export class WildlifeSim {
  constructor(map, options = {}, { mobile = false } = {}) {
    this.ground = new Ground(map);
    this.plan = planWildlife(map, options, { ground: this.ground, mobile });
    this.shy = options.shy ?? 1;
    this.threat = { x: 0, y: 0, z: 0, on: false };
    this.night = 0;
    this.time = START_CLOCK;
    this.rest = 0; // time not yet simulated
    const { plan } = this, scale = Math.max(this.shy, 1e-3), world = this.world = { ground: this.ground, threat: this.threat, shy: scale, night: 0 };
    const make = (list, reach, fn) => list.map((h) => { const g = fn(h); g.wake = reach; for (const m of g.members) { if (!(g instanceof Flock)) m.y = m.py = this.ground.height(m.x, m.z); } return g; });
    this.groups = [
      ...make(plan.herds, SPECIES.grazer.far, (h) => new Herd(world, h)),
      ...make(plan.hoppers, SPECIES.hopper.far, (h) => new Roamers(world, h)),
      ...make(plan.prowlers, SPECIES.prowler.far, (h) => new Roamers(world, h, true)),
      ...make(plan.coveys, SPECIES.groundbird.far, (h) => new GroundBirds(world, h)),
      ...make(plan.waders, 260, (h) => new GroundBirds(world, h, true)),
      ...make(plan.songbirds, SPECIES.songbird.far, (h) => new Flock(world, h)),
    ];
  }

  /** Where the player is. */
  see(x, y, z) {
    const { threat, ground } = this;
    threat.x = x; threat.y = y; threat.z = z;
    threat.on = this.shy > 0 && y - ground.height(x, z) < THREAT_HEIGHT;
    for (const g of this.groups) g.active = Math.hypot(g.x - x, g.z - z) < g.wake + 45;
  }

  /** Runs the whole steps contained in `seconds` (at most a quarter of a second is made up for). */
  advance(seconds) {
    this.rest += Math.min(seconds, 0.25);
    while (this.rest >= STEP - 1e-6) { this.rest = Math.max(0, this.rest - STEP); this.step(); }
  }

  step() {
    this.time += STEP;
    this.world.night = this.night;
    for (const g of this.groups) if (g.active) g.step();
  }

  /** Share of the current step that has passed, for interpolation. */
  get alpha() { return this.rest / STEP; }
}

export class Wildlife {
  constructor({ map, env = null, mobile = false }, options = {}) {
    this.name = 'wildlife';
    this.mobile = mobile;
    this.sim = new WildlifeSim(map, options, { mobile });
    this.object = new Group();
    this.object.name = 'wildlife';
    this.object.matrixAutoUpdate = false;
    this.fishShade = FISH_SHADE;
    this.clock = null;
    this.stats = { groups: this.sim.groups.length, active: 0, visible: 0, draws: 0, shadowDraws: 0, triangles: 0 };
    const { plan } = this.sim, used = {
      grazer: plan.herds.length, hopper: plan.hoppers.length, prowler: plan.prowlers.length, wader: plan.waders.length + plan.migration.length, groundbird: plan.coveys.length,
      soarer: plan.soarers.length, songbird: plan.songbirds.length, small: plan.butterflies.length + plan.dragonflies.length + plan.fish.length,
    };
    this.species = {};
    this.list = [];
    for (const [name, s] of Object.entries(SPECIES)) {
      if (!used[name]) continue;
      const casters = env ? [SHADOW_LAYERS.near, SHADOW_LAYERS.mid].slice(0, mobile ? Math.min(1, s.casts) : s.casts) : [];
      const sp = this.species[name] = new CreatureSpecies(name, { size: s.size, far: s.far * (mobile ? (s.far > 400 ? 0.8 : PHONE_FAR) : 1), capacity: s.capacity[mobile ? 1 : 0], mobile, casters, levels: name === 'small' ? (mobile ? [1] : [0, 1]) : [0, 1, 2] });
      sp.weight = 0; sp.casting = !mobile;
      this.list.push(sp);
      for (const m of sp.meshes) { m.name = `wildlife:${name}`; this.object.add(m); }
    }
    this.byWeight = [...this.list];
    this.shadow = env?.sun?.shadow ?? null;
    this.cast = (cascade, volume) => this._cast(cascade, volume);
    if (this.shadow?.casters) this.shadow.casters.push(this.cast);
  }

  /** Once per frame, before the shadows. */
  update(camera) {
    const { sim } = this, now = sceneUniforms.uTime.value;
    camera.updateMatrixWorld();
    _p.setFromMatrixPosition(camera.matrixWorld);
    _m.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
    _frustum.setFromProjectionMatrix(_m, camera.coordinateSystem, camera.reversedDepth);
    this.eye = _p;
    sim.night = smoothstep(0.15, 0.6, sceneUniforms.uStars.value);
    sim.see(_p.x, _p.y, _p.z);
    if (this.clock === null) { // first picture: everybody is already under way
      const { on } = sim.threat;
      sim.threat.on = false;
      for (let i = 0; i < WARM_UP / STEP; i++) sim.step();
      sim.threat.on = on;
    } else sim.advance(clamp(now - this.clock, 0, 0.25));
    this.clock = now;
    for (const s of this.list) s.begin();
    this._ground();
    this._sky();
    this._small();
    this._commit();
  }

  /** Distance if something of species s at (x, y, z) is worth a record, else -1; this.seen tells if it is in the view. */
  _near(s, x, y, z, r) {
    const e = this.eye, d = Math.hypot(x - e.x, y - e.y, z - e.z);
    if (d > s.far * s.detail || s.n >= s.capacity) return -1;
    this.seen = !outside(_frustum.planes, x, y, z, r);
    // Out of the view only what may throw a shadow into it.
    return this.seen || (s.casters.length && s.casting && d < 70) ? d : -1;
  }

  _ground() {
    const { sim, species } = this, { alpha, ground, time } = sim, t = time + sim.rest;
    let active = 0;
    for (const g of sim.groups) {
      if (!g.active) continue;
      active++;
      const flock = g instanceof Flock;
      for (const m of g.members) {
        const s = species[m.species];
        if (flock) { this._songbird(s, g, m, t); continue; }
        const x = lerp(m.px, m.x, alpha), y = lerp(m.py, m.y, alpha), z = lerp(m.pz, m.z, alpha), k = m.scale, r = s.size * k * 0.75;
        const d = this._near(s, x, y + r * 0.6, z, r);
        if (d < 0) continue;
        const i = s.n, o = i * 16;
        if (m.fly) {
          const f = m.fly.at(Math.max(0, m.fly.t - STEP + sim.rest)), b = BIRDS[m.species];
          birdFlyPose(s.pose, o, b, t * b.beat + m.seed, f.power, f.open);
          writeTransform(s.matrix, o, f.x, f.y + BODY.lift * k, f.z, f.yaw, 0, 1, 0, f.pitch, f.roll, k, k, k);
        } else {
          const yaw = m.pyaw + (m.yaw - m.pyaw) * alpha, bird = BIRDS[m.species];
          this.gait ||= { speed: 0, phase: 0, neck: 0, look: 0, ear: 0, tail: 0, sit: 0, horns: 1, headSize: 1 };
          const a = this.gait;
          a.speed = m.speed; a.phase = lerp(m.pphase, m.phase, alpha); a.neck = lerp(m.pneck, m.neck, alpha); a.look = lerp(m.plook, m.look, alpha);
          a.ear = m.ear; a.tail = m.tail; a.sit = m.sit; a.horns = m.horns; a.headSize = m.headSize;
          if (bird) birdStandPose(s.pose, o, bird, a, t, m.seed); else quadPose(s.pose, o, QUADS[m.species], a, t, m.seed);
          // Stand on the slope: four legs follow it, two legs hardly.
          ground.terrain.normalAt(x, z, _n);
          const lean = bird ? 0.25 : 0.8;
          _n.x *= lean; _n.z *= lean; _n.normalize();
          writeTransform(s.matrix, o, x, y + BODY.lift * k, z, yaw, _n.x, _n.y, _n.z, BODY.pitch, 0, k * m.sx, k * m.sy, k * m.sz);
        }
        this._add(s, m.tr, m.tg, m.tb, x, y + r * 0.6, z, r, d);
      }
    }
    this.stats.active = active;
  }

  _songbird(s, g, m, t) {
    const b = BIRDS.songbird, k = m.scale, now = this.sim.rest;
    if (g.flying && g.place(m, g.time + now)) {
      const { x, y, z } = PATH, d = this._near(s, x, y, z, 0.4);
      if (d < 0) return;
      g.place(m, g.time + now + 0.05);
      const dx = PATH.x - x, dy = PATH.y - y, dz = PATH.z - z, o = s.n * 16;
      const bounce = Math.sin(t * 2.6 + m.seed * 40);
      birdFlyPose(s.pose, o, b, t * b.beat + m.seed * 7, smoothstep(-0.75, -0.3, bounce), 0.25 + 0.75 * smoothstep(-0.8, -0.3, bounce));
      writeTransform(s.matrix, o, x, y + 0.1 * bounce, z, Math.atan2(dx, dz), 0, 1, 0, clamp(Math.atan2(dy, Math.hypot(dx, dz)), -0.6, 0.6), 0, k, k, k);
      this._add(s, m.tr, m.tg, m.tb, x, y, z, 0.4, d);
      return;
    }
    // On its perch; still waiting there while the first ones are off.
    const waiting = g.flying && g.time < g.length * 0.5, x = waiting ? m.ox : m.gx, y = waiting ? m.oy : m.gy, z = waiting ? m.oz : m.gz, d = this._near(s, x, y, z, 0.4);
    if (d < 0) return;
    const o = s.n * 16, turn = Math.floor(t * 0.6 + m.seed * 9), a = this.perched ||= { speed: 0, phase: 0, neck: 0, look: 0 };
    a.neck = Math.max(0, Math.sin(t * 2.1 + m.seed * 50)) ** 8; a.look = Math.sin(turn * 2.4 + m.seed * 9);
    birdStandPose(s.pose, o, b, a, t, m.seed);
    writeTransform(s.matrix, o, x, y, z, m.seed * 6.28 + 0.8 * Math.sin(turn * 1.7), 0, 1, 0, 0, 0, k, k, k);
    this._add(s, m.tr, m.tg, m.tb, x, y, z, 0.4, d);
  }

  _sky() {
    const { sim, species } = this, t = sim.time + sim.rest;
    if (sim.night > 0.7) return;
    for (const g of sim.plan.soarers) {
      for (let i = 0; i < g.size; i++) { soar(g, i, t); this._flyer(species.soarer, BIRDS.soarer, 1.45 - 0.1 * i, 2.6); }
    }
    for (const g of sim.plan.migration) {
      for (let i = 0; i < g.size; i++) { migrate(g, i, t - START_CLOCK); this._flyer(species.wader, BIRDS.wader, 1.7, 2); }
    }
  }

  _flyer(s, b, k, r) {
    const d = this._near(s, SOAR.x, SOAR.y, SOAR.z, r);
    if (d < 0) return;
    const o = s.n * 16;
    birdFlyPose(s.pose, o, b, SOAR.phase, SOAR.power, 1);
    writeTransform(s.matrix, o, SOAR.x, SOAR.y + BODY.lift * k, SOAR.z, SOAR.yaw, 0, 1, 0, 0, SOAR.roll, k, k, k);
    this._add(s, 1, 1, 1, SOAR.x, SOAR.y, SOAR.z, r, d);
  }

  _small() {
    const { sim } = this, s = this.species.small, { plan } = sim, t = sim.time + sim.rest, day = 1 - sim.night;
    if (!s) return;
    const { x: ex, z: ez } = this.eye, far = s.far * s.detail;
    // Two rings around the player, the near one first: it gets the places when there are too many.
    for (let ring = 0; ring < 2; ring++) {
      const lo = ring ? 20 : -1, hi = ring ? far + 6 : 20;
      if (day > 0.05) {
        for (const g of plan.butterflies) {
          const q = Math.hypot(g.x - ex, g.z - ez);
          if (q <= lo || q > hi) continue;
          for (let i = 0; i < g.size; i++) { flutter(g, i, t); this._live(s, 0, WING_COLORS[(g.seed + i) % WING_COLORS.length], (1.5 + 0.6 * ((g.seed + i * 7) % 5) / 4) * day); }
        }
      }
      for (const g of plan.dragonflies) {
        const q = Math.hypot(g.x - ex, g.z - ez);
        if (q <= lo || q > hi || day < 0.05) continue;
        for (let i = 0; i < g.size; i++) { dart(g, i, t); this._live(s, 1, (g.seed + i) % 3 ? DRAGON[0] : DRAGON[1], 1.25 * day); }
      }
      for (const g of plan.fish) {
        const q = Math.hypot(g.x - ex, g.z - ez);
        if (q <= lo || q > hi) continue;
        for (let i = 0; i < g.size; i++) {
          swim(g, i, t);
          const d = this._near(s, LIVE.x, LIVE.y, LIVE.z, 0.5);
          if (d < 0) continue;
          const o = s.n * 16, k = 1.35 + 0.7 * ((i * 3) % 4) / 3;
          this._smallPose(s, o, 2, 1);
          s.pose[o + 5] = 0.14 * Math.sin(LIVE.flap * 6.28);
          s.pose[o + 6] = 0.36 * Math.sin(LIVE.flap * 6.28 - 1.1);
          // Seen from above as a dark shape just under the surface: flat, drawn over the water's own waves.
          writeTransform(s.matrix, o, LIVE.x, LIVE.y + 0.1, LIVE.z, LIVE.yaw, 0, 1, 0, 0, 0, k * 1.15, k * 0.02, k);
          this._add(s, this.fishShade[0], this.fishShade[1], this.fishShade[2], LIVE.x, LIVE.y, LIVE.z, 0.5, d);
        }
        this._jump(s, g, t);
      }
    }
  }

  _live(s, kind, c, k) {
    const d = this._near(s, LIVE.x, LIVE.y, LIVE.z, 0.2);
    if (d < 0) return;
    const o = s.n * 16;
    this._smallPose(s, o, kind, 1);
    s.pose[o + 4] = LIVE.flap;
    writeTransform(s.matrix, o, LIVE.x, LIVE.y, LIVE.z, LIVE.yaw, 0, 1, 0, LIVE.pitch, LIVE.roll, k, k, k);
    this._add(s, c[0], c[1], c[2], LIVE.x, LIVE.y, LIVE.z, 0.2, d);
  }

  _smallPose(s, o, kind, size) {
    for (let i = 0; i < 16; i++) s.pose[o + i] = 0;
    s.pose[o + kind] = size;
  }

  _jump(s, g, t) {
    jump(g, t);
    if (JUMP.air >= 0) {
      const d = this._near(s, JUMP.x, JUMP.y, JUMP.z, 0.5);
      if (d >= 0) {
        const o = s.n * 16, bend = Math.sin(t * 19);
        this._smallPose(s, o, 2, 1);
        s.pose[o + 5] = 0.3 * bend; s.pose[o + 6] = 0.55 * bend;
        writeTransform(s.matrix, o, JUMP.x, JUMP.y, JUMP.z, JUMP.yaw, 0, 1, 0, JUMP.pitch, 0.25, 1.6, 1.6, 1.6);
        this._add(s, 1.15, 1.15, 1.15, JUMP.x, JUMP.y, JUMP.z, 0.5, d);
      }
    }
    this._ring(s, JUMP.x0, JUMP.y0, JUMP.z0, JUMP.ring0);
    this._ring(s, JUMP.x0, JUMP.y0, JUMP.z0, JUMP.ring0 - 0.45);
    this._ring(s, JUMP.x1, JUMP.y0, JUMP.z1, JUMP.ring1);
    this._ring(s, JUMP.x1, JUMP.y0, JUMP.z1, JUMP.ring1 - 0.45);
  }

  /** A ring spreading on the water, `age` seconds old: thick and small, then wide and hair-thin. */
  _ring(s, x, y, z, age) {
    if (age < 0) return;
    const f = age / RING_TIME, k = 0.18 + 1.5 * f ** 0.8, d = this._near(s, x, y, z, k);
    if (d < 0) return;
    const o = s.n * 16;
    this._smallPose(s, o, 3, 1);
    s.pose[o + 7] = lerp(0.82, 1.06, f ** 0.5);
    writeTransform(s.matrix, o, x, y + 0.09, z, 0, 0, 1, 0, 0, 0, k, 1, k);
    this._add(s, 0.66, 0.84, 0.88, x, y, z, k, d);
  }

  /** Finishes the record just written. */
  _add(s, r, g, b, x, y, z, radius, d) {
    const i = s.n * 3;
    s.tint[i] = r; s.tint[i + 1] = g; s.tint[i + 2] = b;
    s.add(x, y, z, radius, d, this.seen);
  }

  _commit() {
    const { stats, byWeight: list, mobile } = this;
    if (mobile) {
      // Largest on screen first: they get the draws, the first ones also a shadow.
      for (const s of list) s.weight = s.visible ? s.size / Math.max(s.nearest, 1) : 0;
      for (let i = 1; i < list.length; i++) for (let j = i; j > 0 && list[j].weight > list[j - 1].weight; j--) { const x = list[j]; list[j] = list[j - 1]; list[j - 1] = x; }
      let shadows = 0;
      for (const s of list) { s.casting = s.casters.length > 0 && s.weight > 0 && s.nearest < PHONE_SHADOW_RANGE && shadows < PHONE_SHADOWS; if (s.casting) shadows++; }
      let draws = PHONE_DRAWS - shadows, triangles = PHONE_TRIANGLES;
      for (const s of list) triangles -= s.commit(s.weight > 0 && draws-- > 0, triangles * 0.6);
    } else for (const s of list) s.commit();
    stats.visible = stats.draws = stats.triangles = stats.shadowDraws = 0;
    for (const s of list) {
      stats.visible += s.visible;
      for (const l of s.levels) if (l.n) { stats.draws++; stats.triangles += l.n * l.triangles; }
      if (mobile && !s.casting) for (const c of s.casters) { c.begin(); c.end(); }
    }
  }

  _cast(cascade, { planes }) {
    for (const s of this.list) {
      if (!s.casting) continue;
      s.cast(cascade, planes, this.mobile ? PHONE_SHADOW_RANGE + 6 : cascade ? 130 : 60);
      if (s.casters[cascade]?.n) this.stats.shadowDraws++;
    }
  }

  setDetail(d) {
    for (const s of this.list) s.setDetail(d);
  }

  dispose() {
    const c = this.shadow?.casters, i = c ? c.indexOf(this.cast) : -1;
    if (i >= 0) c.splice(i, 1);
    for (const s of this.list) s.dispose();
    this.object.removeFromParent();
  }
}
const DRAGON = [[1, 1, 1], [2.2, 0.42, 0.35]];

/** Layer builder for WorldMap.layer(); null when the map has no place for any animal. */
export function createWildlife(ctx, options = {}) {
  const w = new Wildlife(ctx, options);
  return w.list.length ? w : null;
}
