'use strict';
const { test, expect, devices } = require('@playwright/test');
const path = require('node:path');
const { fight, ask, at, room, boss, bossToken, shot, accessible, useTable, folder } = require('./boss-table');

useTable();

test('Brasecime : catalogue, annonce, résolution, phase 2 et fournaise', async ({ browser }) => {
  const { master, ada, problems, next, hero, bossId } = await fight(browser, 'brasecime');
  const panel = master.locator('#boss-panel'), bar = master.locator('.boss-bar'), card = master.locator('.strike-card');
  await expect(panel).toContainText('140 / 140 PV');
  await expect(bar).toContainText('Phase 1');
  await expect(panel.getByRole('button', { name: /Souffle des braises/ })).toBeVisible();
  await expect(panel.getByRole('button', { name: /Fournaise/ })).toHaveCount(0);
  await accessible(master);
  await panel.getByRole('button', { name: /Souffle des braises/ }).click();
  const point = await at(master, 575, 825);
  await master.mouse.move(point.x, point.y);
  await expect(master.locator('.boss-aim')).toContainText('Touche pour l’instant : Ada');
  await expect(ada.locator('.boss-bar')).not.toContainText('Souffle');
  await shot(master, 'visee');
  await master.mouse.click(point.x, point.y);
  await expect(panel).toContainText('Elle tombera au prochain tour du boss');
  await expect(ada.locator('.boss-bar')).toContainText('Souffle des braises. Au prochain tour. Ada est dans la zone.');
  await expect(ada.locator('.boss-bar')).not.toContainText('PV');
  await shot(master, 'annonce'); await shot(ada, 'annonce-joueur');
  await ada.locator('#btn-token-list').click();
  await expect(ada.locator('dialog[open]')).toContainText('Attaque annoncée');
  await expect(ada.locator('dialog[open]')).toContainText(/Au prochain tour\. Colonnes \d+ à \d+, lignes \d+ à \d+\. Dans la zone : Ada\./);
  await ada.keyboard.press('Escape');
  await next(3);
  await expect(ada.locator('.boss-bar')).toContainText('Maintenant.');
  await panel.getByRole('button', { name: 'Résoudre' }).click();
  // Le héros lance seul son dé, puis le MJ choisit les PV perdus.
  await expect(card).toContainText('Souffle des braises');
  await expect(ada.locator('.strike-card')).toBeHidden();
  await master.waitForTimeout(900);
  await shot(master, 'resolution'); await shot(ada, 'resolution-joueur');
  await accessible(master);
  const { hp } = room().characters.find(({ name }) => name === 'Ada');
  await card.locator('input[type="number"]').fill('4');
  await card.getByRole('button', { name: 'Appliquer' }).click();
  await expect.poll(() => room().characters.find(({ name }) => name === 'Ada').hp).toBe(hp - 4);
  await expect(card).toBeHidden();
  // Phase 2 : le surplus est perdu.
  await panel.getByLabel('Dégâts au boss').fill('100');
  await panel.getByRole('button', { name: 'Appliquer', exact: true }).click();
  await expect(bar).toContainText('Phase 2');
  await expect(panel).toContainText('70 / 140 PV');
  await next(3);
  await expect(panel.getByRole('button', { name: /Fournaise/ })).toContainText('Posez au moins un refuge');
  await panel.getByRole('button', { name: 'Refuges et arène' }).click();
  // Deux clics de suite, sans attendre la réponse du premier.
  for (const [x, y] of [[575, 675], [625, 675]]) { const spot = await at(master, x, y); await master.mouse.click(spot.x, spot.y); }
  await expect.poll(() => boss().refuges.length).toBe(2);
  await shot(master, 'refuges');
  await master.locator('.boss-aim').getByRole('button', { name: 'Terminé' }).click();
  await panel.getByRole('button', { name: /Fournaise/ }).click();
  await master.locator('.boss-aim').getByRole('button', { name: 'Annoncer' }).click();
  await expect.poll(() => boss().pending?.attack).toBe('dragon_inferno');
  await expect(ada.locator('.boss-bar')).toContainText('Fournaise');
  await shot(master, 'fournaise');
  await ask(master, 'map:move_token', { tokenId: hero('Ada').id, x: 575, y: 675 });
  await expect(ada.locator('.boss-bar')).not.toContainText('Ada est dans la zone');
  // Un boss déplacé perd son attaque, et la table le sait.
  await ask(master, 'map:move_token', { tokenId: boss().tokenId, x: 875, y: 825 });
  await expect(ada.locator('#toasts')).toContainText('attaque annulée. Il a été déplacé.');
  await ask(master, 'boss:end', { bossId });
  await expect(panel).toBeHidden();
  await expect(ada.locator('.boss-bar')).toBeHidden();
  expect(problems).toEqual([]);
});

