'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const Rooms = require('../public/js/shared/rooms');

const SIDES = Object.keys(Rooms.SIDES), CELL = 50;
const crosses = (a, b, [x1, y1, x2, y2]) => {
  const turn = (p, q, r) => Math.sign((q[0] - p[0]) * (r[1] - p[1]) - (q[1] - p[1]) * (r[0] - p[0]));
  return turn(a, b, [x1, y1]) !== turn(a, b, [x2, y2]) && turn([x1, y1], [x2, y2], a) !== turn([x1, y1], [x2, y2], b);
};
/** Cases atteintes par un pion carré de `size` cases, d'après la grille, meubles compris. */
function flood(map, from, size) {
  const fits = (x, y) => x >= 0 && y >= 0 && x + size <= map.columns && y + size <= map.rows && [...Array(size).keys()].every(dy => [...Array(size).keys()].every(dx => map.grid[y + dy][x + dx] === '.'));
  assert.ok(fits(...from), `départ ${from}`);
  const seen = new Set([from.join()]), queue = [from];
  while (queue.length) {
    const [x, y] = queue.pop();
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const next = [x + dx, y + dy]; if (!seen.has(next.join()) && fits(...next)) { seen.add(next.join()); queue.push(next); } }
  }
  return seen;
}
const mouth = (side, size) => ({ N: [11, 0], S: [11, 24 - size], W: [0, 11], E: [24 - size, 11] })[side];
const masks = Array.from({ length: 15 }, (_, n) => SIDES.filter((_side, at) => (n + 1) & (1 << at)));
const alone = (id, turn, open) => ({ rooms: [{ id, x: 0, y: 0, turn }], gates: Object.fromEntries(SIDES.map(side => [Rooms.SIDES[side]({ x: 0, y: 0 }), open.includes(side) ? 'open' : 'closed'])) });

