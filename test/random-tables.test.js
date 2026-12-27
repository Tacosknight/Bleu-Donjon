'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { parse, span, references } = require('../public/js/shared/random-tables');
const { draw } = require('../src/rules/randomTables');
const { table, ok, refused, call, settle } = require('./support/table');

test('une table se lit ligne par ligne, avec ou sans nombres', () => {
  assert.deepEqual(parse('rien\n\n  gobelins  \nogre'), [{ from: 1, to: 1, text: 'rien' }, { from: 2, to: 2, text: 'gobelins' }, { from: 3, to: 3, text: 'ogre' }]);
  assert.deepEqual(parse('1-3 : rien\n4–5. deux gobelins\n6 - ogre').map(r => [r.from, r.to, r.text]), [[1, 3, 'rien'], [4, 5, 'deux gobelins'], [6, 6, 'ogre']]);
  const hundred = parse('51-00\tpluie\n01-50\tsoleil');
  assert.deepEqual([hundred[0].text, hundred[1].to], ['soleil', 100]);
  assert.deepEqual(span(hundred), { first: 1, last: 100 });
  // Un nombre qui fait partie de la phrase n'est pas un numéro.
  assert.deepEqual(parse('10-20 pièces\n2d6 gobelins\n1.5 kg d’or').map(r => r.text), ['10-20 pièces', '2d6 gobelins', '1.5 kg d’or']);
  assert.deepEqual(references(parse('[Butin] et [ Rumeurs ]\n[Butin]')), ['Butin', 'Rumeurs']);
});
test('une erreur dit quelle ligne corriger', () => {
  assert.throws(() => parse('  '), /au moins un résultat/);
  assert.throws(() => parse('1 : a\nb'), /Ligne 2/);
  assert.throws(() => parse('1-3 : a\n3 : b'), /Le 3 a deux résultats : lignes 1 et 2/);
  assert.throws(() => parse('1 : a\n3 : b'), /Le 2 n’a pas de résultat/);
  assert.throws(() => parse('1 : a\n6 : b'), /De 2 à 5/);
  assert.throws(() => parse('5-2 : a'), /plage/);
  assert.throws(() => parse(Array(301).fill('a').join('\n')), /300/);
});
test('un tirage lance ses dés et suit les autres tables', () => {
  const tables = { butin: { name: 'Butin', source: '2d6 pièces d’or' } }, find = key => tables[key];
  const fixed = { find, random: (_from, to) => to, roll: () => ({ total: 7 }) };
  assert.deepEqual(draw({ name: 'Salle', source: '1-3 : rien\n4 : coffre, [butin]' }, fixed), { first: 1, last: 4, number: 4, text: 'coffre, 7 pièces d’or' });
  assert.equal(draw({ name: 'Salle', source: 'voir [Absente]' }, fixed).text, 'voir [Absente]');
  assert.equal(draw({ name: 'Salle', source: 'le mod3d6x et 999d9999' }, { ...fixed, roll: undefined }).text, 'le mod3d6x et 999d9999');
  tables.a = { name: 'A', source: '[B]' }; tables.b = { name: 'B', source: '[A]' };
  assert.throws(() => draw(tables.a, fixed), /se renvoient/);
  tables.x = tables.butin;
  tables.large = { name: 'Large', source: Array(61).fill('[X]').join(' ') };
  assert.throws(() => draw(tables.large, fixed), /trop de tables/);
  const counts = {};
  for (let i = 0; i < 6000; i++) { const { text } = draw({ name: 'T', source: '1-3 : a\n4-5 : b\n6 : c' }); counts[text] = (counts[text] || 0) + 1; }
  for (const [text, share] of [['a', 3 / 6], ['b', 2 / 6], ['c', 1 / 6]]) assert.ok(Math.abs(counts[text] / 6000 - share) < 0.04, `${text} : ${counts[text]}`);
});

