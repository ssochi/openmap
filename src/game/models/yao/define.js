// Turns a species { id, height, radius, gait, build(level) -> { rig, parts: [[mesh, bone], ...] }, move(out, a, ACT) } into an actor.
import { merge } from '../../../modeler/index.js';
import { defineActor } from '../../actors.js';
import { act, finish } from './motion.js';
import { onBone } from './kit.js';

export function defineYao({ id, height, radius, gait, build, move, ...rest }) {
  return defineActor({
    id, height, radius,
    size: 1.15, // decides the distances of the lighter levels: a phone shows the full model in battle
    stride: height, far: 95, capacity: 16, lean: 0.5,
    ...rest,
    model(level) {
      const { rig, parts } = build(level);
      return { rig, mesh: merge(parts.map(([mesh, bone, weight]) => (bone === undefined ? mesh : onBone(rig, mesh, bone, weight)))) };
    },
    pose(out, a) {
      move(out, a, act(a, gait));
      finish(out, a);
    },
  });
}
