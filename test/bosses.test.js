'use strict';
const test = require('node:test'), assert = require('node:assert/strict');
const Bosses = require('../public/js/shared/bosses');
const { table, call, ok, refused, settle } = require('./support/table');

const at = (cx, cy) => ({ x: cx * 50 + 25, y: cy * 50 + 25 });
const boss = { id: 'b', x: 500, y: 500, size: 100 }; // cases 9 et 10
const attack = (key, id) => Bosses.attackOf(key, id), has = (cells, cell) => cells.some(item => item[0] === cell[0] && item[1] === cell[1]);

test('chaque forme touche les cases attendues', () => {
  const zone = (key, id, more) => Bosses.zone(attack(key, id), { boss, arena: [0, 0], aim: { x: 900, y: 500 }, ...more });
  const cone = zone('brasecime', 'dragon_breath').cells;
  assert.ok(has(cone, [11, 9]) && has(cone, [18, 10]), 'devant, jusqu’à huit cases du bord');
  assert.ok(!has(cone, [19, 10]) && !has(cone, [8, 10]) && !has(cone, [10, 14]) && !has(cone, [9, 9]), 'ni trop loin, ni derrière, ni sur le boss');
  const line = zone('brasecime', 'dragon_dive', { aim: { x: 900, y: 525 } }).cells;
  assert.equal(Math.max(...line.map(cell => cell[0])), 22, 'douze cases de long');
  const straight = Bosses.zone(attack('brasecime', 'dragon_dive'), { boss: { ...at(10, 10), size: 50 }, aim: at(20, 10) }).cells;
  assert.deepEqual([...new Set(straight.map(cell => cell[1]))].sort((a, b) => a - b), [9, 10, 11], 'trois cases de large');
  assert.equal(straight.length, 36);
  const cross = zone('basalte', 'golem_cross', { aim: at(20, 20) }).cells;
  assert.equal(cross.length, 21);
  assert.ok(has(cross, [15, 20]) && has(cross, [20, 25]) && !has(cross, [21, 21]));
  const ring = Bosses.zone(attack('basalte', 'golem_ring'), { boss: { ...at(10, 10), size: 50 } }).cells;
  assert.ok(!has(ring, [12, 10]) && has(ring, [13, 10]) && has(ring, [16, 10]) && !has(ring, [17, 10]), 'le centre et l’extérieur sont sûrs');
  const arena = zone('brasecime', 'dragon_inferno', { arena: [2, 2], refuges: [[3, 3], [40, 40]] });
  assert.equal(arena.cells.length + arena.safe.length, 18 * 18 - 4);
  assert.deepEqual(arena.safe, [[3, 3]]);
});

test('un mur et un refuge protègent du souffle, une fenêtre ouverte ou un gouffre non', () => {
  const walls = [{ x1: 650, y1: 450, x2: 650, y2: 550 }], breath = attack('brasecime', 'dragon_breath');
  const { cells, safe } = Bosses.zone(breath, { boss, aim: { x: 900, y: 500 }, walls, refuges: [[12, 7]] });
  assert.ok(has(safe, [15, 9]) && !has(cells, [15, 9]), 'derrière le mur');
  assert.ok(has(cells, [12, 9]), 'devant le mur');
  assert.ok(has(safe, [12, 7]), 'dans le refuge');
  assert.ok(has(Bosses.zone(breath, { boss, aim: { x: 900, y: 500 }, walls: [{ ...walls[0], blocksLight: false }] }).cells, [15, 9]));
});

test('un grand pion compte une fois, et sa case la plus proche donne la distance', () => {
  const cells = [[4, 4], [5, 5]], big = { id: 'g', x: 250, y: 250, size: 100 }, small = { id: 'p', ...at(9, 9), size: 40 };
  assert.deepEqual(Bosses.caught(cells, [big, small]).map(token => token.id), ['g']);
  assert.equal(Bosses.cellsOf(big).length, 4);
  assert.equal(Bosses.cellsOf(small).length, 1);
  assert.ok(Bosses.within(boss, { ...at(12, 10), size: 40 }, 2) && !Bosses.within(boss, { ...at(14, 10), size: 40 }, 2));
});

