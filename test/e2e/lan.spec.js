'use strict';
const { test, expect } = require('@playwright/test');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const { createServer } = require('../../src/createServer');

// Critère de la v1.2 : une rencontre complète par le réseau local (HTTP, donc hors
// contexte sécurisé), sans aucun accès à Internet.
let instance, directory, url;
test.beforeAll(async () => {
  directory = await fs.mkdtemp(path.join(os.tmpdir(), 'foundry-lan-'));
  instance = await createServer({ dataDirectory: directory, allowedOrigins: [], allowLan: true });
  await new Promise(resolve => instance.server.listen(0, '127.0.0.1', resolve));
  url = `http://pc-salon.local:${instance.server.address().port}`;
});
test.afterAll(async () => { if (instance) await instance.close(); if (directory) await fs.rm(directory, { recursive: true, force: true }); });

async function offlinePage(browser, problems) {
  const context = await browser.newContext();
  await context.route(address => address.origin !== url, route => { problems.push(`requête externe : ${route.request().url()}`); return route.abort(); });
  const page = await context.newPage();
  page.on('pageerror', error => problems.push(error.message));
  return page;
}
// Position écran d'un point de la carte.
const screen = (page, x, y) => page.evaluate(([wx, wy]) => {
  const rect = mapCanvas.getBoundingClientRect();
  return { x: rect.left + mapCamera.x + wx * mapCamera.zoom, y: rect.top + mapCamera.y + wy * mapCamera.zoom };
}, [x, y]);
async function drag(page, from, to, { shift = false } = {}) {
  await page.evaluate(([x, y]) => { mapCamera.zoom = 0.6; const r = mapCanvas.getBoundingClientRect(); mapCamera.x = r.width / 2 - x * 0.6; mapCamera.y = r.height / 2 - y * 0.6; requestMapRender(); }, [(from.x + to.x) / 2, (from.y + to.y) / 2]);
  const a = await screen(page, from.x, from.y), b = await screen(page, to.x, to.y);
  if (shift) await page.keyboard.down('Shift');
  await page.mouse.move(a.x, a.y);
  await page.mouse.down();
  await page.mouse.move((a.x + b.x) / 2, (a.y + b.y) / 2, { steps: 4 });
  await page.mouse.move(b.x, b.y, { steps: 4 });
  await page.mouse.up();
  if (shift) await page.keyboard.up('Shift');
}

