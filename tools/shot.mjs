#!/usr/bin/env node
// Headless screenshots of the viewer - how agents "see" what they built.
//
//   node tools/shot.mjs out/oak.png "?gallery=tree.oak"
//   node tools/shot.mjs out/a.png "?map=demo&cam=0,60,120&look=0,0,0" out/b.png "?map=demo&cam=..."
//   options: --size 1280x720   --timeout 180 (seconds)   --scale 1
import { createRequire } from 'node:module';
import { mkdirSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createServer } from 'vite';

const require = createRequire(import.meta.url);
const { chromium } = require('playwright');
const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');

const args = process.argv.slice(2);
const opt = { size: '1280x720', timeout: '180', scale: '1' };
const jobs = [];
for (let i = 0; i < args.length; i++) {
  if (args[i].startsWith('--')) opt[args[i].slice(2)] = args[++i];
  else jobs.push([args[i], args[++i] ?? '']);
}
if (jobs.length === 0) {
  console.error('usage: node tools/shot.mjs <out.png> "<viewer query>" [<out2.png> "<query2>" ...] [--size WxH]');
  process.exit(1);
}
const [width, height] = opt.size.split('x').map(Number);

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
    const q = query.replace(/^\?/, '');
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
    await page.screenshot({ path: out });
    const info = await page.evaluate(() => window.__info || null);
    console.log(`${out}  (${((Date.now() - t0) / 1000).toFixed(1)}s)${info ? '  ' + JSON.stringify(info) : ''}`);
  }
} finally {
  await browser.close();
  await server.close();
}
process.exit(failed ? 1 : 0);
