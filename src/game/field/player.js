// The hero on foot: stepWalk (src/explore/physics.js) with a body that turns before it goes, footsteps, small jumps.
// No three.js, no DOM: tests drive it with a plain game object.
import { WALK, createWalkState, placeWalker, stepWalk } from '../../explore/physics.js';
import { SPOTS } from '../data/places.js';
import { bodyState, clamp, damp, moveBody, turnTo, wrap } from './steer.js';
import { WADE } from './ground.js';

/** Walking on two feet seen from behind: no swimming, slower runs, steep faces are hard work. */
export const FEET = Object.freeze({
  ...WALK, eye: 0, walkSpeed: 4.5, runSpeed: 7, accelTime: 0.16, stopTime: 0.13, airControl: 0.35, jumpSpeed: 5.6, gravity: 20,
  swimDepth: 99, eyeAbove: -99, slowSlope: 30, steepSlope: 58, minSlopeFactor: 0.15, climbRate: 5, viewEase: 0.08, viewEaseDown: 0.06, maxViewLag: 0.4,
});
const TURN = { walk: 13, run: 9 }; // rad/s
const PATH = { turn: 9, accel: 22, depth: WADE, slope: 0.95, arrive: 0.9 };
const IDLE_STRETCH = 14; // s without input until the hero stretches

export class Player {
  constructor(game) {
    this.game = game;
    this.control = true; // false: input is ignored (stories)
    this.hero = game.state?.hero ?? 'mang';
    this.state = createWalkState();
    this.input = { forward: 0, right: 0, yaw: 0, run: false, jump: false };
    this.heading = SPOTS.start.yaw;
    this.goal = null; // heading asked for by face()
    this.path = null; // walkTo()
    this.body = bodyState(0, 0);
    this.idle = 0;
    this.step = 0;
    this.running = false; // runs right now (wild creatures hear it)
    this.actor = game.actors.add(`hero-${this.hero}`, SPOTS.start);
    this.place(SPOTS.start.x, SPOTS.start.z);
    this.write();
  }

  get x() { return this.actor.x; }
  get y() { return this.actor.y; }
  get z() { return this.actor.z; }
  get yaw() { return this.actor.yaw; }
  get speed() { const { ride } = this.game; return ride?.kind ? ride.speed : this.actor.speed; }
  get grounded() { return this.state.grounded; }

  setHero(hero) {
    if (hero === this.hero) return;
    const { actors } = this.game, old = this.actor;
    this.hero = hero;
    this.actor = actors.add(`hero-${hero}`, { x: old.x, y: old.y, z: old.z, yaw: old.yaw, scale: old.scale });
    this.actor.visible = old.visible;
    actors.remove(old);
    this.write();
  }

  teleport(x, z, yaw = this.heading) {
    this.game.ride?.dismount('moved');
    this.stop();
    this.heading = yaw;
    this.goal = null;
    this.place(x, z);
    this.write();
    this.actor.speed = 0;
    this.game.rig?.snap?.(yaw);
    this.game.companion?.snap?.();
    this.game.wild?.moved?.();
  }

  /** Walks there around obstacles, whatever the mode -> Promise<true when it arrived>. Another walkTo or teleport ends it. */
  walkTo(x, z, { run = false, speed = run ? FEET.runSpeed : FEET.walkSpeed } = {}) {
    this.game.ride?.dismount('walk');
    this.stop();
    Object.assign(this.body, { x: this.x, z: this.z, yaw: this.heading, speed: this.state.speed, hold: 0, bend: 0, stuck: 0, probe: 0, shut: false });
    return new Promise((done) => { this.path = { x, z, run, speed, done, time: 0, limit: 4 + (Math.hypot(x - this.x, z - this.z) / speed) * 2.5 }; });
  }

  /** Ends walkTo() where the hero is. */
  stop(arrived = false) {
    const p = this.path;
    this.path = null;
    p?.done(arrived);
  }

  face(x, z) { this.goal = Math.atan2(x - this.x, z - this.z); }

  /** Puts the walker on the ground at (x, z). */
  place(x, z) {
    placeWalker(this.state, this.game.ground, x, z, FEET);
    this.speed0 = 0;
  }

  /** Writes the walker into the actor and remembers what was written: a difference later on means somebody else moved it. */
  write() {
    const { actor: a, state: s } = this;
    a.x = this.wx = s.x; a.z = this.wz = s.z; a.y = s.y + s.viewOffset;
    a.heading = a.yaw = this.wh = this.heading;
  }

