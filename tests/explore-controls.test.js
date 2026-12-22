// Explorer controls: movement physics (src/explore/physics.js) on fake grounds, and PlayerControls
// (src/explore/controls.js) driven through a minimal fake DOM.
import test, { mock } from 'node:test';
import assert from 'node:assert/strict';
import { PerspectiveCamera } from 'three';
import {
  FLY, STICK, WALK,
  createFlyState, createWalkState, floorAt, headingOf, pickGround, placeWalker,
  stepFly, stepWalk, stickInput, wheelFlySpeed, yawPitchOf,
} from '../src/explore/physics.js';
import { PlayerControls } from '../src/explore/controls.js';

const DT = 1 / 60;
const EAST = -Math.PI / 2; // yaw that walks along +x
const near = (a, b, eps, msg = '') => assert.ok(Math.abs(a - b) <= eps, `${msg} expected ~${b}, got ${a}`);
const finite = (...v) => v.every(Number.isFinite);

// ------------------------------------------------------------------ fake grounds

const square = (size) => ({ size, inBounds: (x, z, m = 0) => Math.abs(x) <= size / 2 - m && Math.abs(z) <= size / 2 - m });
const flat = (h = 0, size = 400) => ({ ...square(size), heightAt: () => h, waterAt: () => -Infinity });
const ramp = (deg, size = 400) => ({ ...square(size), heightAt: (x) => x * Math.tan((deg * Math.PI) / 180), waterAt: () => -Infinity });
/** 10 m cliff: plateau at 10 m for x <= 0, plain at 0 for x >= 1. */
const cliff = { ...square(400), heightAt: (x) => (x <= 0 ? 10 : x >= 1 ? 0 : 10 * (1 - x)), waterAt: () => -Infinity };
/** 60 degree descent from x = 0 to x = 20, flat before and after. */
const descent = { ...square(400), heightAt: (x) => -Math.tan(Math.PI / 3) * Math.min(Math.max(x, 0), 20), waterAt: () => -Infinity };
/** Beach: dry above 0, slopes into a lake (level 0) that is 5 m deep from x = 10. */
const lakeH = (x) => (x < 0 ? 1 : x < 10 ? 1 - 0.6 * x : -5);
const lake = { ...square(400), heightAt: (x) => lakeH(x), waterAt: (x) => (lakeH(x) < 0 ? 0 : -Infinity) };
/** Rough ground: +-0.4 m bumps with 2..7 m wavelengths (slopes up to ~40 degrees). */
const bumpyH = (x, z) => 0.2 * Math.sin(1.7 * x) * Math.cos(1.3 * z) + 0.12 * Math.sin(0.9 * x + 2.1 * z) + 0.06 * Math.sin(3.1 * x - 1.7 * z);
const bumpy = { ...square(400), heightAt: bumpyH, waterAt: () => -Infinity };

const walker = (ground, x = 0, z = 0) => placeWalker(createWalkState(), ground, x, z);
const steps = (s, input, n, ground, dt = DT) => { for (let i = 0; i < n; i++) stepWalk(s, input, dt, ground); return s; };

// ----------------------------------------------------------------------- walking

test('walk: reaches 4.5 m/s in ~0.15 s, stops in ~0.1 s, eye at ground + 1.7', () => {
  const s = walker(flat());
  steps(s, { forward: 1 }, 5, flat());
  assert.ok(s.speed < WALK.walkSpeed - 0.5, `still accelerating after 0.083 s: ${s.speed}`);
  steps(s, { forward: 1 }, 5, flat());
  near(s.speed, 4.5, 1e-9, 'full speed after 0.167 s');
  steps(s, { forward: 1 }, 80, flat());
  near(-s.z, 4.5 * 1.5 - 0.5 * 4.5 * 0.15, 0.05, 'distance after 1.5 s');
  assert.ok(Math.abs(s.x) < 1e-9, 'yaw 0 walks north (-z)');
  assert.equal(s.y, 1.7);
  assert.equal(s.grounded, true);
  let n = 0;
  while (s.speed > 0 && n < 100) { stepWalk(s, {}, DT, flat()); n++; }
  assert.ok(n <= 7, `stopped after ${n} steps`);
  // From a run as well.
  steps(s, { forward: 1, run: true }, 30, flat());
  n = 0;
  while (s.speed > 0 && n < 100) { stepWalk(s, {}, DT, flat()); n++; }
  assert.ok(n <= 7, `stopped from a run after ${n} steps`);
});

test('walk: running, diagonals and analog input', () => {
  const g = flat();
  const s = walker(g);
  steps(s, { forward: 1, run: true }, 10, g);
  near(s.speed, 11, 1e-9, 'run');
  const d = steps(walker(g), { forward: 1, right: 1 }, 30, g);
  near(d.speed, 4.5, 1e-9, 'diagonal is not faster');
  assert.ok(d.x > 0 && d.z < 0, 'forward-right is north-east');
  near(steps(walker(g), { forward: 0.5 }, 30, g).speed, 2.25, 1e-9, 'analog half stick');
  near(steps(walker(g), { forward: -1, yaw: 1.2 }, 30, g).speed, 4.5, 1e-9, 'backwards');
});

test('walk: gentle ramps keep full speed and the eye close to ground + 1.7', () => {
  const g = ramp(20);
  const s = walker(g);
  for (let i = 0; i < 90; i++) {
    stepWalk(s, { forward: 1, yaw: EAST }, DT, g);
    assert.ok(s.grounded, `grounded at step ${i}`);
    near(s.y, g.heightAt(s.x) + 1.7, 1e-9, 'body on the ground');
    assert.ok(Math.abs(s.viewOffset) < 0.12, `eye lag ${s.viewOffset}`);
  }
  near(s.speed, 4.5, 1e-9, 'no slow-down below 35 degrees');
  const down = walker(g, 50, 0);
  steps(down, { forward: 1, yaw: -EAST }, 90, g);
  assert.ok(down.grounded && down.speed === 4.5, 'walking down 20 degrees stays on the ground');
});

test('walk: steep uphill is slower and the climb rate is capped', () => {
  const s = steps(walker(ramp(50)), { forward: 1, yaw: EAST }, 60, ramp(50));
  assert.ok(s.speed > 2 && s.speed < 4, `50 degrees: ${s.speed} m/s`);
  for (const run of [false, true]) {
    const g = ramp(80);
    const w = walker(g, -100, 0);
    steps(w, { forward: 1, yaw: EAST, run }, 30, g);
    const y0 = w.y;
    steps(w, { forward: 1, yaw: EAST, run }, 120, g);
    const rate = (w.y - y0) / 2;
    assert.ok(rate > 1 && rate <= WALK.climbRate * (run ? 1.4 : 1) + 0.05, `80 degree wall climbed at ${rate} m/s (run ${run})`);
  }
});

