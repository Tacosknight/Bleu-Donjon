'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const sharp = require('sharp');
const Parts = require('../public/js/shared/spell-parts');
const { readSpells, castFor } = require('../src/rules/spells');
const { call, ok, refused, table, settle } = require('./support/table');

const casts = socket => socket.received.filter(item => item.event === 'spell:cast').map(item => item.payload);
const pause = () => new Promise(resolve => setTimeout(resolve, 720));
async function upload(socket) {
  const form = new FormData();
  form.append('file', new Blob([await sharp({ create: { width: 20, height: 20, channels: 3, background: { r: Math.floor(Math.random() * 255), g: 3, b: 9 } } }).png().toBuffer()], { type: 'image/png' }), 'sort.png');
  const response = await fetch(`${socket.url}/api/upload?roomId=table`, { method: 'POST', headers: { Cookie: socket.cookie }, body: form });
  return response.json();
}
const wav = () => { const data = Buffer.alloc(844, 128); data.write('RIFF', 0); data.writeUInt32LE(836, 4); data.write('WAVEfmt ', 8); data.writeUInt32LE(16, 16); data.writeUInt16LE(1, 20); data.writeUInt16LE(1, 22); data.writeUInt32LE(8000, 24); data.writeUInt32LE(8000, 28); data.writeUInt16LE(1, 32); data.writeUInt16LE(8, 34); data.write('data', 36); data.writeUInt32LE(800, 40); return data; };

test('un sort sans réglage est un cercle de runes neutre ; une valeur étrangère est ramenée au connu', () => {
  assert.deepEqual(Parts.readParts({}), { form: 'circle', matter: 'none', ending: 'none', color: null, size: 3, duration: 2 });
  assert.deepEqual(Parts.readParts({ form: 'constructor', matter: 'fire', ending: 4, color: 'red', size: 99, duration: 1.5 }), { form: 'circle', matter: 'fire', ending: 'none', color: null, size: 3, duration: 2 });
  const kept = readSpells([{ id: 'a', name: '  Trait   de feu ', form: 'ray', soundId: '../x', imageUrl: 'https://ailleurs.example/x.png' }, { id: 'a' }, null, 7]);
  assert.equal(kept.length, 1);
  assert.equal(kept[0].name, 'Trait de feu');
  assert.equal(kept[0].imageUrl, null);
  assert.equal(kept[0].soundId, null);
  assert.equal(readSpells(Array.from({ length: 60 }, () => ({}))).length, Parts.MAX_SPELLS);
  assert.equal(Parts.colorsOf({ matter: 'fire', color: '#000000' })[1], '#b3b3b3');
});

test('ce que chacun voit d’un lancer : ni lanceur caché, ni cible hors de vue', () => {
  const cast = { id: 'x', seed: 5, form: 'ray', ending: 'explosion', imageUrl: 'image', name: 'Rayon', tokenId: 't', from: { x: 0, y: 0 }, to: { x: 1000, y: 0 } };
  const left = point => point.x <= 400;
  assert.equal(castFor(cast, { seesCaster: true, sees: () => true }), cast);
  assert.equal(castFor(cast, { seesCaster: false, sees: () => false }), null);
  const cut = castFor(cast, { seesCaster: true, sees: left });
  assert.deepEqual([cut.to.x <= 400 && cut.to.x > 300, cut.ending, cut.imageUrl], [true, 'none', null]);
  assert.equal(castFor({ ...cast, form: 'teleport' }, { seesCaster: true, sees: left }).to, null);
  const hidden = castFor(cast, { seesCaster: false, sees: () => true });
  assert.equal(hidden.from, null);
  assert.equal('tokenId' in hidden || 'name' in hidden, false);
  // L'orientation tirée au sort ne dépend pas de la place du lanceur.
  assert.equal(hidden.angle, castFor({ ...cast, from: { x: 70, y: 900 } }, { seesCaster: false, sees: () => true }).angle);
});

