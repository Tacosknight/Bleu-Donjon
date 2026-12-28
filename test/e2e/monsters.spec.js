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
  directory = await fs.mkdtemp(path.join(os.tmpdir(), 'bleu-donjon-monstres-'));
  instance = await createServer({ dataDirectory: directory, allowedOrigins: [], allowLan: true });
  await new Promise(resolve => instance.server.listen(0, '127.0.0.1', resolve));
  url = `http://127.0.0.1:${instance.server.address().port}`;
});
test.afterEach(async () => { for (const context of contexts.splice(0)) await context.close(); await instance.close(); await fs.rm(directory, { recursive: true, force: true }); });

const shot = (page, name) => process.env.SHOTS && page.screenshot({ path: path.join(process.env.SHOTS, `monstre-${name}.png`) });
const room = () => instance.services.roomManager.getRoom('Crypte');
const token = id => room().map.tokens.find(item => item.id === id);
const blows = () => room().map.blows || [];
const ask = async (page, event, data = {}) => { const answer = await page.evaluate(([event, data]) => new Promise(resolve => socket.emit(event, { roomId: CURRENT_ROOM, ...data }, resolve)), [event, data]); expect(answer.success, `${event} : ${answer.error}`).toBe(true); return answer; };
const at = (page, x, y) => page.evaluate(([wx, wy]) => { const r = mapCanvas.getBoundingClientRect(); return { x: r.left + mapCamera.x + wx * mapCamera.zoom, y: r.top + mapCamera.y + wy * mapCamera.zoom }; }, [x, y]);
async function accessible(page) {
  await page.evaluate(axe.source);
  const { violations } = await page.evaluate(() => axe.run(document.querySelector('dialog[open]') || document, { runOnly: ['wcag2a', 'wcag2aa', 'wcag21aa'] }));
  expect(violations.map(({ id, nodes }) => [id, nodes.map(node => node.target.join(' ')).slice(0, 4)])).toEqual([]);
}
/** Table : un MJ, deux héros joués par Ada et Bob, un combat lancé dont le monstre a le tour. */
async function fight(browser, id, { gm = {}, player = devices['Pixel 7'], locale = 'fr-FR', x = 675, y = 825 } = {}) {
  const problems = [];
  const open = async options => {
    const context = await browser.newContext({ locale, ...options });
    contexts.push(context);
    const page = await context.newPage();
    page.on('pageerror', error => problems.push(error.message));
    return page;
  };
  const enter = async (page, name) => { await page.goto(url); await page.evaluate(() => sessionReady); await page.locator('#roomId').fill('Crypte'); await page.locator('#username').fill(name); };
  const master = await open({ viewport: { width: 1400, height: 900 }, ...gm });
  await enter(master, 'Maude');
  await master.locator('#campaign-create').check();
  await master.locator('#btn-join').click();
  await expect(master.locator('body')).toHaveClass(/is-joined/);
  const join = async (name, options) => {
    const page = await open(options), { code } = await ask(master, 'room:invite');
    await enter(page, name);
    await page.evaluate(code => { document.getElementById('campaign-invitation').value = code; }, code);
    await page.locator('#btn-join').click();
    await expect(page.locator('body')).toHaveClass(/is-joined/);
    await ask(page, 'char:create', { name, raceId: 'humain', classId: 'guerrier', color: name === 'Ada' ? '#3b82f6' : '#22c55e', attributes: { force: 18, dexterite: 18, intelligence: 8, charisme: 8 } });
    return page;
  };
  const ada = await join('Ada', player), bob = await join('Bob', { viewport: { width: 900, height: 700 } });
  const slot = name => room().characters.find(hero => hero.name === name).slot;
  await ask(master, 'map:spawn_player_token', { slot: slot('Ada'), x: 575, y: 825 });
  await ask(master, 'map:spawn_player_token', { slot: slot('Bob'), x: 825, y: 475 });
  await ask(master, 'map:update_settings', { fogEnabled: false });
  await ask(master, 'campaign:update_settings', { settings: { vision: false, monsterHp: false } });
  const { tokens: [{ id: tokenId }] } = await ask(master, 'srd:place', { id, language: locale.slice(0, 2), x, y });
  Object.assign(token(tokenId), { x, y });
  await ask(master, 'monster:sheet', { tokenId });
  await ask(master, 'turn:roll_initiative');
  const order = [`player:${slot('Ada')}`, `player:${slot('Bob')}`, tokenId];
  room().map.turnSystem.turnOrder.sort((a, b) => order.indexOf(a.id) - order.indexOf(b.id));
  await ask(master, 'turn:set', { id: tokenId });
  const next = async (times = 1) => { for (let i = 0; i < times; i++) await ask(master, 'turn:next'); };
  for (const page of [master, ada]) await page.evaluate(() => { switchView('map'); showTable(false); mapCamera.zoom = innerWidth < 700 ? 0.45 : 0.8; mapCamera.x = innerWidth < 700 ? -120 : -60; mapCamera.y = innerWidth < 700 ? 60 : -140; requestMapRender(); });
  const hero = name => room().map.tokens.find(token => token.type === 'player' && token.name === name);
  return { master, ada, bob, problems, tokenId, next, hero, open };
}

