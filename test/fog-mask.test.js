'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const Fog = require('../public/js/shared/fog-mask');

test('révéler, recouvrir, et revenir à une grille vide', () => {
  const tiles = {};
  assert.equal(Fog.paint(tiles, { type: 'rect', x: 100, y: 100, w: 400, h: 200 }), true);
  assert.equal(Fog.isKnown(tiles, 105, 105), true);
  assert.equal(Fog.isKnown(tiles, 495, 295), true);
  assert.equal(Fog.isKnown(tiles, 95, 105), false);
  assert.equal(Fog.isKnown(tiles, 505, 105), false);
  assert.equal(Fog.paint(tiles, { type: 'rect', x: 100, y: 100, w: 400, h: 200 }), false, 'déjà révélé');
  Fog.paint(tiles, { type: 'circle', x: 300, y: 200, r: 40 }, false);
  assert.equal(Fog.isKnown(tiles, 300, 200), false);
  assert.equal(Fog.isKnown(tiles, 300, 120), true);
  Fog.paint(tiles, { type: 'rect', x: 0, y: 0, w: 1000, h: 1000 }, false);
  assert.deepEqual(tiles, {});
});

test('un polygone suit son contour, creux compris', () => {
  const tiles = {};
  Fog.paint(tiles, { type: 'polygon', points: [{ x: 0, y: 0 }, { x: 600, y: 0 }, { x: 600, y: 600 }, { x: 300, y: 200 }, { x: 0, y: 600 }] });
  assert.equal(Fog.isKnown(tiles, 300, 100), true);
  assert.equal(Fog.isKnown(tiles, 300, 400), false);
  assert.equal(Fog.isKnown(tiles, 25, 500), true);
});

test('la grille reste bornée quel que soit le nombre d’explorations', () => {
  const tiles = {};
  const explore = n => { for (let i = 0; i < n; i++) Fog.paint(tiles, { type: 'circle', x: (i * 197) % 2400, y: (i * 131) % 1600, r: 90 }); return JSON.stringify(tiles).length; };
  assert.ok(explore(300) < 12000);
  assert.ok(explore(3000) < 12000);
  Fog.paint(tiles, { type: 'rect', x: 0, y: 0, w: Fog.MAX, h: Fog.MAX });
  assert.equal(tiles['0,0'], 'F');
  assert.equal(Object.keys(tiles).length, 2500);
  assert.equal(Fog.isValid(tiles), true);
});

test('les zones et grilles malformées sont refusées', () => {
  for (const area of [null, 3, { type: 'polygon', points: [{ x: 1, y: 1 }] }, { type: 'polygon', points: [{}, {}, {}] }, { type: 'rect', x: 'a', w: 1 }, { type: 'circle', x: Infinity, r: 5 }]) assert.throws(() => Fog.paint({}, area));
  for (const tiles of [null, [], { 'a,b': 'F' }, { '0,0': 'zz' }, { '0,0': 1 }, { '100,0': 'F' }]) assert.equal(Fog.isValid(tiles), false);
});
