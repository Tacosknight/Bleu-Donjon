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
  directory = await fs.mkdtemp(path.join(os.tmpdir(), 'bleu-donjon-forme-'));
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

/** Une forme prise sans passer par la fenêtre. */
const BEAR = { name: 'Ours brun', icon: 'wolf', color: '#7c4a1e', size: 90, maxHp: 34 };
const violations = async page => { await page.addScriptTag({ content: axe.source }).catch(() => page.evaluate(axe.source)); return (await page.evaluate(() => axe.run(document.querySelector('dialog[open]')))).violations.map(({ id, nodes }) => `${id} ${nodes[0].html}`); };

test('le MJ transforme une créature 5E, la blesse, puis elle reprend sa forme', async ({ browser }) => {
  const { pc, ada, problems, orc } = await tableOf(browser);
  await pc.evaluate(id => openTokenEditor(id), orc.id);
  await pc.locator('.form-section').getByRole('button', { name: 'Métamorphose' }).click();
  const form = pc.locator('dialog.forms');
  await form.getByLabel('Rechercher').fill('ours brun');
  await form.getByRole('button', { name: /Choisir/ }).first().click();
  await expect(form.getByLabel('Nom de la forme')).toHaveValue('Ours brun');
  await expect(form.getByLabel('Taille')).toHaveValue('90');
  expect(Number(await form.getByLabel('PV de la forme').inputValue())).toBeGreaterThan(10);
  await form.getByLabel('PV de la forme').fill('12');
  expect(await violations(pc)).toEqual([]);
  await shot(pc, 'forme-choix-pc');
  await form.getByRole('button', { name: 'Transformer' }).click();
  await expect(form).toHaveCount(0);
  await expect.poll(() => token(ada, orc.id).then(({ name, size, form }) => [name, size, form])).toEqual(['Ours brun (Orc)', 90, { hp: 12, maxHp: 12 }]);
  await expect.poll(async () => (await heard(ada)).reactions).toContain('shape');
  const log = await heard(ada);
  expect(log.sounds).toEqual(['shape']);
  expect(log.reactions.filter(kind => kind === 'hit' || kind === 'heal')).toEqual([]);
  // La fenêtre du pion s'est rouverte sur son nouvel état : son nom et sa taille attendent le retour.
  await expect(pc.getByText('En forme de Ours brun. 12 / 12 PV.')).toBeVisible();
  await expect(pc.locator('dialog[open]').getByLabel('Nom', { exact: true })).toBeDisabled();
  await shot(pc, 'forme-pion-pc');
  await forget(ada);
  await ask(pc, 'map:adjust_hp', { tokenId: orc.id, change: -5 });
  await expect.poll(async () => (await heard(ada)).reactions).toContain('hit');
  await expect(pc.getByText('En forme de Ours brun. 7 / 12 PV.')).toBeVisible();
  await expect.poll(() => ada.evaluate(() => tokenLife().moving)).toBe(false);
  await shot(ada, 'forme-carte-pc');
  await pc.locator('dialog[open]').getByRole('button', { name: 'Reprendre sa forme' }).click();
  await expect.poll(() => token(ada, orc.id).then(({ name, size, hp, form }) => [name, size, hp, form])).toEqual(['Orc', 40, 20, undefined]);
  await pc.locator('dialog[open]').getByRole('button', { name: 'Enregistrer' }).click();
  await expect(pc.locator('dialog[open]')).toHaveCount(0);
  expect(problems).toEqual([]);
});

