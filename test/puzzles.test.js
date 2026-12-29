'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const Rooms = require('../public/js/shared/rooms');
const Shared = require('../public/js/shared/puzzles');
const Puzzles = require('../src/rules/puzzles');
const { normalizeScene } = require('../src/rules/scene');
const { duplicateScene } = require('../src/services/campaignTools');
const { contentOf } = require('../src/state/rooms');
const { table, ok, refused, call, settle } = require('./support/table');

const HOMES = { slabs: 'G01', beam: 'G03', scales: 'G04', statues: 'G05' };
const sceneOf = (id, turn = 0) => { const { props, puzzles, walls } = contentOf(Rooms.build(Rooms.readBoard(Rooms.single(id, turn))), {}, { x: 0, y: 0 }); return { props, puzzles, walls }; };
const post = async (socket, body, roomId = 'table') => {
  const response = await fetch(`${socket.url}/api/scenes/rooms?roomId=${roomId}`, { method: 'POST', headers: { Cookie: socket.cookie, 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  return { status: response.status, ...await response.json() };
};
const heard = socket => socket.received.filter(({ event }) => event === 'chat:broadcast').map(({ payload }) => payload.text);
/** Les gestes qui résolvent cette énigme, d'après sa solution. */
function moves(map, puzzle) {
  const of = role => Shared.piecesOf(map, puzzle, role), { solution, state, kind } = puzzle;
  if (kind === 'slabs') return solution.map(sign => ({ propId: of('slab').find(({ piece }) => piece.sign === sign).id }));
  if (kind === 'scales') return Shared.balance(solution).flatMap((to, weight) => (to ? [{ propId: of('scales')[0].id, weight, to }] : []));
  return of(kind === 'beam' ? 'mirror' : 'statue').flatMap(prop => { const goal = solution[prop.piece.index]; return goal === null ? [] : Array((goal - state[prop.piece.index] + 4) % 4).fill({ propId: prop.id }); });
}

test('250 tirages par énigme et par rotation : toujours une solution, jamais résolue au départ', () => {
  for (const [kind, id] of Object.entries(HOMES)) for (const turn of [0, 1, 2, 3]) {
    const map = sceneOf(id, turn), [puzzle] = map.puzzles;
    assert.equal(map.puzzles.length, 1, id);
    assert.equal(puzzle.kind, kind);
    for (let n = 0; n < 250; n++) {
      if (n) Puzzles.redraw(map, puzzle);
      assert.equal(Shared.isWhole(map, puzzle), true);
      assert.equal(Shared.isDone(map, puzzle), false, `${id} ${turn}`);
      const last = moves(map, puzzle).map(move => Puzzles.play(map, puzzle, map.props.find(prop => prop.id === move.propId), move)).at(-1);
      // La balance ou le rayon peuvent aboutir plus tôt par un autre chemin : seul compte d'être résolue.
      assert.equal(puzzle.solved, true, `${id} ${turn} ${last}`);
      if (kind === 'scales' || kind === 'beam') continue;
      const facts = Shared.factsOf(map, puzzle), clues = Shared.piecesOf(map, puzzle, 'clue').map(({ piece }) => Shared.clueOf(map, puzzle, piece));
      assert.deepEqual(clues.map(JSON.stringify).sort(), facts.map(JSON.stringify).sort());
    }
  }
});

test('le rayon rebondit, s’arrête au mur et à la porte fermée, et une boucle finit', () => {
  const layout = (turns, more) => ({ source: { x: 100, y: 100, turn: 1 }, crystal: { x: 300, y: 300 }, mirrors: turns.map((turn, at) => ({ ...[{ x: 300, y: 100 }, { x: 500, y: 100 }][at], turn })), ...more });
  const wall = more => ({ x1: 250, y1: 200, x2: 350, y2: 200, ...more });
  assert.deepEqual(Shared.trace(layout([2]), []), { points: [{ x: 100, y: 100 }, { x: 300, y: 100 }, { x: 300, y: 300 }], hit: true, touched: [0] });
  for (const turn of [0, 1, 3]) assert.equal(Shared.trace(layout([turn]), []).hit, false);
  assert.deepEqual(Shared.trace(layout([2]), [wall()]).points.at(-1), { x: 300, y: 200 });
  assert.equal(Shared.trace(layout([2]), [wall({ wallType: 'door', blocksLight: true, isOpen: false })]).hit, false);
  assert.equal(Shared.trace(layout([2]), [wall({ wallType: 'door', blocksLight: false, isOpen: true })]).hit, true);
  assert.equal(Shared.trace(layout([2]), [wall({ wallType: 'low', blocksLight: false })]).hit, true);
  const loop = { source: { x: 0, y: 100, turn: 1 }, crystal: { x: 900, y: 900 }, mirrors: [{ x: 300, y: 100, turn: 3 }, { x: 100, y: 100, turn: 3 }] };
  assert.ok(Shared.trace(loop, []).points.length < 40);
  assert.deepEqual(Shared.routes(layout([null, null]), []), [[2, null]]);
  assert.deepEqual(Shared.routes(layout([null]), [wall()]), []);
});

test('une énigme abîmée disparaît, ses pièces redeviennent du décor', () => {
  const map = sceneOf('G05'), good = structuredClone(map);
  normalizeScene(good);
  assert.deepEqual([good.puzzles, good.props.filter(prop => prop.piece).length], [map.puzzles, 8]);
  for (const damage of [{ kind: 'constructor' }, { who: 'all' }, { solution: [9, 0, 0, 0] }, { state: [0] }, { actions: [{ type: 'teleport', x: 1, y: 1 }] }, { texts: { 0: 5 } }, { allowed: ['x'] }]) {
    const scene = structuredClone(map);
    Object.assign(scene.puzzles[0], damage);
    normalizeScene(scene);
    assert.deepEqual([scene.puzzles, scene.props.filter(prop => prop.piece).length], [[], 0], JSON.stringify(damage));
  }
  const bare = structuredClone(map);
  bare.props = [];
  normalizeScene(bare);
  assert.deepEqual(bare.puzzles, []);
});

/** Lieu créé avec une salle à énigme et une porte verrouillée au nord ; Ada est posée près d'une pièce. */
async function place(t, id, { puzzles = {}, ...options } = {}) {
  const seat = await table(t, options), kind = Object.keys(HOMES).find(key => HOMES[key] === id);
  const board = { rooms: [{ id, x: 0, y: 0, turn: 0, puzzles: { [kind]: { door: 'h:0:0', ...puzzles } } }], gates: { 'h:0:0': 'locked' } };
  const { status, sceneId, error } = await post(seat.gm, { board, name: 'Énigme' });
  assert.equal(status, 200, error);
  await ok(seat.gm, 'scene:switch', { sceneId });
  const { map } = seat.room, [puzzle] = map.puzzles;
  const near = async (prop, name = 'Ada') => {
    let token = map.tokens.find(item => item.type === 'player' && item.slot === seat.room.characters.find(hero => hero.name === name).slot);
    token ||= (await ok(seat.gm, 'map:spawn_player_token', { slot: seat.room.characters.find(hero => hero.name === name).slot, x: 600, y: 600 })).token;
    const look = prop.look, reach = Math.max(look.w, look.h) * 25 + 35, spots = [[0, reach], [0, -reach], [reach, 0], [-reach, 0]].map(([dx, dy]) => ({ x: prop.x + dx, y: prop.y + dy }));
    for (const spot of spots) { Object.assign(map.tokens.find(item => item.id === token.id), spot); if (Puzzles.pointsOf(prop).some(point => require('../src/security/projections').visible(seat.room, { role: 'player', identityId: seat.room.characters.find(hero => hero.name === name).ownerId }, point))) return; }
    assert.fail('aucune place près de la pièce');
  };
  return { ...seat, map, puzzle, near, door: () => map.walls.find(wall => wall.wallType === 'door') };
}

for (const [kind, id] of Object.entries(HOMES)) test(`${id} : un joueur résout l’énigme, la porte s’ouvre, rien de la solution ne lui parvient`, async t => {
  const { gm, ada, map, puzzle, near, door } = await place(t, id, { puzzles: { who: 'free' } });
  assert.equal(puzzle.actions[0].doorId, door().id);
  for (const move of moves(map, puzzle)) {
    if (puzzle.solved) break;
    await near(map.props.find(prop => prop.id === move.propId));
    await ok(ada, 'puzzle:play', move);
  }
  await settle(ada, gm);
  assert.deepEqual([puzzle.solved, door().isOpen], [true, true]);
  assert.ok(heard(gm).some(text => /Ada a résolu/.test(text)));
  assert.doesNotMatch(JSON.stringify(ada.received), /"(solution|puzzles|order|texts|allowed)"/);
  assert.equal(ada.view.state.map.props.find(prop => prop.piece)?.piece.solved, true);
  const piece = map.props.find(prop => ['slab', 'weight', 'statue', 'mirror'].includes(prop.piece?.role));
  await refused(gm, 'puzzle:play', { propId: piece.id, to: 'left' }, /déjà résolue/);
});

test('un seul accord par énigme, pour ce héros seulement', async t => {
  const { gm, ada, bob, room, map, puzzle, near } = await place(t, 'G05', { asking: true }), [statue, other] = Shared.piecesOf(map, puzzle, 'statue');
  await near(statue);
  await settle(ada);
  await ok(gm, 'map:toggle_fog', {}).catch(() => {});
  const first = await call(ada, 'puzzle:play', { propId: statue.id }), before = [...puzzle.state];
  assert.equal(first.pending, true, JSON.stringify(first));
  assert.equal(room.requests[0].what, 'puzzle');
  await ok(gm, 'request:answer', { ids: [room.requests[0].id], accept: true });
  assert.equal(puzzle.state[0], (before[0] + 1) % 4);
  if (!puzzle.solved) { const again = await ok(ada, 'puzzle:play', { propId: statue.id }); assert.ok(!again.pending); }
  await near(other, 'Bob');
  if (!puzzle.solved) assert.equal((await call(bob, 'puzzle:play', { propId: other.id })).pending, true);
  // Remise au départ : l'accord est à redonner.
  await ok(gm, 'puzzle:reset', { puzzleId: puzzle.id });
  assert.equal((await call(ada, 'puzzle:play', { propId: statue.id })).pending, true);
});

test('trop loin, invisible, réservé au MJ ou immobile : refusé ; un indice ne se lit que de près', async t => {
  const { gm, ada, bob, map, puzzle, near } = await place(t, 'G01', { puzzles: { who: 'free' } }), [slab] = Shared.piecesOf(map, puzzle, 'slab'), clues = Shared.piecesOf(map, puzzle, 'clue');
  await near(clues[3]);
  await settle(ada, gm);
  await refused(ada, 'puzzle:play', { propId: slab.id }, /Approchez/);
  await refused(ada, 'puzzle:play', { propId: clues[3].id }, /ne bouge pas/);
  await refused(bob, 'puzzle:play', { propId: slab.id }, /inaccessible/);
  await ok(gm, 'map:toggle_door', { doorId: map.walls.find(wall => wall.wallType === 'door').id }).catch(() => {});
  await settle(ada);
  const seen = ada.view.state.map.props.filter(prop => prop.piece?.role === 'clue');
  assert.deepEqual(seen.map(prop => [prop.id === clues[3].id, Boolean(prop.piece.clue)]).sort(), seen.map(prop => [prop.id === clues[3].id, prop.id === clues[3].id]).sort());
  await ok(gm, 'puzzle:update', { puzzleId: puzzle.id, fields: { who: 'gm', texts: { 3: 'Le vent tourne.', 0: '' } } });
  await settle(ada);
  assert.deepEqual(ada.view.state.map.props.find(prop => prop.id === clues[3].id).piece.clue, { text: 'Le vent tourne.' });
  assert.equal(Shared.clueOf(map, puzzle, clues[0].piece), null);
  await near(slab);
  await refused(ada, 'puzzle:play', { propId: slab.id }, /Seul le MJ/);
  await refused(ada, 'puzzle:solve', { puzzleId: puzzle.id }, /MJ/);
  await refused(ada, 'puzzle:update', { puzzleId: puzzle.id, fields: {} }, /MJ/);
});

test('le MJ change la solution, l’effet, recommence, résout et annule ; une erreur de dalle a ses effets', async t => {
  const { gm, map, puzzle, door } = await place(t, 'G01'), slab = sign => Shared.piecesOf(map, puzzle, 'slab').find(({ piece }) => piece.sign === sign), id = puzzle.id;
  await ok(gm, 'puzzle:update', { puzzleId: id, fields: { solution: [5, 0, 1], wrong: [{ type: 'message', text: 'Le sol gronde.', to: 'all' }] } });
  assert.deepEqual([puzzle.solution, puzzle.state], [[5, 0, 1], []]);
  for (const solution of [[5, 5], [9, 1], 'x', [1]]) await refused(gm, 'puzzle:update', { puzzleId: id, fields: { solution } });
  await refused(gm, 'puzzle:update', { puzzleId: id, fields: { actions: [{ type: 'teleport', x: 1, y: 1 }] } }, /ne déplace personne/);
  assert.deepEqual(puzzle.solution, [5, 0, 1]);
  await ok(gm, 'puzzle:play', { propId: slab(5).id });
  assert.equal((await ok(gm, 'puzzle:play', { propId: slab(1).id })).outcome, 'wrong');
  await settle(gm);
  assert.ok(heard(gm).includes('Le sol gronde.'));
  assert.deepEqual(puzzle.state, []);
  await ok(gm, 'puzzle:solve', { puzzleId: id });
  assert.deepEqual([map.puzzles[0].solved, door().isOpen], [true, true]);
  await ok(gm, 'map:undo');
  assert.deepEqual([map.puzzles[0].solved, door().isOpen, door().isLocked], [false, false, true]);
  await ok(gm, 'puzzle:reset', { puzzleId: id, redraw: true });
  assert.equal(map.puzzles[0].solution.length, 4);
  await ok(gm, 'puzzle:update', { puzzleId: id, fields: { actions: [] } });
  await ok(gm, 'puzzle:solve', { puzzleId: id });
  await settle(gm);
  assert.ok(heard(gm).some(text => /n’est reliée à rien/.test(text)));
});

test('balance et rayon : une solution impossible est refusée', () => {
  const scales = sceneOf('G04'), [weigh] = scales.puzzles;
  assert.throws(() => Puzzles.update(scales, weigh, { solution: { base: 50, weights: [1, 2, 3, 4, 5, 6] } }), /équilibre/);
  Puzzles.update(scales, weigh, { solution: { base: 21, weights: [1, 2, 3, 4, 5, 6] } });
  assert.deepEqual(Shared.balance(weigh.solution), Array(6).fill('right'));
  const beam = sceneOf('G03'), [light] = beam.puzzles, good = [...light.solution];
  assert.throws(() => Puzzles.update(beam, light, { solution: good.map(() => 1) }), /n’atteint pas/);
  assert.deepEqual(light.solution, good);
  Puzzles.update(beam, light, { solution: good.map(turn => turn ?? 0) });
  assert.deepEqual(light.solution, good);
});

test('une copie de scène garde l’énigme et suit sa porte', () => {
  const board = Rooms.readBoard({ ...Rooms.single('G05', 1, 'locked') });
  board.rooms[0].puzzles = { statues: { door: Rooms.doorsOf(board)[0] } };
  const scene = { id: 'scene', name: 'A', ...contentOf(Rooms.build(board), {}, { x: 0, y: 0 }) }, copy = duplicateScene(scene);
  assert.equal(copy.puzzles.length, 1);
  assert.ok(copy.walls.some(wall => wall.id === copy.puzzles[0].actions[0].doorId));
  assert.notEqual(copy.puzzles[0].actions[0].doorId, scene.puzzles[0].actions[0].doorId);
  assert.equal(Shared.isWhole(copy, copy.puzzles[0]), true);
});

test('au plateau : réglages relus, énigme retirée, salle dessinée reconnue, statues de décor laissées en paix', () => {
  const plan = puzzles => ({ rooms: [{ id: 'G05', x: 0, y: 0, turn: 0, puzzles }], gates: { 'h:0:0': 'door' } });
  assert.deepEqual(Rooms.readBoard(plan({ statues: { who: 'free', door: 'h:0:0' }, slabs: { off: true } })).rooms[0].puzzles, { statues: { who: 'free', door: 'h:0:0' } });
  assert.equal(Rooms.readBoard(plan({ statues: { door: 'v:0:0' } })).rooms[0].puzzles, undefined);
  for (const bad of [[], { statues: { who: 'x' } }, { statues: 1 }]) assert.equal(Rooms.readBoard(plan(bad)), null);
  assert.equal(Rooms.build(Rooms.readBoard(plan({ statues: { off: true } }))).puzzles.length, 0);
  for (const id of Object.keys(Rooms.ROOMS)) assert.equal(Object.keys(Rooms.puzzlesOf(Rooms.ROOMS[id])).length, Object.values(HOMES).includes(id) ? 1 : 0, id);
  const piece = (kind, x, y, w = 1, turn = 0) => ({ kind, x, y, w, h: w, turn }), own = { name: 'À moi', category: '', size: 12, floor: Array(12).fill('.'.repeat(12)), lights: [], play: '',
    pieces: [...[6, 8, 10, 12].map(x => piece('slab', x, 6, 2)), piece('emitter', 6, 9, 1, 1), piece('pivot', 9, 9), piece('receiver', 9, 16), piece('plinth', 17, 17)] };
  const board = Rooms.readBoard(Rooms.single('own:a', 0, 'open', own)), map = contentOf(Rooms.build(board), {}, { x: 0, y: 0 });
  assert.deepEqual(map.puzzles.map(({ kind }) => kind).sort(), ['beam', 'slabs']);
});