const click = async (page, x, y) => { const point = await at(page, x, y); await page.mouse.click(point.x, point.y); };
/** Attaque jusqu'à obtenir ce résultat. */
async function strike(master, attack, target, wanted, tokenId) {
  for (let i = 0; i < 60; i++) {
    const count = blows().length;
    await master.locator(`#monster-panel [data-attack="${attack}"]`).click();
    await expect(master.locator('.monster-aim')).toBeVisible();
    await click(master, target.x, target.y);
    await expect(master.locator('.monster-aim')).toBeHidden();
    const hit = blows().length > count;
    if (hit === wanted) return;
    if (hit) await ask(master, 'monster:resolve', { blowId: blows().at(-1).id, lost: { [target.id]: 0 } });
  }
  throw new Error(`résultat jamais obtenu : ${tokenId}`);
}

test('un clic sur le monstre, un clic sur le héros : l’attaque part, puis le MJ règle les PV', async ({ browser }) => {
  const { master, ada, problems, tokenId, hero } = await fight(browser, 'ogre'), panel = master.locator('#monster-panel'), card = master.locator('.strike-card');
  await expect(panel).toBeHidden();
  await click(master, 675, 825);
  await expect(panel).toBeVisible();
  await expect(panel.locator('.boss-attack strong')).toHaveText([/Massue/, /Javeline/, /Piétinement/, /Coup dévastateur/]);
  await expect(panel).toContainText('Un héros au contact, Esquive contre 18, 2d8+4 contondants');
  expect(token(tokenId).x, 'cliquer ne déplace pas le monstre').toBe(675);
  await shot(master, 'fiche');
  await accessible(master);
  await panel.locator('[data-attack="greatclub"]').click();
  await expect(master.locator('.monster-aim')).toContainText('Cliquez sur le héros visé.');
  await expect(master.locator('.monster-aim select')).toHaveValue(hero('Ada').id);
  await shot(master, 'visee');
  await master.keyboard.press('Escape');
  await expect(master.locator('.monster-aim')).toBeHidden();
  await strike(master, 'greatclub', hero('Ada'), true, tokenId);
  await expect(card).toContainText('Ogre : Massue');
  await expect(card).toContainText(/(Touché|Coup critique), Esquive/);
  await master.waitForTimeout(1000);
  await shot(master, 'touche'); await shot(ada, 'touche-joueur');
  await expect(ada.locator('.strike-card')).toBeHidden();
  const { hp } = room().characters.find(({ name }) => name === 'Ada'), input = card.locator('input[type="number"]');
  expect(Number(await input.inputValue())).toBeGreaterThan(5);
  await accessible(master);
  await input.fill('3');
  await card.getByRole('button', { name: 'Appliquer' }).click();
  await expect.poll(() => room().characters.find(({ name }) => name === 'Ada').hp).toBe(hp - 3);
  await expect(card).toBeHidden();
  await strike(master, 'greatclub', hero('Ada'), false, tokenId);
  await master.waitForTimeout(1000);
  await shot(master, 'rate');
  await expect(card).toBeHidden();
  // Hors de portée : il faut le vouloir.
  await panel.locator('[data-attack="greatclub"]').click();
  await click(master, 825, 475);
  await expect(master.locator('.monster-aim')).toContainText('hors de portée');
  await master.locator('.monster-aim').getByRole('button', { name: 'Attaquer quand même' }).click();
  await expect(master.locator('.monster-aim')).toBeHidden();
  expect(problems).toEqual([]);
});

