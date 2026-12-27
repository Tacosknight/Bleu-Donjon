'use strict';
const { test, expect } = require('@playwright/test');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const { createServer } = require('../../src/createServer');

const ask = (page, event, data = {}) => page.evaluate(([e, d]) => new Promise(resolve => socket.emit(e, d, resolve)), [event, data]);
const known = (page, x, y) => page.evaluate(([px, py]) => FogMask.isKnown(tacticalMapState.fog.tiles, px, py), [x, y]);

test('table fluide : glissement en direct, brouillard manuel, conflits et latence', async ({ browser }) => {
  test.setTimeout(60000);
  const directory = await fs.mkdtemp(path.join(os.tmpdir(), 'foundry-fluid-'));
  const origins = [];
  const app = await createServer({ dataDirectory: directory, allowedOrigins: origins, latency: { interval: 300 } });
  await new Promise(resolve => app.server.listen(0, '127.0.0.1', resolve));
  const url = `http://127.0.0.1:${app.server.address().port}`;
  origins.push(url);
  const errors = [];
  const contexts = [];
  try {
    const open = async () => {
      const context = await browser.newContext();
      contexts.push(context);
      const page = await context.newPage();
      page.on('pageerror', error => errors.push(error.message));
      await page.goto(url);
      return page;
    };
    const gm = await open();
    await gm.fill('#roomId', 'fluide');
    await gm.fill('#username', 'MJ');
    await gm.check('#campaign-create');
    await gm.click('#btn-join');
    await expect(gm.locator('#view-map')).toBeVisible();
    const { code } = await ask(gm, 'room:invite');
    const ada = await open();
    await ada.fill('#roomId', 'fluide');
    await ada.fill('#username', 'Ada');
    await ada.fill('#campaign-invitation', code);
    await ada.click('#btn-join');
    await expect(ada.locator('#btn-roll-stats')).toBeVisible();
    const created = await ask(ada, 'char:create', { name: 'Ada', raceId: 'humain', classId: 'guerrier', attributes: { force: 18, dexterite: 18, intelligence: 8, charisme: 8 } });
    expect(created.success).toBe(true);
    await ask(gm, 'map:spawn_player_token', { slot: created.character.slot, x: 300, y: 300 });
    const { token: orc } = await ask(gm, 'map:add_token', { token: { name: 'Orc', x: 500, y: 300, hp: 10, maxHp: 10 } });
    for (const page of [gm, ada]) await page.evaluate(() => { switchView('map'); mapCamera.zoom = 1; mapCamera.x = 0; mapCamera.y = 0; cameraInitialized = true; ownTokenFocused = true; requestMapRender(); });
    await expect.poll(() => ada.evaluate(() => tacticalMapState.tokens.length)).toBe(2);
    const at = (x, y) => gm.evaluate(([wx, wy]) => { const r = mapCanvas.getBoundingClientRect(); return [r.left + wx, r.top + wy]; }, [x, y]);

    // Ada suit le pion pendant que le MJ le glisse ; il n'arrive qu'au lâcher.
    await gm.mouse.move(...await at(500, 300));
    await gm.mouse.down();
    await gm.mouse.move(...await at(520, 340), { steps: 3 });
    await gm.waitForTimeout(80);
    await gm.mouse.move(...await at(560, 420), { steps: 3 });
    await expect.poll(() => ada.evaluate(id => liveDrags.get(id)?.y > 300, orc.id)).toBe(true);
    expect(await ada.evaluate(id => tacticalMapState.tokens.find(t => t.id === id).x, orc.id)).toBe(500);
    // Une mise à jour reçue pendant le glissement ne le fait pas sauter.
    await ask(ada, 'draw:stroke', { stroke: { points: [{ x: 10, y: 10 }, { x: 40, y: 40 }], color: '#ffffff', width: 3 } });
    expect(await gm.evaluate(() => draggedToken && Math.round(draggedToken.y))).toBe(420);
    await gm.mouse.up();
    await expect.poll(() => ada.evaluate(id => { const t = tacticalMapState.tokens.find(x => x.id === id); return [t.x, t.y, liveDrags.size]; }, orc.id)).toEqual([560, 420, 0]);

    // Ada voit la règle du MJ jusqu'à sa dernière position, puis plus rien.
    const measured = () => ada.evaluate(() => [...remoteMeasurements.values()].map(m => [m.sender, Math.round(m.startX), Math.round(m.currentX)]));
    await gm.evaluate(() => setMapTool('measure'));
    await gm.mouse.move(...await at(350, 300)); await gm.mouse.down(); await gm.mouse.move(...await at(450, 300), { steps: 6 });
    await expect.poll(measured).toEqual([['MJ', 350, 450]]);
    await gm.mouse.up();
    await expect.poll(measured).toEqual([]);
    await gm.evaluate(() => setMapTool('select'));

    // Brouillard : masquer un rectangle puis révéler un polygone, avec les outils du menu.
    await expect.poll(() => known(ada, 200, 200)).toBe(true);
    await gm.click('#mj-fog-tools .tool-trigger');
    await gm.getByRole('button', { name: 'Masquer', exact: true }).click();
    await gm.click('#map-tool-fog-rect');
    await expect(gm.locator('#hud-fog-drawing-notice')).toContainText('masquer');
    await gm.mouse.move(...await at(100, 450)); await gm.mouse.down(); await gm.mouse.move(...await at(700, 700), { steps: 4 }); await gm.mouse.up();
    await expect.poll(() => known(ada, 400, 600)).toBe(false);
    expect(await known(ada, 200, 200)).toBe(true);
    await gm.keyboard.press('j');
    await gm.click('#mj-fog-tools .tool-trigger');
    await gm.click('#map-tool-fog-poly');
    await expect(gm.locator('#hud-fog-drawing-notice')).toContainText('révéler');
    for (const point of [[200, 500], [400, 500], [600, 480], [400, 680]]) await gm.mouse.click(...await at(...point));
    await gm.keyboard.press('Backspace');
    await gm.mouse.click(...await at(300, 680));
    await gm.keyboard.press('Enter');
    await expect.poll(() => known(ada, 320, 580)).toBe(true);
    expect(await known(ada, 650, 680)).toBe(false);
    await gm.mouse.click(...await at(200, 500));
    await gm.keyboard.press('Escape');
    expect(await gm.evaluate(() => fogDrawState.points.length)).toBe(0);
    await gm.evaluate(() => setMapTool('select'));

    // Sans changement, l'image suivante ne recalcule ni vision ni brouillard.
    const work = await ada.evaluate(() => {
      renderTacticalMap();
      let polygons = 0, composed = fogSignature;
      const original = computeVisibilityPolygon;
      computeVisibilityPolygon = (...args) => { polygons++; return original(...args); };
      for (let i = 0; i < 10; i++) renderTacticalMap();
      computeVisibilityPolygon = original;
      return [polygons, composed === fogSignature];
    });
    expect(work).toEqual([0, true]);

    // Les PV ont changé pendant que la fenêtre était ouverte : prévenir plutôt qu'écraser.
    await gm.evaluate(id => openTokenEditor(id), orc.id);
    const box = gm.getByRole('dialog');
    await ask(gm, 'map:update_token', { tokenId: orc.id, fields: { hp: 3 } });
    await box.getByLabel('PV actuels').fill('9');
    await box.getByRole('button', { name: 'Enregistrer' }).click();
    await expect(box.getByRole('status')).toContainText('PV : 10 → 3');
    const hp = () => app.services.roomManager.getRoom('fluide').map.tokens.find(t => t.id === orc.id).hp;
    expect(hp()).toBe(3);
    await box.getByRole('button', { name: 'Enregistrer' }).click();
    await expect(box).toBeHidden();
    expect(hp()).toBe(9);

    await expect(gm.locator('#latency-list')).toContainText(/Ada \d+ ms/);
    await expect(ada.locator('#latency-list')).toBeEmpty();
    // Rien de ce que le client affiche ne s'est écarté de l'état du serveur.
    for (const page of [gm, ada]) expect(await page.evaluate(() => JSON.stringify(tacticalMapState.fog) === JSON.stringify(campaignMirror.map.fog) && tacticalMapState.tokens.length === campaignMirror.map.tokens.length)).toBe(true);
    if (process.env.SHOTS) {
      await gm.screenshot({ path: `${process.env.SHOTS}/fluid-mj.png` });
      await gm.click('#mj-fog-tools .tool-trigger');
      await gm.screenshot({ path: `${process.env.SHOTS}/fluid-menu.png` });
      await ada.screenshot({ path: `${process.env.SHOTS}/fluid-ada.png` });
    }
    expect(errors).toEqual([]);
  } finally {
    await Promise.all(contexts.map(c => c.close()));
    await app.close();
    await fs.rm(directory, { recursive: true, force: true });
  }
});
