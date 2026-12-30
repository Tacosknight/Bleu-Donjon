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
  directory = await fs.mkdtemp(path.join(os.tmpdir(), 'bleu-donjon-dwellers-'));
  instance = await createServer({ dataDirectory: directory, allowedOrigins: [], allowLan: true });
  await new Promise(resolve => instance.server.listen(0, '127.0.0.1', resolve));
  url = `http://127.0.0.1:${instance.server.address().port}`;
});
test.afterEach(async () => { for (const context of contexts.splice(0)) await context.close(); await instance.close(); await fs.rm(directory, { recursive: true, force: true }); });

const shot = (page, name) => process.env.SHOTS && page.screenshot({ path: path.join(process.env.SHOTS, `dwellers-${name}.png`) });
const room = () => instance.services.roomManager.getRoom('Crypte');
const hero = name => room().characters.find(one => one.name === name);
const bag = name => hero(name).inventory.map(({ name: item, qty }) => [item, qty]);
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

test('un lieu de quatre salles se peuple, se retouche, puis une embuscade se révèle et le combat commence', async ({ browser }) => {
  const gm = await enter(browser, 'Maude'), ada = await enter(browser, 'Ada', await invite(gm));
  await gm.evaluate(() => document.getElementById('btn-rooms').click());
  const dialog = gm.locator('dialog.rooms-dialog'), cells = dialog.locator('.rooms-cell'), homes = dialog.locator('.dwellers');
  for (const [at, id] of [[0, 'D01'], [1, 'D02'], [4, 'D03'], [5, 'D04']]) {
    await dialog.locator('.rooms-card', { hasText: await gm.evaluate(key => Rooms.ROOMS[key].name, id) }).first().click();
    await cells.nth(at).click();
  }
  await expect(homes).toBeVisible();
  await expect(dialog.locator('.rooms-party summary')).toContainText('1 personnage, niveau 1');
  // Le groupe se corrige : la difficulté suit.
  await dialog.locator('.rooms-party summary').click();
  for (let round = 0; round < 3; round++) await dialog.getByRole('button', { name: 'Ajouter un personnage' }).click();
  await dialog.getByLabel('Personnage 4, niveau').fill('3');
  await expect(dialog.locator('.rooms-party summary')).toContainText('4 personnages, niveaux 1 à 3');
  await dialog.locator('.rooms-party summary').click();
  // Tirage, puis retouche au clavier.
  await homes.getByRole('button', { name: 'Modérée' }).click();
  await expect(homes.locator('.dialog-row').first()).toBeVisible();
  await expect(cells.nth(5).locator('.rooms-people')).toHaveText(/^\d · (faible|modérée)$/);
  await homes.getByRole('button', { name: 'Vide' }).click();
  await expect(homes.locator('.dialog-row')).toHaveCount(0);
  const search = homes.getByLabel('Ajouter une créature 5E');
  await search.fill('nimporte quoi');
  await search.press('Enter');
  await expect(dialog.locator('.dialog-status')).toContainText('Aucune créature 5E ne s’appelle');
  for (const name of ['squelette', 'Squelette', 'Zombi']) { await search.fill(name); await search.press('Enter'); }
  await expect(homes.locator('.dialog-row')).toHaveCount(2);
  await homes.getByRole('button', { name: 'Squelette : une de plus' }).press('Enter');
  await expect(homes.getByRole('button', { name: 'Squelette : une de plus' })).toBeFocused();
  await expect(homes.locator('.dwellers-verdict')).toContainText('4 monstres');
  await homes.getByLabel(/Embuscade/).check();
  await expect(cells.nth(5)).toHaveAttribute('aria-label', /4 monstres/);
  await dialog.getByRole('button', { name: 'Peupler tout le lieu' }).click();
  await expect(dialog.locator('.rooms-told')).toContainText('peuplée');
  await expect(cells.nth(5).locator('.rooms-people')).toContainText('4');
  await homes.scrollIntoViewIfNeeded();
  await shot(gm, 'board');
  await accessible(gm);
  // Une chambre à part, sans monstre au hasard : la suite se joue dans la salle réglée.
  await dialog.getByRole('button', { name: 'Créer la scène' }).click();
  await dialog.getByRole('button', { name: 'Ouvrir la scène' }).click();
  await expect.poll(() => room().map.tokens.filter(token => token.visibleTo?.length === 0).length).toBe(4);
  for (const page of [gm, ada]) await expect.poll(() => page.evaluate(() => tacticalMapState.id), { timeout: 20000 }).toBe(room().activeSceneId);
  const hidden = room().map.tokens.filter(token => token.visibleTo?.length === 0), [one] = hidden;
  await gm.evaluate(([slot, x, y]) => VttUI.emit('map:spawn_player_token', { slot, x, y }), [hero('Ada').slot, one.x, one.y]);
  const seen = () => ada.evaluate(ids => tacticalMapState.tokens.filter(token => ids.includes(token.id)).length, hidden.map(token => token.id));
  await expect.poll(() => ada.evaluate(() => Boolean(getMyPlayerToken()))).toBe(true);
  expect(await seen()).toBe(0);
  await gm.evaluate(id => openTokenEditor(id), one.id);
  const editor = gm.locator('dialog[open]');
  await expect(editor.getByRole('button', { name: 'Révéler la salle (4)' })).toBeVisible();
  await expect(editor.getByRole('button', { name: 'Combat avec la salle' })).toBeVisible();
  await shot(gm, 'token');
  await accessible(gm);
  await editor.getByRole('button', { name: 'Révéler la salle (4)' }).click();
  await expect(editor).toHaveCount(0);
  await expect.poll(seen).toBeGreaterThan(0);
  // Du téléphone du MJ, la fiche du combattant lance le combat.
  await gm.evaluate(id => openCombatant(id), one.id);
  await gm.locator('dialog[open]').getByRole('button', { name: 'Combat avec la salle' }).click();
  await expect(gm.locator('dialog[open]')).toHaveCount(0);
  await expect.poll(() => hidden.every(token => room().map.turnSystem.turnOrder.some(entry => entry.tokenId === token.id))).toBe(true);
  // Une fiche déjà ouverte suit l'initiative : le bouton part, puis revient à la fin du combat.
  // Ouverte dans le geste même qui ferme la précédente, elle doit suivre aussi.
  await gm.evaluate(id => { openCombatant(id); document.querySelector('dialog[open]').close(); openCombatant(id); }, one.id);
  const fight = gm.locator('dialog[open]').getByRole('button', { name: 'Combat avec la salle' });
  await expect(gm.locator('dialog[open]')).toBeVisible();
  await expect(fight).toHaveCount(0);
  await gm.evaluate(() => VttUI.emit('turn:end_combat'));
  await expect(fight).toBeVisible();
  await gm.evaluate(squad => VttUI.emit('turn:engage', { squad }), one.squad);
  await expect(fight).toHaveCount(0);
  expect(problems).toEqual([]);
});

