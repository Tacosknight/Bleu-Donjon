'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const sharp = require('sharp');
const { normalizeScene } = require('../src/rules/scene');
const { normalizeSheets } = require('../src/state/sheets');
const RandomTables = require('../public/js/shared/random-tables');
const { SCENARIOS } = require('../src/state/example');
const { normalizeJournal } = require('../src/state/journal');
const { table, ok, refused, call, settle } = require('./support/table');

const MAPS = ['dungeon', 'inn', 'island', 'tower'];

test('les deux langues des parties d’exemple ont le même contenu, et leurs tables se lisent', () => {
  const shape = value => (Array.isArray(value) ? value.map(shape) : value && typeof value === 'object' ? Object.fromEntries(Object.keys(value).sort().map(key => [key, shape(value[key])])) : typeof value);
  for (const { texts } of Object.values(SCENARIOS)) assert.deepEqual(shape(texts.fr), shape(texts.en));
  for (const { tables, name } of Object.values(SCENARIOS).flatMap(({ texts }) => Object.values(texts))) {
    assert.match(name, /^[\p{L}\p{N}_ -]{1,80}$/u);
    for (const { source } of tables) assert.equal(RandomTables.span(RandomTables.parse(source)).first, 1);
  }
});

test('la partie d’exemple est complète, à la seule main de son créateur, et peut être rejouée', async t => {
  const { app, gm, ada } = await table(t), { roomManager, library, assetService } = app.services;
  const { roomId } = await ok(ada, 'room:create_example', { language: 'fr' });
  assert.equal(roomId, 'Le Donjon bleu');
  const room = roomManager.getRoom(roomId), scene = room.map;
  assert.ok(await roomManager.repository.exists(roomId));
  assert.equal((await sharp(assetService.fileOf(Object.keys(room.assets)[0])).metadata()).width, 2000);
  assert.deepEqual(scene.tokens.map(token => token.name), ['Mira', 'Squelette', 'Squelette', 'Combattant gobelin', 'Combattant gobelin', 'Sbire gobelin', 'Araignée géante']);
  assert.equal(room.sheets.npcs.length, 5, 'deux pions semblables partagent leur fiche');
  assert.ok(scene.tokens.every(token => token.hp > 0 && token.hp === token.maxHp));
  assert.deepEqual([scene.walls.filter(wall => wall.wallType === 'door').length, scene.walls.filter(wall => wall.isLocked).length], [9, 1]);
  // Relue comme au redémarrage du serveur, rien n'est perdu.
  assert.deepEqual(normalizeScene(structuredClone(scene)).walls, scene.walls);
  assert.deepEqual(normalizeSheets(structuredClone(room.sheets)).npcs, room.sheets.npcs);

  const joined = await ok(ada, 'room:join', { roomId, username: 'Ada' });
  assert.equal(joined.user.role, 'mj');
  assert.deepEqual(joined.example, { id: 'dungeon', pageId: room.journal.pages[0].id, tokenId: scene.tokens[0].id, x: scene.tokens[0].x, y: scene.tokens[0].y });
  await refused(gm, 'room:join', { roomId, username: 'Curieux' });

  // Une seconde partie prend un autre nom, sans doubler les tables aléatoires.
  const again = await ok(gm, 'room:create_example', { language: 'fr' });
  assert.equal(again.roomId, 'Le Donjon bleu 2');
  assert.equal((await ok(ada, 'room:create_example', { language: 'fr' })).roomId, 'Le Donjon bleu 3');
  assert.equal(library.tables(room.access.ownerId).length, 2);
  assert.equal((await ok(ada, 'room:create_example', { language: 'xx' })).roomId, 'Le Donjon bleu 4');
  assert.equal((await ok(ada, 'room:create_example', { language: 'en' })).roomId, 'The Blue Dungeon');
});

test('un joueur invité ne reçoit ni le scénario, ni le guide, ni les secrets', async t => {
  const { app, ada, bob } = await table(t);
  const { roomId } = await ok(ada, 'room:create_example', { language: 'fr' });
  await ok(ada, 'room:join', { roomId, username: 'Ada' });
  const { code } = await ok(ada, 'room:invite');
  bob.received.length = 0;
  const joined = await ok(bob, 'room:join', { roomId, username: 'Bob', invitationCode: code });
  await settle(bob);
  assert.equal('example' in joined, false);
  const seen = JSON.stringify([joined, bob.received, bob.view.state]);
  for (const secret of ['Rapporter la lanterne', 'Scénario du MJ', 'Elle dort au sud-est', '15 pièces', 'Araignée géante', 'lockLevel', app.services.roomManager.getRoom(roomId).map.traps[0].id]) assert.equal(seen.includes(secret), false, secret);
  assert.ok(seen.includes('La rumeur'));
});

test('un échec en cours de route ne laisse ni campagne ni image', async t => {
  const { app, ada } = await table(t), { roomManager, assetService } = app.services;
  const add = assetService.addFile.bind(assetService);
  let added;
  assetService.addFile = async (...args) => (added = await add(...args));
  const persist = roomManager.persist.bind(roomManager);
  roomManager.persist = async id => { if (id === 'Le Donjon bleu') throw new Error('Disque plein.'); return persist(id); };
  assert.deepEqual(await call(ada, 'room:create_example', { language: 'fr' }), { success: false, error: 'Disque plein.' });
  assert.equal(roomManager.rooms.has('Le Donjon bleu'), false);
  await assert.rejects(require('node:fs/promises').stat(assetService.fileOf(added.id)), { code: 'ENOENT' });
  roomManager.persist = persist;
});