test('chaque salle relie ses ouvertures, meubles posés, pour 15 combinaisons, 4 rotations et deux tailles de pion', () => {
  assert.equal(Object.keys(Rooms.ROOMS).length, 66);
  assert.ok(Object.values(Rooms.ROOMS).every(room => Object.hasOwn(Rooms.CATEGORIES, room.category) && room.about && room.play && room.variant));
  for (const id of Object.keys(Rooms.ROOMS)) for (const turn of [0, 1, 2, 3]) for (const open of masks) {
    const map = Rooms.build(alone(id, turn, open));
    for (const size of [1, 2]) {
      const seen = flood(map, mouth(open[0], size), size);
      for (const side of open) assert.ok(seen.has(mouth(side, size).join()), `${id} tour ${turn}, ${open}, pion ${size} : ${side}`);
      // Aucun coin perdu : toute case de sol se rejoint, sauf pour un grand pion.
      if (size === 1) assert.equal(seen.size, map.grid.flat().filter(cell => cell === '.').length, `${id} : case isolée`);
    }
    for (const side of SIDES) assert.equal(map.grid[mouth(side, 1)[1]][mouth(side, 1)[0]] === '.', open.includes(side), `${id} : côté ${side}`);
  }
});
test('les murs suivent la grille : aucun pas permis n’en croise un, aucun pas interdit n’est libre', () => {
  for (const id of Object.keys(Rooms.ROOMS)) for (const turn of [0, 1]) {
    const map = Rooms.build(alone(id, turn, ['N', 'E']));
    for (let y = 0; y < map.rows; y++) for (let x = 0; x < map.columns; x++) for (const [dx, dy] of [[1, 0], [0, 1]]) {
      const a = map.grid[y][x], b = map.grid[y + dy]?.[x + dx];
      if (!b || (a !== '.' && b !== '.')) continue;
      const met = map.walls.filter(wall => crosses([x + 0.5, y + 0.5], [x + dx + 0.5, y + dy + 0.5], wall));
      assert.equal(met.length, a === b ? 0 : 1, `${id} (${x}, ${y})`);
      if (met.length) assert.equal(met[0][4], a === 'L' || b === 'L' ? 'low' : 'wall');
    }
    assert.equal(new Set(map.walls.map(wall => wall.slice(0, 4).join())).size, map.walls.length);
  }
});
test('une lumière n’est jamais dans un mur', () => {
  for (const [id, room] of Object.entries(Rooms.ROOMS)) for (const [x, y] of room.lights) assert.ok(['.', 'L'].includes(room.grid[Math.floor(y)][Math.floor(x)]), `${id} ${x} ${y}`);
});
test('des plateaux tirés au hasard restent traversables, portes comprises', () => {
  let seed = 7;
  const roll = n => { seed = (seed * 48271) % 2147483647; return seed % n; };
  const ids = Object.keys(Rooms.ROOMS);
  for (let round = 0; round < 60; round++) {
    const rooms = [{ id: ids[roll(ids.length)], x: roll(4), y: roll(4), turn: roll(4) }], count = 1 + roll(16);
    for (let tries = 0; rooms.length < count && tries < 400; tries++) {
      const from = rooms[roll(rooms.length)], [dx, dy] = Rooms.STEP[SIDES[roll(4)]], x = from.x + dx, y = from.y + dy;
      if (x >= 0 && y >= 0 && x < 4 && y < 4 && !rooms.some(room => room.x === x && room.y === y)) rooms.push({ id: ids[roll(ids.length)], x, y, turn: roll(4) });
    }
    const board = Rooms.readBoard({ rooms, gates: {} });
    for (const room of rooms) for (const side of SIDES) if (roll(3) === 0) board.gates[Rooms.SIDES[side](room)] = Rooms.beside(board, room, side) ? ['door', 'locked'][roll(2)] : ['open', 'door'][roll(2)];
    const read = Rooms.readBoard(board), map = Rooms.build(read);
    assert.ok(read);
    const start = map.rooms.map(({ ox, oy }) => map.grid.slice(oy + 11, oy + 13).flatMap((row, dy) => row.slice(ox, ox + 24).map((cell, dx) => cell === '.' && [ox + dx, oy + 11 + dy]))).flat().find(Boolean);
    assert.equal(flood(map, start, 1).size, map.grid.flat().filter(cell => cell === '.').length);
    // Une porte ferme exactement une ouverture, sans mur par-dessus.
    for (const { line: [a, b, c, d] } of map.doors) {
      assert.equal(Math.abs(c - a) + Math.abs(d - b), 2);
      const flat = b === d, middle = flat ? [a + 0.5, b] : [a, b + 0.5];
      assert.equal(map.walls.filter(wall => crosses(flat ? [middle[0], b - 0.5] : [a - 0.5, middle[1]], flat ? [middle[0], b + 0.5] : [a + 0.5, middle[1]], wall)).length, 0);
    }
    // Vers l'extérieur du plateau, seules les entrées sont ouvertes.
    const edge = map.grid.flatMap((row, y) => row.map((cell, x) => cell === '.' && (x === 0 || y === 0 || x === map.columns - 1 || y === map.rows - 1))).filter(Boolean).length;
    assert.ok(edge <= map.entries.length * 2);
  }
});
test('un plateau illisible est refusé, un réglage par défaut n’est pas gardé', () => {
  const room = { id: 'A01', x: 0, y: 0, turn: 0 };
  for (const bad of [null, {}, { rooms: [] }, { rooms: [{ ...room, id: 'Z99' }] }, { rooms: [{ ...room, id: 'constructor' }] }, { rooms: [{ ...room, x: 4 }] }, { rooms: [{ ...room, x: 0.5 }] }, { rooms: [{ ...room, turn: 4 }] }, { rooms: [room, room] }, { rooms: Array(17).fill(room) },
    { rooms: [room], gates: { 'h:0:0': '<svg>' } }]) assert.equal(Rooms.readBoard(bad), null, JSON.stringify(bad));
  assert.deepEqual(Rooms.readBoard({ rooms: [{ ...room, extra: 1 }, { ...room, x: 1 }], gates: { 'h:0:0': 'closed', 'v:1:0': 'open', 'v:0:0': 'door', 'h:3:3': 'open' } }),
    { rooms: [room, { ...room, x: 1 }], gates: { 'v:0:0': 'door' } });
});
test('les alertes disent ce qui manque', () => {
  const rooms = [{ id: 'A01', x: 0, y: 0, turn: 0 }, { id: 'A02', x: 1, y: 0, turn: 0 }];
  assert.deepEqual(Rooms.warnings({ rooms, gates: {} }), ['entry']);
  assert.deepEqual(Rooms.warnings({ rooms, gates: { 'v:0:0': 'open' } }), []);
  assert.deepEqual(Rooms.warnings({ rooms, gates: { 'v:0:0': 'open', 'v:1:0': 'closed' } }), ['split']);
  assert.deepEqual(Rooms.warnings({ rooms, gates: { 'v:0:0': 'open', 'v:1:0': 'locked' } }), ['locked']);
  assert.deepEqual(Rooms.warnings({ rooms, gates: { 'v:0:0': 'locked' } }), ['locked']);
  assert.deepEqual(Rooms.warnings({ rooms: [], gates: {} }), []);
});

