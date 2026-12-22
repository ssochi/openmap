// Demo map: a lake valley below a snow-capped mountain. A path leads from the southern shore over a
// lookout knoll to a fork: west along the lake, over a plank bridge to a small camp below the waterfall;
// east across stepping stones and up to the ruined gate on the headland above the lake. 512 m square island.
import { PolyMesh, spline } from '../src/modeler/index.js';
import { buildAsset, defineAsset } from '../src/assets/index.js';

export const config = { size: 512, seed: 11 };

const smooth = (a, b, v) => { const t = Math.min(1, Math.max(0, (v - a) / (b - a))); return t * t * (3 - 2 * t); };
/** Turn a few way points into a flowing line. */
const curve = (points) => spline(points.map(([x, z]) => [x, 0, z]), Math.round(points.length * 2.5)).map((p) => [p.x, p.z]);

// The landmark is one model put together from library ruins: a crescent of gates around an old tree, the
// middle one whole and tallest, the outer ones broken. It faces +Z and is seen from all over the valley.
defineAsset('ruin.crescent', {
  description: 'Crescent of five ruined gates (~40 m wide, 15 m high) facing +Z.',
  radius: 0,
  drawDistance: 1200,
  lod: false,
  build: () => {
    const out = new PolyMesh(), R = 18.5;
    for (const [angle, scale, seed] of [[0, 4, 3], [0.7, 3, 1], [-0.7, 3, 4], [1.24, 2.1, 2], [-1.24, 2.1, 1]]) {
      out.join(buildAsset('ruin.arch', { seed }).clone().scale(scale).translate(0, -0.12 * scale, R).rotateY(angle));
    }
    return out;
  },
});