test('walk: rough ground - stays grounded, the eye is smoother than the ground and settles without oscillating', () => {
  const s = walker(bumpy, -150, 3);
  let eyeVar = 0, groundVar = 0, prevEye = s.y, prevG = s.y;
  for (let i = 0; i < 240; i++) {
    stepWalk(s, { forward: 1, yaw: EAST, run: true }, DT, bumpy);
    assert.ok(s.grounded, `grounded at step ${i}`);
    const G = bumpyH(s.x, s.z) + 1.7, eye = s.y + s.viewOffset;
    assert.ok(Math.abs(eye - G) <= WALK.maxViewLag, `eye within the lag limit at ${i}`);
    eyeVar += Math.abs(eye - prevEye);
    groundVar += Math.abs(G - prevG);
    prevEye = eye;
    prevG = G;
  }
  assert.ok(eyeVar < groundVar * 0.8, `eye path ${eyeVar.toFixed(2)} m vs ground ${groundVar.toFixed(2)} m`);
  steps(s, {}, 8, bumpy); // stop
  assert.equal(s.speed, 0);
  let gap = Math.abs(s.viewOffset);
  for (let i = 0; i < 60; i++) {
    stepWalk(s, {}, DT, bumpy);
    const g2 = Math.abs(s.viewOffset);
    assert.ok(g2 <= gap + 1e-12, 'no oscillation while settling');
    gap = g2;
    near(s.y, bumpyH(s.x, s.z) + 1.7, 1e-9, 'body stays on the ground');
  }
  assert.ok(gap < 1e-3, `settled: ${gap}`);
});

test('walk: walking off a 10 m cliff falls with gravity (no snap) and lands', () => {
  const s = walker(cliff, -2, 0);
  let i = 0;
  while (s.grounded && i < 200) { stepWalk(s, { forward: 1, yaw: EAST }, DT, cliff); i++; }
  assert.ok(!s.grounded && s.x > 0 && s.x < 0.5, `left the edge at x = ${s.x}`);
  assert.ok(s.y > 11.6, `first airborne step stays near the plateau: ${s.y}`);
  // Exact ballistic arc after leaving the edge.
  const y0 = s.y, v0 = s.vy;
  let t = 0, landed = 0;
  for (let k = 0; k < 120 && !s.grounded; k++) {
    stepWalk(s, { forward: 1, yaw: EAST }, DT, cliff);
    t += DT;
    if (!s.grounded) near(s.y, y0 + v0 * t - 0.5 * WALK.gravity * t * t, 1e-9, `ballistic at t = ${t.toFixed(3)}`);
    else landed = s.landed;
  }
  assert.ok(s.grounded, 'landed');
  near(s.y, 1.7, 1e-9);
  near(landed, Math.sqrt(2 * WALK.gravity * 10), 0.6, 'impact speed');
  near(t, Math.sqrt((2 * 10) / WALK.gravity), 0.05, 'fall time');
});

test('walk: a 60 degree descent is fallen into once, then followed without bouncing', () => {
  const s = walker(descent, -1, 0);
  let landings = 0, airborneAfterLanding = 0;
  for (let i = 0; i < 400 && s.x < 25; i++) {
    stepWalk(s, { forward: 1, yaw: EAST }, DT, descent);
    if (s.landed > 0) landings++;
    if (landings && !s.grounded) airborneAfterLanding++;
  }
  assert.equal(landings, 1);
  assert.equal(airborneAfterLanding, 0);
  assert.ok(s.x >= 25 && s.grounded);
  near(s.y, descent.heightAt(s.x) + 1.7, 1e-9);
});

test('walk: jumping or falling into a steep face never lifts the body onto it', () => {
  // A 3 m face over 0.6 m, met straight on and at an angle, at 20, 30 and 60 fps.
  const face = { ...square(400), heightAt: (x) => 3 * Math.min(Math.max((x - 6) / 0.6, 0), 1), waterAt: () => -Infinity };
  for (const dt of [1 / 20, 1 / 30, 1 / 60]) {
    for (const yaw of [EAST, EAST + 0.8]) {
      for (let start = 0; start < 3; start += 0.25) {
        const s = walker(face, start);
        for (let i = 0; i < 3 / dt; i++) {
          const y = s.y, air = !s.grounded;
          stepWalk(s, { forward: 1, yaw, run: true, jump: true }, dt, face);
          if (air) assert.ok(s.y - y <= Math.max(WALK.airStep, WALK.runSpeed * dt * 1.2) + 0.05, `rose ${(s.y - y).toFixed(2)} m in one frame`);
        }
        if (yaw !== EAST) assert.ok(Math.abs(s.z) > 4, 'slides along the face');
        else assert.ok(s.x > 6.6, 'gets up there in the end');
      }
    }
  }
  // Jumping up an ordinary slope keeps the momentum, even with long frames.
  for (const dt of [1 / 60, 0.1]) {
    const g = ramp(40), s = walker(g);
    let slowest = Infinity;
    for (let t = 0; t < 2; t += dt) {
      stepWalk(s, { forward: 1, yaw: EAST, run: true, jump: true }, dt, g);
      if (t > 0.5) slowest = Math.min(slowest, s.speed);
    }
    assert.ok(slowest > 5, `slowed down to ${slowest}`);
  }
});

