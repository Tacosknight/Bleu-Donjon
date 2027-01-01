'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const Rooms = require('../public/js/shared/rooms');
const Own = require('../public/js/shared/own-rooms');
const Dungeon = require('../public/js/shared/dungeon');
const Dwellers = require('../public/js/shared/dwellers');
const Encounters = require('../public/js/shared/encounters');
const { table, ok, settle } = require('./support/table');

const data = JSON.parse(fs.readFileSync(path.join(__dirname, '../src/data/srd/fr.json')));
const creatures = new Map(data.creatures.map(entry => [entry.id, entry])), items = new Map(data.items.map(entry => [entry.id, entry]));
const dice = seed => () => { seed = (seed * 48271) % 2147483647; return seed / 2147483647; };
const LEVELS = [3, 3, 3, 3];
const draw = more => Dungeon.draw({ creatures, items, levels: LEVELS, ...more });
const at = (board, { x, y }) => Rooms.roomAt(board, x, y);

test('un coffre et un levier tiennent dans chaque salle sans énigme, sans gêner un passage', () => {
  for (const id of Object.keys(Rooms.ROOMS)) {
    const full = Rooms.equip(id, ['lever', 'chest']);
    if (!Rooms.canEquip(id)) { assert.equal(Rooms.readBoard({ rooms: [{ id: full, x: 0, y: 0, turn: 0 }], gates: {} }), null); continue; }
    const base = Rooms.ROOMS[id], room = Rooms.readBoard({ rooms: [{ id: full, x: 0, y: 0, turn: 0 }], gates: {} }) && Rooms.build(Rooms.single(full)).rooms[0].room;
    const added = [...Rooms.devicesOf(room).keys()].filter(key => !Rooms.devicesOf(base).has(key));
    assert.deepEqual(added.map(key => key.split(':')[0]).sort(), ['chest', 'lever'], id);
    assert.deepEqual(Own.troubles(room), { cut: [], tight: [], lost: [] }, id);
    // Un meuble ne bouge pas quand l'autre arrive ou part.
    for (const kind of Rooms.EXTRAS) assert.ok(Rooms.devicesOf(Rooms.build(Rooms.single(`${id}+${kind}`)).rooms[0].room).has(added.find(key => key.startsWith(kind))), id);
  }
  for (const bad of ['A01+lever+chest', 'A01+chest+chest', 'A01+', 'A01+bed', 'Z9+chest', '+chest', '__proto__+chest']) assert.equal(Rooms.readBoard({ rooms: [{ id: bad, x: 0, y: 0, turn: 0 }], gates: {} }), null, bad);
});

test('chaque thème cite des salles du catalogue, en assez grand nombre', () => {
  for (const [key, { rooms, ways, ends }] of Object.entries(Dungeon.THEMES)) {
    for (const id of [...rooms, ...ways, ...ends]) assert.ok(Rooms.ROOMS[id] && Rooms.canEquip(id), id);
    assert.ok(ends.every(id => rooms.includes(id)), key);
    assert.ok(new Set([...rooms, ...ways]).size >= Dungeon.SIZES.large.rooms, key);
  }
});

test('quatre cents donjons : tous reliés, sans alerte, avec un levier toujours atteint avant sa porte', () => {
  const random = dice(7), seen = new Set();
  let loops = 0, trapped = 0;
  for (let round = 0; round < 400; round++) {
    const theme = Object.keys(Dungeon.THEMES)[round % 7], size = Object.keys(Dungeon.SIZES)[round % 3], mood = Object.keys(Dungeon.MOODS)[round % 4 % 3];
    const { board, start, end } = draw({ theme, size, mood, random }), where = `${round} ${theme} ${size}`, first = at(board, start), last = at(board, end);
    assert.equal(board.rooms.length, Dungeon.SIZES[size].rooms, where);
    assert.equal(new Set(board.rooms.map(({ id }) => id.split('+')[0])).size, board.rooms.length, where);
    assert.deepEqual(Rooms.warnings(board), [], where);
    assert.deepEqual(Rooms.readBoard(board), board, where);
    assert.equal(Rooms.explore(board, [first]).size, board.rooms.length, where);
    const map = Rooms.build(board);
    assert.equal(map.entries.length, 1, where);
    // Sans levier, la salle finale reste fermée.
    const idle = { ...board, rooms: board.rooms.map(({ devices: _devices, ...room }) => room) };
    const shut = Rooms.explore(idle, [at(idle, start)]);
    assert.ok(!shut.has(at(idle, end)), where);
    assert.ok(Object.values(board.gates).filter(gate => gate === 'locked').length === (size === 'small' ? 1 : 2), where);
    // Une seule porte mène à la fin.
    assert.equal(Object.keys(Rooms.SIDES).filter(side => Rooms.gateOf(board, last, side) !== 'closed').length, 1, where);
    // Fin : rencontre élevée et coffre rempli. Entrée : personne.
    assert.ok(!first.dwellers, where);
    assert.equal(Encounters.rate(Dwellers.xpOf(last.dwellers.creatures, creatures), LEVELS), 'high', where);
    const prize = Object.values(last.devices).filter(({ loot }) => loot).map(({ loot }) => loot);
    assert.ok(prize.some(loot => loot.coins && loot.items.some(({ id }) => items.get(id).rarity)), where);
    assert.equal(map.traps.length, Object.keys(board.traps).length, where);
    assert.ok(map.traps.length >= Dungeon.SIZES[size].traps - 1 && map.traps.length <= Dungeon.SIZES[size].traps, where);
    for (const { x, y } of map.traps) assert.equal(map.grid[Math.floor(y)][Math.floor(x)], '.', where);
    const open = new Set(Rooms.passagesOf(board)).size;
    if (open > board.rooms.length) loops++;
    trapped += map.traps.length;
    seen.add(JSON.stringify(board));
  }
  assert.equal(seen.size, 400);
  assert.ok(loops > 40 && trapped > 600, `${loops} ${trapped}`);
});

