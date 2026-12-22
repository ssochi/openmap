// The stage: fights where they start (docs/daoshi/contract.md, "战斗演出"). fight(spec) finds level ground, puts everybody
// in place, asks the UI for a choice, lets the rules decide (battle/rules.js) and plays what they return.
//
// Everything runs on the clock of the stage: wait() and tween() advance in update(dt) by dt x rate, where rate is the speed
// button x the pace that fits a round into 2.5 s x 6 after a tap. A hit stop holds that clock. An unfinished tween of an
// aborted fight is simply forgotten, so nothing goes on after leave().
//
//   Body   an actor on stage: x, y, z (feet), h and r (height, radius), at home on a station
//   view   what the camera shows: compose(kind) frames bodies, look(kind, seconds) goes there, drift() breathes
import { STATUS } from '../data/elements.js';
import { COLLIDERS } from '../data/places.js';
import { addToTeam, gainXp } from '../team.js';
import { rng } from '../../modeler/math.js';
import { YAO } from '../data/yao.js';
import { act, habit, legal, startBattle } from './rules.js';
import { advice } from './advice.js';
import { covers, finishPlace, findPlace, frame, hides, inPicture, inTheWay, pickView, stations } from './place.js';
import { BattleFx, CAST, LAND, PICTURE, TALISMAN, TINT, aura, drawInAir, pressGrass, ribbon, statusTick } from './fx.js';

const { PI, sin, cos, min, max, hypot, atan2 } = Math, RAD = PI / 180;
const linear = (k) => k, out = (k) => 1 - (1 - k) ** 3, inOut = (k) => k * k * (3 - 2 * k), into = (k) => k * k;
const other = (side) => (side === 'me' ? 'foe' : 'me');

/** Rough seconds of each event at speed 1: rounds that would take longer than ROUND are played faster. */
const SECONDS = { talisman: 0.75, move: 0.85, habit: 0.3, faint: 0.5, tick: 0.25, stunned: 0.4, switch: 0.6, next: 0.6 };
const ROUND = 2.3;
/** Events that belong to the move or talisman before them. */
const PART = new Set(['qi', 'damage', 'heal', 'status', 'statusEnd', 'guard', 'link', 'text', 'faint', 'habit']);
const RUSH = 6;
const PLATE = 0.36; // how far down the picture the plate of the foe and its habit reach on a wide screen (1 top .. -1 bottom)

/**
 * How each of them goes about its plain blow. back: run-up (m) within `wind` s, `dash` s to the other one; rise: height of
 * the leap; up: height it has at the end of the run-up already; side: how far it swings out; hops and hop: small jumps on
 * the way and their height; turn: whole spins; push: how far it knocks the other one (< 0: pulls); slam: the ground shakes.
 */
const STYLE = {
  plain: { back: 0.32, wind: 0.13, dash: 0.13, rise: 0.25 },
  zaobeng: { back: 0.2, wind: 0.17, dash: 0.24, rise: 1.05, slam: true }, // comes down lid first
  weishan: { back: 0.05, wind: 0.18, dash: 0.26, rise: 0.3, up: 0.45, turn: 1, push: 0.8 }, // floats over and slaps with a whirl
  jieke: { back: 0.1, wind: 0.1, dash: 0.3, side: 0.9, hops: 4, hop: 0.07, push: 0.7 }, // sidles up
  wulian: { back: 0.55, wind: 0.2, dash: 0.2 }, // rolls, eyes covered
  dingdang: { back: 0.35, wind: 0.24, dash: 0.15, up: 1.15, push: 0.8 }, // climbs, then drops like a stone
  juedun: { back: 1, wind: 0.32, dash: 0.16, push: 1.9, slam: true, paw: true }, // a long run-up, no brakes
  dengdengta: { back: 0.05, wind: 0.1, dash: 0.28, side: -0.5, hops: 2, hop: 0.14, push: -0.9 }, // hangs on to the sleeve
  dudeng: { back: 0.1, wind: 0.12, dash: 0.32, hops: 3, hop: 0.3 }, // one leg only
  suisui: { back: 0.4, wind: 0.22, dash: 0.2, rise: 0.55, push: 1.4, slam: true },
};
STYLE.zaobeng2 = { ...STYLE.zaobeng, rise: 1.25, push: 1.3 };

class Body {
  constructor(actor, own = false) {
    this.actor = actor;
    this.own = own; // made by the stage, removed by it
    this.x = actor.x; this.z = actor.z; this.y = actor.y;
    this.h = actor.def.height * actor.scale; this.r = actor.def.radius * actor.scale;
    this.home = { x: this.x, z: this.z, yaw: actor.yaw };
    this.lift = 0;
    this.status = null; // element id of a lasting state
    this.held = false; // by a 定身符
    this.tick = 0;
  }
}

export class BattleStage {
  constructor(game) {
    this.game = game;
    this.active = false;
    this.away = new Set(); // actors hidden because they stood before the lens
    this.playing = false; // true while a round is shown: a tap hurries it on
    this.fx = new BattleFx({ scene: game.scene, ground: game.ground, mobile: game.mobile });
    this.fx.warm(); // both programs compile with the rest of the world
    this.press = pressGrass(game.world?.grass);
    this.pressed = { x: 0, z: 0, radius: 1, k: 0, to: 0, dx: 0, dz: 0 };
    this.r = rng('stage');
    this.reset();
    // Bushes are not solid for a walker, but they hide a fighter.
    this.soft = hides(covers(game.map?.scatterer?.instances));
    if (game.actors) game.actors.soft = this.soft; // leaves also keep the sun off (actors.js: fill)
    this.track = (dt) => this.camera(dt);
    const hurry = (e) => { if (this.playing && this.since > 0.12 && !e.target?.closest?.('button')) this.rush = RUSH; };
    globalThis.addEventListener?.('pointerdown', hurry);
    globalThis.addEventListener?.('keydown', (e) => { if (['Space', 'Enter', 'KeyE'].includes(e.code) && !e.repeat) hurry(e); });
  }

  reset() {
    this.waits = []; this.tweens = []; this.bodies = []; this.crowd = [];
    this.me = this.foe = this.hero = this.npc = null;
    this.stop = 0; // s of hit stop left
    this.rush = this.pace = 1;
    this.since = 0;
    this.slips = [];
    this.goal = null; this.kind = null;
    this.cam = { from: [0, 0, 0], at: [0, 0, 1], fov: 50 }; // where it is
    this.old = { from: [0, 0, 0], at: [0, 0, 1], fov: 50 };
    this.k = 1; this.camSeconds = 1;
    this.sway = 0; this.idle = false; this.swayTime = 0; this.punch = 0;
  }

  get speed() { return this.game.ui.battle.speed || 1; }
  get rate() { return this.speed * this.pace * this.rush; }

  // ------------------------------------------------------------------------------------ clock

  wait(seconds) { return new Promise((done) => { this.waits.push({ t: seconds, done }); }); }
  /** fn(eased 0..1) every frame for `seconds`. */
  tween(seconds, fn, ease = inOut) { return new Promise((done) => { this.tweens.push({ t: 0, seconds: max(seconds, 1e-3), fn, ease, done }); }); }

  update(dt) {
    const { game, fx, pressed: g } = this;
    if (g.k !== g.to) { g.k = g.k < g.to ? min(g.to, g.k + dt * 2.6) : max(g.to, g.k - dt * 1.4); this.press(g.x, g.z, g.radius, inOut(g.k), g.dx, g.dz); }
    if (!this.active) { fx.update(dt); return; }
    this.since += dt;
    let step = dt * this.rate;
    if (this.stop > 0) { this.stop -= dt * this.rate; step = 0; }
    for (let i = this.waits.length - 1; i >= 0; i--) if ((this.waits[i].t -= step) <= 0) this.waits.splice(i, 1)[0].done();
    if (step) for (let i = this.tweens.length - 1; i >= 0; i--) {
      const t = this.tweens[i];
      t.t += step;
      t.fn(t.ease(min(1, t.t / t.seconds)));
      if (t.t >= t.seconds) { this.tweens.splice(this.tweens.indexOf(t), 1); t.done(); }
    }
    for (const b of this.bodies) this.place(b, step);
    for (const c of this.crowd) this.shoo(c, dt);
    this.lens(dt);
    fx.update(step);
  }

