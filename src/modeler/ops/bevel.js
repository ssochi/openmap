// Bevel (Blender: Bevel modifier, Ctrl+B edge bevel, Ctrl+Shift+B vertex bevel).
//
// The construction follows the algorithm of Blender's bmesh bevel tool so that results match
// Blender vertex for vertex in the regular cases:
//   1. every bevelled vertex gets a ring of "boundary verts" where the offset lines of the
//      bevelled edges meet (or where they slide along un-bevelled edges),
//   2. between two boundary verts that flank a bevelled edge runs a superellipse "profile",
//   3. each bevelled edge becomes a strip of `segments` quads joining the profiles at its ends,
//   4. each vertex is replaced by a "vertex mesh": nothing (2 bevelled edges weld), a polygon
//      (1 segment), a triangle fan (terminal edge) or a subdivided patch (the "grid fill"/ADJ
//      pattern, with the exact cube-corner special case),
//   5. the original faces are rebuilt through the new boundary/profile verts.
//
// SPDX-License-Identifier: GPL-3.0-or-later
// Parts of this file are a JavaScript re-implementation that follows the algorithms of Blender
// (https://www.blender.org, Copyright Blender Authors, GPL-2.0-or-later).
import { Vector3 } from 'three';
import { PolyMesh, mixVerts } from '../PolyMesh.js';

const P = PolyMesh.prototype;

// --------------------------------------------------------------------------------- constants

const EPS = 1e-6;
const EPS_SQ = 1e-12;
const EPS_BIG = 1e-4;
const EPS_ANG = (2 * Math.PI) / 180;
const SMALL_ANG = (10 * Math.PI) / 180;
const SMALL_ANG_DOT = 1 - Math.cos(SMALL_ANG);
const EPS_ANG_DOT = 1 - Math.cos(EPS_ANG);
const GOOD_ANGLE = 0.1;
const MATCH_SPEC_WEIGHT = 0.2;
const FLT_EPSILON = 1.1920929e-7;

const PRO_SQUARE_R = 1e4;
const PRO_CIRCLE_R = 2;
const PRO_LINE_R = 1;
const PRO_SQUARE_IN_R = 0;

const M_NONE = 0, M_POLY = 1, M_ADJ = 2, M_TRI_FAN = 3;
const ANGLE_SMALLER = -1, ANGLE_STRAIGHT = 0, ANGLE_LARGER = 1;
const F_ORIG = 1, F_VERT = 2, F_EDGE = 3, F_RECON = 4;

// ------------------------------------------------------------------- vectors as [x, y, z]

const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const scl = (a, s) => [a[0] * s, a[1] * s, a[2] * s];
const madd = (a, b, s) => [a[0] + b[0] * s, a[1] + b[1] * s, a[2] + b[2] * s];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const len = (a) => Math.sqrt(dot(a, a));
const dist = (a, b) => len(sub(a, b));
const distSq = (a, b) => { const d = sub(a, b); return dot(d, d); };
const mid = (a, b) => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2];
const lerp = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
const isZero = (a) => a[0] === 0 && a[1] === 0 && a[2] === 0;
const norm = (a) => { const l = len(a); return l > 0 ? scl(a, 1 / l) : [0, 0, 0]; };
const copy = (a) => [a[0], a[1], a[2]];
const saasin = (x) => (x <= -1 ? -Math.PI / 2 : x >= 1 ? Math.PI / 2 : Math.asin(x));
/** Angle between unit vectors (accurate near 0 and pi). */
const angleN = (a, b) => (dot(a, b) >= 0 ? 2 * saasin(dist(a, b) / 2) : Math.PI - 2 * saasin(len(add(a, b)) / 2));
const angle = (a, b) => angleN(norm(a), norm(b));
/** Angle at b of the corner a-b-c. */
const angle3 = (a, b, c) => angleN(norm(sub(b, a)), norm(sub(b, c)));
const nearlyParallel = (a, b) => { const g = angle(a, b); return Math.abs(g) < EPS_ANG || Math.abs(g - Math.PI) < EPS_ANG; };
const nearlyParallelN = (a, b) => Math.abs(Math.abs(dot(a, b)) - 1) <= EPS_ANG_DOT;

/** Closest points of the lines v1-v2 and v3-v4: { kind: 0 parallel | 1 meet | 2 skew, i1, i2 }. */
function isectLineLine(v1, v2, v3, v4) {
  let c = sub(v3, v1), a = sub(v2, v1), b = sub(v4, v3);
  let ab = cross(a, b);
  const d = dot(c, ab), div = dot(ab, ab);
  if (div === 0) return { kind: 0 };
  if (Math.abs(d) <= 1e-6) {
    const i1 = madd(v1, a, dot(cross(c, b), ab) / div);
    return { kind: 1, i1, i2: i1 };
  }
  const n = cross(a, b);
  let t = sub(v1, v3);
  t = scl(n, dot(t, n) / dot(n, n));
  const v3t = add(v3, t), v4t = add(v4, t);
  c = sub(v3t, v1); a = sub(v2, v1); b = sub(v4t, v3t);
  ab = cross(a, b);
  const i1 = madd(v1, a, dot(cross(c, b), ab) / dot(ab, ab));
  return { kind: 2, i1, i2: sub(i1, t) };
}

function isectLinePlane(l1, l2, pco, pno) {
  const u = sub(l2, l1), h = sub(l1, pco);
  const d = dot(pno, u);
  if (Math.abs(d) > FLT_EPSILON) return madd(l1, u, -dot(pno, h) / d);
  return null;
}

const closestToPlane = (p, pco, pno) => madd(p, pno, -dot(sub(p, pco), pno) / dot(pno, pno));

function closestToSegment(p, a, b) {
  const ab = sub(b, a);
  const l2 = dot(ab, ab);
  if (l2 === 0) return copy(a);
  const t = Math.min(1, Math.max(0, dot(sub(p, a), ab) / l2));
  return madd(a, ab, t);
}

/** Affine map stored as columns [c0, c1, c2, translation]. */
const mapPoint = (m, p) => [
  m[0][0] * p[0] + m[1][0] * p[1] + m[2][0] * p[2] + m[3][0],
  m[0][1] * p[0] + m[1][1] * p[1] + m[2][1] * p[2] + m[3][1],
  m[0][2] * p[0] + m[1][2] * p[1] + m[2][2] * p[2] + m[3][2],
];

function invertMap(m) {
  const [a, b, c] = m;
  const r0 = cross(b, c), r1 = cross(c, a), r2 = cross(a, b);
  const det = dot(a, r0);
  if (Math.abs(det) < 1e-20) return null;
  const inv = [[r0[0] / det, r1[0] / det, r2[0] / det], [r0[1] / det, r1[1] / det, r2[1] / det], [r0[2] / det, r1[2] / det, r2[2] / det]];
  const t = m[3];
  const it = [-(inv[0][0] * t[0] + inv[1][0] * t[1] + inv[2][0] * t[2]), -(inv[0][1] * t[0] + inv[1][1] * t[1] + inv[2][1] * t[2]), -(inv[0][2] * t[0] + inv[1][2] * t[1] + inv[2][2] * t[2])];
  return [inv[0], inv[1], inv[2], it];
}

/**
 * Map of the unit square onto the parallelogram va, vmid, vb: (0,1) -> va, (1,1) -> vmid,
 * (1,0) -> vb; z goes along the parallelogram's normal. null when degenerate.
 */
function unitSquareMap(va, vmid, vb) {
  const vaM = sub(vmid, va), vbM = sub(vmid, vb);
  if (isZero(vaM) || isZero(vbM)) return null;
  if (Math.abs(angle(vaM, vbM) - Math.PI) <= EPS_ANG) return null;
  const vo = sub(va, vbM);
  const vd = add(vo, norm(cross(vbM, vaM)));
  return [vaM, vbM, sub(sub(add(vmid, vd), va), vb), sub(add(va, vb), vmid)];
}

/** Map of the unit cube corner: (1,0,0) -> va, (0,1,0) -> vb, (0,0,1) -> vc, (1,1,1) -> vd. */
function unitCubeMap(va, vb, vc, vd) {
  return [
    scl(add(sub(sub(va, vb), vc), vd), 0.5),
    scl(add(sub(sub(vb, va), vc), vd), 0.5),
    scl(add(sub(sub(vc, va), vb), vd), 0.5),
    scl(sub(add(add(va, vb), vc), vd), 0.5),
  ];
}

// ------------------------------------------------------------------------- superellipse

function superellipseCo(x, r, rbig) {
  if (rbig) return Math.pow(1 - Math.pow(x, r), 1 / r);
  return 1 - Math.pow(1 - Math.pow(1 - x, r), 1 / r);
}

function chordEndpoint(x0, dtarget, r, rbig) {
  const y0 = superellipseCo(x0, r, rbig);
  let xmin = Math.min(x0 + (Math.SQRT2 / 2) * dtarget, 1);
  let xmax = Math.min(x0 + dtarget, 1);
  let ymin = superellipseCo(xmin, r, rbig);
  let ymax = superellipseCo(xmax, r, rbig);
  let dmaxerr = Math.hypot(xmax - x0, ymax - y0) - dtarget;
  let dminerr = Math.hypot(xmin - x0, ymin - y0) - dtarget;
  let xnew = xmax - (dmaxerr * (xmax - xmin)) / (dmaxerr - dminerr);
  let upper = true;
  for (let it = 0; it < 10; it++) {
    const ynew = superellipseCo(xnew, r, rbig);
    const err = Math.hypot(xnew - x0, ynew - y0) - dtarget;
    if (Math.abs(err) < 1e-13) break;
    if (err < 0) {
      xmin = xnew; ymin = ynew; dminerr = err;
      xnew = !upper ? ((dmaxerr / 2) * xmin - dminerr * xmax) / (dmaxerr / 2 - dminerr) : xmax - (dmaxerr * (xmax - xmin)) / (dmaxerr - dminerr);
      upper = false;
    } else {
      xmax = xnew; ymax = ynew; dmaxerr = err;
      xnew = upper ? (dmaxerr * xmin - (dminerr / 2) * xmax) / (dmaxerr - dminerr / 2) : xmax - (dmaxerr * (xmax - xmin)) / (dmaxerr - dminerr);
      upper = true;
    }
  }
  return xnew;
}

/** Points on the quarter superellipse x^r + y^r = 1 from (0,1) to (1,0) with equal chords. */
function evenChords(n, r) {
  const xs = new Array(n + 1).fill(0), ys = new Array(n + 1).fill(0);
  const odd = n % 2 === 1, n2 = Math.floor(n / 2);
  if (r === PRO_LINE_R) {
    for (let i = 0; i <= n; i++) { xs[i] = i / n; ys[i] = 1 - i / n; }
    return { xs, ys };
  }
  if (r === PRO_CIRCLE_R) {
    const t = Math.PI / 2 / n;
    for (let i = 0; i <= n; i++) { xs[i] = Math.sin(i * t); ys[i] = Math.cos(i * t); }
    return { xs, ys };
  }
  if (r === PRO_SQUARE_IN_R || r === PRO_SQUARE_R) {
    const step = odd ? 1 / (n2 + Math.SQRT2 / 2) : 1 / n2;
    for (let i = 0; i <= n2; i++) {
      if (r === PRO_SQUARE_R) { xs[i] = i * step; ys[i] = 1; } else { xs[i] = 0; ys[i] = 1 - i * step; }
      xs[n - i] = ys[i]; ys[n - i] = xs[i];
    }
    return { xs, ys };
  }
  // General exponent: iterate towards equal chord lengths on one half, mirror the rest.
  const imax = Math.floor((n + 1) / 2) - 1;
  const rbig = r > 1;
  const mx = rbig ? Math.pow(0.5, 1 / r) : 1 - Math.pow(0.5, 1 / r);
  for (let i = 0; i <= imax; i++) { xs[i] = ((i * mx) / n) * 2; ys[i] = superellipseCo(xs[i], r, rbig); }
  ys[0] = 1;
  for (let it = 0; it < 10; it++) {
    let sum = 0, dmin = 2, dmax = 0;
    for (let i = 0; i < imax; i++) {
      const d = Math.hypot(xs[i + 1] - xs[i], ys[i + 1] - ys[i]);
      sum += d; dmax = Math.max(d, dmax); dmin = Math.min(d, dmin);
    }
    let davg;
    if (odd) { sum += (Math.SQRT2 / 2) * (ys[imax] - xs[imax]); davg = sum / (imax + 0.5); }
    else { sum += Math.hypot(xs[imax] - mx, ys[imax] - mx); davg = sum / (imax + 1); }
    // (Blender's convergence test can never succeed, so it always runs the full 10 rounds.)
    if (dmax - davg <= 1e-7 && dmin - davg >= 1e-7) break;
    for (let i = 1; i <= imax; i++) { xs[i] = chordEndpoint(xs[i - 1], davg, r, rbig); ys[i] = superellipseCo(xs[i], r, rbig); }
  }
  if (!odd) { xs[imax + 1] = mx; ys[imax + 1] = mx; }
  for (let i = imax + 1; i <= n; i++) { ys[i] = xs[n - i]; xs[i] = ys[n - i]; }
  if (!rbig) for (let i = 0; i <= n; i++) { const t = xs[i]; xs[i] = 1 - ys[i]; ys[i] = 1 - t; }
  return { xs, ys };
}

const CIRCLE_FULLNESS = [0, 0.559, 0.642, 0.551, 0.646, 0.624, 0.646, 0.619, 0.647, 0.639, 0.647];

function profileFullness(bp) {
  const n = bp.seg;
  if (bp.superR === PRO_LINE_R) return 0;
  if (bp.superR === PRO_CIRCLE_R && n > 0 && n <= CIRCLE_FULLNESS.length) return CIRCLE_FULLNESS[n - 1];
  return n % 2 === 0 ? 2.4506 * bp.profile - 0.000003 * n - 0.6266 : 2.3635 * bp.profile + 0.000152 * n - 0.606;
}