test('les choix du MJ sont suivis ; sans héros, le donjon se tire sans monstre', () => {
  const random = dice(3);
  for (let round = 0; round < 60; round++) {
    const { board } = draw({ size: 'large', levers: false, traps: false, random });
    assert.ok(!board.traps && !Object.values(board.gates).includes('locked'));
    assert.ok(board.rooms.every(({ id }) => !id.includes('lever')));
  }
  const part = mood => { let some = 0; for (let round = 0; round < 60; round++) some += draw({ mood, theme: 'crypt', size: 'large', random }).board.rooms.filter(({ dwellers }) => dwellers).length; return some; };
  assert.ok(part('calm') < part('normal') && part('normal') < part('harsh'));
  assert.ok(draw({ levels: [], random }).board.rooms.every(({ dwellers }) => !dwellers));
  for (const bad of [{ theme: 'x' }, { size: 'x' }, { mood: 'x' }, { theme: '__proto__' }]) assert.equal(draw({ ...bad, random }), null);
});

test('les pièges du plan se lisent strictement et suivent les passages', () => {
  const rooms = [{ id: 'A01', x: 1, y: 1, turn: 0 }, { id: 'B05', x: 2, y: 1, turn: 1 }], gates = { 'v:1:1': 'open' }, plan = traps => Rooms.readBoard({ rooms, gates, traps });
  for (const bad of ['x', [], { 'v:2:1': null }, { 'v:2:1': { kind: 'secret_passage', at: 0 } }, { 'v:2:1': { kind: 'pit', at: 8 } }, { 'v:2:1': { kind: 'pit' } }]) assert.equal(plan(bad), null, JSON.stringify(bad));
  assert.equal(plan({ 'h:1:1': { kind: 'pit', at: 0 } }).traps, undefined);
  for (const key of ['v:1:1', 'v:2:1']) for (let n = 0; n < 8; n++) {
    const map = Rooms.build(plan({ [key]: { kind: 'snare', at: n } })), [trap] = map.traps;
    assert.equal(map.grid[Math.floor(trap.y)][Math.floor(trap.x)], '.');
    assert.ok(Math.abs(trap.x - (key === 'v:2:1' ? 24 : 0)) <= 2);
  }
  // Une porte verrouillée sans levier reste signalée ; avec un levier derrière elle aussi.
  const locked = { ...gates, 'v:2:1': 'locked' }, lever = id => [...Rooms.devicesOf(Rooms.roomOf({}, id)).keys()].find(key => key.startsWith('lever'));
  const set = (index, id) => Rooms.readBoard({ gates: locked, rooms: rooms.map((room, n) => (n === index ? { ...room, id, devices: { [lever(id)]: { door: 'v:2:1' } } } : room)) });
  assert.deepEqual(Rooms.warnings(Rooms.readBoard({ rooms, gates: locked })), ['locked']);
  assert.deepEqual(Rooms.warnings(set(0, 'A01+lever')), []);
  assert.deepEqual(Rooms.warnings(set(1, 'B05+lever')), ['locked']);
});

test('un donjon se crée sur la table : portes, leviers, coffres et pièges cachés aux joueurs', async t => {
  const { gm, ada, room } = await table(t), { board } = draw({ theme: 'crypt', size: 'large', random: dice(21) });
  const post = async body => (await fetch(`${gm.url}/api/scenes/rooms?roomId=table`, { method: 'POST', headers: { Cookie: gm.cookie, 'Content-Type': 'application/json' }, body: JSON.stringify(body) })).json();
  const { sceneId, error } = await post({ board, language: 'fr' }), scene = room.scenes.find(item => item.id === sceneId);
  assert.ok(scene, error);
  assert.equal(scene.traps.length, Object.keys(board.traps).length);
  assert.ok(scene.traps.every(({ revealed, damage }) => !revealed && damage > 0));
  const levers = scene.props.filter(prop => prop.device?.kind === 'lever' && prop.device.actions.length), locked = scene.walls.filter(wall => wall.isLocked).map(({ id }) => id);
  assert.equal(locked.length, 2);
  for (const id of locked) assert.ok(levers.some(({ device }) => device.actions.some(action => action.doorId === id)));
  assert.deepEqual(scene.layout, board);
  // Ajouté à la scène ouverte, il se retire d'un coup, pièges compris.
  const before = (room.map.traps || []).length;
  const added = await post({ board, add: { x: 0, y: 0 }, sceneId: room.activeSceneId, language: 'fr' });
  assert.ok(added.success, added.error);
  assert.equal(room.map.traps.length, before + scene.traps.length);
  await settle(ada);
  const seen = await ok(ada, 'map:get_state', { roomId: 'table' });
  assert.doesNotMatch(JSON.stringify(seen), /"trap_|poison_dart|Fosse/);
  await ok(gm, 'map:undo', { roomId: 'table' });
  assert.equal(room.map.traps.length, before);
});
