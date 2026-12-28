'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const Parts = require('../public/js/shared/spell-parts');
const ShareFiles = require('../public/js/shared/share-files');
const { MAX_LASTING, readLasting, lastingFor } = require('../src/rules/lastingSpells');
const { projectMap } = require('../src/security/projections');
const { ok, refused, table, settle } = require('./support/table');

const pause = () => new Promise(resolve => setTimeout(resolve, 720));
const of = (socket, event) => socket.received.filter(item => item.event === event).map(item => item.payload);
const onMap = socket => socket.view.state.map.spells;

test('« Reste sur la carte » : borné, réservé aux formes qui ont une place, gardé dans un fichier partagé', () => {
  assert.equal(Parts.readParts({}).rounds, 0);
  for (const form of Object.keys(Parts.FORMS)) assert.equal(Parts.readParts({ form, rounds: 5 }).rounds, Parts.LASTING.includes(form) ? 5 : 0, form);
  for (const rounds of [21, -1, 1.5, '3']) assert.equal(Parts.readParts({ form: 'dome', rounds }).rounds, 0);
  assert.equal(ShareFiles.readSpell(ShareFiles.packSpell({ name: 'Toile', form: 'square', rounds: 4 })).spell.rounds, 4);
});

test('une entrée illisible est écartée, le reste est ramené au connu', () => {
  const good = { id: 'a', form: 'dome', x: 10.4, y: 20, rounds: 3, seed: 5, by: { slot: 0 }, seenBy: ['x', 4], imageUrl: 'https://ailleurs.example/x.png', poison: 1 };
  const [spell, ...rest] = readLasting([good, good, null, { ...good, id: 'b', form: 'ray' }, { ...good, id: 'c', x: 'loin' }, { ...good, id: '../d' }]);
  assert.equal(rest.length, 0);
  assert.deepEqual([spell.x, spell.rounds, spell.seenBy, spell.imageUrl, spell.by, 'poison' in spell], [10, 3, ['x'], null, { slot: 0 }, false]);
  assert.deepEqual(readLasting('x'), []);
  assert.equal(readLasting(Array.from({ length: 30 }, (_, i) => ({ ...good, id: `s${i}` }))).length, MAX_LASTING);
});

test('ce que chacun sait d’un sort posé : jamais la place du lanceur, ni son orientation s’il était caché', () => {
  const [spell] = readLasting([{ id: 'a', name: 'Mur', form: 'wall', size: 4, x: 500, y: 300, angle: 1.234, seed: 3, rounds: 6, tokenId: 'lanceur', by: { npcId: 'liche' }, seenBy: ['ada'] }]);
  const all = { mine: false, witness: true, tokens: [], sees: () => true, near: [] };
  const seen = lastingFor(spell, all), stray = lastingFor(spell, { ...all, witness: false });
  assert.deepEqual([seen.angle, seen.name, 'rounds' in seen], [1.234, 'Mur', false]);
  assert.deepEqual([stray.name, stray.angle], [null, 3 * Math.PI / 4]);
  for (const view of [seen, stray]) assert.doesNotMatch(JSON.stringify(view), /lanceur|liche|seenBy|ada/);
  assert.equal(lastingFor({ ...spell, secret: true }, all).name, null);
  assert.equal(lastingFor(spell, { ...all, sees: () => false }), null);
  const mine = lastingFor(spell, { ...all, mine: true, sees: () => false });
  assert.deepEqual([mine.rounds, mine.mine, mine.unseen], [6, true, true]);
  // Pluie, vortex et nuage posés : vus dès qu'un point de leur disque l'est, comme un cercle.
  for (const form of ['rain', 'vortex', 'cloud', 'circle']) {
    const zone = { ...spell, form };
    assert.ok(lastingFor(zone, { ...all, sees: point => point.x > 590 }), form);
    assert.equal(lastingFor(zone, { ...all, sees: point => point.x > 602 }), null, form);
    assert.equal(lastingFor(zone, { ...all, sees: point => point.x > 580 && point.y > 380 }), null, `${form} : un coin du carré n’en fait pas partie`);
  }
  // Suivi d'un pion : le voir, ou rien.
  const aura = { ...spell, form: 'aura' };
  assert.equal(lastingFor(aura, all), null);
  const shown = lastingFor(aura, { ...all, tokens: [{ id: 'lanceur' }] });
  assert.deepEqual([shown.tokenId, 'x' in shown], ['lanceur', false]);
});

