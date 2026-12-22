// The battle screen: two plates, what the other one is up to, 炁, talismans, the moves at the thumb, the letters of a hit,
// and the band across the picture at the end. While blows are dealt everything but the plates folds away.
// It keeps its own copy of what is on show: the rules have already played the whole round when the first blow lands.
import { effect, feederOf } from '../data/elements.js';
import { PAPER } from '../data/talismans.js';
import { habit, legal, threat } from '../battle/rules.js';
import { need } from '../team.js';
import { element, move, percent, range, reason, species, status, talisman, xpSteps, yaoName } from './data.js';
import { clamp, h } from './dom.js';
import { P, project } from './hud.js';
import { glyph } from './icons.js';
import { beads, disc, health, ico, key, pic, round, rule, seal, slip } from './kit.js';
import { Trace } from './trace.js';

export const BATTLE_CSS = `
.b-root { position: absolute; inset: 0; z-index: 3; --low: max(14u, var(--sb)); }
.b-root > * { transition: opacity .18s, transform .2s var(--out); }

/* ---------------------------------------------------------------- the two plates, grown out of the left edge */
.b-foes { position: absolute; left: 0; top: calc(var(--st) + 10u); display: flex; flex-direction: column; align-items: flex-start; gap: 4u; animation: k-left .2s var(--out); }
.b-plate .b-row { display: flex; align-items: center; gap: 7u; } .b-plate .k-name { font-size: 19t; line-height: 1.3; min-width: 0; } .b-plate .k-hp { margin-top: 5u; } .b-plate.k-plate { transition: opacity .2s; } .b-plate.out .b-row, .b-plate.out .pt { opacity: .55; }
.b-lv { font: 700 14t/1.3 var(--ui-title); color: var(--mist); white-space: nowrap; } .b-lv b { font-size: 1.3em; color: var(--ivory); }
.b-foes .b-plate { width: 250u; padding-left: calc(var(--sl) + 14u); }
.b-own { display: flex; align-items: center; gap: 4u; margin-bottom: 2u; font: 700 14t/1.4 var(--ui-title); color: var(--gold); } .b-own span { margin-right: 4u; } .b-own i { width: 8u; height: 12u; background: #f3cf6f; clip-path: polygon(0 0, 100% 0, 100% 86%, 72% 100%, 50% 84%, 26% 100%, 0 88%); } .b-own i.gone { opacity: .32; }
.b-st { display: inline-grid; place-items: center; flex: none; min-width: 22u; height: 22u; padding: 0 5u 1u; border-radius: 3u; font: 700 14t/1 var(--ui-title); color: var(--ivory); background: var(--el); box-shadow: inset 0 0 0 1px rgba(251,244,226,.45); animation: k-pop .22s; } .b-st.good { box-shadow: inset 0 0 0 1.5px var(--gold); }
/* what it is up to, what is special about it, and a word to the player */
.b-line { display: flex; align-items: center; gap: 7u; max-width: min(94vw, 420u); padding: 4u 46u 5u calc(var(--sl) + 14u); font-size: 15t; line-height: 1.4; } .b-line.k-smear { animation: k-left .18s var(--out); }
.b-line .ico { width: 22u; height: 22u; } .b-wish b { font: 700 16t/1.3 var(--ui-title); color: var(--ember); white-space: nowrap; } .b-wish .b-big { color: var(--gold); } .b-wish .k-slip { margin: -3u 0; } .b-wish.heavy .b-eye { color: var(--gold); }
.b-habit { font-size: 14t; padding-block: 2u 3u; color: #e4dcc8; } .b-habit b { font: 700 14t/1.4 var(--ui-title); color: var(--ivory); white-space: nowrap; } .b-habit.on b { color: var(--gold); }
.b-tell { font-size: 15t; line-height: 1.45; text-wrap: pretty; } .b-tell.bad { color: var(--ember); }
.b-fast.k-round { position: absolute; right: calc(var(--sr) + 12u); top: calc(var(--st) + 10u); } .b-fast .ico { width: 25u; height: 25u; } .b-fast b { position: absolute; right: -4u; bottom: -4u; padding: 1u 6u 2u; border-radius: 9u; font: 700 13t/1.25 var(--ui-title); color: var(--coal); background: var(--gold); } .b-fast .k-key { position: absolute; left: -14u; top: -6u; }

.b-me { position: absolute; left: 0; bottom: calc(var(--low) + 242u); animation: k-left .2s var(--out); } .b-me .b-plate { display: flex; align-items: center; gap: 9u; width: 258u; padding: 5u 22u 6u calc(var(--sl) + 10u); } .b-me .b-plate .k-name { font-size: min(18t, 20u); } .b-pic { position: relative; flex: none; line-height: 0; } .b-pic .b-tag { position: absolute; right: -5u; bottom: -3u; } .b-pic .b-st { box-shadow: 0 0 0 2u var(--coal); } .b-pic .b-st.good { box-shadow: 0 0 0 1.5px var(--gold), 0 0 0 3u var(--coal); } .b-me .b-lv { font-size: min(14t, 16u); } .b-me .b-plate .k-hp { margin-top: 3u; } .b-n { margin-left: auto; font: 700 min(15t, 17u)/1.3 var(--ui-title); white-space: nowrap; }
.b-have { position: absolute; right: calc(var(--sr) + 12u); bottom: calc(var(--low) + 253u); display: flex; align-items: center; gap: 6u; padding: 7u 11u; border-radius: 16u; background: var(--pane); } .b-have .k-el { position: absolute; right: -5u; top: -13u; } .b-have .k-el::before { content: ''; position: absolute; inset: -2.5u; border-radius: 50%; background: var(--coal); } .b-have .k-el .ico { position: relative; }

/* ---------------------------------------------------------------- the moves: bars in the colour of their element, out of the right edge */
.b-bars { position: absolute; right: 0; bottom: var(--low); width: 246u; display: grid; gap: 7u; pointer-events: auto; }
.b-mv { --cut: 18u; position: relative; display: flex; align-items: center; gap: 9u; height: var(--hi, 53u); padding: 0 calc(var(--sr) + 13u) 1u calc(var(--cut) + 6u); color: var(--ivory); background: linear-gradient(100deg, rgba(20,21,26,.3), transparent 42%), var(--el); clip-path: polygon(var(--cut) 0, 100% 0, 100% 100%, 0 100%); transition: transform .14s var(--pop), opacity .18s; animation: k-right .18s var(--out) backwards; }
.b-mv::after { content: ''; position: absolute; inset: 0; background: linear-gradient(to bottom right, transparent calc(50% - 1px), rgba(251,244,226,.6) 50%, transparent calc(50% + 1px)) left / var(--cut) 100% no-repeat, linear-gradient(rgba(251,244,226,.4), rgba(251,244,226,.4)) top / 100% 1px no-repeat; }
.b-mv.here { transform: translateX(-7u); } .b-mv:active { transform: translateX(-7u) scale(.98); } .b-mv .glyph { width: 27u; height: 27u; }
.b-mv .nm { display: block; font: 700 min(20t, 23u)/1.2 var(--ui-title); white-space: nowrap; } .b-mv .nm.long { font-size: min(18t, 19u); letter-spacing: -.02em; }
.b-mv .cost { display: flex; gap: 3u; margin-top: 3u; } .b-mv .cost i { width: 8u; height: 8u; border-radius: 50%; background: #9ff0d8; box-shadow: 0 0 0 1px rgba(18,60,52,.9); }
.b-mv .dm { margin-left: auto; text-align: right; font: 700 min(17t, 19u)/1.15 var(--ui-title); white-space: nowrap; } .b-mv .dm small { display: block; margin-top: 1u; font-size: min(13t, 15u); }
.b-up::after, .b-dn::after { content: ''; display: inline-block; width: 9u; height: 8u; margin-left: 3u; background: var(--gold); clip-path: polygon(50% 0, 100% 100%, 0 100%); } .b-dn::after { background: currentColor; clip-path: polygon(0 0, 100% 0, 50% 100%); }
.b-mv[aria-disabled="true"] { background: rgba(27,28,32,.88); color: var(--mist); } .b-mv[aria-disabled="true"] .glyph { color: var(--el); filter: brightness(1.7); } .b-mv[aria-disabled="true"] small { color: var(--ember); } .b-mv[aria-disabled="true"] .cost i { background: transparent; box-shadow: 0 0 0 1.5px var(--ember); }
.b-bars .b-tell { max-width: none; justify-content: flex-end; min-height: 34u; padding: 5u calc(var(--sr) + 13u) 6u 30u; background: linear-gradient(270deg, rgba(27,28,32,.84), rgba(27,28,32,.76) 70%, rgba(27,28,32,0)); animation-name: k-right; }

/* ---------------------------------------------------------------- talismans, the pact, to change, to leave */
.b-left { position: absolute; left: calc(var(--sl) + 11u); bottom: var(--low); width: 112u; height: 233u; display: flex; flex-direction: column; align-items: center; justify-content: space-between; pointer-events: auto; animation: k-rise .18s var(--out); } .b-left.few { justify-content: flex-end; gap: 16u; }
.b-paper { display: flex; justify-content: space-around; width: 100%; } .b-paper .b { position: relative; display: grid; justify-items: center; width: 36u; } .b-paper .b::before { content: ''; position: absolute; inset: -5u -1u -4u; } .b-paper .k-slip { transition: transform .16s var(--pop); } .b-paper small, .b-two small { font: 700 min(13t, 16u)/1.5 var(--ui-title); white-space: nowrap; }
.b-paper [aria-pressed="true"] .k-slip { transform: translateY(-7u) rotate(-4deg) scale(1.12); } .b-paper [aria-pressed="true"] .slip { filter: drop-shadow(0 0 1px #fff) drop-shadow(0 0 7u rgba(255,211,107,.95)); } .b-paper [aria-pressed="true"] small { color: var(--gold); } .b-paper [aria-disabled="true"] .k-slip { opacity: .5; filter: grayscale(.8); } .b-paper [aria-disabled="true"] small { color: #d9d1bd; }
.b-pact { position: relative; width: 106u; height: 92u; display: grid; place-items: center; transition: transform .14s var(--pop); } .b-pact.here { transform: scale(1.04); } .b-pact .k-seal { position: absolute; left: 0; right: 0; top: 0; display: grid; place-items: center; } .b-pact .seal { filter: drop-shadow(0 1px 4u rgba(20,21,26,.5)); } .b-pact b { position: absolute; bottom: 0; padding: 1u 10u 2u; border-radius: 9u; font: 700 min(15t, 18u)/1.35 var(--ui-title); background: rgba(27,28,32,.92); box-shadow: inset 0 0 0 1px var(--line); white-space: nowrap; } .b-pact.sure b { color: var(--coal); background: var(--gold); }
.b-pact[aria-disabled="true"] .seal { filter: grayscale(1) brightness(.62); opacity: .75; } .b-pact[aria-disabled="true"] b { color: var(--mist); }
.b-two { display: flex; gap: 14u; } .b-two > span { position: relative; display: grid; justify-items: center; } .b-two small { position: relative; z-index: 1; margin-top: 1u; } .b-two .k-round { background: var(--pane); } .b-two .k-round .ico { width: 23u; height: 23u; } .b-two .k-round[aria-disabled="true"] { color: var(--faint); box-shadow: inset 0 0 0 1.5px var(--line); }
.b-two .n { position: absolute; right: -3u; top: -3u; min-width: 19u; height: 19u; padding: 0 5u; border-radius: 10u; font: 700 13t/18u var(--ui-title); text-align: center; color: var(--coal); background: var(--ivory); } .b-two .ask .k-round { color: var(--coal); background: var(--ivory); } .b-two .ask small { padding: 0 7u 1u; margin-inline: -20u; border-radius: 8u; background: rgba(27,28,32,.92); color: var(--gold); }
.b-left .k-key { position: absolute; left: -7u; top: -7u; z-index: 1; }

/* folded away: the plates stay */
.b-root.idle .b-bars { transform: translateX(108%); opacity: 0; pointer-events: none; } .b-root.idle .b-left { transform: translateY(30u); opacity: 0; pointer-events: none; } .b-root.idle .b-have { opacity: 0; } .b-root.idle .b-line { opacity: 0; animation: none; transition: opacity .12s; } .b-root.idle .b-me { transform: translateY(228u); } .b-root.idle .b-left .b, .b-root.idle .b-bars .b { pointer-events: none; }
.b-root.picking .b-bars, .b-root.picking .b-left, .b-root.picking .b-have, .b-root.picking .b-me { opacity: 0; } .b-root.done > * { opacity: 0 !important; } .b-root.tracing .b-me, .b-root.tracing .b-fast { opacity: 0; }

/* ---------------------------------------------------------------- who comes next */
.b-mates { position: absolute; left: 0; right: 0; bottom: 0; padding: 10u calc(var(--sr) + 12u) var(--low) calc(var(--sl) + 12u); pointer-events: auto; background: linear-gradient(transparent, rgba(20,21,26,.5) 24%, rgba(20,21,26,.62)); animation: k-fade .14s; }
.b-mates header { display: flex; align-items: center; justify-content: space-between; min-height: 46u; margin-bottom: 5u; } .b-mates h3 { font: 700 23t/1.3 var(--ui-title); } .b-mates .cells { display: grid; grid-template-columns: repeat(3, 1fr); gap: 9u; } .b-mates .pair { grid-template-columns: repeat(2, 1fr); }
.b-cell { position: relative; display: grid; justify-items: center; align-content: start; height: 122u; padding: 5u 9u 6u; background: var(--pane); border-radius: 4u; box-shadow: inset 0 0 0 1px var(--line); transition: transform .14s var(--pop); } .b-cell.here { background: rgba(58,54,46,.9); transform: scale(1.02); }
.b-cell .nm { font: 700 min(15t, 17u)/1.35 var(--ui-title); white-space: nowrap; } .b-cell .k-hp { width: 100%; height: 5u; margin: 2u 0 3u; } .b-cell .sub { font: 700 min(13t, 15u)/1.35 var(--ui-title); color: var(--mist); white-space: nowrap; } .b-cell .sub.k-ember { color: var(--ember); } .b-cell .k-el { position: absolute; left: 6u; top: 6u; } .b-cell .vs { position: absolute; right: 5u; top: 5u; padding: 0 6u 1u; border-radius: 9u; font: 700 min(14t, 15u)/1.4 var(--ui-title); background: rgba(27,28,32,.86); } .b-cell .vs.b-up { color: var(--gold); } .b-cell .vs.b-dn { color: var(--ember); } .b-cell .b-st { position: absolute; right: 7u; top: 30u; } .b-cell .k-key { position: absolute; left: -5u; top: -7u; }
.b-cell[aria-disabled="true"] { background: var(--pane-deep); } .b-cell[aria-disabled="true"] .pt, .b-cell[aria-disabled="true"] .k-hp { opacity: .55; } .b-cell[aria-disabled="true"] .nm { color: var(--mist); }

/* ---------------------------------------------------------------- a move is called out, a word about what happens */
.b-call { position: absolute; left: 0; right: 0; bottom: calc(var(--low) + 74u); display: flex; justify-content: center; pointer-events: none; }
.b-call > div { max-width: calc(100% - 20u); padding: 7u 44u 8u; font: 700 18t/1.45 var(--ui-title); text-align: center; text-wrap: balance; background: linear-gradient(90deg, transparent, rgba(27,28,32,.8) 16%, rgba(27,28,32,.8) 84%, transparent); animation: k-fade .14s; }
.b-call > .cast { --cut: 20u; position: relative; display: flex; align-items: center; gap: 11u; padding: 6u 40u 8u 34u; font-size: 27t; line-height: 1.3; background: linear-gradient(100deg, rgba(20,21,26,.34), transparent 46%), var(--el); clip-path: polygon(var(--cut) 0, 100% 0, calc(100% - var(--cut)) 100%, 0 100%); animation: b-cast .22s var(--pop); } .b-call > .cast.foe { animation-name: b-cast2; } .b-call .cast .glyph { width: 30u; height: 30u; } .b-call .cast small { font-size: 15t; color: #f3ead3; }
@keyframes b-cast { from { opacity: 0; transform: translateX(-46u); } } @keyframes b-cast2 { from { opacity: 0; transform: translateX(46u); } }

/* ---------------------------------------------------------------- the letters of a hit: large, tilted, a dark rim */
.b-nums { position: absolute; inset: 0; z-index: 5; }
.b-num { position: absolute; left: 0; top: 0; display: grid; justify-items: center; opacity: 0; will-change: transform; color: var(--ivory); font: 700 58u/1 var(--ui-title); white-space: nowrap; }
.b-num b, .b-num small, .b-num em { font-weight: 700; font-style: normal; -webkit-text-stroke: .15em var(--coal); paint-order: stroke fill; } .b-num b { display: inline-block; margin: 0 -.015em; animation: b-digit .24s var(--pop) backwards; }
.b-num small { font-size: 17t; margin-top: 3u; -webkit-text-stroke-width: 5u; } .b-num em { position: absolute; right: 88%; top: -.34em; font-size: 31u; color: var(--ivory); transform: rotate(-9deg); -webkit-text-stroke-width: 6.5u; }
.b-num.hard { font-size: 92u; color: #ffd86f; } .b-num.hard .b-row { filter: drop-shadow(0 4u 0 #a52a14); } .b-num.weak { font-size: 40u; color: #dcd6c8; } .b-num.heal { font-size: 44u; color: #a4f0c0; } .b-num.word { font-size: 38u; color: var(--in, var(--ivory)); }
@keyframes b-digit { from { opacity: 0; transform: translateY(.42em) scale(1.7); } }

/* ---------------------------------------------------------------- the end: a band across the living picture */
.b-end { position: absolute; inset: 0; z-index: 10; pointer-events: auto; cursor: pointer; animation: k-fade .16s; }
.b-end .k-band { top: 45%; height: calc(72u + 84t); } .b-end .txt { position: absolute; left: calc(var(--sl) + 26u); right: calc(var(--sr) + 16u); top: 0; bottom: 0; display: flex; flex-direction: column; justify-content: center; }
.b-end .txt > small { font: 700 17t/1.4 var(--ui-title); color: var(--gold); } .b-end h2 { font: 700 min(50t, 62u)/1.18 var(--ui-title); white-space: nowrap; } .b-end .k-rule { margin: 1u 0 6u -4u; } .b-end .txt p { display: flex; align-items: center; gap: 7u; font-size: 16t; line-height: 1.45; text-wrap: pretty; }
.b-end .stamp { position: absolute; right: calc(var(--sr) + 14u); top: -46u; } .b-end .who { position: absolute; left: calc(var(--sl) - 12u); bottom: 0; } .b-end .who .pt { filter: drop-shadow(0 0 1.5px #fbf4e2) drop-shadow(0 0 14u rgba(20,21,26,.7)); animation: k-left .24s .06s var(--out) backwards; } .b-end.caught .txt { left: calc(var(--sl) + 182u); right: 8u; } .b-end.caught h2 { font-size: min(44t, 50u); } .b-end.caught .txt > small { font-size: min(17t, 19u); } .b-end.caught .txt p { font-size: min(16t, 18u); }
/* with the living figure: the band leaves its place open, the dark begins beside it */
.b-end .k-band.live { background: linear-gradient(90deg, transparent 30%, var(--line-lit) 54%) top / 100% 1px no-repeat, linear-gradient(90deg, transparent 30%, var(--line-lit) 54%) bottom / 100% 1px no-repeat, linear-gradient(97deg, transparent 33%, rgba(27,28,32,.5) 43%, rgba(27,28,32,.9) 53%); }
.b-gains { position: absolute; left: 0; right: 0; top: calc(45% + 86u + 84t); display: grid; gap: 6u; justify-items: start; }
.b-gain { display: flex; align-items: center; gap: 12u; width: min(100%, 372u); min-height: 62u; padding: 5u 52u 6u calc(var(--sl) + 16u); font: 700 17t/1.3 var(--ui-title); } .b-gain .pt { margin-block: -4u; } .b-gain .b-row { display: flex; align-items: baseline; gap: 9u; } .b-gain .k-hp { margin-top: 5u; height: 6u; }
.b-gain .k-name { font-size: 18t; } .b-gain em { font-style: normal; font-size: 19t; color: var(--gold); margin-left: auto; } .b-gain .now { display: none; margin-left: auto; font-size: 19t; color: var(--gold); white-space: nowrap; } .b-gain.up .now { display: inline-block; animation: k-pop .28s; } .b-gain.up .b-lv b { color: var(--gold); display: inline-block; animation: k-pop .28s; } .b-gain.up em { display: none; }
.b-new { display: none; align-items: center; gap: 7u; margin: 5u 0 1u; font-size: 15t; } .b-gain.up .b-new, .b-gain.told .b-new { display: flex; animation: k-left .2s .12s var(--out) backwards; } .b-new > span:last-child { display: flex; align-items: center; gap: 5u; padding: 2u 12u 3u 8u; background: var(--el); } .b-new .glyph { width: 17u; height: 17u; }
.b-gains.many { gap: 3u; } .b-gains.many .b-gain { min-height: 46u; padding-block: 0 2u; font-size: min(15t, 17u); } .b-gains.many .pt { --pt: calc(var(--u) * 40) !important; } .b-gains.many .k-name, .b-gains.many em, .b-gains.many .now { font-size: min(16t, 18u); } .b-gains.many .k-hp { margin-top: 2u; height: 4u; } .b-gains.many .b-new { margin: 2u 0 0; font-size: min(14t, 16u); }
.b-go { position: absolute; right: calc(var(--sr) + 16u); bottom: 8u; display: flex; align-items: center; gap: 7u; color: var(--gold); animation: k-bob .9s ease-in-out infinite; } .b-go .ico { width: 26u; height: 24u; stroke-width: 2.400; }
.b-end.lost { background: linear-gradient(transparent 30%, rgba(20,21,26,.42)); } .b-end .b-tip { display: flex; align-items: center; gap: 9u; position: absolute; left: 0; top: calc(45% + 88u + 84t); max-width: 100%; padding: 8u 44u 9u calc(var(--sl) + 22u); font-size: 17t; line-height: 1.45; text-wrap: balance; } .b-tip .ico { color: var(--gold); }
/* the seal of a hall comes down on its empty square */
.b-end.pass { background: rgba(20,21,26,.3); } .b-end.pass .k-band { top: 38%; height: calc(110u + 90t); } .b-end.pass .txt { right: 150u; } .b-end.pass h2 { font-size: min(56t, 66u); } .b-spot { position: absolute; right: calc(var(--sr) + 20u); top: 50%; width: 132u; height: 132u; margin-top: -66u; } .b-spot::before { content: ''; position: absolute; inset: 7u; border: 1.5px dashed var(--line-lit); transform: rotate(-5deg); } .b-spot .k-seal { position: absolute; inset: 0; } .b-spot .seal { animation: b-press .34s .7s backwards; }
@keyframes b-press { from { opacity: 0; transform: rotate(9deg) scale(2.6); } 55% { opacity: 1; transform: rotate(-5deg) scale(.9); } } .b-end.pass .k-band.hit { animation: b-thud .26s; } @keyframes b-thud { 25% { transform: translateY(5u); } 60% { transform: translateY(-2u); } }

/* messages of the field stay clear of the plates and of both faces */
.fighting .toasts { top: auto; bottom: calc(max(14u, var(--sb)) + 302u); }

@media (orientation: landscape) and (max-height: 480px) {
  .fighting .toasts { top: calc(var(--st) + 10u); bottom: auto; left: calc(var(--sl) + 262u); right: 64u; }
  .b-root { --low: max(12u, var(--sb)); } .b-foes { top: calc(var(--st) + 8u); } .b-me { bottom: var(--low); } .b-me .b-plate { width: 242u; } .b-have { right: auto; left: calc(var(--sl) + 12u); bottom: calc(var(--low) + 62u); } .b-root.idle .b-me { transform: none; }
  .b-bars { width: 250u; gap: 6u; } .b-mv { --hi: 45u; } .b-mv .nm { font-size: 18t; } .b-mv .cost { margin-top: 1u; } .b-left, .b-left.few { left: calc(var(--sl) + 252u); width: auto; height: 98u; flex-direction: row; align-items: flex-end; justify-content: flex-start; gap: 11u; } .b-paper { width: auto; gap: 5u; } .b-two { flex-direction: column; gap: 6u; } .b-two > span { display: flex; align-items: center; gap: 6u; } .b-two .ask small { margin: 0; } .b-pact { flex: none; width: 88u; height: 92u; }
  .b-mates > div { width: max-content; max-width: 100%; margin-left: auto; } .b-mates .cells { display: flex; gap: 9u; } .b-cell { width: 122u; min-width: 0; flex: 0 1 auto; } .b-call { left: 254u; bottom: calc(var(--low) + 4u); } .b-num { font-size: 50u; } .b-num.hard { font-size: 76u; }
  .b-end .k-band, .b-end.pass .k-band { top: auto; bottom: 10u; height: calc(68u + 50t); } .b-end h2, .b-end.pass h2 { font-size: min(42t, 50u); } .b-end .k-rule { margin-bottom: 3u; } .b-end .stamp { right: auto; left: calc(50% + 180u); top: 12u; } .b-end .txt { left: calc(var(--sl) + 40u); } .b-end.caught .txt { left: 46%; } .b-gain { width: auto; min-height: 0; padding: 0; background: none; } .b-gain .pt { --pt: calc(var(--u) * 42) !important; } .b-gain, .b-gain .k-name { font-size: min(16t, 18u); } .b-gain em, .b-gain .now { font-size: min(17t, 19u); } .b-gain .k-hp { margin-top: 2u; height: 4u; } .b-new { margin: 2u 0 0; font-size: min(14t, 16u); }
  .b-gains, .b-gains.many { left: calc(var(--sl) + 246u); right: calc(var(--sr) + 58u); top: auto; bottom: 10u; height: calc(68u + 50t); grid-auto-flow: column; grid-template-rows: repeat(2, auto); grid-auto-columns: minmax(0, 1fr); align-content: center; justify-items: stretch; gap: 8u 26u; } .b-gains.few { grid-template-rows: auto; } .b-gains.few .b-gain { max-width: 260u; }
  .caught .b-gains { left: auto; right: 0; top: calc(var(--st) + 14u); bottom: auto; height: auto; grid-auto-flow: row; grid-template: none; gap: 5u; } .caught .b-gain { width: 270u; padding: 3u calc(var(--sr) + 16u) 4u 40u; background: linear-gradient(270deg, rgba(27,28,32,.8), rgba(27,28,32,.66) 60%, rgba(27,28,32,0)); } .b-end .b-tip { top: auto; bottom: 10u; left: 44%; height: calc(68u + 50t); max-width: 46%; padding: 0; } .b-end .b-tip.k-smear { background: none; } .b-spot { right: 90u; }
}
@media (min-width: 1000px) and (min-height: 600px) {
  .fighting .toasts { top: 22u; bottom: auto; left: 356u; }
  .b-root { --low: 26u; } .b-foes { top: 22u; } .b-foes .b-plate { width: 336u; padding: 9u 30u 11u 26u; --cut: 20u; } .b-foes .b-plate .k-name { font-size: 23t; } .b-foes .k-hp { height: 7u; } .b-line { padding-left: 26u; font-size: 16t; } .b-habit { font-size: 15t; } .b-fast.k-round { right: 22u; top: 22u; }
  .b-me { bottom: var(--low); } .b-me .b-plate { width: 336u; padding: 8u 32u 9u 20u; } .b-me .b-plate .k-name { font-size: 21t; } .b-n { font-size: 17t; } .b-have { right: auto; left: 22u; bottom: calc(var(--low) + 78u); } .b-root.idle .b-me { transform: none; }
  .b-bars { width: 348u; gap: 8u; } .b-mv { --hi: 58u; --cut: 20u; padding-right: 16u; gap: 12u; } .b-mv .nm { font-size: 23t; } .b-mv .nm.long { font-size: 21t; } .b-mv .dm { font-size: 19t; } .b-bars .b-tell { padding-right: 18u; font-size: 16t; min-height: 40u; }
  .b-left, .b-left.few { left: auto; right: 366u; width: 152u; height: 256u; } .b-paper .b { width: 44u; } .b-paper .k-slip { --s: calc(var(--u) * 36) !important; } .b-pact { height: 100u; } .b-two { gap: 26u; }
  .b-mates { padding: 46u 26u 26u; } .b-mates > div { width: max-content; min-width: 300u; margin-left: auto; } .b-mates .cells { display: flex; gap: 12u; justify-content: flex-end; } .b-cell { width: 132u; flex: 0 1 auto; height: 142u; padding-top: 10u; } .b-cell .nm { font-size: 17t; } .b-mates h3 { font-size: 26t; }
  .b-call { bottom: 40u; } .b-call > div { font-size: 21t; } .b-call > .cast { font-size: 34t; padding: 7u 50u 10u 42u; } .b-num { font-size: 70u; } .b-num.hard { font-size: 112u; } .b-num.weak { font-size: 48u; } .b-num.heal { font-size: 52u; }
  .b-end .k-band, .b-end.pass .k-band { top: auto; bottom: 30u; height: calc(94u + 90t); } .b-end h2, .b-end.pass h2, .b-end.caught h2 { font-size: 66t; } .b-end .txt { left: 90u; right: 60u; } .b-end .txt p { font-size: 18t; } .b-end.caught .txt { left: 44%; } .b-gain { width: auto; min-height: 0; padding: 0; gap: 15u; background: none; font-size: 18t; } .b-gain .pt { --pt: calc(var(--u) * 62) !important; } .b-gain .k-name { font-size: 21t; } .b-gain em, .b-gain .now { font-size: 23t; } .b-new { font-size: 17t; }
  .b-gains, .b-gains.many { left: 400u; right: 130u; top: auto; bottom: 30u; height: calc(94u + 90t); grid-auto-flow: column; grid-template-rows: repeat(2, auto); grid-auto-columns: minmax(0, 1fr); align-content: center; justify-items: stretch; gap: 16u 44u; } .b-gains.few { grid-template-rows: auto; } .b-gains.few .b-gain { max-width: 330u; }
  .caught .b-gains { left: auto; right: 0; top: 76u; bottom: auto; height: auto; grid-auto-flow: row; grid-template: none; gap: 7u; } .caught .b-gain { width: 380u; padding: 6u 28u 8u 60u; background: linear-gradient(270deg, rgba(27,28,32,.8), rgba(27,28,32,.66) 60%, rgba(27,28,32,0)); } .caught .b-gain .pt { --pt: calc(var(--u) * 50) !important; } .b-end .b-tip { top: auto; bottom: 30u; left: 46%; height: calc(94u + 90t); max-width: 42%; padding: 0; font-size: 20t; } .b-end .b-tip.k-smear { background: none; } .b-go { right: 34u; bottom: 14u; } .b-spot { right: 190u; transform: scale(1.35); } .b-end .stamp { right: 60u; }
}
`;

