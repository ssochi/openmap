// Rocks and landforms: budgets, closed surfaces at every detail level, determinism, sane colours.
import test from 'node:test';
import assert from 'node:assert/strict';
import { assetLod, buildAsset, listAssets, releaseAssetCaches } from '../src/assets/index.js';

const BUDGET = {
  'rock.boulder': 700, 'rock.mossy': 700, 'rock.small': 200, 'rock.slab': 700, 'rock.spire': 700, 'rock.scree': 700,
  'rock.cliff': 700, 'rock.pillar': 700, 'rock.cliffFace': 1600, 'rock.plateau': 1600, 'rock.arch': 1600,
  'rock.bluff': 3000, 'rock.seastack': 1600, 'rock.cluster': 900, 'rock.pebbles': 200,
};
const names = listAssets('rock.').map((a) => a.name);

/** Open or non-manifold edges after welding, ignoring those at or below the ground. */
function openEdges(mesh, above = 0.05) {
  const m = mesh.clone().weld(1e-4);
  let open = 0;
  for (const e of m.edges().values()) if (e.faces.length !== 2 && Math.max(e.a.p.y, e.b.p.y) > above) open++;
  return open;
}

test('every rock has a budget and stays inside it, standing in the ground', () => {
  for (const name of Object.keys(BUDGET)) assert.ok(names.includes(name), `${name} is registered`);
  for (const name of names) {
    for (const seed of [1, 2, 3]) {
      const m = buildAsset(name, { seed });
      const { tris } = m.stats();
      assert.ok(tris > 20 && tris <= BUDGET[name], `${name} #${seed}: ${tris} triangles (budget ${BUDGET[name]})`);
      const b = m.bounds();
      assert.ok(b.min.y < 0 && b.max.y > 0, `${name} #${seed} crosses the ground plane`);
    }
  }
});

test('big rocks are closed above the ground at every detail level', () => {
  for (const name of ['rock.boulder', 'rock.mossy', 'rock.spire', 'rock.cliff', 'rock.cliffFace', 'rock.plateau', 'rock.pillar', 'rock.arch', 'rock.bluff', 'rock.seastack', 'rock.cluster']) {
    for (const level of [0, 1, 2]) {
      const m = assetLod(name, { seed: 2 }, level);
      assert.equal(openEdges(m), 0, `${name} level ${level}`);
      if (level) assert.ok(m.stats().tris < assetLod(name, { seed: 2 }, level - 1).stats().tris * 0.6);
    }
  }
});

test('rocks are deterministic per seed and vary between seeds', () => {
  const dump = (seed) => {
    const m = buildAsset('rock.cliff', { seed });
    return m.verts().slice(0, 60).map((v) => `${v.p.x.toFixed(5)},${v.p.y.toFixed(5)},${v.col.getHexString()}`).join(' ');
  };
  const a = dump(5);
  releaseAssetCaches();
  assert.equal(dump(5), a);
  assert.notEqual(dump(6), a);
});

test('stone colours are light and barely saturated; grass can be switched off', () => {
  for (const name of ['rock.boulder', 'rock.cliffFace', 'rock.bluff']) {
    const m = buildAsset(name, { seed: 1, grassAmount: 0, lichenAmount: 0 });
    let v = 0, s = 0, n = 0;
    for (const vert of m.verts()) {
      const c = vert.col.clone().convertLinearToSRGB();
      const max = Math.max(c.r, c.g, c.b), min = Math.min(c.r, c.g, c.b);
      v += max; s += max ? (max - min) / max : 0; n++;
    }
    assert.ok(v / n > 0.42 && v / n < 0.82, `${name} mean value ${(v / n).toFixed(2)}`);
    assert.ok(s / n < 0.24, `${name} mean saturation ${(s / n).toFixed(2)}`);
  }
  assert.equal(new Set(buildAsset('rock.cliffFace', { seed: 1, grassAmount: 0 }).faces.map((f) => f.mat)).size, 1);
});

test('pebbles cast no shadow and the plateau keeps its walking level', () => {
  const pebbles = buildAsset('rock.pebbles', { seed: 1 });
  assert.ok(pebbles.faces.every((f) => pebbles.materials[f.mat].castShadow === false));
  const top = buildAsset('rock.plateau', { seed: 2, height: 3 }).bounds().max.y;
  assert.ok(Math.abs(top - 3) < 0.12, `plateau top ${top}`);
});
