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
  directory = await fs.mkdtemp(path.join(os.tmpdir(), 'bleu-donjon-sorts-'));
  instance = await createServer({ dataDirectory: directory, allowedOrigins: [], allowLan: true });
  await new Promise(resolve => instance.server.listen(0, '127.0.0.1', resolve));
  url = `http://127.0.0.1:${instance.server.address().port}`;
});
test.afterEach(async () => { for (const context of contexts.splice(0)) await context.close(); await instance.close(); await fs.rm(directory, { recursive: true, force: true }); });

const shot = (page, name) => process.env.SHOTS && page.screenshot({ path: path.join(process.env.SHOTS, `${name}.png`) });
const room = () => instance.services.roomManager.getRoom('Crypte');
const ask = (page, event, data = {}) => page.evaluate(([event, data]) => new Promise(resolve => socket.emit(event, { roomId: CURRENT_ROOM, ...data }, resolve)), [event, data]);
const spells = page => page.evaluate(() => spellStatus());
const lock = page => page.evaluate(() => lockStatus());
const secret = () => Object.values(room().picks)[0].angle;
/** Position à l'écran d'un point de la carte. */
const at = (page, x, y) => page.evaluate(([wx, wy]) => { const r = mapCanvas.getBoundingClientRect(); return { x: r.left + mapCamera.x + wx * mapCamera.zoom, y: r.top + mapCamera.y + wy * mapCamera.zoom }; }, [x, y]);
const settled = page => page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
async function accessible(page) {
  await page.evaluate(axe.source);
  const { violations } = await page.evaluate(() => axe.run(document.querySelector('dialog[open]') || document, { runOnly: ['wcag2a', 'wcag2aa', 'wcag21aa'] }));
  expect(violations.map(({ id, nodes }) => [id, nodes.map(node => node.target.join(' ')).slice(0, 4)])).toEqual([]);
}
/** Table : le MJ, Ada (téléphone, ou `ada` pour un autre appareil) avec son pion en (300, 300). */
async function tableOf(browser, { player = devices['Pixel 7'], screen = false } = {}) {
  const problems = [];
  const open = async options => {
    const context = await browser.newContext(options);
    contexts.push(context);
    const page = await context.newPage();
    page.on('pageerror', error => problems.push(error.message));
    page.on('dialog', dialog => dialog.accept());
    return page;
  };
  const enter = async (page, name) => { await page.goto(url); await page.evaluate(() => sessionReady); await page.locator('#roomId').fill('Crypte'); await page.locator('#username').fill(name); };
  const pc = await open(), ada = await open(player);
  await enter(pc, 'Sam');
  await pc.locator('#campaign-create').check();
  await pc.locator('#btn-join').click();
  await expect(pc.locator('#view-map')).toBeVisible();
  const { code } = await ask(pc, 'room:invite');
  await enter(ada, 'Ada');
  await ada.evaluate(code => { document.getElementById('campaign-invitation').value = code; }, code);
  await ada.locator('#btn-join').click();
  await expect(ada.locator('body')).toHaveClass(/is-joined/);
  await ask(ada, 'char:create', { name: 'Ada', raceId: 'humain', classId: 'guerrier', color: '#3b82f6', attributes: { force: 18, dexterite: 18, intelligence: 8, charisme: 8 } });
  await ask(pc, 'map:update_settings', { fogEnabled: false });
  await ask(pc, 'campaign:update_settings', { settings: { vision: false } });
  const { token: hero } = await ask(pc, 'map:spawn_player_token', { slot: room().characters.find(c => c.name === 'Ada').slot, x: 300, y: 300 });
  await expect.poll(() => ada.evaluate(() => Boolean(getMyPlayerToken()))).toBe(true);
  const tv = screen && await pc.context().newPage();
  if (tv) { tv.on('pageerror', error => problems.push(error.message)); await tv.goto(`${url}/#ecran=Crypte`); await expect(tv.locator('body')).toHaveClass(/is-screen/); }
  // La vue s'ouvre une fois sur le héros, au premier dessin : attendre ce cadrage avant de choisir le sien.
  await ada.evaluate(() => { switchView('map'); showTable(false); requestMapRender(); });
  await expect.poll(() => ada.evaluate(() => ownTokenFocused)).toBe(true);
  await ada.evaluate(() => { mapCamera.zoom = 0.7; mapCamera.x = 0; mapCamera.y = 60; requestMapRender(); });
  return { pc, ada, tv, problems, hero };
}
/** Rien ne dépasse : ni la page, ni les onglets, ni le texte de chaque onglet. */
const fits = page => page.evaluate(() => [...document.querySelectorAll('.tabs .tab')].filter(tab => tab.offsetWidth).filter(tab => {
  const range = document.createRange();
  range.selectNodeContents(tab);
  const text = range.getBoundingClientRect(), box = tab.getBoundingClientRect();
  return text.left < box.left || text.right > box.right || box.right > innerWidth;
}).map(tab => tab.textContent));
const closed = async page => { await expect(page.locator('dialog[open]')).toHaveCount(0); };

