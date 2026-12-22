// The hero on wheels: a bicycle and a motorcycle with a sidecar that live folded in a slip of paper. One press and the
// vehicle is under him, another and it is paper again; it moves the hero's actor, the vehicle and whoever rides along.
// No three.js, no DOM: tests drive it with a plain game object, like player.js.
//
// The vehicle rolls where it looks: `yaw` turns towards the stick at a rate that shrinks with the speed (wide arcs), the
// speed builds up and rolls out. Its body is two or three circles pushed out of what is solid; what it hits at a slant it
// slides along, what it hits head on is a bump and a wobble. Whatever blocks it for good ends the ride, never the game.
import { VEHICLES, mount as saddle, seatGuest } from '../models/vehicles.js';
import { HALL, PLAYABLE, inTown } from '../data/places.js';
import { WORDS } from '../data/lines.js';
import { clamp, damp, turnTo, wrap } from './steer.js';

/**
 * top, fast: m/s without and with Shift (a stick at its rim); off, town: share of it off the road and between the houses;
 * accel, roll, drag, brake: m/s^2 (drag: per m/s); grip: sideways m/s^2, turn: rad/s at most; ease: s the bars take;
 * climb: share lost per unit of slope; hop: m/s; lean: rad at most; body: circles [across, along], + = left, front.
 */
export const RIDE = Object.freeze({
  bike: { top: 8.2, fast: 10.5, off: 0.88, town: 1, accel: 6.5, roll: 1.5, drag: 0.2, brake: 11, grip: 9.5, turn: 3.4, ease: 0.09, climb: 0.7, hop: 3.5, lean: 0.44, body: [[0, 0.6], [0, -0.5], [0, 0.05]] },
  moto: { top: 13, fast: 17, off: 0.765, town: 0.8, accel: 8, roll: 1.8, drag: 0.14, brake: 12, grip: 11.5, turn: 2.5, ease: 0.15, climb: 0.45, hop: 2.4, lean: 0.13, body: [[0, 0.7], [0, -0.6], [0, 0.05], [-0.82, -0.1], [-0.46, 0.42]] }, // the last one: no post gets in between wheel and tub
});
/** Deepest water one rides through (m); steepest ground (tangent). */
export const DEEP = 0.45;
export const STEEP = 0.95;

const OPEN = 0.5, SHUT = 0.42; // s: from the slip to the saddle, and back
const STEP = 0.2; // m between two looks at what is solid
const FALL = 20; // m/s^2
const SAME = 4; // s before the same words again
const HAUL = 0.36; // s he takes to lift it round a post
const KINDS = ['bike', 'moto'];
const { sin, cos, abs, min, max, sqrt, hypot, atan2, PI } = Math;
const _p = { x: 0, z: 0 }, _q = { x: 0, z: 0 };
const ease = (t) => t * t * (3 - 2 * t);
/** Unfolds a little beyond its size and settles. */
const spring = (t) => (t <= 0 ? 0 : t >= 1 ? 1 : 1 + 2.4 * (t - 1) ** 3 + 1.4 * (t - 1) ** 2);

export class Ride {
  constructor(game) {
    this.game = game;
    this.kind = null;
    this.speed = 0;
    this.yaw = this.rate = 0; // heading, rad/s
    this.pushX = this.pushZ = this.went = 0;
    this.x = this.y = this.z = this.vy = 0;
    this.pitch = this.lean = this.steer = this.roll = this.pedal = this.susp = this.suspV = this.bump = 0;
    this.air = false;
    this.time = 9; // s since it got on
    this.stuck = this.steep = 0; // s
    this.pull = null; // he lifts it round something: { from, to: [x, z, yaw], t }
    this.bumpIn = this.tick = this.dust = this.puff = this.feelIn = 0;
    this.hold = { bias: 0, cap: Infinity }; // what the feelers found
    this.running = false;
    this.away = null; // the vehicle that folds up again: { actor, t }
    this.said = { text: null, at: -9 };
    /** The player wants no swaying pictures: no streaks, no widening, no look ahead. */
    this.calm = !!globalThis.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches;
    this.actors = {};
    for (const kind of KINDS) { const a = this.actors[kind] = game.actors.add(kind, { x: 0, y: 0, z: 0 }); a.visible = false; a.castShadow = true; }
    this.slip = game.actors.add('ride-slip', { x: 0, y: 0, z: 0 });
    this.slip.visible = false;
    this.slipT = 9;
    this.state = { pedal: 0, steer: 0, lean: 0, pitch: 0, susp: 0, bump: 0, brake: 0, speed: 0, helmet: false }; // what the hero's pose reads
    game.on?.('mode', ({ mode }) => { if (this.kind && mode !== 'field' && mode !== 'menu') this.dismount(mode); });
  }

  // ------------------------------------------------------------------ what one has