const create = (gm, name, source) => ok(gm, 'library:create', { type: 'table', name, data: { source } }).then(({ result }) => result.id);
test('un tirage reste secret, puis la machine à sous part chez tous sans les autres résultats', async t => {
  const { app, gm, ada, bob, room, joined } = await table(t);
  assert.match((await call(gm, 'library:create', { type: 'table', name: 'X', data: { source: '1 : a\n4 : b' } })).error, /De 2 à 3/);
  const id = await create(gm, 'Embuscade', '1-3 : loup-secret\n4-6 : loup-secret');
  await create(gm, 'Autre', 'dragon-secret');
  await refused(ada, 'table:list');
  await refused(ada, 'table:roll', { id });
  const { tables } = await ok(gm, 'table:list');
  assert.deepEqual(tables.map(({ name, first, last, rows }) => [name, first, last, rows]), [['Embuscade', 1, 6, 2], ['Autre', 1, 1, 1]]);

  const { draw: secret } = await ok(gm, 'table:roll', { id });
  await settle(gm, ada, bob);
  assert.equal(secret.text, 'loup-secret');
  for (const player of [ada, bob]) assert.ok(!JSON.stringify(player.received).includes('secret'), 'un joueur a reçu le tirage');
  assert.ok(gm.received.some(({ event, payload }) => event === 'chat:broadcast' && payload.text.includes('loup-secret')));
  await refused(bob, 'table:show', { id: secret.id });

  await ok(gm, 'room:set_role', { memberId: joined.Bob.user.memberId, as: 'screen' });
  bob.received.length = 0;
  await ok(gm, 'table:show', { id: secret.id, hideName: true });
  await settle(gm, ada, bob);
  assert.equal(bob.received.find(({ event }) => event === 'table:spin')?.payload.text, 'loup-secret'); // l'écran de table aussi
  const { payload } = ada.received.find(({ event }) => event === 'table:spin');
  assert.deepEqual(Object.keys(payload).sort(), ['first', 'id', 'last', 'number', 'seed', 'text', 'title']);
  assert.deepEqual([payload.title, payload.text, payload.number], ['Tirage du MJ', 'loup-secret', secret.number]);
  assert.equal(ada.received.find(({ event, payload: m }) => event === 'chat:broadcast' && m.spin === secret.id).payload.text, 'loup-secret');
  assert.ok(!JSON.stringify(ada.received).includes('Embuscade'));
  await refused(gm, 'table:show', { id: secret.id });
  assert.equal((await ok(gm, 'table:list')).draws[0].shown, true);

  // Secrets gardés sur le téléphone : l'ordinateur tire et montre, sans jamais lire.
  room.access.members[Object.keys(room.access.members).find(key => room.access.members[key].role === 'mj')].secretsOnPhone = true;
  gm.received.length = 0;
  const { draw: away } = await ok(gm, 'table:roll', { id });
  await settle(gm);
  assert.deepEqual([away.away, away.text, away.number], [true, undefined, undefined]);
  assert.ok(!JSON.stringify(gm.received).includes('loup-secret'));
  assert.deepEqual((await ok(gm, 'table:list')).draws.map(item => item.text), [undefined, 'loup-secret']);
  await ok(gm, 'table:show', { id: away.id });
  assert.equal(app.services.draws.get('table').length, 2);
});
test('une table se modifie, s’exporte et ne se pose pas sur la carte', async t => {
  const { app, gm } = await table(t), id = await create(gm, 'Butin', 'or\nargent');
  await ok(gm, 'library:update', { id, fields: { name: 'Trésor', source: 'or\nargent\ncuivre' } });
  assert.match((await call(gm, 'library:update', { id, fields: { source: '1 : a\nb' } })).error, /Ligne 2/);
  const { result } = await ok(gm, 'library:table', { id });
  assert.deepEqual([result.name, result.source, result.last], ['Trésor', 'or\nargent\ncuivre', 3]);
  await refused(gm, 'library:instantiate', { id });
  const [me] = [...app.services.library.libraries.keys()], other = '00000000-0000-4000-8000-000000000001';
  const { entries } = app.services.library.of(me);
  assert.equal((await app.services.library.receive(other, structuredClone(entries), async () => null)).added, 1);
  assert.equal(app.services.library.tables(other)[0].name, 'Trésor');
  await assert.rejects(app.services.library.receive(other, [{ ...entries[0], id: 'x1', data: { source: '' } }], async () => null), /invalide/);
});
