// The story of 道士下山 without a picture: a small stand-in for the game and a bot that goes where the story sends it.
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { test } from 'node:test';
import { Actor, actorDef } from '../src/game/actors.js';
import '../src/game/models/index.js';
import * as LINES from '../src/game/data/lines.js';
import { CARDS, CROWD, DEALS, DUELS, FOLK, HABITS, OBSTACLES, SEATS, STEP, STEPS } from '../src/game/data/story.js';
import { HALL, PEOPLE, SPOTS } from '../src/game/data/places.js';
import { TALISMANS } from '../src/game/data/talismans.js';
import { YAO } from '../src/game/data/yao.js';
import { createStore, decode, encode, mend, newState } from '../src/game/story/save.js';
import { createYao } from '../src/game/battle/rules.js';
import { Story } from '../src/game/story/story.js';

const shelf = () => { const m = new Map(); return { localStorage: { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k) } }; };
const flush = () => new Promise((done) => setImmediate(done));
const text = (o) => [o.name ?? o.from ?? '', o.text];

/** Everything the story touches. outcome(spec, n) decides the fights, choose(o) the answers. */
function fake({ win = shelf(), outcome = (spec) => (spec.sure ? 'caught' : 'win'), choose = null, query = '', seen = new Map() } = {}) {
  const listeners = new Map(), timers = new Set();
  const log = { lines: [], notes: [], toasts: [], banners: [], fights: [], music: [], sfx: new Set(), seals: 0 };
  const now = async (v) => v, list = [];
  const game = {
    mode: 'loading', time: 0, hour: 7, errors: [], query: new URLSearchParams(query), isTouch: false, scene: null, log,
    on(type, fn) { listeners.set(type, [...(listeners.get(type) ?? []), fn]); }, emit(type, data) { for (const fn of listeners.get(type) ?? []) fn(data); },
    setMode(mode) { game.mode = mode; }, wait: (s) => new Promise((done) => timers.add({ at: game.time + s, done })),
    setHour(h, s = 0) { if (s) game.shift = { from: game.hour, to: h, t: 0, seconds: s }; else { game.hour = h; game.shift = null; } },
    ground: { heightAt: () => 10, props: { resolve: () => false }, sight: () => 1, push: () => false, slopeAt: () => 0, waterAt: () => -Infinity, isOpen: () => true, surfaceAt: () => 'grass', bridges: [] },
    actors: { list, prepare(id) { assert.ok(actorDef(id), `no model ${id}`); }, add(id, o) { this.prepare(id); const a = new Actor(actorDef(id), o); list.push(a); return a; }, remove(a) { const i = list.indexOf(a); if (i >= 0) list.splice(i, 1); } },
    input: { prompt: null, setPrompt(p) { this.prompt = p; }, pressed: () => false },
    rig: { shot() { return now(); }, release: () => now(), track() {} },
    companion: { actor: null, visible: true, refresh() {} }, wild: { enabled: true, calmed: [], calm(id) { this.calmed.push(id); }, release() {} },
    audio: { start() {}, music(n) { log.music.push(n); }, sfx(n) { log.sfx.add(n); }, hum() {}, melody: () => 2 },
    ui: {
      title: ({ hasSave }) => now({ hero: 'dong', fresh: !hasSave }), fade: () => now(), hud(o) { game.objective = o.objective; }, anchor() {}, unanchor() {},
      toast(t) { log.toasts.push(t); }, banner(...t) { log.banners.push(t); },
      say(o) { log.lines.push(text(o)); assert.notEqual(game.mode, 'field', `said while walking: ${o.text}`); return now(); },
      phone(o) { (game.mode === 'field' ? log.notes : log.lines).push(text(o)); return now(); },
      choose(o) { // another answer every time, "leave it" only when there is nothing else
        const key = o.prompt + o.options.map((q) => q.label).join(), n = seen.get(key) ?? 0;
        seen.set(key, n + 1);
        return now(choose?.(o, n) ?? (o.options.at(-1).label === LINES.YARDS.leave ? n % (o.options.length - 1) : 0));
      },
      battle: { result(o) { if (o.seal) log.seals++; return now(); } },
    },
    stage: { async fight(spec) {
      const mode = game.mode, result = { outcome: outcome(spec, log.fights.length, log.fights) };
      game.setMode('battle');
      log.fights.push({ kind: spec.kind, name: spec.foe.name, outcome: result.outcome, tutorial: spec.tutorial, music: spec.music, team: spec.foe.team.map((y) => [y.id, y.level]) });
      await game.wait(1);
      for (const y of game.state.party) y.level = Math.max(y.level, 10);
      if (result.outcome === 'caught') result.caught = spec.foe.team[0];
      game.setMode(mode);
      return result;
    } },
    tick(dt) {
      game.time += dt;
      for (const t of timers) if (game.time >= t.at) { timers.delete(t); t.done(); }
      if (game.shift) { const s = game.shift, k = Math.min(1, (s.t += dt) / s.seconds); game.hour = s.from + (s.to - s.from) * k; if (k >= 1) game.shift = null; }
      story.update(dt);
    },
  };
  const actor = game.actors.add('hero-mang', { x: 0, z: 0 });
  game.player = { actor, get x() { return actor.x; }, get y() { return actor.y; }, get z() { return actor.z; }, get yaw() { return actor.yaw; }, teleport(x, z, yaw = 0) { actor.x = x; actor.z = z; actor.yaw = yaw; }, face(x, z) { actor.faceTo(x, z); } };
  game.store = createStore(win);
  const story = game.story = new Story(game);
  story.prepare();
  return game;
}

