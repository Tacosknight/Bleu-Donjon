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
  directory = await fs.mkdtemp(path.join(os.tmpdir(), 'bleu-donjon-shop-'));
  instance = await createServer({ dataDirectory: directory, allowedOrigins: [], allowLan: true });
  await new Promise(resolve => instance.server.listen(0, '127.0.0.1', resolve));
  url = `http://127.0.0.1:${instance.server.address().port}`;
});
test.afterEach(async () => { for (const context of contexts.splice(0)) await context.close(); await instance.close(); await fs.rm(directory, { recursive: true, force: true }); });

const shot = (page, name) => process.env.SHOTS && page.screenshot({ path: path.join(process.env.SHOTS, `shop-${name}.png`) });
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
const at = (page, id) => page.evaluate(token => {
  const { x, y } = tacticalMapState.tokens.find(item => item.id === token), box = mapCanvas.getBoundingClientRect();
  return [box.x + x * mapCamera.zoom + mapCamera.x, box.y + y * mapCamera.zoom + mapCamera.y];
}, id);
const show = async (page, id) => { await page.evaluate(() => switchView('map')); await page.evaluate(token => centerCameraOnToken(tacticalMapState.tokens.find(item => item.id === token)), id); await page.waitForTimeout(400); };

/** Une table : MJ, Ada avec 60 po, et Bob s'il le faut. */
async function scene(browser, options, second) {
  const gm = await enter(browser, 'Maude'), ada = await enter(browser, 'Ada', (await ask(gm, 'room:invite')).code, options), bob = second && await enter(browser, 'Bob', (await ask(gm, 'room:invite')).code);
  await ask(gm, 'campaign:update_settings', { settings: { vision: false } });
  for (const one of room().characters) one.inventory = [];
  room().characters[0].inventory = [{ id: 'gold', name: 'Pièces d’or', desc: '', type: 'coins', icon: '💰', qty: 60 }, { id: 'sword', name: 'Épée longue', desc: '', type: 'item', icon: '⚔️', qty: 1 }, { id: 'odd', name: 'Chose étrange', desc: '', type: 'item', icon: '📦', qty: 3 }];
  await ask(gm, 'map:spawn_player_token', { slot: room().characters[0].slot, x: 325, y: 325 });
  return { gm, ada, bob };
}
const STOCK = { mode: 'near', buys: true, rate: 50, items: [{ id: 'rope', qty: 5, price: 100 }, { id: 'potion-of-healing', qty: 2, price: 5000 }, { id: 'plate-armor', qty: 1, price: 150000 }] };

