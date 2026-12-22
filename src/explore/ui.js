// Explorer UI: the HUD (title card, mode chips, status line, compass), the settings panel (a side
// panel on desktop, a bottom sheet on narrow / touch screens), the overlays (loading, start card,
// help, toast, error) and the UI-owned keyboard shortcuts.
//
// Plain DOM, no three.js. Nothing here touches the DOM at import time, so Node can import the pure
// helpers (tests, build tools: splashCSS / splashMarkup render the boot splash exactly like the
// loading overlay). CSS is injected once (<style id="om-ui-style">), every class starts with omu-.
//
//   const ui = createUI({ root, isTouch, maps, initial, handlers });   // see the explorer spec

// ------------------------------------------------------------------------------------ constants

const FONT = '"PingFang SC","Hiragino Sans GB","Microsoft YaHei","Noto Sans SC",system-ui,sans-serif';
const KICKER = 'openmap · 地图漫游';
// The only accent colour. controls.js tints its touch buttons with the same variable and default,
// so setting --om-accent on #app retints the whole explorer.
const ACCENT_DEFAULT = '#e0b66e'; // warm amber
const ACCENT = `var(--om-accent, ${ACCENT_DEFAULT})`;

export const QUALITY_LABELS = Object.freeze({ auto: '自动', mobile: '手机', low: '低', medium: '中', high: '高', ultra: '极高' });
export const MODE_LABELS = Object.freeze({ walk: '步行', fly: '飞行', orbit: '环绕' });

const MODES = [
  ['walk', '步行', '1', '贴地行走 · Shift 奔跑 · 空格 跳跃'],
  ['fly', '飞行', '2', '自由飞行 · 空格 / E 上升 · Q / C 下降'],
  ['orbit', '环绕', '3', '围绕目标点旋转观察'],
];
const WEATHERS = [[null, '晴'], ['overcast', '阴'], ['misty', '薄雾'], ['storm', '风暴']];
const PARTICLES = [['map', '地图默认'], ['none', '无'], ['motes', '光尘'], ['fireflies', '萤火虫'], ['petals', '花瓣'], ['leaves', '落叶']];
const QUALITIES = [['auto', '自动'], ['mobile', '手机'], ['low', '低'], ['medium', '中'], ['high', '高'], ['ultra', '极高']];
const QUALITY_TIPS = {
  auto: '自动：手机和平板用「手机」画质，电脑从「中」开始按帧率升降',
  mobile: '手机（省电）：30 帧封顶，分辨率随负载升降；切换时会重新加载页面',
  low: '低：只保留抗锯齿和调色，阴影与草地范围较短',
  medium: '中：加入泛光，阴影更远',
  high: '高：再加入环境光遮蔽、轮廓线和光束',
  ultra: '极高：更细的遮蔽与抗锯齿，适合独立显卡',
};
export const SOURCE_URL = 'https://github.com/ssochi/openmap';
const TIME_PRESETS = [['清晨', 6.5], ['正午', 12], ['黄昏', 18], ['夜晚', 22.5]];
const CARDINALS = ['北', '东', '南', '西'];
const WINDS8 = ['北', '东北', '东', '东南', '南', '西南', '西', '西北'];

// The compass tape spans three turns so a heading never runs off its ends (see setHeading).
const TAPE_FROM = -360;
const TAPE_SPAN = 1080;

const HINT_MS = 8000;
const TOAST_MS = 2500;

// ------------------------------------------------------------------------------------ pure helpers

/** Hour wrapped into [0, 24). */
export function wrapHour(h) {
  return ((h % 24) + 24) % 24;
}

/** "HH:MM" (minutes floored like a clock). Exactly 24 stays "24:00" (the end of the slider). */
export function formatHour(h) {
  if (!Number.isFinite(h)) return '--:--';
  if (Math.abs(h - 24) < 1e-9) return '24:00';
  const m = Math.floor(wrapHour(h) * 60 + 1e-6) % 1440;
  return `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
}

/** Name of the part of the day. */
export function phaseName(h) {
  const x = wrapHour(Number.isFinite(h) ? h : 12);
  if (x < 4.5) return '深夜';
  if (x < 6) return '黎明';
  if (x < 8.5) return '清晨';
  if (x < 11) return '上午';
  if (x < 13.5) return '中午';
  if (x < 17) return '下午';
  if (x < 19) return '黄昏';
  return '夜晚';
}

/** Word for a wind strength (0..3). */
export function windName(v) {
  if (!(v > 0.02)) return '无风';
  if (v <= 0.45) return '微风';
  if (v <= 1.3) return '和风';
  if (v <= 2.1) return '强风';
  return '狂风';
}

/**
 * What the key hint and the start card explain in a mode: [{ keys: [...], text, more? }]. A key is a keyboard
 * key ('W') or a gesture ('*拖动鼠标'); `more` marks rows a narrow hint may leave out.
 */
export function modeKeys(mode, isTouch = false) {
  if (isTouch) {
    if (mode === 'orbit') return [{ keys: ['*单指拖动'], text: '旋转' }, { keys: ['*双指'], text: '缩放、平移' }];
    const move = [{ keys: ['*左侧拖动'], text: '移动' }, { keys: ['*右侧拖动'], text: '环顾' }];
    return [...move, mode === 'fly' ? { keys: ['*升', '*降', '*快'], text: '升降、加速', more: true } : { keys: ['*跳', '*跑'], text: '跳跃、奔跑', more: true }];
  }
  const modes = { keys: ['1', '2', '3'], text: '切换模式', more: true };
  const hide = { keys: ['H'], text: '隐藏界面' };
  const wasd = ['W', 'A', 'S', 'D'];
  if (mode === 'orbit') return [{ keys: ['*拖动鼠标'], text: '旋转' }, { keys: ['*滚轮'], text: '缩放' }, { keys: wasd, text: '平移', more: true }, modes, hide];
  if (mode === 'fly') {
    return [{ keys: wasd, text: '移动' }, { keys: ['*拖动鼠标'], text: '环顾' }, { keys: ['空格'], text: '上升' }, { keys: ['Q'], text: '下降' },
      { keys: ['*滚轮'], text: '调速度', more: true }, modes, hide];
  }
  return [{ keys: wasd, text: '移动' }, { keys: ['*拖动鼠标'], text: '环顾' }, { keys: ['Shift'], text: '奔跑', more: true }, { keys: ['空格'], text: '跳跃', more: true }, modes, hide];
}

/** Eight-point compass name of a heading in degrees (0 = north, clockwise). */
export function headingName(deg) {
  const d = Number.isFinite(deg) ? ((deg % 360) + 360) % 360 : 0;
  return WINDS8[Math.round(d / 45) % 8];
}

export function qualityLabel(level) {
  return QUALITY_LABELS[level] || '—';
}

const minus = (s) => s.replace(/-/g, '−');

/** Display strings of a setStatus() payload. */
export function formatStatus(s = {}) {
  const ok = (v) => typeof v === 'number' && Number.isFinite(v);
  return {
    fps: ok(s.fps) ? String(Math.max(0, Math.round(s.fps))) : '–',
    speed: ok(s.speed) ? Math.abs(s.speed).toFixed(1) : '–',
    altitude: ok(s.altitude) ? minus(String(Math.round(s.altitude) || 0)) : '–',
    quality: qualityLabel(s.quality),
    position: ok(s.x) && ok(s.z) ? minus(`${Math.round(s.x) || 0}, ${Math.round(s.z) || 0}`) : '–',
  };
}

/**
 * Lines of the 性能信息 overlay from window.__explore.perf: { fps, frameP90, cpuP90, gpuP90, scale, detail,
 * buffer: [w, h], draws, triangles, heapMB, level }. Missing numbers show as '–'.
 */
export function formatPerf(p = {}) {
  const ok = (v) => typeof v === 'number' && Number.isFinite(v);
  const ms = (v) => (ok(v) ? `${v.toFixed(1)} ms` : '–');
  const fps = ok(p.fps) ? (p.fps >= 10 ? String(Math.round(p.fps)) : p.fps.toFixed(1)) : '–';
  const tris = ok(p.triangles) ? (p.triangles >= 1e6 ? `${(p.triangles / 1e6).toFixed(2)} M` : `${Math.round(p.triangles / 1e3)} k`) : '–';
  const buf = Array.isArray(p.buffer) && p.buffer.length === 2 ? `${p.buffer[0]}×${p.buffer[1]}` : '–';
  const lines = [
    `帧率 ${fps} fps · p90 ${ms(p.frameP90)}`,
    `CPU ${ms(p.cpuP90)} · GPU ${ms(p.gpuP90)}`,
    `分辨率 ${ok(p.scale) ? `${p.scale.toFixed(2)}×` : '–'} ${buf}${ok(p.detail) && p.detail < 1 ? ` · 细节 ${p.detail.toFixed(1)}` : ''}`,
    `绘制 ${ok(p.draws) ? p.draws : '–'} · 三角形 ${tris}${ok(p.heapMB) ? ` · 内存 ${Math.round(p.heapMB)} MB` : ''}`,
  ];
  return lines;
}

/** Table rows of a bench report: [title (+ interruptions), fps, p95 ms, p99 ms, % over 33 ms, mean scale] per map. */
export function benchRows(report) {
  const maps = report && Array.isArray(report.maps) ? report.maps : [];
  const f = (v, d = 1) => (typeof v === 'number' && Number.isFinite(v) ? v.toFixed(d) : '–');
  return maps.map((m) => (m.error
    ? [m.title || m.id || '?', '失败', '–', '–', '–', '–']
    : [`${m.title || m.id}${m.interruptions ? `（中断 ${m.interruptions} 次）` : ''}`, f(m.fps), f(m.frameMs?.p95), f(m.frameMs?.p99), `${f(m.pctOver33)}%`, f(m.scale?.mean, 2)]));
}

/** { message, detail } of an Error, ErrorEvent, PromiseRejectionEvent, string or anything else. */
export function describeError(err) {
  let e = err;
  if (e && typeof e === 'object' && !(e instanceof Error)) {
    if ('reason' in e) e = e.reason; // PromiseRejectionEvent
    else if ('error' in e && e.error) e = e.error; // ErrorEvent
  }
  if (e && typeof e === 'object' && ('message' in e || 'stack' in e)) {
    const message = String(e.message || e.name || '未知错误');
    const stack = typeof e.stack === 'string' ? e.stack.trim() : '';
    return { message, detail: stack ? (stack.includes(message) ? stack : `${message}\n${stack}`) : message };
  }
  const text = e == null || e === '' ? '未知错误' : String(e);
  return { message: text, detail: text };
}

function hash32(str) {
  let h = 2166136261;
  for (const c of String(str)) h = Math.imul(h ^ c.codePointAt(0), 16777619) >>> 0;
  return h;
}

/**
 * Placeholder art for a map without a thumbnail: a hazy sky over three layers of hills, varied
 * deterministically by `key`. Returns a CSS background-image value.
 */
export function placeholderArt(key = '') {
  const h = hash32(key);
  const r = (shift) => ((h >>> shift) & 255) / 255;
  const sky = Math.round(196 + r(0) * 16); // blue .. cyan
  const land = Math.round(96 + r(8) * 58); // olive .. teal greens
  const a = Math.round(12 + r(16) * 30);
  const b = Math.round(58 + r(24) * 30);
  const sun = Math.round(62 + r(4) * 24);
  return [
    `radial-gradient(88% 70% at ${a}% 140%, hsl(${land} 30% 27%) 99%, transparent 100%)`,
    `radial-gradient(74% 84% at ${b}% 146%, hsl(${land + 10} 25% 38%) 99%, transparent 100%)`,
    `radial-gradient(62% 72% at ${100 - a}% 132%, hsl(${sky - 14} 16% 58%) 99%, transparent 100%)`,
    `radial-gradient(46% 64% at ${Math.round((a + b) / 2)}% 128%, hsl(${sky - 8} 18% 67%) 99%, transparent 100%)`,
    `radial-gradient(9% 15% at ${sun}% 26%, hsla(42, 80%, 95%, .95) 0 34%, hsla(42, 80%, 95%, .25) 52%, hsla(42, 80%, 95%, 0) 100%)`,
    `linear-gradient(180deg, hsl(${sky} 36% 60%) 0%, hsl(${sky - 6} 32% 74%) 52%, hsl(${sky - 16} 28% 84%) 100%)`,
  ].join(', ');
}

/** A CSS url() value; data URIs pass through unchanged. */
export function cssUrl(src) {
  return `url("${String(src).replace(/["\\\n\r]/g, (c) => `\\${c.charCodeAt(0).toString(16)} `)}")`;
}

/** Background-image of the loading screen / boot splash: the thumbnail, or placeholder art. */
export function splashBackground(thumb, key = '') {
  return thumb ? cssUrl(thumb) : placeholderArt(key);
}

/**
 * CSS of the loading screen, scoped to `sel`. The UI uses it for its own overlay (".omu-loading");
 * the build can use it for the boot splash ("#om-boot") so the hand-off between the two is invisible.
 */
export function splashCSS(sel = '#om-boot') {
  return `${sel}{position:fixed;inset:0;z-index:50;display:flex;align-items:center;justify-content:center;overflow:hidden;background:#0d151b;color:#f4efe6;font:13px/1.45 ${FONT};-webkit-font-smoothing:antialiased;-webkit-user-select:none;user-select:none;pointer-events:auto;opacity:1;transition:opacity .45s ease}
${sel}.omu-fade{opacity:0;pointer-events:none}
${sel} .omu-l-bg{position:absolute;inset:0;background-color:#1b2731;background-position:center;background-size:cover;background-repeat:no-repeat}
${sel} .omu-l-shade{position:absolute;inset:0;background:linear-gradient(180deg,rgba(9,13,17,.4) 0%,rgba(9,13,17,.6) 45%,rgba(9,13,17,.9) 100%)}
${sel} .omu-l-in{position:relative;width:min(340px,calc(100% - 48px));display:flex;flex-direction:column;align-items:center;text-align:center}
${sel} .omu-l-kick{font-size:11px;letter-spacing:.32em;padding-left:.32em;color:rgba(244,239,230,.56);white-space:nowrap}
${sel} .omu-l-title{max-width:100%;margin-top:12px;font-size:clamp(30px,9vw,44px);line-height:1.15;font-weight:600;letter-spacing:.2em;padding-left:.2em;text-wrap:balance;overflow-wrap:anywhere;text-shadow:0 2px 24px rgba(0,0,0,.3)}
${sel} .omu-l-bar{width:100%;height:2px;margin-top:30px;border-radius:2px;background:rgba(244,239,230,.18);overflow:hidden}
${sel} .omu-l-fill{width:100%;height:100%;background:${ACCENT};transform-origin:0 50%;transform:scaleX(0);transition:transform .3s ease}
${sel} .omu-l-meta{width:100%;display:flex;justify-content:space-between;gap:16px;margin-top:10px;font-size:12px;color:rgba(244,239,230,.74)}
${sel} .omu-l-step{min-width:0;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
${sel} .omu-l-pct{flex:none;font-variant-numeric:tabular-nums;color:rgba(244,239,230,.5)}
@media (prefers-reduced-motion:reduce){${sel},${sel} .omu-l-fill{transition:none}}
`;
}