test('au téléphone, un sort se compose, se vise au doigt et se voit sur l’écran de table', async ({ browser }) => {
  const { pc, ada, tv, problems, hero } = await tableOf(browser, { screen: true });
  await ask(pc, 'map:add_token', { token: { name: 'Orc', type: 'monster', x: 450, y: 420, hp: 9, maxHp: 9 } });
  await ada.locator('#nav-tab-table').tap();
  await ada.locator('#my-hero').getByRole('button', { name: 'Sorts' }).tap();
  await ada.getByRole('dialog', { name: 'Sorts de Ada' }).getByRole('button', { name: 'Nouveau sort' }).tap();
  const composer = ada.getByRole('dialog', { name: 'Nouveau sort' });
  // Listes repliées sur téléphone : le titre dit le choix en cours.
  await expect(composer.locator('summary').first()).toContainText('Cercle');
  await accessible(ada);
  for (const list of await composer.locator('.spell-picks summary').all()) await list.tap();
  await expect(composer.getByRole('radio', { name: 'Cercle' })).toBeChecked();
  await expect(composer.getByRole('radio', { name: 'Aucune' })).toBeChecked();
  await accessible(ada);
  await composer.getByRole('textbox', { name: 'Nom du sort' }).fill('Boule de feu');
  await composer.getByRole('radio', { name: 'Projectile' }).tap();
  await composer.getByRole('radio', { name: 'Feu' }).tap();
  await composer.getByRole('radio', { name: 'Explosion' }).tap();
  await expect(composer.getByRole('img')).toHaveAttribute('aria-label', 'Aperçu : Projectile, feu, explosion');
  await expect.poll(() => composer.locator('canvas').getAttribute('data-casts')).toBe('1');
  await composer.locator('canvas').scrollIntoViewIfNeeded();
  await ada.waitForTimeout(500);
  await shot(ada, 'composer');
  await composer.getByRole('button', { name: 'Ajouter à la fiche' }).tap();
  await expect(composer).toHaveCount(0);

  // Du plus petit téléphone au plus courant, texte normal ou très grand : onglets entiers, nom du sort au large.
  const list = ada.getByRole('dialog', { name: 'Sorts de Ada' }), usual = ada.viewportSize();
  for (const text of ['normal', 'huge']) for (const width of [320, 390, usual.width]) {
    await ada.setViewportSize({ width, height: usual.height });
    await ada.evaluate(text => window.vttDisplay.set({ text }), text);
    await settled(ada);
    expect(await fits(ada), `onglets, ${width} px, texte ${text}`).toEqual([]);
    const [name, cast] = await Promise.all([list.locator('.spell-list li > div').first().boundingBox(), list.getByRole('button', { name: 'Lancer Boule de feu' }).boundingBox()]);
    expect(name.width).toBeGreaterThan(width * 0.5);
    expect(cast.y).toBeGreaterThanOrEqual(name.y + name.height);
    expect(cast.height).toBeGreaterThanOrEqual(44);
    if (width !== 320) await shot(ada, `sorts-${text}`);
  }
  await ada.evaluate(() => window.vttDisplay.set({ text: 'normal' }));
  await accessible(ada);

  const before = JSON.stringify(room().map);
  await ada.getByRole('button', { name: 'Lancer Boule de feu' }).tap();
  await closed(ada);
  const bar = ada.getByRole('group', { name: 'Viser', exact: true });
  await expect(bar).toContainText('Touchez la cible');
  // Toucher près de l'orc pose la visée dessus, sans lancer.
  const orc = await at(ada, 455, 428);
  await ada.touchscreen.tap(orc.x, orc.y);
  await expect(bar.getByRole('combobox', { name: 'Viser' })).toHaveValue(room().map.tokens.find(token => token.name === 'Orc').id);
  expect((await spells(ada)).casts).toEqual([]);
  await settled(ada);
  await shot(ada, 'viser');
  await accessible(ada);
  await bar.getByRole('button', { name: 'Lancer' }).tap();
  for (const page of [ada, pc, tv]) await expect.poll(async () => (await spells(page)).casts[0]).toMatchObject({ form: 'projectile', matter: 'fire', ending: 'explosion', from: { x: hero.x, y: hero.y }, to: { x: 450, y: 420 } });
  await expect(bar).toBeHidden();
  await ada.waitForTimeout(700);
  await shot(ada, 'sort');
  await shot(tv, 'sort-ecran');
  // La carte n'a pas changé ; le MJ, lui seul, a l'orc touché à régler.
  const { blows, ...scene } = room().map, orcId = scene.tokens.find(token => token.name === 'Orc').id;
  expect(JSON.stringify(scene)).toBe(before);
  expect(blows).toMatchObject([{ slot: hero.slot ?? 0, cast: true, rows: [{ tokenId: orcId, lost: 0 }] }]);
  await expect(pc.locator('.strike-card')).toContainText('Boule de feu');
  for (const page of [ada, tv]) { await expect(page.locator('.strike-card')).toBeHidden(); expect(await page.evaluate(() => tacticalMapState.blows)).toBeUndefined(); }
  await expect.poll(async () => (await spells(ada)).casts.length, { timeout: 8000 }).toBe(0);
  expect(problems).toEqual([]);
});

test('au PC, souris et clavier ; Échap annule ; une aura part sans viser', async ({ browser }) => {
  const { pc, ada, problems, hero } = await tableOf(browser, { player: { viewport: { width: 1280, height: 860 } } });
  const { spellId } = await ask(ada, 'spell:save', { target: { slot: hero.slot }, spell: { name: 'Mur de ronces', form: 'wall', matter: 'brambles', duration: 1 } });
  await ask(ada, 'spell:save', { target: { slot: hero.slot }, spell: { name: 'Halo', form: 'aura', matter: 'light', duration: 1 } });
  const open = async name => { await ada.locator('#btn-my-spells').click(); await ada.getByRole('button', { name: `Lancer ${name}` }).click(); await closed(ada); };
  await open('Mur de ronces');
  await ada.keyboard.press('Escape');
  await expect(ada.locator('.spell-bar')).toBeHidden();
  // Clavier : une case à droite de la visée de départ, puis Entrée.
  await open('Mur de ronces');
  const start = await ada.evaluate(() => document.activeElement.id);
  expect(start).toBe('tactical-map-canvas');
  await ada.keyboard.press('ArrowDown');
  await ada.keyboard.press('ArrowRight');
  await expect(ada.locator('#announcer')).toContainText('Vise colonne');
  await ada.keyboard.press('Enter');
  await expect.poll(async () => (await spells(pc)).casts.length).toBe(1);
  expect(room().map.tokens.find(token => token.id === hero.id)).toMatchObject({ x: hero.x, y: hero.y }); // les flèches n'ont pas bougé le pion
  await ada.waitForTimeout(750);
  // Souris : un clic suffit.
  await open('Mur de ronces');
  const point = await at(ada, 520, 260);
  await ada.mouse.move(point.x, point.y);
  await settled(ada);
  await shot(ada, 'viser-pc');
  await ada.mouse.click(point.x, point.y);
  await expect.poll(async () => (await spells(pc)).casts.at(-1)?.to.x).toBeCloseTo(520, -1);
  await ada.waitForTimeout(750);
  await open('Halo');
  await expect.poll(async () => (await spells(pc)).casts.at(-1)?.form).toBe('aura');
  await expect(ada.locator('.spell-bar')).toBeHidden();

  // Le MJ change le sort depuis la fiche, puis coupe les sorts des joueurs.
  await pc.evaluate(slot => openSheet({ slot }), hero.slot);
  await pc.getByRole('button', { name: 'Modifier Mur de ronces' }).click();
  const composer = pc.getByRole('dialog', { name: 'Modifier le sort' });
  await expect(composer.getByRole('combobox', { name: 'Son' })).toBeVisible();
  await composer.getByRole('slider', { name: 'Taille' }).fill('6');
  await composer.getByRole('button', { name: 'Enregistrer' }).click();
  await expect.poll(() => room().characters.find(c => c.slot === hero.slot).spells.find(spell => spell.id === spellId).size).toBe(6);
  await ask(pc, 'campaign:update_settings', { settings: { spells: false } });
  await open('Mur de ronces').catch(() => {});
  await expect(ada.locator('#toasts')).toContainText('Le MJ a coupé les effets de sorts');
  expect(problems).toEqual([]);
});

