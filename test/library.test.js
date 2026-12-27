'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');
const sharp = require('sharp');
const { table, ok, refused, call } = require('./support/table');
const { createServer } = require('../src/createServer');

const picture = color => sharp({ create: { width: 60, height: 40, channels: 3, background: color } }).png().toBuffer();
async function http(socket, method, url, buffer) {
  const body = buffer && new FormData();
  body?.append('file', new Blob([buffer]), 'x');
  const response = await fetch(socket.url + url, { method, headers: { Cookie: socket.cookie }, body });
  const content = Buffer.from(await response.arrayBuffer());
  return { status: response.status, content, json: response.headers.get('content-type')?.includes('json') ? JSON.parse(content) : null };
}
const upload = async (gm, color, name = '', roomId = 'table') => (await http(gm, 'POST', `/api/upload?${new URLSearchParams({ roomId, name })}`, await picture(color))).json.url;
const idOf = url => url.match(/[0-9a-f-]{36}/)[0];
const files = directory => fs.readdir(path.join(directory, 'library', 'images'));
/** Le MJ ouvre une seconde campagne. */
const second = async (gm, roomId = 'autre') => { await ok(gm, 'room:create', { roomId }); await ok(gm, 'room:join', { roomId, username: 'MJ' }); };

test('une rencontre préparée dans une campagne se pose dans une autre, images comprises', async t => {
  const { gm, app, directory } = await table(t);
  const image = await upload(gm, '#cc3333', 'orc.png');
  const ids = [];
  for (const [name, x, y, imageUrl] of [['Orc', 1000, 1000, image], ['Loup', 1100, 1000, image]]) ids.push((await ok(gm, 'map:add_token', { token: { name, x, y, hp: 3, maxHp: 9, imageUrl } })).token.id);
  const { result: made } = await ok(gm, 'library:create', { type: 'encounter', name: 'Embuscade', folder: ' Forêt  noire ', tags: ['orcs', 'Orcs', '', 'nuit'], tokenIds: ids });
  assert.deepEqual([made.folder, made.tags, made.tokens], ['Forêt noire', ['Orcs', 'nuit'], ['Orc', 'Loup']]);
  assert.equal((await files(directory)).length, 1, 'une seule copie pour deux pions');

  await second(gm);
  const { result: list } = await ok(gm, 'library:list');
  assert.deepEqual(list.entries.map(e => [e.name, e.data]), [['Embuscade', undefined]]);
  assert.equal((await http(gm, 'GET', list.entries[0].image)).status, 200);
  const { result } = await ok(gm, 'library:instantiate', { id: made.id, center: { x: 305, y: 500 } });
  const room = app.services.roomManager.getRoom('autre');
  assert.deepEqual(room.map.tokens.map(t => [t.name, t.x, t.y, t.hp]), [['Orc', 250, 500, 9], ['Loup', 350, 500, 9]]);
  assert.ok(result.result.every(t => !ids.includes(t.id)));
  const copied = room.map.tokens[0].imageUrl;
  assert.ok(copied.endsWith('roomId=autre'));
  assert.equal((await http(gm, 'GET', copied)).status, 200);
  await ok(gm, 'library:instantiate', { id: made.id });
  assert.equal(Object.keys(room.assets).length, 1, 'poser deux fois ne double pas l’image');

  // L'image de la bibliothèque survit à la campagne d'où elle vient.
  await http(gm, 'DELETE', '/api/campaigns?roomId=table');
  assert.equal((await http(gm, 'GET', list.entries[0].image)).status, 200);
  await ok(gm, 'library:delete', { id: made.id });
  assert.deepEqual(await files(directory), []);
});

test('la bibliothèque reste celle du MJ : ni joueur, ni autre MJ', async t => {
  const { gm, ada } = await table(t);
  const url = await upload(gm, '#123456');
  const { result: entry } = await ok(gm, 'library:create', { type: 'image', name: 'Blason', url });
  for (const event of ['library:list', 'library:create', 'library:update', 'library:delete', 'library:instantiate', 'images:list', 'images:delete']) await refused(ada, event, { id: entry.id });
  assert.equal((await http(ada, 'GET', entry.image)).status, 404);
  assert.equal((await http({ ...ada, cookie: '', url: ada.url }, 'GET', entry.image)).status, 401);
  // Ada devient MJ de sa propre campagne : sa bibliothèque est vide, celle du MJ hors d'atteinte.
  await second(ada, 'chez ada');
  assert.deepEqual((await ok(ada, 'library:list')).result.entries, []);
  await refused(ada, 'library:instantiate', { id: entry.id });
  assert.equal((await call(ada, 'library:create', { type: 'image', name: 'Vol', url })).error, 'Image introuvable');
});

test('ranger, renommer, et refuser les modèles invalides', async t => {
  const { gm, hero } = await table(t);
  const { result: map } = await ok(gm, 'library:create', { type: 'map', name: 'Crypte' });
  assert.equal(map.tokens, undefined, 'les héros ne partent pas avec la carte');
  const { result: moved } = await ok(gm, 'library:update', { id: map.id, fields: { folder: 'Donjons', tags: ['boss'] } });
  assert.deepEqual([moved.name, moved.folder, moved.tags], ['Crypte', 'Donjons', ['boss']]);
  await refused(gm, 'library:update', { id: map.id, fields: { name: ' ' } });
  for (const data of [{ type: 'encounter', tokenIds: [hero.id] }, { type: 'encounter', tokenIds: [] }, { type: 'x' }, { type: 'token', data: { type: 'player' } }, { type: 'image', url: 'https://ailleurs.example/x.png' }, { type: 'map', name: '' }])
    await refused(gm, 'library:create', { name: 'X', ...data });
  const created = new Promise(resolve => gm.once('scene:created', resolve));
  await ok(gm, 'library:instantiate', { id: map.id });
  assert.equal((await created).scene.name, 'Crypte');
  assert.deepEqual((await ok(gm, 'library:list')).result.entries.length, 1);
});

