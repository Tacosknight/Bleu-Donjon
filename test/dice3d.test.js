'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { io } = require('socket.io-client');
const { ok, table, settle } = require('./support/table');
const Physics = require('../public/js/shared/dice-physics');
const { createCharge, gravityFilter, CALM_MS } = require('../public/js/shared/dice-charge');
const { readCast, ELEMENTS, TRAYS } = require('../src/rules/diceCast');
const { rollFormula } = require('../src/rules/dice');

const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];

test('les six dés ont la bonne forme, des faces planes et des faces opposées de somme constante', () => {
  const expected = { d4: [4, 4, 12], d6: [8, 6, 24], d8: [6, 8, 24], d10: [12, 10, 10], d12: [20, 12, 60], d20: [12, 20, 60] };
  for (const kind of Physics.KINDS) {
    const form = Physics.shape(kind), sides = Number(kind.slice(1));
    assert.deepEqual([form.points.length, form.faces.length, form.symmetries.length], expected[kind], kind);
    assert.deepEqual([...form.values].sort((a, b) => a - b), Array.from({ length: sides }, (_, i) => i + 1));
    if (kind === 'd4') continue;
    form.faces.forEach((face, i) => {
      const opposite = form.faces.findIndex(other => dot(face.normal, other.normal) < -0.999);
      assert.equal(form.values[i] + form.values[opposite], sides + 1);
    });
  }
  assert.equal(Physics.shape('constructor'), null);
});

test('chaque nombre possible se pose sur le dessus, à plat', () => {
  for (const kind of Physics.KINDS) for (let value = 1; value <= Number(kind.slice(1)); value++) {
    const run = Physics.simulate([{ kind, value }], { seed: value * 991, force: value % 4 / 3, angle: [value % 3 - 1, 1] });
    assert.equal(Physics.read(run.dice[0]), value, `${kind} ${value}`);
    assert.ok(run.flat && run.duration > 0.5 && run.duration < 6.1, `${kind} : ${run.duration} s`);
    assert.ok(run.impacts.length > 0);
    // Il reste dans le cercle et ne s'enfonce pas dans le sol.
    for (const [x, y, z] of run.dice[0].frames) assert.ok(Math.hypot(x, y) < run.radius + 0.3 && z > 0.2, `${kind} sorti du cercle`);
  }
});

test('plusieurs dés s’entrechoquent sans se traverser ; une graine donne un seul mouvement', () => {
  const dice = Physics.diceOf(rollFormula('4d6+2d20+1d100').terms);
  assert.equal(dice.length, 8);
  const cast = { seed: 12345, force: 0.9, angle: [0.6, 0.8] };
  const run = Physics.simulate(dice, cast);
  run.dice.forEach((die, i) => assert.equal(Physics.read(die), dice[i].value));
  assert.ok(run.impacts.some(impact => impact.dice), 'aucun choc entre dés');
  // Une fois posés, aucun dé n'en pénètre un autre, même côte à côte sur le sol.
  const place = ({ form, frames }) => { const f = frames.at(-1), p = f.slice(0, 3), q = f.slice(3); return { form, p, q, world: form.points.map(v => Physics.turn(q, v).map((c, k) => c + p[k])) }; };
  for (const formula of ['8d6', '12d6', '6d8+4d4', '4d12+4d10', '6d20']) for (let seed = 1; seed <= 6; seed++) {
    const settled = Physics.simulate(Physics.diceOf(rollFormula(formula).terms), { seed: seed * 4241, force: seed / 6 }).dice.map(place);
    for (let i = 0; i < settled.length; i++) for (let j = 0; j < i; j++) {
      const depth = Physics.overlap(settled[i], settled[j])?.depth ?? 0;
      assert.ok(depth < 0.09, `${formula}, graine ${seed} : dés mêlés de ${depth.toFixed(2)}`);
    }
  }
  assert.deepEqual(Physics.simulate(dice, cast), run);
  // D'autres nombres, le même mouvement : seule la peau du dé change.
  const other = Physics.simulate(dice.map(die => ({ ...die, value: 1 })), cast);
  assert.deepEqual(other.dice.map(d => d.frames.map(f => f.slice(0, 3))), run.dice.map(d => d.frames.map(f => f.slice(0, 3))));
});

