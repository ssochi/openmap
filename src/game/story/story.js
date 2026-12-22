// The story of chapter one: keeps the state of the game (game.state), runs the steps (steps.js), lets people talk, and
// decides what the button does. Design: docs/daoshi/design.md, section 8.
//
// A step is an async function. All it waits for goes through live(): when the player jumps, starts again or loads, the
// epoch changes and what was under way never goes on. scene() is the lock: one talk, match or cut at a time.
import * as rules from '../battle/rules.js';
import * as team from '../team.js';
import { DEALS, DUELS, PAPER, PAVILION, STEP, STEPS } from '../data/story.js';
import { HALL, PAVILIONS, PEOPLE, PLAYABLE, SPOTS, inTown, regionAt } from '../data/places.js';
import { CHOICES, FIGHTS, HEROES, NAMES, NOTES, NOT_YET, PEOPLE_LINES, SCENES, WAKE, WAKE_TEMPLE, WORDS } from '../data/lines.js';
import { YAO } from '../data/yao.js';
import { rng } from '../../modeler/math.js';
import { Folk } from './folk.js';
import { Guide } from './guide.js';
import { Yards } from './hall.js';
import { SiloLights } from './lights.js';
import './props.js';
import { findThings } from '../town/finding.js';
import { newState } from './save.js';
import { PLAY } from './steps.js';

const CUT = 16; // m
const REACH = 2.5; // m to talk to somebody
const HINT = 90, HINT_NEXT = 150; // s without progress until the master writes, and until he writes again
const AUTOSAVE = 20; // s
const TRIES = 3; // a step that fails begins again this often
const { min, max, hypot, sin, cos, atan2 } = Math;

export class Story {
  constructor(game) {
    this.game = game;
    game.state ??= newState();
    this.epoch = 0;
    this.busy = false; // a scene is on
    this.waits = []; // until()
    this.roles = new Map(); // who says something of his own in this step
    this.extras = []; // actors that belong to a step
    this.notes = []; // messages that wait for a quiet moment
    this.goal = { x: 0, y: 0, z: 0, up: 0, who: null, on: false, shown: false };
    this.near2 = { x: 0, y: 0, z: 0 }; // mark over the one who could talk
    this.view = { visible: false, objective: '', paper: 0, party: [] };
    this.random = rng('story');
    this.quiet(true);
  }

  get state() { return this.game.state; }
  get flags() { return this.game.state.flags; }
  get party() { return this.game.state.party; }
  get step() { return this.game.state.step; }
  get index() { return STEP[this.step].index; }
  /** Where the story wants the player to go, or null. */
  get target() { return this.goal.on ? this.goal : null; }

  // ------------------------------------------------------------------ coming and going

  prepare() {
    const { game } = this, { actors, ground } = game;
    this.folk = new Folk(game);
    this.lamps = new SiloLights(game.scene, ground);
    for (const id of ['dingxiaohe', 'monainai']) { const { x, z, yaw } = PEOPLE[id]; actors.add('prop-desk', { x, z, y: ground.heightAt(x, z), yaw }); }
    const inn = { x: PEOPLE.luoshen.x - 6.2, z: PEOPLE.luoshen.z + 0.2 }, box = SPOTS.repeller;
    this.deal = actors.add('prop-deal', { ...inn, y: ground.heightAt(inn.x, inn.z), yaw: Math.PI });
    this.yards = new Yards(this);
    this.guide = new Guide(game);
    game.actors.lamp = lamplight;
    this.things = [
      ...PAVILIONS.map((p) => ({ x: p.x, z: p.z, r: 3.4, prompt: WORDS.rest, on: () => this.index > STEP.firstPact.index, act: () => this.scene(() => this.pavilion(p)) })),
      { ...inn, r: 1.8, prompt: WORDS.look, on: () => !!this.flags.deal, act: () => this.scene(() => this.say([`|${WORDS.deals[this.flags.deal]}`])) },
      { x: box.x, z: box.z, r: 2.4, prompt: WORDS.look, on: () => this.step !== 'bamboo', act: () => this.scene(() => this.say([`|${WORDS.repeller[this.flags.deal ? 'off' : 'on']}`])) },
      ...this.yards.things,
      ...findThings(this, WORDS.look),
    ];
    for (const id of Object.keys(YAO)) actors.prepare(id);
    game.wild.onContact = (w, opening) => this.contact(w, opening);
    game.restart = () => this.begin();
    game.on?.('party', () => { game.companion.refresh?.(); this.save(); });
    game.on?.('loadout', () => this.save());
    this.place(game.state);
  }

  /** The title, then a new game or the old one. */
  async begin() {
    const { game } = this, { ui, store, query } = game, wanted = query?.get('step');
    if (wanted && STEP[wanted] && !this.jumped) { this.jumped = true; this.jump(wanted); return; }
    this.leave();
    const saved = store.load();
    game.setMode('title');
    this.place(newState());
    this.panorama();
    game.audio.music('title', { fade: 1 });
    ui.fade(0, 0.6);
    const { hero, fresh } = await this.live(ui.title({ hasSave: !!saved }));
    game.audio.start?.();
    await this.live(ui.fade(1, 0.5));
    if (saved && !fresh) this.enter(saved); else { this.enter(newState(hero)); this.save(); }
  }

  /** Slowly round the town from above, for the title. */
  panorama() {
    const { game } = this, view = { from: [0, 0, 0], at: [-14, 16, 6], fov: 42 }, t0 = game.time;
    game.rig.track?.(() => { const a = 2.7 + (game.time - t0) * 0.02; view.from[0] = -14 + sin(a) * 92; view.from[1] = 62; view.from[2] = 6 + cos(a) * 92; return view; }, { seconds: 0 });
  }