test('au téléphone, le joueur prend une forme permise et la quitte ; il ne voit pas les autres', async ({ browser }) => {
  const { pc, ada, problems, slot, hero } = await tableOf(browser, { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
  const target = { slot };
  await ada.evaluate(slot => openSheet({ slot }), slot);
  await expect(ada.locator('.form-section')).toBeHidden();
  await pc.evaluate(slot => openSheet({ slot }), slot);
  await pc.getByRole('button', { name: 'Permettre une forme' }).click();
  const form = pc.locator('dialog.forms');
  await expect(form.getByText('Cacher sa vraie identité')).toHaveCount(0); // la table sait qui joue qui
  await form.getByLabel('Nom de la forme').fill('Corbeau');
  await form.getByLabel('PV de la forme').fill('3');
  await form.getByRole('button', { name: 'Permettre cette forme' }).click();
  await expect(form).toHaveCount(0);
  await ask(pc, 'form:allow', { target, form: BEAR });
  const section = ada.locator('.form-section');
  await expect(section.getByText('Corbeau')).toBeVisible();
  await section.scrollIntoViewIfNeeded();
  expect(await violations(ada)).toEqual([]);
  await shot(ada, 'forme-joueur-tel');
  await section.getByRole('button', { name: 'Prendre la forme Ours brun' }).tap();
  await expect.poll(() => token(pc, hero.id).then(({ name, size }) => [name, size])).toEqual(['Ours brun (Ada)', 90]);
  await expect(section.getByText('En forme de Ours brun. 34 / 34 PV.')).toBeVisible();
  await expect(section.getByRole('button', { name: /Métamorphose|Permettre|Retirer/ })).toHaveCount(0);
  await section.getByRole('button', { name: 'Reprendre sa forme' }).tap();
  await expect.poll(() => token(pc, hero.id).then(({ name, size }) => [name, size])).toEqual(['Ada', 40]);
  await pc.evaluate(target => openForms(target), target);
  await pc.setViewportSize({ width: 390, height: 844 });
  await expect(pc.locator('dialog.forms .srd-entry').first()).toBeVisible();
  expect(await pc.evaluate(() => { const box = document.querySelector('dialog.forms'); return box.scrollWidth - box.clientWidth; })).toBeLessThanOrEqual(1);
  await shot(pc, 'forme-choix-tel');
  expect(problems).toEqual([]);
});

test('animations coupées : la forme change aussitôt ; un combat montre la forme et ses PV', async ({ browser }) => {
  const { pc, ada, problems, slot, hero } = await tableOf(browser, { reducedMotion: 'reduce' });
  await ask(pc, 'turn:roll_initiative');
  await ask(pc, 'form:take', { target: { slot }, form: BEAR });
  await expect.poll(() => token(ada, hero.id).then(item => item.name)).toBe('Ours brun (Ada)');
  expect((await heard(ada)).reactions).toEqual([]);
  expect(await ada.evaluate(id => shapedToken(tacticalMapState.tokens.find(item => item.id === id)).name, hero.id)).toBe('Ours brun (Ada)');
  for (const page of [pc, ada]) {
    await expect(page.locator('#initiative-panel').getByText('Ours brun (Ada)')).toBeVisible();
    await expect(page.locator('#initiative-panel').getByText('34 / 34')).toBeVisible();
  }
  // Une mise à jour de la fiche ne rend pas son nom au pion.
  await ask(pc, 'char:update_vitals', { slot, hpChange: -4 });
  await expect(ada.locator('#initiative-panel').getByText('30 / 34')).toBeVisible();
  expect((await token(ada, hero.id)).name).toBe('Ours brun (Ada)');
  await ask(pc, 'char:update_vitals', { slot, hpChange: -31 });
  await expect.poll(() => token(ada, hero.id).then(item => item.name)).toBe('Ada');
  expect(room().characters.find(c => c.slot === slot).hp).toBe(room().characters.find(c => c.slot === slot).maxHp - 1);
  expect(problems).toEqual([]);
});

test('déguisée : le MJ garde la vraie identité sous les yeux, le joueur n’en reçoit rien', async ({ browser }) => {
  const { pc, ada, problems, orc } = await tableOf(browser);
  await pc.evaluate(id => openForms({ tokenId: id }), orc.id);
  const form = pc.locator('dialog.forms');
  await form.getByLabel('Nom de la forme').fill('Chat');
  await form.getByLabel('Cacher sa vraie identité aux joueurs').check();
  await form.getByRole('button', { name: 'Transformer' }).click();
  await expect.poll(() => token(ada, orc.id).then(item => item.name)).toBe('Chat');
  expect(JSON.stringify(await token(ada, orc.id))).not.toMatch(/Orc|form|before|hp/i);
  await pc.evaluate(id => openTokenEditor(id), orc.id);
  await expect(pc.getByText('Vraie identité, cachée aux joueurs : Orc.')).toBeVisible();
  await shot(pc, 'forme-secrete-pc');
  expect(problems).toEqual([]);
});