test('walk: jump apex ~ v0^2 / (2g), no double jump, coyote time and jump buffer', () => {
  const g = flat();
  const s = walker(g);
  stepWalk(s, { jump: true }, 1 / 240, g);
  assert.ok(!s.grounded);
  let apex = 0, t = 1 / 240, pressedAtApex = false;
  while (!s.grounded && t < 2) {
    const before = s.vy;
    stepWalk(s, { jump: !pressedAtApex && s.vy < 0 && (pressedAtApex = true) }, 1 / 240, g);
    if (before < 0) assert.ok(s.vy < before, 'no second jump in the air');
    apex = Math.max(apex, s.y - 1.7);
    t += 1 / 240;
  }
  const expected = (WALK.jumpSpeed * WALK.jumpSpeed) / (2 * WALK.gravity);
  near(apex, expected, 0.002, 'apex');
  near(t, (2 * WALK.jumpSpeed) / WALK.gravity, 0.03, 'air time');
  near(s.y, 1.7, 1e-9);
  // The press at the apex was more than jumpBuffer before landing: no jump on landing.
  stepWalk(s, {}, DT, g);
  assert.ok(s.grounded);

  // Coyote time: walked off the edge 0.05 s ago -> the jump still works.
  const c = walker(cliff, -0.5, 0);
  while (c.grounded) stepWalk(c, { forward: 1, yaw: EAST }, DT, cliff);
  steps(c, { forward: 1, yaw: EAST }, 2, cliff);
  stepWalk(c, { forward: 1, yaw: EAST, jump: true }, DT, cliff);
  assert.ok(c.vy > 6, `coyote jump: vy = ${c.vy}`);
  const late = walker(cliff, -0.5, 0);
  while (late.grounded) stepWalk(late, { forward: 1, yaw: EAST }, DT, cliff);
  steps(late, { forward: 1, yaw: EAST }, 10, cliff);
  stepWalk(late, { forward: 1, yaw: EAST, jump: true }, DT, cliff);
  assert.ok(late.vy < 0, 'too late for a coyote jump');

  // Jump buffer: pressed 0.05 s before landing -> jumps right after landing.
  const b = walker(g);
  stepWalk(b, { jump: true }, DT, g);
  while (!(b.vy < 0 && b.y - 1.7 < 0.5)) stepWalk(b, {}, DT, g);
  let pressed = false, rejumped = false;
  for (let i = 0; i < 60; i++) {
    const press = !pressed && b.y - 1.7 < 6.5 * 0.05 + 0.03;
    if (press) pressed = true;
    stepWalk(b, { jump: press }, DT, g);
    if (pressed && b.vy > 6) { rejumped = true; break; }
  }
  assert.ok(rejumped, 'buffered jump fired on landing');
});

test('walk: swims in deep water, wades in shallow water', () => {
  const s = walker(lake, -3, 0);
  let swamAt = null;
  for (let i = 0; i < 400; i++) {
    stepWalk(s, { forward: 1, yaw: EAST }, DT, lake);
    const depth = 0 - lakeH(s.x);
    if (!s.swimming && depth < 1.3 && depth > 0) assert.ok(s.grounded, 'wading: still walking');
    if (s.swimming && swamAt === null) swamAt = s.x;
  }
  assert.ok(swamAt !== null && lakeH(swamAt) < -1.3 && lakeH(swamAt) > -1.5, `started swimming at depth ${-lakeH(swamAt)}`);
  assert.ok(s.swimming && !s.grounded);
  near(s.y, WALK.swimEye, 0.01, 'eye on the water surface');
  near(s.speed, WALK.swimSpeed, 1e-6, 'swim speed');
  steps(s, { forward: 1, yaw: EAST, run: true }, 120, lake);
  near(s.speed, WALK.swimFastSpeed, 1e-6, 'fast swim');
  const y = s.y;
  steps(s, { jump: true }, 30, lake);
  near(s.y, y, 0.01, 'no jumping out of deep water');
  // Back to the beach.
  for (let i = 0; i < 600 && s.x > -2; i++) stepWalk(s, { forward: 1, yaw: -EAST }, DT, lake);
  assert.ok(!s.swimming && s.grounded, 'walking again on the beach');
  steps(s, {}, 30, lake);
  near(s.y, lakeH(s.x) + 1.7, 1e-6);
});

test('walk: falling into deep water floats on the surface', () => {
  const s = createWalkState(30, 25, 0);
  let splashed = false;
  for (let i = 0; i < 200; i++) {
    stepWalk(s, {}, DT, lake);
    if (s.splash) splashed = true;
    assert.ok(s.y >= 0.4, `never below the surface: ${s.y}`);
  }
  assert.ok(splashed && s.swimming);
  near(s.y, WALK.swimEye, 0.01);
});

test('walk: slides along the map edge instead of stopping', () => {
  const g = flat(0, 100);
  const s = walker(g, 46, 0);
  steps(s, { forward: 1, yaw: -Math.PI / 4 }, 120, g); // north-east, into the east edge
  assert.ok(s.x <= 48 + 1e-9 && s.x > 47.9, `held at the edge: x = ${s.x}`);
  assert.ok(s.z < -5, `slid north: z = ${s.z}`);
  near(s.speed, 4.5 * Math.SQRT1_2, 0.01, 'sliding speed');
  steps(s, { forward: 1, yaw: -Math.PI / 4 }, 900, g);
  assert.ok(s.x <= 48 && s.z >= -48 && s.z < -47.9 && s.speed < 1e-9, `stopped in the corner: ${s.x}, ${s.z}`);
  const out = placeWalker(createWalkState(), g, 70, -90);
  assert.ok(g.inBounds(out.x, out.z, 2), 'placed inside');
});

// ------------------------------------------------------------------------- flying

test('fly: moves along the view, strafes, climbs; boost and wheel scaling', () => {
  const g = flat();
  const s = createFlyState(0, 50, 0);
  for (let i = 0; i < 120; i++) stepFly(s, { forward: 1, pitch: Math.PI / 6, speed: 25 }, DT, g);
  near(s.vy, 25 * 0.5, 0.01, 'climbs along the view');
  near(s.vz, -25 * Math.cos(Math.PI / 6), 0.01);
  near(s.speed, 25 * Math.cos(Math.PI / 6), 0.01, 'speed = horizontal');
  for (let i = 0; i < 120; i++) stepFly(s, { forward: 1, boost: true, speed: 25 }, DT, g);
  near(s.speed, 100, 0.05, 'boost x4');
  for (let i = 0; i < 120; i++) stepFly(s, { right: 1, up: 1, yaw: 0.3, speed: 20 }, DT, g);
  near(Math.hypot(s.vx, s.vy, s.vz), 20, 0.05, 'diagonal not faster');
  near(s.vx, (20 / Math.SQRT2) * Math.cos(0.3), 0.05, 'strafe is horizontal');
  for (let i = 0; i < 120; i++) stepFly(s, {}, DT, g);
  assert.ok(Math.hypot(s.vx, s.vy, s.vz) < 0.01, 'glides to a stop');
  assert.equal(wheelFlySpeed(25, -100), 31.25);
  assert.equal(wheelFlySpeed(25, 100), 20);
  near(wheelFlySpeed(25, -3, 1), 31.25, 1e-9, 'line mode');
  assert.equal(wheelFlySpeed(3.2, 500), FLY.minSpeed);
  assert.equal(wheelFlySpeed(390, -500), FLY.maxSpeed);
  near(wheelFlySpeed(25, -40), 25 * Math.pow(1.25, 0.4), 1e-9, 'smooth trackpad deltas');
});