  update(dt) {
    if (this.game.ride?.kind) { this.idle = 0; this.staged = false; return; } // ride.js moves him
    const { game, actor: a, state: s, input: i } = this, { ground, input } = game;
    const own = this.control && game.mode === 'field' && input.enabled !== false && !this.path;
    if (game.mode === 'battle' && !this.path) { // the stage moves everybody
      if (!this.staged) { this.staged = true; a.speed = 0; this.running = false; s.vx = s.vz = 0; }
      return;
    }
    this.staged = false;
    if (a.x !== this.wx || a.z !== this.wz) { // moved by a story or the stage: go on from there
      this.place(a.x, a.z);
      this.heading = a.yaw;
      this.goal = null;
    } else if (a.heading !== this.wh) this.goal = a.heading; // actor.faceTo()
    if (this.path) return this.follow(dt);

    const mx = own ? input.move.x : 0, my = own ? input.move.y : 0, mag = Math.min(1, Math.sqrt(mx * mx + my * my));
    const run = mag > 0 && !!input.run;
    i.jump = own && s.grounded && ground.depthAt(s.x, s.z) < 0.35 && input.pressed('jump');
    let k = 0;
    if (mag > 0.01) {
      // The body turns towards the stick and walks where it looks: arcs instead of skating, and a quick pivot on a reversal.
      const want = game.rig.yaw + Math.atan2(-mx, my), off = Math.abs(wrap(want - this.heading));
      const most = (s.speed > 5 ? TURN.run : TURN.walk) * (s.grounded ? 1 : 0.4) * dt;
      this.heading = turnTo(this.heading, want, Math.min(most, off * damp(dt, 0.05)));
      this.goal = null;
      k = mag * clamp(0.3 + 0.7 * Math.cos(off), 0.1, 1);
    } else if (this.goal !== null) {
      const off = wrap(this.goal - this.heading);
      this.heading = turnTo(this.heading, this.goal, Math.min(8 * dt, Math.abs(off) * damp(dt, 0.09)));
      if (Math.abs(off) < 0.01) this.goal = null;
    }
    const depth = ground.depthAt(s.x, s.z);
    i.forward = k * (1 - 0.45 * clamp((depth - 0.08) / 0.45, 0, 1));
    i.yaw = this.heading + Math.PI; // stepWalk: 0 looks north
    i.run = run;
    stepWalk(s, i, dt, ground, FEET);
    this.running = run && s.speed > 5;
    if (i.jump) game.audio.sfx('jump', a);
    if (s.landed > 0) s.viewOffset = Math.max(0, s.viewOffset); // feet never sink in
    if (s.landed > 2) { game.audio.sfx(depth > 0.06 ? 'splash' : 'land', a); game.rig.dip?.(s.landed); game.puffs?.land(s.x, s.y, s.z, depth); }
    this.write();
    a.speed = s.grounded ? s.speed : s.speed * 0.4;
    a.air = s.grounded ? 0 : s.vy || 0.01; // models may show a jump
    this.feet(dt, depth);
    this.rest(dt, mag > 0.01 || !s.grounded, own);
  }

  /** walkTo(): the same body as a yaoguai uses, on the hero's feet. */
  follow(dt) {
    const { path: p, body: b, state: s, actor: a, game } = this;
    const left = moveBody(b, game.ground, p.x, p.z, p.speed, dt, PATH);
    p.time += dt;
    this.heading = b.yaw;
    const y = game.ground.heightAt(b.x, b.z);
    s.viewOffset = clamp((s.y + s.viewOffset - y) * Math.exp(-dt / 0.07), -0.4, 0.4);
    s.x = b.x; s.z = b.z; s.y = s.ground = y;
    s.speed = b.speed; s.vx = Math.sin(b.yaw) * b.speed; s.vz = Math.cos(b.yaw) * b.speed; s.vy = 0; s.grounded = true;
    this.running = false;
    this.write();
    a.speed = b.speed;
    a.air = 0;
    this.feet(dt, game.ground.depthAt(s.x, s.z));
    this.rest(dt, true, false);
    if (left < 0.14) this.stop(true);
    else if (p.time > p.limit || b.stuck > 1.5) this.stop(false);
  }

  /** Footfalls: two in a cycle of the gait (people keep their own cycle, whose strides grow with the speed). */
  feet(dt, depth) {
    const { actor: a, state: s, game } = this, beat = Math.floor((a.gait ? a.gait.cycle : a.phase) * 2 + 0.1);
    if (beat === this.step) return;
    this.step = beat;
    if (!s.grounded || s.speed < 0.6) return;
    const fast = s.speed > 5.2;
    if (depth > 0.06) { game.audio.sfx('splash', { x: a.x, y: a.y, z: a.z, gain: fast ? 0.6 : 0.35, pitch: 1.2 }); game.puffs?.splash(a.x, a.y + depth, a.z, fast ? 7 : 4); return; }
    const kind = game.ground.surfaceAt(a.x, a.z);
    game.audio.sfx(STEP[kind], { x: a.x, y: a.y, z: a.z, gain: fast ? 0.75 : 0.45, pitch: 1 });
    if (fast) game.puffs?.dust(a.x - Math.sin(a.yaw) * 0.25, a.y, a.z - Math.cos(a.yaw) * 0.25, kind === 'grass' ? 2 : 1, kind);
  }

  /** Stands about: looks at yaoguai nearby, stretches after a while. */
  rest(dt, busy, own) {
    const { actor: a, game } = this;
    this.idle = busy ? 0 : this.idle + dt;
    if (busy && a.anim === 'stretch') a.play('idle');
    if (own && this.idle > IDLE_STRETCH) { this.idle = 0; a.play('stretch', { duration: 4 }); }
    let yaw = 0, pitch = 0, best = 9;
    if (own) for (const w of game.wild?.list ?? []) {
      const dx = w.x - a.x, dz = w.z - a.z, d = Math.sqrt(dx * dx + dz * dz), off = wrap(Math.atan2(dx, dz) - a.yaw);
      if (d < best && Math.abs(off) < 1.3) { best = d; yaw = clamp(off, -0.9, 0.9); pitch = clamp((w.y - a.y - 1.1) / Math.max(d, 1), -0.5, 0.4); }
    }
    a.look.yaw += (yaw - a.look.yaw) * damp(dt, 0.25);
    a.look.pitch += (pitch - a.look.pitch) * damp(dt, 0.25);
  }
}
const STEP = { grass: 'step-grass', stone: 'step-stone', wood: 'step-wood' };
