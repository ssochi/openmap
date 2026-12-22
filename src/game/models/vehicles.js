// STAND-IN: plain shapes with the interface of the real models (docs/daoshi/contract.md, "骑车"), replaced as a whole by
// them. Origin on the ground between the wheels, front +Z, left +X. Read from the actor: roll, steer, lean, pitch, susp, fold.
import { box, merge } from '../../modeler/index.js';
import { limb, makeRig, onBone } from '../../assets/animals-kit.js';
import { BODY, defineActor } from '../actors.js';

/** Who fits: the size of each (1 = as on foot); null = too big, runs behind. */
const GUESTS = { zaobeng: [0.74, 1], zaobeng2: [0, 0.8], weishan: [0.8, 1], jieke: [0.8, 1], wulian: [0.75, 1], dingdang: [0.8, 1], juedun: [0, 0.72], dengdengta: [0.7, 0.85], dudeng: [0.8, 1], suisui: [0, 0.75], qingji: [0.9, 1] };
const guests = (i) => Object.fromEntries(Object.entries(GUESTS).map(([id, s]) => [id, s[i] ? { scale: s[i] } : null]));

/** stub: nobody has a pose of his own for it yet, they sit as on a bench (field/ride.js). */
export const VEHICLES = {
  bike: { stub: true, guests: guests(0), seat: [0, 0.735, -0.25], bars: [0.2, 0.905, 0.085], pedals: [0, 0.275, -0.05], guest: [0, 0.665, 0.625], guestSize: 0.5, length: 1.6, wheel: 0.285, half: [0.25, 0.25] },
  moto: { stub: true, guests: guests(1), seat: [0, 0.8, -0.22], bars: [0.2, 0.985, 0.13], pedals: [0, 0.235, 0.07], guest: [-0.76, 0.4, -0.13], guestSize: 0.7, length: 1.95, wheel: 0.31, half: [0.3, 1.2], exhaust: [0.17, 0.27, -0.86] },
};

const put = (v, a, [x, y, z]) => { const s = Math.sin(v.yaw), c = Math.cos(v.yaw); a.x = v.x + c * x + s * z; a.z = v.z - s * x + c * z; a.y = v.y + y - (v.susp ?? 0) + z * Math.tan(v.pitch ?? 0); a.yaw = a.heading = v.yaw; };
/** Puts the hero on the vehicle for this frame; fills hero.ride. */
export function mount(vehicle, hero) {
  const [x, y, z] = VEHICLES[vehicle.kind].seat;
  put(vehicle, hero, [x, y - 0.5, z]);
  Object.assign((hero.ride ??= {}), { kind: vehicle.kind, steer: vehicle.steer, lean: vehicle.lean, pitch: vehicle.pitch, susp: vehicle.susp, pedal: vehicle.pedal });
  return hero;
}
/** Puts a companion in the basket or the sidecar; false when it does not fit. */
export function seatGuest(vehicle, guest) {
  const V = VEHICLES[vehicle.kind], g = V.guests[guest.kind];
  if (!g) return false;
  put(vehicle, guest, V.guest);
  guest.scale = g.scale;
  return true;
}

const bar = (w, h, d, c, [x, y, z]) => box({ size: [w, h, d] }).bevel({ width: Math.min(w, h, d) * 0.3 }).color(c).translate(x, y, z);
const disc = (r, w, c, [x, y, z]) => limb([[r, 0, 0.01, 0.01], [r * 0.7, 0, w, r * 0.72], [0, 0, w, r], [-r * 0.7, 0, w, r * 0.72], [-r, 0, 0.01, 0.01]], c, { sides: 10, x: 1e-6 }).translate(x, y, z);

function vehicle(id, parts, wheels) {
  const rig = makeRig({ all: { axis: 'scale', pivot: [0, 0, 0], channel: 4 }, ...Object.fromEntries(wheels.map((w, i) => [`w${i}`, { parent: 'all', pivot: w, axis: 'x', channel: 0 }])) });
  defineActor({
    id, size: 1.4, height: 1.1, radius: 0.6, stride: 1, lean: 0, far: 80, capacity: 3,
    model: () => ({ rig, mesh: merge(...parts.map((p) => onBone(rig, p, 'all')), ...wheels.map((w, i) => onBone(rig, disc(w[1], 0.05, ({ p }) => (p.y > w[1] ? '#3a3534' : '#8a8580'), w), `w${i}`))) }),
    pose(out, a) { out[0] = (a.roll ?? 0) % (Math.PI * 2); out[4] = a.fold ?? 1; BODY.roll = a.lean ?? 0; BODY.pitch = a.pitch ?? 0; BODY.lift = -(a.susp ?? 0); },
  });
}
vehicle('bike', [bar(0.05, 0.05, 0.75, '#26292e', [0, 0.62, 0]), bar(0.04, 0.4, 0.04, '#26292e', [0, 0.45, 0.4]), bar(0.16, 0.06, 0.24, '#a8622f', [0, 0.72, -0.25]), bar(0.42, 0.04, 0.04, '#ccd2d6', [0, 0.9, 0.1]), bar(0.34, 0.26, 0.26, '#d6a35c', [0, 0.72, 0.62])], [[0, 0.285, -0.5], [0, 0.285, 0.48]]);
vehicle('moto', [bar(0.26, 0.3, 0.9, '#d9cfa4', [0, 0.6, 0.05]), bar(0.24, 0.08, 0.5, '#5a3a2a', [0, 0.78, -0.3]), bar(0.44, 0.04, 0.04, '#ccd2d6', [0, 0.98, 0.15]), bar(0.55, 0.36, 1.3, '#8f9a63', [-0.76, 0.42, 0])], [[0, 0.31, -0.62], [0, 0.31, 0.68], [-1.12, 0.26, -0.2]]);

defineActor({ // follows a.on
  id: 'ride-helmet', size: 1.5, height: 1.6, radius: 0.2, stride: 1, lean: 0, far: 60, capacity: 2,
  model: () => { const rig = makeRig({ root: { pivot: [0, 0, 0], axis: 'y', channel: 15 } }); return { rig, mesh: onBone(rig, limb([[-0.17, 1.42, 0.03, 0.03], [-0.08, 1.45, 0.17, 0.08], [0.08, 1.45, 0.17, 0.08], [0.18, 1.42, 0.03, 0.03]], '#c8402f', { sides: 10, x: 1e-6 }), 'root') }; },
  pose(out, a) { const h = a.on; if (h) { a.x = h.x; a.y = h.y; a.z = h.z; a.yaw = a.heading = h.yaw; } },
});

const slip = makeRig({ root: { pivot: [0, 0, 0], axis: 'y', channel: 15 } });
defineActor({
  id: 'ride-slip', size: 0.5, height: 0.36, radius: 0.12, stride: 1, lean: 0, far: 40, capacity: 3,
  model: () => ({ rig: slip, mesh: onBone(slip, merge(bar(0.17, 0.36, 0.012, '#f6d77a', [0, 0.18, 0]), bar(0.1, 0.1, 0.02, '#e2482f', [0, 0.24, 0])), 'root') }),
  pose(out, a) { BODY.pitch = a.pitch ?? 0; BODY.roll = a.lean ?? 0; },
});
