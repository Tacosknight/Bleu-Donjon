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
  directory = await fs.mkdtemp(path.join(os.tmpdir(), 'bleu-donjon-dungeon-'));
  instance = await createServer({ dataDirectory: directory, allowedOrigins: [], allowLan: true });
  await new Promise(resolve => instance.server.listen(0, '127.0.0.1', resolve));
  url = `http://127.0.0.1:${instance.server.address().port}`;
});
test.afterEach(async () => { for (const context of contexts.splice(0)) await context.close(); await instance.close(); await fs.rm(directory, { recursive: true, force: true }); });

const shot = (page, name) => process.env.SHOTS && page.screenshot({ path: path.join(process.env.SHOTS, `dungeon-${name}.png`) });
const room = () => instance.services.roomManager.getRoom('Crypte');
async function accessible(page) {
  await page.evaluate(axe.source);
  const { violations } = await page.evaluate(() => axe.run(document.querySelector('dialog[open], .modal:not(.hidden)') || document, { runOnly: ['wcag2a', 'wcag2aa', 'wcag21aa'] }));
  expect(violations.map(({ id, nodes }) => [id, nodes.map(node => node.target.join(' ')).slice(0, 4)])).toEqual([]);
}
const problems = [];
async function enter(browser, name, code, options) {
  const context = await browser.newContext({ locale: 'fr-FR', viewport: { width: 1400, height: 900 }, ...options }), page = await context.newPage();
  contexts.push(context);
  page.on('pageerror', error => problems.push(error.message));
  page.on('console', message => { if (/Content Security Policy/.test(message.text())) problems.push(message.text()); });
  await page.goto(code ? `${url}/?invite=1` : url);
  await page.evaluate(() => sessionReady);
  await page.locator('#roomId').fill('Crypte');
  await page.locator('#username').fill(name);
  if (code) await page.locator('#campaign-invitation').fill(code); else await page.locator('#campaign-create').check();
  await page.locator('#btn-join').click();
  await expect(page.locator('body')).toHaveClass(/is-joined/);
  if (code) await page.evaluate(who => VttUI.ask('char:create', { name: who, raceId: 'humain', classId: 'guerrier', color: who === 'Ada' ? '#3b82f6' : '#10b981', attributes: { force: 18, dexterite: 18, intelligence: 8, charisme: 8 } }), name);
  return page;
}
const invite = async gm => (await gm.evaluate(() => VttUI.emit('room:invite'))).code;
test.beforeEach(() => { problems.length = 0; });

/** Hasard répétable dans la page. */
const steady = (page, seed) => page.evaluate(from => { let n = from; Math.random = () => { n = (n * 48271) % 2147483647; return n / 2147483647; }; }, seed);

