'use strict';
const { test, expect } = require('@playwright/test');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const { createServer } = require('../../src/createServer');

let instance, directory, url;
const origins = [];
test.beforeAll(async () => {
  directory = await fs.mkdtemp(path.join(os.tmpdir(), 'foundry-language-'));
  instance = await createServer({ dataDirectory: directory, allowedOrigins: origins });
  await new Promise(resolve => instance.server.listen(0, '127.0.0.1', resolve));
  url = `http://127.0.0.1:${instance.server.address().port}`;
  origins.push(url);
});
test.afterAll(async () => { if (instance) await instance.close(); if (directory) await fs.rm(directory, { recursive: true, force: true }); });

const ask = (page, event, data = {}) => page.evaluate(([name, payload]) => new Promise(resolve => socket.emit(name, { roomId: CURRENT_ROOM, ...payload }, resolve)), [event, data]);

test('un MJ anglais et une joueuse française partagent la même table, chacun dans sa langue', async ({ browser }) => {
  const problems = [];
  const open = async locale => {
    const page = await (await browser.newContext({ locale })).newPage();
    page.on('pageerror', error => problems.push(error.message));
    await page.goto(url);
    return page;
  };
  // Le navigateur donne la langue de départ.
  const gm = await open('en-US'), ada = await open('fr-FR');
  await expect(gm.locator('html')).toHaveAttribute('lang', 'en');
  await gm.getByLabel('Table name').fill('Crypt');
  await gm.getByLabel('Your display name').fill('Mia');
  await gm.getByText('Create this table and be its GM').click();
  await gm.locator('#btn-join').click();
  await expect(gm.locator('#view-map')).toBeVisible();
  await expect(gm.locator('#btn-safety')).toHaveText('X card');

  const { code } = await ask(gm, 'room:invite');
  await ada.getByLabel('Nom de la table').fill('Crypt');
  await ada.getByLabel('Votre pseudo').fill('Ada');
  await ada.getByLabel('Invitation').fill(code);
  await ada.locator('#btn-join').click();
  await expect.poll(() => ada.evaluate(() => CURRENT_ROLE)).toBe('player');

  // Les annonces du jeu suivent la langue de l'appareil ; un message écrit reste tel quel.
  await ask(gm, 'map:set_lighting_mode', { mode: 'night' });
  await expect(gm.locator('#table-log')).toContainText('The Game Master set the map to [Dark Night].');
  await ada.evaluate(() => { switchView('map'); window.showTable(true); });
  await ada.locator('#chat-input').fill('Porte introuvable.');
  await ada.locator('#chat-input').press('Enter');
  await expect(gm.locator('#table-log')).toContainText('Porte introuvable.');
  expect((await ask(gm, 'map:toggle_door', { doorId: 'x' })).error).toBe('Door not found.');
  expect((await ask(ada, 'dice:roll', { formula: '' })).error).toBe('Formule de dé manquante.');
  await expect(ada.locator('#btn-safety')).toHaveText('Carte X');

  // Le choix fait à la main l'emporte, et reste après un rechargement.
  await gm.locator('.topbar [data-open-display]').click();
  await Promise.all([gm.waitForEvent('load'), gm.getByLabel('Language').selectOption('fr')]);
  await expect(gm.locator('html')).toHaveAttribute('lang', 'fr');
  await expect(gm.locator('#btn-safety')).toHaveText('Carte X');
  await gm.reload();
  await expect(gm.locator('html')).toHaveAttribute('lang', 'fr');
  await Promise.all([gm.waitForEvent('load'), gm.locator('#btn-language').click()]);
  await expect(gm.getByLabel('Table name')).toBeVisible();
  expect(problems).toEqual([]);
});
