'use strict';
const test = require('node:test'), assert = require('node:assert/strict');
const Bosses = require('../public/js/shared/bosses');
const { readBosses } = require('../src/rules/bosses');
const { table, call, ok, refused, settle } = require('./support/table');

const at = ([x, y]) => ({ x: x * 50 + 25, y: y * 50 + 25 }), keys = cells => cells.map(Bosses.keyOf).sort();

test('les deux boss sont complets, et leurs effets différés portent les bons chiffres', () => {
  for (const [key, attacks] of [['roncevieille', 5], ['liche', 5]]) {
    const boss = Bosses.BOSSES[key];
    assert.equal(boss.attacks.length, attacks);
    for (const phase of [1, 2]) assert.ok(boss.attacks.some(attack => attack.kind !== 'legendary' && attack.phases.includes(phase)));
  }
  const bloom = Bosses.attackOf('roncevieille', 'plant_seed-later'), echo = Bosses.attackOf('liche', 'lich_arc-later');
  assert.deepEqual([bloom.name, bloom.save, bloom.damage, bloom.type, bloom.act], ['Éclosion venimeuse', 'CON', '2d6+2', 'poison', 'plant_bloom']);
  assert.deepEqual([echo.name, echo.save, echo.damage, echo.type, echo.act], ['Écho du passé', 'DEX', '2d6', 'force', 'lich_echo']);
  assert.equal(Bosses.laterOf(echo), null, 'un écho n’en laisse pas d’autre');
  assert.equal(Bosses.attackOf('liche', 'lich_bolt-later'), null);
  assert.equal(Bosses.attackOf('liche', 'lich_arc-later-later'), null);
});

test('dans les arènes, chaque case se rejoint à pied depuis l’entrée', () => {
  for (const name of ['roncevieille', 'liche', 'brasecime', 'basalte']) {
    const { walls, entry, boss, corner } = require(`../src/data/bosses/${name}.json`), lines = walls.map(([x1, y1, x2, y2]) => ({ x1, y1, x2, y2 }));
    const start = Bosses.cellAt(entry), seen = new Set([Bosses.keyOf(start)]);
    for (const queue = [start]; queue.length;) {
      const [x, y] = queue.shift();
      for (const next of [[x + 1, y], [x - 1, y], [x, y + 1], [x, y - 1]]) {
        const key = Bosses.keyOf(next);
        if (seen.has(key) || Bosses.blocked(Bosses.centerOf([x, y]), Bosses.centerOf(next), lines)) continue;
        assert.ok(seen.size < 2000, `${name} : la salle est ouverte sur le dehors`);
        seen.add(key); queue.push(next);
      }
    }
    assert.ok(seen.has(Bosses.keyOf(Bosses.cellAt(boss))), `${name} : le boss se rejoint`);
    if (['roncevieille', 'liche'].includes(name)) assert.equal(seen.size, 16 * 16 + 9 - (name === 'liche' ? 26 : 9), `${name} : aucune case perdue`);
    assert.ok(corner.every(value => value >= 0));
  }
});

/** Table avec un boss au milieu (case 16, 16), Ada et Bob, et l'initiative : Ada, Bob, le boss. C'est à lui. */
async function fight(t, key, options = {}) {
  const joined = await table(t), { gm, room, hero } = joined, slotOf = name => room.characters.find(c => c.name === name).slot;
  const bob = (await ok(gm, 'map:spawn_player_token', { slot: slotOf('Bob'), ...at([4, 18]) })).token;
  const { bossId, tokenId } = await ok(gm, 'boss:place', { key, ...at([16, 16]), ...options });
  const place = (id, cell) => ok(gm, 'map:move_token', { tokenId: id, ...at(cell) });
  await place(hero.id, [4, 4]);
  await ok(gm, 'turn:roll_initiative', {});
  const rank = id => ({ [`player:${slotOf('Ada')}`]: 0, [`player:${slotOf('Bob')}`]: 1 })[id] ?? 2;
  room.map.turnSystem.turnOrder.sort((a, b) => rank(a.id) - rank(b.id));
  const state = () => room.map.bosses[0], next = () => ok(gm, 'turn:next', {}), turnOf = name => ok(gm, 'turn:set', { id: name === 'boss' ? tokenId : `player:${slotOf(name)}` });
  await turnOf('boss');
  /** Un tour de table complet, jusqu'au boss. */
  const round = async () => { for (let i = 0; i < 3; i++) await next(); assert.equal(room.map.currentTurn.tokenId, tokenId); };
  const settleBlows = async () => { for (const { id, rows } of [...room.map.blows || []]) await ok(gm, 'monster:resolve', { blowId: id, lost: Object.fromEntries(rows.map(row => [row.tokenId, 0])) }); };
  return { ...joined, bob, bossId, tokenId, state, next, turnOf, slotOf, place, round, settleBlows, blows: () => room.map.blows || [], token: () => room.map.tokens.find(item => item.id === tokenId) };
}

