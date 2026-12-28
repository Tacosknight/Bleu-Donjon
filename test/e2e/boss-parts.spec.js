'use strict';
const { test, expect } = require('@playwright/test');
const Bosses = require('../../public/js/shared/bosses');
const { fight, ask, at, room, boss, bossToken, shot, accessible, useTable } = require('./boss-table');

useTable();

const click = async (page, x, y) => { const point = await at(page, x, y); await page.mouse.click(point.x, point.y); };
const tap = async (page, x, y) => { const point = await at(page, x, y); await page.touchscreen.tap(point.x, point.y); };
const headAt = id => Bosses.headAt(bossToken(), id), head = id => Bosses.headOf(boss(), id);

test('Brise-Fer : poser un poteau, annoncer la charge, le briser, puis profiter de l’ouverture', async ({ browser }) => {
  const { master, ada, problems, next, hero } = await fight(browser, 'brisefer');
  const panel = master.locator('#boss-panel'), aim = master.locator('.boss-aim'), bar = ada.locator('.boss-bar');
  await expect(panel).toContainText('Aucun poteau');
  await panel.getByRole('button', { name: 'Placer les poteaux' }).click();
  await expect(aim).toContainText('Poteaux : 0');
  for (const [x, y] of [[475, 825], [825, 475], [1125, 1125]]) await click(master, x, y);
  await expect.poll(() => boss().posts.map(({ cell }) => cell)).toEqual([[9, 16], [22, 22]]); // la case de Bob est refusée
  // Au clavier : une case plus haut, puis Espace pose et reprend.
  await master.keyboard.press('ArrowUp'); await master.keyboard.press('Space');
  await expect(aim).toContainText('Poteaux : 3');
  await master.keyboard.press('Space');
  await expect(aim).toContainText('Poteaux : 2');
  await aim.getByRole('button', { name: 'Terminé' }).click();
  await expect(panel).toContainText('2 debout sur 2');
  // L'aperçu dit ce qui arrête la charge, avant de l'annoncer.
  await panel.getByRole('button', { name: /Charge furieuse/ }).click();
  await expect(aim).toContainText('Touche pour l’instant : Ada. Un poteau arrête la charge.');
  await shot(master, 'charge-apercu');
  await aim.getByRole('button', { name: 'Annoncer' }).click();
  await expect(bar).toContainText('Charge furieuse. Au prochain tour. Ada est dans la zone.');
  expect(Math.min(...boss().pending.cells.map(([x]) => x))).toBe(10);
  await ada.waitForTimeout(1500);
  await shot(ada, 'charge-joueur');
  await next(3);
  await panel.getByRole('button', { name: 'Résoudre' }).click();
  await expect(panel).toContainText('Poteau brisé : il est déstabilisé.');
  await expect(panel).toContainText('1 debout sur 2');
  await expect(panel).toContainText('Déplacez son pion');
  await expect(bar).toContainText('Déstabilisé : le prochain coup lui fait moitié plus de dégâts.');
  await ada.waitForTimeout(500);
  await shot(ada, 'poteau-brise');
  const { stop } = boss();
  expect(stop.x).toBeLessThan(825);
  if (await master.locator('.strike-card').isVisible()) await master.locator('.strike-card').getByRole('button', { name: 'Aucun PV perdu' }).click();
  await ada.waitForTimeout(1200);
  await shot(master, 'arret');
  await accessible(master); await accessible(ada);
  await ask(master, 'map:move_token', { tokenId: bossToken().id, x: stop.x, y: stop.y });
  await expect(panel).not.toContainText('Déplacez son pion');
  // La liste des pions dit la même chose, sans la carte.
  await ada.evaluate(() => document.getElementById('btn-token-list').click());
  await expect(ada.locator('dialog[open]')).toContainText('Brisé.');
  await ada.keyboard.press('Escape');
  await next();
  await panel.getByLabel('Dégâts au boss').fill('11');
  await panel.getByRole('button', { name: 'Appliquer' }).click();
  await expect(panel).toContainText('Boss déstabilisé : 11 portés à 16.');
  await expect(bar).not.toContainText('Déstabilisé');
  expect(hero('Ada')).toBeTruthy();
  expect(problems).toEqual([]);
});

