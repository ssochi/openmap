// Mesh primitives (Blender: Add > Mesh). Everything is Y-up.
import { Vector3 } from 'three';
import { ConvexHull } from 'three/addons/math/ConvexHull.js';
import { PolyMesh, Vert } from './PolyMesh.js';
import { TAU, vec3 } from './math.js';

const V = (x, y, z) => new Vert(new Vector3(x, y, z));

/** A single n-gon from points [[x,y,z]...] (counter-clockwise seen from its front). */
export function ngon(points, opts = {}) {
  const m = new PolyMesh();
  m.addFace(points.map((p) => new Vert(vec3(p).clone())), opts);
  return m;
}

/**
 * Grid on the XZ plane facing +Y, centred at the origin.
 * { size: 1 | [w, d], segments: 1 | [sx, sz] }
 */
export function plane({ size = 1, segments = 1 } = {}) {
  const [w, d] = Array.isArray(size) ? size : [size, size];
  const [sx, sz] = Array.isArray(segments) ? segments : [segments, segments];
  const m = new PolyMesh();
  const grid = [];
  for (let j = 0; j <= sz; j++) {
    for (let i = 0; i <= sx; i++) grid.push(V((i / sx - 0.5) * w, 0, (j / sz - 0.5) * d));
  }
  const at = (i, j) => grid[j * (sx + 1) + i];
  for (let j = 0; j < sz; j++) {
    for (let i = 0; i < sx; i++) {
      m.addFace([at(i, j), at(i, j + 1), at(i + 1, j + 1), at(i + 1, j)], {
        uv: [[i / sx, 1 - j / sz], [i / sx, 1 - (j + 1) / sz], [(i + 1) / sx, 1 - (j + 1) / sz], [(i + 1) / sx, 1 - j / sz]],
      });
    }
  }
  return m;
}

export const grid = plane;

/**
 * Box centred at the origin (Blender: Cube).
 * { size: 1 | [x,y,z], segments: 1 | [sx,sy,sz] }
 */
export function box({ size = 1, segments = 1 } = {}) {
  const s = vec3(size);
  const seg = Array.isArray(segments) ? segments : [segments, segments, segments];
  const m = new PolyMesh();
  const cache = new Map();
  // Verts are shared through their integer lattice coordinates.
  const at = (i, j, k) => {
    const key = `${i},${j},${k}`;
    let v = cache.get(key);
    if (!v) {
      v = V((i / seg[0] - 0.5) * s.x, (j / seg[1] - 0.5) * s.y, (k / seg[2] - 0.5) * s.z);
      cache.set(key, v);
    }
    return v;
  };
  // Each side: fixed axis, the two in-plane axes (u, v) chosen so u x v points outward.
  const sides = [
    [0, 1, 2, 1], [0, 2, 1, 0], // +x, -x
    [1, 2, 0, 1], [1, 0, 2, 0], // +y, -y
    [2, 0, 1, 1], [2, 1, 0, 0], // +z, -z
  ];
  for (const [ax, u, v, hi] of sides) {
    for (let a = 0; a < seg[u]; a++) {
      for (let b = 0; b < seg[v]; b++) {
        const quad = [[a, b], [a + 1, b], [a + 1, b + 1], [a, b + 1]].map(([p, q]) => {
          const c = [0, 0, 0];
          c[ax] = hi ? seg[ax] : 0;
          c[u] = p;
          c[v] = q;
          return at(c[0], c[1], c[2]);
        });
        m.addFace(quad, {
          uv: [[a / seg[u], b / seg[v]], [(a + 1) / seg[u], b / seg[v]], [(a + 1) / seg[u], (b + 1) / seg[v]], [a / seg[u], (b + 1) / seg[v]]],
        });
      }
    }
  }
  return m;
}

/**
 * Circle on the XZ plane facing +Y.
 * fill: 'ngon' (single n-gon) | 'fan' (triangle fan around a centre vertex, Blender: Triangle Fan).
 * phase: angle of the first vertex in radians, measured from +X towards -Z (0 by default;
 *        `blender: true` uses TAU / 4, i.e. the first vertex points north like Blender's circle).
 * vertices: alias of segments (Blender's name).
 */
export function circle({ radius = 1, segments = 16, vertices = segments, fill = 'ngon', phase = null, blender = false } = {}) {
  const m = new PolyMesh();
  const ring = ringVerts(vertices, radius, 0, phaseOf(phase, blender));
  if (fill === 'fan') {
    const c = V(0, 0, 0);
    for (let i = 0; i < vertices; i++) m.addFace([c, ring[i], ring[(i + 1) % vertices]]);
  } else {
    m.addFace(ring);
  }
  return m;
}

const phaseOf = (phase, blender) => phase ?? (blender ? TAU / 4 : 0);