test('des bourgeons se sèment, mûrissent, puis éclatent ensemble : un seul dé par héros', async t => {
  const { gm, room, hero, bob, bossId, tokenId, state, round, blows, place, next } = await fight(t, 'roncevieille'), sow = cells => ({ bossId, attackId: 'plant_seed', cells });
  await refused(gm, 'boss:sow', sow([[30, 16]]), /portée/);
  await refused(gm, 'boss:sow', sow([Bosses.cellAt(state() && room.map.tokens.find(({ id }) => id === tokenId))]), /occupée/);
  await refused(gm, 'boss:sow', sow([[12, 16], [12, 16]]), /déjà un objet/);
  await refused(gm, 'boss:sow', sow([[12, 16], [12, 18], [12, 20]]), /2 bourgeons/);
  await refused(gm, 'boss:sow', sow([]), /cases/);
  await refused(gm, 'boss:strike', { bossId, attackId: 'plant_seed' }, /cases des bourgeons/);
  room.map.walls = [{ id: 'm', x1: 700, y1: 700, x2: 700, y2: 900 }];
  await refused(gm, 'boss:sow', sow([[12, 16]]), /mur/);
  room.map.walls = [];
  await ok(gm, 'boss:sow', sow([[11, 16], [13, 16]]));
  assert.equal(state().acted, true);
  assert.deepEqual(state().marks.map(({ cell, ready, cells }) => [cell, ready, cells.length]), [[[11, 16], false, 13], [[13, 16], false, 13]]);
  assert.equal(blows().length, 0, 'aucun dégât tout de suite');
  await refused(gm, 'boss:burst', { bossId, kind: 'seed' }, /Rien/);
  await place(hero.id, [12, 16]); // dans les deux cercles
  await place(bob.id, [4, 18]);
  await round();
  assert.ok(state().marks.every(mark => mark.ready && mark.played.length === 2));
  await next();
  await refused(gm, 'boss:burst', { bossId, kind: 'seed' }, /tour du boss/);
  await next(); await next();
  room.characters.find(c => c.name === 'Ada').attributes.constitution = 1;
  const heard = [];
  gm.on('boss:event', note => heard.push(note));
  await ok(gm, 'boss:burst', { bossId, kind: 'seed' });
  await settle(gm);
  const note = heard.find(({ type }) => type === 'strike');
  assert.equal(note.attack, 'plant_seed-later');
  assert.deepEqual(note.targets.map(target => target.tokenId), [hero.id], 'prise deux fois, elle lance un seul dé');
  assert.equal(new Set(note.cells.map(Bosses.keyOf)).size, note.cells.length, 'chaque case une fois');
  assert.equal(note.spots.length, 2);
  assert.deepEqual(state().marks, []);
  assert.equal(state().acted, false, 'l’éclosion ne prend pas l’action du boss');
  assert.ok(blows().length <= 1);
  await ok(gm, 'map:undo', {});
  assert.equal(state().marks.length, 2);
  assert.equal(blows().length, 0);
});