  /** Straight to a step, with a party that fits: story.jump('hall'), or ?step=hall. */
  jump(id) {
    if (!STEP[id]) throw new Error(`story: no step "${id}" (known: ${STEPS.map((s) => s.id).join(', ')})`);
    const state = newState(this.state.hero), { flags } = state;
    let party = null;
    for (const s of STEPS.slice(0, STEP[id].index + 1)) {
      const { from } = s;
      party = from.party ?? party;
      if (from.paper) state.bag.paper = from.paper;
      if (from.talismans) state.talismans = [...from.talismans];
      Object.assign(flags, from.flags);
      state.rest = from.rest ?? state.rest;
      if (from.seals) state.seals = [...from.seals];
      if (s.id === id) { state.pos = [...from.pos]; state.hour = s.hour; }
    }
    for (const who of Object.keys(PEOPLE)) if (STEP[id].index >= (who === 'gaoliang' || who === 'tiansui' ? STEP.hall.index : STEP.radio.index)) flags[`met_${who}`] = true;
    if (STEP[id].index >= STEP.radio.index) flags.at_town = true;
    state.party = id === 'start' ? [] : party.map(([kind, level]) => this.make(kind, level));
    for (const y of state.party) state.seen[y.id] = state.caught[y.id] = true;
    state.loadout = state.talismans.slice(0, 3);
    state.step = id;
    this.enter(state);
  }

  /** Drops whatever is under way. */
  leave() {
    const { game } = this;
    this.epoch++;
    this.busy = false;
    this.waits.length = this.notes.length = 0;
    this.roles.clear();
    for (const a of this.extras) game.actors.remove(a);
    this.extras.length = 0;
    this.goal.on = false;
    this.guide.reset();
    game.ui.menu?.close?.(); // starting over is asked for from inside it
    game.ui.reset?.(); // speech, questions and titles that nobody waits for any more
    game.player.stop?.();
    game.input.setPrompt(null);
    game.audio.hum(0);
    game.ui.unanchor('hum');
    game.ui.unanchor('tune');
    game.rig.release?.(0);
    this.facing = null;
    this.quiet(true);
  }

  quiet(all = false) {
    this.idle = 0; this.hinted = 0; // s without progress, hints given
    if (!all) return;
    this.humming = false; this.humShown = -1; this.piece = undefined; this.mute = false; this.saveIn = AUTOSAVE; this.noteIn = 1; this.lookIn = this.hudIn = 0;
  }

  /** The world as a state says it is. */
  place(state) {
    const { game } = this, { player, wild } = game, { flags } = state;
    game.state = state;
    const [x, z, yaw] = state.pos ?? STEP[state.step].from.pos;
    player.setHero?.(state.hero);
    player.teleport(x, z, yaw);
    game.setHour(state.hour);
    this.folk.busy = null;
    this.folk.crowd(false);
    for (const p of this.folk.list) if (!p.walk) this.folk.home(p.id);
    this.lamps.set(!!flags.mancang, true);
    this.yards.reset();
    this.yards.open = false;
    this.showDeal();
    game.companion.refresh?.();
    game.companion.visible = state.party.length > 0;
    game.companion.snap?.();
    wild.enabled = STEP[state.step].index > STEP.firstPact.index;
    if (flags.deal) wild.calm?.('bamboo');
    game.rig.snap?.(yaw);
  }

  /** Goes on from a state: new, loaded or made by jump(). */
  enter(state) {
    this.leave();
    this.place(state);
    this.game.setMode('field');
    if (state.step !== 'start') this.game.ui.fade(0, 0.7);
    this.run(state.step);
  }

  async run(id) {
    const { epoch, game } = this;
    for (let i = 0; i <= TRIES; i++) {
      try { await PLAY[id](this); return; } catch (e) {
        if (epoch !== this.epoch) return;
        console.error(e);
        game.errors?.push(e);
        this.unlock();
        this.waits.length = 0;
        game.ui.fade(0, 0.2);
        game.ui.toast(WORDS.trouble, { kind: 'bad' });
        await this.wait(1);
      }
    }
  }

  /** The step is done; `note`: what the master writes about it. */
  next(id, note = null) {
    this.state.step = id;
    this.notes.length = 0; // what was not read by now is stale
    if (note) this.note(note);
    this.roles.clear();
    this.aim(null);
    this.game.wild.enabled = this.index > STEP.firstPact.index;
    this.touch(true);
    this.run(id);
  }

  /** Something went forward: no hints for a while; `save`: and keep it. */
  touch(save = false) { this.quiet(); if (save) this.save(); }

  save() {
    const { state, game } = this, { player: p } = game;
    if (game.mode === 'title' || game.mode === 'loading') return;
    state.pos = [p.x, p.z, p.yaw].map((v) => Math.round(v * 100) / 100);
    state.hour = game.shift?.to ?? game.hour;
    this.saveIn = AUTOSAVE;
    game.store.save(state);
  }

  // ------------------------------------------------------------------ waiting

  /** A promise that is forgotten when the story goes elsewhere. */
  live(promise) {
    const { epoch } = this;
    return new Promise((ok, no) => { Promise.resolve(promise).then((v) => { if (epoch === this.epoch) ok(v); }, (e) => { if (epoch === this.epoch) no(e); }); });
  }
  wait(seconds) { return this.live(this.game.wait(seconds)); }
  /** Resolves when fn() is true while the player walks about and nobody talks. */
  until(fn) { return new Promise((done) => { this.waits.push({ fn, done }); }); }

  /** Runs `fn` with the player standing still; afterwards he walks on. One at a time. */
  async scene(fn, mode = 'talk') {
    const { game, epoch } = this;
    while (this.busy || game.mode !== 'field') await this.until(() => true);
    this.busy = true;
    game.setMode(mode);
    game.input.setPrompt(null);
    game.ui.unanchor('near');
    game.player.stop?.();
    this.framed = this.facing = this.lawn = null;
    try { return await fn(); } finally { if (epoch === this.epoch) this.unlock(); }
  }
  unlock() {
    const { game } = this;
    this.busy = false;
    this.framed = this.lawn = null;
    this.folk.release();
    if (['phone', 'think', 'talk'].includes(game.player.actor.anim)) this.hero('idle');
    const c = game.camera?.position, far = c && hypot(c.x - game.player.x, c.z - game.player.z) > CUT;
    game.rig.release?.(far ? 0 : 0.8, this.facing === null ? {} : { yaw: this.facing }); // on he goes, the way he looks
    game.setMode('field');
  }

  // ------------------------------------------------------------------ words

  fill(text, vars) { return text.replace(/\{(\w+)\}/g, (_, k) => vars?.[k] ?? (k === 'name' ? HEROES[this.state.hero] : '')); }