test('attaque chargée : un « ! » pour toute la table, puis elle part au tour du monstre', async ({ browser }) => {
  const { master, ada, problems, next, tokenId, hero } = await fight(browser, 'red-dragon-wyrmling');
  await click(master, 675, 825);
  await master.locator('[data-attack="fire_breath"]').click();
  const { x, y } = hero('Ada'), point = await at(master, x, y);
  await master.mouse.move(point.x, point.y);
  await expect(master.locator('.monster-aim')).toContainText('Dans la zone : Ada.');
  await shot(master, 'souffle-visee');
  await master.mouse.click(point.x, point.y);
  await expect.poll(() => room().map.charges?.length).toBe(1);
  await expect(master.locator('#monster-panel')).toContainText('Il charge : Souffle de feu');
  for (const page of [master, ada]) await expect.poll(() => page.evaluate(id => isCharging(id), tokenId)).toBe(true);
  expect(await ada.evaluate(() => JSON.stringify(tacticalMapState.charges))).not.toMatch(/Souffle|"dc"|attack/);
  await master.waitForTimeout(300);
  await shot(master, 'charge'); await shot(ada, 'charge-joueur');
  await next(2);
  expect(room().map.charges).toHaveLength(1);
  await next();
  await expect.poll(() => room().map.charges.length).toBe(0);
  await expect(master.locator('.strike-card')).toContainText('Souffle de feu');
  await master.waitForTimeout(600);
  await shot(master, 'souffle'); await shot(ada, 'souffle-joueur');
  await expect(master.locator('[data-attack="fire_breath"]')).toContainText('Se recharge.');
  expect(problems).toEqual([]);
});

test('un héros attaque : l’ennemi, sa CA et les PV à retirer sont prêts', async ({ browser }) => {
  const { master, ada, problems, tokenId } = await fight(browser, 'ogre'), card = master.locator('.strike-card'), ada1 = room().characters.find(({ name }) => name === 'Ada');
  ada1.values = { ...ada1.values, attaques: [{ name: 'Épée longue', roll: '1d20+5' }, { name: 'Épée longue, dégâts', roll: '1d8+3' }] };
  const { tokens: [{ id: wolf }] } = await ask(master, 'srd:place', { id: 'wolf', language: 'fr', x: 525, y: 675 });
  Object.assign(token(wolf), { x: 525, y: 675 });
  await ask(ada, 'dice:roll', { label: 'Ada, Épée longue', formula: '1d20+5' });
  await expect(card).toContainText(/contre CA|coup critique|raté/);
  const { result } = await ask(ada, 'dice:roll', { label: 'Ada, Épée longue, dégâts', formula: '1d8+3' });
  await expect(card.locator('input')).toHaveValue(String(result.total));
  await shot(master, 'heros');
  await click(master, 525, 675);
  await expect(card).toContainText('Loup');
  const before = [token(wolf).hp, token(tokenId).hp];
  await card.getByRole('button', { name: 'Appliquer' }).click();
  await expect.poll(() => token(wolf).hp).toBe(Math.max(0, before[0] - result.total));
  expect(token(tokenId).hp).toBe(before[1]);
  expect(problems).toEqual([]);
});

