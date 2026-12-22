// How a companion rides along in the basket or the sidecar (animation 'ride'): it sits still, looks about, leans with
// the vehicle, and what is loose on it - ears, leaves, lids, fans - flies back and flutters in the wind.
// Reads actor.ride, which vehicles.js: seatGuest() fills in: way (m, grows), roll, pitch (rad), bump (0..1).
const { sin, exp, min, max } = Math;
const ease = (a, b, x) => { const t = min(1, max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

/** Sets the body language A of this frame; returns how strong the wind is, 0..1. */
export function rideAlong(A, a) {
  const r = a.ride ?? {}, s = (a.along ??= { way: r.way ?? 0, v: 0 }), T = a.time ?? 0, own = (a.seed ?? 0) * 6.3;
  if (A.dt > 0) { s.v += (min(30, max(0, ((r.way ?? 0) - s.way) / A.dt)) - s.v) * (1 - exp(-A.dt * 6)); s.way = r.way ?? 0; }
  const wind = ease(2, 13, s.v), bump = min(1, r.bump ?? 0), cheer = ease(0.55, 0.8, sin(T * 0.8 + own)) * ease(5, 9, s.v);
  A.roll += (r.roll ?? 0) * 1.15 + 0.02 * sin(T * 3.1 + own) * wind; A.pitch += (r.pitch ?? 0) - 0.05 * wind; // nose into the wind
  A.lift += 0.07 * bump; A.squash *= 1 + 0.012 * sin(T * 21) * wind - 0.1 * bump;
  A.twist += 0.28 * ease(0.3, 0.9, sin(T * 0.47 + own)) - 0.28 * ease(0.3, 0.9, -sin(T * 0.47 + own));
  A.mouth = max(0.75 * cheer, 0.25 * wind, 0.8 * bump); A.wide = 0.2 * bump;
  if (!a.mood || a.mood === 'calm') A.face = cheer > 0.5 ? 'happy' : 'calm';
  return wind;
}
/** What the wind adds to the spring of the loose parts. */
export const flutter = (a, wind) => wind * (0.34 + 0.16 * sin((a.time ?? 0) * 17 + (a.seed ?? 0) * 9) + 0.08 * sin((a.time ?? 0) * 29));
