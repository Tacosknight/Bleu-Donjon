'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const Parts = require('../public/js/shared/spell-parts');
const ShareFiles = require('../public/js/shared/share-files');
const { dcOf } = require('../src/rules/concentration');
const { readLasting } = require('../src/rules/lastingSpells');
const { projectMap } = require('../src/security/projections');
const { ok, refused, table, settle } = require('./support/table');

const pause = () => new Promise(resolve => setTimeout(resolve, 720));
const of = (socket, event) => socket.received.filter(item => item.event === event).map(item => item.payload);
const onMap = socket => socket.view.state.map;
const WEB = { name: 'Toile', form: 'square', matter: 'web', size: 2, rounds: 9, concentration: true };

/** Table sans brouillard ni vision ; Ada a une toile à concentration. */
async function ready(t) {
  const all = await table(t), { gm, ada, hero, room } = all, target = { slot: hero.slot };
  await ok(gm, 'map:update_settings', { fogEnabled: false });
  await ok(gm, 'campaign:update_settings', { settings: { vision: false } });
  const { spellId } = await ok(ada, 'spell:save', { target, spell: WEB }), sheet = room.characters.find(c => c.slot === hero.slot);
  return { ...all, target, sheet, spellId, cast: (extra = {}) => ok(ada, 'spell:cast', { target, spellId, to: { x: 400, y: 200 }, ...extra }) };
}
/** Un PNJ, son sort et `count` pions. */
async function sorcerer(gm, count = 1) {
  const { npc } = await ok(gm, 'npc:save', { fields: { name: 'Mage' } }), target = { npcId: npc.id };
  const tokens = [];
  for (let i = 0; i < count; i++) tokens.push(...(await ok(gm, 'npc:place', { npcId: npc.id, x: 500 + i * 100, y: 400 })).tokens);
  for (const token of tokens) await ok(gm, 'map:update_token', { tokenId: token.id, fields: { maxHp: 30, hp: 30 } });
  const { spellId } = await ok(gm, 'spell:save', { target, spell: { ...WEB, name: 'Voile du mage' } });
  return { npc, target, tokens, cast: tokenId => ok(gm, 'spell:cast', { target, spellId, tokenId, to: { x: 400, y: 300 } }) };
}

test('réglage : seulement pour un sort qui reste, gardé dans un fichier partagé, absent des anciens sorts', () => {
  assert.equal(Parts.readParts({ form: 'dome', rounds: 3, concentration: true }).concentration, true);
  for (const raw of [{ form: 'dome', rounds: 0, concentration: true }, { form: 'ray', rounds: 3, concentration: true }, { form: 'dome', rounds: 3 }, { form: 'dome', rounds: 3, concentration: 'oui' }]) assert.ok(!('concentration' in Parts.readParts(raw)));
  const base = Parts.readParts({ form: 'dome', rounds: 3, concentration: true });
  assert.ok(!('concentration' in Parts.readParts({ ...base, concentration: false }, base)), 'on peut la décocher');
  assert.equal(ShareFiles.readSpell(ShareFiles.packSpell(WEB)).spell.concentration, true);
  const named = Parts.PRESETS.flatMap(([, spells]) => spells).filter(spell => spell.concentration).map(spell => spell.name);
  assert.deepEqual(named, ['Rayon de lune', 'Globe d’invulnérabilité', 'Esprits gardiens', 'Arme spirituelle', 'Toile d’araignée', 'Mur de feu', 'Barrière de lames', 'Brume mortelle', 'Fléau d’insectes', 'Tentacules noirs']);
  const placed = { ...WEB, id: 'a', x: 1, y: 1, by: { slot: 0 }, checks: [12, 5, 'x', 31, 10] };
  assert.deepEqual(readLasting([placed])[0].checks, [12, 10]);
  assert.ok(!('checks' in readLasting([{ ...placed, concentration: false }])[0]));
  assert.deepEqual([1, 21, 23, 24, 59, 60, 200].map(dcOf), [10, 10, 11, 12, 29, 30, 30]);
});