const QI = 6;
const WIDE = (ctx) => ctx.width >= 1000 && ctx.height >= 600;
const level = (n) => h('span.b-lv', {}, h('b', { text: n }), ' 级');
/** The sign of a state: its word on the colour of its element, with a rim of gold when it does one good. */
const sign = (s) => { const d = status(s.kind); return h(`span.b-st${d.good ? '.good' : ''}`, { text: d.name, title: d.text, style: `--el:${element(d.element).bg}` }); };

/** Name, element, level, health and state of whoever stands in front. */
class Plate {
  constructor(foe) {
    this.foe = foe;
    this.disc = h('span'); this.name = h('span.k-name.cut'); this.level = h('span'); this.tag = h('span'); this.hp = h('span.b-n');
    this.bar = health({ lag: true });
    this.own = foe ? h('div.b-own', { hidden: true }) : null;
    this.pic = foe ? null : h('span');
    this.tag.className = 'b-tag';
    const row = h('div.b-row', {}, foe && this.disc, this.name, this.level, foe && this.tag, this.hp);
    this.el = h('div.b-plate.k-plate', {}, foe ? [this.own, row, this.bar.el] : [h('span.b-pic', {}, this.pic, this.tag), h('div.grow', {}, row, this.bar.el)]);
  }

  set(y) {
    if (this.id !== y.id) { this.id = y.id; this.mood = null; this.disc.replaceChildren(disc(species(y.id).element, 24)); }
    this.name.textContent = yaoName(y);
    this.level.replaceChildren(level(y.level));
    this.health(y);
    this.state(y.status);
  }

