'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const sharp = require('sharp');
const Rules = require('../public/js/shared/sheet-rules');
const { normalizeTemplate, normalizeSheets, normalizeHeroSheet } = require('../src/state/sheets');
const { parseFormula } = require('../src/rules/dice');
const { table, ok, refused, call, settle } = require('./support/table');

const five = Rules.templateOf([], Rules.FIVE), generic = Rules.templateOf([], Rules.GENERIC), classic = Rules.templateOf([], Rules.CLASSIC);
const custom = (fields, more = {}) => ({ id: 'essai', name: 'Essai', sections: [{ name: 'Traits', fields }], ...more });
const heard = (socket, text) => JSON.stringify([socket.received, socket.view.state]).includes(text);
const slotOf = (room, name) => room.characters.find(c => c.name === name).slot;
const upload = async socket => {
  const body = new FormData();
  body.append('file', new Blob([await sharp({ create: { width: 8, height: 8, channels: 3, background: '#aa0000' } }).png().toBuffer()]), 'x.png');
  return (await (await fetch(`${socket.url}/api/upload?roomId=table&name=x.png`, { method: 'POST', headers: { Cookie: socket.cookie }, body })).json()).url;
};
const status = async (socket, url) => (await fetch(socket.url + url, { headers: { Cookie: socket.cookie } })).status;

test('calculs : priorités, arrondi à l’inférieur et refus des formes douteuses', () => {
  const values = { force: 7, a: 3 };
  const run = text => Rules.calculate(text, key => { if (!(key in values)) throw new Error('inconnu'); return values[key]; });
  assert.deepEqual(['2+3*4', '(@force-10)/2', '-(@a+1)*2', '7/2', '10 − 4 ÷ 2', '--2'].map(run), [14, -2, -8, 3, 8, 2]);
  for (const text of ['', '1+', '(1', '1)', 'alert(1)', '@inconnu', '2**3', '1/0', '@a.b', '9999999*9999999', '('.repeat(200)]) assert.throws(() => run(text), undefined, text);
});

test('jets : champs, crochets, signes et cases cochées', () => {
  const hero = { attributes: { dexterite: 7, force: 16 }, values: { niveau: 5, discretion: true, sagesse: 14 } };
  const of = key => Rules.expand(five, hero, Rules.fieldAt(five, key).roll);
  assert.deepEqual([of('discretion'), of('acrobaties'), of('force'), of('constitution')], ['1d20+1', '1d20-2', '1d20+3', '1d20']);
  assert.equal(Rules.expand(five, hero, '[@niveau]d6 - -2'), '5d6+2');
  assert.equal(Rules.expand(five, hero, '2d6+3+1d4'), '2d6+3+1d4');
  assert.equal(Rules.expand(five, hero, '2d20kh1+@niveau-5'), '2d20kh1');
  assert.deepEqual([Rules.amount(five, hero, 'initiative'), Rules.amount(five, hero, 'perception'), Rules.amount(generic, hero, 'perception')], [-2, 12, null]);
  assert.throws(() => Rules.expand(five, hero, '1d20+@classe'), /n’est pas un nombre/);
});

test('les modèles fournis respectent leurs propres règles, et tous leurs jets se lancent', () => {
  for (const template of Rules.BUILTIN) {
    const copy = normalizeTemplate({ ...structuredClone(template), id: 'copie' });
    assert.deepEqual(Rules.fieldsOf(copy).map(f => f.key), Rules.fieldsOf(template).map(f => f.key));
    for (const field of Rules.fieldsOf(template)) if (field.roll || field.type === 'roll') assert.doesNotThrow(() => parseFormula(Rules.expand(template, {}, field.roll || field.formula)), `${template.name}, ${field.label}`);
    assert.throws(() => normalizeTemplate(template), /copiez-le/);
  }
});

