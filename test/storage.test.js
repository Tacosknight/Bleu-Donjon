'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const { CampaignStore, SCHEMA_VERSION, directoryName, expiredBackups } = require('../src/persistence/CampaignStore');
const CampaignRepository = require('../src/persistence/CampaignRepository');
const { createServer } = require('../src/createServer');

// Répertoire de données produit par le code publié de la v1.1.0 (deux campagnes, un MJ, une joueuse).
const FIXTURE = path.join(__dirname, 'fixtures/v1.1');
const silent = { log() {}, warn() {}, error() {} };
async function directory(t, fixture) {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'foundry-storage-'));
  t.after(() => fs.rm(dir, { recursive: true, force: true }));
  if (fixture) await fs.cp(fixture, dir, { recursive: true });
  return dir;
}
const room = (extra = {}) => ({ characters: [], scenes: [{ id: 's' }], ...extra });
const exists = file => fs.access(file).then(() => true, () => false);

test('une installation v1.1 s’ouvre sans perte et rooms.json reste intact', async t => {
  const dir = await directory(t, FIXTURE);
  const file = path.join(dir, 'identities.json');
  const identities = JSON.parse(await fs.readFile(file, 'utf8'));
  for (const session of Object.values(identities.sessions)) session.expiresAt = Date.now() + 1e9;
  await fs.writeFile(file, JSON.stringify(identities));
  const source = await fs.readFile(path.join(dir, 'rooms.json'), 'utf8');
  const { rooms } = JSON.parse(source);
  const cookies = JSON.parse(await fs.readFile(path.join(dir, 'cookies.json'), 'utf8'));

  for (const start of ['migration', 'redémarrage']) {
    const app = await createServer({ dataDirectory: dir });
    await new Promise(resolve => app.server.listen(0, '127.0.0.1', resolve));
    const url = `http://127.0.0.1:${app.server.address().port}`;
    const get = (where, cookie) => fetch(url + where, { headers: { cookie } });
    const { campaigns } = await (await get('/api/campaigns', cookies.gm)).json();
    assert.deepEqual(campaigns.map(c => [c.name, c.role, c.owner, c.players]).sort(), [['table-ronde', 'mj', true, 1], ['Été à Brême', 'mj', true, 1]], start);
    for (const [id, before] of Object.entries(rooms)) {
      const after = app.services.roomManager.getRoom(id);
      const scene = before.scenes[0], opened = after.scenes[0];
      for (const key of ['access', 'assets', 'history', 'snapshots', 'investigation', 'epoch', 'createdAt']) assert.deepEqual(after[key], before[key], key);
      for (const key of ['id', 'name', 'tokens', 'walls', 'lights', 'props', 'traps', 'zones', 'teleporters', 'drawings', 'backgroundUrl', 'lightingMode', 'turnSystem']) assert.deepEqual(opened[key], scene[key], key);
      assert.deepEqual(after.characters.map(c => ({ ...c, socketId: 0 })), before.characters.map(c => ({ ...c, socketId: 0 })));
      assert.ok(Object.keys(opened.fog.tiles).length, 'le brouillard révélé est conservé');
      // Depuis la v1.9, les modèles de la campagne sont dans la bibliothèque de son MJ.
      const shared = app.services.library.list(before.access.ownerId).entries.map(entry => entry.id);
      for (const entry of before.library || []) assert.ok(shared.includes(entry.id), entry.name);
      const image = await get(scene.backgroundUrl, cookies.gm);
      assert.equal(image.status, 200);
      assert.equal((await get(scene.backgroundUrl, cookies.player)).status, 200);
    }
    await app.close();
    assert.equal(await fs.readFile(path.join(dir, 'rooms.json'), 'utf8'), source);
  }
  assert.ok((await fs.readdir(path.join(dir, 'backups'))).some(name => name.includes('avant-v1.5')));
});

