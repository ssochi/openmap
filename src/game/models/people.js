// Heroes and townspeople: one parametric person (people/body.js), a cast (people/cast.js), shared motion (people/poses.js).
import { defineActor } from '../actors.js';
import { person } from './people/body.js';
import { CAST } from './people/cast.js';
import { personPose } from './people/poses.js';

for (const [id, s] of Object.entries(CAST)) {
  defineActor({
    id, size: 1.6, height: s.height + 0.12, radius: 0.24, stride: 1, lean: 0, far: 95, capacity: id.startsWith('hero') ? 8 : 12,
    model: (level) => person(s, level), pose: personPose(s),
  });
}
