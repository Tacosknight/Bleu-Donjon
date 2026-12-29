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
  directory = await fs.mkdtemp(path.join(os.tmpdir(), 'bleu-donjon-rooms-'));
  instance = await createServer({ dataDirectory: directory, allowedOrigins: [], allowLan: true });
  await new Promise(resolve => instance.server.listen(0, '127.0.0.1', resolve));
  url = `http://127.0.0.1:${instance.server.address().port}`;
});
test.afterEach(async () => { for (const context of contexts.splice(0)) await context.close(); await instance.close(); await fs.rm(directory, { recursive: true, force: true }); });

const shot = (page, name) => process.env.SHOTS && page.screenshot({ path: path.join(process.env.SHOTS, `rooms-${name}.png`) });
const room = () => instance.services.roomManager.getRoom('Crypte');
const at = (page, x, y) => page.evaluate(([wx, wy]) => { const r = mapCanvas.getBoundingClientRect(); return { x: r.left + mapCamera.x + wx * mapCamera.zoom, y: r.top + mapCamera.y + wy * mapCamera.zoom }; }, [x, y]);
async function accessible(page) {
  await page.evaluate(axe.source);
  const { violations } = await page.evaluate(() => axe.run(document.querySelector('dialog[open]') || document, { runOnly: ['wcag2a', 'wcag2aa', 'wcag21aa'] }));
  expect(violations.map(({ id, nodes }) => [id, nodes.map(node => node.target.join(' ')).slice(0, 4)])).toEqual([]);
}
/** Un MJ seul à sa table. */
async function table(browser, options = {}) {
  const context = await browser.newContext({ locale: 'fr-FR', viewport: { width: 1400, height: 900 }, ...options }), problems = [];
  contexts.push(context);
  const page = await context.newPage();
  page.on('pageerror', error => problems.push(error.message));
  page.on('console', message => { if (/Content Security Policy/.test(message.text())) problems.push(message.text()); });
  await page.goto(url);
  await page.evaluate(() => sessionReady);
  await page.locator('#roomId').fill('Crypte');
  await page.locator('#username').fill('Maude');
  await page.locator('#campaign-create').check();
  await page.locator('#btn-join').click();
  await expect(page.locator('body')).toHaveClass(/is-joined/);
  return { page, problems };
}
const cell = (page, column, row) => page.locator('.rooms-cell').nth((row - 1) * 4 + column - 1);
async function put(page, name, column, row) { await page.locator('.rooms-card', { hasText: name }).click(); await cell(page, column, row).click(); }