  owned(kind) { return !!this.game.state?.flags?.[kind]; }
  /** The one a press brings: the last one ridden, else the newest. */
  get choice() {
    const last = this.game.state?.flags?.ride;
    return KINDS.includes(last) && this.owned(last) ? last : this.owned('moto') ? 'moto' : this.owned('bike') ? 'bike' : null;
  }
  get spec() { return RIDE[this.kind]; }

  /** Words of its own; not twice in a row. */
  tell(key) {
    const { game, said } = this;
    if (said.text === key && game.time - said.at < SAME) return;
    said.text = key; said.at = game.time;
    game.ui?.toast?.(WORDS.ride[key]);
  }

  /** Why one cannot ride at a place, or null: 'hall' | 'water' | 'steep'. */
  refused(x, z) {
    const { ground } = this.game;
    if (abs(x - HALL.x) < HALL.w / 2 && z < HALL.gate.z + 1 && z > HALL.z - HALL.d / 2) return 'hall';
    if (ground.depthAt(x, z) > DEEP) return 'water';
    return null;
  }

  // ------------------------------------------------------------------ on and off

  toggle() { return this.kind ? this.dismount('key') : this.mount(this.choice); }

  /** The other one, if there is one; on foot only the choice changes hands. */
  swap() {
    const from = this.kind ?? this.choice, to = from === 'bike' ? 'moto' : 'bike';
    if (!from || !this.owned(to)) return false;
    if (!this.kind) { this.game.state.flags.ride = to; this.game.audio?.sfx?.('ui-move'); return true; }
    const { speed } = this;
    this.dismount('swap');
    if (this.mount(to)) { this.speed = min(speed, RIDE[to].fast); return true; }
    this.mount(from);
    this.speed = speed;
    return false;
  }

  mount(kind) {
    const { game } = this, { player: p } = game;
    if (!kind || !this.owned(kind) || this.kind || game.mode !== 'field' || p.control === false || p.path || !p.state.grounded) return false;
    const no = this.refused(p.x, p.z);
    if (no) { this.tell(no); return false; }
    const spec = RIDE[kind], a = this.actors[kind];
    this.x = p.x; this.z = p.z; this.yaw = p.heading;
    // It needs room; the bicycle fits where the motorcycle does not.
    if (!this.settle(spec) || abs(this.grade()) > STEEP) {
      if (kind === 'moto' && this.owned('bike')) return this.mount('bike');
      this.tell('narrow');
      return false;
    }
    if (this.away?.actor === a) this.away = null;
    this.kind = kind;
    game.state.flags.ride = kind;
    this.speed = clamp(p.state.speed, 0, spec.top);
    this.y = game.ground.heightAt(this.x, this.z);
    this.vy = this.rate = this.lean = this.pitch = this.steer = this.susp = this.suspV = this.bump = 0;
    this.stuck = this.steep = this.time = this.feelIn = 0;
    this.pull = null;
    this.air = this.round = false;
    this.atX = this.x; this.atZ = this.z;
    this.hold.bias = 0; this.hold.cap = Infinity;
    this.off = { x: p.x - this.x, z: p.z - this.z }; // where he stood, eased away
    a.visible = true; a.fold = 0; a.fade = 1;
    this.slipT = 0;
    p.goal = null;
    p.actor.look.yaw = p.actor.look.pitch = 0;
    p.actor.air = 0;
    this.state.helmet = kind === 'moto';
    if (this.helmet) game.actors.remove(this.helmet);
    this.helmet = this.state.helmet ? game.actors.add('ride-helmet', { x: p.x, y: p.y, z: p.z }) : null; // after the hero in the list: it follows his head
    if (this.helmet) { this.helmet.on = p.actor; this.helmet.visible = false; }
    p.actor.ride = this.state;
    p.actor.play(VEHICLES[kind].stub ? 'sit' : `ride-${kind}`);
    this.seat();
    game.audio?.sfx?.('ride-on', { x: this.x, y: this.y, z: this.z });
    this.write(0);
    game.emit?.('ride', { kind });
    return true;
  }

  /** Off, wherever it is. reason: 'key' | 'swap' | 'water' | 'hall' | 'steep' | 'narrow' | 'moved', or the mode that began. */
  dismount(reason = 'key') {
    const { kind, game, speed } = this;
    if (!kind) return false;
    const { player: p, ground } = game, a = this.actors[kind], quick = reason === 'moved', s = p.state;
    if (this.away) this.away.actor.visible = false;
    this.kind = null;
    this.speed = 0;
    this.running = false;
    this.away = { actor: a, t: 0 };
    if (quick) { a.visible = false; this.away = null; } else if (reason !== 'swap') game.audio?.sfx?.('ride-off', { x: this.x, y: this.y, z: this.z });
    this.slipT = 9;
    this.slip.visible = false;
    p.actor.ride = null;
    if (this.helmet) { game.actors.remove(this.helmet); this.helmet = null; }
    if (p.actor.anim.startsWith('ride') || p.actor.anim === 'sit') p.actor.play('idle');
    if (!quick) { // on his feet, still going a little
      ground.props?.resolve(this.x, this.z, _p);
      p.heading = this.yaw;
      p.place(_p.x, _p.z);
      const v = reason === 'key' || reason === 'hall' ? min(speed, 5) : 0;
      s.vx = sin(this.yaw) * v; s.vz = cos(this.yaw) * v; s.speed = v;
      p.write();
      p.actor.speed = v;
      if (reason === 'key' && speed > 3) game.puffs?.dust(this.x, this.y, this.z, 4, ground.surfaceAt(this.x, this.z));
    }
    const { companion } = game;
    if (companion?.rides) companion.unseat?.(quick);
    game.audio?.engine?.(0);
    if (WORDS.ride[reason] && reason !== 'key') this.tell(reason);
    game.emit?.('ride', { kind: null });
    return true;
  }