test('l’ancienne bibliothèque de campagne rejoint celle du MJ au démarrage', async t => {
  const { gm, app, directory, room } = await table(t);
  const url = await upload(gm, '#00ff00');
  const id = '11111111-1111-4111-8111-111111111111';
  room.library = [{ id, type: 'token', name: 'Orc', data: { name: 'Orc', type: 'monster', imageUrl: url } }];
  await app.services.roomManager.persist('table');
  await app.close();

  for (let start = 0; start < 2; start++) {
    const again = await createServer({ dataDirectory: directory });
    const { library, roomManager } = again.services;
    const { entries } = library.list(room.access.ownerId);
    assert.deepEqual(entries.map(e => [e.id, e.name, e.folder]), [[id, 'Orc', 'table']]);
    assert.ok(await library.image(room.access.ownerId, idOf(entries[0].image)));
    assert.deepEqual(roomManager.getRoom('table').library, []);
    assert.equal((await files(directory)).length, 1);
    await again.close();
  }
  // Un fichier abîmé n'est jamais remplacé par une bibliothèque vide.
  const file = path.join(directory, 'library', `${room.access.ownerId}.json`);
  await fs.writeFile(file, '{abîmé');
  const broken = await createServer({ dataDirectory: directory });
  t.after(() => broken.close());
  assert.throws(() => broken.services.library.list(room.access.ownerId), /illisible/);
  assert.equal(await fs.readFile(file, 'utf8'), '{abîmé');
});

test('la bibliothèque s’emporte sur une autre installation', async t => {
  const { gm } = await table(t);
  await ok(gm, 'library:create', { type: 'image', name: 'Plan', folder: 'Indices', url: await upload(gm, '#abcdef') });
  const archive = await http(gm, 'GET', '/api/library/archive');
  assert.equal(archive.status, 200);
  assert.ok(!archive.content.includes(gm.cookie.split('=')[1]));

  const other = await table(t);
  for (const added of [1, 0]) assert.deepEqual((await http(other.gm, 'POST', '/api/library/import', archive.content)).json, { success: true, added, missing: 0 });
  const [entry] = (await ok(other.gm, 'library:list')).result.entries;
  assert.deepEqual([entry.name, entry.folder], ['Plan', 'Indices']);
  assert.equal((await http(other.gm, 'GET', entry.image)).status, 200);
  assert.equal((await files(other.directory)).length, 1);
  // Ce n'est pas une campagne : rien n'est créé.
  assert.equal((await http(other.gm, 'POST', '/api/campaigns/import?name=neuve', archive.content)).status, 400);
  assert.equal(other.app.services.roomManager.rooms.has('neuve'), false);
});

test('le nettoyage n’efface que les images dont plus rien ne se sert', async t => {
  const { gm, app, directory, room } = await table(t);
  const names = { fond: '#111111', orc: '#222222', carte: '#333333', perdue: '#444444', neuve: '#555555', gardee: '#666666' };
  const url = {};
  for (const [name, color] of Object.entries(names)) url[name] = await upload(gm, color, `${name}.png`);
  await ok(gm, 'map:set_background', { backgroundUrl: url.fond });
  const { token } = await ok(gm, 'map:add_token', { token: { name: 'Orc', x: 500, y: 500, imageUrl: url.orc } });
  await ok(gm, 'library:create', { type: 'image', name: 'Gardée', url: url.gardee });
  // « carte » ne sert plus que dans un point de sauvegarde.
  const { token: old } = await ok(gm, 'map:add_token', { token: { name: 'Vieux', x: 600, y: 500, imageUrl: url.carte } });
  await ok(gm, 'room:snapshot:create', { name: 'Avant' });
  await ok(gm, 'map:remove_token', { tokenId: old.id });
  for (const [id, asset] of Object.entries(room.assets)) if (id !== idOf(url.neuve)) asset.createdAt = '2026-01-01T00:00:00.000Z';

  const { result: before } = await ok(gm, 'images:list');
  const by = name => before.images.find(image => image.url === url[name]);
  assert.deepEqual(by('orc').uses, [room.map.name]);
  assert.deepEqual([by('carte').uses, by('carte').saved, by('perdue').saved, by('neuve').recent], [[], true, false, true]);
  assert.equal(by('perdue').name, 'perdue.png');

  await refused(gm, 'images:delete', { ids: [by('orc').id] });
  const { result } = await ok(gm, 'images:delete');
  assert.equal(result.removed, 2); // perdue, et gardee : la bibliothèque a sa propre copie
  assert.deepEqual(result.images.map(image => image.name).sort(), ['carte.png', 'fond.png', 'neuve.png', 'orc.png']);
  assert.equal((await fs.readdir(path.join(directory, 'assets'))).length, 4);
  assert.equal((await http(gm, 'GET', url.perdue)).status, 404);
  assert.equal((await http(gm, 'GET', (await ok(gm, 'library:list')).result.entries[0].image)).status, 200);

  // Une image des seules sauvegardes s'efface à la demande, et l'annulation ne rappelle plus rien.
  assert.equal((await ok(gm, 'images:delete', { ids: [by('carte').id] })).result.removed, 1);
  await refused(gm, 'map:undo');
  assert.ok(app.services.roomManager.getRoom('table').map.tokens.some(t => t.id === token.id));
});
