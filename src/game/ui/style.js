// The look of the interface: warm paper, ink and persimmon. Sizes are written as `12u` (scales with the screen) and
// `16t` (text: also scales with the text size of the settings); compile() turns them into calc().

import { ROAD_CSS } from './road.js';

const css = `
.dsu { --paper: #fbf3df; --deep: #f1e2c0; --edge: #d8c293; --ink: #2a2523; --soft: #675a4e; --pine: #1f4f4a; --fire: #f0803c; --rust: #ab4310; --red: #c8402f;
  --st: env(safe-area-inset-top, 0px); --sr: env(safe-area-inset-right, 0px); --sb: env(safe-area-inset-bottom, 0px); --sl: env(safe-area-inset-left, 0px);
  position: absolute; inset: 0; overflow: hidden; pointer-events: none; color: var(--ink); font: 500 16t/1.45 "PingFang SC","Hiragino Sans GB","Microsoft YaHei","Noto Sans SC",system-ui,sans-serif;
  -webkit-tap-highlight-color: transparent; text-size-adjust: none; -webkit-text-size-adjust: none; font-variant-numeric: tabular-nums; }
.dsu *, .dsu *::before { box-sizing: border-box; }
.dsu p, .dsu h2, .dsu h3 { margin: 0; font-weight: inherit; }
.dsu svg { display: block; flex: none; }
.dsu .ico { width: 24u; height: 24u; }
.dsu [hidden] { display: none !important; }
.dsu .grow { flex: 1; min-width: 0; }
.dsu .cut { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.dsu .dim { color: var(--soft); }

/* paper: edges cut by hand, never quite round */
.card { background: var(--paper); border-radius: 20u 15u 22u 14u / 15u 21u 14u 20u; box-shadow: 0 2u 0 var(--edge), 0 6u 20u rgba(42,37,35,.2); pointer-events: auto; }
.b { appearance: none; -webkit-appearance: none; border: 0; margin: 0; font: inherit; font-weight: 700; color: var(--ink); text-align: center; cursor: pointer; touch-action: manipulation; user-select: none; -webkit-user-select: none; pointer-events: auto;
  min-height: 48u; padding: 6u 16u; background: var(--paper); border-radius: 17u 13u 18u 12u / 13u 17u 12u 18u; box-shadow: 0 3u 0 var(--edge), 0 5u 12u rgba(42,37,35,.16); display: inline-flex; align-items: center; justify-content: center; gap: 8u; transition: transform .12s, box-shadow .12s, background-color .15s, opacity .15s; }
.b.main { background: var(--fire); box-shadow: 0 3u 0 #b85518, 0 5u 14u rgba(150,70,20,.28); }
.b.dark { background: var(--pine); color: #fff8e6; box-shadow: 0 3u 0 #10302d, 0 5u 12u rgba(20,40,40,.25); }
.b.bad { background: var(--red); color: #fff8ec; box-shadow: 0 3u 0 #84251a; }
.b.flat { background: transparent; box-shadow: none; }
.b.round { width: 48u; padding: 0; border-radius: 50% 46% 52% 47% / 47% 52% 46% 50%; }
.b:active { transform: translateY(2u) scale(.985); box-shadow: 0 1u 0 var(--edge); }
.b.main:active { box-shadow: 0 1u 0 #b85518; }
.b[aria-disabled="true"] { background: #e8dbbd; color: #6f6353; cursor: default; box-shadow: 0 2u 0 #cdb98c; } .b[aria-disabled="true"] > * { opacity: .55; }
.b:focus { outline: none; }
.dsu[data-keys="1"] .b:focus, .dsu[data-keys="1"] input:focus, .dsu[data-keys="1"] textarea:focus { outline: 3u solid var(--fire); outline-offset: 3u; }
.dsu[data-keys="1"] .b.main:focus { outline-color: var(--ink); }
@media (hover: hover) { .b:not([aria-disabled="true"]):hover { transform: translateY(-2u); box-shadow: 0 5u 0 var(--edge), 0 9u 18u rgba(42,37,35,.2); } .b.main:not([aria-disabled="true"]):hover { box-shadow: 0 5u 0 #b85518, 0 9u 18u rgba(150,70,20,.3); } .b.dark:hover { box-shadow: 0 5u 0 #10302d; } .b.flat:hover { box-shadow: none; background: rgba(42,37,35,.07); } .b:not([aria-disabled="true"]):active { transform: translateY(2u) scale(.985); } }
.kbd { display: none; min-width: 19u; height: 19u; padding: 0 5u; font: 700 11u/18u system-ui,sans-serif; color: var(--soft); background: rgba(255,255,255,.55); border: 1px solid rgba(42,37,35,.28); border-radius: 5u; }
.dsu[data-touch="0"] .kbd { display: inline-block; }
.b.dark .kbd { color: #fff8e6; background: rgba(255,255,255,.14); border-color: rgba(255,255,255,.35); }
.chip { display: inline-flex; align-items: center; gap: 4u; padding: 1u 8u; font-size: 13t; font-weight: 700; line-height: 1.5; border-radius: 9u 7u 10u 6u; background: var(--deep); white-space: nowrap; }
.chip .ico { width: 16u; height: 16u; }
.bar { position: relative; height: 10u; border-radius: 6u; background: #d9c7a0; overflow: hidden; }
.bar i { position: absolute; inset: 0; border-radius: 6u; background: #3f9558; transform-origin: 0 50%; transition: transform .4s cubic-bezier(.2,.7,.3,1), background-color .3s; }
.bar i.lag { background: #fff6dc; transition: transform .5s .3s; }
.bar.mid i:not(.lag) { background: #e29a1f; } .bar.low i:not(.lag) { background: #cf3f2c; }
.bar.xp { height: 7u; } .bar.xp i { background: #3b8fc0; }
@keyframes ds-up { from { opacity: 0; transform: translateY(16u); } }
@keyframes ds-down { from { opacity: 0; transform: translateY(-14u); } }
@keyframes ds-in { from { opacity: 0; } }
@keyframes ds-pop { from { opacity: 0; transform: scale(.86); } 60% { transform: scale(1.03); } }
@keyframes ds-nudge { 50% { transform: translateY(4u); } }
@keyframes ds-pulse { 50% { box-shadow: 0 3u 0 #b85518, 0 0 0 7u rgba(240,128,60,.32); } }
@keyframes ds-ring { 0%, 60%, 100% { transform: rotate(0); } 10%, 30%, 50% { transform: rotate(-14deg); } 20%, 40% { transform: rotate(14deg); } }

/* ---------------------------------------------------------------- marks in the world */
.mark { transition: opacity .25s; } .naming .mark { opacity: .16; }
.marks { position: absolute; inset: 0; z-index: 1; transition: opacity .2s; }
.mark { position: absolute; left: 0; top: 0; will-change: transform; }
.mark > div { position: absolute; left: 0; bottom: 0; transform: translateX(-50%); display: flex; flex-direction: column; align-items: center; gap: 1u; animation: ds-pop .22s; transform-origin: 0 100%; }
.mark .ico { width: 34u; height: 34u; color: var(--rust); }
.mark[data-tone="calm"] .ico { color: #2f7a46; } .mark:is([data-tone="alert"], [data-tone="danger"]) .ico { color: #c22d1c; } .mark[data-tone="quiet"] .ico { color: #5b6470; }
.mark span { font-size: 13t; font-weight: 700; line-height: 1.35; padding: 1u 8u; white-space: nowrap; background: rgba(251,243,223,.93); border-radius: 8u 7u 9u 6u; }
.mark:is([data-tone="alert"], [data-tone="danger"]) span { background: #c8402f; color: #fff; } .mark[data-tone="calm"] span { background: #2f6b45; color: #fff; }
.mark span.dist { font-size: 12t; padding: 0 7u; color: var(--rust); }
.mark[data-way]::before { content: ''; position: absolute; top: -37u; width: 0; height: 0; border: 9u solid transparent; }
.mark[data-way="left"]::before { left: -34u; border-right-color: var(--rust); } .mark[data-way="right"]::before { left: 16u; border-left-color: var(--rust); }

/* ---------------------------------------------------------------- HUD */
.hud { position: absolute; z-index: 2; inset: calc(var(--st) + 10u) calc(var(--sr) + 10u) auto calc(var(--sl) + 10u); display: flex; justify-content: space-between; align-items: flex-start; gap: 10u; transition: opacity .2s, transform .2s; }
.hud.off { opacity: 0; transform: translateY(-10u); visibility: hidden; transition: opacity .2s, transform .2s, visibility 0s .2s; }
.goal { display: flex; gap: 7u; align-items: flex-start; max-width: 270u; padding: 7u 13u 8u 9u; font-size: 14.5t; font-weight: 600; line-height: 1.4; pointer-events: none; background: rgba(251,243,223,.94); }
.goal .ico { width: 21u; height: 24u; }
.goal.new { animation: ds-goal .8s; }
@keyframes ds-goal { 0% { transform: translateX(-16u); opacity: 0; } 35% { transform: none; opacity: 1; background: #ffd9a8; } }
.dots { display: flex; gap: 5u; margin-top: 7u; }
.dot { --k: 100%; width: 35u; height: 35u; border-radius: 50%; padding: 3.500u; background: conic-gradient(var(--c, #3f9558) var(--k), rgba(42,37,35,.35) 0); box-shadow: 0 2u 6u rgba(42,37,35,.25); }
.dot > svg { width: 100%; height: 100%; padding: 2u; border-radius: 50%; background: var(--paper); }
.dot:first-child { width: 43u; height: 43u; margin-top: -2u; }
.dot.out > svg { filter: grayscale(1); opacity: .65; }
.hud .right { display: flex; align-items: center; gap: 8u; }
.purse { height: 40u; padding: 0 13u 0 8u; display: flex; align-items: center; gap: 4u; font-weight: 800; font-size: 17t; pointer-events: none; background: rgba(251,243,223,.94); }
.purse.few { color: var(--red); }
.hud .b { position: relative; min-height: 48u; height: 48u; }
.hud .kbd { position: absolute; right: -4u; bottom: -5u; background: var(--paper); }

.toasts { position: absolute; z-index: 15; top: calc(var(--st) + 70u + 48t); left: 0; right: 0; display: flex; flex-direction: column; align-items: center; gap: 7u; }
.toasts .later { display: none; } .in-menu .toasts { top: auto; bottom: calc(var(--sb) + 96u); }
.toast { max-width: min(420u, 88%); padding: 8u 16u 9u 12u; font-size: 15t; font-weight: 600; display: flex; gap: 8u; align-items: center; animation: ds-down .22s; transition: opacity .22s, transform .22s; pointer-events: none; }
.toast .ico { width: 21u; height: 21u; }
.toast.go { opacity: 0; transform: translateY(-8u); }
.toast.bad { background: #f8d9c6; } .toast.good { background: #e2edca; }
.banner { order: 9; margin-top: 22u; text-align: center; animation: ds-pop .35s; transition: opacity .4s; filter: drop-shadow(0 0 3u var(--paper)) drop-shadow(0 1u 10u rgba(251,243,223,.95)); }
.banner.go { opacity: 0; }
.banner.night { color: #fff3d0; filter: drop-shadow(0 0 2u rgba(28,24,40,.9)) drop-shadow(0 1u 10u rgba(28,24,40,.8)); }
.banner h2 { font-size: 38t; font-weight: 800; letter-spacing: .14em; margin-right: -.14em; line-height: 1.2; }
.banner .brush { width: 170u; height: 10u; margin: 2u auto 5u; }
.banner p { font-size: 15t; font-weight: 700; }
.veil { position: absolute; inset: 0; z-index: 5; background: #211d1f; opacity: 0; }

/* ---------------------------------------------------------------- talking */
.talk { position: absolute; inset: 0; z-index: 7; display: flex; flex-direction: column; justify-content: flex-end; align-items: center; gap: 10u; padding: 0 calc(var(--sr) + 12u) calc(var(--sb) + 16u) calc(var(--sl) + 12u); }
.talk.on { pointer-events: auto; cursor: pointer; }
.say { position: relative; width: 100%; max-width: 700u; min-height: 116u; padding: 24u 22u 20u; font-size: 18t; line-height: 1.62; animation: ds-up .18s; transition: opacity .12s; pointer-events: none; }
.say.go { opacity: 0; }
.say .who { position: absolute; left: 18u; top: -15u; padding: 2u 15u 3u; font-size: 16t; font-weight: 800; background: var(--pine); color: #fff8e6; border-radius: 11u 8u 12u 7u; transform: rotate(-1.2deg); }
.say.right .who { left: auto; right: 18u; transform: rotate(1.2deg); background: var(--fire); color: var(--ink); }
.say.note { text-align: center; }
.say .rest { opacity: 0; }
.say .more { position: absolute; right: 13u; bottom: 7u; color: var(--rust); opacity: 0; }
.say.full .more { opacity: 1; animation: ds-nudge .9s infinite; }
.say .more .ico { width: 24u; height: 24u; stroke-width: 3.400; stroke: var(--rust); }
.say.call { background: #24564f; color: #fff8e6; box-shadow: 0 2u 0 #10302d, 0 6u 22u rgba(20,40,40,.35); padding: 16u 20u 22u 84u; min-height: 124u; }
.say.call .who { position: static; display: inline-block; transform: none; background: none; padding: 0; color: #ffcf9f; } .say.call .who small { font-size: 13t; font-weight: 600; color: #cfe3dc; margin-left: 8u; }
.say.call .disc { position: absolute; left: 18u; top: 20u; width: 50u; height: 50u; border-radius: 50%; background: var(--fire); display: grid; place-items: center; animation: ds-ring 1.600s 2; }
.say.call .disc .ico { width: 30u; height: 30u; } .say.call .more .ico { stroke: #ffcf9f; }
.opts { width: 100%; max-width: 700u; display: flex; flex-direction: column; gap: 9u; align-items: flex-end; }
.opts .b { width: min(100%, 420u); min-height: 52u; font-size: 17t; justify-content: flex-start; text-align: left; line-height: 1.3; animation: ds-up .18s backwards; }
.talk.ask { gap: 24u; }
.opts .b small { display: block; font-size: 13t; font-weight: 500; color: var(--soft); }
.opts .b.main small { color: #55290c; }
.sms { width: min(400u, 100% - 20u); padding: 10u 16u 12u 12u; display: flex; gap: 10u; text-align: left; justify-content: flex-start; align-items: flex-start; font-weight: 500; font-size: 15t; line-height: 1.45; animation: ds-down .22s; transition: opacity .22s, transform .22s; }
.sms.go { opacity: 0; transform: translateY(-12u); } .sms b { display: block; font-size: 14t; color: var(--rust); } .sms .ico { width: 28u; height: 28u; margin-top: 4u; }

/* ---------------------------------------------------------------- title, loading, trouble */
/* the loading picture: road.js */
.title { position: absolute; inset: 0; z-index: 9; pointer-events: auto; display: flex; flex-direction: column; align-items: center; justify-content: space-between; padding: calc(var(--st) + 5vh) calc(var(--sr) + 16u) calc(var(--sb) + 14u) calc(var(--sl) + 16u); background: linear-gradient(rgba(251,243,223,.5), rgba(251,243,223,0) 34%); animation: ds-in .4s; transition: opacity .35s; }
.title.go { opacity: 0; pointer-events: none; }
.title .logo { width: min(560u, 88vw); animation: ds-down .5s; filter: drop-shadow(0 3u 5u rgba(42,37,35,.22)); }
.title > * { position: relative; }
.title .tall { display: none; } @media (orientation: portrait) and (max-width: 700px) { .title .tall { display: block; } .title .wide { display: none; } }
.hills { position: absolute !important; left: 0; right: 0; bottom: 0; height: calc(var(--sb) + 330u); overflow: hidden; pointer-events: none; animation: ds-hills .7s cubic-bezier(.2,.8,.3,1); transition: height .35s; }
.hills > svg { position: absolute; left: 0; top: 0; width: 100%; height: calc(var(--sb) + 420u); } .title.choosing .hills { height: calc(var(--sb) + 560u); background: linear-gradient(transparent 300u, var(--pine) 300u); }
.hills .duet { width: 50u; height: 79u; margin: 0; left: calc(50% + 28u); top: 77u; transition: opacity .2s; } .title.choosing .duet { opacity: 0; }
.title.known .hills { height: calc(var(--sb) + 398u); }
@keyframes ds-hills { from { transform: translateY(60%); } }
.title .foot { display: flex; flex-direction: column; align-items: center; gap: 12u; width: 100%; color: #fff8e6; }
.title .go1 { width: min(300u, 84vw); min-height: 60u; font-size: 22t; letter-spacing: .1em; }
.title .go2 { min-height: 48u; width: min(300u, 84vw); font-size: 16t; } .title .duo2 { display: flex; gap: 10u; width: min(300u, 84vw); } .duo2 .b { flex: 1; min-width: 0; font-size: 15t; padding: 6u 8u; background: rgba(251,243,223,.14); color: #fff8e6; box-shadow: inset 0 0 0 2u rgba(251,243,223,.5); }
.title .kept { display: flex; align-items: center; gap: 10u; width: min(300u, 84vw); padding: 8u 14u 9u 10u; color: var(--ink); pointer-events: none; } .kept .faces { display: flex; } .kept .faces .face { width: 34u; height: 34u; margin-right: -7u; } .kept b { display: block; font-size: 15t; line-height: 1.35; } .kept small { display: block; font-size: 13t; font-weight: 600; color: var(--soft); }
.title .law { font-size: 12t; font-weight: 600; color: #cfe0d4; text-align: center; margin-top: 2u; }
.title h2 { font-size: 20t; font-weight: 800; } .title .paste { width: min(420u, 100%); padding: 14u; display: grid; gap: 10u; color: var(--ink); } .paste .row { margin: 0; }
.heroes { display: flex; gap: 14u; }
.heroes .b { position: relative; width: min(176u, 43vw); height: 226u; padding: 0 6u 10u; flex-direction: column; justify-content: flex-end; gap: 1u; overflow: hidden; font-size: 20t; }
.heroes .pic { position: absolute; left: 50%; bottom: 66u; width: 124u; height: 147u; margin-left: -62u; transition: transform .2s; }
.heroes .bust { width: 100%; height: 100%; } .heroes .nm, .heroes .b > small { position: relative; z-index: 1; width: 100%; background: inherit; }
.heroes .nm { box-shadow: 0 -2u 0 rgba(42,37,35,.12); padding-top: 4u; } .heroes .b > small { font-size: 12.500t; font-weight: 600; color: var(--soft); line-height: 1.35; min-height: 2.700em; white-space: pre-line; }
.heroes .b[aria-pressed="true"] { background: #ffe0b4; outline: 3.500u solid var(--fire); outline-offset: 0; }
.heroes .b[aria-pressed="true"] .pic { transform: scale(1.050); transform-origin: 50% 100%; }
.fatal { position: absolute; inset: 0; z-index: 30; display: grid; place-items: center; background: rgba(240,223,186,.96); pointer-events: auto; padding: 20u; }
.fatal .logo { width: 230u; } .fatal.nap { background: rgba(33,29,31,.45); } .nap .ico { width: 64u; height: 64u; color: var(--pine); } .fatal .card { max-width: 440u; padding: 26u; text-align: center; display: grid; gap: 14u; justify-items: center; }
.fatal h2 { font-size: 21t; font-weight: 800; } .fatal p { font-size: 15t; } .fatal small { font-size: 12t; color: var(--soft); overflow-wrap: anywhere; user-select: text; -webkit-user-select: text; }

/* ---------------------------------------------------------------- windows: menu, picker, result */
.shade { position: absolute; inset: 0; z-index: 8; background: rgba(33,29,31,.42); display: flex; align-items: center; justify-content: center; pointer-events: auto; animation: ds-in .16s; padding: calc(var(--st) + 10u) calc(var(--sr) + 10u) calc(var(--sb) + 10u) calc(var(--sl) + 10u); }
.shade.top { z-index: 11; }
.menu { width: min(960u, 100%); height: min(620u, 100%); display: flex; padding: 14u; gap: 14u; animation: ds-pop .2s; }
.tabs { display: flex; flex-direction: column; gap: 9u; width: 122u; flex: none; }
.tabs .b { box-shadow: none; background: transparent; justify-content: flex-start; padding: 6u 12u; font-size: 16t; }
.tabs .b.on { background: var(--fire); box-shadow: 0 3u 0 #b85518; }
.tabs .b:last-child { margin-top: auto; }
.view { flex: 1; min-width: 0; display: flex; gap: 14u; min-height: 0; }
.scroll { overflow-y: auto; overscroll-behavior: contain; touch-action: pan-y; -webkit-overflow-scrolling: touch; scrollbar-width: thin; scrollbar-color: var(--edge) transparent; padding: 4u; margin: -4u; }
.menu h3 { font-size: 18t; font-weight: 800; display: flex; align-items: center; gap: 8u; }
.list { width: 280u; flex: none; display: flex; flex-direction: column; gap: 9u; }
.mate { width: 100%; min-height: 62u; padding: 6u 12u 6u 8u; text-align: left; justify-content: flex-start; gap: 9u; background: #fffaec; }
.mate .face { width: 46u; height: 46u; } .mate .bar { margin-top: 4u; height: 8u; } .mate { position: relative; } .mate > .state { position: absolute; left: 3u; bottom: 2u; padding: 0 5u; font-size: 12t; color: #fff; } .mate .note { position: absolute; left: -4u; top: -8u; background: #ffd9a0; box-shadow: 0 1u 0 var(--edge); }
.mate .nm { display: flex; align-items: center; gap: 5u; font-size: 15.500t; line-height: 1.35; } .mate .nm .ico { width: 18u; height: 18u; } .mate small { font-size: 12.500t; font-weight: 600; color: var(--soft); white-space: nowrap; }
.mate.on { background: #ffe0b4; outline: 2.500u solid var(--fire); }
.mate.out .face { filter: grayscale(1); opacity: .6; }
.mate .no { width: 26u; height: 26u; flex: none; border-radius: 50%; background: var(--fire); font-weight: 800; font-size: 15u; line-height: 26u; text-align: center; }
.list > *, .pane > * { flex: none; }
.sub { font-size: 13t; font-weight: 700; color: var(--soft); margin-top: 4u; }
.info { flex: 1; min-width: 0; padding: 4u 16u 12u; margin: 0; background: #fffaec; border-radius: 16u 13u 18u 12u; }
.info .head { display: flex; gap: 14u; align-items: center; padding: 8u 0; } .info .head .face { width: 92u; height: 92u; } .info .head h3 { font-size: 21t; }
.info .stats { display: grid; grid-template-columns: repeat(3, 1fr); gap: 8u; margin: 4u 0 10u; } .info .stats div { background: var(--deep); border-radius: 10u 8u 11u 7u; padding: 4u 10u 5u; font-size: 13t; font-weight: 600; } .info .stats b { font-size: 17t; float: right; line-height: 1.15; }
.skill { display: flex; gap: 10u; padding: 8u 0; border-top: 1.500u dashed var(--edge); align-items: flex-start; } .skill > .ico { width: 30u; height: 30u; margin-top: 2u; } .skill b { font-weight: 800; } .skill p { font-size: 13.500t; line-height: 1.45; color: var(--soft); } .skill .top { display: flex; gap: 8u; align-items: center; flex-wrap: wrap; }
.row { display: flex; gap: 9u; flex-wrap: wrap; margin-top: 10u; } .row .b { flex: 1 1 auto; font-size: 15t; padding: 6u 12u; }
.tiles { display: grid; grid-template-columns: repeat(3, 1fr); gap: 9u; align-content: start; }
.tile { position: relative; flex-direction: column; gap: 0; padding: 6u 2u 5u; font-size: 13t; background: #fffaec; } .tile .face { width: 52u; height: 52u; } .tile .ico { position: absolute; right: 4u; top: 4u; width: 18u; height: 18u; }
.tile.on { background: #ffe0b4; outline: 2.500u solid var(--fire); }
.shadow .face, .face.shadow { filter: brightness(0); opacity: .2; }
.quote { margin: 10u 0 0; padding: 9u 12u; background: var(--deep); border-radius: 10u 8u 11u 7u; font-size: 13.500t; line-height: 1.65; }
.knack { font-size: 14t; line-height: 1.5; margin: 0 0 9u; padding: 5u 10u; border-radius: 9u 7u 10u 6u; background: #ffe9c6; color: #55290c; } .knack b { margin-right: 7u; }
.three { display: grid; gap: 7u; margin: 8u 0; font-size: 16t; line-height: 1.55; } .three li { margin-left: 18u; } ul.three { padding: 0; }
.talis .slip { width: 44u; height: 61u; } .talis { min-height: 82u; width: 100%; text-align: left; justify-content: flex-start; gap: 13u; background: #fffaec; font-weight: 500; } .talis b { font-size: 17t; } .talis p { font-size: 14t; line-height: 1.45; color: var(--soft); } .talis.on { background: #ffe0b4; outline: 2.500u solid var(--fire); } .talis .tick { width: 30u; height: 30u; border-radius: 50%; border: 2u solid var(--edge); display: grid; place-items: center; flex: none; } .talis.on .tick { background: var(--fire); border-color: var(--fire); }
.pane { flex: 1; min-width: 0; display: flex; flex-direction: column; gap: 11u; }
.set { display: flex; align-items: center; gap: 12u; min-height: 48u; } .set > span { width: 92u; flex: none; font-weight: 700; font-size: 15.500t; } .set small { display: block; font-size: 12.500t; font-weight: 500; color: var(--soft); }
.set.sw { justify-content: space-between; width: 100%; background: transparent; box-shadow: none; padding: 0; text-align: left; } .set.sw > span:first-child { width: auto; flex: 1; }
.set.sw:active, .set.sw:hover { box-shadow: none !important; transform: none !important; }
.set.sw .sw1 { width: 54u; height: 30u; flex: none; border-radius: 15u; background: #cbb88f; position: relative; transition: background-color .15s; } .set .sw1::before { content: ""; position: absolute; left: 3u; top: 3u; width: 24u; height: 24u; border-radius: 50%; background: #fffdf4; transition: transform .15s; } .set[aria-checked="true"] .sw1 { background: #35804c; } .set[aria-checked="true"] .sw1::before { transform: translateX(24u); }
.seg { display: flex; flex: 1; gap: 4u; background: var(--deep); padding: 4u; border-radius: 15u; } .seg .b { flex: 1; min-height: 48u; padding: 2u 4u; font-size: 14t; background: transparent; box-shadow: none !important; white-space: nowrap; } .seg .b.on { background: var(--paper); box-shadow: 0 2u 0 var(--edge) !important; }
.dsu input[type="range"] { flex: 1; padding: 0; border-radius: 12u; box-shadow: none !important; transform: none !important; min-width: 0; height: 44u; margin: 0; appearance: none; -webkit-appearance: none; background: transparent; cursor: pointer; pointer-events: auto; touch-action: none; }
.dsu input[type="range"]::-webkit-slider-runnable-track { height: 10u; border-radius: 6u; background: linear-gradient(90deg, #35804c var(--v), #d9c7a0 var(--v)); } .dsu input[type="range"]::-moz-range-track { height: 10u; border-radius: 6u; background: linear-gradient(90deg, #35804c var(--v), #d9c7a0 var(--v)); }
.dsu input[type="range"]::-webkit-slider-thumb { -webkit-appearance: none; width: 28u; height: 28u; margin-top: -9u; border-radius: 50%; background: #fffdf4; border: 3u solid #35804c; } .dsu input[type="range"]::-moz-range-thumb { width: 23u; height: 23u; border-radius: 50%; background: #fffdf4; border: 3u solid #35804c; }
.dsu textarea { width: 100%; height: 92u; resize: none; padding: 10u; font: 500 13t/1.4 ui-monospace,Menlo,monospace; color: var(--ink); background: #fffdf4; border: 2u solid var(--edge); border-radius: 12u; user-select: text; -webkit-user-select: text; pointer-events: auto; touch-action: auto; word-break: break-all; }
.keys { display: grid; grid-template-columns: repeat(auto-fill, minmax(190u, 1fr)); gap: 4u 16u; font-size: 13.500t; color: var(--soft); } .keys .kbd { margin-right: 5u; }

.pick { width: min(620u, 100%); max-height: 100%; padding: 18u; display: flex; flex-direction: column; gap: 12u; animation: ds-pop .2s; } .pick h2 { font-size: 20t; font-weight: 800; } .pick .cols { padding-top: 9u; margin-top: -9u; display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 9u; grid-auto-rows: max-content; } @media (max-height: 460px) { .pick { padding: 11u 14u; gap: 8u; } }
.vs { display: flex; gap: 8u; align-items: center; flex-wrap: wrap; font-size: 14.500t; font-weight: 600; } .vs .ico { width: 24u; height: 24u; }

/* ---------------------------------------------------------------- battle */
.bt { position: absolute; inset: 0; z-index: 3; }
.plate { padding: 7u 13u 9u 8u; display: flex; gap: 8u; align-items: center; pointer-events: none; background: rgba(251,243,223,.96); animation: ds-pop .2s; }
.plate .face { width: 46u; height: 46u; } .plate .nm { display: flex; align-items: center; gap: 6u; font-size: 16.500t; font-weight: 800; line-height: 1.35; white-space: nowrap; } .plate .nm .ico { width: 20u; height: 20u; } .plate small { font-size: 13t; font-weight: 700; color: var(--soft); }
.plate .hp { display: flex; align-items: center; gap: 8u; margin-top: 3u; } .plate .hp .bar { flex: 1; } .plate .hp span { font-size: 13t; font-weight: 700; min-width: 48u; text-align: right; }
.plate .state { color: #fff; padding: 0 7u; }
.foeside { position: absolute; left: calc(var(--sl) + 10u); top: calc(var(--st) + 10u); width: 292u; display: flex; flex-direction: column; gap: 6u; align-items: flex-start; } .foeside .plate { width: 100%; }
.foeside .own { display: flex; gap: 5u; align-items: center; font-size: 13t; font-weight: 800; } .foeside .own i { width: 11u; height: 11u; border-radius: 50%; background: var(--fire); box-shadow: inset 0 0 0 1.500u rgba(42,37,35,.5); } .foeside .own i.gone { background: rgba(42,37,35,.25); }
.intent { background: #33292a; color: #fff3da; font-size: 14.500t; padding: 4u 12u 4u 6u; gap: 6u; animation: ds-pop .22s; } .intent .ico { width: 24u; height: 24u; } .intent .slip { width: 16u; height: 22u; } .intent.heavy { background: #8f2618; }
.intent b { color: #ffcf9f; } .intent em { font-style: normal; font-weight: 800; color: #ffd98a; margin-left: 2u; }
.habit { font-size: 13t; font-weight: 600; line-height: 1.4; padding: 2u 10u 3u; border-radius: 9u 7u 10u 6u; background: rgba(251,243,223,.88); color: var(--soft); pointer-events: none; } .habit b { font-weight: 800; color: var(--ink); margin-right: 6u; } .habit.on { background: #ffe0b4; color: #55290c; }
.fighting .banner { display: none; } .fighting .toasts { top: calc(var(--st) + 20u); } .hintline { font-weight: 700; color: var(--rust); }
.bt .foeside, .bt .mine, .bt .fast { transition: opacity .2s; } .bt.done .foeside, .bt.done .mine, .bt.done .fast, .bt.done .cap { opacity: 0; }
.shade.after { background: linear-gradient(90deg, rgba(33,29,31,0) 40%, rgba(33,29,31,.3)); justify-content: flex-end; padding-right: calc(var(--sr) + 6vw); }
.fast { position: absolute; right: calc(var(--sr) + 10u); top: calc(var(--st) + 10u); min-width: 58u; padding: 0 10u; gap: 3u; font-size: 16t; } .fast .ico { width: 20u; height: 20u; } .fast.on { background: #ffd9a0; }
.base { position: absolute; left: calc(var(--sl) + 12u); right: calc(var(--sr) + 12u); bottom: calc(var(--sb) + 12u); display: grid; grid-template-columns: 300u minmax(0, 560u); justify-content: space-between; align-items: end; gap: 8u 16u; }
.mine { display: flex; flex-direction: column; gap: 8u; } .mine .plate { width: 100%; }
.qi b { display: flex; align-items: center; } .qi { display: flex; align-items: center; gap: 4u; padding: 4u 11u 4u 9u; font-size: 14t; font-weight: 800; width: max-content; pointer-events: none; background: rgba(251,243,223,.96); } .qi i { width: 14u; height: 14u; border-radius: 50%; background: rgba(42,37,35,.13); box-shadow: inset 0 0 0 1.500u rgba(42,37,35,.4); transition: background-color .2s, transform .2s; } .qi i.on { background: #2f9c8e; box-shadow: inset 0 0 0 1.500u #14564e, inset 2u 2u 0 rgba(255,255,255,.35); } .qi i.use { background: #ffb765; transform: scale(.82); } .qi .ico { width: 21u; height: 21u; margin-left: 3u; }
.cmd { display: contents; } .base.idle .cmd > * { visibility: hidden; opacity: 0; transform: translateY(14u); pointer-events: none; }
.slips { display: grid; grid-template-columns: repeat(3, 1fr); gap: 8u; grid-column: 1; transition: opacity .15s, transform .15s; } .slips .b { min-height: 48u; padding: 2u 7u; gap: 6u; font-size: 14.500t; flex: 1; position: relative; } .slips .slip { width: 23u; height: 32u; } .slips .b[aria-pressed="true"] { background: #ffd9a0; outline: 3u solid var(--fire); transform: translateY(-3u) rotate(-1deg); } .slips .cost { display: block; font-size: 12.500t; color: #14655b; } .slips span { line-height: 1.2; white-space: nowrap; } .slips .kbd, .acts .kbd { position: absolute; right: -3u; top: -7u; background: var(--paper); }
.deck { grid-column: 2; grid-row: 1 / span 2; display: grid; grid-template-columns: 1fr 1fr 126u; grid-template-rows: 1fr 1fr 1fr; gap: 8u; transition: opacity .15s, transform .15s; position: relative; }
.moves { grid-column: 1 / span 2; grid-row: 1 / span 3; display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 9u 8u; } .moves .b { position: relative; min-height: 70u; padding: 7u 10u 8u 9u; justify-content: flex-start; text-align: left; gap: 9u; } .moves .b > .ico { width: 36u; height: 36u; }
.moves .nm { display: flex; align-items: center; justify-content: space-between; gap: 6u; font-size: 17t; font-weight: 800; line-height: 1.3; } .moves .cost { display: flex; gap: 2.500u; flex: none; } .moves .cost i { width: 9u; height: 9u; border-radius: 50%; background: #2f9c8e; box-shadow: inset 0 0 0 1.200u #14564e; } .moves .cost em { font: 700 12t/1 system-ui; color: var(--soft); }
.moves .dm { display: flex; align-items: center; gap: 6u; font-size: 14.500t; font-weight: 700; line-height: 1.4; white-space: nowrap; } .moves .up { color: #a32c12; } .moves .down { color: #4d5766; } .moves .fed { display: inline-flex; align-items: center; gap: 1u; color: #14655b; font-size: 13t; } .moves .fed .ico { width: 15u; height: 15u; stroke: #14655b; stroke-width: 3; } .moves .b.hot { background: linear-gradient(100deg, #ffe3bd, var(--paper) 75%); } .moves .kbd { position: absolute; left: -4u; top: -6u; background: var(--paper); }
.deck.two { grid-template-rows: 1fr 1fr; } .deck.two .moves { grid-row: 1 / span 2; } .deck.one { grid-template-rows: 1fr; } .deck.one .moves { grid-row: 1; }
.acts { display: contents; } .acts .b { grid-column: 3; padding: 4u 5u; gap: 5u; white-space: nowrap; font-size: 16t; position: relative; } .acts .b .ico { width: 22u; height: 22u; } .acts .pc { font-size: 17t; }
.b.sure { background: #ffd9a0; } .b.tip { animation: ds-pulse 1.100s infinite; }
.coach { position: absolute; right: 0; bottom: calc(100% + 12u); left: auto; width: max-content; max-width: min(350u, 100%); padding: 9u 15u 10u; font-size: 15t; font-weight: 600; background: var(--pine); color: #fff8e6; box-shadow: 0 3u 0 #10302d; animation: ds-pop .2s; pointer-events: none; z-index: 1; }
.cap { position: absolute; left: 0; right: 0; margin: 0 auto; bottom: calc(var(--sb) + 34u); width: max-content; max-width: calc(100% - 24u); padding: 9u 22u 10u; font-size: 18t; font-weight: 700; text-align: center; pointer-events: none; transition: opacity .15s; background: rgba(251,243,223,.96); } .cap.go { transition: none; } .cap, .toast span { text-wrap: balance; } .goal, .coach, .say, .opts .b { text-wrap: pretty; } .cap.go { opacity: 0; }
.sheet { position: absolute; z-index: 4; left: 50%; bottom: calc(var(--sb) + 12u); transform: translateX(-50%); width: min(560u, 100% - 20u); max-height: calc(100% - 24u); padding: 13u; display: flex; flex-direction: column; gap: 10u; } .sheet .cols { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 9u; } .sheet h3 { font-size: 17t; font-weight: 800; display: flex; align-items: center; justify-content: space-between; min-height: 44u; }
.nums { position: absolute; inset: 0; z-index: 5; } .num { position: absolute; left: 0; top: 0; font: 900 44t/1 system-ui,"PingFang SC",sans-serif; color: #fff; -webkit-text-stroke: 7u var(--ink); paint-order: stroke fill; opacity: 0; text-align: center; white-space: nowrap; } .num small { display: block; font-size: .45em; -webkit-text-stroke-width: 5u; margin-top: 3u; } .num.hard { color: #ffc14a; font-size: 56t; } .num.weak { font-size: 34t; color: #d9dfe6; } .num.heal { color: #a5ec8a; }

/* the stroke and the seal */
.trace { position: absolute; inset: 0; z-index: 10; pointer-events: auto; touch-action: none; background: rgba(33,29,31,.34); animation: ds-in .16s; display: flex; flex-direction: column; align-items: center; justify-content: flex-end; gap: 12u; padding: 0 16u calc(var(--sb) + 4vh); cursor: crosshair; }
.trace .tip1 { padding: 7u 18u 8u; font-size: 17t; font-weight: 700; text-align: center; pointer-events: none; } .trace .tip1 b { color: var(--rust); font-size: 1.100em; }
.trace .paper { position: relative; width: 272u; height: 381u; pointer-events: none; animation: ds-up .22s; filter: drop-shadow(0 6u 12u rgba(42,37,35,.35)); } .trace canvas { width: 100%; height: 100%; display: block; }
@media (min-aspect-ratio: 1/1) { .trace { align-items: flex-end; padding-right: 15vw; } .trace .tip1 { width: 272u; box-sizing: border-box; } }
.trace.done .paper { transition: transform .15s; transform: scale(1.030) rotate(-1deg); }

.result { width: min(430u, 100%); max-height: 100%; padding: 20u 20u 18u; display: flex; flex-direction: column; gap: 11u; animation: ds-pop .24s; position: relative; } .result h2 { font-size: 25t; font-weight: 800; text-align: center; } .result .brush { width: 130u; height: 8u; margin: -6u auto 0; } .result > p { text-align: center; }
.gain { display: flex; gap: 10u; align-items: center; } .gain .face { width: 44u; height: 44u; } .gain .nm { display: flex; justify-content: space-between; align-items: center; font-size: 15t; font-weight: 700; } .gain .nm small { color: var(--soft); font-weight: 700; font-size: 13t; } .gain .nm { white-space: nowrap; } .gain .nm b { color: var(--rust); } .gain p { font-size: 13.500t; font-weight: 700; color: #14655b; }
.newpal { display: flex; gap: 14u; align-items: center; padding: 10u 14u; background: #fffaec; border-radius: 15u; } .newpal .face { width: 84u; height: 84u; }
.passport { width: min(350u, 100%); max-height: 100%; padding: 20u; background: var(--pine); color: #fff8e6; display: flex; flex-direction: column; align-items: center; gap: 13u; animation: ds-pop .24s; } .passport h2 { font-size: 21t; font-weight: 800; letter-spacing: .2em; margin-right: -.2em; } .passport .page { width: 100%; height: 236u; max-height: 48vh; background: var(--paper); border-radius: 12u; display: grid; place-items: center; position: relative; color: var(--ink); } .passport .page::before { content: ""; position: absolute; inset: 11u; border: 2u dashed var(--edge); border-radius: 9u; } .passport .seal { width: 150u; height: 150u; max-height: 38vh; animation: ds-stamp .5s .45s backwards; transform: rotate(-6deg); } .passport .b { width: 100%; }
@keyframes ds-stamp { 0% { opacity: 0; transform: scale(2.400) rotate(8deg); } 55% { opacity: 1; transform: scale(.940) rotate(-6deg); } 75% { transform: scale(1.030) rotate(-6deg); } }

/* ---------------------------------------------------------------- shapes of the screen */
@media (orientation: portrait) {
  .shade.foot { align-items: flex-end; } .shade.after { align-items: flex-end; justify-content: center; padding-right: calc(var(--sr) + 10u); background: linear-gradient(rgba(33,29,31,0) 45%, rgba(33,29,31,.35)); }
  .fighting .toasts { top: calc(var(--st) + 168u); }
  .menu { height: 100%; max-height: 860u; flex-direction: column-reverse; padding: 12u; gap: 10u; } .shade.m { align-items: flex-end; }
  .tabs { flex-direction: row; width: 100%; gap: 5u; } .tabs .b { flex: 1; flex-direction: column; justify-content: center; gap: 0; padding: 4u 2u; font-size: 12.500t; min-height: 56u; line-height: 1.3; } .tabs .b:last-child { margin: 0; flex: .7; } .tabs .kbd { display: none !important; }
  .view { flex-direction: column; } .list { width: 100%; display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 9u; } .list .sub { grid-column: 1 / -1; } .list.scroll { max-height: 46%; }
  .mate { padding: 6u 8u 6u 6u; gap: 7u; } .mate .face { width: 40u; height: 40u; }
  .tiles { grid-template-columns: repeat(4, 1fr); } .info { min-height: 0; padding: 4u 14u 12u; }
  .base { grid-template-columns: minmax(0, 1fr); gap: 9u; } .mine { flex-direction: row; align-items: flex-end; } .mine .plate { flex: 1; min-width: 0; } .mine .qi { flex-direction: row; flex-wrap: wrap; width: 82u; justify-content: center; gap: 5u; padding: 5u 6u 6u; } .mine .qi b { width: 100%; text-align: center; display: flex; justify-content: center; align-items: center; line-height: 1.2; height: 21u; }
  .slips .cost { display: inline; } .slips, .deck { grid-column: 1; grid-row: auto; } .deck { grid-template-columns: 1fr 1.300fr 1fr; grid-template-rows: auto auto; gap: 9u; } .deck .moves { grid-column: 1 / -1; grid-row: 1 !important; } .deck.two { grid-template-columns: 1fr 1fr; grid-template-rows: auto auto; } .deck.one { grid-template-columns: 1fr; grid-template-rows: auto auto; } .acts .b { grid-column: auto; min-height: 50u; }
  .coach { left: 0; right: auto; }
  .cap { bottom: calc(var(--sb) + 116u); }
}
@media (orientation: portrait) and (max-height: 700px) {
  .moves .b { min-height: 58u; padding: 4u 9u 5u 8u; } .base { gap: 7u; bottom: calc(var(--sb) + 8u); } .deck { gap: 7u; } .moves { gap: 7u; } .plate .face { width: 40u; height: 40u; } .title.choosing .logo { width: 62vw; } .heroes .b { height: 206u; } .heroes .pic { width: 108u; height: 128u; margin-left: -54u; }
  .trace .paper { width: 246u; height: 344u; }
}
@media (orientation: landscape) and (max-height: 480px) {
  .title { padding-top: calc(var(--st) + 10u); } .title .logo { width: 330u; } .title .foot { gap: 7u; } .hills { height: calc(var(--sb) + 188u); } .title.known .hills { height: calc(var(--sb) + 210u); } .title.choosing .hills { height: calc(var(--sb) + 385u); } .hills .trail { display: none; } .title .law { color: #fff8e6; text-shadow: 0 0 4u var(--pine), 0 0 4u var(--pine), 0 0 6u var(--pine), 0 0 8u var(--pine); } .hills .duet { left: 56u; top: 62u; } .title .kept { width: 270u; } .title .duo2 { width: 300u; } .heroes .b { height: 158u; width: 220u; flex-direction: column; padding: 0 8u 8u 98u; text-align: left; align-items: flex-start; justify-content: center; } .heroes .pic { left: 6u; margin: 0; bottom: 0; width: 98u; height: 130u; } .heroes .nm { box-shadow: none; } .title.choosing .logo { display: none; } .title .duo { flex-direction: row !important; }
  .title .duo { gap: 12u; justify-content: center; }
  .coach { position: fixed; bottom: auto; top: calc(var(--st) + 12u); right: calc(var(--sr) + 96u); } .base { grid-template-columns: 276u minmax(0, 520u); } .acts .b { font-size: 16u; } .acts .pc { font-size: 16u; } .moves .b { min-height: 62u; padding: 4u 9u 6u; } .deck { grid-template-columns: 1fr 1fr 116u; }
  .menu { padding: 10u; } .tabs { width: 112u; gap: 4u; } .tabs .b { padding: 4u 10u; font-size: 15t; } .list { width: 250u; } .tiles { grid-template-columns: repeat(3, 1fr); }
  .info .head .face { width: 66u; height: 66u; } .toasts { top: calc(var(--st) + 12u); left: calc(var(--sl) + 292u); right: calc(var(--sr) + 130u); } .toasts .sms { width: 100%; } .in-menu .toasts { top: auto; bottom: calc(var(--sb) + 22u); left: calc(var(--sl) + 130u); right: calc(var(--sr) + 10u); }
  .say { min-height: 96u; padding: 20u 20u 16u; } .talk { padding-bottom: calc(var(--sb) + 10u); } .talk.ask { flex-direction: row; align-items: flex-end; justify-content: center; } .talk.ask .say { flex: 1; } .talk.ask .opts { flex: 1; order: 2; max-width: 380u; }
  .trace { flex-direction: row; justify-content: flex-end; align-items: center; padding: 8u calc(var(--sr) + 9vw) 8u 8u; } .trace .paper { width: 262u; height: 367u; max-height: 100%; } .trace .tip1 { width: 180u; }
  .shade.after .result { width: min(620u, 50vw); }
  .cap { left: 300u; bottom: calc(var(--sb) + 20u); max-width: calc(100% - 320u); } .result .gains { gap: 6u 16u; } .newpal { padding: 4u 12u; } .newpal .face { width: 56u; height: 56u; } .gain .face { width: 38u; height: 38u; } .result { gap: 7u; padding: 10u 18u 12u; width: min(620u, 100%); } .result .gains { grid-template-columns: 1fr 1fr; } .passport { flex-direction: row; flex-wrap: wrap; justify-content: center; width: min(520u, 100%); padding: 14u; gap: 10u; } .passport .page { height: 190u; max-height: 56vh; }
}
.gains { display: grid; gap: 11u; flex-shrink: 1; min-height: 0; } .result > :not(.gains) { flex-shrink: 0; }
@media (min-width: 1000px) and (min-height: 600px) { .base { left: 24u; right: 24u; bottom: 22u; } .foeside { left: 24u; top: 22u; width: 320u; } .fast { right: 24u; top: 22u; } .hud { inset: 18u 20u auto 20u; } .goal { max-width: 340u; font-size: 15.500t; } .talk { padding-bottom: 34u; } }
@media (prefers-reduced-motion: reduce) { .dsu *, .dsu *::before { animation-duration: .01s !important; animation-iteration-count: 1 !important; } }
`;

/** `12u` -> calc(var(--u) * 12), `15t` -> calc(var(--t) * 15). */
export const compile = (text) => text.replace(/(-?\d*\.?\d+)([ut])\b/g, (m, n, k) => `calc(var(--${k}) * ${n})`);

export function installStyle() {
  if (document.getElementById('dsu-style')) return;
  const e = document.createElement('style');
  e.id = 'dsu-style';
  e.textContent = compile(css + ROAD_CSS);
  document.head.append(e);
}

/** Size of one `u` in pixels for a screen: phones about 1, large monitors up to 1.7. */
export function unit(w, h) {
  if (w < h && w < 600) return Math.min(1.12, Math.max(0.8, w / 390));
  if (h < 480) return Math.min(1.1, Math.max(0.82, Math.min(h / 390, w / 780)));
  return Math.min(1.7, Math.max(1, Math.min(w / 1180, h / 690)));
}
