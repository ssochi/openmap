// The interface of 道士下山: createUI() with everything docs/daoshi/contract.md lists under "界面".
//   ui.js      puts the parts together            style.js  look            icons.js  pictures, portraits, the logo
//   kit.js     the parts every screen is made of   frame.js  the frame of gold around what is chosen
//   talk.js    speech, choices, calls             hud.js    goal, companions, notes, marks in the world
//   title.js   loading, title, cards, trouble     menu.js   party, handbook, talismans, settings, picker
//   road.js    the way down (loading)             vista.js  the living picture behind the title
//   battle.js  battle screen and result           trace.js  drawing a talisman (stroke.js: its geometry)
// Every promise is answered by a tap, a key or a clock; the clock runs on game time (update).
import { loadFonts, loadPortraits } from './art.js';
import { BATTLE_CSS, BattleUI } from './battle.js';
import { Clock, Layers, clamp, h } from './dom.js';
import { Frame } from './frame.js';
import { Banner, HUD_CSS, Hud, Marks, Toasts } from './hud.js';
import { MENU_CSS, Menu, pick } from './menu.js';
import { OLD_CSS } from './old.js';
import { ROAD_CSS } from './road.js';
import { yaoName } from './data.js';
import { createFigure } from './figure.js';
import { installStyle, unit } from './style.js';
import { TALK_CSS, Talk } from './talk.js';
import { FRONT_CSS, Front } from './title.js';
import { TRACE_CSS } from './trace.js';

const VOLUME = 0.8;

