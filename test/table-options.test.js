'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const { io } = require('socket.io-client');
const { createServer } = require('../src/createServer');

const call = (socket, event, data = {}) => new Promise((resolve, reject) => {
  socket.timeout(4000).emit(event, data, (error, result) => error ? reject(error) : resolve(result));
});
const ok = async (...args) => { const result = await call(...args); assert.equal(result.success, true, `${args[1]} : ${result.error}`); return result; };
const refused = async (...args) => assert.equal((await call(...args)).success, false, `${args[1]} aurait dû être refusé`);

// Une table : MJ, Ada (héros placé en 200,200) et Bob. `received` contient tout ce que reçoit chaque navigateur.
async function table(t) {
  const directory = await fs.mkdtemp(path.join(os.tmpdir(), 'foundry-options-'));
  const app = await createServer({ dataDirectory: directory });
  await new Promise(resolve => app.server.listen(0, '127.0.0.1', resolve));
  const url = `http://127.0.0.1:${app.server.address().port}`;
  const sockets = [];
  t.after(async () => { sockets.forEach(s => s.disconnect()); await app.close(); await fs.rm(directory, { recursive: true, force: true }); });
  const client = async () => {
    const response = await fetch(`${url}/api/session`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' });
    const socket = io(url, { extraHeaders: { Cookie: response.headers.get('set-cookie').split(';')[0] }, transports: ['websocket'], reconnection: false });
    sockets.push(socket);
    socket.received = [];
    socket.onAny((event, payload) => socket.received.push({ event, payload }));
    await new Promise((resolve, reject) => { socket.once('connect', resolve); socket.once('connect_error', reject); });
    return socket;
  };
  const gm = await client(), ada = await client(), bob = await client();
  await ok(gm, 'room:create', { roomId: 'table' });
  await ok(gm, 'room:join', { roomId: 'table', username: 'MJ' });
  const joined = {};
  for (const [name, socket] of [['Ada', ada], ['Bob', bob]]) {
    const { code } = await ok(gm, 'room:invite');
    joined[name] = await ok(socket, 'room:join', { roomId: 'table', username: name, invitationCode: code });
    await ok(socket, 'char:create', { name, raceId: 'humain', classId: 'guerrier', color: name === 'Ada' ? '#3b82f6' : '#22c55e', attributes: { force: 18, dexterite: 18, intelligence: 8, charisme: 8 } });
  }
  const room = app.services.roomManager.getRoom('table');
  const { token: hero } = await ok(gm, 'map:spawn_player_token', { slot: room.characters.find(c => c.name === 'Ada').slot, x: 200, y: 200 });
  return { app, directory, gm, ada, bob, joined, room, hero };
}
// Un aller-retour garantit que les diffusions précédentes sont arrivées.
const settle = (...sockets) => Promise.all(sockets.map(s => call(s, 'dice:saved_list')));
const dice = socket => socket.received.filter(m => m.event === 'dice:result').map(m => m.payload);

test('un jet privé n’atteint que son lanceur et le MJ', async t => {
  const { gm, ada, bob } = await table(t);
  const { result } = await ok(ada, 'dice:roll', { formula: '2d20kh1+5', visibility: 'private', label: 'Discrétion' });
  await settle(gm, ada, bob);
  assert.equal(dice(gm)[0].total, result.total);
  assert.equal(dice(ada)[0].label, 'Discrétion');
  assert.ok(!JSON.stringify(bob.received).includes('Discrétion'));
  assert.equal(dice(bob).length, 0);
  // Jet privé du MJ : personne d'autre.
  await ok(gm, 'dice:roll', { formula: '1d20', visibility: 'private' });
  await settle(gm, ada, bob);
  assert.deepEqual([dice(gm).length, dice(ada).length, dice(bob).length], [2, 1, 0]);
});

test('un jet caché ne livre son résultat qu’au MJ, pas même au lanceur', async t => {
  const { gm, ada, bob, room } = await table(t);
  // Total reconnaissable dans toute donnée reçue.
  const answer = await ok(ada, 'dice:roll', { formula: '1d2+770000', visibility: 'blind' });
  await settle(gm, ada, bob);
  assert.match(String(dice(gm)[0].total), /^77000[12]$/);
  assert.equal(answer.result.blind, true);
  assert.equal(dice(ada)[0].blind, true);
  for (const key of ['total', 'terms', 'rolls', 'outcome', 'natural', 'isCriticalSuccess']) {
    assert.ok(!(key in answer.result) && !(key in dice(ada)[0]), key);
  }
  assert.equal(dice(bob).length, 0);
  assert.ok(!/77000[12]/.test(JSON.stringify([answer, ada.received, bob.received])));
  await refused(ada, 'dice:roll', { formula: '1d20', visibility: 'tous' });
  gm.disconnect();
  await new Promise(resolve => setTimeout(resolve, 100));
  await refused(ada, 'dice:roll', { formula: '1d20', visibility: 'blind' });
  assert.ok(room);
});

test('un chuchotement n’est lu que par son destinataire', async t => {
  const { gm, ada, bob, joined } = await table(t);
  const bobId = joined.Bob.user.memberId;
  assert.ok(bobId && !('identityId' in joined.Bob.user));
  await ok(ada, 'chat:message', { text: 'SECRET_POUR_BOB', whisperTo: bobId });
  await ok(ada, 'chat:message', { text: 'SECRET_POUR_MJ', whisperTo: 'mj' });
  await settle(gm, ada, bob);
  const text = socket => JSON.stringify(socket.received);
  assert.ok(text(bob).includes('SECRET_POUR_BOB') && text(ada).includes('SECRET_POUR_BOB') && !text(gm).includes('SECRET_POUR_BOB'));
  assert.ok(text(gm).includes('SECRET_POUR_MJ') && !text(bob).includes('SECRET_POUR_MJ'));
  await refused(ada, 'chat:message', { text: 'perdu', whisperTo: 'inconnu' });
  await settle(gm, bob);
  assert.ok(!text(gm).includes('perdu') && !text(bob).includes('perdu'));
});

test('jets enregistrés : propres à chacun, validés et conservés', async t => {
  const { app, directory, gm, ada, bob } = await table(t);
  const { rolls } = await ok(ada, 'dice:save', { roll: { name: 'Frappe lourde', formula: '1D20 + 5', visibility: 'private' } });
  assert.deepEqual([rolls[0].name, rolls[0].formula, rolls[0].visibility], ['Frappe lourde', '1d20+5', 'private']);
  assert.deepEqual((await ok(bob, 'dice:saved_list')).rolls, []);
  await refused(bob, 'dice:delete', { rollId: rolls[0].id });
  await refused(ada, 'dice:save', { roll: { name: 'x', formula: 'boum' } });
  assert.ok(!JSON.stringify(await ok(gm, 'room:export')).includes('Frappe lourde'));
  await ok(gm, 'campaign:update_settings', { settings: { traps: false } });
  await ok(gm, 'room:save');
  await app.services.roomManager.flush?.();
  const { RoomManager } = require('../src/state/RoomManager');
  const reload = new RoomManager(path.join(directory, 'rooms.json'));
  await reload.init();
  assert.equal(Object.values(reload.getRoom('table').savedRolls)[0][0].name, 'Frappe lourde');
  assert.equal(reload.getSettings('table').traps, false);
  assert.deepEqual((await ok(ada, 'dice:delete', { rollId: rolls[0].id })).rolls, []);
});

test('une campagne se joue avec toutes les automatisations coupées', async t => {
  const { gm, ada, room, hero } = await table(t);
  const heroSlot = hero.slot;
  const hp = () => room.characters.find(c => c.slot === heroSlot).hp;
  const start = hp();
  await ok(gm, 'map:add_trap', { trap: { x: 1000, y: 200, subType: 'pit', damage: 5, dc: 1 } });
  await ok(gm, 'map:add_zone', { zone: { type: 'hazard', subType: 'fire', x: 1950, y: 150, w: 100, h: 100, damage: 4, condition: 'burning' } });
  await ok(gm, 'map:add_token', { token: { name: 'Gobelin', x: 3000, y: 3000 } });
  await ok(gm, 'map:add_wall', { wall: { x1: 2500, y1: 0, x2: 2500, y2: 4000, wallType: 'wall', blocksMovement: true, blocksLight: true } });
  const view = async () => (await ok(ada, 'map:get_state')).map;
  assert.equal((await view()).tokens.length, 1);
  await refused(ada, 'map:move_token', { tokenId: hero.id, x: 2000, y: 200 });

  await refused(ada, 'campaign:update_settings', { settings: { speedLimit: false } });
  await refused(gm, 'campaign:update_settings', { settings: { inconnu: true } });
  const { settings } = await ok(gm, 'campaign:update_settings', { settings: { speedLimit: false, traps: false, damage: false, vision: false } });
  assert.deepEqual([settings.speedLimit, settings.traps, settings.damage, settings.vision], [false, false, false, false]);
  await settle(ada);
  assert.equal(ada.received.findLast(m => m.event === 'campaign:settings_updated').payload.settings.traps, false);

  // Vue entière, mais les pièges non révélés restent secrets.
  const map = await view();
  assert.deepEqual([map.tokens.length, map.fogEnabled, map.traps.length], [2, false, 0]);
  // Traverse le piège, s'arrête dans les flammes : ni arrêt, ni dégâts, ni état.
  await ok(ada, 'map:move_token', { tokenId: hero.id, x: 2000, y: 200 });
  const token = room.map.tokens.find(k => k.id === hero.id);
  assert.deepEqual([token.x, room.map.traps[0].triggered, hp(), (token.conditions || []).length], [2000, false, start, 0]);
  // Les murs restent des murs ; combat et dés fonctionnent.
  await refused(ada, 'map:move_token', { tokenId: hero.id, x: 2700, y: 200 });
  await ok(gm, 'turn:roll_initiative');
  await ok(gm, 'turn:set', { id: `player:${heroSlot}` });
  await ok(ada, 'map:move_token', { tokenId: hero.id, x: 300, y: 1200 });
  await ok(ada, 'dice:roll', { formula: '1d20+1d4+2' });

  // Dégâts coupés seuls : le piège arrête le héros sans le blesser.
  await ok(gm, 'turn:end_combat');
  await ok(gm, 'map:move_token', { tokenId: hero.id, x: 800, y: 200, ignoreWalls: true });
  await ok(gm, 'campaign:update_settings', { settings: { traps: true } });
  await ok(ada, 'map:move_token', { tokenId: hero.id, x: 1200, y: 200 });
  assert.deepEqual([room.map.traps[0].triggered, hp()], [true, start]);
});

test('pause des déplacements, pion verrouillé et PV des créatures masqués', async t => {
  const { gm, ada, room, hero } = await table(t);
  await ok(gm, 'campaign:update_settings', { settings: { movementPaused: true, monsterHp: false } });
  await refused(ada, 'map:move_token', { tokenId: hero.id, x: 250, y: 200 });
  await ok(gm, 'map:move_token', { tokenId: hero.id, x: 220, y: 200 });
  await ok(gm, 'campaign:update_settings', { settings: { movementPaused: false } });
  await ok(ada, 'map:move_token', { tokenId: hero.id, x: 250, y: 200 });
  await ok(gm, 'map:update_token', { tokenId: hero.id, fields: { locked: true } });
  await refused(ada, 'map:move_token', { tokenId: hero.id, x: 260, y: 200 });
  await refused(gm, 'map:move_token', { tokenId: hero.id, x: 260, y: 200 });
  assert.equal(room.map.tokens[0].x, 250);
  await ok(gm, 'map:add_token', { token: { name: 'Orc', x: 260, y: 260, hp: 7, maxHp: 7 } });
  const orc = (await ok(ada, 'map:get_state')).map.tokens.find(k => k.name === 'Orc');
  assert.ok(orc && !('hp' in orc) && !('maxHp' in orc));
});

test('duplication d’une créature : noms numérotés, PV pleins, identifiants uniques', async t => {
  const { gm, ada, room, hero } = await table(t);
  const { token } = await ok(gm, 'map:add_token', { token: { name: 'Gobelin', x: 300, y: 300, hp: 7, maxHp: 7 } });
  await ok(gm, 'map:update_token', { tokenId: token.id, fields: { hp: 1, locked: true } });
  await ok(gm, 'token:set_condition', { tokenId: token.id, conditionId: 'prone', duration: 2 });
  const { tokens } = await ok(gm, 'map:duplicate_token', { tokenId: token.id, count: 3 });
  assert.deepEqual(tokens.map(k => k.name), ['Gobelin 2', 'Gobelin 3', 'Gobelin 4']);
  assert.ok(tokens.every(k => k.hp === 7 && !k.conditions.length && !k.locked));
  assert.equal((await ok(gm, 'map:duplicate_token', { tokenId: tokens[0].id })).tokens[0].name, 'Gobelin 5');
  assert.equal(new Set(room.map.tokens.map(k => k.id)).size, room.map.tokens.length);
  await refused(gm, 'map:duplicate_token', { tokenId: token.id, count: 21 });
  await refused(gm, 'map:duplicate_token', { tokenId: hero.id });
  await refused(ada, 'map:duplicate_token', { tokenId: token.id });
});

test('états personnalisés, sans limite de durée, exportés avec la campagne', async t => {
  const { gm, ada, room, hero } = await table(t);
  await refused(ada, 'condition:create', { condition: { name: 'Triche' } });
  await refused(gm, 'condition:create', { condition: { name: 'Aveuglé' } });
  await refused(gm, 'condition:create', { condition: { name: 'X', color: 'red;}' } });
  const { condition } = await ok(gm, 'condition:create', { condition: { name: 'Marqué', icon: '◎', color: '#ff0000', desc: 'Cible.' } });
  await ok(gm, 'token:set_condition', { tokenId: hero.id, conditionId: condition.id, duration: 0 });
  await ok(gm, 'token:set_condition', { tokenId: hero.id, conditionId: 'prone', duration: 1 });
  await ok(gm, 'turn:roll_initiative');
  for (let i = 0; i < 4; i++) await ok(gm, 'turn:next');
  const conditions = room.map.tokens[0].conditions;
  assert.deepEqual(conditions.map(c => [c.name, c.duration]), [['Marqué', null]]);
  assert.equal((await ok(ada, 'map:get_state')).map.tokens[0].conditions[0].name, 'Marqué');
  const { result: archive } = await ok(gm, 'room:export');
  await ok(gm, 'campaign:update_settings', { settings: { traps: false } });
  await ok(gm, 'condition:delete', { conditionId: condition.id });
  assert.equal(room.customConditions.length, 0);
  await ok(gm, 'room:import', { archive });
  assert.equal(room.customConditions[0].name, 'Marqué');
  assert.equal(room.settings.traps, true);
});

test('pièges et zones réglables, dégâts par formule', async t => {
  const { gm, ada, room, hero } = await table(t);
  const { trap } = await ok(gm, 'map:add_trap', { trap: { x: 300, y: 200, subType: 'pit', damage: 5, dc: 30 } });
  await refused(ada, 'map:update_trap', { trapId: trap.id, fields: { damage: 0 } });
  await refused(gm, 'map:update_trap', { trapId: trap.id, fields: { damage: 'beaucoup' } });
  await refused(gm, 'map:update_trap', { trapId: trap.id, fields: { condition: 'inconnu' } });
  await ok(gm, 'map:update_trap', { trapId: trap.id, fields: { name: 'Fosse à pieux', dc: 25, damage: '1d1000kh1+100000', condition: 'prone' } });
  assert.equal(room.map.traps.length, 1);
  assert.deepEqual([room.map.traps[0].name, room.map.traps[0].dc], ['Fosse à pieux', 25]);
  await ok(gm, 'map:disarm_trap', { trapId: trap.id });
  await ok(gm, 'map:disarm_trap', { trapId: trap.id, isDisarmed: false });
  await ok(ada, 'map:move_token', { tokenId: hero.id, x: 350, y: 200 });
  const token = room.map.tokens[0];
  assert.deepEqual([token.hp, token.conditions.map(c => c.id)], [0, ['prone']]);
  const { zone } = await ok(gm, 'map:add_zone', { zone: { type: 'hazard', subType: 'fire', x: 0, y: 0, w: 50, h: 50, damage: 4, condition: 'burning' } });
  await ok(gm, 'map:update_zone', { zoneId: zone.id, fields: { damage: '2d6', condition: null } });
  assert.deepEqual([room.map.zones[0].effect.damage, room.map.zones[0].effect.condition], ['2d6', null]);
});

test('une note du MJ n’est jamais transmise aux joueurs', async t => {
  const { gm, ada, bob, room } = await table(t);
  const { note } = await ok(gm, 'note:add', { note: { x: 210, y: 210, text: 'NOTE_SECRETE' } });
  await ok(gm, 'note:update', { noteId: note.id, fields: { text: 'NOTE_SECRETE modifiée' } });
  await ok(gm, 'campaign:update_settings', { settings: { vision: false } });
  await refused(ada, 'note:add', { note: { x: 1, y: 1, text: 'x' } });
  await refused(gm, 'note:add', { note: { x: 'a', y: 1, text: 'x' } });
  const state = await ok(ada, 'map:get_state');
  await settle(gm, ada, bob);
  assert.ok(!JSON.stringify([state, ada.received, bob.received]).includes('NOTE_SECRETE'));
  assert.ok(gm.received.findLast(m => m.event === 'campaign:authoritative').payload.map.notes[0].text.includes('modifiée'));
  await ok(gm, 'scene:duplicate', { sceneId: room.activeSceneId });
  const copy = room.scenes.at(-1).notes[0];
  assert.ok(copy.text.includes('modifiée') && copy.id !== note.id);
  await ok(gm, 'note:remove', { noteId: note.id });
  assert.equal(room.map.notes.length, 0);
});
