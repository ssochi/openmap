#!/usr/bin/env node
// Export assets so they can be opened in Blender (or any DCC):
//   node tools/export.mjs tree.oak                          -> out/tree.oak.obj + out/tree.oak.mtl
//   node tools/export.mjs rock.boulder --seed 3 --out exports/
//   node tools/export.mjs tree.oak --format glb --params '{"height":12}'
//   node tools/export.mjs --all --format glb --out exports/   every registered asset
// Formats: obj (+ mtl, default) | glb | gltf | ply (binary; --ascii for text) | stl (binary).
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { buildAsset, listAssets } from '../src/assets/index.js';
import { toGLB, toGLTF, toPLY, toSTL } from '../src/modeler/index.js';

const args = process.argv.slice(2);
const flag = (k, d) => (args.includes(`--${k}`) ? args[args.indexOf(`--${k}`) + 1] : d);
const valued = new Set(['--seed', '--out', '--format', '--params']);
const names = args.filter((a, i) => !a.startsWith('--') && !valued.has(args[i - 1]));
const all = args.includes('--all');
const usage = 'usage: node tools/export.mjs <asset> | --all  [--format obj|glb|gltf|ply|stl] [--seed n] [--params \'{"k":v}\'] [--out dir] [--ascii]';
if (!names.length && !all) { console.error(usage); process.exit(1); }
const format = flag('format', 'obj').toLowerCase();
if (!['obj', 'glb', 'gltf', 'ply', 'stl'].includes(format)) { console.error(`unknown format "${format}"\n${usage}`); process.exit(1); }
const dir = flag('out', 'out');
const seed = Number(flag('seed', 1));
let params = {};
try { params = JSON.parse(flag('params', '{}')); } catch (e) { console.error(`--params is not valid JSON: ${e.message}`); process.exit(1); }

mkdirSync(dir, { recursive: true });
for (const name of all ? listAssets().map((a) => a.name) : names) {
  const mesh = buildAsset(name, { seed, ...params });
  const base = join(dir, name);
  let file;
  if (format === 'obj') {
    const { obj, mtl } = mesh.toOBJ(name);
    writeFileSync(`${base}.obj`, obj);
    writeFileSync(`${base}.mtl`, mtl);
    file = `${base}.obj`;
  } else if (format === 'glb') writeFileSync((file = `${base}.glb`), toGLB({ name, mesh }, { name }));
  else if (format === 'gltf') writeFileSync((file = `${base}.gltf`), JSON.stringify(toGLTF({ name, mesh }, { name })));
  else if (format === 'ply') writeFileSync((file = `${base}.ply`), toPLY(mesh, { binary: !args.includes('--ascii') }));
  else writeFileSync((file = `${base}.stl`), toSTL(mesh));
  console.log(`${file}  ${JSON.stringify(mesh.stats())}`);
}