const escapeHTML = (s) => String(s).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

/**
 * Inner HTML of the loading screen (for the boot splash container). The background picture is set
 * separately: element.querySelector('.omu-l-bg').style.backgroundImage = splashBackground(thumb, key).
 */
export function splashMarkup({ title = '', step = '正在加载…', progress = 0 } = {}) {
  const p = Math.max(0, Math.min(1, Number(progress) || 0));
  return `<div class="omu-l-bg"></div><div class="omu-l-shade"></div><div class="omu-l-in"><div class="omu-l-kick">${escapeHTML(KICKER)}</div><div class="omu-l-title">${escapeHTML(title)}</div><div class="omu-l-bar" role="progressbar" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${Math.round(p * 100)}"><div class="omu-l-fill"${p > 0 ? ` style="transform:scaleX(${p})"` : ''}></div></div><div class="omu-l-meta"><span class="omu-l-step">${escapeHTML(step)}</span><span class="omu-l-pct">${Math.round(p * 100)}%</span></div></div>`;
}

// ------------------------------------------------------------------------------------ icons

const svg = (body) => `<svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true" focusable="false" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round">${body}</svg>`;
const ICON = {
  tune: svg('<path d="M2.5 4.6h6M12 4.6h1.5M2.5 11.4h2M8 11.4h5.5"/><circle cx="10.25" cy="4.6" r="1.75"/><circle cx="6.25" cy="11.4" r="1.75"/>'),
  play: svg('<path d="M5.6 3.9v8.2l6.4-4.1z" fill="currentColor"/>'),
  pause: svg('<path d="M5.6 4v8M10.4 4v8" stroke-width="2.1"/>'),
  full: svg('<path d="M2.8 6.2V2.8h3.4M9.8 2.8h3.4v3.4M13.2 9.8v3.4H9.8M6.2 13.2H2.8V9.8"/>'),
  unfull: svg('<path d="M6.2 2.8v3.4H2.8M13.2 6.2H9.8V2.8M9.8 13.2V9.8h3.4M2.8 9.8h3.4v3.4"/>'),
  aim: svg('<circle cx="8" cy="8" r="4.4"/><path d="M8 1.6v2.4M8 12v2.4M1.6 8H4M12 8h2.4"/><circle cx="8" cy="8" r=".7" fill="currentColor" stroke="none"/>'),
  help: svg('<circle cx="8" cy="8" r="6.3"/><path d="M6.25 6.3a1.8 1.8 0 1 1 2.55 1.64c-.5.23-.8.62-.8 1.16v.3"/><path d="M8 11.3h.01" stroke-width="1.9"/>'),
  close: svg('<path d="M4.3 4.3l7.4 7.4M11.7 4.3l-7.4 7.4"/>'),
  enter: svg('<path d="M12.6 3.6v3.6a2 2 0 0 1-2 2H3.8M6.4 6.6L3.6 9.2l2.8 2.6"/>'),
  reload: svg('<path d="M13.1 8a5.1 5.1 0 1 1-1.5-3.6M13.1 2.6v2.9h-2.9"/>'),
  copy: svg('<rect x="5.3" y="5.3" width="7.9" height="7.9" rx="1.6"/><path d="M10.7 5.3V4a1.2 1.2 0 0 0-1.2-1.2H4A1.2 1.2 0 0 0 2.8 4v5.5A1.2 1.2 0 0 0 4 10.7h1.3"/>'),
};

// ------------------------------------------------------------------------------------ CSS

const SKY_TRACK = 'linear-gradient(90deg,#1c2640 0%,#222d4a 15%,#56607c 21.5%,#d29f7c 26.5%,#9ec2da 33%,#8fbfe2 50%,#a6c5d9 67%,#d9a37a 74.5%,#5c6984 79.5%,#262f4c 86%,#1c2640 100%)';

