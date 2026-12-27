'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const sharp = require('sharp');
const { table, ok, refused, call, settle } = require('./support/table');

const upload = async (socket, color) => {
  const body = new FormData();
  body.append('file', new Blob([await sharp({ create: { width: 8, height: 8, channels: 3, background: color } }).png().toBuffer()]), 'x.png');
  return (await (await fetch(`${socket.url}/api/upload?roomId=table&name=x.png`, { method: 'POST', headers: { Cookie: socket.cookie }, body })).json()).url;
};
const status = async (socket, url) => (await fetch(socket.url + url, { headers: { Cookie: socket.cookie } })).status;
const idsOf = async gm => Object.fromEntries((await ok(gm, 'room:members:list')).members.map(m => [m.name, m.memberId]));
const titles = socket => socket.view.state.journal.map(page => page.title);
const heard = (socket, text) => JSON.stringify([socket.received, socket.view.state]).includes(text);

test('un document destiné à un joueur reste invisible aux autres', async t => {
  const { gm, ada, bob } = await table(t);
  const { Ada } = await idsOf(gm);
  const image = await upload(gm, '#aa0000');
  const { page } = await ok(gm, 'journal:save', { fields: { title: 'Lettre pour Ada', body: 'SECRET-LETTRE', image, gmNotes: 'SECRET-MJ', rights: { default: 'none', members: { [Ada]: 'read' } } } });
  await settle(ada, bob);
  assert.deepEqual([titles(ada), titles(bob)], [['Lettre pour Ada'], []]);
  const { page: read } = await ok(ada, 'journal:read', { pageId: page.id });
  assert.deepEqual([read.body, read.right, read.rights, read.gmNotes], ['SECRET-LETTRE', 'read', undefined, undefined]);
  assert.equal(await status(ada, image), 200);

  // Bob : ni titre, ni texte, ni image, ni le moindre signe que la page existe.
  assert.equal((await call(bob, 'journal:read', { pageId: page.id })).error, (await call(bob, 'journal:read', { pageId: 'page_inconnue' })).error);
  await refused(bob, 'journal:save', { pageId: page.id, rev: 1, fields: { body: 'x' } });
  assert.equal(await status(bob, image), 404);
  for (const text of ['Lettre pour Ada', 'SECRET-LETTRE', page.id]) assert.ok(!heard(bob, text), text);
  for (const socket of [ada, bob]) assert.ok(!heard(socket, 'SECRET-MJ'));
  await refused(ada, 'journal:save', { pageId: page.id, rev: 1, fields: { body: 'x' } });

  // Droit retiré : la page disparaît aussitôt chez Ada.
  await ok(gm, 'journal:save', { pageId: page.id, rev: 1, fields: { rights: { default: 'none', members: {} } } });
  await settle(ada);
  assert.deepEqual(titles(ada), []);
  assert.equal(await status(ada, image), 404);
});

test('écrire à plusieurs : droits, conflit, pages des joueurs', async t => {
  const { gm, ada, bob } = await table(t);
  const { page } = await ok(gm, 'journal:save', { fields: { title: 'Notes de groupe', rights: { default: 'write', members: {} } } });
  const { page: second } = await ok(ada, 'journal:save', { pageId: page.id, rev: 1, fields: { body: 'Ada écrit' } });
  assert.equal(second.rev, 2);
  const late = await call(bob, 'journal:save', { pageId: page.id, rev: 1, fields: { body: 'Bob écrase' } });
  assert.deepEqual([late.success, late.stale], [false, true]);
  assert.equal((await ok(gm, 'journal:read', { pageId: page.id })).page.body, 'Ada écrit');
  // Un joueur ne touche ni aux droits, ni aux notes du MJ, ni aux liens.
  const { page: third } = await ok(bob, 'journal:save', { pageId: page.id, rev: 2, fields: { rights: { default: 'none' }, gmNotes: 'x', links: [] } });
  assert.equal(third.right, 'write');
  await settle(ada);
  assert.deepEqual(titles(ada), ['Notes de groupe']);

  const { page: diary } = await ok(ada, 'journal:save', { fields: { title: 'Carnet d’Ada' } });
  await settle(bob, gm);
  assert.deepEqual([titles(bob), titles(gm)], [['Notes de groupe'], ['Notes de groupe', 'Carnet d’Ada']]);
  await refused(ada, 'journal:delete', { pageId: diary.id });
  await refused(ada, 'journal:save', { fields: { title: '' } });
  await refused(ada, 'journal:save', { fields: { title: 'x', body: 'x'.repeat(40001) } });
  // Un joueur place une image qu'il vient d'envoyer, pas celle dont il a deviné l'adresse.
  const [hers, secret] = [await upload(ada, '#00aa00'), await upload(gm, '#0000aa')];
  assert.equal(await status(ada, hers), 200);
  await ok(ada, 'journal:save', { pageId: diary.id, rev: 1, fields: { image: hers } });
  await refused(ada, 'journal:save', { pageId: diary.id, rev: 2, fields: { image: secret } });
  await ok(gm, 'journal:delete', { pageId: diary.id });
});

