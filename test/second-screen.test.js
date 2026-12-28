'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { io } = require('socket.io-client');
const { call, ok, refused, table, settle } = require('./support/table');
const follow = require('./support/follow');

async function open(t, gm, cookie, data = {}) {
  const socket = io(gm.url, { extraHeaders: { Cookie: cookie }, transports: ['websocket'], reconnection: false });
  t.after(() => socket.disconnect());
  socket.received = [];
  socket.view = follow(socket);
  socket.onAny((event, payload) => socket.received.push({ event, payload }));
  await new Promise((resolve, reject) => { socket.once('connect', resolve); socket.once('connect_error', reject); });
  await ok(socket, 'room:join', { roomId: 'table', username: 'MJ', ...data });
  return socket;
}
/** Téléphone lié au MJ, comme après la lecture du QR code. */
async function phoneOf(t, { app, gm }) {
  const token = await app.services.sessions.issue(app.services.sessions.fromRequest({ headers: { cookie: gm.cookie } }), { device: 'iPhone', linked: true });
  return open(t, gm, `vtt_session=${token}`);
}
const seen = socket => JSON.stringify(socket.received);

test('secrets gardés sur le téléphone : le PC n’en reçoit plus aucun', async t => {
  const set = await table(t), { gm, ada, room } = set;
  await ok(gm, 'chat:clear');
  await refused(gm, 'device:secrets', { onPhone: true }); // aucun téléphone : rien ne serait plus lisible nulle part
  const phone = await phoneOf(t, set);
  const { note } = await ok(gm, 'note:add', { note: { x: 10, y: 10, text: 'SECRET-note' } });
  const { page } = await ok(gm, 'journal:save', { fields: { title: 'Page ouverte', body: 'Texte', gmNotes: 'SECRET-journal', rights: { default: 'read', members: {} } } });
  const { page: reserved } = await ok(gm, 'journal:save', { fields: { title: 'SECRET-titre', body: 'SECRET-page' } });
  const { prop } = await ok(gm, 'prop:add', { propData: { name: 'Coffre', x: 50, y: 50, secretNotes: 'SECRET-objet' } });
  await ok(ada, 'chat:message', { text: 'SECRET-avant', whisperTo: 'mj' });
  const { npc } = await ok(gm, 'npc:save', { fields: { name: 'SECRET-pnj' } });
  const { template } = await ok(gm, 'sheet:save_template', { create: true, template: { name: 'Maison', sections: [{ name: '', fields: [{ key: 'maudit', label: 'Maudit', type: 'text', secret: true }] }] } });
  const target = { slot: room.characters[0].slot };
  await ok(gm, 'sheet:assign', { target, templateId: template.id });
  await ok(gm, 'sheet:set', { target, changes: { maudit: 'SECRET-champ' } });

  await refused(ada, 'device:secrets', { onPhone: true });
  await ok(phone, 'device:secrets', { onPhone: true });
  await settle(gm, phone);
  assert.equal(gm.view.state.secrets.onPhone, true);
  assert.deepEqual([phone.view.state.secrets.onPhone, phone.view.state.secrets.linked], [true, true]);

  // Tout ce que l'ordinateur reçoit à partir d'ici
  gm.received.length = 0;
  const pc = await open(t, gm, gm.cookie); // page rechargée
  await ok(ada, 'chat:message', { text: 'SECRET-message', whisperTo: 'mj' });
  await ok(ada, 'chat:message', { text: 'public' });
  for (const visibility of ['private', 'blind']) await ok(ada, 'dice:roll', { formula: '1d20', visibility, label: `SECRET-${visibility}` });
  await ok(ada, 'dice:roll', { formula: '1d20', label: 'jet-public' });
  const own = await ok(gm, 'dice:roll', { formula: '1d20', visibility: 'private', label: 'SECRET-mj' });
  await ok(phone, 'image:show', { url: await image(set), title: 'SECRET-image', to: [room.access && (await ok(gm, 'room:members:list')).members.find(m => m.name === 'Ada').memberId] });
  await ok(gm, 'char:update_vitals', { slot: target.slot, hpChange: -1 });
  await ok(phone, 'note:update', { noteId: note.id, fields: { text: 'SECRET-corrigée' } });
  await settle(gm, pc, phone, ada);
  const answers = [own];
  for (const socket of [gm, pc]) {
    for (const [event, data] of [['chat:history', {}], ['history:list', {}], ['map:get_state', {}], ['scene:list', {}], ['journal:read', { pageId: page.id }], ['journal:read', { pageId: reserved.id }]]) answers.push(await call(socket, event, data));
    socket.emit('campaign:sync', {}); // l'état complet, renvoyé sans accusé de réception
    await settle(socket);
    assert.doesNotMatch(seen(socket), /SECRET/);
    assert.match(seen(socket), /jet-public/);
    assert.doesNotMatch(JSON.stringify(socket.view.state), /SECRET/);
  }
  assert.doesNotMatch(JSON.stringify(answers), /SECRET/);
  // Le téléphone, lui, a tout.
  for (const secret of ['SECRET-message', 'SECRET-private', 'SECRET-blind', 'SECRET-mj', 'SECRET-corrigée', 'SECRET-titre', 'SECRET-image', 'SECRET-pnj', 'SECRET-champ']) assert.match(seen(phone), new RegExp(secret));
  assert.match(JSON.stringify(await ok(phone, 'chat:history')), /SECRET-avant/);

  // L'ordinateur ne peut pas écraser ce qu'il ne voit pas.
  await ok(gm, 'journal:save', { pageId: page.id, rev: page.rev, fields: { body: 'Nouveau', gmNotes: '' } });
  assert.equal((await ok(phone, 'journal:read', { pageId: page.id })).page.gmNotes, 'SECRET-journal');
  await ok(gm, 'prop:update', { propId: prop.id, updates: { name: 'Grand coffre', secretNotes: '' } });
  assert.equal(room.map.props.find(p => p.id === prop.id).secretNotes, 'SECRET-objet');
  await refused(gm, 'note:remove', { noteId: note.id });
  await refused(gm, 'sheet:set', { target, changes: { maudit: '' } });
  for (const event of ['npc:save', 'npc:duplicate', 'npc:delete', 'npc:place']) await refused(gm, event, { npcId: npc.id, x: 0, y: 0 });
  await refused(gm, 'note:update', { noteId: note.id, fields: { text: 'x' } });

  // L'ordinateur peut toujours tout reprendre, même téléphone éteint.
  phone.disconnect();
  await ok(gm, 'device:secrets', { onPhone: false });
  await settle(gm);
  assert.match(JSON.stringify(gm.view.state), /SECRET-corrigée/);
  assert.match(JSON.stringify(await ok(gm, 'chat:history')), /SECRET-message/);
});
async function image({ gm, app }) {
  const form = new FormData();
  const png = await require('sharp')({ create: { width: 4, height: 4, channels: 3, background: '#fff' } }).png().toBuffer();
  form.append('file', new Blob([png], { type: 'image/png' }), 'a.png');
  const response = await fetch(`${gm.url}/api/upload?roomId=table`, { method: 'POST', headers: { Cookie: gm.cookie }, body: form });
  const body = await response.json();
  assert.ok(body.success, JSON.stringify(body));
  return Object.values(app.services.roomManager.getRoom('table').assets).length && (body.imageUrl || body.url);
}