test('un donjon se tire, se retouche et se crée ; le levier ouvre la salle finale', async ({ browser }) => {
  const gm = await enter(browser, 'Maude'), ada = await enter(browser, 'Ada', await invite(gm));
  await steady(gm, 11);
  await gm.evaluate(() => document.getElementById('btn-rooms').click());
  const dialog = gm.locator('dialog.rooms-dialog'), cells = dialog.locator('.rooms-cell'), chance = dialog.locator('.rooms-chance');
  await expect(chance.getByLabel('Thème')).toBeVisible();
  await shot(gm, 'empty');
  await chance.getByLabel('Thème').selectOption('crypt');
  await chance.getByLabel('Taille').selectOption('large');
  await chance.getByRole('button', { name: 'Tirer un donjon' }).click();
  await expect(dialog.locator('.rooms-cell.is-full')).toHaveCount(12);
  await expect(dialog.locator('.rooms-told')).toContainText(/Crypte : 12 salles, \d+ monstres?\. Entrée par .*, fin dans/);
  await expect(dialog.getByLabel('Nom', { exact: true })).toHaveValue('Crypte');
  await expect(dialog.locator('.rooms-alerts li')).toHaveCount(0);
  await expect(dialog.locator('.rooms-marks .is-trap').first()).toBeVisible();
  await expect(dialog.locator('.rooms-people.is-high').first()).toBeVisible();
  await shot(gm, 'drawn');
  await accessible(gm);
  // Un autre tirage remplace le premier sans question ; une fois retouché, le plan se défend.
  const plate = dialog.locator('.rooms-board > img'), before = await plate.getAttribute('src');
  await chance.getByLabel('Taille').selectOption('small');
  await chance.getByRole('button', { name: 'Tirer un donjon' }).click();
  await expect(dialog.locator('.rooms-cell.is-full')).toHaveCount(5);
  expect(await plate.getAttribute('src')).not.toBe(before);
  const marks = dialog.locator('.rooms-marks .is-trap'), many = await marks.count(), settings = dialog.locator('.rooms-settings');
  await settings.locator('summary', { hasText: 'Pièges cachés' }).click();
  const free = settings.locator('details', { hasText: 'Pièges cachés' }).locator('.field:visible select').first();
  await free.selectOption(await free.inputValue() === 'snare' ? 'pit' : 'snare');
  await expect.poll(() => marks.count()).toBeGreaterThanOrEqual(many);
  await settings.getByRole('button', { name: 'Ajouter un coffre' }).click();
  await expect(settings.getByRole('button', { name: 'Retirer le coffre ajouté' })).toBeFocused();
  await expect(settings.locator('.rooms-machines')).toContainText('Coffre');
  await shot(gm, 'edited');
  await accessible(gm);
  gm.once('dialog', question => question.dismiss());
  await chance.getByRole('button', { name: 'Tirer un donjon' }).click();
  await expect(settings.getByRole('button', { name: 'Retirer le coffre ajouté' })).toBeVisible();

  await dialog.getByLabel('Lumière').selectOption('night');
  await dialog.getByRole('button', { name: 'Créer la scène' }).click();
  await dialog.getByRole('button', { name: 'Ouvrir la scène' }).click();
  await expect(dialog).toHaveCount(0);
  await gm.evaluate(() => VttUI.emit('campaign:update_settings', { settings: { vision: false } }));
  await gm.waitForTimeout(600);
  await shot(gm, 'map');
  const { map } = room(), door = map.walls.find(wall => wall.isLocked), lever = map.props.find(prop => prop.device?.actions.some(({ doorId }) => doorId === door.id));
  expect(map.traps.length).toBeGreaterThan(0);
  expect(await ada.evaluate(() => [tacticalMapState.traps.length, JSON.stringify(tacticalMapState).includes('poison_dart')])).toEqual([0, false]);
  // Ada actionne le levier, avec l'accord du MJ.
  await gm.evaluate(([slot, x, y]) => VttUI.emit('map:spawn_player_token', { slot, x, y }), [room().characters[0].slot, lever.x, lever.y + 50]);
  await ada.evaluate(propId => { VttUI.ask('prop:use', { propId }).catch(() => {}); }, lever.id);
  await gm.locator('#requests').getByRole('button', { name: /^Accepter/ }).click();
  await expect.poll(() => { const now = room().map.walls.find(({ id }) => id === door.id); return [now.isOpen, now.isLocked]; }).toEqual([true, false]);
  expect(problems).toEqual([]);
});

test('sur téléphone et au clavier, en anglais aussi', async ({ browser }) => {
  const gm = await enter(browser, 'Maude', null, { ...devices['iPhone 13'], defaultBrowserType: undefined, locale: 'en-US' });
  await steady(gm, 5);
  await gm.evaluate(() => roomsUI());
  const dialog = gm.locator('dialog.rooms-dialog');
  await shot(gm, 'phone-empty');
  await dialog.getByLabel('Theme').selectOption('cave');
  await dialog.getByRole('button', { name: 'Draw a dungeon' }).press('Enter');
  await expect(dialog.locator('.rooms-cell.is-full')).toHaveCount(8);
  await expect(dialog.locator('.rooms-told')).toContainText(/^Cave: 8 rooms, \d+ monsters\. Entrance: .*, end: /);
  await shot(gm, 'phone');
  await accessible(gm);
  expect(problems).toEqual([]);
});

test('une salle dessinée par le MJ se déplace avec le plan, et un piège suit son entrée', async ({ browser }) => {
  const gm = await enter(browser, 'Maude');
  await gm.evaluate(async () => { const room = { ...OwnRooms.blank(12), name: 'Ma cave' }; await VttUI.emit('library:create', { type: 'room', name: room.name, data: room }); roomsUI(); });
  const dialog = gm.locator('dialog.rooms-dialog'), cells = dialog.locator('.rooms-cell');
  await dialog.locator('.rooms-card', { hasText: 'Ma cave' }).click();
  await cells.nth(5).click();
  await expect(dialog.getByRole('button', { name: 'Ajouter un coffre' })).toBeHidden();
  await dialog.locator('.rooms-gates select').first().selectOption('open');
  await dialog.locator('summary', { hasText: 'Pièges cachés' }).click();
  await dialog.locator('.rooms-settings details', { hasText: 'Pièges cachés' }).locator('.field:visible select').selectOption('pit');
  await expect(dialog.locator('.rooms-marks .is-trap')).toHaveCount(1);
  await dialog.getByRole('button', { name: 'Déplacer' }).click();
  await cells.nth(10).click();
  await expect(cells.nth(10)).toHaveAttribute('aria-label', /Ma cave/);
  await expect(dialog.locator('.rooms-marks .is-trap')).toHaveCount(1);
  expect(problems).toEqual([]);
});
