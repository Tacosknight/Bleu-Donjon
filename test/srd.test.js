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
  assert.deepEqual(ready('spells', 'fire-bolt'), [['Trait de feu', '1d20+6'], ['Trait de feu, dégâts', '2d10']]);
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

test('chaque armure du SRD donne sa classe d’armure, la même dans les deux langues', async () => {
  const [fr, en] = await both();
  const ac = (rows, dex) => Rules.armorClass(rows.map(row => ({ ...row, worn: row.worn !== null })), dex);
  for (const [id, item] of fr.items) {
    const pair = [srd.armorRow(item), srd.armorRow(en.items.get(id))];
    assert.deepEqual(pair[0] && [pair[0].kind, pair[0].ac], pair[1] && [pair[1].kind, pair[1].ac], id);
    if (item.category === 'armor') assert.ok(pair[0]?.ac > 0, id);
  }
  const of = id => srd.armorRow(fr.items.get(id));
  assert.deepEqual([ac([], 3), ac([of('leather-armor')], 3), ac([of('scale-mail')], 3), ac([of('scale-mail')], -1), ac([of('plate-armor')], 3)], [13, 14, 16, 13, 18]);
  assert.equal(ac([of('plate-armor'), of('leather-armor'), of('shield'), of('ring-of-protection')], 0), 21, 'une seule armure compte');
  assert.equal(ac([{ ...of('plate-armor'), worn: null }], 2), 12);
});

test('emplacements de sorts : tables du SRD 5.2.1', () => {
  const [none, full, half, pact, hand] = Rules.fieldAt(five, 'lanceur').options, at = (caster, level) => Rules.slotsFor(caster, level).join('');
  assert.deepEqual([at(none, 20), at(full, 1), at(full, 5), at(full, 11), at(full, 20)], ['000000000', '200000000', '432000000', '433321000', '433332211']);
  assert.deepEqual([at(half, 1), at(half, 2), at(half, 5), at(half, 9), at(half, 20)], ['200000000', '200000000', '420000000', '432000000', '433320000']);
  assert.deepEqual([at(pact, 1), at(pact, 2), at(pact, 5), at(pact, 11), at(pact, 17)], ['100000000', '200000000', '002000000', '000030000', '000040000']);
  assert.equal(Rules.slotsFor(hand, 5), null);
});

test('un sort lancé plus haut gagne ce que dit son texte ; un sort mineur suit le niveau du héros', async () => {
  const [fr, en] = await both(), hero = level => sheet({ dd_sorts: 14, niveau: level });
  const raised = (id, steps) => { const row = srd.spellRows(fr.spells.get(id), 'fr').at(-1); return Rules.expand(five, hero(5), Rules.raise(row.roll, row.up, steps)); };
  assert.deepEqual(['fireball', 'healing-word', 'cure-wounds', 'disintegrate', 'false-life', 'ice-storm', 'flame-strike', 'acid-arrow'].map(id => raised(id, 2)),
    ['10d6', '6d4+3', '6d8+3', '16d6+40', '2d4+14', '4d10+4d6', '9d6+5d6', '6d4']);
  // Le couteau de glace gagne du froid, pas du perforant : son premier jet ne change pas.
  assert.equal(raised('ice-knife', 2), '1d10');
  // Tout sort dont le texte annonce des dés de plus les a, sauf ces exceptions connues.
  const silent = [...en.spells.values()].filter(spell => spell.level && /increases? by \d+d/.test(spell.text.join(' ')) && !srd.spellRows(spell, 'en').some(row => row.up)).map(spell => spell.id);
  assert.deepEqual(silent.sort(), ['animate-objects', 'heroes-feast', 'ice-knife']);
  for (const [id, spell] of fr.spells) {
    const pair = [srd.spellRows(spell, 'fr'), srd.spellRows(en.spells.get(id), 'en')];
    assert.deepEqual(pair[0].map(row => row.up), pair[1].map(row => row.up), id);
    for (const row of pair[0]) if (row.up) assert.doesNotThrow(() => parseFormula(Rules.expand(five, hero(20), Rules.raise(row.roll, row.up, 9 - row.level))), id);
  }
  const bolt = srd.spellRows(fr.spells.get('fire-bolt'), 'fr')[1].roll;
  assert.deepEqual([1, 4, 5, 10, 11, 16, 17, 20].map(level => Rules.expand(five, hero(level), bolt)), ['1d10', '1d10', '2d10', '2d10', '3d10', '3d10', '4d10', '4d10']);
  assert.equal(srd.spellRows(fr.spells.get('fire-bolt'), 'fr', false)[1].roll, '1d10', 'une fiche sans niveau garde un jet simple');
});

