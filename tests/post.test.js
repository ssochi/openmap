// The post pipeline's frame graph, on a renderer that only records what is drawn where.
import test from 'node:test';
import assert from 'node:assert/strict';
import { HalfFloatType, PerspectiveCamera, RGFormat, Scene, UnsignedByteType, UnsignedInt101111Type, Vector2, Vector3 } from 'three';
import { createPost, MIN_PIXEL_RATIO, postPixelRatio, QUALITY } from '../src/render/post.js';

function setup({ extensions, ...options } = {}, w = 1280, h = 720, sun = new Vector3(0, 0.3, -1).normalize()) {
  const draws = [];
  let rt = null;
  const scene = new Scene();
  const renderer = {
    autoClear: true, capabilities: { maxSamples: 8 }, info: { render: { calls: 0, triangles: 0 } },
    ...(extensions && { extensions: { has: (name) => extensions.includes(name) } }),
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

test('medium: no mask, depth texture, stencil or large MSAA target; 7 passes, FXAA inside the composite', () => {
  const { post, frame } = setup({ quality: 'medium' });
  post.setMask([{}]);
  frame();
  assert.deepEqual(post.passes, ['scene', 'bloomPre', 'bloomDown1', 'bloomDown2', 'bloomUp2', 'bloomUp1', 'composite']);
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

test('pixel ratio: at most the device, the level and its pixel budget allow', () => {
  const sizes = [[390, 844, 3], [1280, 720, 1], [1512, 860, 2], [1920, 1080, 1], [2560, 1440, 2], [3840, 2160, 1], [3840, 2160, 2]];
  for (const [name, q] of Object.entries(QUALITY)) for (const [w, h, device] of sizes) {
    const ratio = postPixelRatio(name, w, h, device), pixels = w * h * ratio * ratio;
    assert.ok(ratio <= device && ratio <= q.pixelRatio, `${name} ${w}x${h}`);
    assert.ok(pixels <= q.maxPixels * 1.001 || ratio === MIN_PIXEL_RATIO, `${name} ${w}x${h}: ${pixels}`);
    // Nothing is given away: one of the limits is reached.
    assert.ok(ratio === device || ratio === q.pixelRatio || ratio === MIN_PIXEL_RATIO || pixels > q.maxPixels * 0.98, `${name} ${w}x${h}@${device}: ${ratio}`);
  }
  // A 14 inch laptop screen: 5.2 MP on a device ratio of 2, 4 MP at high, 2.6 MP at medium.
  assert.ok(1512 * 860 * postPixelRatio('high', 1512, 860, 2) ** 2 < 4.01e6);
  assert.ok(1512 * 860 * postPixelRatio('medium', 1512, 860, 2) ** 2 < 2.61e6);
  assert.equal(postPixelRatio('high', 1280, 720, 1), 1);
});

test('MSAA only within its own pixel limit', () => {
  const samples = (quality, w, h) => setup({ quality }, w, h).post.sceneTarget.samples;
  assert.equal(samples('high', 1920, 1080), 4);
  assert.equal(samples('high', 2650, 1500), 0);
  assert.equal(samples('ultra', 3840, 2160), 4);
});

test('targets: 32 bits a pixel where the alpha is not read, when the device can render to it', () => {
  const extensions = ['EXT_color_buffer_float'];
  const type = (o) => setup({ quality: 'medium', ...o }).post.sceneTarget.texture.type;
  assert.equal(type({ extensions }), UnsignedInt101111Type);
  assert.equal(type({ extensions: [] }), HalfFloatType);
  assert.equal(type({ extensions, quality: 'high' }), HalfFloatType); // the mask lives in the alpha
  const { frame } = setup({ quality: 'high', extensions });
  const formats = frame().filter((d) => d.rt && !d.scene).map((d) => d.rt.texture);
  assert.ok(formats.some((t) => t.type === UnsignedInt101111Type) && formats.some((t) => t.format === RGFormat));
});
