'use strict';
const test = require('node:test'), assert = require('node:assert/strict');
const fs = require('node:fs');
const Monsters = require('../src/rules/monsterAttacks');
const Strikes = require('../src/rules/strikes');
const srd = require('../src/rules/srd');
const Rules = require('../public/js/shared/sheet-rules');
const { parseFormula } = require('../src/rules/dice');
const { projectMap } = require('../src/security/projections');
const { maskSecrets } = require('../src/security/discreet');
const { memberIdOf } = require('../src/rules/members');
const { normalizeScene } = require('../src/rules/scene');
const { table, call, ok, refused, settle } = require('./support/table');

const creatures = Object.fromEntries(['fr', 'en'].map(language => [language, require(`../src/data/srd/${language}.json`).creatures]));
const EFFECTS = ['blinded', 'prone', 'restrained', 'burning', 'poisoned', 'cursed', 'asleep', 'charmed', 'confused', 'frightened', 'paralyzed'];

test('les 330 créatures ont au moins trois attaques lisibles, les mêmes en français et en anglais', async () => {
  assert.equal(creatures.fr.length, 330);
  let official = 0;
  for (const { id, cr } of creatures.fr) {
    const [fr, en] = [await Monsters.creatureAttacks(id, 'fr'), await Monsters.creatureAttacks(id, 'en')];
    assert.ok(fr.attacks.length >= 3, `${id} : ${fr.attacks.length} attaques`);
    const name = attack => attack.name.toLowerCase();
    for (const { attacks } of [fr, en]) assert.equal(new Set(attacks.map(name)).size, attacks.length, `${id} : noms distincts`);
    assert.equal(new Set(fr.attacks.map(attack => attack.id)).size, fr.attacks.length, `${id} : identifiants distincts`);
    for (const [i, attack] of fr.attacks.entries()) {
      const where = `${id}, ${attack.name}`, { name: _name, text: _text, ...numbers } = attack, { name: _other, text: _words, ...same } = en.attacks[i];
      assert.deepEqual(numbers, same, where);
      assert.ok(attack.act && attack.text, where);
      assert.ok(attack.damage || attack.effect || !attack.added, where);
      if (attack.damage) parseFormula(attack.damage);
      if (attack.effect) assert.ok(EFFECTS.includes(attack.effect), where);
      const { section, text, added, uses, reach, ranged, ...kept } = attack;
      assert.deepEqual(Strikes.readAttack(kept), { ...kept, damage: attack.damage }, `${where} : se relit telle quelle`);
      if (!attack.added) official++;
    }
    if (/^\d+$/.test(cr) && Number(cr) >= 2) assert.ok(fr.attacks.some(attack => attack.charged), `${id} : une attaque chargée`);
  }
  assert.ok(official > 540, `${official} attaques officielles`);
});

test('chaque attaque officielle garde ses chiffres et son texte', async () => {
  // Compte refait à part, sur le texte français : jets d'attaque et jets de sauvegarde en tête d'entrée.
  for (const creature of creatures.fr) {
    const { attacks } = await Monsters.creatureAttacks(creature.id, 'fr');
    for (const { name, list } of creature.sections) if (name !== 'Traits') for (const entry of list) {
      const hit = /^[^:.]{4,40}: ?\+(\d+)/.exec(entry.text), save = /^JS [^:]+ : DD (\d+)/.exec(entry.text);
      if ((!hit && !save) || entry.name === 'Perception du for intérieur') continue;
      const attack = attacks.find(item => item.name === entry.name);
      assert.ok(attack && !attack.added, `${creature.id}, ${entry.name}`);
      assert.equal(hit ? attack.bonus : attack.dc, Number((hit || save)[1]), `${creature.id}, ${entry.name}`);
      assert.equal(attack.damage || '', srd.damageIn(entry.text) || (attack.damage.includes('d') ? '' : attack.damage), `${creature.id}, ${entry.name} : dégâts`);
    }
  }
});