test('un modèle mal formé est refusé avec une raison lisible', () => {
  const number = (key, more = {}) => ({ key, label: key, type: 'number', ...more });
  const cases = [
    [[], /1 à/], [[number('a'), number('a')], /déjà pris/], [[number('owner')], /identifiant/], [[number('__proto__')], /identifiant/], [[{ ...number('a'), type: 'script' }], /type inconnu/],
    [[number('a', { roll: '1d20+@b' })], /Champ inconnu/], [[number('a', { roll: 'bonjour' })], /./], [[number('a', { min: 5, max: 1 })], /minimum/],
    [[{ key: 'a', label: 'A', type: 'calc', formula: '@b' }, { key: 'b', label: 'B', type: 'calc', formula: '@a' }], /tourne en rond/],
    [[number('a', { secret: true }), { key: 'b', label: 'B', type: 'calc', formula: '@a' }], /champ caché/],
    [[number('a', { bind: 'hp' })], /lien impossible/], [[number('a', { bind: 'force' }), number('b', { bind: 'force' })], /déjà relié/],
    [[{ key: 'a', label: 'A', type: 'choice', options: [] }], /choix/], [[number('a', { bind: 'initiative', secret: true })], /caché/]
  ];
  for (const [fields, message] of cases) assert.throws(() => normalizeTemplate(custom(fields)), message, JSON.stringify(fields));
  // Les propriétés inconnues ne sont pas gardées.
  assert.deepEqual(normalizeTemplate(custom([number('a', { onclick: 'x', default: 2 })], { extra: 1 })), custom([{ key: 'a', label: 'a', type: 'number', default: 2 }]));
  // Une poignée de dés tirée de la fiche, et une division dont le diviseur part de zéro, sont permises.
  assert.doesNotThrow(() => normalizeTemplate(custom([number('a', { roll: '[@a]d6' }), { key: 'b', label: 'B', type: 'calc', formula: '10/(@a-1)' }])));
});

test('l’identifiant d’un champ évite les noms réservés et les doublons', () => {
  assert.deepEqual([Rules.keyFor('Point d’âme'), Rules.keyFor('Notes'), Rules.keyFor('Owner'), Rules.keyFor('42'), Rules.keyFor('Force', ['force', 'force_2'])], ['point_d_ame', 'notes_fiche', 'owner_fiche', 'champ', 'force_3']);
  for (const label of ['Notes', 'session', '***', 'É'.repeat(80), 'constructor']) assert.ok(Rules.validKey(Rules.keyFor(label)), label);
});

test('un héros d’avant la v2.0 garde sa fiche, son initiative et sa perception', async t => {
  const { gm, ada, room } = await table(t);
  const hero = room.characters.find(c => c.name === 'Ada');
  assert.deepEqual([hero.templateId, hero.values, room.sheets], [undefined, undefined, undefined]);
  await settle(ada);
  const seen = ada.view.state.characters.find(c => c.name === 'Ada');
  assert.equal(seen.templateId, Rules.CLASSIC);
  assert.deepEqual(['force', 'pv', 'energie'].map(key => Rules.stored(Rules.fieldAt(classic, key), seen)), [18, { value: hero.hp, max: hero.maxHp }, { value: hero.energy, max: hero.maxEnergy }]);
  assert.equal(Rules.amount(classic, hero, 'initiative'), null, 'le calcul d’origine s’applique');
  // Changer de modèle, puis revenir : rien n'est perdu.
  const before = structuredClone({ attributes: hero.attributes, hp: hero.hp, maxHp: hero.maxHp, energy: hero.energy, race: hero.race, inventory: hero.inventory });
  const target = { slot: hero.slot };
  await ok(gm, 'sheet:assign', { target, templateId: Rules.FIVE });
  await ok(ada, 'sheet:set', { target, changes: { niveau: 4, classe: 'Guerrier' } });
  await ok(gm, 'sheet:assign', { target, templateId: Rules.CLASSIC });
  for (const [key, value] of Object.entries(before)) assert.deepEqual(hero[key], value, key);
  assert.equal(hero.values.niveau, 4);
  await ok(gm, 'sheet:assign', { target, templateId: Rules.FIVE });
  assert.equal(Rules.stored(Rules.fieldAt(five, 'classe'), hero), 'Guerrier');
});

