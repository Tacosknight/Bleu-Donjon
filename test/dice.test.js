'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { parseFormula, rollFormula } = require('../src/rules/dice');
const { DEFAULT_SETTINGS, normalizeSettings } = require('../src/rules/settings');
const sequence = (...values) => () => values.shift();

test('avantage : 2d20kh1+5 garde le meilleur dé', () => {
  const roll = rollFormula('2d20kh1+5', sequence(4, 17));
  assert.deepEqual([roll.total, roll.rolls, roll.natural, roll.modifier], [22, [17], 17, 5]);
  assert.deepEqual(roll.terms[0].dice, [{ value: 4, kept: false }, { value: 17, kept: true }]);
  assert.equal(rollFormula('2d20kl1', sequence(4, 17)).total, 4);
});
test('formule composée : 1d20+1d4+2, soustractions comprises', () => {
  const roll = rollFormula(' 1d20 + 1D4 + 2 ', sequence(20, 3));
  assert.deepEqual([roll.total, roll.isCriticalSuccess, roll.formula], [25, true, '1d20+1d4+2']);
  assert.equal(rollFormula('10-1d6-1', sequence(4)).total, 5);
});
test('retirer des dés : 4d6dl1 et 4d6dh1 ; égalités et d%', () => {
  assert.equal(rollFormula('4d6dl1', sequence(1, 6, 5, 4)).total, 15);
  assert.equal(rollFormula('4d6dh1', sequence(1, 6, 5, 4)).total, 10);
  assert.deepEqual(rollFormula('3d6kh2', sequence(5, 5, 5)).rolls, [5, 5]);
  assert.equal(parseFormula('d%').terms[0].sides, 100);
});
test('une réussite critique exige un seul d20 gardé', () => {
  assert.equal(rollFormula('2d20', sequence(20, 20)).isCriticalSuccess, false);
  assert.equal(rollFormula('2d20kh1', sequence(1, 20)).isCriticalSuccess, true);
  assert.equal(rollFormula('1d6', sequence(1)).isCriticalFailure, false);
});
test('formules invalides ou démesurées refusées', () => {
  for (const bad of ['', '  ', null, 'abc', '1d', 'd', '1d20+', '1d20++2', '1d20 1d4x', '1d1', '1d1001', '101d6', '60d6+60d6', '0d6', '2d20kh3', '2d20kh0', '2d6dl2', '1'.repeat(200), '1d6*2', '9999999', Array(30).fill('1').join('+')]) {
    assert.throws(() => rollFormula(bad), undefined, String(bad));
  }
});
test('le tirage par défaut reste dans les bornes', () => {
  const seen = new Set();
  for (let i = 0; i < 2000; i++) seen.add(rollFormula('1d6').total);
  assert.deepEqual([...seen].sort(), [1, 2, 3, 4, 5, 6]);
});
test('réglages : valeurs inconnues ignorées, défauts conservés', () => {
  assert.deepEqual(normalizeSettings({ traps: false, x: 1, vision: 'non' }), { ...DEFAULT_SETTINGS, traps: false });
  assert.deepEqual(normalizeSettings(null), { ...DEFAULT_SETTINGS });
});
