'use strict';
const { test, expect } = require('@playwright/test');
const axe = require('axe-core');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const { createServer } = require('../../src/createServer');

let instance, directory, url;
const contexts = [];
test.beforeEach(async () => {
  directory = await fs.mkdtemp(path.join(os.tmpdir(), 'bleu-donjon-ressenti-'));
  instance = await createServer({ dataDirectory: directory, allowedOrigins: [], allowLan: true });
  await new Promise(resolve => instance.server.listen(0, '127.0.0.1', resolve));
  url = `http://127.0.0.1:${instance.server.address().port}`;
});
test.afterEach(async () => { for (const context of contexts.splice(0)) await context.close(); await instance.close(); await fs.rm(directory, { recursive: true, force: true }); });

const shot = (page, name) => process.env.SHOTS && page.screenshot({ path: path.join(process.env.SHOTS, `${name}.png`) });
const room = () => instance.services.roomManager.getRoom('Crypte');
const ask = (page, event, data = {}) => page.evaluate(([event, data]) => new Promise(resolve => socket.emit(event, { roomId: CURRENT_ROOM, ...data }, resolve)), [event, data]);
const at = (page, x, y) => page.evaluate(([wx, wy]) => { const r = mapCanvas.getBoundingClientRect(); return { x: r.left + mapCamera.x + wx * mapCamera.zoom, y: r.top + mapCamera.y + wy * mapCamera.zoom }; }, [x, y]);
const token = (page, id) => page.evaluate(id => tacticalMapState.tokens.find(item => item.id === id), id);
/** Garde tout ce qui se joue, pour le lire après coup sans dépendre de l'instant. */
const listen = page => page.evaluate(() => {
  window.log = { blows: [], sounds: [], marks: [], reactions: [] };
  const { showBlow, soundStrike, followTokens } = window;
  window.showBlow = blow => { log.blows.push({ kind: blow.kind, heavy: Boolean(blow.heavy), angle: blow.angle ?? null }); return showBlow(blow); };
  window.soundStrike = (kind, strong) => { log.sounds.push(kind); return soundStrike(kind, strong); };
  window.followTokens = () => { followTokens(); log.reactions.push(...tokenLife().reactions.map(item => item.kind)); };
  document.addEventListener('animationstart', event => { if (event.animationName.startsWith('feel-')) log.marks.push([...event.target.classList].find(name => name.startsWith('feel-'))); });
});
const heard = page => page.evaluate(() => log);
const forget = page => page.evaluate(() => { for (const list of Object.values(log)) list.length = 0; });

/** Le MJ et Ada, chacun au PC ; Ada en (300, 300), un orc de 20 PV en (450, 300). */
async function tableOf(browser, options = {}) {
  const problems = [];
  const open = async options => {
    const context = await browser.newContext(options);
    contexts.push(context);
    const page = await context.newPage();
    page.on('pageerror', error => problems.push(error.message));
    return page;
  };
  const enter = async (page, name) => { await page.goto(url); await page.evaluate(() => sessionReady); await page.locator('#roomId').fill('Crypte'); await page.locator('#username').fill(name); };
  const pc = await open(), ada = await open(options);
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
  const slot = room().characters.find(c => c.name === 'Ada').slot;
  const { token: hero } = await ask(pc, 'map:spawn_player_token', { slot, x: 300, y: 300 });
  const { token: orc } = await ask(pc, 'map:add_token', { token: { name: 'Orc', type: 'monster', x: 450, y: 300, hp: 20, maxHp: 20 } });
  await expect.poll(() => ada.evaluate(() => tacticalMapState.tokens.length)).toBe(2);
  for (const page of [pc, ada]) {
    await page.evaluate(() => { switchView('map'); requestMapRender(); });
    if (page === ada) await expect.poll(() => ada.evaluate(() => ownTokenFocused)).toBe(true);
    await page.evaluate(() => { mapCamera.zoom = 1; mapCamera.x = mapCamera.y = 0; requestMapRender(); });
  }
  await listen(ada);
  return { pc, ada, problems, slot, hero, orc };
}

