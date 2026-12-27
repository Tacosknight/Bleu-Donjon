'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const net = require('node:net');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const { freePort, answers } = require('../scripts/launcher/launch');
const root = path.join(__dirname, '..'), read = name => fs.readFileSync(path.join(root, name), 'utf8');

test('le lanceur contourne un port occupé et ne le prend pas pour Bleu Donjon', async t => {
  const other = net.createServer(socket => socket.end('autre programme'));
  await new Promise(resolve => other.listen(0, resolve));
  t.after(() => other.close());
  const { port } = other.address();
  assert.equal(await answers(port), false);
  const found = await freePort(port);
  assert.ok(found > port && found <= port + 10);
});

test('le Node.js fourni convient au projet, avec une empreinte pour chaque ordinateur', () => {
  const [version, ...files] = read('scripts/launcher/node-runtime.txt').trim().split(/\r?\n/);
  assert.match(version, /^v(2[1-9]|[3-9]\d)\.\d+\.\d+$/);
  assert.equal(files.length, 6);
  for (const file of files) assert.match(file, new RegExp(`^[0-9a-f]{64} node-${version.replaceAll('.', '\\.')}-(win|darwin|linux)-(x64|arm64)\\.(zip|tar\\.gz|tar\\.xz)$`));
  assert.equal(spawnSync(process.execPath, [path.join(root, 'scripts/launcher/check-node.js')]).status, 0);
});

test('les fichiers lus par Windows restent en ASCII', () => {
  for (const name of ['start.bat', 'scripts/launcher/get-node.ps1']) assert.doesNotMatch(read(name), /[^\x00-\x7f]/, name);
});
