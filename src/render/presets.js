// Look presets = keyframes of the time-of-day cycle. Every preset has the same shape:
//   hour     time of day this keyframe sits at (0..24); weather presets ('overcast', 'misty',
//            'storm') omit it
//   sun      key light: colour, intensity, elevation / azimuth in degrees (the moon at night)
//   ambient  hemisphere light: sky colour from above, ground bounce from below, intensity
//   shade    stylisation: tint that shaded areas drift towards, rim light colour and strength
//   sky      dome colours, sun disc colour (the moon disc at night), star visibility 0..1
//   fog      colour, colour towards the sun, density per metre, height falloff per metre,
//            base height (m), max opacity
//   clouds   coverage 0..1, lit / shaded colours, feature size (m), altitude (m), drift speed
//            (m/s along x and z), strength of the shadows they cast on the ground, optional
//            soft 0..1 (0 = crisp toon cumulus, 1 = soft painterly edges)
//   grade    post-processing: exposure, contrast, saturation, colour tint, bloom strength
//
// Art direction: luminous and airy. Bright sun over soft, slightly grey-tinted shade; haze that
// opens up the distance; saturation held back so greens stay natural. Clear cobalt days with milky horizons,
// peach / gold dawns, magenta-orange sunsets, deep blue moonlit nights that stay readable.
// The key light swaps from moon to sun in the dim minutes around dawn / dusk; those keyframes
// keep it low and weak so the interpolated cycle (presetAtHour) never flashes.
import { Color } from 'three';

