// The people of the town: where they stand, what they do when nobody talks to them, how they look at the player, the
// seats in the stands. What they say is up to the story. No three.js, no DOM.
import { CROWD, FOLK, HABITS } from '../data/story.js';
import { HALL, PEOPLE } from '../data/places.js';
import { bodyState, moveBody } from '../field/steer.js';

const LOOK = 6, TURN = 3, HELLO = 5; // m: eyes on the player, whole body, a wave
const STROLL = 13; // m from home: walks back by himself
const FAR = 70; // m beyond which nobody moves
const BODY = 0.68; // m between the middle of a person and of the player
const SITS = new Set(['write', 'sit']);
const TREAD = 0.42, DEPTH = 1.06; // steps of the stands (assets: town.stand)
const ROOM = 1.35, CLEAR = 6; // m: to the side of somebody who comes riding; how far he must be until one goes back
const wrap = (a) => { a %= Math.PI * 2; return a > Math.PI ? a - Math.PI * 2 : a < -Math.PI ? a + Math.PI * 2 : a; };

export class Folk {
  constructor(game) {
    this.game = game;
    this.list = [];
    this.byId = new Map();
    this.moves = []; // actors under way: go()
    this.seated = false; // people sit in the stands
    this.busy = null; // id of the one who talks or fights
    this.solid = []; // more round things in the way: { x, z, r }
    for (const [id, p] of Object.entries(PEOPLE)) this.add(id, { x: p.x, z: p.z, yaw: p.yaw, habit: HABITS[id], talks: true });
    for (const [id, f] of Object.entries(FOLK)) this.add(id, { x: f.x ?? f.walk[0][0], z: f.z ?? f.walk[0][1], yaw: f.yaw ?? 0, habit: f.habit, walk: f.walk && [...f.walk] });
    this.fence(game.ground);
  }

  add(id, { x, z, yaw, habit = [['idle', 8]], walk = null, talks = false }) {
    const actor = this.game.actors.add(id, { x, z, y: this.game.ground.heightAt(x, z), yaw });
    const n = this.list.length;
    const p = { id, actor, home: { x, z, yaw }, habit, walk, talks, turn: n % habit.length, left: 1 + (n * 1.7) % 5, leg: 1, pause: 0, hello: 0, seat: null, away: false, gone: false };
    this.list.push(p);
    this.byId.set(id, p);
    if (!walk) actor.play(habit[p.turn][0]);
    return p;
  }

  get(id) { return this.byId.get(id); }

  /** The player walks around people and around what is in `solid`. */
  fence(ground) {
    const { props } = ground;
    if (!props?.resolve || props.folk) { if (props) props.folk = this; return; }
    const before = props.resolve.bind(props);
    props.folk = this;
    props.resolve = (x, z, out) => {
      const moved = before(x, z, out);
      return props.folk.keep(out) || moved;
    };
  }

  /** Moves the point out of people and of what is in `solid`; true if it did. */
  keep(out) {
    const { list, solid } = this, wheels = !!this.game.ride?.kind; // those who stroll make way for feet, not for wheels
    let moved = false;
    for (let i = 0; i < list.length + solid.length; i++) {
      const p = i < list.length ? list[i] : null, s = p ? p.actor : solid[i - list.length], r = p ? BODY : s.r + 0.35;
      if (p && (p.seat || !s.visible || (p.walk && !wheels) || s === this.mover)) continue;
      const dx = out.x - s.x, dz = out.z - s.z, d2 = dx * dx + dz * dz;
      if (d2 >= r * r) continue;
      const d = Math.sqrt(d2) || 1;
      out.x = s.x + (d2 ? dx / d : 1) * r; out.z = s.z + (d2 ? dz / d : 0) * r;
      moved = true;
    }
    return moved;
  }