  /** Writes a body to its actor; the stage is the only one who moves actors during a fight. */
  place(b, step) {
    const a = b.actor, ground = this.game.ground.heightAt(b.x, b.z);
    b.y = ground;
    a.x = b.x; a.z = b.z; a.y = ground + b.lift;
    a.animSpeed = this.stop > 0 || b.held ? 0 : a.anim === 'idle' ? 1 : this.rate;
    if (b.status && b.shown !== false) {
      b.tick -= step;
      if (b.tick <= 0) { b.tick = b.status === 'mu' ? 0.45 : 0.15; statusTick(this.fx, b, b.status); }
    }
  }

  /** Onlookers keep their distance: they trot back to the edge and watch. */
  shoo(c, dt) {
    const a = c.actor, dx = c.x - a.x, dz = c.z - a.z, d = hypot(dx, dz), v = 4 * dt;
    if (d > 0.1) { const k = min(1, v / d); c.px += dx * k; c.pz += dz * k; a.speed = 4; a.heading = atan2(dx, dz); } else { a.speed = 0; a.faceTo(c.cx, c.cz); }
    a.x = c.px; a.z = c.pz; a.y = this.game.ground.heightAt(a.x, a.z);
  }

  // ------------------------------------------------------------------------------------ camera

  /**
   * Frames bodies: 'fight' over the shoulder of the companion, 'wide' with the hero as well, 'me' | 'foe' | 'hero' close,
   * 'pact' the foe and the slip, 'win' hero and companion from the front. UI covers the lower part of the picture.
   */
  compose(kind) {
    const { me, foe, hero, axis, side } = this, aspect = this.game.camera.aspect || 1.6, tall = aspect < 1;
    const yaw = atan2(axis[0], axis[1]), pts = [], fov = tall ? 27 : 29, tanV = Math.tan(((tall ? fov + 12 : fov) / 2) * RAD);
    const floor = (b) => this.game.ground.heightAt(b.home.x, b.home.z); // where they will stand: they may still be on the way
    const add = (b, low = 0, high = 1, pad = 0) => { if (b) { const y = floor(b); pts.push([b.home.x, y + b.h * low, b.home.z], [b.home.x, y + b.h * high + pad, b.home.z]); if (pad) for (const s of [-1, 1]) pts.push([b.home.x + axis[1] * b.r * s, y + b.h * 0.5, b.home.z - axis[0] * b.r * s]); } };
    // Turn away from the axis (the hero stands on the other side), pitch, rectangle: [left, right, bottom, top].
    let turns = tall ? [10, -10, 18, 4, -24] : [26, 34, 16, -20, 42, -34], pitches = tall ? [17, 25, 36] : [10, 17, 28], rect = tall ? [-0.7, 0.7, -0.04, 0.62] : this.game.mobile ? [-0.3, 0.6, -0.08, 0.72] : [-0.62, 0.62, -0.2, 0.7], face = 0; // above the panels
    const see = [];
    if (kind === 'fight') { add(me, 0, 1, 0.12); add(foe, 0, 1, 0.12); } else if (kind === 'wide') { add(me, 0, 1, 0.1); add(foe, 0, 1, 0.1); add(hero, 0.45, 1, 0.05); rect = tall ? [-0.86, 0.86, -0.05, 0.66] : [-0.72, 0.5, -0.24, 0.62]; } else if (kind === 'win') {
      add(hero, 0, 1, 0.1); add(me?.actor.anim === 'down' ? null : me, 0, 1, 0.1); if (foe?.joined) add(foe, 0, 1, 0.1); face = PI; turns = [-20, 20, -45, 45, 0]; pitches = [8, 16, 28]; rect = tall ? [-0.6, 0.6, 0.16, 0.74] : [-0.74, -0.02, -0.4, 0.6]; // the card lies beside them, on phones below
    } else if (kind === 'lost') {
      add(me, 0, 1, 0.1); add(hero, 0, 1, 0.1); face = PI; turns = [-24, 24, -44, 44, 0]; pitches = [9, 17, 28]; rect = tall ? [-0.6, 0.6, 0.16, 0.74] : [-0.74, -0.02, -0.4, 0.6];
    } else {
      const b = kind === 'me' ? me : kind === 'hero' ? hero : foe, s = kind === 'pact' ? 0.3 + b.h * 0.3 : 0.3, y = floor(b);
      pts.push([b.home.x, y - 0.05, b.home.z], [b.home.x, y + b.h + s, b.home.z], [b.home.x + axis[1] * (b.r + s), y + 0.3, b.home.z - axis[0] * (b.r + s)], [b.home.x - axis[1] * (b.r + s), y + 0.3, b.home.z + axis[0] * (b.r + s)]);
      if (kind === 'me' || kind === 'hero') { face = PI; turns = [-38, 38, -60, 60, -20]; } else turns = kind === 'pact' ? [34, 48, -34, 20, -52] : [22, 36, -22, 8, -40];
      pitches = [9, 16, 28]; rect = tall ? [-0.6, 0.6, 0, 0.6] : kind === 'pact' ? [-0.72, 0, -0.3, 0.55] : [-0.4, 0.4, -0.3, 0.55]; // the paper lies on the right, on phones below
    }
    for (const b of kind === 'fight' || kind === 'wide' ? [me, foe] : kind === 'win' || kind === 'lost' ? [hero] : [kind === 'me' ? me : kind === 'hero' ? hero : foe]) see.push([b.home.x, floor(b) + b.h * 0.8, b.home.z]);
    const people = this.onlookers(), spread = tanV * aspect, self = kind === 'fight' ? [{ x: hero.home.x, z: hero.home.z, r: 0.3 }] : [];
    // Neither the hero nor an onlooker may stand in front of the ones the picture is about; an onlooker can leave it, the hero cannot.
    const seen = kind === 'fight' || kind === 'wide' ? [me, foe] : kind === 'win' || kind === 'lost' ? [hero, me] : [kind === 'me' ? me : kind === 'hero' ? hero : foe], stars = seen.filter(Boolean).map((b) => ({ x: b.home.x, z: b.home.z, r: b.r }));
    const best = (turns, plate) => {
      const views = [];
      for (const p of pitches) for (const t of turns) {
        const o = { yaw: yaw + face + side * t * RAD, pitch: p * RAD, tanV, aspect, rect, near: kind === 'fight' ? (tall ? 3.2 : 2.9) : 1.8 };
        let v = frame(pts, o);
        if (plate) { // the plate of the foe lies in the upper left corner: whoever would stand there stands lower
          const [x, y] = inPicture(v, [foe.home.x, floor(foe) + foe.h, foe.home.z], tanV, aspect);
          if (x < -0.28 && y > PLATE) v = frame(pts, { ...o, rect: [rect[0], rect[1], rect[2], PLATE] });
        }
        views.push(v);
      }
      const past = (list) => views.filter((v) => !inTheWay(v, stars, list, spread).length), both = past([...people, ...self]), free = both.length ? both : past(self);
      return pickView(this.game.ground, free.length ? free : views, see, this.soft, spread);
    };
    const both = kind === 'fight' || kind === 'wide';
    let v = best(turns, !tall && both);
    // Nothing is clear, among bamboo for one: nearer although the plate is in the way, then from further round.
    if (v.clear < 0.9 && both) for (const w of [tall ? null : best(turns, false), best([60, -60, 85, -85], false)]) if (w && w.clear > v.clear + 0.05) v = w;
    v.hide = inTheWay(v, stars, people, spread).map((p) => p.actor);
    return { from: v.from, at: v.at, fov, clear: v.clear, hide: v.hide };
  }

  /** Townspeople and props of the story near the circle, who are no part of the fight: { actor, x, z, r }. */
  onlookers() {
    const { at, bodies, game } = this, out = [];
    for (const a of game.actors.list ?? []) if ((a.visible || this.away.has(a)) && a.fade > 0.5 && hypot(a.x - at.x, a.z - at.z) < 14 && !bodies.some((b) => b.actor === a)) out.push({ actor: a, x: a.x, z: a.z, r: a.def.radius * a.scale });
    return out;
  }
  /** Whoever cannot be avoided leaves the picture; the others are back. */
  clear(list = []) {
    for (const a of this.away) if (!list.includes(a)) { a.visible = true; this.away.delete(a); }
    for (const a of list) { a.visible = false; this.away.add(a); }
  }

