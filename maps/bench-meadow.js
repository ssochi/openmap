// Benchmark scene 1 - "meadow": a sunlit flower meadow with scattered broadleaf trees, a boulder
// in the foreground and pale mesas fading into the haze. Original layout; used to compare the
// renderer against reference pictures of the genre (see docs/benchmark.md).
export const config = { size: 1024, seed: 21 };

export default function build(map) {
  const t = map.terrain;
  t.fill(12);
  t.noise({ amplitude: 7, scale: 320, octaves: 3, seed: 1 });
  t.noise({ amplitude: 1.0, scale: 45, octaves: 3, seed: 2 });
  // Pale table mountains along the north-east, bigger ranges behind them.
  t.plateau({ x: 250, z: -260, radius: 120, height: 70, falloff: 0.35, noise: { scale: 60, amount: 0.6, seed: 3 } });
  t.plateau({ x: 300, z: -300, radius: 60, height: 105, falloff: 0.3, noise: { scale: 30, amount: 0.5, seed: 4 } });
  t.plateau({ x: 60, z: -330, radius: 70, height: 48, falloff: 0.3, noise: { scale: 40, amount: 0.6, seed: 5 } });
  t.mountain({ x: -260, z: -360, radius: 240, height: 150, roughness: 0.5, seed: 6 });
  t.mountain({ x: 420, z: -80, radius: 200, height: 120, roughness: 0.55, seed: 7 });
  // A shallow valley opens in front of the camera: near slope, winding hollow, a knoll with the old tree.
  t.hill({ x: -20, z: 150, radius: 110, height: 17 });
  t.hill({ x: 48, z: 34, radius: 34, height: 7 });
  t.hill({ x: -70, z: 10, radius: 70, height: 10 });
  t.hill({ x: 150, z: 20, radius: 90, height: 15 });
  t.erode({ droplets: 6000, strength: 0.5, seed: 3, area: { x: 150, z: -300, radius: 380 } });
  t.rockSlope = 36;
  t.rockStyle = { strata: 0.35, blocks: 0.4 };

  map.colors({ grassA: '#74ac40', grassB: '#5b9739', grassDry: '#9fb254', rockA: '#c4b189', rockB: '#917c5d', dirt: '#b39a68' });
  map.grass({ height: 0.5, tip: '#bcd27a', bend: 0.24 });
  t.path({ points: [[-30, 128], [-10, 104], [6, 84], [2, 64], [16, 48], [36, 42], [66, 20], [92, -30], [80, -90]], width: 2.4 });

  // Scattered field trees, small groves towards the hills.
  map.scatter('tree.oak', { density: 0.0007, spacing: 26, slope: [0, 16], height: [6, 40], grass: true, scale: [1.0, 1.5], mask: (x, z) => (Math.hypot(x - 20, z - 70) > 48 ? 1 : 0), seed: 4 });
  map.place('tree.elder', { x: 50, z: 32, scale: 1.25, seed: 4 });
  map.place('tree.oak', { x: -26, z: 66, scale: 1.1, seed: 6 });
  map.scatter('tree.sapling', { count: 5, area: { x: 60, z: 40, radius: 18 }, spacing: 6, seed: 3 });
  map.forest({ area: { x: -170, z: -40, radius: 90, noise: { scale: 40, amount: 0.7, seed: 2 } }, kind: 'oak', density: 0.8, seed: 5 });
  map.forest({ area: { x: 210, z: -120, radius: 70, noise: { scale: 30, amount: 0.7, seed: 6 } }, kind: 'mixed', density: 0.8, seed: 7 });
  map.scatter('bush.round', { density: 0.004, spacing: 5, cluster: { scale: 60, threshold: 0.55, seed: 3 }, slope: [0, 20], grass: true, seed: 8 });

  // Flower drifts and boulders.
  map.meadow({ area: { x: 20, z: 60, radius: 190 }, flowers: ['flower.daisy', 'flower.wild'], density: 0.9, seed: 2 });
  // Drifts of one kind each, following the slope on both sides of the path.
  const drift = (cx, cz, dx, dz, w) => (x, z) => {
    const u = (x - cx) * dx + (z - cz) * dz, v = (x - cx) * -dz + (z - cz) * dx + Math.sin(u * 0.3) * 1.6;
    return Math.max(0, 1 - (v / w) ** 2);
  };
  map.scatter('flower.poppy', { area: { x: 6, z: 92, radius: 20 }, density: 3, spacing: 0.32, mask: drift(6, 92, 0.75, -0.66, 3.2), seed: 11 });
  map.scatter('flower.poppy', { area: { x: 30, z: 58, radius: 22 }, density: 2.4, spacing: 0.36, mask: drift(30, 58, 0.9, -0.43, 3.6), seed: 12 });
  map.scatter('flower.daisy', { area: { x: -12, z: 86, radius: 20 }, density: 2.6, spacing: 0.34, mask: drift(-12, 86, 0.5, -0.87, 3.4), seed: 13 });
  map.scatter('flower.lavender', { area: { x: 14, z: 74, radius: 14 }, density: 2, spacing: 0.4, mask: drift(14, 74, 0.7, -0.71, 1.8), seed: 15 });
  map.scatter(['bush.round', 'bush.heather'], { count: 14, area: { x: 44, z: 40, radius: 22 }, spacing: 3, grass: true, seed: 16 });
  map.scatter('flower.bluebell', { area: { x: 48, z: 34, radius: 14 }, density: 0.7, spacing: 0.5, seed: 14 });
  map.rocks({ density: 0.3, seed: 4 });
  map.place('rock.boulder', { x: -9.5, z: 94, scale: 2.1, seed: 5, sink: 0.5, rotation: 0.7 });
  map.place('rock.boulder', { x: -7.4, z: 92, scale: 0.9, seed: 9, sink: 0.3 });

  map.environment({
    time: 11.2,
    fogScale: 1,
    look: {
      fog: { color: '#9cc3e6', sunColor: '#e9efe6', density: 0.0026, heightFalloff: 0.006, max: 0.78 },
      sky: { zenith: '#4d9ae6', horizon: '#d3ecf6' },
      clouds: { cover: 0.4, soft: 0.8, scale: 700 },
    },
  });
  map.horizon({ layers: 3, distance: [1300, 5200], height: [150, 520], seed: 8 });
  map.view({ position: [-8, t.heightAt(-8, 112) + 2.1, 112], target: [34, t.heightAt(50, 32) + 2, 32] });
}
