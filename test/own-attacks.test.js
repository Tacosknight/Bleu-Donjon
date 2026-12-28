'use strict';
const test = require('node:test'), assert = require('node:assert/strict');
const Own = require('../public/js/shared/own-attacks');
const Bosses = require('../public/js/shared/bosses');
const Strikes = require('../src/rules/strikes');
const { readBosses } = require('../src/rules/bosses');
const { projectMap } = require('../src/security/projections');
const { sheetsFor } = require('../src/state/sheets');
const { maskSecrets } = require('../src/security/discreet');
const { table, ok, refused, settle } = require('./support/table');

const BITE = { name: 'Morsure de givre', act: 'bite', shape: 'single', range: 2, bonus: 6, damage: '2d6 + 3', type: 'cold', effect: 'prone' };
const BREATH = { name: 'Haleine noire', act: 'breath', shape: 'cone', range: 5, arc: 60, save: 'CON', dc: 14, damage: '4d6', type: 'poison', charged: true, recharge: 5 };
const boss = (more = {}) => ({
  name: 'La Reine des lames', title: 'Celle qui ne dort pas', icon: 'ghost', color: '#445566', size: 90, hp: 90, ac: 15, bonus: 6, dc: 14, phases: 3, attacks: [
    { name: 'Taille', act: 'blade', shape: 'single', range: 2, damage: '1d8+3', type: 'slashing', kind: 'strike', phases: [1, 2, 3] },
    { name: 'Croix d’acier', act: 'golem_cross', shape: 'cross', arm: 3, range: 6, save: 'DEX', damage: '3d6', type: 'slashing', kind: 'major', phases: [2, 3] },
    { name: 'Riposte', act: 'golem_rebuttal', shape: 'single', range: 3, damage: '1d6', type: 'force', kind: 'legendary', phases: [1, 2, 3], after: 'near', reach: 3 }
  ], ...more
});

test('une attaque se lit, et ce qui ne va pas est dit', () => {
  assert.deepEqual(Own.readAttack(BITE), { id: 'own', name: 'Morsure de givre', act: 'bite', shape: 'single', range: 2, damage: '2d6+3', type: 'cold', effect: 'prone', kind: 'hit', bonus: 6 });
  const breath = Own.readAttack({ ...BREATH, extra: 'non', half: true });
  assert.deepEqual(breath, { id: 'own', name: 'Haleine noire', act: 'breath', shape: 'cone', range: 5, arc: 60, damage: '4d6', type: 'poison', save: 'CON', half: true, kind: 'save', dc: 14, charged: true, recharge: 5 });
  for (const attack of [Own.readAttack(BITE), breath]) assert.deepEqual(Strikes.readAttack(attack), attack, 'le moteur des monstres la joue telle quelle');
  for (const [change, why] of [[{ name: ' ' }, /nom/], [{ shape: 'cross' }, /zone/], [{ act: 'breath' }, /animation/], [{ act: 'golem_fist' }, /animation/], [{ range: 0 }, /mesures/], [{ range: 2.5 }, /mesures/],
    [{ damage: '2d' }, /dégâts/], [{ damage: '999d999' }, /dégâts/], [{ damage: '0d6' }, /dégâts/], [{ type: 'mou' }, /type/], [{ damage: '', effect: '' }, /dégâts, ou/], [{ effect: 'constructor' }, /État/], [{ bonus: 99 }, /difficulté/],
    [{ save: 'LUCK' }, /dé du héros/], [{ recharge: 9 }, /Recharge/]]) assert.throws(() => Own.readAttack({ ...BITE, ...change }), why, JSON.stringify(change));
  assert.throws(() => Own.readAttack(null), /illisible/);
  assert.equal(Own.readDamage('d8'), '1d8');
  assert.equal(Own.readAttack({ ...BITE, damage: '' }).damage, '', 'un état seul suffit');
});

