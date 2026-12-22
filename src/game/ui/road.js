// The way down the mountain: what is seen while the game loads. A soft photograph of the valley (the first picture of the
// title, so that it only has to come into focus), the lettering, and the stone steps from the temple to the granaries: one
// after another turns gold, and the two walk down as far as that.
// Pure strings, no DOM: tools/game-artifact.mjs puts the same picture into the page before any script has arrived, so that
// nothing jumps when the game takes over. What moves by itself is an HTML element with a CSS animation of `transform`:
// such animations go on while the page is busy.
import { logo } from './logo.js';

const W = 360, H = 226;
const FLAT = 0.5; // the ground is seen from above: this much of a depth is left
/** The middle of the way, from the temple to the granaries, in the units of the picture. */
const TURNS = [[104, 30], [150, 34], [232, 47], [250, 57], [232, 68], [102, 95], [76, 111], [98, 128], [214, 158], [318, 190]];
const near = (y) => 0.3 + (0.7 * (y - 30)) / 160; // size of things there

/** The way as points about 2 units apart: { x, y }, a smooth line through TURNS. */
const LINE = (() => {
  const out = [], p = [TURNS[0], ...TURNS, TURNS[TURNS.length - 1]];
  for (let i = 1; i < p.length - 2; i++) {
    const [a, b, c, d] = p.slice(i - 1, i + 3), n = Math.ceil(Math.hypot(c[0] - b[0], c[1] - b[1]) / 2);
    for (let j = 0; j < n; j++) {
      const t = j / n, at = (k) => 0.5 * (2 * b[k] + (c[k] - a[k]) * t + (2 * a[k] - 5 * b[k] + 4 * c[k] - d[k]) * t * t + (3 * b[k] - a[k] - 3 * c[k] + d[k]) * t ** 3);
      out.push({ x: at(0), y: at(1) });
    }
  }
  out.push({ x: p[p.length - 1][0], y: p[p.length - 1][1] });
  return out;
})();

/** The steps: { x, y, s: size, left: goes to the left, d: outline }, laid closer together the farther they are. */
const STEPS = (() => {
  const out = [];
  let due = 0;
  for (let i = 1; i < LINE.length; i++) {
    const a = LINE[i - 1], b = LINE[i], s = near(b.y);
    due -= Math.hypot(b.x - a.x, (b.y - a.y) / FLAT);
    if (due > 0) continue;
    due += 13.5 * s;
    let gx = b.x - a.x, gy = (b.y - a.y) / FLAT;
    const l = Math.hypot(gx, gy) || 1;
    gx /= l; gy /= l;
    const wild = (k) => 0.9 + 0.2 * Math.abs(Math.sin((out.length + 1) * (k + 1) * 12.9898)), corner = (u, v, k) => { const e = u * 5 * s * wild(k), w = v * 15 * s * wild(k + 4); return `${(b.x + gx * e - gy * w).toFixed(1)} ${(b.y + (gy * e + gx * w) * FLAT).toFixed(1)}`; };
    out.push({ x: b.x, y: b.y, s, left: gx < 0, d: `M${corner(-1, -1, 0)}L${corner(1, -1, 1)} ${corner(1, 1, 2)} ${corner(-1, 1, 3)}z` });
  }
  return out;
})();
export const STEP_COUNT = STEPS.length;
/** How many steps are done for a share of the way. */
export const stepsDone = (k) => Math.round(Math.min(1, Math.max(0, k)) * STEP_COUNT);
/** Place on the way for a share of it: { x, y } as shares of the picture, s: size, left: walks towards the left. */
export function wayAt(k) { const p = STEPS[Math.max(0, stepsDone(k) - 1)]; return { x: p.x / W, y: p.y / H, s: Math.max(0.42, p.s), left: p.left }; }
/** Style that puts the walkers on their place of the way. */
export function place(k) { const p = wayAt(k); return `transform:translate(${(p.x * 100).toFixed(2)}%,${(p.y * 100).toFixed(2)}%) scale(${p.s.toFixed(3)})`; }
/** Written on the milestones: what is left of the stairs. */
const STAIRS = 680;
export const stairsLeft = (k) => Math.round(STAIRS * (1 - Math.min(1, Math.max(0, k))));

