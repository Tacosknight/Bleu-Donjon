'use strict';
const { test, expect, devices } = require('@playwright/test');
const axe = require('axe-core');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const { createServer } = require('../../src/createServer');

let instance, directory, url;
const contexts = [];
test.beforeEach(async () => {
  directory = await fs.mkdtemp(path.join(os.tmpdir(), 'bleu-donjon-mechanisms-'));
  instance = await createServer({ dataDirectory: directory, allowedOrigins: [], allowLan: true });
  await new Promise(resolve => instance.server.listen(0, '127.0.0.1', resolve));
  url = `http://127.0.0.1:${instance.server.address().port}`;
});
test.afterEach(async () => { for (const context of contexts.splice(0)) await context.close(); await instance.close(); await fs.rm(directory, { recursive: true, force: true }); });

const shot = (page, name) => process.env.SHOTS && page.screenshot({ path: path.join(process.env.SHOTS, `mechanisms-${name}.png`) });
const room = () => instance.services.roomManager.getRoom('Crypte');
const at = (page, x, y) => page.evaluate(([wx, wy]) => { const r = mapCanvas.getBoundingClientRect(); return { x: r.left + mapCamera.x + wx * mapCamera.zoom, y: r.top + mapCamera.y + wy * mapCamera.zoom }; }, [x, y]);
async function accessible(page) {
  await page.evaluate(axe.source);
  const { violations } = await page.evaluate(() => axe.run(document.querySelector('dialog[open], .modal:not(.hidden)') || document, { runOnly: ['wcag2a', 'wcag2aa', 'wcag21aa'] }));
  expect(violations.map(({ id, nodes }) => [id, nodes.map(node => node.target.join(' ')).slice(0, 4)])).toEqual([]);
}
/** Un MJ, et Ada dont le héros est en 300,300. */
async function table(browser, options) {
  const context = await browser.newContext({ locale: 'fr-FR', viewport: { width: 1400, height: 900 } }), problems = [];
  contexts.push(context);
  const watch = page => { page.on('pageerror', error => problems.push(error.message)); page.on('console', message => { if (/Content Security Policy/.test(message.text())) problems.push(message.text()); }); return page; };
  const gm = watch(await context.newPage());
  await gm.goto(url);
  await gm.evaluate(() => sessionReady);
  await gm.locator('#roomId').fill('Crypte');
  await gm.locator('#username').fill('Maude');
  await gm.locator('#campaign-create').check();
  await gm.locator('#btn-join').click();
  await expect(gm.locator('body')).toHaveClass(/is-joined/);
  const { code } = await gm.evaluate(() => VttUI.emit('room:invite'));
  const other = await browser.newContext({ locale: 'fr-FR', viewport: { width: 1400, height: 900 }, ...options });
  contexts.push(other);
  const ada = watch(await other.newPage());
  await ada.goto(`${url}/?invite=1`);
  await ada.evaluate(() => sessionReady);
  await ada.locator('#roomId').fill('Crypte');
  await ada.locator('#username').fill('Ada');
  await ada.locator('#campaign-invitation').fill(code);
  await ada.locator('#btn-join').click();
  await expect(ada.locator('body')).toHaveClass(/is-joined/);
  await ada.evaluate(() => VttUI.ask('char:create', { name: 'Ada', raceId: 'humain', classId: 'guerrier', color: '#3b82f6', attributes: { force: 18, dexterite: 18, intelligence: 8, charisme: 8 } }));
  const { slot } = room().characters.find(hero => hero.name === 'Ada');
  await gm.evaluate(number => VttUI.emit('map:spawn_player_token', { slot: number, x: 300, y: 300 }), slot);
  await ada.evaluate(() => { switchView('map'); window.showTable?.(false); });
  return { gm, ada, problems, slot };
}
const add = (gm, propData) => gm.evaluate(async data => (await VttUI.emit('prop:add', { propData: data })).prop.id, propData);
const state = page => page.evaluate(() => tacticalMapState.props.map(prop => prop.device));

