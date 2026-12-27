'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');
const sharp = require('sharp');
const yazl = require('yazl');
const { createUpdateCheck, isNewer } = require('../src/services/updateCheck');
const { ChatLog } = require('../src/services/chatLog');
const { call, ok, refused, table, settle } = require('./support/table');

const http = async (socket, method, where, body) => {
  const response = await fetch(socket.url + where, { method, body, headers: { cookie: socket.cookie, ...(typeof body === 'string' && { 'Content-Type': 'application/json' }) } });
  const buffer = Buffer.from(await response.arrayBuffer());
  let json = null;
  try { json = JSON.parse(buffer.toString()); } catch { /* archive */ }
  return { status: response.status, json, buffer };
};
const form = (buffer, name = 'a.zip') => { const data = new FormData(); data.append('file', new Blob([buffer]), name); return data; };
const picture = color => sharp({ create: { width: 60, height: 40, channels: 3, background: color } }).png().toBuffer();
async function zipOf(files) {
  const zip = new yazl.ZipFile();
  for (const [name, content] of Object.entries(files)) zip.addBuffer(Buffer.from(content), name);
  zip.end();
  const chunks = [];
  for await (const chunk of zip.outputStream) chunks.push(chunk);
  return Buffer.concat(chunks);
}
const nothingLeft = async directory => assert.deepEqual(await fs.readdir(path.join(directory, 'incoming')), []);

test('l’archive ZIP se restaure, images comprises, sur une installation vierge', async t => {
  const { gm, ada, room, directory } = await table(t);
  const upload = async color => (await http(gm, 'POST', '/api/upload?roomId=table', form(await picture(color), 'a.png'))).json.url;
  const [background, model] = [await upload('#cc3333'), await upload('#33cc33')];
  await upload('#3333cc'); // jamais utilisée : elle n'encombre pas l'archive
  await ok(gm, 'map:set_background', { backgroundUrl: background });
  await ok(gm, 'map:add_wall', { wall: { x1: 0, y1: 0, x2: 100, y2: 0, wallType: 'wall' } });
  await ok(gm, 'map:add_token', { token: { name: 'Orc', x: 400, y: 400, hp: 5, maxHp: 9, imageUrl: model } });
  await ok(gm, 'campaign:update_settings', { settings: { traps: false } });
  await ok(ada, 'chat:message', { text: 'SECRET-CHAT' });
  // Fiches : modèle maison, valeurs d'un héros et PNJ avec son portrait
  const face = await upload('#cccc33');
  const { template } = await ok(gm, 'sheet:save_template', { create: true, template: { name: 'Maison', sections: [{ name: 'Traits', fields: [{ key: 'ruse', label: 'Ruse', type: 'number' }] }] } });
  await ok(gm, 'sheet:assign', { target: { slot: room.characters[0].slot }, templateId: template.id });
  await ok(gm, 'sheet:set', { target: { slot: room.characters[0].slot }, changes: { ruse: 7 } });
  const { npc } = await ok(gm, 'npc:save', { fields: { name: 'Vieux Tom' } });
  await ok(gm, 'sheet:set', { target: { npcId: npc.id }, changes: { portrait: face, concept: 'Passeur' } });
  assert.equal((await http(ada, 'GET', '/api/campaigns/archive?roomId=table')).status, 403);
  const archive = await http(gm, 'GET', '/api/campaigns/archive?roomId=table');
  assert.equal(archive.status, 200);
  for (const secret of ['SECRET-CHAT', room.access.ownerId]) assert.ok(!archive.buffer.includes(secret));

  const other = await table(t);
  const imported = await http(other.gm, 'POST', `/api/campaigns/import?name=${encodeURIComponent('Copie été')}`, form(archive.buffer));
  assert.equal(imported.status, 200, JSON.stringify(imported.json));
  assert.deepEqual([imported.json.name, imported.json.missing], ['Copie été', 0]);
  const copy = other.app.services.roomManager.getRoom('Copie été');
  assert.equal(Object.keys(copy.assets).length, 3);
  assert.deepEqual(copy.sheets.templates, room.sheets.templates);
  assert.deepEqual([copy.characters[0].templateId, copy.characters[0].values], [template.id, { ruse: 7 }]);
  assert.deepEqual([copy.sheets.npcs[0].name, copy.sheets.npcs[0].values], ['Vieux Tom', { concept: 'Passeur' }]);
  assert.equal(copy.settings.traps, false);
  assert.deepEqual(copy.scenes[0].walls, room.scenes[0].walls);
  assert.deepEqual(copy.characters.map(c => [c.name, c.ownerId]), [['Ada', undefined], ['Bob', undefined]]);
  for (const [before, after] of [[background, copy.map.backgroundUrl], [model, copy.map.tokens.find(token => token.name === 'Orc').imageUrl], [face, copy.sheets.npcs[0].portraitUrl]]) {
    assert.notEqual(after, before);
    const [a, b] = [await http(gm, 'GET', before), await http(other.gm, 'GET', after)];
    assert.equal(b.status, 200);
    assert.ok(a.buffer.equals(b.buffer), 'image identique au bit près');
  }
  // Rien n'a fui vers les autres participants de cette installation.
  assert.equal((await http(other.ada, 'GET', copy.map.backgroundUrl)).status, 403);
  assert.equal((await http(other.gm, 'POST', `/api/campaigns/import?name=${encodeURIComponent('Copie été')}`, form(archive.buffer))).status, 409);

  // Remplacer la partie en cours : la table suit, les images déjà présentes ne sont pas doublées.
  await ok(gm, 'map:add_token', { token: { name: 'Intrus', x: 5, y: 5 } });
  assert.equal((await http(ada, 'POST', '/api/campaigns/import?roomId=table', form(archive.buffer))).status, 403);
  assert.equal((await http(gm, 'POST', '/api/campaigns/import?roomId=table', form(archive.buffer))).status, 200);
  await settle(ada);
  assert.ok(!ada.view.state.map.tokens.some(token => token.name === 'Intrus'));
  assert.equal(Object.keys(room.assets).length, 4);
  assert.ok(room.characters.find(c => c.name === 'Ada').ownerId, 'Ada garde son héros');
  await nothingLeft(directory);
});

