'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');
const { io } = require('socket.io-client');
const { ok, refused, table, settle } = require('./support/table');
const follow = require('./support/follow');

/** Fichier WAV valable, d'une seconde par défaut. */
function wav(seconds = 1) {
  const size = Math.round(8000 * seconds), data = Buffer.alloc(44 + size, 128);
  data.write('RIFF', 0); data.writeUInt32LE(36 + size, 4); data.write('WAVEfmt ', 8); data.writeUInt32LE(16, 16);
  data.writeUInt16LE(1, 20); data.writeUInt16LE(1, 22); data.writeUInt32LE(8000, 24); data.writeUInt32LE(8000, 28); data.writeUInt16LE(1, 32); data.writeUInt16LE(8, 34);
  data.write('data', 36); data.writeUInt32LE(size, 40);
  return data;
}
async function send(user, buffer, { name = 'Pluie', kind = 'music' } = {}) {
  const form = new FormData();
  form.append('file', new Blob([buffer]), 'son');
  const response = await fetch(`${user.url}/api/sounds?${new URLSearchParams({ roomId: 'table', name, kind })}`, { method: 'POST', headers: { Cookie: user.cookie }, body: form });
  return { status: response.status, ...await response.json() };
}
const read = (user, url, headers = {}) => fetch(user.url + url, { headers: { Cookie: user.cookie, ...headers } });
const files = directory => fs.readdir(path.join(directory, 'sounds'));
async function screenOf(t, gm) {
  const socket = Object.assign(io(gm.url, { extraHeaders: { Cookie: gm.cookie }, transports: ['websocket'], reconnection: false }), { received: [] });
  t.after(() => socket.disconnect());
  socket.view = follow(socket);
  socket.onAny((event, payload) => socket.received.push({ event, payload }));
  await new Promise(resolve => socket.once('connect', resolve));
  await ok(socket, 'room:join', { roomId: 'table', username: 'Écran', view: 'screen' });
  return socket;
}
const effects = socket => socket.received.filter(r => r.event === 'sound:effect').length;

test('un son reste inconnu des joueurs jusqu’à ce qu’ils l’entendent', async t => {
  const { gm, ada } = await table(t);
  const { soundId } = await send(gm, wav(), { name: 'SECRET Thème du traître' });
  const { soundId: door } = await send(gm, wav(0.2), { name: 'SECRET Porte', kind: 'effect' });
  await settle(gm, ada);
  const sound = gm.view.state.sound.list.find(s => s.id === soundId);
  assert.equal((await read(gm, sound.url)).status, 200);
  assert.equal((await read(ada, sound.url)).status, 404);

  const before = Date.now();
  await ok(gm, 'sound:play', { soundId });
  await ok(gm, 'sound:play', { soundId: door });
  await settle(gm, ada);
  const { music } = ada.view.state.sound;
  assert.equal(music.url, sound.url);
  assert.ok(music.startedAt >= before && music.startedAt <= Date.now());
  assert.equal(effects(ada), 1);
  // Lecture par morceaux, pour reprendre au milieu d'une musique.
  const part = await read(ada, music.url, { Range: 'bytes=100-199' });
  assert.deepEqual([part.status, part.headers.get('content-type'), (await part.arrayBuffer()).byteLength], [206, 'audio/wav', 100]);
  assert.doesNotMatch(JSON.stringify(ada.received), /SECRET/);
  await ok(gm, 'sound:stop', {});
  await settle(ada);
  assert.equal(ada.view.state.sound.music, null);
});

