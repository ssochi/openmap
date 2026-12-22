// The ground interface of the explorer's controls (physics.js) for a WorldMap: heights, water, props and
// how far from the map the camera may go. No DOM: tests build it for the real maps in Node.
import { PropGrid } from './collision.js';
import { flyCeiling } from './physics.js';
import { propCircles } from './props.js';

/** Maps without a sea or a horizon end at a cut edge: walkers and flyers stay away from it. */
export const hasCutEdge = (map) => !map.horizonOptions && !map.waters.some((w) => w.kind === 'sea');

export function groundOf(map) {
  const terrain = map.terrain;
  const cut = hasCutEdge(map);
  const ground = {
    heightAt: (x, z) => terrain.heightAt(x, z),
    waterAt: (x, z) => map.waterLevelAt(x, z),
    inBounds: (x, z, margin = 0) => terrain.inBounds(x, z, margin),
    size: map.size,
    ceiling: flyCeiling(map.size, terrain.minMax().max),
    props: new PropGrid(propCircles(map), map.size),
  };
  if (cut) {
    ground.margin = Math.min(40, map.size * 0.08);
    ground.flyRadius = map.size * 0.8;
  }
  return ground;
}

/** Dry enough to stand on (wading depth at most) and not a cliff face. */
export function isDry(ground, x, z, depth = 0.4) {
  const h = ground.heightAt(x, z);
  if (!ground.inBounds(x, z, (ground.margin ?? 2) + 1) || ground.waterAt(x, z) - h > depth) return false;
  return Math.abs(ground.heightAt(x + 1.5, z) - h) < 1.5 && Math.abs(ground.heightAt(x, z + 1.5) - h) < 1.5;
}

/** Nearest standing place to (x, z) searched in rings: { x, z, distance } or null. */
export function nearestDry(ground, x, z, reach = ground.size * 1.5) {
  const half = ground.size / 2 - (ground.margin ?? 2) - 1;
  // From outside the map: start at the nearest point inside.
  const cx = Math.min(half, Math.max(-half, x)), cz = Math.min(half, Math.max(-half, z));
  for (let r = 0; r <= reach; r += Math.max(3, r * 0.06)) {
    const n = r === 0 ? 1 : Math.max(8, Math.min(96, Math.round((2 * Math.PI * r) / 6)));
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2;
      const px = cx + Math.cos(a) * r, pz = cz + Math.sin(a) * r;
      if (isDry(ground, px, pz)) return { x: px, z: pz, distance: Math.hypot(px - x, pz - z) };
    }
  }
  return null;
}
