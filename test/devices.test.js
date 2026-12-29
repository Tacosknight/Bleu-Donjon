'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { readDevice, normalizeDevices } = require('../src/rules/devices');
const { duplicateScene } = require('../src/services/campaignTools');
const { table, ok, refused, call, settle } = require('./support/table');

const heard = socket => socket.received.filter(({ event }) => event === 'chat:broadcast').map(({ payload }) => payload.text);
const place = async (gm, device, more = {}) => (await ok(gm, 'prop:add', { propData: { name: 'Levier', x: 260, y: 200, device, ...more } })).prop.id;
const door = async gm => (await ok(gm, 'map:add_wall', { wall: { x1: 600, y1: 100, x2: 600, y2: 200, wallType: 'door', isLocked: true } })).wall.id;
const lever = (doorId, more) => ({ kind: 'lever', who: 'free', actions: [{ type: 'door', doorId, state: 'toggle' }], ...more });
const asks = async (socket, propId) => { const result = await call(socket, 'prop:use', { propId }); assert.equal(result.pending, true, JSON.stringify(result)); return result.requestId; };

test('un mécanisme est relu de près', () => {
  assert.equal(readDevice(null), null);
  assert.deepEqual(readDevice({ kind: 'lever', on: 'x', extra: 1 }), { kind: 'lever', who: 'ask', on: false, actions: [] });
  for (const bad of [[], 'x', { kind: 'constructor' }, { kind: 'lever', who: 'all' }, { kind: 'lever', actions: 'x' }, { kind: 'lever', actions: [{ type: 'boom' }] }, { kind: 'lever', scene: 's' }, { kind: 'portal', scene: '<svg>' },
    { kind: 'chest', actions: Array(6).fill({ type: 'message', text: 'a', to: 'all' }) }]) assert.throws(() => readDevice(bad), undefined, JSON.stringify(bad));
  const scene = { props: [{ device: { kind: 'x' }, look: { kind: '<svg>' } }, { device: { kind: 'chest' }, look: { kind: 'chest', w: 1, h: 1, turn: 2, art: 'x' } }, {}] };
  normalizeDevices(scene);
  assert.deepEqual(scene.props, [{ device: null }, { device: { kind: 'chest', who: 'ask', on: false, actions: [] }, look: { kind: 'chest', w: 1, h: 1, turn: 2 } }, {}]);
});

test('un levier libre ouvre puis referme sa porte ; le joueur n’en apprend pas l’effet', async t => {
  const { gm, ada, bob, room } = await table(t), doorId = await door(gm), id = await place(gm, lever(doorId)), gate = () => room.map.walls.find(wall => wall.id === doorId);
  await settle(ada, gm);
  assert.deepEqual(ada.view.state.map.props[0].device, { kind: 'lever', on: false, can: true });
  assert.doesNotMatch(JSON.stringify(ada.view.state.map.props), /doorId|actions|who/);
  await ok(ada, 'prop:use', { propId: id });
  assert.deepEqual([gate().isOpen, gate().isLocked, gate().blocksMovement], [true, false, false]);
  await settle(ada, gm, bob);
  assert.equal(ada.view.state.map.props[0].device.on, true);
  assert.ok(heard(gm).includes('Ada a actionné « Levier ».'));
  assert.equal(heard(bob).length + heard(ada).length, 0);
  await ok(ada, 'prop:use', { propId: id });
  assert.deepEqual([gate().isOpen, room.map.props[0].device.on], [false, false]);
  await refused(bob, 'prop:use', { propId: id }, /inaccessible/);
  await ok(gm, 'prop:move', { propId: id, x: 400, y: 200 });
  await refused(ada, 'prop:use', { propId: id }, /Approchez/);
  await refused(ada, 'prop:update', { propId: id, updates: { device: null } }, /MJ/);
  await refused(gm, 'prop:update', { propId: id, updates: { name: 'Autre', device: { kind: 'x' } } }, /invalide/);
  assert.equal(room.map.props[0].name, 'Levier');
});

