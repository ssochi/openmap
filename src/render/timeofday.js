// Time of day: blends the look presets (presets.js) that carry an `hour` into a continuous
// 24 h cycle, with a sun arc across the sky and the moon as key light at night.
// Pure JS (no three.js) so it can be unit-tested in Node.
import { PRESETS } from './presets.js';

const clamp01 = (x) => Math.min(1, Math.max(0, x));
const smooth = (a, b, x) => {
  const t = clamp01((x - a) / (b - a));
  return t * t * (3 - 2 * t);
};
const wrap24 = (h) => ((h % 24) + 24) % 24;

// --------------------------------------------------------------- colours (sRGB hex <-> linear)

const toLin = (c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
const toSrgb = (c) => (c <= 0.0031308 ? c * 12.92 : 1.055 * c ** (1 / 2.4) - 0.055);
const isHex = (v) => typeof v === 'string' && /^#[0-9a-f]{6}$/i.test(v);

export function hexToLinear(hex) {
  const n = parseInt(hex.slice(1), 16);
  return [toLin(((n >> 16) & 255) / 255), toLin(((n >> 8) & 255) / 255), toLin((n & 255) / 255)];
}

export function linearToHex([r, g, b]) {
  const c = (v) => Math.round(clamp01(toSrgb(clamp01(v))) * 255).toString(16).padStart(2, '0');
  return `#${c(r)}${c(g)}${c(b)}`;
}

/** Colour blend in linear light (what the GPU sees), returned as sRGB hex. */
export function lerpHex(a, b, t) {
  const A = hexToLinear(a), B = hexToLinear(b);
  return linearToHex([A[0] + (B[0] - A[0]) * t, A[1] + (B[1] - A[1]) * t, A[2] + (B[2] - A[2]) * t]);
}

/**
 * Deep blend of two look presets: numbers lerp, '#rrggbb' colours lerp in linear light,
 * arrays and objects recurse; anything else switches at t = 0.5. Keys missing on one side are kept.
 */
export function lerpLook(a, b, t) {
  if (a === undefined) return b;
  if (b === undefined) return a;
  if (typeof a === 'number' && typeof b === 'number') return a + (b - a) * t;
  if (isHex(a) && isHex(b)) return t <= 0 ? a : t >= 1 ? b : lerpHex(a, b, t);
  if (Array.isArray(a) && Array.isArray(b)) return a.map((v, i) => lerpLook(v, b[i], t));
  if (a && b && typeof a === 'object' && typeof b === 'object') {
    const out = {};
    for (const k of new Set([...Object.keys(a), ...Object.keys(b)])) out[k] = lerpLook(a[k], b[k], t);
    return out;
  }
  return t < 0.5 ? a : b;
}

export const clonePreset = (p) => JSON.parse(JSON.stringify(p));

// ------------------------------------------------------------------ keyframes and the sun path

const isNight = (p) => (p.sky?.stars ?? 0) >= 0.5;
const SUN_BELOW = 6; // degrees below the horizon the sun has reached at the first night keyframe
const SUN_TWILIGHT = 1.5; // hours between sunrise and the first day keyframe (and last keyframe and sunset)

/** Presets that sit on the clock, sorted by hour: [{ name, hour, look }]. */
export function keyframes(presets = PRESETS) {
  return Object.entries(presets)
    .filter(([, p]) => typeof p.hour === 'number')
    .map(([name, p]) => ({ name, hour: wrap24(p.hour), look: p }))
    .sort((a, b) => a.hour - b.hour);
}

/**
 * Sun elevation / azimuth (degrees) at a given hour: the day keyframes give points on the arc,
 * extrapolated below the horizon before the first and after the last one.
 */
export function sunAngles(hour, presets = PRESETS) {
  const day = keyframes(presets).filter((k) => !isNight(k.look));
  if (day.length === 0) return { elevation: 45, azimuth: 135 };
  const pts = day.map((k) => ({ h: k.hour, e: k.look.sun.elevation, a: k.look.sun.azimuth }));
  if (pts.length === 1) pts.unshift({ h: pts[0].h - 6, e: -10, a: pts[0].a - 90 }), pts.push({ h: pts[1].h + 6, e: -10, a: pts[1].a + 90 });
  // Sunrise / sunset: the sun crosses the horizon SUN_TWILIGHT hours before the first and after
  // the last day keyframe (the middle of the dawn / dusk colour blend), then sinks to -12 degrees.
  const first = pts[0], second = pts[1], last = pts[pts.length - 1], prev = pts[pts.length - 2];
  // If night keyframes sit right next to the day ones (dusk, late night), the sun must be
  // SUN_BELOW degrees under the horizon by then, so that their colours meet a moonlit scene.
  const nights = keyframes(presets).filter((k) => isNight(k.look)).map((k) => k.hour);
  const gap = (from, to) => wrap24(to - from) || 24;
  const toNight = nights.length ? Math.min(...nights.map((n) => gap(last.h, n))) : SUN_TWILIGHT * 2;
  const fromNight = nights.length ? Math.min(...nights.map((n) => gap(n, first.h))) : SUN_TWILIGHT * 2;
  const riseRate = Math.max(4, first.e / SUN_TWILIGHT, (first.e + SUN_BELOW) / fromNight);
  const setRate = Math.max(4, last.e / SUN_TWILIGHT, (last.e + SUN_BELOW) / toNight);
  const aRise = (second.a - first.a) / Math.max(0.5, second.h - first.h);
  const aSet = (last.a - prev.a) / Math.max(0.5, last.h - prev.h);
  const dRise = (first.e + 12) / riseRate, dSet = (last.e + 12) / setRate;
  pts.unshift({ h: first.h - dRise, e: -12, a: first.a - aRise * dRise });
  pts.push({ h: last.h + dSet, e: -12, a: last.a + aSet * dSet });
  const h = wrap24(hour);
  const h0 = pts[0].h, h1 = pts[pts.length - 1].h;
  // Hours between the last and the first point (the night) sit below the horizon.
  if (h < h0 || h > h1) {
    const span = h0 + 24 - h1;
    const t = ((h < h0 ? h + 24 : h) - h1) / span;
    return { elevation: -12 - 18 * Math.sin(Math.PI * clamp01(t)), azimuth: lerpAngle(pts[pts.length - 1].a, pts[0].a + 360, t) };
  }
  for (let i = 0; i < pts.length - 1; i++) {
    const p = pts[i], q = pts[i + 1];
    if (h >= p.h && h <= q.h) {
      const t = (h - p.h) / (q.h - p.h);
      // Hermite smoothing of the elevation so the arc has no visible kinks at the keyframes.
      const m0 = i > 0 ? (q.e - pts[i - 1].e) / (q.h - pts[i - 1].h) : (q.e - p.e) / (q.h - p.h);
      const m1 = i + 2 < pts.length ? (pts[i + 2].e - p.e) / (pts[i + 2].h - p.h) : (q.e - p.e) / (q.h - p.h);
      const dt = q.h - p.h, t2 = t * t, t3 = t2 * t;
      const e = (2 * t3 - 3 * t2 + 1) * p.e + (t3 - 2 * t2 + t) * dt * m0 + (-2 * t3 + 3 * t2) * q.e + (t3 - t2) * dt * m1;
      return { elevation: e, azimuth: wrapDeg(p.a + (q.a - p.a) * t) };
    }
  }
  return { elevation: last.e, azimuth: last.a };
}

function lerpAngle(a, b, t) {
  return wrapDeg(a + (b - a) * t);
}
function wrapDeg(a) {
  return ((a % 360) + 360) % 360;
}

/** Moon position: the night keyframe's key light, drifting slowly across the night. */
export function moonAngles(hour, presets = PRESETS) {
  const night = keyframes(presets).find((k) => isNight(k.look));
  const base = night ? night.look.sun : { elevation: 40, azimuth: 300 };
  const h0 = night ? night.hour : 0;
  let rel = wrap24(hour) - h0;
  if (rel > 12) rel -= 24;
  if (rel < -12) rel += 24;
  return { elevation: Math.max(10, base.elevation - Math.abs(rel) * 3), azimuth: wrapDeg(base.azimuth + rel * 9) };
}

// ------------------------------------------------------------------------------ the full look

/** Is the sun the key light at this hour (else the moon)? They change over while neither gives light. */
export const sunIsKey = (hour, presets = PRESETS) => sunAngles(hour, presets).elevation > -4;

/** Hours over which an authored key-light direction gives way to the clock: the sun has a day to fit in, the moon's arc is free. */
const AUTHORED_FADE = { sun: 6, moon: 12 };

/** Hours between two times on the clock, 0..12. */
const hoursApart = (a, b) => {
  const d = Math.abs(wrap24(a - b));
  return Math.min(d, 24 - d);
};

/**
 * How far a key-light direction authored for one hour holds at another, 1..0: fading from that hour on over
 * AUTHORED_FADE, and 0 when the other body (sun / moon) is the key light. null on either side = 1.
 */
export function authoredSunWeight(hour, authored, presets = PRESETS) {
  if (hour === null || authored === null) return 1;
  const sun = sunIsKey(hour, presets);
  if (sun !== sunIsKey(authored, presets)) return 0;
  return 1 - smooth(0, AUTHORED_FADE[sun ? 'sun' : 'moon'], hoursApart(hour, authored));
}

/**
 * Key-light direction { elevation, azimuth } at `hour` for a map whose light was authored at the hour `at`:
 * the clock's own direction plus the authored offset from it, so the light keeps moving at the clock's pace
 * and the offset fades with authoredSunWeight. It never dips below the authored height on the way.
 *   natural   the clock's direction at `hour` (lookAtTime(hour).sun)
 *   authored  { elevation?, azimuth? }
 */
export function authoredSun(natural, authored, hour, at, presets = PRESETS) {
  const w = authoredSunWeight(hour, at, presets);
  const from = hour === null || at === null ? natural : keyAngles(at, presets);
  const elevation = authored.elevation ?? from.elevation, azimuth = authored.azimuth ?? from.azimuth;
  const part = lerpSun(from, { elevation, azimuth }, w);
  return {
    elevation: Math.min(89, Math.max(natural.elevation + part.elevation - from.elevation, Math.min(natural.elevation, elevation))),
    azimuth: wrapDeg(natural.azimuth + part.azimuth - from.azimuth),
  };
}

/** How strongly art-directed colours made for the hour `authored` apply at `hour`: fully within 1.5 h, not from 4 h on. */
export const authoredColorWeight = (hour, authored) => (hour === null || authored === null ? 1 : 1 - smooth(1.5, 4, hoursApart(hour, authored)));

/** Blend two { elevation, azimuth } (degrees); the azimuth takes the shortest way round. */
export function lerpSun(a, b, t) {
  const turn = ((((b.azimuth - a.azimuth) % 360) + 540) % 360) - 180;
  return { elevation: a.elevation + (b.elevation - a.elevation) * t, azimuth: t >= 1 ? b.azimuth : wrapDeg(a.azimuth + turn * t) };
}

const NIGHT_BLEND = 2.5; // hours a dusk / dawn transition takes

/** Direction of the key light at an hour: the sun (kept above the horizon while it still glows), else the moon. */
function keyAngles(hour, presets) {
  if (!sunIsKey(hour, presets)) return moonAngles(hour, presets);
  const { elevation, azimuth } = sunAngles(hour, presets);
  return { elevation: Math.max(elevation, 0.5), azimuth };
}

/**
 * The look at a given hour: a preset-shaped object with `sun` angles from the sun arc
 * (or the moon at night), the key light dimmed through twilight, plus
 *   look.moon = { elevation, azimuth }   and   look.daylight 0..1.
 */
export function lookAtTime(hour, presets = PRESETS) {
  const keys = keyframes(presets);
  const h = wrap24(hour);
  let look;
  if (keys.length === 0) look = clonePreset(presets.day || Object.values(presets)[0]);
  else if (keys.length === 1) look = clonePreset(keys[0].look);
  else {
    let i = keys.length - 1;
    for (let k = 0; k < keys.length; k++) if (keys[k].hour <= h) i = k;
    const a = keys[i], b = keys[(i + 1) % keys.length];
    let span = b.hour - a.hour;
    if (span <= 0) span += 24;
    let dt = h - a.hour;
    if (dt < 0) dt += 24;
    const t = dt / span;
    let w;
    if (isNight(b.look) && !isNight(a.look)) w = smooth(0, Math.min(1, NIGHT_BLEND / span), t); // dusk
    else if (isNight(a.look) && !isNight(b.look)) w = smooth(Math.max(0, 1 - NIGHT_BLEND / span), 1, t); // dawn
    else if (!isNight(a.look) && !isNight(b.look) && Math.abs(a.look.sun.elevation - b.look.sun.elevation) > 5) {
      // Between two day keyframes, blend by sun height: the light stays 'noon' while the sun is high.
      const e = sunAngles(h, presets).elevation;
      w = smooth(0, 1, (e - a.look.sun.elevation) / (b.look.sun.elevation - a.look.sun.elevation));
    } else w = smooth(0, 1, t);
    look = lerpLook(a.look, b.look, w);
  }
  look = clonePreset(look);
  const sun = sunAngles(h, presets);
  const moon = moonAngles(h, presets);
  const sunUp = smooth(-4, 4, sun.elevation);
  const moonUp = smooth(-4, -10, sun.elevation);
  const keyIsSun = sunIsKey(h, presets);
  look.sun = {
    ...look.sun,
    ...keyAngles(h, presets),
    intensity: look.sun.intensity * (keyIsSun ? sunUp : moonUp),
  };
  look.moon = keyIsSun ? { elevation: -sun.elevation, azimuth: wrapDeg(sun.azimuth + 180) } : moon;
  look.daylight = smooth(-6, 8, sun.elevation);
  look.hour = h;
  return look;
}

/**
 * Blend a weather preset (one without `hour`, e.g. overcast) over a look. Cloud cover follows
 * `amount` directly; colours and light only as far as it is day, so night stays night.
 * The key light keeps its direction.
 */
export function applyWeather(look, weather, amount = 1) {
  if (!weather || amount <= 0) return look;
  const day = look.daylight ?? 1;
  const out = lerpLook(look, weather, amount * day);
  out.clouds = lerpLook(look.clouds, weather.clouds, amount);
  out.sun = { ...out.sun, elevation: look.sun.elevation, azimuth: look.sun.azimuth };
  if (look.moon) out.moon = look.moon;
  if (look.hour !== undefined) out.hour = look.hour;
  out.daylight = day;
  return out;
}

/**
 * Old `map.environment({ fogNear, fogFar })` -> fog density. The old default (30 .. 849 m for
 * a 512 m map) corresponds to the presets' densities; the density scales inversely with the
 * distance at which the old linear fog reached 50 %.
 */
export function fogDensityScale(fogNear, fogFar) {
  const mid = ((fogNear ?? 30) + (fogFar ?? 849)) / 2;
  return 439.5 / Math.max(1, mid);
}
