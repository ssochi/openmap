#!/usr/bin/env node
// Compare modeler operators against real Blender (the `bpy` Python module).
//
//   python3 -m venv .venv-bpy && .venv-bpy/bin/pip install bpy     (once, ~1 GB)
//   node tools/parity.mjs                 run every case in tools/parity/cases/*.mjs
//   node tools/parity.mjs bevel subsurf   only cases whose name contains one of the words
//   node tools/parity.mjs --verbose       print all metrics
//
// A case (see tools/parity/cases/core.mjs):
//   { name, input: () => PolyMesh, ours: (mesh) => PolyMesh, blender: `python snippet`,
//     counts: true,   // vertex and face counts must match exactly (false: compare surfaces only)
//     dist: 1e-4,     // max distance as a fraction of the bounding-box diagonal: between matching
//                     // vertices when the counts agree, otherwise between the two surfaces
//     volume: 1e-3 }  // relative volume difference (closed meshes), false to skip
// The Python snippet runs inside tools/parity/blender_run.py (see its header for the API).
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, readdirSync, writeFileSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { Vector3 } from 'three';
import { PolyMesh } from '../src/modeler/index.js';
import { triangulateFace } from '../src/modeler/PolyMesh.js';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const args = process.argv.slice(2);
const verbose = args.includes('--verbose');
const words = args.filter((a) => !a.startsWith('--'));

function findPython() {
  const candidates = [process.env.BLENDER_PYTHON, join(root, '.venv-bpy/bin/python'), 'python3'].filter(Boolean);
  for (const py of candidates) {
    if (py.includes('/') && !existsSync(py)) continue;
    try { execFileSync(py, ['-c', 'import bpy'], { stdio: 'ignore' }); return py; } catch { /* next */ }
  }
  return null;
}

function serialize(mesh) {
  const verts = mesh.verts();
  const edges = [];
  for (const d of mesh.edgeData.values()) if (d.a.i >= 0 && d.b.i >= 0) edges.push([d.a.i, d.b.i, { crease: d.crease, sharp: d.sharp, seam: d.seam, bevel: d.bevel, sel: d.sel }]);
  const groups = {};
  verts.forEach((v, i) => { for (const name in v.g || {}) (groups[name] ||= new Array(verts.length).fill(0))[i] = v.g[name]; });
  return {
    verts: verts.map((v) => [v.p.x, v.p.y, v.p.z]),
    faces: mesh.faces.map((f) => f.v.map((v) => v.i)),
    sel: mesh.faces.map((f) => !!f.sel),
    edges, groups,
  };
}

function triangles(mesh) {
  const out = [];
  for (const f of mesh.faces) {
    if (f.v.length < 3) continue;
    const n = f.normal(new Vector3());
    for (const t of triangulateFace(f, n)) out.push([f.v[t[0]].p, f.v[t[1]].p, f.v[t[2]].p]);
  }
  return out;
}

const _ab = new Vector3(), _ac = new Vector3(), _ap = new Vector3(), _q = new Vector3();
/** Squared distance from point p to triangle (a, b, c). */
function pointTriangle2(p, a, b, c) {
  _ab.subVectors(b, a); _ac.subVectors(c, a); _ap.subVectors(p, a);
  const d1 = _ab.dot(_ap), d2 = _ac.dot(_ap);
  if (d1 <= 0 && d2 <= 0) return _ap.lengthSq();
  _q.subVectors(p, b);
  const d3 = _ab.dot(_q), d4 = _ac.dot(_q);
  if (d3 >= 0 && d4 <= d3) return _q.lengthSq();
  const vc = d1 * d4 - d3 * d2;
  if (vc <= 0 && d1 >= 0 && d3 <= 0) return _q.copy(a).addScaledVector(_ab, d1 / (d1 - d3)).distanceToSquared(p);
  _q.subVectors(p, c);
  const d5 = _ab.dot(_q), d6 = _ac.dot(_q);
  if (d6 >= 0 && d5 <= d6) return _q.lengthSq();
  const vb = d5 * d2 - d1 * d6;
  if (vb <= 0 && d2 >= 0 && d6 <= 0) return _q.copy(a).addScaledVector(_ac, d2 / (d2 - d6)).distanceToSquared(p);
  const va = d3 * d6 - d5 * d4;
  if (va <= 0 && d4 - d3 >= 0 && d5 - d6 >= 0) {
    return _q.copy(b).addScaledVector(_ac.subVectors(c, b), (d4 - d3) / (d4 - d3 + (d5 - d6))).distanceToSquared(p);
  }
  const denom = 1 / (va + vb + vc);
  return _q.copy(a).addScaledVector(_ab, vb * denom).addScaledVector(_ac.subVectors(c, a), vc * denom).distanceToSquared(p);
}

/** Max and mean distance from the vertices (and face centres) of `from` to the surface of `to`. */
function surfaceDistance(from, to) {
  const tris = triangles(to);
  const points = from.verts().map((v) => v.p);
  for (const f of from.faces) points.push(f.center(new Vector3()));
  let max = 0, sum = 0;
  for (const p of points) {
    let best = Infinity;
    for (const t of tris) { const d = pointTriangle2(p, t[0], t[1], t[2]); if (d < best) best = d; }
    best = Math.sqrt(best);
    if (best > max) max = best;
    sum += best;
  }
  return { max, mean: points.length ? sum / points.length : 0 };
}