function snapToSuperellipsoid(co, r, midline) {
  if (r === PRO_CIRCLE_R) return norm(co);
  const a = Math.max(0, co[0]), b = Math.max(0, co[1]), c = Math.max(0, co[2]);
  let x = a, y = b, z = c;
  if (r === PRO_SQUARE_R || r === PRO_SQUARE_IN_R) {
    z = 0; x = Math.min(1, x); y = Math.min(1, y);
    if (r === PRO_SQUARE_R) {
      if (1 - x < 1 - y) { x = 1; y = midline ? 1 : y; } else { y = 1; x = midline ? 1 : x; }
    } else if (x < y) { x = 0; y = midline ? 0 : y; } else { y = 0; x = midline ? 0 : x; }
  } else {
    const ri = 1 / r;
    if (a === 0) {
      if (b === 0) { x = 0; y = 0; z = Math.pow(c, ri); } else {
        x = 0; y = Math.pow(1 / (1 + Math.pow(c / b, r)), ri); z = (c * y) / b;
      }
    } else {
      x = Math.pow(1 / (1 + Math.pow(b / a, r) + Math.pow(c / a, r)), ri);
      y = (b * x) / a; z = (c * x) / a;
    }
  }
  return [x, y, z];
}

// ------------------------------------------------------------------------------ structures

const newProfile = () => ({
  superR: PRO_LINE_R, start: [0, 0, 0], middle: [0, 0, 0], end: [0, 0, 0],
  planeNo: [0, 0, 0], planeCo: [0, 0, 0], projDir: [0, 0, 0], co: null, co2: null, special: false,
});

function addBoundVert(vm, co) {
  const b = {
    co: copy(co), v: null, efirst: null, elast: null, eon: null, ebev: null, index: 0, sinratio: 1,
    adjchain: null, profile: newProfile(), visited: false, arcStart: false, next: null, prev: null,
  };
  if (!vm.boundstart) { b.index = 0; vm.boundstart = b; b.next = b.prev = b; } else {
    const tail = vm.boundstart.prev;
    b.index = tail.index + 1; b.prev = tail; b.next = vm.boundstart;
    tail.next = b; vm.boundstart.prev = b;
  }
  vm.count++;
  return b;
}

function newVMesh(count, seg, boundstart) {
  const size = count * (1 + (seg >> 1)) * (1 + seg);
  const mesh = new Array(size);
  for (let i = 0; i < size; i++) mesh[i] = { co: [0, 0, 0], v: null };
  return { mesh, boundstart, count, seg, kind: M_ADJ };
}

const mv = (vm, i, j, k) => vm.mesh[i * (vm.seg + 1) * ((vm.seg >> 1) + 1) + j * (vm.seg + 1) + k];

function copyMV(vm, it, jt, kt, ifr, jfr, kfr) {
  const to = mv(vm, it, jt, kt), from = mv(vm, ifr, jfr, kfr);
  to.v = from.v; to.co = copy(from.co);
}

function mvCanon(vm, i, j, k) {
  const n = vm.count, ns = vm.seg, ns2 = ns >> 1, odd = ns % 2;
  if (!odd && j === ns2 && k === ns2) return mv(vm, 0, j, k);
  if (j <= ns2 - 1 + odd && k <= ns2) return mv(vm, i, j, k);
  if (k <= ns2) return mv(vm, (i + n - 1) % n, k, ns - j);
  return mv(vm, (i + 1) % n, ns - k, j);
}

function isCanon(vm, i, j, k) {
  const ns2 = vm.seg >> 1;
  if (vm.seg % 2 === 1) return j <= ns2 && k <= ns2;
  return (j < ns2 && k <= ns2) || (j === ns2 && k === ns2 && i === 0);
}

function copyEquivVerts(vm) {
  const n = vm.count, ns = vm.seg, ns2 = ns >> 1;
  for (let i = 0; i < n; i++) {
    for (let j = 0; j <= ns2; j++) {
      for (let k = 0; k <= ns; k++) {
        if (isCanon(vm, i, j, k)) continue;
        const a = mv(vm, i, j, k), b = mvCanon(vm, i, j, k);
        a.co = copy(b.co); a.v = b.v;
      }
    }
  }
}

// ------------------------------------------------------------------------------------ api

const LIMITS = ['angle', 'weight', 'selected', 'all'];
const WIDTH_TYPES = { offset: 'offset', width: 'width', depth: 'depth', percent: 'percent', absolute: 'absolute' };

/**
 * Bevel edges or vertices (Blender: Bevel modifier, Ctrl+B / Ctrl+Shift+B).
 *   bevel(0.05)
 *   bevel({ width, segments: 1, profile: 0.5, limit: 'angle' | 'weight' | 'selected' | 'all',
 *           angle: 30, edges: (edge) => bool | weight, affect: 'edges' | 'verts',
 *           widthType: 'offset' | 'width' | 'depth' | 'percent' | 'absolute',
 *           clamp: true, loopSlide: true, harden: false, miter: 'sharp' | 'arc',
 *           miterInner: 'sharp' | 'arc', spread: 0.1, mat: slot | descriptor })
 * profile is Blender's superellipse shape: 0.5 = circular arc, 1 = square corner, 0.25 = flat
 * chamfer, below 0.25 concave. New faces are tagged 'bevel'. See docs/modeler-bevel.md.
 */
P.bevel = function bevel(opts = {}) {
  if (typeof opts === 'number') opts = { width: opts };
  const {
    width = 0.05, segments = 1, profile = 0.5, limit = 'angle', angle: limitAngle = 30, edges: pred = null,
    affect = 'edges', widthType = 'offset', clamp = true, loopSlide = true, harden = false,
    miter = 'sharp', miterInner = 'sharp', spread = 0.1, mat = null,
  } = opts;
  if (!LIMITS.includes(limit)) throw new Error(`bevel(): unknown limit '${limit}'`);
  if (!WIDTH_TYPES[widthType]) throw new Error(`bevel(): unknown widthType '${widthType}'`);
  if (!(width > 0) || this.faces.length === 0) return this;
  const vertexOnly = affect === 'verts' || affect === 'vertices';

  let superR = -Math.log(2) / Math.log(Math.sqrt(profile));
  if (profile >= 0.95) superR = PRO_SQUARE_R;
  else if (Math.abs(superR - PRO_CIRCLE_R) < 1e-4) superR = PRO_CIRCLE_R;
  else if (Math.abs(superR - PRO_LINE_R) < 1e-4) superR = PRO_LINE_R;
  else if (superR < 1e-4) superR = PRO_SQUARE_IN_R;

  const bp = {
    offset: width, offsetType: widthType, seg: Math.max(1, Math.round(segments)), profile, superR,
    vertexOnly, loopSlide, limitOffset: clamp,
    offsetAdjust: !vertexOnly && widthType !== 'percent' && widthType !== 'absolute',
    matNr: mat === null || mat === undefined ? -1 : typeof mat === 'number' ? mat : this.materialSlot(mat),
    miterOuter: miter === 'arc' ? 'arc' : 'sharp', miterInner: miterInner === 'arc' ? 'arc' : 'sharp', spread,
    vertHash: new Map(), spacing: null,
  };
  const T = topology(this);
  bp.T = T;

  // ---- tag the edges / verts to bevel (Blender's modifier "limit method").
  const cosLimit = Math.cos((limitAngle * Math.PI) / 180 + 0.000000175);
  const vertWeight = new Map();
  if (vertexOnly) {
    for (const v of T.verts) {
      let w = 1;
      if (pred) w = toWeight(pred(v));
      else if (limit === 'weight') w = (v.g && v.g.bevel) || 0;
      else if (limit === 'selected') w = T.selVerts.has(v) ? 1 : 0;
      if (w > 0) vertWeight.set(v, w);
    }
  } else {
    for (const e of T.edges) {
      e.tag = false;
      e.weight = 1;
      if (e.faces.length !== 2) continue;
      let w;
      if (pred) w = toWeight(pred(e));
      else if (limit === 'angle') w = dot(T.fno.get(e.faces[0].f), T.fno.get(e.faces[1].f)) < cosLimit ? 1 : 0;
      else if (limit === 'weight') w = e.data?.bevel || 0;
      else if (limit === 'selected') w = e.data?.sel ? 1 : 0;
      else w = 1;
      if (w > 0) { e.tag = true; e.weight = limit === 'weight' || pred ? w : 1; }
    }
  }

  setProfileSpacing(bp);
  if (bp.seg > 1) bp.spacing.fullness = profileFullness(bp);

  // ---- analyse vertices and build the boundaries.
  for (const v of T.verts) {
    const bv = vertConstruct(bp, T, v, vertexOnly ? vertWeight.get(v) : 1);
    if (bv && !bp.limitOffset) buildBoundary(bp, bv, true);
  }
  if (bp.vertHash.size === 0) return this;
  if (bp.limitOffset) {
    limitOffset(bp, T);
    for (const v of T.verts) { const bv = bp.vertHash.get(v); if (bv) buildBoundary(bp, bv, true); }
  }
  if (bp.offsetAdjust) adjustOffsets(bp, T);

  // ---- build the new geometry.
  const out = { faces: [], kinds: new Map(), newVerts: new Set(), edgeMarks: [] };
  bp.out = out;
  for (const v of T.verts) { const bv = bp.vertHash.get(v); if (bv) buildVMesh(bp, bv); }
  if (!vertexOnly) for (const e of T.edges) if (e.tag && bp.vertHash.has(e.a) && bp.vertHash.has(e.b)) buildEdgePolygons(bp, e);

  const faces = [];
  for (const f of this.faces) {
    if (f.v.some((v) => bp.vertHash.has(v))) {
      const nf = rebuildPolygon(bp, f);
      if (nf) faces.push(nf);
    } else {
      faces.push(f);
      out.kinds.set(f, F_ORIG);
    }
  }
  faces.push(...out.faces);

  // ---- edge marks: drop the ones of removed verts, then carry marks onto the new edges.
  for (const [key, d] of [...this.edgeData]) if (bp.vertHash.has(d.a) || bp.vertHash.has(d.b)) this.edgeData.delete(key);
  for (const [a, b, d] of out.edgeMarks) {
    const marks = {};
    for (const k of ['crease', 'sharp', 'seam', 'bevel', 'sel']) if (d[k] && (!d.outer || k === 'crease' || k === 'sharp' || k === 'seam')) marks[k] = d[k];
    if (Object.keys(marks).length === 0) continue;
    Object.assign(this.edgeInfo(a, b, true), marks);
  }

  this.faces = faces;
  if (harden) hardenNormals(this, out);
  return this;
};

const toWeight = (r) => (typeof r === 'number' ? Math.max(0, r) : r ? 1 : 0);

// ------------------------------------------------------------------------------- topology

function topology(mesh) {
  const verts = mesh.verts();
  const map = mesh.edges();
  const count = verts.length;
  const edges = [...map.values()];
  const pos = verts.map((v) => [v.p.x, v.p.y, v.p.z]);
  const fno = new Map();
  const _n = new Vector3();
  for (const f of mesh.faces) { f.normal(_n); fno.set(f, [_n.x, _n.y, _n.z]); }
  const vEdges = verts.map(() => []);
  for (const e of edges) { vEdges[e.a.i].push(e); if (e.b !== e.a) vEdges[e.b.i].push(e); }
  // Angle-weighted vertex normals (as BMesh computes them).
  const vno = verts.map(() => [0, 0, 0]);
  for (const f of mesh.faces) {
    const n = f.v.length, fn = fno.get(f);
    for (let i = 0; i < n; i++) {
      const p = pos[f.v[i].i], a = pos[f.v[(i + n - 1) % n].i], b = pos[f.v[(i + 1) % n].i];
      const w = angle(sub(a, p), sub(b, p));
      const acc = vno[f.v[i].i];
      acc[0] += fn[0] * w; acc[1] += fn[1] * w; acc[2] += fn[2] * w;
    }
  }
  for (let i = 0; i < count; i++) vno[i] = norm(vno[i]);
  const selVerts = new Set();
  for (const f of mesh.faces) if (f.sel) for (const v of f.v) selVerts.add(v);
  const edgeOf = (a, b) => map.get(a.i < b.i ? a.i * count + b.i : b.i * count + a.i) || null;
  // Blender numbers the edges of a mesh in order of first appearance along the face corners
  // (corner i contributes the edge v[i-1] - v[i]); its per-vertex edge order follows it.
  let order = 0;
  for (const f of mesh.faces) {
    const n = f.v.length;
    for (let i = 0; i < n; i++) {
      const e = edgeOf(f.v[(i + n - 1) % n], f.v[i]);
      if (e.order === undefined) e.order = order++;
    }
  }
  for (const list of vEdges) list.sort((a, b) => a.order - b.order);
  return {
    verts, edges, pos, fno, vno, vEdges, edgeOf, selVerts,
    co: (v) => pos[v.i],
    other: (e, v) => (e.a === v ? e.b : e.a),
    elen: (e) => dist(pos[e.a.i], pos[e.b.i]),
  };
}

/** Index of the corner of face f whose outgoing edge is e (either direction). */
function loopOfEdge(f, e) {
  const n = f.v.length;
  for (let i = 0; i < n; i++) {
    const a = f.v[i], b = f.v[(i + 1) % n];
    if ((a === e.a && b === e.b) || (a === e.b && b === e.a)) return i;
  }
  return -1;
}

/** Edges around v in counter-clockwise order (seen from outside), with the faces between them. */
function edgeRing(T, v, vertexOnly) {
  const inc = T.vEdges[v.i];
  const outFace = new Map(), inFace = new Map();
  for (const e of inc) {
    for (const { f, i } of e.faces) {
      const n = f.v.length;
      if (f.v[i] === v) outFace.set(e, { f, i });
      else inFace.set(e, { f, i: (i + 1) % n });
    }
  }
  const used = new Set();
  const ring = [];
  const walk = (start) => {
    let e = start;
    while (e && !used.has(e)) {
      used.add(e);
      const o = outFace.get(e);
      const half = { e, fprev: null, fnext: o ? o.f : null };
      ring.push(half);
      if (!o) break;
      const n = o.f.v.length;
      const e2 = T.edgeOf(o.f.v[(o.i + n - 1) % n], v);
      if (!e2 || used.has(e2)) break;
      e = e2;
    }
  };
  for (const e of inc) if (!inFace.has(e)) walk(e); // open fans start at their first edge
  for (const e of inc) if (!used.has(e)) walk(e);
  const n = ring.length;
  for (let i = 0; i < n; i++) {
    const h = ring[i], nx = ring[(i + 1) % n];
    if (h.fnext) {
      const ok = inFace.get(nx.e);
      if (!ok || ok.f !== h.fnext) h.fnext = null; // gap between fans
    }
  }
  for (let i = 0; i < n; i++) ring[(i + 1) % n].fprev = ring[i].fnext;
  // Start the ring where Blender's edge ordering does (it decides which boundary vert comes
  // first, and the cube-corner test compares offsets against the first edge).
  if (n > 2 && ring[0].fprev) {
    let first = null;
    for (const e of inc) {
      if (e.tag && !vertexOnly && !first) first = e;
      if (e.faces.length === 1) first = e;
    }
    if (!first) first = inc[0];
    let s = ring.findIndex((h) => h.e === first);
    if (s >= 0) {
      const a = ring[(s + 1) % n].e, b = ring[(s + n - 1) % n].e;
      if (b.order < a.order) s = (s + 1) % n;
      return [...ring.slice(s), ...ring.slice(0, s)];
    }
  }
  return ring;
}

