'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { io } = require('socket.io-client');
const { PairingService, deviceName } = require('../src/services/pairingService');
const { table, ok } = require('./support/table');

const PHONE = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 Version/18.0 Mobile/15E148 Safari/604.1';
/** Requête d'un navigateur : son cookie, sa réponse, et le cookie qu'il en garde. */
async function api(url, path, { cookie, method = 'GET', body, agent = PHONE } = {}) {
  const response = await fetch(`${url}/api${path}`, { method, headers: { 'User-Agent': agent, ...(cookie && { Cookie: cookie }), ...(body && { 'Content-Type': 'application/json' }) }, ...(body && { body: JSON.stringify(body) }) });
  return { status: response.status, cookie: response.headers.get('set-cookie')?.split(';')[0], ...await response.json() };
}
const connect = (url, cookie) => new Promise((resolve, reject) => {
  const socket = io(url, { extraHeaders: { Cookie: cookie }, transports: ['websocket'], reconnection: false });
  socket.once('connect', () => resolve(socket));
  socket.once('connect_error', reject);
});
const pair = gm => api(gm.url, '/session/pair', { method: 'POST', cookie: gm.cookie, body: { roomId: 'table' } });
const claim = (gm, code, cookie) => api(gm.url, '/session/pair/claim', { method: 'POST', cookie, body: { code } });

test('le téléphone du MJ joue avec la même identité, sans participant de plus', async t => {
  const { gm, app } = await table(t);
  const { members: before } = await ok(gm, 'room:members:list');
  const { code, seconds } = await pair(gm);
  assert.equal(seconds, 120);
  const told = new Promise(resolve => gm.once('session:linked', resolve));
  const linked = await claim(gm, code);
  assert.deepEqual([linked.success, linked.roomId, linked.username], [true, 'table', 'MJ']);
  assert.deepEqual(await told, { device: 'iPhone, Safari' });

  const phone = await connect(gm.url, linked.cookie);
  t.after(() => phone.disconnect());
  await ok(phone, 'room:join', { roomId: 'table', username: 'MJ' });
  await ok(phone, 'map:add_token', { token: { name: 'Orc', x: 100, y: 100 } });
  assert.equal((await ok(gm, 'room:members:list')).members.length, before.length);
  assert.equal(Object.keys(app.services.roomManager.getRoom('table').access.members).length, 3);
});

test('un code déjà utilisé, expiré, annulé ou remplacé est refusé', async t => {
  const { gm, app } = await table(t);
  const refused = async code => { const r = await claim(gm, code); assert.deepEqual([r.status, r.cookie], [400, undefined]); assert.match(r.error, /expiré ou a déjà servi/); };

  const { code } = await pair(gm);
  // Deux téléphones au même instant : un seul passe.
  const both = await Promise.all([claim(gm, code), claim(gm, code)]);
  assert.equal(both.filter(r => r.success).length, 1);
  await refused(code);

  const old = await pair(gm), current = await pair(gm);
  await refused(old.code);
  app.services.pairing.now = () => Date.now() + 121000;
  await refused(current.code);
  app.services.pairing.now = Date.now;
  const cancelled = await pair(gm);
  await api(gm.url, '/session/pair', { method: 'DELETE', cookie: gm.cookie });
  await refused(cancelled.code);
  for (const code of [undefined, '', 'x'.repeat(200), { a: 1 }]) await refused(code);
});

test('un téléphone retiré perd l’accès sur-le-champ', async t => {
  const { gm } = await table(t);
  const { cookie } = await claim(gm, (await pair(gm)).code);
  const phone = await connect(gm.url, cookie);
  await ok(phone, 'room:join', { roomId: 'table', username: 'MJ' });

  const { devices, canManage } = await api(gm.url, '/session/devices', { cookie: gm.cookie });
  assert.equal(canManage, true);
  assert.deepEqual(devices.map(d => [d.current, d.linked]), [[true, false], [false, true]]);
  assert.ok(!JSON.stringify(devices).includes(cookie.split('=')[1]));

  const revoked = new Promise(resolve => phone.once('session:revoked', resolve));
  const closed = new Promise(resolve => phone.once('disconnect', resolve));
  const removed = await api(gm.url, `/session/devices/${devices[1].id}`, { method: 'DELETE', cookie: gm.cookie });
  assert.equal(removed.devices.length, 1);
  await Promise.all([revoked, closed]);
  assert.equal((await api(gm.url, '/campaigns', { cookie })).status, 401);
  assert.equal((await api(gm.url, '/session', { cookie })).authenticated, false);
  await assert.rejects(connect(gm.url, cookie), /Session requise/);
  await ok(gm, 'map:get_state'); // l'ordinateur, lui, continue
});

test('un appareil lié ne crée pas de code et ne retire personne ; un joueur non plus', async t => {
  const { gm, ada } = await table(t);
  const { cookie } = await claim(gm, (await pair(gm)).code);
  assert.equal((await api(gm.url, '/session/pair', { method: 'POST', cookie, body: { roomId: 'table' } })).status, 403);
  const { devices, canManage } = await api(gm.url, '/session/devices', { cookie });
  assert.equal(canManage, false);
  const pc = devices.find(d => !d.current);
  assert.equal((await api(gm.url, `/session/devices/${pc.id}`, { method: 'DELETE', cookie })).status, 403);
  assert.equal((await api(gm.url, '/session/pair', { method: 'POST', cookie: ada.cookie, body: { roomId: 'table' } })).status, 403);
  // Ada ne voit que ses propres navigateurs et ne peut pas en retirer un autre.
  assert.equal((await api(gm.url, '/session/devices', { cookie: ada.cookie })).devices.length, 1);
  assert.equal((await api(gm.url, `/session/devices/${pc.id}`, { method: 'DELETE', cookie: ada.cookie })).status, 404);
  await ok(gm, 'map:get_state');
});

test('lier de nouveau le même téléphone ne laisse qu’une session', async t => {
  const { gm } = await table(t);
  const first = await claim(gm, (await pair(gm)).code);
  const second = await claim(gm, (await pair(gm)).code, first.cookie);
  assert.equal((await api(gm.url, '/session/devices', { cookie: gm.cookie })).devices.length, 2);
  assert.equal((await api(gm.url, '/campaigns', { cookie: first.cookie })).status, 401);
  assert.equal((await api(gm.url, '/campaigns', { cookie: second.cookie })).campaigns.length, 1);
});

test('nom de l’appareil', () => {
  assert.equal(deviceName('Mozilla/5.0 (Linux; Android 15; Pixel 9) AppleWebKit/537.36 Chrome/143.0 Mobile Safari/537.36'), 'Téléphone Android, Chrome');
  assert.equal(deviceName(undefined), 'Appareil');
  assert.ok(new PairingService({}).open('a').code.length > 40);
});
