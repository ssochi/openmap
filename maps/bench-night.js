// Benchmark scene 4 - "night": a lone old tree on a grassy spur in front of a low moon. The spur drops
// into a quiet valley with a pond, a ruined gateway and one small camp fire; dark bluffs and ridges
// close the distance. Original layout (see docs/benchmark.md).
export const config = { size: 768, seed: 58 };

const MOON = 318; // azimuth of the low moon (degrees from north); the main views look towards it

export default function build(map) {
  const t = map.terrain;
  const clamp01 = (v) => Math.min(1, Math.max(0, v));
  const facing = (dx, dz) => Math.atan2(dx, dz), along = (dx, dz) => Math.atan2(-dz, dx);
  const TREE = [12, 150], GATE = [6, 69], FIRE = [14.5, 74.5], EYE = [41, 187];

  // Big shapes: a rolling valley floor, the spur we stand on, two dark bluffs, a mountain in the north-east.
  t.fill(10);
  t.noise({ amplitude: 9, scale: 260, octaves: 3, seed: 5 });
  t.ridge({ points: [[150, 300], [40, 195], [6, 155], [-60, 150], [-170, 175]], width: 104, height: 21 });
  t.hill({ x: TREE[0], z: TREE[1], radius: 22, height: 2.4 });
  for (const [x, z, radius, height, seed] of [
    [-168, 62, 46, 27, 1], [-215, 20, 74, 41, 2], [-240, -50, 60, 50, 3],
    [-60, -225, 44, 20, 4], [-118, -200, 58, 30, 5], [-185, -230, 64, 38, 6],
  ]) t.plateau({ x, z, radius, height, falloff: 0.42, noise: { scale: radius * 0.45, amount: 0.9, seed } });
  t.mountain({ x: 220, z: -250, radius: 240, height: 110, roughness: 0.5, seed: 3 });
  // The foot of the mountain ends in a step: wear it down to a slope.
  for (const rect of [[30, 16, 384, 92], [-40, -200, 78, 34]]) t.smooth({ iterations: 30, area: { rect, falloff: 14 } });
  t.noise({ amplitude: 1, scale: 40, octaves: 3, seed: 3 });
  t.crags({ amplitude: 6, scale: 20, seed: 4 });
  t.rockSlope = 33;

  map.colors({ grassA: '#6fa855', grassB: '#548a4c', grassDry: '#93ab62', dirt: '#a08c68', dirtDark: '#776449' },
    { shallow: '#4fa8a4', deep: '#1f5d78' });
  map.lake({ x: 42, z: 98, radius: 23, depth: 2.6, irregularity: 0.35, shore: 9, sand: 0.5, seed: 3 });
  t.flatten({ x: GATE[0] + 3, z: GATE[1] + 2, radius: 17, falloff: 0.6 });
  t.path({ points: [[58, 206], [EYE[0], EYE[1]], [35, 173], [25, 160], [17, 143], [3, 131], [-8, 118], [-11, 102], [-4, 86], [GATE[0] + 3, GATE[1] + 5]], width: 1.7 });
  t.paint('dirt', { x: FIRE[0], z: FIRE[1], radius: 6.5, falloff: 0.6, noise: { scale: 3, amount: 0.6, seed: 1 } }, 1);
  t.paint('dirt', { x: GATE[0], z: GATE[1], radius: 5, falloff: 0.4, noise: { scale: 3, amount: 0.6, seed: 2 } }, 0.8);

  // Landmark: the lone tree. The moon stands just left of its trunk, under the crown.
  map.place('tree.elder', { x: TREE[0], z: TREE[1], scale: 0.95, seed: 4, rotation: 1.2 });

  // Ruined gateway on the far bank, its back to the moon.
  const front = facing(0.67, 0.74);
  map.place('ruin.arch', { x: GATE[0], z: GATE[1], rotation: front, scale: 2.2, seed: 5, sink: 0.1 });
  map.place('ruin.wall', { x: -1, z: 76, rotation: front + 0.25, scale: 1.6, seed: 4, sink: 0.15 });
  map.place('ruin.wall', { x: 15, z: 60, rotation: front - 0.2, scale: 1.6, seed: 1, sink: 0.15 });
  map.place('ruin.column', { x: 19, z: 66, rotation: 0.8, scale: 1.7, seed: 4, sink: 0.1 });
  map.place('ruin.column', { x: 6.5, z: 80, rotation: 2.1, scale: 1.7, seed: 2, sink: 0.1 });
  map.place('camp.fire', { x: FIRE[0], z: FIRE[1], scale: 1.5, seed: 1 });
  map.light({ x: FIRE[0], z: FIRE[1], height: 1.1, intensity: 6.5, range: 15 });
  map.place('log.fallen', { x: 16.6, z: 71.6, rotation: along(0.75, 0.5), scale: 0.8, seed: 2, sink: 0.02 });

  // Woods in a few dark masses; the lawn between them stays empty.
  const wood = (x, z, radius, count, kinds, seed) => map.scatter(kinds, {
    area: { x, z, radius, falloff: 0.5, noise: { scale: radius * 0.6, amount: 0.7, seed } }, count, spacing: 5, slope: [0, 28], grass: true,
    nearWater: [4, Infinity], scale: [0.85, 1.35], seed: `wood-${seed}`,
  });
  const OAKS = ['tree.oak', { name: 'tree.birch', weight: 0.35 }], FIRS = ['tree.spruce', { name: 'tree.pine', weight: 0.6 }];
  wood(170, -40, 90, 110, OAKS, 1);
  wood(95, 45, 34, 22, FIRS, 2);
  wood(-60, 20, 40, 30, FIRS, 3);
  wood(-75, 85, 26, 12, OAKS, 4);
  wood(20, -60, 60, 44, FIRS, 5);
  wood(-190, 230, 80, 40, OAKS, 6);
  wood(150, 190, 45, 22, OAKS, 7);

  map.grass({ height: 0.68, density: 24, tip: '#c6e2b0', tipBlend: 0.5 });
  // Reeds stay clear of the open bank between the fire and the water.
  map.scatter('reed.cattail', { area: { x: 42, z: 98, radius: 42 }, density: 0.45, nearWater: [0, 1.6], avoidWater: false, depth: [0, 0.45], slope: [0, 35],
    scale: [0.75, 1.25], cluster: { scale: 13, threshold: 0.52, seed: 2 }, mask: (x, z) => clamp01((Math.hypot(x - 22, z - 82) - 9) / 4), seed: 2 });
  map.shore({ reeds: 0, lilies: 1, stones: 0.8, seed: 2 });
  map.meadow({ area: { x: 25, z: 165, radius: 60 }, flowers: ['flower.bluebell', 'flower.daisy'], density: 0.8, tufts: 0.6, seed: 2 });
  map.rocks({ density: 0.3, seed: 1, rules: { mask: (x, z) => clamp01((Math.hypot(x - EYE[0], z - EYE[1]) - 14) / 6), grass: true } });

  // Cool sparks to answer the warm fire: glowing mushrooms by the path, at the roots and in the ruin.
  map.place('rock.boulder', { x: 34.2, z: 178.2, rotation: 2, scale: 0.45, seed: 5, sink: 0.25 });
  for (const [x, z, radius, count, seed] of [[35.5, 178.9, 1.5, 9, 1], [TREE[0] + 1, TREE[1] + 2.5, 4, 16, 2], [1.5, 73, 3.2, 9, 3], [11, 65.5, 3.2, 8, 4]]) {
    t.paint('grass', { x, z, radius: radius * 1.15, falloff: 0.5, noise: { scale: 1.5, amount: 0.6, seed } }, -1);
    map.scatter('mushroom.glow', { area: { x, z, radius, falloff: 0.6 }, count, spacing: 0.45, scale: [1.2, 2], variants: 2, mask: (px, pz) => (Math.hypot(px - TREE[0], pz - TREE[1]) > 1.8 ? 1 : 0), seed: 30 + seed });
  }

  map.environment({
    time: 22.5,
    fogScale: 1,
    particles: 'fireflies',
    look: {
      sun: { elevation: 7.5, azimuth: MOON },
      sky: { zenith: '#06202e', horizon: '#1f5560', ground: '#0d2a30' },
      fog: { color: '#1d4b52', sunColor: '#3f7f86', density: 0.0034, heightFalloff: 0.012 },
      ambient: { sky: '#3a7a84', ground: '#1c3a3a', intensity: 1.2 },
      shade: { tint: '#2f7c86', rim: '#bfe9e0', rimStrength: 0.6 },
      clouds: { cover: 0.25, soft: 0.8 },
    },
  });
  map.horizon({ layers: 3, distance: [950, 3300], height: [70, 260], gaps: 0.4, seed: 4 });

  const h = t.heightAt(...EYE) + 1.65, a = ((MOON + 10) * Math.PI) / 180;
  map.view({ position: [EYE[0], h, EYE[1]], target: [EYE[0] + Math.sin(a) * 60, h + 2, EYE[1] - Math.cos(a) * 60] });
}