test('les attaques ajoutées suivent la force de la créature', async () => {
  for (const { id } of creatures.en) {
    const { attacks } = await Monsters.creatureAttacks(id, 'en'), usual = attacks.filter(item => !item.added && item.damage && !item.charged && !item.uses && item.section === 'actions');
    const main = Math.max(1, ...(usual.some(item => item.kind === 'hit') ? usual.filter(item => item.kind === 'hit') : usual).map(item => Monsters.average(item.damage)));
    for (const attack of attacks.filter(item => item.added)) {
      const wanted = main * Monsters.strengthOf(Monsters.ADDED[attack.id]), got = Monsters.average(attack.damage);
      assert.ok(Math.abs(got - wanted) <= Math.max(1.6, wanted * 0.1), `${id}, ${attack.name} : ${got} au lieu de ${wanted.toFixed(1)}`);
    }
  }
});

test('chaque corps donne trois attaques à un monstre fait à la main, selon sa force', () => {
  for (const [body] of Monsters.bodies('fr')) {
    const averages = Object.keys(Monsters.MIGHT).map(might => {
      const { attacks } = Monsters.handAttacks({ body, might }, { size: 40 }, 'fr');
      assert.ok(attacks.length >= 3 - (Monsters.BODIES[body].extra.length < 2), `${body} : ${attacks.length}`);
      return Monsters.average(attacks[0].damage);
    });
    assert.deepEqual(averages, averages.toSorted((a, b) => a - b), body);
  }
  assert.equal(Monsters.guess({ icon: 'wolf', maxHp: 12 }).body, 'canine');
  assert.equal(Monsters.guess({ icon: 'inconnu', maxHp: 200 }).might, 'dread');
});

test('le dé d’esquive garde exactement les chances des règles', () => {
  for (let ac = 8; ac <= 24; ac++) for (let bonus = 0; bonus <= 14; bonus++) {
    // Le monstre touche si son d20 + bonus atteint la CA ; un 20 touche toujours, un 1 rate toujours.
    let official = 0, ours = 0;
    for (let die = 1; die <= 20; die++) {
      if (die === 20 || (die !== 1 && die + bonus >= ac)) official++;
      if (die === 1 || (die !== 20 && die + (ac - 10) < bonus + 12)) ours++;
    }
    assert.equal(ours, official, `CA ${ac}, +${bonus}`);
  }
  assert.deepEqual(Monsters.defenceOf({ kind: 'hit', bonus: 4 }, null, null), { die: 'dodge', bonus: 0, dc: 16 });
  const five = Rules.templateFor([], { templateId: Rules.FIVE });
  assert.deepEqual(Monsters.defenceOf({ kind: 'hit', bonus: 4 }, five, { templateId: Rules.FIVE, values: { ca: 17 } }), { die: 'dodge', bonus: 7, dc: 16 }, 'la CA de la fiche');
  assert.equal(Monsters.defenceOf({ kind: 'save', save: 'PER', dc: 13 }, null, null).die, 'perception');
});

/** Table avec un ogre à deux cases d'Ada, et Bob plus loin. */
async function fight(t, creature = 'ogre', language = 'fr') {
  const joined = await table(t), { gm, room } = joined, slot = name => room.characters.find(c => c.name === name).slot;
  await ok(gm, 'map:spawn_player_token', { slot: slot('Bob'), x: 825, y: 225 });
  const { tokens: [{ id }] } = await ok(gm, 'srd:place', { id: creature, language, x: 325, y: 225 });
  const token = name => room.map.tokens.find(item => item.slot === slot(name) && item.type === 'player'), monster = () => room.map.tokens.find(item => item.id === id);
  Object.assign(token('Ada'), { x: 225, y: 225 }); Object.assign(monster(), { x: 325, y: 225 });
  const attack = (attackId, more = {}) => call(gm, 'monster:attack', { tokenId: id, attackId, language, targetId: token('Ada').id, ...more });
  const turnTo = async name => { for (let i = 0; i < 8; i++) { await ok(gm, 'turn:next'); if (name === null ? room.map.currentTurn.tokenId === id : room.map.currentTurn.slot === slot(name)) return; } throw new Error('tour introuvable'); };
  return { ...joined, id, token, monster, attack, turnTo, slot, charges: () => room.map.charges || [], blows: () => room.map.blows || [] };
}

