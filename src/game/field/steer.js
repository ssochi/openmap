// How bodies walk by themselves (yaoguai, the companion, people sent somewhere): towards a goal with a limited turn,
// feeling for a way around what is in front. Pure; allocates nothing.
const PI = Math.PI, TAU = PI * 2;

export const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
export const wrap = (a) => a - TAU * Math.round(a / TAU);
export const damp = (dt, tc) => 1 - Math.exp(-dt / tc);
/** Turns `yaw` towards `to` by at most `most` radians. */
export const turnTo = (yaw, to, most) => yaw + clamp(wrap(to - yaw), -most, most);

const FEEL = [0, 0.35, 0.7, 1.05, 1.4, 1.75, 2.1]; // rad off the wished heading that are tried
const COMMIT = 1.6; // s it keeps to the side it began to go around something
const _p = { x: 0, z: 0 };

/** The fields moveBody() works on. */
export const bodyState = (x, z, yaw = 0) => ({ x, z, yaw, speed: 0, side: 1, hold: 0, stuck: 0, bend: 0, probe: 0 });

/** May a body stand at (x, z), coming from height `h` over `d` metres? */
function passable(ground, x, z, h, d, P) {
  if (ground.push(x, z, _p, P.depth) && Math.abs(_p.x - x) + Math.abs(_p.z - z) > 0.12) return false;
  if ((ground.heightAt(x, z) - h) / d > P.slope) return false;
  return !P.allowed || P.allowed(x, z);
}

/**
 * One step towards (gx, gz) at `want` m/s. P: { turn: rad/s, accel: m/s^2, depth: wading depth, slope: steepest climb
 * (tangent), arrive: slow down within (m), allowed?(x, z) }. b.stuck counts the seconds it could not get on.
 */
export function moveBody(b, ground, gx, gz, want, dt, P) {
  const dx = gx - b.x, dz = gz - b.z, left = Math.sqrt(dx * dx + dz * dz);
  if (left < 0.12) want = 0;
  else if (P.arrive && left < P.arrive) want *= 0.35 + (0.65 * left) / P.arrive;
  if (want > 0.05) {
    const to = Math.atan2(dx, dz);
    b.hold -= dt;
    if ((b.probe -= dt) <= 0) { // look where to go some ten times a second
      b.probe = 0.09;
      const far = Math.min(left, 0.55 + want * 0.22), h = ground.heightAt(b.x, b.z);
      let found = false;
      for (let i = 0; i < FEEL.length && !found; i++) for (let k = 0; k < (i && b.hold <= 0 ? 2 : 1) && !found; k++) {
        const off = FEEL[i] * (k ? -b.side : b.side), a = to + off;
        if (!passable(ground, b.x + Math.sin(a) * far, b.z + Math.cos(a) * far, h, far, P)) continue;
        if (i) { b.side = off > 0 ? 1 : -1; b.hold = COMMIT; }
        b.bend = off;
        found = true;
      }
      if (!found) b.hold = 0; // the other side next time
      b.shut = !found;
    }
    const diff = wrap(to + b.bend - b.yaw);
    b.yaw += clamp(diff, -P.turn * dt, P.turn * dt);
    want *= b.shut ? 0 : clamp(0.25 + 0.75 * Math.cos(diff), 0.1, 1);
  }
  b.speed += clamp(want - b.speed, -P.accel * 1.6 * dt, P.accel * dt);
  if (b.speed < 0.02) { b.speed = Math.max(0, b.speed); b.stuck = b.shut && left > 0.5 ? b.stuck + dt : 0; return left; }
  const ox = b.x, oz = b.z, h = ground.heightAt(ox, oz), d = b.speed * dt;
  let x = ox + Math.sin(b.yaw) * d, z = oz + Math.cos(b.yaw) * d;
  if (ground.push(x, z, _p, P.depth)) { x = _p.x; z = _p.z; }
  const rise = d > 1e-6 ? (ground.heightAt(x, z) - h) / d : 0;
  if (rise > P.slope * 1.5 || (P.allowed && !P.allowed(x, z) && P.allowed(ox, oz))) { x = ox; z = oz; b.speed *= 0.5; b.probe = 0; }
  b.x = x; b.z = z;
  const went = Math.sqrt((x - ox) * (x - ox) + (z - oz) * (z - oz));
  b.stuck = went < d * 0.3 ? b.stuck + dt : Math.max(0, b.stuck - dt * 2);
  return left;
}