  /** The camera goes to a view within `seconds` (stage time); `again` keeps the goal fresh after somebody moved. */
  look(kind, seconds = 0.5) {
    this.kind = kind;
    this.aspect = this.game.camera.aspect;
    this.goal = this.compose(kind);
    this.clear(this.goal.hide);
    for (let i = 0; i < 3; i++) { this.old.from[i] = this.cam.from[i]; this.old.at[i] = this.cam.at[i]; }
    this.old.fov = this.cam.fov;
    this.k = 0; this.camSeconds = max(seconds, 1e-3);
  }

  /** Moves the camera of the stage and keeps the effects turned towards it. */
  lens(dt) {
    const { cam, old, goal, game } = this;
    if (goal) {
      if (Math.abs(game.camera.aspect - this.aspect) > 0.02) this.look(this.kind, 0.3); // the phone was turned
      this.k = min(1, this.k + (dt * min(this.rate, 2.5)) / this.camSeconds);
      const k = inOut(this.k);
      for (let i = 0; i < 3; i++) { cam.from[i] = old.from[i] + (this.goal.from[i] - old.from[i]) * k; cam.at[i] = old.at[i] + (this.goal.at[i] - old.at[i]) * k; }
      cam.fov = old.fov + (this.goal.fov - old.fov) * k;
    }
    this.punch *= Math.exp(-dt * 8);
    this.sway += ((this.idle ? 1 : 0) - this.sway) * min(1, dt * 1.5);
    this.swayTime += dt * this.sway;
    const p = game.camera.position, f = this.foe ?? this.hero;
    if (!f) return;
    const m = this.middle ?? f, dx = p.x - m.x, dz = p.z - m.z, l = hypot(dx, dz) || 1, { right, eye } = this.fx;
    right.x = dz / l; right.z = -dx / l;
    const dy = p.y - m.y - 0.5, q = hypot(l, dy);
    eye.x = dx / q; eye.y = dy / q; eye.z = dz / q;
  }

  /** What rig.track() asks for: the view plus the slow drift while the player thinks. */
  camera() {
    const { cam } = this, v = this.view ??= { from: [0, 0, 0], at: [0, 0, 0], fov: 50 };
    const a = sin(this.swayTime * 0.33) * 0.07, c = cos(a), s = sin(a), dx = cam.from[0] - cam.at[0], dz = cam.from[2] - cam.at[2];
    v.from[0] = cam.at[0] + dx * c + dz * s; v.from[2] = cam.at[2] + dz * c - dx * s;
    v.from[1] = max(cam.from[1] + sin(this.swayTime * 0.47) * 0.08, this.game.ground.heightAt(v.from[0], v.from[2]) + 0.4);
    v.at[0] = cam.at[0]; v.at[1] = cam.at[1]; v.at[2] = cam.at[2];
    v.fov = cam.fov - this.punch * 2.2; // a heavy blow pulls the picture in
    return v;
  }

  // ------------------------------------------------------------------------------------ bodies

  body(actor, station, own = false) {
    const b = new Body(actor, own);
    if (station) b.home = station;
    this.bodies.push(b);
    return b;
  }

  drop(b) {
    const i = this.bodies.indexOf(b);
    if (i >= 0) this.bodies.splice(i, 1);
    if (b.own) this.game.actors.remove(b.actor);
  }

  /** Plays an animation for `seconds` of stage time -> Promise. */
  anim(b, name, seconds = Infinity, o) { return b.actor.play(name, { duration: seconds, speed: this.rate, ...o }); }

  /** Moves a body on foot. o: { ease, back: does not turn round, hop } */
  go(b, x, z, seconds, { ease = inOut, back = false, hop = 0, yaw } = {}) {
    const x0 = b.x, z0 = b.z, a = b.actor, d = hypot(x - x0, z - z0);
    if (!back && d > 0.15) a.faceTo(x, z);
    a.speed = back ? 0 : d / seconds;
    return this.tween(seconds, (k) => {
      b.x = x0 + (x - x0) * k; b.z = z0 + (z - z0) * k;
      if (hop) b.lift = hop * Math.abs(sin(k * PI * max(1, Math.round(d / 0.9))));
      if (k >= 1) { a.speed = 0; b.lift = 0; if (yaw !== undefined) a.heading = yaw; }
    }, ease);
  }

  fade(b, to, seconds) { const from = b.actor.fade; return this.tween(seconds, (k) => { b.actor.fade = from + (to - from) * k; }); }
  sfx(name, b, o) { this.game.audio.sfx(name, b ? { x: b.x, y: b.y + 0.5, z: b.z, ...o } : o); }
  /** Tells the UI, which does not hold up the picture. */
  show(e) { this.game.ui.battle.show(e)?.catch?.((error) => console.error(error)); }
  /** Where the numbers of a side belong in the world: over the head of the one in front. */
  locate(side, out = (this.spot ??= { x: 0, y: 0, z: 0 })) {
    const b = this[side];
    if (!b) return null;
    out.x = b.x; out.y = b.y + b.h + 0.2; out.z = b.z;
    return out;
  }
  /** Lets a side line run on; its errors end the fight like any other. */
  aside(promise) { promise.catch((e) => { this.failed ??= e; }); }

  // ------------------------------------------------------------------------------------ the fight

  async fight(spec) {
    const { game } = this, result = { outcome: 'fled', caught: null, report: null };
    if (this.active) return result;
    const mode = game.mode === 'battle' ? 'field' : game.mode;
    this.reset();
    this.active = true;
    this.failed = null;
    this.spec = spec;
    this.wild = spec.actor ? game.wild?.list?.find((w) => w.actor === spec.actor) ?? null : null;
    this.npcHome = null;
    try {
      await this.run(spec, result);
    } catch (e) { this.trouble(e, result); }
    try { await this.leave(spec, result); } catch (e) { this.trouble(e, result); }
    this.clean(result);
    if (game.mode === 'battle' || game.mode === mode) game.setMode(mode);
    game.emit?.('battle', { phase: 'end', outcome: result.outcome, spec });
    return result;
  }

  trouble(e, result) {
    result.error = e;
    if (this.state?.over) result.outcome = this.state.over;
    console.error(e);
    this.game.errors?.push(e);
  }

  async run(spec, result) {
    const { game } = this, { ui } = game, party = game.state?.party ?? [], save = game.state ?? {};
    let team = party.filter((y) => y.hp > 0);
    if (!team.length) { result.outcome = 'lost'; return; }
    game.setMode('battle');
    game.emit?.('battle', { phase: 'start', spec });
    if (spec.choose && team.length > spec.choose) {
      const picked = await ui.pick({ party, count: spec.choose, foe: spec.foe, title: `选 ${spec.choose} 只上场` });
      const list = (picked ?? []).map((i) => party[i]).filter((y) => y?.hp > 0);
      team = list.length ? list : team.slice(0, spec.choose);
    }
    const foes = spec.foe.team, duel = spec.kind === 'duel';
    this.duel = duel;
    this.fought = new Set();
    const state = this.state = startBattle({
      kind: spec.kind ?? 'wild', opening: spec.opening ?? 'normal', sure: !!spec.sure, seed: spec.seed ?? `${foes[0].uid}:${Math.round(game.time * 60)}`,
      me: { team, talismans: save.loadout ?? save.talismans ?? [], paper: save.bag?.paper ?? 0 },
      foe: { name: spec.foe.name, team: foes, talismans: spec.foe.talismans ?? [], ai: spec.foe.ai ?? (duel && this.losses(spec) >= 2 ? 'gentle' : undefined) },
    });
    this.link = { me: null, foe: null };
    for (const y of foes) if (save.seen) save.seen[y.id] = true;
    game.audio.music(spec.music ?? (duel ? 'duel' : 'battle'), { fade: 0.4 });
    await this.enter(spec, state);
    ui.battle.open(state, { foeName: spec.foe.name, canFlee: spec.canFlee !== false, tutorial: spec.tutorial, locate: (side) => this.locate(side) });
    await this.rounds(spec, state);
    result.outcome = state.over;
    if (save.bag) save.bag.paper = state.me.paper;
    await this.finish(spec, state, result, party);
  }

  /** How often in a row the player lost this match: from the third try on the other one goes easier (battle/ai.js: gentle). */
  losses(spec, set) {
    const key = `lost_${spec.foe.npc?.kind ?? spec.foe.name}`, { flags } = this.game.state ?? {};
    if (flags && set !== undefined) { if (set) flags[key] = set; else delete flags[key]; }
    return flags?.[key] ?? 0;
  }