  health(y) {
    const k = y.hp / (y.maxHp || 1), mood = k <= 0 ? 'out' : k <= 0.22 ? 'hurt' : 'calm';
    this.bar.set(k);
    this.hp.textContent = this.foe ? '' : `${Math.max(0, Math.round(y.hp))}/${y.maxHp}`;
    this.el.classList.toggle('out', k <= 0);
    if (this.pic && mood !== this.mood) this.pic.replaceChildren(pic(y.id, 44, { mood: mood === 'calm' ? 'calm' : 'hurt', state: mood === 'out' ? 'out' : '' }) ?? '');
    this.mood = mood;
  }

  /** It was hit: the plate jumps with it. */
  jolt(k = 1) { this.el.animate?.([0, -7, 6, -4, 2, 0].map((x) => ({ transform: `translateX(${x * k}px)` })), { duration: 280, easing: 'ease-out' }); }

  state(s) { this.tag.replaceChildren(...(s ? [sign(s)] : [])); }
}

export class BattleUI {
  constructor(ctx) {
    this.ctx = ctx;
    this.isOpen = false;
    this.speedNow = ctx.setting('speed') === 2 ? 2 : 1;
    this.tracer = new Trace(ctx);
    /** Optional: (side) => { x, y, z } above the head of the one in front; numbers then rise there. */
    this.locate = null;
    ctx.layers.global = (code) => { if (!this.isOpen || (code !== 'Tab' && code !== 'KeyQ')) return false; this.speed = this.speed === 2 ? 1 : 2; return true; };
  }