// --------------------------------------------------------------------- vertex construction

function vertConstruct(bp, T, v, vweight) {
  if (vweight === undefined) return null;
  const inc = T.vEdges[v.i];
  let nsel = 0;
  if (!bp.vertexOnly) for (const e of inc) if (e.tag) nsel++;
  if ((nsel === 0 && !bp.vertexOnly) || (inc.length < 2 && bp.vertexOnly)) return null;
  const ring = edgeRing(T, v, bp.vertexOnly);
  const bv = { v, co: T.co(v), edgecount: ring.length, selcount: nsel, offset: bp.offset, edges: [], vmesh: null };
  bv.vmesh = { mesh: null, boundstart: null, count: 0, seg: bp.seg, kind: M_NONE };
  bp.vertHash.set(v, bv);
  const n = ring.length;
  for (const h of ring) {
    const isBev = !bp.vertexOnly && !!h.e.tag;
    bv.edges.push({
      e: h.e, fprev: h.fprev, fnext: h.fnext, bv, isBev, seg: isBev ? bp.seg : 0, isRev: h.e.b === v,
      leftv: null, rightv: null, profileIndex: 0, offL: 0, offR: 0, offLSpec: 0, offRSpec: 0, next: null, prev: null,
    });
  }
  let axis = [0, 0, 0];
  if (bp.vertexOnly) {
    bv.offset *= vweight;
    if (bp.offsetType === 'width' || bp.offsetType === 'depth') {
      for (const e of bv.edges) axis = add(axis, norm(sub(bv.co, T.co(T.other(e.e, v)))));
    }
  }
  for (let i = 0; i < n; i++) {
    const e = bv.edges[i];
    e.next = bv.edges[(i + 1) % n];
    e.prev = bv.edges[(i + n - 1) % n];
  }
  for (const e of bv.edges) {
    if (e.isBev) {
      switch (bp.offsetType) {
        case 'width': {
          const z = Math.abs(2 * Math.sin(edgeFaceAngle(T, e) / 2));
          e.offLSpec = z < EPS ? 0.01 * bp.offset : bp.offset / z;
          break;
        }
        case 'depth': {
          const z = Math.abs(Math.cos(edgeFaceAngle(T, e) / 2));
          e.offLSpec = z < EPS ? 0.01 * bp.offset : bp.offset / z;
          break;
        }
        case 'percent':
          e.offLSpec = (T.elen(e.prev.e) * bp.offset) / 100;
          e.offRSpec = (T.elen(e.next.e) * bp.offset) / 100;
          break;
        case 'absolute':
          e.offLSpec = e.offRSpec = bp.offset;
          break;
        default:
          e.offLSpec = bp.offset;
      }
      if (bp.offsetType !== 'percent' && bp.offsetType !== 'absolute') e.offRSpec = e.offLSpec;
      e.offLSpec *= e.e.weight;
      e.offRSpec *= e.e.weight;
    } else if (bp.vertexOnly) {
      const dir = sub(bv.co, T.co(T.other(e.e, v)));
      switch (bp.offsetType) {
        case 'width': {
          const z = Math.abs(2 * Math.sin(angle(axis, dir)));
          e.offLSpec = z < EPS ? 0.01 * bp.offset : bp.offset / z;
          break;
        }
        case 'depth': {
          const z = Math.abs(Math.cos(angle(axis, dir)));
          e.offLSpec = z < EPS ? 0.01 * bp.offset : bp.offset / z;
          break;
        }
        case 'percent':
          e.offLSpec = (T.elen(e.e) * bv.offset) / 100;
          break;
        default:
          e.offLSpec = bv.offset;
      }
      e.offRSpec = e.offLSpec;
    }
    e.offL = e.offLSpec;
    e.offR = e.offRSpec;
  }
  return bv;
}

function edgeFaceAngle(T, e) {
  if (e.fprev && e.fnext) return Math.PI - angleN(T.fno.get(e.fprev), T.fno.get(e.fnext));
  return 0;
}

function otherEndHalf(bp, e) {
  const bvo = bp.vertHash.get(e.isRev ? e.e.a : e.e.b);
  if (!bvo) return { eh: null, bv: null };
  return { eh: bvo.edges.find((x) => x.e === e.e) || null, bv: bvo };
}

// ------------------------------------------------------------------------- offset geometry

function slideDist(T, e, v, d) {
  const vco = T.co(v);
  let dir = sub(vco, T.co(T.other(e.e, v)));
  const l = len(dir);
  dir = l > 0 ? scl(dir, 1 / l) : dir;
  if (d > l) d = l - 50 * 1e-6;
  return madd(vco, dir, -d);
}

function isOutsideEdge(T, e, co) {
  const l1 = T.co(e.e.a);
  let u = sub(T.co(e.e.b), l1);
  const lenu = len(u);
  u = lenu > 0 ? scl(u, 1 / lenu) : u;
  const lambda = dot(u, sub(co, l1));
  if (lambda <= -EPS_BIG * lenu) return e.e.a;
  if (lambda >= (1 + EPS_BIG) * lenu) return e.e.b;
  return null;
}

function edgesAngleKind(T, e1, e2, v) {
  const vco = T.co(v);
  const d1 = norm(sub(vco, T.co(T.other(e1.e, v))));
  const d2 = norm(sub(vco, T.co(T.other(e2.e, v))));
  if (nearlyParallelN(d1, d2)) return ANGLE_STRAIGHT;
  const c = norm(cross(d1, d2));
  const no = e1.fnext ? T.fno.get(e1.fnext) : e2.fprev ? T.fno.get(e2.fprev) : T.vno[v.i];
  return dot(c, no) < 0 ? ANGLE_LARGER : ANGLE_SMALLER;
}

function pointBetweenEdges(T, co, v, f, e1, e2) {
  const vco = T.co(v), fno = T.fno.get(f);
  const d1 = norm(sub(vco, T.co(T.other(e1.e, v))));
  const d2 = norm(sub(vco, T.co(T.other(e2.e, v))));
  const dc = norm(sub(vco, co));
  let a11 = angleN(d1, d2), a1c = angleN(d1, dc);
  if (dot(cross(d1, d2), fno) < 0) a11 = 2 * Math.PI - a11;
  if (dot(cross(d1, dc), fno) < 0) a1c = 2 * Math.PI - a1c;
  return a11 - a1c > -EPS_ANG;
}

/** Is the corner from edge e1 to edge e2 (sharing a vertex) convex inside face f? */
function edgeEdgeLess180(T, e1, e2, f) {
  let v, v1, v2;
  if (e1.a === e2.a) { v = e1.a; v1 = e1.b; v2 = e2.b; }
  else if (e1.a === e2.b) { v = e1.a; v1 = e1.b; v2 = e2.a; }
  else if (e1.b === e2.a) { v = e1.b; v1 = e1.a; v2 = e2.b; }
  else if (e1.b === e2.b) { v = e1.b; v1 = e1.a; v2 = e2.a; }
  else return false;
  return dot(cross(sub(T.co(v1), T.co(v)), sub(T.co(v2), T.co(v))), T.fno.get(f)) > 0;
}

/** Offset-line points for the 'percent' / 'absolute' width types. */
function percentOrAbsoluteLines(bp, T, e1, e2, v) {
  const v1 = T.other(e1.e, v), v2 = T.other(e2.e, v);
  const f1 = e1.fnext, f2 = e2.fprev;
  let ok = !!(f1 && f2);
  if (ok) {
    const n1 = f1.v.length, n2 = f2.v.length;
    const i1 = f1.v.indexOf(v1), i2 = f2.v.indexOf(v2), iv1 = f1.v.indexOf(v), iv2 = f2.v.indexOf(v);
    const e0 = T.edgeOf(f1.v[i1], f1.v[(i1 + 1) % n1]);
    const e3 = T.edgeOf(f2.v[(i2 + n2 - 1) % n2], f2.v[i2]);
    const e4 = T.edgeOf(f1.v[(iv1 + n1 - 1) % n1], f1.v[iv1]);
    const e5 = T.edgeOf(f2.v[iv2], f2.v[(iv2 + 1) % n2]);
    ok = edgeEdgeLess180(T, e0, e1.e, f1) && edgeEdgeLess180(T, e1.e, e4, f1) &&
      edgeEdgeLess180(T, e2.e, e3, f2) && edgeEdgeLess180(T, e5, e2.e, f1);
    if (ok) {
      let d0, d3, d4, d5;
      if (bp.offsetType === 'absolute') d0 = d3 = d4 = d5 = bp.offset;
      else {
        d0 = (bp.offset * T.elen(e0)) / 100; d3 = (bp.offset * T.elen(e3)) / 100;
        d4 = (bp.offset * T.elen(e4)) / 100; d5 = (bp.offset * T.elen(e5)) / 100;
      }
      const w1 = e1.e.weight ?? 1, w2 = e2.e.weight ?? 1;
      return [
        slideDist(T, { e: e4 }, v, d4 * w1), slideDist(T, { e: e0 }, v1, d0 * w1),
        slideDist(T, { e: e5 }, v, d5 * w2), slideDist(T, { e: e3 }, v2, d3 * w2),
      ];
    }
  }
  return [copy(T.co(v)), copy(T.co(v1)), copy(T.co(v)), copy(T.co(v2))];
}

/**
 * Meeting point of the offset lines of e1 (right side) and e2 (left side); e1 precedes e2
 * counter-clockwise around v, f is the face between them (may be null).
 */
function offsetMeet(bp, T, e1, e2, v, f, edgesBetween, eInPlane) {
  const vco = T.co(v);
  let dir1 = sub(vco, T.co(T.other(e1.e, v)));
  const dir2 = sub(T.co(T.other(e2.e, v)), vco);
  let dir1n = [0, 0, 0], dir2p = [0, 0, 0];
  if (edgesBetween) {
    dir1n = sub(T.co(T.other(e1.next.e, v)), vco);
    dir2p = sub(vco, T.co(T.other(e2.prev.e, v)));
  }
  let ang = angle(dir1, dir2);
  if (ang < EPS_ANG) {
    // e1 and e2 are (nearly) in line: go perpendicular to both.
    let nv;
    if (f) nv = T.fno.get(f);
    else {
      let c = 0;
      nv = [0, 0, 0];
      for (let el = e1; el !== e2; el = el.next) if (el.fnext) { nv = add(nv, T.fno.get(el.fnext)); c++; }
      nv = c === 0 ? T.vno[v.i] : scl(nv, 1 / c);
    }
    dir1 = add(dir1, dir2);
    const perp = norm(cross(dir1, nv));
    const d = Math.max(e1.offR, e2.offL) / Math.cos(ang / 2);
    return madd(vco, perp, d);
  }
  if (Math.abs(ang - Math.PI) < EPS_ANG) {
    return slideDist(T, e2, v, Math.max(e1.offR, e2.offL));
  }
  let n1, n2;
  if (f && ang < SMALL_ANG) { n1 = T.fno.get(f); n2 = n1; }
  else if (!edgesBetween) {
    n1 = norm(cross(dir2, dir1));
    if (dot(n1, f ? T.fno.get(f) : T.vno[v.i]) < 0) n1 = scl(n1, -1);
    n2 = n1;
  } else {
    n1 = norm(cross(dir1n, dir1));
    let ff = e1.fnext;
    if (dot(n1, ff ? T.fno.get(ff) : T.vno[v.i]) < 0) n1 = scl(n1, -1);
    n2 = norm(cross(dir2, dir2p));
    ff = e2.fprev;
    if (dot(n2, ff ? T.fno.get(ff) : T.vno[v.i]) < 0) n2 = scl(n2, -1);
  }
  const p1 = norm(cross(dir1, n1)), p2 = norm(cross(dir2, n2));
  let o1a, o1b, o2a, o2b;
  if (bp.offsetType === 'percent' || bp.offsetType === 'absolute') {
    [o1a, o1b, o2a, o2b] = percentOrAbsoluteLines(bp, T, e1, e2, v);
  } else {
    o1a = madd(vco, p1, e1.offR); o1b = add(o1a, dir1);
    o2a = madd(vco, p2, e2.offL); o2b = add(o2a, dir2);
  }
  const is = isectLineLine(o1a, o1b, o2a, o2b);
  if (is.kind === 0) return o1a;
  let meet = is.i1;
  let closer;
  if (e1.offR === 0 && (closer = isOutsideEdge(T, e1, meet))) meet = copy(T.co(closer));
  if (e2.offL === 0 && (closer = isOutsideEdge(T, e2, meet))) meet = copy(T.co(closer));
  if (edgesBetween && e1.offR > 0 && e2.offL > 0) {
    if (is.kind === 2) meet = mid(meet, is.i2);
    for (let e = e1; e !== e2; e = e.next) {
      const fn = e.fnext;
      if (!fn) continue;
      const fno = T.fno.get(fn);
      const drop = closestToPlane(meet, vco, fno);
      if (eInPlane && eInPlane.fnext) {
        const a = angle(fno, T.fno.get(eInPlane.fnext));
        if (Math.abs(a) < SMALL_ANG || Math.abs(a - Math.PI) < SMALL_ANG) continue;
      }
      if (pointBetweenEdges(T, drop, v, fn, e, e.next)) { meet = drop; break; }
    }
  }
  return meet;
}

