// The two small yards in front of the hall: three things that fear a card, and a ring of five stones. Wrong answers cost
// nothing. What is solved stands in state.flags: ob_<obstacle>, st_<stone>, west, east.
import { CARDS, OBSTACLES, SEATS } from '../data/story.js';
import { HALL } from '../data/places.js';
import { WORDS, YARDS } from '../data/lines.js';

const RIGHT = { stove: 'hit-shui', shutter: 'hit-jin', heap: 'hit-mu' }, WRONG = { stove: 'feed' };

const BULK = { stove: [[0, 0.65]], shutter: [[-0.8, 0.5], [0, 0.5], [0.8, 0.5]], heap: [[0, 0.9]] }; // discs that hide things: [along x, radius]

export class Yards {
  constructor(story) {
    this.story = story;
    const { actors, ground } = story.game, put = (kind, x, z, yaw = 0) => actors.add(kind, { x, z, y: ground.heightAt(x, z), yaw });
    this.obstacles = OBSTACLES.map((o) => ({ ...o, actor: put(`prop-${o.id}`, o.x, o.z), solid: { x: o.x, z: o.z, r: o.id === 'heap' ? 0.85 : 0.7, visible: true } }));
    this.seats = SEATS.map((s, i) => Object.assign({ ...s, index: i, actor: put('prop-seat', s.x, s.z), solid: { x: s.x, z: s.z, r: 0.3, visible: true } }));
    this.racks = [put('prop-rack', HALL.west.x + 4.6, HALL.west.z + 3.2, Math.PI), put('prop-rack', HALL.east.x - 5, HALL.east.z + 2.6, Math.PI)];
    this.left = this.racks[1].left = { huo: 1, tu: 1, shui: 1 };
    for (const o of [...this.obstacles, ...this.seats]) story.folk.solid.push(o.solid);
    for (const r of this.racks) story.folk.solid.push({ x: r.x, z: r.z, r: 0.5, visible: true });
    this.things = [
      ...this.obstacles.map((o) => ({ x: o.x, z: o.z, r: 2.1, prompt: WORDS.use, on: () => this.open && !this.flags[`ob_${o.id}`], act: () => story.scene(() => this.card(o)) })),
      ...this.seats.filter((s) => !s.given).map((s) => ({ x: s.x, z: s.z, r: 1.7, prompt: WORDS.put, on: () => this.open && !this.flags[`st_${s.id}`], act: () => story.scene(() => this.stone(s)) })),
    ];
    this.open = false;
  }

  /** How much of the way from a point to the lens at (x, z) is free of the stove, the shutter and the heap, 0..1. */
  blocks(at, x, z) {
    let free = 1;
    const dx = x - at[0], dz = z - at[2], l = Math.hypot(dx, dz) || 1;
    for (const o of this.obstacles) for (const [u, r] of BULK[o.id]) {
      const px = o.x + u - at[0], pz = o.z - at[2], t = (px * dx + pz * dz) / l, off = Math.hypot(px - (dx / l) * t, pz - (dz / l) * t), r2 = r + 0.25;
      if (off < r2 && t > 0) free = Math.min(free, Math.max(0, t - Math.sqrt(r2 * r2 - off * off)) / l);
    }
    return free;
  }

  get flags() { return this.story.flags; }

  /** Shows what the flags say, at once. */
  reset() {
    for (const o of this.obstacles) { o.actor.k = this.flags[`ob_${o.id}`] ? 1 : 0; o.goal = o.actor.k; this.block(o); }
    for (const s of this.seats) { const has = s.given || !!this.flags[`st_${s.id}`]; s.actor.stone = s.id; s.actor.k = s.goal = has ? 1 : 0; if (!s.given) this.left[s.id] = has ? 0 : 1; }
  }
  block(o) { if (o.id === 'heap') o.solid.r = this.flags.ob_heap ? 0.5 : 0.85; else if (o.id === 'shutter') o.solid.r = this.flags.ob_shutter ? 0 : 0.7; }