// --- Salles dessinées par le MJ -------------------------------------------------------------------
const Own = require('../public/js/shared/own-rooms'), Share = require('../public/js/shared/share-files');
/** Salle de douze cases. `more` : ce qui change. */
const drawn = more => ({ ...Own.blank(12), name: 'Ma cave', ...more });
const row = (from, to) => '............'.replace(/./g, (_dot, at) => (at >= from && at <= to ? '#' : '.'));

test('chaque salle du catalogue se copie avec ses murs, ses meubles et ses feux', () => {
  for (const id of Object.keys(Rooms.ROOMS)) {
    const copy = Own.readRoom(Own.fromList(id)), room = Rooms.ROOMS[id];
    assert.deepEqual(Own.compile(copy).grid, room.grid, id);
    assert.deepEqual(copy.lights, room.lights.map(light => light.slice(0, 3)), id);
    assert.deepEqual(Own.troubles(room), { cut: [], tight: [], lost: [] }, id);
  }
});
test('une salle reçue est relue de près', () => {
  const crate = { kind: 'crate', x: 7, y: 7, w: 1, h: 1, turn: 0 };
  const kept = Own.readRoom(drawn({ name: '  Ma \n cave ', category: 'C', pieces: [{ ...crate, art: '<script>', cells: [[0, 0]] }], lights: [[6.53, 6.5, 7]], play: 'Un\u0000 piège\nici', art: '<svg>' }));
  assert.deepEqual(kept, { ...drawn(), category: 'C', pieces: [crate], lights: [[6.5, 6.5, 7]], play: 'Un  piège\nici' });
  const wall = Array.from({ length: 12 }, (_, y) => (y === 1 ? row(1, 1) : row(12, 12)));
  for (const [bad, why] of [[null, /illisible/], [drawn({ name: ' ' }), /nom/], [drawn({ size: 13 }), /sol/], [drawn({ floor: ['.'] }), /sol/], [drawn({ floor: Array(12).fill('<<<<<<<<<<<<') }), /sol/], [drawn({ floor: Array(12).fill(row(0, 11)) }), /une case/],
    [drawn({ pieces: 'x' }), /illisible/], [drawn({ pieces: [null] }), /meuble/], [drawn({ pieces: [{ ...crate, kind: 'constructor' }] }), /meuble/], [drawn({ pieces: [{ ...crate, w: 2 }] }), /meuble/], [drawn({ pieces: [{ ...crate, x: 7.5 }] }), /meuble/], [drawn({ pieces: [{ ...crate, turn: 4 }] }), /meuble/],
    [drawn({ pieces: [{ ...crate, x: 5 }] }), /mur/], [drawn({ floor: wall, pieces: [crate] }), /mur/], [drawn({ pieces: [{ kind: 'statue', x: 8, y: 8, w: 3, h: 2, turn: 0 }] }), /meuble/], [drawn({ pieces: Array(151).fill(crate) }), /150/], [drawn({ lights: Array(17).fill([7, 7, 5]) }), /16/],
    [drawn({ lights: [[7, 7, 99]] }), /feu/], [drawn({ lights: [[7, NaN, 5]] }), /feu/], [drawn({ lights: [[2, 2, 5]] }), /mur/]]) assert.throws(() => Own.readRoom(bad), why, JSON.stringify(bad)?.slice(0, 90));
  assert.equal(Own.readRoom(drawn({ category: 'constructor' })).category, '');
  assert.deepEqual(Share.readRoom(Share.packRoom(kept)), kept);
  assert.throws(() => Share.readBoss(Share.packRoom(kept)), /Assembler un lieu/);
});
test('un meuble tourné occupe ses cases, un pont rouvre le passage', () => {
  const { put } = require('../public/js/shared/room-furniture');
  assert.deepEqual(put('rack', 7, 7, 3, 1, 1).cells.map(String).sort(), ['7,7', '7,8', '7,9']);
  assert.equal(put('fountain', 8, 8, 6).cells.length, put('fountain', 8, 8, 6, 6, 1).cells.length);
  // Posé avant l'eau, le pont passe quand même par-dessus.
  const room = Own.compile(Own.readRoom(drawn({ pieces: [{ kind: 'bridge', x: 11, y: 11, w: 2, h: 2, turn: 0 }, { kind: 'river', x: 11, y: 6, w: 2, h: 12, turn: 0 }] })));
  assert.deepEqual([room.grid[8][11], room.grid[11][11], room.grid[14][12]], ['L', '.', 'L']);
});
test('les passages gênés sont signalés, dans le sens où la salle est posée', () => {
  const see = more => Own.troubles(Own.compile(Own.readRoom(drawn(more))));
  assert.deepEqual(see(), { cut: [], tight: [], lost: [] });
  const north = Array.from({ length: 12 }, (_, y) => (y === 0 ? row(5, 6) : row(12, 12)));
  assert.deepEqual(see({ floor: north }).cut, ['N']);
  assert.deepEqual(see({ floor: Array.from({ length: 12 }, (_, y) => (y === 0 ? row(5, 5) : row(12, 12))) }), { cut: [], tight: ['N'], lost: [] });
  assert.deepEqual(see({ floor: Array.from({ length: 12 }, (_, y) => (y === 0 ? row(1, 1) : y === 1 ? row(0, 1) : row(12, 12))) }).lost, [[6, 6]]);
  assert.deepEqual(see({ floor: ['.###########', ...Array(11).fill(row(0, 11))] }), { cut: ['N', 'E', 'S', 'W'], tight: [], lost: [[6, 6]] });
  // Tournée d'un quart de tour, l'ouverture nord donne à l'est. Fermée, elle ne gêne plus personne.
  const own = { 'own:a': drawn({ floor: north }) }, rooms = [{ id: 'own:a', x: 0, y: 0, turn: 1 }], gates = { 'v:0:0': 'open', 'h:0:1': 'open' };
  assert.deepEqual(Rooms.warnings(Rooms.readBoard({ rooms, own, gates })), []);
  assert.deepEqual(Rooms.warnings(Rooms.readBoard({ rooms, own, gates: { ...gates, 'v:1:0': 'open' } })), ['blocked']);
});
test('un plateau emporte ses salles dessinées, et seulement celles qu’il montre', () => {
  const rooms = [{ id: 'own:a', x: 0, y: 0, turn: 0 }, { id: 'A01', x: 1, y: 0, turn: 0 }], own = { 'own:a': drawn(), 'own:b': drawn() };
  assert.deepEqual(Rooms.readBoard({ rooms, own, gates: {} }), { rooms, gates: {}, own: { 'own:a': drawn() } });
  for (const bad of [undefined, {}, { 'own:a': { ...drawn(), size: 99 } }]) assert.equal(Rooms.readBoard({ rooms, own: bad, gates: {} }), null);
  assert.equal(Rooms.readBoard({ rooms: [{ ...rooms[0], id: 'own:<svg>' }], own: { 'own:<svg>': drawn() }, gates: {} }), null);
  // Un meuble derrière l'entrée : on arrive à côté, sur une case libre.
  const filled = Rooms.readBoard({ rooms: rooms.slice(0, 1), own: { 'own:a': drawn({ pieces: [{ kind: 'pool', x: 9, y: 6, w: 6, h: 4, turn: 0 }] }) }, gates: { 'h:0:0': 'open' } }), map = Rooms.build(filled);
  assert.equal(map.grid[Math.floor(map.start.y)][Math.floor(map.start.x)], '.');
  assert.doesNotMatch(Rooms.draw(map), /Ma cave/);
});

