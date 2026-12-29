'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const Parts = require('../public/js/shared/spell-parts');
const Own = require('../public/js/shared/own-attacks');
const ShareFiles = require('../public/js/shared/share-files');
const { readLasting } = require('../src/rules/lastingSpells');
const { readBlows } = require('../src/rules/strikes');
const { spellDcOf } = require('../src/rules/spellEffects');
const { ok, refused, table, settle } = require('./support/table');

const notes = socket => socket.received.filter(item => item.event === 'monster:event' && item.payload.type === 'spell').map(item => item.payload);
const FIRE = { name: 'Brasier', form: 'circle', matter: 'fire', size: 4, rounds: 9 }, SURE = { damage: '10' }; // sans jet : touché à coup sûr
/** Table sans brouillard ni vision, deux gobelins, et un sort d'Ada prêt à poser en 600,200. */
async function ready(t, acts = SURE, look = {}) {
  const all = await table(t), { gm, ada, hero, room } = all, target = { slot: hero.slot };
  await ok(gm, 'map:update_settings', { fogEnabled: false });
  await ok(gm, 'campaign:update_settings', { settings: { vision: false, speedLimit: false } });
  const place = async (x, y, name = 'Gobelin') => { const { token } = await ok(gm, 'map:add_token', { token: { name, type: 'monster', x, y, size: 40 } }); await ok(gm, 'map:update_token', { tokenId: token.id, fields: { maxHp: 60, hp: 60 } }); return token.id; };
  const { spellId } = await ok(ada, 'spell:save', { target, spell: { ...FIRE, ...look, acts } });
  const tokenOf = id => room.map.tokens.find(token => token.id === id), sheet = room.characters.find(c => c.slot === hero.slot);
  return { ...all, target, sheet, place, tokenOf, spellId, blows: () => room.map.blows || [], cast: (to = { x: 600, y: 200 }) => ok(ada, 'spell:cast', { target, spellId, to }), move: (tokenId, x, y, socket = gm) => ok(socket, 'map:move_token', { tokenId, x, y }) };
}

test('réglage : gardé seulement pour un sort qui reste, réduit à ce qui sert, partagé dans un fichier', () => {
  const read = (acts, more = {}) => Parts.readParts({ form: 'wall', rounds: 3, ...more, acts }).acts;
  assert.deepEqual(read({ damage: '5d8', save: 'DEX', dc: 15, half: true, autre: 1 }), { damage: '5d8', save: 'DEX', dc: 15, half: true });
  assert.deepEqual(read({ slow: true, save: 'DEX', dc: 15 }), { slow: true }, 'un terrain difficile n’a pas de jet');
  assert.deepEqual(read({ effect: 'restrained', save: 'STR', half: true }), { effect: 'restrained', save: 'STR' });
  for (const raw of [{}, null, 'feu', { damage: '5d8;' }, { effect: 'mort' }, { save: 'DEX' }]) assert.equal(read(raw), undefined);
  assert.equal(read({ damage: '5d8' }, { rounds: 0 }), undefined);
  assert.equal(read({ damage: '5d8' }, { form: 'ray' }), undefined);
  assert.equal(read({ damage: '1', save: 'DEX', dc: 99 }).dc, undefined);
  const base = Parts.readParts({ form: 'wall', rounds: 3, acts: { damage: '5d8' } });
  assert.deepEqual(Parts.readParts({ size: 5 }, base).acts, { damage: '5d8' });
  assert.equal(Parts.readParts({ acts: null }, base).acts, undefined, 'on peut le retirer');
  assert.deepEqual([Parts.EFFECTS, Parts.SAVES], [Own.EFFECTS, Own.SAVES.filter(save => save !== 'PER')]);
  assert.deepEqual(ShareFiles.readSpell(ShareFiles.packSpell({ ...FIRE, acts: SURE })).spell.acts, SURE);
  const [kept] = readLasting([{ ...FIRE, acts: SURE, id: 'a', x: 1, y: 1, by: { slot: 0 }, struck: { turn: 'x|1', ids: ['b', '<'] } }]);
  assert.deepEqual([kept.acts, kept.struck], [SURE, { turn: 'x|1', ids: ['b'] }]);
});

