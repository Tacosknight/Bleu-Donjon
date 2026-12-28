'use strict';
const { test, expect, devices } = require('@playwright/test');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const { createServer } = require('../../src/createServer');

let instance, directory, url;
const contexts = [];
test.beforeEach(async () => {
  directory = await fs.mkdtemp(path.join(os.tmpdir(), 'bleu-donjon-immersion-'));
  instance = await createServer({ dataDirectory: directory, allowedOrigins: [], allowLan: true });
  await new Promise(resolve => instance.server.listen(0, '127.0.0.1', resolve));
  url = `http://pc-salon.local:${instance.server.address().port}`;
});
test.afterEach(async () => { for (const context of contexts.splice(0)) await context.close(); await instance.close(); await fs.rm(directory, { recursive: true, force: true }); });

/** Vrai fichier WAV : une note continue. */
function wav(seconds, hertz = 220) {
  const rate = 8000, size = rate * seconds, data = Buffer.alloc(44 + size);
  data.write('RIFF', 0); data.writeUInt32LE(36 + size, 4); data.write('WAVEfmt ', 8); data.writeUInt32LE(16, 16);
  data.writeUInt16LE(1, 20); data.writeUInt16LE(1, 22); data.writeUInt32LE(rate, 24); data.writeUInt32LE(rate, 28); data.writeUInt16LE(1, 32); data.writeUInt16LE(8, 34);
  data.write('data', 36); data.writeUInt32LE(size, 40);
  for (let i = 0; i < size; i++) data[44 + i] = 128 + Math.round(60 * Math.sin(2 * Math.PI * hertz * i / rate));
  return data;
}
const PICTURE = `<svg xmlns="http://www.w3.org/2000/svg" width="200" height="100"><rect width="200" height="100" fill="#b3282d"/></svg>`;
const picture = () => require('sharp')(Buffer.from(PICTURE)).png().toBuffer();

/** MJ sur ordinateur et téléphone lié, une joueuse avec son héros, un écran de table. */
async function tableOf(browser, playerOptions = {}) {
  const problems = [];
  const open = async options => {
    const context = await browser.newContext(options);
    contexts.push(context);
    const page = await context.newPage();
    page.on('pageerror', error => problems.push(error.message));
    page.on('console', message => { if (/Content Security Policy/.test(message.text())) problems.push(message.text()); });
    page.on('dialog', box => box.accept());
    return page;
  };
  const enter = async (page, name) => {
    await page.goto(url);
    await page.evaluate(() => sessionReady);
    await page.locator('#roomId').fill('Crypte');
    await page.locator('#username').fill(name);
  };
  const send = (page, event, data = {}) => page.evaluate(([event, data]) => new Promise((resolve, reject) =>
    socket.emit(event, { roomId: CURRENT_ROOM, ...data }, r => r.success ? resolve(r) : reject(new Error(`${event} : ${r.error}`)))), [event, data]);
  const pc = await open(), ada = await open(playerOptions);
  await enter(pc, 'Sam');
  await pc.locator('#campaign-create').check();
  await pc.locator('#btn-join').click();
  await expect(pc.locator('#view-map')).toBeVisible();
  const { code } = await send(pc, 'room:invite');
  await enter(ada, 'Ada');
  await ada.evaluate(code => { document.getElementById('campaign-invitation').value = code; }, code);
  await ada.locator('#btn-join').click();
  await expect(ada.locator('body')).toHaveClass(/is-joined/);
  await send(ada, 'char:create', { name: 'Ada', raceId: 'humain', classId: 'guerrier', color: '#3b82f6', attributes: { force: 18, dexterite: 18, intelligence: 8, charisme: 8 } });
  const slot = instance.services.roomManager.getRoom('Crypte').characters.find(c => c.name === 'Ada').slot;
  await send(pc, 'map:spawn_player_token', { slot, x: 400, y: 400 });
  await ada.evaluate(() => switchView('map'));

  const cookie = (await pc.context().cookies()).map(c => `${c.name}=${c.value}`).join('; ');
  const identity = instance.services.sessions.fromRequest({ headers: { cookie } });
  const phone = await open(devices['Pixel 7']);
  await phone.context().addCookies([{ name: 'vtt_session', value: await instance.services.sessions.issue(identity, { device: 'Téléphone', linked: true }), url }]);
  await enter(phone, 'Sam');
  await phone.locator('#btn-join').tap();
  await expect(phone.locator('#view-map')).toBeVisible();
  const tv = await pc.context().newPage();
  tv.on('pageerror', error => problems.push(error.message));
  await tv.goto(`${url}/#ecran=Crypte`);
  await expect(tv.locator('body')).toHaveClass(/is-screen/);
  await tv.mouse.click(300, 300);
  return { pc, ada, phone, tv, slot, send, problems };
}
const sound = page => page.evaluate(() => soundStatus());
const plays = page => expect.poll(async () => { const s = await sound(page); return s.music && s.running && s.position > 0; }).toBe(true);
const weather = page => page.evaluate(() => weatherStatus());

