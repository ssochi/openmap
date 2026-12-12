// Movement physics of the explorer (src/explore/controls.js): walking, swimming and flying over a
// heightfield, picking the ground under a view ray, joystick and mouse-wheel mappings.
// Pure functions on plain objects - no three.js, no DOM - so tests/explore-controls.test.js can drive
// them with fake grounds.
//
// Units: metres, seconds, radians. Y is up, north = -Z. yaw = 0 looks north and a positive yaw turns
// left (counter-clockwise seen from above, like three's Object3D.rotation.y); pitch > 0 looks up.
//
// ground: { heightAt(x, z), waterAt?(x, z) -> water level or -Infinity, inBounds?(x, z, margin), size? }
// (size is the side of the square map, which spans [-size/2, size/2]).

export const WALK = Object.freeze({
  eye: 1.7, // eye above the ground (m)
  walkSpeed: 4.5, // m/s
  runSpeed: 11,
  accelTime: 0.15, // rest -> full speed (s)
  stopTime: 0.1, // full speed -> rest (s)
  airControl: 0.3, // share of the ground acceleration available in the air
  jumpSpeed: 6.5, // m/s
  gravity: 22, // m/s^2
  terminal: 55, // fastest fall (m/s)
  coyoteTime: 0.1, // a jump still works this long after walking off an edge (s)
  jumpBuffer: 0.12, // a jump pressed this long before landing fires on landing (s)
  stickSlope: 50, // descending ground up to this slope (deg) is followed; steeper drops become falls
  slowSlope: 35, // walking uphill gets slower above this slope (deg) ...
  steepSlope: 75, // ... down to minSlopeFactor at this slope
  minSlopeFactor: 0.25,
  climbRate: 4, // most vertical speed when walking up steep ground (m/s; running: x1.4)
  swimDepth: 1.3, // water deeper than this (m) is swum
  swimExitDepth: 1.2, // ... and left again below this (hysteresis)
  swimEye: 0.45, // eye above the water surface while swimming (m)
  swimSpeed: 2.5,
  swimFastSpeed: 4,
  swimAccelTime: 0.4,
  swimStopTime: 0.6,
  swimEase: 0.2, // time constant of the eye settling on the water surface (s)
  viewEase: 0.06, // time constant of the eye catching up when the body stepped up (s) ...
  viewEaseDown: 0.04, // ... and when it went down (shorter: little float when running downhill)
  maxViewLag: 0.6, // the eye never trails the body by more than this (m)
  margin: 2, // stay this far inside the map (m)
});

export const FLY = Object.freeze({
  speed: 25, // default base speed (m/s)
  minSpeed: 3,
  maxSpeed: 400,
  wheelStep: 1.25, // base speed factor per mouse-wheel notch
  boost: 4, // Shift
  ease: 0.15, // time constant of the velocity (s)
  clearance: 1.5, // least height above max(ground, water) (m)
  radius: 1.6, // horizontal limit: size * radius from the origin
  ceiling: 1500, // altitude limit: max(size, ceiling)
});

export const PICK = Object.freeze({
  maxDistance: 800, // longest ground ray (m)
  step: 2, // first marching step (m), growing with the distance
  growth: 0.02,
  fallback: 40, // no hit: the point this far ahead, dropped onto the ground
});

export const STICK = Object.freeze({
  radius: 60, // px
  deadZone: 0.15,
  walk: 0.6, // below: analog walking speed; from here to `run`: full walking speed
  run: 0.85, // above: running ...
  runExit: 0.78, // ... until the deflection drops below this
});

export const MAX_DT = 0.25;
const DEG = 180 / Math.PI;
const TAN_STICK = Math.tan(WALK.stickSlope / DEG);

// ------------------------------------------------------------------ helpers