test('relier au plateau une vanne et une trappe, puis jouer : demande, accord, porte ouverte, héros emmené', async ({ browser }) => {
  const { gm, ada, problems } = await table(browser);
  await gm.evaluate(() => document.getElementById('btn-rooms').click());
  const dialog = gm.locator('dialog[open]'), cell = (column, row) => gm.locator('.rooms-cell').nth((row - 1) * 4 + column - 1);
  const names = await gm.evaluate(() => ['C04', 'J03', 'J04'].map(id => Rooms.ROOMS[id].name));
  for (const [index, name] of names.entries()) { await gm.locator('.rooms-card', { hasText: name }).click(); await cell(index + 1, 1).click(); }
  // Sans porte, la vanne n'a rien à actionner.
  await cell(1, 1).click();
  const machine = name => dialog.locator('.rooms-machine', { hasText: name }).first();
  await machine('Roue de vanne').locator('summary').click();
  await expect(machine('Roue de vanne')).toContainText('Réglez d’abord un côté');
  await dialog.getByLabel('Ouest, dehors').selectOption('open');
  await dialog.getByLabel(`Est, vers ${names[1]}`).selectOption('locked');
  await machine('Roue de vanne').locator('summary').click();
  await machine('Roue de vanne').getByLabel('Porte actionnée').selectOption({ label: `Entre ${names[0]} et ${names[1]}` });
  await expect(machine('Roue de vanne').locator('summary')).toContainText('relié');
  await shot(gm, 'board');
  await accessible(gm);
  // Tourner garde le lien, ôter la porte l'efface et le dit.
  await dialog.getByRole('button', { name: 'Tourner' }).click();
  await expect(machine('Roue de vanne').locator('summary')).toContainText('relié');
  await dialog.getByLabel(`Est, vers ${names[1]}`).selectOption('open');
  await expect(gm.locator('.rooms-alerts')).toContainText('perdu sa cible');
  await dialog.getByLabel(`Est, vers ${names[1]}`).selectOption('locked');
  await expect(gm.locator('.rooms-alerts')).not.toContainText('perdu sa cible');
  await machine('Roue de vanne').locator('summary').click();
  await machine('Roue de vanne').getByLabel('Porte actionnée').selectOption({ index: 1 });
  await cell(2, 1).click();
  await machine('Trappe').locator('summary').click();
  await machine('Trappe').getByLabel('Arrivée').selectOption({ label: `Trappe, ${names[2]}` });
  await machine('Trappe').getByLabel('Qui l’actionne').selectOption('free');
  // Déplacer la salle d'arrivée : le lien la suit.
  await cell(3, 1).click();
  await dialog.getByRole('button', { name: 'Déplacer' }).click();
  await cell(2, 2).click();
  await cell(2, 1).click();
  await expect(machine('Trappe').locator('summary')).toContainText('relié');
  await dialog.getByRole('button', { name: 'Créer la scène' }).click();
  await dialog.getByRole('button', { name: 'Ouvrir la scène' }).click();
  await expect.poll(() => room().map.props.length).toBeGreaterThan(5);
  // Chaque écran reçoit la scène à son rythme ; avant cela, le serveur refuse ses gestes.
  for (const page of [gm, ada]) await expect.poll(() => page.evaluate(() => tacticalMapState.id), { timeout: 20000 }).toBe(room().activeSceneId);

  const wheel = room().map.props.find(prop => prop.device.actions[0]?.type === 'door'), hatch = room().map.props.find(prop => prop.device.actions[0]?.type === 'teleport');
  const hero = () => room().map.tokens.find(token => token.type === 'player'), door = room().map.walls.find(wall => wall.wallType === 'door');
  const put = async (x, y) => { await gm.evaluate(([tokenId, tx, ty]) => VttUI.emit('map:move_token', { tokenId, x: tx, y: ty, ignoreWalls: true }), [hero().id, x, y]); await expect.poll(() => ada.evaluate(() => getMyPlayerToken()?.x)).toBeCloseTo(hero().x, 0); };
  const free = prop => [[0, 75], [0, -75], [75, 0], [-75, 0]].map(([dx, dy]) => ({ x: prop.x + dx, y: prop.y + dy }));
  let spot;
  for (const { x, y } of free(wheel)) { await put(x, y); if (await ada.evaluate(id => tacticalMapState.props.some(prop => prop.id === id), wheel.id)) { spot = { x, y }; break; } }
  expect(spot).toBeTruthy();
  await ada.evaluate(id => { centerCameraOnToken(getMyPlayerToken()); setZoom(1); centerCameraOnToken(getMyPlayerToken()); }, wheel.id);
  await ada.waitForTimeout(process.env.SHOTS ? 4500 : 500);
  await shot(ada, 'player-wheel');
  const point = await at(ada, wheel.x, wheel.y);
  await ada.mouse.click(point.x, point.y);
  const modal = ada.locator('#modal-prop-detail');
  await expect(modal).toBeVisible();
  await expect(modal).toContainText('Le MJ doit accepter.');
  await accessible(ada);
  await modal.getByRole('button', { name: 'Actionner' }).click();
  await expect(modal).toBeHidden();
  expect(door.isOpen).toBeFalsy();
  await expect(gm.locator('#requests')).toContainText('Actionner : Roue de vanne');
  await gm.getByRole('button', { name: /Accepter : Ada/ }).click();
  await expect.poll(() => door.isOpen).toBe(true);
  await expect.poll(async () => (await state(ada)).some(device => device?.on)).toBe(true);
  await ada.waitForTimeout(500);
  await shot(ada, 'player-wheel-on');

  await put(hatch.x, hatch.y);
  await ada.evaluate(id => inspectProp(tacticalMapState.props.find(prop => prop.id === id)), hatch.id);
  await modal.getByRole('button', { name: 'Descendre par la trappe' }).click();
  await expect.poll(() => Math.hypot(hero().x - hatch.device.actions[0].x, hero().y - hatch.device.actions[0].y)).toBeLessThan(40);
  await expect(modal).toBeHidden();
  // La vue suit le héros.
  await expect.poll(() => ada.evaluate(() => { const t = getMyPlayerToken(), x = t.x * mapCamera.zoom + mapCamera.x; return x > 0 && x < mapCanvas.clientWidth; })).toBe(true);
  await ada.waitForTimeout(400);
  await shot(ada, 'player-arrived');
  await gm.evaluate(({ x, y }) => { setZoom(1); centerCameraOnToken({ x, y }); }, { x: hatch.x, y: hatch.y });
  await gm.waitForTimeout(400);
  await shot(gm, 'gm-map');
  expect(problems).toEqual([]);
});