  get speed() { return this.speedNow; }
  set speed(v) {
    this.speedNow = v === 2 ? 2 : 1;
    this.ctx.set('speed', this.speedNow);
    if (this.fast) { this.fastText.hidden = v !== 2; this.fast.setAttribute('aria-pressed', String(v === 2)); }
  }

  // ---------------------------------------------------------------- opening and closing

  open(state, { foeName = '', canFlee = true, tutorial = null, locate = null } = {}) {
    if (this.isOpen) this.close();
    const { ctx } = this;
    Object.assign(this, { isOpen: true, foeName, canFlee, tutorial, locate, turns: 0, last: null });
    ctx.root.classList?.add('fighting');
    this.me = new Plate(false); this.foe = new Plate(true);
    this.intent = h('div.b-line.b-wish.k-smear.k-lit', { hidden: true });
    this.habit = h('div.b-line.b-habit.k-smear.k-lit', { hidden: true });
    this.tellBox = h('div.b-line.b-tell.k-smear.k-lit', { hidden: true, 'aria-live': 'polite' });
    this.qi = beads(QI, 14);
    this.link = h('span', { title: '上一招的五行' });
    this.linkNow = undefined;
    this.fastText = h('b', { text: '2×' });
    this.fast = round({ sign: 'fast', label: '战斗速度', cls: 'b-fast', size: 46, onclick: () => { ctx.sfx('ui-move'); this.speed = this.speed === 2 ? 1 : 2; } }, this.fastText, key('Q'));
    this.speed = this.speedNow;
    this.bars = h('div.b-bars'); this.left = h('div.b-left');
    this.cap = h('div.b-call');
    this.nums = h('div.b-nums');
    this.pool = Array.from({ length: 6 }, () => h('div.b-num'));
    this.nums.append(...this.pool);
    this.foes = h('div.b-foes', {}, this.foe.el, this.intent, this.habit);
    this.el = h('div.b-root.idle', {}, this.foes, this.fast, h('div.b-me', {}, this.me.el), h('div.b-have', {}, this.link, this.qi.el), this.left, this.bars, this.cap, this.nums);
    ctx.root.append(this.el);
    this.sync(state);
  }

