'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { io } = require('socket.io-client');
const { call, ok, refused, table, settle } = require('./support/table');
const follow = require('./support/follow');
const { MAX_PLAYERS, repairSlots } = require('../src/rules/party');

const HERO = { raceId: 'humain', classId: 'guerrier', attributes: { force: 18, dexterite: 18, intelligence: 8, charisme: 8 } };

/** Un participant de plus ; `cookie` rouvre une fenêtre du même navigateur. */
async function guest(t, { gm, room }, { role = 'player', name = role, cookie, view } = {}) {
  if (!cookie) {
    const response = await fetch(`${gm.url}/api/session`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' });
    cookie = response.headers.get('set-cookie').split(';')[0];
  }
  const socket = Object.assign(io(gm.url, { extraHeaders: { Cookie: cookie }, transports: ['websocket'], reconnection: false }), { cookie, url: gm.url, received: [] });
  t.after(() => socket.disconnect());
  socket.view = follow(socket);
  socket.onAny((event, payload) => socket.received.push({ event, payload }));
  await new Promise((resolve, reject) => { socket.once('connect', resolve); socket.once('connect_error', reject); });
  const code = cookie === gm.cookie ? undefined : (await ok(gm, 'room:invite', { as: role })).code;
  socket.joined = await call(socket, 'room:join', { roomId: room.id, username: name, invitationCode: code, view });
  return socket;
}
const members = async gm => Object.fromEntries((await ok(gm, 'room:members:list')).members.map(m => [m.name, m]));

test('l’écran de table ne reçoit ni note, ni pion caché, ni message', async t => {
  const session = await table(t);
  const { gm, ada, room } = session;
  const secrets = ['SECRET_NOTE', 'SECRET_CACHE', 'SECRET_LOIN', 'SECRET_CHAT', 'SECRET_CHUCHOTE', 'SECRET_DE', 'SECRET_INDICE', 'SECRET_PIEGE', 'SECRET_SAC'];
  const tv = await guest(t, session, { role: 'screen', view: 'screen' });
  const window = await guest(t, session, { cookie: gm.cookie, view: 'screen' }); // le MJ sur son propre ordinateur
  assert.equal(tv.joined.user.role, 'screen');
  assert.equal(window.joined.user.role, 'screen');

  await ok(gm, 'map:update_settings', { fogEnabled: true });
  await ok(gm, 'map:add_wall', { wall: { x1: 900, y1: 0, x2: 900, y2: 3000, wallType: 'wall', blocksMovement: true, blocksLight: true } });
  await ok(gm, 'note:add', { note: { x: 210, y: 210, title: 'SECRET_NOTE', text: 'SECRET_NOTE' } });
  const { token: hidden } = await ok(gm, 'map:add_token', { token: { name: 'Espion', x: 260, y: 200, hp: 5, maxHp: 5 } });
  Object.assign(room.map.tokens.find(token => token.id === hidden.id), { hidden: true, name: 'SECRET_CACHE' });
  await ok(gm, 'map:add_token', { token: { name: 'SECRET_LOIN', x: 1100, y: 200, hp: 5, maxHp: 5 } });
  await ok(gm, 'map:add_token', { token: { name: 'Gobelin', x: 300, y: 200, hp: 5, maxHp: 5 } });
  await ok(gm, 'map:add_trap', { trap: { x: 320, y: 260, r: 20, name: 'SECRET_PIEGE', dc: 30 } });
  await ok(gm, 'investigation:add_clue', { clue: { title: 'SECRET_INDICE', content: 'SECRET_INDICE' } });
  await ok(gm, 'inv:add_item', { slot: 0, item: { name: 'SECRET_SAC' } });
  await ok(gm, 'chat:message', { text: 'SECRET_CHAT' });
  await ok(ada, 'chat:message', { text: 'SECRET_CHUCHOTE', whisperTo: 'mj' });
  await ok(gm, 'dice:roll', { formula: '1d20', label: 'SECRET_DE', visibility: 'private' });
  await ok(gm, 'room:snapshot:create', { name: 'avant' });
  const { result: [saved] } = await ok(gm, 'room:snapshot:list');
  await ok(gm, 'room:snapshot:restore', { snapshotId: saved.id });
  await settle(gm, ada);

  for (const screen of [tv, window]) {
    // Une question en retour garantit que tout est arrivé.
    const state = await call(screen, 'map:get_state');
    const everything = JSON.stringify([screen.joined, screen.received, state]);
    for (const secret of secrets) assert.ok(!everything.includes(secret), `${secret} reçu par l’écran`);
    for (const key of ['customConditions', 'ownerId', 'identityId']) assert.ok(!everything.includes(`"${key}"`), key);
    assert.deepEqual(screen.view.state.map.tokens.map(token => token.name).sort(), ['Ada', 'Gobelin']);
    assert.equal(screen.view.state.investigation, undefined);
    for (const [event, data] of [['chat:message', { text: 'x' }], ['chat:history'], ['dice:roll', { formula: '1d6' }], ['investigation:get'], ['map:move_token', { tokenId: session.hero.id, x: 1, y: 1 }], ['map:add_wall', { wall: {} }], ['room:members:list'], ['history:list'], ['char:create', { name: 'x', ...HERO }]]) await refused(screen, event, data);
  }
  // Tout invisible qu'il soit pour l'écran, le MJ garde ses secrets dans sa propre fenêtre.
  assert.ok(gm.view.state.map.tokens.some(token => token.name === 'SECRET_LOIN'));
});

test('l’écran voit par les yeux du groupe et suit le cadrage du MJ', async t => {
  const session = await table(t);
  const { gm, ada, room } = session;
  await ok(gm, 'map:update_settings', { fogEnabled: true });
  await ok(gm, 'map:add_wall', { wall: { x1: 900, y1: 0, x2: 900, y2: 3000, wallType: 'wall', blocksMovement: true, blocksLight: true } });
  await ok(gm, 'map:add_token', { token: { name: 'Près d’Ada', x: 300, y: 200, hp: 5, maxHp: 5 } });
  await ok(gm, 'map:add_token', { token: { name: 'Près de Bob', x: 1100, y: 200, hp: 5, maxHp: 5 } });
  await ok(gm, 'map:spawn_player_token', { slot: room.characters.find(c => c.name === 'Bob').slot, x: 1200, y: 200 });
  const tv = await guest(t, session, { role: 'screen', view: 'screen' });
  await settle(gm);
  const names = socket => socket.view.state.map.tokens.map(token => token.name).sort();
  assert.deepEqual(names(tv), ['Ada', 'Bob', 'Près de Bob', 'Près d’Ada']);
  assert.deepEqual(names(ada), ['Ada', 'Près d’Ada']);

  await refused(ada, 'screen:frame', { x: 0, y: 0, w: 10, h: 10 });
  await refused(gm, 'screen:frame', { x: 0, y: 0, w: 0, h: 10 });
  await refused(gm, 'screen:frame', { x: 'a', y: 0, w: 10, h: 10 });
  assert.equal((await ok(gm, 'screen:frame', { x: 100, y: 50, w: 800, h: 450 })).screens, 1);
  await call(tv, 'map:get_state');
  const { frame } = tv.received.findLast(m => m.event === 'screen:framed').payload;
  assert.deepEqual(frame, { sceneId: room.activeSceneId, x: 100, y: 50, w: 800, h: 450 });
  // Un écran rouvert retrouve le même cadrage.
  assert.deepEqual((await guest(t, session, { role: 'screen', view: 'screen', name: 'TV 2' })).joined.frame, frame);
});

test('un joueur ne peut pas ouvrir l’écran, et garde son invitation', async t => {
  const session = await table(t);
  const { gm, ada } = session;
  const { code } = await ok(gm, 'room:invite', { as: 'screen' });
  await refused(ada, 'room:join', { roomId: 'table', username: 'Ada', invitationCode: code, view: 'screen' });
  const response = await fetch(`${gm.url}/api/session`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' });
  const tv = await guest(t, session, { cookie: response.headers.get('set-cookie').split(';')[0], view: 'screen' });
  assert.equal(tv.joined.success, false, 'une invitation de joueur n’ouvre pas l’écran');
  await ok(tv, 'room:join', { roomId: 'table', username: 'Écran', view: 'player' });
});

test('un observateur regarde et écrit, sans agir', async t => {
  const session = await table(t);
  const { gm, ada, hero } = session;
  const eve = await guest(t, session, { role: 'observer', name: 'Ève' });
  assert.equal(eve.joined.user.role, 'observer');
  await ok(eve, 'chat:message', { text: 'bonsoir' });
  await ok(eve, 'chat:history');
  await ok(ada, 'chat:message', { text: 'pour toi', whisperTo: eve.joined.user.memberId });
  await settle(eve);
  assert.ok(eve.received.some(m => m.event === 'chat:broadcast' && m.payload.text === 'pour toi'));
  for (const [event, data] of [['dice:roll', { formula: '1d6' }], ['char:create', { name: 'Ève', ...HERO }], ['map:move_token', { tokenId: hero.id, x: 210, y: 200 }], ['map:toggle_torch', { tokenId: hero.id }], ['draw:stroke', { stroke: {} }], ['investigation:add_clue', { clue: { title: 'x' } }], ['note:add', { note: {} }]]) await refused(eve, event, data);
});

test('le co-MJ mène la partie, mais seul le propriétaire change les rôles', async t => {
  const session = await table(t);
  const { gm, ada, bob, room, hero } = session;
  const before = await members(gm);
  await refused(ada, 'room:set_role', { memberId: before.Ada.memberId, as: 'mj' });
  await ok(gm, 'room:set_role', { memberId: before.Bob.memberId, as: 'mj' });
  await settle(bob);
  assert.equal(bob.view.state.role, 'mj');
  assert.deepEqual(bob.view.state.ownSlots, [], 'son héros est rendu à la campagne');
  await ok(gm, 'note:add', { note: { x: 10, y: 10, title: 'Embuscade', text: 'Embuscade' } });
  await settle(bob, ada);
  assert.equal(bob.view.state.map.notes.length, 1);
  assert.ok(!JSON.stringify(ada.received).includes('Embuscade'));
  await ok(bob, 'map:move_token', { tokenId: hero.id, x: 600, y: 200 });
  await ok(ada, 'chat:message', { text: 'aux deux MJ', whisperTo: 'mj' });
  await settle(gm, bob);
  for (const master of [gm, bob]) assert.ok(master.received.some(m => m.payload?.text === 'aux deux MJ'));

  await ok(bob, 'room:invite', { as: 'player' });
  await refused(bob, 'room:invite', { as: 'mj' });
  await refused(bob, 'room:invite', { as: 'dieu' });
  await refused(bob, 'room:set_role', { memberId: before.Ada.memberId, as: 'observer' });
  await refused(bob, 'room:revoke', { memberId: before.MJ.memberId });
  await refused(gm, 'room:set_role', { memberId: before.MJ.memberId, as: 'player' });
  const second = await guest(t, session, { role: 'mj', name: 'Cléo' });
  await refused(bob, 'room:revoke', { memberId: second.joined.user.memberId });
  await ok(gm, 'room:revoke', { memberId: second.joined.user.memberId });

  // Redevenu joueur, il ne voit plus rien des secrets.
  await ok(gm, 'room:set_role', { memberId: before.Bob.memberId, as: 'player' });
  await settle(bob);
  assert.equal(bob.view.state.role, 'player');
  assert.ok(!JSON.stringify(bob.view.state).includes('Embuscade'));
  await refused(bob, 'note:add', { note: { x: 1, y: 1, title: 'x' } });
  assert.equal(room.access.members[room.access.ownerId].role, 'mj');
});

test('un joueur mène plusieurs héros, chacun à son tour', async t => {
  const session = await table(t);
  const { gm, ada, bob, room, hero } = session;
  await refused(ada, 'char:create', { name: 'Loup', ...HERO, color: '#a855f7' });
  await ok(gm, 'campaign:update_settings', { settings: { severalHeroes: true } });
  const { character: wolf } = await ok(ada, 'char:create', { name: 'Loup', ...HERO, color: '#a855f7' });
  const { token: wolfToken } = await ok(gm, 'map:spawn_player_token', { slot: wolf.slot, x: 1200, y: 200 });
  await settle(ada);
  assert.equal(ada.view.state.ownSlots.length, 2);

  // Chaque pion voit pour son joueur : un mur sépare les deux héros.
  await ok(gm, 'map:update_settings', { fogEnabled: true });
  await ok(gm, 'map:add_wall', { wall: { x1: 900, y1: 0, x2: 900, y2: 3000, wallType: 'wall', blocksMovement: true, blocksLight: true } });
  await ok(gm, 'map:add_token', { token: { name: 'Orc', x: 1300, y: 200, hp: 5, maxHp: 5 } });
  await settle(ada);
  assert.ok(ada.view.state.map.tokens.some(token => token.name === 'Orc'));

  await ok(ada, 'map:move_token', { tokenId: wolfToken.id, x: 1230, y: 200 });
  await ok(ada, 'map:move_token', { tokenId: hero.id, x: 230, y: 200 });
  await refused(bob, 'map:move_token', { tokenId: wolfToken.id, x: 1200, y: 200 });
  await ok(ada, 'map:toggle_torch', { tokenId: wolfToken.id });
  await ok(ada, 'char:rename', { slot: wolf.slot, name: 'Loup gris' });
  await refused(bob, 'char:rename', { slot: wolf.slot, name: 'Mouton' });
  assert.deepEqual(room.characters.map(c => c.name).sort(), ['Ada', 'Bob', 'Loup gris']);

  // En combat, seul le héros dont c'est le tour bouge, et son joueur peut finir le tour.
  await ok(gm, 'turn:roll_initiative');
  await ok(gm, 'turn:set', { slot: wolf.slot }).catch(() => {});
  for (let i = 0; i < 8 && room.map.currentTurn?.slot !== wolf.slot; i++) await ok(gm, 'turn:next');
  assert.equal(room.map.currentTurn.slot, wolf.slot);
  await refused(ada, 'map:move_token', { tokenId: hero.id, x: 260, y: 200 });
  await ok(ada, 'map:move_token', { tokenId: wolfToken.id, x: 1240, y: 200 });
  await refused(bob, 'turn:finish');
  await ok(ada, 'turn:finish', { slot: wolf.slot });
});

test('supprimer un héros ne décale pas les autres', async t => {
  const session = await table(t);
  const { gm, ada, bob, room, hero } = session;
  const [adaHero, bobHero] = ['Ada', 'Bob'].map(name => room.characters.find(c => c.name === name));
  await ok(gm, 'turn:roll_initiative');
  await refused(ada, 'char:delete', { slot: bobHero.slot });
  await ok(gm, 'char:delete', { slot: adaHero.slot });
  await refused(gm, 'char:delete', { slot: adaHero.slot });
  assert.ok(!room.map.tokens.some(token => token.id === hero.id));
  assert.ok(!(room.map.turnSystem.turnOrder || []).some(entry => entry.slot === adaHero.slot));
  await ok(gm, 'char:update_vitals', { slot: bobHero.slot, hpChange: -3 });
  assert.equal(bobHero.hp, bobHero.maxHp - 3);
  await ok(gm, 'inv:add_item', { slot: bobHero.slot, item: { name: 'Corde' } });
  assert.ok(bobHero.inventory.some(item => item.name === 'Corde'));
  // Sans héros, Ada peut en recréer un : son numéro ne heurte pas celui de Bob.
  const { character } = await ok(ada, 'char:create', { name: 'Ada II', ...HERO, color: '#a855f7' });
  assert.notEqual(character.slot, bobHero.slot);
  await settle(bob);
  assert.deepEqual(bob.view.state.ownSlots, [bobHero.slot]);
  const { result } = await ok(gm, 'room:snapshot:list');
  assert.equal(result.at(-1).name, 'Avant le retrait de Ada');
});

test('la table accueille douze joueurs, au-delà des couleurs disponibles', async t => {
  const session = await table(t);
  const { gm, room } = session;
  const palette = ['#ef4444', '#a855f7', '#f97316', '#06b6d4', '#f43f5e'];
  for (let i = 2; i < MAX_PLAYERS; i++) {
    const player = await guest(t, session, { name: `J${i}` });
    assert.equal(player.joined.success, true, player.joined.error);
    await ok(player, 'char:create', { name: `Héros ${i}`, ...HERO, color: palette[i - 2] || '#ef4444' });
  }
  assert.equal(new Set(room.characters.map(c => c.slot)).size, MAX_PLAYERS);
  const extra = await guest(t, session, { name: 'De trop' });
  assert.match(extra.joined.error, /12 joueurs/);
  await guest(t, session, { role: 'observer', name: 'Public' }).then(socket => assert.equal(socket.joined.success, true));
});

test('des numéros absents ou en double sont réparés sans toucher aux bons', () => {
  assert.deepEqual(repairSlots([{ slot: 0 }, { slot: 3 }, { slot: 0 }, {}, { slot: '1' }]).map(c => c.slot), [0, 3, 4, 5, 6]);
});

test('changer d’avis sur une invitation annule la première', async t => {
  const session = await table(t);
  const { gm } = session;
  const first = await ok(gm, 'room:invite', { as: 'player' });
  await ok(gm, 'room:invite', { as: 'observer', replaces: first.code });
  assert.equal((await ok(gm, 'room:members:list')).pendingInvites, 1);
});

test('la carte X prévient toute la table sans dire qui l’a levée', async t => {
  const session = await table(t);
  const { gm, ada, room } = session;
  const observer = await guest(t, session, { role: 'observer', name: 'Obs' });
  const tv = await guest(t, session, { role: 'screen', view: 'screen' });
  const heard = { gm: [], ada: [] };
  gm.on('safety:raised', payload => heard.gm.push(payload));
  ada.on('safety:raised', payload => heard.ada.push(payload));
  const before = JSON.stringify([room.chat, room.history]);

  await ok(observer, 'safety:raise');
  await settle(gm, ada);
  await call(tv, 'map:get_state');
  assert.deepEqual(heard, { gm: [{}], ada: [{}] });
  assert.deepEqual(observer.received.filter(m => m.event === 'safety:raised').map(m => m.payload), [{}]);
  assert.equal(tv.received.filter(m => m.event === 'safety:raised').length, 0);
  assert.equal(JSON.stringify([room.chat, room.history]), before);
  const { result: history } = await ok(gm, 'history:list');
  assert.ok(!JSON.stringify(history).includes('safety'));

  await refused(observer, 'safety:raise'); // pas de rafale
  await refused(tv, 'safety:raise');
});

test('le MJ crée des héros, les confie ou les garde, sans toucher à ceux des joueurs', async t => {
  const session = await table(t);
  const { gm, ada, bob, room } = session;
  const adaHero = room.characters.find(c => c.name === 'Ada'), before = room.characters.length;
  const { character: alone } = await ok(gm, 'char:create', { name: 'Sans joueur', ...HERO, color: '#a855f7' });
  const { character: second } = await ok(gm, 'char:create', { name: 'Autre', ...HERO, color: '#f97316' });
  assert.notEqual(alone.slot, second.slot, 'deux héros sans joueur ne se remplacent pas');
  assert.equal(room.characters.length, before + 2);
  const kept = room.characters.find(c => c.slot === alone.slot);
  assert.deepEqual([kept.ownerId, kept.socketId, kept.created], [null, null, true]);
  assert.ok(kept.inventory.length, 'paquetage de départ');

  // Confié en le créant : Ada garde le sien, même si la table n'autorise qu'un héros par joueur.
  const { Ada } = await members(gm);
  const { character: given } = await ok(gm, 'char:create', { name: 'Pour Ada', ...HERO, color: '#06b6d4', memberId: Ada.memberId });
  await settle(ada, bob);
  assert.deepEqual([...ada.view.state.ownSlots].sort(), [adaHero.slot, given.slot].sort());
  assert.ok(!bob.view.state.ownSlots.includes(given.slot));

  // Le héros en attente se confie plus tard, avec le réglage des participants.
  const { Bob } = await members(gm);
  await ok(gm, 'room:assign', { memberId: Bob.memberId, characterIds: [...Bob.characterIds, kept.id] });
  await settle(bob);
  assert.ok(bob.view.state.ownSlots.includes(kept.slot));

  // Un joueur ne crée pas pour un autre, un observateur ne crée rien, et l'on ne confie qu'à un joueur.
  await ok(gm, 'campaign:update_settings', { settings: { severalHeroes: true } });
  const { character: own } = await ok(ada, 'char:create', { name: 'Ruse', ...HERO, color: '#f43f5e', memberId: Bob.memberId });
  await settle(ada);
  assert.ok(ada.view.state.ownSlots.includes(own.slot));
  const observer = await guest(t, session, { role: 'observer', name: 'Obs' });
  await refused(observer, 'char:create', { name: 'Non', ...HERO });
  const { Obs } = await members(gm), count = room.characters.length;
  await refused(gm, 'char:create', { name: 'Non', ...HERO, memberId: Obs.memberId });
  await refused(gm, 'char:create', { name: 'Non', ...HERO, memberId: 'inconnu' });
  assert.equal(room.characters.length, count, 'un refus ne laisse pas de héros');
});
