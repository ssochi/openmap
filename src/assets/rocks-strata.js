// Stratified rock: cliffs, cliff walls, plateaus, pillars and arches.
//
// The mass is a footprint outline (a convex polygon of leaning planes) cut by steep, leaning
// joints into columns; a column is a stack of a few big chiselled blocks that break at shared
// bed boundaries (continuous ledges), each with its own facing, protrusion and fracture cuts.
// The blocks are fused with an exact convex union, so the creases between them are real
// geometry that catches baked occlusion. All beds - also those inside the big blocks - are
// then sliced into the surface and toned one by one: crisp level bands that read as strata
// from far away, whatever the blocks do.
import { Color, Vector3 } from 'three';
import { merge } from '../modeler/index.js';
import { TAU, clamp, lerp } from '../modeler/math.js';
import { defineAsset } from './registry.js';
import { blanket, chamferHull, col, finishRock, fuse, hull, sculpt, stone, tagTone, toneTag } from './rocks-core.js';

const UP = new Vector3(0, 1, 0), _z = new Vector3(0, 0, 1);

const STONE = { color: '#ffffff' };
const TURF = { color: '#ffffff', detail: 'painterly', soft: true, rim: 0.6 };

/** Plane { n, d } from an unnormalised normal and the offset measured along it. */
function plane(x, y, z, d, tag) {
  const len = Math.hypot(x, y, z);
  return { n: new Vector3(x / len, y / len, z / len), d: d / len, tag };
}

/** Joint positions along an axis: irregular spacing, never too close to the ends. */
function jointLine(rng, half, spacing) {
  const out = [];
  if (!(spacing > 0) || spacing >= half * 2) return out;
  let x = -half + spacing * rng.range(0.55, 1.05);
  while (x < half - spacing * 0.45) {
    out.push(x);
    x += spacing * rng.range(0.7, 1.35);
  }
  return out;
}

/**
 * Beds of a stratified rock from y = -bury to `height`: boundary levels (beds + 1 values) and a
 * tone (colour multiplier) per bed. Thin beds are darker and pulled towards strataColor.
 */
function bedding(rng, { height, bury, beds, thin = 0.3, strataColor = null, strataAmount = 0.5 }) {
  const weights = [];
  for (let i = 0; i < beds; i++) {
    const isThin = i > 0 && i < beds - 1 && weights[i - 1] > 0.6 && rng.chance(thin);
    weights.push(isThin ? rng.range(0.22, 0.4) : rng.range(0.8, 1.6));
  }
  const wsum = weights.reduce((x, y) => x + y, 0);
  const sc = strataColor ? col(strataColor) : null;
  const level = [-bury], tones = [];
  for (let i = 0; i < beds; i++) {
    const isThin = weights[i] < 0.6;
    level.push(level[i] + ((height + bury) * weights[i]) / wsum);
    const tone = new Color(1, 1, 1);
    if (sc) tone.lerp(sc, (isThin ? rng.range(0.55, 1) : rng.chance(0.45) ? rng.range(0.15, 0.6) : 0) * strataAmount);
    tones.push(tone.multiplyScalar(rng.range(0.9, 1.08) * (isThin ? 0.86 : 1)));
  }
  return { level, tones };
}

/** Slice planes for fuse(): one per inner bed boundary, slightly dipping, never quite level. */
function bedSlices(rng, level) {
  const out = [];
  for (let i = 1; i < level.length - 1; i++) out.push({ point: [0, level[i] + rng.range(-0.03, 0.03), 0], normal: [rng.range(-0.025, 0.025), 1, rng.range(-0.025, 0.025)] });
  return out;
}

/** Turn the 'band:<k>' tags left by fuse({ slice }) into per-bed tones (crisp painted strata). */
function paintBeds(rock, tones) {
  for (const f of rock.faces) {
    let band = 0;
    const pre = new Color(1, 1, 1);
    for (const t of f.tags || []) {
      if (t.startsWith('band:')) band = Number(t.slice(5));
      else if (t.startsWith('pre:')) pre.copy(tagTone(t));
    }
    pre.multiply(tones[Math.min(band, tones.length - 1)]);
    f.tags = [...(f.tags || []).filter((t) => !t.startsWith('band:') && !t.startsWith('pre:')), toneTag(pre)];
  }
  return rock;
}