test('chaque zone a ses animations et des mesures de départ valides', () => {
  for (const shape of Own.SHAPES) {
    const measures = Object.fromEntries(Own.RULERS[shape].map(([key, , , start]) => [key, start]));
    for (const act of Own.actsFor(shape, true)) Own.readAttack({ ...BITE, act, shape, ...measures, ...(shape === 'seeds' && { save: 'CON' }), kind: 'strike', phases: [1] }, { boss: { phases: 1 } });
    if (Own.MONSTER_SHAPES.includes(shape)) for (const act of Own.actsFor(shape)) Own.readAttack({ ...BITE, act, shape, ...measures });
  }
  // Toutes les grandes animations des boss fournis se retrouvent, une seule fois.
  const grand = Object.values(Own.GRAND).flat();
  assert.deepEqual(grand.toSorted(), Object.values(Bosses.BOSSES).flatMap(({ attacks }) => attacks.map(({ id }) => id)).toSorted());
});

test('un boss demande de quoi jouer dans chaque phase', () => {
  const ready = Own.readBoss(boss());
  assert.deepEqual(ready.attacks.map(({ id }) => id), ['own_1', 'own_2', 'own_3']);
  assert.throws(() => Own.readBoss(boss({ attacks: boss().attacks.slice(1) })), /^Error: Phase 1 :/);
  assert.throws(() => Own.readBoss(boss({ phases: 4 })), /Phases/);
  assert.throws(() => Own.readBoss(boss({ name: '' })), /nom/);
  assert.throws(() => Own.readBoss(boss({ attacks: Array(13).fill(boss().attacks[0]) })), /12 attaques/);
  assert.throws(() => Own.readBoss(boss({ attacks: [boss().attacks[0], { ...boss().attacks[1], arm: 90 }] })), error => error.attack === 1 && /mesures/.test(error.message));
  // Moins de phases : une attaque garde celles qui restent, ou le dit.
  assert.throws(() => Own.readBoss(boss({ phases: 1 })), /au moins une phase/);
  assert.equal(Own.readBoss(boss({ guard: true })).attacks[1].turns, true, 'la garde suit une grande attaque');
  for (const key of Object.keys(Bosses.BOSSES)) {
    const copy = Own.readBoss(Own.copyOf(key)), source = Bosses.BOSSES[key];
    copy.attacks.forEach((attack, i) => {
      const { id: _id, act, ...rest } = attack, { id, charge: _charge, head: _head, ...wanted } = source.attacks[i];
      // Ni poteaux ni têtes chez les vôtres : l'assaut devient un seul cercle.
      if (wanted.shape === 'discs') wanted.shape = 'disc';
      assert.ok(!('charge' in rest) && !('head' in rest));
      assert.equal(act, id);
      for (const [name, value] of Object.entries(wanted)) assert.deepEqual(rest[name], value, `${key}, ${id}, ${name}`);
    });
  }
});

test('des bourgeons, un écho et une riposte se composent, sans combinaison impossible', () => {
  const seeds = { name: 'Pondre', act: 'plant_seed', shape: 'seeds', count: 3, radius: 1, range: 6, save: 'DEX', damage: '2d4', type: 'acid', kind: 'strike', phases: [1], later: 'Les œufs éclosent' };
  const cross = { ...boss().attacks[1], echo: { damage: '1d8', type: 'cold', save: 'WIS' } }, read = (attack, more) => Own.readAttack({ ...attack, ...more }, { boss: { phases: 3 } });
  assert.deepEqual(read(seeds), { id: 'own', name: 'Pondre', act: 'plant_seed', shape: 'seeds', count: 3, radius: 1, range: 6, damage: '2d4', type: 'acid', save: 'DEX', half: true, kind: 'strike', phases: [1], later: 'Les œufs éclosent' });
  assert.deepEqual(read(cross).echo, { damage: '1d8', type: 'cold', save: 'WIS' });
  assert.equal(read(cross, { kind: 'strike' }).echo, undefined, 'seule une attaque annoncée laisse un écho');
  assert.equal(read(cross, { shape: 'arena', act: 'roar' }).echo, undefined);
  for (const [attack, more, why] of [[seeds, { kind: 'legendary' }, /Immédiate/], [seeds, { save: '' }, /dé du héros/], [seeds, { count: 4 }, /mesures/], [cross, { echo: { damage: '', type: 'cold' } }, /écho/], [cross, { echo: { damage: '2d6', type: 'mou' } }, /type/]]) assert.throws(() => read(attack, more), why);
  assert.throws(() => Own.readAttack({ ...seeds, bonus: 3, dc: 12 }), /zone/, 'réservé aux boss');
  const [blade, , riposte] = boss().attacks, after = { ...riposte, after: 'cut' };
  assert.throws(() => Own.readBoss(boss({ attacks: [blade, after] })), error => error.attack === 1 && /destruction/.test(error.message));
  assert.equal(Own.readBoss(boss({ attacks: [blade, after, seeds] })).attacks[1].after, 'cut');
  assert.equal(Bosses.attackOf({ key: 'own', own: Own.readBoss(boss({ attacks: [blade, seeds] })) }, 'own_2-later').name, 'Les œufs éclosent');
});

