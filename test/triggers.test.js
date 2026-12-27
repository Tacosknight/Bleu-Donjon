'use strict';
const test = require('node:test'), assert = require('node:assert/strict');
const fs = require('node:fs/promises'), os = require('node:os'), path = require('node:path');
const { createServer } = require('../src/createServer');
const { io } = require('../node_modules/socket.io-client');
const { duplicateScene } = require('../src/services/campaignTools');
const { normalizeScene, moveWithBackground } = require('../src/rules/scene');
const tactical = require('../src/rules/tactical');
const { stableIds } = require('../src/rules/party');

async function table(t) {
  const directory = await fs.mkdtemp(path.join(os.tmpdir(), 'vtt-trigger-'));
  const app = await createServer({ dataDirectory: directory, allowedOrigins: ['http://test'] }), sockets = [];
  await new Promise(resolve => app.server.listen(0, '127.0.0.1', resolve));
  t.after(async () => { sockets.forEach(s => s.disconnect()); await app.close(); await fs.rm(directory, { recursive: true, force: true }); });
  const base = `http://127.0.0.1:${app.server.address().port}`;
  const ask = (socket, event, data = {}) => new Promise((resolve, reject) => socket.timeout(5000).emit(event, { roomId: 'Table', ...data }, (error, result) => error ? reject(error) : resolve(result)));
  const connect = async () => {
    const response = await fetch(`${base}/api/session`, { method: 'POST', headers: { origin: 'http://test', 'content-type': 'application/json' }, body: '{}' });
    const socket = io(base, { extraHeaders: { cookie: response.headers.get('set-cookie').split(';')[0], origin: 'http://test' }, transports: ['websocket'], forceNew: true });
    sockets.push(socket);
    await new Promise((resolve, reject) => { socket.once('connect', resolve); socket.once('connect_error', reject); });
    socket.heard = [];
    socket.on('chat:broadcast', message => socket.heard.push(message.text));
    return socket;
  };
  const gm = await connect();
  await ask(gm, 'room:create');
  await ask(gm, 'room:join', { username: 'MJ' });
  const player = async name => {
    const { code } = await ask(gm, 'room:invite'), socket = await connect();
    socket.joined = await ask(socket, 'room:join', { username: name, invitationCode: code });
    const made = await ask(socket, 'char:create', { name, raceId: 'humain', classId: 'guerrier', color: name === 'Ada' ? '#3b82f6' : '#22c55e', attributes: { force: 13, dexterite: 13, intelligence: 13, charisme: 13 } });
    assert.equal(made.success, true, made.error);
    return socket;
  };
  const ada = await player('Ada'), bob = await player('Bob');
  await ask(gm, 'map:spawn_player_token', { slot: 0, x: 300, y: 300 });
  await ask(gm, 'map:spawn_player_token', { slot: 1, x: 300, y: 400 });
  const room = app.services.roomManager.getRoom('Table');
  const hero = slot => room.map.tokens.find(token => token.slot === slot);
  const zone = async (trigger, area = { x: 400, y: 250, w: 100, h: 100 }) => {
    const { zone: added } = await ask(gm, 'map:add_zone', { zone: { subType: 'trigger', shape: 'rect', ...area } });
    const saved = await ask(gm, 'map:update_zone', { zoneId: added.id, fields: { name: 'Dalle', trigger: { enabled: true, once: false, who: 'heroes', ...trigger } } });
    return { ...saved, id: added.id };
  };
  return { gm, ada, bob, ask, room, hero, zone };
}

test('entrer dans la zone envoie le message, à ses seuls destinataires, une fois si demandé', async t => {
  const { gm, ada, bob, ask, room, hero, zone } = await table(t);
  const made = await zone({ once: true, actions: [{ type: 'message', text: 'Une voix vous appelle.', to: 'hero' }, { type: 'message', text: 'Le sol tremble.', to: 'all' }] });
  assert.equal(made.success, true, made.error);
  for (const player of [ada, bob]) assert.equal((await ask(player, 'map:get_state')).map.zones.length, 0, 'le déclencheur reste secret');

  const moved = await ask(ada, 'map:move_token', { tokenId: hero(0).id, x: 450, y: 300 });
  assert.equal(moved.success, true, moved.error);
  await ask(bob, 'map:get_state'); // les messages d'avant sont arrivés
  await ask(gm, 'map:get_state');
  assert.deepEqual(ada.heard.filter(text => /voix|sol/.test(text)), ['Une voix vous appelle.', 'Le sol tremble.']);
  assert.deepEqual(bob.heard.filter(text => /voix|sol/.test(text)), ['Le sol tremble.']);
  assert.equal(gm.heard.filter(text => /voix|sol/.test(text)).length, 2);
  assert.equal(room.map.zones[0].trigger.enabled, false);
  await ask(ada, 'map:move_token', { tokenId: hero(0).id, x: 300, y: 300 });
  await ask(ada, 'map:move_token', { tokenId: hero(0).id, x: 450, y: 300 });
  assert.equal(ada.heard.filter(text => /voix/.test(text)).length, 1);
});