  /** Whoever walks along: into the basket or the sidecar if it fits, else it runs behind. */
  seat() {
    const { companion } = this.game, a = companion?.actor;
    if (!a || !companion.visible || !companion.seat) return;
    if (VEHICLES[this.kind].guests[a.kind]) companion.seat(VEHICLES[this.kind].stub ? 'down' : 'ride'); else if (companion.rides) companion.unseat();
  }

  // ------------------------------------------------------------------ rolling

  /** How steep the way ahead is (tangent, + = up). */
  grade() {
    const { ground } = this.game, s = sin(this.yaw) * 0.8, c = cos(this.yaw) * 0.8;
    return (ground.heightAt(this.x + s, this.z + c) - ground.heightAt(this.x - s, this.z - c)) / 1.6;
  }

  /** Out of walls, trunks and people, into _p; water is looked at elsewhere. */
  free(x, z) {
    const { ground } = this.game;
    const hit = ground.push(x, z, _p, 9);
    if (!hit) { _p.x = x; _p.z = z; }
    return ground.props?.folk?.keep(_p) || hit;
  }

  /** Moves the whole body out of what is solid; false when it fits nowhere near. */
  settle(spec, turn = true) {
    let left = 0;
    for (let i = 0; i < 6; i++) {
      let far = 0, px = 0, pz = 0, twist = 0;
      const s = sin(this.yaw), c = cos(this.yaw);
      for (const [u, v] of spec.body) {
        const ox = c * u + s * v, oz = -s * u + c * v, x = this.x + ox, z = this.z + oz;
        if (!this.free(x, z)) continue;
        const dx = _p.x - x, dz = _p.z - z, d = sqrt(dx * dx + dz * dz);
        if (d > far) { far = d; px = dx; pz = dz; twist = oz * dx - ox * dz; }
      }
      left = far;
      if (far < 0.004) return true;
      this.x += px; this.z += pz;
      this.pushX += px; this.pushZ += pz;
      if (turn) this.yaw += clamp(twist * 0.6, -0.08, 0.08);
    }
    return left < 0.12;
  }

  /** Feels ahead: a little to the side around a trunk or a person, slower where there is no way round. */
  feel(want, spec) {
    const { hold, speed: v } = this, { ground, story } = this.game, wide = this.kind === 'moto' ? 0.55 : 0.15;
    hold.bias = 0; hold.cap = Infinity;
    const far = 1.4 + v * 0.55, clear = (off) => {
      const a = this.yaw * 0.35 + (this.yaw + wrap(want - this.yaw)) * 0.65 + off, s = sin(a), c = cos(a);
      for (let d = 1.2; d <= far; d += 0.7) {
        const x = this.x + s * d, z = this.z + c * d;
        for (const u of wide > 0.3 ? [0.1, -0.85] : [0]) if (ground.push(x + c * u, z - s * u, _q, 9) && hypot(_q.x - x - c * u, _q.z - z + s * u) > 0.05) return d;
        if (story?.folk && this.someone(x, z, 0.75 + wide)) return d;
      }
      return Infinity;
    };
    const ahead = clear(0);
    if (ahead === Infinity) return;
    let best = ahead;
    for (const off of [0.16, -0.16, 0.34, -0.34, 0.55, -0.55]) { const d = clear(off); if (d > best + 0.8) { best = d; hold.bias = off; if (d === Infinity) break; } }
    if (best < Infinity || abs(hold.bias) > 0.4) hold.cap = max(3.2, sqrt(2 * spec.brake * 0.5 * max(0, min(best, far) - 1.2)));
  }
  someone(x, z, r) {
    for (const { actor: a, seat, gone } of this.game.story.folk.list) if (!seat && !gone && a.visible && (a.x - x) ** 2 + (a.z - z) ** 2 < r * r) return true;
    return false;
  }