test('le MJ tire un stock, le retouche et pose un marchand ; un joueur achète, puis propose une vente', async ({ browser }) => {
  const { gm, ada } = await scene(browser), dialog = gm.locator('dialog[open]'), shop = ada.locator('dialog[open]');
  await gm.evaluate(() => document.getElementById('btn-shops').click());
  await expect(dialog.locator('.shop-stock li')).not.toHaveCount(0);
  const first = await dialog.locator('.shop-stock li').count();
  expect(first).toBeGreaterThan(8);
  await dialog.getByLabel('Type de boutique').selectOption('smith');
  await expect(dialog.locator('.shop-stock')).toContainText('Bouclier');
  await dialog.getByLabel('Nom du marchand').fill('Odo le forgeron');
  await dialog.getByLabel('Prix en po : Dague').fill('1,5');
  await dialog.getByLabel('Quantité : Dague').fill('4');
  await dialog.getByLabel('Ajouter un objet, 5E ou à vous').fill('Clé rouillée');
  await dialog.getByRole('button', { name: 'Ajouter', exact: true }).click();
  await dialog.getByRole('button', { name: 'Poser le marchand' }).click();
  await expect(dialog.locator('.dialog-status')).toContainText('écrivez un prix');
  await expect(dialog.getByLabel('Prix en po : Clé rouillée')).toBeFocused();
  await dialog.getByLabel('Prix en po : Clé rouillée').fill('0,25');
  await shot(gm, 'edit');
  await accessible(gm);
  await dialog.getByRole('button', { name: 'Poser le marchand' }).click();
  await expect(dialog).toHaveCount(0);
  const token = () => room().map.tokens.find(item => item.shop);
  expect(token().shop.items.find(item => item.name === 'Dague')).toMatchObject({ qty: 4, price: 150 });

  // Trop loin, puis à côté.
  await ask(gm, 'map:move_token', { tokenId: token().id, x: 825, y: 325 });
  await expect.poll(() => ada.evaluate(id => tacticalMapState.tokens.find(item => item.id === id)?.x, token().id)).toBeGreaterThan(800);
  await show(ada, token().id);
  await ada.mouse.click(...await at(ada, token().id));
  await expect(ada.locator('#toasts')).toContainText('Trop loin');
  await ask(gm, 'map:move_token', { tokenId: token().id, x: 425, y: 325 });
  await expect.poll(() => ada.evaluate(id => tacticalMapState.tokens.find(item => item.id === id)?.x, token().id)).toBeLessThan(500);
  await show(ada, token().id);
  await shot(ada, 'token');
  await ada.mouse.click(...await at(ada, token().id));
  await expect(shop.locator('.shop-purse')).toContainText('60 po');
  await shot(ada, 'buy');
  await accessible(ada);
  await shop.getByLabel('Combien : Dague').fill('3');
  await shop.getByRole('button', { name: /^Acheter : Dague/ }).click();
  await expect(shop.locator('.shop-purse')).toContainText('55 po 5 pa');
  await expect(shop.getByRole('button', { name: /^Acheter : Dague/ })).toBeFocused();
  expect(bag('Ada')).toContainEqual(['Dague', 3]);
  await expect(shop.getByRole('button', { name: /^Acheter : Clé rouillée/ })).toBeEnabled();

  // Vendre : l'épée a un prix, l'autre objet attend celui du MJ.
  await shop.getByRole('button', { name: 'Vendre', exact: true }).click();
  const sword = shop.locator('li', { hasText: 'Épée longue' });
  await expect(sword).toContainText('7 po 5 pa');
  await expect(shop.locator('li', { hasText: 'Chose étrange' })).toContainText('Prix au choix du MJ');
  await shot(ada, 'sell');
  await accessible(ada);
  await shop.getByRole('button', { name: 'Proposer au marchand : Épée longue' }).click();
  await shop.getByLabel('Combien : Chose étrange').fill('2');
  await shop.getByRole('button', { name: 'Proposer au marchand : Chose étrange' }).click();
  const waiting = gm.locator('#requests');
  await expect(waiting.locator('.request')).toHaveCount(2);
  await shot(gm, 'requests');
  await accessible(gm);
  await waiting.getByRole('button', { name: /Accepter : Ada, Vendre : Chose étrange/ }).click();
  await expect(waiting).toContainText('Écrivez un montant');
  await waiting.locator('.request', { hasText: 'Épée longue' }).getByLabel('Prix payé au héros, en po').fill('10');
  await waiting.getByRole('button', { name: /Accepter : Ada, Vendre : Épée longue/ }).click();
  await expect(waiting.locator('.request')).toHaveCount(1);
  await expect(ada.locator('#toasts')).toContainText('Vendu : Épée longue, pour 10 po.');
  await expect(shop.locator('.shop-purse')).toContainText('65 po 5 pa');
  expect(token().shop.items.some(item => item.name === 'Épée longue')).toBe(true);
  // Fermée par le MJ : la fenêtre du joueur se ferme.
  await gm.evaluate(id => openTokenEditor(id), token().id);
  await gm.getByRole('button', { name: 'Boutique', exact: true }).click();
  await shot(gm, 'gm');
  await dialog.getByLabel('Cette boutique est').selectOption('closed');
  await expect(shop).toHaveCount(0);
  expect(problems).toEqual([]);
});

