'use strict';
const { test, expect } = require('@playwright/test');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const sharp = require('sharp');
const { createServer } = require('../../src/createServer');
const uvtt = require('../support/uvtt');

const ask = (page, event, data = {}) => page.evaluate(([e, d]) => new Promise(resolve => socket.emit(e, d, resolve)), [event, data]);
const SHOTS = process.env.SHOTS; // captures facultatives, pour relire l'interface

/** Plan de salle dessiné : cases de 70 px, première ligne à 20 px du bord. */
async function drawnMap() {
  const lines = Array.from({ length: 20 }, (_, i) => `<path d="M${20 + i * 70} 0V900M0 ${20 + i * 70}H1300" stroke="#5b4c3a" stroke-width="2"/>`).join('');
  return sharp(Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="1300" height="900"><rect width="1300" height="900" fill="#b8a888"/><rect x="160" y="160" width="770" height="490" fill="#d9ccb0"/>${lines}</svg>`)).png().toBuffer();
}

test('carte prête : import, calage, aimantation, fenêtre, lumière, départ et annulation', async ({ browser }) => {
  test.setTimeout(60000);
  const directory = await fs.mkdtemp(path.join(os.tmpdir(), 'foundry-maps-'));
  const origins = [], errors = [];
  const app = await createServer({ dataDirectory: directory, allowedOrigins: origins });
  await new Promise(resolve => app.server.listen(0, '127.0.0.1', resolve));
  const url = `http://127.0.0.1:${app.server.address().port}`;
  origins.push(url);
  const context = await browser.newContext();
  try {
    const gm = await context.newPage();
    gm.on('pageerror', error => errors.push(error.message));
    const shot = name => SHOTS && gm.screenshot({ path: path.join(SHOTS, `${name}.png`) });
    await gm.goto(url);
    await gm.fill('#roomId', 'cartes');
    await gm.fill('#username', 'MJ');
    await gm.check('#campaign-create');
    await gm.click('#btn-join');
    await expect(gm.locator('#view-map')).toBeVisible();
    const scene = () => app.services.roomManager.getRoom('cartes').map;
    const at = (x, y) => gm.evaluate(([wx, wy]) => { const r = mapCanvas.getBoundingClientRect(); return [r.left + mapCamera.x + wx * mapCamera.zoom, r.top + mapCamera.y + wy * mapCamera.zoom]; }, [x, y]);
    const drag = async (from, to, key) => {
      await gm.mouse.move(...await at(...from)); await gm.mouse.down();
      if (key) await gm.keyboard.down(key);
      await gm.mouse.move(...await at(...to), { steps: 5 }); await gm.mouse.up();
      if (key) await gm.keyboard.up(key);
    };
    const menu = async id => { await gm.click(`#${id} .tool-trigger`); await expect(gm.locator(`#${id} .menu`)).toBeVisible(); };

    // Import par le menu, puis ouverture de la scène préparée.
    await menu('mj-scene-tools');
    await shot('menu-scenes');
    await gm.click('#btn-import-map');
    const dialog = gm.locator('dialog[open]');
    await dialog.locator('input[type=file]').setInputFiles({ name: 'crypte_nord.dd2vtt', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(await uvtt())) });
    await expect(dialog.getByLabel('Nom de la scène')).toHaveValue('crypte nord');
    await shot('import');
    await dialog.getByRole('button', { name: 'Importer', exact: true }).click();
    await expect(dialog).toContainText('8 × 6 cases, 5 murs, 2 portes, 1 lumière');
    await shot('import-fait');
    await dialog.getByRole('button', { name: 'Ouvrir la scène' }).click();
    await expect(gm.locator('#hud-scene-name')).toHaveText('crypte nord');
    await expect.poll(() => gm.evaluate(() => { const { w, h } = getMapWorldDimensions(); return [w, h]; })).toEqual([400, 300]);
    await expect.poll(() => gm.evaluate(() => cameraInitialized)).toBe(true);
    await shot('importee');

    // Une image ordinaire : trois cases encadrées suffisent à caler la grille.
    await gm.evaluate(async base64 => {
      const body = new FormData();
      body.append('file', new Blob([Uint8Array.from(atob(base64), c => c.charCodeAt(0))], { type: 'image/png' }), 'plan.png');
      const { url: image } = await (await fetch('/api/upload?roomId=cartes', { method: 'POST', body })).json();
      const { scene: created } = await new Promise(resolve => socket.emit('scene:create', { scene: { name: 'Plan', backgroundUrl: image, fogEnabled: false } }, resolve));
      await new Promise(resolve => socket.emit('scene:switch', { sceneId: created.id }, resolve));
    }, (await drawnMap()).toString('base64'));
    await expect.poll(() => gm.evaluate(() => bgImage?.naturalWidth)).toBe(1300);
    await ask(gm, 'map:add_wall', { wall: { x1: 160, y1: 160, x2: 930, y2: 160 } });
    await menu('mj-scene-tools');
    await gm.click('#btn-scene-setup');
    await shot('reglages');
    await dialog.getByRole('button', { name: 'Encadrer sur la carte' }).click();
    await expect(gm.locator('#hud-measure-notice')).toContainText('Tracez un carré');
    await gm.mouse.move(...await at(230, 230)); await gm.mouse.down(); await gm.mouse.move(...await at(440, 440), { steps: 4 });
    await shot('encadrer');
    await gm.mouse.up();
    const size = Number(await dialog.getByLabel('Taille d’une case').inputValue());
    expect(Math.abs(size - 70)).toBeLessThan(1);
    // Le MJ affine à la main ; une valeur fausse est refusée sans rien changer.
    await dialog.getByLabel('Taille d’une case').fill('0');
    await dialog.getByRole('button', { name: 'Enregistrer' }).click();
    await expect(dialog.locator('.dialog-status')).toContainText('valeur invalide');
    await dialog.getByLabel('Taille d’une case').fill('70');
    await dialog.getByLabel('Première ligne verticale').fill('20');
    await dialog.getByLabel('Première ligne horizontale').fill('20');
    await dialog.getByLabel('Aimanter pions et murs').check();
    await shot('calage');
    await dialog.getByRole('button', { name: 'Enregistrer' }).click();
    await expect(dialog).toHaveCount(0);
    expect(scene().grid).toMatchObject({ show: true, snap: true });
    // Le mur suivait une ligne de l'image : il tombe maintenant sur une ligne de la grille.
    expect([scene().walls[0].x1 % 50, scene().walls[0].y1 % 50, scene().walls[0].x2 - scene().walls[0].x1]).toEqual([0, 0, 550]);

    // La carte se recentre à l'image suivante : viser avant tomberait à côté du pion.
    await gm.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));

    // Aimantation du pion, sauf avec Alt.
    const { token } = await ask(gm, 'map:add_token', { token: { name: 'Orc', x: 325, y: 325 } });
    await expect.poll(() => gm.evaluate(() => tacticalMapState.tokens.length)).toBe(1);
    const position = () => { const t = scene().tokens.find(x => x.id === token.id); return [t.x, t.y]; };
    await drag([325, 325], [462, 391]);
    await expect.poll(position).toEqual([475, 375]);
    await drag([475, 375], [440, 420], 'Alt');
    await expect.poll(async () => position().map(v => Math.round(v % 50 === 25 ? -1 : v / 10))).toEqual([44, 42]);

    // Un joueur n'est jamais aimanté au-delà de sa vitesse, ni à travers un mur.
    const landings = await gm.evaluate(() => {
      const { walls } = tacticalMapState, start = { x: 325, y: 625 }, token = { type: 'player', size: 40, ...start };
      CURRENT_ROLE = 'joueur';
      try {
        const free = tokenLanding(token, start, 401, 640);
        const far = tokenLanding(token, start, 325 + 212, 625 + 212);
        tacticalMapState.walls = [{ x1: 400, y1: 500, x2: 400, y2: 800, blocksMovement: true }];
        const near = tokenLanding(token, start, 379, 625);
        return { free, near, far, reach: mapDistance(start, far), speed: getTokenSpeed(token, [start, far]).standardPx };
      } finally { CURRENT_ROLE = 'mj'; tacticalMapState.walls = walls; }
    });
    expect(landings.free).toEqual({ x: 425, y: 625 });
    expect(landings.near).toEqual({ x: 375, y: 625 });
    expect([landings.far.x % 50, landings.far.y % 50]).toEqual([25, 25]);
    expect(landings.reach).toBeLessThanOrEqual(landings.speed);

    // La règle suit la souris sans erreur ; elle est vérifiée avec les autres erreurs en fin de test.
    await gm.keyboard.press('m');
    await drag([325, 625], [475, 625]);
    await gm.keyboard.press('v');

    // Fenêtre aimantée, lumière réglée, puis tout s'annule au clavier.
    await gm.keyboard.press('Shift+W');
    await drag([612, 303], [608, 447]);
    await expect.poll(() => scene().walls.at(-1)).toMatchObject({ wallType: 'window', x1: 600, y1: 300, x2: 600, y2: 450, blocksLight: false });
    await gm.keyboard.press('l');
    await gm.mouse.click(...await at(700, 350));
    await expect.poll(() => scene().lights.length).toBe(1);
    await expect.poll(() => gm.evaluate(() => tacticalMapState.lights.length)).toBe(1);
    await gm.keyboard.press('v');
    await gm.mouse.click(...await at(700, 350), { button: 'right' });
    await dialog.getByLabel('Portée (m)').fill('6');
    await shot('lumiere');
    await dialog.getByRole('button', { name: 'Enregistrer' }).click();
    await expect.poll(() => scene().lights[0].radius).toBe(200);
    await expect(dialog).toHaveCount(0); // Ctrl + Z est ignoré tant qu'une fenêtre est ouverte
    await shot('scene-calee');
    await gm.keyboard.press('Control+z');
    await expect.poll(() => scene().lights[0].radius).toBe(400);
    await expect(gm.locator('#toasts')).toContainText('Annulé : réglage de la lumière');
    await gm.keyboard.press('Control+z');
    await expect.poll(() => scene().lights.length).toBe(0);
    await gm.keyboard.press('Control+z');
    await expect.poll(() => scene().walls.length).toBe(1);
    await expect.poll(() => gm.evaluate(() => tacticalMapState.walls.length)).toBe(1);

    // Vue de départ : retrouvée en rouvrant la page.
    await gm.evaluate(() => { mapCamera.zoom = 1.5; centerCameraOnToken({ x: 500, y: 350 }); });
    await menu('mj-scene-tools');
    await gm.click('#btn-scene-setup');
    await dialog.getByRole('button', { name: 'Utiliser la vue actuelle' }).click();
    await expect(dialog).toContainText('s’ouvre sur la vue enregistrée');
    await dialog.getByRole('button', { name: 'Fermer' }).click();
    expect(scene().start).toMatchObject({ x: 500, y: 350, zoom: 1.5 });
    await gm.evaluate(() => { mapCamera.zoom = 0.3; mapCamera.x = 0; openSceneView(); });
    expect(await gm.evaluate(() => mapCamera.zoom)).toBe(1.5);
    expect(errors).toEqual([]);
  } finally {
    await context.close();
    await app.close();
    await fs.rm(directory, { recursive: true, force: true });
  }
});
