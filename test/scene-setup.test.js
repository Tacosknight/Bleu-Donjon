'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');
const Grid = require('../public/js/shared/grid');
const FogMask = require('../public/js/shared/fog-mask');
const { normalizeScene, moveWithBackground } = require('../src/rules/scene');
const { validateMove, visionRadius } = require('../src/rules/tactical');
const { parseUvtt } = require('../src/services/uvttImport');
const uvtt = require('./support/uvtt');
const { call, ok, refused, table, settle } = require('./support/table');

const at = (x, y) => ({ x, y });
const send = (gm, map, query = {}) => {
  const body = new FormData();
  body.append('file', new Blob([typeof map === 'string' ? map : JSON.stringify(map)]), 'crypte.dd2vtt');
  return fetch(`${gm.url}/api/scenes/import?${new URLSearchParams({ roomId: 'table', ...query })}`, { method: 'POST', headers: { Cookie: gm.cookie }, body });
};

test('mesure : à vol d’oiseau, par cases, ou diagonales alternées', () => {
  assert.equal(Grid.distance(at(0, 0), at(300, 400)), 500);
  assert.equal(Grid.distance(at(25, 25), at(175, 225), 'cases'), 200);
  // 1, 2, 3 et 4 diagonales coûtent 1, 3, 4 et 6 cases.
  assert.deepEqual([1, 2, 3, 4].map(n => Grid.distance(at(0, 0), at(n * 50, n * 50), 'alternate') / 50), [1, 3, 4, 6]);
  for (const measure of ['cases', 'alternate']) for (const p of Grid.outline(60, measure)) assert.ok(Math.abs(Grid.distance(at(0, 0), p, measure) - 60) < 1e-9);
  assert.equal(Grid.format(150, { unit: 5, label: 'ft' }), '15.0 ft');
});

test('aimantation : taille impaire au centre d’une case, paire sur un angle', () => {
  assert.deepEqual(Grid.snapToken(at(212, 249), 40), at(225, 225));
  assert.deepEqual(Grid.snapToken(at(212, 249), 90), at(200, 250));
  assert.deepEqual(Grid.snapToken(at(212, 249), 150), at(225, 225));
  assert.deepEqual(Grid.snapCorner(at(212, 249)), at(200, 250));
});

test('la vitesse suit la règle de mesure de la scène', () => {
  const token = { type: 'player', x: 25, y: 25, size: 40 }, to = at(325, 325);
  const move = measure => validateMove({ map: { grid: { measure } }, token, ...to });
  assert.throws(() => move('direct'), /Vitesse/);
  assert.throws(() => move('alternate'), /Vitesse/);
  assert.equal(move('cases').length, 300);
});

test('une scène ancienne ou abîmée reçoit un cadre par défaut', () => {
  const scene = normalizeScene({ gridSize: 50, snapToGrid: true, grid: { unit: -4, measure: 'x', snap: true }, background: { scale: 'grand' }, start: { x: 1 } });
  assert.deepEqual(scene.grid, { show: false, snap: true, unit: 1.5, label: 'm', measure: 'direct' });
  assert.deepEqual(scene.background, { x: 0, y: 0, scale: 1 });
  assert.equal(scene.start, null);
  assert.equal(scene.showWalls, true);
  assert.equal('gridSize' in scene || 'snapToGrid' in scene, false);
});

test('recaler l’image déplace le contenu et le brouillard avec elle', () => {
  const scene = normalizeScene({ tokens: [at(100, 100)], walls: [{ x1: 0, y1: 0, x2: 70, y2: 140 }], zones: [{ x: 70, y: 70, w: 140, h: 70 }], drawings: [{ points: [at(10, 10)] }] });
  FogMask.paint(scene.fog.tiles, { type: 'rect', x: 100, y: 100, w: 700, h: 400 });
  const portal = { targetX: 140, targetY: 140 };
  moveWithBackground(scene, { x: 0, y: 0, scale: 1 }, { x: 20, y: 0, scale: 0.5 }, [portal]);
  assert.deepEqual(scene.tokens[0], at(70, 50));
  assert.deepEqual(scene.walls[0], { x1: 20, y1: 0, x2: 55, y2: 70 });
  assert.deepEqual(scene.zones[0], { x: 55, y: 35, w: 70, h: 35 });
  assert.deepEqual(portal, { targetX: 90, targetY: 70 });
  for (const [x, y, known] of [[75, 55, true], [415, 245, true], [235, 145, true], [55, 55, false], [435, 145, false], [235, 265, false]]) assert.equal(FogMask.isKnown(scene.fog.tiles, x, y), known, `${x},${y}`);
});

