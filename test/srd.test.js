'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const srd = require('../src/rules/srd');
const Rules = require('../public/js/shared/sheet-rules');
const { parseFormula } = require('../src/rules/dice');
const { normalizeSheets } = require('../src/state/sheets');
const { table, ok, refused, call, settle } = require('./support/table');

const both = async () => Promise.all(srd.LANGUAGES.map(srd.index));

test('les deux langues ont les mêmes créatures, sorts et objets, avec les mêmes chiffres', async () => {
  const [fr, en] = await both();
  assert.deepEqual(['creatures', 'spells', 'items'].map(kind => fr[kind].size), [330, 339, 414]);
  const facts = ({ id, kind, size, cr, ac, hp, hd, init, passive, abilities, level, school, classes, concentration, ritual, category, form, rarity, attunement }) => ({ id, kind, size, cr, ac, hp, hd, init, passive, abilities, level, school, classes, concentration, ritual, category, form, rarity, attunement });
  for (const kind of ['creatures', 'spells', 'items']) for (const [id, entry] of fr[kind]) {
    const other = en[kind].get(id);
    assert.deepEqual(facts(entry), facts(other), id);
    assert.equal(entry.also ?? entry.name, other.name, id);
    assert.equal(other.also ?? other.name, entry.name, id);
  }
});

test('aucun reste de mise en page dans les textes', async () => {
  for (const data of await both()) for (const kind of ['creatures', 'spells', 'items']) for (const entry of data[kind].values()) {
    const texts = entry.text || entry.sections.flatMap(section => section.list.map(item => item.text));
    assert.ok(texts.length, entry.name);
    for (const text of texts) {
      assert.ok(text.trim(), entry.name);
      assert.equal(text.split('**').length % 2, 1, `${entry.name} : ${text.slice(0, 80)}`);
      assert.doesNotMatch(text, /System Reference|\u00ad|[a-zà-ÿ]- [a-zà-ÿ]|\s{2}(?=\S)/, entry.name);
    }
  }
});

test('chaque créature tient dans sa fiche, sans valeur perdue, et tous ses jets se lancent', async () => {
  for (const language of srd.LANGUAGES) for (const creature of (await srd.index(language)).creatures.values()) {
    const ready = srd.creatureNpc(creature, language);
    const { npcs: [npc] } = normalizeSheets({ templates: [], offered: [], npcs: [{ ...ready, id: 'x' }] });
    assert.deepEqual(npc.values, ready.values, creature.name);
    assert.deepEqual([npc.templateId, npc.hp, npc.maxHp, npc.icon, npc.size], [Rules.CREATURE, creature.hp, creature.hp, ready.icon, ready.size], creature.name);
    const template = Rules.templateOf([], Rules.CREATURE);
    for (const key of Object.keys(npc.values)) assert.ok(Rules.fieldAt(template, key), `${creature.name} : ${key}`);
    for (const { name, roll } of [...npc.values.attaques, ...npc.values.competences]) assert.doesNotThrow(() => parseFormula(Rules.expand(template, npc, roll)), `${creature.name}, ${name} : ${roll}`);
    assert.equal(npc.values.competences.length, creature.skills ? creature.skills.split(/[,;]/).length : 0, creature.name);
    assert.equal(Rules.amount(template, npc, 'initiative'), creature.init);
  }
});

test('attaques et dégâts sont lus de la même façon dans les deux langues', async () => {
  const [fr, en] = await both(), rolls = (creature, language) => srd.attackRows(creature, language).map(row => row.roll).sort();
  const aboleth = srd.attackRows(fr.creatures.get('aboleth'), 'fr');
  assert.deepEqual(aboleth.slice(0, 2).map(({ name, roll }) => [name, roll]), [['Tentacule', '1d20+9'], ['Tentacule, dégâts', '2d6+5']]);
  const eagle = srd.attackRows(en.creatures.get('giant-eagle'), 'en');
  assert.deepEqual(eagle.map(({ name, roll }) => [name, roll]), [['Rend', '1d20+5'], ['Rend, damage', '1d4+3+1d6']]);
  const different = [...fr.creatures].filter(([id, creature]) => JSON.stringify(rolls(creature, 'fr')) !== JSON.stringify(rolls(en.creatures.get(id), 'en'))).map(([id]) => id);
  assert.deepEqual(different, []);
});

