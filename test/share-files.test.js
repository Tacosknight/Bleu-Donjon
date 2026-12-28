'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const Share = require('../public/js/shared/share-files');
const { table, ok } = require('./support/table');

const pixel = 'data:image/png;base64,iVBORw0KGgo=';
const cloud = { id: 'abc', name: 'Nuée', form: 'cone', matter: 'poison', ending: 'mark', color: '#123456', size: 4, duration: 3, rounds: 0, imageUrl: '/x.webp', soundId: 'cri' };

test('un sort fait l’aller-retour, image comprise, sans rien de la campagne', async t => {
  const text = Share.packSpell(cloud, pixel);
  for (const secret of ['abc', 'cri', '/x.webp']) assert.equal(text.includes(secret), false);
  const { spell, image } = Share.readSpell(text);
  assert.equal(image, pixel);
  const { ada, room } = await table(t), { slot } = room.characters.find(hero => hero.name === 'Ada');
  await ok(ada, 'spell:save', { target: { slot }, spell });
  const { id, imageUrl, soundId, ...saved } = room.characters.find(hero => hero.name === 'Ada').spells[0];
  assert.deepEqual(saved, spell);
});

test('un fichier étranger, abîmé ou trop récent est refusé avec sa raison', () => {
  const tables = Share.packTables([{ name: 'Butin', source: 'or' }]), spell = Share.packSpell(cloud), change = (text, edit) => { const data = JSON.parse(text); edit(data); return JSON.stringify(data); };
  assert.throws(() => Share.readSpell('bonjour'), /n’est pas un sort/);
  assert.throws(() => Share.readTables('null'), /n’est pas une table/);
  assert.throws(() => Share.readSpell(tables), /contient une table/);
  assert.throws(() => Share.readTables(spell), /contient un sort/);
  assert.throws(() => Share.readSpell(change(spell, data => { data.version = 2; })), /plus récente/);
  assert.throws(() => Share.readSpell(change(spell, data => { data.spell.image = 'https://exemple.org/x.png'; })), /abîmé/);
  assert.throws(() => Share.readSpell(change(spell, data => { data.spell = []; })), /abîmé/);
  for (const list of [[], 'x', [null], [{ name: ' ', source: 'or' }], [{ name: 'A', source: 'or' }, { name: 'à', source: 'or' }], Array.from({ length: 41 }, (_, n) => ({ name: `T${n}`, source: 'or' }))]) assert.throws(() => Share.readTables(change(tables, data => { data.tables = list; })), /abîmé/);
  assert.throws(() => Share.readTables(change(tables, data => { data.tables[0].source = '1 : a\n3 : b'; })), /Le 2 n’a pas de résultat/);
});

test('une table emporte celles qu’elle cite, même en boucle', async () => {
  const mine = { foret: 'Un marchand : [Butin]\n[Inconnue]', butin: 'Une clé, [Détail]', detail: 'rouillée, puis [Forêt]' };
  const key = name => name.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
  const found = await Share.withCited('Forêt', async name => (mine[key(name)] ? { id: 1, name, source: mine[key(name)] } : null));
  assert.deepEqual(found.map(item => [item.name, item.id]), [['Forêt', undefined], ['Butin', undefined], ['Détail', undefined]]);
  assert.deepEqual(Share.readTables(Share.packTables(found)), found);
  await assert.rejects(Share.withCited('0', async name => ({ name, source: `[${Number(name) + 1}]` })), /trop/);
});

test('rien n’est remplacé : une table identique ressert, un nom pris est renommé partout', () => {
  const received = [{ name: 'Forêt', source: 'Un marchand : [butin]\nRien' }, { name: 'Butin', source: 'or' }];
  assert.deepEqual(Share.merge(received, []).map(({ name, same }) => [name, same]), [['Forêt', false], ['Butin', false]]);
  assert.deepEqual(Share.merge(received, [{ name: 'BUTIN', source: ' or \r\n' }]).map(({ name, same }) => [name, same]), [['Forêt', false], ['Butin', true]]);
  assert.deepEqual(Share.merge(received, [{ name: 'Butin', source: 'argent' }, { name: 'Butin (2)', source: 'x' }]), [
    { name: 'Forêt', source: 'Un marchand : [Butin (3)]\nRien', same: false }, { name: 'Butin (3)', source: 'or', same: false }]);
  assert.ok(Share.merge(received, structuredClone(received)).every(item => item.same));
  // Même texte, mais « Butin » n'y désigne pas la même table : il faut une seconde « Forêt ».
  assert.deepEqual(Share.merge(received, [received[0], { name: 'Butin', source: 'argent' }]).map(item => item.name), ['Forêt (2)', 'Butin (2)']);
});