const CSS = `
.omu-root{position:absolute;inset:0;z-index:20;pointer-events:none;overflow:hidden;
--omu-g:rgba(14,22,30,.68);--omu-g2:rgba(12,19,26,.82);--omu-ln:rgba(255,244,226,.12);--omu-ln2:rgba(255,244,226,.24);
--omu-t1:#f4efe6;--omu-t2:rgba(244,239,230,.84);--omu-t3:rgba(244,239,230,.7);
--omu-ac:${ACCENT};--omu-aci:#1b1f24;--omu-acs:rgba(224,182,110,.13);--omu-ac2:rgba(224,182,110,.3);--omu-ac4:rgba(224,182,110,.45);--omu-ac7:rgba(224,182,110,.65);
--omu-m:16px;--omu-pw:304px;
--omu-st:env(safe-area-inset-top,0px);--omu-sr:env(safe-area-inset-right,0px);--omu-sb:env(safe-area-inset-bottom,0px);--omu-sl:env(safe-area-inset-left,0px);
font:13px/1.45 ${FONT};color:var(--omu-t1);letter-spacing:.01em;
-webkit-font-smoothing:antialiased;-moz-osx-font-smoothing:grayscale;-webkit-user-select:none;user-select:none;
-webkit-tap-highlight-color:transparent;-webkit-text-size-adjust:100%;text-size-adjust:100%}
@supports (color:color-mix(in srgb,red 50%,transparent)){.omu-root{--omu-acs:color-mix(in srgb,var(--omu-ac) 13%,transparent);--omu-ac2:color-mix(in srgb,var(--omu-ac) 30%,transparent);--omu-ac4:color-mix(in srgb,var(--omu-ac) 45%,transparent);--omu-ac7:color-mix(in srgb,var(--omu-ac) 65%,transparent)}}
.omu-root *,.omu-root *::before,.omu-root *::after{box-sizing:border-box}
.omu-root :where(h1,h2,h3,p,dl,dd,pre){margin:0}
.omu-root :where(button){font:inherit;color:inherit;letter-spacing:inherit;margin:0;padding:0;border:0;background:none;cursor:pointer;-webkit-appearance:none;appearance:none;touch-action:manipulation;text-align:center}
.omu-root :where(kbd){font:inherit}
.omu-root [hidden]{display:none!important}
.omu-root :focus{outline:none}
.omu-root :focus-visible{outline:2px solid var(--omu-ac);outline-offset:2px}
.omu-root svg{display:block;flex:none}
.omu-noanim,.omu-noanim *{transition:none!important}
.omu-vh{position:absolute!important;width:1px;height:1px;margin:-1px;padding:0;overflow:hidden;clip-path:inset(50%);white-space:nowrap;border:0}
.omu-pe{pointer-events:auto}
.omu-glass{background:var(--omu-g);-webkit-backdrop-filter:blur(10px) saturate(1.2);backdrop-filter:blur(10px) saturate(1.2);border:1px solid var(--omu-ln);border-radius:14px;box-shadow:0 14px 34px -18px rgba(0,0,0,.55),inset 0 1px 0 rgba(255,255,255,.05)}
@supports not ((backdrop-filter:blur(1px)) or (-webkit-backdrop-filter:blur(1px))){.omu-glass{background:rgba(14,22,30,.86)}}
.omu-hud{position:absolute;inset:0;z-index:1;pointer-events:none;transition:opacity .25s ease,visibility 0s}
.omu-hidden .omu-hud{opacity:0;visibility:hidden;transition:opacity .25s ease,visibility 0s .25s}
.omu-ico{display:inline-grid;place-items:center}
.omu-title,.omu-panel,.omu-hint,.omu-cread{text-shadow:0 1px 2px rgba(0,0,0,.35)}
.omu-title [aria-pressed="true"]{text-shadow:none}

/* title card */
.omu-title{position:absolute;z-index:5;left:calc(var(--omu-m) + var(--omu-sl));top:calc(var(--omu-m) + var(--omu-st));width:max-content;min-width:250px;max-width:min(340px,calc(100% - 2*var(--omu-m)));padding:14px 16px 12px;transition:opacity .45s ease,visibility 0s}
.omu-trow{display:flex;align-items:center;gap:10px;min-width:0}
.omu-th{min-width:0;font-size:26px;line-height:1.15;font-weight:600;letter-spacing:.08em;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.omu-sub{margin-top:3px;font-size:12.5px;color:var(--omu-t2);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.omu-modes{display:flex;gap:6px;margin-top:12px}
.omu-mode{flex:none;white-space:nowrap;display:inline-flex;align-items:center;gap:8px;height:28px;padding:0 8px 0 12px;border-radius:999px;border:1px solid var(--omu-ln);background:rgba(255,244,226,.05);color:var(--omu-t2);font-size:12.5px;letter-spacing:.08em;transition:background .15s,color .15s,border-color .15s}
.omu-mode:hover{background:rgba(255,244,226,.1);color:var(--omu-t1)}
.omu-mode[aria-pressed="true"]{background:var(--omu-ac);border-color:transparent;color:var(--omu-aci);font-weight:600}
.omu-k{display:inline-grid;place-items:center;min-width:16px;height:16px;padding:0 3px;border-radius:4px;border:1px solid var(--omu-ln2);font-size:10px;line-height:1;font-weight:400;color:var(--omu-t3);font-variant-numeric:tabular-nums;letter-spacing:0}
.omu-mode[aria-pressed="true"] .omu-k{border-color:rgba(27,31,36,.4);color:rgba(27,31,36,.85)}
.omu-touch .omu-mode .omu-k{display:none}
.omu-status{display:flex;flex-wrap:wrap;align-items:center;gap:4px 14px;margin-top:12px;padding-top:10px;border-top:1px solid var(--omu-ln);font-size:11.5px;color:var(--omu-t3);white-space:nowrap}
.omu-status b{display:inline-block;margin-right:1px;font-weight:500;color:var(--omu-t1);font-variant-numeric:tabular-nums;text-align:right}
.omu-w2{min-width:2ch}.omu-w3{min-width:3ch}
.omu-swim{align-self:center;margin-left:auto;padding:0 8px 0 9px;border-radius:999px;border:1px solid var(--omu-ac4);color:var(--omu-ac);font-size:11px;line-height:18px;letter-spacing:.14em;white-space:nowrap}

/* compass */
.omu-compass{--omu-dpx:2px;position:absolute;z-index:5;left:50%;top:calc(var(--omu-m) + var(--omu-st));transform:translateX(-50%);width:clamp(220px,calc(100% - 760px),380px);display:flex;flex-direction:column;align-items:center;gap:5px;pointer-events:none;transition:opacity .45s ease,visibility 0s}
.omu-cstrip{position:relative;width:100%;height:28px;border-radius:999px;overflow:hidden;-webkit-mask-image:linear-gradient(90deg,transparent,#000 17%,#000 83%,transparent);mask-image:linear-gradient(90deg,transparent,#000 17%,#000 83%,transparent)}
.omu-ctape{position:absolute;left:50%;top:0;bottom:0;width:calc(var(--omu-dpx) * 1080);transition:transform .5s linear;will-change:transform}
.omu-tick{position:absolute;top:0;width:1px;height:5px;margin-left:-.5px;background:rgba(244,239,230,.42)}
.omu-tick.omu-tm{height:9px;background:rgba(244,239,230,.7)}
.omu-card{position:absolute;top:50%;transform:translate(-50%,-46%);font-size:12px;line-height:1;font-weight:600;color:var(--omu-t1);letter-spacing:0}
.omu-card.omu-n{color:var(--omu-ac)}
.omu-cmark{position:absolute;left:50%;top:0;bottom:0;width:1px;margin-left:-.5px;background:linear-gradient(180deg,var(--omu-ac),transparent 85%)}
.omu-cmark::before{content:"";position:absolute;left:50%;top:0;margin-left:-4px;border-left:4px solid transparent;border-right:4px solid transparent;border-top:5px solid var(--omu-ac)}
.omu-cread{display:flex;align-items:baseline;gap:6px;padding:2px 10px;border-radius:999px;font-size:11px;line-height:16px;color:var(--omu-t2);letter-spacing:.06em;white-space:nowrap}
.omu-cread b{font-weight:500;color:var(--omu-t1);font-variant-numeric:tabular-nums;letter-spacing:.02em}
.omu-title .omu-compass{--omu-dpx:1.5px;position:relative;left:auto;top:auto;transform:none;width:auto;flex-direction:row;align-items:center;gap:10px;margin-top:10px;padding-top:10px;border-top:1px solid var(--omu-ln)}
.omu-title .omu-cstrip{flex:1;height:22px;background:rgba(3,7,10,.2);border:1px solid var(--omu-ln);-webkit-backdrop-filter:none;backdrop-filter:none;box-shadow:none}
.omu-title .omu-card{font-size:11px}
.omu-title .omu-cread{padding:0;border:0;background:none;-webkit-backdrop-filter:none;backdrop-filter:none;box-shadow:none;min-width:58px}

/* settings button + panel / sheet */
.omu-gear{position:absolute;z-index:35;right:calc(var(--omu-m) + var(--omu-sr));top:calc(var(--omu-m) + var(--omu-st));display:inline-flex;align-items:center;gap:8px;height:38px;padding:0 15px 0 12px;border-radius:999px;font-size:13px;letter-spacing:.2em;color:var(--omu-t1);transition:background .15s}
.omu-gear:hover{background:rgba(22,32,42,.7)}
.omu-panel{position:absolute;z-index:35;right:calc(var(--omu-m) + var(--omu-sr));top:calc(var(--omu-m) + var(--omu-st));width:var(--omu-pw);max-height:calc(100% - 2*var(--omu-m) - var(--omu-st) - var(--omu-sb));display:flex;flex-direction:column;overflow:hidden}
.omu-root[data-omu-layout="side"]:not(.omu-panel-open) .omu-panel{display:none}
.omu-root[data-omu-layout="side"].omu-panel-open .omu-gear{display:none}
.omu-phead{flex:none;display:flex;align-items:center;gap:8px;padding:11px 9px 10px 16px;border-bottom:1px solid var(--omu-ln)}
.omu-ptitle{flex:1;display:flex;align-items:center;gap:9px;font-size:13px;letter-spacing:.3em;color:var(--omu-t1)}
.omu-ptitle .omu-ico{color:var(--omu-ac)}
.omu-x{display:grid;place-items:center;width:30px;height:30px;border-radius:8px;color:var(--omu-t2);transition:background .15s,color .15s}
.omu-x:hover{background:rgba(255,244,226,.08);color:var(--omu-t1)}
.omu-pbody{flex:1 1 auto;min-height:0;overflow-y:auto;overscroll-behavior:contain;padding:0 16px 16px;scrollbar-width:thin;scrollbar-color:rgba(255,244,226,.2) transparent;-webkit-overflow-scrolling:touch;touch-action:pan-y}
.omu-pbody::-webkit-scrollbar{width:10px}
.omu-pbody::-webkit-scrollbar-thumb{background:rgba(255,244,226,.18);border-radius:10px;border:3px solid transparent;background-clip:padding-box}
.omu-grab{display:none}
.omu-scrim{position:absolute;inset:0;z-index:34;visibility:hidden;touch-action:none} /* transparent: the scene stays visible, a tap on it closes the sheet */
.omu-root[data-omu-layout="sheet"].omu-panel-open .omu-scrim{visibility:visible;pointer-events:auto}
.omu-root[data-omu-layout="sheet"].omu-panel-open:not(.omu-rsheet) .omu-title{opacity:0;visibility:hidden;transition:opacity .2s ease,visibility 0s .2s}
.omu-root[data-omu-layout="sheet"] .omu-panel{left:0;right:0;top:auto;bottom:0;width:auto;max-width:560px;max-height:52%;margin:0 auto;border-radius:18px 18px 0 0;border-bottom:0;padding-bottom:var(--omu-sb);background:var(--omu-g2);transform:translateY(calc(100% + 30px));visibility:hidden;transition:transform .32s cubic-bezier(.2,.8,.2,1),visibility 0s .32s}
.omu-root[data-omu-layout="sheet"].omu-panel-open .omu-panel{transform:none;visibility:visible;transition:transform .32s cubic-bezier(.2,.8,.2,1)}
.omu-root[data-omu-layout="sheet"].omu-panel-open .omu-gear{opacity:0;visibility:hidden}
.omu-root[data-omu-layout="sheet"] .omu-grab{display:block;position:absolute;left:50%;top:6px;width:36px;height:4px;margin-left:-18px;border-radius:4px;background:rgba(255,244,226,.2)}
.omu-root[data-omu-layout="sheet"] .omu-phead{padding-top:14px;padding-bottom:4px;touch-action:none;cursor:grab}
.omu-root[data-omu-layout="sheet"] .omu-panel.omu-drag{transition:none}
/* landscape phones: the sheet comes in from the right and leaves the scene its full height */
.omu-root.omu-rsheet .omu-panel{left:auto;right:0;top:0;bottom:0;width:calc(330px + var(--omu-sr));max-width:60%;max-height:none;margin:0;border-radius:18px 0 0 18px;border-right:0;padding:var(--omu-st) var(--omu-sr) var(--omu-sb) 0;transform:translateX(calc(100% + 30px))}
.omu-root.omu-rsheet .omu-grab{left:6px;top:50%;width:4px;height:36px;margin:-18px 0 0}
.omu-root.omu-rsheet .omu-phead{padding-top:6px}

/* panel sections */
.omu-sec{padding-top:18px}
.omu-lab{display:flex;align-items:center;gap:10px;margin-bottom:10px;font-size:11px;line-height:16px;letter-spacing:.32em;color:var(--omu-t3)}
.omu-rule{flex:1;height:1px;background:var(--omu-ln)}
.omu-read{letter-spacing:.06em;color:var(--omu-t2);font-variant-numeric:tabular-nums;white-space:nowrap}
.omu-read b{font-weight:500;color:var(--omu-t1)}
.omu-btn{display:inline-flex;align-items:center;justify-content:center;gap:6px;min-width:0;height:30px;padding:0 12px;border-radius:9px;border:1px solid var(--omu-ln);background:rgba(255,244,226,.045);color:var(--omu-t2);font-size:12.5px;letter-spacing:.06em;white-space:nowrap;transition:background .15s,color .15s,border-color .15s}
.omu-btn:hover{background:rgba(255,244,226,.1);color:var(--omu-t1)}
.omu-btn[aria-pressed="true"]{background:rgba(255,244,226,.15);border-color:var(--omu-ln2);color:var(--omu-t1)}
.omu-pill{border-radius:999px}
.omu-touch .omu-btn{height:44px}
.omu-maps{display:flex;flex-direction:column;gap:3px;margin:0 -7px}
.omu-map{display:grid;grid-template-columns:62px minmax(0,1fr) auto;align-items:center;gap:11px;width:100%;padding:5px 9px 5px 5px;border-radius:11px;border:1px solid transparent;text-align:left;color:var(--omu-t2);transition:background .15s,border-color .15s}
.omu-map:hover{background:rgba(255,244,226,.06)}
.omu-map[aria-current="true"]{background:var(--omu-acs);border-color:var(--omu-ac2)}
.omu-thumb{width:62px;height:40px;border-radius:7px;background-color:#27343e;background-position:center;background-size:cover;background-repeat:no-repeat;box-shadow:inset 0 0 0 1px rgba(255,255,255,.08)}
.omu-mtext{display:flex;flex-direction:column;gap:1px;min-width:0}
.omu-mt{display:flex;align-items:center;gap:7px;min-width:0;font-size:13px;color:var(--omu-t1);letter-spacing:.06em}
.omu-ms{display:-webkit-box;-webkit-box-orient:vertical;-webkit-line-clamp:2;line-clamp:2;overflow:hidden;font-size:11px;line-height:1.4;color:var(--omu-t3)}
.omu-badge{flex:none;padding:0 6px;border-radius:999px;border:1px solid var(--omu-ln2);font-size:10px;line-height:16px;font-weight:400;color:var(--omu-t2);letter-spacing:.1em}
.omu-th+.omu-badge{font-size:10.5px}
.omu-cur{font-size:11px;color:var(--omu-ac);letter-spacing:.14em;white-space:nowrap}
.omu-root[data-omu-layout="sheet"] .omu-maps{flex-direction:row;gap:8px;margin:0 -16px;padding:0 16px 4px;overflow-x:auto;overscroll-behavior-x:contain;scrollbar-width:none;touch-action:pan-x pan-y}
.omu-root[data-omu-layout="sheet"] .omu-maps::-webkit-scrollbar{display:none}
.omu-root[data-omu-layout="sheet"] .omu-map{position:relative;flex:none;display:flex;flex-direction:column;align-items:stretch;gap:7px;width:148px;padding:5px 5px 8px}
.omu-root[data-omu-layout="sheet"] .omu-thumb{width:100%;height:78px}
.omu-root[data-omu-layout="sheet"] .omu-mtext{padding:0 4px}
.omu-root[data-omu-layout="sheet"] .omu-cur{position:absolute;right:10px;top:10px;padding:0 7px;border-radius:999px;background:rgba(12,19,26,.8);line-height:18px}
.omu-map.omu-busy{opacity:.7}
.omu-vps{display:flex;flex-wrap:wrap;gap:6px}
.omu-empty{font-size:12px;color:var(--omu-t3)}
.omu-grid4,.omu-grid3{display:grid;gap:6px}
.omu-grid4{grid-template-columns:repeat(4,minmax(0,1fr))}
.omu-grid3{grid-template-columns:repeat(3,minmax(0,1fr))}
.omu-grid4 .omu-btn,.omu-grid3 .omu-btn{padding:0 4px}
.omu-seg{display:grid;grid-auto-flow:column;grid-auto-columns:minmax(0,1fr);gap:2px;padding:2px;border-radius:10px;background:rgba(3,7,10,.22);border:1px solid var(--omu-ln)}
.omu-seg.omu-seg3{grid-auto-flow:row;grid-template-columns:repeat(3,minmax(0,1fr))}
.omu-seg>button{min-width:0;height:28px;padding:0 2px;border-radius:8px;color:var(--omu-t2);font-size:12.5px;letter-spacing:.04em;white-space:nowrap;transition:background .15s,color .15s,box-shadow .15s}
.omu-seg>button:hover{color:var(--omu-t1);background:rgba(255,244,226,.06)}
.omu-seg>button[aria-pressed="true"]{background:rgba(255,244,226,.16);color:var(--omu-t1);box-shadow:inset 0 0 0 1px rgba(255,244,226,.13),0 1px 3px rgba(0,0,0,.3)}
.omu-touch .omu-seg>button{height:44px}
.omu-clock{display:flex;align-items:center;gap:10px;margin:-1px 0 8px}
.omu-clock b{font-size:25px;line-height:1;font-weight:300;letter-spacing:.03em;color:var(--omu-t1);font-variant-numeric:tabular-nums}
.omu-clock span{font-size:12px;letter-spacing:.16em;color:var(--omu-t2)}
.omu-flow{margin-left:auto;padding:0 11px 0 9px}
.omu-flow[aria-pressed="true"]{color:var(--omu-ac);border-color:var(--omu-ac4);background:var(--omu-acs)}
.omu-range{--p:50%;-webkit-appearance:none;appearance:none;display:block;width:100%;height:22px;margin:0;padding:0;background:transparent;cursor:pointer;touch-action:pan-y}
.omu-range::-webkit-slider-runnable-track{height:4px;border-radius:4px;background:linear-gradient(90deg,var(--omu-ac) 0 var(--p),rgba(255,244,226,.16) var(--p) 100%)}
.omu-range::-moz-range-track{height:4px;border-radius:4px;background:rgba(255,244,226,.16)}
.omu-range::-moz-range-progress{height:4px;border-radius:4px;background:var(--omu-ac)}
.omu-range::-webkit-slider-thumb{-webkit-appearance:none;appearance:none;width:14px;height:14px;margin-top:-5px;border:0;border-radius:50%;background:#f7f3ec;box-shadow:0 0 0 3px var(--omu-ac2),0 1px 4px rgba(0,0,0,.45)}
.omu-range::-moz-range-thumb{width:14px;height:14px;border:0;border-radius:50%;background:#f7f3ec;box-shadow:0 0 0 3px var(--omu-ac2),0 1px 4px rgba(0,0,0,.45)}
.omu-root .omu-range:focus-visible{outline:none}
.omu-range:focus-visible::-webkit-slider-thumb{box-shadow:0 0 0 3px var(--omu-ac),0 1px 4px rgba(0,0,0,.45)}
.omu-range:focus-visible::-moz-range-thumb{box-shadow:0 0 0 3px var(--omu-ac),0 1px 4px rgba(0,0,0,.45)}
.omu-sky::-webkit-slider-runnable-track{height:6px;border-radius:6px;background:${SKY_TRACK};box-shadow:inset 0 0 0 1px rgba(255,255,255,.08)}
.omu-sky::-webkit-slider-thumb{margin-top:-4px;box-shadow:0 0 0 3px rgba(9,14,19,.45),0 1px 4px rgba(0,0,0,.5)}
.omu-sky::-moz-range-track{height:6px;border-radius:6px;background:${SKY_TRACK}}
.omu-sky::-moz-range-progress{background:transparent}
.omu-sky::-moz-range-thumb{box-shadow:0 0 0 3px rgba(9,14,19,.45),0 1px 4px rgba(0,0,0,.5)}
.omu-touch .omu-range{height:44px}
.omu-touch .omu-range::-webkit-slider-thumb{width:24px;height:24px;margin-top:-10px}
.omu-touch .omu-range::-moz-range-thumb{width:24px;height:24px}
.omu-touch .omu-sky::-webkit-slider-thumb{margin-top:-9px}
.omu-scale{position:relative;height:14px;margin:2px 7px 0;font-size:10px;line-height:14px;color:var(--omu-t3);font-variant-numeric:tabular-nums}
.omu-scale span{position:absolute;top:0;transform:translateX(-50%)}
.omu-scale span:nth-child(1){left:0}.omu-scale span:nth-child(2){left:25%}.omu-scale span:nth-child(3){left:50%}.omu-scale span:nth-child(4){left:75%}.omu-scale span:nth-child(5){left:100%}
.omu-quick{margin-top:12px}
.omu-row{display:flex;align-items:baseline;justify-content:space-between;gap:10px;margin:14px 0 2px;font-size:12px;color:var(--omu-t2);letter-spacing:.06em}
.omu-row.omu-row-first{margin:0 0 6px}
.omu-actions{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:6px;margin-top:20px;padding-top:14px;border-top:1px solid var(--omu-ln)}
.omu-actions .omu-btn{padding:0 6px;gap:5px}

/* touch: H has no key there, so a button hides the interface and this pill brings it back */
.omu-show{position:absolute;z-index:35;right:calc(var(--omu-m) + var(--omu-sr));top:calc(var(--omu-m) + var(--omu-st));height:44px;padding:0 16px;border-radius:999px;color:var(--omu-t1);letter-spacing:.1em;opacity:.55}

/* key hint, toast */
.omu-hint{position:absolute;z-index:5;left:50%;bottom:calc(18px + var(--omu-sb));transform:translateX(-50%);display:flex;align-items:center;max-width:calc(100% - 32px);padding:6px 15px;border-radius:999px;background:rgba(14,22,30,.42);-webkit-backdrop-filter:blur(8px) saturate(1.2);backdrop-filter:blur(8px) saturate(1.2);border:1px solid var(--omu-ln);font-size:12px;line-height:20px;color:var(--omu-t2);white-space:nowrap;overflow:hidden;pointer-events:none;transition:opacity .8s ease,transform .8s ease,visibility 0s}
.omu-hint.omu-out{opacity:0;transform:translate(-50%,8px);visibility:hidden;transition:opacity .8s ease,transform .8s ease,visibility 0s .8s}
.omu-hi{display:inline-flex;align-items:center;gap:4px}
.omu-hi+.omu-hi::before{content:"·";margin:0 6px 0 10px;color:var(--omu-t3)}
.omu-hi .omu-kbd:last-of-type{margin-right:3px}
.omu-kbd{display:inline-grid;place-items:center;min-width:19px;height:19px;padding:0 5px;border-radius:5px;border:1px solid var(--omu-ln2);border-bottom-width:2px;background:rgba(255,244,226,.06);font-size:10.5px;line-height:1;color:var(--omu-t1);letter-spacing:0;font-variant-numeric:tabular-nums}
.omu-gest{display:inline-grid;place-items:center;height:20px;padding:0 7px;border-radius:5px;background:rgba(255,244,226,.09);font-size:11.5px;line-height:1;color:var(--omu-t1);letter-spacing:.04em;white-space:nowrap}
@media (max-width:719.98px){.omu-hint .omu-opt{display:none}}
.omu-root[data-omu-layout="side"].omu-panel-open .omu-hint,.omu-root[data-omu-layout="side"].omu-panel-open:not(.omu-hidden) .omu-toast{left:calc((100% - var(--omu-pw) - 2*var(--omu-m) - var(--omu-sr)) / 2);max-width:calc(100% - var(--omu-pw) - 4*var(--omu-m))}
@media (max-width:1199.98px){.omu-root[data-omu-layout="side"].omu-panel-open .omu-hint .omu-opt{display:none}}
.omu-toast{position:absolute;z-index:65;left:50%;bottom:calc(66px + var(--omu-sb));max-width:calc(100% - 32px);padding:8px 16px;border-radius:18px;background:var(--omu-g2);-webkit-backdrop-filter:blur(10px);backdrop-filter:blur(10px);border:1px solid var(--omu-ln2);box-shadow:0 10px 28px -14px rgba(0,0,0,.6);font-size:12.5px;line-height:18px;letter-spacing:.05em;color:var(--omu-t1);width:max-content;overflow:hidden;text-align:center;pointer-events:none;opacity:0;visibility:hidden;transform:translate(-50%,8px);transition:opacity .2s ease,transform .2s ease,visibility 0s .2s}
.omu-toast.omu-on{opacity:1;visibility:visible;transform:translate(-50%,0);transition:opacity .2s ease,transform .2s ease}
.omu-touch .omu-hint,.omu-touch .omu-toast{max-width:calc(100% - 440px - var(--omu-sl) - var(--omu-sr))}
@media (max-width:679.98px){.omu-touch .omu-hint,.omu-touch .omu-toast{max-width:calc(100% - 360px - var(--omu-sl) - var(--omu-sr))}}
/* upright phones: above the stick and the buttons; on their side the middle of the bottom edge is free */
@media (max-width:559.98px),(max-width:679.98px) and (orientation:portrait){
.omu-touch .omu-hint{bottom:calc(234px + var(--omu-sb));max-width:calc(100% - 32px)}
.omu-touch .omu-toast{bottom:calc(276px + var(--omu-sb));max-width:calc(100% - 32px)}}

/* prestart: the start card owns the screen, the HUD waits */
.omu-prestart .omu-title,.omu-prestart .omu-compass,.omu-prestart .omu-hint{opacity:0;visibility:hidden;transition:none}

/* start card */
.omu-start{position:absolute;inset:0;z-index:30;display:flex;align-items:center;justify-content:center;padding:24px;pointer-events:auto;background:radial-gradient(120% 95% at 50% 50%,rgba(6,10,14,.12),rgba(6,10,14,.5));transition:opacity .45s ease}
.omu-start.omu-fade{opacity:0;pointer-events:none}
.omu-root:not(.omu-panel-open) .omu-start,.omu-root[data-omu-layout="sheet"] .omu-start{padding-top:calc(var(--omu-m) + var(--omu-st) + 48px)}
@media (max-width:679.98px) and (min-height:700px){.omu-touch .omu-start{padding-bottom:calc(232px + var(--omu-sb))}}
.omu-root[data-omu-layout="side"].omu-panel-open .omu-start{padding-right:calc(var(--omu-pw) + 2*var(--omu-m) + var(--omu-sr))}
.omu-scard{width:min(452px,100%);max-height:100%;overflow:auto;padding:26px 28px 24px;background:var(--omu-g2);animation:omu-in .5s cubic-bezier(.2,.8,.2,1) both}
.omu-kick{font-size:11px;letter-spacing:.32em;color:var(--omu-t3)}
.omu-st{margin-top:10px;font-size:34px;line-height:1.15;font-weight:600;letter-spacing:.12em}
.omu-ss{margin-top:6px;font-size:13px;color:var(--omu-t2)}
.omu-keys{display:grid;grid-template-columns:auto minmax(0,1fr) auto minmax(0,1fr);align-items:center;gap:11px 12px;margin:20px 0 22px;padding:16px 0;border-top:1px solid var(--omu-ln);border-bottom:1px solid var(--omu-ln);font-size:12.5px;color:var(--omu-t2)}
.omu-keys dt{display:flex;gap:3px;justify-content:flex-end}
.omu-go{display:flex;align-items:center;justify-content:center;gap:14px;width:100%;height:48px;border-radius:12px;background:var(--omu-ac);color:var(--omu-aci);font-size:15px;font-weight:600;letter-spacing:.3em;box-shadow:0 12px 26px -14px var(--omu-ac7);transition:filter .15s,transform .15s}
.omu-go:hover{filter:brightness(1.06)}
.omu-go:active{transform:translateY(1px)}
.omu-go>span:first-child{padding-left:.3em}
.omu-enter{display:inline-flex;align-items:center;gap:4px;font-size:11px;font-weight:500;letter-spacing:.04em;opacity:.58}
.omu-root .omu-go:focus-visible{outline:2px solid rgba(244,239,230,.62);outline-offset:3px}
.omu-touch .omu-enter{display:none}
.omu-sfoot{margin-top:12px;text-align:center;font-size:11.5px;color:var(--omu-t3);letter-spacing:.06em}

/* help */
.omu-help{position:absolute;inset:0;z-index:45;display:flex;align-items:center;justify-content:center;padding:calc(16px + var(--omu-st)) calc(16px + var(--omu-sr)) calc(16px + var(--omu-sb)) calc(16px + var(--omu-sl));background:rgba(5,9,13,.5);pointer-events:auto}
.omu-hcard{position:relative;width:min(880px,100%);max-height:100%;overflow:auto;overscroll-behavior:contain;padding:20px 26px 22px;background:var(--omu-g2);animation:omu-in .3s cubic-bezier(.2,.8,.2,1) both}
.omu-hhead{display:flex;align-items:center;gap:12px;margin-bottom:18px}
.omu-hhead h2{flex:1;font-size:18px;font-weight:600;letter-spacing:.24em}
.omu-hcols{display:grid;grid-template-columns:minmax(0,1.25fr) minmax(0,1fr) minmax(0,1fr);gap:28px}
.omu-hcol h3{display:flex;align-items:center;gap:10px;margin-bottom:12px;font-size:11px;font-weight:400;letter-spacing:.32em;color:var(--omu-t3)}
.omu-hcol h3::after{content:"";flex:1;height:1px;background:var(--omu-ln)}
.omu-hcol dl{display:grid;grid-template-columns:auto minmax(0,1fr);align-items:center;gap:9px 12px;font-size:12.5px;color:var(--omu-t2)}
.omu-hcol dt{display:flex;flex-wrap:wrap;gap:3px}
.omu-hkb{margin-top:20px;border-top:1px solid var(--omu-ln)}
.omu-hkb>summary{display:flex;align-items:center;height:44px;font-size:12.5px;color:var(--omu-t2);cursor:pointer}
.omu-hkb>summary::before{content:"▸";width:18px;color:var(--omu-t3)}
.omu-hkb[open]>summary::before{content:"▾"}
.omu-hkb>summary::-webkit-details-marker{display:none}
.omu-touch .omu-hcols{grid-template-columns:minmax(0,1fr)}
.omu-touch .omu-hkb .omu-hcols{grid-template-columns:repeat(auto-fit,minmax(240px,1fr))}
.omu-hcard a{color:var(--omu-ac);text-decoration:none}
.omu-hcard a:hover{text-decoration:underline}
.omu-hfoot{margin-top:20px;padding-top:12px;border-top:1px solid var(--omu-ln);font-size:11.5px;color:var(--omu-t3);letter-spacing:.04em}
.omu-sep{color:var(--omu-t3);font-size:11px;padding:0 1px}

/* error */
.omu-error{position:absolute;inset:0;z-index:60;display:flex;align-items:center;justify-content:center;padding:calc(16px + var(--omu-st)) calc(16px + var(--omu-sr)) calc(16px + var(--omu-sb)) calc(16px + var(--omu-sl));background:rgba(6,9,12,.74);-webkit-backdrop-filter:blur(6px);backdrop-filter:blur(6px);pointer-events:auto}
.omu-ecard{display:flex;flex-direction:column;gap:12px;width:min(680px,100%);max-height:100%;padding:22px 24px 20px;background:var(--omu-g2);animation:omu-in .3s cubic-bezier(.2,.8,.2,1) both}
.omu-ecard h2{font-size:20px;font-weight:600;letter-spacing:.24em}
.omu-elead{font-size:12.5px;color:var(--omu-t2)}
.omu-emsg{font-size:14px;line-height:1.55;color:var(--omu-t1);word-break:break-word;-webkit-user-select:text;user-select:text;cursor:text}
.omu-ecard pre{flex:1 1 auto;min-height:56px;max-height:44vh;overflow:auto;padding:12px 14px;border-radius:10px;background:rgba(0,0,0,.34);border:1px solid var(--omu-ln);font:12px/1.55 ui-monospace,SFMono-Regular,Menlo,Consolas,monospace;color:var(--omu-t2);white-space:pre-wrap;word-break:break-word;-webkit-user-select:text;user-select:text;cursor:text}
.omu-eacts{display:flex;flex-wrap:wrap;justify-content:flex-end;gap:8px;margin-top:2px}
.omu-btn.omu-primary{background:var(--omu-ac);border-color:transparent;color:var(--omu-aci);font-weight:600}
.omu-btn.omu-primary:hover{background:var(--omu-ac);color:var(--omu-aci);filter:brightness(1.06)}
.omu-root .omu-primary:focus-visible{outline-color:var(--omu-t1)}

/* 性能信息 (inside the title card), 性能测试 progress pill and result dialog */
.omu-perf{margin-top:10px;padding-top:9px;border-top:1px solid var(--omu-ln);font:11px/1.6 ui-monospace,SFMono-Regular,Menlo,Consolas,monospace;color:var(--omu-t2);white-space:pre;font-variant-numeric:tabular-nums;letter-spacing:0;overflow:hidden;text-overflow:ellipsis}
.omu-note{margin-top:8px;font-size:11.5px;line-height:1.5;color:var(--omu-t3)}
.omu-pgrid{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:6px}
.omu-pgrid .omu-btn{padding:0 4px}
.omu-bench{position:absolute;z-index:6;left:50%;bottom:calc(18px + var(--omu-sb));transform:translateX(-50%);display:flex;align-items:center;gap:10px;max-width:calc(100% - 32px);padding:4px 5px 4px 15px;border-radius:999px;background:rgba(12,19,26,.86);border:1px solid var(--omu-ln2);box-shadow:0 10px 28px -14px rgba(0,0,0,.6);font-size:12.5px;line-height:20px;letter-spacing:.04em;color:var(--omu-t1);white-space:nowrap;pointer-events:auto}
.omu-bench>span{min-width:0;overflow:hidden;text-overflow:ellipsis;font-variant-numeric:tabular-nums}
.omu-bench .omu-btn{flex:none;height:30px;border-radius:999px}
.omu-benching .omu-hint{display:none}
.omu-benching::before{content:"";position:absolute;inset:0;z-index:5;pointer-events:auto;touch-action:none} /* over the scene and the HUD, under the pill: touches would spoil the run */
.omu-touch .omu-bench{max-width:calc(100% - 440px - var(--omu-sl) - var(--omu-sr))}
@media (max-width:679.98px){.omu-touch .omu-bench{max-width:calc(100% - 360px - var(--omu-sl) - var(--omu-sr))}}
@media (max-width:559.98px),(max-width:679.98px) and (orientation:portrait){.omu-touch .omu-bench{bottom:calc(234px + var(--omu-sb));max-width:calc(100% - 32px)}}
.omu-bres{position:absolute;inset:0;z-index:46;display:flex;align-items:center;justify-content:center;padding:calc(16px + var(--omu-st)) calc(16px + var(--omu-sr)) calc(16px + var(--omu-sb)) calc(16px + var(--omu-sl));background:rgba(5,9,13,.6);pointer-events:auto}
.omu-bcard{display:flex;flex-direction:column;gap:12px;width:min(680px,100%);max-height:100%;padding:20px 22px;background:var(--omu-g2);animation:omu-in .3s cubic-bezier(.2,.8,.2,1) both}
.omu-bcard h2{flex:1;font-size:18px;font-weight:600;letter-spacing:.24em}
.omu-bwrap{flex:none;max-height:30vh;overflow:auto;overscroll-behavior:contain}
.omu-btable{width:100%;border-collapse:collapse;font-size:12px;color:var(--omu-t2);font-variant-numeric:tabular-nums;white-space:nowrap}
.omu-btable th,.omu-btable td{padding:5px 6px;text-align:right;border-bottom:1px solid var(--omu-ln)}
.omu-btable th{font-weight:400;color:var(--omu-t3)}
.omu-btable th:first-child,.omu-btable td:first-child{text-align:left;color:var(--omu-t1)}
.omu-bjson{display:block;flex:1 1 auto;width:100%;min-height:96px;max-height:34vh;margin:0;padding:10px 12px;resize:none;border-radius:10px;background:rgba(0,0,0,.34);border:1px solid var(--omu-ln);font:11.5px/1.5 ui-monospace,SFMono-Regular,Menlo,Consolas,monospace;color:var(--omu-t2);-webkit-user-select:text;user-select:text}
.omu-bjson:focus-visible{outline:2px solid var(--omu-ac);outline-offset:1px}

/* lite HUD (phones / the mobile level): no backdrop blur over the moving scene, solid translucent panels */
.omu-lite .omu-glass,.omu-lite .omu-hint,.omu-lite .omu-toast,.omu-lite .omu-error{-webkit-backdrop-filter:none;backdrop-filter:none}
.omu-lite .omu-glass{background:rgba(14,22,30,.8)}
.omu-lite .omu-hint{background:rgba(14,22,30,.74)}
.omu-lite .omu-toast{background:rgba(12,19,26,.9)}
.omu-lite .omu-error{background:rgba(6,9,12,.88)}
.omu-lite .omu-scard,.omu-lite .omu-hcard,.omu-lite .omu-ecard,.omu-lite .omu-bcard,.omu-lite[data-omu-layout="sheet"] .omu-panel{background:rgba(12,19,26,.93)}
.omu-lite .omu-title .omu-cstrip{background:rgba(3,7,10,.2)}
.omu-lite .omu-title .omu-cread{background:none}

${splashCSS('.omu-loading')}

/* compact: narrow (side panels, phones) or short (landscape phones, small frames) viewports */
.omu-compact{--omu-m:12px}
.omu-compact .omu-title{min-width:0;max-width:calc(100% - 2*var(--omu-m) - 92px - var(--omu-sl) - var(--omu-sr));padding:11px 12px 10px;border-radius:13px}
.omu-compact .omu-th{font-size:19px;letter-spacing:.06em}
.omu-compact .omu-sub{font-size:11px}
.omu-compact .omu-modes{gap:5px;margin-top:9px}
.omu-compact .omu-mode{height:27px;padding:0 7px 0 10px;gap:6px;font-size:12px}
.omu-compact .omu-status{gap:3px 10px;margin-top:9px;padding-top:8px;font-size:11px}
.omu-compact .omu-title .omu-compass{margin-top:8px;padding-top:8px}
.omu-compact .omu-gear{height:36px;padding:0 13px 0 11px}
.omu-compact .omu-perf{white-space:pre-wrap;font-size:10.5px}
/* touch targets: 44 px, in every size class */
.omu-root.omu-touch .omu-mode{height:44px;padding:0 14px}
.omu-root.omu-touch .omu-gear{height:44px;padding:0 15px 0 13px}
.omu-touch .omu-x{width:44px;height:44px}
.omu-touch .omu-bench{padding:5px 6px 5px 16px}
.omu-compact .omu-hcols{grid-template-columns:minmax(0,1fr);gap:20px}
.omu-compact .omu-st{font-size:28px}
.omu-compact .omu-scard{padding:22px 20px 20px}
.omu-compact .omu-hcard{padding:18px 18px 20px}
@media (max-width:479.98px){.omu-keys{grid-template-columns:auto minmax(0,1fr)}}
.omu-short .omu-sub{display:none}
.omu-short .omu-start{padding-bottom:12px}
.omu-short .omu-scard{padding:16px 22px 16px}
.omu-short .omu-st{margin-top:6px;font-size:24px}
.omu-short .omu-ss{margin-top:3px;font-size:12px}
.omu-short .omu-keys{gap:6px 12px;margin:12px 0 14px;padding:10px 0}
.omu-short .omu-go{height:42px}
.omu-short .omu-sfoot{display:none}
.omu-short .omu-hcard{padding:14px 18px 16px}
.omu-short .omu-hhead{margin-bottom:10px}
@media (max-width:759.98px){.omu-hcols{grid-template-columns:minmax(0,1fr) minmax(0,1fr)}}

@keyframes omu-in{from{opacity:0;transform:translateY(8px)}}
@media (prefers-reduced-motion:reduce){
.omu-root *,.omu-root *::before,.omu-root *::after{transition-duration:0s!important;transition-delay:0s!important;animation:none!important}}
`;

