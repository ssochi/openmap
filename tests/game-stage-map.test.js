// Fights on the real map: wherever a wild yaoguai lives there is room, and nothing stands in front of the lens.
import test from 'node:test';
import assert from 'node:assert/strict';
import { WorldMap } from '../src/world/WorldMap.js';
import build, { config } from '../maps/yunjiao.js';
import { COLLIDERS } from '../src/game/data/places.js';
import { createGround } from '../src/game/field/ground.js';
import { WildSim } from '../src/game/field/wildSim.js';
import { covers, findPlace, hides, stations } from '../src/game/battle/place.js';
import { BattleStage } from '../src/game/battle/stage.js';

test('every home of a wild one: a circle fits and the fighters are in plain view, on both kinds of screen', async () => {
  const map = new WorldMap(config);
  await build(map);
  const ground = createGround(map), soft = hides(covers(map.scatterer.instances)), sim = new WildSim({ ground, bodyRadius: () => 0.35, temper: () => 'curious' });
  assert.ok(sim.posts.length > 50);
  for (const kind of ['fight', 'win', 'lost']) for (const aspect of [16 / 9, 390 / 844]) {
    let bad = 0;
    for (const p of sim.posts) {
      const place = (p.place ??= findPlace(ground, { x: p.x, z: p.z, toward: [Math.sin(p.x), Math.cos(p.x)], boxes: COLLIDERS, soft })), s = stations(ground, place);
      const body = (home, h, r) => ({ home, h, r, actor: { anim: 'idle' } });
      const stage = Object.assign(Object.create(BattleStage.prototype), { me: body(s.me, 0.9, 0.35), foe: body(s.foe, 0.7, 0.35), hero: body(s.hero, 1.55, 0.3), axis: place.axis, side: s.side, soft, game: { camera: { aspect }, ground, mobile: false } });
      assert.equal(place.forced, false, `no room at ${p.x}, ${p.z}`);
      if (stage.compose(kind).clear < 0.95) bad++;
    }
    assert.ok(bad <= sim.posts.length * 0.05, `${kind}, ${aspect.toFixed(2)}: ${bad} of ${sim.posts.length} blocked`);
  }
});
