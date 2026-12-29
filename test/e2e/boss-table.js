'use strict';
// Table commune aux essais de boss : un MJ, deux héros, un combat lancé.
const { test, expect, devices } = require('@playwright/test');
const axe = require('axe-core');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const { createServer } = require('../../src/createServer');

let instance, directory, url;
const contexts = [];
/** Un serveur neuf par essai. À appeler une fois dans chaque fichier. */
function useTable() {
  test.beforeEach(async () => {
    directory = await fs.mkdtemp(path.join(os.tmpdir(), 'bleu-donjon-boss-'));
    instance = await createServer({ dataDirectory: directory, allowedOrigins: [], allowLan: true });
    await new Promise(resolve => instance.server.listen(0, '127.0.0.1', resolve));
    url = `http://127.0.0.1:${instance.server.address().port}`;
  });
  test.afterEach(async () => { for (const context of contexts.splice(0)) await context.close(); await instance.close(); await fs.rm(directory, { recursive: true, force: true }); });
}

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
/** Table : un MJ, deux héros joués par Ada et Bob, un combat lancé dont le boss a le tour. `foe` : une créature 5E à la place du boss. */
async function fight(browser, key, { gm = {}, player = devices['Pixel 7'], locale = 'fr-FR', x = 825, y = 825, foe = null } = {}) {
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
  const placed = foe ? await ask(master, 'srd:place', { id: foe, language: locale.slice(0, 2), x, y }) : await ask(master, 'boss:place', { key, x, y }), { bossId = null, tokenId = placed.tokens?.[0].id } = placed;
  if (foe) { Object.assign(room().map.tokens.find(token => token.id === tokenId), { x, y }); await ask(master, 'monster:sheet', { tokenId }); }
  await ask(master, 'turn:roll_initiative');
  const order = [`player:${slot('Ada')}`, `player:${slot('Bob')}`, tokenId];
  room().map.turnSystem.turnOrder.sort((a, b) => order.indexOf(a.id) - order.indexOf(b.id));
  await ask(master, 'turn:set', { id: tokenId });
  const next = async (times = 1) => { for (let i = 0; i < times; i++) await ask(master, 'turn:next'); };
  if (!foe) await expect(ada.locator('.boss-bar')).toBeAttached();
  for (const page of [master, ada]) await page.evaluate(() => { switchView('map'); showTable(false); mapCamera.zoom = innerWidth < 700 ? 0.45 : 0.8; mapCamera.x = innerWidth < 700 ? -120 : -60; mapCamera.y = innerWidth < 700 ? 60 : -140; requestMapRender(); });
  const hero = name => room().map.tokens.find(token => token.type === 'player' && token.name === name);
  return { master, ada, bob, problems, bossId, tokenId, next, hero, open };
}
module.exports = { fight, ask, at, room, boss, bossToken, shot, accessible, useTable, folder: () => directory };