/**
 * Build a stratified rock mass. Returns { rock, turf } (welded rock mesh from y = -bury to
 * ~height, and a separate grass cap for the column tops, or null).
 *
 * Geometry: the footprint outline (a convex polygon of leaning planes) is cut by vertical
 * joints into columns; a column is a stack of one to a few big blocks that break at shared bed
 * boundaries (always at the "major" ones, which become continuous ledges). Every block is its own
 * chiselled polytope with its own facing, lean and protrusion. Paint: all beds (also inside the
 * big blocks) are sliced into the surface and toned individually, so the strata read as crisp
 * horizontal bands from far away.
 *
 *   a, c         half-extents of the footprint along x / z
 *   height, bury visible height and how deep the lowest bed reaches below y = 0
 *   beds         number of painted beds; thin: chance of a thin dark bed
 *   majors       number of bed boundaries that are ledges across all columns
 *   breaks       chance that a column also breaks at any other bed boundary
 *   sides        number of outline planes; boxiness 0 (lens) .. 1 (box)
 *   batter       [x, z] metres the faces lean back per metre of height
 *   shape(t, nx, nz)  extra outline offset (metres, negative = inwards) at relative height t
 *                for the outline plane facing (nx, nz)
 *   step         typical ledge depth at a major boundary, metres
 *   jointA/B     joint spacing along x / z (0 = no joints); skew: joint direction (radians);
 *                jointLean: how far the joints lean off vertical; jointsA: explicit joint
 *                positions along x instead of jointA
 *   columnOffset how far whole columns stand proud of / sit back from the outline
 *   blockOffset  the same for single blocks; spin / blockSpin: facing variation (radians)
 *   skyline      0..1 how much lower the columns away from the centre end (stepped top);
 *                skyDrop: chance that any column ends one bed lower
 *   bevel        chamfer width
 *   flatTop      every column reaches the top bed and the top is level (walkable)
 *   fracture     chance that a column loses a front corner to a steep fracture plane
 *   stepDown     flatTop only: chance that a column stops one major ledge lower (a walkable step)
 *   plainBack    the -z side is buried in a slope: no chamfers / detail there
 *   turf         { thickness, overhang, drop } or null
 *   talus        number of fallen blocks fused around the foot; extra: more chunks to fuse in;
 *                cut: convex solids carved out of the mass (see fuse())
 */
