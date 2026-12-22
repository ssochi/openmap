#!/usr/bin/env node
// Opens the packaged game (out/daoshi/index.html) the way claude.ai shows an artifact: a sandboxed frame without
// storage, a strict CSP, three.js answered from node_modules, every other request refused. Boots it on a computer and
// on a phone, starts a new game, lets it run, and fails on any error, CSP violation or stray request.
//   node tools/game-artifact-check.mjs [--dir out/daoshi] [--phone | --desktop]
import { mkdirSync, readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { join, resolve } from 'node:path';

const { chromium } = createRequire(import.meta.url)('playwright');
const args = process.argv.slice(2), at = args.indexOf('--dir'), dir = resolve(at < 0 ? 'out/daoshi' : args[at + 1]);
const html = readFileSync(join(dir, 'index.html'));
const CSP = "default-src 'none'; script-src 'unsafe-inline' 'unsafe-eval' blob: https://cdn.jsdelivr.net; style-src 'unsafe-inline'; img-src data: blob:; font-src data:; media-src data: blob:; connect-src 'none'; worker-src blob:";
const bad = [], browser = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--enable-webgl'] });
mkdirSync(join(dir, 'check'), { recursive: true });

async function run(name, viewport, touch) {
  const t0 = Date.now(), say = (s) => console.log(`${name}: ${s} (${((Date.now() - t0) / 1000).toFixed(0)} s)`), fail = (s) => { bad.push(`${name}: ${s}`); console.log(`${name}: FAIL ${s}`); };
  const context = await browser.newContext({ viewport, hasTouch: touch, isMobile: touch, deviceScaleFactor: touch ? 2 : 1 });
  const page = await context.newPage();
  page.on('pageerror', (e) => fail(e.message));
  page.on('console', (m) => { if (m.type() === 'error') fail(m.text().slice(0, 400)); });
  await context.route('**/*', (route) => {
    const url = route.request().url(), three = /^https:\/\/cdn\.jsdelivr\.net\/npm\/three@[^/]+\/(.+)$/.exec(url);
    if (url === 'https://claude.test/') return route.fulfill({ contentType: 'text/html', body: '<!doctype html><body style="margin:0"><iframe sandbox="allow-scripts allow-pointer-lock allow-popups" src="https://artifact.test/" style="border:0;width:100vw;height:100vh;display:block"></iframe>' });
    if (url === 'https://artifact.test/') return route.fulfill({ contentType: 'text/html', body: html, headers: { 'content-security-policy': CSP } });
    if (three) return route.fulfill({ contentType: 'text/javascript', headers: { 'access-control-allow-origin': '*' }, body: readFileSync(join('node_modules/three', three[1])) });
    if (/favicon/.test(url)) return route.abort();
    fail(`request to ${url}`);
    return route.abort();
  });
  await page.goto('https://claude.test/');
  const frame = page.frames().find((f) => f.url().includes('artifact.test')) ?? (await page.waitForEvent('frameattached'));
  await frame.waitForFunction(() => window.__game?.ready || window.__game?.errors.length, null, { timeout: 200000 });
  say('ready');
  await page.waitForTimeout(1500);
  await page.screenshot({ path: join(dir, 'check', `${name}-title.png`) });
  await frame.evaluate(() => window.__game.story.jump('bridge'));
  await frame.waitForFunction(() => window.__game.mode === 'field', null, { timeout: 60000 });
  const from = await frame.evaluate(() => window.__game.time);
  await frame.waitForFunction((t) => window.__game.time > t + 1.5, from, { timeout: 120000 });
  await page.screenshot({ path: join(dir, 'check', `${name}-field.png`) });
  const info = await frame.evaluate(() => { const g = window.__game; return { mode: g.mode, level: g.engine.quality, scale: g.engine.drs.scale, draws: g.engine.draws, triangles: g.engine.triangles, programs: g.engine.renderer.info.programs.length, errors: g.errors.map((e) => e.message) }; });
  say(JSON.stringify(info));
  for (const e of info.errors) fail(e);
  await context.close();
}
try {
  if (!args.includes('--phone')) await run('desktop', { width: 1280, height: 720 }, false);
  if (!args.includes('--desktop')) await run('phone', { width: 390, height: 844 }, true);
} catch (e) { bad.push(e.message); console.log('FAIL', e.message.slice(0, 800)); } finally { await browser.close(); }
console.log(bad.length ? `${bad.length} problem(s)` : 'all good');
process.exit(bad.length ? 1 : 0);