/** Table sans brouillard ni vision, avec un sort sur la fiche d'Ada. */
async function ready(t, spell, options) {
  const all = await table(t, options), { gm, ada, hero } = all, mine = { slot: hero.slot };
  await ok(gm, 'map:update_settings', { fogEnabled: false });
  await ok(gm, 'campaign:update_settings', { settings: { vision: false } });
  const { spellId } = await ok(ada, 'spell:save', { target: mine, spell });
  return { ...all, mine, cast: (to = { x: 400, y: 200 }, who = ada) => ok(who, 'spell:cast', { target: mine, spellId, to }) };
}

test('un joueur pose un sort et le retire ; ni un autre joueur ni un spectateur ne le peuvent ; le MJ diminue', async t => {
  const { gm, ada, bob, room, cast } = await ready(t, { name: 'Toile', form: 'square', matter: 'web', ending: 'bind', size: 4, rounds: 5 });
  const lives = JSON.stringify([room.map.tokens, room.map.zones, room.characters.map(c => c.hp)]);
  await cast();
  await settle(ada, bob, gm);
  assert.equal(of(bob, 'spell:cast')[0].stays, true);
  assert.equal('rounds' in of(bob, 'spell:cast')[0], false);
  const [placed] = room.map.spells, spellId = placed.id;
  assert.equal(JSON.stringify([room.map.tokens, room.map.zones, room.characters.map(c => c.hp)]), lives, 'aucune règle touchée');
  assert.deepEqual(onMap(ada).map(s => [s.id, s.name, s.rounds, s.mine]), [[spellId, 'Toile', 5, true]]);
  assert.deepEqual(onMap(bob).map(s => [s.id, s.name, s.rounds, s.mine]), [[spellId, 'Toile', undefined, undefined]]);
  assert.equal(JSON.stringify(bob.received).includes('seenBy'), false);

  await refused(bob, 'spell:end', { spellId });
  await refused(bob, 'spell:reduce', { spellId, rounds: 1 });
  await refused(ada, 'spell:reduce', { spellId, rounds: 1 });
  for (const change of [{ rounds: 6 }, { size: 5 }, { rounds: 0 }, { size: 1.5 }, { rounds: '2' }]) await refused(gm, 'spell:reduce', { spellId, ...change });
  await ok(gm, 'spell:reduce', { spellId, rounds: 3, size: 2 });
  assert.deepEqual([placed.rounds, placed.size], [3, 2]);
  await ok(gm, 'map:undo');
  assert.deepEqual([room.map.spells[0].rounds, room.map.spells[0].size], [5, 4]);

  await ok(ada, 'spell:end', { spellId });
  await settle(ada, bob, gm);
  assert.deepEqual([room.map.spells.length, onMap(bob).length], [0, 0]);
  assert.deepEqual(of(bob, 'spell:ended').map(e => e.id), [spellId]);
  await refused(ada, 'spell:end', { spellId });
  // Le MJ retire, puis annule.
  await pause();
  await cast();
  await ok(gm, 'spell:end', { spellId: room.map.spells[0].id });
  await ok(gm, 'map:undo');
  assert.equal(room.map.spells.length, 1);
});

test('le MJ déplace et pivote un sort posé : ses manches restent, et Ctrl + Z le ramène', async t => {
  const { gm, ada, bob, room, cast } = await ready(t, { name: 'Mur', form: 'wall', size: 4, rounds: 5 });
  await cast();
  const [spell] = room.map.spells, spellId = spell.id, start = structuredClone(spell), before = of(ada, 'spell:ended').length;
  for (const player of [ada, bob]) await refused(player, 'spell:move', { spellId, x: 500, y: 300 });
  for (const place of [{}, { x: 'loin', y: 3 }, { x: 5, y: NaN }, { x: 1e6, y: 3 }, { x: 5, y: 5, angle: 'nord' }, { x: 5, y: 5, angle: null }]) await refused(gm, 'spell:move', { spellId, ...place });
  await refused(gm, 'spell:move', { spellId: 'inconnu', x: 5, y: 5 });
  assert.deepEqual(room.map.spells[0], start);
  await ok(gm, 'spell:move', { spellId, x: 500.4, y: 300 });
  assert.deepEqual(room.map.spells[0], { ...start, x: 500, y: 300 });
  await ok(gm, 'spell:move', { spellId, x: 500, y: 300, angle: Math.PI * 2.5 });
  await settle(ada);
  const [moved] = room.map.spells;
  assert.ok(Math.abs(moved.angle - Math.PI / 2) < 1e-9);
  assert.equal(moved.rounds, 5);
  assert.deepEqual([onMap(ada)[0].x, onMap(ada)[0].angle, 'turned' in onMap(ada)[0], of(ada, 'spell:ended').length], [500, moved.angle, false, before]);
  assert.deepEqual(readLasting(JSON.parse(JSON.stringify([moved]))), [moved], 'le fichier garde tout');
  await ok(gm, 'map:undo');
  await ok(gm, 'map:undo');
  assert.deepEqual([room.map.spells[0].x, room.map.spells[0].y, room.map.spells[0].angle, Boolean(room.map.spells[0].turned)], [start.x, start.y, start.angle, false]);
});