  /** Contact, 0.3 s of held breath, then everybody slides into place while the circle is drawn: 1.3 s in all. */
  async enter(spec, state) {
    const { game, fx } = this, { ground, actors, player } = game, hero = this.hero = this.body(player.actor);
    const wild = spec.actor, npc = spec.foe.npc, face = wild ?? npc;
    for (const side of [state.me, state.foe]) for (const y of side.team) actors.prepare?.(y.id);
    // Ground: what the story gives, else the best circle around the contact.
    const toward = face ? [face.x - hero.x, face.z - hero.z] : [sin(player.actor.yaw), cos(player.actor.yaw)];
    const from = face ? { x: (face.x + hero.x) / 2, z: (face.z + hero.z) / 2 } : { x: hero.x, z: hero.z };
    const place = this.at = spec.place ? finishPlace(ground, { radius: 5, ...spec.place }, toward, this.soft) : findPlace(ground, { ...from, toward, boxes: COLLIDERS, soft: this.soft });
    const s = this.spots = stations(ground, place);
    this.axis = place.axis; this.side = s.side; this.middle = place;
    fx.floor = min(ground.heightAt(s.me.x, s.me.z), ground.heightAt(s.foe.x, s.foe.z), place.y);
    const n = this.slope(place);
    fx.plane.value.x = n[0]; fx.plane.value.y = n[1]; fx.plane.value.z = n[2];
    hero.home = s.hero;

    // The camera starts where it is.
    const { position: c, matrixWorld } = game.camera, d = matrixWorld.elements, reach = hypot(c.x - place.x, c.z - place.z);
    this.cam.from = [c.x, c.y, c.z];
    this.cam.at = [c.x - d[8] * reach, c.y - d[9] * reach, c.z - d[10] * reach];
    this.cam.fov = game.engine?.fov ?? 50;
    game.rig.track(this.track, { seconds: 0 });

    // Held breath.
    if (wild) this.foe = this.body(wild, s.foe);
    this.bodies.forEach((b) => { b.actor.speed = 0; });
    if (wild) wild.faceTo(hero.x, hero.z);
    if (face) player.actor.faceTo(face.x, face.z);
    const hit = { x: from.x, y: ground.heightAt(from.x, from.z) + 0.9, z: from.z };
    this.lens(0);
    fx.ring(hit, 1.5, '#fff6dc', 0.4, 0.8);
    for (let i = 0; i < 7; i++) { const a = (i / 7) * PI * 2 + 0.3, q = (l) => ({ x: hit.x + fx.right.x * cos(a) * l, y: hit.y + sin(a) * l, z: hit.z + fx.right.z * cos(a) * l }); fx.stroke('ink', q(0.7), q(1.2), q(1.8), q(2.5), { width: 0.07, colors: ['#fff1c4', '#ffffff'], glow: 0.7, draw: 0.12, life: 0.32, fade: 0.2 }); }
    this.sfx('bump', hero);
    game.rig.shake?.(0.35);
    const foeActor = this.foe?.actor;
    if (foeActor) this.anim(this.foe, 'alert', 0.45);
    await this.wait(0.28);

    // Slide. The one at the hero's heels, or somebody from behind the hero, runs to the front.
    this.pressed = Object.assign(this.pressed, { x: place.x, z: place.z, radius: place.radius + 0.7, to: 1 });
    this.circle = fx.circle(place, 0.55);
    this.sfx('draw', hero);
    this.watchers(place);
    if (npc) { this.npc = this.body(npc, s.npc); this.npcHome = { x: npc.x, z: npc.z, yaw: npc.yaw }; }
    const first = state.me.team[state.me.active], heel = game.companion?.actor;
    const start = heel && heel.kind === first.id && hypot(heel.x - hero.x, heel.z - hero.z) < 9 ? heel : { x: hero.x - sin(player.actor.yaw) * 1.4, z: hero.z - cos(player.actor.yaw) * 1.4 };
    this.companionShown = game.companion?.visible;
    if (game.companion) game.companion.visible = false;
    this.me = this.bring('me', first, start);
    if (!this.foe) this.foe = this.bring('foe', state.foe.team[state.foe.active], this.npc ?? { x: s.foe.x + place.axis[0], z: s.foe.z + place.axis[1] });
    this.me.shown = this.foe.shown = false;
    this.fought.add(first.uid);
    this.look('fight', 0.85);
    this.pressed.dx = this.goal.from[0] - place.x; this.pressed.dz = this.goal.from[2] - place.z;
    const moves = [this.go(hero, s.hero.x, s.hero.z, 0.5, { yaw: s.hero.yaw })];
    if (this.npc) moves.push(this.go(this.npc, s.npc.x, s.npc.z, 0.5, { yaw: s.npc.yaw }));
    if (wild) moves.push(this.go(this.foe, s.foe.x, s.foe.z, 0.5, { back: true, yaw: s.foe.yaw }).then(() => this.fx.dust(this.foe, 0.6)));
    await this.wait(0.1);
    const lines = spec.foe.lines;
    if (lines?.start) { await Promise.all(moves); await this.wait(0.15); this.idle = true; await this.game.ui.say({ name: spec.foe.name, text: lines.start, side: 'right' }); this.idle = false; }
    // The call.
    moves.push(this.runIn(this.me, hero, 0.5));
    if (!wild) moves.push(this.runIn(this.foe, this.npc, 0.5));
    await Promise.all(moves);
    this.me.shown = this.foe.shown = true;
    if (wild) this.anim(this.foe, 'alert', 0.5);
  }

  /** Normal of the ground of the fight. */
  slope(p) {
    const h = this.game.ground.heightAt, r = p.radius * 0.7, x = (h(p.x - r, p.z) - h(p.x + r, p.z)) / (2 * r), z = (h(p.x, p.z - r) - h(p.x, p.z + r)) / (2 * r), l = hypot(x, 1, z);
    return [x / l, 1 / l, z / l];
  }

  /** A new actor for a yaoguai of a team; it is small until runIn(). */
  bring(side, yao, from) {
    const spot = this.spots[side], y = this.game.ground.heightAt(from.x, from.z);
    const b = this.body(this.game.actors.add(yao.id, { x: from.x, y, z: from.z, yaw: spot.yaw }), spot, true);
    b.actor.fade = 0;
    b.status = this.lasting(yao);
    return b;
  }
  /** What statusTick() draws for the state a yaoguai is in. */
  lasting(yao) { const s = yao.status && STATUS[yao.status.kind]; return s ? (s.good ? 'good' : s.element) : null; }

  /** Called by `owner`, it runs from behind to its station. */
  async runIn(b, owner, seconds) {
    if (owner) { this.anim(owner, 'call', 0.7); this.sfx('step-grass', owner); }
    this.aside(this.fade(b, 1, seconds * 0.35));
    await this.go(b, b.home.x, b.home.z, seconds, { ease: out, hop: 0.18, yaw: b.home.yaw });
    this.fx.dust(b, 0.7);
    this.sfx('land', b);
  }

  /** Wild ones close to the circle step back, and so do townspeople who stand in it. */
  watchers(place) {
    for (const p of this.game.story?.folk?.list ?? []) {
      const a = p.actor, dx = a.x - place.x, dz = a.z - place.z, d = hypot(dx, dz), far = place.radius + 1.6;
      if (!a.visible || p.seat || d > far || a === this.spec.foe.npc || a === this.hero.actor) continue;
      // To the side, away from the hero: neither behind a fighter nor where the lens will be.
      const [ax, az] = place.axis, s = -this.side, x = place.x + az * far * s + ax * 1.5, z = place.z - ax * far * s + az * 1.5, o = { x, z };
      if (this.game.ground.props?.resolve(x, z, o)) { o.x = (o.x + a.x) / 2; o.z = (o.z + a.z) / 2; }
      this.crowd.push({ actor: a, x: o.x, z: o.z, px: a.x, pz: a.z, cx: place.x, cz: place.z, home: [a.x, a.z, a.heading] });
    }
    for (const w of this.game.wild?.list ?? []) {
      const a = w.actor;
      if (!a || a === this.spec.actor) continue;
      const dx = a.x - place.x, dz = a.z - place.z, d = hypot(dx, dz);
      if (d > 11) continue;
      const k = 11.5 / max(d, 0.1), nx = d < 0.1 ? 1 : dx, nz = d < 0.1 ? 0 : dz;
      let x = place.x + nx * k, z = place.z + nz * k;
      const g = this.game.ground, o = { x, z };
      if (g.waterAt(x, z) > g.heightAt(x, z) || g.props?.resolve(x, z, o)) { x = a.x + (o.x - a.x) * 0.5; z = a.z + (o.z - a.z) * 0.5; }
      this.crowd.push({ actor: a, x, z, px: a.x, pz: a.z, cx: place.x, cz: place.z });
    }
  }

