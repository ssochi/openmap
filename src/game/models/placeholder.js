// Stand-in models until the real ones exist: an egg with two eyes, or a pawn for people.
import { hull, makeRig, onBone } from '../../assets/animals-kit.js';
import { BODY, defineActor } from '../actors.js';

const rig = makeRig({ body: { pivot: [0, 0, 0], axis: 'y', channel: 0 } });
export function placeholder(id, color, height, person = false) {
  const w = person ? 0.22 : height * 0.42;
  defineActor({
    id, size: height, height, radius: w, stride: height, lean: person ? 0 : 0.5,
    model: (level) => ({
      rig,
      mesh: onBone(rig, hull(Array.from({ length: 9 }, (_, i) => { const f = i / 8, r = Math.sin(f * Math.PI) ** 0.6; return [w * (f * 2 - 1), height / 2, 0, w * r + 0.01, (height / 2) * r + 0.01]; }),
        ({ z, p }) => (z > w * 0.4 && p.y > height * 0.55 && Math.abs(Math.abs(p.x) - w * 0.35) < w * 0.16 ? '#1c1a22' : color), { sides: 12 >> level }), 'body'),
    }),
    pose(out, a) { BODY.lift = Math.abs(Math.sin(a.phase * Math.PI * 2)) * 0.1 * Math.min(1, a.speed); },
  });
}