export function strata(rng, o) {
  const {
    a, c, height: H, bury = 0.5, beds = 5, thin = 0.3, majors = 1, breaks = 0.2, sides = 9, boxiness = 0.5, batter = [0.06, 0.08],
    shape = null, step = 0.3, jointA = 0, jointB = 0, skew = rng.range(-0.25, 0.25), columnOffset = 0.3, blockOffset = 0.1,
    jointLean = 0.12, jointsA = null, skyline = 0.5, skyDrop = 0.3, bevel = 0.1, flatTop = false, plainBack = false, turf = null, strataColor = null, strataAmount = 0.5,
    chips = [0, 1], fracture = 0.6, topTilt = 0.06, spin = 0.2, blockSpin = 0.05, stepDown = 0, talus = 0, extra = [], cut = [], lean = [-0.03, 0.12],
  } = o;
  // Beds: boundaries and tones are shared by all columns (continuous strata).
  const { level, tones } = bedding(rng, { height: H, bury, beds, thin, strataColor, strataAmount });
  // Major boundaries: ledges shared by all columns (spread out, not right at the foot).
  const major = new Map();
  const cand = [];
  for (let i = 1; i < beds; i++) if (level[i] > H * (flatTop ? 0.3 : 0.12)) cand.push(i);
  for (let k = 0; k < majors && cand.length; k++) {
    const i = cand.splice(Math.floor(rng() * cand.length), 1)[0];
    // Mostly a setback (ledge); now and then the upper part overhangs.
    major.set(i, rng.chance(0.2) ? -rng.range(0.3, 0.6) * step : rng.range(0.6, 1.4) * step);
    for (let q = cand.length - 1; q >= 0; q--) if (Math.abs(cand[q] - i) <= 1) cand.splice(q, 1);
  }
  // Outline planes shared by every block (so faces line up into continuous cliff faces).
  const th0 = rng() * TAU;
  const outline = [];
  for (let k = 0; k < sides; k++) {
    const th = th0 + ((k + rng.range(-0.3, 0.3)) / sides) * TAU;
    const cx = Math.cos(th), cz = Math.sin(th);
    const he = Math.hypot(a * cx, c * cz), hb = (a * Math.abs(cx) + c * Math.abs(cz)) * 0.94;
    outline.push({ th, h: lerp(he, hb, boxiness) * rng.range(0.9, 1), lean: rng.range(lean[0], lean[1]) });
  }
  // Columns: the cells between the joints, each with its own depth, facing and height.
  // Joints lean and are skewed a little, each in its own way (shared by the columns on both sides).
  const cuts = (list, half, along) => {
    const js = list.map((pos) => {
      const sk = skew + rng.range(-0.2, 0.2);
      const n = along ? new Vector3(Math.cos(sk), rng.range(-1, 1) * jointLean, Math.sin(sk)) : new Vector3(-Math.sin(sk), rng.range(-1, 1) * jointLean, Math.cos(sk));
      return { pos, n, d: n.dot(along ? new Vector3(pos, H * 0.4, 0) : new Vector3(0, H * 0.4, pos)) };
    });
    const out = [];
    for (let i = 0; i <= js.length; i++) out.push({ lo: js[i - 1] || null, hi: js[i] || null, 0: i === 0 ? -half : js[i - 1].pos, 1: i === js.length ? half : js[i].pos });
    return out;
  };
  const jA = cuts(jointsA || jointLine(rng, a, jointA), a, true), jB = cuts(jointLine(rng, c, jointB), c, false);
  const box = [(a + c) * 1.5 + 2, 0, (a + c) * 1.5 + 2];
  const blocks = [], turfs = [];
  const mid = (J, half) => (J[0] + J[1]) / 2 / half;
  const radial = (A, B) => Math.max(Math.abs(mid(A, a)), jB.length > 1 ? Math.abs(mid(B, c)) : 0);
  let rMin = Infinity; // the most central column always reaches the top
  for (const A of jA) for (const B of jB) rMin = Math.min(rMin, radial(A, B));
  for (const A of jA) {
    for (const B of jB) {
      // Columns near the ends stop lower: a stepped skyline instead of one flat cap.
      const r = radial(A, B);
      let top = beds;
      if (flatTop) {
        const ledges = [...major.keys()].sort((x, y) => y - x);
        if (ledges.length && r > rMin && rng.chance(stepDown)) top = ledges[0];
      } else {
        top = beds - Math.round(skyline * r * r * beds * rng.range(0.4, 1.1) + (rng.chance(skyDrop) ? 1 : 0));
        top = Math.max(top, Math.min(beds, 2));
      }
      const colOff = rng.range(-1, 1) * columnOffset, colSpin = rng.range(-spin, spin), colLean = rng.range(-0.05, 0.08);
      // A fracture plane that knocks one front corner off the whole column, across the beds.
      let diag = null;
      if (rng.chance(fracture)) {
        const mx = mid(A, a), mz = mid(B, c);
        const out = plainBack || Math.hypot(mx, mz) < 0.15 ? (plainBack ? Math.PI / 2 : rng() * TAU) : Math.atan2(mz * c, mx * a);
        const ang = out + rng.sign() * rng.range(0.55, 1.05);
        const wA = A[1] - A[0], wB = B[1] - B[0];
        diag = { n: new Vector3(Math.cos(ang), rng.range(-0.05, 0.25), Math.sin(ang)).normalize(), depth: Math.min(wA, jB.length > 1 ? wB : c * 2) * rng.range(0.12, 0.3) };
      }
      // Where this column breaks into blocks.
      const stops = [0];
      for (let i = 1; i < top; i++) if (major.has(i) ? rng.chance(0.8) : rng.chance(breaks)) stops.push(i);
      stops.push(top);
      let setback = 0;
      for (let b = 0; b + 1 < stops.length; b++) {
        const i0 = stops[b], i1 = stops[b + 1], isTop = b + 2 === stops.length;
        if (major.has(i0)) setback += major.get(i0) * rng.range(0.6, 1.3);
        const y0 = level[i0] - (i0 ? 0.18 : 0), y1 = level[i1] - (isTop && !flatTop ? rng.range(0, 0.3) * (level[i1] - level[i1 - 1]) : 0);
        const hh = (y1 - y0) / 2, ym = (y0 + y1) / 2;
        const tt = clamp(y1 / H);
        const bSpin = rng.range(-blockSpin, blockSpin);
        const off = colOff - setback + rng.range(-1, 1) * blockOffset;
        const flat = flatTop;
        const planes = [
          plane(flat ? 0 : rng.range(-topTilt, topTilt), 1, flat ? 0 : rng.range(-topTilt, topTilt), hh * (flat ? 1 : rng.range(0.95, 1)), 'top'),
          plane(rng.range(-0.02, 0.02), -1, rng.range(-0.02, 0.02), hh * rng.range(0.96, 1), 'bottom'),
        ];
        for (const s of outline) {
          const ang = s.th + colSpin + bSpin + rng.range(-0.04, 0.04);
          const nx = Math.cos(ang), nz = Math.sin(ang);
          const back = plainBack && nz < -0.35;
          const d = s.h + (back ? 0 : off + rng.range(-0.04, 0.04)) + (shape ? shape(tt, Math.cos(s.th), Math.sin(s.th)) : 0) - (batter[0] * Math.abs(nx) + batter[1] * Math.abs(nz)) * Math.max(ym, 0);
          planes.push(plane(nx, back ? 0 : s.lean + colLean + rng.range(-0.04, 0.06), nz, d, back ? 'back' : 'face'));
        }
        const ov = 0.07;
        for (const J of [A, B]) {
          if (J.lo) planes.push(plane(-J.lo.n.x + rng.range(-0.04, 0.04), -J.lo.n.y, -J.lo.n.z + rng.range(-0.04, 0.04), -J.lo.d + J.lo.n.y * ym + ov, 'joint'));
          if (J.hi) planes.push(plane(J.hi.n.x + rng.range(-0.04, 0.04), J.hi.n.y, J.hi.n.z + rng.range(-0.04, 0.04), J.hi.d - J.hi.n.y * ym + ov, 'joint'));
        }
        if (diag) planes.push({ n: diag.n.clone().applyAxisAngle(UP, rng.range(-0.1, 0.1)), chip: diag.depth * rng.range(0.75, 1.25), tag: 'face' });
        // Big corner cuts: broken-off corners and sloping shoulders.
        for (let k = rng.int(chips[0], chips[1]); k > 0; k--) {
          const ang = plainBack ? rng.range(0.1, Math.PI - 0.1) : rng() * TAU;
          planes.push({ n: new Vector3(Math.cos(ang), rng.chance(0.5) ? rng.range(0.5, 1.2) : rng.range(-0.1, 0.3), Math.sin(ang)).normalize(), chip: Math.min(hh * 2, 2.2) * rng.range(0.1, 0.3), tag: 'face' });
        }
        box[1] = hh + 1;
        const raw = hull(box, planes);
        const bb = raw.bounds();
        if (raw.faces.length < 5 || bb.size.x < 0.3 || bb.size.z < 0.3) continue;
        const m = chamferHull(raw, box, Math.min(bevel, hh * 0.5), {
          corners: false, rng, jitter: 0.4, angle: 28,
          filter: (t0, t1) => {
            if (t0 === 'back' || t1 === 'back' || t0 === 'box' || t1 === 'box') return 0;
            const has = (q) => t0 === q || t1 === q;
            if (has('bottom')) return 0;
            if (has('top')) return has('face') ? 1.35 : 0;
            if (has('joint')) return has('face') ? 0.8 : 0;
            return 1;
          },
        });
        m.tone = new Color(1, 1, 1).multiplyScalar(rng.range(0.96, 1.04));
        blocks.push(m.translate(0, ym, 0));
        if (isTop && turf) {
          const tp = raw.planes.map((pl) => {
            if (pl.tag === 'bottom') return { n: new Vector3(0, -1, 0), d: -(hh * 0.9 - turf.drop), tag: 'bottom' };
            if (pl.tag === 'top') return { n: pl.n, d: pl.d + turf.thickness, tag: 'top' };
            return { n: pl.n, d: pl.d + (pl.tag === 'back' ? 0 : turf.overhang), tag: pl.tag };
          });
          let tm = hull(box, tp);
          if (tm.faces.length >= 5) {
            tm = chamferHull(tm, box, turf.thickness * 1.1, { corners: false, rng, jitter: 0.3, angle: 40, filter: (t0, t1) => ((t0 === 'top') !== (t1 === 'top') && t0 !== 'back' && t1 !== 'back' && !(flatTop && (t0 === 'joint' || t1 === 'joint')) ? 1 : 0) });
            const n = new Vector3();
            for (const f of tm.faces) f.tags = [f.hasTag('bevel') || f.normal(n).y > 0.5 ? 'turf' : 'turfRim'];
            turfs.push(tm.translate(0, ym, 0));
          }
        }
      }
    }
  }
  // Fallen blocks around the foot (only in front when the back is buried).
  for (let i = 0; i < talus; i++) {
    const ang = plainBack ? rng.range(0.15, Math.PI - 0.15) : rng() * TAU;
    const r = rng.range(0.35, 0.75) * Math.min(1, Math.max(a, c) / 3 + 0.4);
    const half = [r * rng.range(0.9, 1.3), r * rng.range(0.6, 0.9), r * rng.range(0.7, 1)];
    const t = stone(rng, { half, cuts: rng.int(6, 8), depth: [0.7, 0.95], chips: 1, bevel: Math.min(bevel, r * 0.2) * 0.8, corners: false, filter: (t0, t1) => (t0 === 'bottom' || t1 === 'bottom' ? 0 : 1) });
    const cx = Math.cos(ang), cz = Math.sin(ang);
    const reach = lerp(Math.hypot(a * cx, c * cz), a * Math.abs(cx) + c * Math.abs(cz), boxiness) + r * rng.range(-0.5, 0.15);
    t.rotateY(rng() * TAU).rotateX(rng.range(-0.25, 0.25)).translate(cx * reach, half[1] * rng.range(0.1, 0.55), cz * reach);
    t.tone = new Color(1, 1, 1).multiplyScalar(rng.range(0.92, 1.05));
    blocks.push(t);
  }
  // Fuse, and slice the bed boundaries into the surface.
  const rock = fuse([...blocks, ...extra], { cut, slice: bedSlices(rng, level), sliceSkip: plainBack ? 'back' : null, weld: bevel * 0.25 });
  paintBeds(rock, tones);
  let cap = null;
  if (turfs.length) {
    cap = fuse(turfs);
    for (const f of cap.faces) f.tags = f.tags.filter((t) => !t.startsWith('pre:'));
  }
  return { rock, turf: cap };
}

