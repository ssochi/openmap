// Benchmark scene 4 - "night": tall grass on a hillside under a low moon, teal night air,
// a dark bluff and fireflies. Original layout (see docs/benchmark.md).
export const config = { size: 768, seed: 58 };

export default function build(map) {
  const t = map.terrain;
  t.fill(10);
  t.noise({ amplitude: 14, scale: 300, octaves: 3, seed: 5 });
  t.hill({ x: 0, z: 120, radius: 170, height: 22 });
  t.plateau({ x: -250, z: -60, radius: 120, height: 66, falloff: 0.28, noise: { scale: 50, amount: 0.6, seed: 2 } });
  t.mountain({ x: 220, z: -300, radius: 260, height: 130, roughness: 0.5, seed: 3 });
  t.noise({ amplitude: 1.2, scale: 40, octaves: 3, seed: 3 });
  t.crags({ amplitude: 6, scale: 20, seed: 4 });
  t.rockSlope = 31;

  map.grass({ height: 0.78, density: 24, tip: '#cfe6a0', tipBlend: 0.5 });
  map.forest({ area: { x: 170, z: -60, radius: 120, noise: { scale: 40, amount: 0.8, seed: 1 } }, kind: 'mixed', density: 0.9, seed: 1 });
  map.scatter('tree.oak', { density: 0.0005, spacing: 26, slope: [0, 14], grass: true, scale: [0.9, 1.4], seed: 2 });
  map.meadow({ area: { x: 0, z: 120, radius: 150 }, flowers: ['flower.bluebell', 'flower.daisy'], density: 1.2, seed: 2 });
  map.rocks({ density: 0.4, seed: 1 });

  map.environment({
    time: 22.5,
    fogScale: 1,
    particles: 'fireflies',
    look: {
      sun: { elevation: 9, azimuth: 318 },                         // a low moon in front of the camera
      sky: { zenith: '#06202e', horizon: '#1f5560', ground: '#0d2a30' },
      fog: { color: '#1d4b52', sunColor: '#3f7f86', density: 0.0034, heightFalloff: 0.012 },
      ambient: { sky: '#3a7a84', ground: '#1c3a3a', intensity: 1.2 },
      shade: { tint: '#2f7c86', rim: '#bfe9e0', rimStrength: 0.6 },
      clouds: { cover: 0.25, soft: 0.8 },
    },
  });
  const cx = 30, cz = 190;
  map.view({ position: [cx, t.heightAt(cx, cz) + 1.5, cz], target: [cx - 60, t.heightAt(cx, cz) + 6, cz - 90] });
}
