// Benchmark scene 3 - "lake": late afternoon on a rocky rise above a wide, shallow lake with
// islands, sun glitter on the water and cliffs dissolving into haze. Original layout
// (see docs/benchmark.md).
export const config = { size: 1536, resolution: 1025, seed: 47 };

export default function build(map) {
  const t = map.terrain;
  t.fill(6);
  t.noise({ amplitude: 26, scale: 460, octaves: 3, seed: 9 });
  t.raise(-16, { x: 0, z: 60, radius: 430, falloff: 0.9 });             // the lake basin
  t.raise(46, { x: 470, z: 200, radius: 190, falloff: 0.8 });           // the rise we stand on
  // Terraced table lands away from the basin (smooth mask, no visible seam).
  t.terrace({ step: 22, sharpness: 0.85, area: (x, z) => Math.min(1, Math.max(0, (Math.hypot(x, z - 60) - 380) / 160)) });
  // A range closing the far shore, lower wooded hills stepping down to the water in front of it.
  t.mountain({ x: -330, z: -400, radius: 280, height: 60, peaks: 4, stretch: 2.2, angle: 0.25, roughness: 0.4, seed: 5 });
  t.mountain({ x: 420, z: -420, radius: 260, height: 50, peaks: 3, stretch: 2.0, angle: -0.2, roughness: 0.4, seed: 6 });
  t.mountain({ x: -460, z: -660, radius: 460, height: 190, peaks: 4, stretch: 1.8, angle: 0.2, roughness: 0.5, seed: 2 });
  t.mountain({ x: 220, z: -720, radius: 460, height: 225, peaks: 4, stretch: 1.9, angle: -0.05, roughness: 0.5, seed: 3 });
  t.mountain({ x: 760, z: -330, radius: 380, height: 160, peaks: 3, stretch: 1.6, angle: -1.0, roughness: 0.5, seed: 4 });
  t.noise({ amplitude: 1.8, scale: 55, octaves: 3, seed: 3 });
  t.crags({ amplitude: 7, scale: 24, seed: 2, area: (x, z) => 1 - Math.min(1, Math.max(0, (t.heightAt(x, z) - 90) / 40)) });
  t.rockSlope = 39;
  t.rockStyle = { strata: 0.3, blocks: 0.5 };

  map.colors({ grassA: '#86b84a', grassB: '#6aa040', grassDry: '#a9b858', rockA: '#bdb6a6', rockB: '#8a8376', sand: '#d2c69a' },
    { shallow: '#58c7b8', deep: '#2f7fa6' });
  map.sea(2.5);

  map.forest({ area: { x: -380, z: 330, radius: 260, noise: { scale: 70, amount: 0.9, seed: 1 } }, kind: 'oak', density: 1.0, undergrowth: 0.2, rules: { height: [4, 60], slope: [0, 22] }, seed: 1 });
  map.forest({ area: { x: -150, z: -420, radius: 420, noise: { scale: 80, amount: 0.8, seed: 2 } }, kind: 'pine', density: 0.8, undergrowth: 0.15, rules: { height: [30, 220], slope: [0, 32] }, seed: 2 });
  map.scatter('tree.oak', { density: 0.0004, spacing: 26, slope: [0, 14], height: [4, 80], grass: true, scale: [0.9, 1.4], seed: 4 });
  map.shore({ reeds: 0.6, lilies: 0.3, seed: 1 });
  map.rocks({ area: { x: 470, z: 200, radius: 150 }, density: 2.2, seed: 1 });
  map.rocks({ density: 0.25, seed: 2 });
  map.grass({ height: 0.42 });

  map.environment({
    time: 17.1,
    fogScale: 1,
    look: {
      fog: { color: '#b9d3d6', sunColor: '#ffe9b8', density: 0.0026, heightFalloff: 0.01, max: 0.92 },
      clouds: { cover: 0.38, soft: 0.7, scale: 800 },
    },
  });

  // Far shores and ranges beyond the water.
  map.horizon({ layers: 3, distance: [1900, 7000], height: [150, 700], gaps: 0.6, seed: 5 });

  // Stand on the rise in the east, looking west-south-west over the water into the low sun.
  const cx = 404, cz = 176;
  const h = t.heightAt(cx, cz);
  map.view({ position: [cx, h + 1.8, cz], target: [cx - 300, h - 55, cz + 120] });
}
