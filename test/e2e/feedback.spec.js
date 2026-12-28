'use strict';
// Problèmes trouvés à la main sur un vrai téléphone et un ordinateur, avec la v2.12.0.
const { test, expect } = require('@playwright/test');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const { createServer } = require('../../src/createServer');

let instance, directory, url;
const origins = [];
const shot = (page, name) => process.env.SHOTS && page.screenshot({ path: path.join(process.env.SHOTS, `${name}.png`) });
test.beforeAll(async () => {
  directory = await fs.mkdtemp(path.join(os.tmpdir(), 'vtt-feedback-'));
  instance = await createServer({ dataDirectory: directory, allowedOrigins: origins });
  await new Promise(resolve => instance.server.listen(0, '127.0.0.1', resolve));
  url = `http://127.0.0.1:${instance.server.address().port}`;
  origins.push(url);
});
test.afterAll(async () => { if (instance) await instance.close(); if (directory) await fs.rm(directory, { recursive: true, force: true }); });

const ask = (page, event, data = {}) => page.evaluate(([name, payload]) => new Promise(resolve => socket.emit(name, payload, resolve)), [event, data]);
const at = (page, x, y) => page.evaluate(([wx, wy]) => { const r = mapCanvas.getBoundingClientRect(); return { x: r.left + mapCamera.x + wx * mapCamera.zoom, y: r.top + mapCamera.y + wy * mapCamera.zoom }; }, [x, y]);
async function open(browser, options) {
  const page = await (await browser.newContext(options)).newPage();
  await page.goto(url);
  return page;
}
async function host(browser, name, options = { viewport: { width: 1280, height: 800 } }) {
  const gm = await open(browser, options);
  await gm.locator('#roomId').fill(name);
  await gm.locator('#username').fill('MJ');
  await gm.locator('#campaign-create').check();
  await gm.locator('#btn-join').click();
  await expect(gm.locator('#view-map')).toBeVisible();
  return gm;
}
async function guest(gm, browser, name, options) {
  const { code } = await ask(gm, 'room:invite');
  const page = await open(browser, options);
  await page.locator('#roomId').fill(name);
  await page.locator('#username').fill('Ada');
  await page.locator('#campaign-invitation').fill(code);
  await page.locator('#btn-join').click();
  await expect.poll(() => page.evaluate(() => CURRENT_ROLE)).toBe('player');
  await ask(page, 'char:create', { name: 'Ada', raceId: 'humain', classId: 'guerrier', color: '#3b82f6', attributes: { force: 18, dexterite: 18, intelligence: 8, charisme: 8 } });
  return page;
}

test('le code personnel reste affiché après un changement de langue, jusqu’à « C’est noté »', async ({ browser }) => {
  const page = await open(browser), code = page.locator('#recovery-slot input');
  const value = await code.inputValue();
  expect(value.length).toBeGreaterThan(10);
  await page.locator('#btn-language').click();
  await expect(page.locator('html')).toHaveAttribute('lang', 'en');
  await expect(code).toHaveValue(value);
  await expect(page.locator('.recovery')).toHaveCount(1);
  await expect(page.locator('.recovery')).toContainText('Write this code down');
  await page.locator('.recovery button').click();
  await page.reload();
  await expect(page.locator('#status-text, #btn-join').first()).toBeAttached();
  await page.evaluate(() => sessionReady);
  await expect(page.locator('.recovery')).toHaveCount(0);
});

test('téléphone couché : la saisie reste entière, même clavier ouvert', async ({ browser }) => {
  const gm = await host(browser, 'Couché');
  for (const width of [793, 640]) {
    const phone = await guest(gm, browser, 'Couché', { viewport: { width, height: 260 }, hasTouch: true, isMobile: true, deviceScaleFactor: 2 });
    await phone.evaluate(() => switchView('map'));
    await phone.locator(width > 700 ? '#btn-toggle-dock' : '#nav-tab-table').tap();
    const input = phone.locator('#chat-input'), send = phone.locator('#btn-chat-send');
    await expect(input).toBeVisible();
    expect(await phone.locator('#dock').evaluate(node => node.scrollTop)).toBe(0);
    for (const part of [input, send]) await expect(part).toBeInViewport({ ratio: 1 });
    expect(await phone.locator('#table-log').evaluate(node => node.clientHeight)).toBeGreaterThanOrEqual(50);
    await shot(phone, `couche-${width}`);
    // Le clavier ne laisse qu'une bande de 60 pixels.
    await input.tap();
    await phone.setViewportSize({ width, height: 60 });
    for (const part of [input, send]) await expect(part).toBeInViewport({ ratio: 1 });
    await input.fill('Je tiens la porte.');
    await shot(phone, `couche-clavier-${width}`);
    await input.press('Enter');
    await expect(gm.locator('#table-log')).toContainText('Je tiens la porte.');
    await phone.setViewportSize({ width, height: 260 });
    await phone.locator('#chat-input').blur();
    await expect(phone.locator('[data-quick-dice="1d20"]')).toBeVisible();
    // Le composeur de dés s'ouvre dans le panneau, au-dessus de la saisie.
    await phone.locator('#btn-dice-tray').tap();
    await expect(phone.locator('#dice-tray button').first()).toBeInViewport({ ratio: 1 });
    await input.click({ trial: true, timeout: 3000 }); // rien ne la recouvre
    await shot(phone, `couche-composer-${width}`);
    await phone.context().close();
  }
  // Le MJ a plus de réglages : sa saisie reste en bas, le reste défile dessous.
  await gm.setViewportSize({ width: 793, height: 260 });
  if (await gm.evaluate(() => document.body.classList.contains('dock-closed'))) await gm.locator('#btn-toggle-dock').click();
  for (const part of ['#chat-input', '#btn-chat-send']) await expect(gm.locator(part)).toBeInViewport({ ratio: 1 });
  await gm.locator('[data-quick-dice="1d20"]').click();
  await expect(gm.locator('#table-log .roll')).toHaveCount(1);
});

