// The wild yaoguai the player sees: draws wildSim.js with actors, marks over their heads and sounds.
import { actorDef } from '../actors.js';
import { Puffs } from './puffs.js';
import { clamp, damp, wrap } from './steer.js';
import { WildSim } from './wildSim.js';

const AFTER = 4; // s after a talk or battle in which nobody attacks
const LOST = 0.6; // s back in the field until a yaoguai nobody took care of goes home

export class Wild {
  constructor(game) {
    this.game = game;
    /** Set by the story: (w, 'normal' | 'ambush' | 'chased'). */
    this.onContact = null;
    game.puffs ??= game.scene ? new Puffs(game.scene) : null;
    const far = 90 * (game.mobile ? 0.75 : 1);
    const sim = this.sim = new WildSim({
      ground: game.ground, seed: `wild:${game.state?.time ?? 0}`, max: game.mobile ? 8 : 14, radius: far * 0.86, density: game.mobile ? 1.45 : 1.75,
      bodyRadius: (id) => actorDef(id)?.radius ?? 0.35, seen: (x, z) => this.seen(x, z),
    });
    this.hero = { x: 0, y: 0, z: 0, vx: 0, vz: 0, speed: 0, run: false, level: 5, active: false, battle: false };
    this.marks = new Set(); // anchors that are shown
    this.field = 0; // s in the field since the last talk or battle
    sim.onContact = (w, opening) => { this.unmark(w); this.onContact?.(w, opening); };
    sim.onBump = (w) => { game.audio.sfx('bump', w); w.actor && (w.actor.flash = 0.6); game.puffs?.dust(w.x, w.y, w.z, 5, 'earth'); };
    sim.onWarn = (w) => { game.audio.sfx('alert', w); game.audio.sfx('paw', w); };
    sim.onCharge = (w) => game.audio.sfx('paw', w);
    sim.onGiveUp = (w) => game.puffs?.dust(w.x, w.y, w.z, 4, 'earth');
    sim.onGone = (w) => { this.unmark(w); if (w.actor) game.actors.remove(w.actor); w.actor = null; };
    game.on?.('mode', ({ mode, from }) => { if (mode === 'field') { this.field = 0; if (from !== 'menu') sim.quiet = AFTER; } });
  }

  get list() { return this.sim.list; }
  get enabled() { return this.sim.enabled; }
  set enabled(on) { this.sim.enabled = !!on; }
  /** The yaoguai that runs after the hero, or null. */
  get chaser() { return this.sim.chaser?.state === 'charge' ? this.sim.chaser : null; }

  spawn(o) { const w = this.sim.spawn(o); this.dress(w); return w; }
  remove(w, o) { this.sim.remove(w, o); }
  release(w) { this.adopt(w); if (w.actor) { w.actor.play('idle'); w.actor.mood = 'calm'; } this.sim.release(w); }
  calm(id) { this.sim.calm(id); }
  moved() { this.sim.moved(); }
  heard(x, z) { this.sim.heard(x, z); }

  /** Roughly inside the picture? */
  seen(x, z) {
    const { camera } = this.game, e = camera.matrixWorld.elements, dx = x - e[12], dz = z - e[14], d = Math.hypot(dx, dz);
    const half = Math.atan(Math.tan((camera.fov * Math.PI) / 360) * Math.max(camera.aspect, 0.6)) + 0.15;
    return d < 5 || (-(dx * e[8] + dz * e[10]) / d) / (Math.hypot(e[8], e[10]) || 1) > Math.cos(half);
  }