test('sorts connus : chacun qui agit reste sur la carte, avec les dégâts et le jet du SRD', () => {
  const acting = Parts.PRESETS.flatMap(([, spells]) => spells).filter(spell => spell.acts), text = new Map(require('../src/data/srd/en.json').spells.map(spell => [spell.id, spell.text.join(' ')]));
  const names = new Map(require('../src/data/srd/fr.json').spells.map(spell => [spell.name, spell.id])), WORDS = { DEX: 'Dexterity', STR: 'Strength', CON: 'Constitution', WIS: 'Wisdom' };
  assert.equal(acting.length, 9);
  for (const spell of acting) {
    assert.deepEqual(Parts.readParts(spell).acts, spell.acts, spell.name);
    const rule = text.get(names.get(spell.name));
    assert.ok(rule.includes(`${WORDS[spell.acts.save]} saving throw`), spell.name);
    if (spell.acts.damage) assert.ok(rule.includes(spell.acts.damage), spell.name);
    assert.equal(Boolean(spell.acts.slow), /Difficult Terrain|Speed is halved/.test(rule), spell.name);
    assert.equal(Boolean(spell.acts.half), /half as much/.test(rule), spell.name);
  }
});

test('zone : cercle, mur et carré tournés, trajet qui traverse', () => {
  const wall = { form: 'wall', size: 4, angle: 0, x: 0, y: 0 }, at = (x, y) => ({ x, y, size: 40 });
  assert.ok(Parts.covers(wall, at(0, 90)) && !Parts.covers(wall, at(25, 0)) && !Parts.covers(wall, at(0, 130)));
  assert.ok(Parts.covers({ ...wall, angle: Math.PI / 2 }, at(90, 0)) && !Parts.covers({ ...wall, angle: Math.PI / 2 }, at(0, 90)));
  assert.ok(Parts.covers(wall, at(200, 0), { from: at(-200, 0) }) && !Parts.covers(wall, at(200, 300), { from: at(-200, 300) }));
  const round = { form: 'circle', size: 4, x: 0, y: 0 };
  assert.ok(Parts.covers(round, at(108, 0)) && !Parts.covers(round, at(125, 0)) && Parts.covers(round, at(200, 50), { from: at(-200, 50) }));
  assert.ok(Parts.covers({ ...round, form: 'square', angle: Math.PI / 4 }, at(135, 0)) && !Parts.covers({ ...round, form: 'square', angle: 0 }, at(135, 0)));
});

test('apparition, entrée, traversée ; le MJ règle tout le monde ensemble', async t => {
  const { gm, ada, bob, blows, cast, place, move, tokenOf, sheet, hero } = await ready(t);
  const inside = await place(600, 200), outside = await place(900, 200);
  await cast();
  assert.deepEqual(blows().map(blow => [blow.name, blow.rows.map(row => [row.tokenId, row.lost])]), [['Brasier', [[inside, 10]]]], 'pas de second panneau d’attaque');
  await move(inside, 620, 200);
  assert.equal(blows()[0].rows[0].lost, 10, 'rester dedans ne compte pas');
  await move(outside, 300, 200);
  await move(hero.id, 600, 260, ada);
  assert.deepEqual(blows()[0].rows.map(row => row.tokenId), [inside, outside, hero.id]);
  assert.equal(blows().length, 1);
  await settle(gm, ada, bob);
  assert.equal(notes(gm).length, 3);
  assert.ok(!JSON.stringify(ada.received.filter(item => item.event !== 'spell:cast')).includes('"blows"'));
  const { hp } = sheet, [blow] = blows();
  await refused(gm, 'monster:resolve', { blowId: blow.id, lost: { [inside]: 10 } }, /PV perdus/);
  await ok(gm, 'monster:resolve', { blowId: blow.id, lost: { [inside]: 10, [outside]: 0, [hero.id]: 3 } });
  assert.deepEqual([tokenOf(inside).hp, tokenOf(outside).hp, sheet.hp, blows().length], [50, 60, hp - 3, 0]);
});

test('en combat : une fois par tour, puis à la fin du tour de qui y reste', async t => {
  const { gm, blows, cast, place, move, room } = await ready(t);
  const goblin = await place(900, 200);
  await cast();
  await ok(gm, 'turn:roll_initiative');
  await ok(gm, 'turn:set', { id: room.map.turnSystem.turnOrder.find(entry => entry.tokenId === goblin).id });
  await move(goblin, 600, 200); await move(goblin, 900, 200); await move(goblin, 600, 200);
  assert.deepEqual(blows().map(blow => blow.rows.map(row => row.lost)), [[10]], 'deux entrées, une seule touche');
  await ok(gm, 'turn:next');
  assert.equal(blows().length, 1, 'déjà touché pendant ce tour');
  while (room.map.currentTurn.tokenId !== goblin) await ok(gm, 'turn:next');
  await ok(gm, 'turn:next');
  assert.equal(blows().length, 2, 'il y finit son tour suivant');
  // Donner la main à la main ne termine aucun tour.
  await ok(gm, 'turn:set', { id: room.map.turnSystem.turnOrder.find(entry => entry.tokenId === goblin).id });
  await ok(gm, 'turn:set', { id: room.map.turnSystem.turnOrder.find(entry => entry.tokenId !== goblin).id });
  assert.equal(blows().length, 2);
});