test('un joueur compose, lance et retire un sort de sa fiche ; la partie ne change pas', async t => {
  const { gm, ada, bob, room, hero } = await table(t);
  const mine = { slot: hero.slot }, his = { slot: room.characters.find(c => c.name === 'Bob').slot };
  const { spellId } = await ok(ada, 'spell:save', { target: mine, spell: { name: 'Boule de feu', form: 'projectile', matter: 'fire', ending: 'explosion', size: 4, duration: 3, color: '#ff8800' } });
  await settle(ada, bob, gm);
  assert.equal(ada.view.state.characters.find(c => c.slot === hero.slot).spells[0].name, 'Boule de feu');
  assert.equal(bob.view.state.characters.find(c => c.slot === hero.slot).spells, undefined, 'fiche privée');
  await refused(ada, 'spell:save', { target: his, spell: {} });
  await refused(bob, 'spell:cast', { target: mine, spellId, to: { x: 300, y: 200 } });
  await refused(ada, 'spell:cast', { target: mine, spellId, to: { x: 'a', y: 0 } });

  await ok(gm, 'map:update_settings', { fogEnabled: false });
  await ok(gm, 'campaign:update_settings', { settings: { vision: false } });
  const before = JSON.stringify(room.map);
  await ok(ada, 'spell:cast', { target: mine, spellId, to: { x: 512.4, y: 200 }, damage: 40, ending: 'summon' });
  await settle(ada, bob, gm);
  assert.equal(JSON.stringify(room.map), before, 'aucun effet sur la carte, les PV ou les états');
  const [seen] = casts(bob);
  assert.deepEqual([seen.form, seen.ending, seen.name, seen.tokenId, seen.to, seen.from], ['projectile', 'explosion', 'Boule de feu', hero.id, { x: 512, y: 200 }, { x: 200, y: 200 }]);
  assert.equal(casts(ada)[0].seed, seen.seed, 'même graine sur tous les écrans');
  await refused(ada, 'spell:cast', { target: mine, spellId, to: { x: 300, y: 200 } }); // trop vite

  // Modifié sans tout renvoyer, puis coupé par le MJ, qui garde la main.
  await ok(ada, 'spell:save', { target: mine, spell: { id: spellId, form: 'aura' } });
  assert.deepEqual([room.characters.find(c => c.slot === hero.slot).spells[0].form, room.characters.find(c => c.slot === hero.slot).spells[0].size], ['aura', 4]);
  await ok(gm, 'campaign:update_settings', { settings: { spells: false } });
  await pause();
  await refused(ada, 'spell:cast', { target: mine, spellId });
  await ok(gm, 'spell:cast', { target: mine, spellId });
  await ok(ada, 'spell:delete', { target: mine, spellId });
  await refused(ada, 'spell:delete', { target: mine, spellId });
  await refused(ada, 'spell:save', { target: mine, spell: { id: spellId } });
});

test('un lanceur caché et une cible hors de vue ne se devinent pas ; un PNJ garde le nom de son sort', async t => {
  const { gm, ada, bob, room, hero } = await table(t);
  const { npc } = await ok(gm, 'npc:save', { fields: { name: 'Liche' } });
  const { tokens: [lich] } = await ok(gm, 'npc:place', { npcId: npc.id, x: 330, y: 200 });
  const { spellId } = await ok(gm, 'spell:save', { target: { npcId: npc.id }, spell: { name: 'Piège du traître', form: 'ray', matter: 'shadow' } });
  await ok(gm, 'spell:cast', { target: { npcId: npc.id }, spellId, to: { x: 260, y: 200 } });
  await settle(ada, bob, gm);
  assert.equal(casts(ada)[0].name, null);
  assert.deepEqual(casts(ada)[0].from, { x: 330, y: 200 });
  assert.equal(casts(bob).length, 0, 'Bob n’a pas de pion : il ne voit rien');
  assert.equal(JSON.stringify(ada.received).includes('traître'), false);

  await ok(gm, 'token:set_condition', { tokenId: lich.id, conditionId: 'invisible', duration: 5 });
  await pause();
  await ok(gm, 'spell:cast', { target: { npcId: npc.id }, spellId, to: { x: 300, y: 200 } });
  await settle(ada, gm);
  const shown = casts(ada).at(-1);
  assert.equal(shown.from, null);
  assert.equal(JSON.stringify(shown).includes(lich.id) || JSON.stringify(shown).includes('330'), false);

  // Ada vise très loin, au-delà d'un mur : la cible exacte reste chez elle et chez le MJ.
  await ok(gm, 'map:add_wall', { wall: { x1: 500, y1: 0, x2: 500, y2: 800, wallType: 'wall' } });
  const mine = { slot: hero.slot }, { spellId: ray } = await ok(ada, 'spell:save', { target: mine, spell: { form: 'ray', ending: 'mark' } });
  await ok(ada, 'spell:cast', { target: mine, spellId: ray, to: { x: 900, y: 200 } });
  await settle(ada, gm);
  assert.ok(casts(ada).at(-1).to.x < 500);
  assert.equal(casts(gm).at(-1).to.x, 900);
  assert.equal(room.map.tokens.length, 2);
});

