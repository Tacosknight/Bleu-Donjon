'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const Progress = require('../public/js/shared/progress');
const Rules = require('../public/js/shared/sheet-rules');
const { normalizeFallen } = require('../src/rules/fallen');
const { maskSecrets } = require('../src/security/discreet');
const { duplicateScene } = require('../src/services/campaignTools');
const { table, ok, refused, settle } = require('./support/table');

const FIVE = Rules.templateOf(null, Rules.FIVE);
const heroOf = (room, name) => room.characters.find(hero => hero.name === name);
const place = async (gm, id = 'bandit', x = 260, y = 200) => (await ok(gm, 'srd:place', { id, language: 'fr', x, y })).tokens[0].id;
const fell = async (gm, tokenId) => { await ok(gm, 'map:adjust_hp', { tokenId, change: -999 }); await settle(gm); };
const set = (gm, room, name, changes) => ok(gm, 'sheet:set', { target: { slot: heroOf(room, name).slot }, changes });
const said = (socket, words) => socket.received.filter(({ event, payload }) => event === 'chat:broadcast' && words.test(payload.text)).map(({ payload }) => payload.text);
/** Table dont les deux héros ont une fiche 5E. */
async function five(t, options) {
  const all = await table(t, options), { gm, room } = all;
  for (const name of ['Ada', 'Bob']) await ok(gm, 'sheet:assign', { target: { slot: heroOf(room, name).slot }, templateId: Rules.FIVE });
  return { ...all, ada1: heroOf(room, 'Ada'), bob1: heroOf(room, 'Bob') };
}

test('règles : seuils, dés de vie, PV gagnés et niveau dû', () => {
  assert.equal(Progress.STEPS.length, 20);
  assert.ok(Progress.STEPS.every((step, at, all) => !at || step > all[at - 1]));
  assert.deepEqual(['Barbare', 'Guerrière', 'Rôdeur', 'Paladin', 'Clerc', 'Ensorceleur', 'Wizard', 'Danseuse', ''].map(Progress.hitDie), [12, 10, 10, 10, 8, 6, 6, 8, 8]);
  assert.deepEqual([6, 8, 10, 12].map(die => Progress.gain(die, 1)), [5, 6, 7, 8]);
  assert.equal(Progress.gain(6, -5), 1);
  const read = values => Progress.read(FIVE, { values, attributes: {} });
  assert.deepEqual([read({ px: 299 }).due, read({ px: 300 }).due], [false, true]);
  // Une fiche de niveau 5 sans PX part du seuil de son niveau.
  assert.deepEqual([read({ niveau: 5 }).xp, read({ niveau: 5 }).next, read({ niveau: 5 }).due], [6500, 14000, false]);
  assert.deepEqual([read({ niveau: 20, px: 999999 }).next, read({ niveau: 20, px: 999999 }).due], [null, false]);
  const plain = Progress.read(Rules.templateOf(null, Rules.CLASSIC), { values: {}, attributes: {} });
  assert.deepEqual([plain.level, plain.xp, plain.dice, plain.due], [null, null, null, false]);
  assert.equal(Progress.share(100, 3), 33);
});

test('un vaincu compte ses PX, disparaît s’il se relève, et reste compté une fois retiré', async t => {
  const { gm, ada, room } = await five(t), first = await place(gm), second = await place(gm, 'bandit', 360), wolf = await place(gm, 'wolf', 460);
  for (const id of [first, second, wolf]) await fell(gm, id);
  assert.deepEqual(room.map.fallen.map(({ id, xp }) => [id, xp]), [[first, 25], [second, 25], [wolf, 50]]);
  await ok(gm, 'map:adjust_hp', { tokenId: second, change: 3 });
  await settle(gm);
  assert.deepEqual(room.map.fallen.map(({ id }) => id), [first, wolf]);
  await fell(gm, second);
  await ok(gm, 'map:undo');
  await settle(gm);
  assert.deepEqual(room.map.fallen.map(({ id }) => id), [first, wolf]);
  await ok(gm, 'group:remove', { tokenIds: [wolf] });
  assert.equal(room.map.fallen.length, 2);
  // Un monstre retiré debout a fui : il ne compte pas.
  await ok(gm, 'group:remove', { tokenIds: [second] });
  assert.equal(room.map.fallen.length, 2);
  await settle(gm, ada);
  assert.equal(gm.view.state.map.fallen.length, 2);
  assert.ok(!JSON.stringify(ada.received).includes('"fallen"'), 'vaincus reçus par un joueur');
  await ok(gm, 'campaign:update_settings', { settings: { experience: false } });
  await fell(gm, await place(gm, 'wolf', 560));
  assert.equal(room.map.fallen.length, 2);
});