  async say(lines, vars) {
    const { game } = this;
    for (const line of lines) {
      const cut = line.indexOf('|'), who = line.slice(0, cut), text = this.fill(line.slice(cut + 1), vars), p = who && this.folk.get(who);
      if (p && (game.mode === 'talk' || this.framed === p.actor) && (this.framed !== p.actor || hypot(p.actor.x - this.framedAt[0], p.actor.z - this.framedAt[1]) > 0.8) && hypot(p.actor.x - game.player.x, p.actor.z - game.player.z) < 9) this.frame(p.actor); // or the picture stays where somebody stood
      if (p) this.folk.talk(who);
      await this.live(game.ui.say({ name: NAMES[who] ?? '', text, side: 'left' }));
      if (p) this.folk.hush(who);
    }
  }
  /** The master on the phone. */
  async call(lines) {
    for (const line of lines) {
      if (line.startsWith('|')) await this.say([line]);
      else { const cut = line.indexOf('|'); await this.live(this.game.ui.phone({ from: NAMES[line.slice(0, cut)], text: this.fill(line.slice(cut + 1)) })); }
    }
  }
  /** -> index of the option of CHOICES[key]. */
  async ask(key, who = null, text = '') {
    const { prompt = text, options } = CHOICES[key];
    return (await this.live(this.game.ui.choose({ prompt, name: who ? NAMES[who] : '', options: options.map(([label, note]) => ({ label, note })) }))) ?? 0;
  }
  /** Messages of the master, one after another while the player walks. */
  note(key) { this.notes.push(...NOTES[key]); }

  // ------------------------------------------------------------------ pictures

  near(p, r) { const { player } = this.game; return hypot(p.x - player.x, p.z - player.z) < r; }
  hero(anim, duration) { this.game.player.actor.play(anim, duration ? { duration } : undefined); }
  face(x, z) { const { player } = this.game; this.facing = atan2(x - player.x, z - player.z); if (player.face) player.face(x, z); else player.actor.faceTo(x, z); }

  /** How much of the way from a to b is free, 0..1. */
  open(ax, ay, az, bx, by, bz) { return this.game.ground.sight?.(ax, ay, az, bx, by, bz) ?? 1; }

  /** 1, or less when other people, or what stands in the yards, are between a point and the lens at (x, z). */
  clearOf(actor, at, x, z) {
    const near = this.yards.blocks(at, x, z);
    if (near < 1) return near;
    const dx = x - at[0], dz = z - at[2], l2 = dx * dx + dz * dz || 1;
    for (const { actor: a, seat } of this.folk.list) {
      if (a === actor || seat || !a.visible) continue;
      const t = min(1.25, max(0, ((a.x - at[0]) * dx + (a.z - at[2]) * dz) / l2));
      if (hypot(at[0] + dx * t - a.x, at[2] + dz * t - a.z) < 0.55 * a.def.height / 1.6 + 0.15) return 0.75;
    }
    return 1;
  }

  /** Over the shoulder of the hero to somebody. */
  frame(actor, seconds = 0.6) {
    const { game } = this, { player: p, rig } = game, dx = actor.x - p.x, dz = actor.z - p.z, d = hypot(dx, dz) || 1, ux = dx / d, uz = dz / d, tall = actor.def.height * actor.scale;
    const near = tall < 1 ? 2 : 2.4, back = (rig.portrait ? 2.7 : 1.75) - max(0, d - near), wide = (rig.portrait ? (d < 2.8 ? 1.2 : 0.9) : 1.35) * (tall < 1.3 ? 1.5 : 1); // whoever is far off is looked at from nearer
    const t = max(0.72, 1 - (0.28 * near) / d), at = [p.x + dx * t, (p.y + 1.2) * 0.3 + (actor.y + tall * 0.68) * 0.7, p.z + dz * t];
    let best = 0, from = null;
    for (const [side, far] of [[1, 1], [-1, 1], [1.9, 1], [-1.9, 1], [1.5, 0.35], [-1.5, 0.35]]) {
      const x = p.x - ux * back * far - uz * wide * side, z = p.z - uz * back * far + ux * wide * side, y = max(p.y + 1.85, game.ground.heightAt(x, z) + 0.7);
      const l = hypot(x - at[0], z - at[2]) || 1, ox = ((at[2] - z) / l) * 0.24, oz = ((x - at[0]) / l) * 0.24, see = (s) => this.open(at[0] + ox * s, at[1], at[2] + oz * s, x + ox * s, y, z + oz * s); // a post beside the line hides half a face
      const free = min(see(0), see(1), see(-1)) * this.clearOf(actor, at, x, z), k = max(0.35, free < 1 ? free - 0.06 : 1);
      if (free > best + 0.05) { best = free; from = [at[0] + (x - at[0]) * k, at[1] + (y - at[1]) * k, at[2] + (z - at[2]) * k]; }
    }
    this.framed = actor;
    this.framedAt = [actor.x, actor.z];
    if (this.cut) { this.cut = false; seconds = 0; }
    this.lawn ??= { x: p.x + dx * 0.6, z: p.z + dz * 0.6, r: min(3.4, 1.3 + d * 0.5) }; // or the grass hides the small ones
    if (from) this.shoot(from, at, rig.portrait ? 46 : 40, seconds);
  }

  /** at: a point; from: [x, metres above the ground, z], or side and up: beside the line from the hero to the point. */
  look(at, { from = null, side = 4, up = 1.6, seconds = 0.8, fov } = {}) {
    const { game } = this, { player: p, rig, ground } = game, wide = rig.portrait ? 1.35 : 1;
    this.framed = null;
    let x, z, h;
    if (from) { x = at.x + (from[0] - at.x) * wide; z = at.z + (from[2] - at.z) * wide; h = from[1]; } else {
      const dx = at.x - p.x, dz = at.z - p.z, d = hypot(dx, dz) || 1, s = side * wide;
      const free = (k) => this.open(at.x, at.y, at.z, at.x - (dz / d) * s * k, at.y + up, at.z + (dx / d) * s * k), k = free(1) >= free(-1) ? 1 : -1;
      x = at.x - (dz / d) * s * k; z = at.z + (dx / d) * s * k; h = up;
    }
    const y = ground.heightAt(x, z) + h, k = this.open(at.x, at.y, at.z, x, y, z), f = k < 1 ? max(0.3, k - 0.06) : 1;
    this.shoot([at.x + (x - at.x) * f, at.y + (y - at.y) * f, at.z + (z - at.z) * f], [at.x, at.y, at.z], fov ?? (rig.portrait ? 54 : 46), seconds);
  }

