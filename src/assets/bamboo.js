// Bamboo: a clump of tall culms that lean apart and arch under drooping sprays of narrow leaves, and its shoots.
// Hand-made levels: the same culms with fewer rings and fewer, larger sprays, then the crown proxies of registry.js.
import { Color, Vector3 } from 'three';
import { PolyMesh, Vert, sweep } from '../modeler/index.js';
import { TAU, clamp, colorRamp, lerp, rng as makeRng, smoothstep } from '../modeler/math.js';
import { defineAsset } from './registry.js';

const v3 = (x, y, z) => new Vector3(x, y, z);
const UP = v3(0, 1, 0);
/** Tufts of slender leaves hanging from the twigs. */
const SPRAY = { foliage: true, alpha: 'blade', alphaTest: 0.3, side: 'double', wind: 1, translucency: 0.75, rim: 0.5, shadowTint: 0.35, detail: 'none' };
const CULM = { color: '#ffffff', wind: 1, softness: 0.12, rim: 0.5, shadowTint: 0.25, detail: 'none' };

const merge = (...meshes) => { const out = new PolyMesh(); for (const m of meshes) out.join(m); return out; };

/** The middle line of a culm: upright at the foot, bowing over towards `out` under its own leaves. */
const culmLine = (foot, out, h, lean, bow) => (t) => v3(foot.x + out.x * (lean * t + bow * t ** 3.2) * h, h * (t - 0.32 * bow * t ** 4), foot.z + out.z * (lean * t + bow * t ** 3.2) * h);

/** p: see params; level 0 or 1 (same seeds, so the same clump). */
function bamboo(p, rng, level = 0) {
  const leaf = colorRamp([[0, p.leaves[0]], [0.5, p.leaves[1]], [1, p.leaves[2]]]);
  const cane = colorRamp([[0, p.culm[0]], [0.55, p.culm[1]], [1, p.culm[2]]]);
  const node = new Color(p.node), count = Math.max(1, Math.round(p.culms + rng.range(-1, 1)));
  const wood = new PolyMesh(), sprays = new PolyMesh(), a0 = rng() * TAU;
  const heart = v3(0, p.height * 0.7, 0), n = new Vector3();
  for (let c = 0; c < count; c++) {
    const r = makeRng(`culm:${rng.int(1, 1e9)}`); // every culm has a stream of its own: levels may skip details
    const a = a0 + ((c + r.range(-0.3, 0.3)) / count) * TAU, d = c === 0 ? p.spread * 0.15 : p.spread * r.range(0.45, 1);
    const foot = v3(Math.cos(a) * d, 0, Math.sin(a) * d), b = a + r.range(-0.7, 0.7), out = v3(Math.cos(b), 0, Math.sin(b));
    const h = p.height * r.range(0.74, 1.12), R = p.radius * r.range(0.78, 1.12), age = r.range(-0.2, 0.25);
    const line = culmLine(foot, out, h, r.range(0.01, 0.06), r.range(0.14, 0.3));
    // --- cane: joints get closer towards the foot; a pale ring over a dark one at each of them.
    const joints = level ? 3 : 10, pts = [], tones = [];
    for (let i = 0; i <= joints; i++) {
      const t = (i / joints) ** 1.12;
      pts.push(line(t).toArray()); tones.push([t, 0]);
      if (!level && i < joints) { const u = t + 0.16 / h; pts.push(line(u).toArray()); tones.push([u, 1]); }
    }
    const stick = sweep(pts, { sides: level ? 4 : 6, radius: (t) => R * (1 - 0.82 * t ** 1.5), caps: false }).shadeSmooth();
    stick.colorBy((q) => {
      const t = clamp(q.y / h), col = cane(clamp(0.25 + age + 0.75 * t));
      if (!level) {
        let near = 1, kind = 0;
        for (const [u, k] of tones) { const e = Math.abs(line(u).y - q.y); if (e < near) { near = e; kind = k; } }
        col.lerp(node, kind ? 0.6 : 0).multiplyScalar(kind ? 1 : 0.66);
      }
      return col.multiplyScalar(lerp(0.7, 1, smoothstep(0, 1.2, q.y)));
    }).wind((q) => 0.42 * clamp(q.y / h) ** 2.2);
    wood.join(stick);
    // --- sprays: at the joints of the upper part, long twigs below, short ones at the tip.
    const want = Math.round(p.sprays * r.range(0.85, 1.1)), from = r.range(0.3, 0.42);
    for (let i = 0; i < want; i++) {
      const u = (i + r.range(0.1, 0.9)) / want, t = lerp(from, 0.985, u ** 0.85), root = line(t);
      const e = i * 2.39996 + r.range(-0.5, 0.5), reach = lerp(0.95, 0.28, u) * r.range(0.55, 1.15) * p.reach, size = p.leafSize * lerp(1.1, 0.8, u) * r.range(0.8, 1.2);
      const tilt = r.range(-0.5, 0.5), hang = r.range(0.45, 1.5), tone = r.range(-0.16, 0.14), skip = r();
      if (level && skip > 0.5) continue;
      const dir = v3(Math.cos(e), 0, Math.sin(e)), tip = root.clone().addScaledVector(dir, reach).addScaledVector(UP, reach * 0.35);
      const grow = level ? 1.3 : 1, side = v3(-dir.z, tilt, dir.x).normalize(), fall = dir.clone().multiplyScalar(0.62).addScaledVector(UP, -hang).normalize();
      const w = size * grow * 0.4, l = size * grow * 1.3;
      const sway = 0.42 * t ** 2.2;
      const vert = (s, k) => {
        const v = new Vert(tip.clone().addScaledVector(side, s * w).addScaledVector(fall, k * l).addScaledVector(dir, -k * k * l * 0.12));
        n.subVectors(v.p, heart); n.y = Math.max(n.y * 0.55, 0) + 1.3; v.n = n.normalize().clone();
        v.col = leaf(clamp(0.2 + 0.46 * t + 0.3 * (1 - k) * u + tone + 0.1 * k));
        v.wind = sway + 0.05 + 0.09 * k;
        return v;
      };
      // The blade texture stands on its foot (v = 0): the foot is up here, the leaves point down.
      sprays.addFace([vert(-1, 0), vert(-1, 1), vert(1, 1), vert(1, 0)], { smooth: true, uv: [[0, 0], [0, 1], [1, 1], [1, 0]] });
      if (!level && i % 2) { // the twig: one slim triangle
        const q = (pos, k) => { const v = new Vert(pos); v.col = cane(0.7).multiplyScalar(k); v.wind = sway + 0.03 * k; v.n = dir.clone(); return v; };
        const o = side.clone().multiplyScalar(0.018);
        wood.addFace([q(root.clone().sub(o), 0.8), q(root.clone().add(o), 0.8), q(tip.clone(), 1)], { smooth: true });
      }
    }
  }
  return merge(wood.material(CULM), sprays.material(SPRAY));
}