test('fly: keeps clear of ground and water; radius and ceiling limits', () => {
  const water = { ...square(100), heightAt: (x) => (x < 0 ? -4 : 3), waterAt: (x) => (x < 0 ? 2 : -Infinity) };
  const s = createFlyState(-20, 30, 0);
  for (let i = 0; i < 300; i++) {
    stepFly(s, { up: -1, forward: 0.3, yaw: EAST, speed: 40 }, DT, water);
    assert.ok(s.y >= floorAt(water, s.x, s.z) + FLY.hardClearance - 1e-9, `clear at x = ${s.x}`);
  }
  near(s.y, 3 + 1.5, 1e-9, 'resting 1.5 m above the ground');
  const over = createFlyState(-30, 10, 0);
  for (let i = 0; i < 200; i++) stepFly(over, { up: -1 }, DT, water);
  near(over.y, 2 + 1.5, 1e-9, '1.5 m above the water');
  const far = createFlyState(0, 50, 0);
  for (let i = 0; i < 600; i++) stepFly(far, { forward: 1, boost: true, speed: 400 }, DT, water);
  near(Math.hypot(far.x, far.z), 100 * FLY.radius, 1e-6, 'soft radius limit');
  for (let i = 0; i < 600; i++) stepFly(far, { forward: 1, right: 1, speed: 100 }, DT, water);
  near(Math.hypot(far.x, far.z), 160, 1e-6, 'slides along the limit');
  const up = createFlyState(0, 1400, 0);
  for (let i = 0; i < 300; i++) stepFly(up, { up: 1, speed: 400 }, DT, water);
  assert.equal(up.y, 1500);
});

// ---------------------------------------------------------------- picking, stick

test('pickGround: hits ground and water, falls back 40 m ahead', () => {
  const g = flat();
  const hit = pickGround(0, 50, 0, 0, -1, -1, g);
  assert.ok(hit.hit);
  near(hit.z, -50, 0.01);
  near(hit.y, 0, 1e-9);
  const lakeHit = pickGround(20, 10, 0, -1, -1, 0, { ...lake, heightAt: (x) => lakeH(x) });
  assert.ok(lakeHit.hit);
  near(lakeHit.y, 0, 1e-9, 'water surface');
  near(lakeHit.x, 10, 0.01);
  const miss = pickGround(0, 50, 0, 0, 1, -1, g);
  assert.ok(!miss.hit);
  near(miss.z, -40 * Math.SQRT1_2, 1e-6);
  near(miss.y, 0, 1e-9, 'fallback dropped onto the ground');
  const far = pickGround(0, 2, 0, 0, -0.001, -1, ramp(5));
  assert.ok(!far.hit || far.distance <= 800, 'ray limited to 800 m');
  const under = pickGround(0, -3, 0, 0, 0, -1, g);
  assert.ok(under.hit && under.distance === 0 && under.y === 0);
  const r = pickGround(0, 100, 0, 1, -0.5, 0, ramp(10));
  assert.ok(r.hit && r.x < 200);
  near(r.y, r.x * Math.tan(Math.PI / 18), 0.02, 'on the ramp');
  near(r.y, 100 - 0.5 * r.x, 0.02, 'on the ray');
  const edge = pickGround(0, 100, 0, 1, -0.2, 0, ramp(10));
  near(edge.y, 200 * Math.tan(Math.PI / 18), 1e-9, 'beyond the map edge the edge height continues');
});

test('stickInput: dead zone, analog walk, run with hysteresis, fly', () => {
  const o = stickInput(0, -5);
  assert.equal(o.forward, 0);
  assert.equal(o.run, false);
  near(stickInput(0, -30).forward, (0.5 - 0.15) / 0.45, 1e-9, 'analog');
  const full = stickInput(45, 0);
  assert.equal(full.right, 1);
  assert.equal(full.run, false);
  assert.equal(stickInput(0, -55).run, true, 'past 0.85 runs');
  assert.equal(stickInput(0, -48, true).run, true, 'kept above 0.78');
  assert.equal(stickInput(0, -42, true).run, false);
  near(stickInput(0, 30).forward, -(0.5 - 0.15) / 0.45, 1e-9, 'pull back');
  near(stickInput(0, -30, false, undefined, 'fly').forward, (0.5 - 0.15) / 0.7, 1e-9, 'fly analog');
  assert.equal(stickInput(0, -200, true, undefined, 'fly').run, false);
  assert.equal(stickInput(0, -200).deflection, 1);
  assert.equal(STICK.radius, 60);
});

test('headings and view angles', () => {
  near(headingOf(0, -1), 0, 1e-9);
  near(headingOf(1, 0), 90, 1e-9);
  near(headingOf(0, 1), 180, 1e-9);
  near(headingOf(-1, 0), 270, 1e-9);
  assert.equal(headingOf(0, 0), 0);
  const a = yawPitchOf(-1, 0, 0);
  near(a.yaw, Math.PI / 2, 1e-9, 'west = +90 degrees yaw');
  near(yawPitchOf(0, 1, -1).pitch, Math.PI / 4, 1e-9);
  near(yawPitchOf(0, -1, 0, { yaw: 0.7, pitch: 0 }).yaw, 0.7, 1e-12, 'straight down keeps the yaw');
});

test('physics never produces NaN (dt 0 / NaN / huge, bad input, bad ground)', () => {
  const bad = { size: 100, heightAt: (x) => (x > 10 ? NaN : 0), waterAt: () => NaN, inBounds: () => true };
  const dts = [0, NaN, -1, 1e9, 0.1, Infinity, DT, 0.25];
  for (const g of [flat(), cliff, lake, bad]) {
    const s = walker(g, 5, 0);
    const f = createFlyState(5, 10, 0);
    for (let i = 0; i < 200; i++) {
      const dt = dts[i % dts.length];
      const input = { forward: i % 3 ? 1 : NaN, right: i % 5 ? 0 : Infinity, yaw: i % 7 ? EAST : NaN, run: i % 2, jump: i % 11 === 0, pitch: NaN, up: i % 4 ? 0 : 1, speed: NaN };
      stepWalk(s, input, dt, g);
      stepFly(f, input, dt, g);
      assert.ok(finite(s.x, s.y, s.z, s.vx, s.vy, s.vz, s.viewOffset, s.speed), `walk state finite (${i})`);
      assert.ok(finite(f.x, f.y, f.z, f.vx, f.vy, f.vz, f.speed), `fly state finite (${i})`);
    }
  }
  const s = walker(flat());
  Object.assign(s, { x: NaN, y: Infinity, vx: NaN, viewOffset: NaN });
  stepWalk(s, { forward: 1 }, DT, flat());
  assert.ok(finite(s.x, s.y, s.z, s.vx, s.viewOffset));
  const p = pickGround(NaN, NaN, NaN, 0, 0, 0, flat());
  assert.ok(finite(p.x, p.y, p.z));
  const big = walker(flat());
  stepWalk(big, { forward: 1, run: true }, 0.1, flat());
  stepWalk(big, { forward: 1, run: true }, 0.1, flat());
  near(big.speed, 11, 1e-9, 'dt = 0.1 still reaches full speed in 2 steps');
});

