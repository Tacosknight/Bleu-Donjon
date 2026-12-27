'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { ok, refused, table, settle } = require('./support/table');

const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==', 'base64');
async function upload(gm, name) {
  const form = new FormData();
  form.append('file', new Blob([PNG], { type: 'image/png' }), 'a.png');
  return (await (await fetch(`${gm.url}/api/upload?${new URLSearchParams({ roomId: 'table', name })}`, { method: 'POST', headers: { Cookie: gm.cookie }, body: form })).json()).url;
}
const status = async (user, url) => (await fetch(user.url + url, { headers: { Cookie: user.cookie } })).status;
const imagesOf = user => user.view.state.map.images;

test('une image posée se voit à la table ; cachée, ni elle ni son fichier ne sont transmis', async t => {
  const { gm, ada, room } = await table(t);
  const url = await upload(gm, 'x.png');
  const { imageId } = await ok(gm, 'image:add', { image: { imageUrl: url, name: 'SECRET autel du traître', x: 260, y: 200, w: 120, h: 80 } });
  await settle(gm, ada);
  assert.deepEqual(imagesOf(ada), [{ id: imageId, imageUrl: url, x: 260, y: 200, w: 120, h: 80, rotation: 0 }]);
  assert.equal(await status(ada, url), 200);
  assert.doesNotMatch(JSON.stringify(ada.received), /SECRET/);

  await ok(gm, 'image:update', { imageId, fields: { x: 300, w: 240, h: 160, rotation: 45 } });
  await settle(ada);
  assert.deepEqual([imagesOf(ada)[0].x, imagesOf(ada)[0].w, imagesOf(ada)[0].rotation], [300, 240, 45]);
  await ok(gm, 'image:update', { imageId, fields: { hidden: true } });
  await settle(gm, ada);
  assert.deepEqual([imagesOf(ada), imagesOf(gm)[0].hidden, await status(ada, url)], [[], true, 404]);
  // Déplacer une image cachée ne dit rien aux joueurs.
  const before = ada.received.length;
  await ok(gm, 'image:update', { imageId, fields: { x: 310 } });
  await settle(ada);
  assert.equal(ada.received.length, before);

  await ok(gm, 'image:remove', { imageId });
  await ok(gm, 'map:undo');
  await settle(gm);
  assert.deepEqual([imagesOf(gm).length, imagesOf(gm)[0].x, room.map.images[0].name], [1, 310, 'SECRET autel du traître']);
});

test('une image hors de vue n’est pas transmise ; un héros debout au milieu d’une grande image la voit', async t => {
  const { gm, ada } = await table(t);
  const url = await upload(gm, 'x.png');
  await ok(gm, 'map:set_lighting_mode', { mode: 'night' });
  await ok(gm, 'image:add', { image: { imageUrl: url, x: 3000, y: 3000, w: 100, h: 100 } });
  await settle(ada);
  assert.deepEqual(imagesOf(ada), []);
  await ok(gm, 'image:add', { image: { imageUrl: url, x: 1000, y: 1000, w: 8000, h: 8000 } });
  await settle(ada);
  assert.equal(imagesOf(ada).length, 1);
});

test('seul le MJ pose des images, avec des valeurs et une adresse valables', async t => {
  const { gm, ada } = await table(t);
  const url = await upload(gm, 'x.png'), good = { imageUrl: url, x: 0, y: 0, w: 50, h: 50 };
  await refused(ada, 'image:add', { image: good });
  for (const wrong of [{ imageUrl: 'https://exemple.org/a.png' }, { imageUrl: url.replace(/[0-9a-f]{8}/, '00000000') }, { imageUrl: null }, { w: 0 }, { w: 1e9 }, { x: NaN }, { x: '5' }, { rotation: 400 }, { hidden: 'oui' }, { autre: 1 }, { h: undefined }]) await refused(gm, 'image:add', { image: { ...good, ...wrong } });
  const { imageId } = await ok(gm, 'image:add', { image: good });
  for (const [event, data] of [['image:update', { imageId, fields: { x: 5 } }], ['image:remove', { imageId }]]) await refused(ada, event, data);
  await refused(gm, 'image:update', { imageId, fields: { imageUrl: 'x' } });
  await refused(gm, 'image:update', { imageId: 'inconnue', fields: {} });
});

test('les images suivent la copie de scène, l’archive et le recadrage du fond', async t => {
  const { app, gm, room } = await table(t);
  const url = await upload(gm, 'x.png');
  await ok(gm, 'image:add', { image: { imageUrl: url, x: 100, y: 100, w: 50, h: 40, hidden: true } });
  const sceneId = room.activeSceneId;
  const { result } = await ok(gm, 'scene:duplicate', { sceneId });
  const copy = room.scenes.find(s => s.id === result.id).images[0];
  assert.notEqual(copy.id, room.map.images[0].id);
  assert.deepEqual([copy.w, copy.hidden], [50, true]);
  await ok(gm, 'scene:configure', { sceneId, background: { x: 0, y: 0, scale: 2 }, moveContent: true });
  assert.deepEqual([room.map.images[0].x, room.map.images[0].w, room.map.images[0].h], [200, 100, 80]);
  const archive = Buffer.from(await (await fetch(`${gm.url}/api/campaigns/archive?roomId=table`, { headers: { Cookie: gm.cookie } })).arrayBuffer());
  const form = new FormData(); form.append('file', new Blob([archive]), 'a.zip');
  assert.equal((await (await fetch(`${gm.url}/api/campaigns/import?name=Copie`, { method: 'POST', headers: { Cookie: gm.cookie }, body: form })).json()).missing, 0);
  const moved = app.services.roomManager.getRoom('Copie').scenes[0].images[0];
  assert.match(moved.imageUrl, /roomId=Copie$/);
  assert.equal(moved.hidden, true);
});