test('un sort connu remplit les réglages ; une chaîne se vise au doigt, puis au clavier', async ({ browser }) => {
  const { pc, ada, problems, hero } = await tableOf(browser);
  await ada.locator('#nav-tab-table').tap();
  await ada.locator('#my-hero').getByRole('button', { name: 'Sorts' }).tap();
  await ada.getByRole('button', { name: 'Nouveau sort' }).tap();
  const composer = ada.getByRole('dialog', { name: 'Nouveau sort' });
  await composer.getByRole('combobox', { name: 'Partir d’un sort connu' }).selectOption('Chaîne d’éclairs');
  await expect(composer.getByRole('textbox', { name: 'Nom du sort' })).toHaveValue('Chaîne d’éclairs');
  await expect(composer.locator('summary').first()).toContainText('Chaîne');
  await expect(composer.getByRole('img')).toHaveAttribute('aria-label', 'Aperçu : Chaîne, foudre, explosion');
  await accessible(ada);
  await shot(ada, 'modele');
  // Les listes repliées s'ouvrent au doigt, et le réglage reste modifiable.
  await composer.locator('summary').nth(2).tap();
  await composer.getByRole('radio', { name: 'Rupture' }).tap();
  await accessible(ada);
  await shot(ada, 'familles');
  await composer.getByRole('button', { name: 'Ajouter à la fiche' }).tap();
  await expect(composer).toHaveCount(0);
  await ada.getByRole('button', { name: 'Lancer Chaîne d’éclairs' }).tap();
  await closed(ada);
  const bar = ada.getByRole('group', { name: 'Viser', exact: true });
  await expect(bar).toContainText('Touchez jusqu’à 4 cibles');
  for (const [x, y] of [[420, 360], [300, 480], [450, 560]]) { const spot = await at(ada, x, y); await ada.touchscreen.tap(spot.x, spot.y); }
  await expect(bar).toContainText('3 cibles sur 4');
  await bar.getByRole('button', { name: 'Retirer la dernière' }).tap();
  await expect(bar).toContainText('2 cibles sur 4');
  expect(await ada.evaluate(() => spellStatus().aim?.y)).toBeCloseTo(480, -1); // le cercle retiré ne reste pas à l'écran
  await settled(ada);
  await shot(ada, 'viser-chaine');
  await accessible(ada);
  await bar.getByRole('button', { name: 'Lancer' }).tap();
  await expect.poll(async () => (await spells(pc)).casts[0]).toMatchObject({ form: 'chain', ending: 'shatter' });
  const cast = (await spells(pc)).casts[0];
  expect(cast.more).toHaveLength(1);
  expect(Math.abs(cast.to.x - 420) + Math.abs(cast.more[0].y - 480)).toBeLessThan(6);
  await ada.waitForTimeout(800);
  await shot(ada, 'chaine');
  // Clavier : Espace choisit, Entrée lance.
  await pc.evaluate(slot => castSpell({ slot }, charactersCache.get(slot).spells[0]), hero.slot);
  await pc.keyboard.press('Space');
  await pc.keyboard.press('ArrowRight');
  await pc.keyboard.press('Space');
  await expect(pc.locator('.spell-bar')).toContainText('2 cibles sur 4');
  await pc.keyboard.press('Enter');
  await expect.poll(async () => (await spells(pc)).casts.at(-1)?.more?.length).toBe(1);
  await expect(pc.locator('.spell-bar')).toBeHidden();
  expect(problems).toEqual([]);
});

test('les Gardiens suivent le pion, et s’effacent quand il disparaît', async ({ browser }) => {
  const { pc, ada, problems, hero } = await tableOf(browser, { player: { viewport: { width: 1280, height: 860 } } });
  const { npc } = await ask(pc, 'npc:save', { fields: { name: 'Prêtre' } });
  const { tokens: [priest] } = await ask(pc, 'npc:place', { npcId: npc.id, x: 500, y: 300 });
  const { spellId } = await ask(pc, 'spell:save', { target: { npcId: npc.id }, spell: { name: 'Esprits', form: 'guardians', matter: 'spirit', size: 6, duration: 10 } });
  await ask(pc, 'spell:cast', { target: { npcId: npc.id }, spellId });
  for (const page of [pc, ada]) await expect.poll(async () => (await spells(page)).casts[0]?.form).toBe('guardians');
  await ask(pc, 'map:move_token', { tokenId: priest.id, x: 650, y: 400 });
  for (const page of [pc, ada]) await expect.poll(async () => (await spells(page)).casts[0]?.to).toMatchObject({ x: 650, y: 400 });
  await shot(ada, 'gardiens');
  await ask(pc, 'token:set_condition', { tokenId: priest.id, conditionId: 'invisible', duration: 5 });
  await expect.poll(async () => (await spells(ada)).casts.length).toBe(0);
  expect((await spells(pc)).casts).toHaveLength(1);
  expect(problems).toEqual([]);
});

test('un sort posé reste sur la carte, se diminue, se retire et finit avec ses manches', async ({ browser }) => {
  const { pc, ada, tv, problems } = await tableOf(browser, { screen: true });
  const placed = async page => (await spells(page)).placed;
  await ada.locator('#nav-tab-table').tap();
  await ada.locator('#my-hero').getByRole('button', { name: 'Sorts' }).tap();
  await ada.getByRole('dialog', { name: 'Sorts de Ada' }).getByRole('button', { name: 'Nouveau sort' }).tap();
  const composer = ada.getByRole('dialog', { name: 'Nouveau sort' }), stays = composer.getByRole('slider', { name: 'Reste sur la carte' });
  await composer.getByRole('combobox', { name: 'Partir d’un sort connu' }).selectOption('Boule de feu');
  await expect(stays).toBeHidden(); // un projectile ne fait que passer
  await composer.getByRole('combobox', { name: 'Partir d’un sort connu' }).selectOption('Toile d’araignée');
  await expect(stays).toHaveValue('20');
  await stays.fill('3');
  await expect(stays).toHaveAttribute('aria-valuetext', '3 manches');
  await stays.scrollIntoViewIfNeeded();
  await accessible(ada);
  await shot(ada, 'reste-composer');
  await composer.getByRole('button', { name: 'Ajouter à la fiche' }).tap();
  await expect(ada.getByRole('dialog', { name: 'Sorts de Ada' })).toContainText('3 manches');
  await ada.getByRole('button', { name: 'Lancer Toile d’araignée' }).tap();
  const target = await at(ada, 450, 420);
  await ada.touchscreen.tap(target.x, target.y);
  await ada.getByRole('group', { name: 'Viser', exact: true }).getByRole('button', { name: 'Lancer' }).tap();
  for (const page of [ada, pc, tv]) await expect.poll(async () => (await placed(page))[0]).toMatchObject({ form: 'square', size: 4, to: { x: 450, y: 420 } });
  await expect.poll(async () => (await spells(ada)).casts.length, { timeout: 8000 }).toBe(0);
  await ada.waitForTimeout(600);
  await shot(ada, 'reste-telephone');
  await shot(tv, 'reste-ecran');
  await expect(tv.locator('#btn-placed-spells')).toBeHidden();

  // Quelqu'un qui recharge sa page retrouve le sort.
  await tv.reload();
  await expect.poll(async () => (await placed(tv)).length).toBe(1);

  // Le MJ diminue, par un clic droit sur le sort.
  const spot = await at(pc, 450, 420);
  await pc.mouse.click(spot.x, spot.y, { button: 'right' });
  const list = pc.getByRole('dialog', { name: 'Sorts sur la carte' });
  await expect(list).toContainText('encore 3 manches');
  await accessible(pc);
  await list.getByRole('button', { name: 'Diminuer Toile d’araignée' }).click();
  const less = pc.getByRole('dialog', { name: 'Diminuer : Toile d’araignée' });
  await less.getByRole('slider', { name: 'Manches restantes' }).fill('2');
  await less.getByRole('slider', { name: 'Taille' }).fill('2');
  await accessible(pc);
  await shot(pc, 'reste-diminuer');
  await less.getByRole('button', { name: 'Enregistrer' }).click();
  await expect(list).toContainText('encore 2 manches');
  await shot(pc, 'reste-liste');
  for (const page of [ada, pc, tv]) await expect.poll(async () => (await placed(page))[0]?.size).toBe(2);
  await pc.keyboard.press('Escape');
  await closed(pc);

  // Deux manches passent : il finit sur tous les écrans.
  await ask(pc, 'turn:roll_initiative');
  const round = async () => { const now = room().map.turnSystem.round; while (room().map.turnSystem.round === now) await ask(pc, 'turn:next'); };
  await round();
  await expect.poll(() => ada.evaluate(() => tacticalMapState.spells[0]?.rounds)).toBe(1);
  await round();
  for (const page of [ada, pc, tv]) await expect.poll(async () => (await placed(page)).length).toBe(0);
  for (const page of [ada, pc]) await expect(page.locator('#btn-placed-spells')).toBeHidden();

  // Ada en repose un et le retire elle-même, par un appui long sur la carte.
  await ada.evaluate(() => { const hero = getMyCharacter(); return new Promise(done => socket.emit('spell:cast', { roomId: CURRENT_ROOM, target: { slot: hero.slot }, spellId: hero.spells[0].id, to: { x: 450, y: 420 } }, done)); });
  await expect.poll(async () => (await placed(ada)).length).toBe(1);
  await expect(ada.locator('#btn-placed-spells')).toHaveText('Sorts : 1');
  await ada.evaluate(({ x, y }) => { touchStart = { clientX: x, clientY: y, pointerType: 'touch' }; longPressMap(); }, await at(ada, 450, 420));
  const mine = ada.getByRole('dialog', { name: 'Sorts sur la carte' });
  await expect(mine.getByRole('button', { name: /Diminuer/ })).toHaveCount(0);
  await accessible(ada);
  await shot(ada, 'reste-retirer');
  await mine.getByRole('button', { name: 'Retirer Toile d’araignée' }).tap();
  await closed(ada);
  for (const page of [ada, pc, tv]) await expect.poll(async () => (await placed(page)).length).toBe(0);
  expect(problems).toEqual([]);
});