test('porte, téléportation et révélation ; traverser compte, rester dedans non', async t => {
  const { gm, ada, ask, room, hero, zone } = await table(t);
  const { wall: door } = await ask(gm, 'map:add_wall', { wall: { x1: 900, y1: 100, x2: 900, y2: 200, wallType: 'door' } });
  await ask(gm, 'map:lock_door', { doorId: door.id });
  const { token } = await ask(gm, 'map:add_token', { token: { name: 'Spectre', x: 350, y: 450 } });
  await ask(gm, 'map:update_token', { tokenId: token.id, fields: { visibleTo: [] } });
  const { page } = await ask(gm, 'journal:save', { fields: { title: 'Inscription', body: 'Fuyez.' } });
  const made = await zone({ actions: [{ type: 'door', doorId: door.id, state: 'open' }, { type: 'reveal', kind: 'token', id: token.id }, { type: 'reveal', kind: 'page', id: page.id }] });
  assert.equal(made.success, true, made.error);
  assert.equal((await ask(ada, 'map:get_state')).map.tokens.some(item => item.name === 'Spectre'), false);
  assert.equal((await ask(ada, 'map:move_token', { tokenId: hero(0).id, x: 560, y: 300 })).success, true); // d'un bord à l'autre
  const wall = room.map.walls.find(item => item.id === door.id);
  assert.deepEqual([wall.isOpen, wall.isLocked, wall.blocksMovement], [true, false, false]);
  assert.equal((await ask(ada, 'map:get_state')).map.tokens.some(item => item.name === 'Spectre'), true);
  assert.equal((await ask(ada, 'journal:read', { pageId: page.id })).page.body, 'Fuyez.');
  assert.ok(gm.heard.includes('Ada a activé « Dalle ».'), 'le MJ est prévenu');
  assert.equal(ada.heard.some(text => /activé/.test(text)), false);

  await ask(gm, 'map:clear_zones');
  await zone({ actions: [{ type: 'teleport', x: 1200, y: 800 }] }, { x: 500, y: 350, w: 120, h: 100 });
  const { token: arrived } = await ask(ada, 'map:move_token', { tokenId: hero(0).id, x: 560, y: 400 });
  assert.ok(Math.hypot(arrived.x - 1200, arrived.y - 800) <= 40, 'arrivée sur la case choisie');
  // Un monstre ne déclenche rien quand la zone vise les héros.
  await ask(gm, 'map:move_token', { tokenId: token.id, x: 560, y: 400 });
  assert.equal(room.map.tokens.find(item => item.id === token.id).x, 560);
});

test('un déclencheur mal formé, ou posé par un joueur, est refusé', async t => {
  const { ada, ask, zone, room } = await table(t);
  for (const actions of [[{ type: 'script', code: '1' }], [{ type: 'message', text: '', to: 'all' }], [{ type: 'door', doorId: 'absente', state: 'open' }], [{ type: 'teleport', x: -5, y: 1 }],
    [{ type: 'reveal', kind: 'constructor', id: 'x' }], Array(6).fill({ type: 'message', text: 'a', to: 'all' })]) assert.equal((await zone({ actions })).success, false, JSON.stringify(actions));
  const { id } = room.map.zones[0];
  assert.equal((await ask(ada, 'map:update_zone', { zoneId: id, fields: { trigger: null } })).success, false);
});

test('copier ou recadrer une scène garde des déclencheurs justes', () => {
  const scene = () => normalizeScene({ id: 's1', name: 'Crypte', tokens: [], lights: [], traps: [], teleporters: [], props: [], drawings: [], notes: [],
    walls: [{ id: 'd1', x1: 0, y1: 0, x2: 50, y2: 0, wallType: 'door' }],
    zones: [{ id: 'z1', type: 'trigger', subType: 'trigger', shape: 'rect', x: 100, y: 100, w: 50, h: 50, trigger: { enabled: true, once: false, who: 'heroes',
      actions: [{ type: 'door', doorId: 'd1', state: 'open' }, { type: 'reveal', kind: 'area', id: 'z1' }, { type: 'reveal', kind: 'token', id: 'parti' }, { type: 'teleport', x: 200, y: 300 }] } },
      { id: 'z2', type: 'trigger', shape: 'rect', x: 0, y: 0, w: 9, h: 9, trigger: { who: 'x' } }] });
  assert.equal(scene().zones[1].trigger, null, 'un déclencheur illisible est retiré');
  const copy = duplicateScene(scene());
  assert.deepEqual(copy.zones[0].trigger.actions, [{ type: 'door', doorId: copy.walls[0].id, state: 'open' }, { type: 'reveal', kind: 'area', id: copy.zones[0].id }, { type: 'teleport', x: 200, y: 300 }]);
  const moved = scene();
  moveWithBackground(moved, { x: 0, y: 0, scale: 1 }, { x: 10, y: 0, scale: 2 });
  assert.deepEqual(moved.zones[0].trigger.actions.at(-1), { type: 'teleport', x: 410, y: 600 });
});

test('une zone rectangulaire agit sur toute sa surface, pas autour de son coin', () => {
  const zone = { shape: 'rect', x: 100, y: 100, w: 200, h: 200, r: 50 };
  assert.equal(tactical.pointInZone({ x: 280, y: 280 }, zone), true);
  assert.equal(tactical.pointInZone({ x: 80, y: 80 }, zone), false);
});

test('les règles suivent l’identifiant de race et de classe, pas leur nom', () => {
  const token = { type: 'player', conditions: [] };
  assert.equal(tactical.speed(token, { raceId: 'humain', classId: 'rodeur', race: 'Humain', class: 'Chasseur des brumes' }), 350);
  assert.equal(tactical.speed(token, { raceId: 'nain', classId: 'mage', race: 'Petit peuple', class: 'Mage' }), 250);
  assert.equal(tactical.visionRadius(token, { raceId: 'demi-orc' }, { lightingMode: 'night' }), 400);
  // Fiches d'avant la v1.9
  assert.deepEqual(stableIds({ race: 'Elfe des bois', class: 'Rôdeur' }), { race: 'Elfe des bois', class: 'Rôdeur', raceId: 'elfe', classId: 'rodeur' });
  assert.equal(stableIds({ race: 'Demi-Elfe', class: 'Voleur', classId: 'mage' }).classId, 'voleur');
  assert.equal(stableIds({ race: 'Automate', class: 'Tourelle' }).raceId, undefined);
});