/** `segments` verts on a circle of radius r at height y, counter-clockwise seen from +Y. */
function ringVerts(segments, r, y, phase = 0) {
  const ring = [];
  // Counter-clockwise seen from +Y means going from +x towards -z.
  for (let i = 0; i < segments; i++) {
    const a = phase + (i / segments) * TAU;
    ring.push(V(Math.cos(a) * r, y, -Math.sin(a) * r));
  }
  return ring;
}

/**
 * Cylinder / cone / frustum along Y (Blender: Cylinder / Cone).
 * { radius, radiusTop = radius, height, segments, rings = 1, caps: 'ngon'|'fan'|'none',
 *   origin: 'center'|'base', smooth, phase, blender }
 * A zero radius at either end collapses to an apex (cone). Blender names are accepted too:
 * vertices (= segments), depth (= height), radius1 / radius2 (= radius / radiusTop),
 * endFill: 'NGON' | 'TRIFAN' | 'NOTHING'.
 */
export function cylinder({
  radius = 1, radius1 = radius, radiusTop = radius1, radius2 = radiusTop, height = 2, depth = height,
  segments = 16, vertices = segments, rings = 1, caps = 'ngon', endFill = null, origin = 'center', smooth = true,
  phase = null, blender = false,
} = {}) {
  const m = new PolyMesh();
  const bottomR = radius1, topR = radius2, h = depth, seg = vertices;
  if (endFill) caps = { NGON: 'ngon', TRIFAN: 'fan', NOTHING: 'none' }[endFill] ?? caps;
  const ph = phaseOf(phase, blender);
  const y0 = origin === 'base' ? 0 : -h / 2;
  const loops = [];
  for (let j = 0; j <= rings; j++) {
    const t = j / rings;
    const r = bottomR + (topR - bottomR) * t;
    const y = y0 + h * t;
    loops.push(r < 1e-9 ? [V(0, y, 0)] : ringVerts(seg, r, y, ph));
  }
  for (let j = 0; j < rings; j++) {
    const lo = loops[j], hi = loops[j + 1];
    for (let i = 0; i < seg; i++) {
      const i1 = (i + 1) % seg;
      const u0 = i / seg, u1 = (i + 1) / seg, v0 = j / rings, v1 = (j + 1) / rings;
      if (lo.length === 1 && hi.length === 1) continue;
      if (lo.length === 1) m.addFace([lo[0], hi[i1], hi[i]], { smooth, uv: [[(u0 + u1) / 2, v0], [u1, v1], [u0, v1]] });
      else if (hi.length === 1) m.addFace([lo[i], lo[i1], hi[0]], { smooth, uv: [[u0, v0], [u1, v0], [(u0 + u1) / 2, v1]] });
      else m.addFace([lo[i], lo[i1], hi[i1], hi[i]], { smooth, uv: [[u0, v0], [u1, v0], [u1, v1], [u0, v1]] });
    }
  }
  if (caps !== 'none') {
    const cap = (loop, top) => {
      if (loop.length === 1) return;
      const ordered = top ? loop : [...loop].reverse();
      // Planar cap UVs: the unit disc mapped to [0,1]^2 (seen from outside).
      const rr = 2 * (Math.max(bottomR, topR) || 1);
      const uvOf = (v) => [0.5 + v.p.x / rr, 0.5 + (top ? -1 : 1) * v.p.z / rr];
      if (caps === 'fan') {
        const c = V(0, loop[0].p.y, 0);
        for (let i = 0; i < seg; i++) m.addFace([c, ordered[i], ordered[(i + 1) % seg]], { uv: [[0.5, 0.5], uvOf(ordered[i]), uvOf(ordered[(i + 1) % seg])] });
      } else {
        m.addFace(ordered, { uv: ordered.map(uvOf) });
      }
    };
    cap(loops[0], false);
    cap(loops[rings], true);
  }
  return m;
}

/**
 * Cone along Y (Blender: Cone). radiusTop > 0 makes a frustum (Blender's radius2).
 * Same options as cylinder().
 */
export function cone({ radius = 1, radius1 = radius, radiusTop = 0, radius2 = radiusTop, ...rest } = {}) {
  return cylinder({ ...rest, radius1, radius2 });
}

/**
 * UV sphere (Blender: UV Sphere). { radius, segments (around), rings (pole to pole), phase, blender }
 * Blender names: ringCount (= rings). `rings` counts the bands between the poles, so there are
 * rings - 1 loops of `segments` verts plus two pole verts (same as Blender's ring_count).
 */
