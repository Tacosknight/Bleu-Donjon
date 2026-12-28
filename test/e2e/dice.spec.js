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

test('dé et plateau se choisissent séparément ; la table les voit, un jet secret n’en montre rien', async ({ browser }) => {
  test.setTimeout(150000);
  const { pc, ada, tv, problems } = await tableOf(browser, '127.0.0.1');
  // Un réglage d'avant cette version reste tel quel.
  const back = async prefs => {
    if (prefs) await ada.evaluate(prefs => localStorage.setItem('vtt-dice', JSON.stringify(prefs)), prefs);
    await ada.reload();
    await ada.evaluate(() => sessionReady);
    await ada.locator('#roomId').fill('Crypte');
    await ada.locator('#username').fill('Ada');
    await ada.locator('#btn-join').tap();
    await expect(ada.locator('body')).toHaveClass(/is-joined/);
  };
  await back({ element: 'frost', show: 'mine', charge: false });
  await ada.locator('#nav-tab-table').tap();
  await ada.locator('#btn-my-dice').tap();
  const settings = ada.getByRole('dialog', { name: 'Mes dés' }), dice = settings.getByRole('group', { name: 'Matière des dés' }), trays = settings.getByRole('group', { name: 'Plateau de lancer' });
  await expect(dice.getByRole('button')).toHaveCount(10);
  await expect(trays.getByRole('button')).toHaveCount(6);
  await expect(dice.getByRole('button', { pressed: true })).toHaveText('Glace');
  await expect(trays.getByRole('button', { pressed: true })).toHaveText('Aucun');
  await expect(settings.getByLabel('Dés 3D sur cet appareil')).toHaveValue('mine');
  await dice.getByRole('button', { name: 'Bois et mousse' }).tap();
  await expect(trays.getByRole('button', { pressed: true })).toHaveText('Aucun');
  await trays.getByRole('button', { name: 'Autel nocturne' }).focus();
  await ada.keyboard.press('Enter');
  await trays.getByRole('button', { name: 'Autel nocturne' }).scrollIntoViewIfNeeded();
  await settings.getByRole('button', { name: 'Fermer' }).scrollIntoViewIfNeeded();
  await expect(settings.locator('.dice-sample')).toBeInViewport({ ratio: 0.9 }); // l'aperçu suit le choix
  await expect(dice.getByRole('button', { pressed: true })).toHaveText('Bois et mousse');
  await ada.evaluate(axe.source);
  expect(await ada.evaluate(async () => (await axe.run('dialog[open]')).violations.map(v => v.id))).toEqual([]);
  await settings.getByRole('button', { name: 'Fermer' }).tap();
  await back();
  expect(await ada.evaluate(() => JSON.parse(localStorage.getItem('vtt-dice')))).toEqual({ element: 'wood', show: 'mine', charge: false, tray: 'altar' });

  await roll(ada, '1d20');
  const [mine, shared] = await Promise.all([landed(ada), landed(tv)]);
  for (const page of [mine, shared]) expect([page.element, page.tray]).toEqual(['wood', 'altar']);
  await expect(tv.locator('.dice-stage')).toHaveClass(/has-tray/);
  // Le total se lit même si le décor était blanc derrière son cadre.
  expect(await tv.locator('.dice-shown').evaluate(node => {
    const read = value => value.match(/[\d.]+/g).map(Number), { color, backgroundColor } = getComputedStyle(node), [r, g, b, a = 1] = read(backgroundColor);
    const shine = rgb => rgb.map(v => v / 255).map(v => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)).reduce((sum, v, i) => sum + v * [0.2126, 0.7152, 0.0722][i], 0);
    return (shine(read(color).slice(0, 3)) + 0.05) / (shine([r, g, b].map(v => v * a + 255 * (1 - a))) + 0.05);
  })).toBeGreaterThan(4.5);
  await Promise.all([gone(ada), gone(tv)]);

  // Jet privé, charge comprise : pierre nue, ni poussière, ni son, ni vibration.
  await back({ element: 'glass', tray: 'felt', charge: true });
  await ada.evaluate(() => {
    window.traces = { noise: 0, dust: 0, looks: new Set() };
    window.soundImpact = () => { traces.noise++; };
    navigator.vibrate = () => { traces.noise++; return true; };
    setInterval(() => { const { mode, element, tray, sparks } = diceStatus(); if (mode) { traces.dust = Math.max(traces.dust, sparks); traces.looks.add(`${mode} ${element} ${tray}`); } }, 15);
  });
  await roll(ada, '2d6', { visibility: 'private' });
  await expect(ada.locator('.dice-hand')).toBeVisible();
  await shake(ada);
  await landed(ada);
  await gone(ada);
  const traces = await ada.evaluate(() => ({ ...window.traces, looks: [...window.traces.looks] }));
  expect([traces.noise, traces.dust]).toEqual([0, 0]);
  expect(traces.looks.every(look => look.endsWith('stone none'))).toBe(true);
  expect(traces.looks.some(look => look.startsWith('hand'))).toBe(true);
  expect((await status(tv)).mode).toBe(null);
  // Le même geste, en public, laisse bien des traces : la mesure ci-dessus vaut quelque chose.
  await roll(ada, '2d6');
  await shake(ada);
  expect((await landed(ada)).element).toBe('glass');
  expect(await ada.evaluate(() => window.traces.noise > 0 && window.traces.dust > 0)).toBe(true);
  await gone(ada);

  // Animations réduites : aucune scène, aperçu posé et immobile.
  await ada.emulateMedia({ reducedMotion: 'reduce' });
  await roll(ada, '1d20');
  await expect(pc.locator('#table-log .roll')).toHaveCount(4);
  expect((await status(ada)).mode).toBe(null);
  await ada.locator('#nav-tab-table').tap();
  await ada.locator('#btn-my-dice').tap();
  const still = () => settings.locator('.dice-sample').screenshot();
  await ada.waitForTimeout(500);
  const first = await still();
  await ada.waitForTimeout(400);
  expect((await still()).equals(first)).toBe(true);
  await trays.getByRole('button', { name: 'Carte ancienne' }).tap();
  await expect.poll(async () => (await still()).equals(first)).toBe(false);
  expect(problems).toEqual([]);
});

