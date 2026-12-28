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
  directory = await fs.mkdtemp(path.join(os.tmpdir(), 'bleu-donjon-boss-'));
  instance = await createServer({ dataDirectory: directory, allowedOrigins: [], allowLan: true });
  await new Promise(resolve => instance.server.listen(0, '127.0.0.1', resolve));
  url = `http://127.0.0.1:${instance.server.address().port}`;
});
test.afterEach(async () => { for (const context of contexts.splice(0)) await context.close(); await instance.close(); await fs.rm(directory, { recursive: true, force: true }); });

const shot = (page, name) => process.env.SHOTS && page.screenshot({ path: path.join(process.env.SHOTS, `boss-${name}.png`) });
const room = () => instance.services.roomManager.getRoom('Crypte');
const boss = () => room().map.bosses[0];
const bossToken = () => room().map.tokens.find(token => token.id === boss().tokenId);
const ask = async (page, event, data = {}) => { const answer = await page.evaluate(([event, data]) => new Promise(resolve => socket.emit(event, { roomId: CURRENT_ROOM, ...data }, resolve)), [event, data]); expect(answer.success, `${event} : ${answer.error}`).toBe(true); return answer; };
const at = (page, x, y) => page.evaluate(([wx, wy]) => { const r = mapCanvas.getBoundingClientRect(); return { x: r.left + mapCamera.x + wx * mapCamera.zoom, y: r.top + mapCamera.y + wy * mapCamera.zoom }; }, [x, y]);
async function accessible(page) {
  await page.evaluate(axe.source);
  const { violations } = await page.evaluate(() => axe.run(document.querySelector('dialog[open]') || document, { runOnly: ['wcag2a', 'wcag2aa', 'wcag21aa'] }));
  expect(violations.map(({ id, nodes }) => [id, nodes.map(node => node.target.join(' ')).slice(0, 4)])).toEqual([]);
}
/** Table : un MJ, deux héros joués par Ada et Bob, un combat lancé dont le boss a le tour. */
async function fight(browser, key, { gm = {}, player = devices['Pixel 7'], locale = 'fr-FR', x = 825, y = 825 } = {}) {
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
  const { bossId, tokenId } = await ask(master, 'boss:place', { key, x, y });
  await ask(master, 'turn:roll_initiative');
  const order = [`player:${slot('Ada')}`, `player:${slot('Bob')}`, tokenId];
  room().map.turnSystem.turnOrder.sort((a, b) => order.indexOf(a.id) - order.indexOf(b.id));
  await ask(master, 'turn:set', { id: tokenId });
  const next = async (times = 1) => { for (let i = 0; i < times; i++) await ask(master, 'turn:next'); };
  await expect(ada.locator('.boss-bar')).toBeAttached();
  for (const page of [master, ada]) await page.evaluate(() => { switchView('map'); showTable(false); mapCamera.zoom = innerWidth < 700 ? 0.45 : 0.8; mapCamera.x = innerWidth < 700 ? -120 : -60; mapCamera.y = innerWidth < 700 ? 60 : -140; requestMapRender(); });
  const hero = name => room().map.tokens.find(token => token.type === 'player' && token.name === name);
  return { master, ada, bob, problems, bossId, tokenId, next, hero, open };
}

test('Brasecime : catalogue, annonce, résolution, phase 2 et fournaise', async ({ browser }) => {
  const { master, ada, problems, next, hero, bossId } = await fight(browser, 'brasecime');
  const panel = master.locator('#boss-panel'), bar = master.locator('.boss-bar');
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
  await expect(panel.locator('.boss-result')).toContainText('DD 15');
  await panel.getByRole('button', { name: 'Appliquer les dégâts' }).click();
  await expect(panel).toContainText('Choisissez un résultat');
  await panel.getByRole('radio', { name: 'Réussi' }).check({ force: true });
  await shot(master, 'resolution');
  await accessible(master);
  const before = room().characters.find(({ name }) => name === 'Ada').hp, { damage } = boss().result;
  await panel.getByRole('button', { name: 'Appliquer les dégâts' }).click();
  await expect.poll(() => room().characters.find(({ name }) => name === 'Ada').hp).toBe(before - Math.floor(damage / 2));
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
  await expect(panel.locator('.boss-result')).toContainText('au total');
  await panel.getByRole('button', { name: 'Ne rien appliquer' }).click();
  await expect(panel.locator('.boss-result')).toHaveCount(0);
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
    if (boss().result) await ask(master, 'boss:resolve', { bossId, outcomes: Object.fromEntries(boss().result.rows.map(row => [row.tokenId, 'none'])) });
    await next(3);
  }
  expect(problems).toEqual([]);
});
