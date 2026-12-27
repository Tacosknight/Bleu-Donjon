'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const sharp = require('sharp');
const { normalizeScene } = require('../src/rules/scene');
const { normalizeSheets } = require('../src/state/sheets');
const RandomTables = require('../public/js/shared/random-tables');
const texts = require('../src/data/example/texts');
const walls = require('../src/data/example/walls.json');
const { table, ok, refused, call, settle } = require('./support/table');

test('les deux langues de la partie d’exemple ont le même contenu, et leurs tables se lisent', () => {
  const shape = value => (Array.isArray(value) ? value.map(shape) : value && typeof value === 'object' ? Object.fromEntries(Object.keys(value).sort().map(key => [key, shape(value[key])])) : typeof value);
  assert.deepEqual(shape(texts.fr), shape(texts.en));
  for (const { tables, name } of Object.values(texts)) {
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
  assert.deepEqual(joined.example, { tokenId: scene.tokens[0].id, x: scene.tokens[0].x, y: scene.tokens[0].y });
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
  for (const [x1, y1, x2, y2] of walls) {
    assert.ok([x1, y1, x2, y2].every(value => value % 50 === 0) && (x1 === x2 || y1 === y2));
    assert.ok(Math.max(x1, x2) <= 2000 && Math.max(y1, y2) <= 1500);
  }
});
