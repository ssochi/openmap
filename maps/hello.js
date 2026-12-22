// Minimal example map (the one from the README).
export const config = { size: 384, seed: 3 };

export default function build(map) {
  const t = map.terrain;
  t.fill(5).noise({ amplitude: 3, scale: 150 });
  t.mountain({ x: -45, z: -105, radius: 85, height: 58, angle: 0, benches: 0.6 }).smooth({ iterations: 2 });
  t.flatten({ x: -40, z: -64, radius: 20, height: 27 }).hill({ x: 56, z: -34, radius: 44, height: 10 });
  t.hill({ x: 112, z: 6, radius: 45, height: 8 }).island({ margin: 60, depth: 6 });

  map.sea(0);
  map.lake({ x: 0, z: 0, radius: 36, depth: 4, irregularity: 0.4 });
  map.river({ points: [[-44, -74], [-39, -56], [-33, -44], [-10, -20]], width: 6, depth: 3, banks: 9 });
  t.path({ points: [[14, 150], [6, 100], [22, 62], [48, 36], [58, 4], [50, -16], [55, -30]], width: 2.4 });

  map.forest({ area: { x: -78, z: 26, radius: 46, noise: { scale: 30, amount: 0.7 } }, kind: 'mixed', density: 1.5 });
  map.forest({ area: { x: 112, z: 8, radius: 26 }, kind: 'birch', density: 1.5, seed: 5 });
  map.forest({ area: { x: -45, z: -105, radius: 95, noise: { scale: 28, amount: 0.9 } }, kind: 'pine', density: 1.8, rules: { height: [8, 36], slope: [0, 40] }, seed: 2 });
  map.meadow({ area: { x: 0, z: 80, radius: 22 }, flowers: ['flower.daisy'], density: 8 });
  map.meadow({ area: { x: 34, z: 50, radius: 22 }, flowers: ['flower.poppy'], density: 8, seed: 2 });
  map.shore();
  map.rocks({ density: 0.4, rules: { grass: true } });

  map.place('tree.elder', { x: 58, z: -40, scale: 1.2 });
  map.place('ruin.arch', { x: 50, z: -17, scale: 2.7, seed: 3, rotation: -0.3, sink: 0.1 });
  map.place('ruin.wall', { x: 62, z: -21, scale: 1.3, rotation: -0.5 });
  map.place('tree.oak', { x: 31, z: 72, scale: 1.3 });
  map.place('sign.post', { x: 10, z: 86, rotation: 0.4 });

  map.colors({ dirt: '#c9b184', dirtDark: '#a99068', rockA: '#c4bcad', rockB: '#837b6f' });
  map.environment({ time: 15.5, look: { clouds: { cover: 0.36, soft: 0.8 } } });
  map.horizon({ layers: 2, gaps: 0.6, distance: [1500, 4500], height: [150, 460], haze: [0.35, 0.6] });
  map.view({ position: [2, 14, 106], target: [22, 11, 0] });
}