test('Gardien : la garde se voit et réduit, le rebond répond, au clavier', async ({ browser }) => {
  const { master, ada, problems, next, hero } = await fight(browser, 'basalte');
  const panel = master.locator('#boss-panel');
  await ask(master, 'map:move_token', { tokenId: hero('Ada').id, x: 675, y: 825 });
  // Au clavier : flèche vers Ada, puis Entrée.
  await panel.getByRole('button', { name: /Fracas du rempart/ }).focus();
  await master.keyboard.press('Enter');
  await expect(master.locator('.boss-aim')).toContainText('Ada');
  await master.keyboard.press('Enter');
  await expect.poll(() => boss().pending?.attack).toBe('golem_slam');
  expect(Math.abs(Math.abs(boss().facing) - Math.PI)).toBeLessThan(0.3);
  await shot(master, 'garde'); await shot(ada, 'garde-joueur');
  await next();
  await expect(panel.getByLabel('De')).toHaveValue(hero('Ada').id);
  await panel.getByLabel('Dégâts au boss').fill('9');
  await panel.getByLabel('Dégâts au boss').press('Enter');
  await expect(panel).toContainText('Coup sur la garde : 9 réduits à 4.');
  await next();
  const rebound = panel.getByRole('button', { name: /Rebond runique/ });
  await expect(rebound).not.toHaveAttribute('aria-disabled', 'true');
  await rebound.click();
  // Un coup raté se termine seul : la carte ne s'ouvre que s'il touche.
  await expect(rebound).toContainText(/déjà utilisée|Réglez d’abord/);
  if (room().map.blows?.length) {
    await expect(master.locator('.strike-card')).toContainText('Rebond runique');
    await master.locator('.strike-card').getByRole('button', { name: 'Aucun PV perdu' }).click();
  }
  await expect(master.locator('.strike-card')).toBeHidden();
  await expect(rebound).toContainText('déjà utilisée');
  expect(problems).toEqual([]);
});

test('au téléphone, le MJ pose et dirige le boss depuis « Diriger »', async ({ browser }) => {
  const { master, problems } = await fight(browser, 'basalte', { gm: devices['Pixel 7'], player: { viewport: { width: 900, height: 700 } } });
  await master.locator('#nav-tab-lead').click();
  const panel = master.locator('#gm-lead #boss-panel');
  await expect(panel).toBeVisible();
  await shot(master, 'telephone');
  await accessible(master);
  await panel.getByRole('button', { name: /Fracas du rempart/ }).click();
  const point = await at(master, 575, 825);
  await master.touchscreen.tap(point.x, point.y);
  expect(boss().pending).toBeNull();
  await shot(master, 'telephone-visee');
  await master.locator('.boss-aim').getByRole('button', { name: 'Annoncer' }).click();
  await expect.poll(() => boss().pending?.attack).toBe('golem_slam');
  await master.locator('#nav-tab-lead').click();
  await panel.getByRole('button', { name: 'Terminer le combat de boss' }).scrollIntoViewIfNeeded();
  master.once('dialog', dialog => dialog.accept());
  await panel.getByRole('button', { name: 'Terminer le combat de boss' }).click();
  await expect.poll(() => room().map.bosses.length).toBe(0);
  await master.locator('.lead-more').getByRole('button', { name: 'Boss' }).click();
  const dialog = master.locator('dialog[open]');
  await dialog.getByLabel('Boss').selectOption('brasecime');
  await dialog.getByLabel('Difficulté').selectOption('discovery');
  await expect(dialog.getByLabel('PV', { exact: true })).toHaveValue('105');
  await shot(master, 'catalogue-telephone');
  await accessible(master);
  await dialog.getByRole('button', { name: 'Poser sur la carte' }).click();
  await expect.poll(() => boss()?.key).toBe('brasecime');
  expect(bossToken().maxHp).toBe(105);
  expect(problems).toEqual([]);
});