test('un jet qui n’existe pas en dés réels garde l’affichage simple', () => {
  const dice = formula => Physics.diceOf(rollFormula(formula).terms);
  for (const formula of ['1d3', '1d20+1d7', '13d6', '7d100', '1d1000']) assert.equal(dice(formula), null, formula);
  assert.equal(dice('12d6').length, 12);
  const hundred = value => Physics.diceOf([{ sign: 1, sides: 100, dice: [{ value, kept: true }] }]).map(d => d.value % 10);
  assert.deepEqual([hundred(100), hundred(7), hundred(42), hundred(90)], [[0, 0], [0, 7], [4, 2], [9, 0]]);
  assert.deepEqual(Physics.diceOf([{ sign: 1, sides: 20, dice: [{ value: 3, kept: false }, { value: 18, kept: true }] }]).map(d => d.kept), [false, true]);
});

test('secouer remplit la jauge, tenir le téléphone non ; le calme lance', () => {
  const still = createCharge();
  for (let t = 0; t < 5000; t += 16) still.motion([0.4, 0.8, 1.2], t);
  assert.equal(still.level, 0);
  assert.equal(still.released(6000), false);
  const shaken = createCharge();
  let now = 0;
  for (; now < 2500; now += 16) shaken.motion([Math.floor(now / 80) % 2 ? 20 : -20, 5, 2], now);
  assert.equal(shaken.level, 1);
  assert.equal(shaken.released(now), false);
  assert.equal(shaken.released(now + CALM_MS + 20), true);
  assert.ok(Math.abs(Math.hypot(...shaken.angle) - 1) < 1e-9);
  // Un choc isolé ne suffit pas, et un capteur muet ou bloqué ne casse rien.
  const bump = createCharge();
  bump.motion([25, 0, 0], 0); bump.motion([25, 0, 0], 16); bump.motion([NaN, 0, 0], 32);
  assert.ok(bump.level < 0.1 && !bump.released(5000));
  const rubbed = createCharge();
  for (let i = 0; i < 30; i++) rubbed.rub(i % 2 ? 40 : -40, -10);
  assert.ok(rubbed.level > 0.5 && rubbed.angle[1] > 0);
  const free = gravityFilter();
  let values;
  for (let i = 0; i < 200; i++) values = free([0, 9.81, 0]);
  assert.ok(Math.hypot(...values) < 0.01);
});

test('le serveur borne la mise en scène et tire lui-même la graine', () => {
  for (const raw of [undefined, null, 'x', [], { element: '__proto__', force: 9, angle: ['a', 1] }, { element: 'constructor', force: -1, angle: [0, 0] }, { force: NaN, angle: [Infinity, 1] }, { seed: 7, extra: 'x'.repeat(9999) }]) {
    const cast = readCast(raw);
    assert.deepEqual(Object.keys(cast), ['seed', 'element', 'tray', 'force', 'angle']);
    assert.equal(cast.element, 'stone');
    assert.ok(cast.force >= 0 && cast.force <= 1 && Math.abs(Math.hypot(...cast.angle) - 1) < 0.01);
    assert.ok(Number.isInteger(cast.seed));
  }
  assert.notEqual(readCast({ seed: 7 }).seed, 7);
  for (const element of ELEMENTS) assert.equal(readCast({ element }).element, element);
  assert.deepEqual(readCast({ force: 0.834, angle: [3, 4] }).angle, [0.6, 0.8]);
});

test('toute la table reçoit le même lancer ; un jet privé ou caché ne montre rien aux autres', async t => {
  const { gm, ada, bob } = await table(t);
  const screen = Object.assign(io(gm.url, { extraHeaders: { Cookie: gm.cookie }, transports: ['websocket'], reconnection: false }), { received: [] });
  t.after(() => screen.disconnect());
  screen.onAny((event, payload) => screen.received.push({ event, payload }));
  await new Promise(resolve => screen.once('connect', resolve));
  await ok(screen, 'room:join', { roomId: 'table', username: 'Écran', view: 'screen' });
  const rolls = user => user.received.filter(r => r.event === 'dice:result').map(r => r.payload);
  await ok(ada, 'dice:roll', { formula: '1d20', cast: { element: 'frost', force: 0.8, angle: [0, 1] } });
  await settle(gm, ada, bob);
  assert.deepEqual(rolls(bob).at(-1).cast, rolls(ada).at(-1).cast);
  assert.equal(rolls(bob).at(-1).cast.element, 'frost');
  assert.equal(rolls(bob).at(-1).by, rolls(gm).at(-1).by);
  await ok(ada, 'dice:roll', { formula: '1d20', visibility: 'private', cast: { element: 'storm' } });
  await settle(gm, ada, bob);
  assert.deepEqual([rolls(gm).length, rolls(ada).length, rolls(bob).length], [2, 2, 1]);
  // Jet caché : le lanceur ne reçoit ni dés, ni graine, ni total.
  const { result } = await ok(ada, 'dice:roll', { formula: '1d20', visibility: 'blind', cast: { element: 'storm' } });
  await settle(gm, ada, bob);
  for (const seen of [result, rolls(ada).at(-1)]) assert.deepEqual([seen.blind, seen.cast, seen.terms, seen.total], [true, undefined, undefined, undefined]);
  assert.equal(rolls(bob).length, 1);
  assert.equal(rolls(gm).at(-1).cast.element, 'stone'); // même le MJ n'y lit pas qui lance
  await ok(gm, 'dice:roll', { formula: '1d20', visibility: 'private' });
  // L'écran de table n'a vu que le jet public, jamais ceux du MJ dont il partage l'identité.
  await ok(gm, 'dice:roll', { formula: '1d4' });
  for (let i = 0; i < 40 && rolls(screen).length < 2; i++) await new Promise(resolve => setTimeout(resolve, 25));
  assert.deepEqual(rolls(screen).map(r => [r.formula, r.visibility]), [['1d20', 'public'], ['1d4', 'public']]);
});