test('combat : coup orienté, coup lourd, soin, état et chute ; un sort ne redouble pas le coup', async ({ browser }) => {
  const { pc, ada, problems, slot, hero, orc } = await tableOf(browser);
  const hp = value => ask(pc, 'map:update_token', { tokenId: orc.id, fields: { hp: value } });
  // Personne n'a la main : un contact sans direction.
  await hp(17);
  await expect.poll(async () => (await heard(ada)).blows).toEqual([{ kind: 'hit', heavy: false, angle: null }]);
  await expect.poll(async () => (await heard(ada)).sounds).toEqual(['hit']);
  // Tour d'Ada, à gauche de l'orc : le coup part vers la droite.
  await ada.evaluate(id => { tacticalMapState.currentTurn = { tokenId: id, slot: tacticalMapState.tokens.find(item => item.id === id).slot, id }; }, hero.id);
  await forget(ada);
  await ada.evaluate(() => { const { followTokens } = window; const mine = tacticalMapState.currentTurn; window.followTokens = () => { tacticalMapState.currentTurn = mine; followTokens(); }; });
  await hp(9);
  await expect.poll(async () => (await heard(ada)).blows).toEqual([{ kind: 'hit', heavy: true, angle: 0 }]);
  await ada.waitForTimeout(90);
  await shot(ada, 'coup-lourd');
  await forget(ada);
  await hp(15);
  await expect.poll(async () => (await heard(ada)).blows.map(blow => blow.kind)).toEqual(['heal']);
  await ask(pc, 'token:set_condition', { tokenId: orc.id, conditionId: 'poisoned', duration: 3 });
  await expect.poll(async () => (await heard(ada)).reactions).toContain('condition');
  await ask(pc, 'token:remove_condition', { tokenId: orc.id, conditionId: 'poisoned' });
  await expect.poll(async () => (await heard(ada)).reactions).toContain('lost');
  // Un sort touche l'orc, puis le MJ retire les PV : le chiffre seul, sans second impact ni second son.
  await ask(ada, 'spell:save', { target: { slot }, spell: { name: 'Trait', form: 'projectile', matter: 'fire', ending: 'explosion', duration: 1 } });
  await expect.poll(() => ada.evaluate(slot => charactersCache.get(slot).spells?.length, slot)).toBe(1);
  const spellId = await ada.evaluate(slot => charactersCache.get(slot).spells[0].id, slot);
  await forget(ada);
  await ask(ada, 'spell:cast', { target: { slot }, spellId, to: { x: 450, y: 300 } });
  await expect.poll(() => ada.evaluate(() => spellReached(450, 300))).toBe(true);
  await hp(12);
  await expect.poll(() => ada.evaluate(() => tokenLife().reactions.some(item => item.twice && item.delta === -3))).toBe(true);
  expect(await heard(ada)).toMatchObject({ blows: [], sounds: [] });
  // Bien après le sort, un coup redevient un coup.
  await expect.poll(() => ada.evaluate(() => spellReached(450, 300)), { timeout: 8000 }).toBe(false);
  await hp(0);
  await expect.poll(async () => (await heard(ada)).blows.map(blow => blow.kind)).toEqual(['hit', 'fall']);
  await expect.poll(() => ada.evaluate(() => tokenLife().moving), { timeout: 5000 }).toBe(false);
  await expect.poll(() => ada.evaluate(() => spellStatus().blows.length)).toBe(0);
  expect(problems).toEqual([]);
});

test('attaquant caché : ni direction, ni indice ; PV cachés : rien', async ({ browser }) => {
  const { pc, ada, problems, hero } = await tableOf(browser);
  const { token: spy } = await ask(pc, 'map:add_token', { token: { name: 'Espion', type: 'monster', x: 300, y: 500, hp: 5, maxHp: 5 } });
  await ask(pc, 'token:set_condition', { tokenId: spy.id, conditionId: 'invisible', duration: 9 });
  await expect.poll(() => token(ada, spy.id)).toBeUndefined();
  await pc.evaluate(() => { confirm = () => true; });
  await ask(pc, 'turn:roll_initiative');
  for (let i = 0; i < 4 && (room().map.turnSystem?.turnOrder || [])[room().map.turnSystem.currentTurnIndex]?.id !== spy.id && room().map.currentTurn?.tokenId !== spy.id; i++) await ask(pc, 'turn:next');
  expect(room().map.currentTurn.tokenId).toBe(spy.id);
  await forget(ada);
  await ask(pc, 'char:update_vitals', { slot: hero.slot, hpChange: -2 });
  await expect.poll(async () => (await heard(ada)).blows.length).toBeGreaterThan(0);
  expect((await heard(ada)).blows[0]).toMatchObject({ kind: 'hit', angle: null });
  expect(problems).toEqual([]);
});

/** Le temps avance de 40 ms au plus par image : une machine lente, qui en saute, montre quand même tout le trajet. */
const byFrame = page => page.evaluate(() => { const real = performance.now.bind(performance); let last = real(), now = last; performance.now = () => now; const step = () => { const at = real(); now += Math.min(40, at - last); last = at; requestAnimationFrame(step); }; requestAnimationFrame(step); });