/** Where the offset line of the bevelled one of e1/e2 crosses the other; { ok, co, ang }. */
function offsetMeetEdge(T, e1, e2, v) {
  const vco = T.co(v);
  const d1 = norm(sub(T.co(T.other(e1.e, v)), vco));
  const d2 = norm(sub(T.co(T.other(e2.e, v)), vco));
  let ang = angleN(d1, d2);
  if (Math.abs(ang) < GOOD_ANGLE) return { ok: false, ang: 0 };
  if (dot(cross(d1, d2), T.vno[v.i]) < 0) return { ok: false, ang: 2 * Math.PI - ang };
  if (Math.abs(ang - Math.PI) < GOOD_ANGLE) return { ok: false, ang };
  const s = Math.sin(ang);
  const co = e1.offR === 0 ? madd(vco, d1, e2.offL / s) : madd(vco, d2, e1.offR / s);
  return { ok: true, co, ang };
}

const goodOffsetOnEdgeBetween = (T, e1, e2, emid, v) => offsetMeetEdge(T, e1, emid, v).ok && offsetMeetEdge(T, emid, e2, v).ok;

/** Meeting point on the un-bevelled edge emid between bevelled e1 and e2: { co, sinratio | null }. */
function offsetOnEdgeBetween(bp, T, e1, e2, emid, v) {
  const m1 = offsetMeetEdge(T, e1, emid, v), m2 = offsetMeetEdge(T, emid, e2, v);
  if (bp.offsetType === 'percent' || bp.offsetType === 'absolute') {
    const v2 = T.other(emid.e, v);
    let co;
    if (bp.offsetType === 'percent') {
      const wt = 0.5 * ((e1.e.weight ?? 1) + (e2.e.weight ?? 1));
      co = lerp(T.co(v), T.co(v2), (wt * bp.offset) / 100);
    } else co = madd(T.co(v), norm(sub(T.co(v2), T.co(v))), bp.offset);
    return { co, sinratio: m1.ang === 0 ? 1 : Math.sin(m2.ang) / Math.sin(m1.ang) };
  }
  if (m1.ok && m2.ok) return { co: mid(m1.co, m2.co), sinratio: m1.ang === 0 ? 1 : Math.sin(m2.ang) / Math.sin(m1.ang) };
  if (m1.ok) return { co: m1.co, sinratio: null };
  if (m2.ok) return { co: m2.co, sinratio: null };
  return { co: slideDist(T, emid, v, e1.offR), sinratio: null };
}

function offsetInPlane(T, e, planeNo, left) {
  const v = e.isRev ? e.e.b : e.e.a;
  const dir = norm(sub(T.co(T.other(e.e, v)), T.co(v)));
  let no;
  if (planeNo) no = planeNo;
  else no = Math.abs(dir[0]) < Math.abs(dir[1]) ? [1, 0, 0] : [0, 1, 0];
  const fdir = norm(left ? cross(dir, no) : cross(no, dir));
  return madd(T.co(v), fdir, left ? e.offL : e.offR);
}

const ehOnPlane = (T, e) => {
  if (e.fprev && e.fnext) {
    const d = dot(T.fno.get(e.fprev), T.fno.get(e.fnext));
    return Math.abs(d + 1) <= EPS_BIG || Math.abs(d - 1) <= EPS_BIG;
  }
  return false;
};

// --------------------------------------------------------------------------------- profiles

function setProfileSpacing(bp) {
  if (bp.seg <= 1) { bp.spacing = { seg2: 0 }; return; }
  const seg2 = Math.max(4, 1 << Math.ceil(Math.log2(bp.seg)));
  const a = evenChords(bp.seg, bp.superR);
  const b = seg2 === bp.seg ? a : evenChords(seg2, bp.superR);
  bp.spacing = { xs: a.xs, ys: a.ys, xs2: b.xs, ys2: b.ys, seg2, fullness: 0 };
}

function projectToEdge(T, e, a, b) {
  const r = isectLineLine(T.co(e.a), T.co(e.b), a, b);
  return r.kind === 0 ? copy(T.co(e.a)) : r.i1;
}

function setProfileParams(bp, T, bv, bnd) {
  let linear = true;
  const e = bnd.ebev;
  const pro = bnd.profile;
  const start = copy(bnd.co), end = copy(bnd.next.co);
  if (e) {
    linear = false;
    pro.superR = bp.superR;
    pro.projDir = norm(scl(sub(T.co(e.e.a), T.co(e.e.b)), e.isRev ? -1 : 1));
    pro.middle = projectToEdge(T, e.e, start, end);
    pro.start = start;
    pro.end = end;
    let d1 = norm(sub(pro.middle, start)), d2 = norm(sub(pro.middle, end));
    pro.planeNo = norm(cross(d1, d2));
    if (nearlyParallel(d1, d2)) {
      // start - middle - end collinear: move the profile into the plane of the bevelled edge.
      pro.middle = copy(bv.co);
      if (e.prev.isBev && e.next.isBev && bv.selcount >= 3) {
        const d3 = norm(sub(T.co(e.prev.e.a), T.co(e.prev.e.b)));
        const d4 = norm(sub(T.co(e.next.e.a), T.co(e.next.e.b)));
        if (nearlyParallel(d3, d4)) { pro.middle = mid(start, end); linear = true; } else {
          const r = isectLineLine(start, add(start, d3), end, add(end, d4));
          if (r.kind !== 0) pro.middle = r.i1; else { pro.middle = mid(start, end); linear = true; }
        }
      }
      pro.end = end;
      d1 = norm(sub(pro.middle, start));
      d2 = norm(sub(pro.middle, end));
      pro.planeNo = norm(cross(d1, d2));
      if (nearlyParallel(d1, d2)) linear = true;
      else { pro.planeCo = copy(bv.co); pro.projDir = copy(pro.planeNo); }
    }
    pro.planeCo = copy(start);
  } else if (bnd.arcStart) {
    pro.start = start; pro.end = end; pro.superR = PRO_CIRCLE_R;
    pro.planeCo = [0, 0, 0]; pro.planeNo = [0, 0, 0]; pro.projDir = [0, 0, 0];
    linear = false;
  } else if (bp.vertexOnly) {
    pro.start = start; pro.middle = copy(bv.co); pro.end = end; pro.superR = bp.superR;
    pro.planeCo = [0, 0, 0]; pro.planeNo = [0, 0, 0]; pro.projDir = [0, 0, 0];
    linear = false;
  }
  if (linear) {
    pro.superR = PRO_LINE_R; pro.start = start; pro.end = end; pro.middle = mid(start, end);
    pro.planeCo = [0, 0, 0]; pro.planeNo = [0, 0, 0]; pro.projDir = [0, 0, 0];
  }
}

function moveProfilePlane(bnd, vco) {
  const pro = bnd.profile;
  if (isZero(pro.projDir)) return;
  const d1 = norm(sub(vco, pro.start)), d2 = norm(sub(vco, pro.end));
  let no = cross(d1, d2), no2 = cross(d1, pro.projDir), no3 = cross(d2, pro.projDir);
  const l1 = len(no), l2 = len(no2), l3 = len(no3);
  if (l1 > EPS_BIG && l2 > EPS_BIG && l3 > EPS_BIG) {
    no = scl(no, 1 / l1); no2 = scl(no2, 1 / l2); no3 = scl(no3, 1 / l3);
    if (Math.abs(dot(no, no2)) < 1 - EPS_BIG && Math.abs(dot(no, no3)) < 1 - EPS_BIG) pro.planeNo = no;
  }
  pro.special = true;
}

function moveWeldProfilePlanes(bv, b1, b2) {
  if (isZero(b1.profile.projDir) || isZero(b2.profile.projDir)) return;
  const d1 = sub(bv.co, b1.co), d2 = sub(bv.co, b2.co);
  let no = cross(d1, d2);
  const l1 = len(no);
  if (l1 > 0) no = scl(no, 1 / l1);
  let no2 = cross(d1, b1.profile.projDir);
  const l2 = len(no2);
  if (l2 > 0) no2 = scl(no2, 1 / l2);
  let no3 = cross(d2, b2.profile.projDir);
  const l3 = len(no3);
  if (l3 > 0) no3 = scl(no3, 1 / l3);
  if (l1 !== 0 && (l2 !== 0 || l3 !== 0)) {
    if (Math.abs(Math.abs(dot(no, no2)) - 1) > EPS) b1.profile.planeNo = copy(no);
    if (Math.abs(Math.abs(dot(no, no3)) - 1) > EPS) b2.profile.planeNo = copy(no);
  }
  b1.profile.special = true;
  b2.profile.special = true;
}

function profileSegments(pro, map, ns, xs, ys) {
  const out = [];
  for (let k = 0; k <= ns; k++) {
    let co;
    if (k === 0) co = copy(pro.start);
    else if (k === ns) co = copy(pro.end);
    else if (map) co = mapPoint(map, [xs[k], ys[k], 0]);
    else co = lerp(pro.start, pro.end, k / ns);
    if (!isZero(pro.projDir)) {
      const p = isectLinePlane(co, add(co, pro.projDir), pro.planeCo, pro.planeNo);
      if (p) co = p;
    }
    out.push(co);
  }
  return out;
}

function calculateProfile(bp, bnd) {
  if (bp.seg === 1) return;
  const pro = bnd.profile;
  const map = pro.superR === PRO_LINE_R ? null : unitSquareMap(pro.start, pro.middle, pro.end);
  const s = bp.spacing;
  pro.co = profileSegments(pro, map, bp.seg, s.xs, s.ys);
  pro.co2 = s.seg2 !== bp.seg ? profileSegments(pro, map, s.seg2, s.xs2, s.ys2) : pro.co;
}

function profilePoint(bp, pro, i, nseg) {
  if (bp.seg === 1) return copy(i === 0 ? pro.start : pro.end);
  if (nseg === bp.seg) return copy(pro.co[i]);
  return copy(pro.co2[i * (bp.spacing.seg2 / nseg)]);
}

function calculateVmProfiles(bp, bv, vm) {
  let b = vm.boundstart;
  do {
    if (!b.profile.special) setProfileParams(bp, bp.T, bv, b);
    calculateProfile(bp, b);
  } while ((b = b.next) !== vm.boundstart);
}

// --------------------------------------------------------------------------------- boundary

function buildBoundaryVertexOnly(bp, bv, construct) {
  const vm = bv.vmesh;
  const T = bp.T;
  const first = bv.edges[0];
  let e = first;
  do {
    const co = slideDist(T, e, bv.v, e.offL);
    if (construct) {
      const b = addBoundVert(vm, co);
      b.efirst = b.elast = e;
      e.leftv = e.rightv = b;
    } else e.leftv.co = co;
  } while ((e = e.next) !== first);
  if (construct) vm.kind = vm.count === 2 ? M_NONE : bp.seg === 1 ? M_POLY : M_ADJ;
}

function buildBoundaryTerminalEdge(bp, bv, efirst, construct) {
  const vm = bv.vmesh;
  const T = bp.T;
  let e = efirst;
  let co;
  if (bv.edgecount === 2) {
    let no = e.fprev ? T.fno.get(e.fprev) : e.fnext ? T.fno.get(e.fnext) : null;
    co = offsetInPlane(T, e, no, true);
    if (construct) {
      const b = addBoundVert(vm, co);
      b.efirst = b.elast = b.ebev = e;
      e.leftv = b;
    } else e.leftv.co = co;
    no = e.fnext ? T.fno.get(e.fnext) : e.fprev ? T.fno.get(e.fprev) : null;
    co = offsetInPlane(T, e, no, false);
    if (construct) {
      const b = addBoundVert(vm, co);
      b.efirst = b.elast = e;
      e.rightv = b;
    } else e.rightv.co = co;
    co = slideDist(T, e.next, bv.v, e.offL);
    if (construct) {
      const b = addBoundVert(vm, co);
      b.efirst = b.elast = e.next;
      e.next.leftv = e.next.rightv = b;
    } else e.next.leftv.co = co;
  } else {
    const legSlide = bp.offsetType === 'percent' || bp.offsetType === 'absolute';
    co = legSlide ? slideDist(T, e.prev, bv.v, e.offL) : offsetMeet(bp, T, e.prev, e, bv.v, e.fprev, false, null);
    if (construct) {
      const b = addBoundVert(vm, co);
      b.efirst = e.prev;
      b.elast = b.ebev = e;
      e.leftv = b;
      e.prev.leftv = e.prev.rightv = b;
    } else e.leftv.co = co;
    e = e.next;
    co = legSlide ? slideDist(T, e, bv.v, e.prev.offR) : offsetMeet(bp, T, e.prev, e, bv.v, e.fprev, false, null);
    if (construct) {
      const b = addBoundVert(vm, co);
      b.efirst = e.prev;
      b.elast = e;
      e.leftv = e.rightv = b;
      e.prev.rightv = b;
    } else e.leftv.co = co;
    let d = efirst.offLSpec;
    if (bp.profile < 0.25) d *= Math.SQRT2;
    for (e = e.next; e.next !== efirst; e = e.next) {
      co = slideDist(T, e, bv.v, d);
      if (construct) {
        const b = addBoundVert(vm, co);
        b.efirst = b.elast = e;
        e.leftv = e.rightv = b;
      } else e.leftv.co = co;
    }
  }
  if (bv.edgecount >= 3) {
    const b = vm.boundstart;
    setProfileParams(bp, T, bv, b);
    moveProfilePlane(b, bv.co);
  }
  if (construct) {
    if (vm.count === 2 && bv.edgecount === 3) vm.kind = M_NONE;
    else if (vm.count === 3) vm.kind = M_TRI_FAN;
    else vm.kind = M_POLY;
  }
}

function adjustMiterCoords(bp, bv, emiter) {
  const T = bp.T;
  const v1 = emiter.rightv, v3 = v1.next;
  const v1prev = v1.prev, v3next = v3.next;
  const co2 = copy(v1.co);
  if (v1.arcStart) v1.profile.middle = copy(co2);
  const d = bp.offset / (bp.seg / 2);
  let dir = norm(sub(bv.co, T.co(T.other(emiter.e, bv.v))));
  let lineP = madd(co2, dir, d);
  v1.co = isectLinePlane(co2, lineP, v1prev.co, dir) || lineP;
  const eo = v3.elast;
  dir = norm(sub(bv.co, T.co(T.other(eo.e, bv.v))));
  lineP = madd(co2, dir, d);
  const co3 = isectLinePlane(co2, lineP, v3next.co, dir);
  if (co3) v3.co = co3;
}

