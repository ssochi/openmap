// What happens in every step of chapter one. A step is a function of the story (story.js): it sets the stage, waits,
// plays its scenes and ends with s.next(). It must be able to begin again from the flags alone: that is how a saved
// game goes on. What it says is in data/lines.js.
import { BRIDGE, HALL, SPOTS, STEPS as STAIRS, inTown } from '../data/places.js';
import { SCENES, SULKING, WORDS } from '../data/lines.js';
import { DEALS, PAPER, SULK, SULKERS } from '../data/story.js';
import { YAO } from '../data/yao.js';

/** Metres along a polyline [x, z, …] of the point nearest to (x, z). */
function along(line, x, z) {
  let best = Infinity, at = 0, sum = 0;
  for (let i = 1; i < line.length; i++) {
    const [ax, az] = line[i - 1], [bx, bz] = line[i], dx = bx - ax, dz = bz - az, l = Math.hypot(dx, dz), t = Math.min(1, Math.max(0, ((x - ax) * dx + (z - az) * dz) / (l * l)));
    const d = Math.hypot(ax + dx * t - x, az + dz * t - z);
    if (d < best) { best = d; at = sum + t * l; }
    sum += l;
  }
  return at;
}

const place = (key, ui) => ui.banner(...WORDS.places[key]);

/** A yaoguai waits by the stairs; who walks past it is followed. Resolves in a scene, face to face. */
async function ambush(s, id, spot) {
  const { game } = s, w = s.extra(id, spot.x, spot.z, { yaw: 0.6, anim: 'eat' }), mark = along(STAIRS, spot.x, spot.z);
  s.aim(spot, 0.9);
  await s.until(() => s.near(spot, 6) || along(STAIRS, game.player.x, game.player.z) > mark + 12);
  const late = !s.near(spot, 6), { player: p } = game;
  if (late) { w.x = p.x - Math.sin(p.yaw) * 5; w.z = p.z - Math.cos(p.yaw) * 5; w.y = game.ground.heightAt(w.x, w.z); }
  return { w, late };
}

/** The one of the chapter: calls out to the player, asks for a match, comes after whoever walks on without one. */
async function must(s, id, reach, late) {
  const over = () => !!s.flags[`duel_${id}`], done = () => over() && !s.flags[`again_${id}`];
  let hailed = !!s.flags[`hail_${id}`];
  const challenge = async (key) => {
    s.flags[`hail_${id}`] = hailed = true;
    return s.challenge(id, key ? SCENES[`${key}_${id}`] : null);
  };
  s.role(id, () => challenge(hailed ? null : 'hail'));
  s.aim(id);
  while (!done()) {
    await s.until(() => done() || late() || (!hailed && s.near(s.folk.get(id).actor, reach)));
    if (done()) break;
    const behind = late();
    await s.scene(async () => {
      s.frame(await s.overtake(id));
      if (!(await challenge(behind ? 'late' : 'hail')) && behind) await s.duel(id); // asked twice is enough
    });
  }
  s.role(id, null);
}