test('observateur, écran de table, participant retiré', async t => {
  const { gm, ada, bob } = await table(t);
  const { Ada, Bob } = await idsOf(gm);
  const { page } = await ok(gm, 'journal:save', { fields: { title: 'Règles', rights: { default: 'write', members: {} } } });
  const { page: letter } = await ok(gm, 'journal:save', { fields: { title: 'Lettre', rights: { default: 'none', members: { [Ada]: 'read' } } } });
  await ok(gm, 'room:set_role', { memberId: Bob, as: 'observer' });
  assert.equal((await ok(bob, 'journal:read', { pageId: page.id })).page.right, 'read');
  await refused(bob, 'journal:save', { fields: { title: 'x' } });
  await ok(gm, 'room:set_role', { memberId: Bob, as: 'screen' });
  await refused(bob, 'journal:read', { pageId: page.id });
  await settle(gm);
  assert.equal(bob.view.state.journal, undefined);

  await ok(gm, 'room:revoke', { memberId: Ada });
  const { code } = await ok(gm, 'room:invite');
  await ok(ada, 'room:join', { roomId: 'table', username: 'Ada', invitationCode: code });
  await refused(ada, 'journal:read', { pageId: letter.id });
});

test('liens entre pages et pions : un joueur ne voit que ceux des pions visibles', async t => {
  const { gm, ada, room, hero } = await table(t);
  const place = async (name, x) => (await ok(gm, 'map:add_token', { token: { name, x, y: 200 } })).token.id;
  const [near, hidden] = [await place('Garde', 300), await place('Espion', 350)];
  await ok(gm, 'map:update_token', { tokenId: hidden, fields: { visibleTo: [] } });
  const links = [near, hidden, hero.id].map(tokenId => ({ sceneId: room.activeSceneId, tokenId }));
  const { page } = await ok(gm, 'journal:save', { fields: { title: 'La garde', links, rights: { default: 'read', members: {} } } });
  assert.deepEqual(page.links.map(l => l.name), ['Garde', 'Espion', hero.name]);
  await settle(ada);
  assert.deepEqual(ada.view.state.journal[0].tokenIds, [near, hero.id]);
  assert.equal((await ok(ada, 'journal:read', { pageId: page.id })).page.links, undefined);
  await refused(gm, 'journal:save', { pageId: page.id, rev: 1, fields: { links: [{ sceneId: 'x', tokenId: 'y' }] } });
});