test('la garde couvre l’avant, puis l’arrière ; les flancs restent ouverts', () => {
  const from = degrees => ({ x: 500 + 200 * Math.cos(degrees * Math.PI / 180), y: 500 + 200 * Math.sin(degrees * Math.PI / 180) });
  const first = { facing: 0, phase: 1 }, second = { facing: 0, phase: 2 };
  for (const [degrees, one, two] of [[0, true, true], [45, true, true], [46, false, false], [90, false, false], [-45, true, true], [134, false, false], [135, false, true], [180, false, true]]) {
    assert.equal(Bosses.guarded(first, boss, from(degrees)), one, `phase 1, ${degrees}°`);
    assert.equal(Bosses.guarded(second, boss, from(degrees)), two, `phase 2, ${degrees}°`);
  }
  assert.equal(Bosses.guarded(first, boss, null), false, 'une source sans direction n’est pas réduite');
  assert.equal(Bosses.guarded({ facing: null, phase: 2 }, boss, from(0)), false);
  // De l'autre côté de la coupure des angles.
  assert.equal(Bosses.guarded({ facing: Math.PI, phase: 1 }, boss, from(-170)), true);
});

/** Table avec un boss posé, deux héros et l'initiative lancée. */
async function fight(t, key, options = {}) {
  const joined = await table(t), { gm, room } = joined;
  const bob = (await ok(gm, 'map:spawn_player_token', { slot: room.characters.find(c => c.name === 'Bob').slot, x: 225, y: 925 })).token;
  const { bossId, tokenId } = await ok(gm, 'boss:place', { key, x: 825, y: 825, ...options });
  const state = () => room.map.bosses[0], token = () => room.map.tokens.find(item => item.id === tokenId), slotOf = name => room.characters.find(c => c.name === name).slot;
  const turnOf = id => ok(gm, 'turn:set', { id });
  await ok(gm, 'turn:roll_initiative', {});
  // Ordre connu : Ada, Bob, puis le boss.
  room.map.turnSystem.turnOrder.sort((a, b) => ({ [`player:${slotOf('Ada')}`]: 0, [`player:${slotOf('Bob')}`]: 1 }[a.id] ?? 2) - ({ [`player:${slotOf('Ada')}`]: 0, [`player:${slotOf('Bob')}`]: 1 }[b.id] ?? 2));
  await turnOf(tokenId);
  return { ...joined, hero2: bob, bossId, tokenId, state, token, turnOf, slotOf, blows: () => room.map.blows || [], next: () => ok(gm, 'turn:next', {}), place: (item, x, y) => ok(gm, 'map:move_token', { tokenId: item.id, x, y }) };
}
const heroOf = (room, name) => room.characters.find(c => c.name === name);

test('une attaque majeure s’annonce, laisse agir les héros, puis tombe', async t => {
  const { gm, room, hero, bossId, state, token, next, blows } = await fight(t, 'brasecime');
  const aim = { x: token().x - 300, y: token().y };
  Object.assign(room.map.tokens.find(item => item.id === hero.id), { x: token().x - 225, y: token().y });
  await refused(gm, 'boss:strike', { bossId, attackId: 'dragon_breath', aim }, /un tour avant/);
  await ok(gm, 'boss:announce', { bossId, attackId: 'dragon_breath', aim });
  const cells = JSON.stringify(state().pending.cells);
  await refused(gm, 'boss:strike', { bossId, attackId: 'dragon_breath' }, /prochain tour/);
  await refused(gm, 'boss:strike', { bossId, attackId: 'dragon_claw', targetId: hero.id }, /déjà annoncée/);
  await next(); await next();
  assert.equal(state().pending.ready, false);
  await next();
  assert.equal(state().pending.ready, true);
  assert.equal(state().pending.played.length, 2, 'les deux héros ont joué');
  assert.equal(JSON.stringify(state().pending.cells), cells, 'la zone n’a pas bougé');
  assert.equal((await ok(gm, 'boss:strike', { bossId })).touched, 1);
  // Le dé du héros part seul : au pire tout, au mieux la moitié.
  const [blow] = blows(), [row] = blow.rows, before = heroOf(room, 'Ada').hp;
  assert.deepEqual([blow.formula, row.die, row.tokenId], ['3d6', 'dodge', hero.id]);
  assert.ok(['hit', 'half'].includes(row.out) && row.lost >= (row.out === 'half' ? 1 : 3) && row.lost <= (row.out === 'half' ? 9 : 18));
  await refused(gm, 'boss:announce', { bossId, attackId: 'dragon_breath', aim }, /Réglez/);
  await ok(gm, 'monster:resolve', { blowId: blow.id, lost: { [hero.id]: 4 } });
  assert.equal(heroOf(room, 'Ada').hp, before - 4);
  await refused(gm, 'boss:strike', { bossId, attackId: 'dragon_claw', targetId: hero.id }, /déjà agi/);
});