/** Max distance from every vertex of one mesh to the nearest vertex of the other (both ways). */
function vertexDistance(a, b) {
  const pa = a.verts().map((v) => v.p), pb = b.verts().map((v) => v.p);
  const oneWay = (from, to) => {
    let max = 0;
    for (const p of from) {
      let best = Infinity;
      for (const q of to) { const d = p.distanceToSquared(q); if (d < best) best = d; }
      if (best > max) max = best;
    }
    return Math.sqrt(max);
  };
  return Math.max(oneWay(pa, pb), oneWay(pb, pa));
}

function area(mesh) {
  let a = 0;
  for (const f of mesh.faces) a += f.area();
  return a;
}

const caseDir = join(root, 'tools/parity/cases');
let cases = [];
for (const file of readdirSync(caseDir).filter((f) => f.endsWith('.mjs')).sort()) {
  const mod = await import(pathToFileURL(join(caseDir, file)).href);
  for (const c of mod.default) cases.push({ ...c, file });
}
if (words.length) cases = cases.filter((c) => words.some((w) => c.name.includes(w) || c.file.includes(w)));

const python = findPython();
if (!python) {
  console.error('Blender\'s Python module was not found. Install it with:\n  python3 -m venv .venv-bpy && .venv-bpy/bin/pip install bpy\nor point BLENDER_PYTHON at a Python that can `import bpy`.');
  process.exit(2);
}

const prepared = cases.map((c) => {
  const input = c.input();
  const payload = { name: c.name, code: c.blender, ...serialize(input) };
  let ours = null, error = null;
  try { ours = c.ours(input.clone()); } catch (e) { error = e; }
  return { c, payload, ours, error };
});
const tmp = join(root, 'out/parity', String(process.pid)); // per run: several runs may be in flight
mkdirSync(tmp, { recursive: true });
writeFileSync(join(tmp, 'cases.json'), JSON.stringify(prepared.map((p) => p.payload)));
execFileSync(python, [join(root, 'tools/parity/blender_run.py'), join(tmp, 'cases.json'), join(tmp, 'results.json')], { stdio: ['ignore', 'ignore', 'inherit'] });
const { blender, results } = JSON.parse(readFileSync(join(tmp, 'results.json'), 'utf8'));

let failed = 0;
const rows = [];
prepared.forEach(({ c, ours, error }, i) => {
  const ref = results[i];
  const row = { name: c.name, status: 'ok', notes: [] };
  rows.push(row);
  if (error) { row.status = 'FAIL'; row.notes.push(`ours threw: ${error.message}`); failed++; return; }
  if (ref.error) { row.status = 'FAIL'; row.notes.push(`blender: ${ref.error}`); failed++; return; }
  const theirs = PolyMesh.fromData(ref.verts, ref.faces);
  const a = ours.stats(), b = theirs.stats();
  const size = theirs.bounds().size.length() || 1;
  // Same vertex count: compare vertex positions (independent of how quads are split into
  // triangles). Otherwise fall back to the distance between the two surfaces.
  const sameCounts = c.counts !== false && a.verts === b.verts && a.faces === b.faces;
  const dist = sameCounts
    ? vertexDistance(ours, theirs) / size
    : Math.max(surfaceDistance(ours, theirs).max, surfaceDistance(theirs, ours).max) / size;
  const va = ours.volume(), vb = theirs.volume();
  const vol = Math.abs(va - vb) / Math.max(Math.abs(vb), 1e-9);
  const ar = Math.abs(area(ours) - area(theirs)) / Math.max(area(theirs), 1e-9);
  Object.assign(row, { verts: `${a.verts}/${b.verts}`, faces: `${a.faces}/${b.faces}`, dist, vol, area: ar });
  const tolDist = c.dist ?? 1e-4, tolVol = c.volume ?? 1e-3;
  if (c.counts !== false && (a.verts !== b.verts || a.faces !== b.faces)) row.notes.push('counts differ');
  if (dist > tolDist) row.notes.push(`distance ${dist.toExponential(2)} > ${tolDist}`);
  if (tolVol !== false && b.boundary === 0 && vol > tolVol) row.notes.push(`volume differs by ${(vol * 100).toFixed(2)}%`);
  if (row.notes.length) { row.status = 'DIFF'; failed++; }
});

console.log(`Blender ${blender} - ${rows.length} cases, ${rows.length - failed} match\n`);
const pad = (s, n) => String(s ?? '').padEnd(n);
console.log(pad('case', 34) + pad('status', 7) + pad('verts o/b', 13) + pad('faces o/b', 13) + pad('dist', 10) + pad('vol', 10) + 'notes');
for (const r of rows) {
  if (!verbose && r.status === 'ok' && rows.length > 60) continue;
  console.log(pad(r.name, 34) + pad(r.status, 7) + pad(r.verts, 13) + pad(r.faces, 13) + pad(r.dist?.toExponential(1), 10) + pad(r.vol?.toExponential(1), 10) + r.notes.join('; '));
}
process.exit(failed ? 1 : 0);
