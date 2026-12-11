// Demo map: a lake valley below a snow-capped mountain, with a stream,
// meadows, mixed woods and a rocky mesa. 512 m square island.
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
  t.crags({ amplitude: 3.5, scale: 15, seed: 1 });
  t.island({ margin: 70, depth: 8 });
  t.snowLine = 78;

  // --- water --------------------------------------------------------------
  map.sea(0);
  map.lake({ x: 10, z: 40, radius: 52, depth: 5, irregularity: 0.35, seed: 1 });
  map.lake({ x: -120, z: 110, radius: 20, depth: 2.2, seed: 2 });
  // A stream from the mountain's foot into the big lake, and the lake's outflow to the sea.
  map.river({ points: [[-95, -75], [-60, -50], [-55, -15], [-25, 5], [-5, 30]], width: 5, depth: 1 });
  map.river({ points: [[45, 75], [70, 110], [60, 150], [85, 190], [80, 240]], width: 7, depth: 1.2 });

  // --- path ---------------------------------------------------------------
  t.path({ points: [[-40, 215], [-30, 160], [-75, 120], [-70, 60], [-110, 10], [-90, -40]], width: 3.2 });

  // --- woods --------------------------------------------------------------
  map.forest({ area: { x: -150, z: -150, radius: 195, noise: { scale: 40, amount: 0.6, seed: 2 } }, kind: 'pine', rules: { height: [20, 74], slope: [0, 34] }, seed: 1 });
  map.forest({ area: { x: -45, z: 135, radius: 62, noise: { scale: 30, amount: 0.7, seed: 3 } }, kind: 'mixed', seed: 2 });
  map.forest({ area: { x: 105, z: 25, radius: 55, noise: { scale: 30, amount: 0.7, seed: 4 } }, kind: 'oak', seed: 3 });
  map.forest({ area: { x: -10, z: -75, radius: 42, noise: { scale: 25, amount: 0.7, seed: 5 } }, kind: 'birch', density: 1.2, seed: 4 });
  // Lone trees dotted over the open fields.
  map.scatter(['tree.oak', { name: 'tree.birch', weight: 0.3 }], { density: 0.0011, spacing: 16, slope: [0, 20], height: [3, 40], grass: true, nearWater: [4, Infinity], scale: [0.9, 1.45], seed: 9 });
  // A blossom grove by the small pond and one ancient tree on the lake shore.
  map.forest({ area: { x: -120, z: 150, radius: 30, noise: { scale: 20, amount: 0.6, seed: 6 } }, kind: 'blossom', density: 1.3, undergrowth: 0.4, seed: 5 });
  map.place('tree.elder', { x: 62, z: 6, rotation: 1.1, scale: 0.8, seed: 3 });
  map.scatter('tree.dead', { count: 5, area: { x: 150, z: -40, radius: 42 }, spacing: 10 });

  // --- meadows, shores, rocks ----------------------------------------------
  map.meadow({ area: { x: 10, z: 60, radius: 150 }, seed: 1 });
  map.meadow({ area: { x: 150, z: 110, radius: 80 }, flowers: ['flower.poppy', 'flower.daisy'], density: 1.4, seed: 2 });
  map.shore({ seed: 1 });
  map.rocks({ area: { x: 150, z: -40, radius: 85 }, density: 2.5, seed: 1 });
  map.rocks({ area: { x: -150, z: -150, radius: 150 }, density: 2, big: 1.3, rules: { height: [30, 95] }, seed: 2 });
  map.rocks({ density: 0.35, seed: 3 });
  map.place('rock.arch', { x: 70, z: -105, rotation: 0.6, scale: 1.1, sink: 0.3 });
  map.place('rock.spire', { x: 142, z: -52, scale: 1.4, seed: 2, sink: 0.3 });
  map.place('rock.spire', { x: 160, z: -30, scale: 1.0, seed: 4, sink: 0.3 });

  map.place('log.hollow', { x: -58, z: 92, rotation: 0.4, align: 0.8, sink: 0.08 });
  map.place('rock.pillar', { x: 196, z: 150, scale: 1.2, seed: 2, sink: 0.4 });
  map.scatter('rock.cliffFace', { count: 3, area: { x: 150, z: -40, radius: 70 }, slope: [22, 60], spacing: 12, align: 0.2, sink: 0.25, seed: 3 });

  // --- far shores and light --------------------------------------------------
  map.horizon({ layers: 2, distance: [1500, 4500], height: [150, 460], gaps: 0.7, arc: [240, 80], seed: 2 });
  map.environment({ time: 10.2 });

  map.view({ position: [-70, 34, 150], target: [10, 6, 30] });
}
