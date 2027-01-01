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
  directory = await fs.mkdtemp(path.join(os.tmpdir(), 'bleu-donjon-puzzles-'));
  instance = await createServer({ dataDirectory: directory, allowedOrigins: [], allowLan: true });
  await new Promise(resolve => instance.server.listen(0, '127.0.0.1', resolve));
  url = `http://127.0.0.1:${instance.server.address().port}`;
});
test.afterEach(async () => { for (const context of contexts.splice(0)) await context.close(); await instance.close(); await fs.rm(directory, { recursive: true, force: true }); });

const shot = (page, name) => process.env.SHOTS && page.screenshot({ path: path.join(process.env.SHOTS, `puzzles-${name}.png`) });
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
const Shared = require('../../public/js/shared/puzzles');
const HOMES = { slabs: 'G01', beam: 'G03', scales: 'G04', statues: 'G05' };
/** Crée au plateau un lieu d'une salle à énigme, porte verrouillée à l'ouest, et l'ouvre. */
async function place(gm, ada, kind, who = 'free') {
  const name = await gm.evaluate(id => Rooms.ROOMS[id].name, HOMES[kind]);
  await gm.evaluate(() => document.getElementById('btn-rooms').click());
  const dialog = gm.locator('dialog[open]');
  await gm.locator('.rooms-card', { hasText: name }).click();
  await gm.locator('.rooms-cell').first().click();
  await expect(dialog.locator('.rooms-machines .rooms-machine').last()).toContainText('Réglez d’abord un côté');
  await dialog.getByLabel('Sud, dehors').selectOption('open');
  await dialog.getByLabel('Ouest, dehors').selectOption('locked');
  await dialog.getByLabel('Porte ouverte une fois résolue').selectOption({ index: 1 });
  await expect(dialog.locator('.rooms-machines .rooms-machine').last().locator('summary')).toContainText('ouvre une porte');
  if (who !== 'ask') await dialog.getByLabel('Qui touche aux pièces').selectOption(who);
  await shot(gm, `board-${kind}`);
  await accessible(gm);
  await dialog.getByRole('button', { name: 'Créer la scène' }).click();
  await dialog.getByRole('button', { name: 'Ouvrir la scène' }).click();
  await expect.poll(() => room().map.puzzles?.length).toBe(1);
  // Chaque écran reçoit la scène à son rythme ; avant cela, le serveur refuse ses gestes.
  for (const page of [gm, ada]) await expect.poll(() => page.evaluate(() => tacticalMapState.id), { timeout: 20000 }).toBe(room().activeSceneId);
  const { map } = room(), [puzzle] = map.puzzles, hero = () => map.tokens.find(token => token.type === 'player');
  /** Amène le héros à côté d'une pièce, là où le joueur la voit. */
  const near = async prop => {
    const reach = Math.max(prop.look.w, prop.look.h) * 25 + 35;
    for (const [dx, dy] of [[0, reach], [0, -reach], [reach, 0], [-reach, 0], [reach, reach], [-reach, -reach]]) {
      await gm.evaluate(([tokenId, x, y]) => VttUI.emit('map:move_token', { tokenId, x, y, ignoreWalls: true }), [hero().id, prop.x + dx, prop.y + dy]);
      await expect.poll(() => ada.evaluate(() => { const t = getMyPlayerToken(); return t && `${Math.round(t.x)},${Math.round(t.y)}`; })).toBe(`${Math.round(hero().x)},${Math.round(hero().y)}`);
      if (await ada.evaluate(id => tacticalMapState.props.some(item => item.id === id && item.piece), prop.id)) return;
    }
    throw new Error('aucune place près de la pièce');
  };
  const see = async (page, zoom = 1) => { await page.evaluate(({ x, y, z }) => { setZoom(z); centerCameraOnToken({ x, y }); }, { x: hero().x, y: hero().y, z: zoom }); await page.waitForTimeout(500); };
  return { map, puzzle, near, see, of: role => Shared.piecesOf(map, puzzle, role), door: map.walls.find(wall => wall.wallType === 'door') };
}
const open = (page, prop) => page.evaluate(id => inspectProp(tacticalMapState.props.find(item => item.id === id)), prop.id);

