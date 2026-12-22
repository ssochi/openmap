// The interface of 道士下山: createUI() with everything docs/daoshi/contract.md lists under "界面".
//   ui.js      puts the parts together            style.js  look            icons.js  pictures, portraits, the logo
//   talk.js    speech, choices, calls             hud.js    objective, toasts, marks in the world
//   title.js   loading, title                     menu.js   party, handbook, talismans, settings, picker
//   battle.js  battle screen and result           trace.js  drawing a talisman (stroke.js: its geometry)
// Every promise is answered by a tap, a key or a clock; the clock runs on game time (update).
import { BattleUI } from './battle.js';
import { Clock, Layers, clamp, h } from './dom.js';
import { Banner, Hud, Marks, Toasts } from './hud.js';
import { Menu, pick } from './menu.js';
import { installStyle, unit } from './style.js';
import { Talk } from './talk.js';
import { Front } from './title.js';

const VOLUME = 0.8;

export function createUI({ root: host, isTouch = false, game }) {
  installStyle();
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
      const u = unit(ctx.width, ctx.height), text = clamp(Number(ctx.setting('text')) || 1, 0.8, 1.4);
      root.style.setProperty('--u', `${u.toFixed(3)}px`);
      root.style.setProperty('--t', `${(u * text).toFixed(3)}px`);
    },
  };
  const volumes = () => game.audio?.setVolume?.({ music: ctx.setting('music') ?? VOLUME, sfx: ctx.setting('sfx') ?? VOLUME });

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

  let dark = 0, stopFade = null;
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
    banner: (title, sub) => banner.show(title, sub),
    hud: (o) => hud.set(o),
    say: (o) => talk.say(o),
    choose: (o) => talk.choose(o),
    phone: (o) => talk.phone(o),
    anchor: (key, at, o) => marks.add(key, at, o),
    unanchor: (key) => marks.remove(key),
    pick: (o) => pick(ctx, o),
    stamp: (o) => battle.stamp(o),
    menu, battle,
    update(dt, camera) {
      ctx.clock.update(dt);
      talk.update(dt);
      battle.update(dt);
      hud.update();
      marks.update(camera);
      if (game.mode === 'field' && !menu.isOpen && !ctx.layers.top && game.input?.pressed?.('menu')) menu.open();
    },
  };
}