export function createUI({ root: host, isTouch = false, game }) {
  installStyle([OLD_CSS, HUD_CSS, TALK_CSS, ROAD_CSS, BATTLE_CSS, TRACE_CSS, MENU_CSS, FRONT_CSS]); // every screen brings its own sheet
  loadFonts();
  loadPortraits();
  game.figure ??= createFigure(game); // the living picture behind menus; does nothing where there is no renderer
  const root = h('div.dsu', { 'data-touch': isTouch ? '1' : '0', 'data-keys': '0' });
  host.append(root);
  for (const type of ['pointerdown', 'mousedown', 'touchstart', 'wheel']) root.addEventListener(type, (e) => e.stopPropagation(), { passive: true }); // a tap on a button does not turn the camera

  const { store } = game;
  const ctx = {
    root, game, touch: isTouch, width: 1, height: 1, clock: new Clock(), layers: new Layers(root),
    sfx: (name) => { try { game.audio?.sfx?.(name); } catch { /* silence is no reason to stop */ } },
    setting: (key) => store?.setting?.(key) ?? null,
    set(key, value) {
      store?.set?.(key, value);
      if (key === 'music' || key === 'sfx') volumes();
      game.emit?.('setting', { key, value });
    },
    toast: (text, o) => toasts.add(text, o),
    covered: () => menu.isOpen || battle.isOpen,
    resize() {
      ctx.width = Math.max(1, host.clientWidth || innerWidth);
      ctx.height = Math.max(1, host.clientHeight || innerHeight);
      ctx.calm = ctx.setting('calm') === true || !!globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
      root.classList.toggle('calm', ctx.calm);
      const u = unit(ctx.width, ctx.height), text = clamp(Number(ctx.setting('text')) || 1, 0.8, 1.4);
      for (const e of [root, document.documentElement]) { e?.style.setProperty('--u', `${u.toFixed(3)}px`); e?.style.setProperty('--t', `${(u * text).toFixed(3)}px`); } // the page, too: the touch controls measure with it
    },
  };
  const volumes = () => game.audio?.setVolume?.({ music: ctx.setting('music') ?? VOLUME, sfx: ctx.setting('sfx') ?? VOLUME });

  ctx.frame = ctx.layers.frame = new Frame(ctx);
  ctx.layers.onMove = () => ctx.sfx('ui-move');
  const marks = new Marks(ctx), battle = new BattleUI(ctx), menu = new Menu(ctx);
  const hud = ctx.hud = new Hud(ctx, { openMenu: () => menu.open() });
  const banner = new Banner(ctx), front = new Front(ctx), veil = h('div.veil');
  root.append(veil);
  const talk = new Talk(ctx), toasts = new Toasts(ctx);
  ctx.notes = toasts.el;

  ctx.resize();
  volumes();
  if (typeof ResizeObserver !== 'undefined') new ResizeObserver(ctx.resize).observe(host);
  addEventListener('resize', ctx.resize);
  addEventListener('pointerdown', () => game.audio?.start?.(), { capture: true, once: true });
  addEventListener('keydown', () => game.audio?.start?.(), { capture: true, once: true });

  // A phone page may be closed any moment: what was reached is kept when it goes out of sight.
  globalThis.document?.addEventListener?.('visibilitychange', () => {
    if (!document.hidden) return;
    if (game.mode === 'field') try { game.story?.save?.(); } catch { /* not begun yet */ }
    store?.flush?.();
  });
  /** Progress of an earlier visit has turned up while a new game was on (story/save.js): which one goes on? */
  const which = async () => {
    const { found } = store, lead = found.party[0];
    asking = true;
    game.setMode('talk');
    const old = await talk.choose({ prompt: `上次的进度找回来了：${yaoName(lead)} ${lead.level} 级，走了 ${Math.max(1, Math.round(found.time / 60))} 分钟。`, options: [{ label: '接着上次的走' }, { label: '不用，走现在这条', note: '上次的就放下了' }] }) === 0;
    store.answer(old);
    asking = false;
    if (old) { game.setMode('title'); game.restart?.(); } else game.setMode('field');
  };
  const quiet = () => game.mode === 'field' && !menu.isOpen && !ctx.layers.top && !game.story?.busy;
  let dark = 0, stopFade = null, asking = false, warned = false;
  return {
    loading: (text, k) => front.loading(text, k),
    hideLoading: () => front.hideLoading(),
    fatal(e) { front.fatal(e); },
    title: (o) => front.title(o),
    /** 0 = clear, 1 = dark. A new fade takes over from where the last one was, which then counts as done. */
    fade(to, seconds = 0.4) {
      stopFade?.();
      return new Promise((resolve) => {
        const from = dark, set = (k) => { dark = from + (to - from) * k; veil.style.opacity = dark.toFixed(3); };
        const drop = ctx.clock.run(seconds, set, () => { stopFade = null; resolve(); });
        stopFade = () => { stopFade = null; drop(); resolve(); };
        if (seconds <= 0) { set(1); stopFade(); }
      });
    },
    toast: (text, o) => toasts.add(text, o),
    /** The name of a place; the words that close a chapter come as cards over the whole picture. */
    banner: (title, sub) => (Front.closes(title) ? front.card(title, sub) : banner.show(title, sub)),
    hud: (o) => hud.set(o),
    say: (o) => talk.say(o),
    choose: (o) => talk.choose(o),
    phone: (o) => talk.phone(o),
    anchor: (key, at, o) => marks.add(key, at, o),
    unanchor: (key) => marks.remove(key),
    pick: (o) => pick(ctx, o),
    stamp: (o) => battle.stamp(o),
    /** The story went elsewhere (a new game, a jump): what was being said or asked is of no interest any more. */
    reset() { talk.reset(); front.close?.(); battle.close(); for (const layer of ctx.layers.stack.splice(0)) layer.el.remove(); },
    menu, battle,
    update(dt, camera) {
      ctx.clock.update(dt);
      talk.update(dt);
      battle.update(dt);
      hud.update(dt);
      ctx.frame.update(dt);
      marks.update(camera);
      if (game.mode === 'field' && !menu.isOpen && !ctx.layers.top && game.input?.pressed?.('menu')) menu.open();
      if (store?.found && !asking && quiet()) which();
      if (!warned && store?.lasting === false && game.state?.flags?.at_town && quiet()) { warned = true; toasts.add('这里关掉就忘。歇之前，去设置里带走进度', { seconds: 6 }); }
    },
  };
}
