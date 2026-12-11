// Look presets = keyframes of the time-of-day cycle. Every preset has the same shape:
//   hour     time of day this keyframe sits at (0..24); 'overcast' style weather presets omit it
//   sun      key light: colour, intensity, elevation / azimuth in degrees (the moon at night)
//   ambient  hemisphere light: sky colour from above, ground bounce from below, intensity
//   shade    stylisation: tint that shaded areas drift towards, rim light colour and strength
//   sky      dome colours, sun disc colour, star visibility 0..1
//   fog      colour, colour towards the sun, density per metre, height falloff per metre,
//            base height (m), max opacity
//   clouds   coverage 0..1, lit / shaded colours, feature size (m), altitude (m), drift speed
//            (m/s along x and z), strength of the shadows they cast on the ground
//   grade    post-processing: exposure, contrast, saturation, colour tint, bloom strength
export const PRESETS = {
  day: {
    hour: 12,
    sun: { color: '#fff3d6', intensity: 2.5, elevation: 48, azimuth: 135 },
    ambient: { sky: '#cfe8ff', ground: '#8fa36b', intensity: 1.55 },
    shade: { tint: '#8aa2d6', rim: '#ffffff', rimStrength: 0.25 },
    sky: { zenith: '#2a7fdc', horizon: '#bfe3f6', ground: '#9fc7d8', sunDisc: '#fff6dc', stars: 0 },
    fog: { color: '#bfe0f2', sunColor: '#fff1d0', density: 0.0016, heightFalloff: 0.012, base: 0, max: 0.92 },
    clouds: { cover: 0.46, color: '#ffffff', shade: '#9db4d2', scale: 520, altitude: 900, speed: [6, 3], shadow: 0.35 },
    grade: { exposure: 1, contrast: 1, saturation: 1, tint: '#ffffff', bloom: 0.15 },
  },
  morning: {
    hour: 7.5,
    sun: { color: '#ffd9a8', intensity: 2.3, elevation: 18, azimuth: 100 },
    ambient: { sky: '#d5e4ff', ground: '#9a9a70', intensity: 1.35 },
    shade: { tint: '#8f9fd0', rim: '#ffe9c8', rimStrength: 0.35 },
    sky: { zenith: '#4f93d8', horizon: '#ffe3c2', ground: '#c9c0b2', sunDisc: '#fff0cf', stars: 0 },
    fog: { color: '#f3dcc6', sunColor: '#ffd9a0', density: 0.0024, heightFalloff: 0.02, base: 0, max: 0.94 },
    clouds: { cover: 0.42, color: '#fff3e4', shade: '#b9a9c4', scale: 520, altitude: 900, speed: [5, 2], shadow: 0.3 },
    grade: { exposure: 1, contrast: 1, saturation: 1.02, tint: '#fff6ea', bloom: 0.2 },
  },
  sunset: {
    hour: 18.5,
    sun: { color: '#ff9d5c', intensity: 2.4, elevation: 9, azimuth: 250 },
    ambient: { sky: '#c9c6ee', ground: '#8a7a5c', intensity: 1.2 },
    shade: { tint: '#8a83c6', rim: '#ffc890', rimStrength: 0.45 },
    sky: { zenith: '#3d5fa8', horizon: '#ffb37a', ground: '#c08d7a', sunDisc: '#ffd9a0', stars: 0.05 },
    fog: { color: '#f0b58e', sunColor: '#ff9a52', density: 0.0022, heightFalloff: 0.016, base: 0, max: 0.94 },
    clouds: { cover: 0.5, color: '#ffd2a6', shade: '#8f7fb0', scale: 520, altitude: 900, speed: [5, 2], shadow: 0.3 },
    grade: { exposure: 1, contrast: 1.03, saturation: 1.05, tint: '#fff0e0', bloom: 0.3 },
  },
  night: {
    hour: 0,
    sun: { color: '#9fb8ff', intensity: 0.75, elevation: 42, azimuth: 300 },
    ambient: { sky: '#33477e', ground: '#1e2a3a', intensity: 1.1 },
    shade: { tint: '#5a6fb8', rim: '#a9c0ff', rimStrength: 0.3 },
    sky: { zenith: '#0b1535', horizon: '#27407a', ground: '#16233f', sunDisc: '#e8eeff', stars: 1 },
    fog: { color: '#1f3260', sunColor: '#3a5290', density: 0.002, heightFalloff: 0.014, base: 0, max: 0.9 },
    clouds: { cover: 0.35, color: '#5d73a8', shade: '#1c2a4e', scale: 520, altitude: 900, speed: [4, 2], shadow: 0.2 },
    grade: { exposure: 1, contrast: 1.02, saturation: 0.95, tint: '#e6ecff', bloom: 0.35 },
  },
  overcast: {
    sun: { color: '#ffffff', intensity: 1.2, elevation: 55, azimuth: 135 },
    ambient: { sky: '#e6eef5', ground: '#8f987f', intensity: 2.0 },
    shade: { tint: '#a9b4c4', rim: '#ffffff', rimStrength: 0.12 },
    sky: { zenith: '#8fa5b8', horizon: '#d5dde2', ground: '#b5bcc0', sunDisc: '#ffffff', stars: 0 },
    fog: { color: '#cfd8dd', sunColor: '#dde3e6', density: 0.003, heightFalloff: 0.008, base: 0, max: 0.96 },
    clouds: { cover: 0.85, color: '#e9eef2', shade: '#8e9aa6', scale: 620, altitude: 700, speed: [8, 4], shadow: 0.15 },
    grade: { exposure: 1, contrast: 0.97, saturation: 0.9, tint: '#f2f6ff', bloom: 0.1 },
  },
};