const TEMPLE = '<path d="M50 24Q58 21 61 13q1-2 3-2h26q2 0 3 2 3 8 11 11-3 2-8 1v11h3v3H54v-3h3V25q-4 1-7-1zM62 26v10h7V26zM74 26v10h7V26zM86 26v10h7V26z"/>';
// Two granaries of wood: a pointed roof with eaves, hoops around the staves, a small door.
const silo = (x, y) => `<g transform="translate(${x} ${y})"><path d="M-2 2L11-11h2L26 2Q12 8-2 2z"/><path fill-rule="evenodd" d="M1.5 6.5Q12 10.5 22.5 6.5V30Q12 34.5 1.5 30zM8.5 32v-9.5q3.5-3 7 0V32q-3.5.8-7 0z"/><path d="M1.5 12.5Q12 16.8 22.5 12.5M1.5 18.5Q12 22.8 22.5 18.5" fill="none" stroke="#2b3038" stroke-width="1.5"/></g>`;
const SILOS = silo(0, 0) + silo(29, 5);
const mountain = `<svg viewBox="0 0 ${W} ${H}" fill="none" stroke-linejoin="round" aria-hidden="true"><g transform="translate(-2 -6) scale(.96)" fill="#fbf4e2" fill-rule="evenodd">${TEMPLE}</g><g transform="translate(296 146) scale(1.02)" fill="#fbf4e2">${SILOS}</g>
<path d="${STEPS.map((p) => p.d).join('')}" transform="translate(0 3)" fill="#14151a" stroke="#14151a" stroke-width="2.2" opacity=".62"/>${STEPS.map((p) => `<path class="st" d="${p.d}"/>`).join('')}</svg>`;

/** A tip, cut where a line may end: between its clauses. */
export const clauses = (tip) => tip.match(/[^，。！：]+[，。！：]?/g) ?? [tip];
/** The picture; the walkers stand at the temple. */
export const road = () => `${mountain}<div class="at" style="${place(0)}"><div class="duet"><i class="wk zb"><i></i></i><i class="wk kid"><i></i></i></div></div>`;
/** The whole loading page, for tools/game-artifact.mjs; title.js builds the same with elements. */
export const roadPage = (word) => `<div class="mast"><div class="tall">${logo(MAST)}</div><div class="wide">${logo({ ...MAST, stacked: false })}</div></div><div class="road">${road()}</div><div class="log"><p class="count">还有 <b>${STAIRS}</b> 级台阶</p><p class="word">${word}</p><p class="tip">${clauses(TIPS[0]).map((c) => `<span>${c}</span>`).join('')}</p></div>`;
export const MAST = { rim: true, stacked: true, tone: 'ivory' };

/** True things, said kindly. One per visit to begin with, the next one every few seconds. */
export const TIPS = [
  '追着你跑的妖怪，走路甩不掉，跑起来一定甩得掉。',
  '黄符是请柬，不是抓捕令。妖怪咬走半张，才算答应。',
  '从背后悄悄走近，开战时能多攒两点炁。',
  '谁克谁记不住也没事，按钮上都写着。',
  '师父说“不急”，就是真的不急。说“顺便”，那才是正事。',
  '镇口有石墩，妖怪追到那儿就停。它们比车守规矩。',
  '伙伴不会倒下，只会累。歇脚亭里坐一坐就好。',
  '犟墩牛开始刨地，就是想跟你讲讲道理。用头。',
  '符描歪了也算数。手稳一点，只是更讨喜。',
  '车折成符，揣在袖子里。骑累了收起来，不占地方。',
  '灶蹦的锅盖只有一口。别弄丢，师父记着呢。',
  '对面想做什么，头顶上先写着。看一眼，再动手。',
  '尾扇鼠翻你的包，不是坏，是闻见花生了。',
];