test('sans cible, réservé au MJ ou verrouillé, il ne répond pas au joueur', async t => {
  const { gm, ada, room } = await table(t), doorId = await door(gm), id = await place(gm, lever(doorId, { who: 'gm' }));
  await settle(ada);
  assert.deepEqual(ada.view.state.map.props[0].device, { kind: 'lever', on: false });
  await refused(ada, 'prop:use', { propId: id }, /Seul le MJ/);
  await ok(gm, 'prop:use', { propId: id });
  assert.equal(room.map.walls[0].isOpen, true);
  await ok(gm, 'map:undo');
  assert.deepEqual([room.map.walls[0].isOpen, room.map.walls[0].isLocked, room.map.props[0].device.on], [false, true, false]);
  await ok(gm, 'prop:update', { propId: id, updates: { device: lever(doorId), lock: { level: 'easy' } } });
  await refused(ada, 'prop:use', { propId: id }, /verrouillé/);
  await ok(gm, 'prop:update', { propId: id, updates: { lock: null } });
  await ok(gm, 'map:remove_wall', { wallId: doorId });
  await refused(ada, 'prop:use', { propId: id }, /ne répond pas/);
  await refused(gm, 'prop:use', { propId: id }, /relié à rien/);
  const wall = await ok(gm, 'map:add_wall', { wall: { x1: 230, y1: 100, x2: 230, y2: 300, wallType: 'wall' } });
  assert.ok(wall);
  await refused(ada, 'prop:use', { propId: id }, /inaccessible/);
});

test('un coffre montre son contenu ; crocheté, il attend qu’on l’ouvre ; le MJ le referme', async t => {
  const { gm, ada, room, app } = await table(t);
  const id = await place(gm, { kind: 'chest', who: 'free', actions: [{ type: 'message', text: 'Un déclic.', to: 'hero' }] }, { name: 'Coffre', revealedDoc: 'Vingt pièces d’or', lock: { level: 'easy', reveal: true } });
  await settle(ada);
  assert.equal(ada.view.state.map.props[0].canPick, true);
  assert.doesNotMatch(JSON.stringify(ada.received), /Vingt/);
  const { locks } = app.services;
  locks.open(room, locks.find(room, { propId: id }), room.characters.find(hero => hero.name === 'Ada'));
  assert.deepEqual([room.map.props[0].isDocRevealed, room.map.props[0].stateLabel, room.map.props[0].device.on], [false, 'Déverrouillé', false]);
  await ok(ada, 'prop:use', { propId: id });
  await settle(ada, gm);
  assert.deepEqual([ada.view.state.map.props[0].revealedDoc, ada.view.state.map.props[0].stateLabel], ['Vingt pièces d’or', 'Ouvert']);
  assert.ok(heard(ada).includes('Un déclic.'));
  await refused(ada, 'prop:use', { propId: id }, /déjà ouvert/);
  await ok(gm, 'prop:use', { propId: id });
  await settle(ada);
  assert.deepEqual([ada.view.state.map.props[0].revealedDoc, ada.view.state.map.props[0].device], [undefined, { kind: 'chest', on: false, can: true }]);
});

test('une trappe emmène un seul héros, sans le poser sur un autre ; pause et absence de héros sont respectées', async t => {
  const { gm, ada, bob, room, hero } = await table(t), id = await place(gm, { kind: 'trapdoor', who: 'free', actions: [{ type: 'teleport', x: 1000, y: 800 }] }, { name: 'Trappe' });
  const bobs = room.characters.find(item => item.name === 'Bob').slot;
  await ok(gm, 'map:spawn_player_token', { slot: bobs, x: 1000, y: 800 });
  const at = tokenId => { const { x, y } = room.map.tokens.find(token => token.id === tokenId); return { x, y }; }, other = room.map.tokens.find(token => token.slot === bobs).id, before = at(other);
  await ok(gm, 'campaign:update_settings', { settings: { movementPaused: true } });
  await refused(ada, 'prop:use', { propId: id }, /suspendu/);
  await ok(gm, 'campaign:update_settings', { settings: { movementPaused: false } });
  await ok(ada, 'prop:use', { propId: id });
  const spot = at(hero.id);
  assert.ok(Math.hypot(spot.x - 1000, spot.y - 800) < 120 && Math.hypot(spot.x - before.x, spot.y - before.y) >= 40, JSON.stringify(spot));
  assert.deepEqual(at(other), before);
  await refused(gm, 'prop:use', { propId: id }, /Aucun héros/);
  await ok(gm, 'prop:use', { propId: id, tokenId: other });
  await refused(bob, 'prop:use', { propId: 'rien' }, /inaccessible/);
});