/** Where the bot goes next. */
function errand(game) {
  const { story } = game, { flags, step } = story;
  if (story.yards.open) { const t = story.yards.things.find((q) => q.on()); if (t) return t; }
  if (step === 'explore' && !flags.three) return story.idle > 0.3 ? 'meet' : null;
  if (step === 'bamboo') return SPOTS.repeller;
  return story.target;
}
/** Plays until `done`, at most `limit` seconds of game time. */
async function play(game, done, limit = 1500) {
  const { story, player } = game, end = game.time + limit;
  let stuck = 0;
  while (!done()) {
    assert.ok(game.time < end, `stuck in ${story.step} at ${[player.x, player.z].map(Math.round)}: "${story.objective()}", busy ${story.busy}, mode ${game.mode}`);
    game.tick(0.1);
    await flush();
    if (game.errors.length) throw game.errors[0];
    if (game.mode !== 'field' || story.busy) continue;
    const to = errand(game);
    if (!to) continue;
    if (to === 'meet') { story.contact({ species: 'jieke', level: 6, actor: game.actors.add('jieke', { x: player.x, z: player.z }) }, 'normal'); await flush(); continue; }
    const dx = to.x - player.x, dz = to.z - player.z, d = Math.hypot(dx, dz);
    if (d > 1.4) { stuck = 0; const s = Math.min(d - 1.2, 2.4); player.teleport(player.x + (dx / d) * s, player.z + (dz / d) * s, Math.atan2(dx, dz)); } else if (++stuck > 8) { stuck = 0; story.act(); await flush(); }
  }
}
const start = async (o) => { const game = fake(o); await game.story.begin(); return game; };
const finished = (game) => () => game.story.step === 'free' && !game.story.busy;
const catchWild = (spec) => (spec.sure || (spec.kind === 'wild' && spec.canCatch !== false) ? 'caught' : 'win');