  close() {
    this.stopShow?.();
    if (!this.isOpen) return;
    this.isOpen = false;
    this.ctx.root.classList?.remove('fighting');
    this.answer?.({ action: { type: 'move', id: this.view.me.team[this.view.me.active]?.moves?.[0] } }); // nobody may wait for a screen that is gone
    this.tracer.finish?.('ok');
    this.capStop?.();
    this.el.remove();
    this.el = this.fast = null;
  }

  /** Takes over what the rules say now. */
  sync(state) {
    const side = (s) => ({ active: s.active, qi: s.qi, link: s.link, team: s.team.map((y) => ({ ...y })) });
    this.view = { me: side(state.me), foe: side(state.foe) };
    this.me.set(this.front('me')); this.foe.set(this.front('foe'));
    this.showQi(); this.showOwn(); this.showHabit(state); this.showIntent(state.intent, threat(state));
  }

  /** What is special about the one opposite; bright while it is at work. */
  showHabit(state) {
    const { name, text, on, count } = habit(state, 'foe');
    this.habit.hidden = false;
    this.habit.classList.toggle('on', on);
    this.habit.replaceChildren(h('b', { text: count ? `${name} ×${count}` : name }), h('span', { text }));
  }

  front(side) { const s = this.view[side]; return s.team[s.active] ?? s.team[0]; }

  showQi(use = 0) {
    const { qi, link } = this.view.me;
    this.qi.set(qi, use);
    if (this.linkNow !== link) { this.linkNow = link; this.link.replaceChildren(...(link ? [disc(link, 22)] : [])); }
  }

  /** Whose it is, and how many slips of paper with a companion are left. */
  showOwn() {
    const { team } = this.view.foe, { own } = this.foe;
    own.hidden = !this.foeName || (team.length < 2 && this.foeName === species(team[0]?.id).name); // a wild one has its name on the plate already
    own.replaceChildren(h('span', { text: this.foeName }), ...(team.length > 1 ? team.map((y) => h(y.hp > 0 ? 'i' : 'i.gone')) : []));
  }

  /** What it is up to, and how much that would hurt: [min, max] or null. */
  showIntent(intent, hurts = null) {
    this.intent.hidden = !intent;
    if (!intent) return;
    const { tells } = species(this.front('foe').id), heavy = intent.weight === 'heavy', about = hurts && Math.round((hurts[0] + hurts[1]) / 2);
    const words = intent.switch ? '想换一只上来' : tells?.[['hit', 'small', 'big', 'change'].indexOf(intent.kind)] ?? (heavy ? '憋着一记大招' : intent.weight === 'change' ? '在打别的主意' : '要扑过来');
    this.intent.classList.toggle('heavy', heavy);
    this.intent.replaceChildren(...[intent.element ? disc(intent.element, 23) : ico('eye', 'b-eye'), heavy && h('b.b-big', { text: '大招' }), h('span', { text: words }), hurts && h('b', { text: about ? `约疼 ${about}` : '动不了' }), intent.talisman && slip(intent.talisman, 17), intent.talisman && h('span', { text: talisman(intent.talisman).name })].filter(Boolean));
  }

  /** One line to the player: next to the moves where there is room, else below the thoughts of the other one. */
  tell(text, bad = false) {
    const { tellBox: e } = this;
    if (e.said === text && e.hidden === !text && !bad) return;
    e.said = text;
    e.hidden = !text;
    e.classList.toggle('bad', bad);
    e.textContent = text;
  }

  // ---------------------------------------------------------------- choosing

