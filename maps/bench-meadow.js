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
  t.hill({ x: 40, z: 20, radius: 160, height: 9 });
  t.erode({ droplets: 6000, strength: 0.5, seed: 3, area: { x: 150, z: -300, radius: 380 } });
  t.rockSlope = 36;
  t.rockStyle = { strata: 0.35, blocks: 0.4 };

  map.colors({ grassA: '#84c843', grassB: '#6cb53d', grassDry: '#a6cc55', rockA: '#c4b189', rockB: '#917c5d', dirt: '#b39a68' });
  map.grass({ height: 0.6, tip: '#c9e77e', bend: 0.2 });

  // Scattered field trees, small groves towards the hills.
  map.scatter('tree.oak', { density: 0.0007, spacing: 26, slope: [0, 16], height: [6, 40], grass: true, scale: [1.0, 1.5], seed: 4 });
  map.forest({ area: { x: -170, z: -40, radius: 90, noise: { scale: 40, amount: 0.7, seed: 2 } }, kind: 'oak', density: 0.8, seed: 5 });
  map.forest({ area: { x: 210, z: -120, radius: 70, noise: { scale: 30, amount: 0.7, seed: 6 } }, kind: 'mixed', density: 0.8, seed: 7 });
  map.scatter('bush.round', { density: 0.004, spacing: 5, cluster: { scale: 60, threshold: 0.55, seed: 3 }, slope: [0, 20], grass: true, seed: 8 });

  // Flower drifts and boulders.
  map.meadow({ area: { x: 20, z: 60, radius: 190 }, flowers: ['flower.daisy', 'flower.wild', 'flower.poppy'], density: 1.6, seed: 2 });
  map.rocks({ density: 0.3, seed: 4 });
  map.place('rock.boulder', { x: -13, z: 96, scale: 3.4, seed: 5, sink: 0.6, rotation: 0.7 });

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
  map.view({ position: [-6, t.heightAt(-6, 104) + 1.5, 104], target: [60, t.heightAt(60, 20) + 6, 20] });
}