test('une rencontre complète se joue sur le réseau local, sans Internet', async ({ browser }) => {
  const problems = [];
  const gm = await offlinePage(browser, problems);
  const player = await offlinePage(browser, problems);
  const room = () => instance.services.roomManager.getRoom('Table du samedi');

  await gm.goto(url);
  expect(await gm.evaluate(() => isSecureContext)).toBe(false);
  await gm.locator('#roomId').fill('Table du samedi');
  await gm.locator('#username').fill('MJ');
  await gm.locator('#campaign-create').check();
  await gm.locator('#btn-join').click();
  await expect(gm.locator('#view-map')).toBeVisible();
  await expect(gm.locator('#view-home')).toBeHidden();

  // Le joueur entre par le lien, secret retiré de la barre d'adresse.
  await gm.getByRole('button', { name: 'Campagne', exact: true }).click();
  await gm.getByRole('button', { name: 'Inviter', exact: true }).click();
  const link = await gm.getByLabel('Lien d’invitation').inputValue();
  expect(link.startsWith(`${url}/#`)).toBe(true);
  await gm.getByRole('dialog').getByRole('button', { name: 'Fermer' }).click();
  await player.goto(link);
  await expect(player.locator('#roomId')).toHaveValue('Table du samedi');
  expect(player.url()).toBe(`${url}/`);
  await player.locator('#username').fill('Ada');
  await player.locator('#btn-join').click();
  await player.locator('#btn-roll-stats').click();
  await expect(player.locator('#attr-points-left')).toHaveText('0');
  await player.locator('#btn-forge-destiny').click();
  await expect.poll(() => player.evaluate(() => getMyCharacter()?.created)).toBe(true);

  // Dés du joueur, vus par le MJ.
  await player.locator('[data-quick-dice="1d6"]').click();
  await expect(gm.locator('#table-log')).toContainText('Ada');

  // Créature avec image, taille et modificateur.
  await gm.locator('[data-tab="map"]').click();
  await player.locator('[data-tab="map"]').click();
  await gm.evaluate(() => new Promise(resolve => socket.emit('map:spawn_all_players', { startX: 200, startY: 200 }, resolve)));
  await gm.evaluate(() => document.getElementById('btn-open-monster-modal').click());
  await gm.locator('#monster-name-input').fill('Ogre');
  await gm.locator('#monster-size-input').selectOption('90');
  await gm.locator('#monster-init-input').fill('-1');
  await gm.locator('#monster-image-input').setInputFiles({ name: 'ogre.png', mimeType: 'image/png', buffer: Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64') });
  await gm.getByRole('button', { name: 'Placer sur la carte' }).click();
  await expect.poll(() => room().map.tokens.find(t => t.name === 'Ogre')?.size).toBe(90);
  const ogre = () => room().map.tokens.find(t => t.type === 'monster');
  expect(ogre().imageUrl).toMatch(/^\/api\/assets\//);

  // Le MJ dépasse la vitesse de l'ogre (400 px) puis, avec Maj, traverse un mur.
  await expect.poll(() => gm.evaluate(() => tacticalMapState.tokens.length)).toBe(2);
  const start = { x: ogre().x, y: ogre().y };
  await drag(gm, start, { x: start.x + 700, y: start.y });
  await expect.poll(() => Math.round(ogre().x - start.x)).toBeGreaterThan(690);
  await gm.evaluate(([x, y]) => new Promise(resolve => socket.emit('map:add_wall', { wall: { x1: x, y1: y - 2000, x2: x, y2: y + 2000, wallType: 'wall', blocksMovement: true, blocksLight: false } }, resolve)), [start.x + 300, start.y]);
  await drag(gm, { x: ogre().x, y: ogre().y }, start);
  await gm.waitForTimeout(200);
  expect(ogre().x).toBeGreaterThan(start.x + 300);
  await drag(gm, { x: ogre().x, y: ogre().y }, start, { shift: true });
  await expect.poll(() => Math.abs(Math.round(ogre().x - start.x))).toBeLessThan(5);
  await gm.evaluate(() => new Promise(resolve => socket.emit('map:clear_walls', {}, resolve)));

  // Clic droit : édition des PV et du nom.
  const at = await gm.evaluate(([x, y]) => { mapCamera.x = 300 - x * mapCamera.zoom; mapCamera.y = 300 - y * mapCamera.zoom; requestMapRender(); const r = mapCanvas.getBoundingClientRect(); return { x: r.left + 300, y: r.top + 300 }; }, [ogre().x, ogre().y]);
  await gm.mouse.move(at.x + 1, at.y + 1);
  await gm.mouse.click(at.x, at.y, { button: 'right' });
  const editor = gm.getByRole('dialog');
  await editor.getByLabel('Nom', { exact: true }).fill('Ogre borgne');
  await editor.getByRole('button', { name: '-10', exact: true }).click();
  await gm.screenshot({ path: 'test-results/token-editor.png' });
  await editor.getByRole('button', { name: 'Enregistrer' }).click();
  await expect(editor).toBeHidden();
  await expect(gm.locator('#map-token-tooltip')).toBeHidden();
  expect([ogre().name, ogre().hp]).toEqual(['Ogre borgne', 5]);

  // Initiative commune, réglage manuel, tours, fin du combat.
  await gm.locator('#btn-roll-initiative').click();
  const panel = gm.locator('#initiative-panel');
  await expect(panel.locator('.initiative-entry')).toHaveCount(2);
  await panel.getByLabel('Initiative de Ogre borgne').fill('50');
  await panel.getByLabel('Initiative de Ogre borgne').blur();
  await expect(panel.locator('.initiative-entry').first()).toContainText('Ogre borgne');
  // Les dés ont pu désigner l'ogre : Ada joue d'abord, pour que « Donner le tour » ait un sens.
  if ((await gm.locator('#turn-active-name').textContent()).includes('Ogre')) await gm.locator('#btn-next-turn').click();
  await expect(gm.locator('#turn-active-name')).toContainText('Ada');
  await panel.getByRole('button', { name: /Ogre borgne$/ }).first().click();
  await gm.getByRole('button', { name: 'Donner le tour' }).click();
  await expect(gm.locator('#turn-active-name')).toContainText('Ogre borgne');
  await expect(player.locator('#btn-finish-my-turn')).toBeHidden();
  await gm.locator('#btn-next-turn').click();
  await expect(player.locator('#btn-finish-my-turn')).toBeVisible();
  await gm.screenshot({ path: 'test-results/initiative.png' });
  await player.screenshot({ path: 'test-results/player-map.png' });
  await player.locator('#btn-finish-my-turn').click();
  await expect(gm.locator('#turn-active-name')).toContainText('Ogre borgne');
  await gm.getByRole('button', { name: 'Revenir au combattant précédent' }).click();
  await expect(player.locator('#btn-finish-my-turn')).toBeVisible();
  gm.once('dialog', dialog => dialog.accept());
  await gm.getByRole('button', { name: 'Terminer le combat' }).click();
  await expect(player.locator('#turn-active-name')).toHaveText('Exploration libre');

  // Exploration libre jusqu'au téléporteur.
  await gm.evaluate(async () => {
    const ask = (event, data) => new Promise(resolve => socket.emit(event, data, resolve));
    const { scene } = await ask('scene:create', { scene: { name: 'Crypte' } });
    await ask('scene:add_teleporter', { teleporter: { x: 400, y: 200, targetSceneId: scene.id, targetX: 100, targetY: 100 } });
  });
  await drag(player, { x: 200, y: 200 }, { x: 400, y: 200 });
  await expect(player.locator('#hud-scene-name')).toHaveText('Crypte');
  await expect(gm.locator('#hud-scene-name')).toHaveText('Crypte');
  await expect.poll(() => player.evaluate(() => tacticalMapState.tokens.length)).toBe(1);
  expect(problems).toEqual([]);
});
