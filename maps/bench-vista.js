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
  t.mountain({ x: -470, z: -560, radius: 420, height: 300, roughness: 0.5, seed: 5 });
  t.mountain({ x: -80, z: -700, radius: 380, height: 210, roughness: 0.55, seed: 6 });
  t.mountain({ x: 380, z: -610, radius: 400, height: 260, roughness: 0.5, seed: 7 });
  t.mountain({ x: 700, z: -250, radius: 330, height: 200, roughness: 0.5, seed: 8 });
  t.noise({ amplitude: 1.6, scale: 50, octaves: 3, seed: 3 });
  t.crags({ amplitude: 7, scale: 24, seed: 1 });
  t.smooth({ iterations: 1, strength: 0.5 });
  t.rockSlope = 31;
  t.rockStyle = { strata: 0.3, blocks: 0.5 };
  t.snowLine = 250;

  map.colors({ grassA: '#7fc447', grassB: '#63ad3c', grassDry: '#9fc653', rockA: '#d9d6c6', rockB: '#a09c8c', dirt: '#b39a68' });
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
    time: 10.5,
    fogScale: 1,
    look: {
      fog: { color: '#bfdcf0', sunColor: '#eef0e2', density: 0.0019, heightFalloff: 0.0045, max: 0.9 },
      sky: { zenith: '#4d9ae6', horizon: '#cfe8f6' },
      clouds: { cover: 0.42, soft: 0.8, scale: 800 },
    },
  });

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
