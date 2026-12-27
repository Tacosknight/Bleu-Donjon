'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { RoomManager } = require('../src/state/RoomManager');
const { projectMap } = require('../src/security/projections');

function combat(t) {
  const manager = new RoomManager('/inexistant/rooms.json', 60000);
  manager.persist = async () => {};
  const room = manager.createRoom('test');
  t.after(() => clearTimeout(manager.debounceTimer));
  room.characters.push({ slot: 0, name: 'Ada', created: true, ownerId: 'ada', attributes: { dexterite: 16 } });
  manager.spawnPlayerToken('test', 0, 0, 0);
  const orc = manager.addToken('test', { name: 'Orc', hp: 10, maxHp: 10, x: 100, y: 0, initiativeMod: 2 });
  const spy = manager.addToken('test', { name: 'Espion', hp: 10, maxHp: 10, x: 150, y: 0 });
  spy.hidden = true;
  return { manager, room, orc, spy };
}
const order = room => room.map.turnSystem.turnOrder.map(e => e.id);
function rank(manager, ...ids) { ids.forEach((id, i) => manager.editInitiative('test', id, { roll: 100 - i })); }

test('héros et créatures partagent l’initiative, modificateurs compris', t => {
  const { manager, room, orc, spy } = combat(t);
  const result = manager.startNewRound('test');
  assert.equal(result.round, 1);
  assert.deepEqual(new Set(order(room)), new Set(['player:0', orc.id, spy.id]));
  const byId = Object.fromEntries(result.turnOrder.map(e => [e.id, e]));
  assert.equal(byId['player:0'].modifier, 3);
  assert.ok(byId['player:0'].roll >= 4 && byId['player:0'].roll <= 23);
  assert.ok(byId[orc.id].roll >= 3 && byId[orc.id].roll <= 22);
  assert.deepEqual(result.turnOrder.map(e => e.roll), result.turnOrder.map(e => e.roll).sort((a, b) => b - a));
});

test('l’ordre est conservé entre les manches et le tour précédent est accessible', t => {
  const { manager, room, orc, spy } = combat(t);
  manager.startNewRound('test');
  rank(manager, 'player:0', orc.id, spy.id);
  manager.setTurn('test', 'player:0');
  const before = room.map.turnSystem.turnOrder.map(e => [e.id, e.roll]);
  manager.nextTurn('test'); manager.nextTurn('test');
  const wrapped = manager.nextTurn('test');
  assert.equal(wrapped.isNewRound, true);
  assert.equal(wrapped.round, 2);
  assert.equal(room.map.currentTurn.id, 'player:0');
  assert.deepEqual(room.map.turnSystem.turnOrder.map(e => [e.id, e.roll]), before);
  assert.equal(manager.previousTurn('test').currentTurn.id, spy.id);
  assert.equal(room.map.turnSystem.round, 1);
  manager.setTurn('test', 0);
  assert.throws(() => manager.previousTurn('test'), /aucun tour précédent/);
});

test('ordre manuel, retrait, renforts et créatures vaincues', t => {
  const { manager, room, orc, spy } = combat(t);
  manager.startNewRound('test');
  rank(manager, 'player:0', orc.id, spy.id);
  manager.setTurn('test', 'player:0');
  manager.editInitiative('test', spy.id, { move: -1 });
  assert.deepEqual(order(room), ['player:0', spy.id, orc.id]);
  assert.equal(room.map.currentTurn.id, 'player:0');
  manager.editInitiative('test', spy.id, { remove: true });
  const wolf = manager.addToken('test', { name: 'Loup' });
  assert.equal(manager.nextTurn('test').currentTurn.id, orc.id);
  manager.nextTurn('test');
  assert.ok(order(room).includes(wolf.id), 'le renfort entre à la manche suivante');
  assert.ok(!order(room).includes(spy.id), 'le retrait est durable');
  rank(manager, 'player:0', orc.id, wolf.id);
  manager.setTurn('test', 'player:0');
  manager.updateToken('test', orc.id, { hp: 0 });
  assert.equal(manager.nextTurn('test').currentTurn.id, wolf.id);
  assert.throws(() => manager.editInitiative('test', orc.id, { roll: 1.5 }), /invalide/);
  assert.equal(order(room).length, 3);
});

test('supprimer la créature active passe la main ; fin de combat', t => {
  const { manager, room, orc, spy } = combat(t);
  manager.startNewRound('test');
  rank(manager, orc.id, spy.id, 'player:0');
  manager.setTurn('test', orc.id);
  manager.removeToken('test', orc.id);
  assert.equal(room.map.currentTurn.id, spy.id);
  manager.endCombat('test');
  assert.equal(room.map.currentTurn, null);
  assert.equal(manager.startNewRound('test').round, 1);
});

test('un combat enregistré par la v1.1 (sans identifiants) se poursuit', t => {
  const { manager, room } = combat(t);
  room.characters.push({ slot: 1, name: 'Bo', created: true });
  room.map.currentTurn = { slot: 0, name: 'Ada', round: 1, timestamp: 'x' };
  room.map.turnSystem = { round: 1, currentIndex: 0, turnOrder: [{ slot: 0, name: 'Ada', roll: 12 }, { slot: 1, name: 'Bo', roll: 5 }] };
  assert.equal(manager.nextTurn('test').currentTurn.slot, 1);
  assert.equal(manager.nextTurn('test').round, 2);
});

test('un joueur ne découvre pas une créature cachée par l’initiative', t => {
  const { manager, room, orc, spy } = combat(t);
  manager.startNewRound('test');
  manager.setTurn('test', spy.id);
  const map = projectMap(room, { role: 'player', identityId: 'ada' });
  assert.ok(!JSON.stringify(map).includes('Espion'));
  assert.ok(!JSON.stringify(map).includes(spy.id));
  assert.equal(map.currentTurn.name, 'Adversaire');
  assert.equal(map.turnSystem.turnOrder.length, 2);
  assert.ok(map.turnSystem.turnOrder.some(e => e.id === orc.id));
});

test('édition de pion : validation complète avant modification', t => {
  const { manager, orc, room } = combat(t);
  assert.throws(() => manager.updateToken('test', orc.id, { hp: 3, size: 5000 }), /Taille/);
  assert.equal(orc.hp, 10);
  assert.throws(() => manager.updateToken('test', orc.id, { imageUrl: 'https://exemple.com/x.png' }), /Image/);
  manager.updateToken('test', orc.id, { name: ' Chef ', hp: 40, maxHp: 25, size: 90, initiativeMod: -1 });
  assert.deepEqual([orc.name, orc.hp, orc.maxHp, orc.size, orc.initiativeMod], ['Chef', 25, 25, 90, -1]);
  const hero = room.map.tokens.find(x => x.type === 'player');
  assert.throws(() => manager.updateToken('test', hero.id, { hp: 1 }), /fiche/);
  assert.equal(manager.updateToken('test', hero.id, { size: 25 }).size, 25);
});