test('les mécanismes gardent leurs liens quand la salle tourne, et les perdent avec leur cible', () => {
  const rooms = [{ id: 'C04', x: 0, y: 0, turn: 0 }, { id: 'J03', x: 1, y: 0, turn: 0 }, { id: 'J04', x: 2, y: 0, turn: 0 }];
  const [valve] = [...Rooms.devicesOf(Rooms.ROOMS.C04).keys()].filter(key => key.startsWith('valve')), [trap] = [...Rooms.devicesOf(Rooms.ROOMS.J03).keys()].filter(key => key.startsWith('trapdoor')), [arrival] = [...Rooms.devicesOf(Rooms.ROOMS.J04).keys()].filter(key => key.startsWith('trapdoor'));
  const board = Rooms.readBoard({ rooms: [{ ...rooms[0], devices: { [valve]: { who: 'free', door: 'v:1:0', junk: 1, text: 'x' }, 'valve:0:0': { who: 'gm' } } }, { ...rooms[1], devices: { [trap]: { to: `2:0/${arrival}` } } }, { ...rooms[2], devices: {} }], gates: { 'v:1:0': 'door' } });
  assert.deepEqual(board.rooms.map(room => room.devices), [{ [valve]: { who: 'free', door: 'v:1:0' } }, { [trap]: { to: `2:0/${arrival}` } }, undefined]);
  assert.deepEqual(Rooms.readBoard(board), board);
  for (const turn of [0, 1, 2, 3]) {
    const map = Rooms.build(Rooms.readBoard({ ...board, rooms: board.rooms.map((room, at) => (at ? room : { ...room, turn })) })), device = map.devices.find(({ id }) => id === `0:0/${valve}`);
    assert.equal(device.door, 'v:1:0');
    assert.equal(map.grid[Math.floor(device.y)][Math.floor(device.x)], 'L', `tour ${turn}`);
  }
  assert.equal(Rooms.readBoard({ ...board, gates: {} }).rooms[0].devices[valve].door, undefined);
  assert.equal(Rooms.readBoard({ rooms: board.rooms.slice(0, 2), gates: {} }).rooms[1].devices, undefined);
  const bad = devices => Rooms.readBoard({ rooms: [{ ...rooms[0], devices }], gates: {} });
  for (const devices of [null, [], 'x', { [valve]: null }, { [valve]: { who: 'tous' } }, { [valve]: { text: 'a'.repeat(2001) } }, { [valve]: { lock: 'constructor' } }]) assert.equal(bad(devices), null, JSON.stringify(devices)?.slice(0, 60));
  // Tous les meubles à actionner du catalogue ont un dessin pour leurs deux états.
  const { KINDS, artOf } = require('../public/js/shared/room-furniture');
  for (const [kind, { device, w, h }] of Object.entries(KINDS)) if (device) assert.doesNotMatch(artOf({ kind, x: 0, y: 0, w, h, turn: 1 }, undefined, 'on'), /NaN|undefined/, kind);
});