test('sur la carte : le MJ relie un levier à une porte, remplit un coffre, et le joueur l’ouvre au doigt', async ({ browser }) => {
  const { defaultBrowserType: _type, ...phone } = devices['Pixel 7'];
  const { gm, ada, problems } = await table(browser, phone);
  await gm.evaluate(() => VttUI.emit('map:add_wall', { wall: { x1: 600, y1: 250, x2: 600, y2: 350, wallType: 'door', isLocked: true } }));
  const lever = await add(gm, { name: 'Levier rouillé', icon: '[T]', x: 400, y: 300 }), chest = await add(gm, { name: 'Vieux coffre', x: 300, y: 400 });
  await expect.poll(() => gm.evaluate(() => tacticalMapState.props.length)).toBe(2);
  await gm.evaluate(() => { window.showTable?.(false); setZoom(1); centerCameraOnToken({ x: 450, y: 320 }); });
  await gm.waitForTimeout(400);
  let point = await at(gm, 400, 300);
  await gm.mouse.click(point.x, point.y, { button: 'right' });
  await gm.locator('#modal-prop-edit').getByRole('button', { name: 'Mécanisme' }).click();
  const dialog = gm.locator('dialog[open]');
  await dialog.getByLabel('Nature').selectOption('lever');
  await dialog.getByLabel('Qui l’actionne').selectOption('free');
  await dialog.getByRole('button', { name: 'Choisir sur la carte' }).click();
  await expect(dialog).toHaveCount(0);
  point = await at(gm, 600, 300);
  await gm.mouse.click(point.x, point.y);
  await expect(dialog).toContainText('Porte choisie.');
  await dialog.getByText('Et aussi').click();
  await dialog.getByRole('button', { name: 'Ajouter une action' }).click();
  await dialog.locator('textarea').fill('Un grondement sourd.');
  await shot(gm, 'settings');
  await accessible(gm);
  await dialog.getByRole('button', { name: 'Enregistrer' }).click();
  await expect(dialog).toHaveCount(0);
  const prop = id => room().map.props.find(item => item.id === id);
  expect(prop(lever).device).toMatchObject({ kind: 'lever', who: 'free', actions: [{ type: 'door', state: 'toggle' }, { type: 'message', text: 'Un grondement sourd.' }] });

  // Le coffre, au clavier depuis la liste de la carte.
  await gm.evaluate(id => openMechanism(tacticalMapState.props.find(item => item.id === id)), chest);
  await dialog.getByLabel('Nature').selectOption('chest');
  await dialog.getByLabel('Contenu, montré à l’ouverture').fill('Une dague d’argent.');
  await dialog.getByRole('button', { name: 'Enregistrer' }).press('Enter');
  await expect(dialog).toHaveCount(0);

  await expect.poll(async () => (await state(ada)).filter(device => device?.can).length).toBe(2);
  await ada.evaluate(() => { setZoom(1); centerCameraOnToken(getMyPlayerToken()); });
  await ada.waitForTimeout(400);
  point = await at(ada, 400, 300);
  await ada.touchscreen.tap(point.x, point.y);
  const modal = ada.locator('#modal-prop-detail');
  await modal.getByRole('button', { name: 'Actionner' }).tap();
  await expect.poll(() => room().map.walls[0].isOpen).toBe(true);
  await expect(modal).toBeHidden();

  await ada.evaluate(id => inspectProp(tacticalMapState.props.find(item => item.id === id)), chest);
  await expect(modal).not.toContainText('dague');
  await modal.getByRole('button', { name: 'Ouvrir le coffre' }).tap();
  await expect(modal).toBeHidden();
  await gm.evaluate(() => window.showTable?.(true));
  await gm.locator('#requests').getByRole('button', { name: /Accepter : Ada/ }).click();
  // Accepté : le contenu s'ouvre de lui-même chez qui l'a demandé.
  await expect(modal).toBeVisible();
  await expect(modal).toContainText('Une dague d’argent.');
  await shot(ada, 'chest-phone');
  await modal.getByRole('button', { name: 'Fermer' }).first().tap();
  // Le MJ le referme ; un portail à relier le dit.
  await gm.evaluate(id => openPropDetailModal(tacticalMapState.props.find(item => item.id === id)), chest);
  await gm.locator('#modal-prop-detail').getByRole('button', { name: 'Refermer le coffre' }).click();
  await expect.poll(() => prop(chest).device.on).toBe(false);
  expect(problems).toEqual([]);
});