test('the chapter can be played from the telephone to the lights of the silos', async () => {
  const game = await start({ outcome: catchWild });
  assert.equal(game.state.hero, 'dong');
  await play(game, finished(game));
  const { state, log } = game;
  assert.deepEqual(state.seals, ['mancang']);
  assert.equal(log.seals, 1);
  assert.deepEqual([...state.talismans].sort(), ['chun', 'ding', 'hu', 'lei']);
  assert.equal(state.loadout.length, 3);
  assert.ok(state.party.length >= 3 && state.party.some((y) => y.id === 'weishan'));
  assert.ok(state.party.some((y) => y.id === 'zaobeng2'), 'the companion of the first hour grows up');
  assert.deepEqual(log.fights.map((f) => f.name), [YAO.weishan.name, YAO.weishan.name, '丁小鹤', LINES.SULKING, YAO.jieke.name, '陆小满', '高粱', '田穗']);
  assert.deepEqual(log.fights.slice(0, 2).map((f) => f.tutorial), ['fight', 'pact']);
  assert.deepEqual(log.fights.at(-1).team, [['wulian', 8], ['dingdang', 8], ['suisui', 10]]);
  assert.equal(log.fights.at(-1).music, 'master');
  assert.ok(log.music.filter((m) => m === 'mountain' || m === 'town').length >= log.fights.length - 1, `the field has its music back after every fight: ${log.music}`);
  assert.ok(game.wild.calmed.includes('bamboo') && game.wild.enabled);
  assert.ok(game.hour > 19.5 && log.banners.some(([t]) => t === '第一章 完'));
  assert.ok(state.bag.paper >= 10);
  assert.equal(game.story.extras.length, 0, 'nobody is left standing about');
});

test('losing costs nothing: every fight is lost once, and the chapter still ends', async () => {
  const lost = new Map();
  const game = await start({ outcome: (spec) => { const n = (lost.get(spec.foe.name) ?? 0) + 1; lost.set(spec.foe.name, n); if (n === 1 && !(spec.kind === 'wild' && !spec.sure && spec.canCatch !== false)) return 'lost'; return catchWild(spec); }, choose: (o, n) => (o.options[1].label === LINES.CHOICES.duel.options[1][0] ? (n + 1) % 2 : o.options[0].label === LINES.CHOICES.deal.options[0][0] ? 1 : null) });
  await play(game, finished(game), 2400);
  assert.equal(game.story.flags.deal, 'timer');
  assert.equal(game.story.flags.duel_dingxiaohe, 'lost', 'one may go on after losing to a child');
  assert.equal(game.story.flags.duel_tiansui, 'win');
});

test('Lu Xiaoman lets one pass after the second defeat; whoever walks on without her meets her at the gate', async () => {
  const game = await start({ outcome: (spec) => (spec.foe.name === '陆小满' ? 'lost' : catchWild(spec)) });
  game.story.jump('explore');
  game.story.join(game.story.make('jieke', 6));
  await play(game, () => game.story.flags.again_luxiaoman && !game.story.busy);
  game.player.teleport(HALL.gate.x, HALL.gate.z + 2);
  await play(game, () => game.story.step === 'hall');
  assert.equal(game.log.fights.length, 2);
});

test('a player who hurries past everybody is caught up with', async () => {
  const game = await start({ outcome: catchWild });
  await play(game, () => game.story.step === 'firstFight' && !game.story.busy);
  game.player.teleport(-46, -62); // right down at the bridge
  await play(game, () => game.story.step === 'bridge' && !game.story.busy);
  game.player.teleport(-20, 10); // and into the square
  for (let i = 0; i < 80; i++) { game.tick(0.1); await flush(); }
  assert.equal(game.log.fights.length, 3);
});

test('a pact that ends in a victory still brings the companion', async () => {
  const game = await start({ outcome: () => 'win' });
  await play(game, () => game.story.step === 'bridge');
  assert.deepEqual(game.state.party.map((y) => y.id), ['zaobeng', 'weishan']);
});

test('the game goes on from what was saved, after every step and in the middle of them', async () => {
  const win = shelf(), seen = new Map(); // the player remembers what was wrong
  let game = await start({ win, seen, outcome: catchWild }), visits = 0;
  for (let i = 0; i < 400 && !finished(game)(); i++) {
    const at = game.time;
    try { await play(game, () => finished(game)() || game.time > at + 4, 60); } catch (e) { throw new Error(`visit ${visits}: ${e.message}`, { cause: e }); }
    if (finished(game)()) break;
    if (game.mode !== 'field' || game.story.busy) continue; // the page may close at any time, but only what is saved counts
    const { step, flags } = game.state;
    game.story.save();
    game = await start({ win, seen, outcome: catchWild });
    visits++;
    assert.equal(game.state.step, step);
    assert.deepEqual(game.state.flags, flags);
  }
  assert.ok(visits >= 6 && finished(game)(), `${visits} visits, ${game.state.step}`);
  assert.deepEqual(game.state.seals, ['mancang']);
});