test('les PV se partagent entre une, deux ou trois phases', () => {
  const token = { maxHp: 91, hp: 91 }, barsAt = (phase, hp, phases) => Bosses.bars({ key: 'own', own: { phases }, phase }, { ...token, hp });
  assert.deepEqual([1, 2, 3].map(phase => Bosses.limitOf(token, phase, 3)), [60, 30, 0]);
  assert.equal(Bosses.limitOf(token, 1, 1), 0);
  assert.deepEqual(barsAt(1, 91, 3), [1, 1, 1]);
  assert.deepEqual(barsAt(2, 45, 3), [0, 0.5, 1]);
  assert.deepEqual(barsAt(3, 0, 3), [0, 0, 0]);
  assert.deepEqual(barsAt(1, 45.5, 1), [0.5]);
});

/** Table avec un monstre fait à la main à côté d'Ada. */
async function beast(t, fields = {}) {
  const joined = await table(t), { gm, room, hero } = joined;
  const { token } = await ok(gm, 'map:add_token', { token: { name: 'Chose', x: hero.x + 50, y: hero.y, hp: 30, maxHp: 30, type: 'monster', ...fields } });
  return { ...joined, tokenId: token.id, token: () => room.map.tokens.find(item => item.id === token.id), sheet: () => ok(gm, 'monster:sheet', { tokenId: token.id, language: 'fr' }) };
}

test('le MJ ajoute, modifie et retire ses attaques ; elles se lancent comme les autres', async t => {
  const { gm, ada, room, hero, tokenId, token, sheet } = await beast(t), before = (await sheet()).attacks.length;
  await refused(ada, 'monster:own', { tokenId, attack: BITE }, /réservée/);
  await refused(gm, 'monster:own', { tokenId, attack: { ...BITE, damage: 'fort' } }, /dégâts/);
  await refused(gm, 'monster:own', { tokenId: hero.id, attack: BITE }, /introuvable/);
  const { attack } = await ok(gm, 'monster:own', { tokenId, attack: BITE });
  const [mine, ...rest] = (await sheet()).attacks;
  assert.deepEqual([mine.id, mine.own, rest.length], [attack.id, true, before]);
  let hit = 0;
  for (let i = 0; i < 90 && !hit; i++) hit = (await ok(gm, 'monster:attack', { tokenId, attackId: attack.id, targetId: hero.id, language: 'fr' })).results[0].out === 'hit';
  const blow = room.map.blows.at(-1);
  assert.deepEqual([blow.name, blow.formula, blow.type, blow.effect], ['Morsure de givre', '2d6+3', 'cold', 'prone']);
  await ok(gm, 'monster:own', { tokenId, attack: { ...attack, name: 'Morsure' } });
  assert.equal((await sheet()).attacks[0].name, 'Morsure');
  await ok(gm, 'map:undo');
  assert.equal(token().own[0].name, 'Morsure de givre');
  await refused(gm, 'monster:own', { tokenId, attack: { ...BITE, id: 'inconnue' } }, /n’existe plus/);
  for (let i = 1; i < Own.MAX_OWN; i++) await ok(gm, 'monster:own', { tokenId, attack: { ...BITE, name: `Coup ${i}` } });
  await refused(gm, 'monster:own', { tokenId, attack: BITE }, /maximum/);
  // Chargée, elle attend le prochain tour du monstre.
  await ok(gm, 'monster:own:remove', { tokenId, attackId: attack.id });
  const { attack: breath } = await ok(gm, 'monster:own', { tokenId, attack: BREATH });
  assert.ok((await ok(gm, 'monster:attack', { tokenId, attackId: breath.id, aim: { x: 900, y: hero.y }, language: 'fr' })).charging);
  await refused(gm, 'monster:own:remove', { tokenId, attackId: attack.id }, /n’existe plus/);
});