export const PRESETS = {
  night: {
    hour: 0,
    sun: { color: '#a8c2ff', intensity: 0.8, elevation: 46, azimuth: 200 },
    ambient: { sky: '#3a628c', ground: '#1f3440', intensity: 1.15 },
    shade: { tint: '#5a80b0', rim: '#a9d0f5', rimStrength: 0.35 },
    sky: { zenith: '#051526', horizon: '#1f4c66', ground: '#0e2430', sunDisc: '#e9f0ff', stars: 1 },
    fog: { color: '#1c4258', sunColor: '#3b6a90', density: 0.0018, heightFalloff: 0.014, base: 0, max: 0.9 },
    clouds: { cover: 0.36, color: '#6f93b0', shade: '#1a3247', scale: 520, altitude: 900, speed: [4, 2], shadow: 0.25 },
    grade: { exposure: 1.05, contrast: 1.04, saturation: 0.95, tint: '#e2eaff', bloom: 0.4 },
  },
  lateNight: {
    hour: 4,
    sun: { color: '#a8c2ff', intensity: 0.65, elevation: 22, azimuth: 245 },
    ambient: { sky: '#3a628c', ground: '#1f3440', intensity: 1.15 },
    shade: { tint: '#5a80b0', rim: '#a9d0f5', rimStrength: 0.35 },
    sky: { zenith: '#07182c', horizon: '#27536c', ground: '#0e2430', sunDisc: '#e9f0ff', stars: 1 },
    fog: { color: '#1c4258', sunColor: '#3b6a90', density: 0.0018, heightFalloff: 0.014, base: 0, max: 0.9 },
    clouds: { cover: 0.36, color: '#6f93b0', shade: '#1a3247', scale: 520, altitude: 900, speed: [4, 2], shadow: 0.25 },
    grade: { exposure: 1.05, contrast: 1.04, saturation: 0.95, tint: '#e2eaff', bloom: 0.4 },
  },
  dawn: {
    hour: 5.5,
    sun: { color: '#ffb48a', intensity: 1.7, elevation: 3, azimuth: 78 },
    ambient: { sky: '#b6b8ec', ground: '#6f6a6a', intensity: 1.15 },
    shade: { tint: '#8f89bc', rim: '#ffc6a0', rimStrength: 0.5 },
    sky: { zenith: '#3b5aa8', horizon: '#ffb99a', ground: '#9b8aa0', sunDisc: '#ffe2c4', stars: 0.25 },
    fog: { color: '#d9b4c4', sunColor: '#ffb27c', density: 0.0028, heightFalloff: 0.022, base: 0, max: 0.95 },
    clouds: { cover: 0.42, color: '#ffc9b0', shade: '#7a6fae', scale: 520, altitude: 900, speed: [4, 2], shadow: 0.36 },
    grade: { exposure: 1, contrast: 1.02, saturation: 0.98, tint: '#fff0ea', bloom: 0.35 },
  },
  morning: {
    hour: 7.5,
    sun: { color: '#ffdcae', intensity: 2.9, elevation: 18, azimuth: 100 },
    ambient: { sky: '#d2e4ff', ground: '#99a070', intensity: 1.2 },
    shade: { tint: '#93a5c4', rim: '#ffe8c4', rimStrength: 0.38 },
    sky: { zenith: '#3f8ae0', horizon: '#ffe6c8', ground: '#c9c0b2', sunDisc: '#fff2d6', stars: 0 },
    fog: { color: '#eedccc', sunColor: '#ffd49a', density: 0.0026, heightFalloff: 0.02, base: 0, max: 0.94 },
    clouds: { cover: 0.42, color: '#fff6ea', shade: '#a9a6cc', scale: 520, altitude: 900, speed: [5, 2], shadow: 0.56 },
    grade: { exposure: 1, contrast: 1, saturation: 0.95, tint: '#fff6ea', bloom: 0.2 },
  },
  day: {
    hour: 12,
    sun: { color: '#fff4da', intensity: 3.25, elevation: 52, azimuth: 150 },
    ambient: { sky: '#cfe8ff', ground: '#a3ad84', intensity: 1.3 },
    shade: { tint: '#96abc4', rim: '#ffffff', rimStrength: 0.25 },
    sky: { zenith: '#1f74e0', horizon: '#bfe4f8', ground: '#9fc7d8', sunDisc: '#fff8e2', stars: 0 },
    fog: { color: '#c6e2ec', sunColor: '#f6f2dc', density: 0.0021, heightFalloff: 0.012, base: 0, max: 0.92 },
    clouds: { cover: 0.44, color: '#ffffff', shade: '#a3b9d8', scale: 520, altitude: 900, speed: [6, 3], shadow: 0.62 },
    grade: { exposure: 1, contrast: 1, saturation: 0.94, tint: '#ffffff', bloom: 0.15 },
  },
  afternoon: {
    hour: 15.5,
    sun: { color: '#fff0cc', intensity: 3.15, elevation: 36, azimuth: 222 },
    ambient: { sky: '#cfe4ff', ground: '#a5a97e', intensity: 1.25 },
    shade: { tint: '#96a7c4', rim: '#fff4dc', rimStrength: 0.28 },
    sky: { zenith: '#2470d6', horizon: '#cde6f2', ground: '#a4c4cf', sunDisc: '#fff4d8', stars: 0 },
    fog: { color: '#c9e2ee', sunColor: '#fbecc8', density: 0.0022, heightFalloff: 0.013, base: 0, max: 0.92 },
    clouds: { cover: 0.5, color: '#fffaf0', shade: '#a2b3d2', scale: 520, altitude: 900, speed: [6, 3], shadow: 0.62 },
    grade: { exposure: 1, contrast: 1.01, saturation: 0.95, tint: '#fffbf2', bloom: 0.17 },
  },
  goldenHour: {
    hour: 17.5,
    sun: { color: '#ffc27a', intensity: 3.0, elevation: 14, azimuth: 248 },
    ambient: { sky: '#cdd2f0', ground: '#93895c', intensity: 1.3 },
    shade: { tint: '#9896be', rim: '#ffd59a', rimStrength: 0.45 },
    sky: { zenith: '#3a6fc4', horizon: '#ffd6a0', ground: '#c4a88a', sunDisc: '#ffe7b8', stars: 0 },
    fog: { color: '#f0d2ae', sunColor: '#ffbe6e', density: 0.0025, heightFalloff: 0.016, base: 0, max: 0.93 },
    clouds: { cover: 0.46, color: '#ffe2b8', shade: '#9b8fbc', scale: 520, altitude: 900, speed: [5, 2], shadow: 0.56 },
    grade: { exposure: 1, contrast: 1.03, saturation: 0.97, tint: '#fff2e0', bloom: 0.28 },
  },
  sunset: {
    hour: 18.5,
    sun: { color: '#ff9659', intensity: 2.35, elevation: 5, azimuth: 258 },
    ambient: { sky: '#c3b9ec', ground: '#86705c', intensity: 1.3 },
    shade: { tint: '#9688ba', rim: '#ffb07a', rimStrength: 0.55 },
    sky: { zenith: '#3a4fa0', horizon: '#ff9c6e', ground: '#b5788a', sunDisc: '#ffd59c', stars: 0.05 },
    fog: { color: '#eaa49a', sunColor: '#ff8a4a', density: 0.0022, heightFalloff: 0.016, base: 0, max: 0.94 },
    clouds: { cover: 0.5, color: '#ffb38e', shade: '#8a6aa8', scale: 520, altitude: 900, speed: [5, 2], shadow: 0.44 },
    grade: { exposure: 1, contrast: 1.04, saturation: 1.0, tint: '#ffeee0', bloom: 0.35 },
  },
  dusk: {
    hour: 19.5,
    sun: { color: '#b49cf0', intensity: 0.85, elevation: 6, azimuth: 110 },
    ambient: { sky: '#6f6cb8', ground: '#3d3650', intensity: 1.15 },
    shade: { tint: '#6c64bc', rim: '#e0a8d8', rimStrength: 0.4 },
    sky: { zenith: '#1c2668', horizon: '#c0729a', ground: '#4a3b62', sunDisc: '#d8d8ff', stars: 0.55 },
    fog: { color: '#7a6198', sunColor: '#9a7ab4', density: 0.002, heightFalloff: 0.015, base: 0, max: 0.92 },
    clouds: { cover: 0.42, color: '#d58fb0', shade: '#43386f', scale: 520, altitude: 900, speed: [4, 2], shadow: 0.28 },
    grade: { exposure: 1.02, contrast: 1.03, saturation: 1.05, tint: '#f2e8ff', bloom: 0.38 },
  },

  nightfall: {
    hour: 21,
    sun: { color: '#a8c2ff', intensity: 0.72, elevation: 26, azimuth: 145 },
    ambient: { sky: '#3a628c', ground: '#1f3440', intensity: 1.15 },
    shade: { tint: '#5a80b0', rim: '#a9d0f5', rimStrength: 0.35 },
    sky: { zenith: '#091a30', horizon: '#2a5270', ground: '#0e2430', sunDisc: '#e9f0ff', stars: 0.9 },
    fog: { color: '#1c4258', sunColor: '#3b6a90', density: 0.0018, heightFalloff: 0.014, base: 0, max: 0.9 },
    clouds: { cover: 0.36, color: '#6f93b0', shade: '#1a3247', scale: 520, altitude: 900, speed: [4, 2], shadow: 0.25 },
    grade: { exposure: 1.05, contrast: 1.04, saturation: 0.95, tint: '#e2eaff', bloom: 0.4 },
  },

  // ---- weather looks (no hour) ------------------------------------------------------------
  overcast: {
    sun: { color: '#f4f6ff', intensity: 0.85, elevation: 55, azimuth: 150 },
    ambient: { sky: '#e2eaf2', ground: '#8f987f', intensity: 2.15 },
    shade: { tint: '#a6b2c6', rim: '#ffffff', rimStrength: 0.12 },
    sky: { zenith: '#8197ad', horizon: '#cfd8de', ground: '#b2babf', sunDisc: '#c6ccd2', stars: 0 },
    fog: { color: '#c9d3da', sunColor: '#d8dfe4', density: 0.003, heightFalloff: 0.008, base: 0, max: 0.96 },
    clouds: { cover: 0.9, color: '#e8edf2', shade: '#8794a4', scale: 620, altitude: 700, speed: [8, 4], shadow: 0.12 },
    grade: { exposure: 1, contrast: 0.97, saturation: 0.9, tint: '#f2f6ff', bloom: 0.1 },
  },
  misty: {
    sun: { color: '#fff0d8', intensity: 1.7, elevation: 14, azimuth: 105 },
    ambient: { sky: '#e0e8f2', ground: '#9aa58a', intensity: 1.7 },
    shade: { tint: '#9eacc8', rim: '#fff4e4', rimStrength: 0.3 },
    sky: { zenith: '#7ea6d4', horizon: '#e8ebe8', ground: '#d4d8d4', sunDisc: '#fff6e4', stars: 0 },
    fog: { color: '#e2e6e6', sunColor: '#fff0d4', density: 0.009, heightFalloff: 0.045, base: 0, max: 0.98 },
    clouds: { cover: 0.3, color: '#ffffff', shade: '#b8c4d4', scale: 560, altitude: 900, speed: [3, 1], shadow: 0.15 },
    grade: { exposure: 1, contrast: 0.95, saturation: 0.92, tint: '#f8f8f4', bloom: 0.3 },
  },
  storm: {
    sun: { color: '#b8c4dc', intensity: 0.55, elevation: 40, azimuth: 200 },
    ambient: { sky: '#7d8ba4', ground: '#434c40', intensity: 1.35 },
    shade: { tint: '#7684a4', rim: '#c8d4ec', rimStrength: 0.15 },
    sky: { zenith: '#3c4656', horizon: '#76808c', ground: '#4f5660', sunDisc: '#9aa2ae', stars: 0 },
    fog: { color: '#6c7682', sunColor: '#7a8592', density: 0.0035, heightFalloff: 0.01, base: 0, max: 0.96 },
    clouds: { cover: 0.97, color: '#9aa4b2', shade: '#3b4350', scale: 480, altitude: 650, speed: [16, 7], shadow: 0.2 },
    grade: { exposure: 0.95, contrast: 1.05, saturation: 0.8, tint: '#e8eef8', bloom: 0.05 },
  },
};

