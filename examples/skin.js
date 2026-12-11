// Skin modifier, curve objects and generative modifiers showcase.
import * as M from '../src/modeler/index.js';

const bark = (m) => m.gradient('y', [[0, '#4a3526'], [1, '#8a6a4a']], { noise: 0.3, scale: 3, seed: 2 }).material({});

/** Tree trunk with branches and roots from one skeleton. */
function tree() {
  const s = M.skeleton();
  const trunk = s.chain([[0, 0, 0], [0.05, 0.7, 0], [0.0, 1.4, 0.05], [-0.1, 2.0, 0.1], [-0.05, 2.5, 0.05]], [0.32, 0.26, 0.22, 0.17, 0.12]);
  s.branch(trunk[2], [[0.5, 1.9, 0.1], [0.9, 2.3, 0.3], [1.1, 2.7, 0.35]], [0.13, 0.11, 0.07, 0.04]);
  s.branch(trunk[3], [[-0.6, 2.4, -0.2], [-0.9, 2.9, -0.35]], [0.1, 0.08, 0.04]);
  s.branch(trunk[3], [[0.1, 2.5, -0.5], [0.15, 2.9, -0.8]], [0.08, 0.06, 0.03]);
  const r = M.rng(5);
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * Math.PI * 2 + r.range(-0.3, 0.3);
    const d = [Math.cos(a), Math.sin(a)];
    s.branch(trunk[0], [[d[0] * 0.45, 0.02, d[1] * 0.45], [d[0] * 0.8, -0.08, d[1] * 0.8]], [0.16, 0.1, 0.05]);
  }
  return bark(M.skin(s, { subsurf: 2 }).displace({ noise: 'fbm', scale: 4, strength: 0.03, seed: 3 }));
}

/** Stag antler: a curved beam with tines. */
function antler() {
  const s = M.skeleton();
  const beam = s.chain(M.bezier([[0, 0, 0], [0.3, 0.6, 0], [0.2, 1.3, 0.1], [0.5, 1.9, 0.2]], { resolution: 2 }), (t) => 0.09 * (1 - t * 0.7));
  s.branch(beam[1], [[-0.1, 0.55, 0.15], [-0.25, 0.7, 0.25]], [0.05, 0.035, 0.015]);
  s.branch(beam[3], [[-0.05, 1.05, 0.2], [-0.15, 1.3, 0.3]], [0.045, 0.03, 0.012]);
  s.branch(beam[5], [[0.05, 1.7, 0.25], [0.0, 1.95, 0.35]], [0.04, 0.025, 0.01]);
  s.branch(beam[6], [[0.75, 2.0, 0.25]], [0.03, 0.01]);
  return M.skin(s, { subsurf: 2 }).gradient('y', [[0, '#8b6e4e'], [1, '#efe6d2']]).material({});
}

/** Branching coral (recursive forks that spread apart). */
function coral() {
  const s = M.skeleton();
  const r = M.rng(11);
  const root = s.node([0, 0, 0], 0.11);
  const grow = (from, p, dir, depth) => {
    const len = 0.32 * (0.8 + 0.4 * r());
    const q = [p[0] + dir[0] * len, p[1] + dir[1] * len, p[2] + dir[2] * len];
    const [i] = s.branch(from, [q], 0.03 + depth * 0.022);
    if (depth === 0) return;
    const spin = r.range(0, Math.PI * 2);
    for (let k = 0; k < 2; k++) {
      // fork: tilt away from the parent direction on opposite sides
      const a = spin + k * Math.PI;
      const side = [Math.cos(a), 0, Math.sin(a)];
      const d = [dir[0] + side[0] * 0.75, dir[1] + 0.35, dir[2] + side[2] * 0.75];
      const l = Math.hypot(...d);
      grow(i, q, d.map((x) => x / l), depth - 1);
    }
  };
  grow(root, [0, 0, 0], [0, 1, 0], 3);
  return M.skin(s, { subsurf: 2 }).gradient('y', [[0, '#d0583e'], [1, '#ffa48a']]).material({});
}

