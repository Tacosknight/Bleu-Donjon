'use strict';
const { test, expect, devices } = require('@playwright/test');
const axe = require('axe-core');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const { createServer } = require('../../src/createServer');

let instance, directory, url;
const contexts = [];
test.beforeEach(async () => {
  directory = await fs.mkdtemp(path.join(os.tmpdir(), 'bleu-donjon-rooms-'));
  instance = await createServer({ dataDirectory: directory, allowedOrigins: [], allowLan: true });
  await new Promise(resolve => instance.server.listen(0, '127.0.0.1', resolve));
  url = `http://127.0.0.1:${instance.server.address().port}`;
});
test.afterEach(async () => { for (const context of contexts.splice(0)) await context.close(); await instance.close(); await fs.rm(directory, { recursive: true, force: true }); });

const shot = (page, name) => process.env.SHOTS && page.screenshot({ path: path.join(process.env.SHOTS, `rooms-${name}.png`) });
const room = () => instance.services.roomManager.getRoom('Crypte');
const at = (page, x, y) => page.evaluate(([wx, wy]) => { const r = mapCanvas.getBoundingClientRect(); return { x: r.left + mapCamera.x + wx * mapCamera.zoom, y: r.top + mapCamera.y + wy * mapCamera.zoom }; }, [x, y]);
async function accessible(page) {
  await page.evaluate(axe.source);
  const { violations } = await page.evaluate(() => axe.run(document.querySelector('dialog[open]') || document, { runOnly: ['wcag2a', 'wcag2aa', 'wcag21aa'] }));
  expect(violations.map(({ id, nodes }) => [id, nodes.map(node => node.target.join(' ')).slice(0, 4)])).toEqual([]);
}
/** Un MJ seul à sa table. */
async function table(browser, options = {}) {
  const context = await browser.newContext({ locale: 'fr-FR', viewport: { width: 1400, height: 900 }, ...options }), problems = [];
  contexts.push(context);
  const page = await context.newPage();
  page.on('pageerror', error => problems.push(error.message));
  page.on('console', message => { if (/Content Security Policy/.test(message.text())) problems.push(message.text()); });
  await page.goto(url);
  await page.evaluate(() => sessionReady);
  await page.locator('#roomId').fill('Crypte');
  await page.locator('#username').fill('Maude');
  await page.locator('#campaign-create').check();
  await page.locator('#btn-join').click();
  await expect(page.locator('body')).toHaveClass(/is-joined/);
  return { page, problems };
}
const cell = (page, column, row) => page.locator('.rooms-cell').nth((row - 1) * 4 + column - 1);
async function put(page, name, column, row) { await page.locator('.rooms-card', { hasText: name }).click(); await cell(page, column, row).click(); }