  /** -> choice of the rules. While a fallen one must be replaced only that is asked. */
  choose(state, can) {
    if (!this.isOpen) return Promise.resolve({ action: state.needReplace ? { type: 'replace', index: can.switches[0] ?? 0 } : { type: 'move', id: can.moves[0]?.id } }); // the story went elsewhere
    this.answer?.({ action: { type: 'move', id: can.moves[0]?.id } });
    this.sync(state);
    this.turns++;
    const { ctx } = this;
    return new Promise((resolve) => {
      let picked = null, now = can, leaving = null, scold = null, about = '';
      const since = ctx.clock.time, layer = { el: this.el, framed: true, ready: () => ctx.clock.time - since > 0.2 };
      const finish = (action) => {
        if (this.answer !== answer) return;
        ctx.sfx('ui-ok');
        ctx.frame?.hit();
        answer({ ...(picked && action.type !== 'replace' ? { talisman: picked, ...(picked === 'yin' && action.type === 'move' && move(action.id).element ? { element: feederOf(move(action.id).element) } : {}) } : {}), action });
      };
      const answer = this.answer = (choice) => {
        this.answer = null;
        this.closeSheet?.();
        leaving?.();
        scold?.();
        ctx.layers.remove(layer);
        this.el.classList.add('idle');
        this.showQi();
        resolve(choice);
      };
      this.caption('');
      if (state.needReplace) {
        this.members(state, can.switches, { title: '谁来接上？', forced: true, pick: (index) => finish({ type: 'replace', index }) });
        return;
      }
      const tip = this.tutorial === 'pact' ? (can.catch.ok ? 'pact' : 'move') : this.tutorial === 'fight' && this.turns <= 3 ? 'move' : null;
      const coach = tip === 'pact' ? '点“立约”，递一道符，问它愿不愿意同行。' : tip === 'move' ? ['点一招就出手。圆点是要花的炁，每回合回两点。', '左上角写着它想干什么、大约多疼。', '记住：▲ 是克，打得重；▼ 是被克，打得轻。'][Math.min(2, this.turns - 1)] : this.turns > 1 ? '' : state.opening === 'chased' ? '被它追上了：头一回合它先动手。' : state.opening === 'ambush' ? '从背后贴上的：你先动手，还多两点炁。' : '';
      const words = () => { if (!scold) this.tell(picked ? talisman(picked).text : coach || about); };
      /** It cannot be done: why, for a moment. */
      const deny = (why) => {
        ctx.sfx('bump');
        scold?.();
        const stop = ctx.clock.after(1.8, () => scold?.());
        scold = () => { stop(); scold = null; words(); };
        this.tell(reason(why), true);
      };
      /** The frame is on it: what it costs and, on computers, what it is. */
      const eye = (cost, text) => ({ onfocus: () => { this.showQi(cost()); about = WIDE(ctx) && !ctx.touch ? text() : ''; words(); }, onblur: () => this.showQi(picked ? talisman(picked).qi : 0) });
      const slips = now.talismans.slice(0, 3).map((t, i) => h('button.b.k-lit', { type: 'button', 'aria-label': `${talisman(t.id).name}，${talisman(t.id).qi} 炁`, ...eye(() => talisman(t.id).qi, () => talisman(t.id).text), onclick: () => {
        const at = can.talismans.find((x) => x.id === t.id);
        if (!at.ok) { deny(at.why); return; }
        picked = picked === t.id ? null : t.id;
        ctx.sfx('paw');
        scold?.();
        refresh();
        words();
      } }, key('ZXC'[i]), slip(t.id, 31), h('small', { text: talisman(t.id).name.replace(/符$/, '') })));
      const moves = now.moves.map((m, i) => h('button.b.b-mv', { type: 'button', style: `--el:${element(move(m.id).element).bg};animation-delay:${i * 25}ms`, onclick: () => { const x = now.moves[i]; if (x.ok) { this.last = x.id; finish({ type: 'move', id: x.id }); } else deny(x.why); },
        ...eye(() => (picked ? talisman(picked).qi : 0) + (now.moves[i].ok ? now.moves[i].qi : 0), () => move(m.id).text ?? '') }));
      const mates = this.view.me.team.filter((y) => y.hp > 0).length;
      const swap = round({ sign: 'swap', label: '换', size: 46, ...eye(() => 0, () => '换一只上场。换下来的那一只，坏状态就好了。'), onclick: () => {
        if (!now.switches.length) { deny(mates < 2 ? '没有别的伙伴能上' : '被缠住了，换不下来'); return; }
        ctx.sfx('ui-move');
        this.members(state, now.switches, { title: '换谁上？', pick: (index) => finish({ type: 'switch', index }) });
      } }, mates > 1 && h('i.n', { text: mates - 1 }), key('R'));
      const wild = state.kind === 'wild', pct = h('b');
      const pact = wild && h('button.b.b-pact', { type: 'button', ...eye(() => (state.sure ? 0 : PAPER.qi), () => PAPER.text), onclick: () => { if (now.catch.ok) finish({ type: 'catch' }); else deny(now.catch.why); } }, seal('pact', { size: 80 }), pct, key('F'));
      const plain = wild ? '离开' : '认输', leaveText = h('small.k-lit', { text: plain }), leave = this.canFlee !== false && round({ sign: 'leave', label: plain, size: 46, ...eye(() => 0, () => (wild ? '走就走，不丢人。' : '认输也算一场。')), onclick: () => {
        if (!now.flee.ok) { deny(now.flee.why); return; }
        if (leaving) { finish({ type: 'flee' }); return; }
        ctx.sfx('ui-move');
        leaveText.textContent = wild ? (now.flee.cost ? '挨一下就走' : '真的走') : '真的认输';
        leave.parentNode.classList.add('ask');
        const stop = ctx.clock.after(2.4, () => leaving?.());
        leaving = () => { stop(); leaving = null; leave.parentNode?.classList.remove('ask'); leaveText.textContent = plain; };
      } }, key('Esc'));
      const refresh = () => {
        if (picked) { try { now = legal(state, { talisman: picked }); } catch { now = can; } for (const k of ['catch', 'flee']) if (!can[k].ok) now[k] = can[k]; } else now = can;
        slips.forEach((b, i) => { const t = can.talismans[i]; b.setAttribute('aria-pressed', String(picked === t.id)); b.setAttribute('aria-disabled', String(!t.ok)); });
        moves.forEach((b, i) => { const m = now.moves[i]; b.setAttribute('aria-disabled', String(!m.ok)); b.replaceChildren(...moveParts(m, this.front('me')), key(i + 1)); });
        if (pact) { pact.setAttribute('aria-disabled', String(!now.catch.ok)); pct.textContent = !now.catch.ok ? '立约' : now.catch.chance >= 0.995 ? '立约 必成' : `立约 ${percent(now.catch.chance)}`; pact.classList.toggle('sure', now.catch.ok && now.catch.chance >= 0.995); }
        swap.setAttribute('aria-disabled', String(!now.switches.length));
        if (leave) leave.setAttribute('aria-disabled', String(!now.flee.ok));
        this.showIntent(state.intent, threat(state, { talisman: picked }));
        const at = moves.indexOf(layer.last);
        this.showQi((picked ? talisman(picked).qi : 0) + (at >= 0 && now.moves[at].ok ? now.moves[at].qi : 0));
      };
      this.left.classList.toggle('few', !pact);
      this.left.replaceChildren(...[slips.length && h('div.b-paper', {}, slips), pact, h('div.b-two', {}, h('span', {}, swap, h('small.k-lit', { text: '换' })), leave && h('span', {}, leave, leaveText))].filter(Boolean));
      const beside = WIDE(ctx) || moves.length <= 3;
      this.bars.replaceChildren(...[beside && this.tellBox, ...moves].filter(Boolean));
      if (!beside) this.foes.append(this.tellBox);
      refresh();
      words();
      this.el.classList.remove('idle');
      const again = now.moves.findIndex((m) => m.ok && m.id === this.last), cheap = Math.max(0, now.moves.findIndex((m) => m.ok && m.qi === 1));
      layer.first = tip === 'pact' ? pact : moves[again >= 0 ? again : cheap];
      layer.back = () => leave && leave.click();
      layer.key = (code) => {
        const n = /^(?:Digit|Numpad)([1-4])$/.exec(code), b = n ? moves[n[1] - 1] : code === 'KeyR' ? swap : code === 'KeyF' ? pact : { KeyZ: slips[0], KeyX: slips[1], KeyC: slips[2] }[code];
        if (b) b.click();
        return !!b;
      };
      ctx.layers.push(layer);
    });
  }