  update(dt) {
    const { game } = this, { input, player: p } = game, field = game.mode === 'field';
    if (field && input.pressed?.('ride')) { if (this.kind || this.choice) this.toggle(); }
    if (field && input.pressed?.('swap')) this.swap();
    this.fold(dt);
    this.show(dt, field);
    if (!this.kind) return;
    if (p.actor.x !== p.wx || p.actor.z !== p.wz || p.path) { this.dismount('moved'); return; } // a story put him somewhere
    if (!field) { game.audio?.engine?.(0); return; } // the menu is open: everything waits
    if (dt > 0) this.drive(min(dt, 0.1));
    if (this.kind) this.write(dt);
  }

  /** Its button, and the air around him. */
  show(dt, field) {
    const { game } = this, { choice } = this, now = this.kind ?? choice, other = now === 'bike' ? 'moto' : 'bike';
    game.beam?.update(this.kind ? (game.actors.dark ?? 0) * clamp(this.time / OPEN - 0.6, 0, 1) * (this.kind === 'moto' ? 1 : 0.6) : 0, game.ground, this.x + sin(this.yaw) * this.speed * dt, this.z + cos(this.yaw) * this.speed * dt, this.yaw + this.steer * 0.25, this.kind === 'moto' ? 4.4 : 3);
    game.input.setRide?.(now, now && this.owned(other) ? other : null, !!this.kind);
    if (game.wind && game.camera) game.wind.update(dt, game.camera, this.kind && field && !this.calm ? clamp((this.speed - 7.5) / 7, 0, 1) : 0, this.x, this.y, this.z, this.yaw, this.speed);
  }

  drive(dt) {
    const { game, spec, kind, hold } = this, { input, player: p, ground, rig } = game, own = p.control !== false && input.enabled !== false;
    this.time += dt;
    const mx = own ? input.move.x : 0, my = own ? input.move.y : 0, mag = min(1, hypot(mx, my)), v0 = this.speed;
    const want = mag > 0.05 ? this.ahead(rig) + atan2(-mx, my) : this.yaw;
    if (this.pull) { this.haul(dt); return; }
    if ((this.feelIn -= dt) <= 0) { this.feelIn = 0.08; if (v0 > 2.5 && mag > 0.05) this.feel(want, spec); else { hold.bias = 0; hold.cap = Infinity; } }
    const off = wrap(want + hold.bias - this.yaw), side = abs(off);
    const kindOf = ground.surfaceAt(this.x, this.z), depth = ground.depthAt(this.x, this.z), town = inTown(this.x, this.z);
    // How fast it may go here.
    const grade = this.grade();
    const most = (input.run ? spec.fast : spec.top) * (kindOf === 'grass' ? spec.off : 1) * (town ? spec.town : 1) * clamp(1 - spec.climb * grade, 0.45, 1.12) * (1 - 0.5 * clamp((depth - 0.05) / 0.4, 0, 1));
    const back = side > 2 && v0 > 2.4; // he pulls against it: brakes first, then turns round
    let goal = mag < 0.05 || back ? 0 : min(hold.cap, most * mag * clamp(0.22 + 0.78 * cos(side * 0.8), 0.18, 1));
    if (this.round = side > (this.round ? 0.9 : 2) && v0 < 4) goal = min(goal, 2.2); // on the spot, nearly
    // The bars.
    const quick = min(spec.turn, spec.grip / max(v0, 0.1)), rate = back || mag < 0.05 ? 0 : clamp(off * (4.6 - 2 * min(1, v0 / 9)), -quick, quick);
    this.rate += (rate - this.rate) * damp(dt, spec.ease);
    this.yaw = wrap(this.yaw + this.rate * dt);
    // Legs, throttle, brakes.
    let v = v0;
    if (this.air) { /* nothing to push against */ } else if (goal > v) v = min(goal, v + spec.accel * (1.15 - 0.75 * (v / spec.fast)) * dt);
    else {
      const slow = back ? spec.brake : mag < 0.05 ? spec.roll + spec.drag * v + (v < 2 ? 2 : 0) : hold.cap <= goal ? spec.brake * 0.6 : 3.2 + spec.drag * v + spec.brake * 0.6 * clamp((side - 0.5) / 0.7, 0, 1); // into a sharp bend he brakes by himself
      v = max(goal, v - slow * dt);
    }
    if (back && v0 > 5 && this.braked !== true) { this.braked = true; game.audio?.sfx?.('brake', { x: this.x, y: this.y, z: this.z, pitch: kind === 'moto' ? 0.8 : 1.15 }); game.puffs?.dust(this.x, this.y, this.z, 4, kindOf); }
    if (!back) this.braked = false;
    this.speed = v;
    this.travel(dt, v, mag);
    if (!this.kind) return;
    // Hardly from the spot although he wants to: every half second he looks for a way round.
    this.wedged = mag > 0.3 && this.went < dt * 0.9 && !this.air && this.time > OPEN ? (this.wedged ?? 0) + dt : max(0, (this.wedged ?? 0) - dt * 3);
    if (this.wedged > 0.4) { this.wedged = 0; if (this.lift(want, spec)) return; }
    this.height(dt, own && input.pressed?.('jump'));
    this.lookOut(dt, mag, grade);
    if (!this.kind) return;
    this.body(dt, back ? 1 : v > v0 + 0.01 ? -0.6 : 0);
    this.trace(dt, goal, grade, depth, kindOf, mag);
  }