test('image et son : le son vient du MJ, et ne se lit qu’une fois lancé', async t => {
  const { gm, ada, bob, room, hero } = await table(t);
  const mine = { slot: hero.slot };
  await ok(gm, 'campaign:update_settings', { settings: { vision: false } });
  const form = new FormData();
  form.append('file', new Blob([wav()], { type: 'audio/wav' }), 'a.wav');
  const { soundId } = await (await fetch(`${gm.url}/api/sounds?roomId=table&name=Tonnerre%20secret&kind=effect&duration=1`, { method: 'POST', headers: { Cookie: gm.cookie }, body: form })).json();
  assert.ok(soundId);
  const { url } = await upload(ada), { url: secret } = await upload(gm);
  await refused(ada, 'spell:save', { target: mine, spell: { imageUrl: secret } });
  const { spellId } = await ok(ada, 'spell:save', { target: mine, spell: { name: 'Orage', imageUrl: url, soundId } });
  assert.equal(room.characters.find(c => c.slot === hero.slot).spells[0].soundId, null, 'un joueur ne choisit pas de son');
  await ok(gm, 'spell:save', { target: mine, spell: { id: spellId, soundId } });
  await ok(ada, 'spell:save', { target: mine, spell: { id: spellId, name: 'Orage noir' } });
  await settle(ada);
  const [spell] = ada.view.state.characters.find(c => c.slot === hero.slot).spells;
  assert.deepEqual([spell.hasSound, 'soundId' in spell], [true, false]);
  assert.deepEqual(ada.received.filter(item => JSON.stringify(item).includes(soundId)).map(item => item.event), []);
  const read = (socket, address) => fetch(`${socket.url}${address}`, { headers: { Cookie: socket.cookie } }).then(r => r.status);
  assert.equal(await read(bob, url), 404);
  await ok(ada, 'spell:cast', { target: mine, spellId, to: { x: 300, y: 300 } });
  await settle(bob);
  const seen = casts(bob)[0];
  assert.equal(await read(bob, seen.imageUrl), 200);
  assert.equal(await read(bob, seen.sound.url), 200);
  assert.equal(JSON.stringify(seen).includes('Tonnerre'), false);
  // Son réservé à l'écran de table : les joueurs ne le reçoivent pas.
  await ok(gm, 'sound:configure', { output: 'screen' });
  await pause();
  await ok(ada, 'spell:cast', { target: mine, spellId, to: { x: 300, y: 300 } });
  await settle(bob);
  assert.equal(casts(bob).at(-1).sound, undefined);
});

test('un sort suit la campagne : point de sauvegarde, archive, PNJ copié ; l’écran de table le voit', async t => {
  const { app, gm, ada, room, hero } = await table(t), mine = { slot: hero.slot };
  await ok(ada, 'spell:save', { target: mine, spell: { name: 'Lierre', form: 'wall', matter: 'brambles' } });
  const { npc } = await ok(gm, 'npc:save', { fields: { name: 'Druide' } });
  await ok(gm, 'spell:save', { target: { npcId: npc.id }, spell: { name: 'Racines', form: 'cone', matter: 'brambles' } });
  await ok(gm, 'npc:duplicate', { npcId: npc.id });
  assert.equal(room.sheets.npcs[1].spells[0].name, 'Racines');
  const game = app.services.tools.gameOf(room);
  assert.equal(game.characters.find(c => c.name === 'Ada').spells[0].matter, 'brambles');
  game.characters.find(c => c.name === 'Ada').spells.push({ id: 'faux', form: '__proto__' });
  const { result } = await call(gm, 'room:snapshot:create', { name: 'Avant' }).then(r => ({ result: r }));
  assert.equal(result.success, true, result.error);
  await app.services.tools.applyGame(room, game);
  assert.deepEqual(room.characters.find(c => c.name === 'Ada').spells.map(spell => spell.form), ['wall', 'circle']);
  // Le MJ peut annuler la suppression d'un sort.
  const spellId = room.sheets.npcs[0].spells[0].id;
  await ok(gm, 'spell:delete', { target: { npcId: npc.id }, spellId });
  await ok(gm, 'map:undo');
  assert.equal(room.sheets.npcs[0].spells[0].name, 'Racines');
});
