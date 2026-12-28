'use strict';
const { test, expect } = require('@playwright/test');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const { createServer } = require('../../src/createServer');

const ask = (page, event, data = {}) => page.evaluate(([e, d]) => new Promise(resolve => socket.emit(e, d, resolve)), [event, data]);
const top = page => page.locator('dialog[open]').last();
const flaws = async page => {
  await page.evaluate(`${await fs.readFile(require.resolve('axe-core/axe.min.js'), 'utf8')};0`);
  return page.evaluate(async () => (await window.axe.run([...document.querySelectorAll('dialog[open]')].at(-1), { runOnly: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'best-practice'] })).violations.map(v => `${v.id} : ${v.nodes.map(node => node.html).slice(0, 3).join(' | ')}`));
};

test('contenu 5E : le MJ pose une créature, un joueur prend un sort sur son téléphone', async ({ browser }) => {
  test.setTimeout(60000);
  const directory = await fs.mkdtemp(path.join(os.tmpdir(), 'foundry-srd-')), origins = [], errors = [], contexts = [];
  const app = await createServer({ dataDirectory: directory, allowedOrigins: origins });
  await new Promise(resolve => app.server.listen(0, '127.0.0.1', resolve));
  const url = `http://127.0.0.1:${app.server.address().port}`;
  origins.push(url);
  const open = async (name, options) => {
    const context = await browser.newContext(options);
    contexts.push(context);
    const page = await context.newPage();
    page.on('pageerror', error => errors.push(error.message));
    await page.goto(url);
    await page.fill('#roomId', 'Table 5E');
    await page.fill('#username', name);
    return page;
  };
  try {
    const gm = await open('Meneur', { viewport: { width: 1280, height: 860 } });
    await gm.check('#campaign-create');
    await gm.click('#btn-join');
    await expect(gm.locator('#view-map')).toBeVisible();
    await gm.getByRole('button', { name: 'Campagne', exact: true }).click();
    await gm.locator('#campaign-menu-items').getByRole('button', { name: 'Contenu 5E', exact: true }).click();
    const book = gm.locator('dialog.srd');
    await expect(book.getByText('330 créatures')).toBeVisible();
    await expect(book.getByText(/Creative Commons Attribution 4\.0/)).toBeVisible();

    // Deux filtres, puis un nom anglais dans l'interface française.
    await book.getByLabel('Facteur de puissance').selectOption('1/4');
    await book.getByLabel('Type').selectOption('undead');
    await expect(book.locator('.srd-entry')).toHaveCount(2);
    await book.getByLabel('Facteur de puissance').selectOption('');
    await book.getByLabel('Type').selectOption('');
    await book.getByLabel('Rechercher').fill('giant spider');
    await book.locator('[data-id="giant-spider"]').click();
    await expect(book.getByRole('heading', { name: 'Araignée géante' })).toBeFocused();
    expect(await flaws(gm)).toEqual([]);
    await book.getByLabel('Nombre').fill('2');
    await book.getByRole('button', { name: 'Poser sur la carte' }).click();
    await expect(book.getByRole('status').first()).toHaveText('2 pions posés au centre de la carte.');
    await book.getByRole('button', { name: 'Ouvrir la fiche' }).click();
    await expect(top(gm).getByRole('button', { name: 'Lancer Morsure', exact: true })).toBeVisible();
    await expect(top(gm).getByLabel('Classe d’armure')).toHaveValue('14');
    await top(gm).getByRole('button', { name: 'Fermer', exact: true }).click();

    // La liste revient où on l'avait laissée.
    await book.getByRole('button', { name: 'Retour à la liste' }).click();
    await expect(book.locator('[data-id="giant-spider"]')).toBeFocused();

    const { code } = await ask(gm, 'room:invite');
    const ada = await open('Ada', { viewport: { width: 390, height: 780 }, hasTouch: true, isMobile: true });
    await ada.fill('#campaign-invitation', code);
    await ada.click('#btn-join');
    await expect(ada.locator('body')).toHaveClass(/./);
    await expect.poll(async () => (await ask(ada, 'char:create', { name: 'Ada', raceId: 'humain', classId: 'guerrier', color: '#3b82f6', attributes: { force: 18, dexterite: 18, intelligence: 8, charisme: 8 } })).success).toBe(true);
    await ada.evaluate(() => switchView('team'));
    await ada.getByRole('button', { name: 'Sorts et objets 5E' }).click();
    const pocket = ada.locator('dialog.srd');
    await expect(pocket.getByText('339 sorts')).toBeVisible();
    await expect(pocket.getByRole('button', { name: 'Créatures' })).toHaveCount(0);
    await pocket.getByLabel('Rechercher').fill('boule de feu');
    await pocket.locator('[data-id="fireball"]').click();
    await expect(pocket.getByText('8d6')).toBeVisible();
    expect(await flaws(ada)).toEqual([]);
    expect(await pocket.evaluate(node => node.scrollWidth <= node.clientWidth)).toBe(true);
    await pocket.getByRole('button', { name: 'Ajouter à mon héros' }).click();
    await expect(pocket.getByRole('status').first()).toHaveText('Boule de feu est dans le sac de Ada.');
    await pocket.getByRole('button', { name: 'Fermer' }).click();
    await expect(ada.locator('.char-inventory-grid').getByText('Boule de feu')).toBeVisible();
    expect(errors).toEqual([]);
  } finally {
    await Promise.all(contexts.map(context => context.close()));
    await app.close();
    await fs.rm(directory, { recursive: true, force: true });
  }
});

