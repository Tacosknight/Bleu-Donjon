'use strict';
const { test, expect, devices } = require('@playwright/test');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const { createServer } = require('../../src/createServer');

let instance, directory, url;
const origins = [];
const shot = (page, name) => process.env.SHOTS && page.screenshot({ path: path.join(process.env.SHOTS, `${name}.png`) });
test.beforeAll(async () => {
  directory = await fs.mkdtemp(path.join(os.tmpdir(), 'foundry-touch-'));
  instance = await createServer({ dataDirectory: directory, allowedOrigins: origins });
  await new Promise(resolve => instance.server.listen(0, '127.0.0.1', resolve));
  url = `http://127.0.0.1:${instance.server.address().port}`;
  origins.push(url);
});
test.afterAll(async () => { if (instance) await instance.close(); if (directory) await fs.rm(directory, { recursive: true, force: true }); });

const room = name => instance.services.roomManager.getRoom(name);
const ask = (page, event, data = {}) => page.evaluate(([name, payload]) => new Promise(resolve => socket.emit(name, payload, resolve)), [event, data]);
const camera = page => page.evaluate(() => ({ ...mapCamera }));
/** Position à l'écran d'un point de la carte. */
const at = (page, x, y) => page.evaluate(([wx, wy]) => { const r = mapCanvas.getBoundingClientRect(); return { x: r.left + mapCamera.x + wx * mapCamera.zoom, y: r.top + mapCamera.y + wy * mapCamera.zoom }; }, [x, y]);
async function open(browser, problems, options) {
  const page = await (await browser.newContext(options)).newPage();
  page.on('pageerror', error => problems.push(error.message));
  await page.goto(url);
  return page;
}
async function host(browser, problems, name, options = { viewport: { width: 1280, height: 800 } }) {
  const gm = await open(browser, problems, options);
  await gm.locator('#roomId').fill(name);
  await gm.locator('#username').fill('MJ');
  await gm.locator('#campaign-create').check();
  await gm.locator('#btn-join').click();
  await expect(gm.locator('#view-map')).toBeVisible();
  return gm;
}
/** Vrais doigts : le navigateur produit lui-même les événements, comme sur un téléphone. */
async function fingers(page) {
  const cdp = await page.context().newCDPSession(page);
  const within = (promise, ms) => { let timer; return Promise.race([promise, new Promise(resolve => { timer = setTimeout(resolve, ms, 'sans réponse'); })]).finally(() => clearTimeout(timer)); };
  /** Un geste que le navigateur n'acquitte pas bloquerait le test sans rien dire : on le nomme. */
  const send = async (type, points) => {
    const answer = await within(cdp.send('Input.dispatchTouchEvent', { type, touchPoints: points.map((p, id) => ({ x: p.x, y: p.y, id })) }), 5000);
    if (answer !== 'sans réponse') return;
    const state = await within(page.evaluate(() => ({ dialog: document.querySelector('dialog[open]')?.textContent.slice(0, 40), dragged: Boolean(draggedToken) })), 3000);
    throw new Error(`${type} ${JSON.stringify(points)} sans réponse ; page : ${JSON.stringify(state)}`);
  };
  return {
    async slide(from, to, { lift = true } = {}) {
      await send('touchStart', [from]);
      for (let i = 1; i <= 8; i++) await send('touchMove', [{ x: from.x + (to.x - from.x) * i / 8, y: from.y + (to.y - from.y) * i / 8 }]);
      if (lift) await send('touchEnd', []);
    },
    async hold(point) { await send('touchStart', [point]); await page.waitForTimeout(650); await send('touchEnd', []); },
    async pinch(center, before, after) {
      const pair = spread => [{ x: center.x - spread, y: center.y }, { x: center.x + spread, y: center.y }];
      await send('touchStart', [pair(before)[0]]);
      await send('touchStart', pair(before));
      for (let i = 1; i <= 8; i++) await send('touchMove', pair(before + (after - before) * i / 8));
      await send('touchEnd', []);
    },
    send
  };
}

