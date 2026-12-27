'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { LEVELS, TRIES, turnLimit, readLock } = require('../src/rules/locks');
const { call, ok, refused, table, settle } = require('./support/table');

const wait = ms => new Promise(resolve => setTimeout(resolve, ms));
const of = (socket, event) => socket.received.filter(item => item.event === event).map(item => item.payload);
const until = async check => { for (let i = 0; i < 80; i++) { if (check()) return; await wait(50); } assert.fail('attente trop longue'); };
const angleOf = room => Object.values(room.picks)[0].angle;
const wrongOf = room => (angleOf(room) > 0 ? -90 : 90);
/** Porte à 40 px du héros d'Ada, verrouillée à cette difficulté. */
async function door(gm, room, level = 'medium') {
  const { wall } = await ok(gm, 'map:add_wall', { wall: { x1: 240, y1: 150, x2: 240, y2: 250, wallType: 'door' } });
  await ok(gm, 'lock:set', { target: { doorId: wall.id }, level, locked: true });
  return { target: { doorId: wall.id }, at: () => room.map.walls.find(w => w.id === wall.id) };
}

test('la serrure tourne d’autant plus que l’angle est proche ; une difficulté plus haute pardonne moins', () => {
  for (const level of Object.keys(LEVELS)) {
    const at = gap => turnLimit(level, 10, 10 + gap), { half, spread } = LEVELS[level];
    assert.equal(at(0), 1);
    assert.equal(at(-half), 1);
    assert.ok(at(half + 0.1) < 1, 'hors de la zone, elle ne s’ouvre jamais');
    assert.equal(at(half + spread), 0);
    assert.ok(at(half + spread / 4) > at(half + spread / 2));
  }
  assert.ok(LEVELS.easy.half > LEVELS.master.half && LEVELS.easy.strain > LEVELS.master.strain && LEVELS.easy.dc < LEVELS.master.dc);
  assert.deepEqual(readLock({ level: 'hard', angle: 12, extra: 1 }), { level: 'hard', locked: true, reveal: false });
  assert.equal(readLock({ level: 'constructor' }), null);
});

test('au bon angle, la porte s’ouvre pour toute la table ; ni l’angle ni la difficulté ne circulent', async t => {
  const { gm, ada, bob, room } = await table(t), { target, at } = await door(gm, room);
  await settle(ada, gm);
  const seen = ada.view.state.map.walls.find(w => w.id === target.doorId);
  assert.deepEqual([seen.isLocked, seen.canPick, 'lockLevel' in seen], [true, true, false]);
  await refused(ada, 'map:toggle_door', { doorId: target.doorId });
  await refused(gm, 'lock:begin', { target });
  await refused(bob, 'lock:begin', { target }); // pas de pion
  await refused(ada, 'lock:turn', { angle: 0 }); // pas commencé
  const begun = await ok(ada, 'lock:begin', { target });
  assert.deepEqual([begun.left, begun.level, begun.hero, begun.wear], [TRIES, 'Moyenne', 'Ada', 0]);
  await refused(ada, 'lock:turn', { angle: 400 });
  await refused(ada, 'lock:turn', { angle: '12' });
  assert.equal((await ok(ada, 'lock:turn', { angle: angleOf(room) })).limit, 1);
  // Relâchée trop tôt, elle ne s'ouvre pas.
  await ok(ada, 'lock:release');
  await wait(800);
  assert.equal(at().isOpen, false);
  const angle = angleOf(room);
  await ok(ada, 'lock:turn', { angle });
  await until(() => at().isOpen);
  assert.deepEqual([at().isLocked, at().blocksMovement, room.picks], [false, false, {}]);
  await settle(ada, bob, gm);
  assert.equal(of(ada, 'lock:opened').length, 1);
  assert.equal(bob.view.state.map.walls.find(w => w.id === target.doorId).isOpen, true);
  for (const socket of [gm, ada, bob]) assert.equal(/"(picks|angle)"/.test(JSON.stringify([begun, socket.received])), false, 'l’angle reste sur le serveur, même pour le MJ');
});

test('au mauvais angle, le crochet casse ; trois essais, puis il faut le MJ ou le tour suivant', async t => {
  const { gm, ada, room, hero } = await table(t), { target, at } = await door(gm, room, 'master');
  await ok(ada, 'lock:begin', { target });
  for (let left = 2; left >= 0; left--) {
    const { limit, wear } = await ok(ada, 'lock:turn', { angle: wrongOf(room) });
    assert.deepEqual([limit, wear > 0], [0, true]);
    await until(() => of(ada, 'lock:broken').length === 3 - left);
    assert.equal(of(ada, 'lock:broken').at(-1).left, left);
  }
  assert.equal(of(ada, 'lock:broken').at(-1).wait, 'gm');
  await refused(ada, 'lock:turn', { angle: angleOf(room) });
  await refused(ada, 'lock:begin', { target });
  await refused(ada, 'lock:restore', { target });
  assert.deepEqual((await ok(gm, 'lock:status', { target })).heroes, [{ name: 'Ada', left: 0 }]);
  await ok(gm, 'lock:restore', { target });
  assert.equal((await ok(ada, 'lock:begin', { target })).left, TRIES);

  // En combat : seulement pendant son tour, et chaque tour rend trois essais.
  const { token: orc } = await ok(gm, 'map:add_token', { token: { name: 'Orc', type: 'monster', x: 400, y: 400, hp: 5, maxHp: 5 } });
  await ok(gm, 'turn:roll_initiative');
  await ok(gm, 'turn:set', { id: orc.id });
  await refused(ada, 'lock:begin', { target });
  await refused(ada, 'lock:turn', { angle: 0 });
  await ok(gm, 'turn:set', { slot: hero.slot });
  await ok(ada, 'lock:begin', { target });
  Object.values(Object.values(room.picks)[0].heroes)[0].left = 1;
  await ok(ada, 'lock:turn', { angle: wrongOf(room) });
  await until(() => of(ada, 'lock:broken').length === 4);
  assert.equal(of(ada, 'lock:broken').at(-1).wait, 'turn');
  await refused(ada, 'lock:begin', { target });
  await ok(gm, 'turn:set', { id: orc.id });
  await ok(gm, 'turn:set', { slot: hero.slot });
  assert.equal((await ok(ada, 'lock:begin', { target })).left, TRIES);
  assert.equal(at().isLocked, true);
});