test('une créature 5E garde ses attaques officielles, et les vôtres suivent sa fiche', async t => {
  const { gm, ada, room } = await table(t);
  const { tokens: [{ id: tokenId }] } = await ok(gm, 'srd:place', { id: 'ogre', language: 'fr', x: 425, y: 425 });
  const official = (await ok(gm, 'monster:sheet', { tokenId, language: 'fr' })).attacks;
  await ok(gm, 'monster:own', { tokenId, attack: BITE });
  const sheet = await ok(gm, 'monster:sheet', { tokenId, language: 'fr' });
  assert.deepEqual(sheet.attacks.slice(1), official);
  assert.ok(sheet.force.damage > 5 && sheet.force.dc > 10);
  const npc = room.sheets.npcs[0], [copy] = (await ok(gm, 'npc:place', { npcId: npc.id, x: 625, y: 425 })).tokens ?? [];
  assert.equal(npc.own.length, 1);
  if (copy) assert.equal((await ok(gm, 'monster:sheet', { tokenId: copy.id, language: 'fr' })).attacks[0].name, BITE.name, 'une copie posée a la même attaque');
  // Rien ne part chez les joueurs, même si la fiche est montrée.
  npc.sheetShared = true;
  await settle(gm, ada);
  assert.doesNotMatch(JSON.stringify(ada.received), /givre/);
  assert.doesNotMatch(JSON.stringify([sheetsFor(room, { role: 'player', identityId: 'x' }), projectMap(room, { role: 'player', identityId: 'x' }), maskSecrets(room.sheets), maskSecrets(room.map)]), /givre/);
  // Sous une autre forme, ses propres attaques attendent.
  await ok(gm, 'form:take', { target: { tokenId }, form: { name: 'Loup', icon: 'wolf', color: '#444444', size: 40, maxHp: 11 } });
  assert.ok(room.map.tokens.find(item => item.id === tokenId).form);
  assert.ok(!(await ok(gm, 'monster:sheet', { tokenId, language: 'fr' })).attacks.some(attack => attack.own));
});

/** Boss rangé dans la bibliothèque, posé, et son tour en cours. */
async function own(t, more = {}, options = {}) {
  const joined = await table(t), { gm, room } = joined;
  const { result } = await ok(gm, 'library:create', { type: 'boss', name: 'x', data: boss(more) });
  const { bossId, tokenId } = await ok(gm, 'boss:place', { key: 'own', modelId: result.id, x: 825, y: 825, ...options });
  await ok(gm, 'turn:roll_initiative', {});
  await ok(gm, 'turn:set', { id: tokenId });
  return { ...joined, modelId: result.id, bossId, tokenId, state: () => room.map.bosses[0], token: () => room.map.tokens.find(item => item.id === tokenId) };
}