test('Universal VTT : origine, murs, portes, lumières et éléments écartés', async () => {
  const map = parseUvtt(JSON.stringify(await uvtt()));
  assert.deepEqual(map.cells, { w: 8, h: 6 });
  assert.deepEqual(map.counts, { walls: 5, doors: 2, lights: 1 });
  // Trois points alignés ne font qu'un mur ; l'origine de la carte est retirée.
  assert.deepEqual(map.walls[0], { x1: 200, y1: 0, x2: 200, y2: 100, wallType: 'wall' });
  assert.deepEqual(map.walls.filter(w => w.wallType === 'door').map(w => w.isOpen), [false, true]);
  assert.deepEqual(map.lights, [{ x: 300, y: 150, radius: 150, color: '#eccd8b', label: 'Lumière' }]);
  assert.equal(map.warnings.length, 2);
  assert.equal(parseUvtt(JSON.stringify(await uvtt()), { objects: false }).counts.walls, 2);
  for (const bad of ['', '{', 'null', '[]', '{"image":"aa"}', JSON.stringify(await uvtt({ resolution: { map_size: { x: 4000, y: 5 } } })), JSON.stringify(await uvtt({ image: '' }))]) assert.throws(() => parseUvtt(bad), { status: 400 });
  // Des listes d'un autre type n'empêchent pas de reprendre l'image.
  assert.deepEqual(parseUvtt(JSON.stringify(await uvtt({ line_of_sight: {}, portals: null, lights: 'x', objects_line_of_sight: [null, 3] }))).counts, { walls: 0, doors: 0, lights: 0 });
});

test('import : nouvelle scène à l’échelle, réservée au MJ', async t => {
  const { directory, gm, ada, room } = await table(t);
  const before = room.activeSceneId;
  assert.equal((await send(ada, await uvtt())).status, 403);
  const invalid = await send(gm, '{"image":1}');
  assert.equal(invalid.status, 400);
  assert.equal((await send(gm, await uvtt({ image: Buffer.from('pas une image').toString('base64') }))).status, 400);
  assert.equal(room.scenes.length, 1);

  const result = await (await send(gm, await uvtt(), { name: 'Crypte', night: 1 })).json();
  assert.equal(result.success, true, result.error);
  assert.equal(room.activeSceneId, before);
  const scene = room.scenes.find(s => s.id === result.sceneId);
  assert.equal(scene.name, 'Crypte');
  assert.equal(scene.lightingMode, 'night');
  assert.equal(scene.grid.snap, true);
  assert.equal(scene.showWalls, false);
  assert.ok(Math.abs(scene.background.scale - 50 / 70) < 1e-9);
  assert.equal(Object.keys(room.assets).length, 1);
  await settle(gm, ada);
  // La scène préparée reste ignorée des joueurs jusqu'à son ouverture.
  assert.equal(JSON.stringify(ada.received).includes('Crypte'), false);
  await ok(gm, 'scene:switch', { sceneId: scene.id });
  await settle(ada);
  assert.equal(ada.view.state.map.name, 'Crypte');
  assert.equal(ada.view.state.map.background.scale, scene.background.scale);
  const image = await fetch(`${ada.url}${scene.backgroundUrl}`, { headers: { Cookie: ada.cookie } });
  assert.equal(image.status, 200);
  assert.deepEqual(await fs.readdir(path.join(directory, 'incoming')), []);
});