test('une porte s’ouvre au centre même avec un pion collé à elle, à la souris et au doigt', async ({ browser }) => {
  const gm = await host(browser, 'Porte');
  const { map } = instance.services.roomManager.getRoom('Porte'), door = () => map.walls.find(wall => wall.wallType === 'door');
  await ask(gm, 'map:add_wall', { wall: { x1: 600, y1: 400, x2: 600, y2: 450, wallType: 'door' } });
  const { token } = await ask(gm, 'map:add_token', { token: { name: 'Mira', x: 576, y: 425, size: 40 } });
  await gm.evaluate(() => { mapCamera.zoom = 1; centerCameraOnToken({ x: 600, y: 425 }); });
  await gm.waitForTimeout(400);
  const placed = () => { const { x, y } = map.tokens.find(({ id }) => id === token.id); return [x, y]; };
  const middle = await at(gm, 600, 425);
  await gm.mouse.click(middle.x, middle.y);
  await expect.poll(() => door().isOpen).toBe(true);
  expect(placed()).toEqual([576, 425]);
  // Le centre du pion reste au pion, et un glisser commencé sur la porte le déplace.
  const body = await at(gm, 572, 425), far = await at(gm, 476, 525);
  await gm.mouse.click(body.x, body.y);
  await gm.waitForTimeout(200);
  expect(door().isOpen).toBe(true);
  await gm.mouse.move(middle.x - 2, middle.y);
  await gm.mouse.down();
  await gm.mouse.move(far.x, far.y, { steps: 6 });
  await gm.mouse.up();
  await expect.poll(() => placed()[0]).toBeLessThan(520);
  expect(door().isOpen).toBe(true);

  Object.assign(map.tokens.find(({ id }) => id === token.id), { x: 576, y: 425 });
  const phone = await open(browser, { storageState: await gm.context().storageState(), viewport: { width: 390, height: 780 }, hasTouch: true, isMobile: true });
  await phone.evaluate(async () => { await sessionReady; });
  await phone.locator('#roomId').fill('Porte');
  await phone.locator('#username').fill('MJ');
  await phone.locator('#btn-join').tap();
  await expect(phone.locator('#view-map')).toBeVisible();
  await phone.evaluate(() => { mapCamera.zoom = 1; centerCameraOnToken({ x: 600, y: 425 }); });
  await phone.waitForTimeout(400);
  const spot = await at(phone, 600, 425);
  await phone.touchscreen.tap(spot.x, spot.y);
  await expect.poll(() => door().isOpen).toBe(false);
});

test('la nuit, le MJ voit la carte s’assombrir hors des lumières, sans perdre les pions', async ({ browser }) => {
  const gm = await host(browser, 'Nuit');
  await ask(gm, 'map:add_light', { light: { x: 400, y: 400, radius: 200 } });
  await ask(gm, 'map:add_token', { token: { name: 'Loup', x: 1025, y: 425, size: 40, color: '#ffffff' } });
  await gm.evaluate(() => { mapCamera.zoom = 0.8; centerCameraOnToken({ x: 700, y: 425 }); });
  const light = (x, y) => gm.evaluate(([wx, wy]) => {
    requestMapRender();
    return new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(() => {
      const ratio = mapCanvas.width / mapCanvas.clientWidth;
      const [r, g, b] = mapCtx.getImageData(Math.round((mapCamera.x + wx * mapCamera.zoom) * ratio), Math.round((mapCamera.y + wy * mapCamera.zoom) * ratio), 1, 1).data;
      resolve(r + g + b);
    })));
  }, [x, y]);
  await gm.waitForTimeout(400);
  const day = [await light(460, 420), await light(860, 620)];
  await ask(gm, 'map:set_lighting_mode', { mode: 'night' });
  await expect(gm.locator('#hud-lighting-status')).toHaveText('Nuit');
  const night = [await light(460, 420), await light(860, 620)];
  expect(night[0]).toBe(day[0]);
  expect(night[1]).toBeLessThan(day[1] * 0.9);
  await shot(gm, 'nuit-mj');
  await ask(gm, 'map:set_lighting_mode', { mode: 'day' });
  await expect(gm.locator('#hud-lighting-status')).toHaveText('Jour');
  expect(await light(860, 620)).toBe(day[1]);
});
