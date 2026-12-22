// The design system of the interface (docs/daoshi/ui.md): colours, type, layers, the parts every screen is made of, motion.
// Sizes are written as `12u` (scales with the screen) and `16t` (text: scales with the text size of the settings, too);
// compile() turns them into calc(). Every class of the system begins with `k-` and has a maker in kit.js. What belongs to
// one screen only lies next to its code (HUD_CSS in hud.js, TALK_CSS in talk.js ...); ui.js hands all of it to installStyle().
import { FONT } from './art.js';

/** Colours and safe areas; `.gi` are the touch controls (field/input.js), which lie outside the interface. */
export const TOKENS = `
:root { --u: 1px; --t: 1px; }
.dsu, .gi {
  --coal: #1b1c20; --ivory: #fbf4e2; --mist: rgba(251,244,226,.76); --faint: rgba(251,244,226,.5); --gold: #ffd36b; --cinnabar: #d8432b; --ember: #ff9a7d; --jade: #46b39a; --mint: #96e6cf;
  --pane: rgba(27,28,32,.78); --pane-deep: rgba(27,28,32,.88); --pane-thin: rgba(27,28,32,.56); --line: rgba(251,244,226,.2); --line-lit: rgba(251,244,226,.55);
  --ui-title: ${FONT.title}; --ui-text: ${FONT.text};
  --pop: cubic-bezier(.2,1.35,.4,1); --out: cubic-bezier(.2,.75,.25,1);
  --st: env(safe-area-inset-top, 0px); --sr: env(safe-area-inset-right, 0px); --sb: env(safe-area-inset-bottom, 0px); --sl: env(safe-area-inset-left, 0px);
}
`;

