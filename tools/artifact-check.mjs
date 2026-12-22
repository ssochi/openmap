#!/usr/bin/env node
// Runs the packaged explorer page (tools/artifact.mjs -> out/explore/index.html) the way claude.ai shows
// an artifact and drives it through its test hook window.__explore:
//   - a parent page https://claude.test/ embeds it in <iframe sandbox="allow-scripts allow-pointer-lock
//     allow-popups"> (opaque origin: no storage), served from https://artifact.test/ with the artifact CSP;
//   - three.js is "downloaded from jsDelivr": requests to cdn.jsdelivr.net/npm/three@<version>/ are answered
//     from node_modules/three; every other request is aborted and reported;
//   - errors, unhandled rejections and CSP violations are recorded inside every frame.
// Per map: wait for __explore.ready, screenshot, then click 开始漫游 and the canvas, hold W (walk 2 m,
// eye ~1.7 m above the ground; a start in water is retried from the map's walk viewpoint and reported
// as WARN), 2 + Space (fly up), 1 (walk), ] (time +0.5 h), and no errors / CSP violations / stray
// requests; the first map also switches to the second (__explore.switchMap). Then a phone pass
// (390x844 touch): the 'mobile' level with its render scale, start, #touch widgets, no blurred element over
// the moving scene, a drag in the lower left moves the camera.
// Keys are held until enough frames were rendered: SwiftShader can take seconds per frame, so a
// full run takes ~10 minutes; --smoke ~1-2 minutes.
//
//   node tools/artifact-check.mjs                    hello, then bench-forest (+ map switching), then a phone
//   node tools/artifact-check.mjs --smoke            load + errors + screenshot only
//   node tools/artifact-check.mjs --maps=demo,hello  (--all: every map in MAPS)
//   options: --dir <dir>          checks <dir>/index.html, screenshots to <dir>/check/ (default out/explore)
//            --skip=a,b           skip steps: env, start, walk, fly, time, switch, mobile
//            --timeout 240        seconds to wait for a map to become ready (SwiftShader is slow)
//            --viewport 1280x720  desktop viewport;  --mobile-map hello: map of the phone pass
//   Options also accept the --key=value form. Exit code 1 if any check fails.
import { createRequire } from 'node:module';
import { existsSync, mkdirSync, readFileSync, statSync } from 'node:fs';
import { dirname, extname, join, relative, resolve, sep } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { MOBILE } from '../src/explore/perf.js';

const require = createRequire(import.meta.url);
const { chromium } = require('playwright');
const repo = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const rel = (p) => relative(process.cwd(), p) || '.';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
function die(msg) {
  console.error(`artifact-check: ${msg}`);
  process.exit(1);
}

// ------------------------------------------------------------------ options

const VALUES = new Set(['dir', 'maps', 'skip', 'timeout', 'viewport', 'mobile-map']);
const FLAGS = new Set(['smoke', 'all', 'help']);
const opt = { dir: join(repo, 'out/explore'), maps: 'hello,bench-forest', skip: '', timeout: '240', viewport: '1280x720', 'mobile-map': 'hello', smoke: false, all: false, help: false };
const args = process.argv.slice(2);
for (let i = 0; i < args.length; i++) {
  const m = /^--([a-z-]+)(?:=(.*))?$/s.exec(args[i]);
  if (!m || !(VALUES.has(m[1]) || FLAGS.has(m[1]))) die(`unknown argument "${args[i]}" (try --help)`);
  if (FLAGS.has(m[1])) { opt[m[1]] = true; continue; }
  const v = m[2] ?? args[++i];
  if (v === undefined) die(`--${m[1]} needs a value`);
  opt[m[1]] = v;
}
if (opt.help) {
  const lines = readFileSync(fileURLToPath(import.meta.url), 'utf8').split('\n').slice(1);
  console.log(lines.slice(0, lines.findIndex((l) => !l.startsWith('//'))).map((l) => l.slice(3)).join('\n'));
  process.exit(0);
}
const STEPS = ['env', 'start', 'walk', 'fly', 'time', 'switch', 'mobile'];
const skip = new Set(opt.skip.split(',').filter(Boolean));
for (const s of skip) if (!STEPS.includes(s)) die(`--skip: unknown step "${s}" (steps: ${STEPS.join(', ')})`);
if (opt.smoke) for (const s of STEPS) if (s !== 'env') skip.add(s);
const { MAPS } = await import(pathToFileURL(join(repo, 'src/explore/catalog.js')).href);
const known = MAPS.map((m) => m.id);
const maps = opt.all ? known : opt.maps.split(',').filter(Boolean);
for (const id of [...maps, opt['mobile-map']]) if (!known.includes(id)) die(`unknown map "${id}" (maps: ${known.join(', ')})`);
const timeout = Number(opt.timeout) * 1000;
const [vw, vh] = opt.viewport.split('x').map(Number);
if (!(timeout > 0) || !(vw > 0 && vh > 0)) die('bad --timeout or --viewport');

const dir = resolve(opt.dir);
const file = join(dir, 'index.html');
if (!existsSync(file)) die(`${rel(file)} does not exist - build it with: node tools/artifact.mjs`);
const html = readFileSync(file, 'utf8');
const checkDir = join(dir, 'check');
mkdirSync(checkDir, { recursive: true });
const threeDir = join(repo, 'node_modules/three');
const threeVersion = JSON.parse(readFileSync(join(threeDir, 'package.json'), 'utf8')).version;

// ------------------------------------------------------------------ the artifact environment

const PARENT = 'https://claude.test/';
const ARTIFACT = 'https://artifact.test/index.html';
const CDN = `https://cdn.jsdelivr.net/npm/three@${threeVersion}/`;
const CSP = "default-src 'none'; script-src 'unsafe-inline' https://cdn.jsdelivr.net/npm/ https://cdnjs.cloudflare.com https://unpkg.com; "
  + "style-src 'unsafe-inline' https://fonts.googleapis.com https://cdnjs.cloudflare.com; font-src https://fonts.gstatic.com data:; "
  + "img-src data: blob:; connect-src 'none'; worker-src blob:; frame-src 'none'";