export default function build(map) {
  const t = map.terrain;

  // --- big shapes ---------------------------------------------------------
  t.fill(9);
  t.mountain({ x: -78, z: -178, radius: 135, height: 106, roughness: 0.5, stretch: 1.3, angle: 0.1, benches: 0.45, seed: 3 });
  t.mountain({ x: -205, z: -80, radius: 80, height: 34, roughness: 0.5, benches: 0, seed: 5 });
  t.mountain({ x: 85, z: -205, radius: 105, height: 50, roughness: 0.5, benches: 0.2, seed: 4 });
  // mountain() lifts its whole footprint by a sixteenth of its height: take that step off and let the feet run out softly.
  t.apply((x, z, h) => { const e = Math.max(0, h - 15.7); return 9 + e * (0.3 + 0.7 * smooth(0, 18, e)); });
  t.noise({ amplitude: 4, scale: 210, octaves: 3, seed: 1 });
  t.noise({ amplitude: 0.6, scale: 32, octaves: 2, seed: 2 });
  t.hill({ x: 4, z: 156, radius: 50, height: 13 });
  t.hill({ x: 165, z: 90, radius: 80, height: 9 });
  // The falls: a hanging shelf in the mountain's flank above a round bowl.
  t.flatten({ x: -48, z: -124, radius: 22, falloff: 0.7, height: 54 });
  t.plateau({ x: -38, z: -66, radius: 42, falloff: 0.6, height: 12, noise: { scale: 14, amount: 0.3, seed: 8 } });
  // The headland: cliffs towards the lake (west and south), a long grassy ramp on the east side.
  const headland = (x, z) => {
    const dx = x - 80, dz = z + 28, d = Math.hypot(dx, dz) || 1;
    return 1 - smooth(0, 5 + 80 * smooth(-0.1, 0.9, (dx * 0.94 - dz * 0.15) / d), d - 27);
  };
  t.apply((x, z, h) => Math.max(h, h + (33 - h) * headland(x, z)));
  t.smooth({ iterations: 6, area: { x: -52, z: -36, radius: 26 } });
  t.island({ margin: 70, depth: 8 });
  t.snowLine = 66;

  // --- water --------------------------------------------------------------
  map.sea(0);
  map.lake({ x: 14, z: 38, radius: 50, depth: 5, irregularity: 0.3, seed: 1 });
  map.lake({ x: -132, z: 92, radius: 16, depth: 2, seed: 2 });
  map.lake({ x: -36, z: -70, radius: 11, depth: 2, shore: 5, sand: 0.5, seed: 3 });
  map.river({ points: [[-54, -136], [-49, -120], [-44, -104], [-39, -86], [-36, -70]], width: 7, depth: 2.4, banks: 4, sand: 0 });
  map.river({ points: [[-35, -64], [-37, -48], [-32, -26], [-16, -4], [0, 15]], width: 5, depth: 0.8, banks: 9 });
  map.river({ points: [[42, 66], [60, 94], [62, 130], [82, 180], [78, 245]], width: 6, depth: 0.8 });

  // --- paths --------------------------------------------------------------
  const fork = [2, 128];
  t.path({ points: curve([[-14, 224], [-8, 190], [6, 164], fork, [-22, 110], [-50, 88], [-62, 50], [-56, 10], [-42, -8], [-26, -22], [-14, -35], [8, -42], [34, -58], [66, -74], [98, -76], [114, -56], [102, -36], [90, -30]]), width: 2.4 });
  t.path({ points: curve([fork, [18, 114], [44, 106], [62, 104], [84, 94], [108, 66], [128, 32], [126, 0], [114, -22], [100, -34]]), width: 2.2 });
  map.colors({ grassA: '#76ae42', grassB: '#5b9739', grassDry: '#a2b456', dirt: '#c9b184', dirtDark: '#a99068', rockA: '#bdb5a6', rockB: '#8b8274' });
  t.rockStyle = { strata: 0.3, blocks: 0.35 };
  map.grass({ height: 0.42, tip: '#c4d97c' });

  // --- the headland cliffs and the ruin -------------------------------------
  for (const [x, z, rotation, scale, y] of [[55, -3, -0.75, 1.1, 8.4], [87, 7, 0.15, 1.12, 8.2], [46, -37, -1.65, 1.05, 8.6], [112, 17, 0.4, 0.8, 9]]) {
    map.place('rock.bluff', { x, z, y, rotation, scale, seed: 2, sink: 0.8 });
  }
  map.place('ruin.crescent', { x: 82, z: -30, rotation: -0.45 });
  map.place('tree.elder', { x: 80, z: -32, scale: 1.35, seed: 4, rotation: 2 });

  const RUIN = { x: 82, z: -30 };
  t.flatten({ ...RUIN, radius: 15, falloff: 0.4 });
  t.paint('grass', { ...RUIN, radius: 14, falloff: 0.3, noise: { scale: 5, amount: 0.7, seed: 4 } }, -1);
  t.paint('dirt', { ...RUIN, radius: 13, falloff: 0.7, noise: { scale: 4, amount: 0.9, seed: 5 } }, 0.6);
  for (const [x, z, rotation, seed] of [[75.5, -20.5, -0.45, 1], [72, -25.5, 0.2, 2], [92, -24, 1.1, 2], [94, -33, 0.3, 1]]) {
    map.place('ruin.floor', { x, z, rotation, seed, scale: 1.15, sink: 0.03, collide: false });
    t.paint('grass', { x, z, radius: 3.4, falloff: 0.4 }, -1);
  }
  map.place('ruin.column', { x: 97, z: -40, rotation: 0.4, scale: 1.5, seed: 3 });
  map.place('ruin.column', { x: 103, z: -28, rotation: 2, scale: 1.3, seed: 2 });
  map.place('ruin.wall', { x: 90, z: -47, rotation: 0.35, scale: 1.3, seed: 1, sink: 0.1 });

  // --- crossings, camp, waymarks --------------------------------------------
  const span = { x: -28.5, z: -19.6, rotation: 0.8 }; // rests on the higher bank
  const end = (k) => t.heightAt(span.x + k * Math.cos(span.rotation), span.z - k * Math.sin(span.rotation));
  map.place('bridge.plank', { ...span, y: Math.max(end(-4.4), end(4.4)) - 0.05, seed: 1, params: { length: 9 } });
  map.place('stone.stepping', { x: 61.5, z: 103.6, y: map.waterLevelAt(61.5, 104), rotation: 0.35, seed: 2, params: { length: 8, count: 9 } });
  const CAMP = { x: -4, z: -28 };
  t.flatten({ ...CAMP, radius: 9, falloff: 0.5 });
  t.paint('grass', { ...CAMP, radius: 11, falloff: 0.4, noise: { scale: 4, amount: 0.6, seed: 7 } }, -1);
  t.paint('dirt', { ...CAMP, radius: 6.5, falloff: 0.5, noise: { scale: 3, amount: 0.6, seed: 6 } }, 1);
  map.place('camp.fire', { ...CAMP, seed: 1 });
  map.place('camp.leanto', { x: -1.6, z: -32.4, rotation: -0.5, seed: 1 });
  map.place('camp.firewood', { x: -6.6, z: -31.6, rotation: 0.6, seed: 1 });
  map.place('log.fallen', { x: -1, z: -26.6, rotation: 1.2, seed: 2, scale: 0.8 });
  map.place('tree.fir', { x: 4.5, z: -36.5, scale: 1.25, seed: 1 });
  map.place('tree.fir', { x: 7.2, z: -34, scale: 0.8, seed: 2 });
  map.place('rock.cluster', { x: 5.5, z: -30, scale: 0.75, seed: 2, sink: 0.25, rotation: 2 });
  map.place('marker.cairn', { x: 124.6, z: 34, seed: 1, rotation: 1 });
  t.flatten({ x: fork[0] + 2.6, z: fork[1] - 1.2, radius: 2.5 });
  map.place('sign.post', { x: fork[0] + 2.6, z: fork[1] - 1.2, rotation: 0.3, seed: 2 });

  // --- woods: dense groves next to open lawns ---------------------------------
  const grove = (x, z, radius, kind, opts = {}) => map.forest({ area: { x, z, radius, falloff: 0.35, noise: { scale: 26, amount: 0.6, seed: radius } }, kind, density: 1.5, undergrowth: 0.8, rules: { grass: true }, seed: radius, ...opts });
  grove(-78, 54, 36, 'oak');
  grove(118, 130, 36, 'mixed');
  grove(23, -36, 15, 'birch', { density: 2.4 });
  grove(-132, 128, 24, 'blossom', { undergrowth: 0.4 });
  map.lightShafts({ area: { x: -64, z: 48, radius: 14 }, count: 9, strength: 0.5, seed: 3 });
  // Conifers climb the mountain in tongues and thin out below the snow.
  const uphill = (x, z) => 1 - smooth(34, 62, t.heightAt(x, z)) * 0.7;
  const conifers = [{ name: 'tree.spruce', weight: 1 }, { name: 'tree.fir', weight: 0.6 }];
  const woods = { area: { x: -70, z: -140, radius: 210 }, spacing: 4, nearWater: [6, Infinity], variants: 2, mask: (x, z) => (z < -34 && headland(x, z) < 0.05 ? uphill(x, z) : 0) };
  map.scatter(conifers, { ...woods, density: 0.045, height: [15, 64], slope: [0, 43], cluster: { scale: 48, threshold: 0.5, softness: 0.08, seed: 3 }, scale: [0.6, 1.2], seed: 1 });
  map.scatter('tree.fir', { count: 9, area: { x: 122, z: -62, radius: 20 }, spacing: 5, grass: true, scale: [0.8, 1.4], variants: 2, seed: 2 });
  // A few single trees that frame the way.
  for (const [x, z, scale, seed] of [[-8, 135, 1.35, 2], [-40, 78, 1.1, 1], [96, 52, 1.25, 2], [150, 20, 1.3, 4]]) map.place('tree.oak', { x, z, scale, seed, rotation: seed * 2 });
  for (const [x, z, scale, seed] of [[25, 131, 1.1, 1], [29, 127, 0.9, 2]]) map.place('tree.birch', { x, z, scale, seed, rotation: seed });

  // --- flowers, shore, rocks ------------------------------------------------
  map.meadow({ area: { x: 110, z: 60, radius: 55, falloff: 0.4 }, flowers: ['flower.poppy', 'flower.daisy'], density: 2, tufts: 0.6, seed: 2 });
  map.meadow({ area: { x: -12, z: 112, radius: 40, falloff: 0.4 }, flowers: ['flower.daisy', 'flower.lavender'], density: 2, tufts: 0.6, seed: 4 });
  // Drifts of one kind each along the lookout and the lake meadow.
  const drift = (name, x, z, angle, length, width, density, seed) => map.scatter(name, { area: { x, z, radius: length }, density, spacing: 0.35, grass: true, variants: 2, seed,
    mask: (px, pz) => { const u = (px - x) * Math.cos(angle) + (pz - z) * Math.sin(angle), v = (pz - z) * Math.cos(angle) - (px - x) * Math.sin(angle) + Math.sin(u * 0.4); return Math.max(0, 1 - (v / width) ** 2) * (1 - smooth(length * 0.5, length, Math.abs(u))); } });
  drift('flower.daisy', 13, 142, 0.3, 9, 1.8, 3, 1);
  drift('flower.lavender', -1, 141, -0.5, 6, 1.3, 3, 2);
  drift('flower.poppy', 26, 122, -0.4, 15, 2.6, 2.2, 3);
  drift('flower.poppy', 92, 78, 0.8, 20, 3.5, 2, 4);
  drift('flower.daisy', -4, 186, 1.2, 14, 2.2, 1.6, 6);
  drift('flower.lavender', -30, 100, 0.5, 16, 2.4, 2.2, 5);
  map.shore({ stones: 0.6, seed: 1 });
  map.scatter(['rock.cluster', { name: 'rock.boulder', weight: 1.5 }], { area: { x: 62, z: 2, radius: 34 }, count: 9, spacing: 5, slope: [0, 24], height: [9.4, 14], nearWater: [2, Infinity], sink: 0.2, scale: [0.6, 1.3], variants: 2, seed: 5 });
  map.scatter(['rock.cluster', { name: 'rock.boulder', weight: 1.5 }], { area: { x: -38, z: -66, radius: 24 }, count: 9, spacing: 4, slope: [0, 34], nearWater: [0.5, 9], sink: 0.2, scale: [0.6, 1.4], variants: 2, seed: 6 });
  map.place('rock.cluster', { x: 17.5, z: 140, scale: 0.8, seed: 2, sink: 0.25, rotation: 1 });

  // --- far shores and light ---------------------------------------------------
  map.horizon({ layers: 2, distance: [1500, 4500], height: [150, 460], gaps: 0.6, arc: [240, 90], haze: [0.4, 0.62], seed: 2 });
  map.environment({
    time: 15.5,
    look: {
      fog: { color: '#9fc6e4', density: 0.0022, heightFalloff: 0.006, max: 0.75 },
      sky: { zenith: '#4d9ae6', horizon: '#d3ecf6' },
      clouds: { cover: 0.36, soft: 0.8 },
    },
  });
  map.view({ position: [6, t.heightAt(6, 150) + 1.8, 150], target: [30, 20, -20] });

  // Things one walks on or through do not block the way.
  for (const i of map.scatterer.instances) if (/^(bridge|stone|ruin.floor|ruin.crescent)/.test(i.name)) i.radius = 0;
}