/** Four-legged creature from a skeleton. */
function creature() {
  const s = M.skeleton();
  const hip = s.node([-0.45, 0.75, 0], [0.22, 0.2]);
  const chest = s.node([0.35, 0.8, 0], [0.26, 0.24]);
  s.link(hip, chest);
  const neck = s.branch(chest, [[0.6, 1.1, 0], [0.8, 1.15, 0]], [0.12, 0.15]);
  s.branch(neck[1], [[1.0, 1.05, 0]], [0.08]);                 // snout
  s.branch(hip, [[-0.8, 0.9, 0], [-1.05, 0.95, 0]], [0.06, 0.03]); // tail
  for (const [base, x] of [[hip, -0.45], [chest, 0.35]]) {
    for (const z of [-0.17, 0.17]) s.branch(base, [[x, 0.45, z * 1.2], [x + 0.03, 0.05, z * 1.2]], [0.1, 0.07, 0.06]);
  }
  for (const z of [-0.08, 0.08]) s.branch(neck[1], [[0.78, 1.38, z * 1.5]], [0.05, 0.02]); // ears
  return M.skin(s, { subsurf: 2 }).gradient('y', [[0, '#a8743f'], [1, '#e2b072']]).material({});
}

/** Cactus: column with arms. */
function cactus() {
  const s = M.skeleton();
  const col = s.chain([[0, 0, 0], [0, 0.6, 0], [0, 1.2, 0], [0, 1.7, 0]], [0.2, 0.2, 0.19, 0.12]);
  s.branch(col[1], [[0.35, 0.7, 0], [0.4, 1.0, 0], [0.4, 1.25, 0]], [0.1, 0.11, 0.1, 0.06]);
  s.branch(col[2], [[-0.3, 1.25, 0.05], [-0.35, 1.5, 0.05]], [0.09, 0.09, 0.05]);
  return M.skin(s, { subsurf: 2, sides: 8 }).gradient('y', [[0, '#3d7a35'], [1, '#79b85a']]).material({});
}

