'use strict';
const { test, expect, devices } = require('@playwright/test');
const axe = require('axe-core');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const { createServer } = require('../../src/createServer');
const { FIVE } = require('../../public/js/shared/sheet-rules');

let instance, directory, url;
const contexts = [], problems = [];
test.beforeEach(async () => {
  problems.length = 0;
  directory = await fs.mkdtemp(path.join(os.tmpdir(), 'bleu-donjon-progress-'));
  instance = await createServer({ dataDirectory: directory, allowedOrigins: [], allowLan: true });
  await new Promise(resolve => instance.server.listen(0, '127.0.0.1', resolve));
  url = `http://127.0.0.1:${instance.server.address().port}`;
});
test.afterEach(async () => { for (const context of contexts.splice(0)) await context.close(); await instance.close(); await fs.rm(directory, { recursive: true, force: true }); });

const shot = (page, name) => process.env.SHOTS && page.screenshot({ path: path.join(process.env.SHOTS, `progress-${name}.png`) });
const room = () => instance.services.roomManager.getRoom('Crypte');
async function accessible(page) {
  await page.evaluate(axe.source);
  const { violations } = await page.evaluate(() => axe.run(document.querySelector('dialog[open], .modal:not(.hidden)') || document, { runOnly: ['wcag2a', 'wcag2aa', 'wcag21aa'] }));
  expect(violations.map(({ id, nodes }) => [id, nodes.map(node => node.target.join(' ')).slice(0, 4)])).toEqual([]);
}
async function enter(browser, name, code, options) {
  const context = await browser.newContext({ locale: 'fr-FR', viewport: { width: 1400, height: 900 }, ...options }), page = await context.newPage();
  contexts.push(context);
  page.on('pageerror', error => problems.push(error.message));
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
const ask = (page, event, data) => page.evaluate(([name, body]) => VttUI.ask(name, body), [event, data]);
const hero = name => room().characters.find(one => one.name === name);
/** Une table : MJ, Ada et Bob en fiche 5E, deux loups. */
async function scene(browser, options) {
  const gm = await enter(browser, 'Maude', null, options), ada = await enter(browser, 'Ada', (await ask(gm, 'room:invite')).code), bob = await enter(browser, 'Bob', (await ask(gm, 'room:invite')).code);
  await ask(gm, 'campaign:update_settings', { settings: { vision: false, spoils: false } });
  for (const [name, x] of [['Ada', 325], ['Bob', 375]]) {
    const { slot } = hero(name);
    await ask(gm, 'sheet:assign', { target: { slot }, templateId: FIVE });
    await ask(gm, 'map:spawn_player_token', { slot, x, y: 325 });
  }
  const ids = [];
  for (const x of [525, 625]) ids.push((await ask(gm, 'srd:place', { id: 'dire-wolf', language: 'fr', x, y: 325 })).tokens[0].id);
  return { gm, ada, bob, ids };
}
const fell = async (gm, ids) => { for (const tokenId of ids) await ask(gm, 'map:adjust_hp', { tokenId, change: -999 }); };

test('fin du combat : le MJ partage les PX, puis fait monter un héros de niveau', async ({ browser }) => {
  const { gm, ada, ids } = await scene(browser), board = gm.locator('#dock .progress').first();
  await ask(gm, 'sheet:set', { target: { slot: hero('Ada').slot }, changes: { classe: 'Magicienne', constitution: 14, px: 150, pv: { value: 6, max: 8 }, lanceur: 'Lanceur complet (barde, clerc, druide, ensorceleur, magicien)' } });
  await ask(gm, 'turn:roll_initiative');
  await fell(gm, ids);
  await expect(board).toBeHidden(); // rien pendant le combat
  await expect(gm.locator('#btn-rest')).toBeHidden();
  await ask(gm, 'turn:end_combat');
  await expect(board).toContainText('400 PX, soit 200 chacun pour Ada, Bob.');
  await shot(gm, 'tally');
  await accessible(gm);
  await expect(ada.locator('#dock .progress').first()).toBeHidden();

  // « Changer » : un loup ne compte pas, Ada seule reçoit.
  await board.getByRole('button', { name: 'Changer le partage des PX' }).click();
  const dialog = gm.locator('dialog[open]');
  await dialog.locator('.check').first().click();
  await expect(dialog.getByLabel('PX à partager')).toHaveValue('200');
  await dialog.locator('.check', { hasText: 'Bob' }).click();
  await expect(dialog).toContainText('Soit 200 PX.');
  await shot(gm, 'share');
  await accessible(gm);
  await dialog.getByRole('button', { name: 'Partager les PX' }).click();
  await expect(dialog).toHaveCount(0);
  expect([hero('Ada').values.px, hero('Bob').values.px || 0]).toEqual([350, 0]);
  await expect(ada.locator('#dock')).toContainText('Expérience : 200 PX pour Ada.');

  await expect(board).toContainText('Niveau 2 atteint, avec 350 PX.');
  await shot(gm, 'due');
  await board.getByRole('button', { name: 'Monter Ada au niveau 2' }).click();
  await expect(dialog.getByLabel('PV maximum gagnés')).toHaveValue('6');
  await shot(gm, 'level');
  await accessible(gm);
  await dialog.getByRole('button', { name: 'Monter au niveau 2' }).click();
  await expect(ada.locator('.moment')).toHaveClass(/is-level/);
  await shot(ada, 'moment');
  expect([hero('Ada').values.niveau, hero('Ada').hp, hero('Ada').maxHp, hero('Ada').values.empl_1.max]).toEqual([2, 12, 14, 3]);
  await expect(board).toBeHidden();
  expect(problems).toEqual([]);
});

test('repos court puis long, au clavier et depuis le téléphone du MJ', async ({ browser }) => {
  const { defaultBrowserType, ...phone } = devices['iPhone 13'];
  const { gm, ada } = await scene(browser, phone);
  for (const name of ['Ada', 'Bob']) await ask(gm, 'sheet:set', { target: { slot: hero(name).slot }, changes: { niveau: 3, pv: { value: 1, max: 30 }, des_de_vie: { value: 3, max: 3 } } });
  await gm.evaluate(() => restUI());
  const dialog = gm.locator('dialog[open]');
  await dialog.getByLabel('Dés lancés pour Ada').fill('4');
  await dialog.getByRole('button', { name: 'Terminer le repos court' }).click();
  await expect(dialog).toContainText('Ada a 3 dés de vie au plus.');
  await dialog.getByLabel('Dés lancés pour Ada').fill('2');
  await shot(gm, 'short');
  await accessible(gm);
  await dialog.getByRole('button', { name: 'Terminer le repos court' }).focus();
  await gm.keyboard.press('Enter');
  await expect(dialog).toHaveCount(0);
  expect([hero('Ada').hp > 2, hero('Ada').values.des_de_vie.value, hero('Bob').hp]).toEqual([true, 1, 1]);
  await expect(ada.locator('#dock')).toContainText('Repos court : Ada récupère');

  await ask(gm, 'sheet:set', { target: { slot: hero('Bob').slot }, changes: { pv: { value: 0 } } });
  await gm.evaluate(() => restUI());
  await dialog.getByRole('button', { name: 'Repos long' }).click();
  await expect(dialog.locator('.check', { hasText: 'Bob' }).locator('input')).not.toBeChecked();
  await shot(gm, 'long');
  await accessible(gm);
  await dialog.getByRole('button', { name: 'Terminer le repos long' }).click();
  await expect(dialog).toHaveCount(0);
  expect([hero('Ada').hp, hero('Ada').values.des_de_vie.value, hero('Bob').hp]).toEqual([30, 3, 0]);
  expect(problems).toEqual([]);
});