test('chacun modifie sa fiche ; le MJ les modifie toutes', async t => {
  const { gm, ada, bob, room } = await table(t);
  const mine = { slot: slotOf(room, 'Ada') }, other = { slot: slotOf(room, 'Bob') };
  // Modèle d'origine : PV et attributs restent l'affaire du MJ, comme avant.
  await refused(ada, 'sheet:set', { target: mine, changes: { pv: { delta: 5 } } });
  await refused(ada, 'sheet:set', { target: mine, changes: { force: 18 } });
  await ok(ada, 'sheet:set', { target: mine, changes: { histoire: 'Née au bord du lac.' } });
  await refused(bob, 'sheet:set', { target: mine, changes: { histoire: 'x' } });
  for (const [event, data] of [['sheet:assign', { target: mine, templateId: Rules.FIVE }], ['sheet:save_template', { template: custom([]), create: true }], ['sheet:offer', { templateIds: [Rules.FIVE] }], ['npc:save', { fields: { name: 'x' } }], ['sheet:share', { target: other, shared: true }]]) await refused(ada, event, data);

  await ok(gm, 'sheet:assign', { target: mine, templateId: Rules.FIVE });
  await ok(ada, 'sheet:set', { target: mine, changes: { pv: { value: 7, max: 12 }, dexterite: 16 } });
  const hero = room.characters.find(c => c.name === 'Ada');
  assert.deepEqual([hero.hp, hero.maxHp, hero.attributes.dexterite], [7, 12, 16]);
  await ok(ada, 'sheet:set', { target: mine, changes: { pv: { delta: -50 } } });
  assert.equal(hero.hp, 0);
  // Une seule valeur refusée annule tout l'envoi.
  await refused(ada, 'sheet:set', { target: mine, changes: { classe: 'Mage', niveau: 99 } });
  assert.equal(hero.values.classe, undefined);
  for (const changes of [{ niveau: '3' }, { inconnu: 1 }, { discretion: 'oui' }, { attaques: 'x' }, { initiative: 3 }, { classe: 'x'.repeat(301) }, {}, null]) await refused(ada, 'sheet:set', { target: mine, changes });
  // Deux personnes sur le même texte : la seconde est prévenue.
  const late = await call(gm, 'sheet:set', { target: mine, changes: { classe: 'Barde' }, expect: { classe: 'Ancienne' } });
  assert.deepEqual([late.success, late.stale], [false, true]);
  // Un observateur lit sans écrire.
  const { members } = await ok(gm, 'room:members:list');
  await ok(gm, 'room:set_role', { memberId: members.find(m => m.name === 'Bob').memberId, as: 'observer' });
  await refused(bob, 'sheet:set', { target: other, changes: { histoire: 'x' } });
});

test('une fiche reste privée tant qu’on ne la montre pas, et ses champs cachés toujours', async t => {
  const { gm, ada, bob, room } = await table(t);
  const { template } = await ok(gm, 'sheet:save_template', { create: true, template: custom([{ key: 'devise', label: 'Devise', type: 'text' }, { key: 'maudit', label: 'CHAMP-MAUDIT', type: 'text', secret: true }]) });
  const target = { slot: slotOf(room, 'Ada') };
  await ok(gm, 'sheet:assign', { target, templateId: template.id });
  await ok(gm, 'sheet:set', { target, changes: { devise: 'DEVISE-ADA', maudit: 'SECRET-MAUDIT' } });
  await settle(ada, bob);
  assert.ok(heard(ada, 'DEVISE-ADA') && !heard(bob, 'DEVISE-ADA'));
  await refused(ada, 'sheet:set', { target, changes: { maudit: 'x' } });
  await ok(ada, 'sheet:share', { target, shared: true });
  await settle(ada, bob);
  assert.ok(heard(bob, 'DEVISE-ADA'));
  for (const socket of [ada, bob]) assert.ok(!heard(socket, 'SECRET-MAUDIT') && !heard(socket, 'CHAMP-MAUDIT'));
  await ok(ada, 'sheet:share', { target, shared: false });
  await settle(bob);
  assert.ok(!JSON.stringify(bob.view.state).includes('DEVISE-ADA'));
  // L'historique ne recopie ni texte ni champ caché.
  assert.ok(!JSON.stringify(room.history || []).includes('SECRET-MAUDIT'));
});

test('portrait : une image envoyée par soi-même, jamais celle d’un autre', async t => {
  const { gm, ada, bob, room } = await table(t);
  const target = { slot: slotOf(room, 'Ada') }, hidden = await upload(gm), mine = await upload(ada);
  await refused(ada, 'sheet:set', { target, changes: { portrait: hidden } });
  for (const portrait of ['https://exemple.fr/a.png', 'javascript:alert(1)', 3]) await refused(ada, 'sheet:set', { target, changes: { portrait } });
  await ok(ada, 'sheet:set', { target, changes: { portrait: mine } });
  assert.equal(await status(bob, mine), 200);
  assert.equal(await status(bob, hidden), 404);
});

