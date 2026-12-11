#!/usr/bin/env node
// Export an asset to Wavefront OBJ (+ MTL) so it can be opened in Blender:
//   node tools/export.mjs tree.oak                 -> out/tree.oak.obj, out/tree.oak.mtl
//   node tools/export.mjs rock.boulder --seed 3 --out exports/
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { buildAsset } from '../src/assets/index.js';

const args = process.argv.slice(2);
const name = args.find((a) => !a.startsWith('--'));
const flag = (k, d) => (args.includes(`--${k}`) ? args[args.indexOf(`--${k}`) + 1] : d);
if (!name) { console.error('usage: node tools/export.mjs <asset> [--seed n] [--out dir]'); process.exit(1); }
const dir = flag('out', 'out');
const mesh = buildAsset(name, { seed: Number(flag('seed', 1)) });
const { obj, mtl } = mesh.toOBJ(name);
mkdirSync(dir, { recursive: true });
writeFileSync(join(dir, `${name}.obj`), obj);
writeFileSync(join(dir, `${name}.mtl`), mtl);
console.log(`${join(dir, name + '.obj')}  ${JSON.stringify(mesh.stats())}`);