test('statues : un accord pour toute l’énigme, un indice lu de près, puis la porte s’ouvre', async ({ browser }) => {
  const { gm, ada, problems } = await table(browser), { puzzle, near, see, of, door } = await place(gm, ada, 'statues', 'ask');
  const modal = ada.locator('#modal-prop-detail'), [first] = of('statue');
  await gm.evaluate(({ id, solution }) => VttUI.emit('puzzle:update', { puzzleId: id, fields: { solution } }), { id: puzzle.id, solution: puzzle.state.map((turn, at) => (at === 0 ? (turn + 2) % 4 : at === 1 ? (turn + 1) % 4 : turn)) });
  const clue = of('clue')[0];
  await near(clue);
  await open(ada, clue);
  await expect(modal.locator('.puzzle-clue')).toContainText(/a statue .* doit regarder/);
  await modal.getByRole('button', { name: 'Fermer' }).first().click();
  await near(first);
  await see(ada);
  const point = await at(ada, first.x, first.y);
  await ada.mouse.click(point.x, point.y);
  await expect(modal).toContainText('Le MJ doit accepter une fois');
  await accessible(ada);
  await shot(ada, 'statue-card');
  await modal.getByRole('button', { name: 'Tourner la statue' }).click();
  await expect(modal).toBeHidden();
  await gm.evaluate(() => window.showTable?.(true));
  await expect(gm.locator('#requests')).toContainText('Énigme : Statues tournantes');
  const before = puzzle.state[0];
  await gm.getByRole('button', { name: /Accepter : Ada/ }).click();
  await expect.poll(() => puzzle.state[0]).toBe((before + 1) % 4);
  // Accepté une fois : la suite est libre, et le clavier reste sur le bouton.
  await expect.poll(() => ada.evaluate(id => Boolean(tacticalMapState.props.find(item => item.id === id).piece.ask), first.id)).toBe(false);
  await open(ada, first);
  await expect(modal).not.toContainText('Le MJ doit accepter');
  await modal.getByRole('button', { name: 'Tourner la statue' }).press('Enter');
  await expect.poll(() => puzzle.state[0]).toBe((before + 2) % 4);
  await expect(modal.getByRole('button', { name: 'Tourner la statue' })).toBeFocused();
  await modal.getByRole('button', { name: 'Fermer' }).first().click();
  const second = of('statue')[1];
  await near(second);
  await see(ada);
  await shot(ada, 'statues-player');
  await open(ada, second);
  await modal.getByRole('button', { name: 'Tourner la statue' }).click();
  await expect.poll(() => [puzzle.solved, door.isOpen]).toEqual([true, true]);
  await expect(modal).toBeHidden();
  await gm.evaluate(() => { window.showTable?.(false); setZoom(0.7); centerCameraOnToken({ x: 600, y: 600 }); });
  await gm.waitForTimeout(500);
  await shot(gm, 'statues-gm');
  expect(problems).toEqual([]);
});

test('dalles : au doigt, une erreur éteint la suite, la bonne suite ouvre la porte', async ({ browser }) => {
  const { defaultBrowserType: _type, ...phone } = devices['Pixel 7'];
  const { gm, ada, problems } = await table(browser, phone), { puzzle, near, see, of, door } = await place(gm, ada, 'slabs');
  const modal = ada.locator('#modal-prop-detail'), slab = sign => of('slab').find(({ piece }) => piece.sign === sign);
  const touch = async sign => {
    const prop = slab(sign);
    await near(prop);
    await see(ada, 0.8);
    const point = await at(ada, prop.x, prop.y);
    await ada.touchscreen.tap(point.x, point.y);
    await modal.getByRole('button', { name: 'Toucher la dalle' }).tap();
    await expect(modal).toBeHidden();
  };
  const [a, b, c, d] = puzzle.solution;
  await touch(a);
  await expect.poll(() => puzzle.state).toEqual([a]);
  await touch(d);
  await expect.poll(() => puzzle.state).toEqual([]);
  await expect(ada.locator('body')).toContainText('Mauvaise dalle');
  for (const sign of [a, b, c]) await touch(sign);
  await expect.poll(() => puzzle.state).toEqual([a, b, c]);
  await see(ada, 0.6);
  await shot(ada, 'slabs-phone');
  await touch(d);
  await expect.poll(() => [puzzle.solved, door.isOpen]).toEqual([true, true]);
  expect(problems).toEqual([]);
});

test('balance : poids posés d’après leurs indices, jusqu’à l’équilibre', async ({ browser }) => {
  const { gm, ada, problems } = await table(browser);
  const { puzzle, near, see, of, door } = await place(gm, ada, 'scales'), modal = ada.locator('#modal-prop-detail'), [scales] = of('scales');
  await near(of('weight')[0]);
  await open(ada, of('weight')[0]);
  await expect(modal.locator('.puzzle-clue')).toHaveText(`Ce poids pèse ${puzzle.solution.weights[0]}.`);
  await modal.getByRole('button', { name: 'Fermer' }).first().click();
  await near(scales);
  await see(ada, 0.9);
  await open(ada, scales);
  await expect(modal.locator('.puzzle-clue')).toHaveText(`Le plateau de gauche porte déjà un poids de ${puzzle.solution.base}.`);
  await accessible(ada);
  const sides = Shared.balance(puzzle.solution), names = ['Le triangle', 'La vague', 'La porte', 'L’arbre', 'Le cercle', 'La tente'];
  await shot(ada, 'scales-card');
  for (const [index, to] of sides.entries()) if (to) {
    if (puzzle.solved) break;
    const row = modal.getByRole('group', { name: new RegExp(names[of('weight')[index].piece.sign], 'i') });
    await row.getByRole('button', { name: to === 'left' ? 'Poser à gauche' : 'Poser à droite' }).click();
    await expect.poll(() => puzzle.state[index]).toBe(to);
  }
  await expect.poll(() => [puzzle.solved, door.isOpen]).toEqual([true, true]);
  await expect(modal).toBeHidden();
  await ada.waitForTimeout(3500);
  await shot(ada, 'scales-solved');
  expect(problems).toEqual([]);
});