test('deux jeux différents se jouent à la même table, sans toucher au code', async t => {
  const { gm, ada, bob, room } = await table(t);
  // Premier jeu : 5E. Second jeu : une poignée de d6 par trait, composée par le MJ.
  const { template } = await ok(gm, 'sheet:save_template', { create: true, template: custom([
    { key: 'muscle', label: 'Muscle', type: 'number', default: 2, min: 0, max: 6, roll: '[@muscle]d6' },
    { key: 'souffle', label: 'Souffle', type: 'counter', default: 3, bind: 'hp' },
    { key: 'elan', label: 'Élan', type: 'calc', formula: '@muscle*2', bind: 'initiative' },
    { key: 'humeur', label: 'Humeur', type: 'choice', options: ['Calme', 'Furieux'] }], { name: 'Poignée de dés' }) });
  await ok(gm, 'sheet:offer', { templateIds: [Rules.FIVE, template.id] });
  await refused(ada, 'char:create', { name: 'Classique', raceId: 'humain', classId: 'guerrier', attributes: { force: 18, dexterite: 18, intelligence: 8, charisme: 8 } });
  for (const name of ['Ada', 'Bob']) await ok(gm, 'char:delete', { slot: slotOf(room, name) });
  const { character: a } = await ok(ada, 'char:create', { name: 'Ysolde', templateId: Rules.FIVE, color: '#3b82f6' });
  const { character: b } = await ok(bob, 'char:create', { name: 'Brok', templateId: template.id, color: '#22c55e' });
  await ok(ada, 'sheet:set', { target: { slot: a.slot }, changes: { dexterite: 18, niveau: 5, discretion: true } });
  await ok(bob, 'sheet:set', { target: { slot: b.slot }, changes: { muscle: 4, humeur: 'Furieux' } });
  const [ysolde, brok] = ['Ysolde', 'Brok'].map(name => room.characters.find(c => c.name === name));
  assert.deepEqual([brok.hp, brok.maxHp, brok.energy, brok.race], [3, 3, null, '']);
  const formulas = [Rules.expand(five, ysolde, Rules.fieldAt(five, 'discretion').roll), Rules.expand(template, brok, '[@muscle]d6')];
  assert.deepEqual(formulas, ['1d20+7', '4d6']);
  for (const [socket, formula] of [[ada, formulas[0]], [bob, formulas[1]]]) assert.ok((await ok(socket, 'dice:roll', { formula, visibility: 'public', label: 'Essai' })).result.total > 0);
  // L'initiative vient de chaque fiche : +4 pour l'une, 4 × 2 pour l'autre.
  await ok(gm, 'map:spawn_all_players', {});
  await ok(gm, 'turn:roll_initiative', {});
  const modifiers = Object.fromEntries(room.map.turnSystem.turnOrder.map(entry => [entry.name, entry.modifier]));
  assert.deepEqual(modifiers, { Ysolde: 4, Brok: 8 });
  // Un modèle utilisé ne se supprime pas ; modifié, il garde ce qui reste lisible.
  assert.match((await call(gm, 'sheet:delete_template', { templateId: template.id })).error, /Brok/);
  await ok(gm, 'sheet:save_template', { template: custom([{ key: 'muscle', label: 'Muscles', type: 'number' }, { key: 'humeur', label: 'Humeur', type: 'number' }], { id: template.id }) });
  assert.deepEqual([brok.values.muscle, brok.values.humeur], [4, undefined]);
  await refused(gm, 'sheet:offer', { templateIds: [] });
  await refused(gm, 'sheet:save_template', { template: custom([], { id: Rules.FIVE }) });
});

