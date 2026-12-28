'use strict';
const { test, expect } = require('@playwright/test');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const { createServer } = require('../../src/createServer');

const ask = (page, event, data = {}) => page.evaluate(([e, d]) => new Promise(resolve => socket.emit(e, d, resolve)), [event, data]);
const menu = async (page, name) => {
  await page.getByRole('button', { name: 'Campagne', exact: true }).click();
  await page.locator('#campaign-menu-items').getByRole('button', { name, exact: true }).click();
};
const shot = async (page, name) => { if (process.env.SHOTS) await page.screenshot({ path: path.join(process.env.SHOTS, `${name}.png`) }); };
const HERO = { raceId: 'humain', classId: 'guerrier', attributes: { force: 18, dexterite: 18, intelligence: 8, charisme: 8 } };

test('toute la table : co-MJ, observateur, plusieurs héros, écran et test de connexion', async ({ browser }) => {
  test.setTimeout(90000);
  const directory = await fs.mkdtemp(path.join(os.tmpdir(), 'foundry-roles-'));
  const origins = [];
  const app = await createServer({ dataDirectory: directory, allowedOrigins: origins });
  await new Promise(resolve => app.server.listen(0, '127.0.0.1', resolve));
  const url = `http://127.0.0.1:${app.server.address().port}`;
  origins.push(url);
  const problems = [], contexts = [];
  const watch = page => {
    page.on('pageerror', error => problems.push(error.message));
    page.on('console', message => { if (/Content Security Policy/i.test(message.text())) problems.push(message.text()); });
    return page;
  };
  const open = async (address = url) => {
    const context = await browser.newContext();
    contexts.push(context);
    const page = watch(await context.newPage());
    await page.goto(address);
    return page;
  };
  try {
    const gm = await open();
    await gm.fill('#roomId', 'tablée');
    await gm.fill('#username', 'MJ');
    await gm.check('#campaign-create');
    await gm.click('#btn-join');
    await expect(gm.locator('#view-map')).toBeVisible();

    /** Lien créé dans la fenêtre d'invitation, comme le ferait le MJ. */
    const invite = async (label, { keep = false } = {}) => {
      await menu(gm, 'Inviter');
      const dialog = gm.getByRole('dialog'), link = dialog.getByLabel('Lien d’invitation');
      await expect(link).toHaveValue(/#/);
      const first = await link.inputValue();
      if (label !== 'Un joueur') {
        await dialog.getByLabel('Pour').selectOption({ label });
        await expect(link).not.toHaveValue(first);
      }
      const value = await link.inputValue();
      if (!keep) await gm.keyboard.press('Escape');
      return value;
    };
    const enter = async (link, name) => {
      const page = await open(link);
      await page.fill('#username', name);
      await page.click('#btn-join');
      await expect(page.locator('#view-home')).toBeHidden();
      return page;
    };

    // --- Joueuse de deux héros
    const ada = await enter(await invite('Un joueur'), 'Ada');
    const first = (await ask(ada, 'char:create', { name: 'Ysolde', color: '#ef4444', ...HERO })).character;
    await expect(ada.locator('#view-map')).toBeVisible();
    await ada.click('#nav-tab-forge');
    await expect(ada.locator('#btn-forge-another')).toBeHidden();
    await menu(gm, 'Réglages');
    await gm.getByRole('checkbox', { name: 'Autoriser chaque joueur à créer plusieurs héros' }).check();
    await gm.keyboard.press('Escape');
    await ada.click('#nav-tab-forge');
    await ada.click('#btn-forge-another');
    await expect(ada.locator('#char-name-input')).toHaveValue('');
    await ada.fill('#char-name-input', 'Le loup');
    await ada.click('#btn-roll-stats');
    await expect(ada.locator('#attr-points-left')).toHaveText('0');
    await ada.click('#btn-forge-destiny');
    await expect(ada.locator('#view-map')).toBeVisible();
    expect(await ada.evaluate(() => [mySlots.length, getMyCharacter().name])).toEqual([2, 'Le loup']);
    const second = await ada.evaluate(() => myAssignedSlot);
    await ask(gm, 'map:spawn_player_token', { slot: first.slot, x: 325, y: 325 });
    await ask(gm, 'map:spawn_player_token', { slot: second, x: 625, y: 325 });
    await expect(ada.locator('.party-row.is-played')).toContainText('Le loup');
    await ada.getByRole('button', { name: 'Ysolde' }).click();
    await expect(ada.locator('.party-row.is-played')).toContainText('Ysolde');
    await shot(ada, 'deux-heros');
    // Elle déplace l'autre à la souris : il devient le héros joué.
    const at = (page, x, y) => page.evaluate(([wx, wy]) => { const r = mapCanvas.getBoundingClientRect(); return [r.left + mapCamera.x + wx * mapCamera.zoom, r.top + mapCamera.y + wy * mapCamera.zoom]; }, [x, y]);
    await ada.evaluate(() => { mapCamera.zoom = 1; mapCamera.x = 0; mapCamera.y = 0; requestMapRender(); });
    await ada.mouse.move(...await at(ada, 625, 325));
    await ada.mouse.down();
    await ada.mouse.move(...await at(ada, 675, 375), { steps: 4 });
    await ada.mouse.up();
    await expect.poll(() => app.services.roomManager.getRoom('tablée').map.tokens.find(t => t.slot === second).x).not.toBe(625);
    expect(await ada.evaluate(() => myAssignedSlot)).toBe(second);

    // Touche E : la porte la plus proche de son héros.
    const { wall: door } = await ask(gm, 'map:add_wall', { wall: { x1: 750, y1: 330, x2: 750, y2: 430, wallType: 'door' } });
    await expect.poll(() => ada.evaluate(() => tacticalMapState.walls.length)).toBe(1);
    await ada.keyboard.press('e');
    await expect.poll(() => app.services.roomManager.getRoom('tablée').map.walls.find(w => w.id === door.id).isOpen).toBe(true);

    // --- Observateur
    const eve = await enter(await invite('Un observateur, qui regarde et écrit'), 'Ève');
    await expect(eve.locator('#view-map')).toBeVisible();
    await expect(eve.locator('#nav-tab-forge')).toBeHidden();
    await expect(eve.locator('#quick-dice-bar')).toBeHidden();
    await expect.poll(() => eve.evaluate(() => tacticalMapState.tokens.length)).toBe(2);
    await eve.fill('#chat-input', 'Bonsoir à tous');
    await eve.click('#btn-chat-send');
    await expect(gm.locator('#table-log')).toContainText('Bonsoir à tous');
    await shot(eve, 'observateur');

    // --- Écran de table
    await ask(gm, 'note:add', { note: { x: 325, y: 225, text: 'Embuscade' } });
    const { token: orc } = await ask(gm, 'map:add_token', { token: { name: 'Orc', x: 475, y: 225, hp: 10, maxHp: 10 } });
    await expect(gm.locator('#btn-frame-screen')).toBeHidden();
    const tv = await open(await invite('Un écran de table'));
    await expect(tv.locator('#view-map')).toBeVisible();
    for (const id of ['.topbar', '.dock', '.rail', '.map-foot']) await expect(tv.locator(id)).toBeHidden();
    await expect.poll(() => tv.evaluate(() => tacticalMapState.tokens.length)).toBe(3);
    expect(await tv.evaluate(() => JSON.stringify([tacticalMapState, investigationState]).includes('Embuscade'))).toBe(false);
    expect(new URL(tv.url()).hash).not.toContain('invitation');
    await gm.evaluate(() => { mapCamera.zoom = 1; mapCamera.x = -200; mapCamera.y = -100; requestMapRender(); });
    await gm.locator('#btn-frame-screen').click();
    await expect.poll(() => tv.evaluate(() => {
      const r = mapCanvas.getBoundingClientRect();
      return Math.round((r.width / 2 - mapCamera.x) / mapCamera.zoom);
    })).toBe(await gm.evaluate(() => Math.round((mapCanvas.getBoundingClientRect().width / 2 - mapCamera.x) / mapCamera.zoom)));
    await ask(gm, 'turn:roll_initiative');
    await expect(tv.locator('.screen-strip strong')).toHaveText(await gm.locator('#turn-active-name').textContent());
    await expect(tv.locator('.screen-strip')).toContainText('ensuite');
    await shot(tv, 'ecran');
    await tv.reload(); // un redémarrage de la télévision suffit à la retrouver
    await expect(tv.locator('.screen-strip strong')).not.toBeEmpty();
    await ask(gm, 'turn:end_combat');
    await expect(tv.locator('.screen-strip strong')).toHaveText(await tv.evaluate(() => tacticalMapState.sceneName));
    // Le MJ ouvre aussi l'écran sur son ordinateur : cette fenêtre-là ne sait rien de plus.
    await menu(gm, 'Écran de table');
    const [popup] = await Promise.all([gm.waitForEvent('popup'), gm.getByRole('button', { name: 'Ouvrir sur cet ordinateur' }).click()]);
    watch(popup);
    await expect(popup.locator('#view-map')).toBeVisible();
    expect(await popup.evaluate(() => [CURRENT_ROLE, JSON.stringify(tacticalMapState).includes('Embuscade')])).toEqual(['screen', false]);
    await popup.close();
    await gm.keyboard.press('Escape');
    expect(await gm.evaluate(() => [CURRENT_ROLE, tacticalMapState.notes.length])).toEqual(['mj', 1]);

    // --- Co-MJ, puis retour
    await menu(gm, 'Participants');
    await shot(gm, 'participants');
    gm.once('dialog', dialog => dialog.accept());
    await gm.getByLabel('Rôle de Ève').selectOption('mj');
    await expect(eve.locator('body')).toHaveClass(/is-gm/);
    await expect.poll(() => eve.evaluate(() => tacticalMapState.notes?.length)).toBe(1);
    await menu(eve, 'Participants');
    await expect(eve.getByRole('button', { name: 'Retirer Ada' })).toBeVisible();
    await expect(eve.getByRole('button', { name: 'Retirer MJ' })).toHaveCount(0);
    await expect(eve.getByLabel('Rôle de Ada')).toHaveCount(0);
    await eve.keyboard.press('Escape');
    await gm.getByLabel('Rôle de Ève').selectOption('observer');
    await expect(eve.locator('body')).toHaveClass(/is-spectator/);
    await expect.poll(() => eve.evaluate(() => JSON.stringify(tacticalMapState).includes('Embuscade'))).toBe(false);
    // Suppression d'un héros
    gm.once('dialog', dialog => dialog.accept());
    await gm.getByRole('button', { name: 'Supprimer Le loup' }).click();
    await expect.poll(() => ada.evaluate(() => [mySlots.length, getMyCharacter()?.name])).toEqual([1, 'Ysolde']);
    await gm.keyboard.press('Escape');

    // --- Assistant de lien
    await invite('Un joueur', { keep: true });
    const verdict = gm.locator('.verdict');
    await gm.getByLabel('Autre adresse : tunnel ou nom de domaine').fill('https://table.exemple.fr');
    await gm.getByRole('button', { name: 'Tester', exact: true }).click();
    await expect(verdict).toContainText('ALLOWED_ORIGINS=https://table.exemple.fr');
    await shot(gm, 'lien');
    await gm.keyboard.press('Escape');

    // --- Test côté invité
    const guest = await open();
    await guest.getByRole('button', { name: 'Tester ma connexion' }).click();
    await expect(guest.getByRole('dialog')).toContainText('Tout fonctionne', { timeout: 15000 });
    await expect(guest.locator('.checks .is-ok')).toHaveCount(4);
    await shot(guest, 'connexion');
    await guest.keyboard.press('Escape');
    await guest.context().route(address => address.pathname === '/socket.io/', route => route.abort());
    await guest.context().routeWebSocket(/socket\.io/, socket => socket.close());
    await guest.reload();
    await guest.getByRole('button', { name: 'Tester ma connexion' }).click();
    await expect(guest.locator('.checks .is-error')).toContainText('/socket.io', { timeout: 20000 });
    await guest.keyboard.press('Escape');
    origins.length = 0;
    await guest.getByRole('button', { name: 'Tester ma connexion' }).click();
    await expect(guest.locator('.checks .is-error')).toContainText(`ajouter ${url} à ALLOWED_ORIGINS`);
    expect(orc.id && problems).toEqual([]);
  } finally {
    for (const context of contexts) await context.close();
    await app.close();
    await fs.rm(directory, { recursive: true, force: true });
  }
});

test('le MJ crée un héros et le confie à une joueuse', async ({ browser }) => {
  test.setTimeout(90000);
  const directory = await fs.mkdtemp(path.join(os.tmpdir(), 'foundry-heros-')), origins = [];
  const app = await createServer({ dataDirectory: directory, allowedOrigins: origins });
  await new Promise(resolve => app.server.listen(0, '127.0.0.1', resolve));
  const url = `http://127.0.0.1:${app.server.address().port}`;
  origins.push(url);
  const errors = [], contexts = [];
  const open = async (options) => {
    const context = await browser.newContext(options);
    contexts.push(context);
    const page = await context.newPage();
    page.on('pageerror', error => errors.push(error.message));
    return page;
  };
  try {
    const gm = await open();
    await gm.goto(url);
    await gm.fill('#roomId', 'héros du mj');
    await gm.fill('#username', 'MJ');
    await gm.check('#campaign-create');
    await gm.click('#btn-join');
    await expect(gm.locator('#view-map')).toBeVisible();
    const { code } = await ask(gm, 'room:invite', { as: 'player' });
    const ada = await open();
    await ada.goto(url);
    expect((await ada.evaluate(invitationCode => new Promise(done => socket.emit('room:join', { roomId: 'héros du mj', username: 'Ada', invitationCode }, done)), code)).success).toBe(true);
    await ada.reload();
    await ada.fill('#roomId', 'héros du mj');
    await ada.fill('#username', 'Ada');
    await ada.click('#btn-join');
    await expect(ada.locator('#view-create-char')).toBeVisible();
    await expect(ada.getByLabel('Confier à')).toBeHidden();

    // Un premier héros, sans joueur.
    await gm.click('#nav-tab-forge');
    await expect(gm.getByLabel('Confier à')).toHaveValue('');
    await gm.fill('#char-name-input', 'Orphée');
    await gm.click('#btn-roll-stats');
    await shot(gm, 'mj-cree-un-heros');
    await gm.click('#btn-forge-destiny');
    await expect(gm.locator('#toasts')).toContainText('Orphée est créé.');
    await expect(gm.locator('#characters-grid')).toContainText('Orphée');
    await expect(ada.locator('#view-create-char')).toBeVisible();
    expect(await gm.evaluate(() => [CURRENT_USER_NAME, mySlots.length])).toEqual(['MJ', 0]);

    // Le second, depuis l'onglet Équipe, pour Ada : sa table s'ouvre.
    await gm.click('#btn-team-new-hero');
    await expect(gm.locator('#char-name-input')).toBeFocused();
    await expect(gm.locator('#char-name-input')).toHaveValue('');
    await gm.fill('#char-name-input', 'Ysolde');
    await gm.getByLabel('Confier à').selectOption({ label: 'Ada' });
    await gm.click('#btn-roll-stats');
    await gm.click('#btn-forge-destiny');
    await expect(gm.locator('#toasts')).toContainText('Ysolde est créé et confié à Ada.');
    await expect(ada.locator('#view-map')).toBeVisible();
    expect(await ada.evaluate(() => getMyCharacter().name)).toBe('Ysolde');
    await shot(gm, 'mj-equipe');

    // Au téléphone, le bouton de l'onglet Équipe remplace l'onglet.
    await gm.setViewportSize({ width: 390, height: 844 });
    await expect(gm.locator('#nav-tab-forge')).toBeHidden();
    await expect(gm.locator('#btn-team-new-hero')).toBeVisible();
    await shot(gm, 'mj-equipe-telephone');
    await gm.click('#btn-team-new-hero');
    await shot(gm, 'mj-cree-un-heros-telephone');
    expect(errors).toEqual([]);
  } finally {
    for (const context of contexts) await context.close();
    await app.close();
    await fs.rm(directory, { recursive: true, force: true });
  }
});
