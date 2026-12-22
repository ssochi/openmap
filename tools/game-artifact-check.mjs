#!/usr/bin/env node
// Opens the packaged game (out/daoshi/index.html) the way claude.ai shows an artifact: a sandboxed frame without
// storage, a strict CSP, three.js answered from node_modules, every other request refused (tools/game-page.mjs). Boots it
// on a computer and on a phone, starts a new game with real taps, walks, loses and finds the graphics card, reloads and goes
// on from what was kept. Fails on any error, CSP violation or stray request, and over the budgets.
//   node tools/game-artifact-check.mjs [--dir out/daoshi] [--phone | --desktop]
import { mkdirSync, statSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { launch, openGame } from './game-page.mjs';

const args = process.argv.slice(2), at = args.indexOf('--dir'), dir = resolve(at < 0 ? 'out/daoshi' : args[at + 1]);
const BUDGET = { phone: { draws: 110, triangles: 0.5e6 }, desktop: { draws: 350, triangles: 2e6 } }, SIZE = 15 * 1048576;
const bad = [], browser = await launch();
mkdirSync(join(dir, 'check'), { recursive: true });
if (statSync(join(dir, 'index.html')).size > SIZE) bad.push('the page is over 15 MB');

async function run(name, width, height, touch) {
  const t0 = Date.now(), say = (s) => console.log(`${name}: ${s} (${((Date.now() - t0) / 1000).toFixed(0)} s)`), fail = (s) => { bad.push(`${name}: ${s}`); console.log(`${name}: FAIL ${s}`); };
  const g = await openGame(browser, { packed: dir, width, height, touch, scale: touch ? 2 : 1, onError: fail }), picture = (what) => g.shot(join(dir, 'check', `${name}-${what}.png`));
  const until = async (what, fn, seconds = 30) => { for (let t = 0; t < seconds; t += 0.5) { if (await g.game(fn)) return true; await g.step(0.5); } fail(`${what}: not within ${seconds} s`); return false; };
  await g.ready();
  say('ready');
  await g.step(1);
  await picture('title');
  if (await g.game((o) => !!o.audio.context)) fail('sound before the first tap');
  if (!(await g.touch.press('下山去'))) fail('no button to begin with');
  await g.step(0.5);
  if (!(await g.touch.press('阿芒，下山'))) fail('no hero to choose');
  await until('the call', () => !!document.querySelector('.say'));
  for (let i = 0; i < 40 && !(await g.game((o) => o.mode === 'field' && !document.querySelector('.say, .opts'))); i++) { // the telephone call, tapped through
    const spot = await g.evaluate(() => { const r = (document.querySelector('.opts .b') ?? document.querySelector('.say'))?.getBoundingClientRect(); return r && [r.x + r.width / 2, r.y + r.height / 2]; });
    if (spot) await (touch ? g.touch.tap(...spot) : g.page.mouse.click(...spot));
    await g.step(0.7);
  }
  await until('walking', (o) => o.mode === 'field' && o.state.step === 'firstFight', 10);
  if (!(await g.game((o) => !!o.audio.context))) fail('no sound after the first tap');
  const from = await g.game((o) => [o.player.x, o.player.z]);
  if (touch) { await g.touch.drag([width * 0.24, height * 0.76], [width * 0.24, height * 0.76 - 55], { hold: true, id: 1 }); await g.step(1); await g.touch.up(1); } else { await g.page.keyboard.down('KeyW'); await g.step(1); await g.page.keyboard.up('KeyW'); }
  const to = await g.game((o) => [o.player.x, o.player.z]);
  if (Math.hypot(to[0] - from[0], to[1] - from[1]) < 1) fail('the hero does not walk');
  await picture('field');
  const info = await g.game((o) => ({ level: o.engine.quality, draws: o.engine.draws, triangles: o.engine.triangles, programs: o.engine.renderer.info.programs.length }));
  say(JSON.stringify(info));
  for (const k of ['draws', 'triangles']) if (info[k] > BUDGET[name][k]) fail(`${info[k]} ${k}, at most ${BUDGET[name][k]}`);
  if (await g.evaluate(() => { globalThis.__lose = window.__game.engine.renderer.getContext().getExtension('WEBGL_lose_context'); __lose?.loseContext(); return !!globalThis.__lose; })) {
    await g.page.waitForTimeout(400);
    if (!(await g.evaluate(() => !!document.querySelector('.nap')))) fail('a lost picture is not explained');
    await g.evaluate(() => __lose.restoreContext());
    await g.page.waitForTimeout(400);
    await g.step(0.5);
    if (await g.evaluate(() => window.__game.engine.lost || !!document.querySelector('.fatal'))) fail('the picture did not come back');
    await picture('back');
  }
  for (const e of await g.game((o) => o.errors.map((x) => x.message))) fail(e);
  // The frame is loaded again: what was kept in it is offered.
  await g.game((o) => { o.story.save(); });
  await g.evaluate(() => { location.reload(); });
  await g.page.waitForTimeout(1500);
  await g.ready();
  await g.step(1);
  await picture('again');
  if (touch) { // the phone is turned and turned back
    await g.page.setViewportSize({ width: height, height: width });
    await g.page.waitForTimeout(300);
    await g.step(0.5);
    await picture('turned');
    await g.page.setViewportSize({ width, height });
    await g.page.waitForTimeout(300);
    await g.step(0.3);
  }
  if (!(await g.touch.press('继续'))) fail('the progress is gone after a reload');
  await until('going on', (o) => o.mode === 'field' && o.state.step === 'firstFight');
  say('went on after a reload');
  await g.close();
}
try {
  if (!args.includes('--phone')) await run('desktop', 1280, 720, false);
  if (!args.includes('--desktop')) await run('phone', 390, 844, true);
} catch (e) { bad.push(e.message); console.log('FAIL', e.message.slice(0, 800)); } finally { await browser.close(); }
console.log(bad.length ? `${bad.length} problem(s)` : 'all good');
process.exit(bad.length ? 1 : 0);
