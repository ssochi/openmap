#!/usr/bin/env node
// Builds the explorer's maps in Node for both shader tiers and packs every asset part they draw
// (src/assets/pack.js), so the packaged page does not have to generate them.
//   node tools/asset-pack.mjs [--out out/assets.json] [--maps demo,hello] [--all]
// Only assets worth their bytes go in: those that take long to generate for their size (WORTH). --all keeps all.
// tools/artifact.mjs calls buildAssetPack() itself.
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { Scene } from 'three';
import { assetParts, recordParts, releaseAssetCaches } from '../src/assets/index.js';
import { encodePack } from '../src/assets/pack.js';
import { MAPS } from '../src/explore/catalog.js';
import { resetShaderTier, setShaderTier } from '../src/render/tier.js';
import { WorldMap } from '../src/world/WorldMap.js';

/** Least milliseconds of generating (in Node on a desktop CPU) saved per KiB of pack. */
const WORTH = 0.6;

/** Time to generate the given keys of one asset from scratch (ms). */
function buildTime(keys) {
  releaseAssetCaches({ parts: true });
  const t0 = performance.now();
  for (const key of keys) {
    const a = key.indexOf('|'), b = key.lastIndexOf('|');
    assetParts(key.slice(0, a), JSON.parse(key.slice(a + 1, b)), Number(key.slice(b + 1)));
  }
  return performance.now() - t0;
}

export async function buildAssetPack(ids = MAPS.map((m) => m.id), { all = false, maps = MAPS } = {}) {
  const entries = new Map();
  for (const tier of ['full', 'mobile']) {
    setShaderTier(tier);
    releaseAssetCaches({ parts: true }); // some levels differ between the tiers
    recordParts((e) => entries.set(`${tier}|${e.key}`, { tier, ...e }));
    for (const id of ids) {
      const mod = await maps.find((m) => m.id === id).load();
      const map = new WorldMap(mod.config || {});
      await mod.default(map);
      map.build(new Scene());
    }
  }
  recordParts(null);
  const pack = await encodePack([...entries.values()]);
  const left = [];
  for (const [name, a] of Object.entries(pack.assets)) {
    a.ms = Math.round(buildTime(Object.keys(a.keys.mobile)));
    a.kib = JSON.stringify(a).length / 1024;
    if (!all && a.ms < WORTH * a.kib) { left.push(name); delete pack.assets[name]; }
  }
  resetShaderTier();
  releaseAssetCaches({ parts: true });
  return { ...pack, left };
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const arg = (name) => { const i = process.argv.indexOf(`--${name}`); return i > 0 ? process.argv[i + 1] : null; };
  const t0 = performance.now();
  const pack = await buildAssetPack(arg('maps')?.split(','), { all: process.argv.includes('--all') });
  const text = JSON.stringify(pack), rows = Object.entries(pack.assets).sort((a, b) => b[1].kib - a[1].kib);
  if (arg('out')) { mkdirSync(dirname(resolve(arg('out'))), { recursive: true }); writeFileSync(resolve(arg('out')), text); }
  for (const [name, a] of rows) console.log(`${a.kib.toFixed(0).padStart(6)} KiB ${String(a.ms).padStart(5)} ms ${String(a.parts.length).padStart(4)} parts  ${name}`);
  console.log(`built at load instead: ${pack.left.join(', ')}`);
  console.log(`${(text.length / 1024 / 1024).toFixed(2)} MiB, ${rows.length} assets, ${pack.skipped.length} entries skipped ${pack.skipped.slice(0, 5).join(' ')}, ${((performance.now() - t0) / 1000).toFixed(1)} s`);
}