test('changer de scène depuis le téléphone suffit : musique, lumière et météo suivent sur l’écran de table', async ({ browser }) => {
  test.setTimeout(75000);
  const { pc, ada, phone, tv, send, problems } = await tableOf(browser, { reducedMotion: 'reduce' });

  // Préparation, à la souris : deux musiques dans une liste.
  await pc.getByRole('button', { name: 'Campagne', exact: true }).click();
  await pc.getByRole('button', { name: 'Sons', exact: true }).click();
  const sounds = pc.getByRole('dialog', { name: 'Sons' });
  await sounds.getByLabel('Ajouter des musiques et des bruitages').setInputFiles([['Orgue', 220], ['Gouttes', 330]].map(([name, hertz]) => ({ name: `${name}.wav`, mimeType: 'audio/wav', buffer: wav(25, hertz) })));
  await expect(sounds.getByText(/2 sons ajoutés/)).toBeVisible();
  await sounds.getByRole('button', { name: 'Nouvelle liste de lecture' }).click();
  const list = pc.getByRole('dialog', { name: 'Liste de lecture' });
  await list.getByLabel('Nom').fill('Tombeau');
  await list.getByLabel('Nom').press('Tab');
  await list.getByRole('button', { name: 'Ajouter Orgue' }).click();
  await list.getByRole('button', { name: 'Ajouter Gouttes' }).click();
  await list.getByRole('button', { name: 'Monter Gouttes' }).click();
  await expect(list.locator('ol li').first()).toContainText('Gouttes');
  await list.getByRole('button', { name: 'Fermer' }).click();
  await sounds.getByRole('button', { name: 'Fermer' }).click();
  await send(pc, 'scene:create', { scene: { name: 'Tombeau des rois' } });

  // Tout le reste au doigt, sur le téléphone.
  await phone.locator('#nav-tab-lead').tap();
  const lead = phone.getByRole('region', { name: 'Diriger la partie' });
  await lead.getByRole('button', { name: 'Scènes', exact: true }).tap();
  await lead.getByRole('button', { name: 'Régler Tombeau des rois' }).tap();
  const mood = phone.getByRole('dialog', { name: 'Ambiance : Tombeau des rois' });
  await mood.getByLabel('Musique à l’arrivée').selectOption({ label: 'Tombeau' });
  await mood.getByLabel('Lumière à l’arrivée').selectOption('night');
  await mood.getByLabel('Météo').selectOption('rain');
  await mood.getByLabel('Intensité').selectOption('3');
  await mood.getByRole('button', { name: 'Fermer' }).tap();
  await expect(lead.getByText('Tombeau, Nuit, Pluie')).toBeVisible();
  expect(await tv.evaluate(() => JSON.stringify(tacticalMapState))).not.toMatch(/Tombeau|rain/);

  await lead.getByRole('button', { name: 'Ouvrir Tombeau des rois' }).tap();
  // Aucune autre action : l'écran passe au noir, nomme le lieu, puis montre la scène.
  await expect(tv.locator('.curtain.is-closed')).toBeVisible();
  await expect(tv.locator('.curtain p')).toHaveText('Tombeau des rois');
  await plays(tv);
  await expect(tv.locator('.curtain')).toBeHidden({ timeout: 8000 });
  expect(await tv.evaluate(() => [tacticalMapState.name, tacticalMapState.lightingMode])).toEqual(['Tombeau des rois', 'night']);
  expect(await weather(tv)).toMatchObject({ kind: 'rain', strength: 3, moving: true });
  await expect(pc.locator('.curtain')).toBeHidden();

  // La joueuse a demandé moins d'animations : le nom s'affiche sans noir, la pluie est immobile.
  expect(await weather(ada)).toMatchObject({ kind: 'rain', moving: false });
  expect((await weather(ada)).drops).toBeGreaterThan(20);
  // La météo se règle en direct pour la scène en cours.
  await lead.getByRole('group', { name: 'Météo', exact: true }).getByRole('button', { name: 'Neige' }).tap();
  await expect.poll(async () => (await weather(tv)).kind).toBe('snow');
  // Chacun coupe les animations sur son appareil.
  await pc.bringToFront();
  await expect.poll(async () => (await weather(pc)).moving).toBe(true);
  await pc.getByRole('button', { name: 'Affichage' }).click();
  await pc.getByLabel('Animations').selectOption('off');
  await expect.poll(async () => (await weather(pc)).moving).toBe(false);
  expect(problems).toEqual([]);
});

