// The interface of 道士下山: pure helpers, the stroke, and every screen on a small stand-in for the DOM, where the clock
// is turned by hand. Above all: whatever is asked is answered, no matter what the player does or leaves undone.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';

// ------------------------------------------------------------------ a stand-in for the DOM

const listeners = new Map();
class El {
  constructor(tag = 'div') {
    this.tagName = tag.toUpperCase(); this.childNodes = []; this.parentNode = null; this.attributes = {}; this.on = {}; this.className = ''; this.value = ''; this.scrollTop = 0;
    this.style = { setProperty(k, v) { this[k] = v; } };
    this.dataset = new Proxy({}, { get: (_, k) => this.attributes[`data-${String(k)}`], set: (_, k, v) => { this.attributes[`data-${String(k)}`] = String(v); return true; } });
    const names = () => this.className.split(/\s+/).filter(Boolean), put = (l) => { this.className = l.join(' '); };
    this.classList = { add: (...c) => put([...new Set([...names(), ...c])]), remove: (...c) => put(names().filter((n) => !c.includes(n))), contains: (c) => names().includes(c), toggle: (c, on = !names().includes(c)) => { put(on ? [...new Set([...names(), c])] : names().filter((n) => n !== c)); return on; } };
  }
  get children() { return this.childNodes.filter((n) => n instanceof El); }
  get firstChild() { return this.childNodes[0] ?? null; }
  get lastChild() { return this.childNodes[this.childNodes.length - 1] ?? null; }
  get textContent() { return this.childNodes.map((n) => (n instanceof El ? n.textContent : n.text)).join(''); }
  set textContent(v) { this.replaceChildren(); if (v !== '') this.append(String(v)); }
  set innerHTML(v) { this.replaceChildren(); this.markup = v; if (v) this.append(new El('svg')); }
  get isConnected() { let e = this; while (e.parentNode) e = e.parentNode; return e === document.body; }
  get offsetParent() { return this.isConnected ? document.body : null; }
  get offsetWidth() { return 100; }
  get clientWidth() { return 390; }
  get clientHeight() { return 844; }
  setAttribute(k, v) { if (k === 'class') this.className = String(v); else this.attributes[k] = String(v); }
  getAttribute(k) { return this.attributes[k] ?? null; }
  adopt(kids) { return kids.map((k) => { if (!(k instanceof El)) return { text: String(k), get textContent() { return this.text; }, set textContent(v) { this.text = String(v); }, remove() {} }; k.remove(); k.parentNode = this; return k; }); }
  append(...kids) { this.childNodes.push(...this.adopt(kids)); }
  prepend(...kids) { this.childNodes.unshift(...this.adopt(kids)); }
  insertBefore(kid, ref) { const [k] = this.adopt([kid]), i = this.childNodes.indexOf(ref); this.childNodes.splice(i < 0 ? this.childNodes.length : i, 0, k); }
  replaceChildren(...kids) { for (const c of this.children) c.parentNode = null; this.childNodes = []; this.append(...kids); }
  remove() { const p = this.parentNode; if (p) { p.childNodes = p.childNodes.filter((n) => n !== this); this.parentNode = null; } }
  contains(e) { for (; e; e = e.parentNode) if (e === this) return true; return false; }
  matches(sel) { const m = /^\[([\w-]+)(?:="(.*)")?\]$/.exec(sel); return m ? (m[2] === undefined ? m[1] in this.attributes : this.attributes[m[1]] === m[2]) : sel.split('.').slice(1).every((c) => this.classList.contains(c)); }
  closest(sel) { for (let e = this; e; e = e.parentNode) if (e.matches?.(sel)) return e; return null; }
  querySelectorAll(sel) { return this.children.flatMap((c) => [...(c.matches(sel) ? [c] : []), ...c.querySelectorAll(sel)]); }
  querySelector(sel) { return this.querySelectorAll(sel)[0] ?? null; }
  addEventListener(type, fn) { (this.on[type] ??= []).push(fn); }
  dispatchEvent(e) { e.target ??= this; for (let n = this; n && !e.stopped; n = n.parentNode) for (const fn of n.on[e.type] ?? []) fn(e); }
  fire(type, more = {}) { this.dispatchEvent({ type, stopPropagation() { this.stopped = true; }, preventDefault() {}, ...more }); }
  click() { this.fire('click'); }
  focus() { document.activeElement = this; this.on.focus?.forEach((f) => f({})); }
  blur() { if (document.activeElement === this) document.activeElement = document.body; }
  select() {}
  setPointerCapture() {}
  getBoundingClientRect() { return { left: 0, top: 0, width: 200, height: 280 }; }
  getContext() { return new Proxy({}, { get: () => () => {}, set: () => true }); }
}
const define = (k, v) => Object.defineProperty(globalThis, k, { value: v, configurable: true, writable: true });
define('document', { createElement: (t) => new El(t), head: new El('head'), body: new El('body'), getElementById: () => null, activeElement: null });
define('innerWidth', 390); define('innerHeight', 844); define('devicePixelRatio', 2);
define('location', { reload() { this.reloaded = true; } });
define('addEventListener', (type, fn) => { if (!listeners.has(type)) listeners.set(type, new Set()); listeners.get(type).add(fn); });
define('Event', class { constructor(type) { this.type = type; } });

const { createUI } = await import('../src/game/ui/ui.js');
const { Clock, nextFocus } = await import('../src/game/ui/dom.js');
const { allSpecies, allTalismans, pages, range, reason, xpSteps } = await import('../src/game/ui/data.js');
const { P, project } = await import('../src/game/ui/hud.js');
const { badge, brush, face, hero, icon, logo, mark, seal, slip } = await import('../src/game/ui/icons.js');
const { pickable, reorder, toggleSlot, trade } = await import('../src/game/ui/menu.js');
const { RING, SLIP, Tracer, VARIANT_COUNT, grade, ringAt, strokePath } = await import('../src/game/ui/stroke.js');
const { STEP_COUNT, TIPS, roadPage, stairsLeft, stepsDone, wayAt } = await import('../src/game/ui/road.js');
const { eased } = await import('../src/game/ui/frame.js');
const { piece, rich, whose } = await import('../src/game/ui/words.js');
const { compile, unit } = await import('../src/game/ui/style.js');
const { act, createYao, legal, startBattle } = await import('../src/game/battle/rules.js');
const { need } = await import('../src/game/team.js');

