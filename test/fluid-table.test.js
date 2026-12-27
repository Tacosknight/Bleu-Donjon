'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const Fog = require('../public/js/shared/fog-mask');
const { call, ok, refused, table, settle } = require('./support/table');
const known = (socket, x, y) => Fog.isKnown(socket.view.state.map.fog.tiles, x, y);
const received = (socket, event) => socket.received.filter(m => m.event === event).map(m => m.payload);
const rect = (x, y, w, h) => ({ type: 'rect', x, y, w, h });

test('le MJ révèle, masque à nouveau et trace un polygone ; les joueurs ne reçoivent que les tuiles modifiées', async t => {
  const { gm, ada, bob } = await table(t);
  await ok(gm, 'map:reset_fog');
  await ok(gm, 'map:reveal_fog', { area: rect(1500, 1000, 300, 300) });
  await settle(ada, bob);
  assert.equal(known(ada, 1600, 1100), true);
  assert.equal(known(bob, 1450, 1100), false);
  await ok(gm, 'map:hide_fog', { area: rect(1500, 1000, 150, 300) });
  await ok(gm, 'map:reveal_fog', { area: { type: 'polygon', points: [{ x: 640, y: 640 }, { x: 900, y: 640 }, { x: 640, y: 900 }] } });
  await settle(ada, bob);
  assert.equal(known(ada, 1550, 1100), false);
  assert.equal(known(ada, 1700, 1100), true);
  assert.equal(known(ada, 700, 700), true);
  assert.equal(known(ada, 880, 880), false);
  const fogPatch = ada.view.patches.at(-1).o.map.o;
  assert.deepEqual(Object.keys(fogPatch), ['fog']);
  assert.deepEqual(Object.keys(fogPatch.fog.o.tiles.o), ['2,2']);
  for (const event of ['map:reveal_fog', 'map:hide_fog']) {
    await refused(ada, event, { area: rect(0, 0, 100, 100) });
    await refused(gm, event, { area: { type: 'polygon', points: [] } });
  }
  await refused(ada, 'map:reset_fog');
});

test('un déplacement explore pour toute la table, mais pas pour un joueur absent', async t => {
  const { gm, ada, bob, hero, room } = await table(t);
  room.map.walls.push({ id: 'w', x1: 600, y1: -2000, x2: 600, y2: 4000, blocksLight: true, blocksMovement: true });
  await ok(gm, 'map:reset_fog');
  await ok(ada, 'map:move_token', { tokenId: hero.id, x: 300, y: 200 });
  await settle(gm, bob);
  assert.equal(known(bob, 500, 200), true);
  assert.equal(known(bob, 700, 200), false, 'derrière le mur');
  // Masqué par le MJ : le rester tant que le héros ne bouge pas.
  await ok(gm, 'map:hide_fog', { area: rect(0, 0, 2000, 2000) });
  await ok(gm, 'map:set_lighting_mode', { lightingMode: 'day' });
  await settle(bob);
  assert.equal(known(bob, 500, 200), false);
  ada.disconnect();
  await new Promise(resolve => setTimeout(resolve, 100));
  await ok(gm, 'map:move_token', { tokenId: hero.id, x: 250, y: 200 });
  await settle(bob);
  assert.equal(known(bob, 260, 200), false);
});

test('glisser en direct : vu par la table, jamais là où un joueur ne voit pas', async t => {
  const { gm, ada, bob, hero, room } = await table(t);
  const { token: orc } = await ok(gm, 'map:add_token', { token: { name: 'Orc', x: 400, y: 200 } });
  room.map.walls.push({ id: 'w', x1: 600, y1: -2000, x2: 600, y2: 4000, blocksLight: true, blocksMovement: true });
  const before = structuredClone(room.map.tokens);
  gm.emit('map:drag_token', { tokenId: orc.id, x: 450, y: 210 });
  gm.emit('map:drag_token', { tokenId: orc.id, x: 900, y: 210 });
  gm.emit('map:drag_token', { tokenId: orc.id, x: 'a', y: 210 });
  ada.emit('map:drag_token', { tokenId: orc.id, x: 1, y: 1 });
  await settle(gm, ada); await settle(gm, ada);
  const seen = received(ada, 'map:token_dragged');
  assert.deepEqual(seen, [{ tokenId: orc.id, x: 450, y: 210, by: 'MJ' }, { tokenId: orc.id, end: true }]);
  assert.deepEqual(received(gm, 'map:token_dragged'), []);
  assert.deepEqual(received(bob, 'map:token_dragged'), [], 'Bob n’a pas de pion : il ne voit pas l’orque');
  await ok(gm, 'map:update_token', { tokenId: orc.id, fields: { name: 'Orc' } });
  ada.emit('map:drag_token', { tokenId: hero.id, x: 260, y: 200 });
  ada.emit('map:drag_token', { tokenId: hero.id, end: true });
  await settle(ada); await settle(gm);
  assert.deepEqual(received(gm, 'map:token_dragged').map(m => [m.x, m.end]), [[260, undefined], [undefined, true]]);
  assert.deepEqual(room.map.tokens.map(t => [t.x, t.y]), before.map(t => [t.x, t.y]));
});

