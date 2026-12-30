'use strict';
const { test, expect } = require('@playwright/test');
const axe = require('axe-core');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const { createServer } = require('../../src/createServer');
const { FIVE } = require('../../public/js/shared/sheet-rules');

let instance, directory, url;
const contexts = [];
test.beforeEach(async () => {
  directory = await fs.mkdtemp(path.join(os.tmpdir(), 'bleu-donjon-demandes-'));
  instance = await createServer({ dataDirectory: directory, allowedOrigins: [], allowLan: true });
  await new Promise(resolve => instance.server.listen(0, '127.0.0.1', resolve));
  url = `http://127.0.0.1:${instance.server.address().port}`;
});
test.afterEach(async () => { for (const context of contexts.splice(0)) await context.close(); await instance.close(); await fs.rm(directory, { recursive: true, force: true }); });

const shot = (page, name) => process.env.SHOTS && page.screenshot({ path: path.join(process.env.SHOTS, `${name}.png`) });
const room = () => instance.services.roomManager.getRoom('Crypte');
const ask = (page, event, data = {}) => page.evaluate(([event, data]) => new Promise(resolve => socket.emit(event, { roomId: CURRENT_ROOM, ...data }, resolve)), [event, data]);
const top = page => page.locator('dialog[open]').last();
const flaws = async (page, where) => {
  await page.evaluate(`${axe.source};0`);
  return page.evaluate(async where => (await window.axe.run(where, { runOnly: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'] })).violations.map(item => `${item.id} : ${item.nodes.map(node => node.html).join(' | ').slice(0, 300)}`), where);
};

/** Le MJ et Ada, les demandes et le compteur allumés. */
async function tableOf(browser, options = {}) {
  const problems = [];
  const open = async options => {
    const context = await browser.newContext(options);
    contexts.push(context);
    const page = await context.newPage();
    page.on('pageerror', error => problems.push(error.message));
    return page;
  };
  const enter = async (page, name) => { await page.goto(url); await page.evaluate(() => sessionReady); await page.locator('#roomId').fill('Crypte'); await page.locator('#username').fill(name); };
  const pc = await open(options.gm), ada = await open(options.player);
  await enter(pc, 'Sam');
  await pc.locator('#campaign-create').check();
  await pc.locator('#btn-join').click();
  await expect(pc.locator('#view-map')).toBeVisible();
  const { code } = await ask(pc, 'room:invite');
  await ask(pc, 'campaign:update_settings', { settings: { approvals: true, turnActions: true, vision: false } });
  await ask(pc, 'sheet:offer', { templateIds: [FIVE] });
  await enter(ada, 'Ada');
  await ada.evaluate(code => { document.getElementById('campaign-invitation').value = code; }, code);
  await ada.locator('#btn-join').click();
  await expect(ada.locator('body')).toHaveClass(/is-joined/);
  return { pc, ada, problems };
}
const hero = () => room().characters.find(item => item.name === 'Ada');

test('demandes : une fiche neuve est libre, envoyée, verrouillée ; ensuite gagner se demande', async ({ browser }) => {
  test.setTimeout(80000);
  const { pc, ada, problems } = await tableOf(browser), board = pc.locator('#requests'), waiting = ada.locator('#requests');
  await ask(ada, 'char:create', { name: 'Ada', color: '#3b82f6', templateId: FIVE });
  await ada.evaluate(slot => { switchView('map'); window.openSheet({ slot }); }, hero().slot);
  const sheet = top(ada);
  await expect(sheet).toContainText('Fiche ouverte');
  await sheet.getByRole('spinbutton', { name: 'Force', exact: true }).fill('16');
  await sheet.getByRole('spinbutton', { name: 'Force', exact: true }).press('Tab');
  await expect.poll(() => hero().attributes.force).toBe(16);
  await expect(board).toBeHidden();
  await sheet.getByRole('button', { name: 'Envoyer au MJ' }).click();
  await expect(sheet).toContainText('Elle attend la réponse du MJ');
  await expect(board).toContainText('Fiche terminée, à verrouiller');
  await board.getByRole('button', { name: /^Accepter/ }).click();
  await expect(board).toBeHidden();
  await expect(sheet).toContainText('Vous dépensez librement');
  await expect(ada.locator('#toasts')).toContainText('Le MJ accepte');

  // Un gain attend, et la fiche garde sa valeur jusque-là.
  await sheet.getByRole('spinbutton', { name: 'Force', exact: true }).fill('20');
  await sheet.getByRole('spinbutton', { name: 'Force', exact: true }).press('Tab');
  await expect(sheet.locator('.sheet-status')).toContainText('Demande envoyée au MJ');
  await expect(sheet.getByRole('spinbutton', { name: 'Force', exact: true })).toHaveValue('16');
  await expect(sheet.locator('.requests')).toContainText('de 16 à 20');
  await expect(board).toContainText('de 16 à 20');
  await shot(ada, 'demande-fiche');
  expect(await flaws(ada, 'dialog[open]')).toEqual([]);
  await board.getByRole('button', { name: /^Refuser/ }).click();
  await expect(ada.locator('#toasts')).toContainText('Le MJ refuse');
  expect(hero().attributes.force).toBe(16);
  await sheet.getByRole('button', { name: 'Fermer', exact: true }).last().click();

  // Un objet et un pouvoir : le MJ accepte tout d'un coup.
  await ask(ada, 'inv:add_item', { slot: hero().slot, item: { name: 'Couronne', qty: 1 } });
  await ask(ada, 'spell:save', { target: { slot: hero().slot }, spell: { name: 'Trait de feu', form: 'projectile', matter: 'fire', ending: 'mark', duration: 1 } });
  await expect(board.locator('.request')).toHaveCount(2);
  await expect(board).toContainText('Projectile, Feu');
  await shot(pc, 'demandes-mj');
  expect(await flaws(pc, '#requests')).toEqual([]);
  await expect(waiting).toContainText('En attente du MJ (2)');
  await shot(ada, 'demandes-joueur');
  await board.getByRole('button', { name: 'Tout accepter pour Ada' }).focus();
  await pc.keyboard.press('Enter');
  await expect(board).toBeHidden();
  await expect(waiting).toBeHidden();
  expect(hero().inventory.map(item => item.name)).toContain('Couronne');
  expect(hero().spells.map(item => item.name)).toEqual(['Trait de feu']);

  // Le joueur renonce ; le MJ rouvre la fiche.
  await ada.evaluate(() => switchView('team'));
  await ada.locator('[data-action="change-item-qty"][data-delta="1"]').first().click();
  await expect(waiting).toContainText('Quantité : Couronne');
  await waiting.getByRole('button', { name: /^Annuler/ }).click();
  await expect(board).toBeHidden();
  await pc.evaluate(slot => window.openSheet({ slot }), hero().slot);
  await top(pc).getByRole('button', { name: 'Rouvrir la fiche' }).click();
  await expect.poll(() => hero().sheetOpen).toBe(true);
  await expect(top(pc)).toContainText('Fiche ouverte');
  await shot(pc, 'fiche-mj-ouverte');
  expect(problems).toEqual([]);
});

test('combat : action, action bonus, surplus et réaction, avec un compteur que le MJ corrige', async ({ browser }) => {
  test.setTimeout(80000);
  const { pc, ada, problems } = await tableOf(browser), board = pc.locator('#requests'), budget = page => page.locator('.turn-budget');
  await ask(ada, 'char:create', { name: 'Ada', color: '#3b82f6', templateId: FIVE });
  const { slot } = hero();
  await ask(pc, 'sheet:set', { target: { slot }, changes: { pv: { value: 10, max: 10 }, attaques: [{ name: 'Épée', note: '', roll: '1d20+5' }] } });
  await ask(pc, 'sheet:lock', { slot, locked: true });
  await ask(pc, 'map:spawn_player_token', { slot, x: 300, y: 300 });
  await ask(pc, 'map:add_token', { token: { name: 'Orc', type: 'monster', x: 450, y: 300, hp: 20, maxHp: 20 } });
  for (const page of [pc, ada]) await page.evaluate(() => switchView('map'));
  await expect(budget(ada)).toBeHidden();
  await ask(pc, 'turn:roll_initiative');
  await ask(pc, 'turn:set', { slot });
  await expect(budget(ada).locator('.turn-chip')).toHaveCount(2);
  const swing = () => ask(ada, 'dice:roll', { formula: '1d20+5', label: 'Épée', visibility: 'public', sheet: { target: { slot } } });
  expect((await swing()).success).toBe(true);
  await expect(budget(ada).locator('.turn-chip.is-used')).toHaveText(['Action, utilisée']);
  expect((await swing()).success).toBe(true);
  await expect(budget(pc).locator('.is-used')).toHaveCount(2);
  await shot(ada, 'compteur-joueur');
  await shot(pc, 'compteur-mj');
  expect(await flaws(pc, '#map-turn-banner')).toEqual([]);
  // Troisième attaque : c'est au MJ de dire.
  expect((await swing()).pending).toBe(true);
  await expect(board).toContainText('En plus de son action et de son action bonus');
  const rolls = () => ada.locator('#table-log').getByText('Épée').count(), before = await rolls();
  await board.getByRole('button', { name: /^Accepter/ }).click();
  await expect.poll(rolls).toBeGreaterThan(before);
  // Le MJ rend l'action d'un clic.
  await budget(pc).getByRole('button', { name: /^Action ?,/ }).click();
  await expect(budget(ada).locator('.is-used')).toHaveCount(1);

  // Au tour de l'orc, l'attaque devient une réaction, une par manche.
  await ask(pc, 'turn:set', { id: room().map.tokens.find(item => item.name === 'Orc').id });
  await expect(budget(ada)).toContainText('Réaction, disponible');
  expect((await swing()).pending).toBe(true);
  await expect(board).toContainText('Réaction, hors de son tour');
  await board.getByRole('button', { name: /^Accepter/ }).click();
  await expect(budget(ada)).toContainText('Réaction, utilisée');
  expect((await swing()).error).toMatch(/réaction de cette manche/);
  await expect(budget(pc)).toContainText('Réaction de Ada');

  // Réglage coupé : tout redevient libre.
  await ask(pc, 'campaign:update_settings', { settings: { turnActions: false } });
  await expect(budget(ada)).toBeHidden();
  expect((await swing()).success).toBe(true);
  expect(problems).toEqual([]);
});

test('au téléphone : le MJ répond depuis « Diriger », et le nombre reste visible', async ({ browser }) => {
  test.setTimeout(60000);
  const phone = { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, colorScheme: 'dark' };
  const { pc: gm, ada, problems } = await tableOf(browser, { gm: phone, player: phone });
  await ask(ada, 'char:create', { name: 'Ada', color: '#3b82f6', templateId: FIVE });
  const { slot } = hero();
  await ask(gm, 'sheet:lock', { slot, locked: true });
  await gm.evaluate(() => { switchView('map'); window.showTable(false); });
  await ask(ada, 'inv:add_item', { slot, item: { name: 'Corde', qty: 2 } });
  const pill = gm.locator('#requests-pill');
  await expect(pill).toHaveText('Demandes (1)');
  await shot(gm, 'demandes-pastille');
  await gm.getByRole('button', { name: 'Diriger', exact: true }).tap();
  const lead = gm.locator('#gm-lead .requests:not(.spoils, .progress)');
  await expect(lead).toContainText('Objet : Corde × 2');
  await shot(gm, 'demandes-diriger');
  for (const button of await lead.getByRole('button').all()) expect((await button.boundingBox()).height).toBeGreaterThanOrEqual(36);
  await lead.getByRole('button', { name: /^Accepter/ }).tap();
  await expect(lead).toBeHidden();
  await expect(pill).toBeHidden();
  expect(hero().inventory.some(item => item.name === 'Corde')).toBe(true);
  await ada.evaluate(() => { switchView('map'); window.showTable(true); });
  await ask(ada, 'inv:add_item', { slot, item: { name: 'Lanterne', qty: 1 } });
  await expect(ada.locator('#requests')).toContainText('Lanterne');
  await shot(ada, 'attente-telephone');
  expect(problems).toEqual([]);
});