test('les bourgeons ont une limite, attendent un tour de plus si le MJ le veut, et s’enlèvent', async t => {
  const { gm, bossId, state, round } = await fight(t, 'roncevieille'), sow = cells => ok(gm, 'boss:sow', { bossId, attackId: 'plant_seed', cells });
  await sow([[12, 12], [12, 20]]);
  await round();
  await ok(gm, 'boss:defer', { bossId, kind: 'seed' });
  assert.ok(state().marks.every(mark => !mark.ready && !mark.played.length));
  await refused(gm, 'boss:sow', { bossId, attackId: 'plant_seed', cells: [[20, 12], [20, 20]] }, /Un seul bourgeon/);
  await sow([[20, 12]]);
  await round();
  await refused(gm, 'boss:sow', { bossId, attackId: 'plant_seed', cells: [[20, 20]] }, /trop de bourgeons/);
  state().phase = 2;
  await sow([[20, 20]]);
  assert.deepEqual(state().marks.map(mark => mark.ready), [true, true, true, false]);
  await ok(gm, 'boss:cut', { bossId, kind: 'seed' });
  assert.deepEqual(state().marks.map(mark => mark.cell), [[20, 20]], 'seuls les mûrs partent');
  await ok(gm, 'boss:cut', { bossId, markId: state().marks[0].id });
  assert.deepEqual(state().marks, []);
  assert.equal(state().cut, null, 'au tour du boss, aucun héros n’est récompensé ni puni');
});

test('un joueur coupe avec son héros, à son tour, à côté, une fois ; la racine répond en phase 2', async t => {
  const { gm, ada, bob: bobToken, room, hero, bossId, state, turnOf, slotOf, place, next } = await fight(t, 'roncevieille', { hp: 200 });
  await ok(gm, 'boss:sow', { bossId, attackId: 'plant_seed', cells: [[13, 16], [13, 18]] });
  const [first, second] = state().marks.map(mark => mark.id), cut = (markId, slot = slotOf('Ada')) => ({ markId, slot });
  await place(hero.id, [12, 17]);
  await refused(ada, 'boss:destroy', cut(first), /tour de ce héros/);
  await turnOf('Ada');
  await refused(ada, 'boss:destroy', cut(first, slotOf('Bob')), /pas le vôtre/);
  await refused(gm, 'boss:destroy', cut(first), /pas le vôtre/);
  await refused(ada, 'boss:destroy', cut('inconnu'), /plus là/);
  await place(hero.id, [9, 17]);
  await refused(ada, 'boss:destroy', cut(first), /à côté/);
  await place(hero.id, [12, 17]);
  room.map.walls = [{ id: 'm', x1: 650, y1: 700, x2: 650, y2: 1000, blocksLight: false, blocksMovement: true }];
  assert.equal(Bosses.blocked({ x: 625, y: 875 }, { x: 675, y: 825 }, room.map.walls), false);
  room.map.walls = [{ id: 'm', x1: 650, y1: 700, x2: 650, y2: 1000 }];
  assert.equal((await call(ada, 'boss:destroy', cut(first))).success, false, 'un mur sépare');
  room.map.walls = [];
  state().phase = 2;
  const heard = [];
  ada.on('boss:event', note => heard.push(note));
  await ok(ada, 'boss:destroy', cut(first));
  assert.equal(state().marks.length, 1);
  await refused(ada, 'boss:destroy', cut(second), /déjà détruit/);
  await settle(gm, ada);
  assert.deepEqual(heard.map(({ type, kind, cell, name }) => [type, kind, cell, name]), [['cut', 'seed', [13, 16], 'Ada']]);
  await refused(gm, 'boss:strike', { bossId, attackId: 'plant_reaction' }, /après le tour/);
  await next();
  assert.equal(state().window.cut, true);
  await place(hero.id, [13, 17]);
  await ok(gm, 'boss:strike', { bossId, attackId: 'plant_reaction' });
  await refused(gm, 'boss:strike', { bossId, attackId: 'plant_reaction' }, /Réglez|déjà utilisée/);
  // À distance, le MJ retire l'objet pendant le tour de Bob : cela compte pour Bob.
  await ok(gm, 'boss:cut', { bossId, markId: second });
  assert.equal(state().cut, slotOf('Bob'));
  assert.ok(bobToken);
});

