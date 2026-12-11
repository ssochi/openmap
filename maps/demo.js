// Demo map: a lake valley below a mountain, with meadows and mixed woods.
export const config = { size: 512, seed: 11 };

export default function build(map) {
  const t = map.terrain;

  // --- landform -----------------------------------------------------------
  t.fill(7);
  t.noise({ amplitude: 9, scale: 230, octaves: 4, seed: 1 });
  t.noise({ amplitude: 1.2, scale: 35, octaves: 3, seed: 2 });
  t.mountain({ x: -150, z: -150, radius: 170, height: 95, roughness: 0.55, seed: 3 });
  t.mountain({ x: 60, z: -215, radius: 120, height: 55, roughness: 0.5, seed: 4 });
  t.hill({ x: 150, z: 60, radius: 110, height: 16 });
  t.plateau({ x: 150, z: -40, radius: 52, height: 30, falloff: 0.3, noise: { scale: 18, amount: 0.5, seed: 2 } });
  t.island({ margin: 70, depth: 8 });
  t.snowLine = 78;

  // --- water --------------------------------------------------------------
  map.sea(0);
  map.lake({ x: 10, z: 40, radius: 52, depth: 5, irregularity: 0.35, seed: 1 });
  map.lake({ x: -120, z: 110, radius: 20, depth: 2.2, seed: 2 });
  // A stream from the mountain's foot down into the big lake, and the lake's outflow to the sea.
  map.river({ points: [[-95, -75], [-60, -50], [-55, -15], [-25, 5], [-5, 30]], width: 5, depth: 1 });
  map.river({ points: [[45, 75], [70, 110], [60, 150], [85, 190], [80, 240]], width: 7, depth: 1.2 });

  // --- path ---------------------------------------------------------------
  t.path({ points: [[-40, 215], [-30, 160], [-75, 120], [-70, 60], [-110, 10], [-90, -40]], width: 3.2 });

  // --- woods --------------------------------------------------------------
  map.scatter(['tree.oak', { name: 'tree.birch', weight: 0.35 }], {
    density: 0.012, spacing: 6, slope: [0, 24], height: [2, 60], grass: true,
    cluster: { scale: 70, threshold: 0.52, seed: 1 }, nearWater: [3, Infinity], scale: [0.8, 1.35],
  });
  map.scatter('tree.pine', {
    density: 0.02, spacing: 4.5, slope: [0, 34], height: [22, 75],
    area: { x: -150, z: -150, radius: 190 }, cluster: { scale: 50, threshold: 0.45, seed: 2 }, scale: [0.8, 1.4],
  });
  map.scatter('tree.dead', { count: 6, area: { x: 150, z: -40, radius: 45 }, spacing: 10 });

  map.view({ position: [-70, 34, 150], target: [10, 6, 30] });
}