test('au doigt : rejoindre, lancer un dé, déplacer son pion, zoomer et lever la carte X', async ({ browser }) => {
  test.setTimeout(60000);
  const problems = [];
  const gm = await host(browser, problems, 'Doigts');
  const { defaultBrowserType: _phone, ...pixel } = devices['Pixel 7'];
  const phone = await open(browser, problems, pixel);
  const { code } = await ask(gm, 'room:invite');
  await phone.locator('#roomId').fill('Doigts');
  await phone.locator('#username').fill('Ada');
  await phone.locator('#campaign-invitation').fill(code);
  await phone.locator('#btn-join').tap();
  await phone.locator('#btn-roll-stats').tap();
  await expect(phone.locator('#attr-points-left')).toHaveText('0');
  await phone.locator('#char-name-input').fill('Ysolde');
  await phone.locator('#btn-forge-destiny').tap();
  await expect(phone.locator('#hud-no-token')).toBeVisible();

  // Le MJ pose les pions ; le panneau « Jeu » réunit le héros, les dés et le chat.
  const slot = room('Doigts').characters[0].slot;
  await ask(gm, 'map:spawn_player_token', { slot, x: 625, y: 425 });
  await expect(phone.locator('#hud-no-token')).toBeHidden();
  await phone.locator('#nav-tab-table').tap();
  await expect(phone.locator('#my-hero')).toContainText('Ysolde');
  await phone.locator('[data-quick-dice="1d6"]').tap();
  await expect(gm.locator('#table-log .roll')).toHaveCount(1);
  await expect(phone.locator('#table-log .roll')).toHaveCount(1);
  await expect(phone.locator('#dice-suspense-overlay')).toBeHidden({ timeout: 10000 });
  await shot(phone, 'telephone-jeu');

  // Un message arrivé pendant qu'on regarde la carte se signale sur l'onglet.
  await phone.getByRole('button', { name: 'Carte', exact: true }).tap();
  await ask(gm, 'chat:message', { text: 'Un bruit derrière la porte.' });
  await expect(phone.locator('#nav-tab-table')).toHaveAttribute('aria-label', 'Jeu, du nouveau');

  const hand = await fingers(phone);
  const token = () => room('Doigts').map.tokens.find(t => t.type === 'player');
  const start = { x: token().x, y: token().y };
  await expect.poll(() => camera(phone).then(c => c.zoom)).toBeGreaterThanOrEqual(0.8); // vue ouverte sur le héros
  await shot(phone, 'telephone-carte');

  // Glisser son pion.
  await hand.slide(await at(phone, start.x, start.y), await at(phone, start.x + 100, start.y));
  await expect.poll(() => Math.round(token().x - start.x)).toBe(100);

  // Un doigt à côté du pion déplace la vue, et rien d'autre.
  const moved = { x: token().x, y: token().y };
  let before = await camera(phone);
  const empty = await at(phone, moved.x, moved.y + 150);
  await hand.slide(empty, { x: empty.x - 60, y: empty.y - 40 });
  let after = await camera(phone);
  expect(Math.round(after.x - before.x)).toBe(-60);
  expect(Math.round(after.y - before.y)).toBe(-40);

  // Un second doigt posé pendant le glissement annule le déplacement et zoome.
  const grip = await at(phone, moved.x, moved.y);
  await hand.slide(grip, { x: grip.x + 50, y: grip.y }, { lift: false });
  await hand.send('touchStart', [{ x: grip.x + 50, y: grip.y }, { x: grip.x + 120, y: grip.y }]);
  await hand.send('touchEnd', []);
  await expect.poll(() => phone.evaluate(() => Boolean(draggedToken))).toBe(false);
  expect(await phone.evaluate(() => { const t = getMyPlayerToken(); return [t.x, t.y]; })).toEqual([moved.x, moved.y]);

  // Pincement : le point entre les doigts reste en place.
  before = await camera(phone);
  const center = { x: 200, y: 400 };
  const under = await phone.evaluate(({ x, y }) => screenToWorld(x, y), center);
  await hand.pinch(center, 50, 100);
  after = await camera(phone);
  expect(after.zoom / before.zoom).toBeCloseTo(2, 1);
  const kept = await at(phone, under.x, under.y);
  expect(Math.hypot(kept.x - center.x, kept.y - center.y)).toBeLessThan(3);
  expect([token().x, token().y]).toEqual([moved.x, moved.y]);

  // Appui long : signal visible de toute la table.
  await hand.hold(await at(phone, under.x, under.y));
  await expect.poll(() => gm.evaluate(() => activePings.length)).toBeGreaterThan(0);

  // Toucher un pion montre sa fiche brève.
  const seen = await at(phone, moved.x, moved.y);
  await phone.evaluate(() => centerCameraOnToken(getMyPlayerToken()));
  const mine = await at(phone, moved.x, moved.y);
  expect(seen).not.toEqual(mine);
  await phone.touchscreen.tap(mine.x, mine.y);
  await expect(phone.locator('#map-token-tooltip')).toContainText('Ysolde');

  // Carte X : toute la table est prévenue, sans nom nulle part.
  await phone.locator('#btn-safety').tap();
  await phone.getByRole('button', { name: 'Lever la carte' }).tap();
  for (const page of [gm, phone]) {
    await expect(page.getByRole('dialog', { name: 'La carte X est levée' })).toBeVisible();
    await expect(page.locator('dialog.is-safety')).not.toContainText(/Ada|Ysolde/);
    await page.getByRole('button', { name: 'Fermer' }).click();
  }
  expect(problems).toEqual([]);
});