const GL_ARGS = ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--enable-webgl'];
const PROBE_HOST = 'csp-probe.test';

const parentPage = (map) => `<!DOCTYPE html>
<html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>artifact-check</title>
<style>html, body { margin: 0; height: 100%; overflow: hidden; background: #1b1f24; } iframe { display: block; width: 100%; height: 100%; border: 0; }</style>
</head><body><iframe id="f" sandbox="allow-scripts allow-pointer-lock allow-popups" allow="fullscreen" src="${ARTIFACT}#${encodeURIComponent(map)}"></iframe></body></html>`;

// Runs in every frame before its own scripts.
const INIT = `(() => {
  if (window.__artifactCheck) return;
  const log = [];
  Object.defineProperty(window, '__artifactCheck', { value: log });
  const add = (e) => { if (log.length < 100) log.push(e); };
  const str = (v, n) => String(v).slice(0, n);
  addEventListener('error', (e) => {
    if (e instanceof ErrorEvent) add({ kind: 'error', message: str(e.message, 500), at: e.filename ? str(e.filename, 160) + ':' + e.lineno + ':' + e.colno : '', stack: e.error && e.error.stack ? str(e.error.stack, 1500) : '' });
    else if (e.target && e.target !== window) add({ kind: 'resource', message: '<' + str(e.target.tagName, 20).toLowerCase() + '> failed to load', at: str(e.target.src || e.target.href || '', 200) });
  }, true);
  addEventListener('unhandledrejection', (e) => {
    const r = e.reason;
    add({ kind: 'rejection', message: str(r && r.message ? r.message : r, 500), stack: r && r.stack ? str(r.stack, 1500) : '' });
  });
  addEventListener('securitypolicyviolation', (e) => add({ kind: 'csp', message: (e.effectiveDirective || e.violatedDirective) + ' blocked ' + (e.blockedURI || '?'), at: e.sourceFile ? str(e.sourceFile, 160) + ':' + e.lineNumber + ':' + e.columnNumber : '', sample: str(e.sample || '', 160) }), true);
})();`;

const MIME = { '.js': 'application/javascript; charset=utf-8', '.mjs': 'application/javascript; charset=utf-8', '.json': 'application/json', '.wasm': 'application/wasm' };
const fileCache = new Map();
const readCached = (f) => { if (!fileCache.has(f)) fileCache.set(f, readFileSync(f)); return fileCache.get(f); };