test('assembler trois salles, créer la scène, l’ouvrir, la traverser, puis repartir du plan', async ({ browser }) => {
  const { page, problems } = await table(browser), first = room().activeSceneId;
  await page.evaluate(() => document.getElementById('btn-open-scene-manager').click());
  await page.locator('#btn-rooms-scene').click();
  const dialog = page.locator('dialog[open]');
  await expect(dialog.getByRole('heading', { name: 'Assembler un lieu' })).toBeVisible();
  await expect(dialog.getByRole('button', { name: 'Créer la scène' })).toBeDisabled();
  await expect(page.locator('.rooms-card')).toHaveCount(12);
  await dialog.getByLabel('Chercher une salle').fill('VESTIBULE pierre');
  await expect(page.locator('.rooms-card')).toHaveCount(1);
  await dialog.getByLabel('Chercher une salle').fill('');
  await dialog.getByLabel('Catégorie').selectOption('A');
  await expect(page.locator('.rooms-card')).toHaveCount(4);
  await dialog.getByLabel('Catégorie').selectOption('');
  const [entry, middle, end] = await page.evaluate(() => ['A01', 'B01', 'D01'].map(id => Rooms.ROOMS[id].name));
  await put(page, entry, 1, 1);
  await expect(page.locator('.rooms-alerts')).toContainText('Aucune entrée');
  await dialog.getByLabel('Ouest, dehors').selectOption('open');
  await expect(page.locator('.rooms-alerts')).toBeEmpty();
  await put(page, middle, 2, 1);
  await put(page, end, 2, 2);
  await expect(cell(page, 2, 2)).toHaveAccessibleName(`Colonne 2, ligne 2, ${end}`);
  await dialog.getByLabel(`Nord, vers ${middle}`).selectOption('locked');
  await expect(page.locator('.rooms-alerts')).toContainText('porte verrouillée');
  await dialog.getByLabel(`Nord, vers ${middle}`).selectOption('door');
  await dialog.getByRole('button', { name: 'Tourner' }).click();
  await expect(cell(page, 2, 2)).toHaveAccessibleName(/tournée de 90 degrés/);
  await shot(page, 'board');
  await accessible(page);
  // Déplacer puis remettre : la porte et l'entrée suivent.
  await cell(page, 1, 1).click();
  await dialog.getByRole('button', { name: 'Déplacer' }).click();
  await cell(page, 1, 2).click();
  await expect(dialog.getByLabel('Ouest, dehors')).toHaveValue('open');
  await dialog.getByRole('button', { name: 'Déplacer' }).click();
  await cell(page, 1, 1).click();
  await dialog.getByLabel('Nom', { exact: true }).fill('Crypte noyée');
  await dialog.getByRole('button', { name: 'Créer la scène' }).click();
  await expect(dialog.getByText('« Crypte noyée » est prête')).toBeVisible();
  expect(room().activeSceneId).toBe(first);
  await dialog.getByRole('button', { name: 'Ouvrir la scène' }).click();
  await expect.poll(() => room().map.name).toBe('Crypte noyée');
  expect(room().map.walls.filter(wall => wall.wallType === 'door')).toHaveLength(1);
  expect(room().map.notes).toHaveLength(3);
  await page.waitForTimeout(700);
  await page.evaluate(() => centerMapCamera());
  await shot(page, 'scene');
  // Un pion franchit le passage ouvert, et s'arrête au mur d'à côté.
  const path = await page.evaluate(() => [[1100, 600, 1300, 600], [850, 300, 1150, 300]].map(([x1, y1, x2, y2]) => checkWallCollision(x1, y1, x2, y2, 20).collided));
  expect(path).toEqual([false, true]);
  await page.evaluate(() => document.getElementById('btn-open-scene-manager').click());
  await page.getByRole('button', { name: 'Repartir de ce plan' }).click();
  await expect(cell(page, 2, 2)).toHaveAccessibleName(new RegExp(`${end}, tournée de 90`));
  await expect(dialog.getByLabel('Nom', { exact: true })).toHaveValue('Crypte noyée, variante');
  expect(problems).toEqual([]);
});

