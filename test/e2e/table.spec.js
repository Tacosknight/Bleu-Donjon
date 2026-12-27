'use strict';
const { test, expect } = require('@playwright/test');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const { createServer } = require('../../src/createServer');

let instance, directory, url;
const origins = [];
test.beforeAll(async () => {
  directory = await fs.mkdtemp(path.join(os.tmpdir(), 'foundry-table-'));
  instance = await createServer({ dataDirectory: directory, allowedOrigins: origins });
  await new Promise(resolve => instance.server.listen(0, '127.0.0.1', resolve));
  url = `http://127.0.0.1:${instance.server.address().port}`;
  origins.push(url);
});
test.afterAll(async () => { if (instance) await instance.close(); if (directory) await fs.rm(directory, { recursive: true, force: true }); });

test('dés, secrets, réglages et outils du MJ dans le navigateur', async ({ browser }) => {
  test.setTimeout(60000); // l'animation des dés occupe à elle seule plusieurs secondes
  const problems = [];
  const open = async () => {
    const page = await (await browser.newContext({ viewport: { width: 1280, height: 800 } })).newPage();
    page.on('pageerror', error => problems.push(error.message));
    await page.goto(url);
    return page;
  };
  const gm = await open(), player = await open();
  const room = () => instance.services.roomManager.getRoom('Options');
  const ask = (page, event, data = {}) => page.evaluate(([name, payload]) => new Promise(resolve => socket.emit(name, payload, resolve)), [event, data]);
  await gm.locator('#roomId').fill('Options');
  await gm.locator('#username').fill('MJ');
  await gm.locator('#campaign-create').check();
  await gm.locator('#btn-join').click();
  await expect(gm.locator('#view-map')).toBeVisible();
  const { code } = await ask(gm, 'room:invite');
  await player.goto(`${url}/#campagne=Options&invitation=${code}`);
  await player.reload();
  await player.locator('#roomId').fill('Options');
  await player.locator('#username').fill('Ada');
  await player.locator('#campaign-invitation').fill(code);
  await player.locator('#btn-join').click();
  await player.locator('#btn-roll-stats').click();
  await expect(player.locator('#attr-points-left')).toHaveText('0');
  await player.locator('#btn-forge-destiny').click();
  await expect.poll(() => player.evaluate(() => getMyCharacter()?.created)).toBe(true);

  // Plateau de dés : composition au clic, avantage, enregistrement.
  await player.locator('#btn-dice-tray').click();
  const tray = player.locator('#dice-tray');
  const formula = tray.getByLabel('Formule');
  await tray.getByRole('button', { name: 'Ajouter un d20' }).click();
  await tray.getByRole('button', { name: 'Ajouter un d4', exact: true }).click();
  await tray.getByRole('button', { name: 'Ajouter un d4', exact: true }).click();
  await tray.getByRole('button', { name: 'Modificateur plus 1' }).click();
  await tray.getByRole('button', { name: 'Modificateur plus 1' }).click();
  await expect(formula).toHaveValue('1d20+2d4+2');
  await tray.getByRole('button', { name: 'Avantage', exact: true }).click();
  await expect(formula).toHaveValue('2d20kh1+2d4+2');
  await tray.getByRole('button', { name: 'Désavantage' }).click();
  await expect(formula).toHaveValue('2d20kl1+2d4+2');
  await tray.getByLabel('Nom, pour l’enregistrer').fill('Attaque <b>');
  await tray.getByRole('button', { name: 'Enregistrer ce jet' }).click();
  await tray.getByRole('button', { name: 'Lancer Attaque <b>' }).click();
  await expect(gm.locator('#table-log')).toContainText('Attaque <b>');
  await expect(gm.locator('#table-log s')).toHaveCount(1);

  // Jet caché : le lanceur n'apprend pas le total.
  await tray.getByLabel('Qui voit le résultat ?').selectOption('blind');
  await formula.fill('1d2+770000');
  await tray.getByRole('button', { name: 'Lancer', exact: true }).click();
  await expect(gm.locator('#table-log')).toContainText(/77000[12]/);
  await expect(player.locator('#table-log')).toContainText('Seul le MJ connaît le résultat.');
  expect(await player.content()).not.toMatch(/77000[12]/);
  await expect(player.locator('#dice-suspense-overlay')).toBeHidden({ timeout: 10000 });
  await expect(player.locator('.dice-stage')).toBeHidden({ timeout: 15000 });
  await player.screenshot({ path: 'test-results/dice-tray.png' });
  await expect(player.locator('#btn-dice-tray')).toHaveText('Jets : MJ seulement');
  await player.locator('#btn-dice-tray').click();

  // Chuchotement par la commande /w.
  await gm.locator('#chat-input').fill('/w Ada La clé est sous la dalle');
  await gm.locator('#btn-chat-send').click();
  await expect(player.locator('#table-log')).toContainText('à Ada seulement');
  await expect(player.locator('#table-log')).toContainText('La clé est sous la dalle');

  // Carte : créature, copies, verrou, note, piège.
  await gm.locator('[data-tab="map"]').click();
  await player.locator('[data-tab="map"]').click();
  await ask(gm, 'map:spawn_all_players', { startX: 200, startY: 200 });
  const { token } = await ask(gm, 'map:add_token', { token: { name: 'Loup', x: 400, y: 200, hp: 8, maxHp: 12 } });
  await expect.poll(() => gm.evaluate(() => tacticalMapState.tokens.length)).toBe(2);
  await gm.evaluate(id => openTokenEditor(id), token.id);
  let box = gm.getByRole('dialog');
  await box.getByLabel('Copies').fill('2');
  await box.getByRole('button', { name: 'Dupliquer' }).click();
  await expect(box.getByRole('status')).toContainText('2 copie(s)');
  await box.getByLabel('Verrouiller la position').check();
  await box.getByRole('button', { name: 'Enregistrer' }).click();
  await expect(box).toBeHidden();
  await expect.poll(() => room().map.tokens.find(t => t.id === token.id).locked).toBe(true);
  expect(room().map.tokens.length).toBe(4);

  await gm.evaluate(() => { mapCamera.zoom = 1; mapCamera.x = 100; mapCamera.y = 100; setMapTool('note'); requestMapRender(); });
  const at = (x, y) => gm.evaluate(([wx, wy]) => { const r = mapCanvas.getBoundingClientRect(); return { x: r.left + mapCamera.x + wx * mapCamera.zoom, y: r.top + mapCamera.y + wy * mapCamera.zoom }; }, [x, y]);
  let point = await at(300, 100);
  await gm.mouse.click(point.x, point.y);
  box = gm.getByRole('dialog');
  await box.getByLabel(/Texte/).fill('NOTE_SECRETE : embuscade');
  await box.getByRole('button', { name: 'Enregistrer' }).click();
  await expect(box).toBeHidden();
  await expect.poll(() => gm.evaluate(() => tacticalMapState.notes?.length)).toBe(1);
  await gm.evaluate(() => setMapTool('select'));
  await ask(gm, 'map:add_trap', { trap: { x: 600, y: 100, subType: 'pit', damage: 5, dc: 30 } });
  await expect.poll(() => gm.evaluate(() => tacticalMapState.traps.length)).toBe(1);
  point = await at(600, 100);
  await gm.mouse.move(point.x, point.y);
  await gm.mouse.click(point.x, point.y, { button: 'right' });
  box = gm.getByRole('dialog');
  await box.getByLabel(/Dégâts/).fill('2d6+1');
  await box.getByLabel(/Difficulté/).fill('18');
  await box.getByRole('button', { name: 'Enregistrer' }).click();
  await expect(box).toBeHidden();
  await expect.poll(() => [room().map.traps[0].damage, room().map.traps[0].dc]).toEqual(['2d6+1', 18]);

  // État personnalisé, échappé dans l'interface.
  await gm.evaluate(() => document.getElementById('btn-open-conditions-modal').click());
  await gm.getByRole('button', { name: 'Créer un état' }).click();
  box = gm.getByRole('dialog', { name: 'États personnalisés' });
  await box.getByLabel('Nom').fill('<img src=x>');
  await box.getByRole('button', { name: 'Créer l’état' }).click();
  await expect(gm.locator('#modal-conditions-catalogue-grid')).toContainText('<img src=x>');
  expect(await gm.locator('#modal-conditions-catalogue-grid img').count()).toBe(0);
  await box.getByRole('button', { name: 'Fermer' }).click();
  await gm.locator('#btn-close-modal-conditions').click();

  // Initiative avec PV, puis réglages.
  await gm.locator('#btn-roll-initiative').click();
  await expect(gm.locator('#initiative-panel .gauge')).toHaveCount(4);
  await gm.locator('#btn-pause-movement').click();
  await expect(player.locator('#movement-paused')).toBeVisible();
  expect(await player.evaluate(() => canUserMoveToken(getMyPlayerToken()))).toBe(false);
  await gm.waitForTimeout(300);
  await gm.screenshot({ path: 'test-results/gm-table.png' });
  await player.screenshot({ path: 'test-results/player-table.png' });
  await gm.getByRole('button', { name: 'Campagne', exact: true }).click();
  await gm.getByRole('button', { name: 'Réglages', exact: true }).click();
  box = gm.getByRole('dialog', { name: 'Réglages de campagne' });
  await box.getByRole('button', { name: 'Couper les 4 automatisations' }).click();
  await expect(box.getByLabel(/Limiter la vitesse/)).not.toBeChecked();
  await gm.screenshot({ path: 'test-results/settings.png' });
  await expect.poll(() => player.evaluate(() => [tacticalMapState.fogEnabled, tacticalMapState.tokens.length, campaignSettings.speedLimit])).toEqual([false, 4, false]);
  expect(await player.evaluate(() => JSON.stringify(tacticalMapState))).not.toContain('NOTE_SECRETE');

  // Reconnexion : réglages retrouvés.
  await player.evaluate(() => { campaignSettings.speedLimit = true; socket.disconnect(); socket.connect(); });
  await expect.poll(() => player.evaluate(() => campaignSettings.speedLimit)).toBe(false);
  expect(problems).toEqual([]);
});
