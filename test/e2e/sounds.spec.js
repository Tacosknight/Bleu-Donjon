'use strict';
const { test, expect, devices } = require('@playwright/test');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const { createServer } = require('../../src/createServer');

let instance, directory, url;
test.beforeAll(async () => {
  directory = await fs.mkdtemp(path.join(os.tmpdir(), 'bleu-donjon-sons-'));
  instance = await createServer({ dataDirectory: directory, allowedOrigins: [], allowLan: true });
  await new Promise(resolve => instance.server.listen(0, '127.0.0.1', resolve));
  url = `http://pc-salon.local:${instance.server.address().port}`;
});
test.afterAll(async () => { if (instance) await instance.close(); if (directory) await fs.rm(directory, { recursive: true, force: true }); });

/** Vrai fichier WAV : une note continue. */
function wav(seconds, hertz = 220) {
  const rate = 8000, size = rate * seconds, data = Buffer.alloc(44 + size);
  data.write('RIFF', 0); data.writeUInt32LE(36 + size, 4); data.write('WAVEfmt ', 8); data.writeUInt32LE(16, 16);
  data.writeUInt16LE(1, 20); data.writeUInt16LE(1, 22); data.writeUInt32LE(rate, 24); data.writeUInt32LE(rate, 28); data.writeUInt16LE(1, 32); data.writeUInt16LE(8, 34);
  data.write('data', 36); data.writeUInt32LE(size, 40);
  for (let i = 0; i < size; i++) data[44 + i] = 128 + Math.round(60 * Math.sin(2 * Math.PI * hertz * i / rate));
  return data;
}