/** Lao Ni hands over what he has mended; `ahead`: he comes after the player, else the player spoke to him. */
async function wheels(s, kind, ahead) {
  const { game } = s, { player: p, audio, puffs } = game;
  const he = ahead ? await s.overtake('laoni') : s.folk.get('laoni').actor;
  if (ahead) s.frame(he);
  await s.say(SCENES[kind]);
  // Hero, Lao Ni, vehicle in a row, where there is room for it; seen from the side.
  const far = kind === 'moto' ? 2.1 : 1.6, line = Math.atan2(he.x - p.x, he.z - p.z), free = (a) => [0.6, 1.2].every((k) => game.ground.isOpen?.(he.x + Math.sin(a) * far * k, he.z + Math.cos(a) * far * k) ?? true);
  const way = line + ([0, 0.5, -0.5, 1, -1, 1.5, -1.5].find((a) => free(line + a)) ?? 0), x = he.x + Math.sin(way) * far, z = he.z + Math.cos(way) * far;
  s.look({ x: x * 0.6 + he.x * 0.4, y: he.y + 0.45, z: z * 0.6 + he.z * 0.4 }, { side: 4.3, up: 1.05, seconds: 0.6 });
  s.framed = he; s.framedAt = [he.x, he.z]; // the picture stays while he talks
  const [cx, , cz] = s.lens, right = (a) => (cx - x) * -Math.cos(a) + (cz - z) * Math.sin(a); // its right side, where the sidecar is, to the lens
  const it = s.extra(kind, x, z, { yaw: [way + Math.PI + 0.45, way + Math.PI - 0.45, way + 0.45, way - 0.45].sort((a, b) => right(b) - right(a))[0] });
  it.fold = 0;
  puffs?.pop?.(x, it.y + 0.2, z, kind === 'moto' ? 0.9 : 0.7);
  audio.sfx('ride-on', it);
  for (let k = 0; k <= 1; k += 0.1) { it.fold = k; await s.wait(0.03); }
  it.fold = 1;
  audio.sfx(kind === 'bike' ? 'bike-bell' : 'moto-horn', it);
  await s.say(SCENES[`${kind}Here`]);
  for (let k = 1; k >= 0; k -= 0.12) { it.fold = k; await s.wait(0.03); }
  puffs?.pop?.(x, it.y + 0.2, z, 0.5);
  audio.sfx('ride-off', it);
  s.drop(it);
  await s.say(SCENES[`${kind}Paper`]);
  s.award(kind);
}