test('une attaque simple lance l’esquive du héros et ne touche qu’à portée', async t => {
  const { gm, room, hero, bossId, state, token, blows } = await fight(t, 'basalte');
  await refused(gm, 'boss:strike', { bossId, attackId: 'golem_fist', targetId: hero.id }, /hors de portée/);
  Object.assign(room.map.tokens.find(item => item.id === hero.id), { x: token().x + 125, y: token().y });
  let hit = 0, safe = 0;
  for (let i = 0; i < 90 && !(hit && safe); i++) {
    state().acted = false;
    await ok(gm, 'boss:strike', { bossId, attackId: 'golem_fist', targetId: hero.id });
    if (!blows().length) { safe++; continue; }
    hit++;
    await ok(gm, 'monster:resolve', { blowId: blows()[0].id, lost: { [hero.id]: 0 } });
  }
  assert.ok(hit && safe, 'elle touche ou manque');
  await refused(gm, 'boss:strike', { bossId, attackId: 'golem_ring' }, /phase 2/);
});

test('la phase 1 s’arrête à la moitié, quel que soit le chemin des dégâts', async t => {
  for (const hurt of [
    ({ gm, bossId }) => ok(gm, 'boss:hurt', { bossId, amount: 500 }),
    ({ gm, tokenId }) => ok(gm, 'map:adjust_hp', { tokenId, change: -500 }),
    ({ gm, tokenId }) => ok(gm, 'map:update_token', { tokenId, fields: { hp: 0 } })
  ]) {
    const context = await fight(t, 'brasecime'), { gm, bossId, state, token } = context, notes = [];
    gm.on('boss:event', note => notes.push(note));
    await ok(gm, 'boss:announce', { bossId, attackId: 'dragon_breath', aim: { x: 0, y: token().y } });
    await hurt(context);
    assert.deepEqual([token().hp, state().phase, state().pending], [70, 2, null]);
    await settle(gm);
    assert.deepEqual(notes.map(note => note.type), ['cancelled', 'phase']);
    assert.ok(notes[1].excess > 0, 'le MJ connaît le surplus');
    await ok(gm, 'map:undo', {});
    assert.deepEqual([token().hp, state().phase, state().pending?.attack], [140, 1, 'dragon_breath'], 'l’annulation rend tout');
    await hurt(context); await hurt(context);
    assert.equal(token().hp, 0, 'en phase 2, plus de limite');
  }
});