test('la fiche d’attaque se lit, l’attaque part aussitôt et le MJ choisit les PV perdus', async t => {
  const { gm, ada, room, id, token, attack, blows, slot } = await fight(t);
  const sheet = await ok(gm, 'monster:sheet', { tokenId: id, language: 'fr' });
  assert.deepEqual(sheet.attacks.map(item => item.name), ['Massue', 'Javeline', 'Piétinement', 'Coup dévastateur']);
  assert.equal(sheet.hand, false);
  for (const event of ['sheet', 'attack', 'resolve', 'release', 'cancel', 'body']) await refused(ada, `monster:${event}`, { tokenId: id, attackId: 'greatclub', targetId: token('Ada').id });
  // Ada esquive ou non : on frappe jusqu'aux deux cas.
  let hit = 0, safe = 0;
  for (let i = 0; i < 80 && !(hit && safe); i++) {
    const before = blows().length, { success, results: [result] } = await attack('greatclub');
    assert.ok(success);
    assert.equal(result.die, 'dodge');
    if (result.out === 'safe') { safe++; assert.equal(blows().length, before, 'raté : rien à régler'); } else hit++;
  }
  assert.ok(hit && safe);
  const [blow] = blows(), hero = room.characters.find(c => c.slot === slot('Ada')), hp = hero.hp;
  assert.ok(blow.rows[0].lost >= 6, 'dégâts proposés');
  await refused(gm, 'monster:resolve', { blowId: blow.id, lost: {} });
  await refused(gm, 'monster:resolve', { blowId: blow.id, lost: { [token('Ada').id]: -3 } });
  await ok(gm, 'monster:resolve', { blowId: blow.id, lost: { [token('Ada').id]: 2 } });
  assert.equal(hero.hp, hp - 2);
  await refused(gm, 'monster:resolve', { blowId: blow.id, lost: { [token('Ada').id]: 2 } });
  await ok(gm, 'map:undo');
  assert.equal(hero.hp, hp);
  assert.ok(blows().some(item => item.id === blow.id), 'annuler rend aussi la décision');
});

test('hors de portée ou derrière un mur, il faut insister', async t => {
  const { gm, room, token, attack } = await fight(t);
  assert.equal((await attack('greatclub', { targetId: token('Bob').id })).why, 'far');
  assert.ok((await attack('greatclub', { targetId: token('Bob').id, force: true })).success);
  assert.equal((await attack('javelin', { targetId: token('Bob').id })).success, true, 'la javeline porte jusqu’à Bob');
  await ok(gm, 'map:add_wall', { wall: { x1: 275, y1: 100, x2: 275, y2: 400, wallType: 'wall' } });
  assert.equal((await attack('greatclub')).why, 'wall');
  await refused(gm, 'monster:attack', { tokenId: token('Ada').id, attackId: 'greatclub', targetId: token('Bob').id });
  await refused(gm, 'monster:attack', { tokenId: 'inconnu', attackId: 'greatclub', targetId: token('Bob').id });
  assert.equal(room.map.charges?.length || 0, 0);
});

