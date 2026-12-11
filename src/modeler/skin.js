// Skin modifier and generative modifiers (Blender: Skin, Wireframe, Array + Curve, Screw).
//
//   const s = skeleton();
//   const base = s.node([0, 0, 0], 0.3), top = s.node([0, 2, 0], 0.15);
//   s.link(base, top);
//   s.branch(top, [[0.6, 2.6, 0], [1.1, 3.0, 0.2]], [0.1, 0.07, 0.03]);
//   const trunk = skin(s, { subsurf: 2 });
//
// skin() turns a vertex/edge skeleton into a closed, manifold, (mostly) all-quad base mesh:
// square (or n-sided) frames sweep along every chain of edges, nodes with 3+ edges (and sharp
// bends) become branch joints built from the convex hull of the adjacent frames (as Blender
// does), leaf ends are capped. subsurf turns the cage into a smooth organic surface.
import { Quaternion, Vector3 } from 'three';
import { ConvexHull } from 'three/addons/math/ConvexHull.js';
import { PolyMesh, Vert, edgeKey } from './PolyMesh.js';
import { TAU, vec3 } from './math.js';
import { curveLength, sampleCurve } from './bezier.js';
import './ops/modifiers.js';
import './ops/shading.js';
import './ops/edit.js';

const _q = new Quaternion();
const _t = new Vector3();
const _u = new Vector3();

// ------------------------------------------------------------------ skeleton

/** Radius as [rx, ry]. */
const rad2 = (r) => (Array.isArray(r) ? [r[0], r[1] ?? r[0]] : [r ?? 0.1, r ?? 0.1]);

/**
 * Skeleton builder for skin():
 *   const s = skeleton();
 *   const a = s.node([0, 0, 0], 0.3);          -> node index
 *   const b = s.node([0, 1, 0], [0.2, 0.15]);   elliptical radius [rx, ry]
 *   s.link(a, b);                               edge (optional per-end radii: link(a, b, ra, rb))
 *   const tips = s.branch(b, [[.5, 1.5, 0], [.8, 2, 0]], [0.08, 0.06, 0.02]);
 *        radii: number | fn(t) | array (points.length entries, or one more: the first is the
 *        radius of the new branch where it leaves `from`). Returns the new node indices.
 *   s.chain(points, radii) -> indices of a new connected path
 */
export class Skeleton {
  constructor() {
    this.nodes = [];
    this.edges = [];
  }

  node(p, r = 0.1, extra = null) {
    this.nodes.push({ p: vec3(p).toArray ? vec3(p).toArray() : p, r, ...(extra || {}) });
    return this.nodes.length - 1;
  }

  link(i, j, ra = undefined, rb = undefined) {
    this.edges.push(ra === undefined && rb === undefined ? [i, j] : [i, j, ra ?? null, rb ?? null]);
    return this;
  }

  /** Grow a path of new nodes from an existing node. */
  branch(from, points, radii = 0.1) {
    const n = points.length;
    const at = (k) => {
      if (typeof radii === 'function') return radii(n ? (k + 1) / n : 1, k);
      if (Array.isArray(radii)) return radii[radii.length > n ? k + 1 : k] ?? radii[radii.length - 1];
      return radii;
    };
    const out = [];
    let prev = from;
    points.forEach((p, k) => {
      const i = this.node(p, at(k));
      if (k === 0 && Array.isArray(radii) && radii.length > n) this.link(prev, i, radii[0]);
      else this.link(prev, i);
      out.push(i);
      prev = i;
    });
    return out;
  }

  /** A new connected path; radii: number | fn(t) | array. Returns the node indices. */
  chain(points, radii = 0.1) {
    const n = points.length;
    const at = (k) => (typeof radii === 'function' ? radii(n > 1 ? k / (n - 1) : 0, k) : Array.isArray(radii) ? radii[k] ?? radii[radii.length - 1] : radii);
    const out = points.map((p, k) => this.node(p, at(k)));
    for (let k = 1; k < n; k++) this.link(out[k - 1], out[k]);
    return out;
  }

  skin(opts) { return skin(this, opts); }
}

export const skeleton = () => new Skeleton();

// ------------------------------------------------------------------ helpers

/** Signed angle about axis n from a to b (a, b perpendicular to n). */
function signedAngle(a, b, n) {
  return Math.atan2(_t.crossVectors(a, b).dot(n), a.dot(b));
}

/** Unit vector perpendicular to t, as close as possible to `pref`. */
function perpendicular(t, pref) {
  const x = pref.clone().addScaledVector(t, -pref.dot(t));
  if (x.lengthSq() > 1e-8) return x.normalize();
  const ref = Math.abs(t.y) < 0.9 ? new Vector3(0, 1, 0) : new Vector3(1, 0, 0);
  return ref.addScaledVector(t, -ref.dot(t)).normalize();
}

/** Rotate unit-ish frame axis x from tangent a to tangent b (parallel transport). */
function transport(x, a, b) {
  _q.setFromUnitVectors(a, b);
  const y = x.clone().applyQuaternion(_q);
  return y.addScaledVector(b, -y.dot(b)).normalize();
}

/**
 * Ring of `n` corner positions around `c` in the plane normal to t; corner k sits at angle
 * (k + .5) * TAU / n measured from x towards y = t x x (counter-clockwise seen from +t).
 * bend / stretch widen the ring along an in-plane direction (bisector frames at bends).
 */
function ringPoints(c, t, x, rx, ry, n, bend = null, stretch = 1) {
  const y = new Vector3().crossVectors(t, x);
  const out = [];
  for (let k = 0; k < n; k++) {
    const a = ((k + 0.5) * TAU) / n;
    // The polygon's sides touch the radius circle (Blender: square of half-width r).
    const sc = 1 / Math.cos(Math.PI / n);
    const o = new Vector3().addScaledVector(x, Math.cos(a) * rx * sc).addScaledVector(y, Math.sin(a) * ry * sc);
    if (bend) o.addScaledVector(bend, o.dot(bend) * (stretch - 1));
    out.push(o.add(c));
  }
  return out;
}

/** Cyclic shift s so that B[(j + s) % n] best matches A[j] (both rings CCW about the same way). */
function bestShift(A, ca, B, cb) {
  const n = A.length;
  let best = 0, bestD = Infinity;
  const da = A.map((v) => v.p.clone().sub(ca).normalize());
  const db = B.map((v) => v.p.clone().sub(cb).normalize());
  for (let s = 0; s < n; s++) {
    let d = 0;
    for (let j = 0; j < n; j++) d += da[j].distanceToSquared(db[(j + s) % n]);
    if (d < bestD - 1e-9) { bestD = d; best = s; }
  }
  return best;
}

