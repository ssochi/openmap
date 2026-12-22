// Benchmark scene 3 - "lake": late afternoon on a rocky rise above a bay with islands. A path winds
// down to a camp on the shore; plank bridges hop from rock to rock to an islet with an old gateway,
// and a natural arch and sea stacks stand in the glitter of the low sun. Original layout
// (see docs/benchmark.md).
export const config = { size: 1536, resolution: 1025, seed: 47 };

const SEA = 2.5;

export default function build(map) {
  const t = map.terrain;
  const clamp01 = (v) => Math.min(1, Math.max(0, v));
  t.fill(6);
  t.noise({ amplitude: 26, scale: 460, octaves: 3, seed: 9 });
  t.raise(-16, { x: 0, z: 60, radius: 430, falloff: 0.9 });             // the lake basin
  t.raise(46, { x: 470, z: 200, radius: 190, falloff: 0.8 });           // the rise we stand on
  // Terraced table lands away from the basin (smooth mask, no visible seam).
  t.terrace({ step: 22, sharpness: 0.85, area: (x, z) => clamp01((Math.hypot(x, z - 60) - 380) / 160) });
  // A range closing the far shore, lower wooded hills stepping down to the water in front of it.
  t.mountain({ x: -330, z: -400, radius: 280, height: 60, peaks: 4, stretch: 2.2, angle: 0.25, roughness: 0.4, seed: 5 });
  t.mountain({ x: 420, z: -420, radius: 260, height: 50, peaks: 3, stretch: 2.0, angle: -0.2, roughness: 0.4, seed: 6 });
  t.mountain({ x: -460, z: -660, radius: 460, height: 190, peaks: 4, stretch: 1.8, angle: 0.2, roughness: 0.5, seed: 2 });
  t.mountain({ x: 220, z: -720, radius: 460, height: 225, peaks: 4, stretch: 1.9, angle: -0.05, roughness: 0.5, seed: 3 });
  t.mountain({ x: 760, z: -330, radius: 380, height: 160, peaks: 3, stretch: 1.6, angle: -1.0, roughness: 0.5, seed: 4 });

  // Deepen the shallows, or noise leaves hundreds of tiny sand specks at water level.
  t.apply((x, z, h) => h - 3.4 * (1 - clamp01((h - 1) / 6)), (x, z) => clamp01((z + 80) / 60) * clamp01((240 - x) / 60));

  // The bay at the foot of the rise, open to the main lake towards the low sun.
  t.raise(-9, { points: [[225, 262], [150, 300], [40, 335], [-60, 350]], width: 215, falloff: 0.45, noise: { scale: 60, amount: 0.35, seed: 4 } });
  t.hill({ x: 330, z: 345, radius: 95, height: 9 });                    // southern headland
  t.hill({ x: 205, z: 128, radius: 75, height: 9 });                    // wooded neck in the north
  t.noise({ amplitude: 1.8, scale: 55, octaves: 3, seed: 3 });
  // The gate islet: one steep hump, then the footings of the bridges.
  t.plateau({ x: 238, z: 232, radius: 34, height: 5.5, falloff: 0.5, noise: { scale: 15, amount: 0.6, seed: 8 } });
  t.plateau({ x: 234, z: 236, radius: 21, height: 13.5, falloff: 0.5, noise: { scale: 12, amount: 0.5, seed: 3 } });
  // A ramp climbs around the islet to the gate.
  const RAMP = [[266, 213, 3.6], [263, 222, 5.2], [260, 232, 7.6], [254, 240, 10.4], [247, 240, 12.8], [240, 236, 13.5]];
  const rampAt = (x, z) => { // [distance, height] of the nearest point on the ramp
    let best = [Infinity, 0];
    for (let i = 1; i < RAMP.length; i++) {
      const [ax, az, ah] = RAMP[i - 1], [bx, bz, bh] = RAMP[i], dx = bx - ax, dz = bz - az;
      const k = clamp01(((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz));
      const d = Math.hypot(x - ax - dx * k, z - az - dz * k);
      if (d < best[0]) best = [d, ah + (bh - ah) * k];
    }
    return best;
  };
  const crag = (x, z) => 1 - clamp01((t.heightAt(x, z) - 90) / 40);
  t.plateau({ x: 312, z: 208, radius: 26, height: 4.4, falloff: 0.7 });   // level ground for the camp
  // Bridge line: shore, a rock in the strait, islet. The rock is part of the terrain (nothing hangs in the air).
  const LINE = [[288, 208], [277, 210.5], [266, 213]];
  const DECK = SEA + 1.1;
  t.plateau({ points: [[304, 208], [288, 208]], width: 11, height: DECK, falloff: 0.7 });
  for (const [x, z] of LINE) t.plateau({ x, z, radius: 4.2, height: DECK, falloff: 0.55 });
  // Land that would be cut off at the map's edge sinks into the lake instead.
  const half = config.size / 2;
  t.hill({ x: -165, z: 415, radius: 70, height: 9 });
  t.hill({ x: -300, z: 315, radius: 60, height: 6 });
  t.apply((x, z, h) => {
    const edge = z > -60 ? Math.min(half - z, half - Math.abs(x)) : z > -260 && x < 0 ? half + x : 999;
    const k = clamp01(edge / 110);
    return edge > 110 ? h : -7 + (h + 7) * k * k * (3 - 2 * k);
  });
  t.crags({ amplitude: 7, scale: 24, seed: 2, area: crag });
  t.apply((x, z, h) => {
    const [d, y] = rampAt(x, z), k = clamp01((d - 1.6) / 4);
    return y + (h - y) * k * k * (3 - 2 * k);
  }, { x: 254, z: 227, radius: 26, falloff: 0 });
  t.rockSlope = 39;
  t.rockStyle = { strata: 0.3, blocks: 0.5 };

  map.colors({ grassA: '#86b84a', grassB: '#6aa040', grassDry: '#a9b858', rockA: '#bdb6a6', rockB: '#8a8376', sand: '#d2c69a', dirt: '#b39d72', dirtDark: '#8d7650' },
    { shallow: '#58c7b8', deep: '#2f7fa6' });
  t.paintWhere('sand', { height: [-40, SEA + 0.55], slope: [0, 40], blend: 0.5 });
  map.sea(SEA);
  t.path({ points: [[424, 196], [404, 188], [390, 186], [376, 190], [362, 198], [347, 200], [334, 197], [322, 200], [306, 204], [288, 208]], width: 2 });
  t.path({ points: RAMP.map(([x, z]) => [x, z]), width: 1.7 });
  for (const [x, z] of LINE.slice(1, 2)) t.paint('rock', { x, z, radius: 6, falloff: 0.3 });
  const camp = [309, 211];
  t.paint('dirt', { x: camp[0], z: camp[1], radius: 6.5, falloff: 0.6, noise: { scale: 4, amount: 0.7, seed: 1 } }, 0.9);

  // Orientation helpers: turn an asset's X axis along (dx, dz), or its front (+Z) towards (dx, dz).
  const along = (dx, dz) => Math.atan2(-dz, dx), facing = (dx, dz) => Math.atan2(dx, dz);

  // ---- The gate islet: bridges, broken gateway, natural arch and stacks against the light.
  for (let i = 0; i < 2; i++) {
    const [ax, az] = LINE[i], [bx, bz] = LINE[i + 1];
    map.place('bridge.plank', { x: (ax + bx) / 2, z: (az + bz) / 2, y: DECK, rotation: along(bx - ax, bz - az), scale: 1.3, seed: i + 1, collide: false });
  }
  const sunward = facing(0.93, -0.37);
  map.place('ruin.arch', { x: 238, z: 236, rotation: sunward, scale: 2.7, seed: 3, sink: 0.12 });
  map.place('ruin.wall', { x: 235, z: 227, rotation: sunward, scale: 1.8, seed: 3, sink: 0.15 });
  map.place('ruin.column', { x: 240.5, z: 244.5, rotation: 0.4, scale: 2.2, seed: 2, sink: 0.1 });
  map.place('tree.pine', { x: 231, z: 247, scale: 1, seed: 3 });
  map.place('rock.arch', { x: 207, z: 286, y: SEA - 1.8, rotation: along(-0.4, 0.92), scale: 3.9, seed: 1 });
  map.place('rock.seastack', { x: 186, z: 326, y: SEA - 0.8, rotation: 1.2, scale: 1.9, seed: 4 });
  map.place('rock.seastack', { x: 172, z: 338, y: SEA - 0.4, rotation: 3.2, scale: 1.05, seed: 2 });

  // ---- Camp on the shore.
  map.place('camp.leanto', { x: 313, z: 214.5, rotation: facing(-0.75, -0.65), seed: 1 });
  map.place('camp.fire', { x: camp[0], z: camp[1], seed: 1 });
  map.light({ x: camp[0], z: camp[1], height: 0.9, intensity: 5, range: 12 });
  map.place('camp.firewood', { x: 309.5, z: 216, rotation: facing(-0.2, -1), seed: 2 });
  map.place('rock.cluster', { x: 313.5, z: 197, rotation: 1, scale: 0.75, seed: 3, sink: 0.25 });
  map.scatter(['flower.daisy', 'flower.wild'], { area: { points: [[322, 206], [312, 208], [303, 199]], width: 7, falloff: 1 }, density: 1.1, spacing: 0.45, grass: true, cluster: { scale: 5, threshold: 0.5, seed: 6 }, seed: 6 });
  map.place('log.driftwood', { x: 306.3, z: 209.6, rotation: along(0.5, 0.85), scale: 0.9, seed: 2 });

  // ---- Groves: big, separate masses with open lawn between them.
  const grove = (x, z, radius, count, kinds, seed, scale = [0.9, 1.35]) => {
    const area = { x, z, radius, falloff: 0.5, noise: { scale: radius * 0.6, amount: 0.7, seed } };
    map.scatter(kinds, { area, count, spacing: 5, slope: [0, 28], height: [SEA + 1.2, 90], nearWater: [4, Infinity], grass: true, scale, seed: `grove-${seed}` });
    map.scatter('bush.round', { area, count: Math.round(count * 0.7), spacing: 2.5, slope: [0, 28], height: [SEA + 0.8, 90], nearWater: [2, Infinity], grass: true, seed: `grove-bush-${seed}` });
  };
  const OAKS = ['tree.oak', { name: 'tree.birch', weight: 0.3 }], FIRS = ['tree.spruce', { name: 'tree.pine', weight: 0.6 }];
  grove(205, 122, 52, 34, OAKS, 1);                                      // the neck, right of the islet
  grove(262, 128, 20, 9, FIRS, 2);
  grove(318, 352, 46, 34, FIRS, 3);                                      // southern headland
  grove(270, 385, 40, 16, OAKS, 4);
  grove(330, 165, 13, 6, OAKS, 5);                                        // above the camp
  grove(-165, 415, 40, 20, FIRS, 6);                                     // islands
  grove(-305, 315, 30, 12, OAKS, 7);
  grove(-590, 400, 70, 40, OAKS, 8);
  grove(40, 60, 60, 20, OAKS, 9);                                        // northern plain
  grove(120, -90, 70, 26, OAKS, 10);
  grove(300, -110, 60, 22, FIRS, 11);
  // Western island: a few old oaks lean over the slope and frame the view across the lake.
  map.place('tree.oak', { x: -541, z: 431, scale: 1.45, seed: 2, rotation: 0.8 });
  map.place('tree.oak', { x: -527, z: 421, scale: 1.2, seed: 3, rotation: 2.2 });
  map.place('tree.oak', { x: -524, z: 452, scale: 1.35, seed: 1, rotation: 4 });
  map.place('rock.cluster', { x: -533, z: 446, rotation: 0.4, scale: 0.8, seed: 5, sink: 0.3 });
  map.scatter(['bush.round', 'bush.heather'], { area: { x: -530, z: 440, radius: 16 }, count: 9, spacing: 2, grass: true, mask: (x, z) => (Math.abs((x + 550) * 0.398 + (z - 445) * 0.917) > 4 ? 1 : 0), seed: 9 });
  // Firs come down from the hills to the north shore in tongues.
  map.scatter(FIRS, { area: { x: -90, z: -150, radius: 230, falloff: 0.4 }, density: 0.012, spacing: 5, slope: [0, 30], height: [SEA + 1.5, 60], nearWater: [6, Infinity], grass: true, scale: [0.8, 1.3], cluster: { scale: 90, threshold: 0.53, seed: 5 }, seed: 12 });

  // ---- Shoreline: reeds in the quiet corners, boulders on the points, pebbles between.
  const clear = (x, z) => (z > 199 && z < 214 && x < 312 ? 0 : 1);         // keep the way to the bridge open
  const bay = { x: 250, z: 250, radius: 190 };
  map.scatter('reed.cattail', { area: bay, density: 0.9, nearWater: [0, 2.2], avoidWater: false, depth: [0, 0.6], slope: [0, 35], scale: [0.8, 1.3], cluster: { scale: 22, threshold: 0.53, seed: 4 }, mask: (x, z) => (Math.hypot(x - 264, z - 217) < 11 ? 0 : clear(x, z)), seed: 1 });
  map.scatter(['rock.boulder', { name: 'rock.slab', weight: 0.5 }], { area: bay, density: 0.035, nearWater: [0, 4], avoidWater: false, depth: [0, 0.8], slope: [0, 45], scale: [0.5, 1.3], sink: 0.25, align: 0.4, cluster: { scale: 26, threshold: 0.56, seed: 9 }, mask: clear, seed: 2 });
  map.scatter('rock.pebbles', { area: bay, density: 0.05, nearWater: [0, 2.5], avoidWater: false, depth: [0, 0.3], slope: [0, 30], align: 0.8, sink: 0.02, scale: [0.8, 1.6], seed: 3 });
  map.place('rock.cluster', { x: 296.5, z: 221, scale: 0.9, seed: 2, sink: 0.25 });

  // ---- Foreground on the rise: a group of rocks beside the path, heather and drifts of flowers.
  map.place('rock.cluster', { x: 355.5, z: 210, rotation: 0.6, scale: 0.9, seed: 5, sink: 0.35, align: 0.4 });
  map.place('rock.boulder', { x: 359.6, z: 210.6, scale: 0.7, seed: 5, sink: 0.3, align: 0.5 });
  map.scatter('bush.heather', { area: { x: 355, z: 210, radius: 9 }, count: 12, spacing: 1.1, grass: true, scale: [0.8, 1.3], seed: 4 });
  map.scatter(['flower.daisy', 'flower.wild'], { area: { points: [[366, 190], [352, 194], [334, 193]], width: 14, falloff: 1 }, density: 0.7, spacing: 0.5, grass: true, slope: [0, 40], cluster: { scale: 7, threshold: 0.55, seed: 2 }, seed: 5 });

  map.forest({ area: { x: -150, z: -420, radius: 420, noise: { scale: 80, amount: 0.8, seed: 2 } }, kind: 'pine', density: 0.8, undergrowth: 0.15, rules: { height: [30, 220], slope: [0, 32] }, seed: 2 });
  map.rocks({ area: { x: 470, z: 200, radius: 150 }, density: 1.2, rules: { mask: (x) => clamp01((x - 385) / 10), grass: true }, seed: 1 });
  map.grass({ height: 0.42 });

  map.environment({
    time: 17.1,
    fogScale: 1,
    look: {
      fog: { color: '#a9c6d6', sunColor: '#ffe2ac', density: 0.0016, heightFalloff: 0.011, max: 0.84 },
      clouds: { cover: 0.38, soft: 0.7, scale: 800 },
    },
  });

  map.post({ outline: 0.35 });

  // Far shores and ranges beyond the water.
  map.horizon({ layers: 3, distance: [1900, 7000], height: [150, 700], gaps: 0.6, seed: 5 });

  // Stand on the rise in the east, looking west-south-west over the water into the low sun.
  const cx = 368, cz = 194.5;
  const h = t.heightAt(cx, cz);
  map.view({ position: [cx, h + 1.8, cz], target: [cx - 300, h - 46, cz + 112] });
}