/** An interface with a game around it; run(s) turns the clock, press(code) a key. */
function setup({ party = ['zaobeng', 'weishan', 'jieke'], settings = {} } = {}) {
  listeners.clear();
  document.body.replaceChildren();
  document.activeElement = document.body;
  const host = new El('div'), saved = { ...settings }, events = [];
  document.body.append(host);
  const game = {
    mode: 'field', setMode(m) { this.mode = m; }, emit: (type, data) => events.push([type, data]),
    state: { party: party.map((id, i) => createYao(id, 6 + i, { uid: `t${i}` })), home: [], talismans: ['hu', 'lei', 'ding', 'chun'], loadout: ['hu', 'lei'], seen: { weishan: true }, caught: { zaobeng: true }, seals: [] },
    store: { setting: (k) => saved[k] ?? null, set: (k, v) => { saved[k] = v; }, exportCode: () => 'CODE', importCode: (t) => (t === 'CODE' ? { v: 1 } : null), save: (s) => { saved.game = s; }, clear() { saved.cleared = true; } },
    restart() { this.restarted = true; },
  };
  const ui = createUI({ root: host, isTouch: false, game }), root = host.children[0];
  const run = async (seconds, dt = 1 / 20) => { for (let t = 0; t < seconds; t += dt) { ui.update(dt, null); if (Math.round(t / dt) % 4 === 0) for (let i = 0; i < 3; i++) await null; } for (let i = 0; i < 8; i++) await null; };
  const press = async (code) => {
    const e = { code, target: document.activeElement, prevented: false, preventDefault() { this.prevented = true; }, stopImmediatePropagation() { this.swallowed = true; } };
    for (const fn of listeners.get('keydown')) fn(e);
    await run(0.1);
    return e;
  };
  const all = (sel) => root.querySelectorAll(sel), one = (sel) => root.querySelector(sel), text = () => root.textContent;
  const watch = (promise) => { const w = { done: false, value: undefined }; promise.then((v) => { w.done = true; w.value = v; }); return w; };
  const label = (word) => all('.b').find((b) => b.textContent.includes(word));
  return { ui, game, root, run, press, all, one, text, watch, saved, events, label };
}
const camera = (z = 5) => ({ updateMatrixWorld() {}, matrixWorldInverse: { elements: [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, -z, 1] }, projectionMatrix: { elements: [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, -1, -1, 0, 0, -0.2, 0] } });
const wild = (s, o = {}) => startBattle({ kind: 'wild', me: { team: s.game.state.party, talismans: ['hu', 'lei', 'ding'], paper: 3 }, foe: { team: [createYao('weishan', 4)] }, seed: 2, ...o });

// ------------------------------------------------------------------ pure parts

test('pages: long speeches are cut at sentences, nothing is lost', () => {
  const long = '收音机没坏。我听了一上午，沙沙声是从山里来的！像有人按着一只大蚊子……你去看看，顺便捎两根竹子回来。';
  assert.deepEqual(pages('你好。'), ['你好。']);
  assert.deepEqual(pages(''), ['']);
  for (const max of [8, 20, 40]) {
    const p = pages(long, max);
    assert.equal(p.join(''), long);
    assert.ok(p.every((x) => x.length <= max + 4), `${max}: ${p}`);
  }
  assert.equal(pages('一'.repeat(100), 30).join('').length, 100);
});

test('numbers and reasons as they are shown', () => {
  assert.equal(range([12, 15]), '12–15');
  assert.equal(range([7, 7]), '7');
  assert.equal(range([0, 0]), '');
  assert.equal(range(undefined), '');
  assert.equal(reason('炁不够'), '炁不够');
  assert.equal(reason('no-qi'), '现在用不了');
});

test('experience bars: from and to, with and without a new level', () => {
  const y = { level: 6, xp: 10 }, same = xpSteps({ gained: 5, from: 6, to: 6 }, y, need), up = xpSteps({ gained: 30, from: 5, to: 6 }, y, need);
  assert.ok(Math.abs(same.to.k - 10 / need(6)) < 1e-9 && Math.abs(same.from.k - 5 / need(6)) < 1e-9);
  assert.equal(up.from.level, 5);
  assert.ok(Math.abs(up.from.k - (need(5) - 20) / need(5)) < 1e-9);
  assert.deepEqual(xpSteps({ from: { level: 3, xp: 0 }, to: { level: 4, xp: need(4) } }, null, need), { from: { level: 3, k: 0 }, to: { level: 4, k: 1 } });
});

test('arrow keys lead to the neighbour one sees', () => {
  const box = (x, y) => ({ x, y, w: 10, h: 10 }), grid = [box(0, 0), box(20, 0), box(0, 20), box(20, 20)];
  assert.equal(nextFocus(grid, 0, 'right'), 1);
  assert.equal(nextFocus(grid, 0, 'down'), 2);
  assert.equal(nextFocus(grid, 3, 'left'), 2);
  assert.equal(nextFocus(grid, 3, 'up'), 1);
  assert.equal(nextFocus(grid, 0, 'left'), 0);
  assert.equal(nextFocus(grid, -1, 'left'), 0);
  assert.equal(nextFocus([], 0, 'left'), -1);
});

