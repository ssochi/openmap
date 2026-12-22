#!/usr/bin/env node
// Portraits for the interface, taken of the real models of the game: node tools/portraits.mjs [options]
//
//   node tools/portraits.mjs                          writes src/game/ui/art/{faces,busts}.webp and portraits.json
//   --sheet out/faces.png [--ground "#23272b"]        only a contact sheet to look at: every portrait at 120 and 36 px
//   --only zaobeng,laoni    --times 0,1,2,3           with --sheet: some of them; the same at several moments of the pose
//
// Who, how and in which light: portraits/shots.js. The page that takes the pictures: portraits/studio.js.
// The same models give the same bytes. Run it again when a model under src/game/models/ changes.
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { createServer } from 'vite';
import { launch } from './game-page.mjs';

const args = process.argv.slice(2), opt = (k) => { const i = args.indexOf(k); return i < 0 ? null : args[i + 1]; };
const BUST = 256, FACE = 96, COLUMNS = 8; // px of a cell
const QUALITY = { busts: 0.7, faces: 0.72 };
const LIMIT = 460 * 1024; // a third more as text in the packed page
const root = resolve(import.meta.dirname, '..'), dir = resolve(root, 'src/game/ui/art');

const server = await createServer({ root, logLevel: 'error', server: { port: 0, host: '127.0.0.1', hmr: false, watch: null } });
await server.listen();
const browser = await launch();
let failed = false;
try {
  const page = await browser.newPage();
  page.on('pageerror', (e) => { failed = true; console.error(e.message); });
  page.on('console', (m) => { if (m.type() === 'error' && !/favicon|404/.test(m.text())) { failed = true; console.error(m.text().slice(0, 800)); } });
  await page.route('**/studio', (r) => r.fulfill({ contentType: 'text/html', body: '<!doctype html><title>studio</title>' }));
  await page.goto(`${server.resolvedUrls.local[0]}studio`);
  const spec = { bust: BUST, face: FACE, columns: COLUMNS, quality: QUALITY, sheet: Boolean(opt('--sheet')), ground: opt('--ground') ?? '#23272b', only: opt('--only')?.split(',') ?? null, times: opt('--times')?.split(',').map(Number) ?? null };
  const result = await page.evaluate(async (o) => (await import('/tools/portraits/studio.js')).session(o), spec);
  if (failed) throw new Error('the studio reported errors');
  const bytes = (b64) => Buffer.from(b64, 'base64'), kb = (b) => `${(b.length / 1024).toFixed(0)} KB`;
  if (spec.sheet) {
    const out = resolve(opt('--sheet'));
    mkdirSync(dirname(out), { recursive: true });
    writeFileSync(out, bytes(result.sheet));
    console.log(out, result.notes.join(' '));
  } else {
    const busts = bytes(result.busts), faces = bytes(result.faces), json = Buffer.from(`${JSON.stringify(result.index)}\n`);
    const all = busts.length + faces.length + json.length;
    console.log(`busts ${kb(busts)}, faces ${kb(faces)}, index ${kb(json)}: ${(all / 1024).toFixed(0)} KB for ${Object.keys(result.index.cells).length} portraits`);
    if (all > LIMIT) throw new Error(`over ${LIMIT / 1024} KB`);
    mkdirSync(dir, { recursive: true });
    writeFileSync(resolve(dir, 'busts.webp'), busts); writeFileSync(resolve(dir, 'faces.webp'), faces); writeFileSync(resolve(dir, 'portraits.json'), json);
  }
} catch (e) { failed = true; console.error(`portraits: ${e.message}`); } finally { await browser.close(); await server.close(); }
process.exit(failed ? 1 : 0);