  /** The nearest person to talk to within `reach`, or null. */
  near(x, z, reach) {
    let best = null, least = reach;
    for (const p of this.list) {
      if (!p.talks || p.seat || p.gone) continue;
      const d = Math.hypot(p.actor.x - x, p.actor.z - z);
      if (d < least) { least = d; best = p; }
    }
    return best;
  }

  // ------------------------------------------------------------------ for the story

  put(id, x, z, yaw = 0) {
    const p = this.get(id), a = p.actor;
    this.stop(a);
    p.away = true; p.seat = null; p.gone = false;
    a.x = x; a.z = z; a.y = this.game.ground.heightAt(x, z);
    a.yaw = a.heading = yaw; a.speed = 0; a.visible = true; a.fade = 1; a.mood = 'calm';
    a.play('idle');
    return a;
  }
  /** Back to the usual place, at once. */
  home(id) { const p = this.get(id); this.put(id, p.home.x, p.home.z, p.home.yaw); p.away = false; this.rest(p); }
  hide(id) { const p = this.get(id); p.gone = true; p.actor.visible = false; }

  /** Turns to a place and looks up from whatever it was; the story has it until rest(). */
  attend(id, x, z) {
    const p = this.get(id), a = p.actor;
    this.stop(a);
    this.busy = id;
    a.speed = 0;
    if (!SITS.has(a.anim)) { a.faceTo(x, z); if (a.anim !== 'idle') a.play('idle'); }
    return a;
  }
  talk(id) { const a = this.get(id)?.actor; if (a && !SITS.has(a.anim)) a.play('talk'); }
  hush(id) { const a = this.get(id)?.actor; if (a?.anim === 'talk') a.play('idle'); }
  rest(p) { p.turn = 0; p.left = p.habit[0][1]; if (!p.walk && !p.away) p.actor.play(p.habit[0][0]); }
  release() {
    const p = this.busy && this.get(this.busy);
    this.busy = null;
    if (!p) return;
    p.hello = 40;
    if (!p.away) { p.actor.heading = p.home.yaw; this.rest(p); return; }
    p.actor.play('idle');
    this.walkHome(p.id);
  }
  /** From where the story left somebody back to the usual place, if that is just round the corner. */
  walkHome(id) {
    const p = this.get(id), { actor: a, home } = p;
    if (!p.gone && Math.hypot(a.x - home.x, a.z - home.z) < STROLL) this.go(a, home.x, home.z, 1.5).then((there) => { if (there && p.away && this.busy !== id) this.home(id); });
  }

  /** Walks an actor to a place, around what is in the way -> Promise<did it get there>. */
  go(actor, x, z, speed = 1.6) {
    this.stop(actor);
    if (actor.anim !== 'idle') actor.play('idle');
    const { player } = this.game, body = Object.assign(bodyState(actor.x, actor.z, actor.yaw), { speed: actor.speed }), free = (ax, az) => Math.hypot(ax - player.x, az - player.z) > BODY;
    const step = { turn: 9, accel: 14, depth: 0.4, slope: 1, arrive: 0.5, allowed: free };
    return new Promise((done) => { this.moves.push({ actor, x, z, speed, done, body, step, time: 0, limit: 5 + (Math.hypot(x - actor.x, z - actor.z) / speed) * 2.5 }); });
  }
  stop(actor) { const i = this.moves.findIndex((m) => m.actor === actor); if (i >= 0) { const [m] = this.moves.splice(i, 1); actor.speed = 0; m.done(false); } }