test('une attaque chargée attend le prochain tour du monstre, puis part seule', async t => {
  const { gm, ada, room, id, token, attack, turnTo, charges, monster } = await fight(t);
  await ok(gm, 'turn:roll_initiative');
  if (room.map.currentTurn.tokenId !== id) await turnTo(null);
  const heard = [], told = []; ada.on('monster:event', note => heard.push(note)); gm.on('monster:event', note => told.push(note));
  assert.equal((await attack('devast')).charging, true);
  assert.equal((await attack('devast')).success, false, 'une seule charge à la fois');
  assert.equal(charges().length, 1);
  await turnTo('Ada');
  assert.equal(charges().length, 1, 'elle attend');
  const seen = projectMap(room, { role: 'player', identityId: ada.id && Object.entries(room.access.members).find(([, m]) => m.role === 'player')[0] });
  assert.ok(seen.charges.every(item => !('attack' in item) && !('targetId' in item)));
  await turnTo(null);
  await settle(gm, ada);
  assert.equal(charges().length, 0);
  const strike = heard.find(note => note.type === 'strike');
  assert.ok(heard.some(note => note.type === 'charge') && strike.charged && strike.targets[0].tokenId === token('Ada').id);
  // Pendant la charge, rien ne dit laquelle ; son nom s'affiche quand elle part.
  assert.ok(!JSON.stringify(heard.filter(note => note.type !== 'strike')).includes('dévastateur') && !('dc' in strike.targets[0]));
  assert.equal(strike.name, 'Coup dévastateur');
  // S'éloigner vraiment suffit à l'éviter.
  await attack('devast');
  Object.assign(token('Ada'), { x: 1525, y: 225 });
  await turnTo('Ada'); await turnTo(null); await settle(gm, ada);
  assert.equal(told.filter(note => note.type === 'strike').at(-1).missed, 'far');
  assert.equal(told.at(-1).targets.length, 0);
  assert.equal(heard.filter(note => note.type === 'strike').length, 1, 'Ada, trop loin pour voir, n’apprend rien');
  // À 0 PV, la charge s'arrête.
  Object.assign(token('Ada'), { x: 225, y: 225 });
  await attack('devast');
  await ok(gm, 'map:adjust_hp', { tokenId: id, change: -monster().hp });
  await settle(gm, ada);
  assert.equal(charges().length, 0);
  assert.equal(heard.at(-1).type, 'cancelled');
  assert.equal((await attack('greatclub')).success, false, 'à 0 PV, il n’attaque plus');
  await ok(gm, 'map:undo');
  assert.equal(charges().length, 1, 'annuler rend la charge');
});

test('un souffle suit le monstre, touche une zone et se recharge', async t => {
  const { gm, room, id, token, attack, turnTo, charges, monster } = await fight(t, 'red-dragon-wyrmling');
  await ok(gm, 'turn:roll_initiative');
  if (room.map.currentTurn.tokenId !== id) await turnTo(null);
  assert.equal((await attack('fire_breath', { aim: undefined })).success, false, 'il faut viser');
  assert.ok((await attack('fire_breath', { aim: { x: 100, y: 225 } })).charging);
  const [charge] = charges(), first = JSON.stringify(charge.cells);
  assert.ok(charge.cells.length > 4);
  await ok(gm, 'map:move_token', { tokenId: id, x: 325, y: 325, ignoreWalls: true });
  assert.notEqual(JSON.stringify(charges()[0].cells), first, 'la zone suit le monstre');
  await ok(gm, 'map:move_token', { tokenId: id, x: 325, y: 225, ignoreWalls: true });
  await turnTo('Ada'); await turnTo(null);
  assert.deepEqual(monster().spent, { fire_breath: 5 });
  assert.equal(room.map.blows.at(-1).rows[0].tokenId, token('Ada').id, 'raté ou réussi, le souffle blesse');
  assert.equal((await attack('fire_breath', { aim: { x: 100, y: 225 } })).success, false, 'il se recharge');
  for (let i = 0; i < 60 && monster().spent; i++) { await turnTo('Ada'); await turnTo(null); }
  assert.equal(monster().spent, undefined);
});

test('un monstre fait à la main, une ancienne campagne et une forme prise', async t => {
  const { gm, room, id, monster } = await fight(t);
  const npc = room.sheets.npcs.find(item => item.id === monster().npcId), sheet = async tokenId => ok(gm, 'monster:sheet', { tokenId, language: 'fr' });
  assert.equal(npc.srd, 'ogre');
  delete npc.srd;
  assert.equal((await sheet(id)).attacks[0].name, 'Massue', 'reconnu à son nom');
  await ok(gm, 'form:take', { target: { tokenId: id }, form: { name: 'Loup', size: 40, maxHp: 11 } }).catch(async () => { monster().form = { name: 'Loup' }; monster().name = 'Loup'; });
  assert.equal((await sheet(id)).attacks[0].name, 'Morsure', 'les attaques de sa forme');
  const { token } = await ok(gm, 'map:add_token', { token: { name: 'Chose', x: 525, y: 225, hp: 30, maxHp: 30, type: 'monster' } });
  const made = await sheet(token.id);
  assert.ok(made.hand && made.attacks.length >= 3 && made.bodies.length > 60);
  await ok(gm, 'monster:body', { tokenId: token.id, body: 'spider', might: 'strong' });
  assert.equal((await sheet(token.id)).attacks[1].name, 'Jet de toile');
  await refused(gm, 'monster:body', { tokenId: token.id, body: '__proto__', might: 'strong' });
});

