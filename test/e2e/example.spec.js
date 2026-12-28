'use strict';
const { test, expect } = require('@playwright/test');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const { createServer } = require('../../src/createServer');

let instance, directory, url;
const origins = [];
test.beforeAll(async () => {
  directory = await fs.mkdtemp(path.join(os.tmpdir(), 'foundry-example-'));
  instance = await createServer({ dataDirectory: directory, allowedOrigins: origins });
  await new Promise(resolve => instance.server.listen(0, '127.0.0.1', resolve));
  url = `http://127.0.0.1:${instance.server.address().port}`;
  origins.push(url);
});
test.afterAll(async () => { if (instance) await instance.close(); if (directory) await fs.rm(directory, { recursive: true, force: true }); });

const open = async (browser, options) => {
  const page = await (await browser.newContext(options)).newPage(), errors = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.goto(url);
  return { page, errors, guide: page.locator('.guide') };
};
/** Point de l'écran où se trouve un point de la carte. */
const at = (page, x, y) => page.evaluate(([wx, wy]) => { const box = mapCanvas.getBoundingClientRect(); return { x: box.left + mapCamera.x + wx * mapCamera.zoom, y: box.top + mapCamera.y + wy * mapCamera.zoom }; }, [x, y]);
const flaws = async page => {
  await page.evaluate(`${await fs.readFile(require.resolve('axe-core/axe.min.js'), 'utf8')};0`);
  return page.evaluate(async () => (await window.axe.run(document, { runOnly: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'] })).violations.map(v => `${v.id} : ${v.nodes.map(node => node.html).slice(0, 3).join(' | ')}`));
};

test('un nouveau MJ suit le guide jusqu’au bout, avec de vrais gestes', async ({ browser }) => {
  const { page, errors, guide } = await open(browser, { locale: 'fr-FR', viewport: { width: 1366, height: 768 } });
  await expect(page.getByRole('button', { name: 'Essayer une partie d’exemple' })).toBeInViewport({ ratio: 1 });
  expect(await flaws(page)).toEqual([]);
  await page.getByRole('button', { name: 'Essayer une partie d’exemple' }).click();
  await expect(guide.getByRole('heading', { name: 'Déplacez Mira' })).toBeVisible();
  await expect(guide).toContainText('Étape 1 sur 6');
  expect(await flaws(page)).toEqual([]);

  await guide.getByRole('button', { name: 'Montrer' }).click();
  const from = await at(page, 375, 875), to = await at(page, 325, 825);
  await page.mouse.move(from.x, from.y);
  await page.mouse.down();
  await page.mouse.move(to.x, to.y, { steps: 6 });
  await page.mouse.up();
  await expect(guide.getByRole('heading', { name: 'Ouvrez une porte' })).toBeVisible();

  await guide.getByRole('button', { name: 'Montrer' }).click();
  const door = await at(page, 375, 700);
  await page.mouse.click(door.x, door.y);
  await expect(guide.getByRole('heading', { name: 'Lancez un dé' })).toBeVisible();

  await guide.getByRole('button', { name: 'Montrer' }).click();
  await expect(page.locator('#quick-dice-bar')).toHaveClass(/is-guided/);
  await page.keyboard.press('Enter');
  await expect(guide.getByRole('heading', { name: 'Lancez un combat' })).toBeVisible();
  await expect(page.locator('.is-guided')).toHaveCount(0);

  await guide.getByRole('button', { name: 'Montrer' }).click();
  await page.locator('#btn-roll-initiative').click();
  await expect(guide.getByRole('heading', { name: 'Tirez un butin' })).toBeVisible();

  // La progression survit à un rechargement.
  await page.reload();
  await page.locator('.campaign-open', { hasText: 'Le Donjon bleu' }).click();
  await expect(guide).toContainText('Étape 5 sur 6');

  await guide.getByRole('button', { name: 'Ouvrir les tables' }).click();
  const tables = page.locator('dialog[open]');
  await tables.getByRole('button', { name: /Butin du donjon/ }).first().click();
  await expect(guide.getByText('Étape 6 sur 6')).toBeAttached();
  await tables.getByRole('button', { name: 'Fermer', exact: true }).last().click();

  await guide.getByRole('button', { name: 'Inviter' }).click();
  await expect(guide.getByText('Guide terminé')).toBeAttached();
  await page.locator('dialog[open]').getByRole('button', { name: 'Fermer', exact: true }).click();
  await guide.getByRole('button', { name: 'Lire le scénario' }).click();
  await expect(page.locator('#view-journal')).toContainText('Rapporter la lanterne bleue');

  // Fermé, le guide se retrouve dans le menu Campagne.
  await page.locator('[data-tab="map"]').click();
  await guide.getByRole('button', { name: 'Fermer le guide' }).click();
  await expect(guide).toBeHidden();
  await page.getByRole('button', { name: 'Campagne', exact: true }).click();
  await page.locator('#campaign-menu-items').getByRole('button', { name: 'Guide du MJ' }).click();
  await expect(guide).toContainText('Guide terminé');
  expect(errors).toEqual([]);
});

test('sur un téléphone anglais, le guide tient à l’écran et ouvre le bon onglet', async ({ browser }) => {
  const { page, errors, guide } = await open(browser, { locale: 'en-US', viewport: { width: 390, height: 780 }, hasTouch: true, isMobile: true });
  await page.getByRole('button', { name: 'Try an example game' }).tap();
  await expect(guide.getByRole('heading', { name: 'Move Mira' })).toBeVisible();
  await expect(page.locator('#current-room')).toHaveText('The Blue Dungeon');
  await expect(guide).toBeInViewport({ ratio: 1 });
  expect(await flaws(page)).toEqual([]);
  for (let step = 0; step < 2; step++) await guide.getByRole('button', { name: 'Skip' }).tap();
  await guide.getByRole('button', { name: 'Show' }).tap();
  await expect(page.locator('#quick-dice-bar')).toBeInViewport();
  await page.locator('#quick-dice-bar button').nth(5).tap();
  await page.locator('[data-tab="map"]').tap();
  await expect(guide.getByRole('heading', { name: 'Start a fight' })).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  expect(errors).toEqual([]);
});

test('une personne invitée ne voit pas la partie d’exemple, et une autre table n’a pas de guide', async ({ browser }) => {
  const guest = await open(browser, { locale: 'fr-FR' });
  await guest.page.goto('about:blank');
  await guest.page.goto(`${url}/#campagne=Ailleurs&invitation=ABC`);
  await expect(guest.page.locator('#join-form')).toBeVisible();
  await expect(guest.page.locator('#example-offer')).toBeHidden();
  const { page, guide } = await open(browser, { locale: 'fr-FR' });
  await page.fill('#roomId', 'Table simple');
  await page.fill('#username', 'Meneur');
  await page.check('#campaign-create');
  await page.click('#btn-join');
  await expect(page.locator('#view-map')).toBeVisible();
  await expect(guide).toBeHidden();
  await page.getByRole('button', { name: 'Campagne', exact: true }).click();
  await expect(page.locator('#campaign-menu-items').getByRole('button', { name: 'Guide du MJ' })).toBeHidden();
});

test('les deux autres parties se choisissent sur l’accueil, chacune avec son guide', async ({ browser }) => {
  test.setTimeout(60000);
  const inn = await open(browser, { locale: 'fr-FR', viewport: { width: 1366, height: 768 } }), shot = (page, name) => process.env.SHOTS && page.screenshot({ path: `${process.env.SHOTS}/${name}.png` });
  await inn.page.getByText('Autres parties d’exemple').click();
  expect(await flaws(inn.page)).toEqual([]);
  await shot(inn.page, 'x0');
  await inn.page.getByRole('button', { name: 'La Cloche du gué' }).click();
  await expect(inn.guide.getByRole('heading', { name: 'Lisez le scénario' })).toBeVisible();
  await expect(inn.guide).toContainText('Étape 1 sur 4');
  await shot(inn.page, 'x1');
  await inn.guide.getByRole('button', { name: 'Lire le scénario' }).click();
  await expect(inn.page.locator('#view-journal')).toContainText('Basile, le marchand, a volé la cloche');
  const back = async () => { await inn.page.locator('[data-tab="map"]').click(); await inn.guide.getByRole('button', { name: 'Étape suivante' }).click(); };
  await back();
  await inn.guide.getByRole('button', { name: 'Ouvrir le tableau' }).click();
  await expect(inn.page.locator('#view-investigation')).toContainText('La cloche volée');
  await inn.page.waitForTimeout(300);
  await shot(inn.page, 'x2');
  await back();
  await inn.guide.getByRole('button', { name: 'Montrer' }).click();
  const trunk = await at(inn.page, 425, 275);
  await inn.page.mouse.click(trunk.x, trunk.y);
  await expect(inn.page.getByText('Malle du marchand').first()).toBeVisible();
  await shot(inn.page, 'x3');
  expect(inn.errors).toEqual([]);

  const sea = await open(browser, { locale: 'en-US', viewport: { width: 390, height: 780 }, hasTouch: true, isMobile: true });
  await sea.page.getByText('Other example games').tap();
  await sea.page.getByRole('button', { name: 'The Lighthouse in the Mist' }).tap();
  await expect(sea.page.locator('#current-room')).toHaveText('The Lighthouse in the Mist');
  await expect(sea.guide.getByRole('heading', { name: 'Read the scenario' })).toBeVisible();
  await sea.guide.getByRole('button', { name: 'Skip' }).tap();
  await sea.guide.getByRole('button', { name: 'Show' }).tap();
  await expect(sea.guide.getByRole('button', { name: 'Next step' })).toBeVisible();
  await expect(sea.guide).toBeInViewport({ ratio: 1 });
  expect(await flaws(sea.page)).toEqual([]);
  await sea.page.waitForTimeout(500);
  await shot(sea.page, 'y1');
  await sea.guide.getByRole('button', { name: 'Next step' }).tap();
  await sea.guide.getByRole('button', { name: 'Show' }).tap();
  await sea.guide.getByRole('button', { name: 'Next step' }).tap();
  await expect(sea.guide.getByRole('heading', { name: 'Invite your players' })).toBeVisible();
  if (process.env.SHOTS) {
    await sea.page.setViewportSize({ width: 1366, height: 900 });
    await sea.page.evaluate(() => { mapCamera.zoom = 0.55; centerCameraOnToken({ x: 1000, y: 750 }); });
    await sea.page.waitForTimeout(700);
    await shot(sea.page, 'y2');
    await sea.page.evaluate(() => new Promise(done => socket.emit('scene:list', {}, ({ scenes }) => socket.emit('scene:switch', { sceneId: scenes[1].id, targetSceneId: scenes[1].id }, done))));
    await sea.page.waitForTimeout(700);
    await sea.page.evaluate(() => { mapCamera.zoom = 0.5; centerCameraOnToken({ x: 1000, y: 750 }); });
    await sea.page.waitForTimeout(500);
    await shot(sea.page, 'y3');
  }
  expect(sea.errors).toEqual([]);
});