test('un coffre rempli sur la carte se vide à deux joueurs, dont un au doigt', async ({ browser }) => {
  const gm = await enter(browser, 'Maude'), ada = await enter(browser, 'Ada', await invite(gm)), { defaultBrowserType: _type, ...phone } = devices['Pixel 7'], bob = await enter(browser, 'Bob', await invite(gm), phone);
  for (const [name, x] of [['Ada', 260], ['Bob', 340]]) await gm.evaluate(([slot, at]) => VttUI.emit('map:spawn_player_token', { slot, x: at, y: 300 }), [hero(name).slot, x]);
  for (const one of room().characters) one.inventory = [];
  const id = await gm.evaluate(async () => (await VttUI.emit('prop:add', { propData: { name: 'Coffre', x: 300, y: 300, device: { kind: 'chest', who: 'free' } } })).prop.id);
  await expect.poll(() => gm.evaluate(key => tacticalMapState.props.some(prop => prop.id === key), id)).toBe(true);
  await gm.evaluate(key => openMechanism(tacticalMapState.props.find(prop => prop.id === key)), id);
  const editor = gm.locator('dialog[open]'), loot = editor.locator('.loot');
  await loot.getByRole('button', { name: 'Remplir au hasard' }).click();
  await expect(loot.getByLabel('Pièces d’or')).not.toHaveValue('');
  await loot.getByLabel('Pièces d’or').fill('40');
  for (let left = await loot.locator('.dialog-row').count(); left > 0; left--) while (await loot.locator('.dialog-row').count() === left) await loot.locator('.dialog-row').first().getByRole('button').first().click();
  for (const name of ['corde', 'corde', 'Clé rouillée']) { const search = loot.getByLabel('Ajouter un objet, 5E ou à vous'); await search.fill(name); await search.press('Enter'); }
  await expect(loot.locator('.dialog-row')).toHaveCount(2);
  await shot(gm, 'loot-editor');
  await accessible(gm);
  await editor.getByRole('button', { name: 'Enregistrer' }).click();
  await expect(editor).toHaveCount(0);
  expect(room().map.props[0].loot.items.map(({ name, qty }) => [name, qty])).toEqual([['Corde', 2], ['Clé rouillée', 1]]);
  expect(await ada.evaluate(() => JSON.stringify(tacticalMapState.props))).not.toContain('Clé');
  const open = page => page.evaluate(key => inspectProp(tacticalMapState.props.find(prop => prop.id === key)), id), modal = page => page.locator('#modal-prop-detail');
  for (const page of [ada, bob]) await page.evaluate(() => { switchView('map'); window.showTable?.(false); });
  await open(ada);
  await expect(modal(ada)).not.toContainText('Clé rouillée');
  await modal(ada).getByRole('button', { name: 'Ouvrir' }).click();
  await expect.poll(() => room().map.props[0].device.on).toBe(true);
  for (const page of [ada, bob]) { await open(page); await expect(modal(page).locator('.loot-open .dialog-row')).toHaveCount(3); }
  await shot(ada, 'chest');
  await shot(bob, 'chest-phone');
  await accessible(ada);
  await accessible(bob);
  await modal(bob).getByRole('button', { name: 'Prendre : Clé rouillée' }).tap();
  // La fenêtre d'Ada suit sans se rouvrir.
  await expect(modal(ada).locator('.loot-open .dialog-row')).toHaveCount(2);
  await modal(ada).getByRole('button', { name: 'Tout prendre' }).press('Enter');
  await expect(modal(ada)).toContainText('Le coffre est vide.');
  await expect(modal(bob)).toContainText('Le coffre est vide.');
  expect(bag('Bob')).toEqual([['Clé rouillée', 1]]);
  expect(bag('Ada').sort()).toEqual([['Corde', 2], ['Pièces d’or', 40]].sort());
  expect(problems).toEqual([]);
});