  // ------------------------------------------------------------------------------------ rounds

  async rounds(spec, state) {
    const { ui } = this.game;
    while (!state.over) {
      const can = legal(state);
      if (spec.canFlee === false) can.flee = { ...can.flee, ok: false, why: '这一场不能走' };
      if (spec.canCatch === false) can.catch = { ...can.catch, ok: false, why: '现在不是立约的时候' };
      this.idle = true;
      this.moods(state);
      const choice = await ui.battle.choose(state, can);
      this.idle = false;
      if (!choice?.action) throw new Error('battle.choose: no action');
      if (choice.action.type === 'catch') await this.pact(state, choice);
      else await this.play(act(state, choice), state);
      if (this.failed) throw this.failed;
    }
  }

  /** While the player thinks one sees how they feel: tired, cross, shut in the shell, hiding the face. */
  moods(state) {
    for (const side of ['me', 'foe']) {
      const b = this[side], y = state[side].team[state[side].active];
      if (!b || y.hp <= 0) continue;
      b.actor.mood = y.hp < y.maxHp * 0.3 ? 'hurt' : side === 'foe' && (YAO[y.id].temper === 'fierce' || y.status?.kind === '旺') ? 'angry' : 'calm';
      const { kind, on } = habit(state, side), pose = kind === 'egg' && on ? 'guard' : kind === 'shy' && y.status?.kind === '稳' ? 'shy' : null;
      if (pose) b.actor.play(pose, { restart: false }); else if (b.actor.anim === 'guard' || b.actor.anim === 'shy') b.actor.play('idle');
    }
  }

  /** Plays the events of a round. */
  async play(events, state) {
    const total = events.reduce((n, e) => n + (SECONDS[e.type] ?? 0) + (e.kind === 'big' ? 0.35 : 0), 0);
    this.pace = max(1, total / ROUND);
    this.rush = 1; this.since = 0; this.playing = true;
    for (let i = 0; i < events.length; i++) {
      const e = events[i], parts = [];
      if (e.type === 'move' || e.type === 'talisman') while (i + 1 < events.length && PART.has(events[i + 1].type)) parts.push(events[++i]);
      await this.event(e, parts, state);
      if (this.failed) throw this.failed;
    }
    if (!state.over && this.kind !== 'fight') this.look('fight', 0.45);
    for (const b of [this.me, this.foe]) if (b?.held) this.release(b);
    this.playing = false;
    this.rush = this.pace = 1;
  }

  async event(e, parts, state) {
    const b = e.side === 'foe' ? this.foe : this.me;
    switch (e.type) {
      case 'move': return this.move(e, parts);
      case 'talisman': return this.talisman(e, parts);
      case 'switch': case 'next': return this.swap(e, state);
      case 'faint': return this.faint(e);
      case 'stunned': this.show(e); this.fx.stars(b, 5, ['#ffe27a', '#ffffff'], b.h); return this.wait(0.35);
      case 'tick': this.show(e); b.actor.flash = 0.6; this.fx.burst('puff', { x: b.x, y: b.y + b.h * 0.6, z: b.z }, 3, { colors: [TINT[b.status]?.[1] ?? '#ffffff'], size: [0.08, 0.14], life: [0.3, 0.6] }); return this.wait(0.22);
      case 'habit': this.apply(e); return this.wait(0.5);
      case 'catchTry': case 'caught': case 'over': return undefined; // pact() and finish()
      case 'flee': this.show(e); return e.ok && !this.duel ? this.runAway() : undefined;
      default: this.apply(e); return undefined;
    }
  }

  /** What an event changes at once: bubble, state, colour of the last element; the numbers are the UI's. */
  apply(e) {
    const b = e.side === 'foe' ? this.foe : this.me, { fx } = this;
    this.show(e);
    if (e.type === 'status') { const s = STATUS[e.kind]; b.status = s?.good ? 'good' : s?.element ?? null; b.tick = 0; aura(fx, b, s?.element, !!s?.good); } else if (e.type === 'statusEnd') b.status = null;
    else if (e.type === 'link') this.link[e.side] = e.element;
    else if (e.type === 'habit') this.habit(e.kind, b, b === this.foe ? this.me : this.foe);
    else if (e.type === 'heal') { this.sfx('heal', b); fx.stars({ x: b.x, y: b.y + b.h * 0.5, z: b.z }, 6, ['#c8ff9a', '#ffffff'], b.h * 0.5); } else if (e.type === 'guard') { this.sfx('guard', b); if (!this.bubble) TALISMAN.hu(fx, b); }
  }

  /** The habit of b shows. */
  habit(kind, b, o) {
    const { fx } = this, top = { x: b.x, y: b.y + b.h, z: b.z }, mid = { x: b.x, y: b.y + b.h * 0.55, z: b.z };
    if (kind === 'shell') { this.sfx('hit-jin', b, { pitch: 1.5 }); fx.ring(mid, 0.8, '#eaf4ff', 0.4); fx.stars(mid, 5, ['#ffffff', '#cfe8f8'], 0.4); }
    else if (kind === 'grit') { this.sfx('paw', b); for (const s of [-1, 1]) fx.burst('puff', { x: top.x + fx.right.x * 0.25 * s, y: top.y, z: top.z + fx.right.z * 0.25 * s }, 4, { speed: [0.3, 0.8], up: 1.2, spread: 0.05, colors: ['#ffffff', '#f3e7cc'], size: [0.07, 0.12], grow: 2, life: [0.5, 0.8], drag: 1.5 }); }
    else if (kind === 'ember') { this.sfx('hit-huo', b, { gain: 0.5 }); aura(fx, b, 'huo'); }
    else if (kind === 'sprout') { this.sfx('alert', b); fx.burst('leaf', top, 10, { speed: [0.8, 2], up: 1.6, colors: ['#6cc24a', '#dff59a'], size: [0.1, 0.18], life: [0.6, 1.1], drag: 2, gravity: 2.5, spin: 6 }); }
    else if (kind === 'tug' && o) { this.sfx('paw', b); fx.arc('ink', { x: o.x, y: o.y + o.h * 0.6, z: o.z }, mid, { lift: 0.5, side: 0.4, width: 0.09, colors: ['#2f9c8e', '#c9fff4'], glow: 0.6, draw: 0.2, life: 0.5, fade: 0.25 }); }
  }

  /** Effects close to the lens would fill the picture: smaller there. */
  size(b) { const p = this.game.camera.position; return min(1, max(0.45, hypot(p.x - b.x, p.y - b.y, p.z - b.z) / 8)); }

  /** A blow arrives: flash, hit stop, knock back, the numbers of `parts`. k: weight of the move. */
  land(to, element, parts, k, push = 1) {
    const hit = parts.find((p) => p.type === 'damage'), { fx, axis } = this, sign = to === this.foe ? 1 : -1;
    LAND[element ?? 'none'](fx, to, k * (hit?.effect > 1 ? 1.2 : hit?.effect < 1 ? 0.8 : 1) * this.size(to));
    if (hit) {
      const heavy = hit.amount > hit.maxHp * 0.3 || hit.effect > 1 || k > 1.2, far = push * (heavy ? 0.6 : 0.3) * (hit.guarded ? 0.3 : 1), h = to.home;
      to.actor.flash = 1;
      if (hit.hp > 0) this.anim(to, hit.guarded ? 'guard' : 'hurt', 0.42);
      this.stop = heavy ? 0.1 : 0.06;
      this.punch = max(this.punch, heavy ? 1 : 0.4);
      this.game.rig.shake?.(heavy ? 0.9 : 0.35);
      this.aside(this.tween(0.42, (q) => { const d = far * (q < 0.25 ? out(q / 0.25) : 1 - inOut((q - 0.25) / 0.75)); to.x = h.x + axis[0] * sign * d; to.z = h.z + axis[1] * sign * d; }, linear));
      if (hit.guarded) fx.speck('bubble', to.x, to.y + to.h * 0.5, to.z, 0, 0, 0, { life: 0.4, size: to.h * 0.55 + 0.3, end: to.h * 0.55 + 0.42, color: '#fff0b8', glow: 0.8, floor: -1e3 });
      this.sfx(element ? `hit-${element}` : 'hit', to);
    }
    for (const p of parts) if (p.type !== 'faint') this.apply(p);
  }