test('réglages de scène : validés d’un bloc, transmis, départ utilisé à l’arrivée', async t => {
  const { gm, ada, room, hero } = await table(t);
  const sceneId = room.activeSceneId;
  await refused(ada, 'scene:configure', { sceneId, grid: { snap: true } });
  await refused(gm, 'scene:configure', { sceneId, grid: { snap: true }, background: { scale: 0 } });
  await refused(gm, 'scene:configure', { sceneId, grid: { label: '<b>' } });
  assert.equal(room.map.grid.snap, false);
  await ok(gm, 'scene:configure', { sceneId, grid: { snap: true, unit: 5, label: 'ft', measure: 'cases' }, background: { x: 10, y: 0, scale: 2 }, moveContent: true });
  assert.deepEqual([room.map.tokens[0].x, room.map.tokens[0].y], [410, 400]);
  await settle(ada);
  assert.deepEqual(ada.view.state.map.grid, { show: false, snap: true, unit: 5, label: 'ft', measure: 'cases' });
  // Une autre image repart d'un placement neutre.
  await ok(gm, 'map:set_background', { backgroundUrl: null });
  assert.equal(room.map.background.scale, 2);
  await ok(gm, 'map:set_background', { backgroundUrl: '/api/assets/x' });
  assert.equal(room.map.background.scale, 1);
  // Scène aimantée : le serveur place les pions sur les cases.
  assert.equal((await ok(gm, 'map:add_token', { token: { name: 'Orc', x: 210, y: 260 } })).token.x, 225);
  const { scene } = await ok(gm, 'scene:create', { scene: { name: 'Cave' } });
  await ok(gm, 'scene:configure', { sceneId: scene.id, start: { x: 1000, y: 700, zoom: 1.2 } });
  await ok(gm, 'scene:switch', { sceneId: scene.id });
  const moved = room.map.tokens.find(token => token.id === hero.id);
  assert.deepEqual([moved.x, moved.y], [1000, 700]);
  await ok(gm, 'scene:configure', { sceneId: scene.id, start: null });
  assert.equal(room.map.start, null);
});

test('fenêtre : arrête le pion, pas le regard', async t => {
  const { gm, ada, room, hero } = await table(t);
  await ok(gm, 'map:add_token', { token: { name: 'Guetteur', x: 400, y: 200 } });
  const { wall } = await ok(gm, 'map:add_wall', { wall: { wallType: 'window', x1: 300, y1: 100, x2: 300, y2: 300 } });
  assert.deepEqual([wall.blocksMovement, wall.blocksLight], [true, false]);
  await refused(ada, 'map:move_token', { tokenId: hero.id, x: 380, y: 200 });
  await settle(ada);
  assert.equal(ada.view.state.map.tokens.length, 2);
  await ok(gm, 'map:remove_wall', { wallId: wall.id });
  await ok(gm, 'map:add_wall', { wall: { wallType: 'wall', x1: 300, y1: 100, x2: 300, y2: 300 } });
  await settle(ada);
  assert.equal(ada.view.state.map.tokens.length, 1);
  assert.equal(room.map.walls[0].wallType, 'wall');
});

test('lumières : portée réglable, et ce qu’elles éclairent se voit de loin la nuit', async t => {
  const { gm, ada, room } = await table(t);
  await ok(gm, 'map:set_lighting_mode', { mode: 'night' });
  await ok(gm, 'map:add_token', { token: { name: 'Orc', x: 800, y: 200 } });
  const { light } = await ok(gm, 'map:add_light', { light: { x: 800, y: 300, radius: 50 } });
  const seen = async () => { await settle(ada); return ada.view.state.map.tokens.length; };
  assert.equal(await seen(), 1);
  await refused(ada, 'map:update_light', { lightId: light.id, fields: { radius: 200 } });
  await refused(gm, 'map:update_light', { lightId: light.id, fields: { radius: 1e9 } });
  await ok(gm, 'map:update_light', { lightId: light.id, fields: { radius: 200 } });
  assert.equal(await seen(), 2);
  await ok(gm, 'map:update_light', { lightId: light.id, fields: { enabled: false } });
  assert.equal(await seen(), 1);
  await ok(gm, 'map:update_light', { lightId: light.id, fields: { enabled: true } });
  await ok(gm, 'map:add_wall', { wall: { wallType: 'wall', x1: 500, y1: 0, x2: 500, y2: 600 } });
  assert.equal(await seen(), 1);
  assert.ok(visionRadius(room.map.tokens[0], room.characters[0], room.map) < 600);
});

