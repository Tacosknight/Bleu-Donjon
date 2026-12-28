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
  directory = await fs.mkdtemp(path.join(os.tmpdir(), 'bleu-donjon-bac-'));
  instance = await createServer({ dataDirectory: directory, allowedOrigins: [], allowLan: true });
  await new Promise(resolve => instance.server.listen(0, '127.0.0.1', resolve));
  url = `http://127.0.0.1:${instance.server.address().port}`;
});
test.afterEach(async () => { for (const context of contexts.splice(0)) await context.close(); await instance.close(); await fs.rm(directory, { recursive: true, force: true }); });

const shot = (page, name) => process.env.SHOTS && page.screenshot({ path: path.join(process.env.SHOTS, `${name}.png`) });
const status = page => page.evaluate(() => sandboxStatus());
const at = (page, point) => page.evaluate(point => sandboxPoint(point), point);
async function accessible(page) {
  await page.evaluate(axe.source);
  const { violations } = await page.evaluate(() => axe.run([...document.querySelectorAll('dialog[open]')].at(-1) || document, { runOnly: ['wcag2a', 'wcag2aa', 'wcag21aa'] }));
  expect(violations.map(({ id, nodes }) => [id, nodes.map(node => node.html)])).toEqual([]);
}
async function home(browser, options = {}, prepare = null) {
  const context = await browser.newContext({ locale: 'fr-FR', viewport: { width: 1280, height: 800 }, ...options }), page = await context.newPage(), problems = [];
  contexts.push(context);
  page.on('pageerror', error => problems.push(error.message));
  page.on('console', message => { if (['error', 'warning'].includes(message.type()) && /Content Security|TypeError|ReferenceError/.test(message.text())) problems.push(message.text()); });
  if (prepare) await page.addInitScript(prepare);
  await page.goto(url);
  return { page, problems };
}
const open = page => page.locator('#btn-sandbox').click();

test('bac à sable : pion, ennemi immobile, sorts composés et gardés, sans créer de table', async ({ browser }) => {
  const { page, problems } = await home(browser);
  await shot(page, 'accueil-bac');
  await open(page);
  const box = page.getByRole('dialog', { name: 'Bac à sable des sorts' }), ground = box.getByRole('application');
  await expect(box).toBeVisible();
  const start = await status(page);
  expect([start.spells, start.casts.length]).toEqual([3, 0]);
  await accessible(page);

  // Le pion se glisse et se pose au centre d'une case ; l'ennemi ne bouge jamais.
  const from = await at(page, start.hero), to = await at(page, { x: -88, y: -90 });
  await page.mouse.move(from.x, from.y);
  await page.mouse.down();
  await page.mouse.move(to.x, to.y, { steps: 5 });
  await page.mouse.up();
  expect((await status(page)).hero).toEqual({ x: -75, y: -75 });
  await ground.press('ArrowLeft');
  await ground.press('ArrowDown');
  expect((await status(page)).hero).toEqual({ x: -125, y: -25 });
  expect((await status(page)).casts).toEqual([]);
  // Glisser l'ennemi ne le déplace pas, et ne lance rien.
  const foe = await at(page, start.enemy);
  await page.mouse.move(foe.x, foe.y);
  await page.mouse.down();
  await page.mouse.move(foe.x + 120, foe.y, { steps: 4 });
  await page.mouse.up();
  expect(await status(page)).toMatchObject({ enemy: start.enemy, casts: [] });

  // Toucher l'ennemi lance le sort choisi, du pion vers lui.
  await page.mouse.click(foe.x + 4, foe.y - 3);
  expect((await status(page)).casts).toMatchObject([{ form: 'projectile', matter: 'fire', from: { x: -125, y: -25 }, to: start.enemy }]);
  await expect.poll(async () => (await status(page)).hits).toBe(1);
  await page.waitForTimeout(700);
  await shot(page, 'bac-boule');
  await expect.poll(async () => (await status(page)).hits).toBe(0);
  expect((await status(page)).enemy).toEqual(start.enemy);

  // Composer un sort : aucune image ni fiche ici ; il est choisi aussitôt.
  await box.getByRole('button', { name: 'Nouveau sort' }).click();
  const composer = page.getByRole('dialog', { name: 'Nouveau sort' });
  await composer.getByLabel('Nom du sort').fill('Souffle de givre');
  await composer.getByRole('radio', { name: 'Cône', exact: true }).check();
  await composer.getByRole('radio', { name: 'Glace', exact: true }).check();
  await expect(composer.getByText('Image au centre du sort')).toHaveCount(0);
  await composer.getByRole('button', { name: 'Ajouter à mes sorts' }).click();
  await expect(composer).toHaveCount(0);
  await expect(box.getByLabel('Sort à lancer')).toHaveValue((await status(page)).chosen);
  await box.getByRole('button', { name: 'Lancer sur l’ennemi' }).click();
  expect((await status(page)).casts.at(-1)).toMatchObject({ form: 'cone', matter: 'ice', name: 'Souffle de givre' });

  // Un sort qui dure reste, perd une manche, puis s'efface sur demande.
  await box.getByRole('button', { name: 'Lancer Esprits gardiens' }).click();
  expect((await status(page)).lasting).toEqual([{ name: 'Esprits gardiens', rounds: 20 }]);
  await box.getByRole('button', { name: 'Manche suivante' }).click();
  expect((await status(page)).lasting).toEqual([{ name: 'Esprits gardiens', rounds: 19 }]);
  await box.getByRole('button', { name: 'Effacer les sorts' }).click();
  expect(await status(page)).toMatchObject({ lasting: [], casts: [], placed: [] });
  await expect(box.getByRole('button', { name: 'Manche suivante' })).toBeHidden();

  // Un fichier exporté contient le sort ; il se relit ici comme sur une fiche.
  const download = page.waitForEvent('download');
  await box.getByRole('button', { name: 'Exporter Souffle de givre' }).click();
  const file = path.join(directory, 'sort.json');
  await (await download).saveAs(file);
  page.once('dialog', dialog => dialog.accept());
  await box.getByRole('button', { name: 'Supprimer Souffle de givre' }).click();
  await expect.poll(async () => (await status(page)).spells).toBe(3);
  await box.getByLabel('Importer un sort').setInputFiles(file);
  await expect.poll(async () => (await status(page)).spells).toBe(4);

  // Gardés dans ce navigateur, sans rien demander au serveur.
  await box.getByRole('button', { name: 'Fermer' }).click();
  await expect(page.locator('#btn-sandbox')).toBeFocused();
  await page.reload();
  await open(page);
  await expect(box.getByText('Souffle de givre', { exact: true }).first()).toBeAttached();
  expect(await page.evaluate(() => CURRENT_ROOM)).toBeFalsy();
  expect(await fs.readdir(directory, { recursive: true }).then(files => files.filter(name => /rooms?[/\\].+\.json$/.test(name)))).toEqual([]);
  expect(problems).toEqual([]);
});