function adjustMiterInnerCoords(bp, bv, emiter) {
  const T = bp.T;
  const start = bv.vmesh.boundstart;
  let v = start;
  do {
    if (v.arcStart) {
      const v3 = v.next;
      let e = v.efirst;
      if (e !== emiter) {
        const co = copy(v.co);
        v.co = madd(co, norm(sub(T.co(T.other(e.e, bv.v)), bv.co)), bp.spread);
        e = v3.elast;
        v3.co = madd(co, norm(sub(T.co(T.other(e.e, bv.v)), bv.co)), bp.spread);
      }
      v = v3.next;
    } else v = v.next;
  } while (v !== start);
}

function buildBoundary(bp, bv, construct) {
  const T = bp.T;
  if (bv.edgecount <= 1) return;
  if (bp.vertexOnly) { buildBoundaryVertexOnly(bp, bv, construct); return; }
  const vm = bv.vmesh;
  let efirst = null;
  { let e = bv.edges[bv.edgecount - 1]; const from = e; do { if (e.isBev) { efirst = e; break; } } while ((e = e.next) !== from); }
  if (bv.selcount === 1) { buildBoundaryTerminalEdge(bp, bv, efirst, construct); return; }
  const miterOuter = bv.selcount >= 3 ? bp.miterOuter : 'sharp';
  const miterInner = bp.miterInner;
  let emiter = null;
  let e = efirst;
  do {
    let eon = null;
    let inPlane = 0, notInPlane = 0, enip = null, eip = null, e2;
    for (e2 = e.next; !e2.isBev; e2 = e2.next) {
      if (ehOnPlane(T, e2)) { inPlane++; eip = e2; } else { notInPlane++; enip = e2; }
    }
    let co, r = 1;
    if (inPlane === 0 && notInPlane === 0) co = offsetMeet(bp, T, e, e2, bv.v, e.fnext, false, null);
    else if (notInPlane > 0) {
      if (bp.loopSlide && notInPlane === 1 && goodOffsetOnEdgeBetween(T, e, e2, enip, bv.v)) {
        const res = offsetOnEdgeBetween(bp, T, e, e2, enip, bv.v);
        co = res.co;
        if (res.sinratio !== null) { eon = enip; r = res.sinratio; }
      } else co = offsetMeet(bp, T, e, e2, bv.v, null, true, eip);
    } else if (bp.loopSlide && inPlane === 1 && goodOffsetOnEdgeBetween(T, e, e2, eip, bv.v)) {
      const res = offsetOnEdgeBetween(bp, T, e, e2, eip, bv.v);
      co = res.co;
      if (res.sinratio !== null) { eon = eip; r = res.sinratio; }
    } else co = offsetMeet(bp, T, e, e2, bv.v, e.fnext, false, null);

    const kind = edgesAngleKind(T, e, e2, bv.v);
    const special = (miterOuter !== 'sharp' && !emiter && kind === ANGLE_LARGER) || (miterInner !== 'sharp' && kind === ANGLE_SMALLER);
    if (construct) {
      const v = addBoundVert(vm, co);
      v.efirst = e; v.elast = e2; v.ebev = e2; v.eon = eon;
      if (eon) v.sinratio = r;
      e.rightv = v; e2.leftv = v;
      for (let e3 = e.next; e3 !== e2; e3 = e3.next) e3.leftv = e3.rightv = v;
      if (special) {
        if (kind === ANGLE_LARGER) emiter = e;
        v.ebev = null;
        const v3 = addBoundVert(vm, co);
        v3.ebev = v3.efirst = v3.elast = e2;
        e2.leftv = v3;
        v.arcStart = true;
        v.profile.middle = copy(co);
        if (e.next === e2) v.elast = v.efirst;
        else {
          const between = inPlane + notInPlane, bet2 = between >> 1, betOdd = between % 2 === 1;
          let i = 0;
          for (let e3 = e.next; e3 !== e2; e3 = e3.next) {
            v.elast = e3;
            e3.profileIndex = i < bet2 ? 0 : betOdd && i === bet2 ? bp.seg >> 1 : bp.seg;
            i++;
          }
        }
      }
    } else if (special) {
      if (kind === ANGLE_LARGER) emiter = e;
      e.rightv.co = copy(co);
      e.rightv.next.co = copy(co);
    } else e.rightv.co = copy(co);
    e = e2;
  } while (e !== efirst);
  if (miterInner !== 'sharp') adjustMiterInnerCoords(bp, bv, emiter);
  if (emiter) adjustMiterCoords(bp, bv, emiter);
  if (construct) vm.kind = vm.count === 2 ? M_NONE : efirst.seg === 1 ? M_POLY : M_ADJ;
}

// ------------------------------------------------------------------------- clamp & adjust

function geometryCollideOffset(bp, T, eb) {
  const none = bp.offset + 1e6;
  let limit = none;
  if (bp.offset === 0) return none;
  let kb = eb.offLSpec;
  const ea = eb.next;
  const ka = ea.offRSpec;
  let vb, vc;
  if (eb.isRev) { vc = eb.e.a; vb = eb.e.b; } else { vb = eb.e.a; vc = eb.e.b; }
  const va = ea.isRev ? ea.e.a : ea.e.b;
  const { eh: ebother, bv: bvc } = otherEndHalf(bp, eb);
  if (bp.offsetType === 'percent' || bp.offsetType === 'absolute') {
    if (ea.isBev && ebother && ebother.prev.isBev) {
      if (bp.offsetType === 'percent') return 50;
      const blen = T.elen(eb.e);
      return bp.offset > blen / 2 ? blen / 2 : blen;
    }
    return none;
  }
  let ec, vd, kc;
  if (ebother) {
    ec = ebother.prev;
    vc = bvc.v;
    kc = ec.offLSpec;
    vd = ec.isRev ? ec.e.a : ec.e.b;
  } else {
    kc = 0; ec = null;
    if (!eb.fnext) return none;
    const f = eb.fnext, n = f.v.length;
    const li = loopOfEdge(f, eb.e);
    if (li < 0) return none;
    if (f.v[(li + 1) % n] === vc) vd = f.v[(li + 2) % n];
    else if (f.v[li] === vc) vd = f.v[(li + n - 1) % n];
    else return none;
  }
  if (ea.e === eb.e || (ec && ec.e === eb.e)) return none;
  const th1 = angle3(T.co(va), T.co(vb), T.co(vc));
  const th2 = angle3(T.co(vb), T.co(vc), T.co(vd));
  const sd = (a, b) => (b === 0 ? 0 : a / b);
  let proj = sd(ka + Math.cos(th1) * kb, Math.sin(th1)) + sd(kc + Math.cos(th2) * kb, Math.sin(th2));
  if (proj > EPS) {
    proj = bp.offset * (dist(T.co(vb), T.co(vc)) / proj);
    if (proj > EPS) limit = proj;
  }
  if (kb > FLT_EPSILON && (ka === 0 || kc === 0) && eb.fnext) {
    kb = bp.offset / kb;
    const f = eb.fnext, n = f.v.length;
    const P_ = (i) => T.co(f.v[((i % n) + n) % n]);
    const elenAt = (i) => dist(P_(i), P_(i + 1));
    if (ka === 0) {
      let la = loopOfEdge(f, ea.e);
      if (la >= 0) {
        let slide = 0, ext = 0, first = true, guard = 0;
        while (ext < 0.0001 && guard++ < n) {
          if (first) { ext = Math.PI - th1; first = false; } else {
            la -= 1;
            ext += Math.PI - angle3(P_(la), P_(la + 1), P_(la + 2));
          }
          slide += elenAt(la) * Math.sin(ext);
        }
        limit = Math.min(slide * kb, limit);
      }
    }
    if (kc === 0) {
      let lc = loopOfEdge(f, eb.e);
      if (lc >= 0) {
        lc += 1;
        let slide = 0, ext = 0, first = true, guard = 0;
        while (ext < 0.0001 && guard++ < n) {
          if (first) { ext = Math.PI - th2; first = false; } else {
            lc += 1;
            ext += Math.PI - angle3(P_(lc - 1), P_(lc), P_(lc + 1));
          }
          slide += elenAt(lc) * Math.sin(ext);
        }
        limit = Math.min(slide * kb, limit);
      }
    }
  }
  return limit;
}

function vertexCollideOffset(bp, T, ea) {
  const none = bp.offset + 1e6;
  if (bp.offset === 0) return none;
  const ka = ea.offLSpec / bp.offset;
  const { eh: eb } = otherEndHalf(bp, ea);
  const kb = eb ? eb.offLSpec / bp.offset : 0;
  const kab = ka + kb;
  if (kab <= 0) return none;
  return T.elen(ea.e) / kab;
}

function limitOffset(bp, T) {
  let limited = bp.offset;
  for (const bv of bp.vertHash.values()) {
    for (const eh of bv.edges) {
      limited = Math.min(limited, bp.vertexOnly ? vertexCollideOffset(bp, T, eh) : geometryCollideOffset(bp, T, eh));
    }
  }
  if (limited < bp.offset) {
    const fac = limited / bp.offset;
    for (const bv of bp.vertHash.values()) {
      for (const eh of bv.edges) { eh.offLSpec *= fac; eh.offRSpec *= fac; eh.offL *= fac; eh.offR *= fac; }
    }
    bp.offset = limited;
  }
}

/** Least-squares solve of the offsets along a chain / cycle of loop-slide boundary verts. */
function adjustCycleOrChain(vstart, cycle) {
  let np = 0;
  for (let v = vstart; v && (np === 0 || v !== vstart); v = v.adjchain) np++;
  const nrows = cycle ? 3 * np : 3 * np - 3;
  const A = Array.from({ length: nrows }, () => new Array(np).fill(0));
  const B = new Array(nrows).fill(0);
  const w = MATCH_SPEC_WEIGHT;
  let v = vstart, i = 0;
  do {
    if (cycle || i < np - 1) {
      const eright = v.efirst, enextleft = v.adjchain.elast;
      A[i][i] += 1;
      if (cycle) A[i > 0 ? i - 1 : np - 1][i] += -v.sinratio;
      else if (i > 0) A[i - 1][i] += -v.sinratio;
      let row = cycle ? np + 2 * i : np - 1 + 2 * i;
      A[row][i] += w;
      B[row] += w * eright.offR;
      row++;
      A[row][i === np - 1 ? 0 : i + 1] += w * v.adjchain.sinratio;
      B[row] += w * enextleft.offL;
    } else A[i - 1][i] += -1;
    i++;
    v = v.adjchain;
  } while (v && v !== vstart);
  // Normal equations.
  const M = Array.from({ length: np }, () => new Array(np + 1).fill(0));
  for (let r = 0; r < nrows; r++) {
    for (let a = 0; a < np; a++) {
      if (A[r][a] === 0) continue;
      for (let b = 0; b < np; b++) M[a][b] += A[r][a] * A[r][b];
      M[a][np] += A[r][a] * B[r];
    }
  }
  for (let c = 0; c < np; c++) {
    let piv = c;
    for (let r = c + 1; r < np; r++) if (Math.abs(M[r][c]) > Math.abs(M[piv][c])) piv = r;
    [M[c], M[piv]] = [M[piv], M[c]];
    if (Math.abs(M[c][c]) < 1e-15) return;
    for (let r = 0; r < np; r++) {
      if (r === c) continue;
      const f = M[r][c] / M[c][c];
      if (f !== 0) for (let k = c; k <= np; k++) M[r][k] -= f * M[c][k];
    }
  }
  const x = M.map((row, r) => row[np] / row[r]);
  v = vstart; i = 0;
  do {
    const val = x[i];
    if (cycle || i < np - 1) {
      v.efirst.offR = val;
      if (cycle || v !== vstart) v.elast.offL = v.sinratio * val;
    } else v.elast.offL = val;
    i++;
    v = v.adjchain;
  } while (v && v !== vstart);
}

function adjustOffsets(bp, T) {
  for (const v0 of T.verts) {
    const bv = bp.vertHash.get(v0);
    if (!bv) continue;
    let anchor = bv.vmesh.boundstart;
    do {
      if (anchor.visited || !anchor.eon) continue;
      let v = anchor, chainstart = anchor, chainend = anchor;
      let cycle = false, chainlen = 1;
      while (v.eon && !v.visited && !cycle) {
        v.visited = true;
        if (!v.efirst) break;
        const { eh: enext } = otherEndHalf(bp, v.efirst);
        if (!enext) break;
        const vnext = enext.leftv;
        v.adjchain = vnext;
        chainend = vnext;
        chainlen++;
        if (vnext.visited) {
          if (vnext !== chainstart) break;
          adjustCycleOrChain(chainstart, true);
          cycle = true;
        }
        v = vnext;
      }
      if (!cycle) {
        v.adjchain = null;
        v = chainstart;
        do {
          v.visited = true;
          if (!v.elast) break;
          const { eh: enext } = otherEndHalf(bp, v.elast);
          if (!enext) break;
          const vnext = enext.rightv;
          vnext.adjchain = v;
          chainlen++;
          chainstart = vnext;
          v = vnext;
        } while (!v.visited && v.eon);
        if (chainlen >= 3 && !chainstart.eon && !chainend.eon) adjustCycleOrChain(chainstart, false);
      }
    } while ((anchor = anchor.next) !== bv.vmesh.boundstart);
  }
  for (const v0 of T.verts) { const bv = bp.vertHash.get(v0); if (bv) buildBoundary(bp, bv, false); }
}

// --------------------------------------------------------------------- vertex mesh patterns

function vmeshCenter(vm) {
  const n = vm.count, ns2 = vm.seg >> 1;
  if (vm.seg % 2) {
    let c = [0, 0, 0];
    for (let i = 0; i < n; i++) c = add(c, mv(vm, i, ns2, ns2).co);
    return scl(c, 1 / n);
  }
  return copy(mv(vm, 0, ns2, ns2).co);
}

const avg4 = (a, b, c, d) => scl(add(add(a.co, b.co), add(c.co, d.co)), 0.25);

function sabinGamma(n) {
  if (n < 3) return 0;
  if (n === 3) return 0.065247584;
  if (n === 4) return 0.25;
  if (n === 5) return 0.401983447;
  if (n === 6) return 0.523423277;
  const k = Math.cos(Math.PI / n), k2 = k * k, k4 = k2 * k2, k6 = k4 * k2;
  const y = Math.pow(Math.sqrt(3) * Math.sqrt(64 * k6 - 144 * k4 + 135 * k2 - 27) + 9 * k, 1 / 3);
  const x = 0.480749856769136 * y - (0.231120424783545 * (12 * k2 - 9)) / y;
  return (k * x + 2 * k2 - 1) / (x * x * (k * x + 1));
}