export const KIT_CSS = `
.dsu { position: absolute; inset: 0; overflow: hidden; overflow: clip; pointer-events: none; color: var(--ivory); font: 500 16t/1.5 var(--ui-text); font-synthesis: none; font-variant-numeric: tabular-nums;
  -webkit-tap-highlight-color: transparent; text-size-adjust: none; -webkit-text-size-adjust: none; }
.dsu *, .dsu *::before, .dsu *::after { box-sizing: border-box; }
.dsu p, .dsu h2, .dsu h3 { margin: 0; font-weight: inherit; font-size: inherit; }
.dsu svg { display: block; flex: none; }
.dsu [hidden] { display: none !important; }
.ico { width: 24u; height: 24u; }
.grow { flex: 1; min-width: 0; }
.cut { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.veil { position: absolute; inset: 0; z-index: 5; background: #14151a; opacity: 0; }

/* what can be pressed: the class b makes it reachable by arrow keys, mouse and finger; the look comes from the k- classes */
.b { appearance: none; -webkit-appearance: none; border: 0; margin: 0; padding: 0; background: none; font: inherit; color: inherit; text-align: left; cursor: pointer; touch-action: manipulation; user-select: none; -webkit-user-select: none; pointer-events: auto; outline: none; }
.b[aria-disabled="true"] { cursor: default; }

/* ---------------------------------------------------------------- type: 13 / 16 / 22 / 34 / 54 */
.k-t1 { font-size: 13t; line-height: 1.45; } .k-t2 { font-size: 16t; line-height: 1.5; }
.k-t3, .k-t4, .k-t5 { font-family: var(--ui-title); font-weight: 700; } .k-t3 { font-size: 22t; line-height: 1.3; } .k-t4 { font-size: 34t; line-height: 1.2; } .k-t5 { font-size: 54t; line-height: 1.1; }
.k-name { font-family: var(--ui-title); font-weight: 700; } .k-num { font-family: var(--ui-title); font-weight: 700; }
.k-dim { color: var(--mist); } .k-gold { color: var(--gold); } .k-mint { color: var(--mint); } .k-ember { color: var(--ember); }
/* words straight on the picture: a tight dark edge and a wide soft one */
.k-lit { color: var(--ivory); text-shadow: 0 0 1.5u rgba(20,20,24,.95), 0 1u 2u rgba(20,20,24,.85), 0 0 6u rgba(20,20,24,.7), 0 0 16u rgba(20,20,24,.45); }
.k-lit svg { filter: drop-shadow(0 0 1u rgba(20,20,24,.9)) drop-shadow(0 1u 3u rgba(20,20,24,.65)); }

/* ---------------------------------------------------------------- surfaces */
.k-pane { background: var(--pane); border-radius: 4u; box-shadow: inset 0 0 0 1px var(--line); }
/* a plate: hairlines above and below, one end cut (right; k-cutl: left), the other may run off the screen */
.k-plate { --cut: 16u; padding: 7u calc(var(--cut) + 6u) 8u 12u; background: linear-gradient(to bottom right, transparent calc(50% - 1px), var(--line-lit) 50%, transparent calc(50% + .75px)) right / var(--cut) 100% no-repeat, linear-gradient(var(--line), var(--line)) top / 100% 1px no-repeat, linear-gradient(var(--line), var(--line)) bottom / 100% 1px no-repeat, var(--pane); clip-path: polygon(0 0, 100% 0, calc(100% - var(--cut)) 100%, 0 100%); }
.k-plate.k-cutl { padding: 7u 12u 8u calc(var(--cut) + 6u); background: linear-gradient(to bottom right, transparent calc(50% - 1px), var(--line-lit) 50%, transparent calc(50% + .75px)) left / var(--cut) 100% no-repeat, linear-gradient(var(--line), var(--line)) top / 100% 1px no-repeat, linear-gradient(var(--line), var(--line)) bottom / 100% 1px no-repeat, var(--pane); clip-path: polygon(var(--cut) 0, 100% 0, 100% 100%, 0 100%); }
/* a shade of charcoal that begins at an edge of the screen and runs out: lines of text on the live picture */
.k-smear { background: linear-gradient(90deg, rgba(27,28,32,.8), rgba(27,28,32,.66) 55%, rgba(27,28,32,.34) 82%, rgba(27,28,32,0)); }
/* full width, across the live picture: what is worth stopping for */
.k-band { position: absolute; left: 0; right: 0; background: linear-gradient(var(--line-lit), var(--line-lit)) top / 100% 1px no-repeat, linear-gradient(var(--line-lit), var(--line-lit)) bottom / 100% 1px no-repeat, linear-gradient(90deg, rgba(27,28,32,.9), rgba(27,28,32,.8) 50%, rgba(27,28,32,.9)); animation: k-band .22s var(--out); }
/* menus: the frozen picture behind them is dark already (game.figure), this only calms the edges under tabs and hints */
.k-over { position: absolute; inset: 0; z-index: 8; pointer-events: auto; background: linear-gradient(rgba(20,21,26,.55), rgba(20,21,26,0) 16%, rgba(20,21,26,0) 86%, rgba(20,21,26,.55)); animation: k-fade .16s; }

/* ---------------------------------------------------------------- things to press */
.k-strip { position: relative; display: flex; align-items: center; gap: 10u; width: 100%; min-height: 50u; padding: 7u 16u 8u; font-size: 17t; line-height: 1.3; color: var(--ivory); background: var(--pane); border-radius: 4u; box-shadow: inset 0 0 0 1px var(--line); transition: transform .14s var(--pop); }
.k-strip small { display: block; font-size: 13t; line-height: 1.4; color: var(--mist); margin-top: 1u; }
.k-strip.here { transform: scale(1.02); }
.k-strip.deep { background: var(--pane-deep); }
.k-strip[aria-disabled="true"] { color: var(--mist); background: var(--pane-deep); } .k-strip[aria-disabled="true"] .ico { opacity: .6; }
/* the ONE strongest thing of a screen: ivory, dark letters */
.k-main { background: var(--ivory); color: var(--coal); box-shadow: none; font-family: var(--ui-title); font-weight: 700; justify-content: center; text-align: center; }
.k-main small { color: #5d5647; }
.k-round { position: relative; display: grid; place-items: center; width: 48u; height: 48u; border-radius: 50%; color: var(--ivory); background: var(--pane-thin); box-shadow: inset 0 0 0 1.5px var(--line-lit); transition: transform .12s var(--pop); }
.k-round.here { transform: scale(1.06); } .k-round:active, .k-strip:active { transform: scale(.97); }
/* keys: on computers only */
.k-key { display: none; min-width: 21u; height: 21u; padding: 0 5u; font: 700 13u/20u var(--ui-title); text-align: center; color: var(--coal); background: var(--ivory); border-radius: 5u; text-shadow: none; box-shadow: 0 0 0 1px rgba(27,28,32,.5); }
.dsu[data-touch="0"] .k-key, .gi .k-key { display: inline-block; }
/* the quiet line of key hints at the foot of a menu */
.k-hints { position: absolute; left: calc(var(--sl) + 24u); right: calc(var(--sr) + 24u); bottom: calc(var(--sb) + 10u); display: flex; justify-content: flex-end; gap: 20u; font-size: 14t; color: var(--mist); }
.k-hints .b, .k-hints > span { display: inline-flex; align-items: center; gap: 7u; }
.k-hints .b { min-height: 44u; min-width: 44u; justify-content: center; color: var(--ivory); }
.dsu[data-touch="1"] .k-hints > span { display: none; }

/* ---------------------------------------------------------------- tabs of a menu */
.k-tabs { position: absolute; top: calc(var(--st) + 8u); left: 0; right: 0; display: flex; justify-content: center; align-items: flex-start; gap: 6u; }
.k-tabs .b { position: relative; display: grid; justify-items: center; gap: 1u; width: 62u; min-height: 58u; padding-top: 7u; color: var(--faint); transition: color .14s; }
.k-tabs .b .ico { width: 27u; height: 27u; transition: transform .16s var(--pop); }
.k-tabs .b b { font: 700 14t/1.4 var(--ui-title); opacity: 0; transition: opacity .14s; white-space: nowrap; }
.k-tabs .b.on { color: var(--ivory); } .k-tabs .b.on .ico { transform: scale(1.12); } .k-tabs .b.on b { opacity: 1; }
.k-tabs .b::after { content: ''; position: absolute; left: 16u; right: 16u; bottom: 0; height: 2u; background: var(--gold); transform: scaleX(0); transition: transform .16s var(--out); }
.k-tabs .b.on::after { transform: none; }
.k-tabs > .k-key { margin-top: 12u; }

/* ---------------------------------------------------------------- health, qi, elements */
.k-hp { position: relative; height: 6u; background: rgba(251,244,226,.24); overflow: hidden; } .k-hp i { position: absolute; inset: 0; transform-origin: 0 50%; background: var(--jade); transition: transform .4s var(--out); }
.k-hp i.lag { background: #fff6dc; transition: transform .5s .3s; } .k-hp.mid i:not(.lag) { background: #f2b233; } .k-hp.low i:not(.lag) { background: #f0593c; } .k-hp.xp { height: 3u; } .k-hp.xp i { background: var(--gold); }
.k-el { display: inline-grid; } .k-el .ico { width: var(--s, 22u); height: var(--s, 22u); }
.k-qi { display: inline-flex; align-items: center; gap: 4u; } .k-qi i { width: var(--s, 13u); height: var(--s, 13u); border-radius: 50%; background: rgba(20,21,26,.5); box-shadow: inset 0 0 0 1.5px rgba(251,244,226,.55); transition: transform .16s var(--pop); }
.k-qi i.on { background: radial-gradient(circle at 34% 30%, #d9fff2 0 12%, #6fd8bf 34%, #2e9480 78%); box-shadow: 0 0 0 1px rgba(18,60,52,.9); } .k-qi i.use { background: radial-gradient(circle at 34% 30%, #fff 0 12%, var(--gold) 40%, #c98a1d 85%); box-shadow: 0 0 0 1px rgba(70,42,5,.9); transform: scale(.82); }
.k-slip { display: inline-block; } .k-slip .slip { width: var(--s, 28u); height: calc(var(--s, 28u) * 1.4); filter: drop-shadow(0 1px 2u rgba(20,21,26,.6)); }
.k-seal .seal { width: var(--s, 56u); height: var(--s, 56u); transform: rotate(-5deg); } .k-seal.in .seal { animation: k-stamp .32s .1s backwards; }
.k-rule { display: block; width: var(--w, 150u); height: 9u; color: var(--gold); transform-origin: 0 50%; } .k-rule .brush { width: 100%; height: 100%; } .k-rule.in { animation: k-draw .26s .06s var(--out) backwards; }
.k-hair { height: 1px; background: linear-gradient(90deg, var(--line-lit), var(--line)); }

/* ---------------------------------------------------------------- the frame of gold that shows what is chosen (frame.js) */
.k-frame { position: absolute; left: 0; top: 0; z-index: 13; visibility: hidden; color: var(--gold); } .k-frame[data-on="1"] { visibility: visible; animation: k-fade .1s; }
.k-frame i { position: absolute; left: 0; top: 0; will-change: transform; transform-origin: 0 0; }
.k-frame .e { width: 100px; height: 100px; } .k-frame .e::before { content: ''; position: absolute; }
.k-frame .h::before { left: 0; right: 0; top: -9px; height: 18px; background: linear-gradient(transparent, rgba(255,190,70,.1) 25%, rgba(255,200,90,.42) 43%, #ffe9ae 45%, #ffe09a 55%, rgba(255,200,90,.42) 57%, rgba(255,190,70,.1) 75%, transparent); }
.k-frame .v::before { top: 0; bottom: 0; left: -9px; width: 18px; background: linear-gradient(90deg, transparent, rgba(255,190,70,.1) 25%, rgba(255,200,90,.42) 43%, #ffe9ae 45%, #ffe09a 55%, rgba(255,200,90,.42) 57%, rgba(255,190,70,.1) 75%, transparent); }
.k-frame .c::before { content: ''; position: absolute; left: -5px; top: -5px; width: 12px; height: 12px; border: solid #fff0c4; border-width: 3px 0 0 3px; filter: drop-shadow(0 0 3px rgba(255,190,70,.95)); animation: k-breathe 1.8s ease-in-out infinite; }
.k-frame.hit .h::before, .k-frame.hit .v::before { animation: k-hit .16s; }

/* ---------------------------------------------------------------- motion: 120-220 ms, things overshoot a little, words only fade */
@keyframes k-fade { from { opacity: 0; } }
@keyframes k-rise { from { opacity: 0; transform: translateY(12u); } }
@keyframes k-left { from { opacity: 0; transform: translateX(-18u); } }
@keyframes k-right { from { opacity: 0; transform: translateX(18u); } }
@keyframes k-pop { from { opacity: 0; transform: scale(.7); } 70% { transform: scale(1.06); } }
@keyframes k-band { from { opacity: 0; transform: scaleY(.2); } }
@keyframes k-draw { from { transform: scaleX(0); } }
@keyframes k-stamp { from { opacity: 0; transform: rotate(6deg) scale(2.1); } 60% { opacity: 1; transform: rotate(-5deg) scale(.93); } }
@keyframes k-breathe { 50% { transform: translate(-2px, -2px); } }
@keyframes k-bob { 50% { transform: translateY(4u); } }
@keyframes k-hit { 40% { filter: brightness(1.6); } }
.k-in > * { animation: k-rise .18s var(--out) backwards; } .k-in > :nth-child(2) { animation-delay: .025s; } .k-in > :nth-child(3) { animation-delay: .05s; } .k-in > :nth-child(4) { animation-delay: .075s; } .k-in > :nth-child(5) { animation-delay: .1s; } .k-in > :nth-child(6) { animation-delay: .125s; } .k-in > :nth-child(n+7) { animation-delay: .15s; }
.k-scroll { overflow-y: auto; overscroll-behavior: contain; touch-action: pan-y; -webkit-overflow-scrolling: touch; scrollbar-width: thin; scrollbar-color: var(--line-lit) transparent; pointer-events: auto; }
`;