/** Shared finishing for stratified rocks: gentle warp, grass cap, paint. */
function finishStrata(rng, { rock, turf }, p, { warp = 0.012, grass = p.grass, grassAmount = p.grassAmount ?? 0, tint = grass, tintAmount = grassAmount * 0.9, size = 4, ao = 0.7, worn = 0.12 } = {}) {
  sculpt(rock, rng, { amount: warp, freq: 1.1, taper: 0 });
  const hasTurf = turf && grassAmount > 0.03;
  const m = hasTurf ? merge(rock, turf) : rock;
  const g = col(grass);
  finishRock(m, rng, {
    base: p.base, top: p.top, worn, ao, aoDistance: Math.min(size * 0.3, 1.6),
    tint, tintAmount, tintEdge: 0.08, tintScale: 0.6, tintMinY: 0.25,
    soft: 'turf', softColors: [g.clone().multiplyScalar(0.72), g.clone().lerp(new Color('#d8e27a'), 0.22), g.clone().multiplyScalar(0.45)], softNoise: 0.9,
  });
  m.material(STONE);
  if (hasTurf) m.select((f) => f.hasTag('turf') || f.hasTag('turfRim')).material(TURF, { sel: true }).selectAll();
  return m;
}

defineAsset('rock.cliff', {
  description: 'Weathered outcrop of stacked, jointed strata (~5x4 m) with ledges and a grassy top; stack and overlap along slopes to build cliffs.',
  radius: 2.6,
  params: { width: 5, height: 4, base: '#6f6a60', top: '#b9b2a2', strata: '#5e5850', grass: '#7f9a4a', grassAmount: 0.25 },
  build(p, rng) {
    const W = p.width * rng.range(0.92, 1.08), H = p.height * rng.range(0.9, 1.1);
    const s = strata(rng, {
      a: W / 2, c: W * rng.range(0.28, 0.36), height: H, bury: 0.5, beds: Math.max(3, Math.round(H / 1.0 + rng.range(-0.4, 0.6))), thin: 0.35,
      sides: rng.int(8, 10), boxiness: rng.range(0.25, 0.6), batter: [0.1, 0.07], shape: (t) => -0.35 * t * t * (W / 5),
      step: 0.3, majors: H > 3 ? rng.int(1, 2) : 1, breaks: 0.15, jointA: W * 0.36, jointB: 0, columnOffset: 0.35, blockOffset: 0.08,
      spin: 0.3, jointLean: 0.2, topTilt: 0.12, bevel: 0.09, strataColor: p.strata, talus: rng.int(1, 3),
      turf: { thickness: 0.1, overhang: 0.06, drop: 0.22 },
    });
    return finishStrata(rng, s, p, { size: Math.max(W, H) });
  },
});