function vmeshFracs(vm, i) {
  const ns = vm.seg, frac = [0];
  let total = 0;
  for (let k = 0; k < ns; k++) { total += dist(mv(vm, i, 0, k).co, mv(vm, i, 0, k + 1).co); frac.push(total); }
  if (total > 0) for (let k = 1; k <= ns; k++) frac[k] /= total; else frac[ns] = 1;
  return frac;
}

function profileFracs(bp, bnd, ns) {
  const frac = [0];
  let total = 0, co = copy(bnd.co);
  for (let k = 0; k < ns; k++) {
    const nx = profilePoint(bp, bnd.profile, k + 1, ns);
    total += dist(co, nx); frac.push(total); co = nx;
  }
  if (total > 0) for (let k = 1; k <= ns; k++) frac[k] /= total; else frac[ns] = 1;
  return frac;
}

function interpRange(frac, n, f) {
  for (let i = 0; i < n; i++) {
    if (f <= frac[i + 1]) {
      const rest = f - frac[i];
      let r = rest === 0 ? 0 : rest / (frac[i + 1] - frac[i]);
      if (i === n - 1 && r === 1) return { i: n, rest: 0 };
      return { i, rest: r };
    }
  }
  return { i: n, rest: 0 };
}

function interpVMesh(bp, vin, nseg) {
  const n = vin.count, nsIn = vin.seg, nseg2 = nseg >> 1, odd = nseg % 2;
  const vout = newVMesh(n, nseg, vin.boundstart);
  let prevFrac = vmeshFracs(vin, n - 1);
  let bnd = vin.boundstart;
  let prevNewFrac = profileFracs(bp, bnd.prev, nseg);
  for (let i = 0; i < n; i++) {
    const frac = vmeshFracs(vin, i);
    const newFrac = profileFracs(bp, bnd, nseg);
    for (let j = 0; j <= nseg2 - 1 + odd; j++) {
      for (let k = 0; k <= nseg2; k++) {
        const rk = interpRange(frac, nsIn, newFrac[k]);
        const kIn = rk.i, restk = rk.rest;
        const rp = interpRange(prevFrac, nsIn, prevNewFrac[nseg - j]);
        let jIn = nsIn - rp.i;
        let restj = -rp.rest;
        if (restj > -EPS) restj = 0; else { jIn -= 1; restj = 1 + restj; }
        let co;
        if (restj < EPS && restk < EPS) co = copy(mvCanon(vin, i, jIn, kIn).co);
        else {
          const j0 = restj < EPS || jIn === nsIn ? 0 : 1;
          const k0 = restk < EPS || kIn === nsIn ? 0 : 1;
          const q0 = mvCanon(vin, i, jIn, kIn).co, q1 = mvCanon(vin, i, jIn, kIn + k0).co;
          const q2 = mvCanon(vin, i, jIn + j0, kIn + k0).co, q3 = mvCanon(vin, i, jIn + j0, kIn).co;
          const u = restk, w = restj;
          co = add(add(scl(q0, (1 - u) * (1 - w)), scl(q1, u * (1 - w))), add(scl(q2, u * w), scl(q3, (1 - u) * w)));
        }
        mv(vout, i, j, k).co = co;
      }
    }
    bnd = bnd.next;
    prevFrac = frac;
    prevNewFrac = newFrac;
  }
  if (!odd) mv(vout, 0, nseg2, nseg2).co = vmeshCenter(vin);
  copyEquivVerts(vout);
  return vout;
}

/** One Catmull-Clark style step on the vertex patch (Levin's combined subdivision). */
function cubicSubdiv(bp, vin) {
  const n = vin.count, nsIn = vin.seg, nsIn2 = nsIn >> 1, nsOut = 2 * nsIn;
  const vout = newVMesh(n, nsOut, vin.boundstart);
  const smooth = (co, c1, c2) => madd(co, sub(add(c1, c2), scl(co, 2)), -1 / 6);
  for (let i = 0; i < n; i++) {
    mv(vout, i, 0, 0).co = copy(mv(vin, i, 0, 0).co);
    for (let k = 1; k < nsIn; k++) {
      const co = smooth(mv(vin, i, 0, k).co, mv(vin, i, 0, k - 1).co, mv(vin, i, 0, k + 1).co);
      mvCanon(vout, i, 0, 2 * k).co = co;
    }
  }
  let bnd = vout.boundstart;
  for (let i = 0; i < n; i++) {
    for (let k = 1; k < nsOut; k += 2) {
      const co = smooth(profilePoint(bp, bnd.profile, k, nsOut), mvCanon(vout, i, 0, k - 1).co, mvCanon(vout, i, 0, k + 1).co);
      mvCanon(vout, i, 0, k).co = co;
    }
    bnd = bnd.next;
  }
  copyEquivVerts(vout);
  for (let i = 0; i < n; i++) for (let k = 0; k < nsIn; k++) mv(vin, i, 0, k).co = copy(mv(vout, i, 0, 2 * k).co);
  copyEquivVerts(vin);
  for (let i = 0; i < n; i++) {
    for (let j = 0; j < nsIn2; j++) {
      for (let k = 0; k < nsIn2; k++) {
        mv(vout, i, 2 * j + 1, 2 * k + 1).co = avg4(mv(vin, i, j, k), mv(vin, i, j, k + 1), mv(vin, i, j + 1, k), mv(vin, i, j + 1, k + 1));
      }
    }
  }
  for (let i = 0; i < n; i++) {
    for (let j = 0; j < nsIn2; j++) {
      for (let k = 1; k <= nsIn2; k++) {
        mv(vout, i, 2 * j + 1, 2 * k).co = avg4(mv(vin, i, j, k), mv(vin, i, j + 1, k), mvCanon(vout, i, 2 * j + 1, 2 * k - 1), mvCanon(vout, i, 2 * j + 1, 2 * k + 1));
      }
    }
  }
  for (let i = 0; i < n; i++) {
    for (let j = 1; j < nsIn2; j++) {
      for (let k = 0; k < nsIn2; k++) {
        mv(vout, i, 2 * j, 2 * k + 1).co = avg4(mv(vin, i, j, k), mv(vin, i, j, k + 1), mvCanon(vout, i, 2 * j - 1, 2 * k + 1), mvCanon(vout, i, 2 * j + 1, 2 * k + 1));
      }
    }
  }
  let gamma = 0.25, beta = -gamma;
  for (let i = 0; i < n; i++) {
    for (let j = 1; j < nsIn2; j++) {
      for (let k = 1; k <= nsIn2; k++) {
        const c1 = avg4(mvCanon(vout, i, 2 * j, 2 * k - 1), mvCanon(vout, i, 2 * j, 2 * k + 1), mvCanon(vout, i, 2 * j - 1, 2 * k), mvCanon(vout, i, 2 * j + 1, 2 * k));
        const c2 = avg4(mvCanon(vout, i, 2 * j - 1, 2 * k - 1), mvCanon(vout, i, 2 * j + 1, 2 * k - 1), mvCanon(vout, i, 2 * j - 1, 2 * k + 1), mvCanon(vout, i, 2 * j + 1, 2 * k + 1));
        mv(vout, i, 2 * j, 2 * k).co = madd(madd(c1, c2, beta), mv(vin, i, j, k).co, gamma);
      }
    }
  }
  copyEquivVerts(vout);
  gamma = sabinGamma(n);
  beta = -gamma;
  let c1 = [0, 0, 0], c2 = [0, 0, 0];
  for (let i = 0; i < n; i++) {
    c1 = add(c1, mv(vout, i, nsIn, nsIn - 1).co);
    c2 = add(c2, add(mv(vout, i, nsIn - 1, nsIn - 1).co, mv(vout, i, nsIn - 1, nsIn + 1).co));
  }
  const center = madd(madd(scl(c1, 1 / n), c2, beta / (2 * n)), mv(vin, 0, nsIn2, nsIn2).co, gamma);
  for (let i = 0; i < n; i++) mv(vout, i, nsIn, nsIn).co = copy(center);
  bnd = vout.boundstart;
  for (let i = 0; i < n; i++) {
    const inext = (i + 1) % n;
    for (let k = 0; k <= nsOut; k++) {
      const co = profilePoint(bp, bnd.profile, k, nsOut);
      mv(vout, i, 0, k).co = co;
      if (k >= nsIn && k < nsOut) mv(vout, inext, nsOut - k, 0).co = copy(co);
    }
    bnd = bnd.next;
  }
  return vout;
}

function unitBoundVerts(vm) {
  vm.count = 0;
  vm.boundstart = null;
  for (let i = 0; i < 3; i++) { const co = [0, 0, 0]; co[i] = 1; addBoundVert(vm, co); }
}

function cubeCornerSquare(nseg) {
  const ns2 = nseg >> 1;
  const vm = newVMesh(3, nseg, null);
  unitBoundVerts(vm);
  for (let i = 0; i < 3; i++) {
    for (let j = 0; j <= ns2; j++) {
      for (let k = 0; k <= ns2; k++) {
        if (!isCanon(vm, i, j, k)) continue;
        const co = [0, 0, 0];
        co[i] = 1; co[(i + 1) % 3] = (k * 2) / nseg; co[(i + 2) % 3] = (j * 2) / nseg;
        mv(vm, i, j, k).co = co;
      }
    }
  }
  copyEquivVerts(vm);
  return vm;
}

function cubeCornerSquareIn(nseg) {
  const ns2 = nseg >> 1, odd = nseg % 2;
  const vm = newVMesh(3, nseg, null);
  unitBoundVerts(vm);
  const b = odd ? 2 / (2 * ns2 + Math.SQRT2) : 2 / nseg;
  for (let i = 0; i < 3; i++) {
    for (let k = 0; k <= ns2; k++) {
      let co = [0, 0, 0];
      co[i] = 1 - k * b;
      mv(vm, i, 0, k).co = co;
      co = [0, 0, 0];
      co[(i + 1) % 3] = 1 - k * b;
      mv(vm, i, 0, nseg - k).co = co;
    }
  }
  return vm;
}

/** Vertex patch covering the unit sphere octant (the cube corner pattern). */
function cubeCornerAdjVMesh(bp) {
  const nseg = bp.seg, r = bp.superR;
  if (r === PRO_SQUARE_R) return cubeCornerSquare(nseg);
  if (r === PRO_SQUARE_IN_R) return cubeCornerSquareIn(nseg);
  const vm0 = newVMesh(3, 2, null);
  unitBoundVerts(vm0);
  let bnd = vm0.boundstart;
  for (let i = 0; i < 3; i++) {
    const coc = [0, 0, 0];
    coc[i] = 1; coc[(i + 1) % 3] = 1;
    const pro = bnd.profile;
    pro.superR = r;
    pro.start = copy(bnd.co);
    pro.end = copy(bnd.next.co);
    pro.middle = coc;
    mv(vm0, i, 0, 0).co = copy(pro.start);
    pro.planeCo = copy(pro.start);
    pro.planeNo = cross(pro.start, pro.end);
    pro.projDir = copy(pro.planeNo);
    calculateProfile(bp, bnd);
    mv(vm0, i, 0, 1).co = profilePoint(bp, pro, 1, 2);
    bnd = bnd.next;
  }
  const s3 = 1 / Math.sqrt(3);
  let co = [s3, s3, s3];
  if (nseg > 2) {
    if (r > 1.5) co = scl(co, 1.4);
    else if (r < 0.75) co = scl(co, 0.6);
  }
  mv(vm0, 0, 1, 1).co = co;
  copyEquivVerts(vm0);
  let vm1 = vm0;
  while (vm1.seg < nseg) vm1 = cubicSubdiv(bp, vm1);
  if (vm1.seg !== nseg) vm1 = interpVMesh(bp, vm1, nseg);
  const ns2 = nseg >> 1;
  for (let i = 0; i < 3; i++) {
    for (let j = 0; j <= ns2; j++) {
      for (let k = 0; k <= nseg; k++) mv(vm1, i, j, k).co = snapToSuperellipsoid(mv(vm1, i, j, k).co, r, false);
    }
  }
  return vm1;
}

function triCornerTest(bp, bv) {
  const T = bp.T;
  if (bp.vertexOnly) return -1;
  if (bv.vmesh.count !== 3) return 0;
  const offset = bv.edges[0].offL;
  let inPlane = 0, total = 0;
  for (const e of bv.edges) {
    const ang = signedFaceAngle(T, e.e);
    const abs = Math.abs(ang);
    if (abs <= Math.PI / 4) inPlane++;
    else if (abs >= (3 * Math.PI) / 4) return -1;
    if (e.isBev && Math.abs(e.offL - offset) > EPS) return -1;
    total += ang;
  }
  if (inPlane !== bv.edgecount - 3) return -1;
  const diff = Math.abs(Math.abs(total) - (3 * Math.PI) / 2);
  if ((bp.superR === PRO_SQUARE_R && diff > Math.PI / 16) || diff > Math.PI / 4) return -1;
  if (bv.edgecount !== 3 || bv.selcount !== 3) return 0;
  return 1;
}

/** Angle between the face normals of a manifold edge, negative when the edge is concave. */
function signedFaceAngle(T, e) {
  if (e.faces.length !== 2) return 0;
  const { f: f1, i: i1 } = e.faces[0];
  const f2 = e.faces[1].f;
  const n1 = T.fno.get(f1), n2 = T.fno.get(f2);
  const ang = angleN(n1, n2);
  let convex = true;
  if (!(n1[0] === n2[0] && n1[1] === n2[1] && n1[2] === n2[2])) {
    const dir = sub(T.co(f1.v[(i1 + 1) % f1.v.length]), T.co(f1.v[i1]));
    convex = dot(dir, cross(n1, n2)) > 0;
  }
  return convex ? ang : -ang;
}

function triCornerAdjVMesh(bp, bv) {
  const b = bv.vmesh.boundstart;
  const m = unitCubeMap(b.co, b.next.co, b.next.next.co, bv.co);
  const ns = bp.seg, ns2 = ns >> 1;
  const vm = cubeCornerAdjVMesh(bp);
  for (let i = 0; i < 3; i++) for (let j = 0; j <= ns2; j++) for (let k = 0; k <= ns; k++) mv(vm, i, j, k).co = mapPoint(m, mv(vm, i, j, k).co);
  return vm;
}

