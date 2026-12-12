#!/usr/bin/env node
// Headless screenshots of the viewer - how agents "see" what they built.
//
//   node tools/shot.mjs out/oak.png "?gallery=tree.oak"
//   node tools/shot.mjs out/a.png "?map=demo&cam=0,60,120&look=0,0,0" out/b.png "?map=demo&cam=..."
//   node tools/shot.mjs out/thumb.jpg "?map=demo" --size=640x360 --jpeg-quality=80
//   options: --size 1280x720   --timeout 180 (seconds)   --scale 1
//            --quality low|medium|high|ultra   (post-processing; default high, a ?quality= in the query wins)
//            --json      also write <out>.json next to each image: { query, seconds, info, stats }
//            --jpeg-quality 72   for outputs ending in .jpg / .jpeg (written as JPEG; anything else is PNG)
//   Options also accept the --key=value form.
// After each shot it prints map.describe() (window.__info) and the renderer stats (window.__stats:
// draw calls, triangles, geometries, textures, shader programs, post passes).
import { createRequire } from 'node:module';
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createServer } from 'vite';

const require = createRequire(import.meta.url);
const { chromium } = require('playwright');
const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');

const args = process.argv.slice(2);
const opt = { size: '1280x720', timeout: '180', scale: '1', quality: null, json: false, 'jpeg-quality': '72' };
const FLAGS = new Set(['json']); // options without a value
const jobs = [];
for (let i = 0; i < args.length; i++) {
  if (args[i].startsWith('--')) {
    const eq = args[i].indexOf('=');
    if (eq > 2) { // --key=value
      const k = args[i].slice(2, eq), v = args[i].slice(eq + 1);
      opt[k] = FLAGS.has(k) ? !/^(0|false|no)$/i.test(v) : v;
    } else {
      const k = args[i].slice(2);
      opt[k] = FLAGS.has(k) ? true : args[++i];
    }
  } else jobs.push([args[i], args[++i] ?? '']);
}
if (jobs.length === 0) {
  console.error('usage: node tools/shot.mjs <out.png|out.jpg> "<viewer query>" [<out2.png> "<query2>" ...] [--size WxH] [--quality high] [--json] [--jpeg-quality 72]');
  process.exit(1);
}
const [width, height] = String(opt.size).split('x').map(Number);
const jpegQuality = Number(opt['jpeg-quality']);
if (!(width > 0 && height > 0)) { console.error(`bad option: --size ${opt.size} (want WxH, e.g. 1280x720)`); process.exit(1); }
if (!(Number.isInteger(jpegQuality) && jpegQuality >= 0 && jpegQuality <= 100)) { console.error(`bad option: --jpeg-quality ${opt['jpeg-quality']} (want an integer 0..100)`); process.exit(1); }
const isJpeg = (file) => /\.jpe?g$/i.test(file);

const server = await createServer({ root, logLevel: 'error', server: { port: 0, host: '127.0.0.1', hmr: false, watch: null } });
await server.listen();
const base = server.resolvedUrls.local[0];
const browser = await chromium.launch({
  args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--enable-webgl'],
});
let failed = false;
try {
  const page = await browser.newPage({ viewport: { width, height }, deviceScaleFactor: Number(opt.scale) });
  page.on('console', (m) => { if (m.type() === 'error' || m.type() === 'warning') console.log(`[${m.type()}] ${m.text()}`); });
  page.on('pageerror', (e) => { failed = true; console.log(`[pageerror] ${e.message}`); });
  page.on('response', (r) => { if (r.status() >= 400) { failed = true; console.log(`[http ${r.status()}] ${r.url()}`); } });
  for (const [out, query] of jobs) {
    let q = query.replace(/^\?/, '');
    if (opt.quality && !/(^|&)quality=/.test(q)) q += `${q ? '&' : ''}quality=${opt.quality}`;
    const t0 = Date.now();
    await page.goto(`${base}?${q}${q ? '&' : ''}shot=1`);
    try {
      await page.waitForFunction(() => window.__ready === true, null, { timeout: Number(opt.timeout) * 1000 });
    } catch (e) {
      failed = true;
      console.log(`[timeout] ${out}: viewer never became ready (${e.message.split('\n')[0]})`);
    }
    if (await page.evaluate(() => window.__failed === true)) failed = true;
    mkdirSync(dirname(resolve(out)), { recursive: true });
    await page.screenshot(isJpeg(out) ? { path: out, type: 'jpeg', quality: jpegQuality } : { path: out });
    const info = await page.evaluate(() => window.__info || null);
    const stats = await page.evaluate(() => window.__stats || null);
    const seconds = Number(((Date.now() - t0) / 1000).toFixed(1));
    console.log(`${out}  (${seconds}s)${info ? '  ' + JSON.stringify(info) : ''}`);
    if (stats) {
      console.log(`  stats: quality=${stats.quality} calls=${stats.calls} (scene ${stats.sceneCalls}, post ${stats.postPasses}) triangles=${stats.triangles} geometries=${stats.geometries} textures=${stats.textures} programs=${stats.programs} lastFrame=${stats.frameMs}ms`);
    }
    if (opt.json) writeFileSync(resolve(out).replace(/\.[a-z]+$/i, '') + '.json', JSON.stringify({ query: q, seconds, info, stats }, null, 2));
  }
} finally {
  await browser.close();
  await server.close();
}
process.exit(failed ? 1 : 0);
