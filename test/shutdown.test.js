'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const net = require('node:net');
const os = require('node:os');
const path = require('node:path');
const { createServer } = require('../src/createServer');

test('l’arrêt n’attend pas une connexion ouverte sans requête', { timeout: 20000 }, async t => {
  const directory = await fs.mkdtemp(path.join(os.tmpdir(), 'foundry-arret-'));
  t.after(() => fs.rm(directory, { recursive: true, force: true }));
  const instance = await createServer({ dataDirectory: directory, allowedOrigins: [] });
  await new Promise(resolve => instance.server.listen(0, '127.0.0.1', resolve));
  // Un navigateur ouvre ainsi des connexions d'avance. Docker tue le serveur après dix secondes.
  const idle = net.connect(instance.server.address().port, '127.0.0.1');
  idle.on('error', () => {});
  t.after(() => idle.destroy());
  await new Promise(resolve => instance.server.once('connection', resolve));
  const started = Date.now();
  const late = Symbol('trop long');
  let timer;
  const result = await Promise.race([instance.close(), new Promise(resolve => { timer = setTimeout(resolve, 8000, late); })]);
  clearTimeout(timer);
  assert.notEqual(result, late, 'arrêt bloqué par une connexion inactive');
  assert.ok(Date.now() - started < 5000);
});