test('créer l’arène de chaque boss, puis l’ouvrir', async ({ browser }) => {
  const { master, ada, problems, bossId } = await fight(browser, 'brasecime');
  await ask(master, 'boss:end', { bossId });
  for (const [key, scene] of [['brasecime', 'La cour des remparts'], ['basalte', 'Le temple de basalte']]) {
    await master.evaluate(() => window.bossUI());
    const dialog = master.locator('dialog[open]');
    await dialog.getByRole('combobox', { name: 'Boss' }).selectOption(key);
    if (key === 'basalte') await shot(master, 'catalogue');
    await dialog.getByRole('button', { name: 'Créer son arène' }).click();
    await expect(dialog).toContainText(`« ${scene} » est prête`);
    await accessible(master);
    await dialog.getByRole('button', { name: 'Ouvrir la scène' }).click();
    await expect(dialog).toBeHidden();
    await expect.poll(() => room().map.name).toBe(scene);
    for (const page of [master, ada]) {
      await expect(page.locator('.boss-bar')).toContainText(key === 'basalte' ? 'Gardien de Basalte' : 'Brasecime');
      await expect.poll(() => page.evaluate(() => tacticalMapState.walls.length)).toBeGreaterThan(10);
    }
    await master.waitForTimeout(1500);
    await shot(master, `arene-${key}`);
    await shot(ada, `arene-${key}-joueur`);
  }
  expect(problems).toEqual([]);
});

test('les attaques s’animent chez le joueur qui les voit, et restent immobiles sans animations', async ({ browser }) => {
  const { master, ada, bob, problems, next, bossId } = await fight(browser, 'brasecime', { player: { viewport: { width: 1200, height: 800 } } });
  await bob.emulateMedia({ reducedMotion: 'reduce' });
  await bob.evaluate(() => { switchView('map'); showTable(false); mapCamera.zoom = 0.5; mapCamera.x = -40; mapCamera.y = -60; requestMapRender(); });
  const acts = page => page.evaluate(() => spellStatus().acts.map(({ name }) => name));
  for (const [attackId, aim] of [['dragon_breath', { x: 575, y: 825 }], ['dragon_inferno', null]]) {
    if (attackId === 'dragon_inferno') {
      await ask(master, 'boss:hurt', { bossId, amount: 200 });
      await expect.poll(() => acts(ada)).toEqual(['brasecime']);
      await expect.poll(() => acts(ada)).toEqual([]);
      await ask(master, 'boss:refuge', { bossId, cell: [11, 13] });
    }
    await ask(master, 'boss:announce', { bossId, attackId, ...(aim && { aim }) });
    await next(3);
    await ask(master, 'boss:strike', { bossId });
    await expect.poll(() => acts(ada)).toEqual([attackId]);
    expect(await acts(bob)).toEqual([attackId]);
    await ada.waitForTimeout(450);
    await shot(ada, `anime-${attackId}`); await shot(bob, `fige-${attackId}`);
    await expect.poll(() => acts(ada)).toEqual([]);
    await expect.poll(() => acts(bob)).toEqual([]);
room().map.blows = [];
    await next(3);
  }
  expect(problems).toEqual([]);
});