test('le MJ déplace un sort posé : souris, clavier, Échap, sort terminé en route ; le joueur et l’écran suivent', async ({ browser }) => {
  const { pc, ada, tv, problems, hero } = await tableOf(browser, { screen: true });
  const target = { slot: hero.slot }, placed = async page => (await spells(page)).placed[0];
  await pc.evaluate(() => { mapCamera.zoom = 1; mapCamera.x = mapCamera.y = 0; requestMapRender(); });
  const { spellId } = await ask(pc, 'spell:save', { target, spell: { name: 'Mur de feu', form: 'wall', matter: 'fire', size: 4, duration: 1, rounds: 5 } });
  await ask(pc, 'spell:cast', { target, spellId, to: { x: 450, y: 300 } });
  for (const page of [pc, ada, tv]) await expect.poll(async () => (await placed(page))?.to).toMatchObject({ x: 450, y: 300 });
  await expect.poll(async () => (await spells(pc)).casts.length, { timeout: 8000 }).toBe(0);
  const open = async (x, y) => {
    const spot = await at(pc, x, y);
    await pc.mouse.click(spot.x, spot.y, { button: 'right' });
    await pc.getByRole('button', { name: 'Déplacer Mur de feu' }).click();
    await closed(pc);
  };
  const bar = pc.getByRole('group', { name: 'Déplacer Mur de feu' });

  // Échap ne change rien.
  await open(450, 300);
  await expect(bar).toContainText('0 m, 0 case.');
  await pc.keyboard.press('Escape');
  await expect(bar).toBeHidden();
  expect(room().map.spells[0].x).toBe(450);

  // Souris et pivot : la distance s'affiche, puis le sort glisse sur tous les écrans.
  await open(450, 300);
  const goal = await at(pc, 600, 300);
  await pc.mouse.move(goal.x, goal.y);
  await expect(bar).toContainText('3 cases.');
  await expect(bar.getByRole('slider', { name: 'Orientation' })).toHaveValue('0');
  await pc.keyboard.press('e');
  await pc.keyboard.press('e');
  await expect(bar.getByRole('slider', { name: 'Orientation' })).toHaveAttribute('aria-valuetext', '30°');
  await shot(pc, 'deplacer-pc');
  await pc.mouse.click(goal.x, goal.y);
  await expect.poll(async () => (await placed(ada)).gliding).toBe(true);
  await expect(bar).toBeHidden();
  for (const page of [pc, ada, tv]) {
    await expect.poll(async () => (await placed(page)).to).toMatchObject({ x: 600, y: 300 });
    expect((await placed(page)).angle).toBeCloseTo(Math.PI / 6);
    await expect.poll(async () => (await placed(page)).gliding).toBeUndefined();
  }
  expect(room().map.spells[0].rounds).toBe(5);
  await shot(pc, 'deplacer-pose');

  // Clavier seul.
  await pc.locator('#btn-placed-spells').press('Enter');
  await pc.getByRole('button', { name: 'Déplacer Mur de feu' }).press('Enter');
  await closed(pc);
  await pc.keyboard.press('ArrowDown');
  await pc.keyboard.press('ArrowDown');
  await pc.keyboard.press('Enter');
  await expect.poll(() => room().map.spells[0].y).toBeGreaterThan(350);
  await pc.keyboard.press('Control+z');
  await expect.poll(() => room().map.spells[0].y).toBe(300);
  await expect.poll(async () => (await placed(pc)).to.y).toBe(300); // l'écran du MJ l'a reçu

  // Terminé pendant le geste.
  await expect(bar).toBeHidden();
  await open(600, 300);
  await ask(pc, 'spell:end', { spellId: room().map.spells[0].id });
  await expect(pc.getByText('Déplacement annulé : le sort n’est plus sur la carte.')).toBeVisible();
  await expect(bar).toBeHidden();

  // Une aura suit son pion ; un joueur n'a pas le bouton.
  const aura = await ask(pc, 'spell:save', { target, spell: { name: 'Halo', form: 'aura', matter: 'light', size: 3, duration: 1, rounds: 5 } });
  await ask(pc, 'spell:cast', { target, spellId: aura.spellId });
  await expect.poll(() => room().map.spells.length).toBe(1);
  await pc.waitForTimeout(750);
  await ask(pc, 'spell:cast', { target, spellId, to: { x: 450, y: 300 } });
  await expect(ada.locator('#btn-placed-spells')).toHaveText('Sorts : 2');
  for (const page of [pc, ada]) await page.evaluate(() => openPlacedSpells());
  await expect(pc.getByRole('dialog').getByRole('button', { name: /^Déplacer/ })).toHaveCount(1);
  await expect(ada.getByRole('dialog').getByRole('button', { name: /^Retirer/ })).toHaveCount(2);
  await expect(ada.getByRole('dialog').getByRole('button', { name: /^Déplacer/ })).toHaveCount(0);
  await accessible(pc);
  expect(problems).toEqual([]);
});