test('une archive invalide est refusée sans rien laisser derrière elle', async t => {
  const { gm, app, directory } = await table(t, { mediaQuota: 3000 });
  const game = { scenes: [{ id: 's', backgroundUrl: '/api/assets/11111111-1111-4111-8111-111111111111?roomId=x' }], activeSceneId: 's', characters: [], investigation: { clues: [], links: [] } };
  const manifest = extra => JSON.stringify({ schemaVersion: 2, game, ...extra });
  const image = 'images/11111111-1111-4111-8111-111111111111.webp';
  const noise = await sharp(require('node:crypto').randomBytes(80 * 80 * 3), { raw: { width: 80, height: 80, channels: 3 } }).webp({ lossless: true }).toBuffer();
  assert.ok(noise.length > 3000);
  const attempts = {
    'pas un zip': [Buffer.from('PKnon'), 400], 'texte': [Buffer.from('bonjour'), 400], 'zip étranger': [await zipOf({ 'autre.txt': 'x' }), 400],
    'version future': [await zipOf({ 'campagne.json': manifest({ schemaVersion: 99 }) }), 400],
    'partie invalide': [await zipOf({ 'campagne.json': JSON.stringify({ schemaVersion: 2, game: { scenes: [] } }) }), 400],
    'fausse image': [await zipOf({ 'campagne.json': manifest(), [image]: '<svg onload=alert(1)>' }), 400],
    'quota': [await zipOf({ 'campagne.json': manifest(), [image]: noise }), 413],
    'bibliothèque invalide': [await zipOf({ 'campagne.json': manifest({ library: [{ id: '../x' }] }), [image]: await sharp(await picture('#fff')).webp().toBuffer() }), 400]
  };
  const assets = () => fs.readdir(path.join(directory, 'assets'));
  for (const [label, [buffer, status]] of Object.entries(attempts)) {
    const result = await http(gm, 'POST', '/api/campaigns/import?name=neuve', form(buffer));
    assert.equal(result.status, status, `${label} : ${JSON.stringify(result.json)}`);
    assert.equal(app.services.roomManager.rooms.has('neuve'), false, label);
    assert.deepEqual(await assets(), [], label);
  }
  assert.equal((await http(gm, 'POST', '/api/campaigns/import?name=../x', form(await zipOf({ 'campagne.json': manifest() })))).status, 400);
  // Un ZIP recompressé dans un dossier et l'ancien export JSON restent acceptés, images manquantes signalées.
  const nested = await http(gm, 'POST', '/api/campaigns/import?name=neuve', form(await zipOf({ 'campagne/campagne.json': manifest() })));
  assert.deepEqual([nested.status, nested.json.missing], [200, 1]);
  assert.equal(app.services.roomManager.getRoom('neuve').map.backgroundUrl, null);
  assert.equal((await http(gm, 'POST', '/api/campaigns/import?name=json', form(JSON.stringify({ schemaVersion: 1, game }), 'a.json'))).status, 200);
  await nothingLeft(directory);
});

