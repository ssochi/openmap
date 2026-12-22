// Placeholder of Yunjiao town: only the graded lines.
import { BUILDINGS, ROAD, SIZE, STEPS } from '../src/game/data/places.js';
export const config = { size: SIZE, seed: 11 };
export default function build(map) {
  const t = map.terrain;
  t.fill(14).noise({ amplitude: 1.5, scale: 60 });
  t.hill({ x: -95, z: -210, radius: 120, height: 44 });
  t.path({ points: ROAD.map(([x, z]) => [x, z]), width: 6 });
  t.path({ points: STEPS.map(([x, z]) => [x, z]), width: 2.4 });
  for (const b of BUILDINGS) t.flatten({ x: b.x, z: b.z, radius: 8, height: b.y });
  map.environment({ time: 7.5 });
}