  async move(e, parts) {
    const a = e.side === 'foe' ? this.foe : this.me, b = e.side === 'foe' ? this.me : this.foe, { fx, axis } = this;
    const el = e.element ?? null, fed = parts.some((p) => p.type === 'damage' && p.link), last = parts.some((p) => p.type === 'faint'), sign = a === this.me ? 1 : -1, home = a.home;
    this.show(e);
    if (fed) { ribbon(fx, a, b, this.link[e.side], el); await this.wait(0.16); }
    if (e.kind === 'hit') {
      const { back, wind, dash, rise = 0, up = 0, side = 0, hops = 0, hop = 0, turn = 0, push = 1, slam = false, paw = false } = STYLE[a.actor.kind] ?? STYLE.plain;
      if (paw) { this.anim(a, 'paw', 0.2); this.sfx('paw', a); await this.wait(0.2); }
      this.anim(a, 'attack', (wind + dash) / 0.45); // the blow lands at 0.45 of it (models/yao/motion.js: STRIKE)
      await this.tween(wind, (k) => { a.x = home.x - axis[0] * sign * back * k; a.z = home.z - axis[1] * sign * back * k; a.lift = up * k; }, out);
      fx.dust(a, slam ? 0.9 : 0.5);
      const x0 = a.x, z0 = a.z, reach = a.r + b.r + 0.12, x1 = b.home.x - axis[0] * sign * reach, z1 = b.home.z - axis[1] * sign * reach;
      await this.tween(dash, (k) => {
        const w = side * sin(k * PI) * sign;
        a.x = x0 + (x1 - x0) * k + axis[1] * w; a.z = z0 + (z1 - z0) * k - axis[0] * w;
        a.lift = rise * sin(k * PI) + up * (1 - k * k) + hop * Math.abs(sin(k * PI * hops));
        if (turn) a.actor.yaw = a.actor.heading = home.yaw + k * PI * 2 * turn;
      }, hops || turn ? linear : into);
      if (slam) { fx.shock(b, 1.5, '#f0cf8e', 0.4, 0.3); fx.dust(b, 1.2); }
      this.land(b, el, parts, slam ? 1 : 0.8, push);
      this.aside(this.wait(0.1).then(() => this.go(a, home.x, home.z, 0.3, { ease: out, back: true, hop: 0.2, yaw: home.yaw })));
      await this.wait(0.34);
    } else if (e.kind === 'change') {
      this.anim(a, 'cast', 0.6);
      await this.wait(0.14);
      const own = !parts.some((p) => p.type === 'status' && p.side !== e.side);
      aura(fx, own ? a : b, el ?? 'none', own);
      this.sfx('heal', a, { pitch: 1.2 });
      await this.wait(0.22);
      parts.forEach((p) => this.apply(p));
      await this.wait(0.26);
    } else {
      const big = e.kind === 'big', full = big && (last || !(this.seenBig ??= new Set()).has(e.id));
      if (big) this.seenBig?.add(e.id);
      // Ours is seen from the front: that is a cut, a swing around it would only show grass.
      const glide = a === this.me ? 0 : 0.22;
      if (full) { this.look(a === this.me ? 'me' : 'foe', glide); aura(fx, a, el); }
      const gather = full ? 0.42 : big ? 0.3 : 0.24; // lets go in the middle of the animation (models/yao/motion.js: RELEASE)
      this.anim(a, 'cast', gather * 2);
      await this.wait(gather);
      if (full) this.look('fight', glide);
      const T = CAST[el ?? 'none'](fx, a, b, big);
      this.sfx(el ? `hit-${el}` : 'hit', a, { gain: 0.35, pitch: 1.3 });
      await this.wait(T);
      this.land(b, el, parts, big ? 1.4 : 0.9);
      await this.wait(big ? 0.4 : 0.32);
    }
    if (parts.some((p) => p.type === 'habit')) await this.wait(0.3); // time to read what it did
    const faint = parts.find((p) => p.type === 'faint');
    if (faint) await this.faint(faint);
  }

  async faint(e) {
    const b = e.side === 'foe' ? this.foe : this.me;
    this.show(e);
    b.status = null; b.held = false;
    b.actor.mood = 'closed';
    this.anim(b, 'down');
    this.sfx('faint', b);
    this.fx.dust(b, 1.2);
    await this.wait(0.5);
    this.fx.speck('puff', b.x, b.y + b.h, b.z, 0.15, 0.5, 0, { life: 0.9, size: 0.08, end: 0.2, color: '#ffffff' }); // a sigh
  }

  /** The one in front goes back to its owner, the next one runs in. */
  async swap(e, state) {
    const side = e.side, old = this[side], owner = side === 'me' ? this.hero : this.npc, yao = state[side].team[e.index];
    this.show(e);
    if (old) {
      old.status = null;
      const p = owner ?? { x: old.home.x, z: old.home.z };
      if (e.type === 'switch') this.aside(this.go(old, p.x, p.z, 0.32, { ease: into, hop: 0.15 }));
      else this.fx.dust(old, 1);
      this.aside(this.fade(old, 0, 0.3).then(() => this.drop(old)));
      await this.wait(0.14);
    }
    const from = owner ? { x: owner.x - sin(owner.actor.yaw) * 0.8, z: owner.z - cos(owner.actor.yaw) * 0.8 } : this.spots[side];
    const b = this[side] = this.bring(side, yao, from);
    if (side === 'me') this.fought.add(yao.uid);
    await this.runIn(b, owner, 0.42);
  }

  // ------------------------------------------------------------------------------------ talismans

  /** The slip goes from the hand of `owner` to `to`, as a glowing stroke with the paper at its head. */
  async throwSlip(owner, to, picture, color) {
    const { fx } = this, y = owner.actor.yaw, a = { x: owner.x + sin(y) * 0.5, y: owner.y + owner.h * 0.72, z: owner.z + cos(y) * 0.5 }, b = { x: to.x, y: to.y + to.h * 0.75, z: to.z };
    const slip = fx.slip({ picture, glow: 0.5 }), { right } = fx;
    this.slips.push(slip);
    fx.arc('ink', a, b, { lift: 0.8, side: 0.4, width: 0.09, colors: [color, '#fffbe0'], glow: 0.6, draw: 0.3, life: 0.55, fade: 0.3 });
    const l = hypot(b.x - a.x, b.z - a.z) || 1, sx = ((b.z - a.z) / l) * 0.4, sz = (-(b.x - a.x) / l) * 0.4;
    await this.tween(0.27, (k) => {
      const i = 3 * k * (1 - k);
      slip.set(a.x + (b.x - a.x) * k + sx * i, a.y + (b.y - a.y) * k + 0.8 * i, a.z + (b.z - a.z) * k + sz * i, { size: 0.42, roll: 0.9 * sin(k * 7), dx: right.x, dz: right.z });
    }, linear);
    return slip;
  }

  async talisman(e, parts) {
    const mine = e.side === 'me', owner = (mine ? this.hero : this.npc) ?? this[e.side], self = this[e.side], target = e.id === 'lei' || e.id === 'ding' ? this[other(e.side)] : self, { fx } = this;
    const el = parts.find((p) => p.type === 'link')?.element ?? 'mu', color = e.id === 'yin' ? TINT[el][1] : { hu: '#ffdf8a', lei: '#a9c6ff', ding: '#ffc93c', chun: '#b6ec84' }[e.id];
    this.show(e);
    if (mine) this.look('wide', 0.3);
    this.anim(owner, 'draw', 0.42);
    this.sfx('draw', owner);
    drawInAir(fx, owner, owner.actor.yaw, color);
    await this.wait(0.3);
    const slip = await this.throwSlip(owner, target, PICTURE[e.id], color);
    this.bubble = e.id === 'hu';
    TALISMAN[e.id](fx, target, el);
    this.sfx('stamp', target);
    const hit = parts.find((p) => p.type === 'damage');
    if (hit) {
      target.actor.flash = 1;
      this.stop = 0.05;
      this.game.rig.shake?.(0.8);
      if (hit.hp > 0) this.anim(target, 'hurt', 0.4);
      this.sfx('hit', target);
    }
    for (const p of parts) if (p.type !== 'faint') this.apply(p);
    this.bubble = false;
    if (e.id === 'ding') { target.held = true; target.slip = slip; slip.set(target.x + fx.eye.x * target.r, target.y + target.h * 0.8, target.z + fx.eye.z * target.r, { size: 0.4, roll: 0.12, dx: fx.right.x, dz: fx.right.z }); } else slip.drop(0.12);
    if (mine) this.look('fight', 0.35);
    await this.wait(0.2);
    const faint = parts.find((p) => p.type === 'faint');
    if (faint) await this.faint(faint);
  }