test('ajouter une salle à la carte ouverte, à la souris et au clavier, puis annuler', async ({ browser }) => {
  const { page, problems } = await table(browser), scene = room().activeSceneId, walls = room().map.walls?.length || 0;
  await page.evaluate(() => document.getElementById('btn-rooms').click());
  const dialog = page.locator('dialog[open]'), [name] = await page.evaluate(() => [Rooms.ROOMS.A02.name]);
  await put(page, name, 3, 3);
  await dialog.getByLabel('Sud, dehors').selectOption('door');
  await dialog.getByRole('button', { name: 'Ajouter à la scène ouverte' }).click();
  await expect(dialog).toHaveCount(0);
  const bar = page.getByRole('group', { name: 'Placer les salles' });
  await expect(bar).toBeVisible();
  // Un mur déjà là : refusé avant l'envoi.
  await instance.services.roomManager.addWall('Crypte', { x1: 500, y1: 500, x2: 700, y2: 500 });
  instance.services.live.refresh('Crypte');
  await expect.poll(() => page.evaluate(() => tacticalMapState.walls.length)).toBe(walls + 1);
  const spot = await at(page, 600, 600);
  await page.mouse.move(spot.x, spot.y);
  await expect(bar).toContainText('Un mur de la carte passe à cet endroit.');
  await expect(bar.getByRole('button', { name: 'Ajouter ici' })).toBeDisabled();
  await shot(page, 'refused');
  await instance.services.roomManager.removeWall('Crypte', room().map.walls.at(-1).id);
  instance.services.live.refresh('Crypte');
  await expect(bar.getByRole('button', { name: 'Ajouter ici' })).toBeEnabled();
  await page.locator('#tactical-map-canvas').focus();
  await page.keyboard.press('ArrowRight');
  await shot(page, 'place');
  await page.keyboard.press('Enter');
  await expect.poll(() => (room().map.images || []).length).toBe(1);
  await expect(bar).toBeHidden();
  expect(room().activeSceneId).toBe(scene);
  expect(room().map.images[0].x).toBe(650);
  expect(room().map.walls.filter(wall => wall.wallType === 'door')).toHaveLength(1);
  await page.waitForTimeout(500);
  await shot(page, 'added');
  await page.keyboard.press('Control+z');
  await expect.poll(() => (room().map.images || []).length).toBe(0);
  expect(room().map.walls || []).toHaveLength(walls);
  // Échap garde le plan.
  await page.evaluate(() => document.getElementById('btn-rooms').click());
  await put(page, name, 1, 1);
  await dialog.getByRole('button', { name: 'Ajouter à la scène ouverte' }).click();
  await page.keyboard.press('Escape');
  await expect(bar).toBeHidden();
  await page.evaluate(() => document.getElementById('btn-rooms').click());
  await expect(cell(page, 1, 1)).toHaveAccessibleName(new RegExp(name));
  // Tout au clavier : tourner, retirer.
  await cell(page, 1, 1).focus();
  await page.keyboard.press('r');
  await expect(cell(page, 1, 1)).toHaveAccessibleName(/90 degrés/);
  await page.keyboard.press('Delete');
  await expect(cell(page, 1, 1)).toHaveAccessibleName('Colonne 1, ligne 1, vide');
  await page.keyboard.press('ArrowRight');
  await expect(cell(page, 2, 1)).toBeFocused();
  expect(problems).toEqual([]);
});

test('au téléphone et en anglais, tout tient dans l’écran et se fait au doigt', async ({ browser }) => {
  const { page, problems } = await table(browser, { ...devices['Pixel 7'], locale: 'en-GB' });
  await page.evaluate(() => window.roomsUI());
  const dialog = page.locator('dialog[open]');
  await expect(dialog.getByRole('heading', { name: 'Assemble a location' })).toBeVisible();
  await page.locator('.rooms-card').first().tap();
  await cell(page, 2, 2).tap();
  expect(await dialog.evaluate(node => node.scrollWidth - node.clientWidth)).toBeLessThanOrEqual(0);
  expect(await dialog.innerText()).not.toMatch(/[àâéèêîôûç]|\b(salle|Nord|Fermé|Ajouter)\b/);
  await shot(page, 'phone');
  await accessible(page);
  await dialog.getByRole('button', { name: 'Add to the open scene' }).tap();
  const bar = page.getByRole('group', { name: 'Place the rooms' });
  await expect(bar).toBeVisible();
  const spot = await at(page, 700, 700);
  await page.touchscreen.tap(spot.x, spot.y);
  expect((room().map.images || []).length).toBe(0);
  await shot(page, 'phone-place');
  await bar.getByRole('button', { name: 'Add here' }).tap();
  await expect.poll(() => (room().map.images || []).length).toBe(1);
  expect(problems).toEqual([]);
});