/** Greedily join pairs of adjacent triangles into convex, nearly planar quads. */
function pairTriangles(tris) {
  const byEdge = new Map();
  tris.forEach((t, i) => {
    for (let k = 0; k < 3; k++) {
      const key = edgeKey(t[k], t[(k + 1) % 3]);
      const list = byEdge.get(key);
      if (list) list.push(i); else byEdge.set(key, [i]);
    }
  });
  const normals = tris.map((t) => new Vector3().subVectors(t[1].p, t[0].p).cross(_u.subVectors(t[2].p, t[0].p)).normalize());
  const cands = [];
  for (const list of byEdge.values()) {
    if (list.length !== 2) continue;
    const [i, j] = list;
    const quad = joinTris(tris[i], tris[j]);
    if (!quad) continue;
    const planar = normals[i].dot(normals[j]);
    if (planar < 0.3 || !convexQuad(quad, normals[i].clone().add(normals[j]))) continue;
    // Prefer planar quads with square-ish corners.
    let shape = 0;
    for (let k = 0; k < 4; k++) {
      const a = _t.subVectors(quad[(k + 1) % 4].p, quad[k].p).normalize();
      const b = _u.subVectors(quad[(k + 3) % 4].p, quad[k].p).normalize();
      shape += Math.abs(a.dot(b));
    }
    cands.push({ i, j, quad, score: planar - 0.25 * shape });
  }
  cands.sort((a, b) => b.score - a.score || a.i - b.i || a.j - b.j);
  const used = new Uint8Array(tris.length);
  const out = [];
  for (const c of cands) {
    if (used[c.i] || used[c.j]) continue;
    used[c.i] = used[c.j] = 1;
    out.push(c.quad);
  }
  tris.forEach((t, i) => { if (!used[i]) out.push(t); });
  return out;
}

/** Quad from two triangles sharing an edge (consistent winding), or null. */
function joinTris(a, b) {
  for (let k = 0; k < 3; k++) {
    const p = a[k], q = a[(k + 1) % 3];
    for (let m = 0; m < 3; m++) {
      if (b[m] === q && b[(m + 1) % 3] === p) {
        return [p, b[(m + 2) % 3], q, a[(k + 2) % 3]];
      }
    }
  }
  return null;
}

function convexQuad(q, n) {
  for (let k = 0; k < 4; k++) {
    const a = _t.subVectors(q[(k + 1) % 4].p, q[k].p);
    const b = _u.subVectors(q[(k + 2) % 4].p, q[(k + 1) % 4].p);
    if (a.cross(b).dot(n) <= 1e-12) return false;
  }
  return true;
}

/** Triangles (as point-index triples) of the convex hull of points. */
function hullTriangles(points) {
  const hull = new ConvexHull().setFromPoints(points);
  const index = new Map(points.map((p, i) => [p, i]));
  const out = [];
  for (const face of hull.faces) {
    const loop = [];
    let e = face.edge;
    do { loop.push(index.get(e.head().point)); e = e.next; } while (e !== face.edge);
    for (let k = 1; k < loop.length - 1; k++) out.push([loop[0], loop[k], loop[k + 1]]);
  }
  return out;
}

// ---------------------------------------------------------------------- skin

/**
 * Skin modifier: build a closed base mesh around a vertex/edge skeleton.
 *   skin(graph, { subsurf: 0, sides: 4, smoothShade: true, caps: true, uv: true })
 * graph: Skeleton | { nodes: [{ p: [x,y,z], r: number | [rx, ry], root? }], edges: [[i, j, ra?, rb?]] }
 *   ra / rb (optional) override the radius at each end of that edge where it meets a branch
 *   joint (thin branches leaving a thick trunk node).
 * Options:
 *   subsurf      Catmull-Clark levels applied to the cage (0..3)
 *   sides        frame corners (Blender: 4)
 *   smoothShade  smooth faces (Blender's "Smooth Shading")
 *   caps         close leaf ends (false leaves them open)
 *   uv           u around each limb (0..1), v = distance from the root in metres * uvScale
 *   bendLimit    degrees: 2-edge nodes bending more than this get a hull joint (default 75)
 *   subdivide    split long edges into several rings like Blender (default true)
 *   jointRadius  'limb' (default): a limb leaving a joint starts at <= 1.5x its next node's
 *                radius; 'node': it starts at the joint node's radius (Blender)
 *   absorbReach  joints may swallow nearby nodes within this many joint radii (default 3)
 *   uvScale      metres -> v
 *   mat          material slot index
 *   info         optional object filled with { joints, jointNodes, ends, cappedEnds, boxes, triangles }
 *                (cappedEnds: limbs that could not join their joint's hull and overlap it instead)
 */
