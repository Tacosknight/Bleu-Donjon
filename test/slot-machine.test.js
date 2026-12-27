'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { machine, lever, SYMBOLS, STOPS } = require('../public/js/shared/slot-machine');

const SPANS = [[1, 1], [1, 2], [1, 6], [2, 12], [1, 20], [1, 100], [500, 1000]];

test('les trois rouleaux s’arrêtent sur le nombre tiré, et ne montrent que des nombres possibles', () => {
  for (const [first, last] of SPANS) for (let seed = 1; seed <= 40; seed++) {
    const number = first + (seed * 7919) % (last - first + 1), { reels, duration } = machine({ first, last, number, seed });
    assert.equal(duration, STOPS.at(-1));
    for (const { stop, position, cell, final } of reels) {
      for (const time of [stop, stop + 1, 60]) assert.equal(position(time), final);
      assert.deepEqual(cell(final), { number });
      for (let i = final - 60; i < final + 3; i++) {
        const { number: shown, symbol } = cell(i);
        assert.ok(symbol ? SYMBOLS.includes(symbol) : shown >= first && shown <= last && (i === final || shown !== number));
      }
    }
  }
});
test('les rouleaux ne sautent pas, partent arrêtés et tournent de la même façon partout', () => {
  for (const seed of [1, 77, 123456]) {
    const draw = { first: 1, last: 20, number: 7, seed }, { reels, duration } = machine(draw), twin = machine(draw).reels;
    reels.forEach((reel, i) => {
      assert.equal(reel.position(0), reel.position(0.3));
      for (let time = 0.002; time < duration + 0.2; time += 0.002) {
        const step = reel.position(time) - reel.position(time - 0.002);
        assert.ok(step > -0.01 && step < 0.05, `rouleau ${i}, ${time.toFixed(3)} s : ${step}`);
        assert.equal(reel.position(time), twin[i].position(time));
      }
    });
  }
  assert.deepEqual([lever(0), Math.abs(lever(10)) < 0.001, lever(0.4) > 0.99], [0, true, true]);
});
