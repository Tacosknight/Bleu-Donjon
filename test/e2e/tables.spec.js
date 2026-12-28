'use strict';
const { test, expect } = require('@playwright/test');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const { createServer } = require('../../src/createServer');

let instance, directory, url;
const origins = [];
const shot = (page, name) => process.env.SHOTS && page.screenshot({ path: path.join(process.env.SHOTS, `${name}.png`) });
test.beforeAll(async () => {
  directory = await fs.mkdtemp(path.join(os.tmpdir(), 'foundry-tables-'));
  instance = await createServer({ dataDirectory: directory, allowedOrigins: origins });
  await new Promise(resolve => instance.server.listen(0, '127.0.0.1', resolve));
  url = `http://127.0.0.1:${instance.server.address().port}`;
  origins.push(url);
});
test.afterAll(async () => { if (instance) await instance.close(); if (directory) await fs.rm(directory, { recursive: true, force: true }); });

const room = name => instance.services.roomManager.getRoom(name);
const ask = (page, event, data = {}) => page.evaluate(([name, payload]) => new Promise(resolve => socket.emit(name, payload, resolve)), [event, data]);
/** Position à l'écran d'un point de la carte. */
const at = (page, x, y) => page.evaluate(([wx, wy]) => { const r = mapCanvas.getBoundingClientRect(); return { x: r.left + mapCamera.x + wx * mapCamera.zoom, y: r.top + mapCamera.y + wy * mapCamera.zoom }; }, [x, y]);
async function open(browser, problems, options) {
  const page = await (await browser.newContext(options)).newPage();
  page.on('pageerror', error => problems.push(error.message));
  await page.goto(url);
  return page;
}
async function host(browser, problems, name, options = { viewport: { width: 1280, height: 800 } }) {
  const gm = await open(browser, problems, options);
  await gm.locator('#roomId').fill(name);
  await gm.locator('#username').fill('MJ');
  await gm.locator('#campaign-create').check();
  await gm.locator('#btn-join').click();
  await expect(gm.locator('#view-map')).toBeVisible();
  return gm;
}

const box = page => page.locator('dialog.dialog[open]');
async function player(browser, problems, gm, name, options = { viewport: { width: 1280, height: 800 } }) {
  const page = await open(browser, problems, options);
  const { code } = await ask(gm, 'room:invite');
  await page.locator('#roomId').fill(await gm.evaluate(() => CURRENT_ROOM));
  await page.locator('#username').fill(name);
  await page.locator('#campaign-invitation').fill(code);
  await page.locator('#btn-join').click();
  await expect.poll(() => page.evaluate(() => CURRENT_ROLE)).toBe('player');
  return page;
}