function injectStyle(doc) {
  if (doc.getElementById('om-ui-style')) return;
  const style = doc.createElement('style');
  style.id = 'om-ui-style';
  style.textContent = CSS;
  (doc.head || doc.documentElement).appendChild(style);
}

// ------------------------------------------------------------------------------------ the UI

let instances = 0;

/**
 * Build the explorer UI inside `root` (the #ui element). See the explorer spec for the contract;
 * extra: ui.dispose().
 *   lite: true   no backdrop blur anywhere (phones: the compositor would re-blur it every frame)
 *   initial.perf: true   the 性能信息 overlay starts visible
 *   handlers (besides the spec's): onPerf(on), onBench('all' | 'current'), onBenchStop()
 *            onModal(open): the start card, help, an error or the bench result owns the input
 *            onReload(): reload the page (default: location.reload())
 *   extra API: start(), setWind(v), setWeather(name), setPerf(data | null), setBench(text | null),
 *            showBenchResult(report), closePanel(), hideLoading({ started }), showError(e, { fatal, actions })
 */
export function createUI({ root, isTouch = false, lite = false, maps = [], initial = {}, handlers = {} } = {}) {
  if (!root || !root.ownerDocument) throw new Error('createUI: a root element is required');
  const doc = root.ownerDocument;
  const win = doc.defaultView;
  injectStyle(doc);
  const uid = `omu${++instances}`;

  const state = {
    mapId: initial.mapId ?? (maps[0] ? maps[0].id : null),
    mode: MODE_LABELS[initial.mode] ? initial.mode : 'walk',
    hour: Number.isFinite(initial.hour) ? initial.hour : 12,
    timeFlow: !!initial.timeFlow,
    weather: initial.weather ?? null,
    particles: initial.particles || 'map',
    quality: initial.quality || 'auto',
    effective: null,
    wind: Number.isFinite(initial.wind) ? initial.wind : 1,
    layout: null,
    panelOpen: false,
    rightSheet: false,
    hidden: false,
    loading: false,
    prestart: false,
    started: false,
    helpOpen: false,
    errorOpen: false,
    perf: !!initial.perf,
    benching: false,
    report: null,
    reportOpen: false,
  };

  // ---------------------------------------------------------------- plumbing
  const cleanups = [];
  const listen = (target, type, fn, opts) => {
    if (!target || !target.addEventListener) return;
    target.addEventListener(type, fn, opts);
    cleanups.push(() => target.removeEventListener(type, fn, opts));
  };
  const report = (e) => {
    // Let main's global error handling see handler failures without breaking the UI's own update.
    if (win && typeof win.reportError === 'function') win.reportError(e);
    else setTimeout(() => { throw e; });
  };
  const call = (name, ...args) => {
    const fn = handlers && handlers[name];
    if (typeof fn !== 'function') return undefined;
    try {
      return fn(...args);
    } catch (e) {
      report(e);
      return undefined;
    }
  };
  const reducedMotion = () => !!(win && win.matchMedia && win.matchMedia('(prefers-reduced-motion: reduce)').matches);

  /** Tiny element builder: h('div', { class, text, html, ...attributes }, ...children). */
  const h = (tag, attrs, ...kids) => {
    const n = doc.createElement(tag);
    if (attrs) {
      for (const [k, v] of Object.entries(attrs)) {
        if (v == null || v === false) continue;
        if (k === 'class') n.className = v;
        else if (k === 'text') n.textContent = v;
        else if (k === 'html') n.innerHTML = v; // static icon markup only
        else n.setAttribute(k, v === true ? '' : String(v));
      }
    }
    for (const c of kids.flat(Infinity)) if (c != null && c !== false) n.append(c);
    return n;
  };
  const icon = (name) => h('span', { class: 'omu-ico', html: ICON[name] });
  const kbd = (t) => h('kbd', { class: 'omu-kbd', text: t });
  const gest = (t) => h('span', { class: 'omu-gest', text: t });
  const button = (attrs, ...kids) => h('button', { type: 'button', ...attrs }, ...kids);
  // A mouse / touch click leaves focus on the button, and Space or the arrow keys would then hit the
  // button instead of the game: drop the focus again. Keyboard activation (detail 0) keeps it.
  const pointerBlur = (e) => {
    if (e && e.detail > 0 && e.currentTarget && e.currentTarget.blur) e.currentTarget.blur();
  };
  const onClick = (el, fn) => listen(el, 'click', (e) => { pointerBlur(e); fn(e); });

  // Write a text node only when its value changed (setStatus runs twice a second).
  const shown = Object.create(null);
  const put = (key, node, text) => {
    if (shown[key] === text) return;
    shown[key] = text;
    node.textContent = text;
  };

  const currentMap = () => maps.find((m) => m.id === state.mapId) || null;
  const cur = currentMap();

  root.classList.add('omu-root');
  if (isTouch) root.classList.add('omu-touch');
  if (lite) root.classList.add('omu-lite');
  const hud = h('div', { class: 'omu-hud' });

  // ---------------------------------------------------------------- title card
  const modeButtons = new Map();
  const modesEl = h('div', { class: 'omu-modes', role: 'group', 'aria-label': '移动模式' });
  for (const [mode, label, key, tip] of MODES) {
    const b = button({ class: 'omu-mode', 'aria-pressed': String(mode === state.mode), title: isTouch ? tip : `${tip}（按 ${key}）` },
      h('span', { text: label }), h('span', { class: 'omu-k', 'aria-hidden': 'true', text: key }));
    onClick(b, () => pickMode(mode));
    modeButtons.set(mode, b);
    modesEl.append(b);
  }
  const sFps = h('b', { class: 'omu-w2', text: '–' });
  const sSpeed = h('b', { class: 'omu-w3', text: '–' });
  const sAlt = h('b', { class: 'omu-w3', text: '–' });
  const sQuality = h('b', { text: '–' });
  const sPos = h('b', { text: '–' });
  const swimTag = h('span', { class: 'omu-swim', text: '游泳中', hidden: true });
  const statusEl = h('div', { class: 'omu-status', role: 'group', 'aria-label': '状态' },
    h('span', null, sFps, ' fps'),
    h('span', null, '速度 ', sSpeed, ' m/s'),
    h('span', null, '海拔 ', sAlt, ' m'),
    h('span', null, '画质 ', sQuality));
  const titleH = h('h1', { class: 'omu-th', text: cur ? cur.title : 'openmap' });
  const titleCard = h('div', { class: 'omu-title omu-glass omu-pe' },
    h('div', { class: 'omu-trow' }, titleH, cur && cur.note ? h('span', { class: 'omu-badge', text: cur.note }) : null, swimTag),
    cur && cur.subtitle ? h('p', { class: 'omu-sub', text: cur.subtitle, title: cur.subtitle }) : null,
    modesEl, statusEl);
  const perfEl = h('div', { class: 'omu-perf', 'aria-label': '性能信息', hidden: true });
  titleCard.append(perfEl);

  // ---------------------------------------------------------------- compass
  const tape = h('div', { class: 'omu-ctape' });
  for (let a = TAPE_FROM; a <= TAPE_FROM + TAPE_SPAN; a += 15) {
    const n = ((a % 360) + 360) % 360;
    const node = n % 90 === 0
      ? h('span', { class: n === 0 ? 'omu-card omu-n' : 'omu-card', text: CARDINALS[n / 90] })
      : h('i', { class: n % 45 === 0 ? 'omu-tick omu-tm' : 'omu-tick' });
    node.style.left = `${(((a - TAPE_FROM) / TAPE_SPAN) * 100).toFixed(4)}%`;
    tape.append(node);
  }
  const cDeg = h('b', { text: '0°' });
  const cName = h('span', { text: '北' });
  const compass = h('div', { class: 'omu-compass', role: 'group', 'aria-label': '指南针' },
    h('div', { class: 'omu-cstrip omu-glass', 'aria-hidden': 'true' }, tape, h('i', { class: 'omu-cmark' })),
    h('div', { class: 'omu-cread omu-glass', 'aria-live': 'off' }, cDeg, cName));
  let headU = 0; // continuous heading shown by the tape (not wrapped, so CSS can animate across north)
  const tapeTo = (u) => {
    tape.style.transform = `translate3d(${((-(u - TAPE_FROM) / TAPE_SPAN) * 100).toFixed(4)}%,0,0)`;
  };
  const shownHeading = () => {
    // The heading the tape shows right now (mid-transition), from its computed transform.
    const m = win.getComputedStyle(tape).transform;
    const parts = m && m !== 'none' ? m.slice(m.indexOf('(') + 1, -1).split(',') : null;
    const tx = parts ? Number(parts[parts.length === 16 ? 12 : 4]) : NaN;
    const w = tape.offsetWidth;
    return Number.isFinite(tx) && w ? (-tx / w) * TAPE_SPAN + TAPE_FROM : headU;
  };
  function setHeading(deg) {
    const d = ((deg % 360) + 360) % 360;
    put('deg', cDeg, `${Math.round(d) % 360}°`);
    put('dname', cName, headingName(d));
    let delta = d - (((headU % 360) + 360) % 360);
    if (delta > 180) delta -= 360;
    else if (delta < -180) delta += 360;
    if (Math.abs(delta) < 0.2) return;
    let next = headU + delta;
    if (next < -170 || next > 530) {
      // Keep the tape within its three turns: jump by whole turns (looks identical), then animate on.
      const shift = Math.floor(next / 360) * 360;
      const now = shownHeading();
      tape.style.transition = 'none';
      tapeTo(now - shift);
      void tape.offsetWidth; // commit the jump before the transition comes back
      tape.style.transition = '';
      next -= shift;
    }
    headU = next;
    tapeTo(next);
  }
  tapeTo(0);

  // ---------------------------------------------------------------- settings panel
  const panelId = `${uid}-panel`;
  const section = (label, readout, ...content) => h('section', { class: 'omu-sec', 'aria-label': label },
    h('div', { class: 'omu-lab' }, h('span', { text: label }), h('i', { class: 'omu-rule' }), readout), ...content);

  /** Segmented control: one pressed button out of options [[value, label]]. */
  const segmented = (label, options, value, onPick, cls = '') => {
    const wrap = h('div', { class: `omu-seg ${cls}`, role: 'group', 'aria-label': label });
    const list = options.map(([v, text]) => {
      const b = button({ 'aria-pressed': String(v === value), text });
      onClick(b, () => onPick(v));
      wrap.append(b);
      return [v, b];
    });
    return { el: wrap, set(v) { for (const [val, b] of list) b.setAttribute('aria-pressed', String(val === v)); } };
  };

  /** Range input with a (visually hidden) label; blurs after pointer use so game keys work again. */
  const slider = ({ key, label, min, max, step, value, cls = '', onInput }) => {
    const id = `${uid}-${key}`;
    const input = h('input', { id, type: 'range', class: `omu-range ${cls}`, min, max, step });
    input.value = String(value);
    const fill = () => input.style.setProperty('--p', `${((Number(input.value) - min) / (max - min)) * 100}%`);
    const ctl = { input, dragging: false, fill, label: h('label', { class: 'omu-vh', for: id, text: label }) };
    listen(input, 'input', () => { fill(); onInput(Number(input.value)); });
    listen(input, 'pointerdown', () => { ctl.dragging = true; });
    const release = () => {
      if (!ctl.dragging) return;
      ctl.dragging = false;
      setTimeout(() => { if (doc.activeElement === input) input.blur(); }, 0);
    };
    listen(input, 'pointerup', release);
    listen(input, 'pointercancel', release);
    listen(input, 'change', release);
    fill();
    return ctl;
  };

  // 地图
  const mapButtons = maps.map((m) => {
    const thumb = h('span', { class: 'omu-thumb', 'aria-hidden': 'true' });
    // keyed by title, like the loading screen and the boot splash, so a map keeps one picture
    thumb.style.backgroundImage = splashBackground(m.thumb, m.title);
    const isCur = m.id === state.mapId;
    const b = button({ class: 'omu-map', 'aria-current': isCur ? 'true' : null, title: m.subtitle ? `${m.title} · ${m.subtitle}` : m.title },
      thumb,
      h('span', { class: 'omu-mtext' },
        h('span', { class: 'omu-mt' }, h('span', { text: m.title }), m.note ? h('span', { class: 'omu-badge', text: m.note }) : null),
        m.subtitle ? h('span', { class: 'omu-ms', text: m.subtitle.replace(/ (k?m)$/, '\u00a0$1') }) : null),
      isCur ? h('span', { class: 'omu-cur', text: '当前' }) : null);
    onClick(b, () => {
      if (m.id === state.mapId) { toast(`当前地图：${m.title}`); return; }
      b.classList.add('omu-busy');
      toast('正在切换…');
      call('onMap', m.id);
    });
    return b;
  });
  const secMap = section('地图', null, h('div', { class: 'omu-maps' }, mapButtons));

  // 视角
  const vpWrap = h('div', { class: 'omu-vps' }, h('p', { class: 'omu-empty', text: '加载地图后显示预设视角' }));
  const secView = section('视角', h('span', { class: 'omu-read', title: '当前位置（x, z），单位：米；北 = −z' }, '位置 ', sPos), vpWrap);

  // 时间
  const clockNum = h('b');
  const clockPhase = h('span');
  const flowIcon = icon('play');
  const flowText = h('span', { text: '播放' });
  const flowBtn = button({ class: 'omu-btn omu-flow', 'aria-pressed': 'false', 'aria-label': '时间流动', title: isTouch ? '时间流动' : '时间流动（T）' }, flowIcon, flowText);
  onClick(flowBtn, () => setFlow(!state.timeFlow, true));
  const hour = slider({ key: 'hour', label: '一天中的时间', min: 0, max: 24, step: 0.1, value: wrapHourOr24(state.hour), cls: 'omu-sky', onInput: (v) => userHour(v, false) });
  const quickButtons = TIME_PRESETS.map(([name, hr]) => {
    const b = button({ class: 'omu-btn', title: formatHour(hr), text: name });
    onClick(b, () => userHour(hr, true));
    return b;
  });
  const secTime = section('时间', null,
    h('div', { class: 'omu-clock' }, clockNum, clockPhase, flowBtn),
    hour.label, hour.input,
    h('div', { class: 'omu-scale', 'aria-hidden': 'true' }, [0, 6, 12, 18, 24].map((v) => h('span', { text: String(v) }))),
    h('div', { class: 'omu-grid4 omu-quick' }, quickButtons));

  // 天气
  const weatherSeg = segmented('天气', WEATHERS, state.weather, (v) => {
    state.weather = v;
    weatherSeg.set(v);
    call('onWeather', v);
  });
  const secWeather = section('天气', null, weatherSeg.el);

  // 氛围
  const particleSeg = segmented('粒子', PARTICLES, state.particles, (v) => {
    state.particles = v;
    particleSeg.set(v);
    call('onParticles', v);
  }, 'omu-seg3');
  const windRead = h('span', { class: 'omu-read' });
  const wind = slider({ key: 'wind', label: '风力', min: 0, max: 3, step: 0.05, value: state.wind, onInput: (v) => {
    state.wind = v;
    renderWind();
    call('onWind', v);
  } });
  const renderWind = () => {
    put('wind', windRead, windName(state.wind));
    wind.input.setAttribute('aria-valuetext', windName(state.wind));
  };
  const secAtmos = section('氛围', null,
    h('div', { class: 'omu-row omu-row-first' }, h('span', { text: '粒子' })),
    particleSeg.el,
    h('div', { class: 'omu-row' }, h('label', { for: wind.input.id, text: '风力' }), windRead),
    wind.input);

  // 画质
  const qualityRead = h('span', { class: 'omu-read' });
  const qualitySeg = segmented('画质', QUALITIES, state.quality, (v) => {
    state.quality = v;
    renderQuality();
    call('onQuality', v);
  }, isTouch ? 'omu-seg3' : '');
  const qualityNote = h('p', { class: 'omu-note' });
  const secQuality = section('画质', qualityRead, qualitySeg.el, qualityNote);

  // 性能
  const perfBtn = button({ class: 'omu-btn', 'aria-pressed': 'false', text: '性能信息', title: '在标题卡里显示帧率、耗时、分辨率' });
  onClick(perfBtn, () => {
    state.perf = !state.perf;
    renderPerf(null);
    call('onPerf', state.perf);
  });
  const benchButton = (kind, text, title) => {
    const b = button({ class: 'omu-btn', text, title });
    onClick(b, () => {
      setPanel(false);
      call('onBench', kind);
    });
    return b;
  };
  const secPerf = section('性能', null,
    h('div', { class: 'omu-pgrid' }, perfBtn, benchButton('current', '测试本图', '沿预设视角自动移动约一分钟'), benchButton('all', '测试全部', '逐张地图各测约一分钟，会多次重新加载页面')),
    h('p', { class: 'omu-note', text: `性能测试沿预设视角自动移动，每张地图约一分钟，结束后给出可复制的结果。测试时请保持页面在前台${isTouch ? '、屏幕常亮' : ''}。` }));

  // 全屏 / 锁定鼠标 / 帮助
  const fsIcon = icon('full');
  const fsText = h('span', { text: '全屏' });
  const fsBtn = button({ class: 'omu-btn', title: isTouch ? '全屏' : '全屏（F）' }, fsIcon, fsText);
  onClick(fsBtn, () => call('onFullscreen'));
  const lockBtn = isTouch ? null : button({ class: 'omu-btn', title: '锁定鼠标：直接移动鼠标环顾，Esc 解锁（L）' }, icon('aim'), h('span', { text: '锁定鼠标' }));
  if (lockBtn) onClick(lockBtn, () => call('onPointerLock'));
  const hideBtn = isTouch ? button({ class: 'omu-btn', text: '隐藏界面' }) : null;
  if (hideBtn) onClick(hideBtn, () => setHidden(true));
  const helpBtn = button({ class: 'omu-btn', title: isTouch ? '帮助' : '帮助（/ 或 F1）' }, icon('help'), h('span', { text: '帮助' }));
  onClick(helpBtn, () => openHelp());
  const actions = h('div', { class: 'omu-actions' }, fsBtn, lockBtn, hideBtn, helpBtn);

  const closeBtn = button({ class: 'omu-x', 'aria-label': '收起设置', title: '收起', html: ICON.close });
  listen(closeBtn, 'click', (e) => setPanel(false, { keyboard: e.detail === 0 }));
  const panelBody = h('div', { class: 'omu-pbody' }, secTime, secWeather, secView, secMap, secAtmos, secQuality, secPerf, actions);
  const panelHead = h('div', { class: 'omu-phead' }, h('span', { class: 'omu-ptitle' }, icon('tune'), h('span', { text: '设置' })), closeBtn);
  const panel = h('div', { id: panelId, class: 'omu-panel omu-glass omu-pe', role: 'region', 'aria-label': '设置' },
    h('i', { class: 'omu-grab', 'aria-hidden': 'true' }), panelHead, panelBody);
  // Swiping the sheet's header toward its edge closes it.
  let drag = null;
  listen(panelHead, 'pointerdown', (e) => {
    if (state.layout !== 'sheet' || closeBtn.contains(e.target)) return;
    drag = { id: e.pointerId, x: e.clientX, y: e.clientY, d: 0 };
    try { panelHead.setPointerCapture(e.pointerId); } catch { /* synthetic events */ }
    panel.classList.add('omu-drag');
  });
  listen(panelHead, 'pointermove', (e) => {
    if (!drag || e.pointerId !== drag.id) return;
    drag.d = Math.max(0, state.rightSheet ? e.clientX - drag.x : e.clientY - drag.y);
    panel.style.transform = `translate${state.rightSheet ? 'X' : 'Y'}(${drag.d}px)`;
  });
  const endDrag = (e) => {
    if (!drag || e.pointerId !== drag.id) return;
    const far = e.type === 'pointerup' && drag.d > 80;
    drag = null;
    panel.classList.remove('omu-drag');
    void panel.offsetWidth; // from where the finger left it, animate
    panel.style.transform = '';
    if (far) setPanel(false);
  };
  listen(panelHead, 'pointerup', endDrag);
  listen(panelHead, 'pointercancel', endDrag);
  const gearBtn = button({ class: 'omu-gear omu-glass omu-pe', 'aria-controls': panelId, 'aria-expanded': 'false', title: '设置' }, icon('tune'), h('span', { text: '设置' }));
  listen(gearBtn, 'click', (e) => setPanel(!state.panelOpen, { keyboard: e.detail === 0 }));
  const scrim = h('div', { class: 'omu-scrim', 'aria-hidden': 'true' });
  listen(scrim, 'click', () => setPanel(false));
  const showBtn = button({ class: 'omu-show omu-glass omu-pe', text: '显示界面', hidden: true });
  listen(showBtn, 'click', () => setHidden(false));

  // ---------------------------------------------------------------- key hint + toast
  const keyOf = (k) => (k[0] === '*' ? gest(k.slice(1)) : kbd(k));
  const hint = h('div', { class: 'omu-hint omu-out', role: 'note' });
  const renderHint = () => {
    // Gestures are plain words here, keys key caps. The touch buttons (跳, 升 ...) label themselves.
    hint.replaceChildren(...modeKeys(state.mode, isTouch).filter((k) => !isTouch || !k.more).map(({ keys, text, more }) => h('span', { class: more ? 'omu-hi omu-opt' : 'omu-hi' },
      keys[0][0] === '*' ? `${keys.map((k) => k.slice(1)).join(' / ')} ${text}` : [keys.map(kbd), text])));
  };
  const toastEl = h('div', { class: 'omu-toast', role: 'status', 'aria-live': 'polite' });
  let toastTimer = 0;
  let hintTimer = 0;
  function toast(text, ms = TOAST_MS) {
    toastEl.textContent = String(text ?? '');
    toastEl.classList.add('omu-on');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => toastEl.classList.remove('omu-on'), ms);
  }
  function showHint(ms = HINT_MS) {
    renderHint();
    hint.classList.remove('omu-out');
    clearTimeout(hintTimer);
    hintTimer = setTimeout(() => hint.classList.add('omu-out'), ms);
  }

  // ---------------------------------------------------------------- start card
  const startTitleId = `${uid}-start-title`;
  const startTitle = h('h2', { id: startTitleId, class: 'omu-st' });
  const startSub = h('p', { class: 'omu-ss' });
  const keyRow = (keys, text) => [h('dt', null, keys), h('dd', { text })];
  const startKeys = h('dl', { class: 'omu-keys' });
  const renderStartKeys = () => startKeys.replaceChildren(...modeKeys(state.mode, isTouch)
    .flatMap(({ keys, text }) => keyRow(keys.map(keyOf), text === '切换模式' ? '步行 / 飞行 / 环绕' : text)));
  const startBtn = button({ class: 'omu-go' }, h('span', { text: '开始漫游' }),
    h('span', { class: 'omu-enter', 'aria-hidden': 'true' }, icon('enter'), 'Enter'));
  listen(startBtn, 'click', () => start());
  const startCard = h('div', { class: 'omu-scard omu-glass', role: 'dialog', 'aria-modal': 'true', 'aria-labelledby': startTitleId },
    h('div', { class: 'omu-kick', text: KICKER }), startTitle, startSub, startKeys, startBtn,
    h('p', { class: 'omu-sfoot', text: isTouch ? '右上角「设置」可切换地图、时间和天气' : '按 / 键查看全部操作 · 右上角可切换地图和天气' }));
  const startLayer = h('div', { class: 'omu-start', hidden: true }, startCard);

  // ---------------------------------------------------------------- help
  const helpTitleId = `${uid}-help-title`;
  const sep = (t) => h('span', { class: 'omu-sep', text: t });
  const HELP_KEYS = [
    ['键盘与鼠标', [
      [[kbd('W'), kbd('A'), kbd('S'), kbd('D')], '前后移动、左右平移'],
      [[kbd('↑'), kbd('↓'), sep('/'), kbd('←'), kbd('→')], '前进后退 / 左右转身'],
      [[gest('拖动鼠标')], '环顾四周（左键或右键）'],
      [[kbd('L')], '锁定鼠标，直接移动鼠标环顾；Esc 解锁'],
      [[kbd('Shift')], '奔跑；飞行时加速'],
      [[kbd('空格')], '跳跃；飞行时上升'],
      [[kbd('E'), sep('/'), kbd('Q'), kbd('C')], '飞行时上升 / 下降'],
      [[gest('滚轮')], '飞行时调速度；环绕时缩放'],
    ]],
    ['界面', [
      [[kbd('1'), kbd('2'), kbd('3')], '步行 / 飞行 / 环绕'],
      [[kbd('T')], '时间流动：开 / 关'],
      [[kbd('['), sep('/'), kbd(']')], '时间后退 / 前进半小时'],
      [[kbd('H')], '隐藏 / 显示界面'],
      [[kbd('F')], '全屏'],
      [[kbd('/'), sep('或'), kbd('F1')], '打开这份说明'],
      [[kbd('Esc')], '关闭说明和设置'],
    ]],
  ];
  const HELP_TOUCH = [
    ['触屏', [
      [[gest('左侧拖动')], '移动（手指下出现摇杆）'],
      [[gest('右侧拖动')], '环顾四周'],
      [[gest('跳'), gest('跑')], '步行：跳跃 / 奔跑开关'],
      [[gest('升'), gest('降'), gest('快')], '飞行：上升 / 下降 / 四倍速开关'],
      [[gest('单指拖动')], '环绕：旋转视角'],
      [[gest('双指')], '环绕：张合缩放，平移移动'],
      [[gest('右上 设置')], '时间、天气、视角、地图、画质；向屏幕边缘轻扫标题栏，或点画面空白处收起'],
    ]],
  ];
  const helpCols = (list) => h('div', { class: 'omu-hcols' }, list.map(([title, rows]) => h('div', { class: 'omu-hcol' },
    h('h3', { text: title }),
    h('dl', null, rows.map(([keys, text]) => [h('dt', null, keys), h('dd', { text })])))));
  const helpClose = button({ class: 'omu-x', 'aria-label': '关闭帮助', title: '关闭（Esc）', html: ICON.close });
  listen(helpClose, 'click', () => closeHelp());
  const helpCard = h('div', { class: 'omu-hcard omu-glass', role: 'dialog', 'aria-modal': 'true', 'aria-labelledby': helpTitleId },
    h('div', { class: 'omu-hhead' }, h('h2', { id: helpTitleId, text: '操作说明' }), helpClose),
    isTouch
      ? [helpCols(HELP_TOUCH), h('details', { class: 'omu-hkb' }, h('summary', { text: '外接键盘' }), helpCols(HELP_KEYS))]
      : helpCols([HELP_KEYS[0], ...HELP_TOUCH, HELP_KEYS[1]]),
    h('p', { class: 'omu-hfoot' },
      `步行贴着地面走，可以下水游泳；飞行可以越过山和水面；环绕围着眼前的一点旋转，拖动转动视角，${isTouch ? '双指' : '滚轮'}缩放。地图边缘之外的远山只是背景。`,
      h('br'), '自由软件（GPL-3.0-or-later）· ', h('a', { href: SOURCE_URL, target: '_blank', rel: 'noopener noreferrer', text: '源代码' })));
  const helpLayer = h('div', { class: 'omu-help', hidden: true }, helpCard);
  listen(helpLayer, 'click', (e) => { if (e.target === helpLayer) closeHelp(); });

  // ---------------------------------------------------------------- loading overlay
  const lBg = h('div', { class: 'omu-l-bg' });
  const lTitle = h('div', { class: 'omu-l-title' });
  const lFill = h('div', { class: 'omu-l-fill' });
  const lBar = h('div', { class: 'omu-l-bar', role: 'progressbar', 'aria-valuemin': '0', 'aria-valuemax': '100', 'aria-valuenow': '0', 'aria-label': '加载进度' }, lFill);
  const lStep = h('span', { class: 'omu-l-step' });
  const lPct = h('span', { class: 'omu-l-pct', text: '0%' });
  const loadingEl = h('div', { class: 'omu-loading', hidden: true, 'aria-busy': 'true' },
    lBg, h('div', { class: 'omu-l-shade' }),
    h('div', { class: 'omu-l-in' }, h('div', { class: 'omu-l-kick', text: KICKER }), lTitle, lBar, h('div', { class: 'omu-l-meta' }, lStep, lPct)));
  let loadingTimer = 0;

  // ---------------------------------------------------------------- error overlay
  const errTitleId = `${uid}-err-title`;
  const errMsgId = `${uid}-err-msg`;
  const errMsg = h('p', { id: errMsgId, class: 'omu-emsg' });
  const errPre = h('pre', { tabindex: '0', 'aria-label': '错误详情' });
  const reloadBtn = button({ class: 'omu-btn omu-primary' }, icon('reload'), h('span', { text: '重新加载' }));
  listen(reloadBtn, 'click', () => {
    if (handlers && typeof handlers.onReload === 'function') { call('onReload'); return; }
    try { win.location.reload(); } catch { /* sandboxed: nothing else to do */ }
  });
  const copyBtn = button({ class: 'omu-btn' }, icon('copy'), h('span', { text: '复制信息' }));
  listen(copyBtn, 'click', () => copyText(errPre.textContent, errPre));
  const errLead = h('p', { class: 'omu-elead' });
  const errActs = h('div', { class: 'omu-eacts' });
  const dismissBtn = button({ class: 'omu-btn', text: '关闭' });
  listen(dismissBtn, 'click', () => {
    state.errorOpen = false;
    errorLayer.hidden = true;
    syncModal();
  });
  const errorLayer = h('div', { class: 'omu-error', hidden: true },
    h('div', { class: 'omu-ecard omu-glass', role: 'alertdialog', 'aria-modal': 'true', 'aria-labelledby': errTitleId, 'aria-describedby': errMsgId },
      h('h2', { id: errTitleId, text: '出错了' }),
      errLead, errMsg, errPre, errActs));
  const errors = [];
  let firstError = '';

  // ---------------------------------------------------------------- bench: progress pill, result dialog
  const benchText = h('span');
  const benchStop = button({ class: 'omu-btn', text: '停止' });
  onClick(benchStop, () => call('onBenchStop'));
  const benchEl = h('div', { class: 'omu-bench', role: 'status', hidden: true }, benchText, benchStop);
  const resTitleId = `${uid}-bench-title`;
  const resLead = h('p', { class: 'omu-elead' });
  const resBody = h('tbody');
  const resJson = h('textarea', { class: 'omu-bjson', readonly: true, spellcheck: 'false', 'aria-label': '测试结果（JSON）' });
  const resCopy = button({ class: 'omu-btn omu-primary' }, icon('copy'), h('span', { text: '复制结果' }));
  listen(resCopy, 'click', () => copyText(resJson.value, resJson));
  const resClose = button({ class: 'omu-btn', text: '关闭' });
  listen(resClose, 'click', () => closeReport());
  const resCard = h('div', { class: 'omu-bcard omu-glass', role: 'dialog', 'aria-modal': 'true', 'aria-labelledby': resTitleId },
    h('h2', { id: resTitleId, text: '性能测试结果' }), resLead,
    h('div', { class: 'omu-bwrap' }, h('table', { class: 'omu-btable' },
      h('thead', null, h('tr', null, ['地图', '帧率', 'p95 ms', 'p99 ms', '超 33 ms', '分辨率'].map((text) => h('th', { text })))), resBody)),
    resJson, h('div', { class: 'omu-eacts' }, resClose, resCopy));
  const resLayer = h('div', { class: 'omu-bres', hidden: true }, resCard);

  // ---------------------------------------------------------------- mount
  hud.append(titleCard, compass, hint, scrim, panel, gearBtn, startLayer, helpLayer);
  root.append(hud, showBtn, benchEl, resLayer, toastEl, loadingEl, errorLayer);

  // Keep wheel / press events that start on the UI away from listeners further up (the canvas gets
  // none of them anyway: it is a sibling). Move / up events pass, so drags crossing the UI go on.
  const stop = (e) => { if (e.target !== root) e.stopPropagation(); };
  for (const type of ['wheel', 'pointerdown', 'mousedown', 'touchstart', 'dblclick', 'contextmenu']) listen(root, type, stop, { passive: true });

  // ---------------------------------------------------------------- behaviour
  let modalShown = false;
  /** Tells main when a dialog starts or stops owning the input. */
  function syncModal() {
    const open = state.prestart || state.helpOpen || state.errorOpen || state.reportOpen;
    if (open === modalShown) return;
    modalShown = open;
    call('onModal', open);
  }
  function applyMode(mode) {
    if (!MODE_LABELS[mode] || mode === state.mode) return;
    state.mode = mode;
    for (const [m, b] of modeButtons) b.setAttribute('aria-pressed', String(m === mode));
    if (state.started && !state.benching) showHint(); // the keys differ per mode
  }
  function pickMode(mode, fromKey = false) {
    if (!MODE_LABELS[mode]) return;
    if (fromKey && state.hidden) toast(`${MODE_LABELS[mode]}模式`);
    if (mode === state.mode) return;
    applyMode(mode);
    call('onMode', mode);
  }

  function wrapHourOr24(hr) {
    return Math.abs(hr - 24) < 1e-9 ? 24 : wrapHour(hr);
  }
  function renderHour() {
    const text = formatHour(state.hour);
    const phase = phaseName(state.hour);
    put('clock', clockNum, text);
    put('phase', clockPhase, phase);
    if (shown.valuetext !== text) {
      shown.valuetext = text;
      hour.input.setAttribute('aria-valuetext', `${text} ${phase}`);
    }
    if (!hour.dragging) {
      const v = Math.round(wrapHourOr24(state.hour) * 10) / 10;
      if (shown.hourValue !== v) {
        shown.hourValue = v;
        hour.input.value = String(v);
        hour.fill();
      }
    }
  }
  function userHour(hr, fromButton) {
    state.hour = hr;
    if (!fromButton) shown.hourValue = Math.round(hr * 10) / 10; // the slider already shows it
    renderHour();
    call('onHour', hr);
  }
  function stepHour(delta) {
    let v = Math.round(wrapHour(state.hour + delta) * 10) / 10;
    if (v >= 24) v = 0;
    userHour(v, true);
    toast(`时间 ${formatHour(v)} · ${phaseName(v)}`);
  }
  function setFlow(on, fromUser) {
    state.timeFlow = !!on;
    flowBtn.setAttribute('aria-pressed', String(state.timeFlow));
    flowIcon.innerHTML = state.timeFlow ? ICON.pause : ICON.play;
    flowText.textContent = state.timeFlow ? '暂停' : '播放';
    if (fromUser) call('onTimeFlow', state.timeFlow);
  }
  function renderQuality() {
    qualitySeg.set(state.quality);
    const eff = state.effective && QUALITY_LABELS[state.effective];
    put('qread', qualityRead, state.quality === 'auto' ? (eff ? `自动 · ${eff}` : '自动') : '');
    put('qnote', qualityNote, isTouch && !['auto', 'mobile'].includes(state.quality)
      ? `${QUALITY_TIPS[state.quality]}。手机上可能较卡，切换时会重新加载页面` : QUALITY_TIPS[state.quality] || '');
  }
  function renderPerf(data) {
    perfBtn.setAttribute('aria-pressed', String(state.perf));
    perfEl.hidden = !state.perf;
    if (state.perf) put('perf', perfEl, formatPerf(data || {}).join('\n'));
  }

  function setPanel(open, { keyboard = false } = {}) {
    const was = state.panelOpen;
    state.panelOpen = !!open;
    root.classList.toggle('omu-panel-open', state.panelOpen);
    gearBtn.setAttribute('aria-expanded', String(state.panelOpen));
    if (state.panelOpen && !was && (keyboard || state.layout === 'sheet')) closeBtn.focus({ preventScroll: true });
    if (!state.panelOpen && was && panel.contains(doc.activeElement)) {
      if (keyboard) gearBtn.focus({ preventScroll: true });
      else doc.activeElement.blur();
    }
  }

  function setHidden(hidden) {
    state.hidden = !!hidden;
    showBtn.hidden = !(isTouch && state.hidden);
    root.classList.toggle('omu-hidden', state.hidden);
    if (state.hidden) {
      closeHelp(false);
      if (state.layout === 'sheet') setPanel(false);
      if (hud.contains(doc.activeElement)) doc.activeElement.blur();
      if (!isTouch) toast('按 H 显示界面', 2000);
    } else {
      clearTimeout(toastTimer);
      toastEl.classList.remove('omu-on');
    }
  }

  let helpReturn = null;
  function openHelp() {
    if (state.helpOpen) return;
    if (state.hidden) setHidden(false);
    state.helpOpen = true;
    helpReturn = doc.activeElement && doc.activeElement !== doc.body ? doc.activeElement : null;
    helpLayer.hidden = false;
    helpCard.scrollTop = 0;
    helpClose.focus({ preventScroll: true });
    syncModal();
  }
  function closeHelp(rehint = true) {
    if (!state.helpOpen) return;
    state.helpOpen = false;
    helpLayer.hidden = true;
    if (helpReturn && helpReturn.isConnected && !state.hidden) helpReturn.focus({ preventScroll: true });
    else if (helpLayer.contains(doc.activeElement)) doc.activeElement.blur();
    helpReturn = null;
    if (rehint && state.started) showHint();
    syncModal();
  }
  function closeReport() {
    if (!state.reportOpen) return;
    state.reportOpen = false;
    resLayer.hidden = true;
    if (resLayer.contains(doc.activeElement)) doc.activeElement.blur();
    syncModal();
  }

  function start() {
    if (!state.prestart) return;
    state.prestart = false;
    state.started = true;
    root.classList.remove('omu-prestart');
    if (startLayer.contains(doc.activeElement)) doc.activeElement.blur();
    if (reducedMotion()) startLayer.hidden = true;
    else {
      startLayer.classList.add('omu-fade');
      setTimeout(() => { if (!state.prestart) startLayer.hidden = true; }, 480);
    }
    showHint();
    syncModal();
    call('onStart'); // still inside the click / key event: main may request pointer lock here
  }

  /** Close the topmost closable thing (bench result, help, settings). */
  function closeTopmost() {
    if (state.reportOpen) { closeReport(); return true; }
    if (state.helpOpen) { closeHelp(); return true; }
    if (state.panelOpen) { setPanel(false, { keyboard: true }); return true; }
    return false;
  }

  /** Copies text; where the clipboard is refused (sandboxed frames) the node showing it gets selected. */
  function copyText(text, node) {
    const fallback = () => {
      let done = false;
      try {
        if (typeof node.select === 'function') { node.focus({ preventScroll: true }); node.select(); }
        else {
          const sel = win.getSelection();
          const range = doc.createRange();
          range.selectNodeContents(node);
          sel.removeAllRanges();
          sel.addRange(range);
        }
        done = doc.execCommand('copy');
      } catch { /* nothing selectable */ }
      toast(done ? '已复制' : '已选中，请手动复制');
    };
    try {
      const p = win.navigator.clipboard && win.navigator.clipboard.writeText(text);
      if (p && typeof p.then === 'function') p.then(() => toast('已复制'), fallback);
      else fallback();
    } catch {
      fallback();
    }
  }

  // ---------------------------------------------------------------- keyboard
  const isEditable = (t) => !!t && (t.isContentEditable || /^(INPUT|SELECT|TEXTAREA)$/.test(t.tagName || ''));
  function onKeyDown(e) {
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    const code = e.code;
    if (state.errorOpen) return; // the error overlay keeps its own buttons only
    if (code === 'Escape') {
      if (!closeTopmost() && state.benching) call('onBenchStop');
      return;
    }
    if (isEditable(e.target) || state.reportOpen) return;
    if (code === 'Enter' || code === 'NumpadEnter') {
      // Enter starts from anywhere except other buttons / links (they handle Enter themselves).
      const t = e.target;
      const own = t && t.closest && t.closest('button, a, [role="button"]');
      if (state.prestart && !state.loading && !state.helpOpen && !own && !e.repeat) {
        e.preventDefault();
        start();
      }
      return;
    }
    const once = !e.repeat;
    // Behind a dialog (start card, help) or during the bench only the dialogs' own keys work.
    if ((modalShown || state.loading || state.benching) && code !== 'Slash' && code !== 'F1') return;
    switch (code) {
      case 'Digit1': case 'Numpad1': if (once) pickMode('walk', true); break;
      case 'Digit2': case 'Numpad2': if (once) pickMode('fly', true); break;
      case 'Digit3': case 'Numpad3': if (once) pickMode('orbit', true); break;
      case 'KeyH': if (once && !state.prestart && !state.loading) setHidden(!state.hidden); break;
      case 'KeyT':
        if (once) {
          setFlow(!state.timeFlow, true);
          toast(state.timeFlow ? '时间流动：开' : '时间流动：关');
        }
        break;
      case 'BracketLeft': stepHour(-0.5); break;
      case 'BracketRight': stepHour(0.5); break;
      case 'KeyF': if (once) call('onFullscreen'); break;
      case 'KeyL': if (once && !state.prestart && !state.loading) call('onPointerLock'); break;
      case 'Slash': case 'F1':
        e.preventDefault(); // Firefox quick find, browser help
        if (once && !state.loading && !state.benching) {
          if (state.helpOpen) closeHelp();
          else openHelp();
        }
        break;
      default: return;
    }
  }
  listen(win, 'keydown', onKeyDown);

  // Tab stays inside an open dialog.
  const trapTab = (container) => (e) => {
    if (e.key !== 'Tab') return;
    const items = [...container.querySelectorAll('button, [href], input, select, textarea, summary, [tabindex]:not([tabindex="-1"])')]
      .filter((n) => !n.disabled && n.getClientRects().length);
    if (!items.length) return;
    const first = items[0];
    const last = items[items.length - 1];
    if (e.shiftKey && doc.activeElement === first) { e.preventDefault(); last.focus(); } else if (!e.shiftKey && doc.activeElement === last) { e.preventDefault(); first.focus(); }
  };
  listen(helpCard, 'keydown', trapTab(helpCard));
  listen(errorLayer, 'keydown', trapTab(errorLayer));
  listen(startCard, 'keydown', trapTab(startCard));
  listen(resCard, 'keydown', trapTab(resCard));

  // ---------------------------------------------------------------- layout
  const mq = (q) => (win.matchMedia ? win.matchMedia(q) : { matches: false });
  const mqNarrow = mq('(max-width: 599.98px)');
  const mqMid = mq('(max-width: 979.98px)');
  const mqShort = mq('(max-height: 539.98px)');
  let noanimFrame = 0;
  function applyLayout(first = false) {
    const layout = isTouch || mqNarrow.matches ? 'sheet' : 'side';
    const changed = layout !== state.layout;
    // No sliding sheets or fades while the layout itself changes.
    root.classList.add('omu-noanim');
    cancelAnimationFrame(noanimFrame);
    noanimFrame = requestAnimationFrame(() => { noanimFrame = requestAnimationFrame(() => root.classList.remove('omu-noanim')); });
    state.layout = layout;
    root.setAttribute('data-omu-layout', layout);
    root.classList.toggle('omu-compact', !!(mqNarrow.matches || mqShort.matches));
    root.classList.toggle('omu-short', !!mqShort.matches);
    state.rightSheet = layout === 'sheet' && !!mqShort.matches && !mqNarrow.matches;
    root.classList.toggle('omu-rsheet', state.rightSheet);
    panel.setAttribute('role', layout === 'sheet' ? 'dialog' : 'region');
    if (layout === 'sheet') panel.setAttribute('aria-modal', 'true');
    else panel.removeAttribute('aria-modal');
    // Below 980 px the compass would collide with the title card: it moves into the card.
    if (mqMid.matches) {
      if (compass.parentNode !== titleCard) titleCard.insertBefore(compass, perfEl);
    } else if (compass.parentNode !== hud) {
      hud.insertBefore(compass, titleCard.nextSibling);
    }
    if (first || changed) setPanel(false);
  }
  for (const m of [mqNarrow, mqMid, mqShort]) {
    if (m.addEventListener) listen(m, 'change', () => applyLayout());
    else if (m.addListener) { const fn = () => applyLayout(); m.addListener(fn); cleanups.push(() => m.removeListener(fn)); }
  }

  const syncFullscreen = () => {
    const on = !!(doc.fullscreenElement || doc.webkitFullscreenElement);
    fsIcon.innerHTML = on ? ICON.unfull : ICON.full;
    fsText.textContent = on ? '退出全屏' : '全屏';
  };
  listen(doc, 'fullscreenchange', syncFullscreen);
  listen(doc, 'webkitfullscreenchange', syncFullscreen);

  // ---------------------------------------------------------------- initial render
  applyLayout(true);
  renderHour();
  setFlow(state.timeFlow, false);
  renderWind();
  renderQuality();
  renderPerf(null);
  syncFullscreen();

  // ---------------------------------------------------------------- overlays API
  function setLoading({ title, step, progress, thumb } = {}) {
    clearTimeout(loadingTimer);
    state.loading = true;
    loadingEl.hidden = false;
    loadingEl.classList.remove('omu-fade');
    if (title != null) put('ltitle', lTitle, String(title));
    if (step != null) put('lstep', lStep, String(step));
    if (progress != null && Number.isFinite(Number(progress))) {
      const p = Math.max(0, Math.min(1, Number(progress)));
      const pct = Math.round(p * 100);
      lFill.style.transform = `scaleX(${p.toFixed(4)})`;
      put('lpct', lPct, `${pct}%`);
      lBar.setAttribute('aria-valuenow', String(pct));
    }
    // undefined keeps the current picture; null asks for the placeholder art.
    if (thumb !== undefined || shown.lbg === undefined) {
      const bg = splashBackground(thumb, title ?? shown.ltitle ?? '');
      if (shown.lbg !== bg) {
        shown.lbg = bg;
        lBg.style.backgroundImage = bg;
      }
    }
  }
  /** started: the page goes straight on (it reloaded itself), no start card follows. */
  function hideLoading({ started = false } = {}) {
    if (!state.loading) return;
    state.loading = false;
    clearTimeout(loadingTimer);
    if (started && !state.started) {
      state.started = true;
      showHint();
    }
    if (reducedMotion()) { loadingEl.hidden = true; return; }
    loadingEl.classList.add('omu-fade');
    loadingTimer = setTimeout(() => { if (!state.loading) loadingEl.hidden = true; }, 480);
  }
  function showStart() {
    state.prestart = true;
    if (state.loading) hideLoading();
    const m = currentMap();
    startTitle.textContent = m ? m.title : '';
    startSub.textContent = m ? m.subtitle || '' : '';
    startSub.hidden = !(m && m.subtitle);
    renderStartKeys();
    root.classList.add('omu-prestart');
    if (state.hidden) setHidden(false);
    clearTimeout(hintTimer);
    hint.classList.add('omu-out');
    startLayer.classList.remove('omu-fade');
    startLayer.hidden = false;
    startBtn.focus({ preventScroll: true });
    syncModal();
  }

  // ---------------------------------------------------------------- API
  return {
    setLoading,
    hideLoading,
    showStart,
    start,
    closePanel() { setPanel(false); },
    setWind(v) {
      if (!Number.isFinite(v)) return;
      state.wind = Math.max(0, Math.min(3, v));
      wind.input.value = String(state.wind);
      wind.fill();
      renderWind();
    },
    setWeather(name) {
      state.weather = name || null;
      weatherSeg.set(state.weather);
    },
    setPerf(data) {
      state.perf = !!data;
      renderPerf(data);
    },
    setBench(text) {
      state.benching = !!text;
      benchEl.hidden = !text;
      root.classList.toggle('omu-benching', state.benching);
      if (text) put('bench', benchText, String(text));
    },
    showBenchResult(rep) {
      const rows = benchRows(rep);
      resBody.replaceChildren(...rows.map((r) => h('tr', null, r.map((text) => h('td', { text })))));
      const o = (rep && rep.overall) || {};
      const f = (v) => (typeof v === 'number' && Number.isFinite(v) ? v.toFixed(1) : '–');
      resLead.textContent = `画质「${qualityLabel(rep && rep.level)}」 · 全程 p95 ${f(o.frameMs?.p95)} ms，${f(o.pctOver33)}% 的帧超过 33 ms`;
      resJson.value = JSON.stringify(rep, null, 1);
      state.reportOpen = true;
      resLayer.hidden = false;
      resCopy.focus({ preventScroll: true });
      syncModal();
    },
    setViewpoints(list) {
      vpWrap.textContent = '';
      const items = Array.isArray(list) ? list : [];
      if (!items.length) {
        vpWrap.append(h('p', { class: 'omu-empty', text: '这张地图没有预设视角' }));
        return;
      }
      items.forEach((v, i) => {
        const name = (v && v.name) || `视角 ${i + 1}`;
        const b = button({ class: 'omu-btn omu-pill', text: name });
        onClick(b, () => {
          call('onViewpoint', i);
          toast(`视角：${name}`);
          if (state.layout === 'sheet') setPanel(false);
        });
        vpWrap.append(b);
      });
    },
    setStatus(s) {
      if (!s || typeof s !== 'object') return;
      // Fields that are missing keep their last value.
      const f = formatStatus(s);
      if ('fps' in s) put('fps', sFps, f.fps);
      if ('speed' in s) put('speed', sSpeed, f.speed);
      if ('altitude' in s) put('alt', sAlt, f.altitude);
      if ('x' in s || 'z' in s) put('pos', sPos, f.position);
      if (s.quality) {
        put('q', sQuality, f.quality);
        if (state.effective !== s.quality) {
          state.effective = s.quality;
          renderQuality();
        }
      }
      const swim = 'swimming' in s ? !!s.swimming : !!shown.swim;
      if (shown.swim !== swim) {
        shown.swim = swim;
        swimTag.hidden = !swim;
      }
      if (s.mode && s.mode !== state.mode) applyMode(s.mode);
      if (typeof s.heading === 'number' && Number.isFinite(s.heading)) setHeading(s.heading);
    },
    setMode(mode) {
      applyMode(mode);
    },
    setHour(hr) {
      if (typeof hr !== 'number' || !Number.isFinite(hr)) return;
      state.hour = hr;
      renderHour();
    },
    setTimeFlow(on) {
      if (!!on !== state.timeFlow) setFlow(on, false);
    },
    setQuality(level, effective) {
      if (level && (QUALITY_LABELS[level])) state.quality = level;
      if (effective && QUALITY_LABELS[effective]) {
        state.effective = effective;
        put('q', sQuality, qualityLabel(effective));
      }
      renderQuality();
    },
    toast,
    /**
     * fatal: there is nothing behind the card to go back to, so it cannot be closed.
     * actions: [{ label, run }] ways on, offered before 重新加载.
     */
    showError(err, { fatal = false, actions: ways = [] } = {}) {
      const { message, detail } = describeError(err);
      errors.push(detail);
      if (errors.length === 1) firstError = message;
      errMsg.textContent = errors.length > 1 ? `${firstError}（另有 ${errors.length - 1} 条）` : message;
      errPre.textContent = errors.join('\n\n— — —\n\n');
      errLead.textContent = fatal ? '这张地图没能打开。可以换一种方式继续，或者把下面的信息复制给开发者。' : '地图或渲染遇到了问题。可以重新加载，或者把下面的信息复制给开发者。';
      errActs.replaceChildren(...[fatal ? null : dismissBtn, copyBtn, ...ways.map(({ label, run }) => {
        const b = button({ class: 'omu-btn', text: label });
        b.addEventListener('click', run);
        return b;
      }), reloadBtn].filter(Boolean));
      if (!state.errorOpen) {
        state.errorOpen = true;
        errorLayer.hidden = false;
        reloadBtn.focus({ preventScroll: true });
        syncModal();
      }
    },
    /** Remove the UI and its listeners (not part of the explorer contract; useful in tests). */
    dispose() {
      for (const fn of cleanups.splice(0)) fn();
      clearTimeout(toastTimer);
      clearTimeout(hintTimer);
      clearTimeout(loadingTimer);
      cancelAnimationFrame(noanimFrame);
      for (const n of [hud, showBtn, benchEl, resLayer, toastEl, loadingEl, errorLayer]) n.remove();
      root.classList.remove('omu-root', 'omu-touch', 'omu-lite', 'omu-compact', 'omu-short', 'omu-rsheet', 'omu-hidden', 'omu-prestart', 'omu-panel-open', 'omu-benching', 'omu-noanim');
      root.removeAttribute('data-omu-layout');
    },
  };
}