test('MJ sur tablette : tracer un mur, déplacer une créature, appui long pour la modifier', async ({ browser }, info) => {
  let step = 'arrivée';
  const watchdog = setTimeout(() => console.error(`[tablette] figé à l’étape : ${step}`), info.timeout - 5000);
  const problems = [];
  const { defaultBrowserType: _tablet, ...ipad } = devices['iPad Mini landscape'];
  const gm = await host(browser, problems, 'Tablette', ipad);
  await ask(gm, 'map:add_token', { token: { name: 'Orc', type: 'monster', x: 300, y: 300, hp: 9, maxHp: 9 } });
  await gm.evaluate(() => { mapCamera.zoom = 1; mapCamera.x = 0; mapCamera.y = 0; requestMapRender(); });
  step = 'glisser le pion';
  const hand = await fingers(gm);
  const orc = () => room('Tablette').map.tokens.find(t => t.name === 'Orc');
  await hand.slide(await at(gm, 300, 300), await at(gm, 400, 350));
  await expect.poll(() => [Math.round(orc().x), Math.round(orc().y)]).toEqual([400, 350]);

  step = 'ouvrir le menu des murs';
  await gm.evaluate(() => {
    const log = window.touchLog = [], name = node => node.id || node.getAttribute?.('aria-label') || node.className?.baseVal || node.className || node.nodeName || 'window';
    const note = (type, target) => log.push(`${Math.round(performance.now())} ${type} ${name(target)}`);
    ['touchstart', 'touchend', 'touchcancel', 'pointerdown', 'pointerup', 'pointercancel', 'click', 'keydown', 'blur'].forEach(type => window.addEventListener(type, e => note(type, e.target), true));
    new MutationObserver(list => list.forEach(m => note(`classe « ${m.target.className} »`, m.target))).observe(document.getElementById('mj-wall-tools'), { attributes: true, attributeFilter: ['class'] });
  });
  await gm.getByRole('button', { name: 'Murs et portes' }).tap();
  step = 'choisir le mur';
  await gm.locator('#map-tool-wall').tap().catch(async error => {
    console.error(await gm.evaluate(() => JSON.stringify({ log: window.touchLog, menu: getComputedStyle(document.querySelector('#mj-wall-tools .menu')).display, width: innerWidth, height: innerHeight })));
    throw error;
  });
  step = 'tracer le mur';
  await hand.slide(await at(gm, 200, 450), await at(gm, 400, 450));
  await expect.poll(() => room('Tablette').map.walls.length).toBe(1);
  // Un pincement pendant un tracé ne laisse pas de mur.
  step = 'pincer';
  await hand.pinch({ x: 500, y: 400 }, 40, 80);
  step = 'après le pincement';
  await gm.waitForTimeout(200);
  expect(room('Tablette').map.walls.length).toBe(1);

  step = 'reprendre la sélection';
  await gm.locator('#map-tool-select').tap();
  step = 'appui long';
  await hand.hold(await at(gm, orc().x, orc().y));
  step = 'fenêtre du pion';
  await expect(gm.getByRole('dialog', { name: 'Modifier Orc' })).toBeVisible();
  clearTimeout(watchdog);
  await shot(gm, 'tablette-mj');
  expect(problems).toEqual([]);
});