test('au téléphone, le MJ déplace un sort au doigt ; animations coupées, il change de place aussitôt', async ({ browser }) => {
  const { pc, ada, problems, hero } = await tableOf(browser, { player: { ...devices['Pixel 7'], reducedMotion: 'reduce' } });
  const context = await browser.newContext({ ...devices['Pixel 7'], storageState: await pc.context().storageState() });
  contexts.push(context);
  const phone = await context.newPage();
  phone.on('pageerror', error => problems.push(error.message));
  await phone.goto(url);
  await phone.evaluate(() => sessionReady);
  await phone.locator('#roomId').fill('Crypte');
  await phone.locator('#username').fill('Sam');
  await phone.locator('#btn-join').tap();
  await expect(phone.locator('body')).toHaveClass(/is-joined/);
  await phone.evaluate(() => { switchView('map'); showTable(false); mapCamera.zoom = 0.7; mapCamera.x = 0; mapCamera.y = 60; requestMapRender(); });
  const target = { slot: hero.slot };
  const { spellId } = await ask(pc, 'spell:save', { target, spell: { name: 'Nuage', form: 'cloud', matter: 'poison', size: 3, duration: 1, rounds: 5 } });
  await ask(pc, 'spell:cast', { target, spellId, to: { x: 300, y: 500 } });
  await expect(phone.locator('#btn-placed-spells')).toHaveText('Sorts : 1');
  await phone.locator('#btn-placed-spells').tap();
  await phone.getByRole('button', { name: 'Déplacer Nuage' }).tap();
  const bar = phone.getByRole('group', { name: 'Déplacer Nuage' });
  await expect(bar.getByRole('slider')).toBeHidden(); // un nuage n'a pas de sens
  await phone.evaluate(() => { mapCamera.zoom = 0.7; mapCamera.x = 0; mapCamera.y = 60; requestMapRender(); });
  const goal = await at(phone, 400, 300);
  await phone.touchscreen.tap(goal.x, goal.y);
  await expect.poll(async () => (await spells(phone)).aim).toMatchObject({ x: 400 });
  expect(room().map.spells[0].x).toBe(300);
  await shot(phone, 'deplacer-tel');
  await bar.getByRole('button', { name: 'Poser ici' }).tap();
  await expect.poll(async () => (await spells(ada)).placed[0].to.x).toBe(400);
  expect((await spells(ada)).placed[0].gliding).toBeUndefined();
  await expect(bar).toBeHidden();
  expect(problems).toEqual([]);
});

test('concentration : la case, la marque, le jet au téléphone et au PC, puis le remplacement', async ({ browser }) => {
  const { pc, ada, problems, hero } = await tableOf(browser, { player: { ...devices['Pixel 7'], reducedMotion: 'reduce' } });
  const target = { slot: hero.slot }, mapOf = page => page.evaluate(() => { document.querySelectorAll('dialog[open]').forEach(box => box.close()); switchView('map'); showTable(false); });
  await ada.evaluate(slot => composeSpell({ slot }), hero.slot);
  const composer = ada.locator('dialog[open]'), box = composer.getByRole('checkbox', { name: 'Demande de la concentration' });
  await expect(box).toBeHidden(); // un sort bref n'en demande pas
  await composer.getByLabel('Partir d’un sort connu').selectOption({ label: 'Toile d’araignée' });
  await expect(box).toBeChecked();
  await box.scrollIntoViewIfNeeded();
  await shot(ada, 'concentration-case');
  await accessible(ada);
  await composer.getByRole('button', { name: 'Ajouter à la fiche' }).tap();
  await expect(composer).toBeHidden();
  const [web] = room().characters.find(c => c.slot === hero.slot).spells;
  expect(web.concentration).toBe(true);
  await ask(ada, 'spell:cast', { target, spellId: web.id, to: { x: 400, y: 300 } });
  await mapOf(ada);
  for (const page of [ada, pc]) await expect.poll(() => page.evaluate(() => tacticalMapState.tokens.filter(isConcentrating).length)).toBe(1);
  // Deux blessures : deux jets, le même pour les deux.
  await ask(pc, 'char:update_full', { slot: hero.slot, fields: { maxHp: 90, hp: 90 } });
  await ask(pc, 'char:update_vitals', { slot: hero.slot, hpChange: -26 });
  await ask(pc, 'char:update_vitals', { slot: hero.slot, hpChange: -4 });
  const phoneBar = ada.getByRole('group', { name: 'Concentration', exact: true }), pcBar = pc.getByRole('group', { name: 'Concentration', exact: true });
  await expect(phoneBar).toContainText('Toile d’araignée : jet de concentration, DD 13');
  await expect(phoneBar).toContainText('Encore 1 jet ensuite.');
  await expect(pcBar).toContainText('DD 13');
  await shot(ada, 'concentration-tel');
  await shot(pc, 'concentration-pc');
  await accessible(ada);
  await accessible(pc);
  await phoneBar.getByRole('button', { name: 'Maintenir' }).tap();
  await expect(pcBar).toContainText('DD 10');
  await expect(pcBar).not.toContainText('Encore');
  // Lancer un autre sort à concentration annonce ce qu'il remplace.
  const { spellId } = await ask(pc, 'spell:save', { target, spell: { name: 'Lune', form: 'sky', matter: 'light', rounds: 5, concentration: true } });
  await expect.poll(() => ada.evaluate(slot => charactersCache.get(slot).spells.length, hero.slot)).toBe(2);
  await ada.evaluate(([slot, id]) => castSpell({ slot }, charactersCache.get(slot).spells.find(spell => spell.id === id)), [hero.slot, spellId]);
  await expect(ada.getByRole('group', { name: 'Viser' })).toContainText('Remplace : Toile d’araignée.');
  await shot(ada, 'concentration-remplace');
  await ada.getByRole('group', { name: 'Viser' }).getByRole('button', { name: 'Lancer' }).tap();
  await expect.poll(() => room().map.spells.map(spell => spell.name)).toEqual(['Lune']);
  await expect(pcBar).toBeHidden();
  // Au clavier, le MJ rompt : le sort s'efface partout et la carte reprend la main.
  await ask(pc, 'char:update_vitals', { slot: hero.slot, hpChange: -2 });
  await pcBar.getByRole('button', { name: 'Rompre' }).focus();
  await pc.keyboard.press('Enter');
  await expect(phoneBar).toBeHidden();
  await expect(pcBar).toBeHidden();
  await expect.poll(() => pc.evaluate(() => document.activeElement === mapCanvas)).toBe(true);
  await expect.poll(async () => (await spells(ada)).placed.length).toBe(0);
  expect(await ada.evaluate(() => tacticalMapState.tokens.some(isConcentrating))).toBe(false);
  expect(problems).toEqual([]);
});