test('déplacement confirmé : le pion glisse, la partie est déjà à jour et le clic tombe juste', async ({ browser }) => {
  const { pc, ada, problems, orc } = await tableOf(browser);
  await byFrame(ada);
  // Chaque image dessinée pendant le trajet.
  await ada.evaluate(id => { window.path = []; const { glideToken } = window; window.glideToken = (token, dragged) => { const drawn = glideToken(token, dragged); if (token.id === id) path.push([Math.round(drawn.x), token.x]); return drawn; }; }, orc.id);
  await ask(pc, 'map:move_token', { tokenId: orc.id, x: 650, y: 300 });
  await expect.poll(() => ada.evaluate(() => path.at(-1)?.[0])).toBe(650);
  const path = await ada.evaluate(() => window.path), moving = path.filter(([drawn]) => drawn > 450 && drawn < 650);
  expect(moving.length).toBeGreaterThan(1);
  expect(moving.every(([, real]) => real === 650)).toBe(true);
  expect(path.map(([drawn]) => drawn)).toEqual(path.map(([drawn]) => drawn).sort((a, b) => a - b));
  // Un long saut arrive directement.
  await ada.evaluate(() => { window.path.length = 0; });
  await ask(pc, 'map:move_token', { tokenId: orc.id, x: 1350, y: 300 });
  await expect.poll(() => ada.evaluate(() => window.path.at(-1)?.[0])).toBe(1350);
  expect((await ada.evaluate(() => window.path)).every(([drawn]) => drawn === 650 || drawn === 1350)).toBe(true);
  // Secousse à fond : la carte bouge à l'écran, le pointeur lit toujours la vraie place.
  await ask(pc, 'map:move_token', { tokenId: orc.id, x: 450, y: 300 });
  await expect.poll(async () => (await token(ada, orc.id)).x).toBe(450);
  const spot = await at(ada, 450, 300);
  expect(await ada.evaluate(([x, y]) => { vttDisplay.set({ shake: 100 }); GameFeel.shake(performance.now()); const point = screenToWorld(x, y); return [Math.round(point.x), Math.round(point.y)]; }, [spot.x, spot.y])).toEqual([450, 300]);
  await ada.mouse.click(spot.x, spot.y);
  await expect.poll(() => ada.evaluate(() => hoveredToken?.id)).toBe(orc.id);
  expect(problems).toEqual([]);
});

test('vie de la table : porte, piège, dés, tours et objet reçu ; changer de scène efface tout', async ({ browser }) => {
  const { pc, ada, problems, slot } = await tableOf(browser);
  const { wall } = await ask(pc, 'map:add_wall', { wall: { x1: 600, y1: 240, x2: 600, y2: 360, wallType: 'door' } });
  await expect.poll(() => ada.evaluate(() => tacticalMapState.walls.length)).toBe(1);
  await byFrame(ada);
  await ada.evaluate(() => { window.swings = []; const { doorSwing } = window; window.doorSwing = wall => { const share = doorSwing(wall); swings.push(share); return share; };
    // Une image tombe juste après l'annonce de la porte, avant le reste de la partie.
    socket.on('map:door_updated', () => renderTacticalMap()); });
  await ask(pc, 'map:toggle_door', { wallId: wall.id, doorId: wall.id, isOpen: true });
  await expect.poll(async () => (await heard(ada)).sounds).toEqual(['door']);
  await expect.poll(() => ada.evaluate(() => swings.at(-1))).toBe(1);
  const swings = await ada.evaluate(() => window.swings);
  expect(swings.some(share => share > 0 && share < 1)).toBe(true);
  expect(swings).toEqual(swings.toSorted((a, b) => a - b)); // jamais ouverte, refermée, puis ouverte

  // Un piège caché ne dit rien ; déclenché, il apparaît et une impulsion le signale.
  const { trap } = await ask(pc, 'map:add_trap', { trap: { x: 200, y: 500, r: 25, name: 'Fosse' } });
  await ada.waitForTimeout(300);
  expect((await heard(ada)).blows).toEqual([]);
  await ask(pc, 'map:trigger_trap', { trapId: trap.id });
  await expect.poll(async () => (await heard(ada)).blows.map(blow => blow.kind)).toEqual(['pulse']);

  await ask(pc, 'inv:add_item', { slot, item: { name: 'Corde', qty: 1 }, name: 'Corde', qty: 1 });
  await expect.poll(() => ada.evaluate(() => document.querySelectorAll('.feel-item').length)).toBeGreaterThan(0);
  await ada.evaluate(() => { const roll = more => ({ sender: 'Ada', formula: '1d20', terms: [{ dice: [{ value: 9, kept: true }] }], total: 9, timestamp: Date.now(), ...more }); appendDiceResult(roll()); appendDiceResult(roll({ isCriticalSuccess: true })); appendDiceResult(roll({ isCriticalFailure: true })); notify('Ce n’est pas votre tour.'); });
  await expect.poll(async () => (await heard(ada)).marks).toEqual(expect.arrayContaining(['feel-total', 'feel-crit', 'feel-fumble', 'feel-notice']));
  await pc.evaluate(() => { confirm = () => true; });
  await ask(pc, 'turn:roll_initiative');
  await expect.poll(async () => (await heard(ada)).marks).toContain('feel-combat');
  for (let i = 0; i < 2; i++) { await ask(pc, 'turn:next'); await ada.waitForTimeout(150); }
  await expect.poll(async () => (await heard(ada)).marks).toEqual(expect.arrayContaining(['feel-turn', 'feel-round']));
  await pc.evaluate(() => socket.emit('map:ping', { roomId: CURRENT_ROOM, x: 500, y: 400 }));
  await expect.poll(() => ada.evaluate(() => activePings.length)).toBe(1);
  await ada.waitForTimeout(700);
  await shot(ada, 'repere');

  expect(await ada.evaluate(() => { showBlow({ kind: 'heal', x: 450, y: 300, radius: 22 }); return spellStatus().blows.length; })).toBe(1);
  await ada.evaluate(() => { tacticalMapState.activeSceneId = 'ailleurs'; followSpells(); followTokens(); });
  expect(await ada.evaluate(() => [spellStatus().blows.length, tokenLife().reactions.length])).toEqual([0, 0]);
  expect(problems).toEqual([]);
});

