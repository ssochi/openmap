// 道士下山: boots the game and owns the shared `game` object (docs/daoshi/contract.md).
// Development: `npm run dev`, then /game.html. Packaged by tools/game-artifact.mjs into one self-contained page.
import { WorldMap } from '../world/WorldMap.js';
import { openPack } from '../assets/pack.js';
import * as script from '../../maps/yunjiao.js';
import { ActorLayer, actorIds } from './actors.js';
import './models/index.js';
import { Engine, breather, nextPaint, warmAssets } from './engine.js';
import { createUI } from './ui/ui.js';
import { createAudio } from './audio/audio.js';
import { Input } from './field/input.js';
import { createGround } from './field/ground.js';
import { Player } from './field/player.js';
import { CameraRig } from './field/camera.js';
import { Companion } from './field/companion.js';
import { Wild } from './field/wild.js';
import { Ride } from './field/ride.js';
import { Beam } from './field/beam.js';
import { Wind } from './field/wind.js';
import { BattleStage } from './battle/stage.js';
import { Story } from './story/story.js';
import { createStore } from './story/save.js';

const style = document.createElement('style');
style.textContent = `
html, body, #app { touch-action: none; }
html, body { margin: 0; height: 100%; overflow: hidden; background: #2b3038; overscroll-behavior: none; }
#app { position: fixed; inset: 0; overflow: hidden; }
#app > canvas { position: absolute; inset: 0; width: 100%; height: 100%; display: block; outline: none; touch-action: none; user-select: none; -webkit-user-select: none; -webkit-touch-callout: none; }
#touch { position: absolute; inset: 0; z-index: 10; pointer-events: none; user-select: none; -webkit-user-select: none; }
#ui { position: absolute; inset: 0; z-index: 20; pointer-events: none; user-select: none; -webkit-user-select: none; }
`;
document.head.append(style);
const box = (id, parent) => { const e = document.createElement('div'); e.id = id; parent.append(e); return e; };
const app = box('app', document.body), touchRoot = box('touch', app), uiRoot = box('ui', app);

const query = new URLSearchParams(location.search);
const isTouch = query.has('touch') || matchMedia('(pointer: coarse)').matches || (navigator.maxTouchPoints > 0 && !matchMedia('(pointer: fine)').matches);
const listeners = new Map(), timers = new Set();

const game = {
  isTouch, app, uiRoot, touchRoot, query,
  ready: false,
  mode: 'loading', // loading | title | field | talk | battle | menu | cut
  time: 0, // seconds of play
  hour: 7, // time of day; setHour() moves the light
  errors: [],
  on(type, fn) { if (!listeners.has(type)) listeners.set(type, new Set()); listeners.get(type).add(fn); return () => listeners.get(type).delete(fn); },
  emit(type, data) { for (const fn of listeners.get(type) ?? []) fn(data); },
  setMode(mode) { if (mode === game.mode) return; const from = game.mode; game.mode = mode; game.emit('mode', { mode, from }); },
  /** Promise that resolves after `seconds` of game time (stands still while the page is hidden). */
  wait: (seconds) => new Promise((done) => { timers.add({ at: game.time + seconds, done }); }),
  /** Moves the time of day, over `seconds` (0 = at once, for cuts). */
  setHour(hour, seconds = 0) {
    if (!seconds) { game.hour = hour; game.shift = null; game.env.setTime(hour); } else game.shift = { from: game.hour, to: hour, t: 0, seconds };
  },
};
window.__game = game;

function fail(error) {
  const e = error instanceof Error ? error : new Error(String(error?.message || error));
  if (game.errors.length < 30) { game.errors.push(e); console.error(e); }
  if (!game.ready) game.ui?.fatal?.(e); // later errors are only logged: the game goes on
}
addEventListener('error', (e) => fail(e.error || e.message));
addEventListener('unhandledrejection', (e) => fail(e.reason));

/** Runs a part of the frame; one part that throws must not stop the others. */
const guard = (fn) => { try { fn(); } catch (e) { fail(e); } };