test('une aura suit son pion : elle ne se déplace pas à la main', async t => {
  const { gm, room, cast } = await ready(t, { form: 'aura', rounds: 5 });
  await cast();
  await refused(gm, 'spell:move', { spellId: room.map.spells[0].id, x: 500, y: 300 });
});

test('les manches passent, puis la fin du combat efface ; huit sorts au plus', async t => {
  const { gm, ada, room, cast } = await ready(t, { form: 'dome', rounds: 2 });
  await cast();
  await settle(ada);
  assert.equal(room.map.spells[0].rounds, 2, 'hors combat, rien ne passe');
  await ok(gm, 'turn:roll_initiative');
  const round = async () => { const now = room.map.turnSystem.round; while (room.map.turnSystem.round === now) assert.equal('endedSpells' in (await ok(gm, 'turn:next')).result, false); };
  await round();
  assert.equal(room.map.spells[0].rounds, 1);
  await round();
  await settle(ada);
  assert.deepEqual([room.map.spells.length, of(ada, 'spell:ended').length, onMap(ada).length], [0, 1, 0]);
  // La fin de son tour ne dit pas à un joueur quels sorts se terminent.
  await pause();
  await cast();
  await ok(gm, 'turn:end_combat');
  await settle(ada);
  assert.deepEqual([room.map.spells.length, of(ada, 'spell:ended').length], [0, 2]);
  room.map.spells = readLasting(Array.from({ length: MAX_LASTING }, (_, i) => ({ id: `s${i}`, form: 'dome', x: 1, y: 1, rounds: 3 })));
  await pause();
  const before = of(ada, 'spell:cast').length;
  await refused(ada, 'spell:cast', { target: { slot: 0 }, spellId: room.characters.find(c => c.name === 'Ada').spells[0].id, to: { x: 400, y: 200 } });
  assert.equal(of(ada, 'spell:cast').length, before);
});

test('un sort qui suit un pion part avec lui, et revient si le MJ annule', async t => {
  const { gm, room, hero, cast } = await ready(t, { form: 'guardians', rounds: 9 });
  await cast(undefined);
  await ok(gm, 'map:remove_token', { tokenId: hero.id });
  assert.equal(room.map.spells.length, 0);
  await ok(gm, 'map:undo');
  assert.deepEqual([room.map.spells.length, room.map.tokens.some(token => token.id === hero.id)], [1, true]);
  const { scene } = await ok(gm, 'scene:create', { name: 'Ailleurs' }), left = room.map;
  await ok(gm, 'scene:switch', { sceneId: scene.id });
  assert.deepEqual([left.spells.length, room.map.id === left.id], [0, false]);
});