test('matière et plateau : dix et six choix, valeurs inconnues ignorées', () => {
  assert.deepEqual([ELEMENTS.length, TRAYS.length], [10, 6]);
  for (const tray of TRAYS) assert.equal(readCast({ tray, element: 'bone' }).tray, tray);
  for (const bad of ['constructor', '__proto__', '', null, 3, ['felt'], { felt: 1 }]) assert.deepEqual([readCast({ tray: bad }).tray, readCast({ element: bad }).element], ['none', 'stone'], String(bad));
  const secret = readCast({ element: 'glass', tray: 'altar', force: 1, angle: [1, 0] }, { secret: true });
  assert.deepEqual([secret.element, secret.tray], ['stone', 'none']);
  assert.notDeepEqual([secret.force, secret.angle], [1, [1, 0]], 'l’élan choisi ne se retrouve pas non plus');
});

test('l’apparence ne change ni le tirage, ni le mouvement des dés', () => {
  for (const formula of ['1d20', '2d6+3', '1d100']) {
    const terms = rollFormula(formula).terms, dice = Physics.diceOf(terms), cast = { seed: 77, force: 0.5, angle: [0.2, 1] };
    const plain = Physics.simulate(dice, cast);
    for (const element of ELEMENTS) for (const tray of TRAYS) {
      const run = Physics.simulate(dice, { ...cast, element, tray });
      assert.deepEqual(run.dice.map(Physics.read), plain.dice.map(Physics.read));
      assert.equal(run.frames, plain.frames);
    }
  }
});

test('toute la table reçoit le style de la personne qui lance ; un jet secret part neutre', async t => {
  const { gm, ada, bob } = await table(t), style = { element: 'pearl', tray: 'deck' };
  const seen = socket => socket.received.filter(({ event }) => event === 'dice:result').map(({ payload }) => payload);
  await ok(ada, 'dice:roll', { formula: '1d20', cast: style });
  await settle(gm, bob, ada);
  for (const socket of [gm, ada, bob]) assert.deepEqual([seen(socket)[0].cast.element, seen(socket)[0].cast.tray], ['pearl', 'deck']);
  for (const visibility of ['private', 'blind']) await ok(ada, 'dice:roll', { formula: '1d20', visibility, cast: style });
  await ok(gm, 'dice:roll', { formula: '1d20', visibility: 'private', cast: style });
  await settle(gm, bob, ada);
  assert.equal(seen(bob).length, 1, 'Bob ne reçoit aucun des trois jets secrets');
  const hidden = [...seen(gm), ...seen(ada)].filter(({ visibility }) => visibility !== 'public');
  assert.equal(hidden.length, 5);
  for (const { cast } of hidden) if (cast) assert.deepEqual([cast.element, cast.tray], ['stone', 'none']);
  assert.equal(JSON.stringify(hidden).match(/pearl|deck/), null);
});

test('le résultat n’attend pas un dé qui n’en finit pas de glisser', () => {
  const dice = Physics.diceOf([{ sides: 6, dice: Array.from({ length: 10 }, (_, i) => ({ value: 1 + i % 6, kept: true })) }]);
  // Ces graines faisaient rouler les dés près de six secondes.
  for (const seed of [289857482, 240425394, 158648240, 274478514]) {
    const run = Physics.simulate(dice, { seed, force: 0.5, angle: [0, 1] });
    assert.ok(run.flat && run.duration <= 3.5, `${seed} : ${run.duration} s`);
    assert.deepEqual(run.dice.map(Physics.read), dice.map(die => die.value));
  }
});
