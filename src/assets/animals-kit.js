// Building blocks of the animals: lofted bodies and limbs, wings, and the rig that bends them.
//
// Models look towards +Z and stand on y = 0. Every vertex carries the bone that moves it and a weight 0..1
// (vertex group `bone` = index + 1, `bw` = weight). A bone is { parent, pivot, axis, channel, gain, share }:
//   axis 'x' | 'y' | 'z'   turns by channel value * gain * weight about an axis through the pivot (radians);
//                          +x lowers what lies in front, +y turns to the animal's left, +z lifts what lies at +x
//   axis 'scale'           scales by the channel value about the pivot (0 hides the part)
//   axis 'hide'            scales by 1 - value
//   share                  the parent bone gets the vertex weight too (instead of 1)
// A pose is 16 channel values. rigPoint() is the reference of the vertex shader in world/wildlifeRender.js.
import { Vector3 } from 'three';
import { PolyMesh, Vert } from '../modeler/index.js';
import { TAU, clamp, color, smoothstep } from '../modeler/math.js';

export const CHANNELS = 16;
export const RIG_AXES = { x: 0, y: 1, z: 2, scale: 3, hide: 4 };

/** Named bones -> { index: name -> i, bones: [...] } with numeric parents. */
export function makeRig(bones) {
  const names = Object.keys(bones), index = Object.fromEntries(names.map((n, i) => [n, i]));
  return {
    index,
    bones: names.map((n) => {
      const { parent = null, pivot = [0, 0, 0], axis = 'x', channel = 0, gain = 1, share = false } = bones[n];
      if (parent !== null && !(index[parent] < index[n])) throw new Error(`rig: bone "${n}" must come after its parent "${parent}"`);
      return { name: n, parent: parent === null ? -1 : index[parent], pivot, axis: RIG_AXES[axis], channel, gain, share };
    }),
  };
}

/** Moves p ([x, y, z], in place) as the vertex shader does: bone index (-1 = none), weight, 16 channel values. */
export function rigPoint(rig, p, bone, weight, pose) {
  for (let b = bone, w = weight; b >= 0;) {
    const { pivot, axis, channel, gain, share, parent } = rig.bones[b];
    const v = pose[channel] * gain * w;
    const x = p[0] - pivot[0], y = p[1] - pivot[1], z = p[2] - pivot[2];
    let nx = x, ny = y, nz = z;
    if (axis > 2) {
      const s = axis === 3 ? pose[channel] : 1 - pose[channel], k = 1 + (s - 1) * w;
      nx = x * k; ny = y * k; nz = z * k;
    } else {
      const c = Math.cos(v), s = Math.sin(v);
      if (axis === 0) { ny = y * c - z * s; nz = y * s + z * c; }
      else if (axis === 1) { nz = z * c - x * s; nx = z * s + x * c; }
      else { nx = x * c - y * s; ny = x * s + y * c; }
    }
    p[0] = pivot[0] + nx; p[1] = pivot[1] + ny; p[2] = pivot[2] + nz;
    if (!share) w = 1;
    b = parent;
  }
  return p;
}

/** Puts every vertex of a part on a bone; weight: number or (p: Vector3) => 0..1, or (p) => [bone name, weight]. */
export function onBone(rig, mesh, bone, weight = 1) {
  for (const v of mesh.verts()) {
    let b = bone, w = weight;
    if (typeof bone === 'function') [b, w] = bone(v.p);
    else if (typeof weight === 'function') w = weight(v.p);
    v.g = { bone: b === null ? 0 : rig.index[b] + 1, bw: clamp(w) };
    if (b !== null && rig.index[b] === undefined) throw new Error(`rig: unknown bone "${b}"`);
  }
  return mesh;
}

const mean = new Vector3();

/**
 * A closed tube in the YZ plane: stations [z, y, tilt, rx, up, down] from tail to head (tilt in degrees above
 * the horizontal; half width, half height above and below the axis). `paint({ s, side, t, i, p })` -> colour: s = 1 on
 * top .. -1 below, side = -1..1. opts: { sides, x (offset), skip: keep every n-th station, square: 1 = ellipse }.
 */
export function hull(stations, paint, { sides = 12, x = 0, skip = 1, square = 1 } = {}) {
  const keep = stations.filter((_, i) => i % skip === 0 || i === stations.length - 1);
  const rings = keep.map(([z, y, tilt, rx, up, down = up, ox = 0], i) => {
    const a = (tilt * Math.PI) / 180, uy = Math.cos(a), uz = -Math.sin(a);
    return Array.from({ length: sides }, (_, k) => {
      const f = (k / sides) * TAU, c = Math.sin(f), s = Math.cos(f); // k = 0 on top
      const px = Math.sign(c) * Math.abs(c) ** square * rx, h = Math.sign(s) * Math.abs(s) ** square * (s > 0 ? up : down);
      const v = new Vert(new Vector3(x + ox + px, y + uy * h, z + uz * h));
      v.col = color(paint({ s, side: c, t: i / (keep.length - 1), i, p: v.p, z, y })).clone();
      return v;
    });
  });
  return skinRings(rings);
}