test('composer un boss à trois phases, le poser, le jouer, l’exporter et l’importer', async ({ browser }) => {
  const { master, ada, problems, bossId, next, hero } = await fight(browser, 'brasecime', { player: { viewport: { width: 1200, height: 800 } } });
  await ask(master, 'boss:end', { bossId });
  await master.evaluate(() => window.bossUI());
  const dialog = master.locator('dialog[open]').last();
  await dialog.getByRole('button', { name: 'Mes boss' }).click();
  await expect(dialog).toContainText('Aucun boss à vous');
  await dialog.getByRole('button', { name: 'Créer un boss' }).click();
  await dialog.getByLabel('Nom', { exact: true }).fill('La Reine des ronces');
  await dialog.getByLabel('PV', { exact: true }).fill('90');
  await dialog.getByLabel('Phases').selectOption('3');
  await expect(dialog.locator('.boss-warning')).toHaveText('Ajoutez au moins une attaque.');
  const attack = async (name, fill) => {
    await dialog.getByRole('button', { name: 'Ajouter une attaque' }).click();
    await dialog.getByLabel('Nom', { exact: true }).fill(name);
    await fill();
    await dialog.getByRole('button', { name: 'Garder cette attaque' }).click();
    await expect(dialog.getByRole('listitem').filter({ hasText: name })).toBeVisible();
  };
  await attack('Fouet d’épines', async () => { await dialog.getByLabel('Phase 3').uncheck(); });
  await expect(dialog.locator('.boss-warning')).toHaveText('Phase 3 : ajoutez une attaque immédiate ou annoncée.');
  await dialog.getByRole('button', { name: 'Enregistrer ce boss' }).click();
  await expect(dialog.locator('.dialog-status')).toContainText('Phase 3');
  await attack('Pluie de ronces', async () => {
    await dialog.getByLabel('Quand').selectOption('major');
    await dialog.getByLabel('Cible').selectOption('disc');
    await dialog.getByLabel('Rayon, en cases').fill('2');
    await dialog.getByLabel('Type').selectOption('poison');
    await dialog.getByLabel('État donné').selectOption('restrained');
    await master.waitForTimeout(700);
    await shot(master, 'editeur-attaque');
    await accessible(master);
  });
  await expect(dialog.locator('.boss-warning')).toBeHidden();
  await shot(master, 'editeur');
  await accessible(master);
  await dialog.getByRole('button', { name: 'Enregistrer ce boss' }).click();
  await expect(dialog.getByRole('combobox', { name: 'Boss' })).toContainText('La Reine des ronces');
  await expect(dialog).toContainText('Pluie de ronces');
  await shot(master, 'mes-boss');
  await accessible(master);
  // Fichier : ce qui part revient à l'identique.
  const [download] = await Promise.all([master.waitForEvent('download'), dialog.getByRole('button', { name: 'Enregistrer dans un fichier' }).click()]);
  const file = path.join(folder(), 'reine.json');
  await download.saveAs(file);
  await dialog.locator('input[type="file"]').setInputFiles(file);
  await expect(dialog.locator('.dialog-status')).toContainText('Ajout : La Reine des ronces.');
  const { result } = await ask(master, 'library:list'), [first, second] = result.entries.filter(({ type }) => type === 'boss');
  expect(second.boss).toEqual(first.boss);
  await dialog.getByRole('button', { name: 'Poser sur la carte' }).click();
  await expect.poll(() => boss()?.key).toBe('own');
  await ask(master, 'map:move_token', { tokenId: boss().tokenId, x: 825, y: 825 });
  const panel = master.locator('#boss-panel'), bar = ada.locator('.boss-bar');
  await expect(bar).toContainText('La Reine des ronces');
  await expect(bar.locator('.gauge')).toHaveCount(3);
  // À son tour, elle annonce : le joueur ne reçoit que le nom, la zone et l'animation.
  if (!room().map.turnSystem.turnOrder.some(({ id }) => id === boss().tokenId)) await ask(master, 'turn:roll_initiative');
  const order = [`player:${hero('Ada').slot}`, `player:${hero('Bob').slot}`, boss().tokenId];
  room().map.turnSystem.turnOrder.sort((a, b) => order.indexOf(a.id) - order.indexOf(b.id));
  await ask(master, 'turn:set', { id: boss().tokenId });
  await master.evaluate(() => { mapCamera.zoom = 0.8; mapCamera.x = -60; mapCamera.y = -140; requestMapRender(); });
  await panel.getByRole('button', { name: /Pluie de ronces/ }).click();
  const point = await at(master, 575, 825);
  await master.mouse.click(point.x, point.y);
  await expect(bar).toContainText('Pluie de ronces. Au prochain tour. Ada est dans la zone.');
  const seen = await ada.evaluate(() => JSON.stringify(tacticalMapState.bosses));
  for (const secret of ['Fouet', 'damage', 'bonus', '"dc"', '"own":']) expect(seen).not.toContain(secret);
  await shot(ada, 'reine-annonce');
  while (room().map.currentTurn?.tokenId !== boss().tokenId || !boss().pending?.ready) await next();
  await panel.getByRole('button', { name: 'Résoudre' }).click();
  await expect(master.locator('.strike-card')).toContainText('Pluie de ronces');
  await ada.waitForTimeout(500);
  await shot(ada, 'reine-frappe');
  // Trois phases : chaque coup s'arrête à la limite suivante.
  for (const [phase, hp] of [[2, 60], [3, 30]]) {
    await ask(master, 'boss:hurt', { bossId: boss().id, amount: 500 });
    expect(bossToken().hp).toBe(hp);
    await expect(bar).toContainText(`Phase ${phase}`);
    await expect.poll(() => ada.evaluate(() => spellStatus().acts.length)).toBeGreaterThan(0);
    await ada.waitForTimeout(500);
    await shot(ada, `reine-phase-${phase}`);
  }
  expect(problems).toEqual([]);
});