test('seul le MJ reçoit la latence des joueurs', async t => {
  const { gm, ada, bob } = await table(t, { latency: { interval: 60, timeout: 40 } });
  ada.on('net:ping', reply => reply());
  bob.off('net:ping');
  await new Promise(resolve => setTimeout(resolve, 400));
  const { players } = received(gm, 'net:latency').at(-1);
  const of = name => players.find(p => p.username === name);
  assert.ok(of('Ada').ms >= 0 && of('Ada').ms < 40);
  assert.equal(of('Bob').ms, null, 'sans réponse');
  assert.equal(players.length, 2);
  assert.deepEqual([received(ada, 'net:latency'), received(bob, 'net:latency')], [[], []]);
});

test('une modification fondée sur des valeurs dépassées est refusée, avec les valeurs actuelles', async t => {
  const { gm, room, ada } = await table(t);
  const { token: orc } = await ok(gm, 'map:add_token', { token: { name: 'Orc', x: 400, y: 200, hp: 10, maxHp: 10 } });
  room.map.tokens.find(x => x.id === orc.id).hp = 4;
  const stale = await call(gm, 'map:update_token', { tokenId: orc.id, fields: { hp: 12 }, expect: { hp: 10, maxHp: 10, name: 'Orc' } });
  assert.equal(stale.success, false);
  assert.match(stale.error, /PV : 10 → 4/);
  assert.deepEqual(stale.current, { hp: 4 });
  await ok(gm, 'map:update_token', { tokenId: orc.id, fields: { hp: 8 }, expect: { hp: 4 } });
  const slot = room.characters.find(c => c.name === 'Ada').slot;
  const hp = room.characters[slot].hp;
  await ok(gm, 'char:update_vitals', { slot, hpChange: -1 });
  const sheet = await call(gm, 'char:update_full', { slot, fields: { hp }, expect: { hp } });
  assert.deepEqual(sheet.current, { hp: hp - 1 });
  const { scene } = await ok(gm, 'scene:create', { name: 'Cave' });
  const old = room.activeSceneId;
  await ok(gm, 'scene:switch', { targetSceneId: scene.id, sceneId: scene.id, transportPlayers: true });
  await refused(ada, 'map:ping', { x: 1, y: 1, onScene: old }).catch(() => {});
  assert.match((await call(gm, 'map:add_wall', { onScene: old, wall: { x1: 0, y1: 0, x2: 100, y2: 0 } })).error, /scène vient de changer/);
  await ok(gm, 'map:add_wall', { onScene: scene.id, wall: { x1: 0, y1: 0, x2: 100, y2: 0 } });
});

test('changer de scène renvoie un état complet ; un client désynchronisé peut le redemander', async t => {
  const { gm, ada, room } = await table(t);
  await settle(ada);
  const full = ada.view.full;
  const { scene } = await ok(gm, 'scene:create', { name: 'Cave' });
  await ok(gm, 'scene:switch', { targetSceneId: scene.id, sceneId: scene.id });
  await settle(ada);
  assert.equal(ada.view.full, full + 1);
  ada.view.state = null;
  ada.emit('campaign:sync');
  await settle(ada); await settle(ada);
  assert.equal(ada.view.state.map.id, room.activeSceneId);
});

test('les zones révélées avant la v1.4 sont fondues dans la grille, sur disque comme dans les archives', async t => {
  const { RoomManager } = require('../src/state/RoomManager');
  const directory = await fs.mkdtemp(path.join(os.tmpdir(), 'foundry-fog-'));
  t.after(() => fs.rm(directory, { recursive: true, force: true }));
  const file = path.join(directory, 'rooms.json');
  const scene = id => ({ id, name: id, revealedAreas: [{ id: 'a', type: 'rect', x: 0, y: 0, w: 640, h: 320, points: null }, { id: 'b', type: 'polygon', points: [] }] });
  await fs.writeFile(file, JSON.stringify({ schemaVersion: 1, revision: 1, rooms: { old: { id: 'old', isSaved: true, characters: [], scenes: [scene('un'), scene('deux')], activeSceneId: 'un' } } }));
  const manager = new RoomManager(file);
  await manager.init();
  for (const s of manager.getRoom('old').scenes) {
    assert.deepEqual(s.fog, { tiles: { '0,0': 'F', '1,0': 'F' } });
    assert.equal(s.revealedAreas, undefined);
  }
  const { gm, room } = await table(t);
  const { result: archive } = await ok(gm, 'room:export');
  delete archive.game.scenes[0].fog;
  archive.game.scenes[0].revealedAreas = scene('x').revealedAreas;
  await ok(gm, 'room:import', { archive });
  assert.equal(Fog.isKnown(room.map.fog.tiles, 600, 300), true);
});
