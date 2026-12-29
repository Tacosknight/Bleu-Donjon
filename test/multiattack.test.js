'use strict';
// Attaques multiples et usages du jour : la suite lue dans le bloc officiel, un seul geste, un seul règlement.
const test = require('node:test');
const crypto = require('node:crypto'), { randomInt } = crypto;
// Un 20 naturel fait toujours esquiver : le d20 tombe ici sur 10, seuls les bonus décident.
crypto.randomInt = (min, max) => (max === 21 ? 10 : randomInt(min, max));
const assert = require('node:assert/strict');
const Monsters = require('../src/rules/monsterAttacks');
const Own = require('../public/js/shared/own-attacks');
const { projectMap } = require('../src/security/projections');
const { maskSecrets } = require('../src/security/discreet');
const { memberIdOf } = require('../src/rules/members');
const { normalizeScene } = require('../src/rules/scene');
const { table, call, ok, refused, settle } = require('./support/table');

const creatures = require('../src/data/srd/en.json').creatures;
const textOf = creature => creature.sections.flatMap(({ list }) => list).find(({ name }) => /^Multiattack/.test(name))?.text;

test('les créatures à attaques multiples ont une suite fidèle à leur texte', async () => {
  const COUNTS = { one: 1, two: 2, three: 3, four: 4, five: 5, six: 6 }, simple = /^[^.,]*? makes (one|two|three|four|five|six) ([A-Z][\w’ -]*?) attacks?\.(?: |$)/;
  let many = 0, checked = 0;
  for (const creature of creatures) {
    const text = textOf(creature), { groups, attacks } = await Monsters.creatureAttacks(creature.id, 'en'), french = await Monsters.creatureAttacks(creature.id, 'fr');
    assert.deepEqual(french.groups, groups, creature.id);
    if (!text) { assert.deepEqual(groups, [], creature.id); continue; }
    many++;
    assert.ok(groups.length, `${creature.id} : ${text}`);
    const plan = Own.readPlan(groups.map(({ any: [id], count }) => ({ id, count })), attacks);
    assert.equal(plan.reduce((sum, { count }) => sum + count, 0), groups.reduce((sum, { count }) => sum + count, 0), `${creature.id} : toute la suite s'enchaîne`);
    for (const { any } of groups) for (const id of any) assert.ok(text.includes(attacks.find(attack => attack.id === id).name.replace(/ \(.*/, '')), `${creature.id}, ${id}`);
    const [, number, name] = simple.exec(text) || [];
    if (!number || / attacks? /.test(name)) continue;
    checked++;
    assert.deepEqual(groups.map(({ count }) => count), [COUNTS[number]], creature.id);
    assert.equal(groups[0].any.map(id => attacks.find(attack => attack.id === id).name).join(' or '), name, creature.id);
  }
  assert.equal(many, 178);
  assert.ok(checked > 90, `${checked} suites simples comparées`);
  const read = async id => (await Monsters.creatureAttacks(id, 'en')).groups.map(({ any, count }) => `${count} ${any.join('/')}`).join(', ');
  assert.equal(await read('assassin'), '3 shortsword/light_crossbow');
  assert.equal(await read('medusa'), '2 claw, 1 snake_hair', 'la première possibilité seulement');
  assert.equal(await read('hydra'), '5 bite');
  assert.equal(await read('roper'), '2 tentacle, 2 bite');
  assert.equal(await read('tarrasque'), '1 bite, 3 claw/tail');
});

test('une suite se réduit à ce qui part vraiment', () => {
  const attack = (id, more) => ({ id, shape: 'single', section: 'actions', ...more }), attacks = [attack('sword'), attack('bow'), attack('bite', { uses: 1 }), attack('breath', { shape: 'cone' }), attack('smash', { charged: true })];
  assert.deepEqual(Own.readPlan([{ id: 'sword', count: 2 }, { id: 'breath', count: 1 }, { id: 'smash', count: 1 }, { id: 'sword', count: 1 }, { id: 'nope', count: 1 }, { id: 'bow', count: 11 }], attacks), [{ id: 'sword', count: 2 }]);
  assert.deepEqual(Own.readPlan([{ id: 'sword', count: 8 }, { id: 'bow', count: 8 }], attacks), [{ id: 'sword', count: 8 }, { id: 'bow', count: 2 }], 'dix coups au plus');
  const plan = [{ id: 'sword', count: 2 }, { id: 'bite', count: 2 }], groups = [{ any: ['sword', 'bow'], count: 2 }];
  assert.deepEqual(Own.resolvePlan(plan, attacks, groups, {}, () => true), { go: ['sword', 'sword', 'bite'], out: ['bite'] }, 'un seul usage par jour');
  assert.deepEqual(Own.resolvePlan(plan, attacks, groups, { bite: 1 }, ({ id }) => id !== 'sword'), { go: ['bow', 'bow'], out: ['bite', 'bite'] }, 'de loin, l’arc remplace l’épée');
  assert.deepEqual(Own.resolvePlan(plan, attacks, [], {}, ({ id }) => id !== 'sword'), { go: ['bite'], out: ['sword', 'sword', 'bite'] });
});

/** Table avec une créature à une case d'Ada, Bob plus loin. */
async function fight(t, creature, language = 'fr') {
  const joined = await table(t), { gm, room } = joined, slot = name => room.characters.find(c => c.name === name).slot;
  await ok(gm, 'map:spawn_player_token', { slot: slot('Bob'), x: 825, y: 225 });
  const { tokens: [{ id }] } = await ok(gm, 'srd:place', { id: creature, language, x: 325, y: 225 });
  const token = name => room.map.tokens.find(item => item.slot === slot(name) && item.type === 'player'), monster = () => room.map.tokens.find(item => item.id === id), hero = name => room.characters.find(c => c.name === name);
  Object.assign(token('Ada'), { x: 225, y: 225 }); Object.assign(monster(), { x: 325, y: 225 });
  const multi = (name, more = {}) => call(gm, 'monster:multi', { tokenId: id, language, targetId: token(name).id, ...more });
  return { ...joined, id, token, monster, hero, multi, sheet: () => ok(gm, 'monster:sheet', { tokenId: id, language }), blows: () => room.map.blows || [] };
}

test('tout part sur le même héros et se règle en une fois', async t => {
  const { gm, ada, bob, id, token, hero, multi, sheet, blows } = await fight(t, 'troll'), { plan, attacks, custom } = await sheet();
  assert.deepEqual(plan, [{ id: 'rend', count: 3 }]);
  assert.equal(custom, false);
  Object.assign(hero('Ada'), { hp: 900, maxHp: 900 });
  hero('Ada').attributes.dexterite = -40;
  ada.received.length = bob.received.length = 0;
  const answer = await multi('Ada', { plan });
  assert.deepEqual({ ...answer, blowId: null }, { success: true, count: 3, left: [], out: [], blowId: null });
  const [blow] = blows(), [row] = blow.rows;
  assert.equal(blows().length, 1);
  assert.equal(row.steps.length, 3);
  assert.equal(row.lost, row.steps.reduce((sum, { lost }) => sum + lost, 0));
  assert.ok(row.steps.every(({ name }) => name === attacks.find(attack => attack.id === 'rend').name));
  assert.equal(hero('Ada').hp, 900, 'rien ne bouge avant le MJ');
  await settle(ada, bob);
  for (const socket of [ada, bob]) {
    const notes = socket.received.filter(({ event }) => event === 'monster:event');
    assert.equal(notes.length, 1);
    assert.equal(notes[0].payload.notes.length, 3);
    assert.doesNotMatch(JSON.stringify(notes), /"lost"|"plan"|"dc":\d|"bonus"/);
    assert.doesNotMatch(JSON.stringify(socket.received), /"steps"|"blows":\[\{/);
  }
  await ok(gm, 'monster:resolve', { blowId: blow.id, lost: { [token('Ada').id]: 40 } });
  assert.equal(hero('Ada').hp, 860);
  assert.equal(blows().length, 0);
  await ok(gm, 'map:undo'); // le règlement
  assert.equal(hero('Ada').hp, 900);
  assert.equal(blows().length, 1);
  await refused(ada, 'monster:multi', { tokenId: id, plan, targetId: token('Ada').id });
  await refused(ada, 'monster:day', {});
});

test('héros à terre : le reste attend une autre cible, dans le même règlement', async t => {
  const { gm, token, monster, hero, multi, blows, sheet } = await fight(t, 'troll'), { plan } = await sheet();
  Object.assign(hero('Ada'), { hp: 2, maxHp: 30 }); Object.assign(hero('Bob'), { hp: 900, maxHp: 900 });
  for (const name of ['Ada', 'Bob']) hero(name).attributes.dexterite = -40;
  const first = await multi('Ada', { plan });
  assert.equal(first.count, 1);
  assert.deepEqual(first.left, ['rend', 'rend']);
  const far = await multi('Bob', { plan: [{ id: 'rend', count: 2 }], blowId: first.blowId });
  assert.equal(far.success, false);
  assert.equal(far.why, 'far');
  Object.assign(token('Bob'), { x: 325, y: 125 });
  const then = await multi('Bob', { plan: [{ id: 'rend', count: 2 }], blowId: first.blowId });
  assert.equal(then.blowId, first.blowId);
  assert.deepEqual(blows().map(({ rows }) => rows.map(({ steps }) => steps.length)), [[1, 2]]);
  const [{ id: blowId, rows }] = blows();
  await ok(gm, 'monster:resolve', { blowId, lost: Object.fromEntries(rows.map(row => [row.tokenId, 2])) });
  assert.equal(hero('Ada').hp, 0);
  assert.equal(hero('Bob').hp, 898);
  monster().hp = 0;
  assert.match((await multi('Bob', { plan })).error, /à terre/);
});

test('les états d’une suite se donnent seulement aux coups qui ont porté', async t => {
  const { gm, token, hero, multi, blows } = await fight(t, 'giant-crocodile');
  Object.assign(hero('Ada'), { hp: 900, maxHp: 900 });
  hero('Ada').attributes.dexterite = hero('Ada').attributes.force = -40;
  await multi('Ada', { plan: [{ id: 'bite', count: 1 }, { id: 'tail', count: 1 }] });
  const [{ id: blowId, rows: [{ steps }] }] = blows(), given = steps.map(({ effect }) => effect).filter(Boolean), { id } = token('Ada');
  assert.ok(given.length);
  await ok(gm, 'monster:resolve', { blowId, lost: { [id]: 1 }, effects: { [given[0]]: [id], poisoned: [id] } });
  const now = JSON.stringify(token('Ada').conditions);
  assert.match(now, new RegExp(given[0]));
  assert.doesNotMatch(now, /poisoned/);
});

test('la suite réglée à la main reste sur la fiche', async t => {
  const { app, gm, room, id, sheet, monster } = await fight(t, 'ogre');
  assert.deepEqual((await sheet()).plan, [], 'un ogre n’a qu’une attaque');
  await ok(gm, 'monster:plan', { tokenId: id, language: 'fr', plan: [{ id: 'greatclub', count: 2 }, { id: 'inconnue', count: 1 }] });
  const { plan, custom } = await sheet();
  assert.deepEqual([plan, custom], [[{ id: 'greatclub', count: 2 }], true]);
  const npc = room.sheets.npcs.find(item => item.id === monster().npcId);
  assert.deepEqual((npc || monster()).series, [{ id: 'greatclub', count: 2 }]);
  await app.services.roomManager.flush?.();
  await ok(gm, 'monster:plan', { tokenId: id, language: 'fr', plan: [] });
  assert.equal((await sheet()).custom, false);
});

test('par jour : compté, refusé, rendu, puis remis à neuf sur toutes les scènes', async t => {
  const { gm, ada, room, id, token, monster, sheet, joined } = await fight(t, 'satyr'), first = (await sheet()).attacks;
  await ok(gm, 'monster:own', { tokenId: id, attack: { name: 'Regard noir', act: first[0].act, shape: 'single', range: 5, kind: 'save', save: 'WIS', dc: 15, damage: '3', type: 'psychic', uses: 2 } });
  const mine = (await sheet()).attacks.find(attack => attack.own), strike = () => call(gm, 'monster:attack', { tokenId: id, attackId: mine.id, language: 'fr', targetId: token('Ada').id });
  assert.equal(mine.uses, 2);
  assert.equal((await strike()).success, true);
  assert.equal((await strike()).success, true);
  assert.deepEqual(monster().used, { [mine.id]: 2 });
  assert.match((await strike()).error, /autant que possible aujourd’hui/);
  await settle(ada);
  assert.equal(JSON.stringify(projectMap(room, memberIdOf(room, joined.Ada?.identityId) || 'x', false)).includes('"used"'), false);
  assert.equal(JSON.stringify(ada.received).includes('"used"'), false);
  assert.equal(JSON.stringify(maskSecrets(room.map, room)).includes('"used"'), false);
  assert.deepEqual(normalizeScene(structuredClone(room.map)).tokens.find(item => item.id === id).used, { [mine.id]: 2 });
  await ok(gm, 'monster:use', { tokenId: id, attackId: mine.id });
  assert.deepEqual(monster().used, { [mine.id]: 1 });
  assert.equal((await strike()).success, true);
  await ok(gm, 'map:undo');
  assert.deepEqual(monster().used, { [mine.id]: 1 }, 'annuler rend l’usage');
  room.scenes.push({ ...structuredClone(room.map), id: 'autre', tokens: [{ ...structuredClone(monster()), id: 'jumeau', used: { a: 1 }, spent: { b: 5 } }] });
  assert.equal((await ok(gm, 'monster:day')).count, 2);
  assert.equal(monster().used, undefined);
  assert.equal(room.scenes.at(-1).tokens[0].spent, undefined);
  await refused(gm, 'monster:use', { tokenId: id, attackId: mine.id }, /déjà tous/);
});