test('fiche 5E : une arme et un sort glissés ou touchés arrivent avec leurs jets', async ({ browser }) => {
  test.setTimeout(60000);
  const directory = await fs.mkdtemp(path.join(os.tmpdir(), 'foundry-fiche-')), origins = [], errors = [], contexts = [];
  const app = await createServer({ dataDirectory: directory, allowedOrigins: origins });
  await new Promise(resolve => app.server.listen(0, '127.0.0.1', resolve));
  const url = `http://127.0.0.1:${app.server.address().port}`;
  origins.push(url);
  const open = async (name, options) => {
    const context = await browser.newContext(options);
    contexts.push(context);
    const page = await context.newPage();
    page.on('pageerror', error => errors.push(error.message));
    await page.goto(url);
    await page.fill('#roomId', 'Table 5E');
    await page.fill('#username', name);
    return page;
  };
  try {
    const gm = await open('Meneur', { viewport: { width: 1280, height: 860 } });
    await gm.check('#campaign-create');
    await gm.click('#btn-join');
    await expect(gm.locator('#view-map')).toBeVisible();
    const hero = async (name, color, options) => {
      const { code } = await ask(gm, 'room:invite'), page = await open(name, options);
      await page.fill('#campaign-invitation', code);
      await page.click('#btn-join');
      await expect.poll(async () => (await ask(page, 'char:create', { name, raceId: 'humain', classId: 'guerrier', color, attributes: { force: 16, dexterite: 18, intelligence: 10, charisme: 8 } })).success).toBe(true);
      const slot = await page.evaluate(() => myAssignedSlot);
      expect((await ask(gm, 'sheet:assign', { target: { slot }, templateId: 'bd-5e' })).success).toBe(true);
      await expect.poll(() => page.evaluate(at => charactersCache.get(at)?.templateId, slot)).toBe('bd-5e');
      await page.evaluate(at => window.openSheet({ slot: at }), slot);
      return page;
    };
    const ada = await hero('Ada', '#3b82f6', { viewport: { width: 1280, height: 860 } });
    const sheet = ada.locator('dialog.sheet'), panel = sheet.locator('.srd-panel'), note = sheet.locator('.sheet-status');
    await sheet.getByRole('button', { name: 'Sorts et objets 5E' }).click();
    await panel.getByRole('button', { name: 'Équipement' }).click();
    await panel.getByLabel('Rechercher').fill('longsword');
    const row = panel.locator('[data-id="longsword"]'), drag = async drop => {
      await row.hover();
      await ada.mouse.down();
      const { x, y } = await sheet.locator('.sheet-body').boundingBox();
      await ada.mouse.move(x + 200, Math.max(y, 100) + 100, { steps: 6 });
      await expect(sheet.locator('.srd-ghost')).toBeVisible();
      await drop();
      await expect(sheet.locator('.srd-ghost')).toHaveCount(0);
    };
    // Échap abandonne le geste sans fermer la fiche ni rien ajouter.
    await drag(async () => { await ada.keyboard.press('Escape'); await ada.mouse.up(); });
    await expect(sheet).toBeVisible();
    await drag(() => ada.mouse.up());
    await expect(note).toHaveText('Épée longue est sur la fiche et dans le sac de Ada.');
    const attack = sheet.getByRole('button', { name: 'Lancer Épée longue', exact: true });
    await attack.click();
    await expect(note).toContainText('(1d20+5)');
    await sheet.getByLabel('Force', { exact: true }).first().fill('20');
    await sheet.getByLabel('Force', { exact: true }).first().press('Tab');
    await expect.poll(() => ada.evaluate(() => charactersCache.get(myAssignedSlot).attributes.force)).toBe(20);
    await attack.click();
    await expect(note).toContainText('(1d20+7)');

    // Au clavier : le détail s'ouvre, le bouton + ajoute.
    await panel.getByRole('button', { name: 'Sorts', exact: true }).click();
    await panel.getByLabel('Rechercher').fill('trait de feu');
    await panel.locator('[data-id="fire-bolt"]').press('Enter');
    await expect(panel.getByText(/attaque de sort à distance/)).toBeVisible();
    await panel.getByRole('button', { name: 'Ajouter Trait de feu' }).press('Enter');
    await expect(note).toHaveText('Trait de feu est sur la fiche de Ada.');
    await expect(sheet.getByText(/encore à 0/)).toBeInViewport();
    expect(await flaws(ada)).toEqual([]);
    await sheet.getByLabel('Caractéristique d’incantation').selectOption({ label: 'Charisme' });
    await sheet.getByRole('button', { name: 'Remplir le DD des sorts' }).click();
    await expect(sheet.getByLabel('DD des sorts', { exact: true })).toHaveValue('9');
    await expect(sheet.getByText(/encore à 0/)).toBeHidden();
    await sheet.getByRole('button', { name: 'Lancer Trait de feu', exact: true }).click();
    await expect(note).toContainText('(1d20+1)');

    // Une armure s'enfile et règle la classe d'armure ; un anneau attend d'être coché.
    await panel.getByRole('button', { name: 'Équipement' }).click();
    const ca = sheet.getByLabel('Classe d’armure', { exact: true });
    await panel.getByLabel('Rechercher').fill('armure d’écailles');
    await panel.locator('[data-id="scale-mail"]').press('Enter');
    await panel.locator('li', { has: ada.locator('[data-id="scale-mail"]') }).getByRole('button', { name: /^Ajouter/ }).click();
    await expect(ca).toHaveValue('16');
    await sheet.getByRole('checkbox', { name: 'porté' }).uncheck();
    await expect(ca).toHaveValue('14');
    await sheet.getByRole('checkbox', { name: 'porté' }).check();
    await expect(ca).toHaveValue('16');

    // Les emplacements suivent le niveau ; un sort se lance plus haut, avec ses dés en plus.
    await expect(sheet.getByLabel('Niveau 1', { exact: true })).toBeHidden();
    await sheet.getByLabel('Type de lanceur').selectOption({ label: 'Lanceur complet (barde, clerc, druide, ensorceleur, magicien)' });
    await expect(sheet.getByLabel('Niveau 1', { exact: true })).toHaveValue('2');
    await sheet.getByLabel('Niveau', { exact: true }).fill('9');
    await sheet.getByLabel('Niveau', { exact: true }).press('Tab');
    await expect(sheet.getByLabel('Niveau 5', { exact: true })).toHaveValue('1');
    await expect(sheet.getByLabel('Niveau 6', { exact: true })).toBeHidden();
    await panel.getByRole('button', { name: 'Sorts', exact: true }).click();
    await panel.getByLabel('Rechercher').fill('fireball');
    await panel.getByRole('button', { name: 'Ajouter Boule de feu', exact: true }).click();
    const level = sheet.getByLabel('Boule de feu : lancer au niveau'), fire = sheet.getByRole('button', { name: 'Lancer Boule de feu', exact: true });
    await expect(level).toHaveValue('3');
    await fire.click();
    await expect(note).toContainText('Boule de feu : ');
    await expect(note).toContainText('(8d6)');
    await level.selectOption('5');
    await fire.click();
    await expect(note).toContainText('Boule de feu (niveau 5) : ');
    await expect(note).toContainText('(10d6)');
    const spend = sheet.getByRole('button', { name: 'Boule de feu : dépenser l’emplacement' });
    await spend.click();
    await expect(note).toHaveText('Emplacement de niveau 5 dépensé, reste 0.');
    await expect(sheet.getByLabel('Niveau 5', { exact: true })).toHaveValue('0');
    await expect(spend).toHaveAttribute('aria-disabled', 'true');
    expect(await flaws(ada)).toEqual([]);
    if (process.env.SHOTS) { await level.scrollIntoViewIfNeeded(); await ada.screenshot({ path: `${process.env.SHOTS}/c1.png` }); await sheet.getByLabel('Type de lanceur').scrollIntoViewIfNeeded(); await ada.screenshot({ path: `${process.env.SHOTS}/c2.png` }); await ca.scrollIntoViewIfNeeded(); await ada.screenshot({ path: `${process.env.SHOTS}/c3.png` }); }
    await sheet.getByRole('button', { name: 'Récupérer les emplacements' }).click();
    await expect(sheet.getByLabel('Niveau 5', { exact: true })).toHaveValue('1');
    await sheet.getByRole('button', { name: 'Lancer Trait de feu, dégâts' }).click();
    await expect(note).toContainText('(2d10)');

    const bob = await hero('Bob', '#ef4444', { viewport: { width: 390, height: 780 }, hasTouch: true, isMobile: true });
    const pocket = bob.locator('dialog.sheet');
    await pocket.getByRole('button', { name: 'Sorts et objets 5E' }).tap();
    await pocket.getByRole('button', { name: 'Équipement' }).tap();
    await pocket.getByLabel('Rechercher').fill('arc court');
    await pocket.getByRole('button', { name: 'Ajouter Arc court', exact: true }).tap();
    await expect(pocket.locator('.sheet-status')).toHaveText('Arc court est sur la fiche et dans le sac de Bob.');
    await expect(pocket.getByRole('button', { name: 'Lancer Arc court, dégâts' })).toBeVisible();
    await pocket.getByLabel('Rechercher').fill('bouclier');
    await pocket.locator('[data-id="shield"]').locator('..').getByRole('button', { name: 'Ajouter Bouclier', exact: true }).tap();
    await expect(pocket.getByLabel('Classe d’armure', { exact: true })).toHaveValue('16');
    await pocket.getByLabel('Type de lanceur').selectOption({ index: 1 });
    await pocket.getByRole('button', { name: 'Sorts', exact: true }).tap();
    await pocket.getByLabel('Rechercher').fill('cure wounds');
    await pocket.getByRole('button', { name: /^Ajouter/ }).first().tap();
    await expect(pocket.locator('.sheet-cast')).toBeVisible();
    if (process.env.SHOTS) { await pocket.locator('.sheet-cast').scrollIntoViewIfNeeded(); await bob.screenshot({ path: `${process.env.SHOTS}/p1.png` }); await pocket.locator('.sheet-ac').scrollIntoViewIfNeeded(); await bob.screenshot({ path: `${process.env.SHOTS}/p2.png` }); }
    expect(await pocket.evaluate(node => node.scrollWidth <= node.clientWidth)).toBe(true);
    expect(await flaws(bob)).toEqual([]);
    expect(errors).toEqual([]);
  } finally {
    await Promise.all(contexts.map(context => context.close()));
    await app.close();
    await fs.rm(directory, { recursive: true, force: true });
  }
});