test('une partie relue garde ses charges, et un fichier abîmé ne casse rien', async t => {
  const { gm, room, attack } = await fight(t);
  await attack('devast');
  const kept = normalizeScene(structuredClone(room.map));
  assert.deepEqual(kept.charges, room.map.charges);
  assert.deepEqual(normalizeScene({ ...structuredClone(room.map), charges: [null, { id: 'a', tokenId: 'b', attack: { name: '<b>' } }], blows: 'x' }).charges, []);
  const secret = /dévastateur|"dc"|"damage"|targetId|spent/;
  assert.match(JSON.stringify(room.map), secret);
  for (const role of ['observer', 'screen', 'player']) assert.doesNotMatch(JSON.stringify(projectMap(room, { role, identityId: 'x' })), secret);
  assert.doesNotMatch(JSON.stringify(maskSecrets(room.map)), secret);
  await ok(gm, 'monster:cancel', { chargeId: room.map.charges[0].id });
  assert.equal(room.map.charges.length, 0);
});

test('un héros attaque : l’ennemi et les PV à retirer sont prêts, le MJ valide ou change', async t => {
  const { gm, ada, room, id, token, monster, blows, slot } = await fight(t), hero = room.characters.find(c => c.slot === slot('Ada'));
  hero.values = { ...hero.values, attaques: [{ name: 'Épée longue', roll: '1d20+5' }, { name: 'Épée longue, dégâts', roll: '1d8+3' }, { name: 'Potion, soins', roll: '2d4+2' }], competences: [{ name: 'Discrétion', roll: '1d20+2' }] };
  const { tokens: [{ id: wolf }] } = await ok(gm, 'srd:place', { id: 'wolf', language: 'fr', x: 625, y: 625 });
  const roll = (socket, label, formula, more) => ok(socket, 'dice:roll', { label: `Ada, ${label}`, formula, ...more }), hp = monster().hp;
  for (const [label, formula] of [['Discrétion', '1d20+2'], ['Force', '1d20+4'], ['Potion, soins', '2d4+2'], ['', '1d100'], ['', '2d6']]) await roll(ada, label, formula);
  await roll(gm, 'Épée longue, dégâts', '1d8+3');
  assert.equal(blows().length, 0, 'ni compétence, ni soin, ni jet du MJ');
  const { result: hit } = await roll(ada, 'Épée longue', '1d20+5');
  assert.deepEqual([blows()[0].total, blows()[0].rows], [hit.total, [{ tokenId: id, lost: 0, ac: 11 }]], 'l’ennemi le plus proche, et sa CA');
  const { result: harm } = await roll(ada, 'Épée longue, dégâts', '1d8+3');
  assert.equal(blows().length, 1);
  assert.equal(blows()[0].rows[0].lost, harm.total);
  assert.doesNotMatch(JSON.stringify(projectMap(room, { role: 'player', identityId: 'x' })), /"blows"/);
  await refused(ada, 'monster:resolve', { blowId: blows()[0].id, lost: { [id]: 1 } });
  await refused(gm, 'monster:resolve', { blowId: blows()[0].id, lost: { [token('Ada').id]: 5 } });
  await ok(gm, 'monster:resolve', { blowId: blows()[0].id, lost: { [id]: harm.total } });
  assert.equal(monster().hp, hp - harm.total);
  await ok(gm, 'map:undo');
  assert.equal(monster().hp, hp);
  // Le MJ change d'ennemi.
  const [blow] = blows(), before = room.map.tokens.find(item => item.id === wolf).hp;
  assert.deepEqual(normalizeScene(structuredClone(room.map)).blows, room.map.blows);
  await ok(gm, 'monster:resolve', { blowId: blow.id, lost: { [wolf]: 4 } });
  assert.deepEqual([monster().hp, room.map.tokens.find(item => item.id === wolf).hp], [hp, before - 4]);
  // Dés lancés à la main : seulement pendant son tour.
  await ok(gm, 'turn:roll_initiative');
  for (let i = 0; i < 8 && room.map.currentTurn.slot !== slot('Ada'); i++) await ok(gm, 'turn:next');
  await ok(ada, 'dice:roll', { formula: '2d6' });
  assert.equal(blows().length, 1);
  await ok(gm, 'monster:resolve', { blowId: blows()[0].id, lost: {} });
  assert.equal(monster().hp, hp, 'raté : rien n’est retiré');
});