test('les murs suivent la grille et restent sur la carte', () => {
  for (const [x1, y1, x2, y2] of MAPS.flatMap(name => require(`../src/data/example/${name}.json`))) {
    assert.ok([x1, y1, x2, y2].every(value => value % 50 === 0) && (x1 === x2 || y1 === y2));
    assert.ok(Math.max(x1, x2) <= 2000 && Math.max(y1, y2) <= 1500);
  }
});

/** Case de départ d'un pion, puis toutes celles qu'il atteint sans franchir un mur ; les portes se passent. */
function reach(scene, from) {
  const walls = scene.walls.filter(wall => wall.wallType !== 'door'), key = (x, y) => `${x},${y}`;
  const blocked = (x, y, dx, dy) => walls.some(({ x1, y1, x2, y2 }) => (dx
    ? x1 === x2 && x1 === x + dx * 25 && Math.min(y1, y2) < y && Math.max(y1, y2) > y
    : y1 === y2 && y1 === y + dy * 25 && Math.min(x1, x2) < x && Math.max(x1, x2) > x));
  const seen = new Set([key(from.x, from.y)]), next = [from];
  while (next.length) {
    const { x, y } = next.pop();
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const to = { x: x + dx * 50, y: y + dy * 50 };
      if (seen.has(key(to.x, to.y)) || blocked(x, y, dx, dy)) continue;
      assert.ok(to.x > 0 && to.y > 0 && to.x < 2000 && to.y < 1500, 'on sort de la carte');
      seen.add(key(to.x, to.y));
      next.push(to);
    }
  }
  return ({ x, y }) => seen.has(key(Math.floor(x / 50) * 50 + 25, Math.floor(y / 50) * 50 + 25));
}

test('« La Cloche du gué » : tout s’atteint à pied, et ses secrets restent au MJ', async t => {
  const { app, ada, bob } = await table(t);
  const { roomId } = await ok(ada, 'room:create_example', { language: 'fr', scenario: 'inn' });
  assert.equal(roomId, 'La Cloche du gué');
  const room = app.services.roomManager.getRoom(roomId), { map } = room;
  const ground = reach(map, room.example);
  for (const item of [...map.tokens, ...map.props]) assert.ok(ground(item), item.name);
  assert.deepEqual([room.investigation.clues.length, room.investigation.links.length], [4, 3]);
  assert.deepEqual([normalizeScene(structuredClone(map)).zones, normalizeJournal(structuredClone(room.journal), room)?.pages ?? room.journal.pages], [map.zones, room.journal.pages]);
  await ok(ada, 'room:join', { roomId, username: 'Ada' });
  const { code } = await ok(ada, 'room:invite');
  bob.received.length = 0;
  const joined = await ok(bob, 'room:join', { roomId, username: 'Bob', invitationCode: code });
  await settle(bob);
  const seen = JSON.stringify([joined, bob.received, bob.view.state]);
  for (const secret of ['a volé la cloche. L’inspecteur', 'bottes sont pleines', 'Bandit', 'Gardez la cloche', 'Voix dans la cave']) assert.equal(seen.includes(secret), false, secret);
  assert.ok(seen.includes('L’arrivée'));
  await refused(ada, 'room:create_example', { language: 'fr', scenario: 'toString' });
});

test('« Le Phare des brumes » : embuscade, passage vers le phare, escaliers et retour', async t => {
  const { app, ada } = await table(t);
  const { roomId } = await ok(ada, 'room:create_example', { language: 'fr', scenario: 'lighthouse' });
  const room = app.services.roomManager.getRoom(roomId), [island, tower] = room.scenes;
  assert.deepEqual([room.scenes.length, room.activeSceneId, tower.lightingMode, island.weather.kind], [2, island.id, 'night', 'mist']);
  assert.equal(Object.keys(room.assets).length, 2);
  const shore = reach(island, room.example), floors = [[8, 18], [21, 13], [34, 13]].map(([x, y]) => reach(tower, { x: x * 50 + 25, y: y * 50 + 25 }));
  for (const item of [...island.tokens, ...island.props]) assert.ok(shore(item), item.name);
  for (const item of [...tower.tokens, ...tower.props, ...tower.lights]) assert.ok(floors.some(floor => floor(item)), item.name || item.label);
  assert.deepEqual(floors.map(floor => floors.filter((_, at) => floor({ x: [425, 1075, 1725][at], y: 675 })).length), [1, 1, 1], 'les étages ne communiquent que par les escaliers');

  await ok(ada, 'room:join', { roomId, username: 'Ada' });
  await ok(ada, 'room:create_example', { language: 'en', scenario: 'lighthouse' });
  const { roomManager } = app.services, hero = Object.assign(roomManager.addToken(roomId, { name: 'Héros', x: 1025, y: 1375 }), { type: 'player' });
  const move = (x, y) => ok(ada, 'map:move_token', { tokenId: hero.id, x, y, ignoreWalls: true }), at = () => { const token = room.map.tokens.find(({ id }) => id === hero.id); return [token.x, token.y]; };
  assert.ok(island.tokens.filter(token => token.visibleTo?.length === 0).length === 2);
  await move(1025, 1225);
  assert.equal(island.tokens.filter(token => token.visibleTo?.length === 0).length, 0, 'les crabes sortent du sable');
  await move(1025, 425);
  await move(1025, 375);
  assert.equal(room.activeSceneId, tower.id);
  assert.deepEqual(at(), [425, 925]);
  await move(525, 575);
  assert.deepEqual(at(), [975, 675], 'à l’étage, à côté de l’escalier qui descend');
  await move(1175, 575);
  assert.deepEqual(at(), [1625, 675]);
  await move(1575, 575);
  assert.deepEqual(at(), [1225, 675]);
  await move(925, 575);
  assert.deepEqual(at(), [575, 675]);
  await move(425, 1025);
  await move(425, 1075);
  assert.deepEqual([room.activeSceneId, ...at()], [island.id, 975, 475]);
});
