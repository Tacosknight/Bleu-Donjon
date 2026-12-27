'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');
const os = require('node:os');
const { io } = require('socket.io-client');
const { createServer } = require('../src/createServer');
const follow = require('./support/follow');
async function setup(t) {
  const directory = await fs.mkdtemp(path.join(os.tmpdir(), 'foundry-integration-'));
  const instance = await createServer({ dataDirectory: directory });
  await new Promise(resolve => instance.server.listen(0, '127.0.0.1', resolve));
  const url = `http://127.0.0.1:${instance.server.address().port}`;
  const clients = [];
  t.after(async () => { clients.forEach(s => s.disconnect()); await instance.close(); await fs.rm(directory, { recursive: true, force: true }); });
  async function client() {
    const response = await fetch(`${url}/api/session`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' });
    const cookie = response.headers.get('set-cookie').split(';')[0];
    const socket = io(url, { extraHeaders: { Cookie: cookie }, transports: ['websocket'], reconnection: false });
    clients.push(socket);
    await new Promise((resolve, reject) => { socket.once('connect', resolve); socket.once('connect_error', reject); });
    return { socket, cookie, identity: instance.services.sessions.resolve(cookie.split('=')[1]) };
  }
  return { ...instance, directory, url, client };
}
const call = (socket, event, data = {}) => new Promise((resolve, reject) => {
  socket.timeout(4000).emit(event, data, (error, result) => error ? reject(error) : resolve(result));
});
test('session, campaign isolation, invitations, privacy and restart persistence', async t => {
  const app = await setup(t);
  const gm = await app.client(); const player = await app.client(); const other = await app.client();
  assert.equal((await call(gm.socket, 'room:create', { roomId: 'alpha' })).success, true);
  assert.equal((await call(gm.socket, 'room:join', { roomId: 'alpha', username: 'MJ' })).success, true);
  assert.equal((await call(other.socket, 'room:join', { roomId: 'alpha', username: 'MJ', role: 'mj' })).success, false);
  const invitation = await call(gm.socket, 'room:invite');
  assert.equal((await call(player.socket, 'room:join', { roomId: 'alpha', username: 'A', invitationCode: invitation.code })).success, true);
  const room = app.services.roomManager.getRoom('alpha');
  room.map.props.push({ id: 'secret', x: 1, y: 1, name: 'Box', secretNotes: 'SENTINEL', revealedDoc: 'SEALED', isDocRevealed: false });
  room.map.traps.push({ id: 'hidden', name: 'HIDDEN_SENTINEL', x: 2, y: 2, revealed: false });
  const state = await call(player.socket, 'map:get_state');
  assert.equal(state.success, true);
  assert.ok(!JSON.stringify(state).includes('SENTINEL'));
  assert.ok(!JSON.stringify(state).includes('SEALED'));
  assert.equal((await call(player.socket, 'map:add_token', { role: 'mj', token: { name: 'bad' } })).success, false);
  assert.equal((await call(player.socket, 'map:get_state', { roomId: 'different' })).success, false);
  assert.equal((await call(gm.socket, 'room:save')).success, true);
  const disk = JSON.parse(await fs.readFile(app.services.roomManager.repository.file('alpha'), 'utf8'));
  assert.equal(disk.schemaVersion, 2);
  assert.equal(disk.room.map, undefined);
  assert.equal(disk.room.scenes[0].props[0].secretNotes, 'SENTINEL');
  const { RoomManager } = require('../src/state/RoomManager');
  const reload = new RoomManager(path.join(app.directory, 'rooms.json'));
  await reload.init();
  assert.equal(reload.getRoom('alpha').map, reload.getRoom('alpha').scenes[0]);
  assert.equal(reload.getRoom('alpha').access.ownerId, gm.identity);
});
test('authoritative replacements, ownership, movement budget and revocation', async t => {
  const app = await setup(t);
  const gm = await app.client(); const player = await app.client();
  const view = follow(player.socket);
  await call(gm.socket, 'room:create', { roomId: 'movement' });
  await call(gm.socket, 'room:join', { roomId: 'movement', username: 'MJ' });
  const invitation = await call(gm.socket, 'room:invite');
  await call(player.socket, 'room:join', { roomId: 'movement', username: 'Hero', invitationCode: invitation.code });
  const forged = await call(player.socket, 'char:create', { name: 'Hero', raceId: 'humain', classId: 'guerrier', attributes: { force: 18, dexterite: 18, intelligence: 8, charisme: 8 } });
  assert.equal(forged.success, true);
  const room = app.services.roomManager.getRoom('movement');
  const slot = forged.character.slot;
  room.map.tokens = [{ id: 'hero', type: 'player', slot, x: 0, y: 0, size: 40 }, { id: 'hidden', type: 'monster', x: 100, y: 100, hidden: true, name: 'PRIVATE_SENTINEL' }];
  room.map.currentTurn = { slot, round: 1, timestamp: 1 };
  const moved = await call(player.socket, 'map:move_token', { tokenId: 'hero', x: 200, y: 0, operationId: 'first' });
  assert.equal(moved.success, true);
  // Same operation is replayed without reapplying effects or consuming budget.
  assert.equal((await call(player.socket, 'map:move_token', { tokenId: 'hero', x: 200, y: 0, operationId: 'first' })).success, true);
  assert.equal((await call(player.socket, 'map:move_token', { tokenId: 'hero', x: 350, y: 0 })).success, false);
  assert.equal(room.map.tokens[0].x, 200);
  // Un état complet, puis de simples différences ; le refus en envoie une vide.
  await call(player.socket, 'map:get_state');
  assert.equal(view.full, 1);
  assert.equal(view.patches.at(-1), undefined);
  const authoritative = view.state;
  assert.deepEqual(authoritative.ownSlots, [forged.character.slot]);
  assert.equal(authoritative.map.tokens.find(token => token.id === 'hero').x, 200);
  assert.ok(!JSON.stringify(authoritative).includes('PRIVATE_SENTINEL'));
  assert.equal((await call(player.socket, 'map:move_token', { tokenId: 'hero', x: 201, y: 0, epoch: 'old' })).success, false);
  room.investigation.clues.push({ id: 'sealed', isSealed: true, content: 'SECRET' });
  assert.equal((await call(player.socket, 'investigation:add_deduction', { clueId: 'sealed', deduction: { text: 'bad', authorRole: 'mj' } })).success, false);
  room.investigation.clues.push({ id: 'public', deductions: [] });
  const deduction = await call(player.socket, 'investigation:add_deduction', { clueId: 'public', deduction: { text: 'test', author: 'forged', authorRole: 'mj' } });
  assert.equal(deduction.deduction.author, 'Hero');
  assert.equal(deduction.deduction.authorRole, 'player');
  await call(gm.socket, 'room:revoke', { memberId: app.services.roomService.getRoom('movement').users.find(u => u.identityId === player.identity).memberId });
  assert.equal((await call(player.socket, 'map:get_state')).success, false);
});

test('two server instances remain independent and unauthorized uploads are rejected', async t => {
  const a = await setup(t); const b = await setup(t);
  assert.notEqual(a.services.roomManager, b.services.roomManager);
  const response = await fetch(`${a.url}/api/upload?roomId=x`, { method: 'POST' });
  assert.equal(response.status, 401);
  assert.equal((await fetch(`${a.url}/uploads/example.svg`)).status, 404);
});

async function table(t) {
  const app = await setup(t);
  const gm = await app.client(); const player = await app.client();
  await call(gm.socket, 'room:create', { roomId: 'table' });
  await call(gm.socket, 'room:join', { roomId: 'table', username: 'MJ' });
  const { code } = await call(gm.socket, 'room:invite');
  await call(player.socket, 'room:join', { roomId: 'table', username: 'Ada', invitationCode: code });
  await call(player.socket, 'char:create', { name: 'Ada', raceId: 'humain', classId: 'guerrier', attributes: { force: 18, dexterite: 18, intelligence: 8, charisme: 8 } });
  const { token } = await call(gm.socket, 'map:spawn_player_token', { slot: 0, x: 200, y: 200 });
  return { ...app, gm, player, hero: token, room: app.services.roomManager.getRoom('table') };
}

test('un joueur lance les dés en son nom, sans se faire passer pour le MJ', async t => {
  const { gm, player } = await table(t);
  const seen = new Promise(resolve => gm.socket.once('dice:result', resolve));
  const roll = await call(player.socket, 'dice:roll', { formula: '2d6+3', isMJ: true, sender: 'MJ', target: { slot: 3, name: 'X' } });
  assert.equal(roll.success, true);
  assert.equal(roll.result.isMJ, false);
  assert.equal(roll.result.sender, 'Ada');
  assert.equal(roll.result.target, null);
  assert.equal((await seen).total, roll.result.total);
});

test('le MJ déplace librement ; les murs ne cèdent que sur demande explicite du MJ', async t => {
  const { gm, player, hero, room } = await table(t);
  const { token: orc } = await call(gm.socket, 'map:add_token', { token: { name: 'Orc', x: 300, y: 300 } });
  assert.equal((await call(gm.socket, 'map:move_token', { tokenId: orc.id, x: 2300, y: 300 })).success, true);
  room.map.walls.push({ id: 'w', x1: 250, y1: 0, x2: 250, y2: 1000 });
  assert.equal((await call(gm.socket, 'map:move_token', { tokenId: hero.id, x: 350, y: 200 })).success, false);
  assert.equal((await call(player.socket, 'map:move_token', { tokenId: hero.id, x: 350, y: 200, ignoreWalls: true })).success, false);
  assert.equal((await call(gm.socket, 'map:move_token', { tokenId: hero.id, x: 350, y: 200, ignoreWalls: true })).success, true);
});

test('hors combat le joueur explore ; pendant le tour d’une créature il attend', async t => {
  const { gm, player, hero, room } = await table(t);
  const { token: orc } = await call(gm.socket, 'map:add_token', { token: { name: 'Orc', x: 300, y: 300 } });
  assert.equal((await call(player.socket, 'map:move_token', { tokenId: hero.id, x: 400, y: 200 })).success, true);
  assert.equal((await call(player.socket, 'map:move_token', { tokenId: hero.id, x: 600, y: 200 })).success, true);
  assert.equal((await call(gm.socket, 'turn:roll_initiative')).result.turnOrder.length, 2);
  await call(gm.socket, 'turn:set', { id: orc.id });
  assert.equal((await call(player.socket, 'map:move_token', { tokenId: hero.id, x: 610, y: 200 })).success, false);
  assert.equal((await call(player.socket, 'turn:finish')).success, false);
  for (const event of ['turn:next', 'turn:previous', 'turn:edit', 'turn:end_combat', 'map:update_token']) assert.equal((await call(player.socket, event, { id: orc.id, tokenId: orc.id, fields: { hp: 0 } })).success, false, event);
  await call(gm.socket, 'turn:end_combat');
  assert.equal(room.map.currentTurn, null);
  assert.equal((await call(player.socket, 'map:move_token', { tokenId: hero.id, x: 610, y: 200 })).success, true);
});

test('un joueur entrant dans un téléporteur emmène la table ; il n’en connaît pas la position', async t => {
  const { gm, player, hero, room } = await table(t);
  const { scene } = await call(gm.socket, 'scene:create', { scene: { name: 'Crypte' } });
  const { teleporter } = await call(gm.socket, 'scene:add_teleporter', { teleporter: { x: 400, y: 200, targetSceneId: scene.id, targetX: 50, targetY: 60 } });
  assert.deepEqual((await call(player.socket, 'map:get_state')).map.teleporters, []);
  const first = room.activeSceneId;
  assert.equal((await call(player.socket, 'map:move_token', { tokenId: hero.id, x: 300, y: 200 })).success, true);
  assert.equal(room.activeSceneId, first);
  const switched = new Promise(resolve => player.socket.once('scene:switched', resolve));
  assert.equal((await call(player.socket, 'map:move_token', { tokenId: hero.id, x: 395, y: 200 })).success, true);
  assert.equal((await switched).activeSceneId, scene.id);
  assert.equal(room.activeSceneId, scene.id);
  assert.deepEqual([room.map.tokens[0].x, room.map.tokens[0].y], [50, 60]);
  assert.ok(teleporter.id);
});

test('chacun n’efface que ses propres tracés, le MJ tous', async t => {
  const { gm, player, room } = await table(t);
  const stroke = id => ({ stroke: { id, author: 'Usurpé', points: [{ x: 1, y: 1 }] } });
  await call(gm.socket, 'draw:stroke', stroke('gm1'));
  await call(player.socket, 'draw:stroke', stroke('p1'));
  await call(player.socket, 'draw:stroke', stroke('p2'));
  assert.equal(room.map.drawings.find(d => d.id === 'p1').author, 'Ada');
  assert.equal((await call(player.socket, 'draw:stroke', stroke('gm1'))).success, false);
  assert.equal((await call(player.socket, 'draw:erase', { drawingId: 'gm1' })).success, false);
  assert.equal((await call(player.socket, 'draw:erase', { drawingId: 'p1' })).success, true);
  const { map } = await call(player.socket, 'map:get_state');
  assert.deepEqual(map.drawings.map(d => [d.id, d.mine]), [['gm1', false], ['p2', true]]);
  assert.equal((await call(player.socket, 'draw:clear', { all: true })).success, false);
  assert.equal((await call(player.socket, 'draw:clear', {})).success, true);
  assert.deepEqual(room.map.drawings.map(d => d.id), ['gm1']);
  assert.equal((await call(gm.socket, 'draw:erase', { drawingId: 'gm1' })).success, true);
});