test('le contenu est servi compressé, puis sans renvoi', async t => {
  const { gm } = await table(t);
  const first = await fetch(`${gm.url}/api/srd/fr`);
  assert.equal(first.headers.get('content-encoding'), 'gzip');
  assert.equal((await first.json()).creatures.length, 330);
  const again = await fetch(`${gm.url}/api/srd/fr`, { headers: { 'If-None-Match': first.headers.get('etag') } });
  assert.equal(again.status, 304);
  assert.equal((await fetch(`${gm.url}/api/srd/..%2Ffr`)).status, 404);
});

test('le MJ pose une créature : une seule fiche, autant de pions que voulu, annulable', async t => {
  const { gm, ada, room } = await table(t);
  const { tokens, npc } = await ok(gm, 'srd:place', { id: 'goblin-warrior', language: 'fr', x: 300, y: 300, count: 3 });
  assert.deepEqual([tokens.length, tokens[0].name, tokens[0].npcId], [3, 'Combattant gobelin', npc.id]);
  await ok(gm, 'srd:place', { id: 'goblin-warrior', language: 'fr', x: 500, y: 300 });
  assert.equal((await ok(gm, 'srd:recruit', { id: 'goblin-warrior', language: 'fr' })).known, true);
  assert.equal(room.sheets.npcs.length, 1);
  await refused(gm, 'srd:place', { id: 'goblin-warrior', x: 'a', y: 1 });
  await refused(gm, 'srd:place', { id: 'aboleth', x: 1, y: 1, count: 21 });
  await refused(gm, 'srd:recruit', { id: '__proto__' });
  assert.equal(room.sheets.npcs.length, 1, 'un refus n’ajoute rien au recueil');
  for (const event of ['srd:place', 'srd:recruit']) await refused(ada, event, { id: 'aboleth', x: 1, y: 1 });
  await ok(gm, 'srd:place', { id: 'aboleth', x: 100, y: 100 });
  assert.equal(room.sheets.npcs.length, 2);
  await ok(gm, 'map:undo');
  assert.deepEqual([room.sheets.npcs.length, room.map.tokens.filter(token => token.name === 'Aboleth').length], [1, 0], 'pion et fiche partent ensemble');
  await settle?.();
  assert.equal(JSON.stringify(ada.received).includes('Traits'), false);
});

const sheet = values => ({ values, attributes: { force: 16, dexterite: 14 } });
const five = Rules.templateOf([], Rules.FIVE);

test('les 38 armes et tous les sorts donnent des jets à lancer, identiques dans les deux langues', async () => {
  const [fr, en] = await both(), hero = sheet({ dd_sorts: 13, niveau: 5 });
  // L'ordre des paragraphes diffère entre les deux PDF : le premier effet décrit n'est pas le même.
  const reordered = ['conjure-celestial'], different = [];
  const rows = { spells: srd.spellRows, items: srd.itemRows };
  for (const kind of ['spells', 'items']) for (const [id, entry] of fr[kind]) {
    const pair = [rows[kind](entry, 'fr'), rows[kind](en[kind].get(id), 'en')];
    if (JSON.stringify(pair[0].map(row => row.roll)) !== JSON.stringify(pair[1].map(row => row.roll))) different.push(id);
    for (const row of pair.flat()) {
      assert.ok(row.name.length <= 120 && row.note.length <= 600 && row.roll.length <= 200, row.name);
      if (row.roll) assert.doesNotThrow(() => parseFormula(Rules.expand(five, hero, row.roll)), `${row.name} : ${row.roll}`);
    }
    if (entry.category === 'weapon') assert.ok(pair[0].length >= 2, entry.name);
  }
  assert.deepEqual(different, reordered);
});