function frame(dt) {
  game.time += dt;
  for (const t of timers) if (game.time >= t.at) { timers.delete(t); t.done(); }
  if (game.shift) {
    const s = game.shift, k = Math.min(1, (s.t += dt) / s.seconds);
    game.hour = s.from + (s.to - s.from) * k;
    game.env.setTime(game.hour);
    if (k >= 1) game.shift = null;
  }
  guard(() => game.input.update(dt));
  guard(() => game.player.update(dt));
  guard(() => game.ride.update(dt)); // moves him instead when he rides
  guard(() => game.wild.update(dt));
  guard(() => game.companion.update(dt));
  guard(() => game.stage.update(dt));
  guard(() => game.story.update(dt));
  guard(() => game.rig.update(dt)); // writes the camera
  guard(() => game.ui.update(dt, game.camera));
  guard(() => game.audio.update(dt, game.camera));
}

/** What lives on while a menu lies over the frozen world. */
function still(dt) {
  guard(() => game.input.update(dt));
  guard(() => game.ui.update(dt, game.camera));
  guard(() => game.audio.update(dt, game.camera));
}

async function boot() {
  game.store = createStore();
  game.audio = createAudio();
  game.ui = createUI({ root: uiRoot, isTouch, game });
  const step = async (text, k) => { game.ui.loading(text, k); await nextPaint(); };
  await step('推开山门…', 0.05);
  document.getElementById('om-boot')?.remove();
  const engine = game.engine = new Engine({ app, choice: globalThis.__OPENMAP_QUALITY ?? query.get('quality') ?? game.store.setting('quality') ?? 'auto', touch: isTouch });
  Object.assign(game, { scene: engine.scene, camera: engine.camera, mobile: engine.mobile });
  engine.onLost = () => game.ui.fatal(new Error('画面中断了（显存不足或显卡重置）。进度已经保存，请重新打开页面。'));

  await step('铺开山谷与小镇…', 0.1);
  const map = game.map = new WorldMap(script.config);
  await script.default(map);
  Engine.mapSettings(map, engine.mobile);
  map.layer((ctx) => (game.actors = new ActorLayer(ctx)));
  await step('种下松林、竹林和茶树…', 0.28);
  const pack = globalThis.__OPENMAP_ASSETS;
  delete globalThis.__OPENMAP_ASSETS;
  await openPack(pack).load(map.scatterer.instances.map((i) => i.name));
  await warmAssets(pack?.plan, (k) => game.ui.loading('', 0.28 + 0.12 * k));
  await step('盖房子，拉电线…', 0.4);
  game.world = map.build(engine.scene);
  game.env = game.world.env;
  await step('把路扫一扫…', 0.5);
  game.ground = game.actors.ground = createGround(map);
  engine.attach(map, game.world);

  await step('叫醒妖怪们…', 0.54);
  const ids = actorIds(), breath = breather();
  for (let i = 0; i < ids.length; i++) { game.actors.prepare(ids[i]); game.ui.loading('', 0.54 + (0.1 * i) / ids.length); await breath(); }
  game.input = new Input(game);
  game.player = new Player(game);
  game.rig = new CameraRig(game);
  game.companion = new Companion(game);
  game.wild = new Wild(game);
  game.wind = new Wind(engine.scene);
  game.beam = new Beam(engine.scene);
  game.ride = new Ride(game);
  game.stage = new BattleStage(game);
  game.story = new Story(game);
  engine.onFrame = frame;
  engine.onStill = still;
  // Every full-screen menu lies over the last picture of the world; who stands in front of it is up to the menu.
  game.on('mode', ({ mode }) => { if (mode === 'menu') game.figure.open(); else if (game.figure.still) game.figure.close(); });
  await step('磨墨…', 0.65);
  game.story.prepare?.(); // models and places that must be there on the first picture
  frame(0);
  game.world.settle(engine.camera);
  game.figure.prepare();
  await engine.compile();
  game.figure.warm();
  await nextPaint();
  engine.frame(0);
  game.ready = true;
  engine.run();
  game.ui.hideLoading();
  await game.story.begin(); // title screen, new game or continue
}
boot().catch(fail);