test('le nom de l’attaque passe sur la carte, plus grand quand elle est chargée', async ({ browser }) => {
  const { master, ada, bob, problems, tokenId, hero, next } = await fight(browser, 'ogre'), panel = master.locator('#monster-panel'), band = page => page.locator('.attack-banner');
  const ada1 = room().characters.find(({ name }) => name === 'Ada');
  ada1.values = { ...ada1.values, attaques: [{ name: 'Épée longue', roll: '1d20+5' }, { name: 'Épée longue, dégâts', roll: '1d8+3' }] };
  await bob.emulateMedia({ reducedMotion: 'reduce' });
  await bob.evaluate(() => { switchView('map'); showTable(false); });
  await ask(master, 'monster:attack', { tokenId, attackId: 'greatclub', language: 'fr', targetId: hero('Ada').id });
  await expect(band(ada)).toHaveText('OgreMassue');
  await expect(band(ada)).not.toHaveClass(/is-big/);
  await expect(band(bob)).toHaveClass(/is-still/);
  await expect(band(bob)).toHaveCSS('opacity', '1');
  await ada.waitForTimeout(300);
  await shot(master, 'nom'); await shot(ada, 'nom-joueur');
  // La bande laisse passer les clics.
  expect(await master.evaluate(() => { const box = document.querySelector('.attack-banner').getBoundingClientRect(); return document.elementFromPoint(box.left + 20, box.top + box.height / 2)?.id; })).toBe('tactical-map-canvas');
  await expect(band(ada)).toBeHidden();
  await expect(band(bob)).toBeHidden();
  // Un héros : son jet d'attaque la nomme, ses dégâts ne la répètent pas.
  await ask(ada, 'dice:roll', { label: 'Ada, Épée longue', formula: '1d20+5' });
  await expect(band(master)).toHaveText('AdaÉpée longue');
  await expect(band(master)).toBeHidden();
  await ask(ada, 'dice:roll', { label: 'Ada, Épée longue, dégâts', formula: '1d8+3' });
  await master.waitForTimeout(250);
  await expect(band(master)).toBeHidden();
  room().map.blows = [];
  await ada.waitForTimeout(2500); // les dés finissent de rouler
  await ask(master, 'monster:attack', { tokenId, attackId: 'devast', language: 'fr', targetId: hero('Ada').id });
  await master.waitForTimeout(250);
  await expect(band(ada)).toBeHidden();
  await next(3);
  await expect(band(ada)).toHaveClass(/is-big/);
  await expect(band(ada)).toContainText('Coup dévastateur');
  await ada.waitForTimeout(500);
  await shot(master, 'nom-charge'); await shot(ada, 'nom-charge-joueur'); await shot(bob, 'nom-charge-fige');
  await expect(band(ada)).toBeHidden();
  expect(problems).toEqual([]);
});

test('au téléphone et au clavier, en anglais', async ({ browser }) => {
  const { master, problems, tokenId, hero } = await fight(browser, 'winter-wolf', { gm: devices['Pixel 7'], locale: 'en-GB' }), panel = master.locator('#monster-panel');
  const tap = async (x, y) => { const point = await at(master, x, y); await master.touchscreen.tap(point.x, point.y); };
  await tap(675, 825);
  await expect(panel).toBeVisible();
  await expect(panel).toContainText('Bite');
  await shot(master, 'telephone');
  expect(await panel.innerText()).not.toMatch(/contre|héros|[éèà]/);
  await panel.locator('[data-attack="bite"]').tap();
  await expect(master.locator('.monster-aim')).toContainText('Touch the target hero.');
  await shot(master, 'telephone-visee');
  await tap(hero('Ada').x, hero('Ada').y);
  await expect(master.locator('.monster-aim')).toBeHidden();
  await master.waitForTimeout(900);
  await shot(master, 'telephone-coup');
  // Au clavier : flèches pour choisir, Entrée pour lancer.
  await master.evaluate(id => openMonster(id), tokenId);
  await panel.locator('[data-attack="bite"]').tap();
  await master.keyboard.press('ArrowRight');
  expect(await master.evaluate(() => monsterStatus().aim.targetId)).toBe(hero('Bob').id);
  await master.keyboard.press('ArrowRight');
  await master.keyboard.press('Enter');
  await expect(master.locator('.monster-aim')).toBeHidden();
  expect(problems).toEqual([]);
});

test('secrets au téléphone, monstre fait à la main, animations coupées', async ({ browser }) => {
  const { master, ada, problems, tokenId } = await fight(browser, 'ogre'), panel = master.locator('#monster-panel');
  const { token: { id } } = await ask(master, 'map:add_token', { token: { name: 'Chose', x: 575, y: 675, hp: 30, maxHp: 30, type: 'monster' } });
  await click(master, 575, 675);
  await expect(panel.locator('.boss-attack')).toHaveCount(4);
  await panel.getByLabel('Corps').selectOption('spider');
  await expect(panel).toContainText('Jet de toile');
  expect(token(id).fight.body).toBe('spider');
  await ada.evaluate(() => vttDisplay.set({ motion: 'off' }));
  await master.evaluate(([id]) => new Promise(done => socket.emit('monster:attack', { tokenId: id, attackId: 'greatclub', targetId: tacticalMapState.tokens.find(token => token.type === 'player' && token.name === 'Ada').id }, done)), [tokenId]);
  await ada.waitForTimeout(400);
  await shot(ada, 'immobile');
  expect(problems).toEqual([]);
});

