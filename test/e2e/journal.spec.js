'use strict';
const { test, expect, devices } = require('@playwright/test');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const sharp = require('sharp');
const { createServer } = require('../../src/createServer');

let instance, directory, url;
const allowedOrigins = [];
test.beforeAll(async () => {
  directory = await fs.mkdtemp(path.join(os.tmpdir(), 'bleu-donjon-journal-'));
  instance = await createServer({ dataDirectory: directory, allowedOrigins });
  await new Promise(resolve => instance.server.listen(0, '127.0.0.1', resolve));
  url = `http://127.0.0.1:${instance.server.address().port}`;
  allowedOrigins.push(url);
});
test.afterAll(async () => { if (instance) await instance.close(); if (directory) await fs.rm(directory, { recursive: true, force: true }); });

test('journal partagé, image montrée et pion réservé', async ({ browser }) => {
  const problems = [];
  const open = async options => {
    const page = await (await browser.newContext(options)).newPage();
    page.on('pageerror', error => problems.push(error.message));
    page.on('dialog', box => box.accept());
    return page;
  };
  const gm = await open(), ada = await open(), bob = await open(devices['Pixel 7']);
  const send = (page, event, data = {}) => page.evaluate(([e, d]) => new Promise(resolve => socket.emit(e, { roomId: CURRENT_ROOM, ...d }, resolve)), [event, data]);
  await gm.goto(url);
  await gm.locator('#roomId').fill('Manoir');
  await gm.locator('#username').fill('Sam');
  await gm.locator('#campaign-create').check();
  await gm.locator('#btn-join').click();
  await expect(gm.locator('#view-map')).toBeVisible();
  for (const [page, name] of [[ada, 'Ada'], [bob, 'Bob']]) {
    const { code } = await send(gm, 'room:invite');
    await page.goto(`${url}/#${new URLSearchParams({ campagne: 'Manoir', invitation: code })}`);
    await page.locator('#username').fill(name);
    await page.locator('#btn-join').click();
    await expect(page.locator('#view-create-char')).toBeVisible();
    await send(page, 'char:create', { name, raceId: 'humain', classId: 'guerrier', color: name === 'Ada' ? '#3b82f6' : '#22c55e', attributes: { force: 13, dexterite: 13, intelligence: 13, charisme: 13 } });
  }
  const { characters } = instance.services.roomManager.getRoom('Manoir');
  for (const [index, hero] of characters.entries()) await send(gm, 'map:spawn_player_token', { slot: hero.slot, x: 500 + index * 100, y: 500 });
  await send(gm, 'map:add_token', { token: { name: 'Majordome', x: 550, y: 600 } });

  // Une page pour Ada, liée au majordome
  await gm.locator('#nav-tab-journal').click();
  await gm.locator('#view-journal').getByRole('button', { name: 'Nouvelle page' }).click();
  await gm.locator('#view-journal').getByLabel('Titre').fill('Lettre du comte');
  await gm.locator('#view-journal').getByLabel('Texte', { exact: true }).fill('# Chère Ada\n\nMéfiez-vous du **majordome**.\n\n- Il ment\n- Voir [[Plan du manoir]]\n\n<img src=x onerror=alert(1)>');
  await gm.locator('#view-journal').getByRole('combobox', { name: 'Ada' }).selectOption('read');
  await gm.locator('#view-journal').getByRole('checkbox', { name: 'Majordome' }).check();
  await gm.locator('#view-journal').getByRole('button', { name: 'Enregistrer', exact: true }).click();
  await expect(gm.locator('#view-journal').getByRole('heading', { name: 'Lettre du comte' })).toBeVisible();

  await expect(ada.locator('#nav-tab-journal')).toHaveClass(/has-news/);
  await ada.locator('#nav-tab-journal').click();
  await ada.locator('#view-journal').getByRole('button', { name: /Lettre du comte/ }).click();
  await expect(ada.locator('#view-journal').getByRole('heading', { name: 'Chère Ada' })).toBeVisible();
  await expect(ada.getByText('<img src=x onerror=alert(1)>')).toBeVisible(); // du texte, jamais du HTML
  await expect(ada.locator('#view-journal').getByRole('button', { name: 'Modifier' })).toHaveCount(0);
  await ada.locator('.journal-links').getByRole('button', { name: 'Majordome' }).click();
  await expect(ada.locator('#view-map')).toBeVisible();
  await bob.locator('#nav-tab-journal').tap();
  await expect(bob.getByText('Aucune page pour vous pour l’instant.')).toBeVisible();

  // Une page commune : Bob écrit, Ada voit le texte changer sans rien faire
  await gm.locator('#view-journal').getByRole('button', { name: 'Nouvelle page' }).click();
  await gm.locator('#view-journal').getByLabel('Titre').fill('Plan du manoir');
  await gm.locator('#view-journal').getByLabel('Qui a accès, en plus de vous').selectOption('write');
  await gm.locator('#view-journal').getByRole('button', { name: 'Enregistrer', exact: true }).click();
  await ada.locator('#nav-tab-journal').click();
  await ada.locator('#view-journal').getByRole('button', { name: 'Plan du manoir', exact: true }).click(); // le lien [[…]] fonctionne maintenant
  await bob.locator('#view-journal').getByRole('button', { name: /Plan du manoir/ }).tap();
  await bob.locator('#view-journal').getByRole('button', { name: 'Modifier' }).tap();
  await bob.locator('#view-journal').getByLabel('Texte', { exact: true }).fill('Trois portes au nord.');
  await bob.locator('#view-journal').getByRole('button', { name: 'Enregistrer', exact: true }).tap();
  await expect(ada.getByText('Trois portes au nord.')).toBeVisible();

  // Image montrée à tous, repliée par l'un, retirée par le MJ
  const picture = await sharp({ create: { width: 600, height: 400, channels: 3, background: '#7a3f93' } }).png().toBuffer();
  await gm.getByRole('button', { name: 'Campagne', exact: true }).click();
  await gm.getByRole('button', { name: 'Bibliothèque', exact: true }).click();
  await gm.getByRole('button', { name: 'Images de la campagne' }).click();
  await gm.getByLabel('Ajouter une image').setInputFiles({ name: 'portrait.png', mimeType: 'image/png', buffer: picture });
  await gm.getByRole('button', { name: 'Montrer : portrait.png' }).click();
  await gm.getByRole('button', { name: 'À toute la table' }).click();
  for (const page of [ada, bob]) {
    await expect(page.getByRole('region', { name: 'Image montrée par le MJ' })).toBeVisible();
    await expect.poll(() => page.evaluate(() => document.querySelector('.shown-image img').naturalWidth)).toBe(600);
  }
  await ada.getByRole('button', { name: 'Masquer', exact: true }).click();
  await expect(ada.getByRole('button', { name: 'Revoir l’image' })).toBeVisible();
  await gm.getByRole('dialog', { name: 'Bibliothèque' }).getByRole('button', { name: 'Fermer' }).click();
  await gm.getByRole('button', { name: 'Ne plus montrer' }).click();
  await expect(bob.getByRole('region', { name: 'Image montrée par le MJ' })).toBeHidden();
  await expect(ada.getByRole('button', { name: 'Revoir l’image' })).toBeHidden();

  // Pion réservé à Ada
  await gm.evaluate(() => window.openTokenEditor(tacticalMapState.tokens.find(t => t.name === 'Majordome').id));
  const editor = gm.getByRole('dialog', { name: 'Modifier Majordome' });
  await editor.getByLabel('Visible par').selectOption('some');
  await editor.getByRole('checkbox', { name: 'Ada' }).check();
  await editor.getByRole('button', { name: 'Enregistrer' }).click();
  await expect(editor).toHaveCount(0);
  const names = page => page.evaluate(() => tacticalMapState.tokens.map(t => t.name).sort());
  await expect.poll(() => names(bob)).toEqual(['Ada', 'Bob']);
  expect(await names(ada)).toEqual(['Ada', 'Bob', 'Majordome']);
  expect(problems).toEqual([]);
});