test('talisman slots, order of the party, who may be picked', () => {
  assert.deepEqual(toggleSlot(['hu', 'lei'], 'ding'), ['hu', 'lei', 'ding']);
  assert.deepEqual(toggleSlot(['hu', 'lei', 'ding'], 'chun'), ['lei', 'ding', 'chun']);
  assert.deepEqual(toggleSlot(['hu', 'lei'], 'hu'), ['lei']);
  const p = ['a', 'b', 'c'];
  assert.equal(reorder(p, 2, 0), p);
  assert.deepEqual(p, ['c', 'a', 'b']);
  assert.deepEqual(reorder(p, 0, 9), ['c', 'a', 'b']);
  assert.deepEqual(pickable([{ hp: 0 }, { hp: 3 }]), [1]);
  assert.deepEqual(pickable([{ hp: 0 }, { hp: 0 }]), [0, 1]);
});

test('changing places: inside the party, with the temple, into an empty place', () => {
  const party = ['a', 'b', 'c'], home = ['x', 'y'];
  assert.equal(trade(party, home, 0, 2), 2);
  assert.deepEqual(party, ['c', 'b', 'a']);
  assert.equal(trade(party, home, 1, 4), 4, 'b goes home, y comes along');
  assert.deepEqual([party, home], [['c', 'y', 'a'], ['x', 'b']]);
  assert.equal(trade(party, home, 3, 'empty'), 3);
  assert.deepEqual([party, home], [['c', 'y', 'a', 'x'], ['b']]);
  assert.equal(trade(party, home, 0, 'empty'), -1, 'only somebody from the temple');
  assert.equal(trade(party, home, 4, 'empty', 4), -1, 'full');
  assert.deepEqual([trade(party, home, 1, 1), trade(party, home, 0, 9), trade(party, home, 9, 0)], [-1, -1, -1]);
  assert.deepEqual([party, home], [['c', 'y', 'a', 'x'], ['b']]);
});

test('project(): centre of the picture, behind the camera', () => {
  assert.ok(project(camera(), 0, 0, 0, 200, 100));
  assert.deepEqual([P.x, P.y, P.depth], [100, 50, 5]);
  assert.ok(project(camera(), 1, 1, 0, 200, 100) && P.x > 100 && P.y < 50);
  assert.equal(project(camera(), 0, 0, 6, 200, 100), false);
});

test('style: units, sizes for every screen', () => {
  assert.equal(compile('a { top: -3u; font: 700 16t/1.4 x; color: #4f1; margin: .5u; transition: .12s }'), 'a { top: calc(var(--u) * -3); font: 700 calc(var(--t) * 16)/1.4 x; color: #4f1; margin: calc(var(--u) * .5); transition: .12s }');
  for (const [w, h] of [[390, 844], [360, 640], [844, 390], [1280, 720], [1920, 1080], [768, 1024]]) { const u = unit(w, h); assert.ok(u >= 0.9 && u <= 1.7, `${w}x${h}: ${u}`); }
});