test('la garde réduit, et ouvre le rebond runique après le tour du héros', async t => {
  const { gm, room, hero, bossId, state, token, next, blows } = await fight(t, 'basalte');
  Object.assign(room.map.tokens.find(item => item.id === hero.id), { x: token().x + 125, y: token().y });
  state().facing = 0;
  await refused(gm, 'boss:strike', { bossId, attackId: 'golem_rebuttal' }, /après le tour/);
  await next(); // Ada
  const { dealt, guarded } = await ok(gm, 'boss:hurt', { bossId, amount: 11, from: hero.id });
  assert.deepEqual([dealt, guarded, token().hp], [5, true, 150]);
  assert.equal((await ok(gm, 'boss:hurt', { bossId, amount: 10 })).dealt, 10, 'sans direction : entier');
  await next(); // Bob
  await ok(gm, 'boss:strike', { bossId, attackId: 'golem_rebuttal' });
  for (const blow of blows()) await ok(gm, 'monster:resolve', { blowId: blow.id, lost: { [hero.id]: 1 } });
  await refused(gm, 'boss:strike', { bossId, attackId: 'golem_rebuttal' }, /déjà utilisée/);
  await next(); // le boss : tout est rendu
  assert.equal(state().legend, false);
  await ok(gm, 'boss:announce', { bossId, attackId: 'golem_slam', aim: { x: token().x, y: 0 } });
  assert.ok(Math.abs(state().facing + Math.PI / 2) < 1e-9, 'l’annonce oriente la garde');
});

test('la fournaise demande un refuge puis trois tours', async t => {
  const { gm, bossId, state, next, token, blows } = await fight(t, 'brasecime');
  await ok(gm, 'boss:hurt', { bossId, amount: 200 });
  await refused(gm, 'boss:announce', { bossId, attackId: 'dragon_inferno' }, /refuge/);
  const [x, y] = state().arena;
  await ok(gm, 'boss:refuge', { bossId, cell: [x, y] });
  await ok(gm, 'boss:announce', { bossId, attackId: 'dragon_inferno' });
  await refused(gm, 'boss:refuge', { bossId, cell: [x + 1, y] }, /ne change plus/);
  const round = async () => { await next(); await next(); await next(); };
  await round();
  await ok(gm, 'boss:strike', { bossId });
  for (const blow of blows()) await ok(gm, 'monster:resolve', { blowId: blow.id, lost: Object.fromEntries(blow.rows.map(row => [row.tokenId, 0])) });
  await round(); await refused(gm, 'boss:announce', { bossId, attackId: 'dragon_inferno' }, /dans 2 tours/);
  await round(); await refused(gm, 'boss:announce', { bossId, attackId: 'dragon_inferno' }, /prochain tour/);
  await round(); await ok(gm, 'boss:announce', { bossId, attackId: 'dragon_inferno' });
  assert.ok(token());
});

test('une annonce tombe si le boss bouge, s’endort, meurt, part ou si le combat finit', async t => {
  const { gm, room, bossId, tokenId, state, token, turnOf } = await fight(t, 'brasecime'), aim = { x: 0, y: 0 };
  const announce = async () => { state().acted = false; await ok(gm, 'boss:announce', { bossId, attackId: 'dragon_breath', aim }); };
  await announce();
  await ok(gm, 'map:move_token', { tokenId, x: token().x + 50, y: token().y });
  assert.equal(state().pending, null);
  await announce();
  await ok(gm, 'token:set_condition', { tokenId, conditionId: 'asleep', duration: 1 });
  assert.equal(state().pending, null);
  await ok(gm, 'token:remove_condition', { tokenId, conditionId: 'asleep' });
  await announce();
  await ok(gm, 'turn:end_combat', {});
  assert.equal(state().pending, null);
  await refused(gm, 'boss:announce', { bossId, attackId: 'dragon_breath', aim }, /initiative/);
  await ok(gm, 'turn:roll_initiative', {});
  await turnOf(tokenId);
  await announce();
  await ok(gm, 'map:remove_token', { tokenId });
  assert.deepEqual(room.map.bosses, []);
  await ok(gm, 'map:undo', {});
  assert.equal(state().pending.attack, 'dragon_breath');
});

test('revenir au tour précédent ne rend pas l’action et n’avance pas l’annonce', async t => {
  const { gm, bossId, state } = await fight(t, 'brasecime');
  await ok(gm, 'boss:announce', { bossId, attackId: 'dragon_breath', aim: { x: 0, y: 0 } });
  await ok(gm, 'turn:next', {}); await ok(gm, 'turn:previous', {});
  assert.deepEqual([state().acted, state().pending.ready], [true, false]);
});