// ------------------------------------------------------------------- fake DOM

class FakeTarget {
  constructor() { this.listeners = new Map(); }
  addEventListener(type, fn, opts) {
    const cap = typeof opts === 'boolean' ? opts : !!opts?.capture;
    if (!this.listeners.has(type)) this.listeners.set(type, []);
    const list = this.listeners.get(type);
    if (!list.some((l) => l.fn === fn && l.cap === cap)) list.push({ fn, cap });
  }
  removeEventListener(type, fn, opts) {
    const cap = typeof opts === 'boolean' ? opts : !!opts?.capture;
    const list = this.listeners.get(type) || [];
    const i = list.findIndex((l) => l.fn === fn && l.cap === cap);
    if (i >= 0) list.splice(i, 1);
  }
  dispatch(type, props = {}) {
    const e = { type, target: this, defaultPrevented: false, preventDefault() { this.defaultPrevented = true; }, stopPropagation() {}, ...props };
    for (const l of [...(this.listeners.get(type) || [])]) l.fn.call(this, e);
    return e;
  }
  count() { let n = 0; for (const l of this.listeners.values()) n += l.length; return n; }
}

class FakeElement extends FakeTarget {
  constructor(doc, tag = 'div') {
    super();
    Object.assign(this, { ownerDocument: doc, tagName: tag.toUpperCase(), nodeType: 1, style: {}, children: [], parentNode: null, dataset: {}, attrs: {}, className: '', textContent: '', captures: new Set() });
    const self = this;
    const list = () => self.className.split(/\s+/).filter(Boolean);
    this.classList = {
      add: (c) => { if (!list().includes(c)) self.className = [...list(), c].join(' '); },
      remove: (c) => { self.className = list().filter((x) => x !== c).join(' '); },
      contains: (c) => list().includes(c),
      toggle: (c, on) => (on ?? !self.classList.contains(c) ? self.classList.add(c) : self.classList.remove(c)),
    };
  }
  append(...nodes) { for (const n of nodes) { n.parentNode = this; this.children.push(n); } }
  appendChild(n) { this.append(n); return n; }
  remove() { if (this.parentNode) { const c = this.parentNode.children; c.splice(c.indexOf(this), 1); this.parentNode = null; } }
  setAttribute(k, v) { this.attrs[k] = String(v); }
  getAttribute(k) { return this.attrs[k] ?? null; }
  getBoundingClientRect() { return { left: 0, top: 0, width: 800, height: 600, right: 800, bottom: 600 }; }
  get clientWidth() { return 800; }
  get clientHeight() { return 600; }
  setPointerCapture(id) { this.captures.add(id); }
  releasePointerCapture(id) { this.captures.delete(id); }
  hasPointerCapture(id) { return this.captures.has(id); }
  focus() { this.ownerDocument.activeElement = this; }
  requestPointerLock() { return this.ownerDocument.lockBehaviour(this); }
  find(cls) {
    if (this.classList.contains(cls)) return this;
    for (const c of this.children) { const r = c.find(cls); if (r) return r; }
    return null;
  }
}

class FakeDocument extends FakeTarget {
  constructor() {
    super();
    this.body = new FakeElement(this, 'body');
    this.head = new FakeElement(this, 'head');
    this.documentElement = new FakeElement(this, 'html');
    this.hidden = false;
    this.pointerLockElement = null;
    this.defaultView = new FakeTarget();
    this.defaultView.matchMedia = () => ({ matches: false, addEventListener() {}, removeEventListener() {} });
    this.lockBehaviour = () => undefined;
  }
  createElement(tag) { return new FakeElement(this, tag); }
  getElementById(id) {
    const walk = (n) => { if (n.id === id) return n; for (const c of n.children) { const r = walk(c); if (r) return r; } return null; };
    return walk(this.head) || walk(this.body);
  }
  exitPointerLock() { this.pointerLockElement = null; this.dispatch('pointerlockchange'); }
}

function setup({ ground = flat(0, 200), touch = false, at = [0, 20, 0], look = [0, 20, -10] } = {}) {
  const doc = new FakeDocument();
  const win = doc.defaultView;
  const canvas = doc.createElement('canvas');
  const layer = doc.createElement('div');
  doc.body.append(canvas, layer);
  const camera = new PerspectiveCamera(58, 4 / 3, 0.1, 5000);
  camera.position.set(...at);
  camera.lookAt(...look);
  const controls = new PlayerControls({ camera, dom: canvas, touchLayer: layer, ground, touch });
  const modes = [];
  controls.onModeChange = (m) => modes.push(m);
  const run = (n, dt = DT) => { for (let i = 0; i < n; i++) controls.update(dt); };
  const key = (type, code, extra = {}) => win.dispatch(type, { code, target: doc.body, ...extra });
  return { doc, win, canvas, layer, camera, controls, modes, run, key, ground };
}

// --------------------------------------------------------------- PlayerControls