  update(dt) {
    const { game, sim, hero } = this, { player, state } = game, s = player.state, field = game.mode === 'field';
    this.field += field ? dt : 0;
    hero.x = player.x; hero.y = player.y; hero.z = player.z;
    hero.vx = s?.vx ?? 0; hero.vz = s?.vz ?? 0;
    hero.speed = player.speed; hero.run = player.running; hero.ride = !!game.ride?.kind && player.speed > 4;
    hero.active = field && player.control !== false && game.ready !== false;
    hero.battle = game.mode === 'battle';
    const lead = state?.party?.find((y) => y.hp > 0) ?? state?.party?.[0];
    hero.level = lead?.level ?? 5;
    sim.hour = game.hour;
    if (field && this.field > LOST) for (const w of sim.list) if (w.state === 'fight') this.release(w);
    for (const w of sim.list) if (w.actor && (w.actor.x !== w.wx || w.actor.z !== w.wz)) this.adopt(w);
    if (game.mode !== 'title' && game.mode !== 'loading') sim.update(dt, hero);
    for (const w of sim.list) this.draw(w, dt);
    game.puffs?.update(dt);
  }

  /** The stage or a story moved the actor: the simulation goes on from there. */
  adopt(w) {
    const { actor: a } = w;
    if (!a) return;
    w.x = w.wx = a.x; w.z = w.wz = a.z; w.y = a.y; w.yaw = a.yaw;
  }

  dress(w) {
    const { actors } = this.game;
    w.actor = actors.add(w.species, { x: w.x, y: w.y, z: w.z, yaw: w.yaw });
    w.wx = w.x; w.wz = w.z;
    w.actor.fade = w.fade;
    w.shown = 'idle';
    w.glance = w.id * 1.7;
  }

  draw(w, dt) {
    if (!w.actor) this.dress(w);
    const a = w.actor, { hero, game } = this;
    if (w.fade !== w.faded) a.fade = w.faded = w.fade;
    if (w.state === 'fight') return;
    if (w.anim !== w.shown) { w.shown = w.anim; a.play(w.anim); }
    a.mood = w.mood;
    a.x = w.wx = w.x; a.z = w.wz = w.z; a.y = w.y + (w.leap > 0 ? Math.sin((1 - w.leap) * Math.PI) * 0.45 : 0);
    a.heading = a.yaw = w.yaw;
    a.speed = w.speed;
    // Eyes: on the hero, or round about.
    const dx = hero.x - w.x, dz = hero.z - w.z, d = Math.sqrt(dx * dx + dz * dz), off = wrap(Math.atan2(dx, dz) - w.yaw);
    let yaw = 0, pitch = 0;
    if ((w.watch || d < 6) && w.anim !== 'sleep' && w.anim !== 'eat' && Math.abs(off) < 1.9) { yaw = clamp(off, -1, 1); pitch = clamp((hero.y + 1.2 - w.y - 0.4) / Math.max(d, 1), -0.3, 0.6); } else if (w.anim === 'idle') yaw = Math.sin((w.glance += dt) * 0.6) * Math.sin(w.glance * 0.23) * 0.7;
    a.look.yaw += (yaw - a.look.yaw) * damp(dt, 0.18);
    a.look.pitch += (pitch - a.look.pitch) * damp(dt, 0.18);
    if (w.state === 'charge' && Math.floor(w.t * 7) !== w.beat) { w.beat = Math.floor(w.t * 7); game.puffs?.dust(w.x, w.y, w.z, 1, 'earth'); }
    if (w.icon && d < 26 && w.fade > 0.5 && (game.mode === 'field' || game.mode === 'talk')) this.mark(w); else this.unmark(w);
  }

  mark(w) {
    const m = w.mark ??= { at: { x: 0, y: 0, z: 0 }, look: { icon: '!', text: undefined, tone: 'calm' }, key: `wild:${w.id}` };
    const { look, at } = m, def = w.actor.def;
    at.x = w.x; at.y = w.y + def.height * w.actor.scale + 0.3; at.z = w.z;
    look.icon = w.icon;
    look.tone = w.icon === '!' ? 'alert' : w.icon === 'zzz' ? 'quiet' : 'calm';
    look.text = w.state === 'charge' && w.species === 'dengdengta' ? '等等我' : undefined;
    this.marks.add(m.key);
    this.game.ui.anchor(m.key, at, look);
  }

  unmark(w) {
    if (!w.mark || !this.marks.delete(w.mark.key)) return;
    this.game.ui.unanchor(w.mark.key);
  }
}
