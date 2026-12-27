'use strict';
const { test, expect } = require('@playwright/test');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const { createServer } = require('../../src/createServer');

const ask = (page, event, data = {}) => page.evaluate(([e, d]) => new Promise(resolve => socket.emit(e, d, resolve)), [event, data]);
const shot = async (page, name) => { if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/data-${name}.png` }); };

// La scène des dés est aussi un dialogue, encore affiché un instant après un jet : on vise la fenêtre.
const box = page => page.getByRole('dialog').and(page.locator('.dialog'));

test('données en sécurité : archive, corbeille, participants, sauvegardes et chat conservé', async ({ browser }) => {
  test.setTimeout(90000);
  const directory = await fs.mkdtemp(path.join(os.tmpdir(), 'foundry-data-'));
  const origins = [];
  const app = await createServer({ dataDirectory: directory, allowedOrigins: origins });
  await new Promise(resolve => app.server.listen(0, '127.0.0.1', resolve));
  const url = `http://127.0.0.1:${app.server.address().port}`;
  origins.push(url);
  const errors = [], contexts = [];
  const open = async () => {
    const context = await browser.newContext({ viewport: { width: 1280, height: 860 } });
    contexts.push(context);
    const page = await context.newPage();
    page.on('pageerror', error => errors.push(error.message));
    await page.goto(url);
    return page;
  };
  const invite = async (gm, player, room, name) => {
    const { code } = await ask(gm, 'room:invite');
    await player.fill('#roomId', room);
    await player.fill('#username', name);
    await player.fill('#campaign-invitation', code);
    await player.click('#btn-join');
  };
  const menu = async (page, name) => { await page.getByRole('button', { name: 'Campagne', exact: true }).click(); await page.locator('#campaign-menu-items').getByRole('button', { name, exact: true }).click(); };
  try {
    const gm = await open(), ada = await open();
    await expect(gm.locator('#my-campaigns')).toBeEmpty();
    await gm.fill('#roomId', 'La crypte');
    await gm.fill('#username', 'Morgane');
    await gm.check('#campaign-create');
    await gm.click('#btn-join');
    await expect(gm.locator('#view-map')).toBeVisible();
    await invite(gm, ada, 'La crypte', 'Ada');
    await expect(ada.locator('#btn-roll-stats')).toBeVisible();
    await ask(ada, 'char:create', { name: 'Ysolde', raceId: 'humain', classId: 'guerrier', attributes: { force: 18, dexterite: 18, intelligence: 8, charisme: 8 } });

    // Une longue partie, relue après rechargement, sans secret ni animation rejouée.
    for (let i = 1; i <= 60; i++) await ask(gm, 'chat:message', { text: `Message ${i}` });
    await ask(gm, 'dice:roll', { formula: '1d20', visibility: 'private', label: 'Secret du MJ' });
    await ada.reload();
    await ada.getByRole('button', { name: /^La crypte/ }).click();
    await expect(ada.locator('#table-log')).toContainText('Message 60');
    await expect(ada.locator('#table-log')).not.toContainText('Secret du MJ');
    await expect(ada.locator('#table-log .message')).toHaveCount(50);
    await ada.getByRole('button', { name: 'Messages précédents' }).click();
    await expect(ada.locator('#table-log')).toContainText('Message 1');
    await expect(ada.locator('#table-log .message')).toHaveCount(60);
    await expect(ada.getByRole('button', { name: 'Messages précédents' })).toHaveCount(0);
    await ask(gm, 'chat:message', { text: 'En direct' });
    await expect(ada.locator('#table-log .message').last()).toContainText('En direct');

    await menu(gm, 'Exporter');
    const downloading = gm.waitForEvent('download');
    await gm.getByRole('link', { name: 'Télécharger l’archive' }).click();
    const download = await downloading;
    expect(download.suggestedFilename()).toMatch(/^La crypte \d{4}-\d\d-\d\d\.zip$/);
    const archive = { name: download.suggestedFilename(), mimeType: 'application/zip', buffer: await fs.readFile(await download.path()) };
    await gm.keyboard.press('Escape');

    await menu(gm, 'Participants');
    await expect(box(gm)).toContainText('Ada');
    await shot(gm, 'participants');
    gm.once('dialog', dialog => dialog.accept());
    await gm.getByRole('button', { name: 'Retirer Ada' }).click();
    await expect(box(gm)).not.toContainText('Ada');
    await expect(ada.locator('#view-home')).toBeVisible();
    await expect(ada.locator('#toasts')).toContainText('retiré');
    await gm.keyboard.press('Escape');

    await menu(gm, 'Sauvegardes');
    await gm.getByLabel('Nom du point de sauvegarde').fill('Fin de séance');
    await gm.getByRole('button', { name: 'Créer un point' }).click();
    await expect(box(gm)).toContainText('Fin de séance');
    await shot(gm, 'sauvegardes');
    await gm.keyboard.press('Escape');

    // Supprimer, reprendre, puis repartir de l'archive sous un autre nom.
    await gm.reload();
    await gm.getByRole('button', { name: 'Supprimer La crypte' }).click();
    await box(gm).getByRole('button', { name: 'Supprimer la campagne' }).click();
    await expect(box(gm).getByRole('status')).toContainText('ne correspond pas');
    await gm.getByLabel('Recopiez le nom').fill('La crypte');
    await box(gm).getByRole('button', { name: 'Supprimer la campagne' }).click();
    await expect(gm.locator('#my-campaigns')).toContainText('Dans la corbeille');
    await gm.getByRole('button', { name: 'Restaurer une archive' }).click();
    await gm.getByLabel(/^Archive/).setInputFiles(archive);
    await expect(gm.getByLabel('Nom de la nouvelle campagne')).toHaveValue('La crypte');
    await gm.getByLabel('Nom de la nouvelle campagne').fill('La crypte, suite');
    await gm.getByRole('button', { name: 'Restaurer', exact: true }).click();
    await expect(box(gm).getByRole('status')).toContainText('invalide');
    await gm.getByLabel('Nom de la nouvelle campagne').fill('Crypte bis');
    await gm.getByRole('button', { name: 'Restaurer', exact: true }).click();
    await expect(box(gm)).toContainText('« Crypte bis » est prête.');
    await gm.keyboard.press('Escape');
    await shot(gm, 'accueil');
    await gm.getByRole('button', { name: 'Reprendre La crypte' }).click();
    await expect(gm.getByRole('button', { name: /^La crypte/ })).toBeVisible();

    // Le héros restauré revient à sa joueuse, qui quitte aussitôt l'écran de création.
    await gm.fill('#username', 'Morgane');
    await gm.getByRole('button', { name: /^Crypte bis/ }).click();
    await expect(gm.locator('#view-map')).toBeVisible();
    await invite(gm, ada, 'Crypte bis', 'Ada');
    await expect(ada.locator('#btn-roll-stats')).toBeVisible();
    await menu(gm, 'Participants');
    await gm.getByLabel('Héros de Ada').click();
    await gm.getByRole('checkbox', { name: 'Ysolde' }).check();
    await expect(ada.locator('#view-map')).toBeVisible();
    await expect.poll(() => ada.evaluate(() => getMyCharacter()?.name)).toBe('Ysolde');
    await gm.keyboard.press('Escape');

    await ask(gm, 'chat:message', { text: 'À oublier' });
    await expect(ada.locator('#table-log')).toContainText('À oublier');
    await menu(gm, 'Effacer les messages');
    await box(gm).getByRole('button', { name: 'Effacer les messages' }).click();
    await expect(ada.locator('#table-log')).not.toContainText('À oublier');
    await gm.getByRole('button', { name: 'Campagne', exact: true }).click();
    await expect(gm.locator('#campaign-menu-items')).toContainText(`Version ${require('../../package.json').version}`);
    await shot(gm, 'menu');
    expect(errors).toEqual([]);
  } finally {
    await Promise.all(contexts.map(c => c.close()));
    await app.close();
    await fs.rm(directory, { recursive: true, force: true });
  }
});