test('PlayerControls: walks with the keyboard, jumps, runs; ignores modifiers and form fields', () => {
  const { doc, canvas, camera, controls, run, key } = setup();
  assert.equal(controls.mode, 'walk');
  near(camera.position.y, 1.7, 1e-9, 'constructor puts the eye on the ground');
  key('keydown', 'KeyW');
  run(60);
  near(camera.position.z, -(4.5 - 0.5 * 4.5 * 0.15), 0.05, 'walked north for 1 s');
  assert.equal(controls.state.speed, 4.5);
  key('keydown', 'ShiftLeft', { shiftKey: true });
  run(20);
  assert.equal(controls.state.speed, 11);
  assert.equal(controls.state.running, true);
  key('keyup', 'ShiftLeft');
  key('keyup', 'KeyW');
  run(20);
  assert.equal(controls.state.speed, 0);
  const z = camera.position.z;
  key('keydown', 'KeyS', { ctrlKey: true });
  key('keydown', 'KeyS', { target: doc.createElement('input') });
  key('keydown', 'KeyS', { altKey: true });
  run(30);
  assert.equal(camera.position.z, z, 'ignored');
  const space = key('keydown', 'Space');
  assert.ok(space.defaultPrevented, 'Space on the body: no page scroll');
  run(15);
  assert.ok(camera.position.y > 2.3 && !controls.state.grounded, 'jumped');
  key('keyup', 'Space');
  run(60);
  near(camera.position.y, 1.7, 0.01, 'landed');
  const onButton = key('keydown', 'Space', { target: doc.createElement('button') });
  assert.ok(!onButton.defaultPrevented, 'Space on a UI button keeps its default');
  const onCanvas = key('keydown', 'ArrowUp', { target: canvas });
  assert.ok(onCanvas.defaultPrevented, 'arrows on the canvas: no scroll');
  key('keyup', 'ArrowUp');
  key('keyup', 'Space');
  run(60);
  // Held keys are dropped when the window loses focus or the page is hidden.
  key('keydown', 'KeyW');
  run(10);
  doc.defaultView.dispatch('blur');
  run(30);
  assert.equal(controls.state.speed, 0, 'blur released W');
  key('keydown', 'KeyW');
  doc.hidden = true;
  doc.dispatch('visibilitychange');
  doc.hidden = false;
  run(30);
  assert.equal(controls.state.speed, 0, 'hidden page released W');
  // Arrows left / right turn in walk mode.
  const h0 = controls.state.heading;
  key('keydown', 'ArrowRight');
  run(30);
  key('keyup', 'ArrowRight');
  near(controls.state.heading, (h0 + 0.5 * 1.9 * (180 / Math.PI)) % 360, 0.01, 'turned right');
  controls.dispose();
});

test('PlayerControls: mode switches keep the pose; onModeChange', () => {
  const { camera, controls, modes, run, key } = setup({ at: [10, 30, 10], look: [0, 0, 0] });
  controls.setMode('walk');
  assert.deepEqual(modes, [], 'same mode: no callback');
  controls.setMode('swim');
  assert.equal(controls.mode, 'walk');
  run(5);
  const pos = camera.position.clone(), quat = camera.quaternion.clone();
  controls.setMode('fly');
  assert.deepEqual(modes, ['fly']);
  assert.ok(camera.position.equals(pos) && camera.quaternion.equals(quat), 'walk -> fly keeps the pose');
  run(1);
  assert.ok(camera.position.distanceTo(pos) < 1e-9, 'and stays put');
  key('keydown', 'KeyE');
  run(60);
  key('keyup', 'KeyE');
  run(60);
  const high = camera.position.y;
  assert.ok(high > 18, `flew up to ${high}`);
  const before = camera.position.clone();
  controls.setMode('walk');
  assert.ok(camera.position.equals(before), 'fly -> walk keeps the pose');
  run(20);
  assert.ok(camera.position.y < high - 0.5 && camera.position.y > 1.7, 'falling with gravity');
  run(240); // the fall, then the landing dip (camera only) settles
  near(camera.position.y, 1.7, 1e-6, 'landed');
  const q0 = camera.quaternion.clone();
  controls.setMode('orbit');
  assert.equal(controls.mode, 'orbit');
  assert.ok(controls.orbit.enabled);
  near(controls.orbit.target.y, 0, 1e-6, 'target on the ground');
  assert.ok(camera.quaternion.angleTo(q0) < 1e-6, 'view direction kept');
  run(30);
  const hd = controls.state.heading;
  controls.setMode('walk');
  assert.ok(!controls.orbit.enabled);
  near(controls.state.heading, hd, 1e-6, 'orbit -> walk keeps the heading');
  assert.deepEqual(modes, ['fly', 'walk', 'orbit', 'walk']);
  controls.dispose();
});

test('PlayerControls: teleport', () => {
  const g = ramp(10, 400);
  const { camera, controls, modes } = setup({ ground: g });
  controls.teleport({ position: [20, null, 5], target: [0, null, 5] }, { mode: 'walk' });
  near(camera.position.y, g.heightAt(20) + 1.7, 1e-9, 'eye on the ground');
  near(controls.state.heading, 270, 1e-6, 'looking west');
  controls.teleport({ position: [-30, null, 0], target: [0, 10, 0] }, { mode: 'fly' });
  assert.equal(controls.mode, 'fly');
  near(camera.position.y, g.heightAt(-30) + 40, 1e-9, 'fly: 40 m above the ground');
  near(controls.state.heading, 90, 1e-6);
  controls.teleport({ position: [5, 50, 5] }, null);
  assert.ok(camera.position.y === 50 && controls.mode === 'fly', 'teleport(pose, null) keeps the mode');
  controls.teleport({ position: [0, 80, 60], target: [0, 0, 0] }, { mode: 'orbit' });
  assert.deepEqual(controls.orbit.target.toArray(), [0, 0, 0]);
  near(controls.state.heading, 0, 1e-6);
  controls.teleport({ position: [500, 3, 500] }, { mode: 'walk' });
  assert.ok(g.inBounds(camera.position.x, camera.position.z, 2), 'clamped into the map');
  assert.deepEqual(modes, ['fly', 'orbit', 'walk']);
  controls.dispose();
});

test('PlayerControls: mouse look, wheel fly speed, context menu', () => {
  const { canvas, controls, run } = setup();
  const h0 = controls.state.heading;
  canvas.dispatch('pointerdown', { pointerId: 1, pointerType: 'mouse', button: 0, clientX: 100, clientY: 100 });
  canvas.dispatch('pointermove', { pointerId: 1, pointerType: 'mouse', clientX: 150, clientY: 100 });
  canvas.dispatch('pointerup', { pointerId: 1, pointerType: 'mouse', button: 0 });
  run(1);
  near(controls.state.heading, h0 + 50 * 0.0032 * (180 / Math.PI), 1e-6, 'drag right turns right');
  canvas.dispatch('pointerdown', { pointerId: 1, pointerType: 'mouse', button: 2, clientX: 100, clientY: 100 });
  canvas.dispatch('pointermove', { pointerId: 1, pointerType: 'mouse', clientX: 100, clientY: 1000 });
  canvas.dispatch('pointerup', { pointerId: 1, pointerType: 'mouse', button: 2 });
  run(1);
  const dir = controls.camera.getWorldDirection(controls.camera.position.clone());
  near(Math.asin(dir.y), -(88 * Math.PI) / 180, 1e-6, 'right drag looks down, pitch clamped at 88 degrees');
  const h1 = controls.state.heading;
  canvas.dispatch('pointerdown', { pointerId: 1, pointerType: 'mouse', button: 1, clientX: 0, clientY: 0 });
  canvas.dispatch('pointermove', { pointerId: 1, pointerType: 'mouse', clientX: 300, clientY: 0 });
  run(1);
  near(controls.state.heading, h1, 1e-9, 'middle button does not look');
  assert.ok(canvas.dispatch('contextmenu').defaultPrevented);
  const wWalk = canvas.dispatch('wheel', { deltaY: -100, deltaMode: 0 });
  assert.ok(wWalk.defaultPrevented && controls.flySpeed === 25, 'walk: wheel only stops the page scrolling');
  controls.setMode('fly');
  canvas.dispatch('wheel', { deltaY: -100, deltaMode: 0 });
  assert.equal(controls.state.flySpeed, 31.25);
  controls.setMode('orbit');
  const wOrbit = canvas.dispatch('wheel', { deltaY: -100, deltaMode: 0, clientX: 0, clientY: 0 });
  assert.equal(controls.flySpeed, 31.25, 'orbit: the wheel zooms instead');
  assert.ok(wOrbit.defaultPrevented);
  controls.dispose();
});

