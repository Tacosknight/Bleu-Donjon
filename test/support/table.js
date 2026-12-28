'use strict';
// Une vraie table de test : serveur, MJ et deux joueurs connectés.
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const { io } = require('socket.io-client');
const { createServer } = require('../../src/createServer');
const follow = require('./follow');

const call = (socket, event, data = {}) => new Promise((resolve, reject) => {
  socket.timeout(4000).emit(event, data, (error, result) => error ? reject(error) : resolve(result));
});
const ok = async (...args) => { const result = await call(...args); assert.equal(result.success, true, `${args[1]} : ${result.error}`); return result; };
/** `why` : ce que doit dire le refus. */
const refused = async (socket, event, data, why) => {
  const result = await call(socket, event, data);
  assert.equal(result.success, false, `${event} aurait dû être refusé`);
  if (why) assert.match(result.error, why, event);
};

// Une table : MJ, Ada (héros placé en 200,200) et Bob. `received` contient tout ce que reçoit chaque navigateur.
// `asking` : garder les demandes au MJ et le compteur d'actions, coupés ici pour les tests qui ne parlent pas d'eux.
async function table(t, { asking = false, ...options } = {}) {
  const directory = await fs.mkdtemp(path.join(os.tmpdir(), 'foundry-options-'));
  const app = await createServer({ dataDirectory: directory, ...options });
  await new Promise(resolve => app.server.listen(0, '127.0.0.1', resolve));
  const url = `http://127.0.0.1:${app.server.address().port}`;
  const sockets = [];
  t.after(async () => { sockets.forEach(s => s.disconnect()); await app.close(); await fs.rm(directory, { recursive: true, force: true }); });
  const client = async () => {
    const response = await fetch(`${url}/api/session`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' });
    const cookie = response.headers.get('set-cookie').split(';')[0];
    const socket = Object.assign(io(url, { extraHeaders: { Cookie: cookie }, transports: ['websocket'], reconnection: false }), { cookie, url });
    sockets.push(socket);
    socket.received = [];
    socket.view = follow(socket);
    socket.onAny((event, payload) => socket.received.push({ event, payload }));
    await new Promise((resolve, reject) => { socket.once('connect', resolve); socket.once('connect_error', reject); });
    return socket;
  };
  const gm = await client(), ada = await client(), bob = await client();
  await ok(gm, 'room:create', { roomId: 'table' });
  await ok(gm, 'room:join', { roomId: 'table', username: 'MJ' });
  if (!asking) await ok(gm, 'campaign:update_settings', { settings: { approvals: false, turnActions: false } });
  const joined = {};
  for (const [name, socket] of [['Ada', ada], ['Bob', bob]]) {
    const { code } = await ok(gm, 'room:invite');
    joined[name] = await ok(socket, 'room:join', { roomId: 'table', username: name, invitationCode: code });
    await ok(socket, 'char:create', { name, raceId: 'humain', classId: 'guerrier', color: name === 'Ada' ? '#3b82f6' : '#22c55e', attributes: { force: 18, dexterite: 18, intelligence: 8, charisme: 8 } });
  }
  const room = app.services.roomManager.getRoom('table');
  const { token: hero } = await ok(gm, 'map:spawn_player_token', { slot: room.characters.find(c => c.name === 'Ada').slot, x: 200, y: 200 });
  return { app, directory, gm, ada, bob, joined, room, hero };
}
// Un aller-retour garantit que les diffusions précédentes sont arrivées.
const settle = (...sockets) => Promise.all(sockets.map(s => call(s, 'dice:saved_list')));
module.exports = { call, ok, refused, table, settle };