  update(dt) {
    for (const o of this.obstacles) if (o.actor.k !== o.goal) o.actor.k = Math.min(o.goal, o.actor.k + dt / 1.8);
    for (const s of this.seats) { const a = s.actor; if (a.k !== s.goal) a.k = a.k < s.goal ? Math.min(s.goal, a.k + dt * 3) : Math.max(s.goal, a.k - dt * 3); }
  }

  /** Which card for this obstacle? */
  async card(o) {
    const { story: s } = this, { ui, audio } = s.game, [x, z] = [o.x, o.z];
    s.face(x, z);
    // The answers cover the right half of a wide picture, the lower half of a tall one.
    if (s.game.rig.portrait) s.look({ x, y: o.actor.y + 0.4, z: z + 1.9 }, { from: [x + 1.2, 3.4, z + 5.6], seconds: 0.6 });
    else s.look({ x: x + 2.3, y: o.actor.y + 0.15, z: z + 0.3 }, { from: [x + 3.6, 2.7, z + 6.2], seconds: 0.6 });
    const options = [...CARDS.map((id) => ({ label: YARDS.cards[id] })), { label: YARDS.leave }];
    const card = CARDS[await s.live(ui.choose({ prompt: s.fill(YARDS.askCard, { thing: YARDS.obstacles[o.id] }), options }))];
    if (!card) return;
    s.hero('draw', 0.7);
    await s.wait(0.6);
    const ok = card === o.card;
    audio.sfx(`hit-${card}`, o.actor);
    if (ok) {
      this.flags[`ob_${o.id}`] = true;
      o.goal = 1;
      this.block(o);
      audio.sfx(RIGHT[o.id], o.actor);
      await s.wait(1.1);
    } else { o.actor.play((card === 'huo' && WRONG[o.id]) || 'bump', { duration: card === 'huo' && WRONG[o.id] ? 1.2 : 0.6 }); await s.wait(0.5); }
    await s.say([`|${YARDS[o.id][card]}`]);
    if (ok && OBSTACLES.every((q) => this.flags[`ob_${q.id}`])) await this.done('west');
  }

  /** Which stone for this seat? */
  async stone(seat) {
    const { story: s } = this, { ui, audio } = s.game, n = SEATS.length, before = SEATS[(seat.index + n - 1) % n], after = SEATS[(seat.index + 1) % n];
    s.face(seat.x, seat.z);
    const wide = !s.game.rig.portrait, x = HALL.east.x + (wide ? 4.3 : 0);
    s.look({ x, y: seat.actor.y + 0.3, z: HALL.east.z + (wide ? 0.4 : 3.4) }, { from: [x, wide ? 6.6 : 8, HALL.east.z + (wide ? 7.4 : 8)], seconds: 0.6 });
    const has = (q) => q.given || this.flags[`st_${q.id}`], left = SEATS.filter((q) => !has(q)), prompt = has(before) ? s.fill(YARDS.askNext, { a: YARDS.stones[before.id] }) : s.fill(YARDS.askBefore, { a: YARDS.stones[after.id] });
    const pick = left[await s.live(ui.choose({ prompt, options: [...left.map((q) => ({ label: YARDS.stones[q.id] })), { label: YARDS.leave }] }))];
    if (!pick) return;
    const ok = pick.id === seat.id, a = seat.actor;
    a.stone = pick.id;
    seat.goal = 1; this.left[pick.id] = 0;
    audio.sfx('step-stone', a);
    await s.wait(0.6);
    if (ok) { this.flags[`st_${seat.id}`] = true; audio.sfx(`hit-${seat.id}`, a); await s.wait(0.4); } else {
      audio.sfx('bump', a);
      seat.goal = 0; this.left[pick.id] = 1;
      await s.wait(0.4);
      a.stone = seat.id;
    }
    await s.say([`|${(ok ? YARDS.right : YARDS.wrong)[pick.id]}`]);
    if (ok && SEATS.every(has)) await this.done('east');
  }

  async done(yard) {
    const { story: s } = this, { audio, ui } = s.game;
    this.flags[yard] = true;
    audio.sfx('levelup');
    ui.toast(yard === 'west' ? YARDS.doneWest : YARDS.doneEast, { kind: 'good' });
    s.touch();
    if (yard === 'east') for (const q of this.seats) q.actor.flash = 1;
  }
}
