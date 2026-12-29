'use strict';
const { test, expect, devices } = require('@playwright/test');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const { createServer } = require('../../src/createServer');
const { relay } = require('../support/relay');

let instance, directory, port;
const fake = relay();
test.beforeAll(async () => {
  directory = await fs.mkdtemp(path.join(os.tmpdir(), 'bleu-donjon-internet-'));
  await fs.mkdir(path.join(directory, 'relay'));
  await fs.writeFile(path.join(directory, 'relay', 'cloudflared'), '');
  instance = await createServer({ dataDirectory: directory, allowedOrigins: [], allowLan: true, internet: {
    ...fake, platform: 'linux', arch: 'x64', fetch: url => (String(url).startsWith(fake.ORIGIN) ? fetch(String(url).replace(fake.ORIGIN, `http://127.0.0.1:${port}`)) : Promise.reject(new TypeError('hors ligne')))
  } });
  await new Promise(resolve => instance.server.listen(0, '127.0.0.1', resolve));
  ({ port } = instance.server.address());
});
test.afterAll(async () => { if (instance) await instance.close(); if (directory) await fs.rm(directory, { recursive: true, force: true }); });

const shot = (page, name) => (process.env.SHOTS ? page.screenshot({ path: path.join(process.env.SHOTS, `${name}.png`) }) : null);

test('le MJ ouvre la table sur Internet, un joueur retrouve sa place par son lien', async ({ browser }) => {
  const problems = [];
  const open = async options => {
    const page = await (await browser.newContext(options)).newPage();
    page.on('pageerror', error => problems.push(error.message));
    page.on('dialog', box => box.accept());
    return page;
  };
  const here = `http://localhost:${port}`;
  const gm = await open(), ada = await open();
  await gm.goto(here);
  await gm.locator('#roomId').fill('Crypte');
  await gm.locator('#username').fill('Sam');
  await gm.locator('#campaign-create').check();
  await gm.locator('#btn-join').click();
  await expect(gm.locator('#view-map')).toBeVisible();
  const code = await gm.evaluate(() => new Promise(resolve => socket.emit('room:invite', {}, answer => resolve(answer.code))));
  await ada.goto(`${here}/#${new URLSearchParams({ campagne: 'Crypte', invitation: code })}`);
  await ada.locator('#username').fill('Ada');
  await ada.locator('#btn-join').click();
  await expect.poll(() => ada.evaluate(() => CURRENT_ROOM)).toBe('Crypte');
  await ada.context().close();

  await gm.getByRole('button', { name: 'Campagne', exact: true }).click();
  await gm.getByRole('button', { name: 'Jouer par Internet' }).click();
  const box = gm.locator('dialog.internet');
  await expect(box.getByRole('link', { name: 'Conditions de Cloudflare' })).toBeVisible();
  await shot(gm, 'internet-avant');
  // Cloudflare tarde à publier l'adresse : on le dit, sans montrer le lien.
  let published = false;
  instance.services.internet.authority = async () => published;
  await box.getByRole('button', { name: 'Ouvrir la table sur Internet' }).click();
  await expect(box.getByText('Cloudflare n’a pas encore publié votre adresse.')).toBeVisible();
  await expect(box.getByText(fake.ORIGIN)).toHaveCount(0);
  await shot(gm, 'internet-attente');
  published = true;
  await expect(box.getByText('Votre table est ouverte sur Internet.')).toBeVisible();
  await expect(box.getByText(fake.ORIGIN)).toBeVisible();
  const copy = box.getByRole('button', { name: 'Copier le lien de Ada' });
  await copy.click();
  await expect(copy).toHaveAttribute('data-link', /#retour=/);
  await shot(gm, 'internet-ouvert');
  const link = await copy.getAttribute('data-link');
  expect(link.startsWith(`${fake.ORIGIN}/#retour=`)).toBe(true);

  // Nouvelle adresse, navigateur qui ne connaît rien : ici un autre nom de la même machine remplace le relais.
  const phone = await open(devices['Pixel 7']);
  await phone.goto(link.replace(fake.ORIGIN, `http://pc-salon.local:${port}`));
  expect(phone.url()).not.toContain('retour');
  await expect(phone.getByRole('button', { name: 'Rejoindre la table', exact: true }).last()).toBeVisible();
  await shot(phone, 'internet-retour');
  await phone.locator('dialog').getByRole('button', { name: 'Rejoindre la table' }).tap();
  await expect.poll(() => phone.evaluate(() => [CURRENT_ROOM, CURRENT_USER_NAME, CURRENT_ROLE])).toEqual(['Crypte', 'Ada', 'player']);
  expect(Object.keys(instance.services.roomManager.getRoom('Crypte').access.members)).toHaveLength(2);

  // Une invitation propose d'abord l'adresse Internet.
  await box.getByRole('button', { name: 'Inviter une nouvelle personne' }).click();
  await expect(gm.locator('dialog').last().locator('select, input').filter({ visible: true }).first()).toBeVisible();
  await shot(gm, 'internet-inviter');
  expect(await gm.locator('dialog').last().evaluate(node => [...node.querySelectorAll('input, textarea, select')].some(field => field.value.startsWith('https://un-deux')))).toBe(true);
  await gm.keyboard.press('Escape');

  await box.getByRole('button', { name: 'Couper l’accès' }).click();
  await expect(box.getByRole('button', { name: 'Ouvrir la table sur Internet' })).toBeVisible();
  expect(problems).toEqual([]);
});