test('le MJ tire en secret, puis la machine à sous montre le résultat à toute la table', async ({ browser }) => {
  const problems = [], gm = await host(browser, problems, 'Casino'), ada = await player(browser, problems, gm, 'Ada');
  const calm = await player(browser, problems, gm, 'Bob', { viewport: { width: 390, height: 844 }, reducedMotion: 'reduce' });
  await gm.locator('#btn-campaign-menu').click();
  await gm.getByRole('button', { name: 'Tables aléatoires' }).click();
  await box(gm).getByRole('button', { name: 'Nouvelle table' }).click();
  await box(gm).getByLabel('Nom').fill('Crypte');
  const text = box(gm).getByLabel('Résultats, un par ligne');
  await text.fill('1-3 : squelette bavard\n5-6 : squelette bavard');
  await expect(box(gm).getByText('Le 4 n’a pas de résultat.')).toBeVisible();
  await text.fill('1-3 : squelette bavard\n4-6 : squelette bavard');
  await expect(box(gm).getByText('2 résultats, tirage de 1 à 6.')).toBeVisible();
  await box(gm).getByRole('button', { name: 'Enregistrer' }).click();
  await box(gm).getByRole('button', { name: 'Tirer : Crypte' }).click();
  await expect(box(gm).getByLabel('Dernier tirage')).toContainText('squelette bavard');
  await expect(gm.locator('#table-log')).toContainText('squelette bavard');
  await expect(ada.locator('#table-log')).not.toContainText('squelette');
  const number = Number(await box(gm).locator('.table-draw > strong').textContent());

  await box(gm).getByRole('button', { name: 'Montrer à la table' }).click();
  // Pendant que les rouleaux tournent, le journal d'Ada ne dit rien.
  await expect.poll(() => ada.evaluate(() => slotStatus()?.moving)).toBe(true);
  await expect(ada.locator('#table-log')).not.toContainText('squelette');
  // Sans animation, le résultat est là tout de suite.
  await expect(calm.locator('.slot-ticket')).toContainText('squelette bavard');
  expect(await calm.evaluate(() => slotStatus())).toMatchObject({ landed: true, moving: false, title: 'Crypte' });
  await expect(ada.locator('.slot-ticket')).toContainText('squelette bavard', { timeout: 12000 });
  await shot(ada, 'machine-a-sous');
  expect((await ada.evaluate(() => slotStatus())).line).toEqual([{ number }, { number }, { number }]);
  await expect(ada.locator('#table-log')).toContainText('squelette bavard');
  await ada.mouse.click(400, 400); // un appui range la machine
  await expect(ada.locator('.slot-stage')).toBeHidden();
  await expect(box(gm).getByText('Montré à la table')).toBeVisible();
  expect(problems).toEqual([]);
});

test('le MJ entoure des pions, les déplace, les blesse et les copie dans une autre scène', async ({ browser }) => {
  const problems = [], gm = await host(browser, problems, 'Meute');
  for (const [name, x, y] of [['Loup', 500, 500], ['Loup 2', 600, 500], ['Ours', 900, 500]]) await ask(gm, 'map:add_token', { token: { name, x, y, hp: 10, maxHp: 10 } });
  await expect.poll(() => gm.evaluate(() => tacticalMapState.tokens.length)).toBe(3);
  await gm.evaluate(() => { setZoom(1); centerCameraOnToken({ x: 700, y: 520 }); });
  const token = name => room('Meute').map.tokens.find(item => item.name === name), spot = name => [token(name)?.x, token(name)?.y];
  const drag = async (from, to, keys = []) => {
    const a = await at(gm, ...from), b = await at(gm, ...to);
    for (const key of keys) await gm.keyboard.down(key);
    await gm.mouse.move(a.x, a.y); await gm.mouse.down(); await gm.mouse.move((a.x + b.x) / 2, (a.y + b.y) / 2, { steps: 3 }); await gm.mouse.move(b.x, b.y, { steps: 3 }); await gm.mouse.up();
    for (const key of keys) await gm.keyboard.up(key);
  };
  const bar = gm.getByRole('toolbar', { name: 'Pions choisis' });
  await drag([440, 440], [660, 560], ['Shift']);
  await expect(bar).toContainText('2 pions');
  await drag([500, 500], [600, 600]);
  await expect.poll(() => [spot('Loup'), spot('Loup 2'), spot('Ours')]).toEqual([[600, 600], [700, 600], [900, 500]]);
  // Un mur arrête tout le groupe, sauf si le MJ insiste.
  await ask(gm, 'map:add_wall', { wall: { x1: 780, y1: 300, x2: 780, y2: 900, wallType: 'wall' } });
  await drag([600, 600], [750, 600]);
  await bar.getByRole('button', { name: 'Traverser les murs' }).click();
  await expect.poll(() => spot('Loup 2')).toEqual([850, 600]);

  await bar.getByRole('button', { name: 'PV et états' }).click();
  await box(gm).getByLabel('PV', { exact: true }).fill('4');
  await box(gm).getByRole('button', { name: 'Dégâts' }).click();
  await expect.poll(() => [token('Loup').hp, token('Loup 2').hp, token('Ours').hp]).toEqual([6, 6, 10]);
  await box(gm).getByRole('button', { name: 'Fermer' }).click();
  // Réseau lent : ce qui est demandé avant la réponse à « Copier » n'est pas perdu.
  await gm.evaluate(() => { const emit = socket.emit; socket.emit = function (event, data, done) { return emit.call(this, event, data, ...(event === 'group:copy' ? [reply => setTimeout(done, 1200, reply)] : done ? [done] : [])); }; });
  await bar.getByRole('button', { name: 'Copier' }).click();
  await gm.locator('#tactical-map-canvas').focus();
  await gm.keyboard.press('Control+z');
  await expect.poll(() => [token('Loup').hp, token('Loup 2').hp]).toEqual([10, 10]);
  await gm.keyboard.press('Delete');
  await expect.poll(() => room('Meute').map.tokens.length).toBe(1);
  await gm.keyboard.press('Control+z');
  await expect.poll(() => room('Meute').map.tokens.length).toBe(3);

  const { scene } = await ask(gm, 'scene:create', { name: 'Tanière' });
  await ask(gm, 'scene:switch', { sceneId: scene.id });
  await expect.poll(() => gm.evaluate(() => tacticalMapState.tokens.length)).toBe(0);
  await expect(bar).toBeHidden();
  await gm.locator('#tactical-map-canvas').focus();
  await gm.keyboard.press('Control+v');
  await expect.poll(() => room('Meute').map.tokens.map(item => item.name)).toEqual(['Loup', 'Loup 2']);
  await expect(bar).toContainText('2 pions');
  // Au clavier : la liste, puis les flèches.
  await gm.keyboard.press('Shift+S');
  await bar.getByRole('button', { name: 'Liste' }).click();
  await box(gm).getByLabel('Loup 2').uncheck();
  await box(gm).getByRole('button', { name: 'Fermer' }).click();
  await gm.locator('#tactical-map-canvas').focus();
  const before = spot('Loup')[0];
  await gm.keyboard.press('ArrowRight');
  await expect.poll(() => spot('Loup')[0]).toBe(before + 50);
  expect(problems).toEqual([]);
});