test('jump() starts every step with a party, an objective and something to do', async () => {
  for (const { id } of STEPS) {
    const game = await start({ query: `step=${id}`, outcome: catchWild }), { story } = game;
    for (let i = 0; i < 30; i++) { game.tick(0.1); await flush(); }
    assert.deepEqual(game.errors, []);
    assert.ok(story.objective().length > 3, id);
    if (id !== 'start') assert.ok(story.party.length > 0 && game.state.loadout.length <= 3, id);
    const again = decode(encode(game.state));
    assert.deepEqual(again.flags, game.state.flags);
    assert.deepEqual(again.party.map((y) => [y.uid, y.id, y.level]), game.state.party.map((y) => [y.uid, y.id, y.level]));
    if (id === 'start') continue;
    const next = STEPS[STEP[id].index + 1]?.id;
    if (next) await play(game, () => story.step === next);
  }
});

test('the lens glides to what is near and cuts to what is far', async () => {
  const game = await start({ query: 'step=explore' }), { story } = game, shots = [];
  game.rig.shot = (o) => { shots.push(o.seconds); return Promise.resolve(); };
  const at = { x: 0, y: 11, z: 0 };
  game.camera = { position: { x: 5, y: 12, z: 0 } };
  story.look(at, { from: [3, 1.5, 0], seconds: 0.9 });
  game.camera.position.x = 60;
  story.look(at, { from: [3, 1.5, 0], seconds: 0.9 });
  assert.deepEqual(shots, [0.9, 0]);
});

test('after a match the two stand before each other, and a fence keeps nobody out of the picture', async () => {
  const game = await start({ query: 'step=hall' }), { story, player } = game, a = story.folk.get('gaoliang').actor, far = () => Math.hypot(a.x - player.x, a.z - player.z), fight = game.stage.fight, shots = [];
  await story.scene(async () => {
    game.stage.fight = async (spec) => { const r = await fight.call(game.stage, spec); player.teleport(a.x + 8, a.z, 0); return r; };
    const done = story.fight({ kind: 'duel', foe: { name: '高粱', npc: a, team: [createYao('wulian', 8)] } });
    for (let i = 0; i < 20; i++) { game.tick(0.1); await flush(); }
    await done;
    assert.ok(far() > 1.5 && far() < 3, `${far()} m apart`);
    // He runs up, a fence between them stops him.
    player.teleport(100, 20, 0);
    a.x = 100; a.z = 15;
    game.ground.rails = [[90, 18, 110, 18]];
    game.rig.shot = (o) => { shots.push(o); return Promise.resolve(); };
    story.folk.go = async () => { a.z = 17.6; };
    const near = story.overtake('gaoliang', 2.2);
    for (let i = 0; i < 40; i++) { game.tick(0.1); await flush(); }
    await near;
    assert.ok(a.z > 18 && far() < 2.5, `at ${a.x}, ${a.z}`);
    story.frame(a);
    assert.equal(shots.at(-1).seconds, 0, 'a cut, or one sees him jump');
  });
});

test('at the end of the world one is told why, once', async () => {
  const game = await start({ query: 'step=explore' }), { story, player, log } = game, told = () => log.toasts.filter((t) => t === LINES.WORDS.edge).length;
  for (const [x, n] of [[0, 0], [231.8, 1], [225, 1], [231.8, 1], [180, 1], [231.8, 2]]) { player.teleport(x, 40); story.edge(); assert.equal(told(), n); }
});

test('starting over from the menu puts the menu away before the title comes up', async () => {
  const game = await start({ query: 'step=explore' }), seen = [];
  game.setMode('menu');
  game.ui.menu = { close() { seen.push(game.mode); game.setMode('field'); } };
  const title = game.ui.title;
  game.ui.title = (o) => { seen.push(game.mode); return title(o); };
  game.restart();
  assert.deepEqual(seen, ['menu', 'title']);
});