  /**
   * What "forward" means. The stick counts from the lens, as on foot; but the lens comes round slowly, and whoever lets go
   * of A and holds W would swing back to where it still looks. So straight on is where the nose points by then, unless a
   * hand has just turned the view or the stick asks for something else.
   */
  ahead(rig) {
    const { move, looking } = this.game.input, off = wrap(this.yaw - rig.yaw), tilt = abs(atan2(-move.x, move.y));
    if (!(rig.hold > 1) || looking || this.speed < 2) return rig.yaw;
    return rig.yaw + off * 0.85 * clamp((0.5 - tilt) / 0.35, 0, 1) * clamp((1.25 - abs(off)) / 0.35, 0, 1);
  }

  /** Does the whole body fit here, on ground as high as this? */
  fits(spec, x, z, yaw) {
    const { ground } = this.game, s = sin(yaw), c = cos(yaw);
    if (this.refused(x, z) || abs(ground.heightAt(x, z) - this.y) > 0.6) return false;
    for (const [u, v] of spec.body) { const a = x + c * u + s * v, b = z - s * u + c * v; if (this.free(a, b) && hypot(_p.x - a, _p.z - b) > 0.03) return false; }
    return true;
  }

  /** Wedged at a post or in a corner though the way he wants to go is open: he lifts it round. False if there is no place. */
  lift(want, spec) {
    let best = null, least = Infinity;
    for (const d of [0.25, 0.5, 0.8, 1.15, 1.6]) for (let i = 0; i < 12; i++) {
      const a = want + (i / 12) * PI * 2, x = this.x + sin(a) * d, z = this.z + cos(a) * d, back = 1 - cos(a - want);
      for (const t of [0, 0.4, -0.4]) {
        const yaw = want + t, cost = d + back * 0.25 + abs(t) * 0.5 + abs(wrap(yaw - this.yaw)) * 0.1;
        if (cost >= least || !this.fits(spec, x, z, yaw)) continue;
        let far = 0; // and from there it goes on
        while (far < 4 && this.fits(spec, x + sin(yaw) * (far + 1) * 0.35, z + cos(yaw) * (far + 1) * 0.35, yaw)) far++;
        if (far < 4) continue;
        least = cost; best = [x, z, this.yaw + wrap(yaw - this.yaw)];
      }
    }
    if (!best) return false;
    this.pull = { from: [this.x, this.z, this.yaw], to: best, t: 0 };
    this.speed = this.rate = 0;
    this.suspV += 0.4;
    return true;
  }
  haul(dt) {
    const { pull: h, game } = this, t = h.t = min(1, h.t + dt / HAUL), k = ease(t), [x, z, yaw] = h.from;
    this.x = x + (h.to[0] - x) * k; this.z = z + (h.to[1] - z) * k; this.yaw = yaw + (h.to[2] - yaw) * k;
    this.went = 0;
    this.y = game.ground.heightAt(this.x, this.z) + sin(PI * t) * 0.16;
    this.pitch += (0 - this.pitch) * damp(dt, 0.1);
    this.body(dt, 0);
    if (t < 1) return;
    this.pull = null;
    this.yaw = wrap(this.yaw);
    this.stuck = this.wedged = 0; this.atX = this.x; this.atZ = this.z;
    this.speed = 1.2;
    this.suspV += 0.6;
    game.audio?.sfx?.('land', { x: this.x, y: this.y, z: this.z, gain: 0.5, pitch: 1.1 });
  }