test('une partie enregistrée se relit, une entrée abîmée est écartée', async t => {
  const { readBosses } = require('../src/rules/bosses');
  const { gm, bossId, state } = await fight(t, 'basalte');
  await ok(gm, 'boss:announce', { bossId, attackId: 'golem_slam', aim: { x: 0, y: 0 } });
  const saved = JSON.parse(JSON.stringify(state()));
  assert.deepEqual(readBosses([saved]), [saved]);
  assert.deepEqual(readBosses([{ ...saved, key: 'constructor' }]), []);
  assert.deepEqual(readBosses([{ ...saved, result: { attack: 'golem_fist', damage: 9, rows: [] } }]), [saved], 'un jet en attente d’avant la v2.24 est oublié');
  assert.deepEqual(readBosses(undefined), []);
  assert.equal(readBosses([{ ...saved, pending: { attack: 'dragon_breath' } }])[0].pending, null, 'l’attaque d’un autre boss');
});

test('un joueur ne commande rien et n’apprend que ce qu’il voit', async t => {
  const { gm, ada, app, room, hero, bossId, state, token, slotOf } = await fight(t, 'brasecime'), { projectMap } = require('../src/security/projections');
  for (const event of ['place', 'end', 'refuge', 'arena', 'announce', 'cancel', 'strike', 'hurt']) {
    const answer = await call(ada, `boss:${event}`, { bossId, key: 'basalte', x: 0, y: 0 });
    assert.equal(answer.success, false, event);
    assert.match(answer.error, /réservée/);
  }
  const heard = [];
  ada.on('boss:event', note => heard.push(note));
  await ok(gm, 'boss:announce', { bossId, attackId: 'dragon_breath', aim: { x: 0, y: token().y } });
  const viewer = { role: 'player', identityId: room.characters.find(c => c.slot === slotOf('Ada')).ownerId ?? Object.entries(room.access.members).find(([, m]) => m.name === 'Ada' || m.username === 'Ada')?.[0] };
  const seen = projectMap(room, viewer).bosses[0];
  assert.deepEqual(Object.keys(seen).sort(), ['bars', 'facing', 'id', 'key', 'pending', 'phase', 'tokenId']);
  assert.deepEqual(Object.keys(seen.pending).sort(), ['attack', 'cells', 'ready', 'safe']);
  assert.deepEqual(seen.bars, [1, 1]);
  // Boss derrière un mur : plus aucun nom, et seulement les cases vues.
  const { x, y } = token();
  room.map.walls = [{ id: 'm', x1: x - 175, y1: 0, x2: x - 175, y2: 3000, blocksLight: true, blocksMovement: true }];
  state().pending.cells = [[Math.floor(hero.x / 50) + 1, Math.floor(hero.y / 50)], [Math.floor(x / 50) + 3, Math.floor(y / 50)]];
  const hidden = projectMap(room, viewer).bosses[0];
  assert.deepEqual(Object.keys(hidden).sort(), ['id', 'pending']);
  assert.equal(hidden.pending.cells.length, 1);
  assert.equal(hidden.pending.attack, undefined);
  await ok(gm, 'boss:cancel', { bossId });
  await settle(gm, ada);
  assert.deepEqual(Object.keys(heard[0]).sort(), ['id', 'type', 'why']);
  assert.equal(heard[0].why, 'lost');
  heard.length = 0;
  await ok(gm, 'boss:hurt', { bossId, amount: 200 });
  await settle(gm, ada);
  assert.deepEqual(heard, [], 'le changement de phase d’un boss caché ne s’entend pas');
  assert.ok(app);
});

test('un seul boss par scène, chiffres du MJ vérifiés, réserve et copie sans combat', async t => {
  const { gm, room, bossId, token } = await fight(t, 'basalte', { level: 'hard' });
  assert.equal(token().maxHp, 186);
  await refused(gm, 'boss:place', { key: 'brasecime', x: 100, y: 100 }, /déjà en place/);
  await ok(gm, 'boss:end', { bossId });
  assert.ok(token(), 'le pion reste');
  await refused(gm, 'boss:place', { key: 'brasecime', x: 100, y: 100, hp: 0 }, /PV/);
  await refused(gm, 'boss:place', { key: '__proto__', x: 100, y: 100 }, /inconnu/);
  await ok(gm, 'boss:place', { key: 'brasecime', level: 'discovery', x: 100, y: 100 });
  assert.equal(room.map.bosses[0].level, 'discovery');
  assert.equal(room.map.tokens.at(-1).maxHp, 105);
});