export default function () {
  const items = [];
  // `&only=coral,tree` shows just the items whose label contains one of the words (close-ups).
  const only = typeof location !== 'undefined' ? new URLSearchParams(location.search).get('only') : null;
  const words = only ? only.split(',') : null;
  const add = (label, mesh) => { if (!words || words.some((w) => label.includes(w))) items.push({ label, mesh: mesh.toGround() }); };

  add('skin: tree + roots', tree());
  add('skin: antler', antler());
  add('skin: coral', coral());
  add('skin: creature', creature());
  add('skin: cactus (8 sides)', cactus());

  const cage = M.icoSphere({ radius: 0.55, subdivisions: 1 }).scale(1, 1.3, 1)
    .wireframe({ thickness: 0.05 }).subsurf(1).color('#3b3b44').material({});
  const glow = M.icoSphere({ radius: 0.3, subdivisions: 2 }).scale(1, 1.3, 1).material({ color: '#ffd27a', emissive: '#ffb040', emissiveIntensity: 1 });
  add('wireframe lantern', M.merge(cage, glow));
  add('wireframe box', M.box({ size: 1, segments: 2 }).wireframe({ thickness: 0.06 }).color('#b07a3a').material({}));

  const hornPath = M.bezier([[0, 0, 0], { p: [0.2, 0.8, 0], type: 'auto' }, [0.8, 1.3, 0.1], [1.1, 1.0, 0.2]], { resolution: 10 });
  add('curve: horn (taper + tilt)', M.curveMesh(hornPath, {
    profile: [[1, 0], [0.5, 0.7], [-0.5, 0.7], [-1, 0], [-0.5, -0.7], [0.5, -0.7]], radius: 0.22,
    taper: [[0, 1], [0.6, 0.6], [1, 0]], tilt: Math.PI,
  }).shadeSmooth(50).gradient('y', [[0, '#6a5a48'], [1, '#e8dcc0']]).material({}));
  const tentPath = M.nurbs([[0, 0, 0], [0.1, 0.6, 0.1], [-0.3, 1.0, 0], [0.1, 1.4, -0.2], [0.5, 1.5, 0], [0.6, 1.2, 0.1]], { order: 4, resolution: 8, endpoint: true });
  add('curve: tentacle (nurbs)', M.curveMesh(tentPath, { radius: 0.15, sides: 10, taper: (t) => 1 - 0.95 * t })
    .gradient('y', [[0, '#7a3d8f'], [1, '#d08ad8']]).material({}));
  add('curve: half pipe', M.curveMesh(M.bezier([[0, 0, 0], [0.6, 0, 0.4], [1.2, 0, 0]], { resolution: 8 }), { radius: 0.2, fill: 'half', sides: 10 })
    .rotateZ(Math.PI).solidify(0.03).color('#9aa6b2').material({}));

  const ring = (r, k, cx = 0, cy = 0) => Array.from({ length: k }, (_, i) => [cx + r * Math.cos((i / k) * Math.PI * 2), cy + r * Math.sin((i / k) * Math.PI * 2)]);
  const archOuter = [[-0.6, 0], [0.6, 0], [0.6, 0.6], ...Array.from({ length: 15 }, (_, i) => { const a = (i + 1) / 16 * Math.PI; return [0.6 * Math.cos(a), 0.6 + 0.6 * Math.sin(a)]; }), [-0.6, 0.6]];
  const archHole = [[-0.35, 0], [0.35, 0], [0.35, 0.6], ...Array.from({ length: 11 }, (_, i) => { const a = (i + 1) / 12 * Math.PI; return [0.35 * Math.cos(a), 0.6 + 0.35 * Math.sin(a)]; }), [-0.35, 0.6]]
    .map(([x, y]) => [x, y + 0.1]);
  add('extrude: arch window', M.extrudeShape([archOuter, archHole], { depth: 0.25, bevel: 0.04, bevelSegments: 2 })
    .gradient('y', [[0, '#8f8a7c'], [1, '#c9c3b4']]).material({}));
  add('extrude: sign + hole', M.extrudeShape([ring(0.5, 6), ring(0.15, 16, 0, 0.1)], { depth: 0.08, bevel: 0.02 }).color('#c8a24a').material({}));

  const fencePath = M.bezier([[-1, 0, 0], [0, 0, 0.6], [1, 0, 0]], { resolution: 16 });
  const plank = M.merge(
    M.box({ size: [0.08, 0.7, 0.08] }).translate(0, 0.35, 0),
    M.box({ size: [0.5, 0.06, 0.03], segments: [4, 1, 1] }).translate(0.25, 0.5, 0),
    M.box({ size: [0.5, 0.06, 0.03], segments: [4, 1, 1] }).translate(0.25, 0.25, 0),
  ).translate(0.04, 0, 0);
  add('arrayOnCurve: fence', plank.arrayOnCurve(fencePath).color('#8a6440').material({}));
  const link = M.torus({ radius: 0.08, tube: 0.022, segments: 12, tubeSegments: 6 }).scale(1.6, 1, 1);
  const chainPath = M.bezier([[-0.8, 1.2, 0], [0, 0.2, 0.1], [0.8, 1.2, 0]], { resolution: 16 });
  add('arrayOnCurve: chain', link.arrayOnCurve(chainPath, { deform: false, relative: 0.72, alternate: Math.PI / 2 }).color('#9a9aa2').material({}));
  const tube = Array.from({ length: 8 }, (_, i) => [0.35 + 0.05 * Math.cos((i / 8) * Math.PI * 2), 0.05 * Math.sin((i / 8) * Math.PI * 2), 0]);
  add('screw: spring', M.screw(tube, { closedProfile: true, steps: 24, offset: 0.25, iterations: 4 }).color('#b8b8c0').material({}));
  return items;
}