  release(b) { b.held = false; b.slip?.drop(0.25); b.slip = null; }

  // ------------------------------------------------------------------------------------ the pact

  /** Draw, set the seal, the slip drifts over, the other one sniffs, thinks and decides. */
  async pact(state, choice) {
    const { fx, hero, foe } = this, { ui } = this.game;
    this.look('pact', 0.5);
    this.me.shown = foe.shown = false; // vines and flames would stay behind when they move
    this.anim(hero, 'draw');
    this.sfx('draw', hero);
    foe.actor.look.pitch = 0;
    let scribble = true;
    const strokes = () => { if (!scribble) return; drawInAir(fx, hero, hero.actor.yaw); this.wait(0.9).then(strokes); };
    strokes();
    const drawn = await ui.battle.trace({ chance: legal(state).catch.chance });
    scribble = false;
    const events = act(state, { ...choice, action: { type: 'catch', grade: drawn?.grade ?? 'ok' } }), tried = events.find((e) => e.type === 'catchTry');
    if (!tried) { this.me.shown = foe.shown = true; return this.play(events, state); } // the rules turned it into something else
    this.rush = this.pace = 1; this.since = 0; this.playing = true;
    this.anim(hero, 'stamp', 0.45);
    this.sfx('stamp', hero);
    for (const e of events.slice(0, events.indexOf(tried) + 1)) this.show(e);
    await this.wait(0.22);

    // Drifts over like a leaf: no throw.
    const y0 = hero.actor.yaw, a = { x: hero.x + sin(y0) * 0.55, y: hero.y + hero.h * 0.72, z: hero.z + cos(y0) * 0.55 };
    const back = -1, b = { x: foe.x + this.axis[0] * back * (foe.r + 0.42), y: foe.y + foe.h * 0.62 + 0.16, z: foe.z + this.axis[1] * back * (foe.r + 0.42) };
    const slip = fx.slip({ picture: PICTURE.pact, glow: 0 }), o = { size: 0.5, roll: 0, dx: 1, dz: 0 };
    this.slips.push(slip);
    const hold = (x, y, z, roll) => { o.roll = roll; o.dx = fx.right.x; o.dz = fx.right.z; slip.set(x, y, z, o); };
    foe.actor.faceTo(hero.x, hero.z);
    await this.tween(0.75, (k) => {
      const w = sin(k * PI * 2.5) * (1 - k);
      hold(a.x + (b.x - a.x) * k + this.axis[1] * w * 0.5, a.y + (b.y - a.y) * k + 0.75 * sin(k * PI), a.z + (b.z - a.z) * k - this.axis[0] * w * 0.5, w * 0.7);
      if (this.r() < 0.3) fx.speck('star', slip.x, slip.y, slip.z, 0, -0.2, 0, { life: 0.5, size: 0.08, color: '#ffe59a', glow: 0.7, floor: -1e3 });
    }, inOut);

    // Sniffs, thinks: the longer, the less sure it is.
    const think = min(1.5, 0.45 + 0.9 * (1 - tried.chance) + 0.2 * this.r());
    foe.actor.look.pitch = 0.25;
    this.sfx('paw', foe, { gain: 0.3, pitch: 1.6 });
    ui.anchor?.('stage:pact', { x: foe.x, y: foe.y + foe.h + 0.35, z: foe.z }, { icon: '…' });
    await this.tween(think, (k) => {
      const t = k * think, s = sin(t * 11) * max(0, 1 - t * 1.4), lean = min(1, k * 4) * 0.14;
      foe.x = foe.home.x - this.axis[0] * (lean + 0.03 * s); foe.z = foe.home.z - this.axis[1] * (lean + 0.03 * s);
      foe.actor.look.yaw = 0.3 * sin(t * 5);
      hold(b.x, b.y + 0.04 * sin(t * 6), b.z, 0.1 * sin(t * 4));
    }, linear);
    ui.unanchor?.('stage:pact');
    foe.actor.look.yaw = foe.actor.look.pitch = 0;
    if (tried.ok) await this.agreed(foe, hero, slip, b, hold);
    else await this.declined(foe, slip, b);
    this.playing = false;
    const rest = events.slice(events.indexOf(tried) + 1).filter((e) => e.type !== 'caught' && e.type !== 'over');
    for (const e of events) if (e.type === 'caught') this.show(e);
    if (!tried.ok) { this.me.shown = foe.shown = true; this.look('fight', 0.35); }
    if (rest.length) await this.play(rest, state);
  }

  async agreed(foe, hero, slip, b, hold) {
    const { fx } = this;
    this.anim(foe, 'bite', 0.5);
    await this.wait(0.2);
    // Its half is gone; ours comes back.
    slip.tear(1);
    this.sfx('bite', foe);
    this.stop = 0.05;
    fx.burst('scrap', b, 9, { speed: [0.6, 1.8], up: 1, colors: ['#f6d77a', '#fff0c0'], size: [0.04, 0.08], life: [0.5, 0.9], gravity: 4, drag: 1.5, spin: 6 });
    fx.ring(b, 0.55, '#ffe59a', 0.4, 0.4);
    fx.stars(b, 8, ['#ffe59a', '#ffffff'], 0.4);
    foe.actor.mood = 'happy';
    foe.status = null;
    await this.wait(0.22);
    this.sfx('caught', foe);
    // Its place is on the free side of the hero, where it hides nobody.
    const [ax, az] = this.axis, beside = hero.r + foe.r + 0.45;
    foe.home = { x: hero.home.x + az * beside * this.side + ax * 0.35, z: hero.home.z - ax * beside * this.side + az * 0.35, yaw: hero.home.yaw };
    foe.joined = true;
    this.cheer(false);
    const h = { x: hero.x, y: hero.y + hero.h * 0.72, z: hero.z }, hearts = (n) => fx.emit(0.5, n, () => fx.speck('heart', foe.x + (fx.r() - 0.5) * 0.4, foe.y + foe.h + 0.1, foe.z + (fx.r() - 0.5) * 0.4, 0, 0.8, 0, { life: 0.9, size: 0.12, end: 0.16, color: '#ff8f9c', glow: 0.25, drag: 1 }));
    this.aside(this.tween(0.6, (k) => { hold(b.x + (h.x - b.x) * k, b.y + (h.y - b.y) * k + 0.6 * sin(k * PI), b.z + (h.z - b.z) * k, sin(k * 9) * 0.4); }, inOut).then(() => { slip.drop(0.2); fx.stars(h, 5); }));
    // Hops over and once around the hero.
    const start = atan2(foe.x - hero.x, foe.z - hero.z), end = atan2(foe.home.x - hero.x, foe.home.z - hero.z), turn = atan2(sin(end - start), cos(end - start)), lap = turn + (turn < 0 ? -1 : 1) * PI * 2, far = hypot(foe.x - hero.x, foe.z - hero.z), R = hypot(foe.home.x - hero.x, foe.home.z - hero.z);
    foe.actor.speed = 4;
    hearts(3);
    await this.tween(0.4, (k) => { const d = far + (R - far) * k; foe.x = hero.x + sin(start) * d; foe.z = hero.z + cos(start) * d; foe.actor.faceTo(hero.x, hero.z); foe.lift = 0.3 * Math.abs(sin(k * PI * 2)); }, linear);
    this.anim(hero, 'cheer', 1.1);
    hero.actor.mood = 'happy';
    await this.tween(1.1, (k) => { const w = start + k * lap; foe.x = hero.x + sin(w) * R; foe.z = hero.z + cos(w) * R; foe.actor.heading = w + (PI / 2) * (turn < 0 ? -1 : 1); foe.lift = 0.32 * Math.abs(sin(k * PI * 4)); }, linear);
    foe.actor.speed = 0; foe.lift = 0;
    foe.actor.faceTo(this.cam.from[0], this.cam.from[2]);
    hearts(4);
    this.anim(foe, 'happy');
  }

