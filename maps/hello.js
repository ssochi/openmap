// Minimal example map (the one from the README).
export const config = { size: 384, seed: 3 };

export default function build(map) {
  const t = map.terrain;
  t.fill(5).noise({ amplitude: 3, scale: 150 });
  t.mountain({ x: -45, z: -105, radius: 85, height: 46, angle: 0 }).smooth({ iterations: 6 });
  t.hill({ x: 50, z: -34, radius: 36, height: 9 }).island({ margin: 60, depth: 6 });

  map.sea(0);
  map.lake({ x: 0, z: 0, radius: 36, depth: 4 });
  map.river({ points: [[-46, -88], [-40, -60], [-24, -40], [-8, -20]], width: 5 });
  t.path({ points: [[14, 150], [6, 100], [22, 62], [48, 36], [56, 4], [50, -24]], width: 2.4 });

  map.forest({ area: { x: -78, z: 26, radius: 46, noise: { scale: 30, amount: 0.7 } }, kind: 'mixed', density: 1.5 });
  map.forest({ area: { x: -45, z: -105, radius: 95 }, kind: 'pine', rules: { height: [10, 40], slope: [0, 40] }, seed: 2 });
  map.meadow({ area: { x: 14, z: 78, radius: 42 }, density: 2.4 });
  map.shore();
  map.rocks({ density: 0.4, rules: { grass: true } });

  map.place('tree.elder', { x: 50, z: -38, scale: 1.1 });
  map.place('ruin.arch', { x: 51, z: -20, scale: 1.6, seed: 3, rotation: -0.3 });
  map.place('tree.oak', { x: 31, z: 72, scale: 1.3 });
  map.place('sign.post', { x: 10, z: 86 });

  map.colors({ dirt: '#c9b184', dirtDark: '#a99068' });
  map.environment({ time: 15.5 });
  map.horizon({ layers: 2, gaps: 0.6 });
  map.view({ position: [2, 14, 106], target: [22, 11, 0] });
}