  /** The party over the commands: to change, or to replace a fallen one. */
  members(state, allowed, { title, forced = false, pick: done }) {
    this.closeSheet?.();
    const { ctx } = this, foe = species(this.front('foe').id).element;
    const close = this.closeSheet = () => { this.closeSheet = null; this.el?.classList.remove('picking'); ctx.layers.remove(layer); el.remove(); };
    const list = state.me.team.map((y, i) => {
      const free = allowed.includes(i), here = i === state.me.active && y.hp > 0, vs = versus(species(y.id).element, foe), hurts = free && state.intent && threat(state, { index: i }), bar = health();
      bar.set(y.hp / (y.maxHp || 1));
      return h('button.b.b-cell', { type: 'button', 'aria-disabled': free ? null : 'true', style: `animation-delay:${i * 25}ms`, onclick: () => {
        if (free) { close(); done(i); } else { ctx.sfx('bump'); ctx.toast(y.hp > 0 ? '它已经在场上了' : `${yaoName(y)}累了，让它歇着`, { kind: 'bad', seconds: 1.4 }); }
      } }, key(i + 1), disc(species(y.id).element, 21), pic(y.id, 56, { mood: y.hp / y.maxHp <= 0.22 ? 'hurt' : 'calm', state: y.hp > 0 ? '' : 'out' }), h('span.nm', { text: yaoName(y) }), bar.el,
      h(`span.sub${hurts ? '.k-ember' : ''}`, { text: here ? '在场上' : y.hp <= 0 ? '累了' : hurts ? `先挨约 ${Math.round((hurts[0] + hurts[1]) / 2)}` : `${y.level} 级　${y.hp}/${y.maxHp}` }), vs && y.hp > 0 && h(`span.vs.${vs[1]}`, { text: vs[0] }), y.status && sign(y.status));
    });
    const el = h('div.b-mates', {}, h('div', {}, h('header', {}, h('h3.k-lit', { text: title }), !forced && round({ sign: 'back', label: '返回', size: 46, onclick: () => { ctx.sfx('ui-back'); close(); } })), h(`div.cells.k-in${list.length < 3 ? '.pair' : ''}`, {}, list)));
    this.el.append(el);
    this.el.classList.add('picking');
    const layer = ctx.layers.push({ el, framed: true, first: list[allowed[0]], back: forced ? null : close, key: (code) => { const n = /^(?:Digit|Numpad)(\d)$/.exec(code); if (n) list[n[1] - 1]?.click(); return !!n; } });
  }

  // ---------------------------------------------------------------- what happens

  /** Shows one event of the rules. Resolves at once: the stage decides how long things take. */
  show(event) {
    if (!this.isOpen || !event) return Promise.resolve();
    const { type, side } = event, v = this.view[side], y = v && this.front(side), plate = side === 'foe' ? this.foe : this.me, name = y ? yaoName(y) : '';
    const hp = () => { y.hp = event.hp; if (event.maxHp) y.maxHp = event.maxHp; plate.health(y); };
    switch (type) {
      case 'turn': break;
      case 'talisman': this.caption([slip(event.id, 21), side === 'me' ? talisman(event.id).name : `${this.foeName || name}贴了${talisman(event.id).name}`], { line: true }); break;
      case 'move': this.cast(side, name, move(event.id)); break;
      case 'damage': hp(); plate.jolt(event.effect > 1 || event.amount > event.maxHp * 0.3 ? 1.4 : 0.7); this.number(side, `${event.amount}`, event.effect > 1 ? 'hard' : event.effect < 1 ? 'weak' : '', [event.link ? '相生' : '', event.hard, event.soft, event.guarded ? '挡住一半' : ''].filter(Boolean).join(' · '), event.effect > 1 ? '克！' : event.effect < 1 ? '被克' : ''); break;
      case 'tick': hp(); this.number(side, `${event.amount}`, 'weak', y.status ? status(y.status.kind).name : ''); break;
      case 'heal': hp(); if (event.amount > 0) this.number(side, `+${event.amount}`, 'heal'); break;
      case 'status': { const s = status(event.kind); y.status = { kind: event.kind }; plate.state(y.status); this.number(side, `${s.name}！`, 'word', '', '', element(s.element).soft); this.caption(`${name}：${s.text}`); break; }
      case 'statusEnd': y.status = null; plate.state(null); break;
      case 'stunned': this.caption(`${name}动不了`); break;
      case 'link': v.link = event.element; if (side === 'me') this.showQi(); break;
      case 'qi': this.view.me.qi = event.me; this.view.foe.qi = event.foe; this.showQi(); break;
      case 'switch': case 'next': {
        y.status = null;
        v.active = event.index;
        plate.set(this.front(side));
        if (side === 'foe') { this.showOwn(); this.habit.hidden = true; } // its own line comes with the next choice
        this.caption(side === 'me' ? `${yaoName(this.front(side))}，上！` : `${this.foeName ? `${this.foeName}换上` : '又来一只'}${yaoName(this.front(side))}`);
        break;
      }
      case 'faint': y.hp = 0; y.status = null; plate.set(y); if (side === 'foe') this.showOwn(); this.caption(`${name}累了，坐下歇着`); break;
      case 'catchTry': this.caption(`立约，${percent(event.chance)}`); break;
      case 'caught': this.caption(`${yaoName(event.yao)}咬走了半张符！`); break;
      case 'flee': this.caption('先走一步'); break;
      case 'habit': case 'text': this.caption(event.text); break;
      default:
    }
    return Promise.resolve();
  }

  /** The move is called out in the colour of its element, from the side of whoever makes it. */
  cast(side, name, m) { this.caption([h('span', { html: glyph(m.element ?? 'none') }), h('small', { text: name }), m.name], { cls: `cast.${side}`, el: element(m.element).bg }); }

  caption(what, { cls = '', el = '', line = false } = {}) {
    this.capStop?.();
    this.capStop = null;
    const e = what?.length ? h(`div${cls && `.${cls}`}`, { style: `${el && `--el:${el};`}${line ? 'display:flex;align-items:center;gap:calc(var(--u) * 9)' : ''}` }, what) : null;
    this.cap.replaceChildren(...(e ? [e] : []));
    if (e) this.capStop = this.ctx.clock.after(2.2, () => e.remove());
  }

  /** Letters over the head: what it cost, a note below, a shout beside it. */
  number(side, text, cls = '', note = '', shout = '', ink = '') {
    const { calm, width: w, height: hgt } = this.ctx, e = this.pool.shift(), foe = side === 'foe';
    this.pool.push(e);
    let x = w * (foe ? 0.63 : 0.34), y = hgt * (foe ? 0.33 : 0.47);
    const at = this.locate?.(side), cam = this.ctx.game.camera;
    if (at && cam && project(cam, at.x, at.y, at.z, w, hgt)) { x = clamp(P.x, 50, w - 50); y = clamp(P.y, 90, hgt * 0.7); }
    this.count = ((this.count ?? 0) + 1) % 3;
    const half = Math.max(cls === 'hard' ? 104 : 62, note.length * w * (w < 700 ? 0.027 : 0.009)), tilt = (foe ? -7 : 6) + (this.count - 1) * 2; // the note stays on the screen
    x = clamp(x + (this.count - 1) * 40, half, w - half);
    e.className = `b-num ${cls}`;
    e.replaceChildren(...[h('span.b-row', {}, [...text].map((c, i) => h('b', { text: c, style: `animation-delay:${i * 35}ms` }))), shout && h('em', { text: shout }), note && h('small', { text: note })].filter(Boolean));
    const put = (dy, s) => `translate(${x.toFixed(0)}px,${(y + dy).toFixed(0)}px) translate(-50%,-50%) rotate(${tilt}deg) scale(${s}) translateZ(0)`;
    e.style.cssText = `transform:${put(0, 1)};${ink && `--in:${ink}`}`;
    const from = calm ? 1 : cls === 'hard' ? 1.7 : 1.35;
    e.animate?.([{ transform: put(4, from), opacity: calm ? 1 : 0 }, { transform: put(0, calm ? 1 : 0.93), opacity: 1, offset: 0.1 }, { transform: put(-3, 1), opacity: 1, offset: 0.17 }, { transform: put(calm ? -3 : -16, 1), opacity: 1, offset: 0.78 }, { transform: put(calm ? -3 : -38, 0.96), opacity: 0 }], { duration: (cls === 'hard' ? 1350 : 1150) / this.speed, easing: 'ease-out' });
  }

  trace(o) {
    if (!this.isOpen) return Promise.resolve({ grade: 'ok' });
    this.caption('');
    const { el } = this;
    el.classList.add('tracing');
    return this.tracer.run(o).then((r) => { el.classList.remove('tracing'); return r; });
  }
  update(dt) { this.tracer.update(dt); }