  /** The lens glides to a picture nearby; from far away it would fly through walls, so there it cuts. */
  shoot(from, at, fov, seconds) {
    const { rig, camera } = this.game, c = camera?.position;
    this.lens = from;
    rig.shot({ from, at, fov, seconds: c && hypot(c.x - from[0], c.y - from[1], c.z - from[2]) > CUT ? 0 : seconds });
  }

  /** Marks where to go: a place, a person, or nothing. */
  aim(to, up = 1.6) {
    const g = this.goal, p = typeof to === 'string' ? this.folk.get(to) : null;
    g.on = !!to;
    g.who = p;
    g.up = p ? p.actor.def.height + 0.35 : up;
    if (to && !p) { g.x = to.x; g.z = to.z; g.y = this.game.ground.heightAt(to.x, to.z) + g.up; }
    this.mark();
  }
  mark() {
    const g = this.goal, { ui } = this.game, on = g.on && !this.busy;
    if (g.who) { const a = g.who.actor; g.x = a.x; g.z = a.z; g.y = a.y + g.up; }
    if (on !== g.shown) { g.shown = on; if (on) ui.anchor('goal', g, { icon: '!', tone: 'quest' }); else ui.unanchor('goal'); }
  }

  // ------------------------------------------------------------------ actors and yaoguai

  extra(kind, x, z, { yaw = 0, anim = 'idle', mood = 'calm' } = {}) {
    const { actors, ground } = this.game, a = actors.add(kind, { x, z, y: ground.heightAt(x, z), yaw });
    a.mood = mood;
    if (anim !== 'idle') a.play(anim);
    this.extras.push(a);
    return a;
  }
  drop(a) { const i = this.extras.indexOf(a); if (i >= 0) this.extras.splice(i, 1); this.folk.stop(a); this.game.actors.remove(a); }
  /** Grows small and is gone. */
  async vanish(a) { for (let k = 0.9; k > 0; k -= 0.1) { a.fade = k; await this.wait(0.04); } this.drop(a); }
  revive(a) { a.visible = true; a.fade = 1; a.mood = 'calm'; a.play('idle'); }

  make(id, level) { return rules.createYao(id, level, { uid: `${id}-${level}-${Math.floor((this.game.time ?? 0) * 10).toString(36)}-${(this.made = (this.made ?? 0) + 1)}` }); }
  join(yao, show = true) {
    const { game } = this;
    if (team.addToTeam(this.state, yao) === 'home') this.note('home');
    game.companion.refresh?.();
    if (show) game.ui.toast(this.fill(WORDS.met, { name: yao.name }), { kind: 'party' });
  }
  heal() { team.restore(this.party); }
  learn(id, start = false) {
    const { talismans, loadout } = this.state;
    if (!talismans.includes(id)) talismans.push(id);
    if (loadout.length < 3 && !loadout.includes(id)) loadout.push(id);
    if (!start) this.save();
  }
  /** From now on `kind` ('bike' | 'moto') is in the hero's sleeve. */
  award(kind) {
    const { game, flags } = this, { ui, audio, player, isTouch } = game;
    if (flags[kind]) return;
    flags[kind] = true;
    flags.ride = kind;
    audio.sfx('caught', player);
    ui.toast(WORDS.ride[kind], { kind: 'good' });
    ui.toast(WORDS.ride[isTouch ? 'touch' : 'keys'][kind === 'bike' ? 0 : 1], { seconds: 6 });
    game.input.newRide?.();
  }

  showDeal() { this.deal.variant = this.flags.deal ?? null; this.deal.visible = DEALS.includes(this.flags.deal); }

  /** An evening like this is worth a level or two: whoever is nearly old enough for the next form gets there. */
  ripen(id, least) {
    for (const y of this.party) for (const e = YAO[y.id].evolve; y.id === id && e && y.level >= least && y.level < e.level;) { y.xp = max(y.xp, team.need(y.level)); team.gainXp([y], [y]); }
  }
  /** Who is old enough to grow up now. */
  ripe() { return this.party.find((y) => team.canEvolve(y, this.flags)) ?? null; }
  /** The little scene of growing up -> false when nobody is ready. */
  async grow() {
    const yao = this.ripe(), { game } = this, { player: p, companion, audio, ground } = game;
    if (!yao) return false;
    const heel = companion.actor?.kind === yao.id ? companion.actor : null, a = p.yaw + 0.5;
    const old = heel ?? this.extra(yao.id, p.x + sin(a) * 1.8, p.z + cos(a) * 1.8, { yaw: a + Math.PI });
    const spot = { x: old.x, z: old.z, yaw: atan2(p.x - old.x, p.z - old.z) };
    this.face(old.x, old.z);
    old.faceTo(p.x, p.z);
    const mx = old.x + (p.x - old.x) * 0.3, mz = old.z + (p.z - old.z) * 0.3; // both in the picture
    this.look({ x: mx, y: old.y + 0.75, z: mz }, { from: [mx + sin(spot.yaw + 1.15) * 3.4, 1.2, mz + cos(spot.yaw + 1.15) * 3.4], seconds: 0.9, fov: 40 });
    old.play('happy');
    audio.sfx('heal', old);
    await this.say(SCENES.grow);
    for (let i = 0; i < 5; i++) { old.flash = 1; old.scale = 1 + (i % 2 ? 0.02 : 0.1) + i * 0.03; audio.sfx('ui-move', { x: old.x, y: old.y, z: old.z, pitch: 0.8 + i * 0.15 }); await this.wait(0.42 - i * 0.05); }
    old.scale = 1;
    team.evolve(yao);
    this.state.seen[yao.id] = this.state.caught[yao.id] = true;
    if (heel) companion.refresh?.(); else this.drop(old);
    let grown = companion.actor?.kind === yao.id ? companion.actor : null;
    if (!grown) grown = this.extra(yao.id, spot.x, spot.z, { yaw: spot.yaw });
    grown.x = spot.x; grown.z = spot.z; grown.y = ground.heightAt(spot.x, spot.z); grown.yaw = grown.heading = spot.yaw;
    grown.flash = 1;
    game.puffs?.pop?.(spot.x, grown.y + 0.5, spot.z, 1);
    audio.sfx('evolve', grown);
    grown.play('happy', { duration: 1.6 });
    game.rig.shake?.(0.3);
    await this.wait(1);
    await this.say(SCENES.grown);
    if (this.extras.includes(grown)) this.drop(grown);
    this.touch(true);
    return true;
  }

