'use strict';
const { test, expect, devices } = require('@playwright/test');
const axe = require('axe-core');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const { createServer } = require('../../src/createServer');

let instance, directory, url;
const contexts = [], problems = [];
test.beforeEach(async () => {
  problems.length = 0;
  directory = await fs.mkdtemp(path.join(os.tmpdir(), 'bleu-donjon-spoils-'));
  instance = await createServer({ dataDirectory: directory, allowedOrigins: [], allowLan: true });
  await new Promise(resolve => instance.server.listen(0, '127.0.0.1', resolve));
  url = `http://127.0.0.1:${instance.server.address().port}`;
});
test.afterEach(async () => { for (const context of contexts.splice(0)) await context.close(); await instance.close(); await fs.rm(directory, { recursive: true, force: true }); });

const shot = (page, name) => process.env.SHOTS && page.screenshot({ path: path.join(process.env.SHOTS, `spoils-${name}.png`) });
const room = () => instance.services.roomManager.getRoom('Crypte');
const bag = name => room().characters.find(one => one.name === name).inventory.map(({ name: item, qty }) => [item, qty]);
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
const LIST = { coins: 12, items: [{ id: 'rope', qty: 2 }, { name: 'Clé rouillée', qty: 1 }] };
/** Une table : MJ, Ada près de deux bandits et d'un loup. */
async function scene(browser, options) {
  const gm = await enter(browser, 'Maude'), ada = await enter(browser, 'Ada', (await ask(gm, 'room:invite')).code, options);
  await ask(gm, 'campaign:update_settings', { settings: { vision: false } });
  for (const one of room().characters) one.inventory = [];
  await ask(gm, 'map:spawn_player_token', { slot: room().characters[0].slot, x: 325, y: 325 });
  const ids = [];
  for (const [id, x] of [['bandit', 425], ['bandit', 525], ['wolf', 625]]) ids.push((await ask(gm, 'srd:place', { id, language: 'fr', x, y: 325 })).tokens[0].id);
  return { gm, ada, ids };
}
const at = (page, id) => page.evaluate(token => {
  const { x, y } = tacticalMapState.tokens.find(item => item.id === token), box = mapCanvas.getBoundingClientRect();
  return [box.x + x * mapCamera.zoom + mapCamera.x, box.y + y * mapCamera.zoom + mapCamera.y];
}, id);
const show = async (page, id) => { await page.evaluate(() => switchView('map')); await page.evaluate(token => centerCameraOnToken(tacticalMapState.tokens.find(item => item.id === token)), id); await page.waitForTimeout(400); };

test('un bandit tombe : le MJ change et laisse son butin, le joueur le fouille au clic', async ({ browser }) => {
  const { gm, ada, ids: [bandit, second, wolf] } = await scene(browser), waiting = gm.locator('#requests + .spoils');
  // Préparé dans l'éditeur du pion, avant le combat.
  await gm.evaluate(id => openTokenEditor(id), bandit);
  await gm.getByRole('button', { name: 'Butin', exact: true }).click();
  const dialog = gm.locator('dialog[open]');
  await dialog.getByLabel('Quand il tombera').selectOption('ready');
  await dialog.getByLabel('Pièces d’or').fill('12');
  await dialog.getByLabel('Ajouter un objet, 5E ou à vous').fill('Clé rouillée');
  await dialog.getByRole('button', { name: 'Ajouter', exact: true }).click();
  await shot(gm, 'prepare');
  await accessible(gm);
  await dialog.getByRole('button', { name: 'Enregistrer' }).click();
  await expect(dialog).toHaveCount(0);
  await expect(waiting).toBeHidden();
  await ask(gm, 'spoils:set', { tokenIds: [second], state: 'ready', loot: LIST });
  for (const id of [bandit, second, wolf]) await ask(gm, 'map:adjust_hp', { tokenId: id, change: -99 });

  await expect(waiting.getByRole('heading')).toHaveText('Butin à valider (2)');
  await expect(waiting.locator('.request').first()).toContainText('12 pièces d’or, Clé rouillée');
  await expect(waiting.locator('.request').nth(1)).toContainText('Corde × 2');
  expect(await ada.evaluate(() => JSON.stringify(tacticalMapState.tokens))).not.toMatch(/spoils/);
  await shot(gm, 'offers');
  await accessible(gm);
  await waiting.getByRole('button', { name: 'Changer le butin de Bandit' }).first().click();
  await dialog.getByLabel('Pièces d’or').fill('20');
  await dialog.getByRole('button', { name: 'Laisser aux héros' }).click();
  await expect(waiting.getByRole('heading')).toHaveText('Butin à valider (1)');

  await show(ada, bandit);
  await shot(ada, 'body');
  await ada.mouse.click(...await at(ada, bandit));
  const open = ada.locator('dialog[open]');
  await expect(open.locator('.loot-open li')).toHaveCount(2);
  await shot(ada, 'search');
  await accessible(ada);
  await open.getByRole('button', { name: 'Prendre : Pièces d’or' }).click();
  await expect(open.locator('.loot-open li')).toHaveCount(1);
  await open.getByRole('button', { name: 'Prendre : Clé rouillée' }).click();
  await expect(open).toContainText('Il ne reste rien à prendre.');
  expect(bag('Ada')).toEqual([['Pièces d’or', 20], ['Clé rouillée', 1]]);
  // Trop loin du second : un mot l'explique.
  await open.getByRole('button', { name: 'Fermer' }).click();
  await waiting.getByRole('button', { name: /Laisser aux héros/ }).click();
  await expect(waiting).toBeHidden();
  await show(ada, second);
  await ada.mouse.click(...await at(ada, second));
  await expect(ada.locator('#toasts')).toContainText('Trop loin');
  await expect(open).toHaveCount(0);
  // Le pion retiré laisse un sac.
  await ask(gm, 'map:remove_token', { tokenId: second });
  await expect.poll(() => ada.evaluate(() => tacticalMapState.props.map(prop => [prop.name, prop.loot.coins]))).toEqual([['Butin', 12]]);
  await shot(ada, 'bag');
  expect(problems).toEqual([]);
});

