'use strict';
const { test, expect, devices } = require('@playwright/test');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const { createServer } = require('../../src/createServer');

const origins = [];
let instance, directory, url, axe;
test.beforeAll(async () => {
  axe = await fs.readFile(require.resolve('axe-core/axe.min.js'), 'utf8');
  directory = await fs.mkdtemp(path.join(os.tmpdir(), 'foundry-a11y-'));
  instance = await createServer({ dataDirectory: directory, allowedOrigins: origins });
  await new Promise(resolve => instance.server.listen(0, '127.0.0.1', resolve));
  url = `http://127.0.0.1:${instance.server.address().port}`;
  origins.push(url);
});
test.afterAll(async () => { if (instance) await instance.close(); if (directory) await fs.rm(directory, { recursive: true, force: true }); });

/** Règles WCAG 2.1 A et AA vérifiables par un programme : noms, contrastes, structure. */
async function audit(page, screen) {
  if (!await page.evaluate(() => Boolean(window.axe))) await page.evaluate(`${axe};0`);
  const found = await page.evaluate(async () => (await window.axe.run(document, { runOnly: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'best-practice'] }))
    .violations.map(rule => `${rule.id} : ${rule.nodes.map(node => node.target.join(' ')).join(', ')}`));
  expect.soft(found, screen).toEqual([]);
}

const { defaultBrowserType: _browser, ...pixel } = devices['Pixel 7'];
for (const [name, options] of [['ordinateur', { viewport: { width: 1280, height: 800 } }], ['téléphone', pixel]]) {
  test(`accessibilité de chaque écran : ${name}`, async ({ browser }) => {
    test.setTimeout(60000);
    const gm = await (await browser.newContext(options)).newPage();
    await gm.goto(url);
    await expect(gm.getByText('Notez ce code')).toBeVisible();
    await audit(gm, 'accueil');
    await gm.locator('#roomId').fill(`Audit ${name}`);
    await gm.locator('#username').fill('MJ');
    await gm.locator('#campaign-create').check();
    await gm.locator('#btn-join').click();
    await expect(gm.locator('#view-map')).toBeVisible();
    await gm.evaluate(() => Promise.all([
      ['map:add_token', { token: { name: 'Orc', type: 'monster', x: 300, y: 300, hp: 9, maxHp: 9 } }],
      ['chat:message', { text: 'Bonsoir.' }]
    ].map(([event, data]) => new Promise(resolve => socket.emit(event, data, resolve)))));
    await audit(gm, 'carte du MJ');
    const { code } = await gm.evaluate(() => new Promise(resolve => socket.emit('room:invite', {}, resolve)));

    const page = await (await browser.newContext(options)).newPage();
    await page.goto(url);
    await page.locator('#roomId').fill(`Audit ${name}`);
    await page.locator('#username').fill('Ada');
    await page.locator('#campaign-invitation').fill(code);
    await page.locator('#btn-join').click();
    await expect(page.locator('#view-create-char')).toBeVisible();
    await audit(page, 'création');
    await page.locator('#btn-roll-stats').click();
    await expect(page.locator('#attr-points-left')).toHaveText('0');
    await page.locator('#char-name-input').fill('Ysolde');
    await page.locator('#btn-forge-destiny').click();
    await expect(page.locator('#view-map')).toBeVisible();
    for (const view of ['team', 'investigation', 'journal', 'map']) {
      await page.locator(`.nav-tab[data-tab="${view}"]`).click();
      await audit(page, view);
    }
    if (name === 'téléphone') { await page.locator('#nav-tab-table').click(); await audit(page, 'jeu'); await page.locator('.nav-tab[data-tab="map"]').click(); }
    for (const [button, screen] of [['#btn-token-list', 'pions'], ['.topbar [data-open-display]', 'affichage'], ['#btn-safety', 'carte X']]) {
      await page.locator(button).click();
      await audit(page, screen);
      await page.keyboard.press('Escape');
    }
    await page.evaluate(() => window.vttDisplay.set({ text: 'huge', contrast: 'more' }));
    await audit(page, 'texte agrandi et contraste');
  });
}