test('assembler trois salles, créer la scène, l’ouvrir, la traverser, puis repartir du plan', async ({ browser }) => {
  const { page, problems } = await table(browser), first = room().activeSceneId;
  await page.evaluate(() => document.getElementById('btn-open-scene-manager').click());
  await page.locator('#btn-rooms-scene').click();
  const dialog = page.locator('dialog[open]');
  await expect(dialog.getByRole('heading', { name: 'Assembler un lieu' })).toBeVisible();
  await expect(dialog.getByRole('button', { name: 'Créer la scène' })).toBeDisabled();
  await expect(page.locator('.rooms-card')).toHaveCount(66);
  await dialog.getByLabel('Chercher une salle').fill('VESTIBULE pierre');
  await expect(page.locator('.rooms-card')).toHaveCount(1);
  await dialog.getByLabel('Chercher une salle').fill('');
  await dialog.getByLabel('Catégorie').selectOption('A');
  await expect(page.locator('.rooms-card')).toHaveCount(6);
  await dialog.getByLabel('Catégorie').selectOption('');
  const [entry, middle, end] = await page.evaluate(() => ['A01', 'B01', 'D01'].map(id => Rooms.ROOMS[id].name));
  await put(page, entry, 1, 1);
  await expect(page.locator('.rooms-alerts')).toContainText('Aucune entrée');
  await dialog.getByLabel('Ouest, dehors').selectOption('open');
  await expect(page.locator('.rooms-alerts')).toBeEmpty();
  await put(page, middle, 2, 1);
  await put(page, end, 2, 2);
  await expect(cell(page, 2, 2)).toHaveAccessibleName(`Colonne 2, ligne 2, ${end}`);
  await dialog.getByLabel(`Nord, vers ${middle}`).selectOption('locked');
  await expect(page.locator('.rooms-alerts')).toContainText('porte verrouillée');
  await dialog.getByLabel(`Nord, vers ${middle}`).selectOption('door');
  await dialog.getByRole('button', { name: 'Tourner' }).click();
  await expect(cell(page, 2, 2)).toHaveAccessibleName(/tournée de 90 degrés/);
  await shot(page, 'board');
  await accessible(page);
  // Déplacer puis remettre : la porte et l'entrée suivent.
  await cell(page, 1, 1).click();
  await dialog.getByRole('button', { name: 'Déplacer' }).click();
  await cell(page, 1, 2).click();
  await expect(dialog.getByLabel('Ouest, dehors')).toHaveValue('open');
  await dialog.getByRole('button', { name: 'Déplacer' }).click();
  await cell(page, 1, 1).click();
  await dialog.getByLabel('Nom', { exact: true }).fill('Crypte noyée');
  await dialog.getByRole('button', { name: 'Créer la scène' }).click();
  await expect(dialog.getByText('« Crypte noyée » est prête')).toBeVisible();
  expect(room().activeSceneId).toBe(first);
  await dialog.getByRole('button', { name: 'Ouvrir la scène' }).click();
  await expect.poll(() => room().map.name).toBe('Crypte noyée');
  expect(room().map.walls.filter(wall => wall.wallType === 'door')).toHaveLength(1);
  expect(room().map.notes).toHaveLength(3);
  await page.waitForTimeout(700);
  await page.evaluate(() => centerMapCamera());
  await shot(page, 'scene');
  // Un pion franchit le passage ouvert, et s'arrête au mur d'à côté.
  const path = await page.evaluate(() => [[1100, 600, 1300, 600], [850, 300, 1150, 300]].map(([x1, y1, x2, y2]) => checkWallCollision(x1, y1, x2, y2, 20).collided));
  expect(path).toEqual([false, true]);
  await page.evaluate(() => document.getElementById('btn-open-scene-manager').click());
  await page.getByRole('button', { name: 'Repartir de ce plan' }).click();
  await expect(cell(page, 2, 2)).toHaveAccessibleName(new RegExp(`${end}, tournée de 90`));
  await expect(dialog.getByLabel('Nom', { exact: true })).toHaveValue('Crypte noyée, variante');
  expect(problems).toEqual([]);
});

test('ajouter une salle à la carte ouverte, à la souris et au clavier, puis annuler', async ({ browser }) => {
  const { page, problems } = await table(browser), scene = room().activeSceneId, walls = room().map.walls?.length || 0;
  await page.evaluate(() => document.getElementById('btn-rooms').click());
  const dialog = page.locator('dialog[open]'), [name] = await page.evaluate(() => [Rooms.ROOMS.A02.name]);
  await put(page, name, 3, 3);
  await dialog.getByLabel('Sud, dehors').selectOption('door');
  await dialog.getByRole('button', { name: 'Ajouter à la scène ouverte' }).click();
  await expect(dialog).toHaveCount(0);
  const bar = page.getByRole('group', { name: 'Placer les salles' });
  await expect(bar).toBeVisible();
  // Un mur déjà là : refusé avant l'envoi.
  await instance.services.roomManager.addWall('Crypte', { x1: 500, y1: 500, x2: 700, y2: 500 });
  instance.services.live.refresh('Crypte');
  await expect.poll(() => page.evaluate(() => tacticalMapState.walls.length)).toBe(walls + 1);
  const spot = await at(page, 600, 600);
  await page.mouse.move(spot.x, spot.y);
  await expect(bar).toContainText('Un mur de la carte passe à cet endroit.');
  await expect(bar.getByRole('button', { name: 'Ajouter ici' })).toBeDisabled();
  await shot(page, 'refused');
  await instance.services.roomManager.removeWall('Crypte', room().map.walls.at(-1).id);
  instance.services.live.refresh('Crypte');
  await expect(bar.getByRole('button', { name: 'Ajouter ici' })).toBeEnabled();
  await page.locator('#tactical-map-canvas').focus();
  await page.keyboard.press('ArrowRight');
  await shot(page, 'place');
  await page.keyboard.press('Enter');
  await expect.poll(() => (room().map.images || []).length).toBe(1);
  await expect(bar).toBeHidden();
  expect(room().activeSceneId).toBe(scene);
  expect(room().map.images[0].x).toBe(650);
  expect(room().map.walls.filter(wall => wall.wallType === 'door')).toHaveLength(1);
  await page.waitForTimeout(500);
  await shot(page, 'added');
  await page.keyboard.press('Control+z');
  await expect.poll(() => (room().map.images || []).length).toBe(0);
  expect(room().map.walls || []).toHaveLength(walls);
  // Échap garde le plan.
  await page.evaluate(() => document.getElementById('btn-rooms').click());
  await put(page, name, 1, 1);
  await dialog.getByRole('button', { name: 'Ajouter à la scène ouverte' }).click();
  await page.keyboard.press('Escape');
  await expect(bar).toBeHidden();
  await page.evaluate(() => document.getElementById('btn-rooms').click());
  await expect(cell(page, 1, 1)).toHaveAccessibleName(new RegExp(name));
  // Tout au clavier : tourner, retirer.
  await cell(page, 1, 1).focus();
  await page.keyboard.press('r');
  await expect(cell(page, 1, 1)).toHaveAccessibleName(/90 degrés/);
  await page.keyboard.press('Delete');
  await expect(cell(page, 1, 1)).toHaveAccessibleName('Colonne 1, ligne 1, vide');
  await page.keyboard.press('ArrowRight');
  await expect(cell(page, 2, 1)).toBeFocused();
  expect(problems).toEqual([]);
});