  // ------------------------------------------------------------------ matches

  /** A fight of the stage, and what the story keeps of it. */
  async fight(spec) {
    const { game, state } = this;
    for (const y of spec.foe.team) state.seen[y.id] = true;
    game.audio.hum(0);
    const home = state.home.length, result = (await this.live(game.stage.fight(spec))) ?? { outcome: 'win' }, { caught } = result;
    this.piece = undefined; // the field has its own music
    this.framed = null;
    if (result.outcome === 'caught' && caught && ![...state.party, ...state.home].some((y) => y.uid === caught.uid)) this.join(caught);
    else if (state.home.length > home) this.note('home');
    game.companion.refresh?.();
    if (spec.foe.npc) this.meet(spec.foe.npc);
    this.touch(true);
    if (result.outcome !== 'lost' && this.index > STEP.bridge.index) {
      if (state.bag.paper < 1 && !this.flags.toldPaper) { this.flags.toldPaper = true; this.note('paper'); } else if (state.bag.paper > 0) this.flags.toldPaper = false;
      if (state.party.some((y) => y.hp <= 0)) this.note('tired');
    }
    return result;
  }

  /** After a match (the picture cuts there) the hero stands before the other one, near enough to talk. */
  meet(a, gap = 2.4) {
    const { game } = this, { player: p, ground } = game, dx = p.x - a.x, dz = p.z - a.z, d = hypot(dx, dz) || 1, out = { x: a.x + (dx / d) * gap, z: a.z + (dz / d) * gap };
    if (d < gap + 0.8) return;
    ground.push?.(out.x, out.z, out);
    if (hypot(out.x - a.x, out.z - a.z) < 1.2 || Math.abs(ground.heightAt(out.x, out.z) - a.y) > 1) return;
    p.teleport(out.x, out.z, atan2(a.x - out.x, a.z - out.z));
    a.faceTo(out.x, out.z);
    this.face(a.x, a.z);
    game.companion.snap?.();
  }

  /** A yaoguai of the wild ran into the player, or he into it. */
  contact(w, opening = 'normal') {
    const { game } = this;
    if (this.busy || game.mode !== 'field' || this.party.every((y) => y.hp <= 0)) { game.wild.release?.(w); return; }
    this.scene(async () => {
      const { outcome } = await this.fight({ kind: 'wild', foe: { name: YAO[w.species].name, team: [this.make(w.species, w.level)] }, actor: w.actor, opening });
      if (outcome === 'lost') await this.wake();
    }).catch((e) => this.trouble(e));
  }
  trouble(e) { console.error(e); this.game.errors?.push(e); }

  /** Everybody was tired: the last pavilion, or the temple. */
  async wake() {
    const { game, state, flags } = this, { ui, player, rig } = game, rest = PAVILION[state.rest ?? (this.index >= STEP.bridge.index ? 'bridge' : '')];
    await this.live(ui.fade(1, 0.5));
    this.heal();
    const [x, z, yaw] = rest ? [rest.x + 2.6, rest.z + 2.6, atan2(-1, -1)] : [SPOTS.start.x, SPOTS.start.z, SPOTS.start.yaw];
    player.teleport(x, z, yaw);
    game.companion.snap?.();
    rig.release?.(0);
    rig.snap?.(yaw);
    this.save();
    await this.wait(0.6);
    await this.live(ui.fade(0, 0.7));
    game.audio.sfx('heal');
    if (rest) { const n = flags.naps ?? 0; flags.naps = n + 1; await this.say(WAKE[n % WAKE.length]); } else await this.call(WAKE_TEMPLE);
  }

  /** "Shall we?" -> whether there was a match. Lines first, if any. */
  async challenge(id, lines = null, offer = false) {
    this.flags[`met_${id}`] = true;
    if (lines) await this.say(lines);
    if ((await this.ask(offer ? 'offer' : 'duel', offer ? id : null, offer ? PEOPLE_LINES[id].offer : '')) !== 0) { await this.say(NOT_YET[id]); return false; }
    await this.duel(id);
    return true;
  }

  /** Levels of a match: as written; in free play they keep up with the player. */
  team(id) {
    const { team: list } = DUELS[id], top = max(...this.party.map((y) => y.level)), up = this.flags.end ? max(0, top - 1 - max(...list.map(([, l]) => l))) : 0;
    return list.map(([kind, level]) => this.make(kind, level + up));
  }

  async duel(id) {
    const { game, flags } = this, d = DUELS[id], key = `duel_${id}`, before = flags[key], p = this.folk.get(id), { player, ui } = game, inHall = !!d.place;
    if (this.party.every((y) => y.hp <= 0)) this.heal();
    if (inHall) { // onto the round floor, west and east of the middle
      await this.live(ui.fade(1, 0.3));
      const { x, z } = d.place;
      if (id === 'tiansui') this.stands();
      player.teleport(x - 3.4, z, Math.PI / 2);
      this.folk.put(id, x + 3.4, z, -Math.PI / 2);
      if (id === 'gaoliang') this.folk.put('tiansui', x + 4.4, z - 6.4, -0.6); // she watches from the edge
      game.companion.snap?.();
      this.frame(p.actor, 0);
      await this.live(ui.fade(0, 0.3));
    }
    this.folk.busy = id;
    const { outcome } = await this.fight({
      kind: 'duel', foe: { name: NAMES[id], npc: p.actor, team: this.team(id), talismans: d.talismans ?? [], lines: FIGHTS[id] }, choose: d.choose, place: d.place && { ...d.place }, music: d.music ?? 'duel', canCatch: false,
    });
    const won = outcome === 'win' || outcome === 'caught';
    if (won || before !== 'win') flags[key] = won ? 'win' : 'lost';
    if (!won && before !== 'win') this.practice(DUELS[id].team);
    if (id === 'tiansui') this.folk.cheer(won);
    if (id === 'luxiaoman' && before !== 'win') { // the first loss is practice, after the second one may pass
      const second = !won && flags.again_luxiaoman;
      flags.again_luxiaoman = !won && !second;
      if (second) { this.heal(); await this.say(SCENES.pass_luxiaoman); return outcome; }
    }
    if (won) { if (before !== 'win' && SCENES[`after_${id}`]) await this.say(SCENES[`after_${id}`]); if (id === 'gaoliang') { this.heal(); game.audio.sfx('heal', player); } } else if (inHall) await this.back(id);
    else if (id === 'dingxiaohe') { this.heal(); game.audio.sfx('heal', player); if (!before) await this.say(SCENES.after_dingxiaohe); } else await this.wake();
    this.touch(true);
    return outcome;
  }

