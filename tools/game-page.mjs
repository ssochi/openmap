// Opens the game in a headless browser for game-shot.mjs and game-artifact-check.mjs: the development page through vite,
// or the packaged page the way claude.ai shows an artifact (a sandboxed frame without storage, a strict CSP, three.js
// answered from node_modules, every other request refused).
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { join, resolve } from 'node:path';

const repo = resolve(import.meta.dirname, '..');
export const CSP = "default-src 'none'; script-src 'unsafe-inline' 'unsafe-eval' blob: https://cdn.jsdelivr.net; style-src 'unsafe-inline'; img-src data: blob:; font-src data:; media-src data: blob:; connect-src 'none'; worker-src blob:";
const FRAME = '<!doctype html><meta name="viewport" content="width=device-width, initial-scale=1"><body style="margin:0"><iframe sandbox="allow-scripts allow-pointer-lock allow-popups" src="https://artifact.test/" style="border:0;width:100vw;height:100vh;display:block"></iframe>';

export async function launch() {
  const { chromium } = createRequire(import.meta.url)('playwright');
  return chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--enable-webgl'] });
}

/**
 * One page with the game. packed: folder of the packaged page, else url: address of the development page.
 * onError(text): errors of the page, CSP violations, stray requests. init: a function that runs before the page's own code.
 * -> { page, frame, context, evaluate, step, shot, game, touch, ready(), close() }
 */
export async function openGame(browser, { packed = null, url = null, width = 1280, height = 720, touch = false, scale = 1, onError = () => {}, init = null, offline = false }) {
  const context = await browser.newContext({ viewport: { width, height }, deviceScaleFactor: scale, hasTouch: touch, isMobile: touch });
  const page = await context.newPage();
  page.on('pageerror', (e) => onError(e.message));
  page.on('console', (m) => { if (m.type() === 'error') onError(m.text().slice(0, 600)); else if (process.env.VERBOSE) console.log(m.text()); });
  if (init) await context.addInitScript(init);
  if (packed) {
    const html = readFileSync(join(packed, 'index.html'));
    await context.route('**/*', (route) => {
      const at = route.request().url(), three = /^https:\/\/cdn\.jsdelivr\.net\/npm\/three@[^/]+\/(.+)$/.exec(at);
      if (at === 'https://claude.test/') return route.fulfill({ contentType: 'text/html', body: FRAME });
      if (at === 'https://artifact.test/') return route.fulfill({ contentType: 'text/html', body: html, headers: { 'content-security-policy': CSP } });
      if (three && !offline) return route.fulfill({ contentType: 'text/javascript', headers: { 'access-control-allow-origin': '*' }, body: readFileSync(join(repo, 'node_modules/three', three[1])) });
      if (/favicon/.test(at) || three) return route.abort();
      onError(`request to ${at}`);
      return route.abort();
    });
  }
  await page.goto(packed ? 'https://claude.test/' : url);
  const own = () => (packed ? page.frames().find((f) => f.url().includes('artifact.test')) : page.mainFrame());
  for (let i = 0; i < 100 && !own(); i++) await page.waitForTimeout(100);
  const evaluate = (fn, arg) => own().evaluate(fn, arg);
  const game = (fn, arg) => own().evaluate(`(${fn})(window.__game, ${JSON.stringify(arg ?? null)})`);

  /** Until the title stands. manual: the real-time loop is off from then on, step() moves the clock. */
  const ready = async ({ manual = true, timeout = 240000 } = {}) => {
    await own().waitForFunction(() => window.__game?.ready || window.__game?.errors.length, null, { timeout });
    if (manual) await game((g) => { g.engine.manual = true; g.engine.drs.enabled = false; });
  };
  const step = (seconds, dt = 1 / 30) => evaluate(async ([s, d]) => {
    const { engine } = window.__game, n = Math.max(1, Math.round(s / d)), { draw } = engine;
    for (let i = 0; i < n; i++) {
      engine.draw = i === n - 1 ? draw : () => {};
      engine.frame(d);
      if (i % 4 === 3) await new Promise((r) => setTimeout(r, 0)); else await Promise.resolve();
    }
    delete engine.draw;
  }, [seconds, dt]);

  // Real fingers: { x, y } in CSS px of the page. down/move/up take a finger number, so that two thumbs work at once.
  let cdp = null;
  const fingers = new Map();
  const send = async (type) => { cdp ??= await context.newCDPSession(page); await cdp.send('Input.dispatchTouchEvent', { type, touchPoints: [...fingers].map(([id, p]) => ({ ...p, id })) }); };
  const hand = {
    async down(x, y, id = 0) { fingers.set(id, { x, y }); await send('touchStart'); },
    async move(x, y, id = 0) { fingers.set(id, { x, y }); await send('touchMove'); },
    async up(id = 0) { fingers.delete(id); await send('touchEnd'); },
    async tap(x, y) { await hand.down(x, y, 9); await hand.up(9); },
    async drag(from, to, { steps = 8, id = 0, hold = false } = {}) {
      await hand.down(...from, id);
      for (let i = 1; i <= steps; i++) await hand.move(from[0] + ((to[0] - from[0]) * i) / steps, from[1] + ((to[1] - from[1]) * i) / steps, id);
      if (!hold) await hand.up(id);
    },
    /** Taps the button that carries this text, where a finger would; false when none is there to be hit. */
    async press(text, sel = 'button') {
      const at = await evaluate(([t, s]) => {
        const all = [...document.querySelectorAll(s)].filter((e) => (e.textContent + (e.getAttribute('aria-label') ?? '')).includes(t) && e.offsetParent !== null);
        for (const e of all.reverse()) {
          const r = e.getBoundingClientRect(), x = r.left + r.width / 2, y = r.top + r.height / 2, hit = document.elementFromPoint(x, y);
          if (hit && (e.contains(hit) || hit.contains(e))) return [x, y];
        }
        return null;
      }, [text, sel]);
      if (!at) return false;
      if (touch) await hand.tap(...at); else await page.mouse.click(...at);
      return true;
    },
  };
  return { page, context, evaluate, game, step, touch: hand, ready, get frame() { return own(); }, shot: (path, o) => page.screenshot({ path, ...o }), close: () => context.close() };
}