test('huit sorts posés : cadence réduite, peu de grains, et une image fixe quand les animations sont coupées', async ({ browser }) => {
  const { pc, ada, problems, hero } = await tableOf(browser, { player: { viewport: { width: 1280, height: 860 }, reducedMotion: 'reduce' } });
  const forms = [['guardians', 'spirit'], ['circle', 'fire'], ['square', 'web'], ['wall', 'force'], ['dome', 'arcane'], ['sky', 'light'], ['weapon', 'light'], ['aura', 'ice']];
  for (const [i, [form, matter]] of forms.entries()) {
    const { spellId } = await ask(pc, 'spell:save', { target: { slot: hero.slot }, spell: { name: form, form, matter, size: 3, duration: 1, rounds: 5 } });
    await expect.poll(async () => (await ask(pc, 'spell:cast', { target: { slot: hero.slot }, spellId, to: { x: 150 + (i % 4) * 200, y: 200 + Math.floor(i / 4) * 300 } })).success).toBe(true);
  }
  for (const page of [pc, ada]) await expect.poll(async () => (await spells(page)).placed.length).toBe(8);
  await expect.poll(async () => (await spells(pc)).casts.length, { timeout: 15000 }).toBe(0);
  await expect.poll(async () => (await spells(ada)).casts.length, { timeout: 15000 }).toBe(0);
  await pc.waitForTimeout(500);
  const drawn = await pc.evaluate(() => new Promise(done => {
    const plain = CanvasRenderingContext2D.prototype.clearRect; let count = 0;
    CanvasRenderingContext2D.prototype.clearRect = function (...args) { if (this.canvas.classList.contains('spells')) count++; return plain.apply(this, args); };
    setTimeout(() => { CanvasRenderingContext2D.prototype.clearRect = plain; done(count); }, 1000);
  }));
  expect(drawn).toBeGreaterThan(2);
  expect(drawn).toBeLessThan(20);
  expect((await spells(pc)).grains).toBeLessThanOrEqual(130);
  await shot(pc, 'reste-huit');
  // Image fixe : pas un pixel ne bouge, sauf quand le pion suivi se déplace.
  expect(await spells(ada)).toMatchObject({ grains: 0, moving: false });
  const picture = () => ada.locator('canvas.spells').evaluate(canvas => canvas.toDataURL());
  const first = await picture();
  await ada.waitForTimeout(400);
  expect((await picture()) === first).toBe(true);
  await shot(ada, 'reste-fige');
  await ask(pc, 'map:move_token', { tokenId: hero.id, x: 500, y: 350 });
  await expect.poll(async () => (await spells(ada)).placed.find(spell => spell.form === 'guardians').to).toMatchObject({ x: 500, y: 350 });
  // La liste des pions les décrit pour un lecteur d'écran.
  await ada.locator('#btn-token-list').click();
  await expect(ada.locator('dialog[open]')).toContainText('Sorts sur la carte');
  await accessible(ada);
  await ada.keyboard.press('Escape');
  await ask(pc, 'turn:roll_initiative');
  await ask(pc, 'turn:end_combat');
  for (const page of [pc, ada]) await expect.poll(async () => (await spells(page)).placed.length).toBe(0);
  expect(problems).toEqual([]);
});

test('nouvelles briques : la grêle au téléphone, un nuage qui reste, un lien et un croissant au PC', async ({ browser }) => {
  const { pc, ada, problems, hero } = await tableOf(browser);
  await ask(pc, 'map:add_token', { token: { name: 'Orc', type: 'monster', x: 480, y: 420, hp: 9, maxHp: 9 } });
  await ada.locator('#nav-tab-table').tap();
  await ada.locator('#my-hero').getByRole('button', { name: 'Sorts' }).tap();
  await ada.getByRole('dialog', { name: 'Sorts de Ada' }).getByRole('button', { name: 'Nouveau sort' }).tap();
  const composer = ada.getByRole('dialog', { name: 'Nouveau sort' });
  for (const list of await composer.locator('.spell-picks summary').all()) await list.tap();
  await composer.getByRole('textbox', { name: 'Nom du sort' }).fill('Grêle');
  for (const name of ['Pluie', 'Glace', 'Rupture']) await composer.getByRole('radio', { name, exact: true }).tap();
  await expect(composer.getByRole('img')).toHaveAttribute('aria-label', 'Aperçu : Pluie, glace, rupture');
  await expect(composer).toContainText('Minéral');
  await expect(composer).toContainText('Altération');
  await expect(composer.getByRole('slider', { name: 'Reste sur la carte' })).toBeVisible();
  await accessible(ada);
  await shot(ada, 'briques-composer');
  await composer.getByRole('radio', { name: 'Lien', exact: true }).tap();
  await expect(composer.getByRole('slider', { name: 'Reste sur la carte' })).toBeHidden();
  await composer.getByRole('radio', { name: 'Pluie', exact: true }).tap();
  await composer.getByRole('button', { name: 'Ajouter à la fiche' }).tap();
  await ada.getByRole('button', { name: 'Lancer Grêle' }).tap();
  const spot = await at(ada, 480, 420);
  await ada.touchscreen.tap(spot.x, spot.y);
  await ada.getByRole('group', { name: 'Viser', exact: true }).getByRole('button', { name: 'Lancer' }).tap();
  for (const page of [ada, pc]) await expect.poll(async () => (await spells(page)).casts[0]).toMatchObject({ form: 'rain', matter: 'ice', ending: 'shatter', to: { x: 480, y: 420 } });
  await ada.waitForTimeout(1100);
  await shot(ada, 'briques-grele');

  // Le MJ lance pour Ada : un nuage qui reste, puis un lien et un croissant visés à la souris.
  const target = { slot: hero.slot };
  const learn = async spell => (await ask(pc, 'spell:save', { target, spell })).spellId;
  const cloud = await learn({ name: 'Essaim', form: 'cloud', matter: 'insects', size: 5, duration: 1, rounds: 3 });
  await expect.poll(async () => (await ask(pc, 'spell:cast', { target, spellId: cloud, to: { x: 800, y: 300 } })).success).toBe(true);
  for (const page of [ada, pc]) await expect.poll(async () => (await spells(page)).placed[0]?.form).toBe('cloud');
  for (const [name, form, matter, ending] of [['Emprise', 'tether', 'tentacles', 'bind'], ['Fauche', 'crescent', 'metal', 'slash']]) {
    const id = await learn({ name, form, matter, ending, size: 3, duration: 2 });
    await expect.poll(() => pc.evaluate(([slot, id]) => Boolean(charactersCache.get(slot).spells?.some(spell => spell.id === id)), [hero.slot, id])).toBe(true);
    await expect.poll(async () => (await spells(pc)).casts.length, { timeout: 9000 }).toBe(0);
    await pc.evaluate(([slot, id]) => { mapCamera.zoom = 0.9; mapCamera.x = 40; mapCamera.y = 40; castSpell({ slot }, charactersCache.get(slot).spells.find(spell => spell.id === id)); }, [hero.slot, id]);
    const orc = await at(pc, 480, 420);
    await pc.mouse.move(orc.x, orc.y);
    await settled(pc);
    await shot(pc, `briques-viser-${form}`);
    await pc.mouse.click(orc.x, orc.y);
    for (const page of [ada, pc]) await expect.poll(async () => (await spells(page)).casts.at(-1)).toMatchObject({ form, matter, ending, from: { x: 300, y: 300 }, to: { x: 480, y: 420 } });
    await pc.waitForTimeout(1300);
    await shot(pc, `briques-${form}`);
  }
  expect((await spells(ada)).placed).toHaveLength(1);
  expect(problems).toEqual([]);
});

test('en anglais, les modèles et les familles sont traduits', async ({ browser }) => {
  const { ada, problems, hero } = await tableOf(browser, { player: { viewport: { width: 1280, height: 860 }, locale: 'en-GB' } });
  await ada.locator('#btn-my-spells').click();
  await ada.getByRole('button', { name: 'New spell' }).click();
  const composer = ada.getByRole('dialog', { name: 'New spell' });
  await composer.getByRole('combobox', { name: 'Start from a known spell' }).selectOption('Cure Wounds');
  await expect(composer.getByRole('textbox').first()).toHaveValue('Cure Wounds');
  await expect(composer).toContainText('Self and movement');
  for (const name of ['Force', 'Spectre', 'Web', 'Rain', 'Tether', 'Insects', 'Petrify']) await expect(composer.getByRole('radio', { name, exact: true })).toHaveCount(1);
  await accessible(ada);
  await shot(ada, 'anglais');
  expect(problems).toEqual([]);
});