test('sortie « écran de table » : les joueurs ne reçoivent rien, et pas d’écho dans le même navigateur', async t => {
  const { gm, ada } = await table(t);
  const { soundId } = await send(gm, wav()), { soundId: door } = await send(gm, wav(0.2), { kind: 'effect' });
  assert.equal((await ok(gm, 'sound:configure', { output: 'screen' })).noScreen, true);
  const screen = await screenOf(t, gm);
  await settle(gm);
  assert.equal(gm.view.state.sound.elsewhere, true);
  assert.equal((await ok(gm, 'sound:play', { soundId })).noScreen, false);
  await ok(gm, 'sound:play', { soundId: door });
  await settle(gm, ada);
  assert.ok(screen.view.state.sound.music);
  assert.equal(effects(screen), 1);
  assert.deepEqual([ada.view.state.sound.music, effects(ada)], [null, 0]);
  assert.equal((await read(ada, screen.view.state.sound.music.url)).status, 404);
  // Le MJ élargit la sortie : la musique en cours arrive aux joueurs.
  await ok(gm, 'sound:configure', { output: 'all', musicVolume: 35 });
  await settle(ada);
  assert.equal(ada.view.state.sound.musicVolume, 35);
  assert.equal((await read(ada, ada.view.state.sound.music.url)).status, 200);
  screen.disconnect();
  for (let i = 0; i < 40 && gm.view.state.sound.elsewhere; i++) await new Promise(resolve => setTimeout(resolve, 25));
  assert.equal(gm.view.state.sound.elsewhere, undefined);
});

test('seul le MJ gère les sons, et un fichier douteux est refusé', async t => {
  const { gm, ada, directory } = await table(t, { mediaQuota: 30000 });
  assert.equal((await send(ada, wav())).status, 403);
  for (const [buffer, status] of [[Buffer.from('<script>alert(1)</script>'), 400], [Buffer.alloc(0), 400], [Buffer.from([0xff, 0xf1, 0x50, 0x80, 0, 0, 0, 0, 0, 0, 0, 0]), 400]]) assert.equal((await send(gm, buffer)).status, status);
  assert.equal((await send(gm, wav(), { kind: 'autre' })).status, 400);
  assert.equal((await send(gm, wav(), { name: '  ' })).status, 400);
  const { soundId } = await send(gm, wav(2));
  assert.equal((await send(gm, wav(2))).status, 413); // espace de la campagne
  assert.equal((await files(directory)).length, 1);
  for (const [event, data] of [['sound:play', { soundId }], ['sound:stop', {}], ['sound:configure', { output: 'all' }], ['sound:update', { soundId, fields: { name: 'x' } }], ['sound:delete', { soundId }]]) await refused(ada, event, data);
  for (const data of [{ output: 'autre' }, { musicVolume: 101 }, { effectVolume: '5' }]) await refused(gm, 'sound:configure', data);
  for (const id of ['../identities', '__proto__', null]) await refused(gm, 'sound:play', { soundId: id });
  await ok(gm, 'sound:update', { soundId, fields: { name: 'Orage' } });
  await ok(gm, 'sound:play', { soundId });
  await ok(gm, 'sound:delete', { soundId });
  await settle(gm, ada);
  assert.deepEqual([gm.view.state.sound.list, gm.view.state.sound.music, ada.view.state.sound.music], [[], null, null]);
  assert.deepEqual(await files(directory), []);
});

test('les sons suivent l’archive de la campagne, et survivent à un retour en arrière', async t => {
  const { gm, directory } = await table(t);
  await send(gm, wav(), { name: 'Taverne' });
  const saved = await ok(gm, 'room:snapshot:create', { name: 'Avant' });
  await send(gm, wav(0.3), { name: 'Porte', kind: 'effect' });
  const archive = Buffer.from(await (await read(gm, '/api/campaigns/archive?roomId=table')).arrayBuffer());
  const load = async (query, file = archive) => {
    const form = new FormData();
    form.append('file', new Blob([file]), 'a.zip');
    return (await fetch(`${gm.url}/api/campaigns/import?${query}`, { method: 'POST', headers: { Cookie: gm.cookie }, body: form })).json();
  };
  assert.deepEqual(await load('name=Copie'), { success: true, name: 'Copie', missing: 0 });
  assert.equal((await files(directory)).length, 4);
  await ok(gm, 'room:snapshot:restore', { snapshotId: saved.result.id });
  await settle(gm);
  assert.deepEqual(gm.view.state.sound.list.map(s => s.name), ['Taverne', 'Porte']);
  // Remplacer la partie par sa propre archive ne double pas les sons.
  assert.equal((await load('roomId=table')).success, true);
  await settle(gm);
  assert.equal(gm.view.state.sound.list.length, 2);
  assert.equal((await files(directory)).length, 4);
  // Une archive refusée ne laisse aucun fichier.
  assert.equal((await load('name=Copie')).success, false);
  assert.equal((await files(directory)).length, 4);
});