test('fondu entre deux morceaux, coup critique et chute d’un héros', async ({ browser }) => {
  test.setTimeout(75000);
  const { pc, ada, phone, tv, slot, send, problems } = await tableOf(browser);
  const ids = [];
  for (const [name, hertz] of [['Un', 220], ['Deux', 330]]) ids.push((await pc.evaluate(async ([name, bytes]) => {
    const body = new FormData();
    body.append('file', new Blob([Uint8Array.from(atob(bytes), c => c.charCodeAt(0))]), 'son');
    return (await fetch(`/api/sounds?${new URLSearchParams({ roomId: CURRENT_ROOM, name, kind: 'music' })}`, { method: 'POST', body })).json();
  }, [name, wav(20, hertz).toString('base64')])).soundId);
  const { playlistId } = await send(pc, 'sound:playlist:save', { playlist: { name: 'Route', soundIds: ids } });
  // Durées absentes, comme pour les sons d'une v2.0 : le navigateur du MJ les mesure.
  await expect.poll(() => pc.evaluate(() => campaignMirror.sound.list.every(sound => sound.duration === 20))).toBe(true);
  await send(pc, 'sound:configure', { fade: 2 });
  await phone.locator('#nav-tab-lead').tap();
  const lead = phone.getByRole('region', { name: 'Diriger la partie' });
  await lead.getByRole('button', { name: 'Sons', exact: true }).tap();
  await lead.getByRole('button', { name: 'Route' }).tap();
  await plays(tv);
  const first = (await sound(tv)).id;
  await lead.getByRole('button', { name: 'Morceau suivant' }).tap();
  // Pendant le fondu, les deux jouent ; puis il n'en reste qu'une, à plein volume.
  await expect.poll(async () => (await sound(tv)).decks.length).toBe(2);
  expect((await sound(tv)).id).not.toBe(first);
  const levels = [];
  for (let i = 0; i < 5; i++) { levels.push((await sound(tv)).decks); await tv.waitForTimeout(200); }
  expect(levels.some(pair => pair.length === 2 && pair.every(level => level > 0.05 && level < 0.99))).toBe(true);
  await expect.poll(async () => (await sound(tv)).decks).toEqual([1]);
  await lead.getByRole('button', { name: 'Tout couper' }).tap();
  await expect.poll(async () => (await sound(tv)).decks).toEqual([]);
  expect(playlistId).toBeTruthy();

  // Un jet privé réussi ne se voit nulle part ailleurs ; le même jet public est souligné.
  const crit = who => instance.services.roomManager.getRoom('Crypte') && send(who, 'dice:roll', { formula: '40d20kh1', sender: 'Ada', visibility: 'private' });
  await crit(ada);
  await tv.waitForTimeout(2300);
  await expect(tv.locator('.moment')).toBeHidden();
  for (let i = 0; i < 8; i++) if ((await send(ada, 'dice:roll', { formula: '40d20kh1', sender: 'Ada' })).result.natural === 20) break;
  await expect(tv.locator('.moment.is-critical')).toContainText('Ada');
  await expect(tv.locator('.moment')).toBeHidden({ timeout: 6000 });

  const { hp } = instance.services.roomManager.getRoom('Crypte').characters.find(c => c.slot === slot);
  await send(pc, 'char:update_vitals', { slot, hpChange: -hp });
  await expect(tv.locator('.moment.is-fall')).toContainText('Ada');
  await expect(ada.locator('.moment.is-fall')).toBeVisible();
  await expect(pc.locator('.moment')).toBeHidden();
  expect(problems).toEqual([]);
});

