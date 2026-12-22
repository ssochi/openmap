#!/usr/bin/env node
// Drives the game headlessly and takes pictures: node tools/game-shot.mjs [options] <script.mjs | ->
//
//   node tools/game-shot.mjs out/g.png                      boot, wait until ready, one picture
//   node tools/game-shot.mjs --run out/steps.mjs            run a script: export default async ({ page, shot, step, game }) => {}
//   options: --size 1280x720   --phone (390x844, touch, mobile tier)   --landscape (844x390)   --query "a=b&c"   --scale 1
//
// In a script: `await game((g, arg) => ..., arg)` runs in the page with the game object, `await step(seconds, dt = 1/30)`
// advances the game by hand (the real-time loop is off: SwiftShader is slow, the clock is exact), drawing only the last
// frame, `await shot('out/x.png')`. page is the Playwright page. Errors of the page are printed and make the exit code 1.
import { mkdirSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { createServer } from 'vite';

const argv = process.argv.slice(2), take = (k) => { const i = argv.indexOf(k); return i < 0 ? null : argv.splice(i, 2)[1]; }, flag = (k) => { const i = argv.indexOf(k); if (i >= 0) argv.splice(i, 1); return i >= 0; };
const size = take('--size'), query = take('--query') ?? '', run = take('--run'), scale = Number(take('--scale') ?? 1), phone = flag('--phone'), land = flag('--landscape');
const [width, height] = (size ?? (land ? '844x390' : phone ? '390x844' : '1280x720')).split('x').map(Number);
const touch = phone || land;

const { chromium } = createRequire(import.meta.url)('playwright');
const server = await createServer({ root: resolve(import.meta.dirname, '..'), logLevel: 'error', server: { port: 0, host: '127.0.0.1', hmr: false, watch: null } });
await server.listen();
const base = server.resolvedUrls.local[0];
const browser = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--enable-webgl'] });
let failed = false;
try {
  const context = await browser.newContext({ viewport: { width, height }, deviceScaleFactor: scale, hasTouch: touch, isMobile: touch });
  const page = await context.newPage();
  page.on('pageerror', (e) => { failed = true; console.log('[pageerror]', e.message); });
  page.on('console', (m) => { if (m.type() === 'error') { failed = true; console.log('[error]', m.text().slice(0, 600)); } else if (process.env.VERBOSE) console.log(m.text()); });
  const t0 = Date.now();
  await page.goto(`${base}game.html?${touch ? 'touch&' : 'quality=medium&'}${query}`);
  await page.waitForFunction(() => window.__game?.ready || window.__game?.errors.length, null, { timeout: 240000 });
  await page.evaluate(() => { window.__game.engine.manual = true; window.__game.engine.drs.enabled = false; });
  const step = (seconds, dt = 1 / 30) => page.evaluate(async ([s, d]) => {
    const { engine } = window.__game, n = Math.max(1, Math.round(s / d)), { draw } = engine;
    for (let i = 0; i < n; i++) {
      engine.draw = i === n - 1 ? draw : () => {};
      engine.frame(d);
      if (i % 4 === 3) await new Promise((r) => setTimeout(r, 0)); else await Promise.resolve();
    }
    delete engine.draw;
  }, [seconds, dt]);
  const shot = async (path) => { mkdirSync(dirname(resolve(path)), { recursive: true }); await page.screenshot({ path }); console.log('shot', path); };
  const game = (fn, arg) => page.evaluate(`(${fn})(window.__game, ${JSON.stringify(arg ?? null)})`);
  console.log(`ready in ${((Date.now() - t0) / 1000).toFixed(1)} s`);
  if (run) await (await import(pathToFileURL(resolve(run)).href)).default({ page, shot, step, game });
  else { await step(0.5); await shot(argv[0] ?? 'out/game.png'); }
  const info = await page.evaluate(() => ({ draws: window.__game.engine.draws, triangles: window.__game.engine.triangles, mode: window.__game.mode, errors: window.__game.errors.map((e) => e.stack?.slice(0, 500)) }));
  console.log(JSON.stringify(info));
  if (info.errors.length) failed = true;
} catch (e) { failed = true; console.log('[failed]', e.message.slice(0, 1500)); } finally { await browser.close(); await server.close(); }
process.exit(failed ? 1 : 0);