const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const smoothstep = (a, b, x) => {
  const t = clamp((x - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};
// Math.hypot is not inlined by V8 and boxes its result: these keep the per-frame paths allocation-free.
export const len2 = (x, y) => Math.sqrt(x * x + y * y);
export const len3 = (x, y, z) => Math.sqrt(x * x + y * y + z * z);
/** A finite number or the default (NaN, Infinity, strings and booleans become d). */
const num = (v, d = 0) => (typeof v === 'number' && Number.isFinite(v) ? v : d);
/** Clamped time step: NaN / negative -> 0, huge -> MAX_DT. */
export const safeDt = (dt) => (dt > 0 ? (dt < MAX_DT ? dt : MAX_DT) : 0);

export function heightOf(ground, x, z) {
  const h = ground.heightAt(x, z);
  return Number.isFinite(h) ? h : 0;
}

export function waterOf(ground, x, z) {
  if (typeof ground.waterAt !== 'function') return -Infinity;
  const w = ground.waterAt(x, z);
  return Number.isFinite(w) ? w : -Infinity;
}

export function insideMap(ground, x, z, margin = 0) {
  if (typeof ground.inBounds === 'function') return !!ground.inBounds(x, z, margin);
  const size = num(ground.size);
  if (!(size > 0)) return true;
  const h = size / 2 - margin;
  return x >= -h && x <= h && z >= -h && z <= h;
}

/** Highest of ground and water at (x, z); points outside the map use the nearest edge point. */
export function floorAt(ground, x, z) {
  const size = num(ground.size);
  if (size > 0) {
    const h = size / 2;
    x = clamp(x, -h, h);
    z = clamp(z, -h, h);
  }
  const g = heightOf(ground, x, z), w = waterOf(ground, x, z);
  return w > g ? w : g;
}

/** Heading in degrees clockwise from north (-Z) of a horizontal direction, 0..360. */
export function headingOf(dx, dz) {
  if (!(Math.abs(dx) + Math.abs(dz) > 0)) return 0;
  const h = Math.atan2(dx, -dz) * DEG;
  return h < 0 ? h + 360 : h >= 360 ? h - 360 : h;
}

/** Yaw / pitch (radians, see top) of a view direction. Writes into out = { yaw, pitch }. */
export function yawPitchOf(dx, dy, dz, out = { yaw: 0, pitch: 0 }) {
  const len = len3(dx, dy, dz);
  if (!(len > 1e-12)) return out;
  out.pitch = Math.asin(clamp(dy / len, -1, 1));
  if (Math.abs(dx) + Math.abs(dz) > 1e-12 * len) out.yaw = Math.atan2(-dx, -dz);
  return out;
}

// --------------------------------------------------------------- walking

export function createWalkState(x = 0, y = 0, z = 0) {
  return {
    x, y, z, // body eye position (the camera adds viewOffset and effects)
    vx: 0, vy: 0, vz: 0,
    grounded: false,
    swimming: false,
    airTime: 0, // seconds since leaving the ground
    jumped: false, // the current airborne phase started with a jump (no coyote jump)
    jumpBuffer: 0,
    viewOffset: 0, // eye minus body: eases vertical steps of the body (m)
    stopRate: 0, // deceleration since the input was released (m/s^2), 0 while moving
    landed: 0, // impact speed of a landing in the last step (m/s), 0 if none
    splash: false, // fell into deep water in the last step
    speed: 0, // horizontal speed (m/s)
    ground: 0, // ground height under the walker after the last step
    water: -Infinity, // water level there (-Infinity on dry land)
  };
}

/** Put a walker on the ground (or on deep water) at (x, z), at rest. */
export function placeWalker(s, ground, x, z, P = WALK) {
  s.x = num(x);
  s.z = num(z);
  clampInside(s, ground, P.margin);
  const h = heightOf(ground, s.x, s.z), w = waterOf(ground, s.x, s.z);
  s.ground = h;
  s.water = w;
  s.swimming = w - h > P.swimDepth;
  s.grounded = !s.swimming;
  s.y = s.swimming ? w + P.swimEye : h + P.eye;
  s.vx = s.vy = s.vz = 0;
  s.airTime = 0;
  s.jumped = false;
  s.jumpBuffer = 0;
  s.viewOffset = 0;
  s.stopRate = 0;
  s.landed = 0;
  s.splash = false;
  s.speed = 0;
  return s;
}

function clampInside(s, ground, margin) {
  if (insideMap(ground, s.x, s.z, margin)) return;
  const size = num(ground.size);
  if (!(size > 0)) return;
  const h = Math.max(0, size / 2 - margin);
  s.x = clamp(s.x, -h, h);
  s.z = clamp(s.z, -h, h);
}

function repairWalk(s, ground, P) {
  if (!Number.isFinite(s.x) || !Number.isFinite(s.z)) { s.x = 0; s.z = 0; }
  if (!Number.isFinite(s.y)) { s.y = heightOf(ground, s.x, s.z) + P.eye; s.grounded = false; }
  if (!Number.isFinite(s.vx)) s.vx = 0;
  if (!Number.isFinite(s.vy)) s.vy = 0;
  if (!Number.isFinite(s.vz)) s.vz = 0;
  if (!Number.isFinite(s.viewOffset)) s.viewOffset = 0;
  if (!Number.isFinite(s.airTime)) s.airTime = 0;
  if (!Number.isFinite(s.jumpBuffer)) s.jumpBuffer = 0;
  if (!Number.isFinite(s.stopRate)) s.stopRate = 0;
}

/** Move (vx, vz) toward (tx, tz) by at most maxDelta. */
function approach(s, tx, tz, maxDelta) {
  const dx = tx - s.vx, dz = tz - s.vz;
  const d = len2(dx, dz);
  if (d <= maxDelta || d < 1e-9) {
    s.vx = tx;
    s.vz = tz;
  } else {
    s.vx += (dx / d) * maxDelta;
    s.vz += (dz / d) * maxDelta;
  }
}

/** 1 / (most vertical speed) when walking up a slope of `deg` degrees: 0 (no cap) up to slowSlope. */
const invClimb = (deg, run, P) => smoothstep(P.slowSlope, P.slowSlope + 15, deg) / (P.climbRate * (run ? 1.4 : 1));

/**
 * Speed factor for walking along (ux, uz) (unit vector) at `speed` m/s: 1 on flat ground, downhill
 * and gentle slopes; uphill steeper than slowSlope gets slower, and the climb rate is capped on
 * very steep ground (a 10 m cliff is scrambled up in a few seconds instead of popping up).
 */
function uphillFactor(ground, x, z, h0, ux, uz, speed, run, P) {
  const probe = 0.75;
  const rise = (heightOf(ground, x + ux * probe, z + uz * probe) - h0) / probe;
  if (!(rise > 0)) return 1;
  const deg = Math.atan(rise) * DEG;
  if (deg <= P.slowSlope) return 1;
  let k = 1 - (1 - P.minSlopeFactor) * smoothstep(P.slowSlope, P.steepSlope, deg);
  const climb = speed * k * rise * invClimb(deg, run, P);
  if (climb > 1) k /= climb;
  return k;
}

/**
 * One step of walking / swimming. Mutates and returns `s` (see createWalkState).
 * input: { forward, right (-1..1, the vector is clamped to length 1 - analog sticks give less),
 *          yaw, run, jump (pressed since the last step) }
 */
export function stepWalk(s, input, dt, ground, P = WALK) {
  dt = safeDt(dt);
  repairWalk(s, ground, P);
  s.landed = 0;
  s.splash = false;
  clampInside(s, ground, P.margin);

  // Intent: a world direction whose length is the analog magnitude.
  let f = num(input.forward), r = num(input.right);
  let mag = len2(f, r);
  if (mag > 1) { f /= mag; r /= mag; mag = 1; }
  const yaw = num(input.yaw);
  const sy = Math.sin(yaw), cy = Math.cos(yaw);
  const dirX = cy * r - sy * f, dirZ = -sy * r - cy * f;
  const run = !!input.run;
  if (input.jump) s.jumpBuffer = P.jumpBuffer;

  // Horizontal velocity: quick, smooth acceleration on the ground, little steering in the air.
  const ox = s.x, oz = s.z;
  const h0 = heightOf(ground, ox, oz);
  const top = s.swimming ? (run ? P.swimFastSpeed : P.swimSpeed) : run ? P.runSpeed : P.walkSpeed;
  const k = s.grounded && mag > 1e-6 ? uphillFactor(ground, ox, oz, h0, dirX / mag, dirZ / mag, top * mag, run, P) : 1;
  const cur = len2(s.vx, s.vz);
  let rate;
  if (mag > 0) {
    s.stopRate = 0;
    rate = (Math.max(top, cur) / (s.swimming ? P.swimAccelTime : P.accelTime)) * (s.grounded || s.swimming ? 1 : P.airControl);
  } else if (s.grounded || s.swimming) {
    // Released: a constant deceleration that stops from the current speed within stopTime.
    if (!(s.stopRate > 0)) s.stopRate = s.swimming ? Math.max(cur, P.swimSpeed) / P.swimStopTime : Math.max(cur, P.walkSpeed) / P.stopTime;
    rate = s.stopRate;
  } else {
    rate = 0; // in the air without input: keep the momentum
  }
  approach(s, dirX * top * k, dirZ * top * k, rate * dt);

  // Move; at the map edge slide along it instead of stopping.
  let nx = ox + s.vx * dt, nz = oz + s.vz * dt;
  if (!insideMap(ground, nx, nz, P.margin) && insideMap(ground, ox, oz, P.margin)) {
    if (insideMap(ground, nx, oz, P.margin)) { nz = oz; s.vz = 0; }
    else if (insideMap(ground, ox, nz, P.margin)) { nx = ox; s.vx = 0; }
    else { nx = ox; nz = oz; s.vx = 0; s.vz = 0; }
  }
  // Running into a steep face: the step itself never climbs faster than the cap (the probe above
  // sees a cliff only shortly before, and momentum would carry the body up it in a few frames).
  let h = nx === ox && nz === oz ? h0 : heightOf(ground, nx, nz);
  if (s.grounded && dt > 0 && h > h0) {
    const d = len2(nx - ox, nz - oz);
    const inv = d > 1e-9 ? invClimb(Math.atan((h - h0) / d) * DEG, run, P) : 0;
    if ((h - h0) * inv > dt) {
      const c = dt / ((h - h0) * inv);
      nx = ox + (nx - ox) * c;
      nz = oz + (nz - oz) * c;
      s.vx *= c;
      s.vz *= c;
      h = heightOf(ground, nx, nz);
    }
  }
  s.x = nx;
  s.z = nz;
  const hdist = len2(nx - ox, nz - oz);

  // Vertical.
  const w = waterOf(ground, nx, nz);
  s.ground = h;
  s.water = w;
  const G = h + P.eye; // eye height when standing here
  const depth = w - h; // -Infinity on dry land
  const swimY = w + P.swimEye;

  if (s.swimming && !(depth > P.swimExitDepth)) {
    // Out of the water: wade on (the step up to the standing eye height is eased below).
    s.swimming = false;
    s.grounded = s.y <= G + 0.05;
    s.vy = 0;
    s.airTime = 0;
    s.jumped = false;
  } else if (!s.swimming && s.grounded && depth > P.swimDepth) {
    s.swimming = true; // walked into deep water
    s.grounded = false;
  }

  if (s.swimming) {
    s.y += (swimY - s.y) * (1 - Math.exp(-dt / P.swimEase));
    s.vy = 0;
    s.grounded = false;
    s.airTime = 0;
    s.jumped = false;
    s.jumpBuffer = 0; // no jumping out of deep water
  } else {
    if (s.jumpBuffer > 0 && (s.grounded || (!s.jumped && s.airTime < P.coyoteTime))) {
      s.vy = P.jumpSpeed;
      s.grounded = false;
      s.jumped = true;
      s.jumpBuffer = 0;
      s.airTime = 0;
    }
    if (s.grounded) {
      let stay = true;
      if (G < s.y) {
        // The ground went down: follow it if it is not steeper than stickSlope, or if gravity would
        // pull the body down at least as far; otherwise the ground dropped away - fall.
        const fall = s.y + Math.min(s.vy, 0) * dt - 0.5 * P.gravity * dt * dt;
        stay = s.y - G <= hdist * TAN_STICK + 1e-4 || fall <= G;
        if (!stay) {
          s.grounded = false;
          s.airTime = 0;
          s.jumped = false;
          s.y = fall;
          s.vy = Math.max(Math.min(s.vy, 0) - P.gravity * dt, -P.terminal);
        }
      }
      if (stay) {
        s.viewOffset -= G - s.y; // the eye eases after steps of the body
        if (dt > 0) s.vy = clamp((G - s.y) / dt, -P.terminal, P.terminal);
        s.y = G;
      }
    } else {
      s.airTime += dt;
      s.y += s.vy * dt - 0.5 * P.gravity * dt * dt;
      s.vy = Math.max(s.vy - P.gravity * dt, -P.terminal);
      if (depth > P.swimDepth && s.y <= swimY) {
        // Into deep water: float on the surface.
        s.splash = true;
        s.landed = -s.vy;
        s.y = Math.max(s.y, swimY - 0.04);
        s.swimming = true;
        s.vy = 0;
        s.airTime = 0;
        s.jumped = false;
      } else if (s.y <= G) {
        // Landed. vy is kept for one step so a steep slope is followed instead of bounced down.
        s.landed = Math.max(0, -s.vy);
        s.viewOffset -= G - s.y;
        s.y = G;
        s.grounded = true;
        s.airTime = 0;
        s.jumped = false;
      }
    }
  }

  s.jumpBuffer = Math.max(0, s.jumpBuffer - dt);
  s.viewOffset = clamp(s.viewOffset * Math.exp(-dt / (s.viewOffset > 0 ? P.viewEaseDown : P.viewEase)), -P.maxViewLag, P.maxViewLag);
  s.speed = len2(s.vx, s.vz);
  return s;
}

// ---------------------------------------------------------------- flying

export function createFlyState(x = 0, y = 0, z = 0) {
  return { x, y, z, vx: 0, vy: 0, vz: 0, speed: 0 };
}

/**
 * One step of free flight. Mutates and returns `s`.
 * input: { forward, right, up (-1..1), yaw, pitch, speed (base m/s), boost }
 * W moves along the view (pitch included), A/D strafe horizontally, up/down are world-vertical.
 */
export function stepFly(s, input, dt, ground, P = FLY) {
  dt = safeDt(dt);
  if (!Number.isFinite(s.x) || !Number.isFinite(s.z)) { s.x = 0; s.z = 0; }
  if (!Number.isFinite(s.y)) s.y = floorAt(ground, s.x, s.z) + 40;
  if (!Number.isFinite(s.vx) || !Number.isFinite(s.vy) || !Number.isFinite(s.vz)) s.vx = s.vy = s.vz = 0;

  const f = num(input.forward), r = num(input.right), u = num(input.up);
  const yaw = num(input.yaw), pitch = clamp(num(input.pitch), -Math.PI / 2, Math.PI / 2);
  const cp = Math.cos(pitch), sp = Math.sin(pitch), sy = Math.sin(yaw), cy = Math.cos(yaw);
  let dx = -sy * cp * f + cy * r, dy = sp * f + u, dz = -cy * cp * f - sy * r;
  const len = len3(dx, dy, dz);
  if (len > 1) { dx /= len; dy /= len; dz /= len; }
  const speed = clamp(num(input.speed, P.speed), P.minSpeed, P.maxSpeed) * (input.boost ? P.boost : 1);
  const k = 1 - Math.exp(-dt / P.ease);
  s.vx += (dx * speed - s.vx) * k;
  s.vy += (dy * speed - s.vy) * k;
  s.vz += (dz * speed - s.vz) * k;
  s.x += s.vx * dt;
  s.y += s.vy * dt;
  s.z += s.vz * dt;

  // Soft limits: slide along the outer circle and the ceiling, never below the ground or water.
  const size = num(ground.size);
  if (size > 0) {
    const R = size * P.radius, d = len2(s.x, s.z);
    if (d > R) {
      const nx = s.x / d, nz = s.z / d;
      s.x = nx * R;
      s.z = nz * R;
      const out = s.vx * nx + s.vz * nz;
      if (out > 0) { s.vx -= out * nx; s.vz -= out * nz; }
    }
  }
  const ceiling = Math.max(size, P.ceiling);
  if (s.y > ceiling) { s.y = ceiling; if (s.vy > 0) s.vy = 0; }
  const floor = floorAt(ground, s.x, s.z) + P.clearance;
  if (s.y < floor) { s.y = floor; if (s.vy < 0) s.vy = 0; }
  s.speed = len2(s.vx, s.vz);
  return s;
}

/** New base fly speed after a wheel event (deltaMode 0 = pixels, 1 = lines, 2 = pages). Up = faster. */
export function wheelFlySpeed(speed, deltaY, deltaMode = 0, P = FLY) {
  const per = deltaMode === 1 ? 3 : deltaMode === 2 ? 1 : 100;
  const notches = clamp(num(deltaY) / per, -4, 4);
  return clamp(num(speed, P.speed) * Math.pow(P.wheelStep, -notches), P.minSpeed, P.maxSpeed);
}

// ------------------------------------------------------------ ground picking

/**
 * March along the ray (o, d) over the ground and water: step ~2 m growing with the distance, up to
 * PICK.maxDistance, refined by bisection. Writes { x, y, z, hit, distance } into `out`. Without a
 * hit: the point PICK.fallback metres along the ray, dropped onto the ground (hit = false).
 */
export function pickGround(ox, oy, oz, dx, dy, dz, ground, out = { x: 0, y: 0, z: 0, hit: false, distance: 0 }, P = PICK) {
  ox = num(ox); oy = num(oy); oz = num(oz);
  let len = len3(num(dx), num(dy), num(dz));
  if (!(len > 1e-12)) { dx = 0; dy = 0; dz = -1; len = 1; }
  dx = num(dx) / len; dy = num(dy) / len; dz = num(dz) / len;
  const below = (t) => oy + dy * t <= floorAt(ground, ox + dx * t, oz + dz * t);
  if (below(0)) {
    out.x = ox; out.z = oz; out.y = floorAt(ground, ox, oz);
    out.hit = true; out.distance = 0;
    return out;
  }
  let t = 0;
  while (t < P.maxDistance) {
    const next = Math.min(P.maxDistance, t + P.step + t * P.growth);
    if (below(next)) {
      let a = t, b = next;
      for (let i = 0; i < 30; i++) {
        const m = (a + b) / 2;
        if (below(m)) b = m; else a = m;
      }
      out.x = ox + dx * b; out.z = oz + dz * b; out.y = floorAt(ground, out.x, out.z);
      out.hit = true; out.distance = b;
      return out;
    }
    t = next;
  }
  out.x = ox + dx * P.fallback; out.z = oz + dz * P.fallback; out.y = floorAt(ground, out.x, out.z);
  out.hit = false; out.distance = len3(out.x - ox, out.y - oy, out.z - oz);
  return out;
}

// -------------------------------------------------------------- joystick

/**
 * Dynamic joystick: the finger is (dx, dy) px from the stick centre (screen y down). Writes
 * { forward, right, deflection (0..1, raw), run } into out. Walking: analog below STICK.walk, full
 * walking speed up to STICK.run, running beyond (kept down to STICK.runExit). mode 'fly': the speed
 * rises up to STICK.run and there is no running.
 */
export function stickInput(dx, dy, wasRunning = false, out = { forward: 0, right: 0, deflection: 0, run: false }, mode = 'walk', P = STICK) {
  const dist = len2(num(dx), num(dy));
  const d = Math.min(1, dist / P.radius);
  out.deflection = d;
  if (d < P.deadZone || !(dist > 0)) {
    out.forward = 0; out.right = 0; out.run = false;
    return out;
  }
  const m = mode === 'fly'
    ? clamp((d - P.deadZone) / (P.run - P.deadZone), 0, 1)
    : clamp((d - P.deadZone) / (P.walk - P.deadZone), 0, 1);
  out.right = (num(dx) / dist) * m;
  out.forward = (-num(dy) / dist) * m;
  out.run = mode !== 'fly' && (d > P.run || (wasRunning && d >= P.runExit));
  return out;
}