defineAsset('rock.cliffFace', {
  description: 'Wide cliff wall segment (~12x8 m) of jointed strata facing +Z; the plain back is meant to be buried in a slope. Place several side by side (overlap ~1-2 m, vary seeds) to build long cliff walls.',
  radius: 6,
  params: { width: 12, height: 8, depth: 4, base: '#6f6a60', top: '#b9b2a2', strata: '#5e5850', grass: '#7f9a4a', grassAmount: 0.3 },
  build(p, rng) {
    const W = p.width, H = p.height * rng.range(0.94, 1.06);
    const s = strata(rng, {
      a: W / 2, c: p.depth / 2, height: H, bury: 0.8, beds: Math.max(4, Math.round(H / 1.25 + rng.range(-0.3, 0.5))), thin: 0.4,
      majors: rng.int(2, 3), breaks: 0.12, sides: 8, boxiness: 0.92, batter: [0.015, 0.1], step: 0.4,
      jointA: W / rng.range(3.4, 4.4), skew: rng.range(-0.3, 0.3), columnOffset: 0.6, blockOffset: 0.12, skyline: 0.22, spin: 0.3,
      jointLean: 0.22, topTilt: 0.12, bevel: 0.14, plainBack: true, strataColor: p.strata, talus: rng.int(1, 3),
      turf: { thickness: 0.12, overhang: 0.08, drop: 0.28 },
    });
    return finishStrata(rng, s, p, { size: H, warp: 0.006 });
  },
});

