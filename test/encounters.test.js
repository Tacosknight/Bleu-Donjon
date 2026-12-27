'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const Encounters = require('../public/js/shared/encounters');
const srd = require('../src/rules/srd');
const { formation } = require('../src/rules/formation');
const { table, ok, refused, settle } = require('./support/table');

const party = (count, level) => Array(count).fill(level);

test('les PX se lisent dans les deux langues, pour toutes les créatures', async () => {
  const [fr, en] = await Promise.all(srd.LANGUAGES.map(srd.index)), different = [];
  for (const [id, { cr, challenge }] of fr.creatures) {
    const xp = Encounters.xpOf(challenge);
    if (xp !== Encounters.xpOf(en.creatures.get(id).challenge)) different.push(id);
    assert.ok(cr === '0' ? xp <= 10 : xp >= 25, `${id} : ${xp}`);
  }
  assert.deepEqual(different, []);
});

test('les trois exemples du SRD retrouvent leur difficulté', async () => {
  const { creatures } = await srd.index('en');
  const xp = (...list) => list.reduce((sum, [id, count]) => sum + count * Encounters.xpOf(creatures.get(id).challenge), 0);
  assert.deepEqual(Encounters.budget(party(4, 1)), [200, 300, 400]);
  assert.equal(xp(['bugbear-warrior', 1]), 200);
  assert.equal(Encounters.rate(xp(['giant-rat', 6]), party(4, 1)), 'low');
  assert.equal(xp(['druid', 2], ['stirge', 9]), 1125);
  assert.equal(Encounters.rate(1125, party(5, 3)), 'moderate');
  assert.equal(xp(['adult-red-dragon', 2], ['fire-giant', 2]), 46000);
  assert.equal(Encounters.rate(46000, party(6, 15)), 'high');
  assert.equal(Encounters.rate(46801, party(6, 15)), 'beyond');
  assert.deepEqual(Encounters.budget([1, 5]), [550, 825, 1200], 'chacun compte à son niveau');
  assert.deepEqual([Encounters.rate(0, [1]), Encounters.rate(50, [])], [null, null]);
});

test('le groupe se range sans se chevaucher, du même côté du mur', () => {
  const map = { tokens: [{ x: 525, y: 525, size: 40 }], walls: [{ x1: 600, y1: -2000, x2: 600, y2: 3000 }] };
  const sizes = [40, 40, 190, 90, ...Array(20).fill(40)], places = formation(map, sizes, { x: 510, y: 510 });
  const all = [...places.map((place, at) => ({ ...place, size: sizes[at] })), ...map.tokens];
  for (const [at, a] of all.entries()) for (const b of all.slice(at + 1)) assert.ok(Math.max(Math.abs(a.x - b.x), Math.abs(a.y - b.y)) >= (a.size + b.size) / 2);
  assert.ok(places.every((place, at) => place.x + sizes[at] / 2 <= 600));
  const box = [[0, 0, 40, 0], [40, 0, 40, 40], [40, 40, 0, 40], [0, 40, 0, 0]].map(([x1, y1, x2, y2]) => ({ x1, y1, x2, y2 }));
  assert.equal(formation({ walls: box, tokens: [] }, [90, 90], { x: 20, y: 20 }).length, 2, 'un réduit trop petit ne bloque pas');
});

test('le MJ pose toute la rencontre d’un coup, cachée s’il le veut, et l’annule d’un coup', async t => {
  const { gm, ada, room } = await table(t), before = room.map.tokens.length;
  const creatures = [{ id: 'goblin-warrior', count: 3 }, { id: 'ogre', count: 1 }], at = { x: 1000, y: 1000, language: 'fr' };
  const { tokens } = await ok(gm, 'encounter:place', { creatures, hidden: true, ...at });
  assert.deepEqual(tokens.map(token => token.name), ['Combattant gobelin', 'Combattant gobelin 2', 'Combattant gobelin 3', 'Ogre']);
  assert.equal(new Set(tokens.map(({ x, y }) => `${x},${y}`)).size, 4);
  assert.equal(room.sheets.npcs.length, 2);
  await settle?.();
  assert.equal(JSON.stringify(ada.received).includes('gobelin'), false, 'rien ne part chez les joueurs');
  await ok(gm, 'map:undo');
  assert.deepEqual([room.map.tokens.length, room.sheets.npcs.length], [before, 0]);
  await refused(ada, 'encounter:place', { creatures, ...at });
  for (const wrong of [[], [{ id: 'ogre', count: 0 }], [{ id: 'ogre', count: 21 }], [{ id: 'ogre', count: 1 }, { id: 'inconnu', count: 1 }], [{ id: 'ogre', count: 1 }, { id: 'ogre', count: 1 }], Array.from({ length: 4 }, (_, i) => ({ id: ['ogre', 'wolf', 'druid', 'stirge'][i], count: 16 }))]) await refused(gm, 'encounter:place', { creatures: wrong, ...at });
  await refused(gm, 'encounter:place', { creatures, x: 'a', y: 1 });
  assert.deepEqual([room.map.tokens.length, room.sheets.npcs.length], [before, 0], 'un refus ne pose rien');
});

test('une rencontre préparée se garde dans la bibliothèque et se corrige', async t => {
  const { gm, ada } = await table(t), creatures = [{ id: 'ogre', count: 2 }];
  const { result: made } = await ok(gm, 'library:create', { type: 'plan', name: 'Le pont', data: { creatures: [{ ...creatures[0], extra: 'x' }] } });
  assert.deepEqual(made.creatures, creatures);
  await ok(gm, 'library:update', { id: made.id, fields: { creatures: [{ id: 'wolf', count: 5 }] } });
  assert.deepEqual((await ok(gm, 'library:list')).result.entries[0].creatures, [{ id: 'wolf', count: 5 }]);
  await refused(gm, 'library:create', { type: 'plan', name: 'Vide', data: { creatures: [] } });
  await refused(gm, 'library:update', { id: made.id, fields: { creatures: [{ id: '../x', count: 1 }] } });
  await refused(gm, 'library:instantiate', { id: made.id });
  await refused(ada, 'library:create', { type: 'plan', name: 'Non', data: { creatures } });
});