test('un PNJ caché, puis un joueur qui entre et sort de la vue : rien ne le trahit', async t => {
  const { gm, ada, bob, room, hero } = await table(t);
  const { npc } = await ok(gm, 'npc:save', { fields: { name: 'Liche' } });
  const { tokens: [lich] } = await ok(gm, 'npc:place', { npcId: npc.id, x: 330, y: 200 });
  const target = { npcId: npc.id };
  const { spellId } = await ok(gm, 'spell:save', { target, spell: { name: 'Mur du traître', form: 'wall', matter: 'shadow', size: 2, rounds: 9 } });
  await ok(gm, 'token:set_condition', { tokenId: lich.id, conditionId: 'invisible', duration: 5 });
  await ok(gm, 'spell:cast', { target, spellId, to: { x: 260, y: 230 } });
  await settle(ada, bob, gm);
  const [real] = room.map.spells, [shown] = onMap(ada);
  assert.deepEqual([shown.name, shown.x, shown.y], [null, 260, 230]);
  assert.notEqual(shown.angle, real.angle);
  assert.equal(shown.angle, of(ada, 'spell:cast').at(-1).angle, 'même orientation que pendant le lancer');
  assert.equal(onMap(bob).length, 0, 'Bob n’a pas de pion');
  assert.doesNotMatch(JSON.stringify(ada.received), /traître|"rounds"|seenBy/);
  // Le lanceur redevient visible : l'orientation donnée ne change pas après coup.
  await ok(gm, 'token:remove_condition', { tokenId: lich.id, conditionId: 'invisible' });
  await settle(ada);
  assert.equal(onMap(ada)[0].angle, shown.angle);
  assert.equal(gm.view.state.map.spells[0].name, 'Mur du traître');

  // Déplacé, il garde pour Ada son orientation neutre ; pivoté par le MJ, elle voit la vraie.
  await ok(gm, 'spell:move', { spellId: real.id, x: 270, y: 240 });
  await settle(ada);
  assert.deepEqual([onMap(ada)[0].x, onMap(ada)[0].angle], [270, shown.angle]);
  await ok(gm, 'spell:move', { spellId: real.id, x: 270, y: 240, angle: 0.5 });
  await settle(ada);
  assert.equal(onMap(ada)[0].angle, 0.5);
  assert.doesNotMatch(JSON.stringify(ada.received), /traître|turned|seenBy/);

  // Un mur ferme la vue : le sort disparaît de l'écran d'Ada, et sa fin ne lui est pas dite.
  await ok(gm, 'map:add_wall', { wall: { x1: 225, y1: 0, x2: 225, y2: 800, wallType: 'wall' } });
  await settle(ada);
  assert.equal(onMap(ada).length, 0);
  // Le MJ le ramène de son côté du mur, puis l'éloigne : il revient, puis s'efface sans annonce.
  await ok(gm, 'spell:move', { spellId: real.id, x: 120, y: 200 });
  await settle(ada);
  assert.equal(onMap(ada).length, 1);
  await ok(gm, 'spell:move', { spellId: real.id, x: 600, y: 200 });
  await settle(ada);
  assert.equal(onMap(ada).length, 0);
  await ok(gm, 'spell:end', { spellId: real.id });
  await settle(ada, gm);
  assert.deepEqual([of(ada, 'spell:ended').length, of(gm, 'spell:ended').length], [0, 1]);
  assert.ok(hero);
});

test('une aura posée disparaît des écrans quand son pion se cache', async t => {
  const { gm, ada, room } = await table(t);
  const { npc } = await ok(gm, 'npc:save', { fields: { name: 'Prêtre' } });
  const { tokens: [priest] } = await ok(gm, 'npc:place', { npcId: npc.id, x: 330, y: 200 }), target = { npcId: npc.id };
  const { spellId } = await ok(gm, 'spell:save', { target, spell: { form: 'aura', rounds: 4 } });
  await ok(gm, 'spell:cast', { target, spellId });
  await settle(ada);
  assert.deepEqual(onMap(ada).map(s => s.tokenId), [priest.id]);
  await ok(gm, 'token:set_condition', { tokenId: priest.id, conditionId: 'invisible', duration: 5 });
  await settle(ada);
  assert.deepEqual([onMap(ada).length, room.map.spells.length], [0, 1]);
  assert.equal(projectMap(room, { role: 'screen' }).spells.length, 0);
});

test('un sort posé suit la sauvegarde ; une scène copiée n’en a pas', async t => {
  const { app, gm, room, cast } = await ready(t, { name: 'Globe', form: 'dome', rounds: 7 });
  await cast();
  const game = app.services.tools.gameOf(room);
  assert.equal(game.scenes.find(s => s.id === room.map.id).spells[0].rounds, 7);
  game.scenes[0].spells.push({ id: 'faux', form: '__proto__', x: 0, y: 0 });
  await app.services.tools.applyGame(room, game);
  assert.deepEqual(room.map.spells.map(s => s.name), ['Globe']);
  await ok(gm, 'scene:duplicate', { sceneId: room.map.id });
  assert.deepEqual(room.scenes.map(s => s.spells.length).sort(), [0, 1]);
});
