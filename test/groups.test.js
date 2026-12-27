'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { table, ok, refused, call, settle } = require('./support/table');

async function camp(t) {
  const all = await table(t), { gm, room } = all;
  const add = async (name, x, y, more = {}) => (await ok(gm, 'map:add_token', { token: { name, x, y, hp: 20, maxHp: 20, ...more } })).token.id;
  const ids = [await add('Gobelin', 400, 400), await add('Gobelin 2', 450, 400), await add('Ogre', 400, 500)];
  return { ...all, ids, add, at: id => { const token = room.map.tokens.find(item => item.id === id); return token && [token.x, token.y]; }, tokenOf: id => room.map.tokens.find(item => item.id === id) };
}

test('un groupe avance d’un bloc ou pas du tout, et s’annule en une fois', async t => {
  const { gm, ada, ids, at, tokenOf, room } = await camp(t);
  await refused(ada, 'group:move', { tokenIds: ids, dx: 10, dy: 0 });
  await ok(gm, 'group:move', { tokenIds: ids, dx: 100, dy: 50 });
  assert.deepEqual(ids.map(at), [[500, 450], [550, 450], [500, 550]]);
  await ok(gm, 'map:undo');
  assert.deepEqual(ids.map(at), [[400, 400], [450, 400], [400, 500]]);

  await ok(gm, 'map:add_wall', { wall: { x1: 600, y1: 300, x2: 600, y2: 600, wallType: 'wall' } });
  assert.match((await call(gm, 'group:move', { tokenIds: ids, dx: 160, dy: 0 })).error, /Gobelin 2 est arrêté/);
  assert.deepEqual(ids.map(at), [[400, 400], [450, 400], [400, 500]]);
  await ok(gm, 'group:move', { tokenIds: ids, dx: 160, dy: 0, ignoreWalls: true });
  await ok(gm, 'map:undo');

  tokenOf(ids[2]).locked = true;
  const { count, locked } = await ok(gm, 'group:move', { tokenIds: ids, dx: -100, dy: 0 });
  assert.deepEqual([count, locked, at(ids[2])], [2, 1, [400, 500]]);
  room.map.grid.snap = true;
  await ok(gm, 'group:move', { tokenIds: ids.slice(0, 2), dx: 62, dy: 0 });
  assert.equal(at(ids[1])[0] - at(ids[0])[0], 50);
  for (const bad of [{ tokenIds: [], dx: 1, dy: 1 }, { tokenIds: ['inconnu'], dx: 1, dy: 1 }, { tokenIds: ids, dx: 'a', dy: 1 }]) await refused(gm, 'group:move', bad);
});

test('PV, états et visibilité d’un groupe, héros compris', async t => {
  const { gm, ada, ids, tokenOf, room, hero } = await camp(t), everyone = [...ids, hero.id];
  const fiche = room.characters.find(c => c.name === 'Ada'), before = fiche.hp;
  await ok(gm, 'group:adjust_hp', { tokenIds: everyone, change: -5 });
  assert.deepEqual([...ids.map(id => tokenOf(id).hp), fiche.hp], [15, 15, 15, before - 5]);
  await settle(ada);
  await ok(gm, 'map:undo');
  assert.deepEqual([...ids.map(id => tokenOf(id).hp), fiche.hp], [20, 20, 20, before]);
  await ok(gm, 'group:adjust_hp', { tokenIds: ids, change: -500 });
  assert.equal(tokenOf(ids[0]).hp, 0);
  for (const change of [0, 1.5, '5', 10000]) await refused(gm, 'group:adjust_hp', { tokenIds: ids, change });

  await ok(gm, 'group:set_condition', { tokenIds: everyone, conditionId: 'poisoned', duration: 2 });
  assert.ok(everyone.every(id => tokenOf(id).conditions.some(c => c.id === 'poisoned' && c.duration === 2)));
  await ok(gm, 'group:remove_condition', { tokenIds: ids, conditionId: 'poisoned' });
  assert.ok(ids.every(id => !tokenOf(id).conditions.length) && tokenOf(hero.id).conditions.length === 1);
  await refused(gm, 'group:set_condition', { tokenIds: ids, conditionId: 'inventé' });

  await ok(gm, 'campaign:update_settings', { settings: { vision: false } });
  await ok(gm, 'group:hide', { tokenIds: ids, hidden: true });
  await settle(ada);
  assert.ok(!ada.view.state.map.tokens.some(token => ids.includes(token.id)));
  await ok(gm, 'group:hide', { tokenIds: ids, hidden: false });
  await settle(ada);
  assert.equal(ada.view.state.map.tokens.filter(token => ids.includes(token.id)).length, 3);
});

test('copier, coller dans une autre scène et supprimer un groupe', async t => {
  const { gm, ada, ids, tokenOf, room, hero } = await camp(t);
  await refused(gm, 'group:paste', { center: { x: 0, y: 0 } });
  await refused(gm, 'group:copy', { tokenIds: [hero.id] });
  await ok(gm, 'group:adjust_hp', { tokenIds: [ids[2]], change: -8 });
  assert.equal((await ok(gm, 'group:copy', { tokenIds: [...ids, hero.id] })).count, 3);
  const { tokenIds } = await ok(gm, 'group:paste', { center: { x: 1000, y: 1000 } });
  assert.deepEqual(tokenIds.map(id => { const { name, x, y, hp } = tokenOf(id); return [name, x, y, hp]; }), [['Gobelin 3', 975, 950, 20], ['Gobelin 4', 1025, 950, 20], ['Ogre 2', 975, 1050, 12]]);
  await ok(gm, 'map:undo');
  assert.equal(room.map.tokens.length, 4);
  await ok(gm, 'group:remove', { tokenIds: ids });
  assert.equal(room.map.tokens.length, 1);
  await ok(gm, 'map:undo');
  assert.equal(room.map.tokens.length, 4);

  const { scene } = await ok(gm, 'scene:create', { name: 'Cave' });
  await ok(gm, 'scene:switch', { sceneId: scene.id, transportPlayers: false });
  await ok(gm, 'group:paste', { center: { x: 300, y: 300 } });
  assert.deepEqual(room.map.tokens.filter(token => token.type !== 'player').map(token => token.name), ['Gobelin', 'Gobelin 2', 'Ogre']);
  for (const center of [undefined, { x: 'a', y: 1 }]) await refused(gm, 'group:paste', { center });
  await refused(ada, 'group:remove', { tokenIds: [hero.id] });
});