test('réglages : intensité, secousse, sans éclats et sons se gardent sur cet appareil', async ({ browser }) => {
  const { pc, ada, problems, orc } = await tableOf(browser);
  const dialog = ada.getByRole('dialog', { name: 'Affichage' });
  await ada.evaluate(() => document.querySelector('[data-open-display]').click());
  await dialog.getByRole('slider', { name: 'Intensité des effets' }).fill('0');
  await dialog.getByRole('slider', { name: 'Secousse de la carte' }).fill('40');
  await dialog.getByRole('checkbox', { name: 'Sans éclats de lumière' }).check();
  await ada.evaluate(axe.source);
  const { violations } = await ada.evaluate(() => axe.run(document.querySelector('dialog[open]'), { runOnly: ['wcag2a', 'wcag2aa', 'wcag21aa'] }));
  expect(violations.map(({ id }) => id)).toEqual([]);
  await shot(ada, 'reglages-effets');
  await dialog.getByRole('button', { name: 'Fermer' }).first().click();
  expect(await ada.evaluate(() => vttDisplay.feel())).toEqual({ intensity: 0, shake: 0.4, flash: false });
  // Intensité à 0 : le chiffre reste, les accents disparaissent.
  await ask(pc, 'map:update_token', { tokenId: orc.id, fields: { hp: 5 } });
  await expect.poll(async () => (await heard(ada)).reactions).toContain('hit');
  expect(await ada.evaluate(() => spellStatus().blows)).toEqual([]);
  await ada.locator('#btn-sound').click();
  await ada.getByRole('slider', { name: 'Sorts, coups et portes' }).fill('30');
  await ada.keyboard.press('Escape');
  await ada.reload();
  expect(await ada.evaluate(() => [vttDisplay.feel(), JSON.parse(localStorage.getItem('vtt-sound-device')).game])).toEqual([{ intensity: 0, shake: 0.4, flash: false }, 30]);
  expect(problems).toEqual([]);
});

test('animations coupées : le chiffre s’affiche, rien ne bouge', async ({ browser }) => {
  const { pc, ada, problems, orc } = await tableOf(browser, { reducedMotion: 'reduce' });
  await ask(pc, 'map:update_token', { tokenId: orc.id, fields: { hp: 5 } });
  await expect.poll(async () => (await token(ada, orc.id)).hp).toBe(5);
  await ada.evaluate(id => socket.once('map:token_moved', () => { window.placeOnArrival = tokenPlace(id).x; }), orc.id);
  await ask(pc, 'map:move_token', { tokenId: orc.id, x: 600, y: 300 });
  // Lu dès la réception, avant que la carte ne se redessine : la place est déjà la bonne.
  await expect.poll(() => ada.evaluate(() => window.placeOnArrival)).toBe(600);
  expect(await ada.evaluate(() => { GameFeel.shake(performance.now()); return [tokenLife(), spellStatus().blows, tokenPlace(tacticalMapState.tokens[1].id).x, GameFeel.shakeOffset(performance.now()).x]; })).toEqual([{ reactions: [], moving: false }, [], 600, 0]);
  await shot(ada, 'chiffre-fige');
  const picture = () => ada.evaluate(() => mapCanvas.toDataURL());
  await ada.waitForTimeout(2000);
  const first = await picture();
  await ada.waitForTimeout(300);
  expect((await picture()) === first).toBe(true);
  expect(problems).toEqual([]);
});