test('rayon : les miroirs tournés le mènent au cristal', async ({ browser }) => {
  const { gm, ada, problems } = await table(browser), modal = ada.locator('#modal-prop-detail');
  const beam = await place(gm, ada, 'beam');
  for (const [at, mirror] of beam.of('mirror').entries()) {
    const goal = beam.puzzle.solution[at];
    if (goal === null || beam.puzzle.solved || beam.puzzle.state[at] === goal) continue;
    await beam.near(mirror);
    await open(ada, mirror);
    while (!beam.puzzle.solved && beam.puzzle.state[at] !== goal) {
      const before = beam.puzzle.state[at];
      await modal.getByRole('button', { name: 'Tourner le miroir' }).click();
      await expect.poll(() => beam.puzzle.state[at]).not.toBe(before);
    }
    if (!beam.puzzle.solved) await modal.getByRole('button', { name: 'Fermer' }).first().click();
  }
  await expect.poll(() => [beam.puzzle.solved, beam.door.isOpen]).toEqual([true, true]);
  await beam.see(ada, 0.8);
  await ada.waitForTimeout(3500);
  await shot(ada, 'beam-player');
  await gm.evaluate(() => { window.showTable?.(false); setZoom(0.75); centerCameraOnToken({ x: 600, y: 600 }); });
  await gm.waitForTimeout(500);
  await shot(gm, 'beam-gm');
  expect(problems).toEqual([]);
});

test('le MJ voit la solution, la change, réécrit un indice, choisit l’effet, résout et recommence', async ({ browser }) => {
  const { gm, ada, problems } = await table(browser), { map, puzzle: { id }, of } = await place(gm, ada, 'slabs'), puzzle = () => map.puzzles.find(item => item.id === id);
  await gm.evaluate(() => { window.showTable?.(false); setZoom(0.75); centerCameraOnToken({ x: 600, y: 600 }); });
  await gm.waitForTimeout(500);
  const slab = of('slab')[0], point = await at(gm, slab.x, slab.y), dialog = gm.locator('dialog[open]');
  await gm.mouse.click(point.x, point.y, { button: 'right' });
  await expect(dialog).toContainText('Énigme : Dalles à symboles');
  await shot(gm, 'settings');
  await accessible(gm);
  for (const [at, value] of ['5', '0', '1', ''].entries()) await dialog.getByLabel(new RegExp(`^Signe numéro ${at + 1}`)).selectOption(value);
  await dialog.getByLabel('Socle 1', { exact: true }).fill('Le vent d’abord.');
  await dialog.getByLabel('Lisible, Socle 2').uncheck();
  await dialog.getByText('En cas de mauvaise dalle').click();
  await dialog.locator('details').getByRole('button', { name: 'Ajouter une action' }).click();
  await dialog.locator('details textarea').fill('Le sol gronde.');
  await dialog.getByRole('button', { name: 'Enregistrer' }).click();
  await expect(dialog).toHaveCount(0);
  expect(puzzle()).toMatchObject({ solution: [5, 0, 1], texts: { 0: 'Le vent d’abord.', 1: '' }, wrong: [{ type: 'message', text: 'Le sol gronde.' }], actions: [{ type: 'door' }] });
  const settings = async name => { await gm.evaluate(prop => window.puzzles.edit(tacticalMapState.props.find(item => item.id === prop)), slab.id); await dialog.getByRole('button', { name }).click(); };
  await settings('Résoudre maintenant');
  await expect.poll(() => puzzle().solved).toBe(true);
  await expect(dialog).toHaveCount(0);
  await settings('Remettre au départ');
  await expect.poll(() => puzzle().solved).toBe(false);
  await expect(dialog).toHaveCount(0);
  await settings('Tirer une autre solution');
  await expect.poll(() => puzzle().solution.length).toBe(4);
  await expect(dialog).toContainText('Solution');
  expect(problems).toEqual([]);
});