test('l’usure suit le crochet : ni partir ni marteler tous les angles ne la remet à zéro', async t => {
  const { gm, ada, room } = await table(t), { target } = await door(gm, room, 'easy');
  await ok(ada, 'lock:begin', { target });
  await ok(ada, 'lock:turn', { angle: wrongOf(room) });
  await wait(300);
  const { wear } = await ok(ada, 'lock:release');
  assert.ok(wear > 0.12, `usure ${wear}`);
  await ok(ada, 'lock:leave');
  assert.equal((await ok(ada, 'lock:begin', { target })).wear, wear);
  let probes = 0;
  while (!of(ada, 'lock:broken').length && probes < 40) { await ok(ada, 'lock:turn', { angle: wrongOf(room) }); await ok(ada, 'lock:release'); probes++; await settle(ada); }
  assert.ok(probes <= 12, `${probes} pressions`);
});

test('un coffre crocheté montre son contenu si le MJ l’a voulu et ouvre sa porte ; caché, il ne répond pas', async t => {
  const { gm, ada, bob, room } = await table(t), { target: { doorId } } = await door(gm, room, 'hard');
  const { prop } = await ok(gm, 'prop:add', { propData: { name: 'Coffre', x: 230, y: 230, revealedDoc: 'Une carte au trésor', linkedDoorId: doorId, lock: { level: 'simple', reveal: true } } });
  const target = { propId: prop.id };
  await settle(ada, gm);
  const seen = ada.view.state.map.props[0];
  assert.deepEqual([seen.canPick, 'lock' in seen, 'revealedDoc' in seen], [true, false, false]);
  await ok(gm, 'prop:move', { propId: prop.id, x: 900, y: 900 });
  await refused(ada, 'lock:begin', { target });
  await ok(gm, 'prop:move', { propId: prop.id, x: 230, y: 230 });
  await ok(ada, 'lock:begin', { target });
  await ok(ada, 'lock:turn', { angle: Object.entries(room.picks).find(([key]) => key.includes(prop.id))[1].angle });
  await until(() => !room.map.props[0].lock.locked);
  await settle(ada, bob);
  assert.deepEqual([ada.view.state.map.props[0].revealedDoc, ada.view.state.map.props[0].stateLabel, ada.view.state.map.props[0].canPick], ['Une carte au trésor', 'Ouvert', undefined]);
  assert.equal(room.map.walls.find(w => w.id === doorId).isOpen, true);
  await refused(ada, 'lock:begin', { target });
});

test('jet de dé : même porte, un essai par jet, résultat montré à la table', async t => {
  const { gm, ada, bob, room } = await table(t), { target, at } = await door(gm, room, 'easy');
  await refused(ada, 'lock:roll');
  await ok(ada, 'lock:begin', { target });
  let last, count = 0;
  for (;;) {
    last = await ok(ada, 'lock:roll');
    assert.equal(last.formula, '1d20+4');
    assert.equal(last.opened, last.total >= LEVELS.easy.dc);
    count++;
    if (last.opened) break;
    assert.equal(last.left, 3 - (count - 1) % 3 - 1);
    if (!last.left) { await ok(gm, 'lock:restore', { target }); }
  }
  assert.equal(at().isOpen, true);
  await settle(bob);
  assert.equal(of(bob, 'dice:result').length, count);
  assert.equal(of(bob, 'dice:result')[0].label, 'Ada, crochetage');
  assert.equal(JSON.stringify(of(bob, 'dice:result')).includes('"dc"'), false);
});

test('une serrure suit la scène, pas le compte des essais ; le MJ annule un réglage', async t => {
  const { app, gm, ada, room } = await table(t), { target, at } = await door(gm, room, 'hard');
  await ok(ada, 'lock:begin', { target });
  const game = app.services.tools.gameOf(room);
  assert.equal(JSON.stringify(game).includes('picks'), false);
  assert.equal(game.scenes[0].walls[0].lockLevel, 'hard');
  await ok(gm, 'lock:set', { target, level: null });
  await refused(ada, 'lock:begin', { target });
  await ok(gm, 'map:undo');
  assert.equal(at().lockLevel, 'hard');
  await refused(gm, 'lock:set', { target, level: 'impossible' });
  // Sans difficulté, une porte verrouillée reste affaire de clé, comme avant.
  game.scenes[0].walls[0].lockLevel = 'nawak';
  await app.services.tools.applyGame(room, game);
  assert.equal('lockLevel' in room.map.walls[0], false);
  assert.equal((await call(ada, 'lock:begin', { target: { doorId: room.map.walls[0].id } })).success, false);
});
