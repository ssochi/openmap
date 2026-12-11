#!/usr/bin/env node
// Inspect a model file made elsewhere (e.g. in Blender) with the openmap importers:
//   node tools/import.mjs model.glb [--quads] [--obj out/model.obj]
//   node tools/import.mjs model.obj            (reads model.mtl next to it when present)
// Prints stats, bounds, material descriptors and UV metrics; --obj re-exports via toOBJ,
// --glb via toGLB, so a file can be normalised / converted.
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { extname } from 'node:path';
import { fromGLB, fromOBJ, fromPLY, fromSTL, merge, toGLB } from '../src/modeler/index.js';

const args = process.argv.slice(2);
const file = args.find((a) => !a.startsWith('--'));
const flag = (k) => (args.includes(`--${k}`) ? args[args.indexOf(`--${k}`) + 1] : null);
if (!file) { console.error('usage: node tools/import.mjs <file.glb|gltf|obj|ply|stl> [--quads] [--obj out.obj] [--glb out.glb]'); process.exit(1); }
const ext = extname(file).toLowerCase();
const quads = args.includes('--quads');
let result;
if (ext === '.glb' || ext === '.gltf') result = fromGLB(readFileSync(file), { quads });
else if (ext === '.obj') {
  const mtlPath = file.replace(/\.obj$/i, '.mtl');
  result = fromOBJ(readFileSync(file, 'utf8'), { quads, mtl: existsSync(mtlPath) ? readFileSync(mtlPath, 'utf8') : undefined });
} else if (ext === '.ply') result = fromPLY(readFileSync(file));
else if (ext === '.stl') result = fromSTL(readFileSync(file), { quads });
else { console.error(`unsupported extension ${ext}`); process.exit(1); }

const meshes = result.meshes ? result.meshes.map((e) => e.mesh) : [result];
const mesh = result.meshes ? result.merged() : result;
if (result.meshes) console.log(`${result.meshes.length} nodes: ${result.meshes.map((e) => e.name).join(', ')}`);
const b = mesh.bounds();
const r = (v) => v.toArray().map((x) => +x.toFixed(4));
console.log('stats   ', JSON.stringify(mesh.stats()));
console.log('bounds  ', JSON.stringify({ min: r(b.min), max: r(b.max) }));
console.log('smooth  ', mesh.faces.filter((f) => f.smooth).length, 'faces;', [...mesh.edgeData.values()].filter((d) => d.sharp).length, 'sharp edges');
console.log('colors  ', mesh.verts().some((v) => v.col) ? 'vertex' : 'none', mesh.faces.some((f) => f.col) ? '+ face' : '');
console.log('materials', JSON.stringify(mesh.materials));
if (mesh.faces.some((f) => f.uv)) {
  const s = mesh.uvStats();
  console.log('uv      ', JSON.stringify(Object.fromEntries(Object.entries(s).map(([k, v]) => [k, +v.toFixed(4)]))));
}
const objOut = flag('obj'), glbOut = flag('glb');
if (objOut) {
  const { obj, mtl } = mesh.toOBJ(objOut.replace(/^.*\//, '').replace(/\.obj$/i, ''));
  writeFileSync(objOut, obj);
  writeFileSync(objOut.replace(/\.obj$/i, '.mtl'), mtl);
}
if (glbOut) writeFileSync(glbOut, result.meshes ? toGLB(result.meshes) : toGLB(merge(meshes)));