test('composer une attaque, la lancer, la copier, la partager', async ({ browser }) => {
  const { master, ada, problems, tokenId, hero } = await fight(browser, 'ogre'), panel = master.locator('#monster-panel'), dialog = master.locator('dialog[open]').last();
  await click(master, 675, 825);
  await panel.getByRole('button', { name: 'Créer une attaque' }).click();
  await dialog.getByRole('button', { name: 'Enregistrer', exact: true }).click();
  await expect(dialog.locator('.dialog-status')).not.toBeEmpty();
  await dialog.getByLabel('Nom', { exact: true }).fill('Coup de marmite');
  await expect(dialog.getByLabel('Dégâts', { exact: true })).not.toHaveValue('');
  await expect(dialog).toContainText(/En moyenne, \d+ PV\./);
  await dialog.getByLabel('Animation').selectOption('slam');
  await dialog.getByLabel('Type').selectOption('bludgeoning');
  await dialog.getByRole('button', { name: 'Voir l’animation' }).click();
  await master.waitForTimeout(450);
  await shot(master, 'editeur');
  await accessible(master);
  expect(await master.evaluate(() => spellStatus().acts.length), 'l’essai ne touche pas la carte').toBe(0);
  await dialog.getByText('Garder et partager').click();
  await dialog.getByRole('button', { name: 'Ranger dans la bibliothèque' }).click();
  await expect(dialog.locator('.dialog-status')).toContainText('est dans votre bibliothèque');
  const [download] = await Promise.all([master.waitForEvent('download'), dialog.getByRole('button', { name: 'Enregistrer dans un fichier' }).click()]), file = path.join(directory, 'marmite.json');
  await download.saveAs(file);
  await dialog.locator('input[type="file"]').setInputFiles(file);
  await expect(dialog.locator('.dialog-status')).toContainText('Attaque importée');
  await expect(dialog.getByLabel('Nom', { exact: true })).toHaveValue('Coup de marmite');
  await dialog.getByRole('button', { name: 'Enregistrer', exact: true }).click();
  await expect(panel.locator('.boss-attack').first()).toContainText('Coup de marmite');
  await expect(panel).toContainText('à vous');
  await shot(master, 'fiche-a-vous');
  await accessible(master);
  const known = await ada.evaluate(() => JSON.stringify([tacticalMapState, sheetState()]));
  expect(known).not.toContain('marmite');
  await panel.locator('.boss-attack').first().click();
  const point = await at(master, 575, 825);
  await master.mouse.click(point.x, point.y);
  await expect.poll(() => ada.evaluate(() => spellStatus().acts.length)).toBe(1);
  // Copier une attaque officielle, puis la modifier et la supprimer.
  room().map.blows = [];
  await master.evaluate(id => window.openMonster(id), tokenId);
  await panel.getByRole('button', { name: /^Copier Massue/ }).click();
  await dialog.getByLabel('Nom', { exact: true }).fill('Grande massue');
  await dialog.getByRole('button', { name: 'Enregistrer', exact: true }).click();
  await panel.getByRole('button', { name: 'Modifier Grande massue' }).click();
  await dialog.getByLabel('Se charge un tour').check();
  await dialog.getByRole('button', { name: 'Enregistrer', exact: true }).click();
  await expect(panel.locator('.boss-attack', { hasText: 'Grande massue' })).toBeVisible();
  await panel.getByRole('button', { name: 'Modifier Grande massue' }).click();
  master.once('dialog', box => box.accept());
  await dialog.getByRole('button', { name: 'Supprimer' }).click();
  await expect(panel.locator('.boss-attack', { hasText: 'Grande massue' })).toHaveCount(0);
  expect(hero('Ada')).toBeTruthy();
  expect(problems).toEqual([]);
});