test('animations coupées : le sort se montre sans bouger, le pion prend la pose', async ({ browser }) => {
  const { pc, ada, problems, hero } = await tableOf(browser, { player: { viewport: { width: 1280, height: 860 }, reducedMotion: 'reduce' } });
  await ask(ada, 'spell:save', { target: { slot: hero.slot }, spell: { name: 'Onde', form: 'circle', matter: 'water', ending: 'wave', duration: 1 } });
  await expect.poll(() => ada.evaluate(slot => charactersCache.get(slot).spells?.length, hero.slot)).toBe(1);
  await ada.evaluate(slot => castSpell({ slot }, charactersCache.get(slot).spells[0]), hero.slot);
  await ada.keyboard.press('Enter');
  await expect.poll(async () => (await spells(ada)).casts.length).toBe(1);
  expect(await spells(ada)).toMatchObject({ grains: 0, moving: false });
  // Dessiné, puis identique au pixel près un moment plus tard.
  const picture = () => ada.locator('canvas.spells').evaluate(canvas => canvas.toDataURL());
  await expect(ada.locator('canvas.spells')).toHaveAttribute('data-casts', '1');
  const first = await picture();
  await ada.waitForTimeout(500);
  expect((await picture()) === first).toBe(true);
  await shot(ada, 'fige');
  await expect.poll(async () => (await spells(ada)).casts.length, { timeout: 5000 }).toBe(0);
  await ask(pc, 'char:update_vitals', { slot: hero.slot, hpChange: -999 });
  await expect.poll(() => ada.evaluate(() => getMyPlayerToken().hp)).toBe(0);
  expect(await ada.evaluate(() => tokenLife())).toEqual({ reactions: [], moving: false });
  expect(problems).toEqual([]);
});

test('pions vivants : coup, soin, état et chute se voient, puis la carte se repose', async ({ browser }) => {
  const { pc, ada, problems } = await tableOf(browser);
  const { token: orc } = await ask(pc, 'map:add_token', { token: { name: 'Orc', type: 'monster', x: 400, y: 420, hp: 9, maxHp: 9 } });
  await expect.poll(() => ada.evaluate(() => tacticalMapState.tokens.length)).toBe(2);
  await ada.evaluate(() => { window.felt = []; const { followTokens } = window; window.followTokens = () => { followTokens(); felt.push(...tokenLife().reactions.map(r => `${r.kind}${r.delta ?? ''}`)); }; });
  const felt = () => ada.evaluate(() => felt);
  await ask(pc, 'map:update_token', { tokenId: orc.id, fields: { hp: 5 } });
  await expect.poll(felt).toContain('hit-4');
  await shot(ada, 'coup');
  await ask(pc, 'map:update_token', { tokenId: orc.id, fields: { hp: 7 } });
  await expect.poll(felt).toContain('heal2');
  await ask(pc, 'token:set_condition', { tokenId: orc.id, conditionId: 'poisoned', duration: 3 });
  await expect.poll(felt).toContain('condition');
  await ask(pc, 'map:update_token', { tokenId: orc.id, fields: { hp: 0 } });
  await expect.poll(felt).toContain('fall');
  await expect.poll(() => ada.evaluate(() => tokenLife().moving), { timeout: 4000 }).toBe(false);
  await shot(ada, 'chute');
  // PV cachés : rien ne bouge, sinon le coup se devinerait.
  await ask(pc, 'campaign:update_settings', { settings: { monsterHp: false } });
  await ada.evaluate(() => { felt.length = 0; });
  await ask(pc, 'map:update_token', { tokenId: orc.id, fields: { hp: 3 } });
  await ada.waitForTimeout(400);
  expect(await felt()).toEqual([]);
  expect(problems).toEqual([]);
});

const holds = async (ada, act) => { await act.down(); await expect.poll(async () => (await lock(ada))?.limit ?? null).not.toBe(null); };

test('crochetage au téléphone : le crochet casse trois fois, le MJ redonne les essais, puis la porte cède', async ({ browser }) => {
  test.setTimeout(60000);
  const { pc, ada, problems } = await tableOf(browser);
  const { wall } = await ask(pc, 'map:add_wall', { wall: { x1: 350, y1: 240, x2: 350, y2: 360, wallType: 'door' } });
  // Le MJ verrouille au clic droit et choisit la difficulté.
  await pc.evaluate(() => { mapCamera.zoom = 1; mapCamera.x = mapCamera.y = 0; requestMapRender(); });
  const door = await at(pc, 350, 300);
  await pc.mouse.click(door.x, door.y, { button: 'right' });
  const editor = pc.getByRole('dialog', { name: 'Porte' });
  await editor.getByRole('button', { name: 'Verrouiller', exact: true }).click();
  await expect(editor.getByRole('button', { name: 'Déverrouiller' })).toBeVisible();
  await editor.getByRole('combobox', { name: 'Crochetage' }).selectOption('master');
  await expect.poll(() => room().map.walls[0].lockLevel).toBe('master');
  await expect(editor).toContainText('Personne n’a entamé');
  await accessible(pc);

  await expect.poll(() => ada.evaluate(() => tacticalMapState.walls[0].canPick)).toBe(true);
  const tap = await at(ada, 350, 300);
  await ada.touchscreen.tap(tap.x, tap.y);
  const game = ada.getByRole('dialog', { name: 'Porte verrouillée' }), hold = game.getByRole('button', { name: 'Maintenir pour tourner' });
  await expect(game).toContainText('Difficulté : Maître');
  await expect(game).toContainText('3 essais');
  await accessible(ada);
  // Vrai doigt : glisser oriente le crochet, tenir le bouton force la serrure.
  const cdp = await ada.context().newCDPSession(ada), touch = (type, points) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: points });
  const view = await game.locator('canvas').boundingBox(), side = secret() > 0 ? -1 : 1;
  await touch('touchStart', [{ x: view.x + view.width / 2, y: view.y + 20 }]);
  await touch('touchMove', [{ x: view.x + view.width / 2 + side * 60, y: view.y + 60 }]);
  await touch('touchMove', [{ x: view.x + view.width / 2 + side * 130, y: view.y + view.height * 0.6 }]);
  await touch('touchEnd', []);
  expect((await lock(ada)).angle * side).toBeGreaterThan(80);
  await ada.evaluate(() => { window.buzzed = 0; navigator.vibrate = () => { buzzed++; return true; }; });
  const button = await hold.boundingBox(), spot = [{ x: button.x + button.width / 2, y: button.y + button.height / 2 }];
  for (let left = 2; left >= 0; left--) {
    await holds(ada, { down: () => touch('touchStart', spot) });
    if (left === 2) { await ada.waitForTimeout(500); await shot(ada, 'serrure'); }
    await expect.poll(async () => (await lock(ada)).left, { timeout: 5000 }).toBe(left);
    await touch('touchEnd', []);
  }
  expect(await ada.evaluate(() => buzzed)).toBeGreaterThan(5);
  await expect(game).toContainText('Demandez au MJ de vous en redonner');
  await expect(hold).toBeDisabled();
  await shot(ada, 'serrure-cassee');
  await editor.press('Escape');
  await closed(pc);
  await pc.mouse.click(door.x, door.y, { button: 'right' });
  await expect(editor).toContainText('Ada : 0 essai');
  await editor.getByRole('button', { name: 'Redonner les essais' }).click();
  await expect(editor).toContainText('Trois essais redonnés');
  await game.getByRole('button', { name: 'Réessayer' }).tap();
  await expect(game).toContainText('3 essais');

  // Au bon angle, la serrure tourne et la porte s'ouvre pour tous.
  await game.getByRole('slider', { name: 'Orientation du crochet' }).fill(String(secret()));
  await holds(ada, { down: () => touch('touchStart', spot) });
  await expect.poll(() => room().map.walls.find(item => item.id === wall.id).isOpen).toBe(true);
  await touch('touchEnd', []);
  await closed(ada);
  await expect.poll(() => pc.evaluate(() => tacticalMapState.walls[0].isOpen)).toBe(true);
  expect(problems).toEqual([]);
});