test('une migration interrompue à n’importe quelle étape laisse l’original et se reprend', async t => {
  const steps = ['mkdir', 'open', 'readFile', 'rename', 'rmdir'];
  let interruptions = 0;
  for (let failAt = 1; ; failAt++) {
    const dir = await directory(t, FIXTURE);
    const source = await fs.readFile(path.join(dir, 'rooms.json'));
    let count = 0, stopped = false;
    // Après la panne, plus rien ne s'écrit : comme une coupure, sans nettoyage possible.
    const failing = Object.assign({}, fs, Object.fromEntries([...steps, 'rm', 'unlink'].map(name => [name, async (...args) => {
      if (stopped || (steps.includes(name) && ++count === failAt)) { stopped = true; throw Object.assign(new Error('coupure'), { code: 'EIO' }); }
      return fs[name](...args);
    }])));
    const interrupted = await new CampaignStore(dir, { fs: failing, log: silent }).load().then(() => false, () => true);
    assert.ok((await fs.readFile(path.join(dir, 'rooms.json'))).equals(source), `étape ${failAt}`);
    const names = Object.keys(await new CampaignStore(dir, { log: silent }).load());
    assert.deepEqual(names.sort(), ['table-ronde', 'Été à Brême'], `étape ${failAt}`);
    assert.ok(!(await fs.readdir(dir)).some(name => name.startsWith('campaigns.tmp-')));
    if (!stopped) break;
    if (interrupted) interruptions++;
  }
  assert.ok(interruptions > 10, `${interruptions} points d’interruption essayés`);
});

test('chaque campagne a son dossier ; seule celle qui change est réécrite', async t => {
  const dir = await directory(t);
  const store = new CampaignStore(dir, { log: silent });
  assert.deepEqual(Object.keys(await store.load()), []);
  const names = ['Donjon', 'donjon', 'Été', 'Ete', '__proto__', 'CON', '東京'];
  for (const name of names) await store.save(name, room({ name }));
  assert.equal(new Set(names.map(name => directoryName(name).toLowerCase())).size, names.length);
  assert.match(directoryName('Été à Brême'), /^ete-a-breme-[0-9a-f]{12}$/);
  const before = await fs.stat(store.file('Été'));
  await store.save('Donjon', room({ changed: true }));
  await store.save('Été', room({ name: 'Été' }));
  assert.equal((await fs.stat(store.file('Été'))).mtimeMs, before.mtimeMs);
  const reload = await new CampaignStore(dir, { log: silent }).load();
  assert.deepEqual(Object.keys(reload).sort(), [...names].sort());
  assert.equal(reload.Donjon.changed, true);
  assert.equal(reload.donjon.name, 'donjon');
});

test('l’état est figé à l’appel, et un échec d’écriture ne touche ni l’ancien fichier ni les autres campagnes', async t => {
  const dir = await directory(t);
  let failing = false;
  const store = new CampaignStore(dir, { log: silent, fs: Object.assign({}, fs, { rename: async (...args) => { if (failing && args[1].includes('casse')) throw Object.assign(new Error('disque'), { code: 'EIO' }); return fs.rename(...args); } }) });
  await store.load();
  const value = room({ hp: 1 });
  const pending = store.save('casse', value);
  value.hp = 2;
  await pending;
  assert.equal(JSON.parse(await fs.readFile(store.file('casse'), 'utf8')).room.hp, 1);
  failing = true;
  const [bad, good] = await Promise.allSettled([store.save('casse', value), store.save('autre', room())]);
  assert.deepEqual([bad.status, good.status], ['rejected', 'fulfilled']);
  assert.equal(JSON.parse(await fs.readFile(store.file('casse'), 'utf8')).room.hp, 1);
  assert.deepEqual((await fs.readdir(path.dirname(store.file('casse')))).filter(name => name.endsWith('.tmp')), []);
  await assert.rejects(store.flush(), /disque/);
  failing = false;
  await store.save('casse', value);
  await store.flush();
});

test('une campagne illisible ou trop récente est isolée, jamais écrasée', async t => {
  const dir = await directory(t);
  const store = new CampaignStore(dir, { log: silent });
  await store.load();
  for (const name of ['bonne', 'abimee', 'future']) await store.save(name, room());
  await fs.writeFile(store.file('abimee'), '{coupé');
  await fs.writeFile(store.file('future'), JSON.stringify({ schemaVersion: SCHEMA_VERSION + 1, id: 'future', revision: 1, room: { inconnu: true } }));
  const again = new CampaignStore(dir, { log: silent });
  assert.deepEqual(Object.keys(await again.load()), ['bonne']);
  assert.equal(again.problems.length, 2);
  assert.ok(again.problems.some(p => /plus récente/.test(p.error)));
  await assert.rejects(again.save('abimee', room()), /existe déjà/);
  assert.equal(await fs.readFile(again.file('abimee'), 'utf8'), '{coupé');
});