/** The time-of-day keyframes sorted by hour. */
export const KEYFRAMES = Object.entries(PRESETS)
  .filter(([, p]) => typeof p.hour === 'number')
  .sort((a, b) => a[1].hour - b[1].hour)
  .map(([name]) => name);

const _a = new Color(), _b = new Color();
const isColor = (v) => typeof v === 'string' && v[0] === '#';
const lerpAngle = (a, b, t) => {
  const d = ((((b - a) % 360) + 540) % 360) - 180;
  return a + d * t;
};

/**
 * Blend two presets (any keys present in both): colours in linear RGB, numbers linearly,
 * the sun azimuth along the shorter arc. Returns a new preset with hex colours.
 */
export function mixPresets(a, b, t) {
  const out = {};
  for (const key of Object.keys(a)) {
    const va = a[key], vb = b[key];
    if (vb === undefined) { out[key] = va; continue; }
    if (key === 'hour') { out.hour = va + (vb - va) * t; continue; }
    if (isColor(va)) out[key] = `#${_a.set(va).lerp(_b.set(vb), t).getHexString()}`;
    else if (Array.isArray(va)) out[key] = va.map((x, i) => x + (vb[i] - x) * t);
    else if (typeof va === 'number') out[key] = key === 'azimuth' ? lerpAngle(va, vb, t) : va + (vb - va) * t;
    else if (va && typeof va === 'object') out[key] = mixPresets(va, vb, t);
    else out[key] = t < 0.5 ? va : vb;
  }
  return out;
}