test('chaque chiffre se lit sur chaque plateau', async ({ page }) => {
  test.setTimeout(90000);
  const wrong = [];
  page.on('pageerror', error => wrong.push(error.message));
  page.on('console', message => { if (/shader|GLSL|ERROR/i.test(message.text())) wrong.push(message.text()); });
  await page.goto(`http://127.0.0.1:${port}`);
  await page.evaluate(() => document.fonts.load('700 40px "Hanken Grotesk"'));
  const results = await page.evaluate(() => {
    const canvas = Object.assign(document.createElement('canvas'), { width: 420, height: 420 }), copy = Object.assign(document.createElement('canvas'), { width: 420, height: 420 }), ink = copy.getContext('2d', { willReadFrequently: true });
    const view = createDiceView(canvas), form = DicePhysics.shape('d6'), light = v => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4), out = [];
    const cost = (element, tray) => { const from = performance.now(); for (let i = 0; i < 3; i++) draw(element, tray, i); return (performance.now() - from) / 3; };
    // Un d6 posé à plat, vu de près : la face du dessus remplit le milieu de l'image.
    function draw(element, tray, time = 1) {
      view.draw({ time, tray, camera: { x: 0, y: 0, span: 1.5 }, ring: { radius: 4.75, progress: 0.5, element, quiet: 1 }, dice: [{ kind: 'd6', skin: 'plain', form, element, p: [0, 0, form.inner], q: [0, 0, 0, 1], size: 1, glow: 1.05, crack: 0, dim: 0 }] });
      ink.clearRect(0, 0, 420, 420); ink.drawImage(canvas, 0, 0);
      return ink.getImageData(150, 130, 120, 120).data;
    }
    for (const tray of Object.keys(DICE_TRAYS)) for (const element of DICE_ELEMENTS) {
      draw(element, tray);
      const data = draw(element, tray), shades = [];
      for (let i = 0; i < data.length; i += 4) shades.push(0.2126 * light(data[i] / 255) + 0.7152 * light(data[i + 1] / 255) + 0.0722 * light(data[i + 2] / 255));
      shades.sort((a, b) => a - b);
      // Deux groupes, séparés là où l'écart entre leurs moyennes compte le plus.
      const sums = [0]; for (const v of shades) sums.push(sums.at(-1) + v);
      const all = shades.length, total = sums[all]; let cut = 1, best = -1;
      for (let k = 1; k < all; k++) { const gap = sums[k] / k - (total - sums[k]) / (all - k), score = k * (all - k) * gap * gap; if (score > best) { best = score; cut = k; } }
      const low = shades[Math.floor(cut / 2)], high = shades[Math.floor((cut + all) / 2)];
      out.push({ element, tray, contrast: Math.round((high + 0.05) / (low + 0.05) * 10) / 10, share: Math.round(Math.min(cut, all - cut) / all * 100), cost: Math.round(cost(element, tray)) });
    }
    return out;
  });
  if (process.env.SHOTS) console.log(results.map(r => `${r.element} ${r.tray} ${r.contrast} ${r.share}% ${r.cost}ms`).join('\n'));
  expect(results).toHaveLength(60);
  expect(results.filter(({ contrast, share }) => contrast < 4.5 || share < 5)).toEqual([]);
  expect(wrong).toEqual([]);
});