  /** A lost match is worth something too: whoever keeps trying grows into it. */
  practice(foes) {
    const grown = team.gainXp(this.party, foes.slice(0, 2).map(([id, level]) => ({ id, level }))).some((r) => r.to > r.from);
    this.game.ui.toast(grown ? WORDS.grown : WORDS.practice, { kind: 'good' });
  }

  /** Lost in the hall: hot water, and back in the yard. */
  async back(id) {
    const { game } = this, { ui, player } = game;
    await this.live(ui.fade(1, 0.4));
    this.heal();
    this.folk.home(id);
    if (id === 'gaoliang') this.folk.busy = id;
    const g = this.folk.get('gaoliang').actor;
    player.teleport(g.x + 0.4, g.z + 2.2, Math.PI);
    game.companion.snap?.();
    game.rig.release?.(0);
    game.rig.snap?.(Math.PI);
    g.faceTo(player.x, player.z);
    await this.live(ui.fade(0, 0.5));
    if (!this.flags.end) await this.say(SCENES[`retry_${id}`]);
  }

  /** A match the hall needs: the player comes and asks, until it is won. */
  async match(id) {
    const key = `duel_${id}`, won = () => this.flags[key] === 'win';
    if (won()) return;
    let hailed = !!this.flags[key];
    this.role(id, async () => { const lines = hailed ? null : SCENES[`hail_${id}`]; hailed = true; await this.challenge(id, lines); });
    this.aim(id);
    await this.until(won);
    this.role(id, null);
  }

  stands() { this.folk.crowd(true, (id) => !!this.flags[`met_${id}`]); this.cheerIn = 4; }

  // ------------------------------------------------------------------ people and places

  /** In this step `id` does `fn` when spoken to; null: talks as always. */
  role(id, fn) { if (fn) this.roles.set(id, fn); else this.roles.delete(id); }

  /** Is there a fence or a railing between the hero and (x, z)? */
  fenced(x, z) {
    const { player: p, ground } = this.game, X = x - p.x, Z = z - p.z;
    return (ground.rails ?? []).some(([a, b, c, d]) => {
      const U = c - a, V = d - b, q = X * V - Z * U;
      if (Math.abs(q) < 1e-9) return false;
      const t = ((a - p.x) * V - (b - p.z) * U) / q, w = ((a - p.x) * Z - (b - p.z) * X) / q;
      return t > 0 && t < 1 && w > 0 && w < 1;
    });
  }

  /** Somebody runs up to the player -> the actor, facing him. */
  async overtake(id, gap = 1.8) {
    const { player: p, ground } = this.game, a = this.folk.get(id).actor, s = sin(p.yaw), c = cos(p.yaw);
    if (hypot(a.x - p.x, a.z - p.z) > 9) {
      const out = { x: p.x - s * 7, z: p.z - c * 7 };
      ground.push?.(out.x, out.z, out);
      this.folk.put(id, out.x, out.z, p.yaw);
    }
    this.folk.get(id).away = true;
    this.folk.busy = id;
    const dx = a.x - p.x, dz = a.z - p.z, d = hypot(dx, dz) || 1;
    if (d > gap) {
      this.face(a.x, a.z);
      await Promise.race([this.live(this.folk.go(a, p.x + (dx / d) * gap, p.z + (dz / d) * gap, 5)), this.wait(2.4)]);
      this.folk.stop(a);
      if (hypot(a.x - p.x, a.z - p.z) > gap + 0.7 || this.fenced(a.x, a.z)) { // a fence stopped him: the next picture finds him on this side of it
        const yaw = atan2(a.x - p.x, a.z - p.z), at = [0, 0.6, -0.6, 1.2, -1.2, 2, -2, 3.1].map((t) => ({ x: p.x + sin(yaw + t) * gap, z: p.z + cos(yaw + t) * gap })).find((q) => !this.fenced(q.x, q.z) && (ground.isOpen?.(q.x, q.z) ?? true) && !this.folk.solid.some((o) => hypot(o.x - q.x, o.z - q.z) < o.r + 0.4 && o.r > 0));
        if (at) { this.folk.put(id, at.x, at.z, atan2(p.x - at.x, p.z - at.z)); this.cut = true; }
      }
    }
    this.face(a.x, a.z);
    a.faceTo(p.x, p.z);
    return a;
  }

  talk(id) {
    const p = this.folk.get(id), { player } = this.game;
    return this.scene(async () => {
      const a = this.folk.attend(id, player.x, player.z);
      this.face(a.x, a.z);
      this.frame(a);
      a.look.yaw *= 0.5;
      const role = this.roles.get(id);
      if (role) { this.flags[`met_${id}`] = true; await role(); } else await this.chat(id);
      p.hello = 40;
    }).catch((e) => this.trouble(e));
  }