test('lister, supprimer et reprendre une campagne', async t => {
  const { gm, ada, bob, app, directory } = await table(t);
  await ok(gm, 'chat:message', { text: 'bonjour' });
  const list = async socket => (await http(socket, 'GET', '/api/campaigns')).json;
  assert.deepEqual((await list(gm)).campaigns.map(c => [c.name, c.role, c.username, c.owner, c.players]), [['table', 'mj', 'MJ', true, 2]]);
  assert.deepEqual((await list(ada)).campaigns.map(c => [c.role, c.owner]), [['player', false]]);
  assert.equal((await fetch(`${gm.url}/api/campaigns`)).status, 401);
  assert.equal((await http(ada, 'DELETE', '/api/campaigns?roomId=table')).status, 403);
  assert.equal((await http(gm, 'DELETE', '/api/campaigns?roomId=table')).status, 200);
  for (const socket of [gm, ada, bob]) { await refused(socket, 'map:get_state'); assert.ok(socket.received.some(m => m.event === 'room:closed_by_mj')); }
  assert.equal(app.services.roomManager.rooms.has('table'), false);
  const { campaigns, deleted } = await list(gm);
  assert.equal(campaigns.length, 0);
  assert.equal(deleted[0].name, 'table');
  assert.equal((await list(ada)).deleted.length, 0);
  const restore = socket => http(socket, 'POST', '/api/campaigns/restore', JSON.stringify({ key: deleted[0].key }));
  assert.equal((await restore(ada)).status, 404);
  assert.equal((await restore(gm)).status, 200);
  await ok(ada, 'room:join', { roomId: 'table', username: 'Ada' });
  assert.equal((await ok(ada, 'chat:history')).entries.at(-1).message.text, 'bonjour');
  assert.deepEqual(await fs.readdir(path.join(directory, 'trash')), []);
});

test('retirer un joueur, puis confier son héros à un autre', async t => {
  const { gm, ada, bob, room } = await table(t);
  await refused(ada, 'room:members:list');
  const view = await ok(gm, 'room:members:list');
  assert.ok(!JSON.stringify(view).includes(room.access.ownerId), 'aucune identité privée');
  const by = name => view.members.find(m => m.name === name);
  const hero = room.characters.find(c => c.name === 'Ada');
  await refused(ada, 'room:revoke', { memberId: by('Bob').memberId });
  await refused(gm, 'room:revoke', { memberId: by('MJ').memberId });
  await ok(gm, 'room:invite');
  assert.equal((await ok(gm, 'room:members:list')).pendingInvites, 1);
  const after = await ok(gm, 'room:revoke', { memberId: by('Ada').memberId, invitations: true });
  assert.deepEqual([after.members.length, after.pendingInvites, after.heroes.length], [2, 0, 2]);
  await refused(ada, 'map:get_state');
  await refused(ada, 'room:join', { roomId: 'table', username: 'Ada' });
  const seen = ada.received.length;
  await ok(gm, 'chat:message', { text: 'après son départ' });
  await settle(bob);
  assert.equal(ada.received.length, seen);
  await ok(gm, 'room:assign', { memberId: by('Bob').memberId, characterIds: [hero.id] });
  await settle(bob);
  assert.deepEqual(bob.view.state.ownSlots, [hero.slot]);
  assert.equal(room.characters.filter(c => c.ownerId).length, 1);
});

