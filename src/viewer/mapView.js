// Map mode of the viewer: runs a map script from maps/ and shows the world.
import { Vector3 } from 'three';
import { WorldMap } from '../world/WorldMap.js';
import { MOBILE } from '../explore/perf.js';
import { MOBILE_SHADOWS } from '../render/shadows.js';

const maps = import.meta.glob('../../maps/*.js');

export async function showMap(ctx, name) {
  const loader = maps[`../../maps/${name}.js`];
  if (!loader) throw new Error(`No map "${name}". Available: ${Object.keys(maps).map((k) => k.split('/').pop().replace('.js', '')).join(', ')}`);
  const mod = await loader();
  const { scene, camera, controls, params, hud } = ctx;
  const t0 = performance.now();
  const map = new WorldMap(mod.config || {});
  await mod.default(map);
  if (params.has('preset')) map.environment({ preset: params.get('preset') });
  if (params.has('weather')) map.environment({ weather: params.get('weather') });
  if (params.has('particles')) map.environment({ particles: params.get('particles') });
  const top = params.get('view') === 'top';
  if (top) map.grass(false).environment({ fogNear: 1e5, fogFar: 2e5, shadowRange: map.size * 0.75 });
  if (params.has('shadow')) map.environment({ shadowRange: Number(params.get('shadow')) });
  if (ctx.mobile) { // as src/explore/main.js builds its 'mobile' level
    map.environment({ shadowMapSize: MOBILE_SHADOWS.mapSize });
  }
  const t1 = performance.now();
  const world = map.build(scene);
  // After the build: the authored light and colours belong to the map's own hour (as src/explore/main.js opens it).
  if (params.has('tod')) world.env.openAt(Number(params.get('tod')));
  if (ctx.mobile && !top) world.env.setShadowRange(world.env.shadowRange, Math.min(world.env.shadowFar, MOBILE.shadowFar));
  const t2 = performance.now();

  const size = map.size;
  const { max } = map.terrain.minMax();
  if (top) {
    // Near-orthographic bird's-eye view of the whole map (north = -Z = up).
    camera.fov = 20;
    camera.far = size * 12;
    const dist = (size * 0.56) / Math.tan((camera.fov * Math.PI) / 360);
    camera.position.set(0, dist, 0.01);
    controls.target.set(0, 0, 0);
    controls.maxPolarAngle = Math.PI;
  } else if (map.viewOptions) {
    camera.position.set(...map.viewOptions.position);
    controls.target.set(...map.viewOptions.target);
  } else {
    camera.position.set(size * 0.1, max + size * 0.12, size * 0.5);
    controls.target.set(0, 0, 0);
  }
  // The world keeps the camera above the ground itself, so the orbit may look up from below the target.
  if (!top) controls.maxPolarAngle = Math.PI * 0.97;
  camera.far = Math.max(camera.far, size * 8);
  camera.updateProjectionMatrix();
  controls.maxDistance = size * 6;

  // WASD / arrow keys walk the orbit target over the ground (Shift = run).
  const keys = new Set();
  addEventListener('keydown', (e) => keys.add(e.code));
  addEventListener('keyup', (e) => keys.delete(e.code));
  const fwd = new Vector3(), right = new Vector3(), move = new Vector3();
  const walk = (dt) => {
    const f = (keys.has('KeyW') || keys.has('ArrowUp') ? 1 : 0) - (keys.has('KeyS') || keys.has('ArrowDown') ? 1 : 0);
    const r = (keys.has('KeyD') || keys.has('ArrowRight') ? 1 : 0) - (keys.has('KeyA') || keys.has('ArrowLeft') ? 1 : 0);
    if (!f && !r) return;
    fwd.subVectors(controls.target, camera.position).setY(0).normalize();
    right.set(-fwd.z, 0, fwd.x);
    const speed = (keys.has('ShiftLeft') || keys.has('ShiftRight') ? 30 : 8) * Math.min(dt, 0.1);
    move.set(0, 0, 0).addScaledVector(fwd, f * speed).addScaledVector(right, r * speed);
    const tx = controls.target.x + move.x, tz = controls.target.z + move.z;
    if (!map.terrain.inBounds(tx, tz, 2)) return;
    const ground = Math.max(map.terrain.heightAt(tx, tz), map.waterLevelAt(tx, tz)) + 1.6;
    move.y = ground - controls.target.y;
    controls.target.add(move);
    camera.position.add(move);
  };

  let settled = false;
  ctx.update = (dt) => {
    walk(dt);
    if (params.has('shot') && !settled) { world.settle(camera); settled = true; } else world.update(camera, dt);
  };
  ctx.env = null; // the world drives the environment itself
  ctx.environment = world.env; // for the control panel / colour grade (setPreset, setTime, grade)
  ctx.world = world;
  // Grass and small plants have noisy depth: keep outlines off them and AO faint (see post.setMask).
  ctx.post?.setMask([world.grass?.material, world.grass?.near?.material, ...(map.scatterer.smallMaterials?.() ?? [])]);
  // The map's own post wishes; anything given in the URL wins.
  if (map.postOptions && ctx.post?.enabled) { // post.set() would switch the pipeline back on after ?post=0
    const wishes = Object.fromEntries(Object.entries(map.postOptions).filter(([k]) => !params.has(k)));
    ctx.post.set(wishes);
  }
  ctx.look = params.get('preset') || map.envOptions.preset || 'day';
  ctx.ready = () => !world.grass || world.grass.pending === 0;
  window.__world = world;
  window.__info = { ...world.info, buildMs: { script: Math.round(t1 - t0), scene: Math.round(t2 - t1) } };
  window.__map = map;
  hud.innerHTML = `<b>map: ${name}</b> &middot; ${size} m &middot; ${world.info.instances} objects<br/>drag to orbit &middot; wheel to zoom &middot; WASD to walk (Shift = run)`;
}