/** Comes last, over everything a screen says: whoever wants less motion gets fades only. */
export const CALM_CSS = `
@media (prefers-reduced-motion: reduce) { .dsu *, .dsu *::before, .dsu *::after { animation-duration: .01s !important; animation-delay: 0s !important; animation-iteration-count: 1 !important; transition-duration: .01s !important; } }
.dsu.calm *, .dsu.calm *::before, .dsu.calm *::after { animation-duration: .01s !important; animation-delay: 0s !important; animation-iteration-count: 1 !important; transition-duration: .01s !important; }
`;

/** `12u` -> calc(var(--u) * 12), `15t` -> calc(var(--t) * 15). */
export const compile = (text) => text.replace(/(-?\d*\.?\d+)([ut])\b/g, (m, n, k) => `calc(var(--${k}) * ${n})`);

/** Puts the system and the given sheets of the screens into the page, once. */
export function installStyle(sheets = []) {
  if (document.getElementById('dsu-style')) return;
  const e = document.createElement('style');
  e.id = 'dsu-style';
  e.textContent = compile([TOKENS, KIT_CSS, ...sheets, CALM_CSS].join('\n'));
  document.head.append(e);
}

/** Size of one `u` in pixels for a screen: phones about 1, large monitors up to 1.7. */
export function unit(w, h) {
  if (w < h && w < 600) return Math.min(1.12, Math.max(0.8, w / 390));
  if (h < 480) return Math.min(1.1, Math.max(0.82, Math.min(h / 390, w / 780)));
  return Math.min(1.7, Math.max(1, Math.min(w / 1180, h / 690)));
}
