#!/usr/bin/env node
// The pictures of the loading page, taken of the game itself: node tools/title-art.mjs [--only walk|stills]
//   walk.webp        six steps of the hero (upper row) and six moments of a hop of the companion (lower row)
//   still-tall.webp  the first picture of the title (ui/vista.js: TITLE), tiny: enlarged it is a soft photograph, which
//   still-wide.webp  comes into focus when the title takes over
// Run it again when the models of the two, the temple yard or the camera of the title change.
import { writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { createServer } from 'vite';
import { launch, openGame } from './game-page.mjs';
import { DAWN, TITLE } from '../src/game/ui/vista.js';

const root = resolve(import.meta.dirname, '..'), dir = resolve(root, 'src/game/ui/art'), at = process.argv.indexOf('--only'), only = at < 0 ? null : process.argv[at + 1];
const CELL = 72, TALL = 120, LIMIT = 18 * 1024;
const STILLS = { tall: { width: 390, height: 844, touch: true, to: [130, 281], q: 0.3 }, wide: { width: 1280, height: 720, touch: false, to: [272, 153], q: 0.3 } };

const server = await createServer({ root, logLevel: 'error', server: { port: 0, host: '127.0.0.1', hmr: false, watch: null } });
await server.listen();
const base = server.resolvedUrls.local[0], browser = await launch();
let failed = false, all = 0;
const keep = (name, b64) => { const b = Buffer.from(b64.split(',').pop(), 'base64'); writeFileSync(resolve(dir, name), b); all += b.length; console.log(`${name} ${(b.length / 1024).toFixed(1)} KB`); };
try {
  if (only !== 'stills') {
    const page = await browser.newPage();
    page.on('pageerror', (e) => { failed = true; console.error(e.message); });
    await page.route('**/studio', (r) => r.fulfill({ contentType: 'text/html', body: '<!doctype html><title>studio</title>' }));
    await page.goto(`${base}studio`);
    keep('walk.webp', await page.evaluate(async ({ cell, tall }) => {
      const { openStudio } = await import('/tools/portraits/studio.js'), { ActorLayer } = await import('/src/game/actors.js');
      const add = ActorLayer.prototype.add;
      ActorLayer.prototype.add = function (...a) { const actor = add.apply(this, a); actor.speed = 1.7; return actor; };
      const studio = openStudio(), c = document.createElement('canvas'), g = c.getContext('2d');
      c.width = cell * 6; c.height = tall + cell;
      // One round of the gait: 0.72 s for the hero, 0.55 s for a hop.
      for (let i = 0; i < 6; i++) {
        g.drawImage(studio.take({ kind: 'hero-mang', yaw: 58, pitch: 8, look: [0.02, 0.79, 0], span: 1.72, at: 1 + (i * 0.72) / 6, time: 6, seed: 0.3 }, cell, tall, 3), i * cell, 0);
        g.drawImage(studio.take({ kind: 'zaobeng', yaw: 58, pitch: 8, look: [-0.04, 0.4, 0], span: 0.94, at: 1 + (i * 0.55) / 6, time: 6, seed: 0.3 }, cell, cell, 3), i * cell, tall);
      }
      // A pale edge, so that the two stand out from the dark of the page.
      const sheet = document.createElement('canvas'), e = sheet.getContext('2d');
      sheet.width = c.width; sheet.height = c.height;
      for (let i = 0; i < 12; i++) e.drawImage(c, 1.3 * Math.cos((i * Math.PI) / 6), 1.3 * Math.sin((i * Math.PI) / 6));
      e.globalCompositeOperation = 'source-in'; e.fillStyle = '#fbf4e2'; e.fillRect(0, 0, c.width, c.height);
      g.globalCompositeOperation = 'destination-over'; g.drawImage(sheet, 0, 0);
      // Few steps of transparency are enough at an edge and take half the bytes.
      const px = g.getImageData(0, 0, c.width, c.height);
      for (let i = 3; i < px.data.length; i += 4) px.data[i] = Math.round(px.data[i] / 51) * 51;
      g.putImageData(px, 0, 0);
      return c.toDataURL('image/webp', 0.28);
    }, { cell: CELL, tall: TALL }));
    await page.close();
  }
  if (only !== 'walk') for (const [name, s] of Object.entries(STILLS)) {
    const g = await openGame(browser, { url: `${base}game.html?${s.touch ? 'touch' : 'quality=medium'}`, width: s.width, height: s.height, touch: s.touch, scale: 1, onError: (t) => { failed = true; console.error(t); } });
    await g.ready();
    await g.game((o, { view, hour }) => { document.querySelector('#ui').style.display = 'none'; o.setHour(hour); o.rig.track(() => view, { seconds: 0 }); }, { view: TITLE[name], hour: DAWN });
    await g.step(1, 1 / 15);
    const png = (await g.page.screenshot()).toString('base64');
    keep(`still-${name}.webp`, await g.evaluate(async ({ png, to: [w, h], q }) => {
      const img = new Image(), c = document.createElement('canvas');
      img.src = `data:image/png;base64,${png}`;
      await img.decode();
      c.width = w; c.height = h;
      const x = c.getContext('2d');
      x.imageSmoothingQuality = 'high'; x.filter = 'blur(0.6px)';
      x.drawImage(img, 0, 0, w, h);
      return c.toDataURL('image/webp', q);
    }, { png, ...s }));
    await g.close();
  }
  if (all > LIMIT) throw new Error(`${(all / 1024).toFixed(1)} KB, at most ${LIMIT / 1024}`);
} catch (e) { failed = true; console.error(`title-art: ${e.message}`); } finally { await browser.close(); await server.close(); }
process.exit(failed ? 1 : 0);