test('la fiche règle la classe d’armure et les emplacements, sans toucher à ce qui est écrit à la main', async t => {
  const { gm, ada, room } = await table(t);
  const { slot } = room.characters.find(c => c.name === 'Ada'), hero = () => room.characters.find(c => c.slot === slot);
  await ok(gm, 'sheet:assign', { target: { slot }, templateId: Rules.FIVE });
  const set = changes => ok(ada, 'sheet:set', { target: { slot }, changes }), give = id => ok(ada, 'srd:give', { slot, kind: 'items', id, language: 'fr' });
  await set({ ca: 17 });
  await set({ dexterite: 16 });
  assert.equal(hero().values.ca, 17, 'sans armure portée, la valeur écrite reste');
  assert.equal((await give('scale-mail')).where, 'both');
  assert.equal(hero().values.ca, 16);
  await give('shield');
  assert.equal(hero().values.ca, 18);
  await give('plate-armor');
  assert.deepEqual([hero().values.ca, hero().values.protections.at(-1).worn], [18, false], 'une seconde armure attend');
  await give('ring-of-protection');
  assert.equal(hero().values.protections.at(-1).worn, false, 'un objet magique attend son lien');
  await set({ protections: hero().values.protections.map(row => ({ ...row, worn: row.kind !== 'medium' })) });
  assert.equal(hero().values.ca, 21);
  assert.equal((await give('shield')).where, 'bag');
  await set({ ca: 25 });
  await set({ classe: 'Mage' });
  assert.equal(hero().values.ca, 25);

  const [, full, half] = Rules.fieldAt(five, 'lanceur').options;
  await set({ niveau: 5, lanceur: full });
  assert.deepEqual([hero().values.empl_1, hero().values.empl_3], [{ value: 4, max: 4 }, { value: 2, max: 2 }]);
  await set({ empl_3: { delta: -1 } });
  await set({ niveau: 6 });
  assert.deepEqual(hero().values.empl_3, { value: 2, max: 3 }, 'un niveau gagné ne rend pas un emplacement dépensé');
  await set({ lanceur: half });
  assert.deepEqual(hero().values.empl_3, { value: 0, max: 0 });
  await ok(ada, 'srd:give', { slot, kind: 'spells', id: 'fireball', language: 'fr' });
  assert.deepEqual([hero().values.sorts[0].spell, hero().values.sorts[0].level, hero().values.sorts[0].up], ['fireball', 3, '1d6']);
  // Une ligne d'avant la v2.11 est mise à jour sur place.
  await set({ sorts: [{ name: 'Avant', note: '', roll: '' }, { name: 'Boule de feu', note: '', roll: '8d6' }, { name: 'Après', note: '', roll: '' }] });
  await ok(ada, 'srd:give', { slot, kind: 'spells', id: 'fireball', language: 'fr' });
  assert.deepEqual(hero().values.sorts.map(row => [row.name, row.level]), [['Avant', undefined], ['Boule de feu', 3], ['Après', undefined]]);
});

test('un calcul n’écrit pas dans un champ réservé au MJ et ne lit pas un champ caché', async t => {
  const { gm, ada, room } = await table(t), { slot } = room.characters.find(c => c.name === 'Ada');
  const copy = lock => { const made = { ...structuredClone(five), name: 'Copie' }; delete made.id; for (const field of Rules.fieldsOf(made)) lock(field); return made; };
  for (const lock of [field => { if (field.key === 'ca') field.gm = true; }, field => { if (field.key === 'protections') field.secret = true; }]) {
    const { template } = await ok(gm, 'sheet:save_template', { template: copy(lock), create: true });
    await ok(gm, 'sheet:assign', { target: { slot }, templateId: template.id });
    await ok(gm, 'sheet:set', { target: { slot }, changes: { ca: 12, protections: [] } });
    await ok(ada, 'srd:give', { slot, kind: 'items', id: 'plate-armor', language: 'fr' });
    assert.equal(room.characters.find(c => c.slot === slot).values.ca, 12);
  }
});

test('des créatures posées l’une après l’autre au même endroit ne se recouvrent pas', async t => {
  const { gm, room } = await table(t);
  room.map.tokens.length = 0;
  const { tokens: [first] } = await ok(gm, 'srd:place', { id: 'giant-spider', language: 'fr', x: 610, y: 610 });
  assert.deepEqual([first.x, first.y], [610, 610], 'une place libre est gardée telle quelle');
  await ok(gm, 'srd:place', { id: 'ogre', language: 'fr', x: 610, y: 610 });
  const { npc } = await ok(gm, 'srd:recruit', { id: 'wolf', language: 'fr' });
  await ok(gm, 'npc:place', { npcId: npc.id, x: 610, y: 610, count: 3 });
  const { tokens } = room.map;
  assert.equal(tokens.length, 5);
  for (const [at, a] of tokens.entries()) for (const b of tokens.slice(at + 1)) assert.ok(Math.max(Math.abs(a.x - b.x), Math.abs(a.y - b.y)) >= (a.size + b.size) / 2, `${a.name} et ${b.name}`);
});
