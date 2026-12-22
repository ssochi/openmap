// Fights on the real map: wherever a wild yaoguai lives there is room, and nothing stands in front of the lens.
import test from 'node:test';
import assert from 'node:assert/strict';
import { WorldMap } from '../src/world/WorldMap.js';
import build, { config } from '../maps/yunjiao.js';
import { COLLIDERS } from '../src/game/data/places.js';
import { createGround } from '../src/game/field/ground.js';
import { WildSim } from '../src/game/field/wildSim.js';
import { covers, elbowRoom, findPlace, hides, inPicture, inTheWay, pickView, stations } from '../src/game/battle/place.js';
import { BattleStage } from '../src/game/battle/stage.js';

test('every home of a wild one: a circle fits and the fighters are in plain view, on both kinds of screen', async () => {
  const map = new WorldMap(config);
  await build(map);
  const ground = createGround(map), soft = hides(covers(map.scatterer.instances)), sim = new WildSim({ ground, bodyRadius: () => 0.35, temper: () => 'curious' });
  assert.ok(sim.posts.length > 50);
  for (const kind of ['fight', 'win', 'lost']) for (const aspect of [16 / 9, 390 / 844]) {
    let bad = 0, near = 0, hidden = 0;
    for (const p of sim.posts) {
      const place = (p.place ??= findPlace(ground, { x: p.x, z: p.z, toward: [Math.sin(p.x), Math.cos(p.x)], boxes: COLLIDERS, soft })), s = stations(ground, place);
      const body = (home, h, r) => ({ home, h, r, actor: { anim: 'idle' } });
      const stage = Object.assign(Object.create(BattleStage.prototype), { me: body(s.me, 0.9, 0.35), foe: body(s.foe, 0.7, 0.35), hero: body(s.hero, 1.55, 0.3), axis: place.axis, side: s.side, soft, at: place, bodies: [], away: new Set(), game: { camera: { aspect }, ground, mobile: false, actors: { list: [] } } });
      assert.equal(place.forced, false, `no room at ${p.x}, ${p.z}`);
      const view = stage.compose(kind);
      if (view.clear < 0.9) bad++;
      // The hero stands in nobody's way; and whoever comes to watch, right where the lens was, is seen past or left out.
      const stars = kind === 'fight' ? [stage.me, stage.foe].map((b) => ({ x: b.home.x, z: b.home.z, r: b.r })) : [], spread = Math.tan(((aspect < 1 ? 39 : 29) * Math.PI) / 360) * aspect;
      if (kind === 'fight') { near++; if (inTheWay(view, stars, [{ x: s.hero.x, z: s.hero.z, r: 0.3 }], spread).length) hidden++; }
      if (kind === 'fight' && aspect > 1) { const [x, y] = inPicture(view, [s.foe.x, ground.heightAt(s.foe.x, s.foe.z) + 0.7, s.foe.z], spread / aspect, aspect); assert.ok(!(x < -0.3 && y > 0.4), `the foe stands behind its plate: ${x.toFixed(2)}, ${y.toFixed(2)}`); }
      const k = 0.55, aunt = { visible: true, fade: 1, scale: 1, def: { radius: 0.3 }, x: view.from[0] + (s.foe.x - view.from[0]) * k, z: view.from[2] + (s.foe.z - view.from[2]) * k };
      stage.game.actors.list = [aunt];
      const past = stage.compose(kind);
      assert.ok(past.hide.includes(aunt) || !inTheWay(past, stars, [{ x: aunt.x, z: aunt.z, r: 0.3 }], spread).length, 'an onlooker before the lens');
    }
    assert.ok(bad <= sim.posts.length * 0.05, `${kind}, ${aspect.toFixed(2)}: ${bad} of ${sim.posts.length} blocked`);
    assert.ok(hidden <= near * 0.03, `${aspect.toFixed(2)}: the hero stands before the lens in ${hidden} of ${near}`);
  }
  // The story's fight among bamboo: from the first view both fighters are seen, yet a stem beside the lens fills a third of the picture.
  const spread = (Math.tan((29 * Math.PI) / 360) * 16) / 9, see = [[-84.57, ground.heightAt(-84.57, 155.88) + 0.45, 155.88], [-83.43, ground.heightAt(-83.43, 160.12) + 0.8, 160.12]];
  const beside = { from: [-80.75, 21.56, 147.46], at: [-84.31, 19.62, 157.85] }, open = { from: [-87.93, 20.47, 152.89], at: [-83.76, 19.35, 157.68] };
  assert.ok(elbowRoom(ground, soft, beside, spread) < 0.8);
  assert.equal(elbowRoom(ground, soft, open, spread), 1);
  assert.deepEqual(pickView(ground, [beside, open], see, soft, spread).at, open.at);
});