test('une table se partage dans un fichier, avec celles qu’elle cite', async ({ browser }) => {
  const problems = [], gm = await host(browser, problems, 'Partage'), other = await host(browser, problems, 'Voisine', { viewport: { width: 390, height: 844 } });
  for (const [name, source] of [['Forêt', 'Un marchand : [Butin]\nRien'], ['Butin', 'Une clé']]) await ask(gm, 'library:create', { type: 'table', name, data: { source } });
  await ask(other, 'library:create', { type: 'table', name: 'Butin', data: { source: 'Un os' } });
  for (const page of [gm, other]) await page.evaluate(() => window.tablesUI());
  const [file] = await Promise.all([gm.waitForEvent('download'), box(gm).getByRole('button', { name: 'Exporter : Forêt' }).click()]);
  expect(file.suggestedFilename()).toBe('table-foret.json');
  await expect(box(gm).getByText('Fichier enregistré, avec les tables citées : Butin.')).toBeVisible();
  await shot(gm, 'partage-table');
  const input = box(other).locator('input[type=file]');
  await input.setInputFiles(await file.path());
  await expect(box(other).getByText('Ajout : Forêt, Butin (2).')).toBeVisible();
  const { tables } = await ask(other, 'table:list');
  const { result } = await ask(other, 'library:table', { id: tables.find(table => table.name === 'Forêt').id });
  expect(result.source).toBe('Un marchand : [Butin (2)]\nRien');
  await shot(other, 'partage-table-telephone');
  expect(await box(other).evaluate(node => node.scrollWidth <= node.clientWidth)).toBe(true);
  await input.setInputFiles({ name: 'x.json', mimeType: 'application/json', buffer: Buffer.from('non') });
  await expect(box(other).getByText('Ce fichier n’est pas une table aléatoire Bleu Donjon.')).toBeVisible();
  expect(problems).toEqual([]);
});