async function route(r, net) {
  const url = r.request().url();
  try {
    if (url === PARENT || url.startsWith(`${PARENT}?`)) {
      return await r.fulfill({ status: 200, contentType: 'text/html; charset=utf-8', body: parentPage(new URL(url).searchParams.get('map') || '') });
    }
    if (url === ARTIFACT) {
      return await r.fulfill({ status: 200, headers: { 'content-type': 'text/html; charset=utf-8', 'content-security-policy': CSP, 'cache-control': 'no-store' }, body: html });
    }
    if (url.startsWith(CDN)) {
      const path = decodeURIComponent(url.slice(CDN.length).split(/[?#]/)[0]);
      const f = resolve(threeDir, path);
      if (f.startsWith(threeDir + sep) && existsSync(f) && statSync(f).isFile()) {
        net.cdn.add(path);
        return await r.fulfill({ status: 200, headers: { 'content-type': MIME[extname(f)] || 'application/octet-stream', 'access-control-allow-origin': '*' }, body: readCached(f) });
      }
      net.problems.push(`404 from the CDN (not in three@${threeVersion}): ${url}`);
      return await r.fulfill({ status: 404, headers: { 'content-type': 'text/plain', 'access-control-allow-origin': '*' }, body: 'not found' });
    }
    if (!url.endsWith('/favicon.ico') && !url.includes(PROBE_HOST)) net.problems.push(`blocked request (would fail in the artifact): ${url.slice(0, 200)}`);
    return await r.abort('blockedbyclient');
  } catch { /* the page went away while routing */ }
}

let browser = null;
async function openContext(options) {
  const context = await browser.newContext(options);
  const net = { cdn: new Set(), problems: [] };
  await context.route('**/*', (r) => route(r, net));
  await context.addInitScript(INIT);
  const page = await context.newPage();
  const consoleErrors = [];
  page.on('console', (m) => { if (m.type() === 'error' && !m.text().includes(PROBE_HOST)) consoleErrors.push(m.text().slice(0, 400)); });
  page.on('pageerror', (e) => consoleErrors.push(`pageerror: ${String(e.message).slice(0, 400)}`));
  return { context, page, net, consoleErrors };
}

// ------------------------------------------------------------------ results

const t0 = Date.now();
const results = [];
const elapsed = () => `${((Date.now() - t0) / 1000).toFixed(0).padStart(4)}s`;
function row(check, status, detail = '', notes = []) {
  results.push({ check, status, detail, notes });
  console.log(`[${elapsed()}] ${status.padEnd(4)} ${check}${detail ? `  ${detail}` : ''}`);
  for (const n of notes) console.log(`               ${n}`);
}
const htmlLines = html.split('\n');
const where = (at) => {
  // Errors in the inline bundle point at index.html lines: show the source line.
  const m = /^https:\/\/artifact\.test\/index\.html:(\d+):(\d+)$/.exec(at || '');
  return m ? ` [index.html:${m[1]}: ${(htmlLines[Number(m[1]) - 1] || '').trim().slice(0, 120)}]` : at ? ` [${at}]` : '';
};

// ------------------------------------------------------------------ frame helpers

/** The gist of a Playwright error: its first line plus the last lines of its call log. */
const why = (e) => {
  const lines = String((e && e.message) || e).replace(new RegExp(`${String.fromCharCode(27)}\\[[0-9;]*m`, 'g'), '').split('\n').map((l) => l.trim().replace(/^-\s*/, '')).filter(Boolean);
  const log = lines.slice(lines.indexOf('Call log:') + 1).filter((l, i, a) => a.indexOf(l) === i);
  return [lines[0], ...log.slice(-2)].join(' / ').slice(0, 260);
};
const withTimeout = (p, ms, fallback) => Promise.race([p, sleep(ms).then(() => fallback)]);
const artifactFrame = (page) => page.frames().find((f) => f.url().startsWith(ARTIFACT)) || null;
const evaluate = (frame, fn, arg, ms = 30000) => withTimeout(frame.evaluate(fn, arg), ms, undefined).catch(() => undefined);

const STATE = () => {
  const e = window.__explore;
  return {
    hook: !!e,
    ready: !!e && e.ready === true && !window.__checkOldDoc,
    hash: location.hash,
    bootFailed: !!document.querySelector('#om-boot.om-boot-failed'),
    bootText: (document.querySelector('#om-boot .omu-l-step, #om-boot .om-boot-step') || {}).textContent || null,
    logged: (window.__artifactCheck || []).length,
    appErrors: e && Array.isArray(e.errors) ? e.errors.length : 0,
    quality: e ? e.quality : undefined,
    mapId: e ? (e.mapId ?? (e.entry && e.entry.id) ?? null) : null,
    timings: (() => { try { return e && e.timings && typeof e.timings === 'object' ? JSON.parse(JSON.stringify(e.timings)) : null; } catch { return null; } })(),
  };
};
const POSE = () => {
  const e = window.__explore;
  const c = e.camera.position;
  const map = e.map || {};
  const ground = map.terrain ? map.terrain.heightAt(c.x, c.z) : NaN;
  const water = typeof map.waterLevelAt === 'function' ? map.waterLevelAt(c.x, c.z) : -Infinity;
  const st = (e.controls && e.controls.state) || {};
  return {
    x: c.x, y: c.y, z: c.z, ground, water: Number.isFinite(water) ? water : null,
    mode: e.controls ? e.controls.mode : undefined, swimming: !!st.swimming, grounded: st.grounded,
    time: e.env ? e.env.time : undefined, started: e.started === true,
  };
};
// Frames rendered since the first call (a rAF counter installed in the frame).
const FRAMES = () => {
  if (!window.__checkFrames) {
    const c = (window.__checkFrames = { n: 0 });
    const tick = () => { c.n++; requestAnimationFrame(tick); };
    requestAnimationFrame(tick);
  }
  return window.__checkFrames.n;
};
const FPS = () => new Promise((done) => {
  let n = 0;
  const t = performance.now();
  const f = () => { n++; if (performance.now() - t < 1000) requestAnimationFrame(f); else done(n / ((performance.now() - t) / 1000)); };
  requestAnimationFrame(f);
});

/** Waits until the iframe's __explore.ready (and, if given, its hash); gives up early on a dead start. */
async function waitReady(page, hash) {
  const start = Date.now();
  let state = null, troubleSince = 0, lastNote = start;
  while (Date.now() - start < timeout) {
    const frame = artifactFrame(page);
    state = frame ? await evaluate(frame, STATE, undefined, 20000) : null;
    const onMap = !hash || (state && (state.mapId ? state.mapId === hash : decodeURIComponent(state.hash.slice(1)) === hash));
    if (state && state.ready && onMap) {
      return { ok: true, frame, secs: (Date.now() - start) / 1000, state };
    }
    const dead = state && (state.bootFailed || (state.logged > 0 && !state.hook) || (state.appErrors > 0 && !state.ready));
    if (dead) {
      troubleSince ||= Date.now();
      if (Date.now() - troubleSince > (state.bootFailed ? 3000 : 20000)) break;
    } else troubleSince = 0;
    if (Date.now() - lastNote > 30000) {
      lastNote = Date.now();
      console.log(`               ... waiting ${((Date.now() - start) / 1000).toFixed(0)} s (${!state ? 'no frame yet' : !state.hook ? `no __explore yet${state.bootText ? `, splash: ${state.bootText}` : ''}` : 'loading'})`);
    }
    await sleep(500);
  }
  return { ok: false, frame: artifactFrame(page), secs: (Date.now() - start) / 1000, state };
}

async function poll(fn, ok, ms, every = 200) {
  const end = Date.now() + ms;
  let v;
  for (;;) {
    v = await fn();
    if (ok(v)) return { ok: true, v };
    if (Date.now() > end) return { ok: false, v };
    await sleep(every);
  }
}

/** Errors seen since the last call: in-frame log, __explore.errors, console errors, bad requests. */
async function errorsRow(label, frame, ctx) {
  const inFrame = (frame && await evaluate(frame, () => {
    const log = (window.__artifactCheck || []).splice(0);
    const app = window.__explore && Array.isArray(window.__explore.errors) ? window.__explore.errors.map((e) => String((e && (e.stack || e.message)) || e).slice(0, 600)) : [];
    return { log, app };
  })) || { log: [], app: [] };
  const appNew = inFrame.app.slice(ctx.appSeen || 0);
  ctx.appSeen = inFrame.app.length;
  const net = ctx.net.problems.splice(0);
  const csp = inFrame.log.filter((x) => x.kind === 'csp');
  const errs = inFrame.log.filter((x) => x.kind !== 'csp');
  // Chromium echoes uncaught errors, CSP violations and aborted requests to the console: keep only
  // console errors that say something new.
  const cons = ctx.consoleErrors.splice(0).filter((c) => !(
    (c.startsWith('pageerror: ') && errs.some((x) => x.message.includes(c.slice(11))))
    || (/Content Security Policy/.test(c) && csp.some((x) => x.message.split(' blocked ')[1] && c.includes(x.message.split(' blocked ')[1])))
    || (/ERR_BLOCKED_BY_CLIENT/.test(c) && net.length > 0)));
  const notes = [
    ...errs.map((x) => `${x.kind}: ${x.message}${where(x.at)}${x.stack ? ` | ${x.stack.split('\n').slice(0, 3).join(' | ')}` : ''}`),
    ...csp.map((x) => `CSP: ${x.message}${where(x.at)}${x.sample ? ` (${x.sample})` : ''}`),
    ...appNew.map((x) => `__explore.errors: ${x.split('\n').slice(0, 3).join(' | ')}`),
    ...cons.map((x) => `console: ${x}`),
    ...net,
  ];
  const bad = notes.length > 0;
  const detail = `${errs.length} errors, ${csp.length} CSP violations, ${appNew.length} app errors, ${cons.length} console errors, ${net.length} bad requests`;
  row(`${label}: errors`, bad ? 'FAIL' : 'PASS', detail, notes.slice(0, 8).concat(notes.length > 8 ? [`... ${notes.length - 8} more`] : []));
}

// Real input at an element's on-screen position, like a user's click or tap. Playwright's locator
// actions wait on animation frames several times (stable box, scroll, scheduled navigations), which
// takes ages at SwiftShader frame rates; raw mouse / touch input through CDP does not.
// (These run inside the artifact: no eval there - its CSP would block it and report a violation.)
const START_POINT = () => {
  const describe = (el) => (el ? `${el.tagName.toLowerCase()}${el.id ? `#${el.id}` : ''}${typeof el.className === 'string' && el.className.trim() ? `.${el.className.trim().split(/\s+/).join('.')}` : ''}` : 'nothing');
  const visible = (el) => el.getClientRects().length > 0 && (!el.checkVisibility || el.checkVisibility({ opacityProperty: true, visibilityProperty: true }));
  const btn = [...document.querySelectorAll('button, [role="button"]')].find((b) => (b.textContent || '').includes('开始漫游') && visible(b));
  if (!btn) return null;
  const r = btn.getBoundingClientRect();
  const x = r.left + r.width / 2, y = r.top + r.height / 2;
  const hit = document.elementFromPoint(x, y);
  return { x, y, covered: hit && !btn.contains(hit) ? describe(hit) : null };
};
const CANVAS_POINT = () => {
  const describe = (el) => (el ? `${el.tagName.toLowerCase()}${el.id ? `#${el.id}` : ''}${typeof el.className === 'string' && el.className.trim() ? `.${el.className.trim().split(/\s+/).join('.')}` : ''}` : 'nothing');
  const c = document.querySelector('#app > canvas') || document.querySelector('#app canvas');
  if (!c) return null;
  const r = c.getBoundingClientRect();
  for (const [fx, fy] of [[0.5, 0.5], [0.5, 0.62], [0.35, 0.5], [0.65, 0.5], [0.5, 0.38], [0.25, 0.7], [0.75, 0.3]]) {
    const x = r.left + r.width * fx, y = r.top + r.height * fy;
    if (document.elementFromPoint(x, y) === c) return { x, y };
  }
  return { x: r.left + r.width / 2, y: r.top + r.height / 2, covered: describe(document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2)) };
};
async function inputAt(page, pt, tap) {
  const box = await page.locator('#f').boundingBox();
  const x = (box ? box.x : 0) + pt.x, y = (box ? box.y : 0) + pt.y;
  if (tap) await page.touchscreen.tap(x, y); else await page.mouse.click(x, y);
}

async function startExplore(page, frame, { tap = false } = {}) {
  const started = () => poll(() => evaluate(frame, () => window.__explore.started === true), (v) => v === true, 10000, 250);
  const verb = tap ? 'tapped' : 'clicked';
  const tries = [];
  const pt = await evaluate(frame, START_POINT);
  if (pt && !pt.covered) {
    await inputAt(page, pt, tap);
    if ((await started()).ok) return { ok: true, how: `${verb} 开始漫游` };
    tries.push(`${verb} 开始漫游 at (${Math.round(pt.x)}, ${Math.round(pt.y)}) without effect`);
  } else tries.push(pt ? `开始漫游 is covered by ${pt.covered}` : 'no visible 开始漫游 button');
  try { // Playwright's own click, with its checks (slow but explains what is wrong)
    const btn = frame.getByRole('button', { name: '开始漫游' }).or(frame.locator('button', { hasText: '开始漫游' })).first();
    if (tap) await btn.tap({ timeout: 30000 }); else await btn.click({ timeout: 30000 });
    if ((await started()).ok) return { ok: true, how: `${verb} 开始漫游 (Playwright; ${tries.join('; ')})` };
  } catch (e) { tries.push(why(e)); }
  await evaluate(frame, () => window.__explore.start());
  return { ok: (await started()).ok, how: `__explore.start() (${tries.join('; ')})` };
}

async function focusCanvas(page, frame) {
  const pt = await evaluate(frame, CANVAS_POINT);
  if (!pt) return 'no canvas in #app';
  await inputAt(page, pt, false);
  const focused = await poll(() => evaluate(frame, () => document.hasFocus()), (v) => v === true, 5000);
  if (!focused.ok) await evaluate(frame, () => (document.querySelector('#app > canvas') || document.querySelector('#app canvas'))?.focus());
  return `${pt.covered ? `clicked a covered canvas (${pt.covered})` : 'clicked the canvas'}${focused.ok ? '' : ', frame had no focus: called canvas.focus()'}`;
}

const pose = (frame) => evaluate(frame, POSE);
const timingNotes = (r) => (r.ok && r.state.timings && Object.keys(r.state.timings).length ? [`__explore.timings ${JSON.stringify(r.state.timings).slice(0, 300)}`] : []);
/**
 * Holds a key for at least minMs AND until `frames` frames were rendered while it was down (at most
 * maxMs). At SwiftShader frame rates a frame can take a second and input is only handled between
 * frames, so a fixed wall-clock hold may cover a single frame (main clamps dt to 0.1 s per frame).
 */
async function holdKey(page, frame, key, { minMs, frames: want, maxMs }) {
  await page.keyboard.down(key);
  const t0 = Date.now();
  const n0 = (await evaluate(frame, FRAMES)) ?? 0;
  let n = n0;
  await sleep(minMs);
  for (;;) {
    n = (await evaluate(frame, FRAMES)) ?? n;
    if ((n - n0 >= want && Date.now() - t0 >= minMs) || Date.now() - t0 >= maxMs) break;
    await sleep(100);
  }
  await page.keyboard.up(key);
  return { ms: Date.now() - t0, frames: n - n0 };
}
const modeIs = (frame, mode, ms = 4000) => poll(() => evaluate(frame, () => window.__explore.controls.mode), (m) => m === mode, ms);
const f1 = (n) => (Number.isFinite(n) ? n.toFixed(1) : String(n));
const f2 = (n) => (Number.isFinite(n) ? n.toFixed(2) : String(n));

// ------------------------------------------------------------------ steps

async function envStep(label, frame, ctx) {
  const r = await evaluate(frame, async (host) => {
    const out = { origin: self.origin };
    try { localStorage.getItem('x'); out.storage = 'available'; } catch (e) { out.storage = e.name; }
    try { await fetch(`https://${host}/x`); out.fetch = 'allowed'; } catch { out.fetch = 'blocked'; }
    await new Promise((d) => setTimeout(d, 300));
    const log = window.__artifactCheck || [];
    const mine = log.filter((x) => x.kind === 'csp' && x.message.includes(host));
    for (const x of mine) log.splice(log.indexOf(x), 1);
    out.csp = mine.length > 0;
    try { out.top = window.top.location.href ? 'reachable' : '?'; } catch { out.top = 'isolated'; }
    return out;
  }, PROBE_HOST);
  const served = [...ctx.net.cdn];
  const ok = r && r.origin === 'null' && r.storage !== 'available' && r.fetch === 'blocked' && r.csp && r.top === 'isolated' && served.includes('build/three.module.js');
  row(`${label}: sandbox + CSP`, ok ? 'PASS' : 'FAIL',
    r ? `origin=${r.origin}, localStorage ${r.storage === 'available' ? 'available' : `throws ${r.storage}`}, fetch ${r.fetch}${r.csp ? ' by CSP' : ''}, parent ${r.top}; CDN served ${served.length} three files` : 'probe failed',
    [`three from the CDN route: ${served.sort().join(', ')}`]);
}

/** Walks forward from wherever the controls put us; returns how far and how high the eye is. */
async function walkOnce(page, frame) {
  // Coming down from a flying start can take a while at SwiftShader frame rates.
  const settled = await poll(() => pose(frame), (p) => p && (p.grounded === true || p.swimming || Math.abs(p.y - p.ground - 1.7) < 0.6), 45000, 500);
  const p0 = settled.v || (await pose(frame));
  let held = 0, frames = 0, p1 = p0, dist = 0;
  for (let round = 0; round < 2 && !(dist > 2); round++) {
    const h = await holdKey(page, frame, 'KeyW', { minMs: 1500, frames: 10, maxMs: 40000 });
    held += h.ms / 1000;
    frames += h.frames;
    await sleep(400);
    p1 = (await pose(frame)) || p1;
    dist = p0 && p1 ? Math.hypot(p1.x - p0.x, p1.z - p0.z) : 0;
  }
  const eye = p1 ? p1.y - p1.ground : NaN;
  return { ok: dist > 2 && Math.abs(eye - 1.7) <= 0.6, dist, eye, p1: p1 || {}, held, frames };
}
const walkText = (w) => `moved ${f1(w.dist)} m (KeyW held ${f1(w.held)} s over ${w.frames} frames), eye ${f2(w.eye)} m above ground at (${f1(w.p1.x)}, ${f1(w.p1.z)}), mode ${w.p1.mode}${w.p1.swimming ? ', swimming' : ''}`;

async function walkStep(label, page, frame, entry) {
  const p0 = await pose(frame);
  if (!p0) return row(`${label}: walk (KeyW)`, 'FAIL', 'cannot read __explore.camera / map / controls');
  const notes = [];
  if (p0.mode !== 'walk') {
    await page.keyboard.press('Digit1');
    const m = await modeIs(frame, 'walk');
    notes.push(`started in mode "${p0.mode}"; Digit1 -> ${m.v}`);
  }
  const first = await walkOnce(page, frame);
  if (first.ok) return row(`${label}: walk (KeyW)`, 'PASS', walkText(first), notes);
  // Landed in water (e.g. the default view looks at the map from over the sea): check walking itself
  // from the map's first walk viewpoint, and report the spawn as a warning.
  const vp = first.p1.swimming && entry && (entry.viewpoints || []).find((v) => v.mode === 'walk');
  if (vp) {
    notes.push(`after Digit1 at the start view: ${walkText(first)}`);
    const moved = await evaluate(frame, (v) => {
      const e = window.__explore;
      if (!e.controls || typeof e.controls.teleport !== 'function') return false;
      const g = (x, z) => e.map.terrain.heightAt(x, z);
      const [x, y, z] = v.position, [tx, ty, tz] = v.target;
      e.controls.teleport({ position: [x, y ?? g(x, z) + 1.7, z], target: [tx, ty ?? g(tx, tz) + 1.5, tz] }, { mode: 'walk' });
      return true;
    }, { position: vp.position, target: vp.target });
    if (moved) {
      const second = await walkOnce(page, frame);
      return row(`${label}: walk (KeyW)`, second.ok ? 'WARN' : 'FAIL', `from viewpoint ${vp.name}: ${walkText(second)}${second.ok ? ' - but the start view drops a walker into water' : ''}`, notes);
    }
    notes.push('controls.teleport is missing: cannot retry from a walk viewpoint');
  }
  if (first.p1.swimming) notes.push(`swimming: water level ${f2(first.p1.water)}, eye ${f2(first.p1.y - first.p1.water)} m above the water`);
  row(`${label}: walk (KeyW)`, first.dist > 2 && first.p1.swimming ? 'WARN' : 'FAIL', walkText(first), notes);
}

async function flyStep(label, page, frame) {
  await page.keyboard.press('Digit2');
  const m = await modeIs(frame, 'fly');
  let rise = 0, held = 0, frames = 0;
  if (m.ok) {
    const y0 = (await pose(frame))?.y ?? NaN;
    for (let round = 0; round < 2 && !(rise > 0.5); round++) {
      const h = await holdKey(page, frame, 'Space', { minMs: 1000, frames: 6, maxMs: 30000 });
      held += h.ms / 1000;
      frames += h.frames;
      await sleep(300);
      rise = ((await pose(frame))?.y ?? NaN) - y0;
    }
  }
  row(`${label}: fly (Digit2, Space)`, m.ok && rise > 0.5 ? 'PASS' : 'FAIL', `mode ${m.v}, rose ${f1(rise)} m (Space held ${f1(held)} s over ${frames} frames)`);
  await page.keyboard.press('Digit1');
  const w = await modeIs(frame, 'walk');
  row(`${label}: walk again (Digit1)`, w.ok ? 'PASS' : 'FAIL', `mode ${w.v}`);
}

async function timeStep(label, page, frame) {
  const before = (await pose(frame))?.time;
  await page.keyboard.press('BracketRight');
  const delta = (t) => (typeof t === 'number' && typeof before === 'number' ? (((t - before) % 24) + 24) % 24 : null);
  const r = await poll(() => evaluate(frame, POSE), (p) => p && (before == null ? typeof p.time === 'number' : delta(p.time) >= 0.25), 4000);
  const after = r.v && r.v.time;
  const d = delta(after);
  const ok = before == null ? typeof after === 'number' : d >= 0.25 && d <= 1.5;
  row(`${label}: time of day (])`, ok ? 'PASS' : 'FAIL', `env.time ${f2(before)} -> ${f2(after)}${d != null ? ` (+${f2(d)} h)` : ''}`);
}

// ------------------------------------------------------------------ run

function staticChecks() {
  const problems = [];
  const order = ['<!DOCTYPE html>', '<html lang="zh-CN">', '<meta charset="utf-8">', '<title>', 'id="om-boot"', '<script type="importmap">', 'window.__OPENMAP_THUMBS=', '<script type="module">'];
  let at = -1;
  for (const s of order) {
    const i = html.indexOf(s);
    if (i < 0) problems.push(`missing ${s}`);
    else if (i < at) problems.push(`${s} out of order`);
    else at = i;
  }
  if (!html.startsWith('<!DOCTYPE html>')) problems.push('does not start with <!DOCTYPE html>');
  const search = /<\/title>\s*<meta name="claude:search" content="([^"]*)">/.exec(html);
  if (!search) problems.push('<meta name="claude:search"> must follow </title> directly');
  else if (search[1].length >= 600) problems.push(`claude:search content is ${search[1].length} characters (>= 600)`);
  let imports = null;
  try { imports = JSON.parse(/<script type="importmap">([\s\S]*?)<\/script>/.exec(html)[1]).imports; } catch { problems.push('import map is not valid JSON'); }
  if (imports && (imports.three !== `${CDN}build/three.module.js` || imports['three/addons/'] !== `${CDN}examples/jsm/`)) {
    problems.push(`import map does not point at three@${threeVersion} on jsDelivr: ${JSON.stringify(imports)}`);
  }
  const bytes = Buffer.byteLength(html);
  if (bytes > 16 * 1024 * 1024) problems.push('over 16 MiB');
  row('page structure', problems.length ? 'FAIL' : 'PASS', `${(bytes / (1 << 20)).toFixed(2)} MiB, three ${threeVersion}${search ? `, search text ${search[1].length} chars` : ''}`, problems);
}

async function desktopPass() {
  const ctx = await openContext({ viewport: { width: vw, height: vh }, deviceScaleFactor: 1 });
  const { page } = ctx;
  let preloaded = null; // the map switch test already loaded the next map
  for (let k = 0; k < maps.length; k++) {
    const id = maps[k];
    let r;
    if (preloaded && preloaded.id === id) {
      r = preloaded.r;
    } else {
      await page.goto(`${PARENT}?map=${encodeURIComponent(id)}`, { waitUntil: 'domcontentloaded' });
      r = await waitReady(page, id);
      ctx.appSeen = 0;
      row(`${id}: ready`, r.ok ? 'PASS' : 'FAIL', r.ok ? `${f1(r.secs)} s, quality ${r.state.quality}` : `not ready after ${f1(r.secs)} s${r.state ? ` (hook ${r.state.hook}, splash: ${r.state.bootText ?? 'gone'})` : ' (no frame)'}`, timingNotes(r));
    }
    const shot = join(checkDir, `${id}.png`);
    await page.screenshot({ path: shot, timeout: 90000 }).catch((e) => console.log(`               screenshot failed: ${e.message.split('\n')[0]}`));
    const { frame } = r;
    if (r.ok) {
      const fps = await withTimeout(frame.evaluate(FPS), 20000, NaN).catch(() => NaN);
      console.log(`               screenshot ${rel(shot)}, ${f1(fps)} fps`);
      if (k === 0 && !skip.has('env')) await envStep(id, frame, ctx);
      if (!skip.has('start')) {
        const s = await startExplore(page, frame);
        row(`${id}: start`, s.ok ? (s.how.startsWith('__explore') ? 'WARN' : 'PASS') : 'FAIL', `${s.how}${s.ok ? '' : ', __explore.started stayed false'}`);
        const how = await focusCanvas(page, frame);
        if (!skip.has('walk')) await walkStep(id, page, frame, MAPS.find((m) => m.id === id));
        if (!skip.has('fly')) await flyStep(id, page, frame);
        if (!skip.has('time')) await timeStep(id, page, frame);
        if (how !== 'clicked the canvas') console.log(`               note: ${how}`);
      }
    }
    if (frame) await errorsRow(id, frame, ctx);
    if (k === 0 && maps.length > 1 && !skip.has('switch') && r.ok) {
      const target = maps[1];
      await evaluate(frame, () => { window.__checkOldDoc = true; });
      const how = await withTimeout(frame.evaluate((t) => {
        if (typeof window.__explore.switchMap !== 'function') { location.hash = t; location.reload(); return 'hash + reload (no switchMap)'; }
        try { window.__explore.switchMap(t); return 'switchMap'; } catch (e) { return `switchMap threw: ${e && e.message}`; }
      }, target), 5000, 'switchMap').catch(() => 'switchMap'); // the reload may tear the context down first
      const r2 = how.startsWith('switchMap threw') ? { ok: false, secs: 0, state: null } : await waitReady(page, target);
      if (how !== 'switchMap') console.log(`               ${how}`);
      ctx.appSeen = 0;
      row(`${id} -> ${target}: switchMap`, r2.ok ? 'PASS' : 'FAIL', r2.ok ? `ready on #${target} after ${f1(r2.secs)} s, quality ${r2.state.quality}` : `not ready on #${target} after ${f1(r2.secs)} s${r2.state ? ` (hook ${r2.state.hook}, hash ${r2.state.hash})` : ''}`, timingNotes(r2));
      preloaded = { id: target, r: r2 };
    } else if (k === 0 && maps.length < 2 && !skip.has('switch')) {
      row(`${id}: switchMap`, 'SKIP', 'needs a second map (--maps=a,b)');
    }
  }
  await ctx.context.close();
}

async function mobilePass() {
  const id = opt['mobile-map'];
  const W = 390, H = 844;
  const ctx = await openContext({ viewport: { width: W, height: H }, isMobile: true, hasTouch: true, deviceScaleFactor: 3 });
  const { page } = ctx;
  await page.goto(`${PARENT}?map=${encodeURIComponent(id)}`, { waitUntil: 'domcontentloaded' });
  const r = await waitReady(page, id);
  const { frame } = r;
  const media = (r.ok && await evaluate(frame, () => ({ coarse: matchMedia('(pointer: coarse)').matches, fine: matchMedia('(pointer: fine)').matches, touchPoints: navigator.maxTouchPoints, w: innerWidth, h: innerHeight }))) || {};
  row(`mobile ${id}: ready`, r.ok ? 'PASS' : 'FAIL', r.ok ? `${f1(r.secs)} s, quality ${r.state.quality}, ${media.w}x${media.h}, pointer ${media.coarse ? 'coarse' : media.fine ? 'fine' : '?'}, ${media.touchPoints} touch points` : `not ready after ${f1(r.secs)} s`);
  if (r.ok) {
    const p = await evaluate(frame, () => {
      const v = window.__explore.perf;
      return v && { ...v, canvas: [document.querySelector('#app > canvas').width, document.querySelector('#app > canvas').height], w: innerWidth, h: innerHeight };
    });
    const sized = p && [p.w, p.h].every((v, i) => Math.abs(p.canvas[i] - v * p.scale) <= 1);
    row(`mobile ${id}: level`, p && p.level === 'mobile' && sized && p.scale >= MOBILE.scaleMin && p.scale <= MOBILE.scaleMax ? 'PASS' : 'FAIL',
      p ? `level ${p.level}, drawing buffer ${p.canvas.join('x')} at scale ${p.scale}, detail ${p.detail}` : 'no __explore.perf');
    const s = await startExplore(page, frame, { tap: true });
    row(`mobile ${id}: start`, s.ok ? (s.how.startsWith('__explore') ? 'WARN' : 'PASS') : 'FAIL', s.how);
    await sleep(700); // the start card fades out
    const blurred = await evaluate(frame, () => [...document.querySelectorAll('#app *')].filter((el) => {
      const cs = getComputedStyle(el);
      const f = cs.backdropFilter || cs.webkitBackdropFilter;
      return f && f !== 'none' && el.getClientRects().length && cs.visibility !== 'hidden';
    }).map((el) => String(el.className || el.tagName)));
    row(`mobile ${id}: no backdrop blur`, blurred && !blurred.length ? 'PASS' : 'FAIL', blurred ? `${blurred.length} blurred elements during play` : 'not measured', (blurred || []).slice(0, 5));
    const widgets = await evaluate(frame, () => {
      const layer = document.getElementById('touch');
      if (!layer) return null;
      const shown = [...layer.querySelectorAll('*')].filter((el) => {
        const b = el.getBoundingClientRect();
        const cs = getComputedStyle(el);
        if (b.width < 8 || b.height < 8 || b.right <= 0 || b.bottom <= 0 || b.left >= innerWidth || b.top >= innerHeight) return false;
        if (cs.visibility === 'hidden' || cs.display === 'none' || Number(cs.opacity) < 0.05) return false;
        return !el.checkVisibility || el.checkVisibility({ opacityProperty: true, visibilityProperty: true });
      });
      return shown.map((el) => {
        const b = el.getBoundingClientRect();
        return { x: b.left + b.width / 2, y: b.top + b.height / 2, w: b.width, h: b.height, live: getComputedStyle(el).pointerEvents !== 'none', name: el.className || el.tagName };
      });
    });
    const live = (widgets || []).filter((w) => w.live);
    row(`mobile ${id}: touch widgets`, widgets && widgets.length && live.length ? 'PASS' : 'FAIL',
      widgets ? `${widgets.length} visible in #touch (${live.length} interactive)` : 'no #touch layer',
      live.slice(0, 6).map((w) => `${String(w.name).slice(0, 40)} at (${f1(w.x)}, ${f1(w.y)}) ${f1(w.w)}x${f1(w.h)}`));
    // Drag "forward" on the joystick: from the middle of the 200x200 lower-left corner the UI keeps
    // free for it if a widget covers that point, else from the largest widget in the lower left.
    const corner = { x: 100, y: H - 100 };
    const covers = (w, p) => Math.abs(p.x - w.x) <= w.w / 2 && Math.abs(p.y - w.y) <= w.h / 2;
    const pad = live.some((w) => covers(w, corner)) ? corner
      : live.filter((w) => w.x < W / 2 && w.y > H / 2).sort((a, b) => b.w * b.h - a.w * a.h)[0] || corner;
    const { x, y } = pad;
    const under = await evaluate(frame, ([px, py]) => {
      const el = document.elementFromPoint(px, py);
      return el ? `${el.tagName.toLowerCase()}${el.id ? `#${el.id}` : ''}${typeof el.className === 'string' && el.className ? `.${el.className.split(' ').join('.')}` : ''}` : 'nothing';
    }, [x, y]);
    const cdp = await ctx.context.newCDPSession(page);
    const touch = (type, px, py) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x: px, y: py, id: 1, radiusX: 4, radiusY: 4, force: 1 }] });
    const p0 = await pose(frame);
    let dist = 0, held = 0, frames = 0, p1 = p0;
    for (let round = 0; round < 2 && !(dist > 0.5); round++) {
      await touch('touchStart', x, y);
      for (let i = 1; i <= 10; i++) { await touch('touchMove', x, y - 6 * i); await sleep(40); }
      const t1 = Date.now(), n0 = (await evaluate(frame, FRAMES)) ?? 0;
      for (let i = 0; ; i++) { // at least 1.5 s and 10 rendered frames (at most 30 s) with the finger down
        await touch('touchMove', x + (i % 2 ? 0.5 : -0.5), y - 60);
        await sleep(80);
        if (Date.now() - t1 < 1500 * (round + 1) || i % 5) continue;
        const n = (await evaluate(frame, FRAMES)) ?? n0;
        if (n - n0 >= 10 || Date.now() - t1 > 30000) { frames += n - n0; break; }
      }
      await touch('touchEnd');
      held += (Date.now() - t1) / 1000 + 0.4;
      await sleep(400);
      p1 = (await pose(frame)) || p1;
      dist = p0 && p1 ? Math.hypot(p1.x - p0.x, p1.z - p0.z) : 0;
    }
    await cdp.detach().catch(() => {});
    row(`mobile ${id}: touch drag`, dist > 0.5 ? 'PASS' : 'FAIL', `dragged up from (${f1(x)}, ${f1(y)}) on ${under} for ${f1(held)} s (${frames} frames): moved ${f2(dist)} m, mode ${p1 && p1.mode}`);
  }
  const shot = join(checkDir, 'mobile.png');
  await page.screenshot({ path: shot, timeout: 90000 }).catch((e) => console.log(`               screenshot failed: ${e.message.split('\n')[0]}`));
  console.log(`               screenshot ${rel(shot)}`);
  if (frame) await errorsRow(`mobile ${id}`, frame, ctx);
  await ctx.context.close();
}