export function skin(graph, opts = {}) {
  const {
    subsurf = 0, sides = 4, smoothShade = true, caps = true, uv = true, uvScale = 1,
    bendLimit = 75, mat = 0, subdivide = true, absorbReach = 3, jointRadius = 'limb',
  } = opts;
  const n = Math.max(3, sides | 0);
  const src = graph.nodes || [];
  const nodeCount = src.length;

  // --- nodes, contract degenerate edges -------------------------------------
  const P0 = src.map((nd) => vec3(nd.p ?? nd).clone());
  const R0 = src.map((nd) => rad2(nd.r ?? nd.radius));
  let scale = 0;
  for (const p of P0) scale = Math.max(scale, p.length());
  for (const r of R0) scale = Math.max(scale, r[0], r[1]);
  const eps = Math.max(scale, 1e-6) * 1e-6;
  const parent = P0.map((_, i) => i);
  const find = (i) => { while (parent[i] !== i) i = parent[i] = parent[parent[i]]; return i; };
  const rawEdges = (graph.edges || []).map((e) => (Array.isArray(e) ? e : [e.a, e.b, e.ra, e.rb]))
    .filter((e) => e[0] >= 0 && e[1] >= 0 && e[0] < nodeCount && e[1] < nodeCount);
  for (const [a, b] of rawEdges) {
    if (P0[a].distanceTo(P0[b]) < eps) { const ra = find(a), rb = find(b); if (ra !== rb) parent[Math.max(ra, rb)] = Math.min(ra, rb); }
  }
  const P = P0, R = R0;
  const isRoot = src.map((nd) => !!nd.root);
  const edges = [];
  const seen = new Set();
  const pushEdge = (a, b, ra, rb) => {
    const len = P[a].distanceTo(P[b]);
    edges.push({ a, b, len, d: P[b].clone().sub(P[a]).divideScalar(len), ra, rb });
  };
  for (const [a0, b0, ra0, rb0] of rawEdges) {
    const a = find(a0), b = find(b0);
    if (a === b) continue;
    const key = a < b ? `${a}_${b}` : `${b}_${a}`;
    if (seen.has(key)) continue;
    seen.add(key);
    const ra = ra0 === undefined || ra0 === null ? null : rad2(ra0);
    const rb = rb0 === undefined || rb0 === null ? null : rad2(rb0);
    pushEdge(a, b, ra, rb);
  }
  const alive = P.map((_, i) => find(i) === i);
  const adj = P.map(() => []);
  edges.forEach((e, k) => { adj[e.a].push(k); adj[e.b].push(k); });
  const deg = adj.map((l) => l.length);
  const other = (e, i) => (e.a === i ? e.b : e.a);
  const dirFrom = (e, i) => (e.a === i ? e.d : e.d.clone().negate());
  const endRadius = (e, i) => (e.a === i ? e.ra : e.rb) || R[i];

  // Turn angle at 2-edge nodes.
  const turn = P.map((_, i) => {
    if (deg[i] !== 2) return 0;
    const d1 = dirFrom(edges[adj[i][0]], i), d2 = dirFrom(edges[adj[i][1]], i);
    return Math.PI - Math.acos(Math.max(-1, Math.min(1, d1.dot(d2))));
  });

  // --- distance from the root(s) for UVs ------------------------------------
  const dist = new Float64Array(P.length).fill(Infinity);
  {
    const order = [];
    const comp = new Int32Array(P.length).fill(-1);
    for (let i = 0; i < P.length; i++) {
      if (!alive[i] || comp[i] >= 0) continue;
      const stack = [i], members = [];
      comp[i] = i;
      while (stack.length) {
        const u = stack.pop();
        members.push(u);
        for (const k of adj[u]) { const v = other(edges[k], u); if (comp[v] < 0) { comp[v] = i; stack.push(v); } }
      }
      const roots = members.filter((u) => isRoot[u]);
      for (const r of roots.length ? roots : [Math.min(...members)]) { dist[r] = 0; order.push(r); }
    }
    // Dijkstra (small graphs: simple O(n^2) selection is fine but use a sorted frontier).
    const done = new Uint8Array(P.length);
    const heap = [...order];
    while (heap.length) {
      let bi = 0;
      for (let k = 1; k < heap.length; k++) if (dist[heap[k]] < dist[heap[bi]]) bi = k;
      const u = heap[bi];
      heap[bi] = heap[heap.length - 1]; heap.pop();
      if (done[u]) continue;
      done[u] = 1;
      for (const k of adj[u]) {
        const v = other(edges[k], u);
        const nd = dist[u] + edges[k].len;
        if (nd < dist[v]) { dist[v] = nd; heap.push(v); }
      }
    }
    for (let i = 0; i < P.length; i++) if (!Number.isFinite(dist[i])) dist[i] = 0;
  }

  // --- joints (clusters of nodes sharing one convex hull) -------------------
  const hub = P.map((_, i) => alive[i] && (deg[i] === 0 || deg[i] >= 3 || (deg[i] === 2 && turn[i] > bendLimit * Math.PI / 180)));
  const cpar = P.map((_, i) => i);
  const seedOf = P.map((_, i) => i); // the original joint node a node was absorbed into
  const reach = (u, v) => P[v].distanceTo(P[seedOf[u]]) <= absorbReach * rmaxOf(R[seedOf[u]]);
  const cfind = (i) => { while (cpar[i] !== i) i = cpar[i] = cpar[cpar[i]]; return i; };
  const inCluster = (i) => hub[i];
  const sameCluster = (i, j) => hub[i] && hub[j] && cfind(i) === cfind(j);

  const rmaxOf = (r) => Math.max(r[0], r[1]);
  const reachOfMid = (i) => rmaxOf(R[i]) * Math.tan(Math.min(turn[i] / 2, Math.PI / 3));

  let clusters = [];
  const frameOf = (end) => {
    const t = Math.min(end.o / end.e.len, 1);
    const r1 = endRadius(end.e, end.v);
    let r0 = endRadius(end.e, end.u);
    // 'limb': a thin limb leaving a thick joint node starts at about its own radius instead
    // of the joint node's (Blender's 'node' behaviour makes every limb as thick as the joint).
    if (jointRadius === 'limb' && !(end.e.a === end.u ? end.e.ra : end.e.rb)) {
      r0 = [Math.min(r0[0], r1[0] * 1.5), Math.min(r0[1], r1[1] * 1.5)];
    }
    return {
      c: P[end.u].clone().addScaledVector(end.d, end.o),
      r: [r0[0] + (r1[0] - r0[0]) * t, r0[1] + (r1[1] - r0[1]) * t],
    };
  };
  const placeFrames = (cl) => {
    const centers = cl.ends.map((end) => frameOf(end));
    cl.ends.forEach((end, k) => {
      const f = centers[k];
      // Turn the frame so its flat sides face the other frames of the joint: n-fold circular
      // mean of the directions to them, projected into the frame plane.
      const base = perpendicular(end.d, Math.abs(end.d.y) < 0.9 ? new Vector3(0, 1, 0) : new Vector3(1, 0, 0));
      const side = new Vector3().crossVectors(end.d, base);
      let cs = 0, sn = 0;
      centers.forEach((g, m) => {
        if (m === k) return;
        const to = g.c.clone().sub(f.c);
        const px = to.dot(base), py = to.dot(side);
        const w = Math.hypot(px, py) * Math.max(g.r[0], g.r[1]);
        if (w < 1e-12) return;
        const th = Math.atan2(py, px) * n;
        cs += w * Math.cos(th);
        sn += w * Math.sin(th);
      });
      const phi = cs * cs + sn * sn > 1e-20 ? Math.atan2(sn, cs) / n : 0;
      const pref = base.clone().multiplyScalar(Math.cos(phi)).addScaledVector(side, Math.sin(phi));
      end.c = f.c;
      end.r = f.r;
      end.x = perpendicular(end.d, pref);
      end.pts = ringPoints(end.c, end.d, end.x, end.r[0], end.r[1], n);
    });
  };

  for (let pass = 0; pass <= P.length + 1; pass++) {
    // gather clusters and their outgoing edge ends
    const map = new Map();
    for (let i = 0; i < P.length; i++) {
      if (!hub[i]) continue;
      const r = cfind(i);
      let cl = map.get(r);
      if (!cl) map.set(r, (cl = { id: r, nodes: [], ends: [] }));
      cl.nodes.push(i);
    }
    for (const cl of map.values()) {
      for (const u of cl.nodes) {
        for (const k of adj[u]) {
          const e = edges[k], v = other(e, u);
          if (sameCluster(u, v)) continue;
          const vLeaf = !hub[v] && deg[v] === 1;
          const rm = Math.max(rmaxOf(endRadius(e, u)), rmaxOf(endRadius(e, v)));
          const avail = hub[v] ? e.len : vLeaf ? 0.85 * e.len : 0.9 * e.len - reachOfMid(v);
          cl.ends.push({ cl, e, k, u, v, d: dirFrom(e, u), o: 0.35 * rmaxOf(endRadius(e, u)), avail: Math.max(avail, 0), vLeaf, rm, fixed: false });
        }
      }
    }
    clusters = [...map.values()];
    // solve frame offsets so that every frame is a face of the joint's convex hull
    // Absorbing v would make its onward limb (nearly) parallel to another limb of the joint:
    // two parallel frames can never both be faces of one convex hull, so don't.
    const parallelAfterAbsorb = (cl, end) => {
      for (const k of adj[end.v]) {
        if (k === end.k) continue;
        const d = dirFrom(edges[k], end.v);
        for (const o of cl.ends) if (o !== end && o.d.dot(d) > Math.cos(20 * Math.PI / 180)) return true;
      }
      return false;
    };
    let absorbed = false;
    const solved = new Map(); // `${edge}:${node}` -> offset of joints solved earlier this pass
    // Edge between two joints: what the opposite joint leaves free.
    const availOf = (end) => (hub[end.v]
      ? 0.95 * end.e.len - (solved.get(`${end.k}:${end.v}`) ?? 0.35 * rmaxOf(endRadius(end.e, end.v)))
      : end.avail);
    for (const cl of clusters) {
      if (cl.ends.length < 2) { cl.ends.forEach((end) => { end.o = Math.min(end.o, end.avail); }); continue; }
      for (let it = 0; it < 300; it++) {
        placeFrames(cl);
        let moved = false;
        for (const end of cl.ends) {
          if (end.fixed) continue;
          const margin = 0.06 * rmaxOf(end.r) + 1e-9;
          let push = -Infinity;
          for (const o of cl.ends) {
            if (o === end || o.fixed) continue; // a clamped frame will most likely be capped
            for (const q of o.pts) push = Math.max(push, _t.subVectors(q, end.c).dot(end.d) + margin);
          }
          if (push > 1e-9 * scale) {
            end.o += push * 1.02;
            end.c.addScaledVector(end.d, push * 1.02);
            moved = true;
          }
          if (end.o > availOf(end)) {
            // Short edge next to the joint: pull its far node into the joint (bounded, so a
            // fat skeleton does not collapse into one big convex blob).
            if (!end.vLeaf && !hub[end.v] && reach(end.u, end.v) && !parallelAfterAbsorb(cl, end)) {
              hub[end.v] = true;
              seedOf[end.v] = seedOf[end.u];
              cpar[cfind(end.v)] = cfind(end.u);
              absorbed = true;
              break;
            }
            if (hub[end.v] && (reach(end.u, end.v) || reach(end.v, end.u))) {
              cpar[cfind(end.v)] = cfind(end.u); // two joints overlapping: merge them
              absorbed = true;
              break;
            }
            end.o = Math.max(availOf(end), 0);
            end.fixed = true;
          }
        }
        if (absorbed || !moved) break;
      }
      for (const end of cl.ends) { end.avail = Math.max(availOf(end), 0); solved.set(`${end.k}:${end.u}`, end.o); }
      if (absorbed) break;
    }
    if (!absorbed) break;
  }
  for (const cl of clusters) placeFrames(cl);

  // --- build -----------------------------------------------------------------
  const mesh = new PolyMesh();
  const faceOpts = { smooth: smoothShade, mat };
  const uvOf = new Map(); // Vert -> [u, v] for hull faces
  const tris = [];
  const capFaces = [];

  const addQuad = (verts, uvs) => mesh.addFace(verts, { ...faceOpts, uv: uv ? uvs : null });

  for (const cl of clusters) {
    for (const end of cl.ends) {
      end.verts = end.pts.map((p) => new Vert(p.clone()));
      const t = Math.min(end.o / end.e.len, 1);
      end.vcoord = (dist[end.u] + (dist[end.v] - dist[end.u]) * t) * uvScale;
      end.verts.forEach((v, k) => uvOf.set(v, [k / n, end.vcoord]));
      end.capped = false;
    }
    let valid = cl.ends.slice();
    let joint = null;
    for (let guard = 0; guard < cl.ends.length + 1 && valid.length >= 2; guard++) {
      const pts = [], owner = [];
      valid.forEach((end, ei) => end.pts.forEach((p, k) => { pts.push(p); owner.push([ei, k]); }));
      let hullTris;
      try { hullTris = hullTriangles(pts); } catch { hullTris = []; }
      const bad = new Set();
      const used = new Set();
      for (const t of hullTris) for (const i of t) used.add(i);
      const frameTri = new Array(valid.length).fill(0);
      const directed = new Set();
      const keep = [];
      for (const t of hullTris) {
        const e0 = owner[t[0]][0];
        if (owner[t[1]][0] === e0 && owner[t[2]][0] === e0) { frameTri[e0]++; continue; }
        keep.push(t);
        for (let k = 0; k < 3; k++) directed.add(`${t[k]}>${t[(k + 1) % 3]}`);
      }
      let base = 0;
      valid.forEach((end, ei) => {
        if (frameTri[ei] !== n - 2) bad.add(ei);
        for (let k = 0; k < n; k++) {
          if (!used.has(base + k)) bad.add(ei);
          if (!directed.has(`${base + ((k + 1) % n)}>${base + k}`)) bad.add(ei);
        }
        base += n;
      });
      if (hullTris.length === 0) valid.forEach((_, ei) => bad.add(ei));
      if (bad.size === 0) {
        const vertsFlat = valid.flatMap((end) => end.verts);
        joint = keep.map((t) => t.map((i) => vertsFlat[i]));
        break;
      }
      // Drop the thinnest offending frame (usually swallowed by a thicker one) and retry.
      // Clamped frames (they could not reach a valid offset) are the usual culprits even when
      // the hull flags another frame, so they go first, thinnest first.
      let worst = -1;
      const pool = valid.some((e) => e.fixed) ? valid.map((e, ei) => (e.fixed ? ei : -1)).filter((ei) => ei >= 0) : [...bad];
      for (const ei of pool) if (worst < 0 || rmaxOf(valid[ei].r) < rmaxOf(valid[worst].r)) worst = ei;
      valid = valid.filter((_, ei) => ei !== worst);
    }
    if (joint) tris.push(...joint);
    const validSet = new Set(joint ? valid : []);
    const blobPts = joint ? null : cl.ends.flatMap((end) => end.pts.map((p) => p.clone()));
    for (const end of cl.ends) {
      if (validSet.has(end)) continue;
      // Limb that does not fit the joint: start it (capped) close to the joint node so it
      // overlaps the joint instead of floating where the solver had pushed its frame.
      end.capped = true;
      end.o = Math.min(0.25 * rmaxOf(R[end.u]), end.avail);
      const f = frameOf(end);
      end.c = f.c;
      end.r = f.r;
      end.pts = ringPoints(end.c, end.d, end.x, end.r[0], end.r[1], n);
      end.verts = end.pts.map((p) => new Vert(p.clone()));
      end.verts.forEach((v, k) => uvOf.set(v, [k / n, end.vcoord]));
      capFaces.push([...end.verts].reverse());
    }
    if (!joint) {
      // No usable hull: a closed convex blob around all frames (or a box for lone nodes);
      // the limbs end in caps inside it.
      const pts = blobPts;
      if (pts.length < 8) for (const u of cl.nodes) {
        const [rx, ry] = R[u];
        const r = Math.max(rx, ry);
        for (const sx of [-1, 1]) for (const sy of [-1, 1]) for (const sz of [-1, 1]) pts.push(P[u].clone().add(new Vector3(sx * r, sy * r, sz * r)));
      }
      const verts = pts.map((p) => new Vert(p));
      verts.forEach((v) => uvOf.set(v, [0, dist[cl.nodes[0]] * uvScale]));
      try { for (const t of hullTriangles(pts)) tris.push(t.map((i) => verts[i])); } catch { /* degenerate */ }
    }
  }

  // --- chains ------------------------------------------------------------------
  const endByEdge = new Map(); // `${k}:${u}` -> cluster end
  for (const cl of clusters) for (const end of cl.ends) endByEdge.set(`${end.k}:${end.u}`, end);
  const visited = new Uint8Array(edges.length);
  edges.forEach((e, k) => { if (sameCluster(e.a, e.b)) visited[k] = 1; }); // inside a joint

  const buildChain = (nodes, eks, closedLoop) => {
    // nodes: node indices along the chain, eks: edge indices between them.
    const mn = nodes.length;
    const startEnd = closedLoop ? null : endByEdge.get(`${eks[0]}:${nodes[0]}`) || null;
    const lastEnd = closedLoop ? null : endByEdge.get(`${eks[eks.length - 1]}:${nodes[mn - 1]}`) || null;
    // tangents, centres, radii, stretch per ring
    const rings = [];
    for (let i = 0; i < mn; i++) {
      const u = nodes[i];
      const ePrev = i > 0 ? edges[eks[i - 1]] : closedLoop ? edges[eks[eks.length - 1]] : null;
      const eNext = i < mn - 1 ? edges[eks[i]] : closedLoop ? edges[eks[0]] : null;
      if (i === 0 && startEnd) { rings.push({ hubEnd: startEnd, t: startEnd.d.clone(), c: startEnd.c, v: startEnd.vcoord }); continue; }
      if (i === mn - 1 && lastEnd) { rings.push({ hubEnd: lastEnd, t: lastEnd.d.clone().negate(), c: lastEnd.c, v: lastEnd.vcoord }); continue; }
      const din = ePrev ? dirFrom(ePrev, other(ePrev, u)) : null; // into u
      const dout = eNext ? dirFrom(eNext, u) : null;
      let t, bend = null, stretch = 1;
      if (din && dout) {
        t = din.clone().add(dout);
        if (t.lengthSq() < 1e-12) t = dout.clone(); else t.normalize();
        const b = dout.clone().sub(din);
        b.addScaledVector(t, -b.dot(t));
        if (b.lengthSq() > 1e-12) {
          bend = b.normalize();
          const half = Math.acos(Math.max(-1, Math.min(1, t.dot(dout))));
          stretch = Math.min(1 / Math.max(Math.cos(half), 1e-3), 2);
        }
      } else t = (din || dout).clone();
      rings.push({ t, c: P[u].clone(), r: R[u], bend, stretch, v: dist[u] * uvScale });
    }
    // Blender-style subdivision of long segments: floor(length / (mean radius a + b)) extra
    // rings (done here, after the joints are solved, so joints see the original edges).
    if (subdivide) {
      const more = [rings[0]];
      const count = rings.length;
      for (let i = 1; i <= (closedLoop ? count : count - 1); i++) {
        const A = rings[i - 1], B = rings[i % count];
        const ra = A.hubEnd ? A.hubEnd.r : A.r, rb = B.hubEnd ? B.hubEnd.r : B.r;
        const len = A.c.distanceTo(B.c);
        const sum = (ra[0] + ra[1] + rb[0] + rb[1]) / 2;
        const cuts = sum > 0 ? Math.min(Math.floor(len / sum), 64) : 0;
        const d = B.c.clone().sub(A.c).normalize();
        for (let c = 1; c <= cuts; c++) {
          const f = c / (cuts + 1);
          more.push({ t: d.clone(), c: A.c.clone().lerp(B.c, f), r: [ra[0] + (rb[0] - ra[0]) * f, ra[1] + (rb[1] - ra[1]) * f], v: A.v + (B.v - A.v) * f });
        }
        if (i < count) more.push(B);
      }
      rings.length = 0;
      rings.push(...more);
    }
    const m = rings.length;
    // orientation: start from the joint frame (or a reference), parallel transport along
    let x;
    if (rings[0].hubEnd) x = rings[0].hubEnd.x.clone();
    else x = perpendicular(rings[0].t, new Vector3(0, 1, 0));
    const xs = [x];
    for (let i = 1; i < m; i++) xs.push((x = transport(x, rings[i - 1].t, rings[i].t)));
    // arc length for twist distribution
    const s = [0];
    for (let i = 1; i < m; i++) s.push(s[i - 1] + rings[i].c.distanceTo(rings[i - 1].c));
    let closeLen = 0;
    if (closedLoop) closeLen = rings[m - 1].c.distanceTo(rings[0].c);
    const total = s[m - 1] + closeLen || 1;
    let twist = 0;
    const step = TAU / n;
    if (lastEnd) {
      twist = signedAngle(xs[m - 1], lastEnd.x, rings[m - 1].t);
    } else if (closedLoop) {
      const back = transport(xs[m - 1], rings[m - 1].t, rings[0].t);
      twist = signedAngle(back, xs[0], rings[0].t);
    }
    twist -= step * Math.round(twist / step);
    // ring verts
    const vr = rings.map((rg, i) => {
      if (rg.hubEnd) {
        const verts = rg.hubEnd.verts;
        return i === 0 ? verts : [...verts].reverse();
      }
      let xi = xs[i];
      const a = twist * (s[i] / total);
      if (a) xi = xi.clone().applyAxisAngle(rg.t, a);
      return ringPoints(rg.c, rg.t, xi, rg.r[0], rg.r[1], n, rg.bend, rg.stretch).map((p) => new Vert(p));
    });
    vr.forEach((ring, i) => ring.forEach((v, k) => { if (!uvOf.has(v)) uvOf.set(v, [k / n, rings[i].v]); }));
    const bridge = (A, ia, B, ib) => {
      const sh = bestShift(A, rings[ia].c, B, rings[ib].c);
      const va = rings[ia].v, vb = rings[ib].v;
      for (let j = 0; j < n; j++) {
        const j1 = (j + 1) % n;
        addQuad([A[j], A[j1], B[(j1 + sh) % n], B[(j + sh) % n]],
          [[j / n, va], [(j + 1) / n, va], [(j + 1) / n, vb], [j / n, vb]]);
      }
    };
    for (let i = 0; i < m - 1; i++) bridge(vr[i], i, vr[i + 1], i + 1);
    if (closedLoop) bridge(vr[m - 1], m - 1, vr[0], 0);
    if (!closedLoop && caps) {
      if (!rings[0].hubEnd) capFaces.push([...vr[0]].reverse());
      if (!rings[m - 1].hubEnd) capFaces.push(vr[m - 1]);
    }
  };

  const walk = (start, k0) => {
    const nodes = [start], eks = [];
    let u = start, k = k0;
    for (;;) {
      visited[k] = 1;
      eks.push(k);
      const v = other(edges[k], u);
      nodes.push(v);
      if (hub[v] || deg[v] !== 2) break;
      const next = adj[v][0] === k ? adj[v][1] : adj[v][0];
      if (visited[next]) break;
      u = v; k = next;
    }
    return { nodes, eks };
  };

  for (const cl of clusters) {
    for (const end of cl.ends) {
      if (visited[end.k]) continue;
      const { nodes, eks } = walk(end.u, end.k);
      buildChain(nodes, eks, false);
    }
  }
  // chains between two leaves: start at the root side (lower distance)
  const leaves = [];
  for (let i = 0; i < P.length; i++) if (alive[i] && !hub[i] && deg[i] === 1) leaves.push(i);
  leaves.sort((a, b) => dist[a] - dist[b] || a - b);
  for (const i of leaves) {
    if (visited[adj[i][0]]) continue;
    const { nodes, eks } = walk(i, adj[i][0]);
    buildChain(nodes, eks, false);
  }
  // pure cycles (every node has two edges and none is a joint)
  for (let k = 0; k < edges.length; k++) {
    if (visited[k]) continue;
    const start = Math.min(edges[k].a, edges[k].b);
    const startEdge = adj[start].find((q) => !visited[q]);
    const { nodes, eks } = walk(start, startEdge);
    if (nodes[nodes.length - 1] === start) nodes.pop();
    if (nodes.length >= 3) buildChain(nodes, eks, true);
    else buildChain([...nodes, start], eks, false);
  }

  // --- joints and caps ------------------------------------------------------------
  for (const f of pairTriangles(tris)) {
    mesh.addFace(f, { ...faceOpts, uv: uv ? f.map((v) => { const c = uvOf.get(v) || [0, 0]; return [c[0], c[1]]; }) : null });
  }
  for (const f of capFaces) {
    const uvs = f.map((v, k) => [0.5 + 0.5 * Math.cos((k * TAU) / f.length), 0.5 + 0.5 * Math.sin((k * TAU) / f.length)]);
    mesh.addFace(f, { ...faceOpts, uv: uv ? uvs : null });
  }
  if (opts.info) {
    if (opts.info.debug) opts.info.endList = clusters.map((c) => c.ends.map((e) => ({ u: e.u, v: e.v, o: +e.o.toFixed(3), avail: +e.avail.toFixed(3), fixed: e.fixed, capped: e.capped, r: e.r.map((x) => +x.toFixed(3)) })));
    Object.assign(opts.info, {
      joints: clusters.length,
      jointNodes: clusters.reduce((a, c) => a + c.nodes.length, 0),
      ends: clusters.reduce((a, c) => a + c.ends.length, 0),
      cappedEnds: clusters.reduce((a, c) => a + c.ends.filter((e) => e.capped).length, 0),
      boxes: clusters.filter((c) => c.ends.every((e) => e.capped)).length,
      triangles: mesh.faces.filter((f) => f.v.length === 3).length,
    });
  }
  if (subsurf > 0) mesh.subsurf(subsurf);
  return mesh;
}