test('au téléphone et en anglais, tout tient dans l’écran et se fait au doigt', async ({ browser }) => {
  const { page, problems } = await table(browser, { ...devices['Pixel 7'], locale: 'en-GB' });
  await page.evaluate(() => window.roomsUI());
  const dialog = page.locator('dialog[open]');
  await expect(dialog.getByRole('heading', { name: 'Assemble a location' })).toBeVisible();
  await page.locator('.rooms-card').first().tap();
  await cell(page, 2, 2).tap();
  expect(await dialog.evaluate(node => node.scrollWidth - node.clientWidth)).toBeLessThanOrEqual(0);
  expect(await dialog.innerText()).not.toMatch(/[àâéèêîôûç]|\b(salle|Nord|Fermé|Ajouter)\b/);
  await shot(page, 'phone');
  await accessible(page);
  await dialog.getByRole('button', { name: 'Add to the open scene' }).tap();
  const bar = page.getByRole('group', { name: 'Place the rooms' });
  await expect(bar).toBeVisible();
  const spot = await at(page, 700, 700);
  await page.touchscreen.tap(spot.x, spot.y);
  expect((room().map.images || []).length).toBe(0);
  await shot(page, 'phone-place');
  await bar.getByRole('button', { name: 'Add here' }).tap();
  await expect.poll(() => (room().map.images || []).length).toBe(1);
  expect(problems).toEqual([]);
});

// --- Dessiner une salle ---------------------------------------------------------------------------
const editor = page => page.locator('dialog[open]').filter({ has: page.locator('.room-sheet') });
/** Milieu d'une case de la salle, comptée depuis 1 ; `size` : côté de la salle. */
const spotOf = async (page, column, row, size = 16) => {
  const box = await page.locator('.room-sheet').boundingBox(), start = (24 - size) / 2, from = Math.max(0, start - 2), span = 24 - 2 * from;
  return { x: box.x + ((start - from + column - 0.5) / span) * box.width, y: box.y + ((start - from + row - 0.5) / span) * box.height };
};
async function dragOn(page, from, to, size) {
  const [a, b] = [await spotOf(page, ...from, size), await spotOf(page, ...to, size)];
  await page.mouse.move(a.x, a.y);
  await page.mouse.down();
  await page.mouse.move((a.x + b.x) / 2, (a.y + b.y) / 2);
  await page.mouse.move(b.x, b.y);
  await page.mouse.up();
}
const clickOn = async (page, at, size) => { const { x, y } = await spotOf(page, ...at, size); await page.mouse.click(x, y); };
const library = () => [...instance.services.library.libraries.values()].flatMap(({ entries }) => entries || []).filter(entry => entry.type === 'room');