defineAsset('rock.plateau', {
  description: 'Flat-topped mesa block / rock platform (~8 m wide, 2.6 m high) with a level grassy top to stand on and a lower step on some sides.',
  radius: 4.2,
  params: { width: 8, height: 2.6, base: '#6f6a60', top: '#b9b2a2', strata: '#5e5850', grass: '#7f9a4a', grassAmount: 0.5 },
  build(p, rng) {
    const W = p.width * rng.range(0.92, 1.08), H = p.height;
    const D = W * rng.range(0.68, 0.85);
    const s = strata(rng, {
      a: W / 2, c: D / 2, height: H, bury: 0.5, beds: Math.max(3, Math.round(H / 0.85)), thin: 0.3, majors: 1, breaks: 0.1,
      sides: rng.int(9, 11), boxiness: rng.range(0.3, 0.6), batter: [0.07, 0.07], step: 0.25,
      jointA: W / rng.range(2.2, 2.8), jointB: D / rng.range(1.7, 2.3), columnOffset: 0.3, blockOffset: 0.08, spin: 0.25,
      flatTop: true, stepDown: 0.45, bevel: 0.1, strataColor: p.strata, talus: rng.int(2, 4),
      turf: { thickness: 0.1, overhang: 0.07, drop: 0.24 },
    });
    return finishStrata(rng, s, p, { size: Math.max(H * 1.6, 4), warp: 0 });
  },
});

defineAsset('rock.pillar', {
  description: 'Free-standing rock pillar / sea stack (~9 m high, 3 m wide): stacked beds with an undercut foot, ledges and a grassy cap.',
  radius: 1.9,
  params: { height: 9, width: 3, base: '#6f6a60', top: '#b9b2a2', strata: '#5e5850', grass: '#7f9a4a', grassAmount: 0.3 },
  build(p, rng) {
    const H = p.height * rng.range(0.9, 1.1), W = p.width * rng.range(0.92, 1.08);
    const notch = rng.range(0.08, 0.2), waist = rng.range(0.5, 0.75);
    const s = strata(rng, {
      a: W / 2, c: (W / 2) * rng.range(0.75, 0.95), height: H, bury: 0.8, beds: Math.max(5, Math.round(H / 1.1 + rng.range(-0.5, 0.5))), thin: 0.4,
      majors: rng.int(2, 3), breaks: 0.3,
      sides: rng.int(6, 8), boxiness: rng.range(0.1, 0.45), batter: [0.01, 0.01],
      // Wave-cut notch near the foot, a slimmer waist and a fuller head.
      shape: (t) => W * (-0.11 * Math.exp(-(((t - notch) / 0.09) ** 2)) - 0.07 * Math.exp(-(((t - waist) / 0.2) ** 2)) + 0.03 * t),
      step: 0.2, jointA: rng.chance(0.4) ? W * 0.62 : 0, columnOffset: 0.12, blockOffset: 0.14, blockSpin: 0.3, skyline: 0.9,
      bevel: 0.1, strataColor: p.strata, chips: [1, 2], talus: rng.int(2, 4),
      turf: { thickness: 0.1, overhang: 0.06, drop: 0.22 },
    });
    return finishStrata(rng, s, p, { size: W * 1.6, warp: 0.006 });
  },
});

