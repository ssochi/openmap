// The explorer's packaging helpers (tools/artifact-thumbs.mjs) and the particle size that follows the render scale.
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, rmSync, utimesSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { PerspectiveCamera } from 'three';
import { AmbientParticles } from '../src/render/particles.js';
import { markThumb, staleThumbs, thumbStamp } from '../tools/artifact-thumbs.mjs';

test('stale thumbnails: a changed map or renderer is noticed, a new file time is not', () => {
  const repo = mkdtempSync(join(tmpdir(), 'openmap-thumbs-'));
  try {
    for (const dir of ['maps', 'src/modeler', 'src/assets', 'src/world', 'src/render/post', 'thumbs']) mkdirSync(join(repo, dir), { recursive: true });
    const put = (path, text) => writeFileSync(join(repo, path), text);
    put('maps/a.js', '1'); put('maps/b.js', '1'); put('src/render/post/x.js', '1');
    for (const id of ['a', 'b']) put(`thumbs/${id}.jpg`, 'x');
    const dir = join(repo, 'thumbs'), stale = () => staleThumbs(repo, dir, ['a', 'b', 'c']).join();
    assert.equal(stale(), 'a,b', 'made before there were stamps; c has no picture at all');
    for (const id of ['a', 'b']) markThumb(dir, id, thumbStamp(repo, id));
    assert.equal(stale(), '');
    utimesSync(join(repo, 'maps/a.js'), 1e9, 1e9);
    assert.equal(stale(), '');
    put('maps/a.js', '2');
    assert.equal(stale(), 'a');
    put('src/render/post/x.js', '2');
    assert.equal(stale(), 'a,b');
  } finally {
    rmSync(repo, { recursive: true, force: true });
  }
});

test('particles keep their size on screen at every render scale and pixel ratio', () => {
  const p = new AmbientParticles({ kind: 'motes' });
  const camera = new PerspectiveCamera(60, 1, 0.1, 100);
  // Share of the picture's height that one metre at one metre and the largest particle take.
  const share = (height, target = null) => {
    p.update(camera, 0);
    p.object.onBeforeRender({ getRenderTarget: () => target, getDrawingBufferSize: (v) => v.set(100, height) }, null, camera);
    const h = target?.height ?? height;
    return [p.uniforms.uPixelScale.value / h, p.uniforms.uMaxPixels.value / h];
  };
  const one = share(800);
  assert.ok(Math.abs(p.uniforms.uMaxPixels.value - 28) < 1e-9 && Math.abs(one[0] - 0.866) < 1e-3);
  for (const other of [share(560), share(1000), share(800, { height: 1600 })]) other.forEach((v, i) => assert.ok(Math.abs(v - one[i]) < 1e-9));
  p.dispose();
});