test('dessiner une salle, corriger un passage coupé, l’assembler et y être arrêté par un mur', async ({ browser }) => {
  const { page, problems } = await table(browser);
  await page.evaluate(() => window.roomsUI());
  await page.getByRole('button', { name: 'Dessiner une salle' }).click();
  const box = editor(page), tool = name => box.getByRole('group', { name: 'Outil' }).getByRole('button', { name, exact: true });
  await expect(box.getByRole('heading', { name: 'Dessiner une salle' })).toBeVisible();
  // Un mur sur toute la largeur coupe le nord.
  await box.getByLabel('Tracé').selectOption('box');
  await dragOn(page, [1, 3], [16, 4]);
  const alerts = box.locator('.rooms-alerts');
  await expect(alerts).toContainText('Passage coupé : nord.');
  await expect(alerts).toContainText('32 cases sans accès.');
  await shot(page, 'editor-cut');
  await tool('Sol').click();
  await box.getByLabel('Tracé').selectOption('free');
  await dragOn(page, [8, 3], [8, 4]);
  await expect(alerts).toContainText('Trop étroit pour un grand pion : nord.');
  await dragOn(page, [9, 3], [9, 4]);
  await expect(alerts).toBeEmpty();
  // Meubles : poser, être refusé, tourner, déplacer, retirer, annuler.
  await tool('Meuble').click();
  await box.getByLabel('Famille').selectOption('store');
  await box.locator('.room-kinds .rooms-card', { hasText: 'Étagère' }).click();
  await clickOn(page, [3, 8]);
  await clickOn(page, [3, 3]);
  await expect(box.locator('.rooms-told')).toHaveText('Il faut du sol sous tout le meuble.');
  await box.getByLabel('Famille').selectOption('nature');
  await box.locator('.room-kinds .rooms-card', { hasText: 'Fontaine' }).click();
  await clickOn(page, [12, 12]);
  await expect(box.locator('.rooms-told')).toHaveText('Fontaine en place.');
  await clickOn(page, [3, 8]);
  await expect(box.locator('.rooms-told')).toContainText('Sélection : Étagère.');
  await box.getByRole('button', { name: 'Tourner' }).click();
  await expect(box.locator('.rooms-told')).toHaveText('Étagère : orientation de 90 degrés.');
  await box.getByRole('button', { name: 'Annuler le geste' }).click();
  await box.getByRole('button', { name: 'Rétablir' }).click();
  await tool('Feu').click();
  await clickOn(page, [2, 15]);
  await clickOn(page, [15, 6]);
  await shot(page, 'editor');
  await accessible(page);
  await box.getByRole('button', { name: 'Enregistrer cette salle' }).click();
  await expect(box.getByText('Donnez un nom à cette salle.')).toBeVisible();
  await box.getByLabel('Nom', { exact: true }).fill('Cave aux miroirs');
  await box.getByLabel('Note du MJ (facultative)').fill('Le miroir ment.');
  await box.getByRole('button', { name: 'Enregistrer cette salle' }).click();
  await expect(box).toHaveCount(0);
  const [saved] = library().map(entry => entry.data);
  expect(saved.pieces).toEqual([expect.objectContaining({ kind: 'shelf', turn: 1 }), expect.objectContaining({ kind: 'fountain', turn: 0 })]);
  expect(saved.lights).toHaveLength(2);

  // Elle est déjà en main : la poser, lui raccorder une salle du catalogue.
  const dialog = page.locator('dialog[open]');
  await expect(page.locator('.rooms-card').first()).toContainText('Cave aux miroirs');
  await expect(dialog.getByRole('group', { name: 'Votre salle : Cave aux miroirs' })).toBeVisible();
  await cell(page, 1, 1).click();
  await dialog.getByLabel('Ouest, dehors').selectOption('open');
  await put(page, 'Forge', 2, 1);
  await dialog.getByLabel('Nom', { exact: true }).fill('Atelier');
  await shot(page, 'mine');
  await accessible(page);
  await dialog.getByRole('button', { name: 'Créer la scène' }).click();
  await dialog.getByRole('button', { name: 'Ouvrir la scène' }).click();
  await expect.poll(() => room().map.name).toBe('Atelier');
  expect(room().map.notes.map(note => note.text)).toContain('Cave aux miroirs\nLe miroir ment.');
  await page.waitForTimeout(700);
  await page.evaluate(() => centerMapCamera());
  await shot(page, 'mine-scene');
  // Le mur dessiné, colonnes 1 à 7, lignes 3 et 4 ; le passage est en colonnes 8 et 9.
  const path = await page.evaluate(() => [[350, 250, 350, 450], [600, 250, 600, 450]].map(([x1, y1, x2, y2]) => checkWallCollision(x1, y1, x2, y2, 20).collided));
  expect(path).toEqual([true, false]);
  expect(problems).toEqual([]);
});