test('un sort déplacé, une aura qui avance ; adversaires seulement, porteur épargné', async t => {
  const { gm, blows, cast, place, move, room, hero } = await ready(t, { ...SURE, foes: true }, { form: 'guardians' });
  const goblin = await place(700, 200);
  await ok(gm, 'map:spawn_player_token', { slot: room.characters.find(c => c.name === 'Bob').slot, x: 250, y: 200 });
  await cast();
  assert.equal(blows().length, 0, 'ni Ada ni son allié');
  await move(hero.id, 620, 200);
  assert.deepEqual(blows().map(blow => blow.rows.map(row => row.tokenId)), [[goblin]]);
  await move(hero.id, 200, 200);
  await move(hero.id, 1200, 200);
  assert.equal(blows()[0].rows[0].lost, 20, 'hors combat, l’aura qui passe sur lui compte de nouveau');
});
test('le MJ déplace le sort sur quelqu’un : l’arrivée seule compte', async t => {
  const { gm, blows, cast, place, room } = await ready(t);
  const there = await place(1000, 200), between = await place(800, 200);
  await cast();
  const [spell] = room.map.spells;
  await ok(gm, 'spell:move', { spellId: spell.id, x: 1000, y: 200 });
  assert.deepEqual(blows().map(blow => blow.rows.map(row => row.tokenId)), [[there]]);
  assert.ok(between);
});

test('jets : sauvegarde du bloc 5E, moitié, état proposé ; ni DD ni bonus chez les joueurs', async t => {
  const { gm, ada, blows, cast, room, tokenOf, hero } = await ready(t, { damage: '20', save: 'DEX', dc: 40, half: true, effect: 'restrained' });
  const { npc: { id } } = await ok(gm, 'srd:recruit', { id: 'goblin-warrior', language: 'fr' }), npc = room.sheets.npcs.find(item => item.id === id), { tokens: [goblin] } = await ok(gm, 'npc:place', { npcId: npc.id, x: 600, y: 200 });
  await cast();
  const [blow] = blows();
  assert.deepEqual([blow.rows[0].out, blow.rows[0].lost, blow.effect], ['hit', 20, 'restrained']);
  await settle(gm, ada);
  const [mine] = notes(gm), [seen] = notes(ada);
  assert.equal(mine.targets[0].total - mine.targets[0].natural, npc.values.sauv_dex);
  assert.deepEqual([seen.targets[0].total, seen.targets[0].natural, 'dc' in seen.targets[0], seen.targets[0].out], [null, null, false, 'hit']);
  assert.ok(!('acts' in ada.received.find(item => item.event === 'spell:cast').payload));
  await ok(gm, 'monster:resolve', { blowId: blow.id, lost: { [goblin.id]: 0 }, effect: [goblin.id] });
  assert.ok(tokenOf(goblin.id).conditions.some(({ id }) => id === 'restrained'));
  assert.equal(room.map.tokens.find(token => token.id === hero.id).conditions?.length || 0, 0);
  for (const [dc, out] of [[1, 'half'], [40, 'hit']]) {
    const rows = [];
    room.map.spells[0].acts.dc = dc;
    await ok(gm, 'map:move_token', { tokenId: goblin.id, x: 1200, y: 200 }); await ok(gm, 'map:move_token', { tokenId: goblin.id, x: 600, y: 200 });
    rows.push(...blows().at(-1).rows);
    assert.deepEqual([rows[0].out, rows[0].lost], [out, out === 'half' ? 10 : 20]);
    await ok(gm, 'monster:resolve', { blowId: blows()[0].id, lost: { [goblin.id]: 0 } });
  }
});

test('terrain difficile : le héros ralentit, pas l’allié d’un sort « adversaires seulement »', async t => {
  const { gm, ada, room, cast, hero, blows } = await ready(t, { slow: true });
  await cast({ x: 300, y: 200 });
  await ok(gm, 'campaign:update_settings', { settings: { speedLimit: true } });
  await ok(gm, 'turn:roll_initiative');
  await ok(gm, 'turn:set', { slot: hero.slot });
  await refused(ada, 'map:move_token', { tokenId: hero.id, x: 450, y: 200 }, /Vitesse/);
  room.map.spells[0].acts.foes = true;
  await ok(ada, 'map:move_token', { tokenId: hero.id, x: 450, y: 200 });
  assert.equal(blows().length, 0);
  await settle(ada);
  assert.equal(ada.view.state.map.spells[0].slow, undefined);
});