export const PLAY = {
  // ------------------------------------------------------------------ down the mountain

  async start(s) {
    const { game } = s, { player, ui, audio, companion } = game, chu = s.folk.get('chu').actor;
    if (!s.party.length) s.join(s.make('zaobeng', 5), false);
    s.state.bag.paper = Math.max(s.state.bag.paper, 3);
    s.learn('hu', true); s.learn('lei', true);
    companion.visible = false;
    await s.scene(async () => {
      const { x, z } = player, y = player.y, far = [HALL.x, HALL.y + 6, HALL.z - 20], d = Math.hypot(far[0] - x, far[2] - z), ux = (far[0] - x) / d, uz = (far[2] - z) / d;
      s.face(far[0], far[2]);
      game.rig.shot({ from: [x - ux * 5 - uz * 2.4, y + 3.4, z - uz * 5 + ux * 2.4], at: far, fov: 46, seconds: 0 });
      await s.wait(0.05);
      await s.live(ui.fade(0, 0.8));
      place('temple', ui);
      const [back, aside] = game.rig.portrait ? [4.6, 0.75] : [3.2, 1.5];
      game.rig.shot({ from: [x - ux * back - uz * aside, y + 2.1, z - uz * back + ux * aside], at: [x + ux * 5, y + 0.9, z + uz * 5], fov: 48, seconds: 3.4 });
      await s.wait(2.9);
      s.hero('phone');
      await s.call(SCENES.call);
      const answer = await s.ask('call');
      if (answer === 0) { chu.faceTo(x, z); chu.play('phone'); s.frame(chu); await s.wait(0.5); }
      await s.call(answer === 0 ? SCENES.callBehind : SCENES.callYes);
      s.hero('idle');
      chu.play('idle');
      audio.sfx('bump', chu);
      // Out of the kitchen and to the hero's feet: the companion runs there by itself.
      companion.refresh?.();
      companion.visible = true;
      if (companion.actor) { const a = companion.actor; a.x = chu.x + (x - chu.x) * 0.15 + 1; a.z = chu.z + (z - chu.z) * 0.15; a.y = game.ground.heightAt(a.x, a.z); }
      s.face(chu.x, chu.z);
      const m = Math.hypot(chu.x - x, chu.z - z) || 1; // the lid stops in front of the hero: both of them, from the side
      s.look({ x: x + ((chu.x - x) / m) * 0.75, y: y + 0.72, z: z + ((chu.z - z) / m) * 0.75 }, { side: 3.3, up: 1, seconds: 0.7 });
      await s.say(SCENES.stove);
      companion.actor?.play('happy', { duration: 1.2 });
      audio.sfx('caught', player);
      await s.say(SCENES.stoveAfter);
      s.face(far[0], far[2]);
      ui.toast((game.isTouch ? WORDS.touch : WORDS.keys)[0], { seconds: 6 });
      ui.toast((game.isTouch ? WORDS.touch : WORDS.keys)[1], { seconds: 6 });
    }, 'cut');
    s.next('firstFight');
  },

  async firstFight(s) {
    const { w, late } = await ambush(s, 'weishan', SPOTS.firstFight);
    await s.scene(async () => {
      w.play('alert'); s.game.audio.sfx('alert', w);
      s.frame(w);
      await s.say(late ? SCENES.thiefLate : SCENES.thief);
      while ((await s.fight({ kind: 'wild', foe: { name: YAO.weishan.name, team: [s.make('weishan', 3)] }, actor: w, canFlee: false, canCatch: false, tutorial: 'fight' })).outcome !== 'win') { s.heal(); s.revive(w); await s.call(SCENES.again); }
      s.drop(w);
      s.hero('idle');
      await s.say(SCENES.thiefWon);
    });
    s.next('firstPact', 'peanuts');
  },

  async firstPact(s) {
    const wood = () => s.party.some((y) => y.id === 'weishan');
    if (!wood()) {
      s.heal();
      const { w } = await ambush(s, 'weishan', SPOTS.firstPact);
      await s.scene(async () => {
        s.hero('phone');
        await s.call(SCENES.pact);
        s.hero('idle');
        w.play('alert');
        s.frame(w);
        await s.say(SCENES.pactMeet);
        const foe = s.make('weishan', 4);
        for (;;) {
          const { outcome } = await s.fight({ kind: 'wild', foe: { name: YAO.weishan.name, team: [foe] }, actor: w, sure: true, canFlee: false, tutorial: 'pact' });
          if (outcome === 'caught') break;
          s.heal();
          if (outcome === 'win') { // beaten instead of asked: it comes by itself, this one is never lost
            await s.say(SCENES.pactWon);
            s.game.audio.sfx('caught', s.game.player);
            s.join(s.make('weishan', 4));
            break;
          }
          s.revive(w);
          await s.call(SCENES.again);
        }
        s.drop(w);
        s.hero('phone');
        await s.call(SCENES.pactDone);
        s.hero('idle');
      });
    }
    s.next('bridge', 'pine');
  },

  async bridge(s) {
    const { player } = s.game;
    await must(s, 'dingxiaohe', 7, () => inTown(player.x, player.z) && player.z > BRIDGE.z + 6);
    s.next('parcel', 'pavilion');
  },

  // ------------------------------------------------------------------ the town

  async parcel(s) {
    const { game } = s, { ui, audio, player } = game;
    s.role('xiaoyu', async () => {
      const boxer = s.folk.get('qingji').actor;
      await s.say(SCENES.parcel);
      const side = player.yaw + 0.75, x = player.x + Math.sin(side) * 1.7, z = player.z + Math.cos(side) * 1.7;
      s.folk.get('qingji').away = true;
      await Promise.race([s.live(s.folk.go(boxer, x, z, 3.2)), s.wait(1.6)]);
      s.folk.stop(boxer);
      boxer.faceTo(player.x, player.z);
      await s.say(SCENES.parcelBox);
      boxer.play('happy', { duration: 1.2 });
      audio.sfx('caught', player);
      s.flags.licence = true;
      s.state.bag.paper += PAPER.parcel;
      ui.toast(WORDS.licence, { kind: 'good' });
      ui.toast(s.fill(WORDS.paper, { n: PAPER.parcel }), { kind: 'item' });
      await s.say(SCENES.parcelOpen);
      s.folk.walkHome('qingji');
    });
    s.aim('xiaoyu');
    // On the way to the parcel Lao Ni has something: whoever hurries past his shop is called back.
    if (!s.flags.bike) {
      const ni = s.folk.get('laoni').actor, left = () => s.step !== 'parcel' || !!s.flags.bike;
      let been = false; // in the town; who leaves it on another side has missed him as well
      const out = () => { const here = inTown(player.x, player.z); been ||= here && player.z > 0; return been && !here; };
      s.role('laoni', () => wheels(s, 'bike', false));
      s.until(() => left() || s.flags.licence || s.near(ni, 9) || out() || (inTown(player.x, player.z) && player.x < ni.x + 6)).then(() => { if (!left() && !s.flags.licence) return s.scene(() => wheels(s, 'bike', true)); return undefined; }).then(() => s.role('laoni', null)).catch((e) => s.trouble(e));
    }
    if (!inTown(player.x, player.z)) { await s.until(() => s.flags.licence || inTown(player.x, player.z)); s.note('town'); game.setHour(Math.max(game.hour, 11.5), 16); }
    await s.until(() => s.flags.licence);
    s.next('radio', 'licence');
  },

  async radio(s) {
    s.role('laoni', async () => {
      const { audio, player } = s.game;
      if (!s.flags.bike) await wheels(s, 'bike', false);
      await s.say(SCENES.radio);
      s.buzz(0.5);
      await s.wait(0.7);
      await s.say(SCENES.radioHum);
      audio.sfx('ui-ok', player);
      s.flags.radio = true;
    });
    s.aim('laoni');
    await s.until(() => s.flags.radio);
    s.next('bamboo', 'radio');
  },

  // ------------------------------------------------------------------ the hum

  async bamboo(s) {
    const { game } = s, { audio, ui, player, ground } = game, box = SPOTS.repeller, yard = SPOTS.bambooClearing;
    const to = Math.atan2(yard.x - box.x, yard.z - box.z), sulk = () => SULKERS.map((id, i) => { const a = to + (i - 1) * 0.72, x = box.x + Math.sin(a) * 2.5, z = box.z + Math.cos(a) * 2.5; return s.extra(id, x, z, { yaw: a, mood: 'angry', anim: i === 1 ? 'down' : 'idle' }); });
    let three = sulk();
    s.humming = true;
    s.aim(null);
    let first = !s.flags.humMet;
    while (!s.flags.deal) {
      await s.until(() => s.near(yard, first ? yard.radius : 6) || s.near(box, 6));
      await s.scene(async () => {
        const aunt = s.folk.put('luoshen', yard.x + Math.sin(to) * 7, yard.z + Math.cos(to) * 7, to + Math.PI);
        const mid = { x: (box.x + yard.x) / 2, y: ground.heightAt(box.x, box.z) + 0.9, z: (box.z + yard.z) / 2 };
        s.lawn = { x: (box.x * 2 + yard.x) / 3, z: (box.z * 2 + yard.z) / 3, r: 4.6 };
        s.humming = false;
        s.buzz(0.85);
        if (first) {
          s.look({ x: box.x + Math.sin(to) * 1.2, y: ground.heightAt(box.x, box.z) + 0.85, z: box.z + Math.cos(to) * 1.2 }, { from: [box.x + Math.sin(to + 0.45) * 6.2, 2.7, box.z + Math.cos(to + 0.45) * 6.2], seconds: 1.4 });
          await s.wait(1.2);
          await s.say(SCENES.hum);
          await Promise.race([s.live(s.folk.go(aunt, player.x + (box.x - player.x) * 0.25 + Math.cos(to) * 1.6, player.z + (box.z - player.z) * 0.25 - Math.sin(to) * 1.6, 3.4)), s.wait(3)]);
          s.folk.stop(aunt);
          s.face(aunt.x, aunt.z); aunt.faceTo(player.x, player.z);
          s.frame(aunt);
          await s.say(SCENES.humMeet);
          await s.say((await s.ask('humWhy')) === 0 ? SCENES.humAsk : SCENES.humSleep);
          s.look({ x: box.x + Math.sin(to) * 2.3, y: mid.y - 0.35, z: box.z + Math.cos(to) * 2.3 }, { from: [box.x + Math.sin(to - 0.12) * 6.4, 1.9, box.z + Math.cos(to - 0.12) * 6.4], seconds: 0.8 });
          for (const a of three) { a.faceTo(player.x, player.z); a.play('alert'); }
          audio.sfx('alert', three[1]);
          await s.say(SCENES.humAngry);
          s.flags.humMet = true;
          first = false;
        } else { aunt.x = player.x + Math.cos(to) * 1.6; aunt.z = player.z - Math.sin(to) * 1.6; aunt.y = ground.heightAt(aunt.x, aunt.z); await s.say(SCENES.humAgain); }
        const { outcome } = await s.fight({
          kind: 'wild', foe: { name: SULKING, team: SULK.map(([id, level]) => s.make(id, level)) }, actor: three[0], canFlee: false, canCatch: false,
          place: { x: yard.x, z: yard.z, radius: Math.min(6, yard.radius - 1), axis: axis(player, box) },
        });
        for (const a of three) s.drop(a);
        three = sulk();
        if (outcome !== 'win') { await s.wake(); s.humming = true; return; }
        for (const a of three) { a.mood = 'calm'; a.faceTo(aunt.x, aunt.z); a.play('down'); }
        s.folk.put('luoshen', mid.x - Math.cos(to) * 1.5 + Math.sin(to) * 0.8, mid.z + Math.sin(to) * 1.5 + Math.cos(to) * 0.8, to + Math.PI);
        s.face(aunt.x, aunt.z); aunt.faceTo(player.x, player.z);
        s.buzz(0.6);
        s.look(mid, { from: [yard.x + Math.sin(to) * 2.6 + Math.cos(to) * 3.4, 2.5, yard.z + Math.cos(to) * 2.6 - Math.sin(to) * 3.4], seconds: 0.8 });
        await s.say(SCENES.humOver);
        const deal = DEALS[await s.ask('deal')] ?? 'song';
        for (const a of three) { a.mood = 'happy'; a.play('happy', { duration: 1.4 }); }
        audio.sfx('levelup', three[1]);
        await s.say(SCENES[`deal_${deal}`]);
        s.flags.deal = deal;
        s.buzz(0);
        game.wild.calm?.('bamboo');
        game.setHour(16.2, 7); // the light grows warm as the hum stops
        s.frame(aunt);
        await s.say(SCENES.humThanks);
        s.learn('ding');
        audio.sfx('stamp', player);
        ui.toast(WORDS.ding, { kind: 'good' });
        s.hero('think');
        await s.say(SCENES.tune);
        await s.tune(1);
        await s.say(SCENES.tuneEnd);
        s.hero('idle');
        for (const a of three) { a.play('idle'); s.folk.go(a, box.x + (a.x - box.x) * 5, box.z + (a.z - box.z) * 5, 2.4).then(() => s.vanish(a)); }
      }, 'cut');
    }
    s.humming = false;
    s.showDeal();
    s.next('explore', 'tune');
  },

  async explore(s) {
    const { player } = s.game;
    if (!s.flags.moto) { // it can be heard before it is seen
      s.aim(null);
      const from = s.state.time;
      await s.until(() => !s.near(SPOTS.bambooClearing, 13) || s.state.time > from + 7 || s.party.length + s.state.home.length >= 3);
      s.game.audio.sfx('moto-horn', player);
      await s.scene(() => wheels(s, 'moto', true));
      s.touch(true);
    }
    if (!s.flags.three) {
      s.aim(null);
      await s.until(() => s.party.length + s.state.home.length >= 3);
      s.flags.three = true;
      s.note('three');
      s.touch(true);
    }
    await must(s, 'luxiaoman', 7, () => Math.hypot(player.x - HALL.gate.x, player.z - HALL.gate.z) < 8 || Math.hypot(player.x - HALL.x, player.z - HALL.z) < 18);
    const she = s.folk.get('luxiaoman');
    if (s.near(she.actor, 12)) { she.away = true; s.folk.go(she.actor, she.actor.x - 14, she.actor.z + 1, 2.2).then(() => { if (s.step === 'hall') s.folk.home('luxiaoman'); }); }
    s.next('hall');
  },

  // ------------------------------------------------------------------ the hall

  async hall(s) {
    const { game } = s, { ui, player } = game, { flags, yards } = s;
    const inside = () => Math.abs(player.x - HALL.x) < HALL.w / 2 && player.z < HALL.gate.z + 2 && player.z > HALL.z - HALL.d / 2;
    yards.open = !!flags.hallMet;
    s.aim({ x: HALL.gate.x, z: HALL.gate.z }, 3.2);
    if (!flags.hallMet) {
      await s.until(inside);
      await s.scene(async () => {
        place('hall', ui);
        game.rig.shot({ from: [HALL.x + 1.5, HALL.y + 4.6, HALL.gate.z - 2], at: [HALL.x, HALL.y + 2.4, HALL.z - 4], fov: game.rig.portrait ? 62 : 46, seconds: 1.6 });
        await s.wait(1.8);
        s.frame(await s.overtake('gaoliang'));
        await s.say(SCENES.hall);
        flags.hallMet = true;
      });
      s.note('hall');
      yards.open = true;
      game.setHour(18, 60);
    }
    const teach = async (yard, lines) => {
      if (flags[`taught_${yard}`]) return;
      s.aim(yard === 'west' ? { x: HALL.west.x, z: HALL.west.z } : { x: HALL.east.x, z: HALL.east.z }, 2.6);
      await s.until(() => flags[yard]);
      await s.scene(async () => {
        const g = await s.overtake('gaoliang', 2.2);
        s.frame(g);
        await s.say(lines);
        flags[`taught_${yard}`] = true;
      });
    };
    // The yards may be done in any order; the explanation follows the one that is ready.
    while (!flags.taught_west || !flags.taught_east) {
      const next = !flags.taught_west && (flags.west || !flags.east || flags.taught_east) ? 'west' : 'east';
      if (!flags[next]) {
        s.aim(next === 'west' ? { x: HALL.west.x, z: HALL.west.z } : { x: HALL.east.x, z: HALL.east.z }, 2.6);
        await s.until(() => (flags.west && !flags.taught_west) || (flags.east && !flags.taught_east));
      }
      await teach(flags.west && !flags.taught_west ? 'west' : 'east', flags.west && !flags.taught_west ? SCENES.hallWest : SCENES.hallEast);
      s.touch(true);
    }
    yards.open = false;
    s.folk.home('gaoliang');
    await s.match('gaoliang');
    s.touch(true);
    await s.match('tiansui');
    s.next('seal');
  },

  async seal(s) {
    const { game } = s, { ui, audio, player, rig } = game, { arena } = HALL;
    await s.scene(async () => {
      if (!s.near(arena, 7)) { await s.live(ui.fade(1, 0.3)); player.teleport(arena.x - 2, arena.z, Math.PI / 2); }
      s.stands();
      const t = s.folk.put('tiansui', arena.x + 0.6, arena.z, -Math.PI / 2);
      if (Math.hypot(player.x - t.x, player.z - t.z) > 3.2 || Math.hypot(player.x - t.x, player.z - t.z) < 1.2) player.teleport(t.x - 1.7, t.z, Math.PI / 2);
      s.face(t.x, t.z); t.faceTo(player.x, player.z);
      s.folk.busy = 'tiansui';
      s.frame(t, 0);
      await s.live(ui.fade(0, 0.3));
      await s.say(SCENES.seal);
      t.play('stamp', { duration: 1.4 });
      await s.wait(0.8);
      s.flags.mancang = true;
      if (!s.state.seals.includes('mancang')) s.state.seals.push('mancang');
      await s.live(ui.battle.result({ seal: { name: WORDS.seal, text: WORDS.sealText } }));
      s.learn('chun');
      s.folk.cheer(true);
      const g = s.folk.put('gaoliang', t.x + 1.4, t.z - 1.6, -Math.PI / 2);
      await s.say(SCENES.sealed.slice(0, 2));
      ui.toast(WORDS.chun, { kind: 'good' });
      s.folk.go(t, g.x + 0.9, g.z - 0.4, 3.4).then(() => t.faceTo(player.x, player.z));
      await s.say(SCENES.sealed.slice(2));
      await s.say(SCENES.silos);
      // Night falls, the lamps climb the silos.
      game.setHour(19.8, 5);
      s.lamps.set(true);
      const wide = rig.portrait ? 1.5 : 1, silos = [HALL.x, HALL.y + 8.4, HALL.z - 24], from = (x, h, z) => [HALL.x + x * wide, HALL.y + h, HALL.z + z * wide];
      rig.shot({ from: from(-42, 12.4, -56), at: silos, fov: 46, seconds: 0 });
      await s.wait(0.05); // a cut: the next move starts from there
      rig.shot({ from: from(-36, 9.4, -54), at: silos, fov: 42, seconds: 7 });
      for (let i = 0; i < 5; i++) { await s.wait(0.55); audio.sfx('ui-ok', { gain: 0.7, pitch: 0.8 + i * 0.12 }); }
      s.folk.cheer(true);
      audio.sfx('levelup');
      await s.wait(3);
      s.ripen('zaobeng', 8);
      if (!(await s.grow())) { s.frame(game.companion.actor ?? player.actor); await s.say(SCENES.notYet); }
      s.look({ x: player.x, y: player.y + 1.2, z: player.z }, { from: [player.x - 2.6, 1.9, player.z + 3.4], seconds: 1.2 });
      s.hero('phone');
      await s.call(SCENES.home);
      s.hero('idle');
      rig.shot({ from: from(-52, 18.4, 26), at: [HALL.x, HALL.y + 7, HALL.z - 20], fov: 46, seconds: 0 });
      await s.wait(0.05);
      rig.shot({ from: from(-44, 24.4, 40), at: [HALL.x, HALL.y + 5, HALL.z - 14], fov: 46, seconds: 14 });
      await s.tune(2);
      await s.say(SCENES.longer);
      s.look({ x: player.x, y: player.y + 1.2, z: player.z }, { from: [player.x - 2.6, 1.9, player.z + 3.4], seconds: 0 });
      s.hero('phone');
      await s.call(SCENES.end);
      s.hero('idle');
      s.flags.end = true;
      const last = [silos[0], silos[1] + (rig.portrait ? 0 : 6), silos[2]];
      rig.shot({ from: from(-40, 8.6, -60), at: last, fov: 46, seconds: 0 }); // the last picture: the lamps, and room in the sky for the words
      await s.wait(0.05);
      rig.shot({ from: from(-47, 12.4, -58), at: last, fov: 46, seconds: 9 });
      for (const [title, sub] of WORDS.credits) { ui.banner(title, sub); await s.wait(3.4); }
    }, 'cut');
    s.next('free', 'free');
  },

  async free(s) {
    const { flags } = s;
    s.aim(null);
    s.lamps.set(true, true);
    for (;;) { // whoever was too young on the evening of the seal grows up after a later match
      await s.until(() => s.ripe());
      await s.scene(() => s.grow(), 'cut');
      flags.grown = true;
    }
  },
};

const axis = (p, box) => { const x = box.x - p.x, z = box.z - p.z, l = Math.hypot(x, z) || 1; return [x / l, z / l]; };
