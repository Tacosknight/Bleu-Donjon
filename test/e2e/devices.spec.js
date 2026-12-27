'use strict';
const { test, expect, devices } = require('@playwright/test');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const { createServer } = require('../../src/createServer');

let instance, directory, url;
test.beforeAll(async () => {
  directory = await fs.mkdtemp(path.join(os.tmpdir(), 'bleu-donjon-devices-'));
  instance = await createServer({ dataDirectory: directory, allowedOrigins: [], allowLan: true });
  await new Promise(resolve => instance.server.listen(0, '127.0.0.1', resolve));
  url = `http://pc-salon.local:${instance.server.address().port}`;
});
test.afterAll(async () => { if (instance) await instance.close(); if (directory) await fs.rm(directory, { recursive: true, force: true }); });

test('le MJ lie son téléphone, joue avec, puis le retire', async ({ browser }) => {
  const problems = [];
  const open = async options => {
    const page = await (await browser.newContext(options)).newPage();
    page.on('pageerror', error => problems.push(error.message));
    page.on('dialog', box => box.accept());
    return page;
  };
  const gm = await open(), phone = await open(devices['Pixel 7']);
  await gm.goto(url);
  await gm.locator('#roomId').fill('Crypte');
  await gm.locator('#username').fill('Sam');
  await gm.locator('#campaign-create').check();
  await gm.locator('#btn-join').click();
  await expect(gm.locator('#view-map')).toBeVisible();

  const started = Date.now();
  await gm.getByRole('button', { name: 'Campagne', exact: true }).click();
  await gm.getByRole('button', { name: 'Lier mon téléphone' }).click();
  const box = gm.getByRole('dialog');
  const link = await box.getByRole('img', { name: /QR code/ }).getAttribute('data-link');
  expect(link.startsWith(`${url}/#appareil=`)).toBe(true);
  await expect(box.getByText(/encore 1:5\d|encore 2:00/)).toBeVisible();

  await phone.goto(link);
  expect(phone.url()).toBe(`${url}/`); // le code quitte la barre d'adresse
  await phone.getByRole('button', { name: 'Lier ce téléphone' }).tap();
  await expect(phone.locator('#view-map')).toBeVisible();
  expect(Date.now() - started).toBeLessThan(30000);
  expect(await phone.evaluate(() => CURRENT_ROLE)).toBe('mj');
  await expect(box.getByText(/Téléphone Android, Chrome : appareil lié/)).toBeVisible();
  // Même identité : la liste des participants ne grandit pas.
  expect(Object.keys(instance.services.roomManager.getRoom('Crypte').access.members)).toHaveLength(1);

  // Le même code ne lie personne d'autre.
  const thief = await open();
  await thief.goto(link);
  await thief.getByRole('button', { name: 'Lier ce téléphone' }).click();
  await expect(thief.getByText(/expiré ou a déjà servi/)).toBeVisible();

  await box.getByRole('button', { name: 'Retirer Téléphone Android, Chrome' }).click();
  await expect(phone.getByRole('heading', { name: 'Appareil retiré' })).toBeVisible();
  await phone.getByRole('button', { name: 'Fermer' }).tap();
  await expect(phone.locator('#view-home')).toBeVisible();
  await expect(phone.getByText('Crypte')).toHaveCount(0);
  await expect(gm.locator('#view-map')).toBeVisible();
  expect(problems).toEqual([]);
});
