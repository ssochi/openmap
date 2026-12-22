#!/usr/bin/env node
// Drives the game headlessly and takes pictures: node tools/game-shot.mjs [options] <script.mjs | ->
//
//   node tools/game-shot.mjs out/g.png                      boot, wait until ready, one picture
//   node tools/game-shot.mjs --run out/steps.mjs            run a script: export default async ({ page, shot, step, game, touch }) => {}
//   options: --size 1280x720   --phone (390x844, touch, mobile tier)   --landscape (844x390)   --query "a=b&c"   --scale 1
//            --packed [out/daoshi]   the packaged page in a sandboxed frame (tools/game-artifact.mjs) instead of the development page
//
// In a script: `await game((g, arg) => ..., arg)` runs in the page with the game object, `await step(seconds, dt = 1/30)`
// advances the game by hand (the real-time loop is off: SwiftShader is slow, the clock is exact), drawing only the last
// frame, `await shot('out/x.png')`. page is the Playwright page; touch has real fingers: down/move/up(x, y, finger),
// tap(x, y), drag([x, y], [x, y], { steps, id, hold }), press('text on a button'). Errors of the page are printed and make
// the exit code 1.
import { mkdirSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { launch, openGame } from './game-page.mjs';

const argv = process.argv.slice(2), take = (k) => { const i = argv.indexOf(k); return i < 0 ? null : argv.splice(i, 2)[1]; }, flag = (k) => { const i = argv.indexOf(k); if (i >= 0) argv.splice(i, 1); return i >= 0; };
const size = take('--size'), query = take('--query') ?? '', run = take('--run'), scale = Number(take('--scale') ?? 1), phone = flag('--phone'), land = flag('--landscape');
const at = argv.indexOf('--packed'), packed = at < 0 ? null : resolve(argv[at + 1] && !/^-|\.png$/.test(argv[at + 1]) ? argv.splice(at, 2)[1] : (argv.splice(at, 1), 'out/daoshi'));
const [width, height] = (size ?? (land ? '844x390' : phone ? '390x844' : '1280x720')).split('x').map(Number);
const touch = phone || land;

let server = null, url = null, failed = false;
if (!packed) {
  const { createServer } = await import('vite');
  server = await createServer({ root: resolve(import.meta.dirname, '..'), logLevel: 'error', server: { port: 0, host: '127.0.0.1', hmr: false, watch: null } });
  await server.listen();
  url = `${server.resolvedUrls.local[0]}game.html?${touch ? 'touch&' : 'quality=medium&'}${query}`;
}
const browser = await launch();
try {
  const t0 = Date.now();
  const g = await openGame(browser, { packed, url, width, height, touch, scale, onError: (text) => { failed = true; console.log('[error]', text); } });
  await g.ready();
  const shot = async (path) => { mkdirSync(dirname(resolve(path)), { recursive: true }); await g.shot(path); console.log('shot', path); };
  console.log(`ready in ${((Date.now() - t0) / 1000).toFixed(1)} s`);
  if (run) await (await import(pathToFileURL(resolve(run)).href)).default({ ...g, shot });
  else { await g.step(0.5); await shot(argv[0] ?? 'out/game.png'); }
  const info = await g.game((o) => ({ draws: o.engine.draws, triangles: o.engine.triangles, mode: o.mode, errors: o.errors.map((e) => e.stack?.slice(0, 500)) }));
  console.log(JSON.stringify(info));
  if (info.errors.length) failed = true;
} catch (e) { failed = true; console.log('[failed]', e.message.slice(0, 1500)); } finally { await browser.close(); await server?.close(); }
process.exit(failed ? 1 : 0);