// ----------------------------------------------------------------- wireframe

const P = PolyMesh.prototype;

/**
 * Wireframe modifier: every edge becomes a strut with a diamond cross-section, joined at the
 * vertices; the result is closed when the input is closed (or `boundary` is on).
 *   mesh.wireframe({ thickness: 0.05 })
 * Options (Blender's names): thickness, offset (-1 inside .. 0 centred .. 1 outside),
 * evenThickness (true: constant strut width at sharp corners), boundary (true: close open
 * borders with a rim), replace (true: drop the original faces; false keeps them).
 * Struts inherit the material / colour of the face they come from.
 */
P.wireframe = function wireframe(opts = {}) {
  const o = typeof opts === 'number' ? { thickness: opts } : opts;
  const { thickness = 0.02, offset = 0, evenThickness = true, boundary = true, replace = true } = o;
  const ofsOrig = -((1 - offset) * 0.5) * thickness;
  const ofsNew = thickness + ofsOrig;
  const ofsMid = (ofsOrig + ofsNew) / 2;
  const inset = thickness / 2;
  const verts = this.verts();
  // Angle-weighted vertex normals (as Blender).
  const vn = verts.map(() => new Vector3());
  const fnorm = this.faces.map((f) => f.normal(new Vector3()));
  this.faces.forEach((f, fi) => {
    const k = f.v.length;
    for (let i = 0; i < k; i++) {
      const v = f.v[i];
      const a = _t.subVectors(f.v[(i + k - 1) % k].p, v.p).normalize();
      const b = _u.subVectors(f.v[(i + 1) % k].p, v.p).normalize();
      const ang = Math.acos(Math.max(-1, Math.min(1, a.dot(b))));
      vn[v.i].addScaledVector(fnorm[fi], ang);
    }
  });
  for (const n of vn) n.normalize();
  const shifted = (v, d) => { const w = v.clone(); w.p.addScaledVector(vn[v.i], d); return w; };
  const pos = verts.map((v) => shifted(v, ofsNew));
  const neg = verts.map((v) => shifted(v, ofsOrig));
  const edgeFaces = new Map();
  for (const e of this.edges().values()) edgeFaces.set(edgeKey(e.a, e.b), e.faces.length);
  // Boundary verts get an extra vertex pushed outward in the surface, so border struts are
  // diamonds too (Blender's Boundary option).
  const outward = new Map();
  if (boundary) {
    this.faces.forEach((f, fi) => {
      const k = f.v.length;
      for (let i = 0; i < k; i++) {
        const a = f.v[i], b = f.v[(i + 1) % k];
        if (edgeFaces.get(edgeKey(a, b)) !== 1) continue;
        const o = new Vector3().subVectors(b.p, a.p).cross(fnorm[fi]).normalize();
        for (const v of [a, b]) { const l = outward.get(v); if (l) l.push(o); else outward.set(v, [o]); }
      }
    });
  }
  const rim = new Map();
  for (const [v, list] of outward) {
    const m = list[0].clone().add(list[1] || list[0]);
    if (m.lengthSq() < 1e-12) m.copy(list[0]); else m.normalize();
    const d = evenThickness ? inset / Math.max(m.dot(list[0]), 0.05) : inset;
    const w = v.clone();
    w.p.addScaledVector(m, d).addScaledVector(vn[v.i], ofsMid);
    rim.set(v, w);
  }
  const out = [];
  this.faces.forEach((f, fi) => {
    const k = f.v.length;
    const n = fnorm[fi];
    const corners = f.v.map((v, i) => {
      const prev = f.v[(i + k - 1) % k].p, next = f.v[(i + 1) % k].p;
      const e1 = new Vector3().subVectors(prev, v.p).normalize();
      const e2 = new Vector3().subVectors(next, v.p).normalize();
      const inside = new Vector3().crossVectors(n, e2).normalize(); // left of v -> next
      let dir = e1.clone().add(e2);
      if (dir.lengthSq() < 1e-12) dir = inside.clone(); else dir.normalize();
      if (dir.dot(inside) < 0) dir.negate();
      const s = Math.abs(dir.dot(inside));
      const d = evenThickness ? inset / Math.max(s, 0.05) : inset;
      const c = v.clone();
      c.p.addScaledVector(dir, d).addScaledVector(vn[v.i], ofsMid);
      return c;
    });
    for (let i = 0; i < k; i++) {
      const j = (i + 1) % k;
      const a = f.v[i], b = f.v[j];
      out.push(f.like([pos[a.i], pos[b.i], corners[j], corners[i]]));
      out.push(f.like([neg[a.i], corners[i], corners[j], neg[b.i]]));
      if (boundary && edgeFaces.get(edgeKey(a, b)) === 1) {
        out.push(f.like([rim.get(b), rim.get(a), neg[a.i], neg[b.i]]));
        out.push(f.like([rim.get(a), rim.get(b), pos[b.i], pos[a.i]]));
      }
    }
  });
  if (!replace) out.push(...this.faces);
  for (const f of out) f.uv = null;
  this.faces = out;
  this.edgeData = new Map();
  return this;
};

