'use strict';
// Budget de la v1.4, tenu par la table de la v1.7 : MJ, co-MJ, 8 joueurs, écran de table,
// 60 murs et 100 explorations.
// Un déplacement doit prendre moins de 100 ms et coûter moins de 20 Ko par joueur.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');
const os = require('node:os');
const { io } = require('socket.io-client');
const { createServer } = require('../src/createServer');
const tactical = require('../src/rules/tactical');

const MAX_MS = 100;
const MAX_BYTES = 20 * 1024;
const MOVES = 16;
const PLAYERS = 8;
const call = (socket, event, data = {}) => new Promise((resolve, reject) => {
  socket.timeout(4000).emit(event, data, (error, result) => error ? reject(error) : resolve(result));
});
const median = values => [...values].sort((a, b) => a - b)[values.length >> 1];

test('un déplacement reste sous 100 ms et 20 Ko par joueur', async t => {
  const directory = await fs.mkdtemp(path.join(os.tmpdir(), 'foundry-perf-'));
  const app = await createServer({ dataDirectory: directory });
  await new Promise(resolve => app.server.listen(0, '127.0.0.1', resolve));
  const url = `http://127.0.0.1:${app.server.address().port}`;
  const clients = [];
  t.after(async () => { clients.forEach(c => c.socket.disconnect()); await app.close(); await fs.rm(directory, { recursive: true, force: true }); });

  async function client() {
    const response = await fetch(`${url}/api/session`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' });
    const socket = io(url, { extraHeaders: { Cookie: response.headers.get('set-cookie').split(';')[0] }, transports: ['websocket'], reconnection: false });
    const entry = { socket, bytes: 0, last: 0 };
    await new Promise((resolve, reject) => { socket.once('connect', resolve); socket.once('connect_error', reject); });
    socket.io.engine.on('packet', packet => {
      if (packet.type !== 'message') return;
      entry.bytes += Buffer.byteLength(String(packet.data));
      entry.last = performance.now();
    });
    clients.push(entry);
    return entry;
  }

  const gm = await client();
  await call(gm.socket, 'room:create', { roomId: 'perf' });
  await call(gm.socket, 'room:join', { roomId: 'perf', username: 'MJ' });
  const slots = [];
  for (let i = 0; i < PLAYERS; i++) {
    const player = await client();
    const { code } = await call(gm.socket, 'room:invite');
    assert.equal((await call(player.socket, 'room:join', { roomId: 'perf', username: `J${i}`, invitationCode: code })).success, true);
    const created = await call(player.socket, 'char:create', { name: `Héros ${i}`, color: ['#ef4444', '#3b82f6', '#10b981', '#a855f7', '#f97316', '#06b6d4', '#f43f5e', '#ef4444'][i], raceId: 'humain', classId: 'guerrier', attributes: { force: 18, dexterite: 18, intelligence: 8, charisme: 8 } });
    assert.equal(created.success, true, created.error);
    slots.push(created.character.slot);
  }
  for (const role of ['mj', 'screen']) {
    const guest = await client();
    const { code } = await call(gm.socket, 'room:invite', { as: role });
    const joined = await call(guest.socket, 'room:join', { roomId: 'perf', username: role, invitationCode: code, ...(role === 'screen' && { view: 'screen' }) });
    assert.equal(joined.user?.role, role, joined.error);
  }

  const manager = app.services.roomManager;
  const map = manager.getRoom('perf').map;
  map.walls = Array.from({ length: 60 }, (_, i) => {
    const x = 200 + (i % 10) * 220, y = 180 + Math.floor(i / 10) * 230;
    return { id: `w${i}`, x1: x, y1: y, x2: i % 2 ? x + 120 : x, y2: i % 2 ? y : y + 120, blocksMovement: true, blocksLight: true, wallType: 'wall' };
  });
  map.tokens = [
    ...slots.map((slot, i) => ({ id: `hero${i}`, type: 'player', slot, name: `Héros ${i}`, x: 60, y: 60 + i * 60, size: 40, hp: 20, maxHp: 20 })),
    ...Array.from({ length: 12 }, (_, i) => ({ id: `m${i}`, type: 'monster', name: `Créature ${i}`, x: 300 + i * 150, y: 350, size: 40, hp: 10, maxHp: 10 }))
  ];
  for (let i = 0; i < 100; i++) {
    const token = { type: 'player', x: 100 + (i * 197) % 2200, y: 100 + (i * 131) % 1400, size: 40 };
    manager.paintFog('perf', tactical.explorationPolygon(token, null, map));
  }
  await call(gm.socket, 'map:update_settings', { fogEnabled: true });
  await new Promise(resolve => setTimeout(resolve, 300));

  const times = [];
  const bytes = [];
  for (let i = 0; i < MOVES; i++) {
    // Une fois sur trois, le héros découvre une carte entièrement recouverte : le pire cas.
    if (i % 3 === 0) { await call(gm.socket, 'map:reset_fog'); await new Promise(resolve => setTimeout(resolve, 50)); }
    const mover = clients[1 + i % PLAYERS];
    for (const c of clients) c.bytes = c.last = 0;
    const start = performance.now();
    const moved = await call(mover.socket, 'map:move_token', { tokenId: `hero${i % PLAYERS}`, x: 60 + 30 * (1 + Math.floor(i / PLAYERS)), y: 60 + (i % PLAYERS) * 60, operationId: `op${i}` });
    assert.equal(moved.success, true, moved.error);
    // Laisse le temps à tous les messages qui en découlent d'arriver.
    await new Promise(resolve => setTimeout(resolve, 150));
    times.push(Math.max(...clients.map(c => c.last)) - start);
    bytes.push(Math.max(...clients.slice(1).map(c => c.bytes)));
  }
  t.diagnostic(`déplacement complet : médiane ${median(times).toFixed(1)} ms, maximum ${Math.max(...times).toFixed(1)} ms`);
  t.diagnostic(`trafic par participant : médiane ${(median(bytes) / 1024).toFixed(1)} Ko, maximum ${(Math.max(...bytes) / 1024).toFixed(1)} Ko`);
  assert.ok(median(times) < MAX_MS, `${median(times).toFixed(1)} ms par déplacement`);
  assert.ok(Math.max(...bytes) < MAX_BYTES, `${Math.max(...bytes)} octets par déplacement`);
});