test('everybody has something to say in every step, and nothing breaks', async () => {
  for (const { id } of STEPS.slice(3)) {
    if (id === 'seal') continue; // one long scene
    const game = await start({ query: `step=${id}`, outcome: catchWild, choose: (o) => o.options.length - 1 }), { story, player, log } = game;
    for (let i = 0; i < 40; i++) { game.tick(0.1); await flush(); }
    for (const who of Object.keys(PEOPLE)) for (let round = 0; round < 3; round++) {
      const p = story.folk.get(who);
      if (p.seat || story.step !== id) continue;
      const said = log.lines.length;
      player.teleport(p.actor.x + 1, p.actor.z);
      story.talk(who);
      for (let i = 0; i < 60 && (story.busy || !i); i++) { game.tick(0.1); await flush(); }
      assert.ok(log.lines.length > said, `${who} is silent in ${id}`);
      assert.deepEqual(game.errors, []);
      assert.equal(game.mode, 'field');
    }
  }
});

test('paper is never out of reach, and the master writes when nothing goes on', async () => {
  const game = await start({ query: 'step=radio' }), { story, player, log } = game;
  const run = async (s) => { for (let t = 0; t < s; t += 0.1) { game.tick(0.1); await flush(); } };
  await run(8);
  game.state.bag.paper = 0;
  story.flags.met_monainai = true;
  player.teleport(PEOPLE.monainai.x, PEOPLE.monainai.z + 1.2);
  assert.ok(story.act());
  await run(3);
  assert.equal(game.state.bag.paper, 5);
  game.state.bag.paper = 0;
  player.teleport(-6, 28);
  assert.ok(story.act());
  await run(4);
  assert.equal(game.state.bag.paper, 2);
  assert.equal(game.state.rest, 'square');
  player.teleport(60, 60);
  story.touch();
  const before = log.notes.length;
  await run(85);
  assert.equal(log.notes.length, before, 'no hint before its time');
  await run(8);
  assert.equal(log.notes.length, before + 1);
});

test('rematches in free play keep up with the player', async () => {
  const game = await start({ query: 'step=free', outcome: catchWild }), { story, player, log } = game;
  for (const y of story.party) y.level = 14;
  const p = story.folk.get('dingxiaohe').actor;
  player.teleport(p.x + 1, p.z);
  story.talk('dingxiaohe');
  for (let i = 0; i < 60; i++) { game.tick(0.1); await flush(); }
  assert.deepEqual(log.fights.at(-1).team, [['weishan', 13]]);
});

// ------------------------------------------------------------------ saving

test('codes and stores keep a game, and refuse what is none', () => {
  const state = newState('dong');
  Object.assign(state, { step: 'parcel', party: [{ uid: 'a', id: 'zaobeng', name: '锅盖', level: 7, xp: 3, hp: 9999, maxHp: 1, moves: ['x'] }, { uid: 'a', id: 'nobody', level: 3 }, { uid: 'a', id: 'weishan', level: 5, xp: 0, hp: 4 }], loadout: ['hu', 'zzz'], talismans: ['hu', 'lei', 'hu'], pos: [1, 2, 3], time: 12.5 });
  const code = encode(state), back = decode(code);
  assert.match(code, /^[\x21-\x7e]+$/);
  assert.deepEqual(back.party.map((y) => [y.uid, y.id, y.name]), [['a', 'zaobeng', '锅盖'], ['a+', 'weishan', YAO.weishan.name]]);
  assert.ok(back.party[0].hp === back.party[0].maxHp && back.party[1].hp === 4);
  assert.deepEqual([back.talismans, back.loadout, back.pos], [['hu', 'lei'], ['hu'], [1, 2, 3]]);
  assert.deepEqual(decode(code.replace(/(.{20})/g, '$1\n ')), back, 'line breaks of a chat do not matter');
  for (const bad of ['', 'hello', code.slice(0, -1), code.replace('A', 'B'), null, `${code}x`]) assert.equal(decode(bad), null);
  for (const bad of [null, 5, [], {}, { v: 2, step: 'start' }, { v: 1, step: 'toString' }, { v: 1, step: 'hall', party: [] }]) assert.equal(mend(bad), null);

  const shut = { get localStorage() { throw new Error('sandbox'); }, name: '' };
  const store = createStore(shut);
  assert.equal(store.load(), null);
  assert.ok(store.save(state));
  store.set('text', 1.2);
  const later = createStore({ get localStorage() { throw new Error('sandbox'); }, name: shut.name });
  assert.equal(later.load().step, 'parcel');
  assert.equal(later.setting('text'), 1.2);
  later.clear();
  assert.equal(later.load(), null);
  assert.equal(later.setting('text'), 1.2);
  assert.equal(createStore({ name: 'daoshi:{broken', get localStorage() { throw new Error('sandbox'); } }).load(), null);
});