// ------------------------------------------------------------- arrayOnCurve

const AXIS = { x: new Vector3(1, 0, 0), y: new Vector3(0, 1, 0), z: new Vector3(0, 0, 1) };

/**
 * Array (Fit Curve) + Curve modifier: repeat the mesh along a path and bend it to follow it.
 *   fence.arrayOnCurve(path)                                   as many copies as fit
 *   link.arrayOnCurve(path, { count: 20, deform: false, alternate: Math.PI / 2 })   chain
 *   wall.arrayOnCurve(path, { stretch: true })                 scale copies to fill exactly
 * The mesh's `axis` ('x' default) runs along the curve, world up (Y; Z when axis is 'y') stays
 * up (frame: 'up'), or follows a rotation-minimising frame (frame: 'rmf', for vines / loops).
 * Options: count (omit to fit the curve length), gap (extra spacing), relative (step in units of
 * the mesh length, 1), start (metres before the first copy), stretch, deform (false: rigid
 * copies), alternate (roll every other copy by this angle), closed (path loop), merge (weld
 * distance between copies). Subdivide the mesh along the axis first for smooth bending.
 */
P.arrayOnCurve = function arrayOnCurve(path, opts = {}) {
  const {
    axis = 'x', count = null, gap = 0, relative = 1, start = 0, stretch = false, deform = true,
    alternate = 0, closed = false, merge = 0, frame = 'up', up = null,
  } = opts;
  const pts = path.map((p) => vec3(p).clone());
  const eA = AXIS[axis] || vec3(axis).clone().normalize();
  const eU = axis === 'y' ? AXIS.z.clone() : AXIS.y.clone();
  const eS = new Vector3().crossVectors(eA, eU);
  const b = this.bounds();
  const lo = b.min.dot(eA), size = Math.max(b.max.dot(eA) - lo, 1e-9);
  const step = size * relative + gap;
  const L = curveLength(pts, closed);
  let copies = count ?? Math.max(1, Math.floor((L - start - size) / step + 1e-6) + 1);
  if (closed && count === null) copies = Math.max(1, Math.floor((L - start) / step + 1e-6));
  const k = stretch ? (L - start) / (closed ? copies * step : (copies - 1) * step + size) : 1;

  // per path point: arc length, smooth tangent, up vector
  const lengths = [0];
  for (let i = 1; i < pts.length; i++) lengths.push(lengths[i - 1] + pts[i].distanceTo(pts[i - 1]));
  if (closed) lengths.push(lengths[lengths.length - 1] + pts[0].distanceTo(pts[pts.length - 1]));
  const m = pts.length;
  const tang = pts.map((p, i) => {
    const a = pts[closed ? (i + m - 1) % m : Math.max(i - 1, 0)], c = pts[closed ? (i + 1) % m : Math.min(i + 1, m - 1)];
    return new Vector3().subVectors(c, a).normalize();
  });
  const worldUp = up ? vec3(up).clone().normalize() : new Vector3(0, 1, 0);
  const ups = [];
  let prevU = perpendicular(tang[0], worldUp);
  for (let i = 0; i < m; i++) {
    if (frame === 'rmf') {
      if (i > 0) prevU = transport(prevU, tang[i - 1], tang[i]);
      ups.push(prevU.clone());
    } else {
      const u = worldUp.clone().addScaledVector(tang[i], -worldUp.dot(tang[i]));
      if (u.lengthSq() > 1e-6) prevU = u.normalize(); else prevU = transport(prevU, tang[Math.max(i - 1, 0)], tang[i]);
      ups.push(prevU.clone());
    }
  }
  const frameAt = (s) => {
    const smp = sampleCurve(pts, s, { closed, lengths });
    const i = smp.i, j = closed ? (i + 1) % m : Math.min(i + 1, m - 1);
    const f = Math.max(0, Math.min(1, smp.f));
    const T = tang[i].clone().lerp(tang[j], f).normalize();
    const total = lengths[lengths.length - 1];
    if (!closed && (s < 0 || s > total)) T.copy(s < 0 ? tang[0] : tang[m - 1]);
    const U = ups[i].clone().lerp(ups[j], f);
    U.addScaledVector(T, -U.dot(T));
    if (U.lengthSq() < 1e-10) U.copy(perpendicular(T, worldUp)); else U.normalize();
    const S = new Vector3().crossVectors(T, U);
    return { p: smp.p, T, U, S };
  };

  const out = new PolyMesh();
  out.materials = this.materials.map((d) => ({ ...d }));
  out.autoSmoothAngle = this.autoSmoothAngle;
  out.name = this.name;
  for (let c = 0; c < copies; c++) {
    const copy = this.clone();
    const roll = alternate && c % 2 === 1 ? alternate : 0;
    const base = start + c * step * k;
    const mid = (lo + size / 2);
    const rigid = deform ? null : frameAt(base + (size / 2) * k);
    const vs = copy.verts();
    const nrm = vs.map((v) => (v.n ? v.n.clone() : null));
    for (const v of vs) {
      let pa = v.p.dot(eA), pu = v.p.dot(eU), ps = v.p.dot(eS);
      if (roll) {
        const cu = Math.cos(roll), sn = Math.sin(roll);
        const ru = pu * cu - ps * sn, rs = pu * sn + ps * cu;
        pu = ru; ps = rs;
      }
      if (deform) {
        const f = frameAt(base + (pa - lo) * k);
        v.p.copy(f.p).addScaledVector(f.U, pu).addScaledVector(f.S, ps);
      } else {
        v.p.copy(rigid.p).addScaledVector(rigid.T, (pa - mid) * k).addScaledVector(rigid.U, pu).addScaledVector(rigid.S, ps);
      }
    }
    vs.forEach((v, i) => { if (nrm[i]) v.n = null; });
    out.join(copy);
  }
  if (merge > 0) out.weld(merge);
  this.faces = out.faces;
  this.materials = out.materials;
  this.edgeData = out.edgeData;
  return this;
};