test('PNJ : invisibles jusqu’à ce qu’on les montre, posés, copiés et rangés', async t => {
  const { gm, ada, room, app } = await table(t);
  const { npc } = await ok(gm, 'npc:save', { fields: { name: 'Oracle voilé', folder: 'DOSSIER-SECRET' }, templateId: Rules.FIVE });
  const target = { npcId: npc.id }, portrait = await upload(gm);
  await ok(gm, 'sheet:set', { target, changes: { pv: { value: 9, max: 9 }, dexterite: 14, portrait, carnet: 'Ment toujours.' } });
  await settle(ada);
  assert.ok(!heard(ada, 'Oracle voilé') && !heard(ada, npc.id));
  assert.equal(await status(ada, portrait), 404);
  await refused(ada, 'sheet:set', { target, changes: { carnet: 'x' } });
  await ok(gm, 'sheet:share', { target, shared: true });
  await settle(ada);
  assert.equal(ada.view.state.sheets.npcs[0].values.carnet, 'Ment toujours.');
  assert.ok(!heard(ada, 'DOSSIER-SECRET'));
  assert.equal(await status(ada, portrait), 200);

  const { tokens } = await ok(gm, 'npc:place', { npcId: npc.id, x: 300, y: 300, count: 3 });
  assert.deepEqual(tokens.map(token => [token.name, token.hp, token.maxHp, token.initiativeMod, token.npcId]), ['Oracle voilé', 'Oracle voilé 2', 'Oracle voilé 3'].map(name => [name, 9, 9, 2, npc.id]));
  await ok(gm, 'map:undo', {});
  assert.equal(room.map.tokens.filter(token => token.npcId).length, 0);
  for (const bad of [{ count: 0 }, { count: 21 }, { x: 'a' }]) await refused(gm, 'npc:place', { npcId: npc.id, x: 1, y: 1, ...bad });

  await ok(gm, 'npc:duplicate', { npcId: npc.id });
  assert.deepEqual(room.sheets.npcs.map(n => [n.name, n.sheetShared]), [['Oracle voilé', true], ['Oracle voilé (copie)', false]]);
  const { result: entry } = await ok(gm, 'library:create', { type: 'npc', name: 'Oracle', npcId: npc.id });
  await ok(gm, 'npc:delete', { npcId: npc.id });
  await ok(gm, 'map:undo', {});
  assert.equal(room.sheets.npcs[0].name, 'Oracle voilé');
  // Dans une autre campagne, avec son image et son modèle.
  const { template } = await ok(gm, 'sheet:save_template', { create: true, template: custom([{ key: 'ruse', label: 'Ruse', type: 'number' }]) });
  const { npc: fox } = await ok(gm, 'npc:save', { fields: { name: 'Renard' }, templateId: template.id });
  await ok(gm, 'sheet:set', { target: { npcId: fox.id }, changes: { ruse: 5 } });
  const { result: second } = await ok(gm, 'library:create', { type: 'npc', name: 'Renard', npcId: fox.id });
  await ok(gm, 'room:create', { roomId: 'autre' });
  await ok(gm, 'room:join', { roomId: 'autre', username: 'MJ' });
  for (const id of [entry.id, second.id, second.id]) await ok(gm, 'library:instantiate', { id });
  const other = app.services.roomManager.getRoom('autre');
  assert.deepEqual(other.sheets.npcs.map(n => n.name), ['Oracle voilé', 'Renard', 'Renard']);
  assert.equal(other.sheets.templates.length, 1);
  assert.equal(other.sheets.npcs[1].values.ruse, 5);
  assert.match(other.sheets.npcs[0].portraitUrl, /roomId=autre/);
});

test('fiches lues sur disque ou dans une archive : ce qui est illisible est écarté sans bloquer', () => {
  const sheets = normalizeSheets({ templates: [custom([{ key: 'a', label: 'A', type: 'number' }])], offered: ['perdu', 'essai'], npcs: [{ id: 'n1', name: 'X', templateId: 'perdu', values: { corps: 3, competences: 'x', constructor: 1 }, portraitUrl: 'https://exemple.fr/x.png' }] });
  assert.deepEqual([sheets.offered, sheets.npcs[0].templateId, sheets.npcs[0].values, sheets.npcs[0].portraitUrl], [['essai'], Rules.GENERIC, { corps: 3 }, null]);
  assert.deepEqual(normalizeHeroSheet({ name: 'Ancien' }, []), { name: 'Ancien' });
  assert.deepEqual(normalizeHeroSheet({ templateId: 'perdu', values: { corps: 'x', autre: 1 } }, []), { templateId: Rules.GENERIC, values: { autre: 1 } });
  for (const bad of [{}, { templates: [], npcs: 'x' }, { templates: [{}], npcs: [] }, []]) assert.throws(() => normalizeSheets(bad));
});