function adjVMesh(bp, bv) {
  const n = bv.vmesh.count;
  if (n === 3 && triCornerTest(bp, bv) !== -1 && bp.superR !== PRO_SQUARE_IN_R) return triCornerAdjVMesh(bp, bv);
  const nseg = bv.vmesh.seg;
  const vm0 = newVMesh(n, 2, bv.vmesh.boundstart);
  let bnd = vm0.boundstart;
  let center = [0, 0, 0];
  for (let i = 0; i < n; i++) {
    mv(vm0, i, 0, 0).co = copy(bnd.co);
    mv(vm0, i, 0, 1).co = profilePoint(bp, bnd.profile, 1, 2);
    center = add(center, bnd.co);
    bnd = bnd.next;
  }
  center = scl(center, 1 / n);
  const dir = sub(bv.co, center);
  mv(vm0, 0, 1, 1).co = dot(dir, dir) > EPS_SQ ? madd(center, dir, bp.spacing.fullness) : center;
  copyEquivVerts(vm0);
  let vm1 = vm0;
  do vm1 = cubicSubdiv(bp, vm1); while (vm1.seg < nseg);
  if (vm1.seg !== nseg) vm1 = interpVMesh(bp, vm1, nseg);
  return vm1;
}

function pipeTest(bp, bv) {
  const T = bp.T;
  const vm = bv.vmesh;
  if (vm.count < 3 || vm.count > 4 || bv.selcount < 3 || bv.selcount > 4) return null;
  let v1 = vm.boundstart, epipe = null, dir1;
  do {
    const v2 = v1.next, v3 = v2.next;
    if (v1.ebev && v2.ebev && v3.ebev) {
      dir1 = norm(sub(bv.co, T.co(T.other(v1.ebev.e, bv.v))));
      const dir3 = norm(sub(T.co(T.other(v3.ebev.e, bv.v)), bv.co));
      if (angleN(dir1, dir3) < EPS_ANG) { epipe = v1.ebev; break; }
    }
  } while ((v1 = v1.next) !== vm.boundstart);
  if (!epipe) return null;
  for (const e of bv.edges) if (e.fnext && Math.abs(dot(dir1, T.fno.get(e.fnext))) > EPS_BIG) return null;
  return v1;
}

function snapToPipeProfile(bp, vpipe, midline, co) {
  const T = bp.T;
  const pro = vpipe.profile;
  const e = vpipe.ebev;
  if (Math.abs(pro.start[0] - pro.end[0]) <= 1e-6 && Math.abs(pro.start[1] - pro.end[1]) <= 1e-6 && Math.abs(pro.start[2] - pro.end[2]) <= 1e-6) return copy(pro.start);
  const edir = sub(T.co(e.e.a), T.co(e.e.b));
  const s = closestToPlane(pro.start, co, edir), en = closestToPlane(pro.end, co, edir), m = closestToPlane(pro.middle, co, edir);
  const map = unitSquareMap(s, m, en);
  const inv = map && invertMap(map);
  if (inv) return mapPoint(map, snapToSuperellipsoid(mapPoint(inv, co), pro.superR, midline));
  return closestToSegment(co, s, en);
}

function pipeAdjVMesh(bp, bv, vpipe) {
  const vm = adjVMesh(bp, bv);
  const n = bv.vmesh.count, ns = bv.vmesh.seg, half = ns >> 1;
  const ip1 = vpipe.index, ip2 = vpipe.next.next.index;
  for (let i = 0; i < n; i++) {
    for (let j = 1; j <= half; j++) {
      for (let k = 0; k <= half; k++) {
        if (!isCanon(vm, i, j, k)) continue;
        const even = ns % 2 === 0;
        const midline = even && k === half && ((i === 0 && j === half) || i === ip1 || i === ip2);
        mv(vm, i, j, k).co = snapToPipeProfile(bp, vpipe, midline, mv(vm, i, j, k).co);
      }
    }
  }
  return vm;
}

/** Profile 1 (square) with 3+ bevelled edges: parallel offset lines meeting in the corner. */
function squareOutAdjVMesh(bp, bv) {
  const T = bp.T;
  const n = bv.vmesh.count, ns = bv.vmesh.seg, ns2 = ns >> 1, odd = ns % 2;
  let ns2inv = 1 / ns2;
  const vm = newVMesh(n, ns, bv.vmesh.boundstart);
  const cl = Array.from({ length: n }, () => Array.from({ length: ns2 + 1 }, () => [0, 0, 0]));
  const cset = new Array(n).fill(false);
  let bnd = vm.boundstart;
  for (let i = 0; i < n; i++) {
    const bco = copy(bnd.co);
    let e1 = bnd.efirst, e2 = bnd.elast;
    let kind = ANGLE_STRAIGHT;
    if (e1 && e2) kind = edgesAngleKind(T, e1, e2, bv.v);
    if (bnd.arcStart) {
      cl[i][0] = copy(bnd.profile.middle);
      bnd = bnd.next;
      cset[i] = true;
      i++;
    } else if (kind === ANGLE_SMALLER) {
      const dir1 = sub(T.co(e1.e.a), T.co(e1.e.b)), dir2 = sub(T.co(e2.e.a), T.co(e2.e.b));
      const co1 = add(bco, dir1), co2 = add(bco, dir2);
      let r = isectLineLine(T.co(e1.e.a), T.co(e1.e.b), bco, co2);
      const v1co = r.kind === 0 ? null : r.i1;
      r = isectLineLine(T.co(e2.e.a), T.co(e2.e.b), bco, co1);
      const v2co = r.kind === 0 ? null : r.i1;
      const iprev = i === 0 ? n - 1 : i - 1;
      const closer = (a, b) => (distSq(a, bv.co) <= distSq(b, bv.co) ? a : b);
      if (v2co) { cl[i][0] = cset[i] ? closer(cl[i][0], v2co) : v2co; cset[i] = true; }
      if (v1co) { cl[iprev][0] = cset[iprev] ? closer(cl[iprev][0], v1co) : v1co; cset[iprev] = true; }
    }
    bnd = bnd.next;
  }
  bnd = vm.boundstart;
  for (let i = 0; i < n; i++) {
    if (!cset[i]) {
      const e1 = bnd.next.efirst;
      const co1 = copy(bnd.co), co2 = copy(bnd.next.co);
      if (e1) {
        if (bnd.prev.arcStart && bnd.next.arcStart) {
          const r = isectLineLine(T.co(e1.e.a), T.co(e1.e.b), co1, co2);
          if (r.kind !== 0) { cl[i][0] = r.i1; cset[i] = true; }
        } else {
          cl[i][0] = closestToSegment(bnd.prev.arcStart ? co1 : co2, T.co(e1.e.a), T.co(e1.e.b));
          cset[i] = true;
        }
      }
      if (!cset[i]) { cl[i][0] = mid(co1, co2); cset[i] = true; }
    }
    bnd = bnd.next;
  }
  let co1 = [0, 0, 0];
  const co2v = copy(bv.co);
  bnd = vm.boundstart;
  for (let i = 0; i < n; i++) {
    if (odd) {
      const ang = 0.5 * angle3(bnd.co, co1, bnd.next.co);
      let ff = 0.8;
      if (ang > SMALL_ANG) ff = Math.min(0.5 / Math.sin(ang), 0.8);
      ns2inv = 1 / (ns2 + ff);
    }
    co1 = copy(cl[i][0]);
    for (let j = 1; j <= ns2; j++) cl[i][j] = lerp(co1, co2v, j * ns2inv);
    bnd = bnd.next;
  }
  bnd = vm.boundstart;
  for (let i = 0; i < n; i++) {
    const c1 = copy(bnd.co);
    let c2 = cl[i === 0 ? n - 1 : i - 1][0];
    for (let j = 0; j < ns2 + odd; j++) mv(vm, i, j, 0).co = lerp(c1, c2, j * ns2inv);
    c2 = cl[i][0];
    for (let k = 1; k <= ns2; k++) mv(vm, i, 0, k).co = lerp(c1, c2, k * ns2inv);
    bnd = bnd.next;
  }
  if (!odd) mv(vm, 0, ns2, ns2).co = copy(bv.co);
  copyEquivVerts(vm);
  for (let i = 0; i < n; i++) {
    const im1 = i === 0 ? n - 1 : i - 1;
    for (let j = 1; j < ns2 + odd; j++) {
      for (let k = 1; k <= ns2; k++) {
        const r = isectLineLine(mv(vm, i, 0, k).co, cl[im1][k], mv(vm, i, j, 0).co, cl[i][j]);
        if (r.kind === 0) mv(vm, i, j, k).co = lerp(mv(vm, i, 0, k).co, cl[im1][k], j * ns2inv);
        else if (r.kind === 1) mv(vm, i, j, k).co = r.i1;
        else mv(vm, i, j, k).co = mid(r.i1, r.i2);
      }
    }
  }
  copyEquivVerts(vm);
  return vm;
}

// ------------------------------------------------------------------------- building geometry

/** New vertex at co, carrying the attributes of the bevelled vertex it replaces. */
function makeVert(bp, co, src) {
  const v = mixVerts([src]);
  v.p.set(co[0], co[1], co[2]);
  bp.out.newVerts.add(v);
  return v;
}

function createMV(bp, vm, i, j, k, src) {
  const nv = mv(vm, i, j, k);
  nv.v = makeVert(bp, nv.co, src);
}

/** Representative original face of a boundary vert (for material, shading and UVs). */
function boundRepFace(b) {
  if (b.ebev) return b.ebev.fprev;
  if (b.efirst) return b.efirst.fprev || b.efirst.fnext || b.elast.fprev;
  if (b.prev.elast) return b.prev.elast.fnext || (b.next.efirst ? b.next.efirst.fprev : null);
  return null;
}

/** Mean-value weights of point p with respect to the polygon of face f (projected to its plane). */
function faceWeights(T, f, p) {
  const n = f.v.length;
  const no = T.fno.get(f);
  const u = norm(Math.abs(no[0]) < 0.9 ? cross(no, [1, 0, 0]) : cross(no, [0, 1, 0]));
  const w = cross(no, u);
  const pts = f.v.map((v) => { const d = sub(T.co(v), p); return [dot(d, u), dot(d, w)]; });
  const r = pts.map((q) => Math.hypot(q[0], q[1]));
  for (let i = 0; i < n; i++) if (r[i] < 1e-9) { const out = new Array(n).fill(0); out[i] = 1; return out; }
  const tanHalf = [];
  for (let i = 0; i < n; i++) {
    const a = pts[i], b = pts[(i + 1) % n];
    const crs = a[0] * b[1] - a[1] * b[0], dt = a[0] * b[0] + a[1] * b[1];
    const ang = Math.atan2(crs, dt);
    if (Math.abs(Math.abs(ang) - Math.PI) < 1e-9) {
      // p lies on the edge i -> i+1: linear interpolation.
      const out = new Array(n).fill(0);
      const t = r[i] / (r[i] + r[(i + 1) % n]);
      out[i] = 1 - t; out[(i + 1) % n] = t;
      return out;
    }
    tanHalf.push(Math.tan(ang / 2));
  }
  const out = [];
  let sum = 0;
  for (let i = 0; i < n; i++) { const x = (tanHalf[(i + n - 1) % n] + tanHalf[i]) / r[i]; out.push(x); sum += x; }
  if (!(Math.abs(sum) > 1e-12)) return f.v.map(() => 1 / n);
  return out.map((x) => x / sum);
}

function interpUV(T, f, p) {
  if (!f || !f.uv) return [0, 0];
  const w = faceWeights(T, f, p);
  let u = 0, v = 0;
  for (let i = 0; i < w.length; i++) { u += w[i] * f.uv[i][0]; v += w[i] * f.uv[i][1]; }
  return [u, v];
}

/**
 * Create a face from new verts (Blender's bev_create_ngon). rep is the face whose
 * material / shading / tags the new face inherits; corner faces (optional) are the faces UVs
 * are interpolated from, per corner.
 */
function createFace(bp, verts, rep, cornerFaces, kind) {
  const vs = [], cf = [];
  for (let i = 0; i < verts.length; i++) {
    const v = verts[i];
    if (!v || vs[vs.length - 1] === v) continue;
    vs.push(v);
    cf.push(cornerFaces ? cornerFaces[i] : rep);
  }
  while (vs.length > 1 && vs[0] === vs[vs.length - 1]) { vs.pop(); cf.pop(); }
  if (vs.length < 3 || new Set(vs).size < 3) return null;
  const base = rep || cf.find((x) => x) || null;
  const hasUV = cf.some((x) => x && x.uv);
  const uv = hasUV ? vs.map((v, i) => interpUV(bp.T, cf[i] || base, [v.p.x, v.p.y, v.p.z])) : null;
  const f = base ? base.like(vs, uv) : null;
  if (!f) return null;
  if (bp.matNr >= 0) f.mat = bp.matNr;
  f.tags = f.tags ? (f.tags.includes('bevel') ? [...f.tags] : [...f.tags, 'bevel']) : ['bevel'];
  bp.out.faces.push(f);
  bp.out.kinds.set(f, kind);
  return f;
}

function buildPoly(bp, bv) {
  const vm = bv.vmesh;
  const verts = [], fr = [];
  let b = vm.boundstart;
  do {
    verts.push(b.v);
    fr.push(boundRepFace(b));
    if (b.ebev && b.ebev.seg > 1) {
      for (let k = 1; k < b.ebev.seg; k++) { verts.push(mv(vm, b.index, 0, k).v); fr.push(boundRepFace(b)); }
    }
  } while ((b = b.next) !== vm.boundstart);
  if (verts.length <= 2) return null;
  return { verts, fr };
}

function buildTriFan(bp, bv) {
  const poly = buildPoly(bp, bv);
  if (!poly) return;
  const { verts, fr } = poly;
  const n = verts.length;
  const apex = n - 1;
  for (let k = 0; k + 1 < apex; k++) {
    createFace(bp, [verts[apex], verts[k], verts[k + 1]], fr[0], [fr[apex], fr[k], fr[k + 1]], F_VERT);
  }
}