test('copier une salle du catalogue, la reprendre, l’exporter, l’importer et la supprimer', async ({ browser }) => {
  const { page, problems } = await table(browser);
  await page.evaluate(() => window.roomsUI());
  await page.getByRole('button', { name: 'Dessiner une salle' }).click();
  const box = editor(page), dialog = page.locator('dialog[open]');
  await box.getByLabel('Partir d’une salle du catalogue').selectOption('H04');
  await box.getByRole('button', { name: 'Reprendre cette salle' }).click();
  await box.getByLabel('Nom', { exact: true }).fill('Échoppe');
  // Fermer sans enregistrer demande confirmation.
  page.once('dialog', question => question.dismiss());
  await page.keyboard.press('Escape');
  await expect(box).toBeVisible();
  await box.getByLabel('Taille').first().selectOption('12');
  await expect(box.locator('.rooms-told')).toContainText('hors de la salle');
  await box.getByRole('button', { name: 'Annuler le geste' }).click();
  await expect(box.getByLabel('Taille').first()).toHaveValue('16');
  await box.getByRole('button', { name: 'Enregistrer cette salle' }).click();
  await expect(box).toHaveCount(0);
  expect(library()[0].data.pieces.length).toBeGreaterThan(10);
  expect(library()[0].data.category).toBe('H');
  const tools = dialog.getByRole('group', { name: 'Votre salle : Échoppe' });
  // Posée puis modifiée : le plan en cours suit.
  await cell(page, 1, 1).click();
  await page.locator('.rooms-card', { hasText: 'Échoppe' }).click();
  await tools.getByRole('button', { name: 'Modifier' }).click();
  await box.getByLabel('Nom', { exact: true }).fill('Échoppe pillée');
  await box.getByRole('button', { name: 'Tout effacer' }).click();
  await box.getByRole('button', { name: 'Enregistrer cette salle' }).click();
  await expect(cell(page, 1, 1)).toHaveAccessibleName(/Échoppe pillée/);
  const mine = dialog.getByRole('group', { name: 'Votre salle : Échoppe pillée' });
  const [file] = await Promise.all([page.waitForEvent('download'), mine.getByRole('button', { name: 'Enregistrer dans un fichier' }).click()]);
  expect(file.suggestedFilename()).toBe('salle-echoppe-pillee.json');
  const saved = path.join(directory, 'salle.json');
  await file.saveAs(saved);
  page.once('dialog', question => question.accept());
  await mine.getByRole('button', { name: 'Supprimer' }).click();
  await expect.poll(() => library().length).toBe(0);
  // Le plan en cours garde la sienne.
  await expect(cell(page, 1, 1)).toHaveAccessibleName(/Échoppe pillée/);
  await dialog.getByLabel('Importer une salle').setInputFiles(saved);
  await expect.poll(() => library().map(entry => entry.name)).toEqual(['Échoppe pillée']);
  await dialog.getByLabel('Catégorie').selectOption('own');
  await expect(page.locator('.rooms-card')).toHaveCount(1);
  await page.keyboard.press('Escape');
  await page.evaluate(() => window.libraryUI());
  await page.getByRole('button', { name: 'Dessiner : Échoppe pillée' }).click();
  await expect(box.getByRole('heading', { name: 'Modifier Échoppe pillée' })).toBeVisible();
  expect(problems).toEqual([]);
});

test('dessiner au clavier', async ({ browser }) => {
  const { page, problems } = await table(browser);
  await page.evaluate(() => window.editRoom({ done: entry => { window.kept = entry; } }));
  const box = editor(page), told = box.locator('.rooms-told'), sheet = page.locator('.room-sheet'), press = async (...keys) => { for (const key of keys) await page.keyboard.press(key); };
  await expect(sheet).toBeFocused();
  await press('ArrowLeft');
  await expect(told).toHaveText('Colonne 7, ligne 8 : sol');
  await press('Enter', 'Shift+ArrowUp');
  await expect(told).toHaveText('Colonne 7, ligne 7 : mur');
  // Un rectangle : premier coin, second coin ; Échap l'abandonne sans fermer la fenêtre.
  await box.getByLabel('Tracé').selectOption('box');
  await sheet.focus();
  await press('Enter', 'ArrowUp', 'Escape');
  await expect(told).toHaveText('Geste annulé.');
  await press('Enter', 'ArrowUp', 'ArrowUp', 'Enter');
  await box.getByRole('button', { name: 'Meuble', exact: true }).click();
  await sheet.focus();
  await press('ArrowDown', 'ArrowDown', 'ArrowDown', 'ArrowDown', 'ArrowDown', 'ArrowDown', 'ArrowDown', 'r', 'Enter');
  await expect(told).toHaveText('Table en place.');
  await box.getByRole('button', { name: 'Choisir', exact: true }).click();
  await sheet.focus();
  await press('Enter');
  await expect(told).toHaveText('Meuble tenu : déplacez-le, puis Entrée.');
  await press('ArrowRight', 'ArrowRight', 'Enter');
  await expect(told).toHaveText('Table en place.');
  await press('Delete');
  await expect(told).toHaveText('Retrait : Table.');
  await press('Control+z');
  await expect(told).toHaveText('Annulé.');
  await box.getByLabel('Nom', { exact: true }).fill('Au clavier');
  await box.getByRole('button', { name: 'Enregistrer cette salle' }).click();
  await expect.poll(() => page.evaluate(() => window.kept?.room.pieces.map(({ kind, turn }) => [kind, turn]))).toEqual([['table', 1]]);
  expect(await page.evaluate(() => window.kept.room.floor.join('').split('#').length - 1)).toBe(5);
  expect(problems).toEqual([]);
});