test('au doigt et au clavier : boutique ouverte à toute la table, combat, don de pièces', async ({ browser }) => {
  const { gm, ada, bob } = await scene(browser, { ...devices['iPhone 13'], defaultBrowserType: undefined }, true);
  const { tokenId } = await ask(gm, 'shop:place', { name: 'Mirelle', x: 1200, y: 900, shop: STOCK, language: 'fr' });
  await expect(ada.locator('.requests.shops')).toBeHidden();
  await ask(gm, 'shop:mode', { tokenId, mode: 'all' });
  await expect(ada.locator('#toasts')).toContainText('Boutique ouverte : Mirelle');
  await ada.evaluate(() => showTable(true));
  await ada.getByRole('button', { name: 'Entrer chez Mirelle' }).tap();
  const shop = ada.locator('dialog[open]');
  await expect(shop.getByRole('button', { name: /^Acheter : Harnois/ })).toBeDisabled();
  await shot(ada, 'phone-buy');
  await accessible(ada);
  await shop.getByRole('button', { name: /^Acheter : Potion de guérison/ }).tap();
  await expect(shop.locator('.shop-purse')).toContainText('10 po');
  await shop.getByRole('button', { name: 'Vendre', exact: true }).tap();
  await shot(ada, 'phone-sell');
  await shop.getByRole('button', { name: 'Fermer' }).tap();
  // Bob entre par le panneau, au clavier ; la bourse vide ne permet rien.
  await bob.getByRole('button', { name: 'Entrer chez Mirelle' }).press('Enter');
  await expect(bob.locator('dialog[open] .shop-purse')).toContainText('0 po');
  await expect(bob.getByRole('button', { name: /^Acheter : Corde/ })).toBeDisabled();
  await bob.locator('dialog[open]').getByRole('button', { name: 'Fermer' }).press('Enter');
  // Des pièces d'un héros à l'autre.
  await ada.evaluate(slot => giveCoinsUI(slot), room().characters[0].slot);
  await ada.getByLabel('Montant, en pièces d’or').fill('2,5');
  await shot(ada, 'phone-give');
  await ada.getByRole('button', { name: 'Donner', exact: true }).tap();
  await expect.poll(() => bag('Bob')).toEqual([['Pièces d’or', 2], ['Pièces d’argent', 5]]);
  // Le MJ gère depuis sa liste, sur téléphone.
  await gm.setViewportSize({ width: 390, height: 844 });
  await gm.evaluate(() => shopsUI());
  await gm.getByRole('button', { name: 'Ouvrir la boutique de Mirelle' }).click();
  await gm.getByRole('button', { name: 'Changer le stock et les prix' }).click();
  await shot(gm, 'phone-edit');
  await accessible(gm);
  await gm.getByLabel('Prix en po : Corde').fill('2');
  await gm.getByRole('button', { name: 'Enregistrer' }).click();
  await expect.poll(() => ada.evaluate(() => tacticalMapState.shops[0].shop.items[0].price)).toBe(200);
  // En combat, la boutique attend.
  await ask(gm, 'turn:roll_initiative');
  await ada.getByRole('button', { name: 'Entrer chez Mirelle' }).tap();
  await expect(ada.locator('#toasts')).toContainText('fin du combat');
  expect(problems).toEqual([]);
});

test('en anglais : prix et boutons traduits, objets dans la langue du MJ', async ({ browser }) => {
  const { gm, ada } = await scene(browser, { locale: 'en-US' });
  await ask(gm, 'shop:place', { name: 'Mirelle', x: 425, y: 325, shop: { ...STOCK, mode: 'all' }, language: 'en' });
  await ada.getByRole('button', { name: 'Enter the shop of Mirelle' }).click();
  const shop = ada.locator('dialog[open]');
  await expect(shop.locator('.shop-purse')).toContainText('Purse of Ada: 60 GP');
  await shot(ada, 'english');
  await shop.getByRole('button', { name: /^Buy: Rope, 1 GP/ }).click();
  await expect(shop.locator('.shop-purse')).toContainText('59 GP');
  await shop.getByRole('button', { name: 'Sell', exact: true }).click();
  await shot(ada, 'english-sell');
  await expect(shop.locator('li', { hasText: 'Épée longue' })).toContainText('7 GP 5 SP');
  expect(problems).toEqual([]);
});