// -------------------------------------------------------------------- screw

/**
 * Screw modifier on an arbitrary 3D profile (polyline), around any axis.
 *   screw([[0.5, 0, 0], [0.7, 0.2, 0], [0.5, 0.4, 0]], { axis: 'y', steps: 24, offset: 0.4, iterations: 4 })
 * Beyond lathe(): the profile need not lie in a plane through the axis (twisted columns,
 * spiral stair rails, horns), closedProfile sweeps a loop (tubes / helical springs), axis and
 * centre are free. offset is the translation along the axis per `angle` (one iteration).
 * Profile points on the axis become shared poles when there is no offset. Orientation follows
 * lathe() (profile running along +axis, counter-clockwise rotation => outward); closed results
 * are flipped automatically if inside-out; pass flip: true to flip open results. caps closes the
 * two ends of a closed profile that does not come back to its start (springs).
 */
export function screw(profile, opts = {}) {
  const {
    axis = 'y', center = [0, 0, 0], angle = TAU, steps = 16, offset = 0, iterations = 1,
    closedProfile = false, caps = true, smooth = true, mat = 0, flip = false,
  } = opts;
  const ax = typeof axis === 'string' ? AXIS[axis.replace(/[+-]/, '')].clone().multiplyScalar(axis.startsWith('-') ? -1 : 1) : vec3(axis).clone().normalize();
  const c0 = vec3(center).clone();
  const pts = profile.map((p) => vec3(p).clone());
  const total = angle * iterations;
  const nSteps = Math.max(1, Math.round(steps * iterations * Math.abs(angle) / TAU)) || 1;
  const full = Math.abs(Math.abs(angle) - TAU) < 1e-6 && offset === 0;
  const cols = full ? nSteps : nSteps + 1;
  const scale = pts.reduce((s, p) => Math.max(s, p.distanceTo(c0)), 1e-9);
  const onAxis = pts.map((p) => {
    const d = p.clone().sub(c0);
    return offset === 0 && d.addScaledVector(ax, -d.dot(ax)).length() < 1e-7 * scale;
  });
  const poles = pts.map((p, j) => (onAxis[j] ? new Vert(p.clone()) : null));
  const grid = [];
  for (let i = 0; i < cols; i++) {
    const a = (i / nSteps) * total;
    const rise = offset * iterations * (i / nSteps);
    grid.push(pts.map((p, j) => poles[j] || new Vert(p.clone().sub(c0).applyAxisAngle(ax, a).add(c0).addScaledVector(ax, rise))));
  }
  const m = new PolyMesh();
  const segs = closedProfile ? pts.length : pts.length - 1;
  for (let i = 0; i < nSteps; i++) {
    const A = grid[i], B = grid[(i + 1) % cols];
    for (let j = 0; j < segs; j++) {
      const j1 = (j + 1) % pts.length;
      const quad = [A[j], B[j], B[j1], A[j1]].filter((v, idx, arr) => arr.indexOf(v) === idx);
      if (quad.length >= 3) m.addFace(quad, { smooth, mat });
    }
  }
  if (caps && closedProfile && !full && pts.length >= 3) {
    m.addFace([...grid[0]].reverse(), { mat });
    m.addFace(grid[cols - 1], { mat });
  }
  const st = m.stats();
  if ((st.boundary === 0 && m.volume() < 0) !== !!flip) m.flip(true);
  return m;
}
