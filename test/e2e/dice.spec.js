'use strict';
const { test, expect, devices } = require('@playwright/test');
const axe = require('axe-core');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const { createServer } = require('../../src/createServer');

let instance, directory, port;
const contexts = [];
test.beforeEach(async () => {
  directory = await fs.mkdtemp(path.join(os.tmpdir(), 'bleu-donjon-des-'));
  instance = await createServer({ dataDirectory: directory, allowedOrigins: [], allowLan: true });
  await new Promise(resolve => instance.server.listen(0, '127.0.0.1', resolve));
  port = instance.server.address().port;
});
test.afterEach(async () => { for (const context of contexts.splice(0)) await context.close(); await instance.close(); await fs.rm(directory, { recursive: true, force: true }); });

const status = page => page.evaluate(() => diceStatus());
const roll = (page, formula, options) => page.evaluate(([formula, options]) => emitDiceRoll(formula, options), [formula, options]);
const landed = async page => { await expect.poll(async () => (await status(page)).settled, { timeout: 12000 }).toBe(true); return status(page); };
const gone = page => expect.poll(async () => (await status(page)).mode, { timeout: 12000 }).toBe(null);
/** Capteur du téléphone : une secousse franche, puis la main s'arrête. */
const shake = page => page.evaluate(async () => {
  for (let i = 0; i < 24; i++) {
    const event = new Event('devicemotion');
    event.acceleration = { x: i % 2 ? 18 : -18, y: 7, z: 3 };
    dispatchEvent(event);
    await new Promise(resolve => setTimeout(resolve, 40));
  }
});

async function tableOf(browser, host) {
  const url = `http://${host}:${port}`, problems = [];
  const open = async options => {
    const context = await browser.newContext(options);
    contexts.push(context);
    const page = await context.newPage();
    page.on('pageerror', error => problems.push(error.message));
    page.on('console', message => { if (/Content Security Policy|shader|GLSL/i.test(message.text())) problems.push(message.text()); });
    return page;
  };
  const enter = async (page, name) => {
    await page.goto(url);
    await page.evaluate(() => sessionReady);
    await page.locator('#roomId').fill('Crypte');
    await page.locator('#username').fill(name);
  };
  const pc = await open(), ada = await open(devices['Pixel 7']);
  await enter(pc, 'Sam');
  await pc.locator('#campaign-create').check();
  await pc.locator('#btn-join').click();
  await expect(pc.locator('#view-map')).toBeVisible();
  const { code } = await pc.evaluate(() => new Promise(resolve => socket.emit('room:invite', { roomId: CURRENT_ROOM }, resolve)));
  await enter(ada, 'Ada');
  await ada.evaluate(code => { document.getElementById('campaign-invitation').value = code; }, code);
  await ada.locator('#btn-join').tap();
  await expect(ada.locator('body')).toHaveClass(/is-joined/);
  await ada.evaluate(() => new Promise(resolve => socket.emit('char:create', { roomId: CURRENT_ROOM, name: 'Ada', raceId: 'humain', classId: 'guerrier', color: '#3b82f6', attributes: { force: 18, dexterite: 18, intelligence: 8, charisme: 8 } }, resolve)));
  const tv = await pc.context().newPage();
  tv.on('pageerror', error => problems.push(error.message));
  await tv.goto(`${url}/#ecran=Crypte`);
  await expect(tv.locator('body')).toHaveClass(/is-screen/);
  return { pc, ada, tv, problems };
}