export function uvSphere({ radius = 1, segments = 16, rings = 8, ringCount = rings, smooth = true, phase = null, blender = false } = {}) {
  const m = new PolyMesh();
  const ph = phaseOf(phase, blender);
  rings = ringCount;
  const loops = [];
  for (let j = 0; j <= rings; j++) {
    const phi = (j / rings) * Math.PI; // 0 = south pole
    const y = -Math.cos(phi) * radius;
    const r = Math.sin(phi) * radius;
    if (j === 0 || j === rings) { loops.push([V(0, y, 0)]); continue; }
    loops.push(ringVerts(segments, r, y, ph));
  }
  for (let j = 0; j < rings; j++) {
    const lo = loops[j], hi = loops[j + 1];
    for (let i = 0; i < segments; i++) {
      const i1 = (i + 1) % segments;
      const u0 = i / segments, u1 = (i + 1) / segments, v0 = j / rings, v1 = (j + 1) / rings;
      if (lo.length === 1) m.addFace([lo[0], hi[i1], hi[i]], { smooth, uv: [[(u0 + u1) / 2, v0], [u1, v1], [u0, v1]] });
      else if (hi.length === 1) m.addFace([lo[i], lo[i1], hi[0]], { smooth, uv: [[u0, v0], [u1, v0], [(u0 + u1) / 2, v1]] });
      else m.addFace([lo[i], lo[i1], hi[i1], hi[i]], { smooth, uv: [[u0, v0], [u1, v0], [u1, v1], [u0, v1]] });
    }
  }
  return m;
}

/**
 * Icosphere. subdivisions: 0 = icosahedron (20 tris), each level x4.
 * Blender's subdivisions count is one higher (Blender 1 = icosahedron = ours 0).
 * blender: true reproduces Blender's vertex layout: a vertex at each pole (on the Y axis) and a
 * geodesic grid (the flat icosahedron is subdivided and projected once, instead of re-projecting
 * the midpoints after every level). The default keeps the classic golden-rectangle orientation.
 */
export function icoSphere({ radius = 1, subdivisions = 1, smooth = true, blender = false } = {}) {
  const t = (1 + Math.sqrt(5)) / 2;
  let pts, tris;
  if (blender) {
    // Poles on Y; the lower ring is turned by half a step against the upper one.
    const yr = 1 / Math.sqrt(5), rr = 2 / Math.sqrt(5);
    pts = [new Vector3(0, -1, 0)];
    for (let k = 0; k < 5; k++) { const a = ((-36 + 72 * k) * Math.PI) / 180; pts.push(new Vector3(rr * Math.cos(a), -yr, -rr * Math.sin(a))); }
    for (let k = 0; k < 5; k++) { const a = ((72 * k) * Math.PI) / 180; pts.push(new Vector3(rr * Math.cos(a), yr, -rr * Math.sin(a))); }
    pts.push(new Vector3(0, 1, 0));
    tris = [];
    for (let k = 0; k < 5; k++) {
      const l0 = 1 + k, l1 = 1 + ((k + 1) % 5), u0 = 6 + k, u1 = 6 + ((k + 1) % 5);
      tris.push([0, l1, l0], [l0, l1, u0], [l1, u1, u0], [u0, u1, 11]);
    }
  } else {
    pts = [
      [-1, t, 0], [1, t, 0], [-1, -t, 0], [1, -t, 0], [0, -1, t], [0, 1, t],
      [0, -1, -t], [0, 1, -t], [t, 0, -1], [t, 0, 1], [-t, 0, -1], [-t, 0, 1],
    ].map((p) => new Vector3(...p).normalize());
    tris = [
      [0, 11, 5], [0, 5, 1], [0, 1, 7], [0, 7, 10], [0, 10, 11], [1, 5, 9], [5, 11, 4], [11, 10, 2], [10, 7, 6], [7, 1, 8],
      [3, 9, 4], [3, 4, 2], [3, 2, 6], [3, 6, 8], [3, 8, 9], [4, 9, 5], [2, 4, 11], [6, 2, 10], [8, 6, 7], [9, 8, 1],
    ];
  }
  for (let s = 0; s < subdivisions; s++) {
    const cache = new Map();
    const mid = (a, b) => {
      const key = a < b ? `${a}_${b}` : `${b}_${a}`;
      let i = cache.get(key);
      if (i === undefined) {
        i = pts.length;
        // Blender subdivides the flat icosahedron and projects once at the end (geodesic grid).
        const c = pts[a].clone().add(pts[b]);
        pts.push(blender ? c.multiplyScalar(0.5) : c.normalize());
        cache.set(key, i);
      }
      return i;
    };
    const next = [];
    for (const [a, b, c] of tris) {
      const ab = mid(a, b), bc = mid(b, c), ca = mid(c, a);
      next.push([a, ab, ca], [b, bc, ab], [c, ca, bc], [ab, bc, ca]);
    }
    tris = next;
  }
  const verts = pts.map((p) => new Vert(p.normalize().multiplyScalar(radius)));
  const m = new PolyMesh();
  for (const [a, b, c] of tris) m.addFace([verts[a], verts[b], verts[c]], { smooth });
  return m;
}