test('Hydre : viser une tête au doigt, la couper, neutraliser le moignon, puis l’assaut à deux cercles', async ({ browser }) => {
  const { master, ada, bob, problems, next, hero, bossId } = await fight(browser, 'hydre');
  const panel = master.locator('#boss-panel'), card = ada.locator('.boss-card').filter({ hasText: 'Que vise' }), blow = master.locator('.strike-card'), aim = master.locator('.boss-aim');
  await ask(master, 'map:move_token', { tokenId: hero('Ada').id, x: 725, y: 925 });
  await expect(panel.locator('.boss-heads')).toContainText('Croc12 / 12 PV');
  await expect(card).toBeHidden();
  // Hors de son tour, toucher une tête explique seulement.
  const fang = headAt('fang'), venom = headAt('venom');
  await tap(ada, fang.x, fang.y);
  await expect(ada.locator('#toasts')).toContainText('Visez-la au tour de votre héros');
  await next();
  await expect(card).toContainText('Que vise Ada ?');
  await expect(card.getByRole('button', { name: 'Corps' })).toHaveAttribute('aria-pressed', 'true');
  await tap(ada, venom.x, venom.y);
  await expect.poll(() => Object.values(boss().aims)).toEqual(['venom']);
  await expect(card.getByRole('button', { name: 'Venin' })).toHaveAttribute('aria-pressed', 'true');
  await ada.waitForTimeout(800);
  await shot(ada, 'tete-joueur');
  await accessible(ada);
  await expect(panel.getByLabel('Partie visée')).toHaveValue('venom');
  // Ses dés ouvrent la carte des PV : la tête y est déjà choisie.
  await ask(ada, 'dice:roll', { formula: '2d4+10', label: 'dégâts' });
  await expect(blow.getByLabel('Partie visée')).toHaveValue('venom');
  await shot(master, 'tete-carte');
  await accessible(master);
  await click(master, fang.x, fang.y);
  await expect(blow.getByLabel('Partie visée')).toHaveValue('fang');
  await blow.getByLabel('Partie visée').selectOption('venom');
  await blow.getByRole('button', { name: 'Appliquer' }).click();
  await expect.poll(() => head('venom').state).toBe('cut');
  expect(bossToken().hp).toBe(135);
  await expect(panel.locator('.boss-heads')).toContainText('Venincoupée, repousse dans 2 tours');
  await expect(card).toContainText('Neutraliser le moignon : Venin');
  await ada.waitForTimeout(900);
  await shot(ada, 'moignon');
  await card.getByRole('button', { name: 'Neutraliser le moignon : Venin' }).tap();
  await expect.poll(() => head('venom').state).toBe('sealed');
  await expect(bob.locator('.boss-bar')).toContainText('Venin : neutralisée');
  // Le MJ coupe une tête à la main ; elle repousse deux tours plus tard.
  await panel.getByLabel('Dégâts au boss').fill('20');
  await panel.getByLabel('Partie visée').selectOption('horn');
  await panel.getByRole('button', { name: 'Appliquer' }).click();
  await expect(panel).toContainText('Corne : tête coupée.');
  await next(2);
  await expect(panel.getByRole('button', { name: /Jet venimeux/ })).toContainText('Cette tête est coupée.');
  await next(3);
  await expect.poll(() => head('horn').state).toBe('up');
  // Phase 2 : deux têtes, donc deux cercles au plus.
  await ask(master, 'boss:hurt', { bossId, amount: 200 });
  await panel.getByRole('button', { name: /Assaut des têtes/ }).click();
  await expect(aim).toContainText('0 sur 2, un par tête vivante');
  await click(master, 625, 925); await click(master, 725, 925);
  await expect(aim).toContainText('2 sur 2');
  await shot(master, 'assaut');
  await aim.getByRole('button', { name: 'Annoncer' }).click();
  await expect.poll(() => boss().pending?.aims?.length).toBe(2);
  await next(3);
  await panel.getByRole('button', { name: 'Résoudre' }).click();
  await ada.waitForTimeout(400);
  await shot(ada, 'assaut-joueur');
  expect(room().map.blows?.length || 0).toBeLessThanOrEqual(1);
  expect(problems).toEqual([]);
});

test('ouvrir la cour de duel : les trois poteaux sont en place', async ({ browser }) => {
  const { master, problems } = await fight(browser, 'brisefer');
  for (const key of ['brisefer', 'hydre']) {
    const { sceneId } = await ask(master, 'boss:scene', { key });
    await ask(master, 'scene:switch', { sceneId });
    await expect.poll(() => master.evaluate(() => tacticalMapState.bosses[0]?.key)).toBe(key);
    if (key === 'brisefer') await expect(master.locator('#boss-panel')).toContainText('3 debout sur 3');
    await master.evaluate(() => { mapCamera.zoom = 0.7; mapCamera.x = 40; mapCamera.y = 10; requestMapRender(); });
    await master.waitForTimeout(900);
    await shot(master, `arene-${key}`);
  }
  expect(problems).toEqual([]);
});