test('le MJ prépare ses sons, les lance du téléphone, chacun règle le sien', async ({ browser }) => {
  test.setTimeout(60000);
  const problems = [];
  const open = async options => {
    const page = await (await browser.newContext(options)).newPage();
    page.on('pageerror', error => problems.push(error.message));
    page.on('console', message => { if (/Content Security Policy/.test(message.text())) problems.push(message.text()); });
    page.on('dialog', box => box.accept());
    return page;
  };
  const send = (page, event, data = {}) => page.evaluate(([event, data]) => new Promise((resolve, reject) =>
    socket.emit(event, { roomId: CURRENT_ROOM, ...data }, r => r.success ? resolve(r) : reject(new Error(`${event} : ${r.error}`)))), [event, data]);
  const status = page => page.evaluate(() => soundStatus());
  const plays = page => expect.poll(async () => { const s = await status(page); return s.music && s.running && s.position > 0; }).toBe(true);
  const quiet = page => expect.poll(async () => { const s = await status(page); return s.music || s.effects > 0; }).toBe(false);

  const pc = await open(), phone = await open(devices['Pixel 7']), ada = await open();
  await pc.goto(url);
  await expect(pc.locator('#btn-sound')).toBeHidden();
  await pc.locator('#roomId').fill('Crypte');
  await pc.locator('#username').fill('Sam');
  await pc.locator('#campaign-create').check();
  await pc.locator('#btn-join').click();
  await expect(pc.locator('#view-map')).toBeVisible();
  const { code } = await send(pc, 'room:invite');
  await ada.goto(url);
  await ada.evaluate(() => sessionReady);
  await ada.evaluate(code => { document.getElementById('campaign-invitation').value = code; }, code);
  await ada.locator('#roomId').fill('Crypte');
  await ada.locator('#username').fill('Ada');
  await ada.locator('#btn-join').click();
  await expect(ada.locator('body')).toHaveClass(/is-joined/);

  // Avant la partie, sur l'ordinateur : deux sons, classés selon leur durée, et un fichier refusé.
  await pc.getByRole('button', { name: 'Campagne', exact: true }).click();
  await pc.getByRole('button', { name: 'Sons', exact: true }).click();
  const box = pc.getByRole('dialog');
  await box.getByLabel('Ajouter des musiques et des bruitages').setInputFiles([
    { name: 'Crypte_humide.wav', mimeType: 'audio/wav', buffer: wav(30) }, { name: 'Porte.wav', mimeType: 'audio/wav', buffer: wav(4, 440) }, { name: 'notes.wav', mimeType: 'audio/wav', buffer: Buffer.from('pas un son') }]);
  await expect(box.getByText(/2 sons ajoutés\. notes\.wav : format non lu/)).toBeVisible();
  await expect(box.getByLabel('Type de Crypte humide')).toHaveValue('music');
  await expect(box.getByLabel('Type de Porte')).toHaveValue('effect');
  await box.getByLabel('Nom de Porte').fill('Porte grinçante');
  await box.getByLabel('Nom de Porte').press('Tab');
  await expect(box.getByRole('button', { name: 'Porte grinçante', exact: true })).toBeVisible();
  await box.getByRole('button', { name: 'Fermer' }).click();

  await pc.getByRole('button', { name: 'Campagne', exact: true }).click();
  await pc.getByRole('button', { name: 'Lier mon téléphone' }).click();
  await phone.goto(await pc.getByRole('dialog').getByRole('img', { name: /QR code/ }).getAttribute('data-link'));
  await phone.getByRole('button', { name: 'Lier ce téléphone' }).tap();
  await expect(phone.locator('#view-map')).toBeVisible();
  await pc.getByRole('dialog').getByRole('button', { name: 'Fermer' }).click();

  // Depuis l'onglet « Diriger » : la musique joue chez la joueuse et sur le PC, pas sur le téléphone.
  await phone.locator('#nav-tab-lead').tap();
  const lead = phone.getByRole('region', { name: 'Diriger la partie' });
  await lead.getByRole('button', { name: 'Sons', exact: true }).tap();
  const track = lead.getByRole('button', { name: 'Crypte humide' });
  await track.tap();
  await expect(track).toHaveAttribute('aria-pressed', 'true');
  await plays(ada);
  await plays(pc);
  expect((await status(phone)).music).toBe(false);
  await lead.getByRole('button', { name: 'Porte grinçante' }).tap();
  await expect.poll(async () => (await status(ada)).effects).toBe(1);

  // Un volume de table plus bas s'entend chez tous ; la joueuse coupe puis remet le sien.
  const loud = (await status(ada)).volume;
  await lead.getByLabel('Volume de la musique').fill('20');
  await expect.poll(async () => (await status(ada)).volume).toBeLessThan(loud / 2);
  await ada.getByRole('button', { name: 'Son de cet appareil' }).click();
  await ada.getByLabel('Couper musiques et bruitages').check();
  await expect.poll(async () => (await status(ada)).music).toBe(false);
  await plays(pc);
  await ada.getByLabel('Couper musiques et bruitages').uncheck();
  await plays(ada);
  // Elle reprend là où en est la table, pas au début.
  const gap = Math.abs((await status(ada)).position - (await status(pc)).position);
  expect(gap).toBeLessThan(1.5);

  // Dans la même pièce : seul l'écran de table joue, y compris quand il est ouvert sur le PC du MJ.
  const tv = await pc.context().newPage();
  await tv.goto(`${url}/#ecran=Crypte`);
  await expect(tv.locator('body')).toHaveClass(/is-screen/);
  await expect.poll(async () => (await status(pc)).music).toBe(false);
  await lead.getByRole('button', { name: 'Écran de table', exact: true }).tap();
  await expect.poll(async () => (await status(ada)).music).toBe(false);
  // Page ouverte sans aucun geste : le navigateur peut exiger un appui.
  if (await tv.getByRole('button', { name: 'Activer le son' }).isVisible()) await tv.getByRole('button', { name: 'Activer le son' }).click();
  await tv.mouse.click(300, 300);
  await plays(tv);
  await expect(tv.getByRole('button', { name: 'Activer le son' })).toBeHidden();
  await lead.getByRole('button', { name: 'Porte grinçante' }).tap();
  await expect.poll(async () => (await status(tv)).effects).toBe(1);
  expect((await status(ada)).effects).toBe(0);
  await lead.getByRole('button', { name: 'Tout couper' }).tap();
  await quiet(tv);
  await expect(track).toHaveAttribute('aria-pressed', 'false');

  // Le tour suivant reste sous le pouce, et les combattants reviennent d'un appui.
  await lead.getByRole('button', { name: 'Sons', exact: true }).tap();
  await expect(track).toBeHidden();
  expect(problems).toEqual([]);
});