test('un pion réservé n’existe que pour les joueurs choisis', async t => {
  const { gm, ada, bob, room } = await table(t);
  const { Ada, Bob } = await idsOf(gm);
  const bobs = room.characters.find(c => c.name === 'Bob');
  await ok(gm, 'map:spawn_player_token', { slot: bobs.slot, x: 250, y: 200 });
  const image = await upload(gm, '#123123');
  const { token } = await ok(gm, 'map:add_token', { token: { name: 'Fantôme', x: 300, y: 250, imageUrl: image } });
  const sees = socket => socket.view.state.map.tokens.some(t => t.id === token.id);
  await settle(ada, bob);
  assert.deepEqual([sees(ada), sees(bob)], [true, true]);
  const { token: updated } = await ok(gm, 'map:update_token', { tokenId: token.id, fields: { visibleTo: [Ada] } });
  assert.deepEqual(updated.visibleTo, [Ada]);
  await settle(ada, bob);
  assert.deepEqual([sees(ada), sees(bob)], [true, false]);
  assert.deepEqual([await status(ada, image), await status(bob, image)], [200, 404]);
  assert.ok(!JSON.stringify(ada.view.state).includes('visibleTo'));
  // Ni déplacement, ni initiative ne le trahissent.
  bob.received.length = 0;
  await ok(gm, 'map:move_token', { tokenId: token.id, x: 320, y: 250, operationId: 'op-1' });
  gm.emit('map:drag_token', { tokenId: token.id, x: 330, y: 250 });
  await ok(gm, 'turn:roll_initiative');
  await settle(ada, bob);
  for (const text of ['Fantôme', token.id]) assert.ok(!heard(bob, text), text);
  await refused(gm, 'map:update_token', { tokenId: token.id, fields: { visibleTo: ['x'] } });
  await ok(gm, 'map:update_token', { tokenId: token.id, fields: { visibleTo: null } });
  // Le seul joueur choisi s'en va : le pion ne devient pas visible de tous.
  await ok(gm, 'map:update_token', { tokenId: token.id, fields: { visibleTo: [Bob] } });
  await ok(gm, 'room:revoke', { memberId: Bob });
  await settle(ada);
  assert.equal(sees(ada), false);
});

test('image montrée à tous, ou à quelques-uns, puis retirée', async t => {
  const { gm, ada, bob } = await table(t);
  const { Ada, Bob } = await idsOf(gm);
  const image = await upload(gm, '#abcabc');
  const shown = socket => socket.view.state.shown?.url || null;
  assert.equal(await status(ada, image), 404);
  await refused(ada, 'image:show', { url: image });
  await ok(gm, 'image:show', { url: image, title: 'Le portrait' });
  await settle(ada, bob);
  assert.deepEqual([shown(ada), shown(bob)], [image, image]);
  assert.equal(await status(bob, image), 200);
  await refused(gm, 'images:delete', { ids: [image.match(/[0-9a-f-]{36}/)[0]] });

  await ok(gm, 'image:show', { url: image, title: 'Le portrait', to: [Ada] });
  await settle(ada, bob);
  assert.deepEqual([shown(ada), shown(bob), await status(bob, image)], [image, null, 404]);
  assert.ok(!JSON.stringify(ada.view.state.shown).includes(Ada));
  await ok(gm, 'room:set_role', { memberId: Bob, as: 'screen' });
  await ok(gm, 'image:show', { url: image, title: '', to: [Ada, Bob] });
  await settle(gm, ada);
  assert.equal(shown(bob), null, 'jamais sur l’écran de table si elle est réservée');
  await ok(gm, 'image:show', { url: image });
  await settle(gm, ada);
  assert.equal(shown(bob), image);
  await ok(gm, 'image:hide');
  await settle(gm, ada);
  assert.deepEqual([shown(ada), shown(bob), await status(ada, image)], [null, null, 404]);
  await refused(gm, 'image:show', { url: 'https://ailleurs.example/x.png' });
});

test('journal dans les sauvegardes et l’archive, sans droits individuels exportés', async t => {
  const { gm, ada, app } = await table(t);
  const { Ada } = await idsOf(gm);
  const { page } = await ok(gm, 'journal:save', { fields: { title: 'Lettre', body: 'avant', rights: { default: 'none', members: { [Ada]: 'read' } } } });
  const { result: saved } = await ok(gm, 'room:snapshot:create', { name: 'Avant' });
  await ok(gm, 'journal:save', { pageId: page.id, rev: 1, fields: { body: 'après' } });
  await ok(gm, 'room:snapshot:restore', { snapshotId: saved.id });
  assert.equal((await ok(ada, 'journal:read', { pageId: page.id })).page.body, 'avant');
  const archive = Buffer.from(await (await fetch(`${gm.url}/api/campaigns/archive?roomId=table`, { headers: { Cookie: gm.cookie } })).arrayBuffer());
  const body = new FormData();
  body.append('file', new Blob([archive]), 'x.zip');
  assert.equal((await (await fetch(`${gm.url}/api/campaigns/import?name=copie`, { method: 'POST', headers: { Cookie: gm.cookie }, body })).json()).success, true);
  const [copy] = app.services.roomManager.getRoom('copie').journal.pages;
  assert.deepEqual([copy.title, copy.rights], ['Lettre', { default: 'none', members: {} }]);
});