test('bac à sable au clavier, animations coupées et sauvegarde abîmée', async ({ browser }) => {
  const { page, problems } = await home(browser, { reducedMotion: 'reduce' }, () => localStorage.setItem('vtt-sandbox', '[{"id":"x","name":"<b>Zut</b>","form":"inconnue","size":900},3]'));
  await open(page);
  const box = page.getByRole('dialog', { name: 'Bac à sable des sorts' }), ground = box.getByRole('application');
  await expect(ground).toBeFocused();
  await expect(box.locator('.spell-list strong')).toHaveText('<b>Zut</b>');
  await ground.press('Enter');
  expect((await status(page)).casts).toMatchObject([{ form: 'circle', to: { x: 175, y: 25 } }]);
  // Le pion s'arrête avant l'ennemi : une case, un pion.
  for (let i = 0; i < 9; i++) await ground.press('ArrowRight');
  expect((await status(page)).hero).toEqual({ x: 125, y: 25 });
  await expect(box.getByRole('status')).toHaveText('L’ennemi occupe cette case.');
  await page.keyboard.press('Escape');
  await expect(box).toHaveCount(0);
  expect(problems).toEqual([]);
});

test('bac à sable au doigt, en anglais', async ({ browser }) => {
  const { page, problems } = await home(browser, { ...devices['Pixel 7'], locale: 'en-US' }, () => localStorage.setItem('vtt-language', 'en'));
  await page.locator('#btn-sandbox').tap();
  const box = page.getByRole('dialog', { name: 'Spell sandbox' });
  await expect(box).toBeVisible();
  const { enemy } = await status(page), foe = await at(page, enemy);
  await page.touchscreen.tap(foe.x, foe.y);
  expect((await status(page)).casts).toHaveLength(1);
  await page.waitForTimeout(600);
  await shot(page, 'bac-telephone');
  await accessible(page);
  const wide = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
  expect(wide).toBeLessThanOrEqual(0);
  // Aucun texte français oublié.
  expect(await box.innerText()).not.toMatch(/[éèàç]|\bsort\b|\bennemi\b/i);
  expect(problems).toEqual([]);
});