/**
 * The look at a time of day (hours, wraps around 24), interpolated between the keyframes.
 * Optional weather: a preset name or object blended on top, e.g. presetAtHour(9, 'overcast', 0.6).
 */
export function presetAtHour(hour, weather = null, amount = 1) {
  const h = ((hour % 24) + 24) % 24;
  const frames = KEYFRAMES.map((n) => PRESETS[n]);
  let i = frames.findIndex((f) => f.hour > h);
  if (i < 0) i = frames.length;
  const a = frames[(i - 1 + frames.length) % frames.length];
  const b = frames[i % frames.length];
  const ha = a.hour, hb = b.hour <= ha ? b.hour + 24 : b.hour;
  const hh = h < ha ? h + 24 : h;
  const t = (hh - ha) / (hb - ha);
  const s = t * t * (3 - 2 * t);
  let p = mixPresets(a, b, s);
  p.hour = h;
  if (weather) {
    const w = typeof weather === 'string' ? PRESETS[weather] : weather;
    // Weather keeps the time of day's sun position and star visibility (scaled by cover).
    const blended = mixPresets(p, { ...w, hour: h, sun: { ...w.sun, elevation: p.sun.elevation, azimuth: p.sun.azimuth } }, amount);
    blended.sky.stars = p.sky.stars * (1 - amount * Math.min(1, w.clouds.cover));
    p = blended;
  }
  return p;
}

/** Resolve a preset name, an hour ("14.5") or a preset object. Unknown names fall back to 'day'. */
export function resolvePreset(value = 'day') {
  if (value && typeof value === 'object') return value;
  if (typeof value === 'number' || (typeof value === 'string' && value.trim() !== '' && !Number.isNaN(Number(value)))) {
    return presetAtHour(Number(value));
  }
  return PRESETS[value] || PRESETS.day;
}
