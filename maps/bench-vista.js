// Benchmark scene 2 - "vista": a high viewpoint over stepped green table lands with pale cliffs,
// wooded valley floors and ranges fading into blue haze. Original layout (see docs/benchmark.md).
export const config = { size: 1536, resolution: 1025, seed: 33 };

export default function build(map) {
  const t = map.terrain;
  // Broad swells cut into irregular terraces: table lands with cliff edges instead of round hills.
  t.fill(40);
  t.noise({ amplitude: 62, scale: 520, octaves: 3, seed: 4 });
  t.raise(34, { x: -60, z: 560, radius: 260, falloff: 0.8 });          // the high ground we stand on
  t.raise(-26, { x: 40, z: 60, radius: 330, falloff: 0.9 });           // the valley in front of it
  t.terrace({ step: 30, sharpness: 0.88 });
  t.noise({ amplitude: 5, scale: 140, octaves: 3, seed: 2 });
  // Ranges along the far side.
  // Layered ranges: low wooded front hills, the main snow-capped range behind them, a far shoulder in the east.
  t.mountain({ x: -300, z: -340, radius: 300, height: 70, peaks: 4, stretch: 2.4, angle: 0.15, roughness: 0.4, seed: 9 });
  t.mountain({ x: 430, z: -400, radius: 280, height: 60, peaks: 3, stretch: 2.2, angle: -0.3, roughness: 0.4, seed: 10 });
  t.mountain({ x: -430, z: -660, radius: 460, height: 215, peaks: 4, stretch: 1.8, angle: 0.1, roughness: 0.5, seed: 5 });
  t.mountain({ x: 80, z: -720, radius: 420, height: 150, peaks: 3, stretch: 1.6, angle: -0.1, roughness: 0.5, seed: 6 });
  t.mountain({ x: 540, z: -660, radius: 440, height: 185, peaks: 4, stretch: 1.8, angle: -0.35, roughness: 0.5, seed: 7 });
  t.noise({ amplitude: 1.6, scale: 50, octaves: 3, seed: 3 });
  t.crags({ amplitude: 7, scale: 24, seed: 1, area: (x, z) => 1 - Math.min(1, Math.max(0, (t.heightAt(x, z) - 110) / 40)) });
  t.smooth({ iterations: 1, strength: 0.5 });
  t.rockSlope = 39;
  t.rockStyle = { strata: 0.3, blocks: 0.5 };
  t.snowLine = 225;

  map.colors({ grassA: '#7fc447', grassB: '#63ad3c', grassDry: '#9fc653', rockA: '#c2bca9', rockB: '#8f8a7b', dirt: '#b39a68' });
  map.lake({ x: 40, z: 60, radius: 80, depth: 5, irregularity: 0.45, seed: 2 });

  // Woods on the lower ground, lone trees and pines higher up.
  const low = { height: [0, 62], slope: [0, 22] };
  map.forest({ area: { x: 40, z: 120, radius: 420, noise: { scale: 90, amount: 0.9, seed: 1 } }, kind: 'oak', density: 1.1, undergrowth: 0.25, rules: low, seed: 1 });
  map.forest({ area: { x: -320, z: 60, radius: 300, noise: { scale: 80, amount: 0.9, seed: 2 } }, kind: 'mixed', density: 1.0, undergrowth: 0.25, rules: low, seed: 2 });
  map.forest({ area: { x: -100, z: -480, radius: 520, noise: { scale: 90, amount: 0.7, seed: 3 } }, kind: 'pine', density: 0.9, undergrowth: 0.15, rules: { height: [70, 230], slope: [0, 32] }, seed: 3 });
  map.scatter('tree.oak', { density: 0.0005, spacing: 26, slope: [0, 12], height: [62, 140], grass: true, scale: [0.9, 1.4], seed: 4 });
  map.scatter('tree.pine', { count: 8, area: { x: -60, z: 560, radius: 120 }, spacing: 12, slope: [0, 18], seed: 5 });
  map.rocks({ area: { x: -60, z: 560, radius: 200 }, density: 1.2, seed: 1 });
  map.meadow({ area: { x: -60, z: 560, radius: 200 }, density: 1.1, seed: 3 });

  map.environment({
    time: 9.2,
    sun: { elevation: 36, azimuth: 82 },   // side light: every ridge gets a lit and a shaded face
    shadowFar: 1700,                        // mountains shade themselves and the valleys
    fogScale: 1,
    look: {
      // Aerial perspective: the haze is bluer and darker than the horizon sky, so far ranges
      // read as blue silhouettes instead of washing out to white.
      fog: { color: '#7fabdd', sunColor: '#cfe0ea', density: 0.0011, heightFalloff: 0.003, max: 0.74 },
      sky: { zenith: '#4d9ae6', horizon: '#cfe8f6' },
      clouds: { cover: 0.42, soft: 0.8, scale: 800 },
    },
  });

  // Beyond the map: three more ranges, each paler and bluer than the one in front.
  map.horizon({ layers: 3, distance: [1700, 6500], height: [260, 780], snowLine: 620, seed: 3 });

  // Stand on the highest cliff edge of the southern high ground, looking north over the valley.
  let best = null;
  for (let z = 420; z <= 640; z += 6) {
    for (let x = -260; x <= 140; x += 6) {
      const h = t.heightAt(x, z);
      const drop = h - t.heightAt(x + 4, z - 45);
      const flat = t.slopeAt(x, z) < 8 ? 1 : 0;
      const score = flat * (drop + h * 0.3);
      if (!best || score > best.score) best = { x, z, h, score };
    }
  }
  map.view({ position: [best.x, best.h + 1.8, best.z], target: [best.x + 60, best.h - 45, best.z - 400] });
}
