// Demo map: a lake valley below a snow-capped mountain. A path leads from the southern shore over a
// lookout knoll to a fork: west along the lake, over a plank bridge to a small camp below the waterfall;
// east across stepping stones and up to the ruined gate on the headland above the lake. 512 m square island.
import { PolyMesh, spline } from '../src/modeler/index.js';
import { buildAsset, defineAsset } from '../src/assets/index.js';

export const config = { size: 512, seed: 11 };

const smooth = (a, b, v) => { const t = Math.min(1, Math.max(0, (v - a) / (b - a))); return t * t * (3 - 2 * t); };
/** Piecewise linear f(x) through [x, y] pairs. */
const along = (pairs, x) => {
  for (let i = 1; i < pairs.length; i++) if (x < pairs[i][0]) { const [a, p] = pairs[i - 1], [b, q] = pairs[i]; return p + (q - p) * Math.max(0, (x - a) / (b - a)); }
  return pairs.at(-1)[1];
};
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
  t.mountain({ x: -78, z: -178, radius: 135, height: 106, roughness: 0.5, stretch: 1.3, angle: 0.1, benches: 0.75, seed: 3 });
  t.mountain({ x: -205, z: -80, radius: 80, height: 34, roughness: 0.5, benches: 0, seed: 5 });
  t.mountain({ x: 85, z: -205, radius: 105, height: 50, roughness: 0.5, benches: 0.2, seed: 4 });
  // mountain() lifts its whole footprint by a sixteenth of its height: take that step off and let the feet run out softly.
  t.apply((x, z, h) => { const e = Math.max(0, h - 15.7); return 9 + e * (0.3 + 0.7 * smooth(0, 18, e)); });
  // The south wall stands back from a grassy shelf (36 m up, its front is dressed with bluffs below); east of
  // the falls the spur is laid back to a wooded slope, so the camp looks straight at the water.
  const foot = [[-140, -104], [-116, -90], [-98, -80], [-82, -75], [-64, -79], [-46, -85], [-40, -90]];
  t.apply((x, z, h) => {
    const d = along(foot, x) - z + 2.2 * Math.sin(x * 0.21) + 1.3 * Math.sin(x * 0.47 + 1);
    const wall = 10 + 26 * smooth(0, 5, d) + 0.2 * Math.max(0, d - 5) + 2.6 * Math.max(0, d - 18);
    const slope = 11.5 + 0.5 * Math.max(0, -62 - 22 * (1 - smooth(-14, 2, x)) - z + 3 * Math.sin(x * 0.12)) + 1.2 * Math.sin(x * 0.2 + z * 0.13);
    const k = smooth(-97, -85, z), w = 1 - smooth(-54, -46, x), e = smooth(-24 - 14 * k, -6 - 16 * k, x);
    return h + (Math.min(h, wall) - h) * w + (Math.min(h, slope) - h) * e;
  });
  t.crags({ amplitude: 5, scale: 17, slope: [38, 56], ledges: 0.6, seed: 2, area: { x: -80, z: -130, radius: 95, falloff: 0.3 } });
  t.noise({ amplitude: 4, scale: 210, octaves: 3, seed: 1 });
  t.noise({ amplitude: 0.6, scale: 32, octaves: 2, seed: 2 });
  t.hill({ x: 22, z: 176, radius: 52, height: 13 });
  for (const [x, z, radius, height] of [[165, 90, 80, 9], [-118, 12, 34, 5], [-150, 54, 38, 6], [160, 26, 40, 5], [-66, 150, 40, 5]]) t.hill({ x, z, radius, height });
  // The falls: a hanging shelf in the mountain's flank above a round bowl.
  t.flatten({ x: -48, z: -124, radius: 22, falloff: 0.7, height: 54 });
  t.plateau({ x: -38, z: -64, radius: 40, falloff: 0.6, height: 12, noise: { scale: 14, amount: 0.3, seed: 8 } });
  // The headland: cliffs towards the lake (west and south), a long grassy ramp on the east side.
  const ramp = (x, z) => { const dx = x - 80, dz = z + 28; return smooth(0.52, 0.95, (dx * 0.94 - dz * 0.15) / (Math.hypot(dx, dz) || 1)); };
  const headland = (x, z) => 1 - smooth(0, 3.5 + 80 * ramp(x, z), Math.hypot(x - 80, z + 28) - 31);
  // The turf dips towards the cliffs, so the bluffs' own turf tops take over without a bare rim.
  t.apply((x, z, h) => Math.max(h, h + (33 - 1.7 * smooth(24, 32, Math.hypot(x - 80, z + 28)) * (1 - ramp(x, z)) - h) * headland(x, z)));
  t.smooth({ iterations: 6, area: { x: 8, z: -58, radius: 24 } });
  t.smooth({ iterations: 8, area: { x: -34, z: -38, radius: 34, falloff: 0.3 } });
  t.island({ margin: 70, depth: 8 });
  t.snowLine = 66;
  t.rockSlope = 42;

  // --- water --------------------------------------------------------------
  map.sea(0);
  map.lake({ x: 14, z: 38, radius: 50, depth: 5, irregularity: 0.3, seed: 1 });
  map.lake({ x: -132, z: 92, radius: 16, depth: 2, seed: 2 });
  map.lake({ x: -38, z: -76, radius: 12, depth: 2, shore: 5, sand: 0.5, seed: 3 });
  map.river({ points: [[-54, -136], [-49, -120], [-44, -104], [-40, -88], [-38, -74]], width: 7, depth: 5, banks: 4, sand: 0 });
  map.river({ points: [[-37, -68], [-37, -48], [-32, -26], [-16, -4], [0, 15]], width: 5, depth: 0.8, banks: 9 });
  map.river({ points: [[42, 66], [60, 94], [62, 130], [82, 180], [78, 245]], width: 6, depth: 1, banks: 3 });
  t.smooth({ iterations: 12, area: { x: -20, z: -41, radius: 10 } }); // the levee towards the camp

  // --- paths --------------------------------------------------------------
  const fork = [8, 134];
  t.path({ points: curve([[2, 226], [16, 202], [23, 176], [20, 154], fork, [-20, 112], [-50, 88], [-62, 50], [-56, 10], [-42, -8], [-26, -22], [-14, -35], [8, -42], [34, -58], [66, -74], [98, -76], [114, -56], [102, -36], [90, -30]]), width: 2.4 });
  t.path({ points: curve([fork, [24, 120], [44, 107], [62, 104], [84, 94], [110, 66], [134, 32], [137, 0], [124, -24], [102, -34]]), width: 2.2 });
  map.colors({ grassA: '#76ae42', grassB: '#5b9739', grassDry: '#a2b456', dirt: '#c9b184', dirtDark: '#a99068', rockA: '#c9c2b2', rockB: '#77716a' });
  t.rockStyle = { strata: 0.4, blocks: 0.6 };
  map.grass({ height: 0.42, tip: '#c4d97c' });

  // --- the headland cliffs and the ruin -------------------------------------
  const turf = { grass: '#6c9c42' };
  // Round the headland: [facing, distance from its centre, scale, foot, seed]; the tops tuck in just below the turf.
  for (const [a, d, scale, y, seed] of [[-1.62, 35, 1.06, 8.6, 3], [-0.72, 35.5, 1.06, 8.6, 4], [0.14, 35.5, 1.08, 8.6, 3], [0.8, 34.5, 0.98, 9.4, 4]]) {
    map.place('rock.bluff', { x: 80 + d * Math.sin(a), z: -28 + d * Math.cos(a), y, rotation: a, scale, seed, sink: 0, params: turf });
  }
  // The end of the cliff steps down into the ramp. The mountain's foot: two bluffs under the shelf, one across the falls.
  for (const [x, z, rotation, scale, seed] of [[117.5, 2.5, 0.2, 0.84, 3], [134, 5, 0.1, 0.55, 4], [-99, -80, -0.45, 1.18, 4], [-66, -78, 0.12, 1.2, 3], [-15, -84, -0.25, 0.97, 4]]) {
    map.place('rock.bluff', { x, z, y: 9, rotation, scale, seed, sink: 0, params: turf });
  }
  map.place('ruin.crescent', { x: 82, z: -30, rotation: -0.45 });
  map.place('tree.elder', { x: 80, z: -32, scale: 1.35, seed: 4, rotation: 2 });

  const RUIN = { x: 82, z: -30 };
  t.flatten({ ...RUIN, radius: 15, falloff: 0.4 });
  // A broken paved court: from the path's end past the tree and through the tall gate to the rim.
  const court = (along, side = 0) => ({ x: 73.95 - 0.435 * along + 0.9 * side, z: -13.35 + 0.9 * along + 0.435 * side });
  const axis = [-19, 7].map((k) => { const { x, z } = court(k); return [x, z]; });
  t.paint('grass', { points: axis, width: 12, falloff: 0.5, noise: { scale: 4, amount: 0.8, seed: 4 } }, -1);
  t.paint('dirt', { points: axis, width: 13, falloff: 0.8, noise: { scale: 3, amount: 0.9, seed: 5 } }, 0.8);
  for (const [k, side, seed] of [[5.2, 0.3, 1], [0.6, 0, 2], [-4, 0.2, 1], [-4.4, 4.6, 2], [-8.6, -0.2, 2], [-9.2, -4.8, 1], [-13, 0.4, 1]]) {
    map.place('ruin.floor', { ...court(k, side), rotation: -0.45, seed, scale: 1.15, sink: 0.03, collide: false });
  }
  map.place('ruin.column', { ...court(-7.5, 9), rotation: 0.4, scale: 1.4, seed: 3 });
  map.place('ruin.column', { x: 101, z: -27, rotation: 2, scale: 1.3, seed: 2 });
  map.place('ruin.wall', { x: 90, z: -47, rotation: 0.35, scale: 1.3, seed: 1, sink: 0.1 });
  // A second, smaller goal on the western rise.
  map.place('ruin.wall', { x: -149, z: 50, rotation: 0.9, scale: 1.4, seed: 1, sink: 0.1 });
  map.place('ruin.column', { x: -143, z: 45, rotation: 1, scale: 1.3, seed: 2 });
  map.place('ruin.column', { x: -144, z: 56, rotation: 3, scale: 1.3, seed: 3 });
  t.path({ points: curve([[-62, 50], [-88, 66], [-116, 62], [-140, 51]]), width: 1.6 });
  // Growth along the rim breaks the edge of the cliff tops.
  for (const [name, a, d, scale, seed] of [['bush.round', -1.95, 29.5, 1, 1], ['bush.flowering', -1.3, 29, 0.9, 1], ['rock.cluster', -1.12, 29.5, 0.7, 2], ['bush.round', -0.95, 30, 0.8, 1], ['bush.round', 0.02, 30, 1, 1], ['rock.cluster', 0.2, 29.5, 0.8, 1], ['bush.flowering', 0.42, 29.5, 1, 1], ['bush.round', 0.9, 29.5, 1.1, 1]]) {
    map.place(name, { x: 80 + d * Math.sin(a), z: -28 + d * Math.cos(a), rotation: a * 5, scale, seed, sink: 0.15 });
  }

  // --- crossings, camp, waymarks --------------------------------------------
  const span = { x: -28.5, z: -19.6, rotation: 0.8 }; // rests on the higher bank
  const end = (k) => t.heightAt(span.x + k * Math.cos(span.rotation), span.z - k * Math.sin(span.rotation));
  map.place('bridge.plank', { ...span, y: Math.max(end(-4.4), end(4.4)) - 0.05, seed: 1, params: { length: 9 } });
  map.place('stone.stepping', { x: 61.5, z: 103.6, y: map.waterLevelAt(61.5, 104), rotation: 0.35, seed: 2, scale: 1.3, params: { length: 6.4, count: 6, size: 0.56, top: '#a8a294' } });
  for (const [x, z, scale, seed] of [[55.4, 108.4, 0.8, 1], [54.8, 100.5, 0.7, 2], [68, 98.8, 1.1, 2], [68.4, 106.5, 0.6, 1]]) map.place('rock.boulder', { x, z, scale, seed, sink: 0.25, rotation: x });
  const CAMP = { x: -4, z: -28 };
  t.flatten({ ...CAMP, radius: 9, falloff: 0.5 });
  t.paint('grass', { ...CAMP, radius: 11, falloff: 0.4, noise: { scale: 4, amount: 0.6, seed: 7 } }, -1);
  t.paint('dirt', { ...CAMP, radius: 6.5, falloff: 0.5, noise: { scale: 3, amount: 0.6, seed: 6 } }, 1);
  map.place('camp.fire', { ...CAMP, seed: 1 });
  map.place('camp.leanto', { x: -1.6, z: -32.4, rotation: -0.5, seed: 1 });
  map.place('camp.firewood', { x: -6.6, z: -31.6, rotation: 0.6, seed: 1 });
  map.place('log.fallen', { x: -1, z: -26.6, rotation: 1.2, seed: 2, scale: 0.8 });
  for (const [x, z, scale, seed] of [[4.5, -36.5, 1.25, 1], [7.2, -34, 0.8, 2], [-7, -78, 1.2, 1], [-3, -81, 1.35, 2], [-10.5, -75, 0.8, 1]]) map.place('tree.fir', { x, z, scale, seed });
  map.place('rock.cluster', { x: 5.5, z: -30, scale: 0.75, seed: 2, sink: 0.25, rotation: 2 });
  map.place('marker.cairn', { x: 124.6, z: 34, seed: 1, rotation: 1 });
  t.flatten({ x: fork[0] - 3.4, z: fork[1] - 1.6, radius: 2.5 });
  map.place('sign.post', { x: fork[0] - 3.4, z: fork[1] - 1.6, rotation: 0.5, seed: 2 });

  // Worn, drier patches keep the wide lawns from being one flat green.
  for (const [x, z, radius, seed] of [[-104, 10, 46, 1], [-20, 134, 30, 2], [112, 44, 40, 3], [-66, -36, 34, 4], [40, 128, 22, 5]]) t.paint('dirt', { x, z, radius, falloff: 1, noise: { scale: 11, amount: 1, seed } }, 0.32);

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
  // The shelf and the wall's foot: firs, bushes and fallen rock in small groups.
  const shelf = { area: { x: -86, z: -88, radius: 46 }, avoidWater: true, nearWater: [6, Infinity], variants: 2 };
  map.scatter(['tree.fir', { name: 'bush.round', weight: 0.8 }], { ...shelf, count: 26, height: [33, 46], slope: [0, 38], spacing: 3, scale: [0.7, 1.2], cluster: { scale: 16, threshold: 0.45, seed: 2 }, seed: 7 });
  map.scatter(['tree.fir', { name: 'rock.boulder', weight: 0.8 }], { ...shelf, area: { x: -84, z: -64, radius: 34 }, count: 18, height: [8, 14], slope: [0, 24], spacing: 3, scale: [0.7, 1.4], sink: 0.15, cluster: { scale: 18, threshold: 0.5, seed: 6 }, mask: (x, z) => smooth(20, 8, Math.abs(along(foot, x) + 9 - z)), seed: 8 });
  map.scatter('tree.fir', { count: 9, area: { x: 122, z: -62, radius: 20 }, spacing: 5, grass: true, scale: [0.8, 1.4], variants: 2, seed: 2 });
  // A few single trees that frame the way.
  for (const [x, z, scale, seed] of [[7, 149, 1.35, 2], [-40, 78, 1.1, 1], [96, 52, 1.25, 2], [156, 22, 1.4, 4], [-120, 8, 1.4, 1], [-114, 15, 0.9, 2]]) map.place('tree.oak', { x, z, scale, seed, rotation: seed * 2 });
  for (const [x, z, scale, seed] of [[46, 141, 1.1, 1], [49.5, 137, 0.9, 2], [-109, 8, 0.8, 2]]) map.place('tree.birch', { x, z, scale, seed, rotation: seed });

  // --- flowers, shore, rocks ------------------------------------------------
  map.meadow({ area: { x: 110, z: 60, radius: 55, falloff: 0.4 }, flowers: ['flower.poppy', 'flower.daisy'], density: 2, tufts: 0.6, seed: 2 });
  map.meadow({ area: { x: -12, z: 112, radius: 40, falloff: 0.4 }, flowers: ['flower.daisy', 'flower.lavender'], density: 2, tufts: 0.6, seed: 4 });
  // Drifts of one kind each along the lookout and the lake meadow.
  const drift = (name, x, z, angle, length, width, density, seed) => map.scatter(name, { area: { x, z, radius: length }, density, spacing: 0.35, grass: true, variants: 2, seed,
    mask: (px, pz) => { const u = (px - x) * Math.cos(angle) + (pz - z) * Math.sin(angle), v = (pz - z) * Math.cos(angle) - (px - x) * Math.sin(angle) + Math.sin(u * 0.4); return Math.max(0, 1 - (v / width) ** 2) * (1 - smooth(length * 0.5, length, Math.abs(u))); } });
  drift('flower.daisy', 33, 150, -0.5, 11, 2, 3, 1);
  drift('flower.lavender', 34, 160, 0.4, 6, 1.4, 3, 2);
  drift('flower.poppy', 32, 126, -0.4, 15, 2.6, 2.2, 3);
  drift('flower.poppy', 92, 78, 0.8, 20, 3.5, 2, 4);
  drift('flower.daisy', 12, 190, 1.2, 14, 2.2, 1.6, 6);
  drift('flower.lavender', -30, 100, 0.5, 16, 2.4, 2.2, 5);
  map.shore({ stones: 0.6, seed: 1 });
  // Reeds and stones gather on some stretches of the outlet and leave others open.
  map.scatter(['reed.cattail', { name: 'rock.small', weight: 0.5 }], { area: { points: [[44, 70], [60, 94], [62, 130], [72, 156]], width: 16 }, density: 0.7, spacing: 0.5, nearWater: [0, 1.4], scale: [0.7, 1.3], variants: 1, cluster: { scale: 13, threshold: 0.56, softness: 0.05, seed: 4 }, seed: 9 });
  // Rocks frame the foot of the falls.
  for (const [x, z, scale, seed] of [[-46.5, -83, 2, 1], [-31.5, -84.5, 1.7, 2], [-29.5, -80.5, 1, 1]]) map.place('rock.boulder', { x, z, scale, seed, sink: 0.3, rotation: x });
  map.scatter(['rock.cluster', { name: 'rock.boulder', weight: 1.5 }], { area: { x: 62, z: 2, radius: 34 }, count: 9, spacing: 5, slope: [0, 24], height: [9.4, 14], nearWater: [2, Infinity], sink: 0.2, scale: [0.6, 1.3], variants: 2, seed: 5 });
  map.scatter(['rock.cluster', { name: 'rock.boulder', weight: 1.5 }], { area: { x: -38, z: -66, radius: 24 }, count: 9, spacing: 4, slope: [0, 34], nearWater: [0.5, 9], sink: 0.2, scale: [0.6, 1.4], variants: 2, seed: 6 });
  map.place('rock.cluster', { x: 34, z: 157.5, scale: 0.9, seed: 1, sink: 0.25, rotation: 1 });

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
  map.view({ position: [25, t.heightAt(25, 172) + 1.9, 172], target: [26, 16, -20] });

  // Things one walks on or through do not block the way.
  for (const i of map.scatterer.instances) if (/^(bridge|stone|ruin.floor|ruin.crescent)/.test(i.name)) i.radius = 0;
}