function buildSquareInVMesh(bp, bv, vm1) {
  const vm = bv.vmesh;
  const n = vm.count, ns = vm.seg, ns2 = ns >> 1, odd = ns % 2;
  for (let i = 0; i < n; i++) {
    for (let k = 1; k < ns; k++) {
      mv(vm, i, 0, k).co = copy(mv(vm1, i, 0, k).co);
      if (i > 0 && k <= ns2) mv(vm, i, 0, k).v = mv(vm, i - 1, 0, ns - k).v;
      else if (i === n - 1 && k > ns2) mv(vm, i, 0, k).v = mv(vm, 0, 0, ns - k).v;
      else createMV(bp, vm, i, 0, k, bv.v);
    }
  }
  if (odd) {
    const verts = [], fr = [];
    let b = vm.boundstart;
    do { verts.push(mv(vm, b.index, 0, ns2).v); fr.push(boundRepFace(b)); } while ((b = b.next) !== vm.boundstart);
    createFace(bp, verts, fr[0], fr, F_VERT);
  }
}

function buildRings(bp, bv, vpipe) {
  const n = bv.vmesh.count, ns = bv.vmesh.seg, ns2 = ns >> 1, odd = ns % 2;
  let vm1;
  if (bp.superR === PRO_SQUARE_R && bv.selcount >= 3 && !odd) vm1 = squareOutAdjVMesh(bp, bv);
  else if (vpipe) vm1 = pipeAdjVMesh(bp, bv, vpipe);
  else if (triCornerTest(bp, bv) === 1) {
    vm1 = triCornerAdjVMesh(bp, bv);
    if (bp.superR === PRO_SQUARE_IN_R) { buildSquareInVMesh(bp, bv, vm1); return; }
  } else vm1 = adjVMesh(bp, bv);

  const vm = bv.vmesh;
  for (let i = 0; i < n; i++) {
    for (let j = 0; j <= ns2; j++) {
      for (let k = 0; k <= ns; k++) {
        if (j === 0 && (k === 0 || k === ns)) continue;
        if (!isCanon(vm, i, j, k)) continue;
        mv(vm, i, j, k).co = copy(mv(vm1, i, j, k).co);
        createMV(bp, vm, i, j, k, bv.v);
      }
    }
  }
  copyEquivVerts(vm);
  const rep = new Array(n);
  let b = vm.boundstart;
  do rep[b.index] = boundRepFace(b); while ((b = b.next) !== vm.boundstart);
  const centerVerts = new Array(n), centerFaces = new Array(n);
  b = vm.boundstart;
  do {
    const i = b.index;
    const f = rep[i], f2 = rep[b.next.index];
    for (let j = 0; j < ns2; j++) {
      for (let k = 0; k < ns2 + odd; k++) {
        const q = [mv(vm, i, j, k).v, mv(vm, i, j, k + 1).v, mv(vm, i, j + 1, k + 1).v, mv(vm, i, j + 1, k).v];
        let fr = [f, f, f, f];
        if (bp.vertexOnly) fr = [f2, f2, f2, f2];
        else if (odd && k === ns2) fr = [f, f2 || f, f2 || f, f];
        createFace(bp, q, bp.vertexOnly ? f2 || f : f || f2, fr, F_VERT);
        if (odd && k === ns2 && j === ns2 - 1) { centerVerts[i] = q[3]; centerFaces[i] = f || f2; }
      }
    }
  } while ((b = b.next) !== vm.boundstart);
  if (odd) {
    if (!bp.vertexOnly) createFace(bp, centerVerts, centerFaces[0], centerFaces, F_VERT);
    else {
      const verts = [], fr = [];
      b = vm.boundstart;
      do { verts.push(mv(vm, b.index, ns2, ns2).v); fr.push(boundRepFace(b)); } while ((b = b.next) !== vm.boundstart);
      createFace(bp, verts, fr[0], fr, F_VERT);
    }
  }
}

function vertTwoEdges(bp, bv) {
  const vm = bv.vmesh;
  const ns = vm.seg;
  if (ns <= 1) return;
  const v1 = mv(vm, 0, 0, 0), v2 = mv(vm, 1, 0, 0);
  const pro = vm.boundstart.profile;
  pro.superR = bp.superR;
  pro.start = copy(v1.co); pro.end = copy(v2.co); pro.middle = copy(bv.co);
  pro.planeCo = [0, 0, 0]; pro.planeNo = [0, 0, 0]; pro.projDir = [0, 0, 0];
  calculateProfile(bp, vm.boundstart);
  for (let k = 1; k < ns; k++) {
    mv(vm, 0, 0, k).co = profilePoint(bp, pro, k, ns);
    createMV(bp, vm, 0, 0, k, bv.v);
  }
  mv(vm, 0, 0, ns).co = copy(v2.co);
  mv(vm, 0, 0, ns).v = v2.v;
  for (let k = 1; k < ns; k++) copyMV(vm, 1, 0, ns - k, 0, 0, k);
}

function buildVMesh(bp, bv) {
  const vm = bv.vmesh;
  const n = vm.count, ns = vm.seg;
  if (n === 0) return;
  const fresh = newVMesh(n, ns, vm.boundstart);
  vm.mesh = fresh.mesh;
  const weld = bv.selcount === 2 && n === 2;
  let weld1 = null, weld2 = null;
  let b = vm.boundstart;
  do {
    const i = b.index;
    mv(vm, i, 0, 0).co = copy(b.co);
    createMV(bp, vm, i, 0, 0, bv.v);
    b.v = mv(vm, i, 0, 0).v;
    if (weld && b.ebev) {
      if (!weld1) weld1 = b;
      else {
        weld2 = b;
        setProfileParams(bp, bp.T, bv, weld1);
        setProfileParams(bp, bp.T, bv, weld2);
        moveWeldProfilePlanes(bv, weld1, weld2);
      }
    }
  } while ((b = b.next) !== vm.boundstart);
  calculateVmProfiles(bp, bv, vm);
  b = vm.boundstart;
  do {
    const i = b.index;
    copyMV(vm, i, 0, ns, b.next.index, 0, 0);
    if (vm.kind !== M_ADJ) {
      for (let k = 1; k < ns; k++) {
        if (b.ebev) {
          mv(vm, i, 0, k).co = profilePoint(bp, b.profile, k, ns);
          if (!weld) createMV(bp, vm, i, 0, k, bv.v);
        } else if (n === 2 && !b.ebev) copyMV(vm, i, 0, k, 1 - i, 0, ns - k);
      }
    }
  } while ((b = b.next) !== vm.boundstart);
  if (weld && weld1 && weld2) {
    vm.kind = M_NONE;
    for (let k = 1; k < ns; k++) {
      const a = mv(vm, weld1.index, 0, k).co, c = mv(vm, weld2.index, 0, ns - k).co;
      let co;
      if (weld1.profile.superR === PRO_LINE_R && weld2.profile.superR !== PRO_LINE_R) co = copy(c);
      else if (weld2.profile.superR === PRO_LINE_R && weld1.profile.superR !== PRO_LINE_R) co = copy(a);
      else co = mid(a, c);
      mv(vm, weld1.index, 0, k).co = co;
      createMV(bp, vm, weld1.index, 0, k, bv.v);
    }
    for (let k = 1; k < ns; k++) copyMV(vm, weld2.index, 0, ns - k, weld1.index, 0, k);
  }
  let vpipe = null;
  if ((n === 3 || n === 4) && bp.seg > 1) {
    vpipe = pipeTest(bp, bv);
    if (vpipe) vm.kind = M_ADJ;
  }
  switch (vm.kind) {
    case M_NONE:
      if (n === 2 && bp.vertexOnly) vertTwoEdges(bp, bv);
      break;
    case M_POLY: {
      const poly = buildPoly(bp, bv);
      if (poly) createFace(bp, poly.verts, poly.fr[0], poly.fr, F_VERT);
      break;
    }
    case M_ADJ:
      buildRings(bp, bv, vpipe);
      break;
    case M_TRI_FAN:
      buildTriFan(bp, bv);
      break;
    default:
  }
}

function buildEdgePolygons(bp, e) {
  const bv1 = bp.vertHash.get(e.a), bv2 = bp.vertHash.get(e.b);
  const e1 = bv1.edges.find((x) => x.e === e), e2 = bv2.edges.find((x) => x.e === e);
  if (!e1 || !e2 || !e1.leftv || !e2.leftv) return;
  const nseg = e1.seg;
  const bmv1 = e1.leftv.v, bmv4 = e1.rightv.v, bmv2 = e2.rightv.v, bmv3 = e2.leftv.v;
  const f1 = e1.fprev, f2 = e1.fnext;
  const i1 = e1.leftv.index, i2 = e2.leftv.index;
  const vm1 = bv1.vmesh, vm2 = bv2.vmesh;
  const mid_ = nseg >> 1, odd = nseg % 2;
  let v0 = bmv1, v1 = bmv2;
  for (let k = 1; k <= nseg; k++) {
    const v3 = mv(vm1, i1, 0, k).v, v2 = mv(vm2, i2, 0, nseg - k).v;
    let rep, cf;
    if (odd && k === mid_ + 1) { rep = f1; cf = [f1, f1, f2, f2]; } else { rep = k <= mid_ ? f1 : f2; cf = null; }
    createFace(bp, [v0, v1, v2, v3], rep, cf, F_EDGE);
    v0 = v3; v1 = v2;
  }
  // The two outer edges of the strip keep the bevelled edge's marks.
  const d = e.data;
  if (d) bp.out.edgeMarks.push([bmv1, bmv2, { ...d, outer: true }], [bmv3, bmv4, { ...d, outer: true }]);
}

/** Rebuild an original face through the new boundary / profile verts of its bevelled corners. */
function rebuildPolygon(bp, f) {
  const T = bp.T;
  const n = f.v.length;
  const vv = [], ee = [], src = [];
  for (let li = 0; li < n; li++) {
    const v = f.v[li];
    const bv = bp.vertHash.get(v);
    const eOut = T.edgeOf(v, f.v[(li + 1) % n]);
    if (!bv) { vv.push(v); ee.push(eOut); src.push(li); continue; }
    const vm = bv.vmesh;
    const eIn = T.edgeOf(f.v[(li + n - 1) % n], v);
    const e = bv.edges.find((x) => x.e === eOut), eprev = bv.edges.find((x) => x.e === eIn);
    if (!e || !eprev || !eprev.rightv || !e.leftv) { vv.push(v); ee.push(eOut); src.push(li); continue; }
    let ccw;
    if (e.prev === eprev) ccw = eprev.prev === e ? e.fnext !== f : true;
    else if (eprev.prev === e) ccw = false;
    else {
      const between = (a, b) => { let c = 0; for (let x = a; x !== b && c <= bv.edgecount; x = x.next) c++; return c; };
      ccw = between(eprev, e) < between(e, eprev);
    }
    let onStart = false, vstart, vend;
    if (ccw) {
      vstart = eprev.rightv; vend = e.leftv;
      if (e.profileIndex > 0) { vstart = vstart.prev; onStart = true; }
    } else {
      vstart = eprev.leftv; vend = e.rightv;
      if (eprev.profileIndex > 0) { vstart = vstart.next; onStart = true; }
    }
    let b = vstart;
    if (!onStart) { vv.push(b.v); ee.push(eOut); src.push(li); }
    let guard = 0;
    while (b !== vend && guard++ < 1000) {
      if (ccw) {
        const i = b.index;
        let ks = 1;
        if (onStart) { ks = e.profileIndex; onStart = false; }
        const ke = eprev.rightv === b && eprev.profileIndex > 0 ? eprev.profileIndex : vm.seg;
        for (let k = ks; k <= ke; k++) { const x = mv(vm, i, 0, k).v; if (x) { vv.push(x); ee.push(eOut); src.push(li); } }
        b = b.next;
      } else {
        const i = b.prev.index;
        let ks = vm.seg - 1;
        if (onStart) { ks = eprev.profileIndex; onStart = false; }
        const ke = e.rightv === b.prev && e.profileIndex > 0 ? e.profileIndex : 0;
        for (let k = ks; k >= ke; k--) { const x = mv(vm, i, 0, k).v; if (x) { vv.push(x); ee.push(eOut); src.push(li); } }
        b = b.prev;
      }
    }
  }
  // Remove repeats (zero-length edges) while keeping the corner bookkeeping aligned.
  const verts = [], edges = [], corner = [];
  for (let i = 0; i < vv.length; i++) {
    if (verts[verts.length - 1] === vv[i]) { edges[edges.length - 1] = ee[i]; continue; }
    verts.push(vv[i]); edges.push(ee[i]); corner.push(src[i]);
  }
  while (verts.length > 1 && verts[0] === verts[verts.length - 1]) { verts.pop(); edges.pop(); corner.pop(); }
  if (verts.length < 3) return null;
  const uv = f.uv ? verts.map((v) => interpUV(T, f, [v.p.x, v.p.y, v.p.z])) : null;
  const nf = f.like(verts, uv);
  nf.tags = f.tags ? [...f.tags] : null;
  bp.out.kinds.set(nf, F_RECON);
  // The edge that leaves the last vert of a corner runs along the original edge: it keeps the
  // original edge's marks. The short edges around a bevelled corner get none.
  const m = verts.length;
  for (let k = 0; k < m; k++) {
    const d = edges[k] && edges[k].data;
    if (d && corner[k] !== corner[(k + 1) % m]) bp.out.edgeMarks.push([verts[k], verts[(k + 1) % m], d]);
  }
  return nf;
}

// ------------------------------------------------------------------------------------ harden

/**
 * Harden normals: verts on the rim of the bevel take the normal of the original face they
 * border; verts inside the bevel get the smooth average of the bevel faces around them.
 */
function hardenNormals(mesh, out) {
  const _n = new Vector3();
  const flat = new Map();
  const smooth = new Map();
  for (const f of mesh.faces) {
    const kind = out.kinds.get(f);
    f.areaNormal(_n);
    const an = [_n.x, _n.y, _n.z];
    for (const v of f.v) {
      if (!out.newVerts.has(v)) continue;
      if (kind === F_RECON || kind === F_ORIG) {
        const list = flat.get(v) || [];
        list.push(norm(an));
        flat.set(v, list);
      } else {
        const s = smooth.get(v) || [0, 0, 0];
        smooth.set(v, add(s, an));
      }
    }
  }
  for (const v of out.newVerts) {
    let n = null;
    const fl = flat.get(v);
    if (fl) {
      // Average the distinct planes the vert borders.
      const uniq = [];
      for (const x of fl) if (!uniq.some((u) => dot(u, x) > 0.9999)) uniq.push(x);
      n = norm(uniq.reduce(add, [0, 0, 0]));
    } else if (smooth.has(v)) n = norm(smooth.get(v));
    if (n && !isZero(n)) v.n = new Vector3(n[0], n[1], n[2]);
  }
}

