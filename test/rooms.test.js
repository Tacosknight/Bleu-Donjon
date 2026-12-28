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
  assert.equal(Object.keys(Rooms.ROOMS).length, 12);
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
    const rooms = [{ id: ids[roll(12)], x: roll(4), y: roll(4), turn: roll(4) }], count = 1 + roll(16);
    for (let tries = 0; rooms.length < count && tries < 400; tries++) {
      const from = rooms[roll(rooms.length)], [dx, dy] = Rooms.STEP[SIDES[roll(4)]], x = from.x + dx, y = from.y + dy;
      if (x >= 0 && y >= 0 && x < 4 && y < 4 && !rooms.some(room => room.x === x && room.y === y)) rooms.push({ id: ids[roll(12)], x, y, turn: roll(4) });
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