test('le partage donne à chacun sa part, une seule fois, et s’annule', async t => {
  const { gm, ada, room, ada1, bob1 } = await five(t), wolf = await place(gm, 'wolf');
  await fell(gm, wolf);
  const ids = [wolf], slots = [ada1.slot, bob1.slot];
  await set(gm, room, 'Bob', { niveau: 3 });
  await refused(ada, 'xp:share', { total: 50, slots, ids });
  await refused(gm, 'xp:share', { total: 50, slots, ids: [] }, /a changé/);
  await refused(gm, 'xp:share', { total: 1, slots, ids }, /pas assez/);
  await refused(gm, 'xp:share', { total: 50, slots: [ada1.slot, ada1.slot], ids });
  for (const total of [0, -5, 1.5, 1e9, '50']) await refused(gm, 'xp:share', { total, slots, ids });
  assert.equal(room.map.fallen.length, 1);
  assert.equal((await ok(gm, 'xp:share', { total: 51, slots, ids })).each, 25);
  assert.deepEqual([ada1.values.px, bob1.values.px, room.map.fallen], [25, 925, []]);
  await settle(ada);
  assert.deepEqual(said(ada, /^Expérience/), ['Expérience : 25 PX chacun pour Ada, Bob.']);
  await refused(gm, 'xp:share', { total: 50, slots, ids }, /a changé/);
  await ok(gm, 'map:undo');
  await settle(gm);
  assert.deepEqual([ada1.values.px || 0, bob1.values.px || 0, room.map.fallen.length], [0, 0, 1]);
  await ok(gm, 'xp:drop', { ids });
  assert.deepEqual(room.map.fallen, []);
  // Récompense de quête, sans vaincu ; une fiche sans PX est refusée sans rien donner à l'autre.
  await ok(gm, 'xp:share', { total: 100, slots: [ada1.slot], ids: [] });
  await ok(gm, 'sheet:assign', { target: { slot: bob1.slot }, templateId: Rules.CLASSIC });
  await refused(gm, 'xp:share', { total: 100, slots, ids: [] }, /Expérience/);
  assert.equal(ada1.values.px, 100);
});

test('monter de niveau : PV, dés de vie, emplacements, une seule fois par accord', async t => {
  const { gm, ada, room, ada1, hero } = await five(t);
  await set(gm, room, 'Ada', { lanceur: 'Lanceur complet (barde, clerc, druide, ensorceleur, magicien)', pv: { value: 6, max: 8 } });
  await set(gm, room, 'Ada', { empl_1: { value: 0 } });
  await refused(ada, 'hero:level', { slot: ada1.slot, level: 2, hp: 5 });
  await refused(gm, 'hero:level', { slot: ada1.slot, level: 3, hp: 5 }, /déjà été donné/);
  for (const hp of [-1, 101, 2.5, undefined]) await refused(gm, 'hero:level', { slot: ada1.slot, level: 2, hp });
  await ok(gm, 'hero:level', { slot: ada1.slot, level: 2, hp: 5 });
  await refused(gm, 'hero:level', { slot: ada1.slot, level: 2, hp: 5 }, /déjà été donné/);
  assert.deepEqual([ada1.values.niveau, ada1.hp, ada1.maxHp, ada1.values.des_de_vie, ada1.values.empl_1], [2, 11, 13, { value: 2, max: 2 }, { value: 1, max: 3 }]);
  assert.equal(room.map.tokens.find(token => token.id === hero.id).maxHp, 13);
  await settle(ada);
  assert.deepEqual(said(ada, /niveau/), ['Ada passe au niveau 2.']);
  assert.ok(ada.received.some(({ event, payload }) => event === 'table:moment' && payload.kind === 'level' && payload.level === 2));
  ada1.hp = 0;
  await ok(gm, 'hero:level', { slot: ada1.slot, level: 3, hp: 5 });
  assert.deepEqual([ada1.hp, ada1.maxHp], [0, 18]);
  ada1.values.niveau = 20;
  await refused(gm, 'hero:level', { slot: ada1.slot, level: 21, hp: 5 }, /déjà au niveau 20/);
});