test('le chat est conservé et chacun ne relit que ce qu’il avait reçu', async t => {
  const { gm, ada, bob, app, directory } = await table(t);
  const bobId = (await ok(gm, 'room:members:list')).members.find(m => m.name === 'Bob').memberId;
  await ok(gm, 'chat:message', { text: 'pour tous' });
  await ok(ada, 'chat:message', { text: 'entre joueurs', whisperTo: bobId });
  await ok(ada, 'dice:roll', { formula: '1d20', visibility: 'private', label: 'prive' });
  await ok(ada, 'dice:roll', { formula: '1d20', visibility: 'blind', label: 'cache' });
  const texts = async socket => (await ok(socket, 'chat:history', { limit: 100 })).entries.map(e => e.message.text || e.message.label).filter(x => ['pour tous', 'entre joueurs', 'prive', 'cache'].includes(x));
  assert.deepEqual(await texts(gm), ['pour tous', 'prive', 'cache']);
  assert.deepEqual(await texts(ada), ['pour tous', 'entre joueurs', 'prive', 'cache']);
  assert.deepEqual(await texts(bob), ['pour tous', 'entre joueurs']);
  const blind = (await ok(ada, 'chat:history')).entries.find(e => e.message.label === 'cache').message;
  assert.equal(blind.blind, true);
  assert.equal(blind.total, undefined);
  // Le numéro d'ordre du direct est celui de l'historique : le client sait dédoublonner.
  const live = bob.received.find(m => m.payload?.text === 'pour tous').payload;
  assert.equal((await ok(bob, 'chat:history')).entries.find(e => e.message.text === 'pour tous').message.seq, live.seq);

  for (let i = 0; i < 70; i++) await ok(gm, 'chat:message', { text: `n${i}` });
  const last = await ok(bob, 'chat:history');
  assert.deepEqual([last.entries.length, last.more, last.entries.at(-1).message.text], [50, true, 'n69']);
  const older = await ok(bob, 'chat:history', { before: last.entries[0].message.seq });
  assert.equal(older.entries.at(-1).message.text, 'n19');
  assert.equal(older.more, false);
  await refused(bob, 'chat:history', { before: 'x' });

  // Relu depuis le disque, même après une dernière ligne coupée.
  await app.services.chatLog.flush();
  const file = app.services.roomManager.repository.file('table', 'chat.jsonl');
  await fs.appendFile(file, '{"seq":9');
  const reopened = new ChatLog(app.services.roomManager.repository);
  const identity = app.services.roomService.getRoom('table').users.find(u => u.username === 'Bob').identityId;
  assert.equal((await reopened.page('table', identity)).entries.at(-1).message.text, 'n69');
  await refused(ada, 'chat:clear');
  await ok(gm, 'chat:clear');
  assert.equal((await ok(ada, 'chat:history')).entries.length, 0);
  assert.equal(await fs.readFile(file, 'utf8'), '');
  assert.ok(directory);
});

test('le journal du chat reste borné', async t => {
  const { app } = await table(t);
  const log = new ChatLog(app.services.roomManager.repository, { keep: 10, slack: 5 });
  const open = await log.open('table');
  for (let i = 0; i < 40; i++) log.append(open, 'table', 'chat:broadcast', { text: `m${i}` }, null);
  await log.flush();
  const lines = (await fs.readFile(log.file('table'), 'utf8')).trim().split('\n').map(JSON.parse);
  assert.ok(lines.length <= 15);
  assert.deepEqual(lines.slice(-10).map(l => l.payload.text), Array.from({ length: 10 }, (_, i) => `m${30 + i}`));
  assert.equal(lines.at(-1).seq, open.seq);
});

test('restaurer une sauvegarde automatique depuis la table', async t => {
  const { gm, ada, app, room } = await table(t);
  const { repository } = app.services.roomManager;
  await ok(gm, 'map:add_token', { token: { name: 'Avant', x: 5, y: 5 } });
  await ok(gm, 'room:save');
  repository.entries.get('table').lastBackup = 0;
  room.map.tokens = [];
  await ok(gm, 'room:save');
  await refused(ada, 'room:backup:list');
  const { result: [backup] } = await ok(gm, 'room:backup:list');
  await ok(gm, 'room:backup:restore', { backupId: backup.id });
  assert.ok(room.map.tokens.some(token => token.name === 'Avant'));
  assert.ok(room.characters.every(c => c.ownerId), 'les joueurs gardent leur héros');
  for (let i = 0; i < 8; i++) await ok(gm, 'room:backup:restore', { backupId: backup.id });
  assert.equal(room.snapshots.filter(s => s.auto).length, 5);
});

test('l’avis de version compare sans installer et se tait en cas d’échec', async () => {
  assert.deepEqual(['v1.5.1', '1.10.0', 'v2.0'].map(v => isNewer(v, '1.5.0')), [true, true, true]);
  assert.deepEqual(['v1.5.0', 'v1.4.9', 'v1.6.0-beta', 'rien', undefined].map(v => isNewer(v, '1.5.0')), [false, false, false, false, false]);
  let calls = 0, now = 0;
  const release = { tag_name: 'v9.0.0', html_url: 'https://github.com/x/y/releases/tag/v9.0.0' };
  const check = createUpdateCheck({ enabled: true, current: '1.5.0', now: () => now, fetch: async () => { calls++; return { ok: true, json: async () => release }; } });
  assert.deepEqual((await check()).latest, { version: '9.0.0', url: release.html_url });
  await check();
  assert.equal(calls, 1);
  now += 90000000; await check();
  assert.equal(calls, 2);
  assert.equal((await createUpdateCheck({ enabled: true, current: '1.5.0', fetch: async () => { throw new Error('hors ligne'); } })()).latest, null);
  assert.equal((await createUpdateCheck({ fetch: () => assert.fail('désactivé') })()).latest, null);
});