test('sans destruction, la racine ne répond pas', async t => {
  const { gm, hero, bossId, state, next, place } = await fight(t, 'roncevieille');
  state().phase = 2;
  await place(hero.id, [14, 16]);
  await next(); await next();
  await refused(gm, 'boss:strike', { bossId, attackId: 'plant_reaction' }, /destruction/);
});

test('une grande attaque de la Liche laisse un écho des mêmes cases, qui frappe une fois', async t => {
  const { gm, room, hero, bossId, state, round, place, settleBlows, next } = await fight(t, 'liche');
  await ok(gm, 'boss:announce', { bossId, attackId: 'lich_clock', aim: at([10, 16]) });
  const cells = keys(state().pending.cells);
  await round();
  const { echo } = await ok(gm, 'boss:strike', { bossId });
  assert.equal(echo, true);
  const [mark] = state().marks;
  assert.deepEqual([mark.kind, mark.ready, keys(mark.cells)], ['echo', false, cells]);
  assert.ok(!cells.includes(Bosses.keyOf(mark.cell)) && mark.cells.some(([x, y]) => Math.abs(x - mark.cell[0]) + Math.abs(y - mark.cell[1]) === 1), 'le sablier est au bord');
  await refused(gm, 'boss:anchor', { bossId, markId: mark.id, cell: [25, 25] }, /bord/);
  await refused(gm, 'boss:anchor', { bossId, markId: mark.id, cell: 'x' }, /case/);
  await ok(gm, 'boss:anchor', { bossId, markId: mark.id, cell: [13, 16] });
  assert.deepEqual(state().marks[0].cell, [13, 16]);
  await place(hero.id, [10, 16]);
  await round();
  room.characters.find(c => c.name === 'Ada').attributes.dexterite = 1;
  const heard = [];
  gm.on('boss:event', note => heard.push(note));
  await ok(gm, 'boss:burst', { bossId, kind: 'echo' });
  await settle(gm);
  assert.equal(heard[0].attack, 'lich_clock-later');
  assert.deepEqual(keys(heard[0].cells), cells);
  assert.deepEqual(state().marks, [], 'un écho n’en laisse pas d’autre');
  await settleBlows();
  await ok(gm, 'boss:announce', { bossId, attackId: 'lich_clock', aim: at([10, 16]) });
  await next();
  assert.equal(state().marks.length, 0);
});

test('un écho en phase 1, deux en phase 2, un seul par tour et le plus ancien d’abord', async t => {
  const { gm, bossId, state, round, settleBlows } = await fight(t, 'liche');
  const strike = async (attackId, aim) => { await ok(gm, 'boss:announce', { bossId, attackId, aim }); await round(); const { echo } = await ok(gm, 'boss:strike', { bossId }); await settleBlows(); return echo; };
  assert.equal(await strike('lich_clock', at([12, 10])), true);
  await round();
  await ok(gm, 'boss:defer', { bossId, kind: 'echo' });
  assert.equal(await strike('lich_clock', at([20, 10])), false, 'l’ancien garde sa place');
  state().phase = 2;
  await round();
  await ok(gm, 'boss:defer', { bossId, kind: 'echo' });
  assert.equal(await strike('lich_arc', at([20, 20])), true);
  await round();
  const [oldest, latest] = state().marks.map(mark => mark.id);
  await ok(gm, 'boss:burst', { bossId, kind: 'echo' });
  assert.deepEqual(state().marks.map(mark => mark.id), [latest]);
  assert.notEqual(oldest, latest);
  await settleBlows();
  await refused(gm, 'boss:burst', { bossId, kind: 'echo' }, /Un seul écho/);
  await round();
  await ok(gm, 'boss:burst', { bossId, kind: 'echo' });
});

