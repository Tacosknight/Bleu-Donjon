'use strict';
const { test, expect } = require('@playwright/test');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const sharp = require('sharp');
const { createServer } = require('../../src/createServer');

let instance, directory, url;
const allowedOrigins = [];
test.beforeAll(async () => {
  directory = await fs.mkdtemp(path.join(os.tmpdir(), 'bleu-donjon-library-'));
  instance = await createServer({ dataDirectory: directory, allowedOrigins });
  await new Promise(resolve => instance.server.listen(0, '127.0.0.1', resolve));
  url = `http://127.0.0.1:${instance.server.address().port}`;
  allowedOrigins.push(url);
});
test.afterAll(async () => { if (instance) await instance.close(); if (directory) await fs.rm(directory, { recursive: true, force: true }); });

const room = name => instance.services.roomManager.getRoom(name);
async function createTable(page, name) {
  await page.goto(url);
  await page.locator('#roomId').fill(name);
  await page.locator('#username').fill('MJ');
  await page.locator('#campaign-create').check();
  await page.locator('#btn-join').click();
  await expect(page.locator('#view-map')).toBeVisible();
}
async function openLibrary(page) {
  await page.getByRole('button', { name: 'Campagne', exact: true }).click();
  await page.getByRole('button', { name: 'Bibliothèque', exact: true }).click();
  return page.getByRole('dialog', { name: 'Bibliothèque' });
}

test('jeton créé depuis une image, rangé, puis posé dans une autre campagne', async ({ page }) => {
  const problems = [];
  page.on('pageerror', error => problems.push(error.message));
  page.on('dialog', box => box.accept());
  await createTable(page, 'Première');

  // Image → jeton rond, cadré et bordé, posé sur la carte
  let library = await openLibrary(page);
  await library.getByRole('button', { name: 'Images de la campagne' }).click();
  const picture = await sharp({ create: { width: 900, height: 500, channels: 3, background: '#2255aa' } }).png().toBuffer();
  await library.getByLabel('Ajouter une image').setInputFiles({ name: 'chef orc.png', mimeType: 'image/png', buffer: picture });
  await library.getByRole('button', { name: 'Jeton : chef orc.png' }).click();
  const maker = page.getByRole('dialog', { name: 'Créer un jeton' });
  await expect(maker.getByLabel('Nom')).toHaveValue('chef orc');
  await maker.getByLabel('Nom').fill('Chef orc');
  await maker.getByLabel('PV').fill('30');
  await maker.getByLabel('Zoom').fill('1.5');
  await maker.getByRole('img', { name: /Aperçu du jeton/ }).press('ArrowLeft');
  await maker.getByRole('button', { name: 'Poser sur la carte' }).click();
  await expect(maker).toHaveCount(0);
  const [token] = room('Première').map.tokens;
  expect([token.name, token.maxHp]).toEqual(['Chef orc', 30]);
  const file = path.join(directory, 'assets', `${token.imageUrl.match(/[0-9a-f-]{36}/)[0]}.webp`);
  const { data, info } = await sharp(file).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  const at = (x, y) => [...data.subarray((y * info.width + x) * 4, (y * info.width + x) * 4 + 4)];
  expect(info.width).toBe(400);
  expect(at(2, 2)[3]).toBe(0); // coin transparent
  expect(at(200, 200)[2]).toBeGreaterThan(140); // l'image
  expect(at(200, 12)[0]).toBeGreaterThan(100); // le liseré

  await library.getByRole('button', { name: 'Mes modèles' }).click();
  await library.getByText('Ajouter à la bibliothèque').click();
  await library.getByRole('checkbox', { name: 'Chef orc' }).check();
  await library.getByLabel('Nom').fill('Embuscade');
  await library.locator('details').getByLabel('Dossier').fill('Forêt');
  await library.getByLabel(/Étiquettes/).fill('orcs, nuit');
  await library.getByRole('button', { name: 'Ajouter', exact: true }).click();
  await expect(library.getByText('Étiquettes : orcs, nuit')).toBeVisible();

  // Une autre campagne : retrouvé par étiquette, sans accent, et posé
  const started = Date.now();
  await createTable(page, 'Seconde');
  library = await openLibrary(page);
  await library.getByLabel('Rechercher').fill('foret NUIT');
  await library.getByRole('button', { name: 'Poser ici : Embuscade' }).click();
  await expect(library.getByText('est au centre de la carte')).toBeVisible();
  expect(Date.now() - started).toBeLessThan(60000);
  expect(room('Seconde').map.tokens.map(t => [t.name, t.hp])).toEqual([['Chef orc', 30]]);
  await expect.poll(() => page.evaluate(() => tacticalMapState.tokens.length)).toBe(1);
  await library.getByLabel('Rechercher').fill('dragon');
  await expect(library.getByText('Rien ne correspond')).toBeVisible();
  expect(problems).toEqual([]);
});

test('les images inutiles se repèrent et s’effacent', async ({ page }) => {
  page.on('dialog', box => box.accept());
  await createTable(page, 'Ménage');
  const library = await openLibrary(page);
  await library.getByRole('button', { name: 'Images de la campagne' }).click();
  const picture = await sharp({ create: { width: 90, height: 90, channels: 3, background: '#aa2255' } }).png().toBuffer();
  await library.getByLabel('Ajouter une image').setInputFiles({ name: 'vieille.png', mimeType: 'image/png', buffer: picture });
  await expect(library.getByText(/Ajoutée à l’instant/)).toBeVisible();
  Object.values(room('Ménage').assets)[0].createdAt = '2026-01-01T00:00:00.000Z';
  await library.getByRole('button', { name: 'Images de la campagne' }).click();
  await library.getByRole('button', { name: 'Supprimer l’image inutilisée' }).click();
  await expect(library.getByText('1 image supprimée')).toBeVisible();
  expect(room('Ménage').assets).toEqual({});
});