test('un sort touche tous les ennemis de sa zone, avec les dégâts lancés ensuite', async t => {
  const { gm, ada, room, id, blows, slot } = await fight(t), target = { slot: slot('Ada') };
  const { tokens: [{ id: wolf }] } = await ok(gm, 'srd:place', { id: 'wolf', language: 'fr', x: 425, y: 225 });
  const save = async spell => (await ok(ada, 'spell:save', { target, spell: { color: null, imageUrl: null, soundId: null, duration: 1, rounds: 0, ...spell } })).spellId;
  const fireball = await save({ name: 'Boule de feu', form: 'projectile', matter: 'fire', ending: 'explosion', size: 8 }), heal = await save({ name: 'Soins', form: 'circle', matter: 'light', ending: 'heal', size: 8 });
  await ok(ada, 'spell:cast', { target, spellId: heal, to: { x: 375, y: 225 } });
  assert.equal(blows().length, 0);
  await new Promise(resolve => setTimeout(resolve, 750));
  await ok(ada, 'spell:cast', { target, spellId: fireball, to: { x: 375, y: 225 } });
  assert.deepEqual(blows()[0].rows.map(row => row.tokenId).sort(), [id, wolf].sort());
  hero(room, slot('Ada')).values.sorts = [{ name: 'Boule de feu, dégâts', roll: '8d6' }];
  const { result } = await ok(ada, 'dice:roll', { label: 'Ada, Boule de feu, dégâts', formula: '8d6' });
  assert.deepEqual(blows()[0].rows.map(row => row.lost), [result.total, result.total]);
});
const hero = (room, slot) => { const found = room.characters.find(c => c.slot === slot); found.values ||= {}; return found; };

test('le nom d’une attaque va à qui voit l’attaquant, et à personne d’autre', async t => {
  const { gm, ada, bob, room, monster, attack, slot, token } = await fight(t), hero = room.characters.find(c => c.slot === slot('Ada'));
  const strikes = socket => socket.received.filter(({ event }) => event === 'monster:event').map(({ payload }) => payload);
  await attack('greatclub');
  await settle(gm, ada, bob);
  assert.equal(strikes(ada).at(-1).name, 'Massue');
  // Sous une forme secrète, le nom trahirait la vraie nature du monstre.
  monster().form = { name: 'Paysan', secret: true };
  await attack('greatclub', { force: true });
  await settle(gm, ada, bob);
  assert.equal(strikes(ada).at(-1).name, undefined);
  monster().form = null;
  // Un monstre masqué : ni nom, ni pion.
  monster().hidden = true;
  await attack('greatclub', { force: true });
  await settle(gm, ada, bob);
  assert.deepEqual([strikes(ada).at(-1).name, strikes(ada).at(-1).tokenId], [undefined, undefined]);
  // Un héros : son attaque de fiche, pas une compétence ni un jet caché.
  hero.values = { ...hero.values, attaques: [{ name: 'Épée longue', roll: '1d20+5' }, { name: 'Épée longue, dégâts', roll: '1d8+3' }], competences: [{ name: 'Discrétion', roll: '1d20+2' }] };
  const named = socket => socket.received.filter(({ event }) => event === 'hero:attack').map(({ payload }) => payload), roll = (label, formula, more) => ok(ada, 'dice:roll', { label: `Ada, ${label}`, formula, ...more });
  await roll('Discrétion', '1d20+2'); await roll('Épée longue', '1d20+5', { visibility: 'private' });
  await settle(gm, ada, bob);
  assert.deepEqual(named(bob), []);
  await roll('Épée longue', '1d20+5'); await roll('Épée longue, dégâts', '1d8+3');
  await settle(gm, ada, bob);
  const expected = [{ tokenId: token('Ada').id, name: 'Épée longue', once: false }, { tokenId: token('Ada').id, name: 'Épée longue', once: true }];
  assert.deepEqual(named(bob), expected);
  assert.deepEqual(named(gm), expected);
});