test('jets attendus de quelques armes, sorts et objets', async () => {
  const [fr] = await both(), hero = sheet({ dd_sorts: 14, niveau: 5 }); // maîtrise +3, incantation +3
  const ready = (kind, id, better) => (kind === 'spells' ? srd.spellRows(fr.spells.get(id), 'fr') : srd.itemRows(fr.items.get(id), 'fr', better)).map(row => [row.name, Rules.expand(five, hero, row.roll)]);
  assert.deepEqual(ready('items', 'longsword'), [['Épée longue', '1d20+6'], ['Épée longue, dégâts', '1d8+3'], ['Épée longue à deux mains, dégâts', '1d10+3']]);
  assert.deepEqual(ready('items', 'rapier', 'dex'), [['Rapière', '1d20+5'], ['Rapière, dégâts', '1d8+2']]);
  assert.deepEqual(ready('items', 'shortbow'), [['Arc court', '1d20+5'], ['Arc court, dégâts', '1d6+2']]);
  assert.deepEqual(ready('items', 'blowgun')[1], ['Sarbacane, dégâts', '1+2']);
  assert.deepEqual(ready('items', 'potion-of-healing'), [['Potion de guérison', '2d4+2']]);
  assert.deepEqual(ready('items', 'leather-armor'), []);
  assert.deepEqual(ready('spells', 'fire-bolt'), [['Trait de feu', '1d20+6'], ['Trait de feu, dégâts', '1d10']]);
  assert.deepEqual(ready('spells', 'fireball'), [['Boule de feu', '8d6']]);
  assert.deepEqual(ready('spells', 'healing-word'), [['Mot de guérison', '2d4+3']]);
  assert.deepEqual(ready('spells', 'disintegrate'), [['Désintégration', '10d6+40']]);
  assert.match(srd.spellRows(fr.spells.get('fireball'), 'fr')[0].note, /Sauvegarde de Dextérité/);
});

test('une arme va sur la fiche et dans le sac ; ses jets suivent le héros', async t => {
  const { gm, ada, room } = await table(t);
  const hero = room.characters.find(c => c.name === 'Ada'), { slot } = hero, give = id => ok(ada, 'srd:give', { slot, kind: 'items', id, language: 'fr' });
  assert.equal((await give('longsword')).where, 'bag', 'le modèle d’origine n’a pas de liste d’attaques');
  await ok(gm, 'sheet:assign', { target: { slot }, templateId: Rules.FIVE });
  await ok(gm, 'sheet:set', { target: { slot }, changes: { dexterite: 18, force: 10 } });
  assert.equal((await give('longsword')).where, 'both');
  assert.equal((await give('rapier')).where, 'both');
  assert.equal(hero.values.attaques.find(row => row.name === 'Rapière').roll, '1d20+@mod_dex+@maitrise');
  assert.equal(hero.values.attaques.length, 5);
  assert.equal((await give('rapier')).where, 'bag');
  assert.equal(hero.values.attaques.length, 5, 'un second exemplaire ne répète pas les jets');
  const bag = hero.inventory.length;
  await ok(gm, 'sheet:set', { target: { slot }, changes: { attaques: Array.from({ length: 79 }, (_, at) => ({ name: `Ligne ${at}`, note: '', roll: '' })) } });
  await refused(ada, 'srd:give', { slot, kind: 'items', id: 'longsword', language: 'fr' });
  assert.deepEqual([hero.values.attaques.length, hero.inventory.length], [79, bag], 'une fiche pleine ne reçoit rien à moitié');
  await ok(gm, 'sheet:set', { target: { slot }, changes: { attaques: [] } });
  await ok(gm, 'srd:give', { slot, kind: 'items', id: 'dagger', language: 'fr' });
  await ok(gm, 'map:undo');
  const after = room.characters.find(c => c.slot === slot);
  assert.deepEqual([after.values.attaques.length, after.inventory.length], [0, bag], 'les jets et l’objet s’annulent ensemble');
});

test('un sort va sur la fiche 5E, sinon dans le sac ; un objet dans le sac', async t => {
  const { gm, ada, bob, room } = await table(t);
  const hero = room.characters.find(c => c.name === 'Ada'), { slot } = hero;
  assert.equal((await ok(ada, 'srd:give', { slot, kind: 'spells', id: 'fireball', language: 'fr' })).where, 'bag');
  assert.deepEqual([hero.inventory.at(-1).name, hero.inventory.at(-1).type], ['Boule de feu', 'spell']);
  await ok(gm, 'sheet:assign', { target: { slot }, templateId: Rules.FIVE });
  assert.equal((await ok(ada, 'srd:give', { slot, kind: 'spells', id: 'fireball', language: 'en' })).where, 'sheet');
  assert.deepEqual([hero.values.sorts[0].name, hero.values.sorts[0].roll], ['Fireball', '8d6']);
  assert.match((await call(ada, 'srd:give', { slot, kind: 'spells', id: 'fireball', language: 'en' })).error, /déjà sur cette fiche/);
  await ok(gm, 'srd:give', { slot, kind: 'items', id: 'longsword', language: 'fr' });
  assert.equal(hero.inventory.at(-1).name, 'Épée longue');
  await refused(bob, 'srd:give', { slot, kind: 'items', id: 'longsword' });
  await refused(ada, 'srd:give', { slot, kind: 'creatures', id: 'aboleth' });
});