test('rencontre : le MJ l’estime, la garde et la pose d’un coup', async ({ browser }) => {
  test.setTimeout(60000);
  const directory = await fs.mkdtemp(path.join(os.tmpdir(), 'foundry-rencontre-')), origins = [], errors = [], contexts = [];
  const app = await createServer({ dataDirectory: directory, allowedOrigins: origins });
  await new Promise(resolve => app.server.listen(0, '127.0.0.1', resolve));
  const url = `http://127.0.0.1:${app.server.address().port}`;
  origins.push(url);
  const open = async (name, options) => {
    const context = await browser.newContext(options);
    contexts.push(context);
    const page = await context.newPage();
    page.on('pageerror', error => errors.push(error.message));
    await page.goto(url);
    await page.fill('#roomId', 'Table 5E');
    await page.fill('#username', name);
    return page;
  };
  try {
    const gm = await open('Meneur', { viewport: { width: 1280, height: 860 } });
    await gm.check('#campaign-create');
    await gm.click('#btn-join');
    await expect(gm.locator('#view-map')).toBeVisible();
    await gm.getByRole('button', { name: 'Campagne', exact: true }).click();
    await gm.locator('#campaign-menu-items').getByRole('button', { name: 'Préparer une rencontre' }).click();
    const plan = gm.locator('dialog.encounter'), note = plan.getByRole('status').first(), verdict = plan.locator('.encounter-verdict');
    await expect(plan.getByText('330 créatures')).toBeVisible();
    await expect(plan.getByText('Budget du groupe : faible 200, modérée 300, élevée 400 PX.')).toBeVisible();
    const pick = async (text, name) => { await plan.getByLabel('Rechercher').fill(text); await plan.getByRole('button', { name: `Ajouter ${name}`, exact: true }).click(); };
    await pick('giant rat', 'Rat géant');
    await expect(verdict).toContainText('Difficulté faible, 25 PX.');
    for (let i = 0; i < 5; i++) await plan.getByRole('button', { name: 'Rat géant : une de plus' }).click();
    await expect(verdict).toContainText('Difficulté faible, 150 PX.');
    await pick('ogre', 'Ogre');
    await expect(verdict).toContainText('Au-delà du budget « élevée », 600 PX.');
    await expect(plan.getByText(/supérieur au niveau du groupe : Ogre/)).toBeVisible();
    await plan.getByLabel('Personnage 1, niveau').fill('5');
    await expect(verdict).toContainText('Difficulté faible, 600 PX.');
    expect(await flaws(gm)).toEqual([]);
    if (process.env.SHOTS) await gm.screenshot({ path: `${process.env.SHOTS}/r.png` });

    // Gardée, fermée, rouverte, puis posée cachée.
    await plan.getByLabel('Nom de la rencontre').fill('Le pont');
    await plan.getByRole('button', { name: 'Garder', exact: true }).click();
    await expect(note).toHaveText('« Le pont » est gardée, pour toutes vos campagnes.');
    await plan.getByRole('button', { name: 'Nouvelle rencontre' }).click();
    await expect(plan.getByRole('button', { name: 'Poser sur la carte' })).toBeDisabled();
    await plan.getByText('Rencontres gardées (1)').click();
    await plan.getByRole('button', { name: 'Ouvrir : Le pont' }).click();
    await plan.getByRole('button', { name: 'Poser sur la carte' }).click();
    await expect(note).toContainText('7 pions au centre de la carte, invisibles');
    const tokens = () => gm.evaluate(() => tacticalMapState.tokens.map(({ name, x, y, visibleTo }) => ({ name, at: `${x},${y}`, hidden: visibleTo?.length === 0 })));
    await expect.poll(async () => (await tokens()).length).toBe(7);
    expect((await tokens()).every(token => token.hidden)).toBe(true);
    expect(new Set((await tokens()).map(token => token.at)).size).toBe(7);
    if (process.env.SHOTS) { await plan.getByRole('button', { name: 'Fermer', exact: true }).click(); await gm.screenshot({ path: `${process.env.SHOTS}/r2.png` }); await gm.evaluate(() => window.encounterUI()); }

    // Sur un écran de téléphone, rien ne déborde.
    await gm.setViewportSize({ width: 390, height: 780 });
    expect(await plan.evaluate(node => node.scrollWidth <= node.clientWidth)).toBe(true);
    if (process.env.SHOTS) await gm.screenshot({ path: `${process.env.SHOTS}/r3.png` });
    expect(errors).toEqual([]);
  } finally {
    await Promise.all(contexts.map(context => context.close()));
    await app.close();
    await fs.rm(directory, { recursive: true, force: true });
  }
});
