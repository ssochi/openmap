// The post pipeline's frame graph, on a renderer that only records what is drawn where.
import test from 'node:test';
import assert from 'node:assert/strict';
import { HalfFloatType, PerspectiveCamera, Scene, UnsignedByteType, Vector2, Vector3 } from 'three';
import { createPost } from '../src/render/post.js';

function setup(options = {}, w = 1280, h = 720, sun = new Vector3(0, 0.3, -1).normalize()) {
  const draws = [];
  let rt = null;
  const scene = new Scene();
  const renderer = {
    autoClear: true, capabilities: { maxSamples: 8 }, info: { render: { calls: 0, triangles: 0 } },
    getContext: () => ({}), getPixelRatio: () => 1, getSize: (v) => (v || new Vector2()).set(w, h),
    setRenderTarget: (t) => { rt = t; },
    render: (what) => {
      const kids = what === scene ? scene.children.length : 0;
      renderer.info.render.calls += what === scene ? 10 + kids : 1;
      renderer.info.render.triangles += what === scene ? 1000 + kids : 1;
      draws.push({ scene: what === scene, rt, kids });
    },
  };
  const post = createPost(renderer, scene, new PerspectiveCamera(60, w / h, 0.1, 2000), { getSunDir: () => sun, ...options });
  const frame = () => { draws.length = 0; post.render(0); return draws; };
  return { post, scene, frame, draws };
}

test('medium: no mask, depth texture, stencil or large MSAA target; 7 passes', () => {
  const { post, frame } = setup({ quality: 'medium' });
  post.setMask([{}]);
  frame();
  assert.deepEqual(post.passes, ['scene', 'bloomPre', 'bloomDown1', 'bloomDown2', 'bloomUp2', 'bloomUp1', 'composite', 'fxaa']);
  const rt = post.sceneTarget;
  assert.equal(rt.depthTexture, null);
  assert.equal(rt.stencilBuffer, false);
  assert.equal(rt.resolveDepthBuffer, false);
  assert.equal(rt.samples, 0);
  assert.equal(rt.texture.type, HalfFloatType);
  assert.equal(setup({ quality: 'medium' }, 640, 360).post.sceneTarget.samples, 4); // small frames keep MSAA
  assert.equal(setup({ quality: 'medium', msaa: 4 }).post.sceneTarget.samples, 4); // asked for explicitly
});

test('high: the mask is drawn inside the scene render and leaves no trace in the scene', () => {
  const { post, scene, frame } = setup({ quality: 'high' });
  post.setMask([{}, {}]);
  const added = [];
  scene.addEventListener('childadded', () => added.push(1));
  const draws = frame();
  const onScene = draws.filter((d) => d.rt === post.sceneTarget);
  assert.equal(onScene.length, 1); // one MSAA resolve
  assert.equal(onScene[0].kids, 2);
  assert.equal(scene.children.length, 0);
  assert.equal(added.length, 0);
  assert.equal(post.stats.sceneCalls, 10); // the quads are not counted as scene draws
  assert.equal(post.stats.sceneTriangles, 1000);
  assert.ok(post.sceneTarget.depthTexture && post.sceneTarget.stencilBuffer);
  assert.ok(post.passes.includes('shafts') && post.passes.length <= 13, post.passes.join());
});

test('targets survive settings that do not change them, stats and grade allocate nothing', () => {
  const { post, frame } = setup({ quality: 'high' });
  const rt = post.sceneTarget, stats = post.stats;
  post.set({ outline: 0.3 }).setSize(1280, 720);
  assert.equal(post.sceneTarget, rt);
  frame();
  assert.equal(post.stats, stats);
  post.set({ ao: 0, outline: 0, shafts: 0 });
  assert.notEqual(post.sceneTarget, rt);
  assert.equal(post.sceneTarget.depthTexture, null);
});

test('8-bit scene target only when nothing reads values above 1', () => {
  assert.equal(setup({ quality: 'gallery' }).post.sceneTarget.texture.type, HalfFloatType); // the tone curve does
  assert.equal(setup({ quality: 'gallery', grade: false }).post.sceneTarget.texture.type, UnsignedByteType);
});

test('low draws the scene straight to the canvas', () => {
  const { post, frame } = setup({ quality: 'low' });
  const draws = frame();
  assert.deepEqual([draws.length, draws[0].rt, post.sceneTarget, post.stats.passes], [1, null, null, 0]);
});