/** Quad sphere (subdivided cube projected to a sphere) - all quads, ideal before subsurf. */
export function quadSphere({ radius = 1, segments = 4, smooth = true } = {}) {
  const m = box({ size: 2, segments });
  for (const v of m.verts()) v.p.normalize().multiplyScalar(radius);
  for (const f of m.faces) f.smooth = smooth;
  return m;
}

/**
 * Torus around the Y axis (Blender: Torus).
 * { radius (major), tube (minor), segments (around the axis), tubeSegments (around the tube) }
 * Blender names: majorRadius, minorRadius, majorSegments, minorSegments; and
 * { mode: 'exterior', exteriorRadius, interiorRadius } like Blender's Exterior/Interior dimensions.
 * The vertex layout equals Blender's (first ring at +X, first tube vertex on the outside).
 */
export function torus({
  radius = 1, majorRadius = radius, tube = 0.25, minorRadius = tube, segments = 24, majorSegments = segments,
  tubeSegments = 12, minorSegments = tubeSegments, exteriorRadius = null, interiorRadius = null, smooth = true,
} = {}) {
  let R = majorRadius, r = minorRadius;
  if (exteriorRadius !== null && interiorRadius !== null) { R = (exteriorRadius + interiorRadius) / 2; r = (exteriorRadius - interiorRadius) / 2; }
  const m = new PolyMesh();
  const loops = [];
  for (let i = 0; i < majorSegments; i++) {
    const a = (i / majorSegments) * TAU;
    const loop = [];
    for (let j = 0; j < minorSegments; j++) {
      const b = (j / minorSegments) * TAU;
      const rr = R + Math.cos(b) * r;
      loop.push(V(Math.cos(a) * rr, Math.sin(b) * r, -Math.sin(a) * rr));
    }
    loops.push(loop);
  }
  for (let i = 0; i < majorSegments; i++) {
    const A = loops[i], B = loops[(i + 1) % majorSegments];
    const u0 = i / majorSegments, u1 = (i + 1) / majorSegments;
    for (let j = 0; j < minorSegments; j++) {
      const j1 = (j + 1) % minorSegments;
      const v0 = j / minorSegments, v1 = (j + 1) / minorSegments;
      m.addFace([A[j], B[j], B[j1], A[j1]], { smooth, uv: [[u0, v0], [u1, v0], [u1, v1], [u0, v1]] });
    }
  }
  return m;
}

/**
 * Tube / pipe: a cylinder with a hole (Blender: Cylinder + Solidify, or a Screw of a rectangle).
 * { outerRadius = 1, innerRadius = 0.5, height = 2, segments = 16, origin, smooth, phase, blender }
 * The wall faces are smooth, the two annular rims flat. Closed and manifold.
 */
export function tube({
  outerRadius = 1, innerRadius = 0.5, height = 2, segments = 16, origin = 'center', smooth = true, phase = null, blender = false,
} = {}) {
  const m = new PolyMesh();
  const ph = phaseOf(phase, blender);
  const y0 = origin === 'base' ? 0 : -height / 2, y1 = y0 + height;
  const ob = ringVerts(segments, outerRadius, y0, ph), ot = ringVerts(segments, outerRadius, y1, ph);
  const ib = ringVerts(segments, innerRadius, y0, ph), it = ringVerts(segments, innerRadius, y1, ph);
  for (let i = 0; i < segments; i++) {
    const j = (i + 1) % segments;
    const u0 = i / segments, u1 = (i + 1) / segments;
    m.addFace([ob[i], ob[j], ot[j], ot[i]], { smooth, uv: [[u0, 0], [u1, 0], [u1, 1], [u0, 1]] });
    m.addFace([ib[j], ib[i], it[i], it[j]], { smooth, uv: [[u1, 0], [u0, 0], [u0, 1], [u1, 1]] });
    m.addFace([ot[i], ot[j], it[j], it[i]]);
    m.addFace([ob[j], ob[i], ib[i], ib[j]]);
  }
  return m;
}

/**
 * Convex hull of a point cloud (Blender: Convex Hull). Classic base for rocks:
 *   convexHull(Array.from({ length: 14 }, () => [r.range(-1, 1), r.range(-0.6, 0.6), r.range(-1, 1)]))
 */
export function convexHull(points, { smooth = false } = {}) {
  const hull = new ConvexHull().setFromPoints(points.map((p) => vec3(p).clone()));
  const verts = new Map();
  const m = new PolyMesh();
  for (const face of hull.faces) {
    const loop = [];
    let edge = face.edge;
    do {
      const p = edge.head().point;
      let v = verts.get(p);
      if (!v) verts.set(p, (v = new Vert(p.clone())));
      loop.push(v);
      edge = edge.next;
    } while (edge !== face.edge);
    m.addFace(loop, { smooth });
  }
  return m;
}