// --- Côté serveur --------------------------------------------------------------------------------
const { ok, refused, table, settle } = require('./support/table');
const post = async (socket, body, roomId = 'table') => {
  const response = await fetch(`${socket.url}/api/scenes/rooms?roomId=${roomId}`, { method: 'POST', headers: { Cookie: socket.cookie, 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  return { status: response.status, ...await response.json() };
};
const PLAN = { rooms: [{ id: 'A01', x: 1, y: 1, turn: 0 }, { id: 'F03', x: 2, y: 1, turn: 1 }], gates: { 'v:1:1': 'open', 'v:2:1': 'locked' } };

test('un lieu assemblé devient une scène à part, avec murs, porte, lumières, notes et plan', async t => {
  const { gm, ada, room, app } = await table(t), active = room.activeSceneId;
  for (const [socket, body, status] of [[ada, { board: PLAN }, 403], [gm, { board: { rooms: [{ id: '<svg>', x: 0, y: 0, turn: 0 }] } }, 400], [gm, {}, 400]]) assert.equal((await post(socket, body)).status, status);
  assert.equal(room.scenes.length, 1);
  assert.deepEqual(Object.keys(room.assets || {}), []);
  ada.received.length = 0;
  const { status, sceneId, error } = await post(gm, { board: PLAN, name: 'Repaire secret', night: true, notes: { '1:1': 'Idée <b>secrète</b>', '3:3': 'nulle part' } });
  assert.equal(status, 200, error);
  const scene = room.scenes.find(item => item.id === sceneId), map = Rooms.build(PLAN);
  assert.equal(room.activeSceneId, active);
  assert.equal(scene.walls.length, map.walls.length + 1);
  assert.deepEqual(scene.walls.filter(wall => wall.wallType === 'door').map(wall => [wall.x1, wall.y1, wall.x2, wall.y2, wall.isLocked]), [[1200, 550, 1200, 650, true]]);
  for (const wall of scene.walls.filter(item => item.wallType === 'low')) assert.deepEqual([wall.blocksMovement, wall.blocksLight], [true, false]);
  assert.equal(scene.lights.length, Rooms.ROOMS.A01.lights.length + Rooms.ROOMS.F03.lights.length);
  assert.equal(scene.lightingMode, 'night');
  assert.deepEqual(scene.notes.map(note => note.text), ['Idée <b>secrète</b>']);
  assert.deepEqual(scene.layout, PLAN);
  const { width, height } = await require('sharp')(app.services.assetService.fileOf(Object.keys(room.assets)[0])).metadata();
  assert.deepEqual([width * scene.background.scale, height * scene.background.scale], [2400, 1200]);
  await settle(gm, ada);
  const leaks = /secr|Repaire|"walls":\[\{|layout|A01/;
  assert.doesNotMatch(JSON.stringify(ada.received), leaks, 'rien ne part avant l’ouverture');
  await ok(gm, 'scene:switch', { sceneId });
  await settle(gm, ada);
  const hero = scene.tokens.find(item => item.type === 'player');
  assert.ok(hero.x > 250 && hero.x < 700 && hero.y > 450 && hero.y < 750, 'les héros arrivent à l’entrée');
  assert.doesNotMatch(JSON.stringify(ada.received), /secrète|"layout"|"A01"|Vestibule/, 'ni notes, ni plan, ni nom de salle');
  const { projectMap } = require('../src/security/projections');
  for (const role of ['observer', 'screen', 'player']) assert.doesNotMatch(JSON.stringify(projectMap(room, { role, identityId: 'x' })), /secrète|layout|Vestibule/);
  // Le plan survit à une copie et à une relecture ; un plan abîmé disparaît sans gêner la scène.
  const { normalizeScene } = require('../src/rules/scene');
  assert.deepEqual(normalizeScene(structuredClone(scene)).layout, PLAN);
  assert.equal('layout' in normalizeScene({ ...structuredClone(scene), layout: { rooms: 'x' } }), false);
});
test('des salles s’ajoutent à la scène ouverte, sans couper un mur, et se retirent d’un coup', async t => {
  const { gm, ada, room, app } = await table(t), sceneId = room.activeSceneId, one = { rooms: [{ id: 'D01', x: 0, y: 0, turn: 0 }], gates: { 'h:0:0': 'open' } };
  const add = (at, more) => post(gm, { board: one, name: 'Crypte', add: at, sceneId, notes: { '0:0': 'Présence' }, ...more });
  await ok(gm, 'map:add_wall', { wall: { x1: 1000, y1: 1000, x2: 1400, y2: 1000 } });
  const before = structuredClone({ walls: room.map.walls, lights: room.map.lights, notes: room.map.notes || [], images: room.map.images || [] });
  for (const [at, pattern] of [[{ x: 800, y: 600 }, /mur/], [{ x: 25, y: 0 }, /hors/], [{ x: -50, y: 0 }, /hors/], [{ x: 15000, y: 0 }, /hors/]]) { const { status, error } = await add(at); assert.equal(status, 400); assert.match(error, pattern); }
  assert.match((await add({ x: 0, y: 1000 }, { sceneId: 'autre' })).error, /scène vient de changer/);
  assert.equal(Object.keys(room.assets || {}).length, 0, 'un refus ne laisse pas d’image');
  // Le long d'un mur : permis, c'est là qu'on se raccorde.
  const { status, error } = await add({ x: 600, y: 1000 });
  assert.equal(status, 200, error);
  assert.equal(room.map.images.length, 1);
  assert.deepEqual([room.map.images[0].x, room.map.images[0].y, room.map.images[0].w], [1200, 1600, 1200]);
  assert.equal(room.map.walls.length, before.walls.length + Rooms.build(one).walls.length);
  assert.equal(room.activeSceneId, sceneId);
  await settle(gm, ada);
  assert.doesNotMatch(JSON.stringify(ada.received), /Présence|Crypte/);
  await ok(gm, 'map:undo');
  assert.deepEqual({ walls: room.map.walls, lights: room.map.lights, notes: room.map.notes || [], images: room.map.images || [] }, before);
  assert.equal(app.services.roomManager.getRoom('table'), room);
});

test('une salle dessinée se range, se pose, et la scène garde sa propre copie', async t => {
  const { gm, ada, room } = await table(t), mine = drawn({ name: 'Cave du secret', play: 'Piège caché', pieces: [{ kind: 'shelf', x: 7, y: 8, w: 3, h: 1, turn: 1 }], lights: [[8.5, 6.5, 6]] });
  await refused(gm, 'library:create', { type: 'room', name: 'Cave', data: { ...mine, size: 40 } }, /sol/);
  await refused(ada, 'library:create', { type: 'room', name: 'Cave', data: mine });
  const { result } = await ok(gm, 'library:create', { type: 'room', name: mine.name, data: mine });
  assert.deepEqual(result.room, mine);
  await refused(gm, 'library:instantiate', { id: result.id }, /Assembler un lieu/);
  const renamed = await ok(gm, 'library:update', { id: result.id, fields: { room: { ...mine, name: 'Cave du secret ancien' } } });
  assert.deepEqual([renamed.result.name, renamed.result.room.name], ['Cave du secret ancien', 'Cave du secret ancien']);
  await refused(gm, 'library:update', { id: result.id, fields: { boss: {} } }, /boss/);

  const id = `own:${result.id}`, board = { rooms: [{ id, x: 0, y: 0, turn: 0 }, { id: 'H02', x: 1, y: 0, turn: 2 }], gates: { 'v:0:0': 'open' }, own: { [id]: mine } };
  assert.equal((await post(gm, { board: { ...board, own: { [id]: { ...mine, pieces: [{ kind: '<svg>' }] } } } })).status, 400);
  ada.received.length = 0;
  const { status, sceneId, error } = await post(gm, { board, name: 'Repaire' });
  assert.equal(status, 200, error);
  await ok(gm, 'library:delete', { id: result.id });
  await ok(gm, 'scene:switch', { sceneId });
  await settle(gm, ada);
  const scene = room.scenes.find(item => item.id === sceneId), { normalizeScene } = require('../src/rules/scene');
  assert.deepEqual(scene.layout, board);
  assert.deepEqual(normalizeScene(structuredClone(scene)).layout, board);
  assert.ok(Rooms.build(scene.layout).walls.length < scene.walls.length + 1);
  assert.doesNotMatch(JSON.stringify(ada.received), /secret|Piège|"layout"|own:|shelf/i);
});
test('un lieu aux murs innombrables est refusé sans laisser d’image', async t => {
  const { gm, room } = await table(t), floor = Array.from({ length: 20 }, (_, y) => (y % 2 ? '.'.repeat(20) : '#.'.repeat(10)));
  const rooms = Array.from({ length: 16 }, (_, at) => ({ id: 'own:a', x: at % 4, y: Math.floor(at / 4), turn: 0 }));
  const { status, error } = await post(gm, { board: { rooms, gates: {}, own: { 'own:a': { ...Own.blank(20), name: 'Damier', floor } } } });
  assert.deepEqual([status, /trop de murs/.test(error)], [400, true], error);
  assert.deepEqual([room.scenes.length, Object.keys(room.assets || {}).length], [1, 0]);
});

test('un lieu créé a ses mécanismes prêts : la vanne ouvre la porte, la trappe mène à l’autre, le coffre garde son secret', async t => {
  const { gm, ada, room } = await table(t), key = (id, kind) => [...Rooms.devicesOf(Rooms.ROOMS[id]).keys()].find(item => item.startsWith(kind));
  const valve = key('C04', 'valve'), trap = key('J03', 'trapdoor'), arrival = key('J04', 'trapdoor'), chest = ['J03', 'J04', 'C04'].map(id => [id, key(id, 'chest')]).find(([, found]) => found);
  const rooms = ['C04', 'J03', 'J04'].map((id, x) => ({ id, x, y: 0, turn: x, devices: { ...(id === 'C04' && { [valve]: { who: 'free', door: 'v:1:0' } }), ...(id === 'J03' && { [trap]: { to: `2:0/${arrival}` } }), ...(chest?.[0] === id && { [chest[1]]: { text: 'Rubis maudit', lock: 'hard' } }) } }));
  const board = Rooms.readBoard({ rooms, gates: { 'v:0:0': 'open', 'v:1:0': 'locked' } });
  const { status, sceneId, error } = await post(gm, { board, name: 'Cave' });
  assert.equal(status, 200, error);
  await ok(gm, 'scene:switch', { sceneId });
  const { map } = room, built = Rooms.build(board), hero = map.tokens.find(token => token.type === 'player'), prop = id => map.props[built.devices.findIndex(device => device.id === id)];
  assert.equal(map.props.length, built.devices.length);
  const wheel = prop(`0:0/${valve}`), hatch = prop(`1:0/${trap}`), goal = prop(`2:0/${arrival}`), door = map.walls.find(wall => wall.wallType === 'door');
  assert.deepEqual([wheel.device.who, wheel.device.actions, wheel.look.kind], ['free', [{ type: 'door', doorId: door.id, state: 'toggle' }], 'valve']);
  Object.assign(hero, { x: wheel.x, y: wheel.y + 50 });
  await ok(ada, 'prop:use', { propId: wheel.id });
  assert.deepEqual([door.isOpen, door.isLocked], [true, false]);
  await ok(gm, 'prop:use', { propId: hatch.id, tokenId: hero.id });
  assert.ok(Math.hypot(hero.x - goal.x, hero.y - goal.y) <= 36);
  await settle(ada);
  if (chest) assert.equal(map.props.filter(item => item.revealedDoc === 'Rubis maudit' && item.lock.level === 'hard').length, 1);
  assert.doesNotMatch(JSON.stringify(ada.received), /Rubis|"who"|doorId|"actions"/);
  const { normalizeScene } = require('../src/rules/scene');
  assert.deepEqual(normalizeScene(structuredClone(map)).layout, board);
  // Ajoutées à une scène ouverte, les salles s'annulent avec leurs mécanismes.
  const count = map.props.length, more = await post(gm, { board: { rooms: [{ id: 'J04', x: 0, y: 0, turn: 0 }], gates: {} }, name: 'Aile', add: { x: 0, y: 2000 }, sceneId });
  assert.equal(more.status, 200, more.error);
  assert.ok(map.props.length > count);
  await ok(gm, 'map:undo');
  assert.equal(map.props.length, count);
});