test('the record of an artifact: found at the title, offered during a game, written once in a while', async () => {
  const state = (time, step = 'parcel') => { const s = newState('dong'); s.step = step; s.party = [createYao('zaobeng', 7)]; s.time = time; return s; };
  const page = (code, o = {}) => {
    const writes = [], doc = { get: async () => { if (o.fails) throw new Error('offline'); return { exists: code !== undefined, data: () => ({ code }), metadata: { fromCache: !!o.cached } }; }, set: async (v) => { writes.push(v.code); } };
    return { writes, win: { name: '', get localStorage() { throw new Error('sandbox'); }, claude: { use: async (n) => ({ db: { doc: (path) => { assert.equal(path, 'data/users/u1/daoshi'); return doc; } }, user: { id: async () => 'u1' } })[n] ?? null } } };
  };
  let clock = 0;
  const now = () => clock, idle = async () => { for (let i = 0; i < 20; i++) await null; };
  // Before anything was played: it is simply there.
  let p = page(encode(state(900))), store = createStore(p.win, now), told = 0;
  store.onArrive = () => { told++; };
  assert.equal(store.lasting, false);
  await store.ready;
  assert.deepEqual([told, store.load().time, store.lasting, store.found], [1, 900, true, null]);
  store.save(state(910)); await idle();
  store.save(state(930)); await idle();
  assert.equal(p.writes.length, 1, 'autosaves of one step wait');
  store.flush(); await idle();
  assert.equal(decode(p.writes[1]).time, 930);
  store.save(state(940, 'radio')); await idle();
  assert.equal(p.writes.length, 3, 'a new step goes at once');
  store.clear(); await idle();
  assert.equal(p.writes[3], null);
  // A new game was already on: both are kept until somebody has chosen.
  for (const take of [true, false]) {
    p = page(encode(state(900))); store = createStore(p.win, now);
    store.save(state(5, 'bridge'));
    await store.ready; await idle();
    assert.equal(store.found.time, 900);
    store.save(state(25, 'bridge')); await idle();
    assert.equal(p.writes.length, 0);
    store.answer(take); await idle();
    assert.equal(store.load().time, take ? 900 : 25);
    if (!take) assert.equal(decode(p.writes[0]).time, 25);
  }
  // Nothing there, no answer, no such thing: the game does not notice.
  for (const [q, wrote] of [[page(undefined), 1], [page(undefined, { cached: true }), 0], [page('junk'), 1], [page(null, { fails: true }), 0], [{ win: { name: '', claude: { use: async () => null } }, writes: [] }, 0], [{ win: { name: '' }, writes: [] }, 0]]) {
    store = createStore(q.win, now);
    store.save(state(5));
    await store.ready; await idle();
    assert.deepEqual([q.writes.length, store.found, store.load().time], [wrote, null, 5]);
  }
});

// ------------------------------------------------------------------ words

/** Every string of a value, with its path. */
function* strings(v, path = '') { if (typeof v === 'string') yield [path, v]; else if (v && typeof v === 'object') for (const [k, o] of Object.entries(v)) yield* strings(o, `${path}.${k}`); }
const FORBIDDEN = ['宝可梦', '口袋妖怪', '精灵球', '训练家', '徽章', '塞尔达', '四天王', '道馆', '死', '杀', '血', '打败', '战败', '灵异', '驱魔', '捉妖', '菩萨', '玉皇', '太上老君', '无量天尊'];

