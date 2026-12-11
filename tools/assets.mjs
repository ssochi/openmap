#!/usr/bin/env node
// Print the asset catalogue (optionally as markdown):
//   node tools/assets.mjs            list names, footprints, triangle counts, params
//   node tools/assets.mjs tree       filter by prefix
//   node tools/assets.mjs --md       markdown table (used to generate docs/assets.md)
import { buildAsset, listAssets } from '../src/assets/index.js';

const args = process.argv.slice(2);
const md = args.includes('--md');
const prefix = args.find((a) => !a.startsWith('--')) || '';
const rows = listAssets(prefix).map((a) => {
  const mesh = buildAsset(a.name, { seed: 1 });
  const b = mesh.bounds();
  return { ...a, tris: mesh.stats().tris, height: b.size.y, width: Math.max(b.size.x, b.size.z) };
});

if (md) {
  let category = '';
  for (const r of rows) {
    if (r.category !== category) {
      category = r.category;
      console.log(`\n### ${category}\n\n| 名称 | 说明 | 尺寸（宽×高，米） | 占地半径 | 三角形 | 参数（默认值） |\n| --- | --- | --- | --- | --- | --- |`);
    }
    const params = Object.entries(r.params).map(([k, v]) => `\`${k}: ${JSON.stringify(v)}\``).join('<br/>');
    console.log(`| \`${r.name}\` | ${r.description} | ${r.width.toFixed(1)} × ${r.height.toFixed(1)} | ${r.radius} | ${r.tris} | ${params} |`);
  }
} else {
  for (const r of rows) {
    console.log(`${r.name.padEnd(18)} ${String(r.tris).padStart(5)} tris  ${r.width.toFixed(1)}x${r.height.toFixed(1)} m  r=${r.radius}  ${r.description}`);
    console.log(`${' '.repeat(18)} params: ${JSON.stringify(r.params)}`);
  }
}