test('un portail emmène toute la table dans une autre scène', async t => {
  const { gm, ada, room } = await table(t), { scene } = await ok(gm, 'scene:create', { name: 'Crypte cachée' }), from = room.activeSceneId;
  const id = await place(gm, { kind: 'portal', who: 'free', scene: scene.id }, { name: 'Portail' });
  await settle(ada);
  assert.doesNotMatch(JSON.stringify(ada.received), new RegExp(`Crypte cachée|${scene.id}`));
  await ok(ada, 'prop:use', { propId: id });
  assert.equal(room.activeSceneId, scene.id);
  assert.ok(room.map.tokens.some(token => token.type === 'player'));
  // Une copie de la scène garde le lien ; vers elle-même, il suit la copie.
  const old = room.scenes.find(item => item.id === from);
  assert.equal(duplicateScene(old).props[0].device.scene, scene.id);
  old.props[0].device.scene = old.id;
  const copy = duplicateScene(old);
  assert.equal(copy.props[0].device.scene, copy.id);
});

test('sur demande : rien ne bouge avant l’accord, une seule demande par mécanisme, et elle tombe si le MJ change d’avis', async t => {
  const { gm, ada, room } = await table(t), doorId = await door(gm), id = await place(gm, lever(doorId, { who: 'ask' })), open = () => Boolean(room.map.walls[0].isOpen);
  const answers = () => ada.received.filter(({ event }) => event === 'request:answered').map(({ payload }) => payload);
  const first = await asks(ada, id);
  assert.equal(await asks(ada, id), first);
  assert.deepEqual([open(), room.requests.length], [false, 1]);
  await ok(gm, 'request:answer', { ids: [first], accept: false });
  assert.equal(open(), false);
  await ok(gm, 'request:answer', { ids: [await asks(ada, id)], accept: true });
  await settle(ada);
  assert.deepEqual([open(), answers().at(-1).accepted, answers().at(-1).what, answers().at(-1).title], [true, true, 'device', 'Levier']);
  // Le héros s'est éloigné : l'accord ne force rien.
  const far = await asks(ada, id);
  Object.assign(room.map.tokens.find(token => token.type === 'player'), { x: 900, y: 900 });
  await refused(gm, 'request:answer', { ids: [far], accept: true }, /inaccessible|Approchez/);
  Object.assign(room.map.tokens.find(token => token.type === 'player'), { x: 200, y: 200 });
  await asks(ada, id);
  await ok(gm, 'prop:update', { propId: id, updates: { device: lever(doorId, { who: 'gm' }) } });
  await settle(ada);
  assert.deepEqual([room.requests.length, answers().at(-1).accepted], [0, false]);
});

test('en combat, libre pendant son tour, réaction ensuite', async t => {
  const { gm, ada, room } = await table(t, { asking: true }), doorId = await door(gm), id = await place(gm, lever(doorId));
  const slot = name => room.characters.find(hero => hero.name === name).slot;
  await ok(gm, 'map:spawn_player_token', { slot: slot('Bob'), x: 800, y: 800 });
  await ok(gm, 'turn:roll_initiative');
  await ok(gm, 'turn:set', { slot: slot('Ada') });
  await ok(ada, 'prop:use', { propId: id });
  assert.equal(room.map.currentTurn.used?.action, undefined);
  await ok(gm, 'turn:set', { slot: slot('Bob') });
  const requestId = await asks(ada, id);
  assert.equal(room.requests[0].reason, 'reaction');
  await ok(gm, 'request:answer', { ids: [requestId], accept: true });
  assert.equal(room.map.walls[0].isOpen, false);
  await refused(ada, 'prop:use', { propId: id }, /réaction/);
});

test('une copie de scène garde les liens, une porte disparue coupe le sien', () => {
  const props = [{ id: 'a', device: lever('w1') }, { id: 'b', device: lever('gone') }], copy = duplicateScene({ id: 's', name: 'x', walls: [{ id: 'w1', wallType: 'door' }], props });
  assert.equal(copy.props[0].device.actions[0].doorId, copy.walls[0].id);
  assert.deepEqual(copy.props[1].device.actions, []);
});
