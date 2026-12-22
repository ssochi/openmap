// Benchmark scene 5 - "forest": a clearing in old broadleaf woods on a hazy morning, low sun
// through the canopy, light shafts and dappled ground. Original layout (see docs/benchmark.md).
export const config = { size: 512, seed: 64 };

export default function build(map) {
  const t = map.terrain;
  t.fill(12);
  t.noise({ amplitude: 5, scale: 160, octaves: 3, seed: 2 });
  t.noise({ amplitude: 0.8, scale: 22, octaves: 3, seed: 3 });
  t.hill({ x: 0, z: 0, radius: 60, height: -2 });

  map.colors({ grassA: '#79b545', grassB: '#5a9a3a', grassDry: '#93b651', dirt: '#8a7448', dirtDark: '#6a5636' });
  map.grass({ height: 0.36, density: 18 });

  // Dense woods all around, an irregular glade in the middle. Old giants frame the view, younger trees
  // fill in behind them, and a trodden path leads from the camera into the light.
  const glade = (x, z) => Math.min(1, Math.max(0, (Math.hypot((x - 2) * 0.85, z + 4) - 13) / 8));
  t.path({ points: [[-30, 22], [-17, 9], [-6, 1], [6, -4], [20, -14], [44, -22]], width: 2.2 });
  const view = [-19, 8];
  const heroes = [[-14.5, 12.5, 1.25, 5], [-15.5, -4.5, 1.35, 8], [9, -17, 1.5, 3], [21, -5, 1.25, 11], [-4, -19, 1.15, 7]];
  for (const [x, z, scale, seed] of heroes) map.place('tree.elder', { x, z, scale, seed, rotation: seed });
  const free = (x, z) => heroes.every(([hx, hz]) => Math.hypot(x - hx, z - hz) > 8) && Math.hypot(x - view[0], z - view[1]) > 5;
  const woods = (x, z) => (free(x, z) ? glade(x, z) : 0);
  map.forest({ area: { x: 0, z: 0, radius: 240 }, kind: 'oak', density: 1.9, undergrowth: 1.5, floor: 0.5, rules: { mask: woods }, seed: 1 });
  map.scatter('tree.sapling', { count: 26, area: { x: 0, z: 0, radius: 46 }, mask: woods, spacing: 4, seed: 9 });
  map.scatter('tree.dead', { count: 3, area: { x: 0, z: 0, radius: 60 }, mask: woods, spacing: 20, seed: 2 });
  // Undergrowth gathers around the trunks and thins out towards the middle of the glade.
  const edge = (x, z) => 0.12 + 0.88 * glade(x * 1.25, z * 1.25);
  map.scatter(['fern', 'plant.broadleaf'], { area: { x: 0, z: 0, radius: 40 }, density: 0.22, spacing: 0.9, mask: edge, seed: 3 });
  for (const [x, z, scale, seed] of heroes) map.scatter(['fern', 'mushroom.brown', 'plant.broadleaf'], { count: 14, area: { x, z, radius: 3.6 * scale }, spacing: 0.7, seed: 20 + seed });
  map.scatter(['mushroom.red', 'mushroom.brown'], { area: { x: 0, z: 0, radius: 30 }, density: 0.02, spacing: 1, seed: 4 });
  map.scatter(['flower.daisy', 'flower.bluebell'], { area: { x: 4, z: -4, radius: 13 }, density: 0.25, spacing: 0.6, seed: 6 });
  map.place('rock.mossy', { x: 4, z: -8.5, scale: 1.5, seed: 2, sink: 0.4 });
  map.place('rock.mossy', { x: 6.4, z: -7.2, scale: 0.7, seed: 5, sink: 0.3 });
  map.place('rock.slab', { x: -7, z: -6, scale: 1.2, seed: 3, sink: 0.15 });
  map.place('log.fallen', { x: 12, z: -10, rotation: 0.6, scale: 1.2, seed: 2 });
  map.lightShafts({ area: { x: 5, z: -7, radius: 15 }, count: 12, strength: 0.6, seed: 3 });
  map.lightShafts({ area: { x: 30, z: -22, radius: 22 }, count: 10, length: [16, 26], width: [2, 5], strength: 0.55, seed: 4 });

  map.environment({
    time: 8.6,
    fogScale: 1,
    particles: 'motes',
    look: {
      fog: { color: '#b9d6ac', sunColor: '#eef0bd', density: 0.013, heightFalloff: 0.02, max: 0.85 },
      ambient: { sky: '#d3e6c0', ground: '#93a472', intensity: 1.5 },
      shade: { tint: '#7fa383' },
      clouds: { cover: 0.2, soft: 0.8 },
    },
  });
  map.post({ shafts: 1.2, bloom: 1.4 });
  // From under the trees along the path towards the low morning sun (east-south-east).
  map.view({ position: [view[0], t.heightAt(...view) + 1.6, view[1]], target: [10, t.heightAt(10, -8) + 4.2, -8] });
}