test('les sauvegardes automatiques s’espacent avec le temps et se relisent', async t => {
  const dir = await directory(t);
  let now = Date.UTC(2027, 0, 1);
  const store = new CampaignStore(dir, { now: () => now, log: silent });
  await store.load();
  for (let i = 0; i < 40; i++) { await store.save('longue', room({ i })); now += 60000; } // 40 minutes, une écriture par minute
  assert.equal((await store.listBackups('longue')).length, 4);
  const [latest] = await store.listBackups('longue');
  assert.equal((await store.readBackup('longue', latest.id)).i, 30);
  await assert.rejects(store.readBackup('longue', '../../identities'), /introuvable/);

  // Un an de parties : deux heures par jour, une sauvegarde toutes les dix minutes.
  let kept = [];
  const DAY = 86400000;
  for (let day = 0; day < 365; day++) for (let i = 0; i < 12; i++) {
    const time = Date.UTC(2027, 0, 1 + day, 20, i * 10);
    kept.push(time);
    const expired = new Set(expiredBackups(kept, time));
    kept = kept.filter(value => !expired.has(value));
  }
  const end = Math.max(...kept);
  assert.ok(kept.length < 60, `${kept.length} sauvegardes`);
  assert.ok(kept.some(time => end - time > 100 * DAY));
  assert.ok(kept.filter(time => end - time < 20 * DAY).length >= 20);
});

test('la corbeille garde une campagne 30 jours, puis la rend à la purge', async t => {
  const dir = await directory(t);
  let now = Date.now();
  const store = new CampaignStore(dir, { now: () => now, log: silent });
  await store.load();
  await store.save('perdue', room({ assets: { a: {} } }));
  const key = await store.remove('perdue');
  assert.equal(await store.exists('perdue'), false);
  assert.equal((await store.listTrash())[0].id, 'perdue');
  await store.save('perdue', room());
  await assert.rejects(store.restoreTrash(key), /déjà ce nom/);
  await store.remove('perdue');
  assert.deepEqual((await store.restoreTrash(key)).room.assets, { a: {} });
  now += 29 * 86400000;
  assert.equal((await store.purgeTrash()).length, 0);
  now += 2 * 86400000;
  assert.equal((await store.purgeTrash()).length, 1);
  assert.deepEqual(Object.keys(await new CampaignStore(dir, { log: silent }).load()), ['perdue']);
});

test('retour à l’ancien format : progression comprise, puis nouvelle migration possible', async t => {
  const dir = await directory(t, FIXTURE);
  const store = new CampaignStore(dir, { log: silent });
  const rooms = await store.load();
  rooms['table-ronde'].characters[0].hp = 3;
  await store.save('table-ronde', rooms['table-ronde']);
  const run = (...args) => spawnSync(process.execPath, [path.join(__dirname, '../scripts/campaign-rollback.js'), '--data-directory', dir, ...args], { encoding: 'utf8' });
  const source = await fs.readFile(path.join(dir, 'rooms.json'), 'utf8');
  assert.match(run().stdout, /Simulation/);
  assert.equal(await fs.readFile(path.join(dir, 'rooms.json'), 'utf8'), source);
  const applied = run('--apply');
  assert.equal(applied.status, 0, applied.stderr);
  // CampaignRepository est le lecteur, inchangé, des versions 1.1 à 1.4.
  const old = await new CampaignRepository(path.join(dir, 'rooms.json')).load();
  assert.equal(old.rooms['table-ronde'].characters[0].hp, 3);
  assert.equal(await exists(path.join(dir, 'campaigns')), false);
  assert.equal((await new CampaignStore(dir, { log: silent }).load())['table-ronde'].characters[0].hp, 3);
  assert.notEqual(run('--bogus').status, 0);
});

test('rattachement hors ligne d’une campagne déjà migrée', async t => {
  const dir = await directory(t);
  await fs.writeFile(path.join(dir, 'rooms.json'), JSON.stringify({ alpha: { characters: [], map: { tokens: [] } } }));
  await fs.writeFile(path.join(dir, 'identities.json'), JSON.stringify({ version: 1, identities: { alice: {} }, sessions: {} }));
  const store = new CampaignStore(dir, { log: silent });
  await store.load();
  const run = (...args) => spawnSync(process.execPath, [path.join(__dirname, '../scripts/campaign-admin.js'), '--data-directory', dir, '--campaign', 'alpha', '--identity', 'alice', ...args], { encoding: 'utf8' });
  assert.match(run().stdout, /Dry run/);
  assert.equal((await new CampaignStore(dir, { log: silent }).load()).alpha.access, undefined);
  assert.equal(run('--apply').status, 0);
  assert.equal((await new CampaignStore(dir, { log: silent }).load()).alpha.access.ownerId, 'alice');
  assert.match(run('--apply').stderr, /access record/);
});