test('chaque façon de perdre des PV demande un jet ; un soin, une forme quittée ou un maximum corrigé n’en demandent pas', async t => {
  const { gm, ada, bob, room, hero, target, sheet, cast } = await ready(t);
  await ok(gm, 'char:update_full', { slot: hero.slot, fields: { maxHp: 200, hp: 200 } });
  await cast();
  const spell = () => room.map.spells[0], checks = () => spell().checks || [];
  await ok(gm, 'char:update_vitals', { slot: hero.slot, hpChange: -5 });
  assert.deepEqual(checks(), [10]);
  await ok(gm, 'group:adjust_hp', { tokenIds: [hero.id], change: -30 });
  assert.deepEqual(checks(), [10, 15]);
  await ok(gm, 'char:update_vitals', { slot: hero.slot, hpChange: 4 });
  await ok(gm, 'char:update_full', { slot: hero.slot, fields: { maxHp: 100, hp: 100 } });
  assert.deepEqual(checks(), [10, 15]);
  // Métamorphose : ses PV comptent, la quitter non.
  await ok(gm, 'form:take', { target, form: { name: 'Ours', icon: 'wolf', color: '#7c4a1e', size: 80, maxHp: 40 } });
  await ok(gm, 'char:update_vitals', { slot: hero.slot, hpChange: -26 });
  assert.deepEqual([checks(), sheet.hp], [[10, 15, 13], 100]);
  await ok(gm, 'form:leave', { target });
  assert.equal(checks().length, 3);
  // Un piège.
  const { trap } = await ok(gm, 'map:add_trap', { trap: { x: 300, y: 200, r: 30, damage: 24, dc: 30 } });
  await ok(gm, 'map:move_token', { tokenId: hero.id, x: 300, y: 200 });
  if (sheet.hp === 100) await ok(gm, 'map:trigger_trap', { trapId: trap.id, tokenId: hero.id });
  assert.equal(checks().length, 4);
  // Qui répond : le lanceur ou le MJ, un jet après l'autre.
  await refused(bob, 'spell:hold', { spellId: spell().id });
  await settle(ada, bob, gm);
  assert.deepEqual([onMap(ada).spells[0].checks, onMap(gm).spells[0].checks], [checks(), checks()]);
  assert.doesNotMatch(JSON.stringify(bob.received), /"checks"|"concentration"/);
  await ok(ada, 'spell:hold', { spellId: spell().id, left: 4 });
  await refused(gm, 'spell:hold', { spellId: spell().id, left: 4 });
  await refused(gm, 'spell:end', { spellId: spell().id, left: 4 });
  for (let left = 3; left; left--) await ok(gm, 'spell:hold', { spellId: spell().id, left });
  await refused(gm, 'spell:hold', { spellId: spell().id });
  assert.ok(!('checks' in spell()));
});

test('0 PV, sommeil et pion retiré rompent le sort ; Ctrl + Z rend tout ensemble', async t => {
  const { gm, ada, room, hero, sheet, target, spellId, cast } = await ready(t);
  await cast();
  const full = sheet.hp;
  await ok(gm, 'char:update_vitals', { slot: hero.slot, hpChange: -full });
  await settle(ada);
  assert.deepEqual([room.map.spells.length, of(ada, 'spell:ended').length], [0, 1]);
  await refused(ada, 'spell:cast', { target, spellId, to: { x: 400, y: 200 } });
  await ok(gm, 'map:undo');
  assert.deepEqual([sheet.hp, room.map.spells.length, 'checks' in room.map.spells[0]], [full, 1, false]);
  await ok(gm, 'token:set_condition', { tokenId: hero.id, conditionId: 'asleep', duration: 3 });
  assert.equal(room.map.spells.length, 0);
  await pause();
  await refused(ada, 'spell:cast', { target, spellId, to: { x: 400, y: 200 } });
  await ok(gm, 'map:undo');
  assert.equal(room.map.spells.length, 1);
  await ok(gm, 'map:remove_token', { tokenId: hero.id });
  assert.equal(room.map.spells.length, 0);
  await ok(gm, 'map:undo');
  assert.deepEqual([room.map.spells.length, room.map.tokens.some(token => token.id === hero.id)], [1, true]);
  // Le lanceur a répondu entre-temps : les PV se rendent quand même.
  await ok(gm, 'char:update_vitals', { slot: hero.slot, hpChange: -3 });
  await ok(ada, 'spell:hold', { spellId: room.map.spells[0].id, left: 1 });
  await ok(gm, 'map:undo');
  assert.deepEqual([sheet.hp, 'checks' in room.map.spells[0]], [full, false]);
  await ok(gm, 'char:update_vitals', { slot: hero.slot, hpChange: -3 });
  await ok(ada, 'spell:end', { spellId: room.map.spells[0].id, left: 1 });
  await ok(gm, 'map:undo');
  assert.deepEqual([sheet.hp, room.map.spells.length], [full, 0]);
});

