'use strict';
const { test, expect } = require('@playwright/test');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const { createServer } = require('../../src/createServer');

const ask = (page, event, data = {}) => page.evaluate(([e, d]) => new Promise(resolve => socket.emit(e, d, resolve)), [event, data]);
const menu = async (page, name) => { await page.getByRole('button', { name: 'Campagne', exact: true }).click(); await page.locator('#campaign-menu-items').getByRole('button', { name, exact: true }).click(); };
const top = page => page.locator('dialog[open]').last();
const close = page => top(page).getByRole('button', { name: 'Fermer', exact: true }).last().click();
/** Défauts d'accessibilité de la fenêtre ouverte. */
const flaws = async page => {
  await page.evaluate(`${await fs.readFile(require.resolve('axe-core/axe.min.js'), 'utf8')};0`);
  return page.evaluate(async () => (await window.axe.run([...document.querySelectorAll('dialog[open]')].at(-1), { runOnly: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'best-practice'] })).violations.map(v => `${v.id} : ${v.nodes.map(node => node.html).slice(0, 3).join(' | ')}`));
};

test('fiches : un modèle composé sans code, un modèle 5E, un PNJ montré, imprimé et exporté', async ({ browser }) => {
  test.setTimeout(80000);
  const directory = await fs.mkdtemp(path.join(os.tmpdir(), 'foundry-sheets-')), origins = [];
  const app = await createServer({ dataDirectory: directory, allowedOrigins: origins });
  await new Promise(resolve => app.server.listen(0, '127.0.0.1', resolve));
  const url = `http://127.0.0.1:${app.server.address().port}`;
  origins.push(url);
  const errors = [], contexts = [];
  const open = async (options = {}) => {
    const context = await browser.newContext({ viewport: { width: 1280, height: 860 }, acceptDownloads: true, ...options });
    contexts.push(context);
    const page = await context.newPage();
    page.on('pageerror', error => errors.push(error.message));
    page.on('dialog', dialog => dialog.accept());
    await page.goto(url);
    return page;
  };
  const join = async (gm, page, name) => {
    const { code } = await ask(gm, 'room:invite');
    await page.fill('#roomId', 'Deux jeux');
    await page.fill('#username', name);
    await page.fill('#campaign-invitation', code);
    await page.click('#btn-join');
    await expect(page.locator('#view-create-char')).toBeVisible();
  };
  try {
    const gm = await open();
    await gm.fill('#roomId', 'Deux jeux');
    await gm.fill('#username', 'Morgane');
    await gm.check('#campaign-create');
    await gm.click('#btn-join');
    await expect(gm.locator('#view-map')).toBeVisible();

    // Le MJ compose un petit jeu à poignées de dés.
    await menu(gm, 'Modèles de fiche');
    await gm.getByRole('button', { name: 'Nouveau modèle' }).click();
    await gm.getByLabel('Nom du modèle').fill('Poignée de dés');
    const add = async (label, type) => { await top(gm).getByLabel('Nouveau champ').fill(label); await top(gm).locator('.template-add').getByLabel('Type').selectOption(type); await top(gm).getByRole('button', { name: 'Ajouter', exact: true }).click(); };
    await add('Muscle', 'number');
    await gm.getByLabel('Valeur de départ').fill('2');
    await gm.getByLabel('Jet associé (facultatif)').fill('[');
    await gm.getByLabel('Insérer la valeur de').selectOption('@muscle');
    await gm.getByLabel('Jet associé (facultatif)').pressSequentially(']d6');
    await expect(gm.getByLabel('Jet associé (facultatif)')).toHaveValue('[@muscle]d6');
    await add('Souffle', 'counter');
    await gm.getByLabel('Valeur de départ').fill('4');
    await gm.getByLabel('Relier à').selectOption('hp');
    await add('Équipement', 'list');
    await add('Double', 'calc');
    await gm.getByLabel('Calcul', { exact: true }).fill('@muscle*');
    expect(await flaws(gm)).toEqual([]);
    await gm.getByRole('button', { name: 'Enregistrer le modèle' }).click();
    await expect(top(gm).locator('.dialog-status')).toContainText('Double : Calcul incorrect');
    await gm.getByLabel('Calcul', { exact: true }).fill('@muscle*2');
    await gm.getByRole('button', { name: 'Enregistrer le modèle' }).click();
    const line = gm.locator('.template-line', { hasText: 'Poignée de dés' });
    await line.getByLabel('Proposé aux joueurs').check();
    await gm.locator('.template-line', { hasText: '5E minimal' }).getByLabel('Proposé aux joueurs').check();
    await gm.locator('.template-line', { hasText: 'Bleu Donjon' }).getByLabel('Proposé aux joueurs').uncheck();
    // Exporté puis réimporté : le même modèle, sous un autre identifiant.
    const [download] = await Promise.all([gm.waitForEvent('download'), line.getByRole('button', { name: /^Exporter/ }).click()]);
    expect(download.suggestedFilename()).toBe('poignee_de_des.json');
    const file = JSON.parse(await fs.readFile(await download.path(), 'utf8'));
    expect([file.format, file.version, file.template.id]).toEqual(['bleu-donjon-fiche', 1, undefined]);
    await gm.getByLabel('Fichier de modèle').setInputFiles({ name: 'm.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(file)) });
    await expect(line).toHaveCount(2);
    await gm.getByLabel('Fichier de modèle').setInputFiles({ name: 'x.json', mimeType: 'application/json', buffer: Buffer.from('{}') });
    await expect(top(gm).locator('.dialog-status')).toContainText('n’est pas un modèle de fiche');
    await line.last().getByRole('button', { name: /^Supprimer/ }).click();
    await expect(line).toHaveCount(1);
    await close(gm);

    // Deux joueurs, deux jeux.
    const ada = await open(), bob = await open({ viewport: { width: 390, height: 780 }, hasTouch: true, isMobile: true });
    await join(gm, ada, 'Ada');
    await expect(ada.getByText('Race', { exact: true })).toBeHidden();
    await ada.locator('#forge-template select').selectOption({ label: '5E minimal' });
    await ada.locator('#view-create-char button[type="submit"]').click();
    await expect(top(ada).getByRole('heading', { name: 'Ada' })).toBeVisible();
    await top(ada).getByLabel('Niveau', { exact: true }).fill('5');
    await top(ada).getByLabel('Dextérité', { exact: true }).first().fill('16');
    await top(ada).getByLabel('Discrétion', { exact: true }).check();
    await expect(ada.getByRole('button', { name: 'Lancer Discrétion : 1d20+6' })).toBeVisible();
    await ada.getByLabel('Dé de 20').selectOption('up');
    await ada.getByRole('button', { name: /^Lancer Discrétion/ }).click();
    await expect(top(ada).locator('.dialog-status')).toContainText('2d20kh1+6');
    // Une valeur changée par le MJ arrive sans déranger le champ en cours de saisie.
    await top(ada).getByLabel('Classe', { exact: true }).fill('Rôd');
    expect((await ask(gm, 'sheet:set', { target: { slot: 0 }, changes: { ca: 15 } })).error).toBeUndefined();
    await expect(top(ada).getByLabel('Classe d’armure')).toHaveValue('15');
    await expect(top(ada).getByLabel('Classe', { exact: true })).toHaveValue('Rôd');
    expect(await flaws(ada)).toEqual([]);
    await close(ada);

    await join(gm, bob, 'Bob');
    await bob.locator('#forge-template select').selectOption({ label: 'Poignée de dés' });
    await bob.locator('#view-create-char button[type="submit"]').tap();
    await top(bob).getByLabel('Muscle', { exact: true }).fill('4');
    await top(bob).getByLabel('Muscle', { exact: true }).blur();
    await expect(bob.locator('.sheet output')).toHaveText('8');
    await bob.getByRole('button', { name: 'Souffle : un de moins' }).tap();
    await expect(top(bob).getByLabel('Souffle', { exact: true })).toHaveValue('3');
    await bob.getByRole('button', { name: 'Ajouter une ligne' }).tap();
    await bob.getByLabel('Équipement, ligne 1 : nom').fill('Corde');
    await bob.getByLabel('Équipement, ligne 1 : nom').blur();
    await bob.getByRole('button', { name: 'Lancer Muscle : 4d6' }).tap();
    await expect(top(bob).locator('.dialog-status')).toContainText('(4d6)');
    expect(await bob.evaluate(() => { const box = document.querySelector('dialog[open]'); return box.scrollWidth - box.clientWidth; })).toBeLessThanOrEqual(0);
    await close(bob);
    await expect(bob.locator('[aria-label="Fiche de Bob"]')).toHaveCount(1);

    // La fiche de Bob reste privée pour Ada, puis se montre.
    await ada.locator('.nav, nav').getByText('Équipe', { exact: true }).first().click();
    await expect(ada.getByRole('button', { name: 'Fiche de Ada' })).toBeVisible();
    await expect(ada.getByRole('button', { name: 'Fiche de Bob' })).toHaveCount(0);
    await bob.evaluate(() => window.openSheet({ slot: 1 }));
    await expect(bob.getByLabel('Équipement, ligne 1 : nom')).toHaveValue('Corde');
    await bob.getByLabel('Montrer cette fiche à la table').check();
    await ada.getByRole('button', { name: 'Fiche de Bob' }).click();
    await expect(top(ada).getByLabel('Muscle', { exact: true })).toBeDisabled();
    await expect(top(ada).getByRole('button', { name: /^Lancer/ })).toHaveCount(0);
    await bob.getByLabel('Montrer cette fiche à la table').uncheck();
    await expect(ada.locator('dialog[open]')).toHaveCount(0);

    // PNJ : créé, rempli, posé, puis montré.
    await menu(gm, 'PNJ');
    await gm.getByLabel('Nouveau PNJ').fill('Oracle');
    await top(gm).getByLabel('Modèle de fiche').selectOption({ label: 'Générique' });
    await gm.getByRole('button', { name: 'Créer', exact: true }).click();
    await top(gm).getByLabel('Concept').fill('Voyante');
    await top(gm).getByLabel('Concept').blur();
    await gm.evaluate(() => { window.print = () => { window.printed = document.querySelector('.print-sheet').textContent; window.dispatchEvent(new Event('afterprint')); }; });
    await gm.getByRole('button', { name: 'Imprimer' }).click();
    await expect.poll(() => gm.evaluate(() => window.printed)).toContain('Voyante');
    await expect(gm.locator('.print-sheet')).toHaveCount(0);
    await expect(ada.getByRole('button', { name: 'PNJ rencontrés' })).toBeHidden();
    await gm.getByLabel('Montrer cette fiche à la table').check();
    await close(gm);
    await gm.getByLabel('Nombre de pions : Oracle').fill('2');
    await gm.getByRole('button', { name: 'Poser : Oracle' }).click();
    await expect(top(gm).locator('.dialog-status')).toContainText('2 pions posés');
    expect(await gm.evaluate(() => tacticalMapState.tokens.filter(token => token.npcId).map(token => token.name))).toEqual(['Oracle', 'Oracle 2']);
    await ada.getByRole('button', { name: 'PNJ rencontrés' }).click();
    await ada.getByRole('button', { name: 'Fiche : Oracle' }).click();
    await expect(top(ada).getByLabel('Concept')).toHaveValue('Voyante');

    // Tout est encore là après rechargement.
    await ada.reload();
    await ada.getByRole('button', { name: /^Deux jeux/ }).click();
    await expect(ada.locator('#view-map')).toBeVisible();
    await ada.evaluate(() => window.openSheet({ slot: 0 }));
    await expect(top(ada).getByLabel('Classe', { exact: true })).toHaveValue('Rôd');
    expect(errors).toEqual([]);
  } finally {
    await Promise.all(contexts.map(context => context.close()));
    await app.close();
    await fs.rm(directory, { recursive: true, force: true });
  }
});