test('dessiner au doigt, en anglais', async ({ browser }) => {
  const { page, problems } = await table(browser, { ...devices['Pixel 7'], locale: 'en-GB' });
  await page.evaluate(() => window.editRoom());
  const box = editor(page), tapOn = async (...at) => { const { x, y } = await spotOf(page, ...at); await page.touchscreen.tap(x, y); };
  await tapOn(4, 4);
  await box.getByRole('button', { name: 'Furniture', exact: true }).tap();
  await box.locator('.room-kinds .rooms-card:visible').nth(1).tap();
  await page.locator('.room-sheet').scrollIntoViewIfNeeded();
  await tapOn(12, 12);
  await expect(box.locator('.rooms-told')).toContainText('in place');
  expect(await box.evaluate(node => node.scrollWidth - node.clientWidth)).toBeLessThanOrEqual(0);
  expect(await box.innerText()).not.toMatch(/[àâéèêîôûç]|\b(salle|Mur|Meuble|Feu)\b/);
  await shot(page, 'editor-phone');
  await accessible(page);
  expect(problems).toEqual([]);
});

test('les dernières salles s’assemblent, et une barque flotte dans l’éditeur', async ({ browser }) => {
  const { page, problems } = await table(browser);
  await page.evaluate(() => window.roomsUI());
  const dialog = page.locator('dialog[open]');
  await put(page, 'Labyrinthe de miroirs', 1, 1);
  await dialog.getByLabel('Ouest, dehors').selectOption('open');
  await put(page, 'Quai et embarcadère', 2, 1);
  await dialog.getByLabel('Nom', { exact: true }).fill('Reflets');
  await dialog.getByRole('button', { name: 'Créer la scène' }).click();
  await dialog.getByRole('button', { name: 'Ouvrir la scène' }).click();
  await expect.poll(() => room().map.name).toBe('Reflets');
  await page.waitForTimeout(700);
  await page.evaluate(() => centerMapCamera());
  await shot(page, 'last');
  // Un miroir arrête ; l'eau arrête ; le ponton laisse passer ; le quai aussi.
  const steps = [[450, 370, 450, 480], [1650, 520, 1650, 620], [1950, 300, 2050, 300], [1150, 600, 1400, 600], [1825, 225, 1675, 225]];
  expect(await page.evaluate(list => list.map(([x1, y1, x2, y2]) => checkWallCollision(x1, y1, x2, y2, 20).collided), steps)).toEqual([true, false, false, false, true]);
  await page.evaluate(() => window.editRoom());
  const box = editor(page), told = box.locator('.rooms-told'), choose = async (family, name) => { await box.getByLabel('Famille').selectOption(family); await box.locator('.room-kinds').getByRole('button', { name, exact: true }).click(); };
  await box.getByRole('button', { name: 'Meuble', exact: true }).click();
  await choose('nature', 'Eau');
  await box.getByLabel('Largeur').selectOption('6');
  await clickOn(page, [5, 5]);
  await choose('nature', 'Barque');
  await clickOn(page, [5, 5]);
  await expect(told).toHaveText('Barque en place.');
  await box.getByRole('button', { name: 'Choisir', exact: true }).click();
  await clickOn(page, [5, 5]);
  await expect(told).toContainText('Sélection : Barque.');
  expect(problems).toEqual([]);
});