test('au clavier et au doigt : fouiller depuis la liste des pions, tout laisser d’un coup, puis tout retirer', async ({ browser }) => {
  const { gm, ada, ids: [bandit, second] } = await scene(browser, { ...devices['iPhone 13'], defaultBrowserType: undefined });
  for (const tokenId of [bandit, second]) { await ask(gm, 'spoils:set', { tokenIds: [tokenId], state: 'ready', loot: LIST }); await ask(gm, 'map:adjust_hp', { tokenId, change: -99 }); }
  await gm.locator('#requests + .spoils').getByRole('button', { name: 'Tout laisser (2)' }).press('Enter');
  await expect(gm.locator('#requests + .spoils')).toBeHidden();
  await show(ada, bandit);
  await ada.touchscreen.tap(...await at(ada, bandit));
  await expect(ada.locator('dialog[open] .loot-open li')).toHaveCount(3);
  await shot(ada, 'phone');
  await accessible(ada);
  await ada.getByRole('button', { name: 'Tout prendre' }).tap();
  await expect(ada.locator('dialog[open]')).toContainText('Il ne reste rien');
  await ada.locator('dialog[open]').getByRole('button', { name: 'Fermer' }).tap();
  await ask(gm, 'map:move_token', { tokenId: second, x: 425, y: 375 });
  await expect.poll(() => ada.evaluate(id => tacticalMapState.tokens.find(token => token.id === id).y, second)).toBeGreaterThan(330);
  await ada.evaluate(() => document.getElementById('btn-token-list').click());
  await ada.getByRole('button', { name: /^Fouiller Bandit/ }).press('Enter');
  await expect(ada.locator('dialog[open] .loot-open li')).toHaveCount(3);
  // Le monstre se relève : la fenêtre se ferme.
  await ask(gm, 'map:adjust_hp', { tokenId: second, change: 5 });
  await expect(ada.locator('dialog[open]')).toHaveCount(0);
  // Le MJ, sur la fiche rapide, change ce qu'il a laissé.
  await ask(gm, 'map:adjust_hp', { tokenId: second, change: -99 });
  await gm.evaluate(id => openTokenEditor(id), second);
  await gm.getByRole('button', { name: 'Butin', exact: true }).click();
  const dialog = gm.locator('dialog[open]');
  await expect(dialog.locator('.loot-open li')).toHaveCount(3);
  await shot(gm, 'open');
  await dialog.getByRole('button', { name: 'Tout retirer' }).click();
  await expect.poll(() => ada.evaluate(() => tacticalMapState.tokens.some(token => canSearch(token)))).toBe(false);
  expect(problems).toEqual([]);
});