test('un boss à vous se pose depuis la bibliothèque et traverse ses trois phases', async t => {
  const { gm, room, modelId, bossId, state, token } = await own(t), notes = [];
  gm.on('boss:event', note => notes.push(note));
  assert.deepEqual([token().name, token().maxHp, token().size, state().ac], ['La Reine des lames', 90, 90, 15]);
  await refused(gm, 'boss:announce', { bossId, attackId: 'own_2', aim: { x: 700, y: 825 } }, /phase 2/);
  await ok(gm, 'boss:hurt', { bossId, amount: 500 });
  assert.deepEqual([token().hp, state().phase], [60, 2]);
  await ok(gm, 'boss:announce', { bossId, attackId: 'own_2', aim: { x: 700, y: 825 } });
  await ok(gm, 'boss:hurt', { bossId, amount: 31 });
  assert.deepEqual([token().hp, state().phase, state().pending], [30, 3, null]);
  await ok(gm, 'map:undo', {});
  assert.deepEqual([token().hp, state().phase, state().pending?.attack], [60, 2, 'own_2']);
  await ok(gm, 'boss:hurt', { bossId, amount: 31 });
  await ok(gm, 'boss:hurt', { bossId, amount: 500 });
  assert.equal(token().hp, 0);
  await settle(gm);
  assert.deepEqual(notes.filter(note => note.type === 'phase').map(note => note.phase), [2, 3, 3]);
  // Le modèle change : le combat en cours garde sa copie.
  await ok(gm, 'library:update', { id: modelId, fields: { boss: boss({ name: 'Autre reine' }) } });
  assert.equal(state().own.name, 'La Reine des lames');
  assert.equal((await ok(gm, 'library:list')).result.entries.find(entry => entry.id === modelId).name, 'Autre reine');
  const saved = JSON.parse(JSON.stringify(room.map.bosses));
  assert.deepEqual(readBosses(saved), saved, 'une partie enregistrée le relit');
  assert.deepEqual(readBosses([{ ...saved[0], own: { name: 'cassé' } }]), []);
  await ok(gm, 'boss:end', { bossId });
  await ok(gm, 'library:delete', { id: modelId });
  await refused(gm, 'boss:place', { key: 'own', modelId, x: 100, y: 100 }, /bibliothèque/);
  await refused(gm, 'boss:place', { key: 'own', own: boss(), x: 100, y: 100 }, /bibliothèque/);
});

test('un boss à vous n’a qu’une phase s’il le faut, et combat dans une arène fournie', async t => {
  const single = { phases: 1, attacks: [{ ...boss().attacks[0], phases: [1] }] }, { gm, room, bossId, state, token, modelId } = await own(t, single);
  await ok(gm, 'boss:hurt', { bossId, amount: 500 });
  assert.deepEqual([token().hp, state().phase], [0, 1]);
  await refused(gm, 'boss:scene', { key: 'own', modelId, arena: '__proto__' }, /Arène/);
  await refused(gm, 'boss:scene', { key: 'own', modelId: 'rien', arena: 'basalte' }, /bibliothèque/);
  const { sceneId } = await ok(gm, 'boss:scene', { key: 'own', modelId, arena: 'brasecime' }), scene = room.scenes.find(item => item.id === sceneId);
  assert.equal(scene.bosses[0].own.name, 'La Reine des lames');
  assert.equal(scene.bosses[0].refuges.length, 12);
});

test('les joueurs voient le nom et l’animation d’une attaque annoncée, rien d’autre du boss', async t => {
  const { gm, ada, room, hero, bossId, state, token } = await own(t);
  const near = { x: token().x - 100, y: token().y };
  Object.assign(room.map.tokens.find(item => item.id === hero.id), near);
  await ok(gm, 'boss:hurt', { bossId, amount: 40 });
  await ok(gm, 'boss:announce', { bossId, attackId: 'own_2', aim: near });
  await settle(gm, ada);
  const adaId = room.characters.find(c => c.name === 'Ada').ownerId, viewers = [{ role: 'player', identityId: adaId }, { role: 'screen', identityId: 'x' }];
  const seen = [...viewers.map(viewer => projectMap(room, viewer).bosses[0]), maskSecrets(room.map).bosses[0]];
  assert.deepEqual(seen[0].pending.look, { name: 'Croix d’acier', act: 'golem_cross', shape: 'cross', type: 'slashing' });
  assert.deepEqual(seen[0].bars.length, 3);
  for (const text of [...seen.filter(Boolean).map(item => JSON.stringify(item)), JSON.stringify(ada.received)]) assert.doesNotMatch(text, /Riposte|Taille|"own":|\b3d6\b|"dc"|"ac":15/);
  assert.ok(state().pending);
});