test('l’arène d’un boss est une scène à part, que les joueurs ne découvrent qu’à l’ouverture', async t => {
  const { gm, ada, room } = await table(t), active = room.activeSceneId, before = room.scenes.length;
  await refused(ada, 'boss:scene', { key: 'brasecime' }, /réservée/);
  await refused(gm, 'boss:scene', { key: '__proto__' }, /inconnu/);
  await refused(gm, 'boss:scene', { key: 'brasecime', hp: 0 }, /PV/);
  assert.equal(room.scenes.length, before, 'un refus ne laisse ni scène');
  assert.deepEqual(Object.keys(room.assets || {}), [], 'ni image');
  for (const key of Object.keys(Bosses.BOSSES)) {
    ada.received.length = 0;
    const { sceneId } = await ok(gm, 'boss:scene', { key }), scene = room.scenes.find(item => item.id === sceneId), [boss] = scene.bosses, [token] = scene.tokens;
    assert.equal(room.activeSceneId, active, 'la scène en cours ne change pas');
    assert.equal(token.id, boss.tokenId);
    assert.ok(scene.walls.length > 10 && scene.backgroundUrl);
    await settle(gm, ada);
    assert.doesNotMatch(JSON.stringify(ada.received), new RegExp(`${Bosses.BOSSES[key].name}|${Bosses.BOSSES[key].map.name}|"walls":\\[\\{`), 'rien ne part chez le joueur');
    // Chaque case de l'arène est jouable : aucun mur ne traverse le boss ni un refuge.
    if (key === 'brasecime') {
      assert.equal(Bosses.openRefuges(boss, token).length, 12);
      const furnace = Bosses.attackOf(key, 'dragon_inferno'), { cells, safe } = Bosses.zone(furnace, { boss: token, arena: boss.arena, refuges: boss.refuges, walls: scene.walls });
      assert.equal(safe.length, 12);
      assert.ok(has(cells, [4, 4]) && has(cells, [21, 21]) && !has(cells, [22, 21]), 'toute la cour, et rien d’autre');
      const breath = Bosses.zone(Bosses.attackOf(key, 'dragon_breath'), { boss: token, aim: at(7, 7), walls: scene.walls, refuges: [] });
      assert.ok(has(breath.safe, [8, 8]), 'le pan de mur arrête le souffle');
    }
    await ok(gm, 'scene:switch', { sceneId });
    const hero = scene.tokens.find(item => item.type === 'player');
    assert.ok(hero.y > 900, 'les héros arrivent à l’entrée');
    await ok(gm, 'scene:switch', { sceneId: active });
  }
});

test('spectateur, écran de table et ordinateur sans secrets ne reçoivent aucun chiffre du boss', async t => {
  const { gm, room, bossId, state, token, hero, place } = await fight(t, 'brasecime'), { projectMap } = require('../src/security/projections'), { maskSecrets } = require('../src/security/discreet');
  await place(hero, 575, 825);
  await ok(gm, 'boss:announce', { bossId, attackId: 'dragon_breath', aim: { x: 0, y: token().y } });
  const secret = /"(ac|bonus|dc|cool|legend|window|struck|result|damage|aim|hp|x|y)"/;
  for (const viewer of [{ role: 'observer', identityId: 'x' }, { role: 'screen', identityId: 'x' }]) for (const boss of projectMap(room, viewer).bosses) assert.doesNotMatch(JSON.stringify(boss), secret, viewer.role);
  assert.doesNotMatch(JSON.stringify(maskSecrets(room.map).bosses), secret, 'ordinateur sans secrets');
  assert.equal(maskSecrets(room.map).bosses[0].pending.attack, 'dragon_breath');
});