test('au clavier : rejoindre, lancer un dé et déplacer son pion sans souris', async ({ browser }) => {
  test.setTimeout(60000);
  const problems = [];
  const gm = await host(browser, problems, 'Clavier');
  const page = await open(browser, problems, { viewport: { width: 1280, height: 800 } });
  const { code } = await ask(gm, 'room:invite');
  /** Avance avec Tab jusqu'à l'élément voulu, comme le ferait une personne. */
  const reach = async (selector, limit = 90) => {
    for (let i = 0; i < limit; i++) {
      if (await page.evaluate(s => document.activeElement?.matches(s), selector)) return;
      await page.keyboard.press('Tab');
    }
    throw new Error(`Inaccessible au clavier : ${selector}`);
  };
  await reach('#roomId'); await page.keyboard.type('Clavier');
  await reach('#username'); await page.keyboard.type('Ada');
  await reach('#campaign-invitation'); await page.keyboard.type(code);
  await page.keyboard.press('Enter');
  await expect(page.locator('#view-create-char')).toBeVisible();
  await reach('#char-name-input'); await page.keyboard.press('Control+A'); await page.keyboard.type('Ysolde');
  await reach('#btn-roll-stats'); await page.keyboard.press('Enter');
  await expect(page.locator('#attr-points-left')).toHaveText('0');
  await reach('#btn-forge-destiny'); await page.keyboard.press('Enter');
  await expect(page.locator('#view-map')).toBeVisible();
  await reach('[data-quick-dice="1d20"]'); await page.keyboard.press('Enter');
  await expect(gm.locator('#table-log .roll')).toHaveCount(1);
  await expect(page.locator('#announcer')).toContainText('Ada : 1d20, résultat');
  await expect(page.locator('#dice-suspense-overlay')).toBeHidden({ timeout: 10000 });

  await ask(gm, 'map:spawn_player_token', { slot: room('Clavier').characters[0].slot, x: 625, y: 425 });
  await ask(gm, 'map:add_token', { token: { name: 'Orc', type: 'monster', x: 775, y: 425, hp: 9, maxHp: 9 } });
  await ask(gm, 'map:add_wall', { wall: { x1: 650, y1: 300, x2: 650, y2: 600, wallType: 'window' } });
  const token = () => room('Clavier').map.tokens.find(t => t.type === 'player');
  const start = { x: token().x, y: token().y };

  // La liste dit ce que montre la carte, et mène au pion.
  await reach('#btn-token-list'); await page.keyboard.press('Enter');
  const list = page.getByRole('dialog', { name: 'Pions et objets visibles' });
  await expect(list).toContainText(/OrcCréature, 9 PV sur 9, à [\d.]+ m, à l’est/);
  await list.getByRole('button', { name: 'Déplacer Ysolde avec les flèches' }).press('Enter');
  await expect(page.locator('#tactical-map-canvas')).toBeFocused();
  await page.keyboard.press('ArrowDown');
  await expect.poll(() => token().y - start.y).toBe(50);
  await expect(page.locator('#announcer')).toContainText('Ysolde, colonne');
  await page.keyboard.press('ArrowRight');
  await expect(page.locator('#toasts')).toContainText('Mur infranchissable');
  expect(token().x).toBe(start.x);

  // Fenêtre : le clavier y entre, et Échap rend la main au bouton d'origine.
  await page.locator('#btn-open-conditions-modal').press('Enter');
  await expect(page.locator('.shell')).toHaveJSProperty('inert', true);
  expect(await page.evaluate(() => Boolean(document.activeElement.closest('.modal')))).toBe(true);
  await page.keyboard.press('Escape');
  await expect(page.locator('#btn-open-conditions-modal')).toBeFocused();

  // Texte agrandi et contraste : gardés après rechargement.
  await page.locator('.topbar [data-open-display]').press('Enter');
  await page.getByLabel('Taille du texte').selectOption('huge');
  await page.getByLabel('Contraste').selectOption('more');
  await page.reload();
  expect(await page.evaluate(() => [getComputedStyle(document.documentElement).fontSize, document.documentElement.classList.contains('more-contrast')])).toEqual(['20.8px', true]);
  expect(problems).toEqual([]);
});