test('crochetage à la souris, au clavier et aux dés ; un coffre montre son contenu', async ({ browser }) => {
  test.setTimeout(60000);
  const { pc, ada, problems } = await tableOf(browser, { player: { viewport: { width: 1280, height: 860 } } });
  // Coffre rédigé par le MJ.
  await pc.evaluate(() => openPropEditModal(null, { x: 340, y: 340 }));
  await pc.locator('#prop-edit-name').fill('Coffre');
  await pc.locator('#prop-edit-doc').fill('Une carte au trésor');
  await pc.locator('#prop-edit-lock').selectOption('easy');
  await expect(pc.locator('#prop-edit-locked')).toBeChecked();
  await pc.locator('#btn-save-prop-edit').click();
  await expect.poll(() => ada.evaluate(() => tacticalMapState.props[0]?.canPick)).toBe(true);
  expect(await ada.evaluate(() => JSON.stringify(tacticalMapState.props))).not.toContain('trésor');
  const chest = await at(ada, 340, 340);
  await ada.mouse.click(chest.x, chest.y);
  await ada.getByRole('button', { name: 'Crocheter la serrure' }).click();
  const game = ada.getByRole('dialog', { name: 'Coffre' }), hold = game.getByRole('button', { name: 'Maintenir pour tourner' });
  await expect(hold).toBeFocused();
  // Clavier : flèches pour orienter, Espace maintenu. Relâcher à temps sauve le crochet.
  const away = secret() > 0 ? 'ArrowLeft' : 'ArrowRight';
  for (let i = 0; i < 45; i++) await ada.keyboard.press(away);
  expect(Math.abs((await lock(ada)).angle)).toBe(90);
  await holds(ada, { down: () => ada.keyboard.down('Space') });
  await ada.waitForTimeout(500);
  await ada.keyboard.up('Space');
  await expect.poll(async () => (await lock(ada)).limit).toBe(null);
  expect(await lock(ada)).toMatchObject({ left: 3 });
  expect((await lock(ada)).wear).toBeGreaterThan(0.08);
  await expect(game).toContainText('l’angle est loin');
  // Souris : survoler oriente, maintenir le clic tourne.
  const view = await game.locator('canvas').boundingBox(), angle = secret() * Math.PI / 180;
  await ada.mouse.move(view.x + view.width / 2 + Math.sin(angle) * 80, view.y + view.height * 0.6 - Math.cos(angle) * 80);
  await expect.poll(async () => Math.abs((await lock(ada)).angle - secret())).toBeLessThan(4);
  await shot(ada, 'serrure-pc');
  await ada.mouse.down();
  await expect.poll(() => room().map.props[0].lock.locked).toBe(false);
  await ada.mouse.up();
  await expect(ada.locator('#modal-prop-detail')).toContainText('Une carte au trésor');
  await expect(ada.locator('#prop-detail-state')).toHaveText('Ouvert');
  await ada.locator('#btn-close-modal-prop-detail').click();

  // Une porte, aux dés : les essais baissent, ou elle s'ouvre.
  const { wall } = await ask(pc, 'map:add_wall', { wall: { x1: 340, y1: 200, x2: 340, y2: 280, wallType: 'door' } });
  await ask(pc, 'lock:set', { target: { doorId: wall.id }, level: 'easy', locked: true });
  await expect.poll(() => ada.evaluate(() => tacticalMapState.walls[0]?.canPick)).toBe(true);
  await ada.evaluate(id => { pickLock({ doorId: id }); }, wall.id);
  const doorGame = ada.getByRole('dialog', { name: 'Porte verrouillée' });
  await doorGame.getByRole('button', { name: 'Lancer les dés à la place' }).click();
  await expect(doorGame.getByRole('status')).toContainText(/\d+ \(1d20\+4\) : (la serrure cède|le crochet casse)/, { timeout: 12000 });
  await expect.poll(async () => { const now = room().map.walls[0]; return now.isOpen || (await lock(ada))?.left === 2; }).toBe(true);
  expect(problems).toEqual([]);
});

test('un sort passe d’une fiche à l’autre dans un fichier, avec son image', async ({ browser }) => {
  const { pc, ada, problems, hero } = await tableOf(browser), adaOf = () => room().characters.find(c => c.name === 'Ada');
  await ada.evaluate(async slot => {
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = 64;
    canvas.getContext('2d').fillRect(10, 10, 40, 40);
    const image = new File([await new Promise(done => canvas.toBlob(done))], 'x.png', { type: 'image/png' });
    const imageUrl = await window.uploadImage(image, { maxSide: 512 });
    await window.VttUI.ask('spell:save', { target: { slot }, spell: { name: 'Nuée noire', form: 'cone', matter: 'poison', ending: 'mark', color: '#123456', size: 4, duration: 3, imageUrl } });
    window.openSpells({ slot });
  }, hero.slot);
  const mine = ada.getByRole('dialog', { name: 'Sorts de Ada' });
  await expect(mine.getByText('Nuée noire')).toBeVisible();
  await shot(ada, 'partage-sort');
  const [file] = await Promise.all([ada.waitForEvent('download'), mine.getByRole('button', { name: 'Exporter Nuée noire' }).tap()]);
  expect(file.suggestedFilename()).toBe('sort-nuee-noire.json');
  await expect(mine.getByText('Fichier enregistré.')).toBeVisible();
  await accessible(ada);
  // Le MJ le range chez un PNJ.
  const { npc } = await ask(pc, 'npc:save', { fields: { name: 'Sorcière' } });
  await expect.poll(() => pc.evaluate(() => sheetState().npcs.length)).toBe(1);
  await pc.evaluate(npcId => window.openSpells({ npcId }), npc.id);
  const hers = pc.getByRole('dialog', { name: 'Sorts de Sorcière' });
  await hers.locator('input[type=file]').setInputFiles(await file.path());
  await expect(hers.getByText('Ajout : Nuée noire.')).toBeVisible();
  const [{ id: _a, imageUrl: before, ...sent }] = adaOf().spells, [{ id: _b, imageUrl: after, ...got }] = room().sheets.npcs[0].spells;
  expect(got).toEqual(sent);
  expect(after).toBeTruthy();
  expect(after).not.toBe(before);
  expect(problems).toEqual([]);
});