defineAsset('tree.bamboo', {
  description: 'Clump of 4-6 tall bamboo culms (~11 m) with pale joints, leaning apart and arching over under drooping sprays of narrow leaves; plant them 3-5 m apart for a grove.',
  radius: 1.1,
  params: {
    height: 11, culms: 5, spread: 1.05, radius: 0.075,
    sprays: 104, reach: 1.15, leafSize: 0.86,
    leaves: ['#2f6f3c', '#6aa944', '#c3dd6c'],
    culm: ['#5d9a45', '#8dbb4e', '#c9d568'], node: '#f1f5d6',
  },
  lod: { levels: [(poly, p, r, ctx) => bamboo(p, makeRng(`tree.bamboo:${ctx.seed}`), 1), { kind: 'crown', scale: 0.84, tone: 0.93 }, { kind: 'crown', scale: 1.18, tone: 0.88 }], between: { kind: 'crown', scale: 1.24, tone: 0.92 } },
  build: (p, rng) => bamboo(p, rng),
});

defineAsset('plant.shoot', {
  description: 'Two or three bamboo shoots (~0.5 m): plump cones wrapped in brown husks with green tips.',
  radius: 0.25,
  params: { height: 0.5, husk: ['#6d4a35', '#b98c5c'], tip: '#a9c25a' },
  build(p, rng) {
    const out = new PolyMesh(), husk = colorRamp([[0, p.husk[0]], [0.7, p.husk[1]], [1, p.tip]]), a0 = rng() * TAU;
    for (let i = 0, n = rng.int(2, 3); i < n; i++) {
      const h = p.height * (i ? rng.range(0.35, 0.7) : 1), a = a0 + i * 2.3, d = i ? rng.range(0.16, 0.28) : 0, r = h * 0.17 + 0.02;
      const x = Math.cos(a) * d, z = Math.sin(a) * d, lean = rng.range(-0.06, 0.06);
      // Husks overlap like tiles: every ring steps in a little under the next.
      const pts = [], radii = [];
      for (let k = 0; k < 5; k++) { const t = k / 5; pts.push([x + lean * t, h * t, z], [x + lean * t, h * (t + 0.19), z]); radii.push(r * (1 - t ** 1.6) * 1.08, r * (1 - (t + 0.19) ** 1.6) * 0.9); }
      out.join(sweep(pts, { sides: 5, radius: (t) => Math.max(0.004, radii[Math.min(9, Math.round(t * 9))]), caps: false }).colorBy((q) => husk(clamp(q.y / h) * 0.9 + rng.range(0, 0.1))));
    }
    return out.shadeSmooth().material({ color: '#ffffff', detail: 'painterly' });
  },
});