console.log(`artifact-check ${rel(file)}: ${maps.join(', ')}${skip.has('mobile') ? '' : ` + phone (${opt['mobile-map']})`}${opt.smoke ? ' [smoke]' : ''}`);
staticChecks();
let crashed = null;
const watchdog = setTimeout(() => {
  console.log('artifact-check: watchdog - giving up');
  (browser ? browser.close() : Promise.resolve()).finally(() => process.exit(1));
}, (timeout + 4 * 60 * 1000) * (maps.length + 1) + 10 * 60 * 1000); // load + interactive steps per map, phone, slack
watchdog.unref();
for (const sig of ['SIGINT', 'SIGTERM']) process.on(sig, () => { (browser ? browser.close() : Promise.resolve()).finally(() => process.exit(130)); });
try {
  browser = await chromium.launch({ args: GL_ARGS });
  console.log(`chromium ${browser.version()}, three ${threeVersion} via ${CDN} (intercepted), CSP: ${CSP.slice(0, 60)}...`);
  for (const [name, pass] of [['desktop', desktopPass], ['mobile', mobilePass]]) {
    if (name === 'mobile' && skip.has('mobile')) continue;
    try { await pass(); } catch (e) { row(`${name} pass`, 'FAIL', `harness crashed: ${String(e.stack || e).split('\n').slice(0, 3).join(' | ')}`); }
  }
} catch (e) {
  crashed = e;
} finally {
  if (browser) await browser.close().catch(() => {});
}
if (crashed) row('harness', 'FAIL', `crashed: ${String(crashed.stack || crashed).split('\n').slice(0, 4).join(' | ')}`);

// ------------------------------------------------------------------ summary table

const w = Math.max(...results.map((r) => r.check.length), 5);
console.log(`\n${'RESULT'.padEnd(6)}  ${'CHECK'.padEnd(w)}  DETAIL`);
for (const r of results) {
  console.log(`${r.status.padEnd(6)}  ${r.check.padEnd(w)}  ${r.detail}`);
  if (r.status === 'FAIL' || r.status === 'WARN') for (const note of r.notes.slice(0, 3)) console.log(`${' '.repeat(w + 10)}${note.slice(0, 220)}`);
}
const n = (s) => results.filter((r) => r.status === s).length;
const failed = n('FAIL');
console.log(`\n${results.length} checks: ${n('PASS')} pass, ${failed} fail, ${n('WARN')} warn, ${n('SKIP')} skipped (${((Date.now() - t0) / 1000).toFixed(0)} s). Screenshots: ${rel(checkDir)}/`);
process.exit(failed ? 1 : 0);
