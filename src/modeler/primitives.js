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
 * fill: 'ngon' (single n-gon) | 'fan' (triangle fan) | 'none' is not a mesh, so unsupported.
 */
export function circle({ radius = 1, segments = 16, fill = 'ngon' } = {}) {
  const m = new PolyMesh();
  const ring = [];
  // Counter-clockwise seen from +Y means going from +x towards -z.
  for (let i = 0; i < segments; i++) {
    const a = (i / segments) * TAU;
    ring.push(V(Math.cos(a) * radius, 0, -Math.sin(a) * radius));
  }
  if (fill === 'fan') {
    const c = V(0, 0, 0);
    for (let i = 0; i < segments; i++) m.addFace([c, ring[i], ring[(i + 1) % segments]]);
  } else {
    m.addFace(ring);
  }
  return m;
}

/**
 * Cylinder / cone / frustum along Y.
 * { radius, radiusTop = radius, height, segments, rings = 1, caps: 'ngon'|'fan'|'none', origin: 'center'|'base' }
 * A zero radius at either end collapses to an apex (cone).
 */
export function cylinder({
  radius = 1, radiusTop = radius, height = 2, segments = 16, rings = 1,
  caps = 'ngon', origin = 'center', smooth = true,
} = {}) {
  const m = new PolyMesh();
  const y0 = origin === 'base' ? 0 : -height / 2;
  const loops = [];
  for (let j = 0; j <= rings; j++) {
    const t = j / rings;
    const r = radius + (radiusTop - radius) * t;
    const y = y0 + height * t;
    if (r < 1e-9) { loops.push([V(0, y, 0)]); continue; }
    const loop = [];
    for (let i = 0; i < segments; i++) {
      const a = (i / segments) * TAU;
      loop.push(V(Math.cos(a) * r, y, -Math.sin(a) * r));
    }
    loops.push(loop);
  }
  for (let j = 0; j < rings; j++) {
    const lo = loops[j], hi = loops[j + 1];
    for (let i = 0; i < segments; i++) {
      const i1 = (i + 1) % segments;
      const u0 = i / segments, u1 = (i + 1) / segments, v0 = j / rings, v1 = (j + 1) / rings;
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
      if (caps === 'fan') {
        const c = V(0, loop[0].p.y, 0);
        for (let i = 0; i < segments; i++) m.addFace([c, ordered[i], ordered[(i + 1) % segments]]);
      } else {
        m.addFace(ordered);
      }
    };
    cap(loops[0], false);
    cap(loops[rings], true);
  }
  return m;
}

export function cone({ radius = 1, height = 2, segments = 16, rings = 1, caps = 'ngon', origin = 'center', smooth = true } = {}) {
  return cylinder({ radius, radiusTop: 0, height, segments, rings, caps, origin, smooth });
}

/** UV sphere. { radius, segments (around), rings (pole to pole) } */
export function uvSphere({ radius = 1, segments = 16, rings = 8, smooth = true } = {}) {
  const m = new PolyMesh();
  const loops = [];
  for (let j = 0; j <= rings; j++) {
    const phi = (j / rings) * Math.PI; // 0 = south pole
    const y = -Math.cos(phi) * radius;
    const r = Math.sin(phi) * radius;
    if (j === 0 || j === rings) { loops.push([V(0, y, 0)]); continue; }
    const loop = [];
    for (let i = 0; i < segments; i++) {
      const a = (i / segments) * TAU;
      loop.push(V(Math.cos(a) * r, y, -Math.sin(a) * r));
    }
    loops.push(loop);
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

/** Icosphere. subdivisions: 0 = icosahedron (20 tris), each level x4. */
export function icoSphere({ radius = 1, subdivisions = 1, smooth = true } = {}) {
  const t = (1 + Math.sqrt(5)) / 2;
  let pts = [
    [-1, t, 0], [1, t, 0], [-1, -t, 0], [1, -t, 0], [0, -1, t], [0, 1, t],
    [0, -1, -t], [0, 1, -t], [t, 0, -1], [t, 0, 1], [-t, 0, -1], [-t, 0, 1],
  ].map((p) => new Vector3(...p).normalize());
  let tris = [
    [0, 11, 5], [0, 5, 1], [0, 1, 7], [0, 7, 10], [0, 10, 11], [1, 5, 9], [5, 11, 4], [11, 10, 2], [10, 7, 6], [7, 1, 8],
    [3, 9, 4], [3, 4, 2], [3, 2, 6], [3, 6, 8], [3, 8, 9], [4, 9, 5], [2, 4, 11], [6, 2, 10], [8, 6, 7], [9, 8, 1],
  ];
  for (let s = 0; s < subdivisions; s++) {
    const cache = new Map();
    const mid = (a, b) => {
      const key = a < b ? `${a}_${b}` : `${b}_${a}`;
      let i = cache.get(key);
      if (i === undefined) {
        i = pts.length;
        pts.push(pts[a].clone().add(pts[b]).normalize());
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
  const verts = pts.map((p) => new Vert(p.multiplyScalar(radius)));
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

/** Torus around the Y axis. { radius (major), tube (minor), segments, tubeSegments } */
export function torus({ radius = 1, tube = 0.25, segments = 24, tubeSegments = 12, smooth = true } = {}) {
  const m = new PolyMesh();
  const loops = [];
  for (let i = 0; i < segments; i++) {
    const a = (i / segments) * TAU;
    const loop = [];
    for (let j = 0; j < tubeSegments; j++) {
      const b = (j / tubeSegments) * TAU;
      const r = radius + Math.cos(b) * tube;
      loop.push(V(Math.cos(a) * r, Math.sin(b) * tube, -Math.sin(a) * r));
    }
    loops.push(loop);
  }
  for (let i = 0; i < segments; i++) {
    const A = loops[i], B = loops[(i + 1) % segments];
    for (let j = 0; j < tubeSegments; j++) {
      const j1 = (j + 1) % tubeSegments;
      m.addFace([A[j], B[j], B[j1], A[j1]], { smooth });
    }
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
