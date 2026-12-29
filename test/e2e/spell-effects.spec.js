'use strict';
// Sorts posés qui agissent : réglés dans le compositeur, ils touchent qui les traverse et ralentissent les héros.
const { test, expect } = require('@playwright/test');
const table = require('./boss-table');
const { fight, ask, room, accessible } = table;
table.useTable();
const shot = (page, name) => table.shot(page, `effet-${name}`);
const blows = () => room().map.blows || [];

test('mur de feu : composé au téléphone, traversé, PV réglés au clavier par le MJ', async ({ browser }) => {
  const { master, ada, problems, hero, tokenId } = await fight(browser, null, { foe: 'ogre', x: 975, y: 825 }), sheet = room().characters.find(c => c.name === 'Ada'), target = { slot: sheet.slot };
  await ada.evaluate(target => composeSpell(target), target);
  const box = ada.locator('dialog[open]'), zone = box.locator('.spell-zone');
  await expect(zone).toBeHidden(); // un sort qui passe n'a pas d'effet à régler
  await box.getByLabel('Partir d’un sort connu').selectOption('Mur de feu');
  await expect(zone.locator('summary')).toHaveText('Effet sur la zone : 5d8 de dégâts, jet de Dextérité, moitié si réussi');
  await zone.getByRole('textbox', { name: 'Dégâts' }).fill('beaucoup');
  await box.getByRole('button', { name: 'Ajouter à la fiche' }).click();
  await expect(box.locator('.dialog-status')).toHaveText('Écrivez les dégâts comme « 2d6+3 ».');
  await zone.getByRole('textbox', { name: 'Dégâts' }).fill('12');
  await zone.getByLabel('Difficulté').fill('40');
  await zone.scrollIntoViewIfNeeded();
  await accessible(ada);
  await shot(ada, 'compositeur-telephone');
  await box.getByRole('button', { name: 'Ajouter à la fiche' }).click();
  await expect(box).toHaveCount(0);
  expect(sheet.spells[0].acts).toEqual({ damage: '12', save: 'DEX', dc: 40, half: true });
  await ask(ada, 'spell:cast', { target, spellId: sheet.spells[0].id, to: { x: 775, y: 825 } });
  await ask(master, 'map:move_token', { tokenId, x: 675, y: 825 });
  const card = master.locator('.strike-card');
  await expect(card.locator('.strike-title')).toHaveText('Sort posé : Mur de feu');
  await expect(card.getByLabel(/^Ogre/)).toHaveValue('12');
  await expect(master.locator('.strike-card label small')).toHaveText(/^Touché, Esquive \d+$/);
  await master.waitForTimeout(900);
  await shot(master, 'mur-mj'); await shot(ada, 'mur-joueur');
  await accessible(master);
  const { hp } = room().map.tokens.find(token => token.id === tokenId);
  await card.getByLabel(/^Ogre/).press('Enter');
  await expect(card).toBeHidden();
  expect(room().map.tokens.find(token => token.id === tokenId).hp).toBe(hp - 12);
  expect(blows()).toEqual([]);
  expect(await ada.evaluate(() => JSON.stringify(tacticalMapState).includes('blows'))).toBe(false);
  expect(hero('Ada')).toBeTruthy();
  expect(problems).toEqual([]);
});

test('toile d’un monstre : le périmètre du héros se réduit, son DD ne se lit pas', async ({ browser }) => {
  const { master, ada, problems, hero } = await fight(browser, null, { foe: 'mage' }), npc = room().sheets.npcs[0], target = { npcId: npc.id };
  await master.evaluate(target => composeSpell(target), target);
  const box = master.locator('dialog[open]');
  await box.getByLabel('Partir d’un sort connu').selectOption('Toile d’araignée');
  await box.locator('.spell-zone').scrollIntoViewIfNeeded();
  await shot(master, 'compositeur-pc');
  await box.getByRole('button', { name: 'Ajouter à la fiche' }).click();
  const speed = () => ada.evaluate(() => getTokenSpeed(getMyPlayerToken()));
  await expect(box).toHaveCount(0);
  const { standardPx } = await speed();
  await ask(master, 'spell:cast', { target, spellId: npc.spells[0].id, to: { x: hero('Ada').x, y: hero('Ada').y } });
  await expect.poll(async () => (await speed()).isSlowed).toBe(true);
  expect((await speed()).standardPx).toBe(standardPx / 2);
  expect(room().map.spells[0].acts.dc).toBe(14);
  expect(await ada.evaluate(() => 'acts' in tacticalMapState.spells[0])).toBe(false);
  expect(problems).toEqual([]);
});