/** The lettering stands in the same place while loading and on the title. Pictures: --still-tall, --still-wide, --walk (front.js, or the page itself). */
export const ROAD_CSS = `
.mast { position: absolute; left: 50%; top: calc(var(--st) + 6.9vh); width: min(264u, 31.3vh); transform: translateX(-50%); } .mast .wide { display: none; } .mast svg { display: block; width: 100%; height: auto; }
.load { position: absolute; inset: 0; z-index: 20; overflow: hidden; pointer-events: auto; color: var(--ivory); font: 500 16t/1.5 var(--ui-text); font-variant-numeric: tabular-nums; transition: opacity .6s;
  background: linear-gradient(rgba(27,28,32,.1), rgba(27,28,32,.14) 34%, rgba(27,28,32,.72) 58%, rgba(27,28,32,.93) 82%), var(--still-tall, linear-gradient(#c3d3e0, #93b0c6 24%, #7f9d78 34%, #6d8a58 52%, #39424a 60%, #2b3038)) center / cover no-repeat, #2b3038; }
.load.go { opacity: 0; pointer-events: none; }
.load p { margin: 0; } .load svg { display: block; width: 100%; height: 100%; } .load i { display: block; font-style: normal; }
.road { position: absolute; left: 50%; bottom: calc(var(--sb) + 26u + 170t); width: min(352u, 41.7vh); transform: translateX(-50%); aspect-ratio: ${W} / ${H}; } .road > svg { overflow: visible; }
.road .st { fill: #c9c6bb; stroke: #c9c6bb; stroke-width: 1.4; opacity: .5; } .road .st.on { fill: #ffd36b; stroke: #ffd36b; opacity: 1; }
.road .at { position: absolute; inset: 0; transform-origin: 0 0; transition: transform .7s linear; will-change: transform; }
.duet { position: absolute; left: 0; top: 0; width: 21%; } .at.left .duet { transform: scaleX(-1); }
.wk { position: absolute; overflow: hidden; } .wk > i { width: 600%; height: 100%; background: var(--walk, none) 0 0 / 100% auto no-repeat; animation: rd-walk .72s steps(6) infinite; will-change: transform; }
.wk.kid { width: 100%; aspect-ratio: 3 / 5; left: -34%; bottom: 0; transform: translateY(6%); } .wk.zb { width: 72%; aspect-ratio: 1; right: 88%; bottom: 0; transform: translateY(9%); } .wk.zb > i { background-position: 0 100%; animation-duration: .56s; }
@keyframes rd-walk { to { transform: translateX(-100%); } }
.load .log { position: absolute; left: calc(var(--sl) + 24u); right: calc(var(--sr) + 24u); bottom: calc(var(--sb) + 24u); min-height: 156t; }
.load .count { font: 700 16t/1.2 var(--ui-title); } .load .count b { font-size: 40t; margin: 0 3u; color: var(--gold); }
.load .word { font-size: 14t; color: var(--mist); } .load .tip { font-size: 16t; line-height: 1.55; margin-top: 10u; padding-top: 11u; border-top: 1px solid var(--line-lit); text-wrap: balance; } .load .tip span { display: inline-block; }
@media (min-width: 760px) {
  .mast { left: calc(var(--sl) + 6.5vw); top: 12%; transform: none; width: min(45vw, 540u); } .mast .wide { display: block; } .mast .tall { display: none; }
  .load { background: linear-gradient(90deg, rgba(27,28,32,.62), rgba(27,28,32,.3) 40%, rgba(27,28,32,0) 70%), linear-gradient(rgba(27,28,32,0) 30%, rgba(27,28,32,.5) 58%, rgba(27,28,32,.9)), var(--still-wide, linear-gradient(#b9c7d6, #8fa9be 22%, #7f9d78 32%, #6d8a58 60%, #4c5a4a)) center / cover no-repeat, #2b3038; }
  .road { left: auto; transform: none; right: calc(var(--sr) + 5vw); bottom: 7%; width: min(47vw, 82vh); } .load .log { right: auto; left: calc(var(--sl) + 7vw); bottom: 12%; width: 33vw; min-height: 170u; }
}
@media (min-width: 760px) and (max-height: 480px) { .mast { top: 9%; width: 41vw; } .load .log { bottom: 8%; min-height: 150u; width: 36vw; } .road { width: 46vw; bottom: 4%; } }
@media (prefers-reduced-motion: reduce) { .wk > i { animation: none; } .road .at { transition: none; } }
`;