test('PV ajustés par pas : deux appareils s’additionnent, dans les bornes', async t => {
  const set = await table(t), { gm, ada } = set, phone = await phoneOf(t, set);
  const { token } = await ok(gm, 'map:add_token', { token: { name: 'Orc', x: 100, y: 100, hp: 15, maxHp: 15 } });
  await Promise.all([ok(gm, 'map:adjust_hp', { tokenId: token.id, change: -5 }), ok(phone, 'map:adjust_hp', { tokenId: token.id, change: -5 })]);
  await settle(gm);
  const hp = () => gm.view.state.map.tokens.find(t => t.id === token.id).hp;
  assert.equal(hp(), 5);
  await ok(phone, 'map:adjust_hp', { tokenId: token.id, change: -50 });
  await settle(gm);
  assert.equal(hp(), 0);
  await ok(phone, 'map:adjust_hp', { tokenId: token.id, change: 99 });
  await settle(gm);
  assert.equal(hp(), 15);
  await refused(ada, 'map:adjust_hp', { tokenId: token.id, change: -1 });
  for (const change of [null, 0.5, 1e6, 'a']) await refused(gm, 'map:adjust_hp', { tokenId: token.id, change });
  await refused(gm, 'map:adjust_hp', { tokenId: set.hero.id, change: -1 }); // un héros passe par sa fiche
});

test('écran de table : vue du PC, suivi d’un pion, jamais un pion caché', async t => {
  const set = await table(t), { gm, ada, hero } = set, phone = await phoneOf(t, set);
  const screen = await open(t, gm, gm.cookie, { view: 'screen' });
  const asked = new Promise(resolve => gm.once('screen:view_request', resolve));
  await ok(phone, 'screen:frame', { fromComputer: true });
  await asked;
  assert.ok(!phone.received.some(r => r.event === 'screen:view_request'));
  await ok(phone, 'screen:frame', { follow: hero.id });
  await ok(phone, 'screen:frame', { follow: 'turn' });
  const { token: ghost } = await ok(gm, 'map:add_token', { token: { name: 'Spectre', x: 100, y: 100, visibleTo: [] } });
  await ok(gm, 'map:update_token', { tokenId: ghost.id, fields: { visibleTo: [] } });
  await refused(phone, 'screen:frame', { follow: ghost.id });
  await refused(ada, 'screen:frame', { follow: hero.id });
  await settle(phone, ada);
  assert.deepEqual(screen.received.filter(r => r.event === 'screen:framed').map(r => r.payload.frame.follow), [hero.id, 'turn']);
  assert.ok(!ada.received.some(r => r.event === 'screen:framed'));
  gm.disconnect();
  await new Promise(resolve => setTimeout(resolve, 100));
  await refused(phone, 'screen:frame', { fromComputer: true });
});

test('téléphone retiré : l’ordinateur l’apprend, mais les secrets restent masqués', async t => {
  const set = await table(t), { gm, room, app } = set, { sessions } = app.services;
  const phone = await phoneOf(t, set);
  await ok(phone, 'device:secrets', { onPhone: true });
  await settle(gm, phone);
  assert.deepEqual(gm.view.state.secrets, { onPhone: true, linked: false, phone: true });
  const headers = { Cookie: gm.cookie };
  const { devices } = await (await fetch(`${gm.url}/api/session/devices`, { headers })).json();
  const { status } = await fetch(`${gm.url}/api/session/devices/${devices.find(device => device.linked).id}`, { method: 'DELETE', headers });
  assert.equal(status, 200);
  await settle(gm);
  assert.deepEqual(gm.view.state.secrets, { onPhone: true, linked: false, phone: false });
  assert.ok(Object.values(room.access.members).some(member => member.secretsOnPhone), 'rien ne se réaffiche seul');
  assert.equal(sessions.devices(Object.keys(room.access.members)[0]).some(device => device.linked), false);
});