  /** Along its nose in short steps, out of everything solid. */
  travel(dt, v, mag) {
    const { game, spec } = this, { ground } = game, n = max(1, Math.ceil((v * dt) / STEP)), d = (v * dt) / n, edge = (ground.size ? ground.size / 2 - (ground.margin ?? 2) : PLAYABLE) - 0.3;
    let went = 0;
    for (let i = 0; i < n && d > 1e-6; i++) {
      const ox = this.x, oz = this.z, oy = this.yaw, s = sin(oy), c = cos(oy);
      this.x += s * d; this.z += c * d;
      if (!this.air && (ground.heightAt(this.x + s * 0.5, this.z + c * 0.5) - ground.heightAt(ox + s * 0.5, oz + c * 0.5)) / d > STEEP * 1.6) { // a wall of earth
        this.x = ox; this.z = oz; this.steep += dt; this.speed *= 0.4; this.hit(v, s, c); break;
      }
      this.x = clamp(this.x, -edge, edge); this.z = clamp(this.z, -edge, edge);
      this.pushX = this.x - ox - s * d; this.pushZ = this.z - oz - c * d;
      const fits = this.settle(spec);
      const px = this.pushX, pz = this.pushZ, l = hypot(px, pz);
      if (!fits) { this.x = ox; this.z = oz; this.yaw = oy; this.speed *= 0.5; this.hit(v, s, c); break; }
      if (l > 1e-4) { // slides along: turns with the wall and loses what went into it
        const into = clamp(-(px * s + pz * c) / l, 0, 1), k = min(1, l / d);
        if (into > 0.05) {
          const tx = -pz / l, tz = px / l, way = tx * s + tz * c >= 0 ? 1 : -1;
          this.yaw = turnTo(this.yaw, atan2(tx * way, tz * way), (0.02 + 0.1 * into) * k + 1.5 * dt * into);
          if (into * this.speed > 3) this.hit(into * this.speed, px / l, pz / l, true);
          this.speed *= 1 - 0.45 * into * into * k;
        }
      }
      went += hypot(this.x - ox, this.z - oz);
    }
    this.roll += went / VEHICLES[this.kind].wheel;
    this.went = went;
    // Rattling about on the same spot for long is stuck as well.
    if (mag < 0.1 || hypot(this.x - this.atX, this.z - this.atZ) > 0.9) { this.stuck = 0; this.atX = this.x; this.atZ = this.z; } else this.stuck += dt;
  }

  /** A soft bump: it rocks, dust flies, nothing breaks. */
  hit(v, nx, nz) {
    if (this.bumpIn > 0) return;
    const { game } = this;
    this.bumpIn = 0.45;
    if (v < 2.6) return;
    this.bump = 1;
    this.suspV += 0.5;
    this.speed *= 0.35;
    game.audio?.sfx?.('bump', { x: this.x, y: this.y, z: this.z, gain: min(1, 0.4 + v * 0.05) });
    game.puffs?.dust(this.x + sin(this.yaw) * 0.7, this.y, this.z + cos(this.yaw) * 0.7, 5, 'earth');
    if (v > 6) game.rig?.shake?.(0.35);
  }

  /** Up and down: both wheels on the ground, or for a moment none. */
  height(dt, jump) {
    const { game, spec } = this, { ground } = game, V = VEHICLES[this.kind], e = V.length * 0.31, s = sin(this.yaw), c = cos(this.yaw);
    const hf = ground.heightAt(this.x + s * e, this.z + c * e), hb = ground.heightAt(this.x - s * e, this.z - c * e), h = max((hf + hb) / 2, ground.heightAt(this.x, this.z) - 0.06);
    const tilt = clamp(atan2(hf - hb, e * 2), -0.75, 0.75), was = this.vy;
    if (!this.air && jump && this.time > OPEN * 0.6) { this.air = true; this.vy = max(0, was) * 0.5 + spec.hop; game.audio?.sfx?.('jump', { x: this.x, y: this.y, z: this.z, pitch: 1.15 }); }
    if (this.air) {
      this.vy -= FALL * dt;
      this.y += this.vy * dt;
      this.pitch += (tilt * 0.4 + clamp(this.vy * 0.03, -0.12, 0.12) - this.pitch) * damp(dt, 0.12);
      if (this.y <= h) {
        const fall = max(0, -this.vy);
        this.air = false;
        this.y = h;
        this.suspV += min(1.5, fall * 0.22);
        if (fall > 2.2) { game.audio?.sfx?.('land', { x: this.x, y: this.y, z: this.z, pitch: 0.85 }); game.puffs?.land(this.x, this.y, this.z, ground.depthAt(this.x, this.z)); game.rig?.dip?.(fall); }
        this.vy = 0;
      }
      return;
    }
    const rise = dt > 0 ? (h - this.y) / dt : 0;
    if (rise < was - FALL * dt * 1.15 && was > 0.6 && this.speed > 5 && this.y + (was - FALL * dt) * dt > h + 0.015) { this.air = true; this.vy = was - FALL * dt; this.y += this.vy * dt; return; } // over a crest
    const y = this.y + (h - this.y) * damp(dt, 0.025);
    this.vy = dt > 0 ? clamp((y - this.y) / dt, -8, 8) : 0;
    this.y = max(y, h - 0.12);
    this.suspV += clamp(this.vy - was, -1.2, 1.2) * 0.16;
    this.pitch += (tilt - this.pitch) * damp(dt, 0.07);
  }

  /** Where it has to end. */
  lookOut(dt, mag, grade) {
    const no = this.refused(this.x, this.z);
    if (no) { this.dismount(no); return; }
    this.steep = this.steep > 0 && mag > 0.1 && grade > STEEP * 0.75 ? this.steep : max(0, this.steep - dt * 0.5);
    if (this.steep > 0.25 || (!this.air && abs(grade) > STEEP * 1.3)) this.dismount('steep');
    else if (this.stuck > 3) this.dismount('narrow');
  }