  // ---------------------------------------------------------------- afterwards

  /** The band at the end. xp: lines of gainXp(); caught: Yao or { yao, place }; seal: name of a seal to stamp. */
  async result({ outcome, xp = [], caught = null, seal: mark = null, tip = null } = {}) {
    const { ctx } = this, state = ctx.game.state ?? {}, yao = caught?.yao ?? caught;
    if (outcome !== 'fled' && (outcome || xp?.length || yao)) {
      const all = [...(state.party ?? []), ...(state.home ?? [])], lines = (xp ?? []).slice(0, 6).map((line) => this.gain(line, all.find((m) => m.uid === line.uid) ?? line.yao));
      const lost = outcome === 'lost', home = (caught?.place ?? ((state.home ?? []).some((m) => m.uid === yao?.uid) ? 'home' : 'team')) === 'home';
      const live = !!yao && !!ctx.game.engine && !!ctx.game.figure;
      this.el?.classList.add('done'); // the plates make room for whoever cheers
      const band = h(`div.k-band${live ? '.live' : ''}`, {}, yao && !live && h('div.who', {}, pic(yao.id, 190, { mood: 'happy' })),
        h('div.txt', {}, yao && h('small', { text: '立约成了' }), h('h2', { text: yao ? yaoName(yao) : lost ? '歇一歇' : '赢了' }), rule({ width: yao ? 184 : 210 }),
          yao ? h('p', {}, disc(species(yao.id).element, 22), `${yao.level} 级，${home ? '先去半山观等你' : '往后一起走'}`) : h('p', { text: lost ? '大家都尽力了。喝口热茶，再来一次。' : lines.length ? '伙伴们也学到一点东西。' : '打得好。' })),
        yao && h('div.stamp', {}, seal('pact', { size: 92, stamped: true })));
      const over = this.big(`${yao ? 'caught' : lost ? 'lost' : 'won'}`, [band, lines.length > 0 && h(`div.b-gains.k-in${lines.length > 4 ? '.many' : lines.length < 3 ? '.few' : ''}`, {}, lines.map((l) => l.el)), tip && h('p.b-tip.k-smear.k-lit', {}, ico('eye'), h('span', { text: tip }))], {
        busy: lines.length ? (done) => { const put = (k) => { const e = 1 - (1 - k) ** 2; for (const l of lines) l.at(k >= 1 ? 1 : e); }, stop = ctx.clock.run(1, put, done); return () => { stop(); put(1); done(); }; } : null,
        away: () => { if (live) ctx.game.figure.close(); },
      });
      if (yao) ctx.clock.after(0.12, () => ctx.sfx('seal'));
      if (live) ctx.game.figure.open({ backdrop: false }).show({ species: yao.id, level: yao.level, mood: 'happy', from: -1 }, figureRect(ctx));
      await over;
    }
    if (mark) await this.stamp(typeof mark === 'string' ? { name: mark } : mark);
  }

  /** One line of experience: { el, at(k) } with k from 0 to 1. */
  gain(line, y) {
    const { ctx } = this, steps = xpSteps(line, y, need), bar = health({ kind: 'xp' }), lv = h('b'), last = steps.to.level, up = last > steps.from.level;
    const span = last - steps.from.level + steps.to.k - steps.from.k, learned = (line.learned ?? []).map(move);
    const el = h(`div.b-gain.k-smear.k-lit${learned.length && !up ? '.told' : ''}`, {}, pic(y?.id, 50), h('div.grow', {}, h('div.b-row', {}, h('span.k-name.cut', { text: y ? yaoName(y) : '' }), h('span.b-lv', {}, lv, ' 级'), up && h('span.now', { text: '升级！' }), h('em', { text: `+${Math.round(line.gained ?? 0)}` })), bar.el,
      learned.map((m) => h('div.b-new', {}, h('span', { text: '学会' }), h('span', { style: `--el:${element(m.element).bg}` }, h('span', { html: glyph(m.element ?? 'none') }), m.name)))));
    bar.fill = bar.el.childNodes[0];
    if (bar.fill?.style) bar.fill.style.transition = 'none'; // the clock fills it
    const put = (n, k) => { lv.textContent = n; bar.set(k); };
    put(steps.from.level, steps.from.k);
    return { el, at: (k) => {
      const p = steps.from.level + steps.from.k + span * k, n = k >= 1 ? last : Math.floor(p + 1e-6);
      put(n, k >= 1 ? steps.to.k : p - n);
      if (up && n > steps.from.level && !el.classList.contains('up')) { el.classList.add('up'); ctx.sfx('levelup'); }
    } };
  }

  /** The licence with a new seal pressed into it. */
  stamp({ name = '', text = '' } = {}) {
    const { ctx } = this, band = h('div.k-band', {}, h('div.txt', {}, h('small', { text: '行山证' }), h('h2', { text: name || '通关' }), rule({ width: 190 }), h('p', { text: text || `盖上了“${name}”印` })), h('div.b-spot', {}, seal('hall', { size: 132 })));
    ctx.clock.after(0.7 + (ctx.calm ? 0 : 0.18), () => { ctx.sfx('seal'); band.classList.add('hit'); });
    return this.big('pass', [band], { hold: 0.9 }); // not before it is down
  }

  /**
   * A big moment over the living picture; a tap or a key goes on -> Promise. busy(done) -> skip(): what still runs, the first
   * tap finishes it. away(): whatever has to leave with it, also when the story goes elsewhere (close()).
   */
  big(kind, kids, { busy = null, away = null, hold = 0.15 } = {}) {
    const { ctx } = this;
    this.stopShow?.();
    return new Promise((resolve) => {
      let skip = null, layer = null;
      const since = ctx.clock.time, drop = this.stopShow = () => { this.stopShow = null; skip = null; away?.(); ctx.layers.remove(layer); el.remove(); };
      const on = () => { if (ctx.clock.time - since < hold || !layer || this.stopShow !== drop) return; if (skip) { skip(); return; } ctx.sfx('ui-ok'); drop(); resolve(); };
      const el = h(`div.b-end.${kind}`, { onclick: on }, kids);
      kids[0].append(h('span.b-go', {}, key('E'), ico('next'))); // in the corner of the band
      ctx.root.append(el);
      layer = ctx.layers.push({ el, ok: on, back: on });
      if (busy) skip = busy(() => { skip = null; });
    });
  }
}

/** Where the new companion stands: shares of the screen, on the open end of the band. */
const figureRect = ({ width: w, height: hgt }) => {
  const [x, y, a, b] = w < hgt ? [-0.02, 0.36, 0.52, 0.29] : hgt < 480 ? [-0.04, 0.2, 0.42, 0.74] : [-0.02, 0.24, 0.38, 0.68];
  return { x: x * w, y: y * hgt, w: a * w, h: b * hgt };
};

/** What a bar says about a move: glyph, name, its price in beads; what it does and how that suits the other one. */
function moveParts(m, y) {
  const d = move(m.id), hurt = range(m.damage), up = m.effect > 1, down = m.effect < 1, own = status(d.self ?? d.status);
  const strong = hurt || (d.heal ? `+${Math.round((y?.maxHp ?? 0) * d.heal)}` : d.self || d.status ? own.name : '变化');
  const fit = up ? h('span.b-up', { text: m.link ? '克' : '克它' }) : down ? h('span.b-dn', { text: '被克' }) : null;
  const note = !m.ok ? (/炁/.test(m.why) ? '炁不够' : '') : hurt ? [fit, m.link && `${fit ? ' ' : ''}相生`].filter(Boolean) : d.heal ? '气血' : d.self ? '自己' : '给它';
  return [h('span', { html: glyph(d.element ?? 'none') }), h('span', {}, h(`span.nm${d.name.length > 4 ? '.long' : ''}`, { text: d.name }), m.qi > 0 && h('span.cost', { 'aria-label': `${m.qi} 炁` }, Array.from({ length: m.qi }, () => h('i')))),
    h('span.dm', {}, strong, note?.length > 0 && h('small', {}, note))];
}

/** How the elements of two creatures stand to each other: [word, class], or null. */
const versus = (mine, theirs) => (effect(mine, theirs) > 1 ? ['克', 'b-up'] : effect(theirs, mine) > 1 ? ['怕', 'b-dn'] : null);
