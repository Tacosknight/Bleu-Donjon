'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { diff, apply } = require('../public/js/shared/state-patch');
const wire = value => value === undefined ? undefined : JSON.parse(JSON.stringify(value));
function roundTrip(before, after) {
  const frozen = JSON.stringify(before);
  const patch = wire(diff(before, after));
  assert.deepEqual(apply(before, patch), wire(after));
  assert.equal(JSON.stringify(before), frozen, 'l’état d’origine est intact');
  return patch;
}

test('un état identique ne produit rien', () => {
  const state = { a: [{ id: 'x', n: 1 }], b: { c: null }, d: [1, 2] };
  assert.equal(diff(state, structuredClone(state)), undefined);
});

test('une liste à identifiants n’envoie que les éléments modifiés', () => {
  const tokens = Array.from({ length: 50 }, (_, i) => ({ id: `t${i}`, x: i, name: `Pion ${i}` }));
  const after = structuredClone(tokens);
  after[3].x = 99; after.splice(10, 1); after.push({ id: 'new', x: 1 });
  assert.deepEqual(roundTrip({ tokens }, { tokens: after }), { o: { tokens: { i: { t3: { o: { x: { v: 99 } } } }, a: [{ id: 'new', x: 1 }], r: ['t10'] } } });
});

test('ordre changé, listes sans identifiant, listes vides, champs retirés, nuls et types changés', () => {
  roundTrip({ l: [{ id: 'a' }, { id: 'b' }] }, { l: [{ id: 'b' }, { id: 'a' }] });
  roundTrip({ l: [{ id: 'a' }, { id: 'b' }] }, { l: [{ id: 'a' }, { id: 'n' }, { id: 'b' }] });
  roundTrip({ l: [1, 2] }, { l: [1, 2, 3] });
  roundTrip({ l: [{ id: 'a' }, { id: 'a' }] }, { l: [{ id: 'a', x: 1 }, { id: 'a' }] });
  roundTrip({ l: [{ id: 'a' }] }, { l: [] });
  roundTrip({ l: [] }, { l: [{ id: 'a' }] });
  roundTrip({ a: 1, b: 2 }, { a: 1 });
  roundTrip({ a: { b: 1 } }, { a: null });
  roundTrip({ a: null }, { a: { b: 1 } });
  roundTrip({ a: undefined }, { a: 3 });
  roundTrip({ a: 1 }, { a: undefined, b: undefined });
  roundTrip({ a: [1] }, { a: { 0: 1 } });
});

test('suites aléatoires de modifications', () => {
  let seed = 7;
  const random = n => (seed = (seed * 1103515245 + 12345) % 2147483648) % n;
  const make = () => ({ round: random(3), turn: random(2) ? null : { slot: random(4) }, fog: { tiles: Object.fromEntries(Array.from({ length: random(6) }, () => [`${random(4)},0`, String(random(3))])) },
    tokens: [...new Set(Array.from({ length: random(8) }, () => random(9)))].map(id => ({ id: `t${id}`, x: random(3), conditions: random(2) ? [] : [{ id: 'burning', duration: random(3) }] })) });
  let state = make();
  for (let i = 0; i < 500; i++) { const next = make(); roundTrip(state, next); state = next; }
});