/** Smooth closed surface over rings of verts (equal counts); both ends closed to a point in their middle. */
function skinRings(rings) {
  const m = new PolyMesh(), n = rings[0].length;
  const quad = (a, b, c, d) => m.addFace([a, b, c, d], { smooth: true });
  for (let i = 0; i + 1 < rings.length; i++) for (let k = 0; k < n; k++) quad(rings[i][k], rings[i][(k + 1) % n], rings[i + 1][(k + 1) % n], rings[i + 1][k]);
  for (const [ring, flip] of [[rings[0], true], [rings[rings.length - 1], false]]) {
    mean.set(0, 0, 0);
    for (const v of ring) mean.addScaledVector(v.p, 1 / n);
    const tip = new Vert(mean.clone());
    tip.col = ring[0].col.clone();
    for (let k = 0; k < n; k++) {
      const a = ring[k], b = ring[(k + 1) % n];
      m.addFace(flip ? [b, a, tip] : [a, b, tip], { smooth: true });
    }
  }
  if (m.volume() < 0) m.flip(true);
  return m;
}

/** A limb: stations [y, z, rx, rz, x?] from the hip to the ground at x; paint({ t, y, s }) (s = 1 in front). */
export function limb(stations, paint, { sides = 7, x = 0, skip = 1 } = {}) {
  const keep = stations.filter((_, i) => i % skip === 0 || i === stations.length - 1);
  const rings = keep.map(([y, z, rx, rz, dx = 0], i) => Array.from({ length: sides }, (_, k) => {
    const f = (k / sides) * TAU;
    const v = new Vert(new Vector3(x + Math.sign(x) * dx + Math.sin(f) * rx, y, z + Math.cos(f) * rz));
    v.col = color(paint({ t: i / (keep.length - 1), y, s: Math.cos(f), p: v.p })).clone();
    return v;
  }));
  return skinRings(rings);
}

/** A tapering tube along points (Vector3-like arrays): horns, tails, beaks, legs of birds. radius(t), paint(t). */
export function horn(points, radius, paint, sides = 5) {
  const P = points.map((p) => new Vector3(...p)), n = P.length, t = new Vector3(), u = new Vector3(), w = new Vector3();
  u.set(1, 0, 0);
  const rings = P.map((p, i) => {
    t.subVectors(P[Math.min(i + 1, n - 1)], P[Math.max(i - 1, 0)]).normalize();
    u.addScaledVector(t, -u.dot(t));
    if (u.lengthSq() < 1e-4) u.set(0, 0, 1).addScaledVector(t, -t.z);
    u.normalize();
    w.crossVectors(t, u);
    const f = i / (n - 1), r = radius(f);
    return Array.from({ length: sides }, (_, k) => {
      const a = (k / sides) * TAU;
      const v = new Vert(p.clone().addScaledVector(u, Math.cos(a) * r).addScaledVector(w, Math.sin(a) * r));
      v.col = color(paint(f)).clone();
      return v;
    });
  });
  return skinRings(rings);
}

/** A double-sided sheet over a grid of points rows[i][j] = [x, y, z]; paint(i, j) -> colour. `up`: the side its normals favour. */
export function sheet(rows, paint, up = [0, 1, 0]) {
  const m = new PolyMesh();
  const V = rows.map((row, i) => row.map((p, j) => { const v = new Vert(new Vector3(...p)); v.col = color(paint(i, j)).clone(); return v; }));
  for (let i = 0; i + 1 < V.length; i++) {
    for (let j = 0; j + 1 < V[i].length; j++) {
      const q = [V[i][j], V[i + 1][j], V[i + 1][j + 1], V[i][j + 1]];
      const corners = q.filter((v, k) => q.findIndex((o) => o.p.distanceToSquared(v.p) < 1e-10) === k);
      if (corners.length > 2) m.addFace(corners, { smooth: true });
    }
  }
  let sum = 0;
  for (const f of m.faces) { const n = f.areaNormal(new Vector3()); sum += n.x * up[0] + n.y * up[1] + n.z * up[2]; }
  if (sum < 0) m.flip(true);
  return m;
}

/** Small ellipsoid (eyes, noses): 8 triangles, or 36 when `rich`. */
export function bead(at, r, col, rich = true) {
  const [rx, ry, rz] = Array.isArray(r) ? r : [r, r, r], n = rich ? 6 : 4;
  const rings = (rich ? [[-0.62, 0.78], [0.62, 0.78]] : [[0, 1]]).map(([z, k]) => Array.from({ length: n }, (_, i) => {
    const a = (i / n) * TAU, v = new Vert(new Vector3(at[0] + Math.sin(a) * rx * k, at[1] + Math.cos(a) * ry * k, at[2] + z * rz));
    v.col = color(col).clone();
    return v;
  }));
  const m = new PolyMesh(), last = rings.length - 1;
  if (last) for (let k = 0; k < n; k++) m.addFace([rings[0][k], rings[0][(k + 1) % n], rings[1][(k + 1) % n], rings[1][k]], { smooth: true });
  for (const [ring, z] of [[rings[0], -rz], [rings[last], rz]]) {
    const tip = new Vert(new Vector3(at[0], at[1], at[2] + z));
    tip.col = color(col).clone();
    for (let k = 0; k < n; k++) m.addFace(z < 0 ? [ring[(k + 1) % n], ring[k], tip] : [ring[k], ring[(k + 1) % n], tip], { smooth: true });
  }
  if (m.volume() < 0) m.flip(true);
  return m;
}

/** Sets the normals of a limb's top so that it melts into the body: blends to the direction away from the axis point. */
export function meltTop(mesh, axis, from, to, amount = 0.8) {
  const n = new Vector3(), verts = mesh.verts(), normals = mesh.vertexNormals();
  for (const v of verts) {
    const k = smoothstep(from, to, v.p.y) * amount;
    if (k <= 0) continue;
    n.set(v.p.x - axis[0], v.p.y - axis[1], v.p.z - axis[2]).normalize();
    v.n = normals[v.i].clone().lerp(n, k).normalize();
  }
  return mesh;
}