test('PlayerControls: touch joystick, look and buttons', () => {
  const { doc, canvas, layer, camera, controls, run } = setup({ touch: true });
  const root = layer.find('omc-root');
  assert.ok(root && doc.getElementById('om-controls-style'), 'widgets and style injected');
  assert.equal(root.dataset.mode, 'walk');
  const jump = root.find('omc-jump'), runBtn = root.find('omc-run'), up = root.find('omc-up');
  assert.ok(jump.textContent === '跳' && runBtn.textContent === '跑' && up.textContent === '升' && root.find('omc-down').textContent === '降');
  assert.equal(runBtn.getAttribute('aria-pressed'), 'false');
  // Joystick (left 45 %) and look (right side) at the same time.
  const h0 = controls.state.heading;
  canvas.dispatch('pointerdown', { pointerId: 7, pointerType: 'touch', clientX: 100, clientY: 500 });
  assert.ok(root.classList.contains('omc-sticking'));
  canvas.dispatch('pointermove', { pointerId: 7, pointerType: 'touch', clientX: 100, clientY: 460 });
  canvas.dispatch('pointerdown', { pointerId: 8, pointerType: 'touch', clientX: 600, clientY: 300 });
  canvas.dispatch('pointermove', { pointerId: 8, pointerType: 'touch', clientX: 660, clientY: 300 });
  run(60);
  near(controls.state.speed, 4.5, 1e-9, 'joystick at 0.67: full walking speed');
  near(controls.state.heading, (h0 + 60 * 0.005 * (180 / Math.PI)) % 360, 1e-6, 'look drag');
  canvas.dispatch('pointermove', { pointerId: 7, pointerType: 'touch', clientX: 100, clientY: 300 });
  run(20);
  near(controls.state.speed, 11, 1e-9, 'pushed past the rim: runs');
  assert.ok(controls.state.running);
  canvas.dispatch('pointerup', { pointerId: 7, pointerType: 'touch' });
  canvas.dispatch('pointerup', { pointerId: 8, pointerType: 'touch' });
  assert.ok(!root.classList.contains('omc-sticking'));
  run(20);
  assert.equal(controls.state.speed, 0);
  // 跳
  jump.dispatch('pointerdown', { pointerId: 9, pointerType: 'touch' });
  jump.dispatch('pointerup', { pointerId: 9, pointerType: 'touch' });
  run(10);
  assert.ok(camera.position.y > 2.3, 'jump button');
  run(60);
  // 跑 toggle
  runBtn.dispatch('pointerdown', { pointerId: 10, pointerType: 'touch' });
  runBtn.dispatch('pointerup', { pointerId: 10, pointerType: 'touch' });
  assert.equal(runBtn.getAttribute('aria-pressed'), 'true');
  canvas.dispatch('pointerdown', { pointerId: 11, pointerType: 'touch', clientX: 100, clientY: 500 });
  canvas.dispatch('pointermove', { pointerId: 11, pointerType: 'touch', clientX: 100, clientY: 460 });
  run(30);
  near(controls.state.speed, 11, 1e-9, 'run toggle');
  canvas.dispatch('pointerup', { pointerId: 11, pointerType: 'touch' });
  runBtn.dispatch('click', { detail: 0 });
  assert.equal(runBtn.getAttribute('aria-pressed'), 'false', 'keyboard activation toggles too');
  // Fly: 升 held.
  controls.setMode('fly');
  assert.equal(root.dataset.mode, 'fly');
  const y0 = camera.position.y;
  up.dispatch('pointerdown', { pointerId: 12, pointerType: 'touch' });
  run(60);
  up.dispatch('pointerup', { pointerId: 12, pointerType: 'touch' });
  const y1 = camera.position.y;
  assert.ok(y1 - y0 > 15, `climbed ${y1 - y0}`);
  run(60);
  assert.ok(camera.position.y - y1 < 5, 'stops climbing after release');
  controls.setMode('orbit');
  assert.equal(root.dataset.mode, 'orbit');
  canvas.dispatch('pointerdown', { pointerId: 13, pointerType: 'touch', clientX: 100, clientY: 500 });
  assert.ok(!root.classList.contains('omc-sticking'), 'orbit: no joystick');
  controls.dispose();
});

test('PlayerControls: 快 flies four times as fast by touch and does not carry over between modes', () => {
  const { canvas, layer, controls, run } = setup({ touch: true });
  const root = layer.find('omc-root'), btn = root.find('omc-run');
  const press = () => { btn.dispatch('pointerdown', { pointerId: 1, pointerType: 'touch' }); btn.dispatch('pointerup', { pointerId: 1, pointerType: 'touch' }); };
  press();
  controls.setMode('fly');
  assert.ok(btn.textContent === '快' && btn.getAttribute('aria-pressed') === 'false', 'running does not start a flight at 100 m/s');
  canvas.dispatch('pointerdown', { pointerId: 2, pointerType: 'touch', clientX: 100, clientY: 500 });
  canvas.dispatch('pointermove', { pointerId: 2, pointerType: 'touch', clientX: 100, clientY: 380 });
  run(30);
  const slow = controls.state.speed;
  press();
  run(60);
  assert.ok(btn.getAttribute('aria-pressed') === 'true' && controls.state.speed > slow * 3, `${slow} -> ${controls.state.speed}`);
  controls.setMode('walk');
  assert.ok(btn.textContent === '跑' && btn.getAttribute('aria-pressed') === 'false');
  controls.dispose();
});