test('un changement de phase laisse les objets ; la défaite ou la fin du combat les retire', async t => {
  const { gm, bossId, state, round } = await fight(t, 'roncevieille'), sow = () => ok(gm, 'boss:sow', { bossId, attackId: 'plant_seed', cells: [[12, 12]] });
  await sow();
  await ok(gm, 'boss:hurt', { bossId, amount: 200 });
  assert.deepEqual([state().phase, state().marks.length], [2, 1]);
  await ok(gm, 'boss:hurt', { bossId, amount: 200 });
  assert.deepEqual(state().marks, []);
  await ok(gm, 'map:undo', {});
  assert.equal(state().marks.length, 1);
  await round();
  await ok(gm, 'turn:end_combat', {});
  assert.deepEqual(state().marks, []);
  await refused(gm, 'boss:sow', { bossId, attackId: 'plant_seed', cells: [[12, 12]] }, /initiative/);
});

test('les objets se relisent d’un fichier ; ceux qui sont abîmés ou en trop sont écartés', async t => {
  const { gm, bossId, state } = await fight(t, 'roncevieille');
  await ok(gm, 'boss:sow', { bossId, attackId: 'plant_seed', cells: [[12, 12], [12, 20]] });
  const saved = JSON.parse(JSON.stringify(state())), [mark] = saved.marks;
  assert.deepEqual(readBosses([saved]), [saved]);
  const { marks: _marks, cut: _cut, echoed: _echoed, ...old } = saved;
  assert.deepEqual(readBosses([old])[0].marks, [], 'un combat d’avant la v2.25');
  const bad = [{ ...mark, attack: 'lich_clock' }, { ...mark, attack: 'plant_whip' }, { ...mark, attack: 'plant_seed-later' }, { ...mark, cell: 'ici' }, { ...mark, id: '<b>' }, null];
  assert.deepEqual(readBosses([{ ...saved, marks: bad }])[0].marks, []);
  assert.equal(readBosses([{ ...saved, marks: Array.from({ length: 9 }, (_, i) => ({ ...mark, id: `m${i}` })) }])[0].marks.length, 4);
});

test('un joueur ne voit d’un objet que ce que son héros voit, jamais ses chiffres', async t => {
  const { gm, ada, room, hero, bossId, state, turnOf, slotOf, place } = await fight(t, 'roncevieille'), { projectMap } = require('../src/security/projections'), { maskSecrets } = require('../src/security/discreet');
  for (const event of ['sow', 'burst', 'defer', 'anchor', 'cut']) assert.match((await call(ada, `boss:${event}`, { bossId, kind: 'seed' })).error, /réservée/, event);
  await ok(gm, 'boss:sow', { bossId, attackId: 'plant_seed', cells: [[13, 16]] });
  await place(hero.id, [10, 16]);
  const viewer = { role: 'player', identityId: room.characters.find(c => c.slot === slotOf('Ada')).ownerId }, seen = () => projectMap(room, viewer).bosses[0];
  assert.deepEqual(Object.keys(seen().marks[0]).sort(), ['cell', 'cells', 'id', 'kind', 'ready']);
  assert.deepEqual(Object.keys(maskSecrets({ bosses: room.map.bosses }).bosses[0].marks[0]).sort(), ['cell', 'cells', 'id', 'kind', 'ready']);
  // Un mur cache le bourgeon, mais pas tout son danger.
  room.map.walls = [{ id: 'm', x1: 650, y1: 0, x2: 650, y2: 3000, blocksLight: true, blocksMovement: true }];
  const [mark] = seen().marks;
  assert.equal(mark.cell, null);
  assert.ok(mark.cells.length && mark.cells.length < state().marks[0].cells.length);
  assert.equal(seen().key, undefined, 'le boss derrière le mur reste inconnu');
  await turnOf('Ada');
  await place(hero.id, [12, 16]);
  await refused(ada, 'boss:destroy', { markId: state().marks[0].id, slot: slotOf('Ada') }, /plus là/);
  const heard = [];
  ada.on('boss:event', note => heard.push(note));
  await ok(gm, 'boss:cut', { bossId, markId: state().marks[0].id });
  await settle(gm, ada);
  assert.deepEqual(heard, []);
});