test('le MJ dépose une image, la règle sur la carte ; au téléphone, un bouton fait de même', async ({ browser }) => {
  test.setTimeout(75000);
  const { pc, ada, phone, tv, problems } = await tableOf(browser);
  const buffer = await picture();
  await pc.bringToFront();
  const seen = page => page.evaluate(() => (tacticalMapState.images || []).map(({ x, y, w, h, rotation }) => ({ x, y, w, h, rotation })));
  const onScreen = point => pc.evaluate(({ x, y }) => { const r = mapCanvas.getBoundingClientRect(); return { x: r.left + mapCamera.x + x * mapCamera.zoom, y: r.top + mapCamera.y + y * mapCamera.zoom }; }, point);
  const canvas = await pc.locator('#tactical-map-canvas').boundingBox();
  await pc.evaluate(() => { mapCamera.x = 0; mapCamera.y = 0; mapCamera.zoom = 1; });
  // Dépôt d'un vrai fichier, à un endroit précis de la carte.
  const transfer = await pc.evaluateHandle(bytes => {
    const data = new DataTransfer();
    data.items.add(new File([Uint8Array.from(atob(bytes), c => c.charCodeAt(0))], 'autel.png', { type: 'image/png' }));
    return data;
  }, buffer.toString('base64'));
  const spot = { clientX: canvas.x + 520, clientY: canvas.y + 420 };
  await pc.dispatchEvent('#tactical-map-canvas', 'dragover', { dataTransfer: transfer, ...spot });
  await expect(pc.locator('.map-frame')).toHaveClass(/is-dropping/);
  await pc.dispatchEvent('#tactical-map-canvas', 'drop', { dataTransfer: transfer, ...spot });
  const bar = pc.getByRole('toolbar', { name: 'Image autel' });
  await expect(bar).toBeVisible();
  expect(await seen(pc)).toEqual([{ x: 520, y: 420, w: 200, h: 100, rotation: 0 }]);
  await expect.poll(() => seen(tv)).toEqual(await seen(pc));
  // Vraiment dessinée : sa couleur est à l'écran.
  await expect.poll(() => pc.evaluate(() => { const r = Math.min(devicePixelRatio, 2), [red, green, blue] = mapCtx.getImageData((565 + mapCamera.x) * r, (435 + mapCamera.y) * r, 1, 1).data; return red > 140 && green < 90 && blue < 90; })).toBe(true);

  const drag = async (from, to) => { const a = await onScreen(from), b = await onScreen(to); await pc.mouse.move(a.x, a.y); await pc.mouse.down(); await pc.mouse.move((a.x + b.x) / 2, (a.y + b.y) / 2); await pc.mouse.move(b.x, b.y); await pc.mouse.up(); };
  await drag({ x: 560, y: 440 }, { x: 660, y: 490 });
  await expect.poll(() => seen(ada)).toEqual([{ x: 620, y: 470, w: 200, h: 100, rotation: 0 }]);
  await drag({ x: 720, y: 520 }, { x: 820, y: 570 }); // coin : deux fois plus grand
  await expect.poll(() => seen(ada)).toEqual([{ x: 620, y: 470, w: 400, h: 200, rotation: 0 }]);
  await drag({ x: 620, y: 470 - 100 - 34 }, { x: 800, y: 470 }); // poignée ronde : un quart de tour
  await expect.poll(() => seen(ada)).toEqual([{ x: 620, y: 470, w: 400, h: 200, rotation: 90 }]);

  await bar.getByRole('button', { name: 'Cacher aux joueurs' }).click();
  await expect.poll(() => seen(ada)).toEqual([]);
  await expect.poll(() => seen(tv)).toEqual([]);
  expect(await seen(pc)).toHaveLength(1);
  await bar.getByRole('button', { name: 'Montrer aux joueurs' }).click();
  await expect.poll(() => seen(ada)).toHaveLength(1);
  // Un clic ailleurs la quitte ; un joueur ne peut rien en faire.
  await bar.getByRole('button', { name: 'Terminer' }).click();
  await expect(bar).toBeHidden();
  await ada.evaluate(() => mapImages.press(620, 470));
  await expect(ada.locator('.image-bar')).toBeHidden();
  const inside = await onScreen({ x: 620, y: 470 });
  await pc.mouse.click(inside.x, inside.y);
  await pc.keyboard.press('Delete');
  await expect.poll(() => seen(ada)).toEqual([]);

  // Au téléphone : le bouton, puis le doigt et la barre.
  await phone.locator('#nav-tab-lead').tap();
  await phone.getByRole('button', { name: 'Scènes', exact: true }).tap();
  const chooser = phone.waitForEvent('filechooser');
  await phone.getByRole('button', { name: 'Ajouter une image' }).tap();
  await (await chooser).setFiles({ name: 'statue.png', mimeType: 'image/png', buffer });
  const small = phone.getByRole('toolbar', { name: 'Image statue' });
  await expect(small).toBeVisible();
  const [before] = await seen(phone);
  await small.getByRole('button', { name: 'Agrandir l’image' }).tap();
  await small.getByRole('button', { name: 'Pivoter' }).tap();
  await expect.poll(async () => (await seen(phone))[0].rotation).toBe(15);
  expect((await seen(phone))[0].w).toBeGreaterThan(before.w);
  // Glisser au doigt.
  const touch = await phone.context().newCDPSession(phone);
  const at = await phone.evaluate(() => { const i = tacticalMapState.images[0], r = mapCanvas.getBoundingClientRect(); return { x: r.left + mapCamera.x + i.x * mapCamera.zoom, y: r.top + mapCamera.y + i.y * mapCamera.zoom }; });
  const finger = (type, dx) => touch.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x: at.x + dx, y: at.y }] });
  await finger('touchStart', 0);
  for (const dx of [15, 30, 45, 60]) await finger('touchMove', dx);
  await finger('touchEnd');
  await expect.poll(async () => (await seen(phone))[0].x).toBeGreaterThan(before.x + 20);
  // Un clic, pas un appui : après un glissement simulé, Chrome perd parfois l'appui suivant sur une machine lente, même sur une page vide.
  await small.getByRole('button', { name: 'Supprimer' }).click();
  await expect.poll(() => seen(phone)).toEqual([]);
  expect(problems).toEqual([]);
});
