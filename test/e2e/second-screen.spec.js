'use strict';
const { test, expect, devices } = require('@playwright/test');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const { createServer } = require('../../src/createServer');

let instance, directory, url;
test.beforeAll(async () => {
  directory = await fs.mkdtemp(path.join(os.tmpdir(), 'bleu-donjon-second-'));
  instance = await createServer({ dataDirectory: directory, allowedOrigins: [], allowLan: true });
  await new Promise(resolve => instance.server.listen(0, '127.0.0.1', resolve));
  url = `http://pc-salon.local:${instance.server.address().port}`;
});
test.afterAll(async () => { if (instance) await instance.close(); if (directory) await fs.rm(directory, { recursive: true, force: true }); });

test('trois manches menées depuis le téléphone, sans toucher au PC', async ({ browser }) => {
  test.setTimeout(60000);
  const problems = [];
  const open = async options => {
    const page = await (await browser.newContext(options)).newPage();
    page.on('pageerror', error => problems.push(error.message));
    page.on('dialog', box => box.accept());
    return page;
  };
  const send = (page, event, data) => page.evaluate(([event, data]) => new Promise((resolve, reject) =>
    socket.emit(event, { roomId: CURRENT_ROOM, ...data }, r => r.success ? resolve(r) : reject(new Error(`${event} : ${r.error}`)))), [event, data]);

  // --- Mise en place : le PC du MJ, une joueuse, la télévision, le téléphone lié par QR code
  const pc = await open(), phone = await open(devices['Pixel 7']), ada = await open();
  await pc.goto(url);
  await pc.locator('#roomId').fill('Crypte');
  await pc.locator('#username').fill('Sam');
  await pc.locator('#campaign-create').check();
  await pc.locator('#btn-join').click();
  await expect(pc.locator('#view-map')).toBeVisible();
  const { code } = await send(pc, 'room:invite', {});
  await ada.goto(url);
  await ada.evaluate(() => sessionReady);
  await ada.evaluate(code => new Promise(resolve => socket.emit('room:join', { roomId: 'Crypte', username: 'Ada', invitationCode: code }, resolve)), code);
  await ada.reload();
  await ada.locator('#roomId').fill('Crypte');
  await ada.locator('#username').fill('Ada');
  await ada.locator('#btn-join').click();
  await expect(ada.locator('body')).toHaveClass(/is-joined/);
  const { character } = await send(ada, 'char:create', { name: 'Brunehaut', raceId: 'humain', classId: 'guerrier', color: '#3b82f6', attributes: { force: 18, dexterite: 18, intelligence: 8, charisme: 8 } });
  await send(pc, 'map:spawn_player_token', { slot: character.slot, x: 300, y: 300 });
  const { token: orc } = await send(pc, 'map:add_token', { token: { name: 'Orc', x: 500, y: 300, hp: 15, maxHp: 15 } });
  await send(pc, 'note:add', { note: { x: 200, y: 200, text: 'Le trésor est piégé' } });
  const tv = await pc.context().newPage();
  await tv.goto(`${url}/#ecran=Crypte`);
  await expect(tv.locator('body')).toHaveClass(/is-screen/);
  await pc.getByRole('button', { name: 'Campagne', exact: true }).click();
  await pc.getByRole('button', { name: 'Lier mon téléphone' }).click();
  await phone.goto(await pc.getByRole('dialog').getByRole('img', { name: /QR code/ }).getAttribute('data-link'));
  await phone.getByRole('button', { name: 'Lier ce téléphone' }).tap();
  await expect(phone.locator('#view-map')).toBeVisible();
  const members = () => Object.keys(instance.services.roomManager.getRoom('Crypte').access.members).length;
  expect(members()).toBe(2);

  // --- À partir d'ici, plus aucune action sur le PC
  await phone.locator('#nav-tab-lead').tap();
  const lead = phone.getByRole('region', { name: 'Diriger la partie' });
  await expect(lead.getByRole('button', { name: /Orc/ })).toBeVisible();
  await lead.getByLabel(/Garder messages privés/).check();
  await expect(pc.getByText('Messages privés, jets cachés et notes : sur votre téléphone.')).toBeVisible();
  await expect(pc.getByRole('dialog')).toHaveCount(0);

  await lead.getByRole('button', { name: 'Lancer l’initiative' }).tap();
  await expect(lead.getByText('Manche 1')).toBeVisible();
  const active = () => pc.evaluate(() => tacticalMapState.currentTurn?.name);

  // Toucher un nom ouvre sa fiche et ne change pas le tour.
  const before = await active();
  await lead.getByRole('button', { name: before === 'Orc' ? /Brunehaut/ : /Orc/ }).tap();
  const sheet = phone.getByRole('dialog');
  await expect(sheet).toBeVisible();
  expect(await active()).toBe(before);
  await sheet.getByRole('button', { name: 'Fermer' }).tap();

  // Première manche : dégâts et état sur l'orc.
  await lead.getByRole('button', { name: /Orc/ }).tap();
  await sheet.getByRole('button', { name: '−5' }).tap();
  await expect(sheet.getByText('10 / 15 PV')).toBeVisible();
  await sheet.getByLabel('Autre montant').fill('3');
  await sheet.getByRole('button', { name: 'Dégâts' }).tap();
  await expect(sheet.getByText('7 / 15 PV')).toBeVisible();
  await sheet.getByLabel('Ajouter un état').selectOption('poisoned');
  await sheet.getByLabel('Durée').selectOption('10');
  await sheet.getByRole('button', { name: 'Ajouter', exact: true }).tap();
  await expect(sheet.getByRole('button', { name: 'Retirer Empoisonné' })).toBeVisible();
  await sheet.getByRole('button', { name: 'Suivre sur l’écran de table' }).tap();
  await expect(sheet.getByText('L’écran suit ce cadrage.')).toBeVisible();
  await sheet.getByRole('button', { name: 'Fermer' }).tap();
  await expect(lead.getByRole('button', { name: /Orc.*7 \/ 15 PV.*Empoisonné/ })).toBeVisible();
  // La télévision est centrée sur l'orc, et le reste quand il bouge.
  const centred = () => tv.evaluate(id => {
    const token = tacticalMapState.tokens.find(t => t.id === id), rect = mapCanvas.getBoundingClientRect();
    return token ? Math.hypot(mapCamera.x + token.x * mapCamera.zoom - rect.width / 2, mapCamera.y + token.y * mapCamera.zoom - rect.height / 2) : null;
  }, orc.id);
  await expect.poll(centred).toBeLessThan(2);
  await send(phone, 'map:move_token', { tokenId: orc.id, x: 700, y: 450 });
  await expect.poll(() => tv.evaluate(id => tacticalMapState.tokens.find(t => t.id === id)?.x, orc.id)).toBeGreaterThan(550);
  await expect.poll(centred).toBeLessThan(2);

  // Pause, reprise, puis jusqu'à la troisième manche.
  await lead.getByRole('button', { name: 'Suspendre les déplacements des joueurs' }).tap();
  await expect(ada.getByText('Déplacements des joueurs suspendus.')).toBeVisible();
  await lead.getByRole('button', { name: 'Rendre les déplacements aux joueurs' }).tap();
  for (const round of [1, 2, 3]) {
    await expect(lead.getByText(`Manche ${round}`)).toBeVisible();
    if (round < 3) for (let i = 0; i < 2; i++) {
      const name = await active();
      await lead.getByRole('button', { name: 'Tour suivant' }).tap();
      await expect.poll(active).not.toBe(name);
    }
  }

  // Message privé de la joueuse, réponse privée depuis le téléphone, puis un jet caché.
  await send(ada, 'chat:message', { text: 'Je vole la gemme', whisperTo: 'mj' });
  await expect(lead.getByText('Ada, en privé : Je vole la gemme')).toBeVisible();
  await lead.getByRole('button', { name: 'Répondre' }).tap();
  await phone.locator('#chat-input').fill('Personne ne te voit');
  await phone.locator('#btn-chat-send').tap();
  await expect(ada.locator('#table-log').getByText('Personne ne te voit')).toBeVisible();
  await send(ada, 'dice:roll', { formula: '1d20', visibility: 'blind', label: 'Discrétion' });
  await expect(phone.locator('#table-log').getByText('Discrétion')).toBeVisible();
  await send(ada, 'chat:message', { text: 'Bonjour à tous' });

  // Rien de secret sur le PC : ni maintenant, ni après un rechargement.
  const hidden = /vole la gemme|Personne ne te voit|Discrétion|trésor est piégé/;
  for (const reloaded of [false, true]) {
    if (reloaded) {
      await pc.reload();
      if (await pc.locator('#btn-join').isVisible()) {
        await pc.locator('#roomId').fill('Crypte');
        await pc.locator('#username').fill('Sam');
        await pc.locator('#btn-join').click();
      }
    }
    await expect(pc.locator('#table-log').getByText('Bonjour à tous')).toBeVisible();
    expect(await pc.evaluate(() => document.documentElement.innerHTML + JSON.stringify([tacticalMapState, campaignMirror]))).not.toMatch(hidden);
  }

  // Notes lisibles au téléphone ; cadrage avec la vue du PC, puis toute la carte.
  await phone.locator('#nav-tab-lead').tap();
  await lead.getByRole('button', { name: 'Notes' }).tap();
  await expect(sheet.getByText('Le trésor est piégé')).toBeVisible();
  await sheet.getByRole('button', { name: 'Fermer' }).tap();
  await lead.getByRole('button', { name: 'Écran' }).tap();
  await pc.evaluate(() => { mapCamera.zoom = 1; mapCamera.x = -100; mapCamera.y = -50; });
  await sheet.getByRole('button', { name: 'Garder la vue de l’ordinateur' }).tap();
  await expect.poll(() => instance.services.screenFrames.get('Crypte')?.x).toBe(100);
  await sheet.getByRole('button', { name: 'Montrer toute la carte' }).tap();
  await expect.poll(() => instance.services.screenFrames.has('Crypte')).toBe(false);
  await sheet.getByRole('button', { name: 'Fermer' }).tap();

  expect(members()).toBe(2);
  // Le PC reprend ses secrets quand le MJ le demande.
  await pc.getByRole('button', { name: 'Réafficher ici' }).click();
  await expect(pc.locator('#table-log').getByText('Je vole la gemme')).toBeVisible();
  expect(problems).toEqual([]);
});