  /** What somebody says who has no part in this step. */
  async chat(id) {
    const { flags, step } = this, lines = PEOPLE_LINES[id], met = flags[`met_${id}`], put = (l) => l.map((t) => `${id}|${t}`);
    flags[`met_${id}`] = true;
    if (id === 'monainai' && met && (await this.ask('shop', id, lines.later[0][0])) === 0) { await this.shop(put); return; }
    let text = lines.first;
    if (met) {
      const own = lines.at?.[step], deal = id === 'luoshen' && flags.deal && lines[`deal_${flags.deal}`], pool = flags.end ? [...lines.after, ...(deal || [])] : deal ? [...deal, ...lines.later] : lines.later;
      const n = flags[`said_${id}`] ?? 0;
      if (own && flags[`own_${id}`] !== step) { text = own; flags[`own_${id}`] = step; } else { text = pool[n % pool.length]; flags[`said_${id}`] = n + 1; }
    }
    await this.say(put(text));
    if (id === 'monainai' && !met) await this.shop(put);
    if (id === 'tianapo' && !flags.peanuts && this.index > STEP.bridge.index) {
      flags.peanuts = true;
      this.state.bag.peanut = (this.state.bag.peanut ?? 0) + 1;
      await this.say(put(lines.give));
      this.game.audio.sfx('ui-ok', this.game.player);
      this.game.ui.toast(WORDS.peanut, { kind: 'item' });
      this.save();
    }
    if (lines.offer && DUELS[id] && this.index >= STEP[DUELS[id].first].index && (flags.end || (!NEEDED.has(id) && flags[`duel_${id}`] !== 'win'))) await this.challenge(id, null, true);
  }

  /** Granny Mo fills up what is missing; peanuts are worth more. */
  async shop(put) {
    const { bag } = this.state, lines = PEOPLE_LINES.monainai, { ui, audio, player } = this.game;
    const give = async (n, text) => { bag.paper += n; await this.say(put(text)); audio.sfx('ui-ok', player); ui.toast(this.fill(WORDS.paper, { n }), { kind: 'item' }); this.save(); };
    if (bag.peanut > 0) { bag.peanut--; await give(PAPER.swap + max(0, PAPER.gift - bag.paper), lines.swap); } else if (bag.paper < PAPER.gift) await give(PAPER.gift - bag.paper, lines.give);
    else await this.say(put(lines.full));
  }

  async pavilion(p) {
    const { game, state } = this, { ui, audio, player } = game;
    this.face(p.x, p.z);
    this.hero('sit', 2.4);
    let night = 0;
    if (this.flags.end) night = await this.ask('rest');
    if (night) { await this.live(ui.fade(1, 0.6)); game.setHour(night === 1 ? 7.5 : 19.8); await this.wait(0.4); }
    this.heal();
    state.rest = p.id;
    audio.sfx('heal', player);
    if (night) await this.live(ui.fade(0, 0.7)); else await this.wait(1.1);
    ui.toast(WORDS.rested, { kind: 'good' });
    if (state.bag.paper < 1) { state.bag.paper += PAPER.spare; ui.toast(WORDS.spare, { kind: 'item' }); }
    this.save();
    this.hero('idle');
  }

  // ------------------------------------------------------------------ the radio

  /** Hum at the player's ear, at once. */
  buzz(k) { this.game.audio.hum(k, this.game.player); }
  /** The first n lines of the tune, with nothing else playing. */
  async tune(n) {
    const { audio, ui, player: p } = this.game;
    this.mute = true;
    audio.music(null, { fade: 0.4 });
    await this.wait(0.6);
    ui.anchor('tune', { x: p.x, y: p.y + 2, z: p.z }, { icon: '♪', tone: 'calm' });
    await this.wait(min(12, (audio.melody(n) || 2) + 0.3));
    ui.unanchor('tune');
    this.mute = false;
    this.piece = undefined;
  }

  // ------------------------------------------------------------------ every frame

  /** What is to be done now, as the player reads it. */
  objective() {
    const { goal } = STEP[this.step], { flags } = this;
    if (typeof goal === 'string') return goal;
    for (const k in goal) if (k === 'or' || !flags[k] || (flags[k] === 'lost' && k.startsWith('duel_'))) return k === 'three' ? goal[k] + this.fill(WORDS.count, { n: min(3, this.party.length + this.state.home.length) }) : goal[k];
    return '';
  }
  hints() {
    const { hints } = STEP[this.step];
    if (!hints || Array.isArray(hints)) return hints;
    for (const k in hints) if (k === 'or' || !this.flags[k] || (this.flags[k] === 'lost' && k.startsWith('duel_'))) return hints[k];
    return null;
  }

  /** Where the paper crane leads: to the mark; where there is none, only somebody who gets nowhere. */
  errand() {
    const { goal } = this;
    if (goal.on) return goal;
    if (this.step === 'bamboo') return LEAD.hum;
    if (this.step !== 'explore' || this.flags.three || this.busy) return null;
    const { x, z } = this.game.player, have = new Set([...this.party, ...this.state.home].map((y) => y.id));
    if (this.game.wild.list?.some((w) => !have.has(w.species) && hypot(w.x - x, w.z - z) < 30)) return null; // there is one
    if (this.lead && !have.has(this.lead.kind)) return this.lead;
    return (this.lead = LEAD.wild.filter((p) => !have.has(p.kind)).sort((a, b) => hypot(a.x - x, a.z - z) - hypot(b.x - x, b.z - z))[0] ?? null);
  }

  /** The nearest person or thing the button would do something with; who is waited for goes before the bystanders. */
  find() {
    const { x, z } = this.game.player, { who } = this.goal;
    if (this.goal.on && who && !who.seat && hypot(who.actor.x - x, who.actor.z - z) < REACH) return who;
    const p = this.folk.near(x, z, REACH);
    let best = p, least = p ? hypot(p.actor.x - x, p.actor.z - z) : Infinity;
    for (const t of this.things) { const d = hypot(t.x - x, t.z - z); if (d < t.r && d < least + (p ? -0.8 : 0) && t.on()) { best = t; least = d; } }
    return best;
  }
  /** Does what the button says. */
  act() {
    const found = this.busy || this.game.mode !== 'field' ? null : this.find();
    if (!found) return false;
    if (found.actor) this.talk(found.id); else Promise.resolve(found.act()).catch((e) => this.trouble(e));
    return true;
  }