test('au téléphone, copier Brasecime et le modifier', async ({ browser }) => {
  const { master, problems, bossId } = await fight(browser, 'brasecime', { gm: devices['Pixel 7'], player: { viewport: { width: 900, height: 700 } } });
  await ask(master, 'boss:end', { bossId });
  await master.evaluate(() => window.bossUI());
  const dialog = master.locator('dialog[open]').last();
  await dialog.getByRole('button', { name: 'Copier et modifier' }).click();
  await dialog.getByLabel('Nom', { exact: true }).fill('Brasecime l’Ancien');
  await shot(master, 'editeur-telephone');
  await accessible(master);
  await dialog.getByRole('button', { name: 'Modifier Souffle des braises' }).click();
  await expect(dialog.getByLabel('Cible')).toHaveValue('cone');
  await dialog.getByLabel('Type').selectOption('cold');
  await master.waitForTimeout(700);
  await shot(master, 'editeur-attaque-telephone');
  await accessible(master);
  await dialog.getByRole('button', { name: 'Garder cette attaque' }).click();
  await dialog.getByRole('button', { name: 'Enregistrer ce boss' }).click();
  await dialog.getByLabel('Arène').selectOption('basalte');
  await dialog.getByRole('button', { name: 'Créer son arène' }).click();
  await expect(dialog).toContainText('avec Brasecime l’Ancien et ses murs');
  await dialog.getByRole('button', { name: 'Ouvrir la scène' }).click();
  await expect.poll(() => bossToken()?.name).toBe('Brasecime l’Ancien');
  expect(problems).toEqual([]);
});