test('every line on the screen is short, clean and said by somebody who exists', () => {
  const words = [...strings(LINES), ...strings(STEPS.map(({ goal, hints }) => ({ goal, hints })))];
  assert.ok(words.length > 300);
  for (const [path, raw] of words) {
    if (/^[a-z-]+$/.test(raw)) continue;
    const t = raw.includes('|') ? raw.slice(raw.indexOf('|') + 1) : raw, shown = [...t.replace('{name}', '阿芒').replace(/\{\w+\}/g, '旺火炉')].length;
    assert.ok(shown <= 24, `${path}: ${shown} characters: ${t}`);
    assert.ok(!/人妖|妖人/.test(t.replace(/[^\p{L}]/gu, '')), `${path}: ${t}`);
    assert.ok(!/[\u{1F000}-\u{1FFFF}]/u.test(t), `${path}: ${t}`);
    for (const w of FORBIDDEN) assert.ok(!t.includes(w), `${path}: ${w} in ${t}`);
    if (raw.includes('|')) { const who = raw.slice(0, raw.indexOf('|')); assert.ok(who === '' || LINES.NAMES[who], `${path}: nobody is called ${who}`); }
  }
  for (const [key, lines] of [...Object.entries(LINES.SCENES), ...Object.entries(LINES.NOT_YET), ...LINES.WAKE.entries(), ['temple', LINES.WAKE_TEMPLE]]) {
    let who = null, n = 0;
    for (const l of lines) { const w = l.slice(0, l.indexOf('|')); n = w === who ? n + 1 : 1; who = w; assert.ok(l.includes('|') && n <= 3, `${key}: ${w} says more than three lines in a row`); }
  }
});

test('nobody and nothing is missing', () => {
  for (const id of Object.keys(PEOPLE)) {
    const p = LINES.PEOPLE_LINES[id];
    assert.ok(LINES.NAMES[id] && actorDef(id) && HABITS[id], id);
    assert.ok(p.first.length && p.later.length && p.after.length, `${id}: a first meeting, a later line, a line after the hall`);
    for (const l of [p.first, ...p.later, ...p.after]) assert.ok(Array.isArray(l) && l.length <= 3, id);
    for (const step of Object.keys(p.at ?? {})) assert.ok(STEP[step], `${id}: ${step}`);
  }
  for (const [id, d] of Object.entries(DUELS)) {
    assert.ok(PEOPLE[id] && LINES.FIGHTS[id]?.start && LINES.FIGHTS[id].win && LINES.FIGHTS[id].lose && LINES.PEOPLE_LINES[id].offer && LINES.NOT_YET[id] && STEP[d.first], id);
    for (const [kind] of d.team) assert.ok(YAO[kind], kind);
    for (const t of d.talismans ?? []) assert.ok(TALISMANS[t], t);
  }
  for (const id of DEALS) assert.ok(LINES.SCENES[`deal_${id}`] && LINES.WORDS.deals[id] && LINES.PEOPLE_LINES.luoshen[`deal_${id}`], id);
  assert.equal(LINES.CHOICES.deal.options.length, DEALS.length);
  for (const o of OBSTACLES) for (const c of CARDS) assert.ok(LINES.YARDS[o.id][c] && LINES.YARDS.cards[c], `${o.id} ${c}`);
  for (const s of SEATS.filter((q) => !q.given)) assert.ok(LINES.YARDS.right[s.id] && LINES.YARDS.wrong[s.id]);
  for (const [id] of CROWD) assert.ok(PEOPLE[id] || FOLK[id], id);
  // Whatever the scripts ask for is there, and no words hide in the code.
  for (const f of readdirSync(new URL('../src/game/story/', import.meta.url))) {
    const src = readFileSync(new URL(`../src/game/story/${f}`, import.meta.url), 'utf8'), code = src.replace(/\/\/.*$/gm, '').replace(/\/\*[\s\S]*?\*\//g, '');
    assert.ok(!/[\u4e00-\u9fff]/.test(code), `${f}: words belong into data/lines.js`);
    for (const [, table, key] of code.matchAll(/\b(SCENES|WORDS|NOTES|YARDS|CHOICES)\.([a-zA-Z_]+)/g)) assert.ok(LINES[table][key], `${f}: ${table}.${key}`);
    for (const [, key] of code.matchAll(/\.(?:note\(|next\('\w+', )'(\w+)'\)/g)) assert.ok(LINES.NOTES[key], `${f}: note ${key}`);
  }
});