  /** Fills the stands with whoever the player has met, or sends everybody home. */
  crowd(on, met = () => true) {
    this.seated = on;
    if (!on) { for (const p of this.list) if (p.seat) this.home(p.id); return; }
    for (const [id, stand, along, row] of CROWD) {
      const p = this.get(id);
      if (!p || (p.talks && !met(id))) continue;
      const [sx, sz, , r] = HALL.stands[stand], c = Math.cos(r), s = Math.sin(r), v = 1.6 - row * DEPTH - 0.5, a = p.actor;
      p.seat = { cheer: 0 };
      a.x = sx + along * c + v * s; a.z = sz - along * s + v * c; a.y = HALL.y + row * TREAD;
      a.yaw = a.heading = r; a.speed = 0; a.visible = true; a.fade = 1;
      a.play('sit');
    }
  }
  /** The stands clap; loud: some jump up. */
  cheer(loud = false) {
    let i = 0;
    for (const p of this.list) if (p.seat) { p.seat.cheer = (loud ? 4 : 1.6) + ((i * 0.37) % 1); if (loud && i % 3 === 0) p.actor.play('cheer', { duration: 2.6 + ((i * 0.23) % 0.6), then: 'sit' }); i++; }
  }

  /** Somebody comes riding: out of his line, and back when he is past. True while that takes all of p's attention. */
  dodge(p, dt, dx, dz, d) {
    const { ride, ground } = this.game, a = p.actor, s = Math.sin(ride.yaw), c = Math.cos(ride.yaw);
    const ahead = -(dx * s + dz * c), side = dz * s - dx * c; // of p, seen from the saddle; + = to his left
    if (ride.speed > 2 && ahead > -0.5 && ahead < 2.5 + ride.speed * 0.9 && Math.abs(side) < ROOM + (ride.kind === 'moto' && side < 0 ? 0.5 : 0)) {
      if (!p.aside) { this.stop(a); p.aside = { x: a.x, z: a.z, way: side >= 0 ? 1 : -1 }; if (a.anim !== 'idle') a.play('idle'); }
      const { way } = p.aside, step = 4.2 * dt;
      for (const k of [way, -way]) { // to the nearer side, if there is room
        const x = a.x + c * k * step, z = a.z - s * k * step;
        if (!ground.isOpen?.(x + c * k * 0.3, z - s * k * 0.3) || Math.hypot(x - p.aside.x, z - p.aside.z) > 2.6) continue;
        a.x = x; a.z = z; a.y = ground.heightAt(x, z);
        p.aside.way = k;
        break;
      }
      a.heading = Math.atan2(dx, dz);
      return true;
    }
    if (!p.aside) return false;
    if (d < CLEAR && ahead > -CLEAR) return true;
    if (!p.waved) { p.waved = true; p.hello = 45; a.mood = 'happy'; a.play('wave', { duration: 1.3 }); }
    if (a.anim === 'wave') return true;
    const { x, z } = p.aside;
    p.aside = null; p.waved = false;
    a.mood = 'calm';
    if (!p.walk) this.go(a, x, z, 1.8).then(() => { if (!p.away && !p.seat && this.busy !== p.id) { a.x = x; a.z = z; a.heading = p.home.yaw; this.rest(p); } });
    return false;
  }

  /** A bell or a horn: whoever is near looks up and waves. */
  heard(x, z) {
    for (const p of this.list) {
      const a = p.actor, d = Math.hypot(a.x - x, a.z - z);
      if (d > 14 || p.seat || p.gone || p.aside || SITS.has(a.anim) || p.id === this.busy || this.moves.some((m) => m.actor === a)) continue;
      a.mood = 'happy';
      a.play('wave', { duration: 1.4 });
      p.left = Math.max(p.left, 2.5); p.pause = Math.max(p.pause, 1.4); p.hello = 20;
    }
  }

  // ------------------------------------------------------------------ every frame