  update(dt) {
    const { game } = this, { mode, ui, audio } = game;
    if (!this.folk) return;
    this.folk.update(dt);
    this.yards.update(dt);
    const dark = min(1, max(0, (game.hour > 12 ? game.hour - 17.8 : 6 - game.hour) / 1.6));
    this.lamps.update(dt, dark);
    game.actors.dark = dark;
    if (mode === 'title' || mode === 'loading') return;
    const field = mode === 'field' && !this.busy;
    this.guide.update(dt, this.errand());
    this.mark();
    this.music();
    if (this.humming || this.humShown >= 0) this.hum();
    if ((this.hudIn -= dt) <= 0 || field !== this.view.visible) {
      this.hudIn = 0.25;
      const v = this.view;
      v.visible = field; v.objective = this.objective(); v.paper = this.state.bag.paper; v.party = this.party;
      ui.hud(v);
    }
    if (mode === 'battle' && this.folk.seated && (this.cheerIn -= dt) <= 0) { this.cheerIn = 4 + this.random() * 5; this.folk.cheer(this.random() < 0.3); }
    if (!field) return;
    this.state.time += dt;
    this.button();
    if (this.busy) return;
    for (let i = 0; i < this.waits.length; i++) if (this.waits[i].fn()) { this.waits.splice(i, 1)[0].done(); return; }
    this.messages(dt);
    if ((this.lookIn -= dt) <= 0) { this.lookIn = 0.5; this.around(); this.edge(); }
    if ((this.saveIn -= dt) <= 0) this.save();
  }

  /** Who runs against the end of the world hears why it ends; once, until he has been away from it. */
  edge() {
    const { player: p, ui } = this.game, out = max(Math.abs(p.x), Math.abs(p.z));
    if (out > PLAYABLE - 1.5) { if (!this.atEdge) { this.atEdge = true; ui.toast(WORDS.edge); } } else if (out < PLAYABLE - 25) this.atEdge = false;
  }

  button() {
    const { input, ui } = this.game, found = this.find(), n = this.near2;
    if (found !== this.found) {
      this.found = found;
      input.setPrompt(found ? found.prompt ?? WORDS.talk : null);
      if (found?.actor && found !== this.goal.who) ui.anchor('near', n, { icon: '…', text: NAMES[found.id], tone: 'calm' }); else ui.unanchor('near');
    } else if (found && input.prompt === null) input.setPrompt(found.prompt ?? WORDS.talk);
    if (found?.actor) { const a = found.actor; n.x = a.x; n.z = a.z; n.y = a.y + a.def.height + 0.3; }
    if (found && input.pressed('act')) { this.found = null; this.act(); }
    if (found) { this.rung = null; return; }
    // Nothing to do, but a bell to ring. Keys are told once per ride, a button shows it all the time.
    const { ride, isTouch } = this.game, word = ride?.kind && (isTouch || ride.time < 5) ? ride.word : null;
    if (word !== (this.rung ?? null) || (word && input.prompt !== word)) { this.rung = word; input.setPrompt(word); }
    if (ride?.kind && input.pressed('act')) ride.ring();
  }

  /** Messages wait for each other; the master writes when nothing goes forward. */
  messages(dt) {
    this.idle += dt;
    const { ui } = this.game;
    if ((this.noteIn -= dt) <= 0 && this.notes.length) { this.noteIn = 5; ui.phone({ from: NAMES.chu, text: this.notes.shift() }); }
    if (this.idle < (this.hinted ? HINT_NEXT : HINT) || this.notes.length) return;
    const hints = this.hints();
    if (hints) ui.phone({ from: NAMES.chu, text: hints[this.hinted % hints.length] });
    this.idle = 0;
    this.hinted++;
  }

  /** Where the player is: names of places, and what the master has to say about them. */
  around() {
    const { game, flags } = this, { x, z } = game.player, place = inTown(x, z) ? 'town' : regionAt(x, z)?.id;
    if (this.folk.seated && this.step === 'free' && hypot(x - HALL.x, z - HALL.z) > 48) this.folk.crowd(false);
    if (!place || flags[`at_${place}`] || !WORDS.places[place] || this.index < STEP.bridge.index) return;
    flags[`at_${place}`] = true;
    game.ui.banner(...WORDS.places[place]);
    if ((place === 'meadow' || place === 'bamboo') && !flags.fierce) { flags.fierce = true; this.note('fierce'); }
  }

  music() {
    const { game } = this;
    if (this.mute || game.mode === 'battle') return;
    const { x, z } = game.player, piece = game.hour > 19.5 || game.hour < 5.5 ? 'night' : inTown(x, z) ? 'town' : 'mountain';
    if (piece === this.piece) return;
    const fade = this.piece ? 2.5 : 1.2;
    this.piece = piece;
    game.audio.music(piece, { fade });
  }

  /** The radio in the bag: louder and with more letters the nearer one is. */
  hum() {
    const { game } = this, { player: p, ui, audio } = game, d = hypot(p.x - SPOTS.repeller.x, p.z - SPOTS.repeller.z), k = max(0, 1 - d / 170);
    if (game.mode === 'battle') return;
    const n = this.humAt ??= { x: 0, y: 0, z: 0 }, step = k <= 0 ? -1 : d < 32 ? 2 : d < 80 ? 1 : 0, shown = this.humming && !this.busy && game.mode === 'field' && !this.found && step >= 0 && game.time % 5 < 1.7 ? step : -1;
    if (this.humming) audio.hum(0.12 + 0.75 * k * k, p);
    n.x = p.x; n.y = p.y + 2; n.z = p.z;
    if (shown === this.humShown) return;
    this.humShown = shown;
    if (shown < 0) ui.unanchor('hum'); else ui.anchor('hum', n, { icon: '♪', text: WORDS.hum[shown], tone: 'calm' });
  }
}

/** Lamplight: the hall, and most of the streets. */
const lamplight = (x, z) => (Math.abs(x - HALL.x) < 17 && Math.abs(z - HALL.z) < 24 ? 1 : inTown(x, z) ? 0.5 : 0);
const LEAD = {
  hum: { x: SPOTS.bambooClearing.x, z: SPOTS.bambooClearing.z, late: 20 },
  wild: [{ kind: 'wulian', x: 52, z: 152 }, { kind: 'jieke', x: SPOTS.steppingStones.x, z: SPOTS.steppingStones.z }, { kind: 'dingdang', x: 176, z: 150 }].map((p) => ({ ...p, late: 15 })),
};
const NEEDED = new Set(['dingxiaohe', 'luxiaoman', 'gaoliang', 'tiansui']); // matches of the chapter: again only in free play
