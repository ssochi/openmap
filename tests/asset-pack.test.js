import test from 'node:test';
import assert from 'node:assert/strict';
import { assetParts, recordParts, releaseAssetCaches } from '../src/assets/index.js';
import { encodePack, encodePart, openPack } from '../src/assets/pack.js';
import { resetShaderTier } from '../src/render/tier.js';

const WANT = [['rock.small', { seed: 2 }, 0], ['tree.sapling', { seed: 1 }, 0], ['tree.sapling', { seed: 1 }, 2], ['flower.daisy', { seed: 1 }, 0]];

async function packOf(want) {
  releaseAssetCaches({ parts: true });
  const entries = [];
  recordParts((e) => entries.push({ tier: 'full', ...e }));
  const built = want.map((w) => assetParts(...w));
  recordParts(null);
  return { built, pack: JSON.parse(JSON.stringify(await encodePack(entries))) };
}

test('asset pack: parts come back with the same layout, material and (within rounding) vertex data', async () => {
  resetShaderTier();
  const { built, pack } = await packOf(WANT);
  assert.deepEqual(pack.skipped, []);
  releaseAssetCaches({ parts: true });
  const reader = openPack(pack);
  assert.equal(await reader.load(['rock.small', 'tree.sapling', 'flower.daisy', 'unknown.asset']), WANT.length);
  assert.equal(await reader.load(['rock.small']), 0, 'inflated once');
  WANT.forEach((w, k) => {
    const got = assetParts(...w);
    assert.notEqual(got, built[k]);
    assert.equal(got, assetParts(...w), 'decoded once');
    assert.equal(got.length, built[k].length);
    got.forEach((p, i) => {
      const o = built[k][i], A = p.geometry.attributes, B = o.geometry.attributes;
      assert.deepEqual(p.desc, o.desc);
      assert.equal(p.material, o.material, 'shares the cached material');
      assert.deepEqual(Object.keys(A).sort(), Object.keys(B).sort());
      assert.deepEqual([...p.geometry.index.array], [...o.geometry.index.array]);
      const size = o.geometry.boundingSphere.radius * 2;
      for (const name of Object.keys(B)) {
        assert.equal(A[name].count, B[name].count);
        const tol = name === 'position' ? size / 8000 : name === 'color' || name === 'wind' ? 0.005 : 1e-6;
        for (let v = 0; v < B[name].count; v++) for (const get of ['getX', 'getY', 'getZ'].slice(0, B[name].itemSize)) {
          assert.ok(Math.abs(A[name][get](v) - B[name][get](v)) <= tol, `${w[0]} ${name}[${v}]`);
        }
      }
    });
  });
});

test('asset pack: refuses what it cannot carry, ignores packs it cannot read', async () => {
  const [part] = assetParts('rock.small', { seed: 2 });
  assert.ok(encodePart(part));
  assert.equal(encodePart({ ...part, desc: { onBeforeCompile() {} } }), null);
  assert.equal(await openPack(null).load(['rock.small']), 0);
  assert.equal(await openPack({ version: 99, assets: {} }).load(['rock.small']), 0);
  // A damaged chunk is reported and the asset is built instead.
  const { pack } = await packOf([['rock.small', { seed: 5 }, 0]]);
  pack.assets['rock.small'].data = 'AAAA';
  releaseAssetCaches({ parts: true });
  const warn = console.warn; let said = 0;
  console.warn = () => { said++; };
  try { assert.equal(await openPack(pack).load(['rock.small']), 0); } finally { console.warn = warn; }
  assert.equal(said, 1);
  assert.ok(assetParts('rock.small', { seed: 5 }).length > 0);
});