  /** What one sees of it: springs, lean, bars. */
  body(dt, brake) {
    const { spec, speed: v } = this;
    this.bumpIn -= dt;
    this.bump *= Math.exp(-dt * 4.5);
    this.suspV += (-this.susp * 260 - this.suspV * 17) * min(dt, 0.03);
    this.susp = clamp(this.susp + this.suspV * min(dt, 0.03), -0.05, 0.085);
    const bend = atan2(v * this.rate, 9.8), wobble = sin(this.time * 17) * this.bump * (this.kind === 'bike' ? 0.16 : 0.05);
    const slow = this.kind === 'bike' ? clamp(1 - v / 2.5, 0, 1) * clamp(v / 0.5, 0, 1) * sin(this.time * 4.6) * 0.05 : 0; // hardly moving one wobbles
    this.lean += (clamp(bend * (this.kind === 'bike' ? 0.95 : 0.22), -spec.lean, spec.lean) + wobble + slow - this.lean) * damp(dt, 0.09);
    const bars = clamp(atan2(this.rate * VEHICLES[this.kind].length * 0.62, max(v, 1.6)) * 1.8, -0.8, 0.8);
    this.steer += (bars + wobble * 2.5 - this.steer) * damp(dt, 0.06);
    this.brake = (this.brake ?? 0) + (brake * 0.045 - (this.brake ?? 0)) * damp(dt, 0.1); // it nods when it brakes
  }

  /** Sound, dust, spray. */
  trace(dt, goal, grade, depth, kindOf, mag) {
    const { game, spec, kind, speed: v } = this, { audio, puffs } = game, at = { x: this.x, y: this.y, z: this.z }, s = sin(this.yaw), c = cos(this.yaw), V = VEHICLES[kind];
    const works = mag > 0.05 && goal >= v - 0.4 && !this.air;
    if (kind === 'bike') {
      if (works) this.pedal += (this.went / V.wheel) * 0.42; // legs rest while it rolls
      this.tick += works ? (this.went / V.wheel) * 0.42 : this.went * 1.9;
      if (this.tick > (works ? PI : 1)) { this.tick = 0; audio?.sfx?.(works ? 'bike-chain' : 'bike-tick', { ...at, gain: clamp(v / 8, 0.25, 1), pitch: 0.9 + v * 0.02 }); }
    } else audio?.engine?.(1, { ...at, rev: clamp(v / spec.fast, 0, 1), load: works ? clamp(0.35 + (goal - v) * 0.25 + max(0, grade), 0, 1) : 0 });
    this.running = v > 5; // wild ones hear it
    if (!puffs) return;
    const slide = abs(this.rate) * v > spec.grip * 0.72 ? 1 : 0;
    this.dust += this.air ? 0 : this.went * (kind === 'moto' ? (kindOf === 'stone' ? 0.3 : 1) : kindOf === 'stone' ? 0.07 : 0.4) + slide * dt * 7;
    if (this.dust > 1 && v > 3) {
      this.dust = 0;
      const u = kind === 'moto' && (this.flip = !this.flip) ? -1.1 : 0, x = this.x - s * 0.75 + c * u, z = this.z - c * 0.75 - s * u;
      if (depth > 0.05) { puffs.splash(x, this.y + depth, z, kind === 'moto' ? 6 : 4); if ((this.wet = (this.wet ?? 0) + 1) % 2) audio?.sfx?.('splash', { ...at, gain: 0.4, pitch: 1.1 }); } else puffs.tyre?.(x, this.y, z, s * v * 0.42, c * v * 0.42, kind === 'moto' ? 1.35 : 0.85, kindOf);
    }
    if (kind === 'moto' && V.exhaust && (this.puff += dt * (2.2 + v * 0.15)) > 1) { this.puff = 0; this.point(V.exhaust, _e); puffs.smoke?.(_e.x, _e.y, _e.z, -s * (0.6 + v * 0.3), -c * (0.6 + v * 0.3), works); }
  }

  /** A point of the vehicle in the world. */
  point([ox, oy, oz], out) {
    const s = sin(this.yaw), c = cos(this.yaw), cp = cos(this.pitch), sp = sin(this.pitch), cl = cos(this.lean), sl = sin(this.lean);
    // front, up and left of the body: pitched, then leaning (actors.js: writeTransform)
    const fx = s * cp, fy = sp, fz = c * cp, ux = -s * sp, uy = cp, uz = -c * sp, lx = c, lz = -s;
    const Lx = lx * cl - ux * sl, Ly = -uy * sl, Lz = lz * cl - uz * sl, Ux = ux * cl + lx * sl, Uy = uy * cl, Uz = uz * cl + lz * sl;
    const y = oy - this.susp;
    out.x = this.x + Lx * ox + Ux * y + fx * oz; out.y = this.y + Ly * ox + Uy * y + fy * oz; out.z = this.z + Lz * ox + Uz * y + fz * oz;
    return out;
  }

  // ------------------------------------------------------------------ into the picture