test('there is a picture for every creature, talisman and hero, without anything from outside', () => {
  const none = face('nobody');
  for (const id of allSpecies()) assert.notEqual(face(id), none, id);
  const slips = allTalismans().map(slip);
  assert.equal(new Set(slips).size, slips.length);
  for (const id of ['mang', 'dong']) assert.notEqual(hero(id), hero('nobody'), id);
  for (const s of [...slips, logo({ rim: true }), logo({ tone: 'ivory', rim: true }), seal(), seal('hall'), brush(), badge('mu'), icon('flag'), mark('!'), mark('zzz')]) {
    assert.match(s, /^<svg /);
    assert.doesNotMatch(s, /undefined|NaN|href|url\(/);
  }
});

test('what is written follows the rules of the design', () => {
  const dir = new URL('../src/game/ui/', import.meta.url);
  for (const f of readdirSync(dir).filter((n) => /\.\w+$/.test(n))) {
    const s = readFileSync(new URL(f, dir), 'utf8');
    assert.doesNotMatch(s, /人妖|妖人|宝可|精灵球|训练家|徽章|塞尔达/, f);
    assert.doesNotMatch(s, /Math\.random|\beval\(|\bfetch\(|https?:\/\/|[\u{1F300}-\u{1FAFF}]/u, f);
    if (f !== 'demo.js') assert.doesNotMatch(s, /setTimeout|setInterval|Date\.now/, f);
  }
});

// ------------------------------------------------------------------ the stroke

test('stroke: paths stay on the slip with even steps', () => {
  assert.equal(VARIANT_COUNT, 4);
  for (let v = 0; v < VARIANT_COUNT; v++) {
    const p = strokePath(v);
    for (let i = 0; i < p.length; i += 2) assert.ok(p[i] > 24 && p[i] < SLIP.w - 24 && p[i + 1] > 24 && p[i + 1] < 190, `${v}: ${p[i]},${p[i + 1]}`);
    for (let i = 2; i < p.length; i += 2) assert.ok(Math.hypot(p[i] - p[i - 2], p[i + 1] - p[i - 1]) <= 3.01);
  }
});

test('stroke: a careful hand scores well, a shaky one less, a scribble still gets there', () => {
  for (let v = 0; v < VARIANT_COUNT; v++) {
    const p = strokePath(v), trace = (wobble, step = 1) => { const t = new Tracer(p); for (let i = 0; i < p.length / 2; i += step) t.move(p[i * 2] + wobble * Math.sin(i), p[i * 2 + 1] + wobble * Math.cos(i * 1.3)); t.move(p[p.length - 2], p[p.length - 1]); return t; };
    const good = trace(1), shaky = trace(14), fast = trace(2, 7);
    assert.ok(good.done && good.score > 0.85, `${v}: ${good.score}`);
    assert.ok(shaky.done && shaky.score < good.score, `${v}: ${shaky.score}`);
    assert.ok(fast.done && fast.score > 0.6, `${v}: fast ${fast.score}`);
    const lifted = new Tracer(p);
    for (let i = 0; i < p.length / 2; i++) { if (i % 30 === 0) lifted.lift(); lifted.move(p[i * 2], p[i * 2 + 1]); }
    assert.ok(lifted.done);
    const mad = new Tracer(p);
    for (let i = 0; i < 60 && !mad.done; i++) mad.move(i % 2 ? 20 : 180, 250);
    assert.ok(mad.done && mad.score < 0.5);
  }
});

test('grades only add', () => {
  assert.equal(grade(0.9, 1), 'perfect');
  assert.equal(grade(0.2, 1), 'good');
  assert.equal(grade(0.6, 1.3), 'good');
  assert.equal(grade(0, null), 'ok');
  assert.equal(grade(0, 2), 'ok');
  assert.ok(ringAt(0) > 2 && ringAt(1) < 1 && RING.seconds < 2);
});

// ------------------------------------------------------------------ the screens

test('clock: runs, stops, calls back once', () => {
  const c = new Clock(), log = [];
  c.run(1, (k) => log.push(k), () => log.push('done'));
  const stop = c.after(0.5, () => log.push('never'));
  c.update(0.4); stop(); c.update(0.7); c.update(1);
  assert.deepEqual(log, [0.4, 1, 'done']);
});

test('loading, title, hero', async () => {
  const s = setup();
  s.ui.loading('磨墨…', 0.5);
  assert.match(s.text(), /磨墨/);
  s.ui.hideLoading();
  await s.run(1);
  assert.doesNotMatch(s.text(), /磨墨/);
  const again = s.watch(s.ui.title({ hasSave: true }));
  assert.match(s.text(), /与现实宗教无关/);
  s.label('继续').click();
  await s.run(0.1);
  assert.deepEqual(again.value, { hero: 'mang', fresh: false });
  const fresh = s.watch(s.ui.title({ hasSave: false }));
  await s.run(0.5);
  s.label('下山去').click();
  s.label('阿冬').click();
  s.label('阿冬，下山').click();
  await s.run(0.6);
  assert.deepEqual(fresh.value, { hero: 'dong', fresh: true });
  assert.equal(s.one('.title'), null);
  const keys = s.watch(s.ui.title({}));
  await s.press('Enter'); await s.press('KeyD'); await s.press('Enter');
  assert.ok(keys.done);
});

test('the way down: the walkers go from the temple to the town, and the page before the game shows the same picture', () => {
  let last = -1;
  for (let k = 0; k <= 1.001; k += 0.01) {
    const p = wayAt(k);
    assert.ok(p.x > 0 && p.x < 1 && p.y > 0 && p.y < 1 && p.s > 0.3 && p.s <= 1.01, `${k}`);
    assert.ok(p.y >= last - 1e-9, `never uphill ${k}`);
    last = p.y;
  }
  assert.deepEqual([wayAt(-1), wayAt(2).left], [wayAt(0), false]);
  assert.ok(wayAt(0.6).left && !wayAt(0.1).left);
  assert.deepEqual([stepsDone(0), stepsDone(1), stairsLeft(1)], [0, STEP_COUNT, 0]);
  assert.equal(roadPage('等一等').match(/class="st"/g).length, STEP_COUNT);
  assert.doesNotMatch(roadPage('等一等'), /undefined|NaN|href|url\(/);
  assert.ok(TIPS.length >= 10 && TIPS.every((t) => t.length <= 32 && /[。！]$/.test(t)));
});

test('loading: the graphics card reports its own part, a lost picture is explained and comes back', async () => {
  const s = setup(), saves = [];
  s.game.story = { save: () => saves.push(1) };
  s.game.engine = {};
  s.ui.loading('磨墨…', 0.6);
  s.game.engine.onProgress(0.5, '调颜色…');
  assert.match(s.text(), /调颜色/);
  assert.ok(Math.abs(Number(s.one('.load').getAttribute('aria-valuenow')) - 80) < 2);
  s.ui.hideLoading();
  s.game.engine.onProgress(1, '晚了');
  assert.doesNotMatch(s.text(), /晚了/);
  s.game.engine.onSleep(true);
  assert.ok(s.one('.nap') && saves.length === 1);
  s.game.engine.onSleep(false);
  assert.equal(s.one('.nap'), null);
});

test('title: progress is read in from a code, or arrives from an earlier visit', async () => {
  const s = setup();
  s.watch(s.ui.title({ hasSave: false }));
  s.label('读入进度').click();
  s.one('.paste').children[0].value = 'nonsense';
  s.label('用这段进度').click();
  assert.match(s.text(), /读不出来/);
  assert.ok(!s.game.restarted);
  s.one('.paste').children[0].value = 'CODE';
  s.label('用这段进度').click();
  assert.ok(s.game.restarted && s.saved.game);
  const old = s.watch(s.ui.title({ hasSave: true })); // begin() opens the title again: only one stands
  await s.run(0.6);
  assert.equal(s.all('.title').length, 1);
  s.game.restarted = false;
  s.game.store.onArrive();
  assert.ok(s.game.restarted && !old.done);
});

test('title: what waits behind the first line, two heroes to choose from, and the way back', async () => {
  const s = setup();
  s.game.store.load = () => ({ hero: 'dong', party: [createYao('zaobeng', 9)], seals: ['mancang'], time: 2820 });
  const answer = s.watch(s.ui.title({ hasSave: true }));
  assert.match(s.text(), /灶蹦 9 级，1 枚印，走了 47 分钟/);
  s.label('从头开始').click();
  assert.match(s.text(), /原来的进度会被盖掉/);
  assert.deepEqual(s.all('.hero').map((b) => b.getAttribute('aria-pressed')), ['true', 'false']);
  s.label('阿冬').click();
  assert.deepEqual(s.all('.hero').map((b) => b.getAttribute('aria-pressed')), ['false', 'true']);
  await s.press('Escape');
  assert.ok(s.label('继续') && !s.all('.hero').length && !answer.done);
  s.label('读入进度').click();
  s.label('用这段进度').click();
  assert.match(s.text(), /还没有贴进来/);
  s.label('回去').click();
  assert.ok(s.label('继续'));
  s.game.store.load = () => { throw new Error('broken'); }; // the line is there all the same
  s.watch(s.ui.title({ hasSave: true }));
  await s.run(0.6);
  assert.ok(s.label('继续') && s.all('.title').length === 1);
});

test('the end of a chapter: a card after the other over the picture, places keep their banner', async () => {
  const s = setup();
  s.game.mode = 'cut';
  s.ui.banner('半山观', '镇子上头');
  assert.equal(s.one('.card'), null);
  s.ui.banner('第一章 完', '云脚镇，今晚睡得很安静');
  await s.run(1);
  assert.equal(s.one('.done').textContent, '完');
  s.ui.banner('道士下山', '掌勺：灶蹦　配乐：一台没坏的收音机');
  await s.run(1);
  assert.equal(s.all('.card').length, 1);
  assert.equal(s.one('.done'), null);
  assert.deepEqual(s.all('.card').flatMap((c) => c.querySelectorAll('.pt')).length, 1);
  assert.match(s.text(), /掌勺灶蹦配乐一台没坏的收音机/);
  await s.run(4.5);
  assert.equal(s.one('.card'), null);
});

test('an earlier visit that turns up late is offered, never forced', async () => {
  for (const take of [true, false]) {
    const s = setup(), answers = [];
    s.game.store.found = { party: [createYao('zaobeng', 9)], time: 1500 };
    s.game.store.answer = (v) => { answers.push(v); s.game.store.found = null; };
    await s.run(0.3);
    assert.match(s.text(), /上次的进度找回来了/);
    s.label(take ? '接着上次' : '不用').click();
    await s.run(0.3);
    assert.deepEqual(answers, [take]);
    assert.equal(!!s.game.restarted, take);
    assert.equal(s.game.mode, take ? 'title' : 'field');
  }
});

test('speech: letters appear, a tap completes, the next one goes on; calls and choices wait their turn', async () => {
  const s = setup();
  s.game.mode = 'talk';
  const first = s.watch(s.ui.say({ name: '老倪', text: '收音机没坏，是山里有东西在响。' })), call = s.watch(s.ui.phone({ from: '师父', text: '不急。' })), pick = s.watch(s.ui.choose({ prompt: '去吗？', options: [{ label: '去' }, { label: '不去', disabled: true }] }));
  await s.run(0.2);
  const box = s.one('.say'), words = box.querySelector('.rest').parentNode, shown = words.children[0].textContent;
  assert.ok(shown.length > 0 && shown.length < 12, shown);
  assert.equal(words.textContent, '收音机没坏，是山里有东西在响。');
  s.one('.talk').click();
  await s.run(0.05);
  assert.ok(box.classList.contains('full') && !first.done);
  s.one('.talk').click();
  await s.run(0.05);
  assert.ok(first.done && !call.done);
  await s.run(3);
  assert.ok(!call.done && /师父/.test(s.text()));
  await s.press('KeyE');
  assert.ok(call.done && !pick.done);
  await s.press('Digit2');
  assert.ok(!pick.done, 'a disabled answer is refused');
  assert.ok((await s.press('Digit1')).swallowed);
  assert.deepEqual([pick.done, pick.value], [true, 0]);
  await s.run(1);
  assert.equal(s.one('.say'), null);
  assert.ok(!(await s.press('KeyE')).swallowed, 'the game gets its keys back');
});

test('words that matter: names in mint, places and things in gold, each the first time; nothing is lost', () => {
  const text = '收音机没坏，是竹林里的叮当雀。收音机给我。', parts = rich(text);
  assert.equal(parts.map((p) => p.text).join(''), text);
  assert.deepEqual(parts.filter((p) => p.tone).map((p) => [p.text, p.tone]), [['收音机', 'gold'], ['竹林', 'gold'], ['叮当雀', 'mint']]);
  assert.deepEqual(piece(parts, 1, 5), [{ text: '音机', tone: 'gold' }, { text: '没坏', tone: '' }]);
  assert.equal([0, 1, 2, 3, 4, 5].map((i) => piece(parts, i * 4, i * 4 + 4).map((p) => p.text).join('')).join(''), text);
  assert.equal(whose('师父'), 'chu');
  assert.equal(whose('路过的人'), null);
});

test('the frame of gold: on the first answer at once, it follows the keys and is gone with the question', async () => {
  const s = setup(), w = s.watch(s.ui.choose({ prompt: '去吗？', options: [{ label: '去' }, { label: '不去' }] }));
  await s.run(0.3);
  const frame = s.one('.k-frame'), here = () => s.all('.b').filter((b) => b.classList.contains('here')).map((b) => b.textContent);
  assert.equal(frame.dataset.on, '1');
  assert.equal(here().length, 1);
  assert.match(here()[0], /^去/);
  s.label('不去').fire('pointerdown', { pointerType: 'touch' });
  await s.run(0.05);
  assert.match(here()[0], /不去/);
  await s.press('Enter');
  await s.run(0.2);
  assert.equal(w.value, 1);
  assert.equal(frame.dataset.on, '');
  assert.ok(eased(0) < 1e-6 && eased(1) === 1 && Math.max(...[0.6, 0.7, 0.8].map(eased)) > 1.02);
});

test('while walking almost nothing is on the screen; standing still or a tap brings it back', async () => {
  const s = setup(), low = (c) => s.one(c).classList.contains('low');
  s.game.player = { speed: 4, x: 0, z: 0 };
  for (const y of s.game.state.party) y.hp = y.maxHp;
  s.ui.hud({ visible: true, objective: '沿石阶下山', paper: 5, party: s.game.state.party });
  await s.run(1);
  assert.ok(!low('.goal') && !low('.dots') && !low('.purse'), 'what is new is shown');
  await s.run(8);
  assert.ok(low('.goal') && low('.dots') && low('.purse'), 'then it goes');
  s.one('.goal').click();
  await s.run(0.2);
  assert.ok(!low('.goal') && !low('.dots'));
  await s.run(7);
  assert.ok(low('.goal'));
  s.game.player.speed = 0;
  await s.run(3);
  assert.ok(!low('.goal') && !low('.purse'), 'standing still');
  s.game.player.speed = 4;
  await s.run(2);
  assert.ok(low('.goal'));
  s.game.state.party[1].hp = 3;
  s.ui.hud({ party: s.game.state.party });
  await s.run(9);
  assert.ok(!low('.dots') && s.all('.hurt').length === 1, 'who is not well stays in sight');
});

test('a question without words of its own keeps the line before it on the screen', async () => {
  const s = setup();
  s.watch(s.ui.say({ name: '丁小鹤', text: '来一场？' }));
  await s.run(1);
  await s.press('KeyE');
  const w = s.watch(s.ui.choose({ options: [{ label: '来吧' }, { label: '等等' }] }));
  await s.run(0.6);
  assert.ok(!w.done && /来一场/.test(s.one('.say').textContent) && s.one('.opts'));
  await s.press('Digit1');
  await s.run(0.5);
  assert.ok(w.done && !s.one('.say'));
});

test('questions without a possible answer do not hang', async () => {
  const s = setup();
  assert.equal(await s.ui.choose({ prompt: '？', options: [] }), 0);
  const w = s.watch(s.ui.choose({ options: [{ label: '甲', disabled: true }] }));
  await s.run(0.1);
  await s.press('Digit1');
  assert.ok(w.done);
  assert.deepEqual(await s.ui.pick({ party: [], count: 3 }), []);
  assert.deepEqual(await s.ui.pick({ party: [createYao('zaobeng', 5)], count: 3 }), [0]);
});

test('a message in the field does not stop anybody and goes by itself', async () => {
  const s = setup(), w = s.watch(s.ui.phone({ from: '师父', text: '竹林在南边。' }));
  await s.run(0.2);
  assert.ok(s.one('.sms') && !(await s.press('KeyW')).swallowed);
  await s.run(12);
  assert.ok(w.done && !s.one('.sms'));
});

test('fades follow each other, toasts and banners leave', async () => {
  const s = setup(), a = s.watch(s.ui.fade(1, 1));
  await s.run(0.5);
  const b = s.watch(s.ui.fade(0, 0.5));
  await s.run(0.05);
  assert.ok(a.done && !b.done);
  await s.run(0.6);
  assert.ok(b.done);
  await s.ui.fade(1, 0);
  assert.equal(s.one('.veil').style.opacity, '1.000');
  for (const t of ['一', '二', '三', '四', '四']) s.ui.toast(t);
  s.ui.banner('松径', '尾扇鼠');
  await s.run(0.5);
  assert.equal(s.all('.toast').length, 3);
  await s.run(4);
  assert.equal(s.all('.toast').length + s.all('.banner').length, 0);
});

test('HUD: shown while walking only; marks are hidden behind the camera', async () => {
  const s = setup(), at = { x: 0, y: 0, z: 0 };
  s.ui.hud({ visible: true, objective: '下山', paper: 2, party: s.game.state.party });
  await s.run(0.1);
  assert.ok(!s.one('.hud').classList.contains('off') && s.all('.dot').length === 3);
  s.game.mode = 'cut';
  await s.run(0.1);
  assert.ok(s.one('.hud').classList.contains('off'));
  s.ui.anchor('a', at, { icon: '!', text: '犟墩牛', tone: 'alert' });
  s.ui.update(0.05, camera());
  const m = s.one('.mark');
  assert.equal(m.style.visibility, 'visible');
  assert.match(m.style.transform, /^translate\(195\.0px,422\.0px\)/);
  at.z = 9;
  s.ui.update(0.05, camera());
  assert.equal(m.style.visibility, 'hidden');
  at.z = 0;
  s.game.mode = 'battle';
  s.ui.battle.open(wild(s));
  s.ui.anchor('stage', { x: 1, y: 0, z: 0 }, { icon: '…' });
  s.ui.update(0.05, camera());
  assert.deepEqual(s.all('.mark').map((x) => x.style.visibility), ['hidden', 'visible'], 'in a fight only its own marks');
  s.ui.unanchor('a'); s.ui.unanchor('stage'); s.ui.unanchor('nobody');
  assert.equal(s.one('.mark'), null);
});

test('the goal is never lost: out of the picture it waits at the edge, on the side one has to turn to', async () => {
  const s = setup(), at = { x: 30, y: 0, z: 0 };
  s.ui.anchor('goal', at, { icon: '!', tone: 'quest' });
  s.ui.update(0.05, camera());
  const m = s.one('.mark'), x = () => Number(/translate\(([\d.]+)px/.exec(m.style.transform)[1]);
  assert.equal(m.style.visibility, 'visible');
  assert.ok(x() > 340 && x() < 390 && m.textContent.includes('米'), `${m.style.transform} ${m.textContent}`);
  at.x = -30; at.z = 40; // behind, to the left
  s.ui.update(0.05, camera());
  assert.ok(x() < 50);
  at.x = 0; at.z = 0;
  s.ui.update(0.05, camera());
  assert.ok(Math.abs(x() - 195) < 1 && !m.textContent.includes('米'), 'in view it is a mark like the others');
  s.game.mode = 'battle';
  s.ui.update(0.05, camera());
  assert.equal(m.style.visibility, 'hidden');
});

test('reset: speech, questions and windows that nobody waits for are gone, the next line comes at once', async () => {
  const s = setup();
  s.ui.say({ name: '师父', text: '喂，是我。' });
  s.ui.say({ text: '还有一句。' });
  await s.run(0.1);
  assert.ok(s.one('.say'));
  s.ui.reset();
  await s.run(0.2);
  assert.ok(!s.one('.say') && !s.one('.talk').classList.contains('on'));
  s.ui.choose({ prompt: '走吗？', options: [{ label: '走' }] });
  await s.run(0.1);
  s.ui.reset();
  const w = s.watch(s.ui.say({ text: '新的一天。' }));
  await s.run(2);
  assert.equal(s.all('.opts').length, 0);
  await s.press('Enter');
  assert.ok(w.done);
});

test('picking three: order of the taps, the button fills up', async () => {
  const s = setup({ party: ['zaobeng', 'weishan', 'jieke', 'dingdang'] });
  s.game.state.party[1].hp = 0;
  const w = s.watch(s.ui.pick({ party: s.game.state.party, count: 3, foe: { name: '田穗', team: [createYao('wulian', 8)] } }));
  await s.press('Digit4'); await s.press('Digit2');
  s.one('.mn-go').click();
  assert.ok(!w.done);
  s.one('.mn-go').click();
  await s.run(0.1);
  assert.deepEqual(w.value, [3, 0, 2]);
});

test('menu: takes the mode along, changes party and loadout, keeps settings', async () => {
  const s = setup(), w = s.watch(s.ui.menu.open()), { state } = s.game, { party } = state;
  assert.equal(s.game.mode, 'menu');
  assert.equal(s.ui.menu.open('party') instanceof Promise, true);
  s.all('.mn-cell')[2].click();
  assert.match(s.one('.mn-who').textContent, /借壳蟹/);
  s.label('领头').click();
  assert.deepEqual(state.party.map((y) => y.id), ['jieke', 'zaobeng', 'weishan']);
  assert.equal(state.party, party, 'the same array');
  assert.ok(s.events.some(([type]) => type === 'party'));
  await s.press('Escape');
  await s.press('KeyX');
  s.all('.mn-cell')[1].click();
  assert.deepEqual(state.party.map((y) => y.id), ['zaobeng', 'jieke', 'weishan']);
  s.all('.mn-cell')[1].click();
  await s.press('KeyF');
  assert.deepEqual([state.party.length, state.home[0].id], [2, 'jieke']);
  assert.equal(state.party, party);
  s.all('.mn-bed')[0].focus();
  await s.press('KeyF');
  assert.deepEqual([state.party.at(-1).id, state.home.length], ['jieke', 0]);
  s.ui.menu.open('book');
  assert.match(s.text(), /见过2/);
  s.all('.mn-cell')[0].click();
  assert.match(s.text(), /典|《/);
  await s.press('KeyD');
  assert.match(s.text(), /第 2 页/);
  await s.press('Escape');
  s.all('.mn-cell').at(-1).focus();
  assert.match(s.one('.mn-who').textContent, /？？？/);
  s.ui.menu.open('talismans');
  s.all('.mn-card')[2].click();
  assert.deepEqual(state.loadout, ['hu', 'lei', 'ding']);
  assert.match(s.one('.mn-take').textContent, /放下/);
  s.all('.mn-card')[4].click();
  assert.equal(state.loadout.length, 3);
  assert.equal(s.one('.mn-take').getAttribute('aria-disabled'), 'true');
  s.ui.menu.open('settings');
  s.label('描符手势').click();
  assert.equal(s.saved.gesture, false);
  const row = s.label('字号');
  row.querySelectorAll('[data-way]')[3].click();
  assert.equal(s.saved.text, 1.28);
  row.focus();
  await s.press('ArrowLeft');
  assert.equal(s.saved.text, 1.14);
  s.label('音乐').focus();
  await s.press('ArrowRight');
  assert.equal(s.saved.music, 0.85);
  s.label('少些动静').click();
  assert.ok(s.saved.calm && s.root.classList.contains('calm'));
  s.label('带走').click();
  assert.equal(s.one('.mn-code').querySelectorAll('.b').length, 2);
  s.label('算了').click();
  s.label('重来').click();
  assert.ok(!s.saved.cleared, 'asks first');
  s.label('忘掉').click();
  assert.ok(s.saved.cleared && s.game.restarted);
  await s.press('Escape');
  assert.ok(w.done && s.game.mode === 'field' && !s.one('.mn'));
});

test('menu with nobody and nothing', async () => {
  const s = setup();
  s.game.state = undefined;
  for (const tab of ['party', 'book', 'talismans', 'settings', 'nonsense']) s.ui.menu.open(tab);
  s.ui.menu.close(); s.ui.menu.close();
  assert.equal(s.game.mode, 'field');
});

test('battle: a whole fight by keys, events shown, numbers of the rules on the buttons', async () => {
  const s = setup(), state = wild(s);
  s.game.mode = 'battle';
  s.ui.battle.open(state, { tutorial: 'fight' });
  for (let turn = 0; !state.over && turn < 30; turn++) {
    const can = legal(state), w = s.watch(s.ui.battle.choose(state, can));
    if (turn === 0) {
      const d = can.moves[1].damage;
      assert.ok(s.all('.b-mv')[1].textContent.includes(range(d)));
      await s.press('KeyZ');
    }
    await s.press(state.needReplace ? `Digit${can.switches[0] + 1}` : can.moves[1].ok ? 'Digit2' : 'Digit1');
    assert.ok(w.done, `turn ${turn}`);
    if (turn === 0) assert.equal(w.value.talisman, 'hu');
    for (const e of act(state, w.value)) await s.ui.battle.show(e);
    await s.run(0.3);
  }
  assert.ok(state.over);
  const r = s.watch(s.ui.battle.result({ outcome: state.over, xp: s.game.state.party.map((y) => ({ uid: y.uid, gained: 9, from: y.level, to: y.level, learned: ['shouzhi'] })) }));
  await s.run(1.5);
  assert.match(s.text(), /赢了|歇一歇/);
  await s.press('Enter');
  assert.ok(r.done);
  s.ui.battle.close();
  await s.run(3);
  assert.equal(s.one('.b-root'), null);
});

test('battle: buttons that cannot be used say why; leaving asks once more; a talisman changes what is possible', async () => {
  const s = setup(), state = wild(s, { me: { team: s.game.state.party, talismans: ['ding'], paper: 0 } });
  s.ui.battle.open(state);
  const w = s.watch(s.ui.battle.choose(state, legal(state)));
  await s.press('KeyF');
  assert.ok(!w.done && /黄符用完了/.test(s.text()));
  await s.press('KeyZ');
  await s.press('Digit2');
  assert.ok(!w.done && /炁/.test(s.text()));
  await s.press('KeyZ');
  await s.press('Escape');
  assert.ok(!w.done);
  await s.press('Escape');
  assert.deepEqual(w.value, { action: { type: 'flee' } });
});

test('battle: every kind of event can be shown, also in odd places', async () => {
  const s = setup(), state = wild(s), kinds = ['turn', 'talisman', 'move', 'damage', 'heal', 'status', 'statusEnd', 'tick', 'stunned', 'guard', 'link', 'qi', 'switch', 'faint', 'next', 'catchTry', 'caught', 'flee', 'over', 'text', 'new-one'];
  await s.ui.battle.show({ type: 'move', side: 'me', id: 'x' });
  s.ui.battle.open(state);
  for (const type of kinds) for (const side of ['me', 'foe']) await s.ui.battle.show({ type, side, id: type === 'talisman' ? 'hu' : 'guogai', index: 0, amount: 3, hp: 9, maxHp: 30, effect: 1.5, link: type === 'link' ? 'huo' : true, element: 'huo', me: 3, foe: 2, kind: '灼', chance: 0.4, text: '好', yao: state.foe.team[0] });
  await s.run(0.1);
  assert.doesNotMatch(s.text(), /undefined|NaN|\[object/);
});

test('battle: the screen says what the other one is up to, how much it hurts, and what is special about it', async () => {
  const s = setup(), foe = createYao('juedun', 8), state = startBattle({ kind: 'duel', me: { team: s.game.state.party, talismans: ['hu', 'ding'], paper: 0 }, foe: { name: '马尚道', team: [foe] }, seed: 3 });
  s.ui.battle.open(state, { foeName: '马尚道' });
  s.watch(s.ui.battle.choose(state, legal(state)));
  assert.ok(s.text().includes('越打越犟') && s.text().includes('马尚道'));
  const before = Number(/约疼 (\d+)/.exec(s.text())[1]);
  await s.press('KeyZ');
  const after = Number(/约疼 (\d+)/.exec(s.text())[1]);
  assert.ok(after < before && after > 0, `${before} -> ${after}`);
  for (let i = 0; i < 3; i++) await s.press('KeyZ'); // on and off again: explained once, never an error
  assert.equal(Number(/约疼 (\d+)/.exec(s.text())[1]), before);
  state.foe.team.push(createYao('dingdang', 8));
  s.ui.battle.sync(state);
  s.ui.battle.show({ type: 'switch', side: 'foe', index: 1 });
  assert.ok(s.one('.b-habit').hidden, 'the habit of the one who left');
});

test('battle: what the stage forbids stays forbidden with a talisman in hand', async () => {
  const s = setup(), state = wild(s), can = legal(state);
  s.ui.battle.open(state);
  const w = s.watch(s.ui.battle.choose(state, { ...can, catch: { ...can.catch, ok: false, why: '现在不是立约的时候' } }));
  await s.press('KeyZ'); await s.press('KeyF');
  assert.ok(!w.done && /不是立约的时候/.test(s.text()));
});

test('battle: closing answers whoever still waits', async () => {
  const s = setup(), state = wild(s);
  s.ui.battle.open(state);
  const c = s.watch(s.ui.battle.choose(state, legal(state)));
  s.ui.battle.close();
  await s.run(0.1);
  assert.equal(c.value.action.type, 'move');
  s.ui.battle.open(state);
  const t = s.watch(s.ui.battle.trace({ chance: 0.5 }));
  s.ui.battle.close(); s.ui.battle.close();
  await s.run(0.1);
  assert.deepEqual(t.value, { grade: 'ok' });
  assert.deepEqual(await s.ui.battle.trace({}), { grade: 'ok' });
});

test('drawing: left alone, by key, by hand, and without the gesture', async () => {
  for (const how of ['nothing', 'key', 'hand', 'off']) {
    const s = setup({ settings: how === 'off' ? { gesture: false } : {} });
    s.ui.battle.open(wild(s));
    const w = s.watch(s.ui.battle.trace({ chance: 0.62 }));
    await s.run(0.2);
    if (how === 'nothing') { await s.run(11); assert.deepEqual(w.value, { grade: 'ok' }); }
    if (how === 'off') { await s.run(2.2); assert.deepEqual(w.value, { grade: 'good' }); }
    const hit = (1 - RING.from) / (RING.to - RING.from) * RING.seconds;
    if (how === 'key') { await s.press('Space'); await s.run(1.1 + hit - 0.1); await s.press('Space'); await s.run(1); assert.ok(w.done && w.value.grade !== 'ok', w.value?.grade); }
    if (how === 'hand') {
      const el = s.one('.t-root'), p = strokePath(0);
      el.fire('pointerdown', { clientX: p[0], clientY: p[1] });
      for (let i = 0; i < p.length; i += 6) el.fire('pointermove', { clientX: p[i], clientY: p[i + 1] });
      el.fire('pointermove', { clientX: p.at(-2), clientY: p.at(-1) }); el.fire('pointerup');
      await s.run(hit);
      el.fire('pointerdown', { clientX: 100, clientY: 226 });
      await s.run(0.8);
      assert.deepEqual(w.value, { grade: 'perfect' });
    }
    assert.equal(s.one('.t-root'), null);
  }
});

test('result: a new companion, a seal, a flight', async () => {
  const s = setup(), pal = createYao('weishan', 4, { uid: 'new' });
  await s.ui.battle.result({ outcome: 'fled' });
  const w = s.watch(s.ui.battle.result({ outcome: 'caught', caught: pal, seal: '满仓' }));
  await s.run(0.2);
  assert.match(s.text(), /立约成了/);
  await s.press('Space');
  assert.ok(!w.done && /行山证/.test(s.text()));
  await s.press('Space');
  assert.ok(!w.done, 'the seal comes down first');
  await s.run(1);
  await s.press('Space');
  assert.ok(w.done);
});

test('trouble has a page of its own', () => {
  const s = setup();
  s.ui.fatal(new Error('WebGL gone')); s.ui.fatal(new Error('again'));
  assert.equal(s.all('.fatal').length, 1);
  assert.match(s.text(), /重新打开/);
});