test('annulation : déplacement, suppression, mur et PV', async t => {
  const { gm, ada, room, hero } = await table(t);
  await refused(ada, 'map:undo');
  const { token: orc } = await ok(gm, 'map:add_token', { token: { name: 'Orc', x: 400, y: 200, hp: 10, maxHp: 10 } });
  await ok(gm, 'map:move_token', { tokenId: orc.id, x: 500, y: 250 });
  await ok(gm, 'map:update_token', { tokenId: orc.id, fields: { hp: 3 } });
  await ok(gm, 'map:add_wall', { wall: { wallType: 'wall', x1: 0, y1: 500, x2: 200, y2: 500 } });
  await ok(gm, 'map:clear_walls');
  await ok(gm, 'map:remove_token', { tokenId: orc.id });
  const current = () => room.map.tokens.find(token => token.id === orc.id);
  assert.equal((await ok(gm, 'map:undo')).label, 'pion retiré');
  assert.deepEqual([current().x, current().hp], [500, 3]);
  await ok(gm, 'map:undo');
  assert.equal(room.map.walls.length, 1);
  await ok(gm, 'map:undo');
  assert.equal(room.map.walls.length, 0);
  await ok(gm, 'map:undo');
  assert.deepEqual([current().x, current().hp], [500, 10]);
  await ok(gm, 'map:undo');
  assert.deepEqual([current().x, current().y], [400, 200]);
  await settle(ada);
  assert.equal(ada.view.state.map.tokens.find(token => token.id === orc.id).x, 400);
  await ok(gm, 'map:undo');
  assert.equal(current(), undefined);
  // PV d'un héros, par sa fiche.
  const hp = room.characters[0].hp;
  await ok(gm, 'char:update_vitals', { slot: hero.slot, hpChange: -4 });
  assert.equal(room.characters[0].hp, hp - 4);
  await ok(gm, 'map:undo');
  assert.equal(room.characters[0].hp, hp);
});

test('annulation : jamais par-dessus l’action d’un autre, ni après une restauration', async t => {
  const { gm, ada, room, hero } = await table(t);
  await ok(gm, 'map:move_token', { tokenId: hero.id, x: 250, y: 200 });
  await ok(ada, 'map:move_token', { tokenId: hero.id, x: 300, y: 200 });
  const conflict = await call(gm, 'map:undo');
  assert.match(conflict.error, /changé depuis/);
  assert.equal(room.map.tokens.find(token => token.id === hero.id).x, 300);
  await ok(gm, 'map:undo'); // le placement du héros, resté dans la pile : retiré
  assert.match((await call(gm, 'map:undo')).error, /Rien à annuler/);
  await ok(gm, 'map:add_wall', { wall: { x1: 0, y1: 0, x2: 100, y2: 0 } });
  const { result } = await ok(gm, 'room:snapshot:create', { name: 'Avant' });
  await ok(gm, 'room:snapshot:restore', { snapshotId: result.id });
  assert.match((await call(gm, 'map:undo')).error, /Rien à annuler/);
});

test('annulation : un combattant retiré retrouve sa place dans l’initiative', async t => {
  const { gm, room } = await table(t);
  const { token: orc } = await ok(gm, 'map:add_token', { token: { name: 'Orc', x: 400, y: 200 } });
  await ok(gm, 'turn:roll_initiative');
  const order = () => room.map.turnSystem.turnOrder.map(entry => entry.id);
  const before = order();
  assert.ok(before.includes(orc.id));
  await ok(gm, 'map:remove_token', { tokenId: orc.id });
  assert.equal(order().includes(orc.id), false);
  await ok(gm, 'map:undo');
  assert.deepEqual(order(), before);
  assert.equal(room.map.turnSystem.turnOrder[room.map.turnSystem.currentIndex].id, room.map.currentTurn.id);
});