  /** The hero, the vehicle and the guest where they are now. */
  write() {
    const { game, kind } = this, { player: p, companion } = game, a = this.actors[kind], w = p.state, s = sin(this.yaw), c = cos(this.yaw), R = this.state, h = p.actor;
    const pitch = clamp(this.pitch - (this.brake ?? 0), -0.8, 0.8);
    w.x = this.x; w.z = this.z; w.y = w.ground = this.y; w.vx = s * this.speed; w.vz = c * this.speed; w.vy = 0; w.speed = this.speed; w.viewOffset = 0; w.grounded = true; w.landed = 0;
    p.heading = this.yaw;
    p.running = this.running;
    p.write();
    a.x = this.x; a.y = this.y; a.z = this.z; a.yaw = a.heading = this.yaw; a.speed = 0;
    a.roll = this.roll; a.steer = this.steer; a.lean = this.lean; a.pitch = pitch; a.susp = this.susp; a.pedal = this.pedal; a.bump = this.bump;
    a.engine = kind === 'moto' ? 0.5 + 0.5 * clamp(this.speed / 12, 0, 1) : 0;
    // He hops into the saddle while it unfolds.
    const t = clamp(this.time / OPEN, 0, 1), k = 1 - ease(t);
    R.bump = this.bump; R.speed = this.speed; R.brake = clamp((this.brake ?? 0) / 0.045, 0, 1);
    saddle(a, h);
    if (k > 0) { h.x += (this.off.x + this.x - h.x) * k; h.z += (this.off.z + this.z - h.z) * k; h.y += (this.y - h.y) * k + sin(PI * t) * 0.34; }
    p.wx = h.x; p.wz = h.z;
    if (this.helmet) this.helmet.visible = h.visible && t > 0.55;
    h.speed = 0;
    h.air = 0;
    h.look.yaw += (clamp(this.steer * 0.5 + this.rate * 0.12, -0.6, 0.6) - h.look.yaw) * 0.15;
    a.fold = spring((this.time - 0.16) / (OPEN - 0.16));
    a.visible = this.time > 0.14;
    if (companion?.rides) companion.carry(a, seatGuest, this.time / OPEN);
  }

  /** The slip of paper on its way out and back in. */
  fold(dt) {
    const { slip, away, game } = this, { player: p } = game;
    if (this.kind && this.slipT < 1) { // out of the sleeve, over the head, down in front of him
      const t = min(1, (this.slipT += dt / 0.24)), s = sin(this.yaw), c = cos(this.yaw), out = 0.35 + 0.35 * sin(PI * t);
      slip.visible = t < 1;
      slip.x = this.x + s * out + c * 0.28 * (1 - t); slip.z = this.z + c * out - s * 0.28 * (1 - t); slip.y = this.y + 1 + 0.75 * sin(PI * t * 0.8) - 0.75 * t;
      slip.yaw = slip.heading = this.yaw + t * 9; slip.pitch = sin(t * 12) * 0.8; slip.lean = cos(t * 10) * 0.6; slip.fade = 0.6 + 0.8 * t;
      if (t >= 1) game.puffs?.pop(this.x, this.y + 0.1, this.z, this.kind === 'moto' ? 0.9 : 0.7, 0.8);
    }
    if (!away) return;
    const t = away.t += dt / SHUT, { actor: a } = away;
    if (t < 0.5) a.fold = 1 - ease(t / 0.5); else if (a.visible) {
      a.visible = false;
      game.puffs?.pop(a.x, a.y + 0.15, a.z, 0.6, 0.8);
      away.x = a.x; away.y = a.y + 0.5; away.z = a.z;
    }
    if (t >= 0.5 && !this.kind) { // and back up his sleeve
      const k = ease(min(1, (t - 0.5) / 0.5));
      slip.visible = k < 1;
      slip.x = away.x + (p.x - away.x) * k; slip.z = away.z + (p.z - away.z) * k; slip.y = away.y + (p.y + 0.95 - away.y) * k + sin(PI * k) * 0.6;
      slip.yaw = slip.heading = k * 8; slip.pitch = sin(k * 10) * 0.7; slip.lean = 0; slip.fade = 1.2 - 0.7 * k;
    }
    if (t >= 1) { this.away = null; if (!this.kind) slip.visible = false; }
  }

  /** Bell or horn: what the button does when there is nothing else to do. */
  ring() {
    if (!this.kind) return false;
    const { game } = this;
    game.audio?.sfx?.(this.kind === 'bike' ? 'bike-bell' : 'moto-horn', { x: this.x, y: this.y, z: this.z });
    game.story?.folk?.heard?.(this.x, this.z);
    game.wild?.heard?.(this.x, this.z);
    return true;
  }
  /** What the button says then. */
  get word() { return this.kind ? WORDS.ride[this.kind === 'bike' ? 'bell' : 'horn'] : null; }
}
const _e = { x: 0, y: 0, z: 0 };