test('un nouveau sort à concentration remplace l’ancien, même à huit sorts ; un sort sans concentration reste', async t => {
  const { gm, ada, room, target, cast } = await ready(t);
  const { spellId: plain } = await ok(ada, 'spell:save', { target, spell: { ...WEB, name: 'Dôme', form: 'dome', concentration: false } });
  await ok(ada, 'spell:cast', { target, spellId: plain, to: { x: 100, y: 100 } });
  await pause();
  await cast();
  const [, first] = room.map.spells;
  room.map.spells.push(...readLasting(Array.from({ length: 6 }, (_, i) => ({ id: `s${i}`, form: 'dome', x: 1, y: 1, rounds: 3 }))));
  await pause();
  await cast();
  await settle(ada);
  assert.deepEqual([room.map.spells.length, room.map.spells.some(spell => spell.id === first.id), room.map.spells.filter(spell => spell.concentration).length], [8, false, 1]);
  assert.deepEqual(of(ada, 'spell:ended').map(item => item.id), [first.id]);
  await pause();
  await refused(ada, 'spell:cast', { target, spellId: plain, to: { x: 100, y: 100 } });
  assert.ok(gm);
});

test('deux créatures d’un même modèle se concentrent chacune ; un PNJ réservé ne se trahit pas, un héros se montre', async t => {
  const { gm, ada, bob, room, hero, cast } = await ready(t), mage = await sorcerer(gm, 2);
  await cast();
  await mage.cast(mage.tokens[0].id);
  await pause();
  await mage.cast(mage.tokens[1].id);
  assert.equal(room.map.spells.length, 3);
  await ok(gm, 'map:adjust_hp', { tokenId: mage.tokens[0].id, change: -28 });
  assert.deepEqual(room.map.spells.slice(1).map(spell => spell.checks), [[14], undefined]);
  await settle(ada, bob, gm);
  const marked = socket => onMap(socket).tokens.filter(token => token.concentrating).map(token => token.id);
  for (const player of [ada, bob]) {
    assert.deepEqual(marked(player), [hero.id]);
    assert.doesNotMatch(JSON.stringify(player.received), /Voile du mage|"checks":\[1/);
  }
  assert.doesNotMatch(JSON.stringify(bob.received), /"concentration"/);
  // Fiche montrée : ses prochains sorts se voient, sauf sous une forme secrète.
  await ok(gm, 'sheet:share', { target: mage.target, shared: true });
  await pause();
  await mage.cast(mage.tokens[0].id);
  await settle(bob);
  assert.deepEqual(marked(bob).toSorted(), [hero.id, mage.tokens[0].id].toSorted());
  await ok(gm, 'form:take', { target: { tokenId: mage.tokens[0].id }, form: { name: 'Chat', icon: 'wolf', color: '#7c4a1e', size: 40, maxHp: 0 }, secret: true });
  await settle(bob);
  assert.deepEqual(marked(bob), [hero.id]);
  // Un spectateur et l'écran de table voient la marque du héros, jamais un jet ni le lanceur d'un sort.
  for (const viewer of [{ role: 'observer', identityId: 'x' }, { role: 'screen', identityId: room.characters.find(c => c.slot === hero.slot).ownerId }]) {
    const seen = projectMap(room, viewer);
    assert.deepEqual(seen.tokens.filter(token => token.concentrating).map(token => token.id), [hero.id]);
    assert.doesNotMatch(JSON.stringify(seen), /"checks"|"concentration"|"by"/);
  }
  // Tomber à 0 PV ne rompt que son sort.
  await ok(gm, 'map:adjust_hp', { tokenId: mage.tokens[1].id, change: -30 });
  assert.equal(room.map.spells.length, 2);
});

test('secrets sur le téléphone : l’ordinateur du MJ ne sait pas qu’un PNJ réservé se concentre', () => {
  const { maskSecrets } = require('../src/security/discreet');
  const [spell] = readLasting([{ ...WEB, id: 'a', x: 1, y: 1, by: { npcId: 'mage' }, secret: true, checks: [12] }]);
  const seen = maskSecrets({ spells: [spell, { ...spell, id: 'b', secret: undefined }] }).spells;
  assert.deepEqual(seen.map(item => [item.concentration, item.checks]), [[undefined, undefined], [true, [12]]]);
});
