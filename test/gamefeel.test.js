'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const Feel = require('../public/js/shared/game-feel');
const Parts = require('../public/js/shared/spell-parts');

test('courbes : elles partent de 0, finissent à 1 et ne débordent que là où c’est voulu', () => {
  for (const name of ['out', 'in', 'launch', 'settle']) {
    assert.ok(Math.abs(Feel.ease[name](0)) < 1e-9, name);
    assert.equal(Feel.ease[name](1), 1, name);
    assert.equal(Feel.ease[name](5), 1, name);
  }
  assert.ok(Feel.ease.launch(0.3) < 0.3, 'le départ est retenu');
  assert.ok(Math.max(...Array.from({ length: 50 }, (_, i) => Feel.ease.settle(i / 50))) < 1.15);
});

test('intensités : seules l’explosion et la rupture sont fortes, le réglage à 0 supprime tout accent', () => {
  assert.deepEqual(Object.keys(Parts.ENDINGS).filter(ending => Feel.nameOf(ending) === 'strong').sort(), ['explosion', 'shatter']);
  for (const ending of ['none', 'heal', 'bless', 'sleep']) assert.equal(Feel.nameOf(ending), 'quiet');
  for (const ending of Feel.RINGED) assert.ok(Parts.ENDINGS[ending], `${ending} existe`);
  const { quiet, normal, strong } = Feel.PROFILES;
  assert.ok(quiet.scale < normal.scale && normal.scale < strong.scale);
  const none = Feel.profile('strong', 0);
  assert.deepEqual([none.scale, none.bits, none.stop, none.rings, none.shake], [1, [0, 0], 0, 0, 0]);
  assert.equal(Feel.profile('strong', 1).scale, strong.scale);
  assert.deepEqual(Feel.profile('normal', 0.5).bits, [3, 5]);
  assert.equal(Feel.profile('inconnu', NaN).scale, normal.scale);
});

test('éclats : deux par seconde au plus, tous effets confondus', () => {
  const allowed = Feel.flashGuard();
  assert.deepEqual([0, 100, 200, 900, 1001, 1050, 1100].map(allowed), [true, true, false, false, true, false, true]);
});

test('recul : il attend le contact, pousse dans le sens du coup, puis rend le pion à sa place', () => {
  assert.equal(Feel.recoil(0.05, 0, false, 1), null);
  assert.equal(Feel.recoil(0.2, null, false, 1), null, 'sans direction connue, pas de recul');
  const push = Feel.recoil(Feel.CONTACT + 0.04, 0, true, 1);
  assert.ok(push.x > 4 && push.x <= 7 && Math.abs(push.y) < 1e-9);
  assert.equal(Feel.recoil(Feel.CONTACT + 0.25, 0, true, 1), null);
  assert.equal(Feel.recoil(Feel.CONTACT + 0.04, 0, true, 0).x, 0);
});