test('secouer le téléphone charge le lancer ; l’écran de table montre les mêmes dés', async ({ browser }) => {
  test.setTimeout(60000);
  const { pc, ada, tv, problems } = await tableOf(browser, '127.0.0.1');
  await ada.evaluate(() => { window.askedMotion = 0; if (window.DeviceMotionEvent) DeviceMotionEvent.requestPermission = async () => { askedMotion++; return 'granted'; }; });
  await ada.locator('#nav-tab-table').tap();
  await ada.locator('#btn-my-dice').tap();
  const settings = ada.getByRole('dialog', { name: 'Mes dés' });
  await settings.getByRole('button', { name: 'Braise' }).tap();
  await expect(settings.getByRole('button', { name: 'Braise' })).toHaveAttribute('aria-pressed', 'true');
  await settings.getByLabel('Charger le lancer en secouant le téléphone').check();
  await expect(settings).toContainText('les dés partent');
  expect(await ada.evaluate(() => askedMotion)).toBe(1); // demandé pendant l'appui, comme l'exige l'iPhone
  await ada.evaluate(axe.source);
  expect(await ada.evaluate(async () => (await axe.run('dialog[open]')).violations.map(v => v.id))).toEqual([]);
  await settings.getByRole('button', { name: 'Fermer' }).tap();

  await ada.locator('[data-quick-dice="1d20"]').tap();
  const stage = ada.getByRole('dialog', { name: 'Lancer de dés' });
  await expect(stage).toContainText('Secouez');
  expect(await ada.evaluate(async () => (await axe.run('dialog[open]')).violations.map(v => v.id))).toEqual([]);
  expect(await ada.locator('#table-log .roll').count()).toBe(0); // rien n'est tiré avant le lancer
  await shake(ada);
  const [mine, shared] = await Promise.all([landed(ada), landed(tv)]);
  const total = Number(await tv.locator('.dice-shown strong').textContent());
  expect(mine.dice).toEqual([total]);
  expect(shared.dice).toEqual(mine.dice);
  expect(shared.position).toEqual(mine.position);
  expect([mine.element, shared.element]).toEqual(['ember', 'ember']);
  await expect(ada.locator('#table-log .roll-total')).toHaveText(String(total));
  // Le MJ garde sa carte dégagée.
  expect((await status(pc)).mode).toBe(null);
  await expect(pc.locator('.dice-stage')).toBeHidden();
  await Promise.all([gone(ada), gone(tv)]);
  await expect(stage).toBeHidden();
  expect(problems).toEqual([]);
});

test('sans https, le doigt charge le lancer ; un jet secret ne paraît pas sur l’écran de table', async ({ browser }) => {
  test.setTimeout(60000);
  const { pc, ada, tv, problems } = await tableOf(browser, 'pc-salon.local');
  await ada.locator('#nav-tab-table').tap();
  await ada.locator('#btn-my-dice').tap();
  const settings = ada.getByRole('dialog', { name: 'Mes dés' });
  await settings.getByLabel('Charger le lancer en secouant le téléphone').check();
  await expect(settings).toContainText('n’est pas en https://');
  await settings.getByRole('button', { name: 'Fermer' }).tap();

  // Renoncer n'envoie rien.
  await ada.locator('[data-quick-dice="1d6"]').tap();
  await expect(ada.locator('.dice-hand')).toContainText('Frottez les dés');
  await ada.locator('.dice-hand').getByRole('button', { name: 'Annuler' }).tap();
  await gone(ada);
  await expect(ada.locator('.dice-stage')).toBeHidden();

  // Jet privé, chargé au doigt.
  await roll(ada, '2d6', { visibility: 'private' });
  await expect(ada.locator('.dice-hand')).toBeVisible();
  await ada.locator('.dice-stage canvas').evaluate(canvas => {
    const send = (type, x, y) => canvas.dispatchEvent(new PointerEvent(type, { pointerId: 1, clientX: x, clientY: y, bubbles: true }));
    canvas.setPointerCapture = () => {};
    send('pointerdown', 200, 400);
    for (let i = 0; i < 14; i++) send('pointermove', i % 2 ? 160 : 240, 400 - i);
    send('pointerup', 200, 380);
  });
  const mine = await landed(ada);
  expect(mine.dice).toEqual(mine.values);
  await expect(pc.locator('#table-log .roll')).toHaveCount(1);
  expect([(await status(tv)).mode, await tv.evaluate(() => document.querySelectorAll('.roll').length)]).toEqual([null, 0]);
  await gone(ada);

  // Jet caché : la main se referme sans rien révéler.
  await roll(ada, '1d20', { visibility: 'blind' });
  await ada.locator('.dice-hand').getByRole('button', { name: 'Lancer' }).tap();
  await gone(ada);
  await expect(ada.locator('.dice-stage')).toBeHidden();
  await expect(pc.locator('#table-log .roll')).toHaveCount(2);

  // Animations coupées : ni 3D ni charge, l'affichage simple répond aussitôt.
  await ada.evaluate(() => vttDisplay.set({ motion: 'off' }));
  await roll(ada, '1d8');
  await expect(ada.locator('#dice-suspense-overlay')).toBeVisible();
  expect((await status(ada)).mode).toBe(null);
  expect(problems).toEqual([]);
});