  /** A cut to the front: the hero with the companion at the side; `pose`: both rejoice. */
  cheer(pose) {
    const { hero, me, side, axis: [ax, az] } = this, h = hero.home;
    if (me && me.actor.anim !== 'down') { const d = 0.55 + me.r; me.home = { x: h.x - az * side * d + ax * 0.35, z: h.z + ax * side * d + az * 0.35, yaw: h.yaw }; me.x = me.home.x; me.z = me.home.z; me.status = null; }
    this.look('win', 0);
    this.lens(1e-3);
    const [x, , z] = this.goal.from;
    for (const b of [hero, me]) if (b) { b.actor.faceTo(x, z); b.actor.yaw = b.actor.heading; b.actor.mood = 'happy'; if (pose) this.anim(b, b === hero ? 'cheer' : 'happy'); }
  }

  async declined(foe, slip, b) {
    const { fx } = this, yaw = foe.actor.heading;
    this.sfx('fail', foe);
    foe.actor.mood = 'angry';
    const { no } = YAO[foe.actor.kind] ?? {};
    if (no) this.show({ type: 'text', side: 'foe', text: no[Math.floor(this.r() * no.length)] });
    await this.tween(0.5, (k) => { foe.actor.yaw = foe.actor.heading = yaw + sin(k * PI * 5) * 0.4 * (1 - k); }, linear);
    foe.actor.heading = foe.home.yaw;
    slip.drop(0.25);
    fx.burst('scrap', b, 10, { speed: [0.5, 1.6], up: 1.2, colors: ['#f6d77a', '#e8c25a'], size: [0.04, 0.09], life: [0.6, 1], gravity: 4, drag: 1.5, spin: 6 });
    fx.dust(foe, 0.7);
    await this.go(foe, foe.home.x, foe.home.z, 0.2, { back: true, hop: 0.2, yaw: foe.home.yaw });
    await this.wait(0.5); // time to read what it thinks of the slip
    foe.actor.mood = 'calm';
  }

  // ------------------------------------------------------------------------------------ the end

  async runAway() {
    const { hero, me, axis } = this;
    this.sfx('jump', hero);
    this.fx.dust(hero, 1);
    if (me) this.aside(this.go(me, hero.home.x + axis[0] * 0.4, hero.home.z + axis[1] * 0.4, 0.4, { hop: 0.2 }));
    const x = hero.x - axis[0] * 1.4, z = hero.z - axis[1] * 1.4, o = { x, z }, { ground } = this.game;
    if (!ground.props?.resolve(x, z, o) && ground.waterAt(x, z) < ground.heightAt(x, z)) this.aside(this.go(hero, x, z, 0.45));
    await this.wait(0.45);
  }

  async finish(spec, state, result, party) {
    const { game, fx, hero, me } = this, { ui } = game, outcome = state.over, lines = spec.foe.lines ?? {}, won = outcome === 'win' || outcome === 'caught';
    if (outcome === 'fled') { for (const y of party) y.status = null; return; }
    if (won) {
      hero.actor.mood = 'happy';
      if (outcome === 'win') {
        this.cheer(true);
        fx.stars({ x: hero.x, y: hero.y + 1.6, z: hero.z }, 12, ['#ffe59a', '#ffffff', '#ffb0a0'], 0.8);
        await this.wait(this.duel ? 0.9 : 0.6);
      }
    } else {
      this.look('lost', 0);
      hero.actor.mood = 'sad';
      this.anim(hero, 'sad');
      await this.wait(0.8);
    }
    for (const y of party) y.status = null;
    const report = result.report = { xp: [], fought: [...this.fought], place: null };
    if (won) {
      const foes = outcome === 'caught' ? [state.foe.team[state.foe.active]] : state.foe.team;
      report.xp = gainXp(party, foes, { fought: party.map((y, i) => (this.fought.has(y.uid) ? i : -1)).filter((i) => i >= 0), kind: spec.kind ?? 'wild', flags: game.state.flags });
      if (outcome === 'caught') { result.caught = foes[0]; report.place = addToTeam(game.state, foes[0]); }
      if (report.xp.some((x) => x.to > x.from)) { this.sfx('levelup', hero); if (me) fx.after(0.15, () => aura(fx, me, 'huo')); }
    }
    if (this.duel) this.losses(spec, won ? 0 : this.losses(spec) + 1);
    const said = outcome === 'win' ? lines.win : lines.lose;
    if (this.duel && said) { this.idle = true; ui.battle.close(); await ui.say({ name: spec.foe.name, text: said, side: 'right' }); }
    this.idle = true;
    await ui.battle.result({ outcome, xp: report.xp, caught: result.caught && { yao: result.caught, place: report.place }, seal: null, tip: won ? null : advice(state, party) });
    this.idle = false;
  }

  /** Back to the field: the camera first, then whoever does not belong there leaves. */
  async leave(spec, result) {
    const { game, npc, foe } = this;
    this.rush = this.pace = 1; this.playing = false; this.stop = 0;
    this.pressed.to = 0;
    game.ui.battle.close();
    game.ui.unanchor?.('stage:pact');
    this.circle?.fade(0.5);
    for (const b of this.bodies) { b.status = null; b.held = false; }
    const parts = [];
    if (npc && this.npcHome) parts.push(this.go(npc, this.npcHome.x, this.npcHome.z, 0.6, { yaw: this.npcHome.yaw }));
    if (result.outcome === 'caught' && foe) { this.fx.dust(foe, 0.8); parts.push(this.fade(foe, 0, 0.3)); }
    if (foe?.own) parts.push(this.fade(foe, 0, 0.3));
    this.goal = null; // the rig leads from here
    // After the front view a cut, as the card closes; else a glide. Either way it looks where the fight was.
    const yaw = this.axis ? atan2(this.axis[0], this.axis[1]) : undefined, front = this.kind === 'win';
    if (this.hero && yaw !== undefined) { this.hero.actor.heading = yaw; if (front) this.hero.actor.yaw = yaw; this.hero.actor.play('idle'); }
    if (front && this.me) { this.me.x = this.hero.x + this.axis[1] * this.side * 1.2; this.me.z = this.hero.z - this.axis[0] * this.side * 1.2; this.me.actor.heading = yaw; }
    game.rig.release(front ? 0 : 0.7, { yaw });
    if (parts.length) await Promise.all(parts);
    else if (this.bodies.length) await this.wait(0.2);
  }

  /** Never throws and never waits: whatever happened, the field is as it should be. */
  clean(result) {
    this.clear();
    for (const { actor: a, home } of this.crowd) if (home) { [a.x, a.z, a.heading] = home; a.speed = 0; a.y = this.game.ground.heightAt(a.x, a.z); }
    const { game, wild, me, hero, npc } = this, safe = (fn) => { try { fn(); } catch (e) { console.error(e); game.errors?.push(e); } };
    this.active = false;
    this.playing = false;
    this.pressed.to = 0;
    safe(() => { for (const s of this.slips) s.drop(0.1); this.circle?.fade(0.4); this.circle = null; });
    safe(() => game.ui.battle.close());
    safe(() => { if (game.rig.busy) game.rig.release(0.7); });
    safe(() => {
      const heel = game.companion;
      if (!heel) return;
      if (this.companionShown !== undefined) heel.visible = this.companionShown;
      if (heel.actor && me) { heel.actor.x = me.x; heel.actor.z = me.z; heel.actor.yaw = heel.actor.heading = me.actor.yaw; if ('size' in heel) heel.size = 1; }
      if (result.caught) heel.refresh?.();
    });
    for (const b of [...this.bodies]) safe(() => { const a = b.actor; a.speed = 0; a.fade = 1; a.mood = 'calm'; a.animSpeed = 1; a.look.yaw = a.look.pitch = 0; a.y = game.ground.heightAt(a.x, a.z); if (b.own || b === hero || b === npc) a.play('idle'); if (b.own) game.actors.remove(a); });
    safe(() => {
      if (!wild) { if (this.spec.actor && (result.outcome === 'win' || result.outcome === 'caught')) game.actors.remove(this.spec.actor); return; }
      if (result.outcome === 'caught') game.wild.remove(wild, { seconds: 0 });
      else if (result.outcome === 'win') game.wild.remove(wild, { seconds: 1.2 });
      else { wild.actor.play('idle'); game.wild.release(wild); }
    });
    this.reset();
    this.state = null;
  }
}
