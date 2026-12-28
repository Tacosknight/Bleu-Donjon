'use strict';
const { test, expect } = require('@playwright/test');
const { fight, ask, at, room, boss, shot, accessible, useTable } = require('./boss-table');

useTable();

const hpOf = name => room().characters.find(hero => hero.name === name).hp;

test('Roncevieille : semer, couper au doigt, faire éclore, puis la griffe', async ({ browser }) => {
  const { master, ada, problems, next, hero, bossId } = await fight(browser, 'roncevieille');
  const panel = master.locator('#boss-panel'), aim = master.locator('.boss-aim'), bar = ada.locator('.boss-bar'), card = ada.locator('.boss-card');
  await panel.getByRole('button', { name: /Semailles funestes/ }).click();
  await expect(aim).toContainText('0 sur 2');
  await expect(aim.getByRole('button', { name: 'Semer' })).toBeDisabled();
  // Un bourgeon à côté d'Ada, un autre un peu plus loin ; la case d'un héros est refusée.
  for (const [x, y] of [[625, 825], [675, 675]]) { const point = await at(master, x, y); await master.mouse.click(point.x, point.y); }
  await expect(aim).toContainText('2 sur 2');
  await expect(ada.locator('.boss-bar')).not.toContainText('bourgeon');
  await shot(master, 'semer');
  await aim.getByRole('button', { name: 'Semer' }).click();
  await expect.poll(() => boss().marks.map(({ cell }) => cell)).toEqual([[12, 16], [13, 13]]);
  await expect(panel).toContainText('2 bourgeons au sol');
  await expect(panel.getByRole('button', { name: 'Faire éclore' })).toHaveCount(0);
  await expect(bar).toContainText('2 bourgeons : au prochain tour du boss. Ada est dans la zone.');
  await expect(card).toBeHidden();
  // Hors de son tour, toucher le bourgeon explique seulement.
  const bud = await at(ada, 625, 825);
  await ada.touchscreen.tap(bud.x, bud.y);
  await expect(card).toContainText('Un héros à côté peut le détruire à son tour');
  await expect(card.getByRole('button', { name: 'Couper le bourgeon' })).toHaveCount(0);
  await card.getByRole('button', { name: 'Fermer' }).click();
  await next();
  await expect(card).toContainText('Bourgeon à côté de Ada');
  await ada.waitForTimeout(1500);
  await shot(ada, 'bourgeon-joueur'); await shot(master, 'bourgeons');
  await accessible(ada); await accessible(master);
  await card.getByRole('button', { name: 'Couper le bourgeon' }).tap();
  await expect.poll(() => boss().marks.length).toBe(1);
  await expect(card).toBeHidden();
  await expect(master.locator('#boss-panel')).toContainText('1 bourgeon au sol');
  // Un seul objet par tour et par héros.
  await ask(master, 'map:move_token', { tokenId: hero('Ada').id, x: 625, y: 675 });
  await expect(card).toBeHidden();
  await next(2);
  await expect(panel).toContainText('Maintenant.');
  await expect(bar).toContainText('1 bourgeon : à ce tour du boss.');
  await shot(master, 'eclore');
  await panel.getByRole('button', { name: 'Faire éclore' }).click();
  await expect(ada.locator('.attack-banner.is-big')).toHaveText('RoncevieilleÉclosion venimeuse');
  await expect(master.locator('.strike-card')).toContainText('Éclosion venimeuse');
  await ada.waitForTimeout(400);
  await shot(ada, 'eclosion');
  const hp = hpOf('Ada');
  await master.locator('.strike-card input[type="number"]').fill('3');
  await master.locator('.strike-card').getByRole('button', { name: 'Appliquer' }).click();
  await expect.poll(() => hpOf('Ada')).toBe(hp - 3);
  expect(boss().marks).toEqual([]);
  // Phase 2 : la haie apparaît, et couper un bourgeon permet la griffe.
  await ask(master, 'boss:hurt', { bossId, amount: 200 });
  await expect(bar).toContainText('Phase 2');
  await expect.poll(() => ada.evaluate(() => tacticalMapState.bosses[0].arena?.length)).toBe(2);
  await ask(master, 'boss:sow', { bossId, attackId: 'plant_seed', cells: [[13, 14]] });
  await ask(master, 'map:move_token', { tokenId: hero('Ada').id, x: 675, y: 775 });
  await next();
  await card.getByRole('button', { name: 'Couper le bourgeon' }).click();
  await next();
  const claw = panel.getByRole('button', { name: /Griffe de racine/ });
  await expect(claw).not.toHaveAttribute('aria-disabled', 'true');
  await shot(master, 'haie');
  expect(problems).toEqual([]);
});

test('Liche : l’écho attend, se brise au clavier, se déplace et se diffère', async ({ browser }) => {
  const { master, ada, problems, next, hero, bossId } = await fight(browser, 'liche', { player: { viewport: { width: 1200, height: 800 } } });
  const panel = master.locator('#boss-panel'), bar = ada.locator('.boss-bar'), card = ada.locator('.boss-card');
  const clock = async () => { await ask(master, 'boss:announce', { bossId, attackId: 'lich_clock', aim: { x: 575, y: 825 } }); await next(3); await ask(master, 'boss:strike', { bossId }); room().map.blows = []; };
  await clock();
  await expect.poll(() => boss().marks.length).toBe(1);
  await expect(panel).toContainText('Écho du passé');
  await expect(bar).toContainText('1 écho : au prochain tour du boss. Ada est dans la zone.');
  // Le MJ rapproche le sablier.
  await panel.getByRole('button', { name: 'Déplacer le sablier' }).click();
  const aim = master.locator('.boss-aim');
  await expect(aim).toContainText('Choisissez une case libre');
  await shot(master, 'sablier-deplacer');
  const spot = await at(master, 575, 725);
  await master.mouse.click(spot.x, spot.y);
  await expect.poll(() => boss().marks[0].cell).toEqual([11, 14]);
  await expect(aim).toBeHidden();
  await next();
  await ask(master, 'map:move_token', { tokenId: hero('Ada').id, x: 575, y: 775 });
  await expect(card).toContainText('Sablier à côté de Ada');
  await ada.waitForTimeout(1500);
  await shot(ada, 'sablier-joueur'); await shot(master, 'echo');
  await accessible(ada);
  await card.getByRole('button', { name: 'Briser le sablier' }).focus();
  await ada.keyboard.press('Enter');
  await expect.poll(() => boss().marks.length).toBe(0);
  await next(2);
  // Un second écho : différé, puis déclenché.
  await clock();
  await next(3);
  await panel.getByRole('button', { name: 'Différer d’un tour' }).click();
  await expect(panel).toContainText('Au prochain tour du boss.');
  await next(3);
  await panel.getByRole('button', { name: 'Déclencher l’écho' }).click();
  await expect(master.locator('.strike-card')).toContainText('Écho du passé');
  await ada.waitForTimeout(450);
  await shot(ada, 'echo-anime');
  expect(boss().marks).toEqual([]);
  expect(problems).toEqual([]);
});