defineAsset('rock.arch', {
  description: 'Natural rock arch (~9 m wide, 5 m high): a hump of jointed rock spanning an eroded opening, banded by level strata, turf on the crown. The opening faces +Z / -Z.',
  radius: 5,
  params: { span: 6, height: 4.5, thickness: 1.1, base: '#6f6a60', top: '#b9b2a2', strata: '#5e5850', lichen: '#9aa070', lichenAmount: 0.25, grass: '#7f9a4a', grassAmount: 0.3 },
  build(p, rng) {
    const R = p.span * rng.range(0.34, 0.39); // half-width of the opening
    const C = p.height * rng.range(0.68, 0.78); // height of the opening
    const T = p.thickness;
    const bury = 0.6, bevel = 0.1;
    const crown = T * rng.range(1.1, 1.5) + 0.35; // rock above the opening
    const pier = [T * rng.range(1.1, 1.7) + 0.5, T * rng.range(1.1, 1.7) + 0.5]; // rock beside it (right, left)
    const skew = rng.range(-0.18, 0.18) * R; // the crown sits off-centre
    // The opening: a lopsided half ellipse; the arch is a ring of blocks around it.
    const P = (ph) => new Vector3(R * Math.cos(ph) + skew * Math.sin(ph) ** 2, C * Math.sin(ph), 0);
    const count = rng.int(5, 7);
    const cutsAt = [0];
    for (let k = 1; k < count; k++) cutsAt.push(((k + rng.range(-0.28, 0.28)) / count) * Math.PI);
    cutsAt.push(Math.PI);
    const box = [R + Math.max(...pier) + 3, C + crown + bury + 3, T * 3 + 2];
    // Extrados: tangent planes of a hump around the opening, thick at the piers, thinner over
    // the crown; shared by neighbouring blocks so the outer faces line up.
    const S = count * 2;
    const outer = [];
    for (let i = 0; i <= S; i++) {
      const ph = (i / S) * Math.PI;
      const up = Math.sin(ph);
      const n = new Vector3(C * Math.cos(ph) * 1.25, R * up + 0.05, 0).normalize();
      const thick = lerp(ph < Math.PI / 2 ? pier[0] : pier[1], crown, up ** 1.5) * rng.range(0.88, 1.15);
      outer.push({ ph, n, d: n.dot(P(ph)) + thick });
    }
    const blocks = [];
    for (let k = 0; k < count; k++) {
      const p0 = cutsAt[k], p1 = cutsAt[k + 1], pm = (p0 + p1) / 2;
      const A = P(p0), B = P(p1), M = P(pm);
      const up = Math.sin(pm); // 0 at the feet .. 1 at the crown
      const planes = [plane(0, -1, 0, bury, 'bottom')];
      // Intrados: the chord of the opening.
      const ch = B.clone().sub(A);
      const nin = new Vector3(-ch.y, ch.x, 0).normalize();
      if (nin.dot(M) > nin.dot(A)) nin.negate(); // points into the opening
      planes.push(plane(nin.x, nin.y, rng.range(-0.12, 0.12), nin.dot(A) + rng.range(0, 0.05), 'face'));
      const off = rng.range(-0.14, 0.26);
      for (const o of outer) planes.push(plane(o.n.x, o.n.y, rng.range(-0.08, 0.08), o.d + off + rng.range(-0.03, 0.03), o.n.y > 0.85 ? 'top' : 'face'));
      // Joints: steep fractures between the blocks (overlapping a little so the union is solid).
      const joint = (q, sign) => {
        const n = new Vector3(sign, rng.range(-0.22, 0.22), rng.range(-0.1, 0.1));
        return plane(n.x, n.y, n.z, n.x * q.x + n.y * q.y + 0.1, 'joint');
      };
      if (k > 0) planes.push(joint(A, 1));
      if (k < count - 1) planes.push(joint(B, -1));
      // Front and back: every block has its own depth and lean.
      const dz = rng.range(-0.18, 0.18) * T;
      const deep = T * (lerp(1.0, 0.82, up) + rng.range(-0.08, 0.14));
      planes.push(plane(rng.range(-0.1, 0.1), rng.range(-0.02, 0.14), 1, deep + dz, 'face'));
      planes.push(plane(rng.range(-0.1, 0.1), rng.range(-0.02, 0.14), -1, deep - dz, 'face'));
      if (rng.chance(0.6)) {
        const a = rng() * TAU;
        planes.push({ n: new Vector3(Math.cos(a) * 0.6, rng.range(-0.2, 0.9), Math.sin(a)).normalize(), chip: rng.range(0.1, 0.28), tag: 'face' });
      }
      const raw = hull(box, planes);
      if (raw.faces.length < 5) continue;
      const m = chamferHull(raw, box, bevel, {
        corners: false, rng, jitter: 0.4, angle: 28,
        filter: (t0, t1) => (t0 === 'bottom' || t1 === 'bottom' || t0 === 'box' || t1 === 'box' ? 0 : (t0 === 'joint') !== (t1 === 'joint') ? 0.8 : t0 === 'joint' ? 0 : 1),
      });
      m.tone = new Color(1, 1, 1).multiplyScalar(rng.range(0.95, 1.05));
      blocks.push(m);
    }
    // Fallen blocks at the feet.
    for (let i = rng.int(2, 4); i > 0; i--) {
      const r = rng.range(0.3, 0.6);
      const half = [r * rng.range(0.9, 1.3), r * rng.range(0.6, 0.9), r * rng.range(0.7, 1)];
      const t = stone(rng, { half, cuts: rng.int(6, 8), depth: [0.7, 0.95], chips: 1, bevel: bevel * 0.7, corners: false, filter: (t0, t1) => (t0 === 'bottom' || t1 === 'bottom' ? 0 : 1) });
      const side = rng.sign();
      const x = side > 0 ? rng.range(R * 0.75, R + pier[0] + 0.2) : -rng.range(R * 0.75, R + pier[1] + 0.2);
      t.rotateY(rng() * TAU).rotateX(rng.range(-0.25, 0.25)).translate(x, half[1] * rng.range(0.1, 0.5), rng.sign() * (T * rng.range(0.7, 1.1) + r * 0.3));
      t.tone = new Color(1, 1, 1).multiplyScalar(rng.range(0.92, 1.05));
      blocks.push(t);
    }
    const H = C + crown;
    const beds = bedding(rng, { height: H, bury, beds: Math.max(4, Math.round(H / 0.95)), thin: 0.35, strataColor: p.strata });
    const rock = paintBeds(fuse(blocks, { slice: bedSlices(rng, beds.level), weld: bevel * 0.25 }), beds.tones);
    const shift = (pier[1] - pier[0]) / 2; // centre the footprint
    rock.translate(shift, 0, 0);
    sculpt(rock, rng, { amount: 0.008, freq: 1.1, taper: 0 });
    const hasTurf = p.grassAmount > 0.03;
    if (hasTurf) {
      const thr = lerp(C + crown * 1.1, C * 0.35, clamp(p.grassAmount * 1.4));
      blanket(rock, (f, n, c) => n.y > 0.78 && c.y > thr, { thickness: 0.1, overhang: 0.05, tag: 'turf' });
    }
    const g = col(p.grass);
    finishRock(rock, rng, {
      base: p.base, top: p.top, ao: 0.7, aoDistance: 1.3, tint: p.lichen, tintAmount: p.lichenAmount, tintEdge: 0.08, tintScale: 0.6, tintMinY: 0.25,
      soft: 'turf', softColors: [g.clone().multiplyScalar(0.72), g.clone().lerp(new Color('#d8e27a'), 0.22), g.clone().multiplyScalar(0.45)], softNoise: 0.9,
    });
    rock.material(STONE);
    if (hasTurf) rock.select((f) => f.hasTag('turf') || f.hasTag('turfRim')).material(TURF, { sel: true }).selectAll();
    return rock;
  },
});