  update(dt) {
    const { game } = this, { player } = game, field = game.mode === 'field', battle = game.mode === 'battle';
    for (let i = this.moves.length - 1; i >= 0; i--) this.advance(this.moves[i], dt);
    for (const p of this.list) {
      const a = p.actor;
      if (p.gone || (p.id === this.busy && battle)) continue;
      const dx = player.x - a.x, dz = player.z - a.z, d = Math.sqrt(dx * dx + dz * dz);
      if (p.seat) { p.seat.cheer -= dt; a.mood = p.seat.cheer > 0 ? 'happy' : 'calm'; continue; }
      if (p.away && !this.busy && field && d > 26) { this.home(p.id); continue; }
      if (d > FAR) { if (p.walk) a.speed = 0; continue; }
      p.hello = Math.max(0, p.hello - dt);
      const near = d < LOOK && !battle, off = wrap(Math.atan2(dx, dz) - a.yaw), seen = near && Math.abs(off) < 1.7;
      const k = 1 - Math.exp(-dt * 6), yaw = seen ? Math.max(-1, Math.min(1, off)) : 0;
      a.look.yaw += (yaw - a.look.yaw) * k;
      a.look.pitch += ((seen ? Math.max(-0.3, Math.min(0.3, (player.y + 1.35 - a.y - a.def.height * a.scale * 0.86) / Math.max(d, 0.8))) : 0) - a.look.pitch) * k;
      if (p.id === this.busy) continue;
      if (field && (game.ride?.kind || p.aside) && !p.away && !SITS.has(a.anim) && this.dodge(p, dt, dx, dz, d)) { a.speed = 0; continue; }
      if (p.walk) { this.stroll(p, dt, d, off); continue; }
      if (field && d < (game.ride?.kind ? HELLO * 1.8 : HELLO) && seen && !p.hello && !SITS.has(a.anim)) { p.hello = 45; a.mood = 'happy'; a.play('wave', { duration: 1.5 }); p.left = Math.max(p.left, 3.5); }
      if (!p.away && !SITS.has(a.anim)) { if (d < TURN && field && Math.abs(off) > 0.9) a.faceTo(player.x, player.z); else if (d > TURN + 1.5 && a.heading !== p.home.yaw) a.heading = p.home.yaw; }
      if (p.away || (p.left -= dt) > 0) continue;
      p.turn = (p.turn + 1) % p.habit.length;
      const [anim, seconds] = p.habit[p.turn];
      p.left = seconds * (0.8 + 0.4 * a.seed);
      a.mood = 'calm';
      if (a.anim !== anim) a.play(anim);
    }
  }

  /** Up and down its line, with a pause at both ends; stops for somebody in the way. */
  stroll(p, dt, d, off) {
    const a = p.actor, [x, z] = p.walk[p.leg], dx = x - a.x, dz = z - a.z, left = Math.hypot(dx, dz);
    if (d < 1.5 && Math.abs(off) < 1) p.pause = Math.max(p.pause, 0.8);
    if ((p.pause -= dt) > 0) { a.speed = 0; return; }
    if (left < 0.15) {
      if (p.leg === p.walk.length - 1 || p.leg === 0) { p.walk.reverse(); p.leg = 1; p.pause = 3 + 5 * a.seed; } else p.leg++;
      return;
    }
    a.speed = 1.15 + 0.35 * a.seed;
    a.faceTo(x, z);
    const step = Math.min(left, a.speed * dt);
    a.x += (dx / left) * step; a.z += (dz / left) * step;
    a.y = this.game.ground.heightAt(a.x, a.z);
  }

  advance(m, dt) {
    const { actor: a, body: b } = m, { ground } = this.game, end = (there) => { a.speed = 0; this.moves.splice(this.moves.indexOf(m), 1); m.done(there); };
    if (Math.abs(a.x - b.x) + Math.abs(a.z - b.z) > 0.02) { b.x = a.x; b.z = a.z; } // somebody moved him
    this.mover = a; // is not in its own way
    const left = moveBody(b, ground, m.x, m.z, m.speed, dt, m.step);
    this.mover = null;
    a.x = b.x; a.z = b.z; a.y = ground.heightAt(b.x, b.z);
    a.heading = a.yaw = b.yaw;
    a.speed = b.speed;
    if (left < 0.13) end(true); else if ((m.time += dt) > m.limit || b.stuck > 1.2) end(false);
    return undefined;
  }
}