test('PlayerControls: suspended (dialogs, bench) ignores pointers and buttons; a drive keeps its own pace', () => {
  const { canvas, layer, camera, controls, run } = setup({ touch: true });
  const btn = layer.find('omc-root').find('omc-run');
  btn.dispatch('pointerdown', { pointerId: 1, pointerType: 'touch' });
  btn.dispatch('pointerup', { pointerId: 1, pointerType: 'touch' });
  controls.suspended = true;
  controls.drive = { forward: 1 };
  canvas.dispatch('pointerdown', { pointerId: 2, pointerType: 'touch', clientX: 600, clientY: 300 });
  canvas.dispatch('pointermove', { pointerId: 2, pointerType: 'touch', clientX: 700, clientY: 300 });
  btn.dispatch('click', { detail: 0 });
  const heading = controls.state.heading;
  run(60);
  near(controls.state.speed, 4.5, 1e-9, 'the walk of the bench does not run');
  near(controls.state.heading, heading, 1e-9, 'no look drag');
  controls.drive = null;
  controls.setMode('orbit');
  assert.equal(controls.orbit.enabled, false);
  const at = camera.position.clone();
  run(30);
  near(camera.position.distanceTo(at), 0, 1e-6);
  controls.suspended = false;
  assert.equal(controls.orbit.enabled, true);
  controls.dispose();
});

test('PlayerControls: lockPointer never throws and resolves false on failure', async () => {
  const { doc, canvas, controls } = setup();
  const lockOk = (el) => { doc.pointerLockElement = el; doc.dispatch('pointerlockchange'); return Promise.resolve(); };
  doc.lockBehaviour = lockOk;
  assert.equal(await controls.lockPointer(), true, 'promise + pointerlockchange');
  assert.equal(await controls.lockPointer(), true, 'already locked');
  controls.unlockPointer();
  assert.equal(doc.pointerLockElement, null);
  doc.lockBehaviour = () => Promise.reject(new Error('NotAllowedError'));
  assert.equal(await controls.lockPointer(), false, 'rejected promise');
  doc.lockBehaviour = () => { throw new Error('SecurityError'); };
  assert.equal(await controls.lockPointer(), false, 'throws');
  doc.lockBehaviour = () => { queueMicrotask(() => doc.dispatch('pointerlockerror')); return undefined; };
  assert.equal(await controls.lockPointer(), false, 'pointerlockerror');
  doc.lockBehaviour = (el) => { setTimeout(() => { doc.pointerLockElement = el; doc.dispatch('pointerlockchange'); }, 20); return undefined; };
  assert.equal(await controls.lockPointer(), true, 'old API: undefined + later pointerlockchange');
  doc.exitPointerLock();
  mock.timers.enable({ apis: ['setTimeout'] });
  try {
    doc.lockBehaviour = () => undefined;
    const silent = controls.lockPointer();
    mock.timers.tick(1000);
    assert.equal(await silent, false, 'no answer: false after 1 s');
  } finally {
    mock.timers.reset();
  }
  // Locked mouse-look uses movementX / Y (the first move after locking is skipped).
  doc.lockBehaviour = lockOk;
  assert.equal(await controls.lockPointer(), true);
  const h0 = controls.state.heading;
  canvas.dispatch('pointermove', { pointerId: 1, pointerType: 'mouse', movementX: 900, movementY: 0 });
  canvas.dispatch('pointermove', { pointerId: 1, pointerType: 'mouse', movementX: 40, movementY: 0 });
  canvas.dispatch('pointermove', { pointerId: 1, pointerType: 'mouse', movementX: 5000, movementY: 0 });
  controls.update(DT);
  near(controls.state.heading, h0 + (40 + 160) * 0.0032 * (180 / Math.PI), 1e-6, 'locked look, spikes clipped');
  controls.setMode('orbit');
  assert.equal(doc.pointerLockElement, null, 'orbit releases the lock');
  assert.equal(await controls.lockPointer(), false, 'no pointer lock in orbit mode');
  controls.dispose();
  assert.equal(await controls.lockPointer(), false, 'disposed');
});

test('PlayerControls: dispose removes every listener and DOM node', () => {
  const { doc, win, canvas, layer, controls } = setup({ touch: true });
  const root = layer.find('omc-root');
  const buttons = ['omc-jump', 'omc-run', 'omc-up', 'omc-down'].map((c) => root.find(c));
  assert.ok(canvas.count() > 0 && win.count() > 0 && doc.count() > 0 && buttons.every((b) => b.count() > 0));
  controls.setMode('orbit'); // OrbitControls listeners too
  controls.dispose();
  assert.equal(canvas.count(), 0, 'canvas');
  assert.equal(win.count(), 0, 'window');
  assert.equal(doc.count(), 0, 'document');
  assert.ok(buttons.every((b) => b.count() === 0), 'buttons');
  assert.equal(layer.children.length, 0, 'widgets removed');
  assert.equal(doc.getElementById('om-controls-style'), null, 'style removed');
  controls.update(DT);
  controls.setMode('walk');
  controls.teleport({ position: [1, 2, 3] });
  assert.equal(controls.mode, 'orbit', 'inert after dispose');
  controls.dispose();
});

test('PlayerControls: update is robust (dt 0 / 0.1 / NaN / huge) and adopts outside camera moves', () => {
  const { camera, controls, key } = setup({ ground: lake });
  controls.teleport({ position: [-3, null, 0], target: [10, null, 0] }, { mode: 'walk' });
  key('keydown', 'KeyW');
  for (const dt of [0, 0.1, NaN, -1, 1e6, 0.1, 0, 0.1]) {
    controls.update(dt);
    assert.ok(finite(camera.position.x, camera.position.y, camera.position.z, camera.quaternion.x, camera.quaternion.w), `finite after dt = ${dt}`);
  }
  key('keyup', 'KeyW');
  controls.setMode('fly');
  controls.update(0.1);
  controls.setMode('orbit');
  controls.update(0);
  controls.update(0.1);
  controls.setMode('walk');
  for (let i = 0; i < 300; i++) controls.update(DT);
  assert.ok(finite(camera.position.x, camera.position.y, camera.position.z));
  // A script moves the camera: the controls take over from there (walk: fall to the ground).
  camera.position.set(-20, 30, 7);
  camera.lookAt(-20, 30, -50);
  for (let i = 0; i < 180; i++) controls.update(DT);
  near(camera.position.x, -20, 1e-9);
  near(camera.position.z, 7, 1e-9);
  near(camera.position.y, lakeH(-20) + 1.7, 1e-4);
  near(controls.state.heading, 0, 1e-6);
  const s = controls.state;
  assert.deepEqual(Object.keys(s).sort(), ['flySpeed', 'grounded', 'heading', 'mode', 'position', 'running', 'speed', 'swimming']);
  controls.dispose();
});
