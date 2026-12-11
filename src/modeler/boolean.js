// Boolean modifier via BSP-tree CSG (after Evan Wallace's csg.js).
// Works on closed meshes; the result keeps materials, colours and smoothing.
import { Vector3 } from 'three';
import { PolyMesh, mixVerts } from './PolyMesh.js';

const EPS = 1e-5;
const COPLANAR = 0, FRONT = 1, BACK = 2, SPANNING = 3;

class Plane {
  constructor(n, w) { this.n = n; this.w = w; }
  static fromPoly(v) {
    const n = new Vector3();
    for (let i = 0; i < v.length; i++) {
      const a = v[i].p, b = v[(i + 1) % v.length].p;
      n.x += (a.y - b.y) * (a.z + b.z);
      n.y += (a.z - b.z) * (a.x + b.x);
      n.z += (a.x - b.x) * (a.y + b.y);
    }
    n.normalize();
    return new Plane(n, n.dot(v[0].p));
  }
  clone() { return new Plane(this.n.clone(), this.w); }
  flip() { this.n.negate(); this.w = -this.w; }

  split(poly, coFront, coBack, front, back) {
    let type = 0;
    const types = poly.v.map((v) => {
      const t = this.n.dot(v.p) - this.w;
      const k = t < -EPS ? BACK : t > EPS ? FRONT : COPLANAR;
      type |= k;
      return k;
    });
    if (type === COPLANAR) (this.n.dot(poly.plane.n) > 0 ? coFront : coBack).push(poly);
    else if (type === FRONT) front.push(poly);
    else if (type === BACK) back.push(poly);
    else {
      const f = [], b = [];
      const n = poly.v.length;
      for (let i = 0; i < n; i++) {
        const j = (i + 1) % n;
        const ti = types[i], tj = types[j];
        const vi = poly.v[i], vj = poly.v[j];
        if (ti !== BACK) f.push(vi);
        if (ti !== FRONT) b.push(vi);
        if ((ti | tj) === SPANNING) {
          const d = new Vector3().subVectors(vj.p, vi.p);
          const t = (this.w - this.n.dot(vi.p)) / this.n.dot(d);
          const v = mixVerts([vi, vj], [1 - t, t]);
          f.push(v);
          b.push(v);
        }
      }
      if (f.length >= 3) front.push({ v: f, plane: poly.plane, src: poly.src });
      if (b.length >= 3) back.push({ v: b, plane: poly.plane, src: poly.src });
    }
  }
}

class Node {
  constructor(polys) {
    this.plane = null; this.front = null; this.back = null; this.polys = [];
    if (polys && polys.length) this.build(polys);
  }
  invert() {
    for (const p of this.polys) { p.v = [...p.v].reverse(); p.plane = p.plane.clone(); p.plane.flip(); p.flipped = !p.flipped; }
    this.plane.flip();
    if (this.front) this.front.invert();
    if (this.back) this.back.invert();
    [this.front, this.back] = [this.back, this.front];
  }
  clip(polys) {
    if (!this.plane) return polys.slice();
    let front = [], back = [];
    for (const p of polys) this.plane.split(p, front, back, front, back);
    if (this.front) front = this.front.clip(front);
    back = this.back ? this.back.clip(back) : [];
    return front.concat(back);
  }
  clipTo(bsp) {
    this.polys = bsp.clip(this.polys);
    if (this.front) this.front.clipTo(bsp);
    if (this.back) this.back.clipTo(bsp);
  }
  all() {
    let out = this.polys.slice();
    if (this.front) out = out.concat(this.front.all());
    if (this.back) out = out.concat(this.back.all());
    return out;
  }
  build(polys) {
    // Iterative-ish build: recursion depth is bounded by picking the plane first.
    if (!this.plane) this.plane = polys[0].plane.clone();
    const front = [], back = [];
    for (const p of polys) this.plane.split(p, this.polys, this.polys, front, back);
    if (front.length) { if (!this.front) this.front = new Node(); this.front.build(front); }
    if (back.length) { if (!this.back) this.back = new Node(); this.back.build(back); }
  }
}

function toPolys(mesh) {
  const out = [];
  for (const f of mesh.clone().triangulate().faces) {
    const plane = Plane.fromPoly(f.v);
    if (plane.n.lengthSq() < 0.5) continue;
    out.push({ v: f.v, plane, src: f });
  }
  return out;
}

/**
 * Boolean: a.boolean(b, 'difference' | 'union' | 'intersect').
 * Both meshes should be closed. Returns `this` with the result.
 */
PolyMesh.prototype.boolean = function boolean(other, op = 'difference') {
  const b0 = other.clone();
  // Bring the cutter's materials into our slot list.
  const remap = b0.materials.map((d) => this.materialSlot(d));
  for (const f of b0.faces) f.mat = remap[f.mat] ?? 0;
  const a = new Node(toPolys(this));
  const b = new Node(toPolys(b0));
  if (!a.plane || !b.plane) return this;
  if (op === 'union') {
    a.clipTo(b); b.clipTo(a); b.invert(); b.clipTo(a); b.invert();
    a.build(b.all());
  } else if (op === 'intersect') {
    a.invert(); b.clipTo(a); b.invert(); a.clipTo(b); b.clipTo(a);
    a.build(b.all()); a.invert();
  } else {
    a.invert(); a.clipTo(b); b.clipTo(a); b.invert(); b.clipTo(a); b.invert();
    a.build(b.all()); a.invert();
  }
  this.faces = a.all().map((p) => p.src.like(p.v));
  this.weld(1e-5);
  return this;
};
