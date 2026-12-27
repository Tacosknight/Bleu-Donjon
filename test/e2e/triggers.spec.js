'use strict';
const { test, expect } = require('@playwright/test');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const { createServer } = require('../../src/createServer');

let instance, directory, url;
const allowedOrigins = [];
test.beforeAll(async () => {
  directory = await fs.mkdtemp(path.join(os.tmpdir(), 'bleu-donjon-trigger-'));
  instance = await createServer({ dataDirectory: directory, allowedOrigins });
  await new Promise(resolve => instance.server.listen(0, '127.0.0.1', resolve));
  url = `http://127.0.0.1:${instance.server.address().port}`;
  allowedOrigins.push(url);
});
test.afterAll(async () => { if (instance) await instance.close(); if (directory) await fs.rm(directory, { recursive: true, force: true }); });

test('le MJ crée un déclencheur sans code, un pion l’active', async ({ page }) => {
  const problems = [];
  page.on('pageerror', error => problems.push(error.message));
  const send = (event, data = {}) => page.evaluate(([e, d]) => new Promise(resolve => socket.emit(e, { roomId: CURRENT_ROOM, ...d }, resolve)), [event, data]);
  /** Point de l'écran où se trouve ce point de la carte. */
  const at = (x, y) => page.evaluate(([wx, wy]) => {
    const box = mapCanvas.getBoundingClientRect(), a = screenToWorld(box.left, box.top), b = screenToWorld(box.left + 100, box.top + 100);
    return [box.left + (wx - a.x) * 100 / (b.x - a.x), box.top + (wy - a.y) * 100 / (b.y - a.y)];
  }, [x, y]);
  await page.goto(url);
  await page.locator('#roomId').fill('Crypte');
  await page.locator('#username').fill('Sam');
  await page.locator('#campaign-create').check();
  await page.locator('#btn-join').click();
  await expect(page.locator('#view-map')).toBeVisible();
  const { wall } = await send('map:add_wall', { wall: { x1: 800, y1: 400, x2: 800, y2: 500, wallType: 'door' } });
  const { token } = await send('map:add_token', { token: { name: 'Golem', x: 500, y: 700 } });
  await page.evaluate(() => { mapCamera.zoom = 0.6; centerCameraOnToken({ x: 700, y: 600 }); requestMapRender(); });

  await page.evaluate(() => setMapTool('zone-trigger'));
  await page.mouse.move(...await at(600, 600));
  await page.mouse.down();
  await page.mouse.move(...await at(700, 800), { steps: 4 });
  await page.mouse.up();
  const editor = page.getByRole('dialog', { name: 'Régler la zone' });
  await editor.getByLabel('Nom').fill('Dalle usée');
  await editor.getByRole('textbox', { name: 'Message' }).fill('La dalle s’enfonce.');
  await editor.getByLabel('Qui le déclenche').selectOption('all');
  await editor.getByRole('button', { name: 'Ajouter une action' }).click();
  await editor.getByRole('combobox', { name: 'Action' }).nth(1).selectOption('door');
  await editor.getByRole('button', { name: 'Choisir sur la carte' }).click();
  await expect(page.getByText('Cliquez la porte.')).toBeVisible();
  await page.mouse.click(...await at(805, 450));
  await expect(editor.getByText('Porte choisie.')).toBeVisible();
  await expect(editor.getByLabel('Nom')).toHaveValue('Dalle usée'); // rien de perdu pendant le choix
  await editor.getByRole('button', { name: 'Ajouter une action' }).click();
  await editor.getByRole('combobox', { name: 'Action' }).nth(2).selectOption('teleport');
  await editor.getByRole('button', { name: 'Choisir sur la carte' }).nth(1).click();
  await page.keyboard.press('Escape'); // renoncer ramène au réglage
  await editor.getByRole('button', { name: 'Choisir sur la carte' }).nth(1).click();
  await page.mouse.click(...await at(925, 725));
  await editor.getByRole('button', { name: 'Enregistrer', exact: true }).click();
  await expect(editor).toHaveCount(0);

  await send('map:move_token', { tokenId: token.id, x: 650, y: 700 });
  await expect(page.getByText('La dalle s’enfonce.', { exact: true })).toBeVisible();
  await expect.poll(() => page.evaluate(id => tacticalMapState.walls.find(w => w.id === id).isOpen, wall.id)).toBe(true);
  const golem = await page.evaluate(id => { const t = tacticalMapState.tokens.find(item => item.id === id); return [t.x, t.y]; }, token.id);
  expect(Math.hypot(golem[0] - 925, golem[1] - 725)).toBeLessThan(40);
  expect(problems).toEqual([]);
});
