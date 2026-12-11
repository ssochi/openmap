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

  // Dense woods all around, an irregular clearing in the middle.
  const clearing = (x, z) => Math.min(1, Math.max(0, (Math.hypot(x * 0.8, z) - 16) / 14));
  map.forest({ area: { x: 0, z: 0, radius: 240 }, kind: 'oak', density: 1.6, undergrowth: 1.4, floor: 0.5, rules: { mask: clearing }, seed: 1 });
  map.scatter('tree.dead', { count: 3, area: { x: 0, z: 0, radius: 60 }, mask: clearing, spacing: 20, seed: 2 });
  map.scatter(['fern', 'plant.broadleaf'], { area: { x: 0, z: 0, radius: 40 }, density: 0.09, spacing: 1.2, seed: 3 });
  map.scatter(['mushroom.red', 'mushroom.brown'], { area: { x: 0, z: 0, radius: 30 }, density: 0.02, spacing: 1, seed: 4 });
  map.place('rock.mossy', { x: -6, z: -9, scale: 1.6, seed: 2, sink: 0.4 });
  map.place('rock.slab', { x: 3, z: -4, scale: 1.3, seed: 3, sink: 0.15 });
  map.place('log.fallen', { x: 8, z: -11, rotation: 0.6, scale: 1.2, seed: 2 });

  map.environment({
    time: 8.4,
    fogScale: 1,
    particles: 'motes',
    look: {
      fog: { color: '#b7d8a0', sunColor: '#f4f3b8', density: 0.011, heightFalloff: 0.02, max: 0.82 },
      ambient: { sky: '#cfe8b4', ground: '#7f9a5a', intensity: 1.45 },
      shade: { tint: '#5f9a6a' },
      clouds: { cover: 0.2, soft: 0.8 },
    },
  });
  map.post({ shafts: 1.2, bloom: 1.4 });
  // Look across the clearing towards the low morning sun (east-south-east).
  map.view({ position: [-13, t.heightAt(-13, 3) + 1.5, 3], target: [14, t.heightAt(14, -10) + 5.5, -10] });
}
