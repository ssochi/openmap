// Minimal example map (the one from the README).
export const config = { size: 384, seed: 3 };

export default function build(map) {
  map.terrain.fill(5).noise({ amplitude: 8, scale: 180 }).island({ margin: 60, depth: 6 });
  map.sea(0);
  map.lake({ x: 0, z: 0, radius: 35, depth: 4 });
  map.river({ points: [[-120, -90], [-60, -50], [-20, -15]], width: 5 });

  map.forest({ area: { x: -90, z: 40, radius: 60, noise: { scale: 30, amount: 0.7 } }, kind: 'mixed' });
  map.meadow({ area: { x: 60, z: 30, radius: 80 } });
  map.shore();
  map.rocks({ density: 0.5 });

  map.scatter('tree.oak', { density: 0.001, spacing: 16, grass: true, slope: [0, 20] });
  map.place('rock.arch', { x: 40, z: -80, rotation: 0.6 });
  map.place('tree.elder', { x: 70, z: -20, scale: 0.7 });

  // Far shores beyond the sea, so the horizon is not empty.
  map.horizon({ layers: 2, gaps: 0.6 });
}