test('sort d’une créature : son effet reste au MJ, seul le ralentissement se dit', async t => {
  const { gm, ada, room, blows, hero } = await ready(t), { npc } = await ok(gm, 'npc:save', { fields: { name: 'Mage' } }), target = { npcId: npc.id };
  const { tokens: [mage] } = await ok(gm, 'npc:place', { npcId: npc.id, x: 900, y: 500 });
  room.sheets.npcs[0].sheetShared = true;
  const { spellId } = await ok(gm, 'spell:save', { target, spell: { ...FIRE, name: 'Fournaise', acts: { damage: '7d6+11', save: 'CON', dc: 17, slow: true } } });
  await refused(gm, 'spell:save', { target, spell: { ...FIRE, acts: { damage: 'beaucoup' } } }, /2d6\+3/);
  await ok(gm, 'spell:cast', { target, spellId, tokenId: mage.id, to: { x: 200, y: 200 } });
  assert.ok(blows().every(blow => blow.rows[0].tokenId === hero.id));
  await settle(gm, ada);
  const told = JSON.stringify([ada.received, ada.view.state]);
  assert.ok(!told.includes('7d6+11') && !told.includes('"dc":17'));
  assert.equal(ada.view.state.map.spells[0].slow, true);
  assert.equal(room.map.spells[0].acts.dc, 17);
});

test('un pion caché ne trahit pas sa présence ; à terre, plus rien', async t => {
  const { gm, ada, bob, place, cast, blows, tokenOf } = await ready(t), hidden = await place(600, 200), fallen = await place(600, 240);
  await ok(gm, 'map:update_token', { tokenId: fallen, fields: { hp: 0 } });
  await ok(gm, 'group:hide', { tokenIds: [hidden], hidden: true });
  await cast();
  await settle(gm, ada, bob);
  assert.deepEqual(blows()[0].rows.map(row => row.tokenId), [hidden]);
  assert.deepEqual([notes(gm).length, notes(ada).length, notes(bob).length], [1, 0, 0]);
  assert.equal(tokenOf(fallen).hp, 0);
});

test('annuler un déplacement reprend le coup ; annuler reste possible une fois les PV réglés', async t => {
  const { gm, place, move, cast, blows, tokenOf } = await ready(t), goblin = await place(900, 200);
  await cast();
  await move(goblin, 600, 200);
  assert.equal(blows().length, 1);
  await ok(gm, 'map:undo');
  assert.deepEqual([blows().length, tokenOf(goblin).x], [0, 900]);
  await move(goblin, 600, 200);
  await ok(gm, 'monster:resolve', { blowId: blows()[0].id, lost: { [goblin]: 10 } });
  await ok(gm, 'map:undo');
  assert.deepEqual([blows().length, tokenOf(goblin).hp], [1, 60]);
  assert.deepEqual(readBlows(structuredClone(blows())), blows());
});

test('boss : une zone, sans attaquant, suit sa règle', async t => {
  const { gm, blows, cast, room } = await ready(t);
  await ok(gm, 'boss:place', { key: 'brasecime', x: 600, y: 200 });
  const [boss] = room.map.bosses, token = room.map.tokens.find(item => item.id === boss.tokenId), { hp } = token;
  await cast();
  await ok(gm, 'monster:resolve', { blowId: blows()[0].id, lost: { [token.id]: 10 } });
  assert.ok(token.hp < hp && token.hp >= hp - 10);
});

test('DD par défaut : celui de la fiche, sinon calculé, sinon 13', async t => {
  const { gm, room, sheet, cast } = await ready(t, { damage: '1', save: 'DEX' });
  assert.equal(spellDcOf(room, sheet), 13);
  await cast();
  assert.equal(room.map.spells[0].acts.dc, 13);
  assert.equal(sheet.spells[0].acts.dc, undefined, 'la fiche garde « celui de la fiche »');
  const { npc } = await ok(gm, 'srd:recruit', { id: 'mage', language: 'fr' });
  assert.equal(spellDcOf(room, room.sheets.npcs.find(item => item.id === npc.id)), 14);
});

test('secrets gardés au téléphone : le PC du MJ ne reçoit pas l’effet du sort d’une créature', () => {
  const { maskSecrets } = require('../src/security/discreet');
  const acts = { damage: '5d8', save: 'DEX', dc: 17, slow: true }, spells = [{ id: 'a', name: 'Toile', by: { npcId: 'n1' }, acts, struck: { turn: 't', ids: ['x'] } }, { id: 'b', name: 'Mur', by: { slot: 1 }, acts }];
  const [foe, hero] = maskSecrets({ map: { spells } }, { map: { tokens: [] }, sheets: { npcs: [] } }).map.spells;
  assert.equal(foe.slow, true);
  assert.equal(foe.acts ?? foe.struck, undefined);
  assert.deepEqual(hero.acts, acts);
});