test('repos court : les dés choisis par le MJ soignent et se dépensent', async t => {
  const { app, gm, ada, room, ada1, bob1 } = await five(t), manager = app.services.roomManager;
  await set(gm, room, 'Ada', { classe: 'Occultiste', lanceur: 'Occultiste', niveau: 4, constitution: 14, pv: { value: 5, max: 40 }, des_de_vie: { value: 3, max: 4 } });
  await set(gm, room, 'Ada', { empl_2: { value: 0 } });
  await refused(ada, 'rest:short', { heroes: [{ slot: ada1.slot, dice: 1 }] });
  await refused(gm, 'rest:short', { heroes: [{ slot: bob1.slot, dice: 1 }, { slot: ada1.slot, dice: 4 }] }, /Dés de vie de Ada/);
  await refused(gm, 'rest:short', { heroes: [{ slot: ada1.slot, dice: 1, die: 7 }] });
  await refused(gm, 'rest:short', { heroes: [] });
  assert.deepEqual([ada1.hp, ada1.values.des_de_vie.value], [5, 3]);
  const [note] = manager.restShort('table', { heroes: [{ slot: ada1.slot, dice: 2 }] }, sides => { assert.equal(sides, 8); return 3; });
  assert.deepEqual(note, { slot: ada1.slot, name: 'Ada', hp: 10, dice: 2, left: 1 });
  assert.deepEqual([ada1.hp, ada1.values.des_de_vie, ada1.values.empl_2], [15, { value: 1, max: 4 }, { value: 2, max: 2 }]);
  // Constitution faible : au moins 1 PV par dé. Jamais au-dessus du maximum.
  await set(gm, room, 'Ada', { constitution: 1, des_de_vie: { value: 4 } });
  assert.equal(manager.restShort('table', { heroes: [{ slot: ada1.slot, dice: 2 }] }, () => 1)[0].hp, 2);
  await set(gm, room, 'Ada', { pv: { value: 39 } });
  assert.equal(manager.restShort('table', { heroes: [{ slot: ada1.slot, dice: 1, die: 12 }] }, sides => sides)[0].hp, 1);
  // Une fiche sans dés de vie : des PV choisis.
  await ok(gm, 'sheet:assign', { target: { slot: bob1.slot }, templateId: Rules.CLASSIC });
  bob1.hp = 1;
  await ok(gm, 'rest:short', { heroes: [{ slot: bob1.slot, hp: 4 }, { slot: ada1.slot, dice: 0 }] });
  assert.equal(bob1.hp, 5);
  await settle(ada);
  assert.deepEqual(said(ada, /^Repos court/), ['Repos court : Bob récupère 4 PV.']);
  await ok(gm, 'map:undo');
  assert.equal(bob1.hp, 1);
});

test('repos long : tout revient, seulement hors combat et aux héros choisis', async t => {
  const { gm, ada, room, ada1, bob1, hero } = await five(t), bandit = await place(gm);
  await set(gm, room, 'Ada', { lanceur: 'Lanceur complet (barde, clerc, druide, ensorceleur, magicien)', niveau: 3, pv: { value: 0, max: 20 }, des_de_vie: { value: 0, max: 3 }, mort_echecs: { value: 2 } });
  await set(gm, room, 'Ada', { empl_1: { value: 0 }, empl_2: { value: 1 } });
  ada1.energy = 0;
  bob1.hp = 1;
  const token = room.map.tokens.find(item => item.id === bandit);
  token.used = { x: 1 };
  await ok(gm, 'turn:roll_initiative');
  await refused(gm, 'rest:long', { slots: [ada1.slot] }, /Terminez le combat/);
  await refused(gm, 'rest:short', { heroes: [{ slot: ada1.slot, dice: 0 }] }, /Terminez le combat/);
  await ok(gm, 'turn:end_combat');
  await refused(ada, 'rest:long', { slots: [ada1.slot] });
  await refused(gm, 'rest:long', { slots: [ada1.slot], foes: 'oui' });
  await ok(gm, 'rest:long', { slots: [ada1.slot] });
  assert.deepEqual([ada1.hp, ada1.energy, bob1.hp, Boolean(token.used)], [20, ada1.maxEnergy, 1, true]);
  assert.deepEqual(['des_de_vie', 'empl_1', 'empl_2', 'mort_echecs'].map(key => ada1.values[key].value), [3, 4, 2, 0]);
  assert.equal(room.map.tokens.find(item => item.id === hero.id).hp, 20);
  await ok(gm, 'map:undo');
  assert.deepEqual([ada1.hp, ada1.values.empl_1.value], [0, 0]);
  await ok(gm, 'rest:long', { slots: [ada1.slot, bob1.slot], foes: true });
  assert.equal(token.used, undefined);
  await settle(ada);
  assert.equal(said(ada, /^Repos long/).at(-1), 'Repos long terminé pour Ada, Bob.');
});

test('fichiers, copies et ordinateur discret', () => {
  const scene = { id: 's', name: 'S', tokens: [], fallen: [{ id: 'a', name: 'Loup', xp: 50 }, { id: 'a', name: 'Double', xp: 1 }, { id: 'b', xp: 1 }, { id: 'c', name: 'C', xp: -1 }, null] };
  normalizeFallen(scene);
  assert.deepEqual(scene.fallen, [{ id: 'a', name: 'Loup', xp: 50 }]);
  assert.equal(duplicateScene(scene, 'Copie').fallen, undefined);
  assert.equal(maskSecrets({ map: scene }).map.fallen, undefined);
  const broken = { fallen: 'x' };
  normalizeFallen(broken);
  assert.deepEqual(broken.fallen, []);
});
