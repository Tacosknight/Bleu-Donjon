'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const sharp = require('sharp');
const Parts = require('../public/js/shared/spell-parts');
const ShareFiles = require('../public/js/shared/share-files');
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
  assert.deepEqual(Parts.readParts({}), { form: 'circle', matter: 'none', ending: 'none', color: null, size: 3, duration: 2, rounds: 0 });
  assert.deepEqual(Parts.readParts({ form: 'constructor', matter: 'fire', ending: 4, color: 'red', size: 99, duration: 1.5 }), { form: 'circle', matter: 'fire', ending: 'none', color: null, size: 3, duration: 2, rounds: 0 });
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
  const { id, seed, ...rest } = shown; // tirés au hasard : ils peuvent contenir « 330 »
  assert.equal(JSON.stringify(shown).includes(lich.id) || JSON.stringify(rest).includes('330'), false);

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

test('chaîne : un saut ne se montre que si ses deux bouts sont vus, sans compter les cibles cachées', () => {
  const spot = x => ({ x, y: 0 }), chain = (...xs) => ({ id: 'x', seed: 5, form: 'chain', ending: 'bless', name: 'Lien', tokenId: 't', from: spot(0), to: spot(xs[0]), more: xs.slice(1).map(spot) });
  const all = { seesCaster: true, sees: () => true }, near = { seesCaster: true, sees: point => point.x < 500 };
  assert.deepEqual(castFor(chain(100, 200), all).more, [spot(200)]);
  assert.equal('loose' in castFor(chain(100, 200), all), false);
  // Une ou deux cibles cachées au milieu donnent le même message ; à la fin, rien ne les annonce.
  assert.deepEqual(castFor(chain(100, 900, 200), near), castFor(chain(100, 900, 950, 200), near));
  assert.deepEqual(castFor(chain(100, 900, 200), near).more, [null, spot(200)]);
  assert.deepEqual(castFor(chain(100, 900, 950), near).more, []);
  const first = castFor(chain(900, 100, 200), near);
  assert.deepEqual([first.to, first.more, first.loose], [spot(100), [spot(200)], true]);
  const none = castFor(chain(900, 950), near);
  assert.deepEqual([none.to, none.more, none.ending], [null, [], 'none']);
  // Lanceur caché : ni sa place, ni son pion, ni son nom.
  const hidden = castFor(chain(900, 100), { ...near, seesCaster: false });
  assert.deepEqual([hidden.from, hidden.to, 'tokenId' in hidden, 'name' in hidden, 'loose' in hidden], [null, spot(100), false, false, false]);
  assert.equal(JSON.stringify(hidden).includes('900'), false);
  assert.equal(castFor(chain(900, 950), { ...near, seesCaster: false }), null);
});

test('nouvelles formes : lanceur caché et cible cachée restent secrets', () => {
  const cast = form => ({ id: 'x', seed: 5, form, ending: 'pull', name: 'N', tokenId: 't', from: { x: 7, y: 7 }, to: { x: 900, y: 0 } });
  for (const form of ['dome', 'sky', 'weapon', 'square']) {
    assert.equal(castFor(cast(form), { seesCaster: true, sees: () => false }).to, null, form);
    const hidden = castFor(cast(form), { seesCaster: false, sees: () => true });
    assert.deepEqual([hidden.from, 'tokenId' in hidden], [null, false], form);
  }
  const cut = castFor(cast('volley'), { seesCaster: true, sees: point => point.x < 400 });
  assert.ok(cut.to.x < 400 && cut.to.x > 300);
  // Lancé sur soi par un pion caché mais dans un lieu visible : rien, l'effet dirait où il est.
  for (const form of ['guardians', 'aura', 'self']) assert.equal(castFor({ ...cast(form), to: { x: 7, y: 7 } }, { seesCaster: false, sees: () => true }), null, form);
});

test('chaque brique a sa famille ; les vingt modèles sont valides et leurs noms viennent du SRD', () => {
  for (const [kind, all] of [['form', Parts.FORMS], ['matter', Parts.MATTERS], ['ending', Parts.ENDINGS]]) {
    const listed = Parts.FAMILIES[kind].flatMap(([, keys]) => keys);
    assert.deepEqual([...listed].sort(), Object.keys(all).filter(key => key !== 'none').sort(), kind);
  }
  const presets = Parts.PRESETS.flatMap(([, spells]) => spells), names = new Set(require('../src/data/srd/fr.json').spells.map(spell => spell.name));
  assert.equal(presets.length, 20);
  for (const { name, en, ...parts } of presets) {
    assert.deepEqual(Parts.readParts(parts), parts, name);
    assert.ok(names.has(name), name);
  }
});

test('le serveur borne les cibles d’une chaîne et ignore celles des autres sorts', async t => {
  const { gm, ada, bob, hero } = await table(t), mine = { slot: hero.slot };
  await ok(gm, 'map:update_settings', { fogEnabled: false });
  await ok(gm, 'campaign:update_settings', { settings: { vision: false } });
  const { spellId } = await ok(ada, 'spell:save', { target: mine, spell: { form: 'chain', matter: 'lightning' } });
  const to = { x: 300, y: 200 }, spot = { x: 350.4, y: 200, hp: 0 };
  for (const more of [[spot, spot, spot, spot], [null], [{ x: 'a', y: 0 }], [{ x: 1e9, y: 0 }], 'x', { length: 1 }]) await refused(ada, 'spell:cast', { target: mine, spellId, to, more });
  await ok(ada, 'spell:cast', { target: mine, spellId, to, more: [spot, spot, spot] });
  await settle(bob);
  assert.deepEqual(casts(bob)[0].more, Array(3).fill({ x: 350, y: 200 }));
  await ok(ada, 'spell:save', { target: mine, spell: { id: spellId, form: 'dome' } });
  await pause();
  await ok(ada, 'spell:cast', { target: mine, spellId, to, more: [spot] });
  await settle(bob);
  assert.equal('more' in casts(bob).at(-1), false);
});

test('briques de la v2.15 : acceptées, rangées dans une famille, gardées dans un fichier partagé', () => {
  const added = { form: ['rain', 'vortex', 'crescent', 'tether', 'cloud'], matter: ['tentacles', 'insects', 'crystal', 'sand', 'mist', 'music', 'metal'], ending: ['freeze', 'petrify', 'sleep', 'dazzle', 'corrupt', 'slash'] };
  for (const [part, keys] of Object.entries(added)) for (const key of keys) {
    assert.equal(Parts.readParts({ [part]: key })[part], key);
    assert.equal(ShareFiles.readSpell(ShareFiles.packSpell({ ...Parts.NEUTRAL, name: 'Essai', [part]: key })).spell[part], key);
    assert.equal(readSpells([{ id: 'a', [part]: key }])[0][part], key);
  }
  for (const [part, all] of [['form', Parts.FORMS], ['matter', Parts.MATTERS], ['ending', Parts.ENDINGS]]) {
    const filed = Parts.FAMILIES[part].flatMap(([, keys]) => keys);
    assert.deepEqual(filed.toSorted(), Object.keys(all).filter(key => key !== 'none').toSorted(), part);
  }
  assert.equal(Object.keys(Parts.FORMS).length * Object.keys(Parts.MATTERS).length * Object.keys(Parts.ENDINGS).length, 9500);
  assert.deepEqual(['rain', 'vortex', 'cloud', 'crescent', 'tether'].map(form => Parts.readParts({ form, rounds: 4 }).rounds), [4, 4, 4, 0, 0]);
});

test('Lien et Croissant : ni bout caché, ni direction, ni trajet hors de vue', () => {
  const cast = form => ({ id: 'a', seed: 11, form, matter: 'none', ending: 'bind', imageUrl: '/x', name: 'Nom', tokenId: 'lanceur', from: { x: 100, y: 100 }, to: { x: 900, y: 100 } });
  const left = point => point.x < 400;
  // Cible cachée : le lien ne montre que l'incantation, pas même jusqu'au dernier point vu.
  const tether = castFor(cast('tether'), { seesCaster: true, sees: left });
  assert.deepEqual([tether.to, tether.ending, tether.imageUrl], [null, 'none', null]);
  const crescent = castFor(cast('crescent'), { seesCaster: true, sees: left });
  assert.ok(crescent.to.x < 400 && crescent.ending === 'none');
  for (const form of ['tether', 'crescent', 'rain', 'vortex', 'cloud']) {
    const hidden = castFor(cast(form), { seesCaster: false, sees: () => true });
    assert.deepEqual([hidden.from, 'tokenId' in hidden, 'name' in hidden], [null, false, false], form);
    assert.equal(hidden.angle, castFor({ ...cast(form), from: { x: 900, y: 990 } }, { seesCaster: false, sees: () => true }).angle, form);
    assert.equal(castFor(cast(form), { seesCaster: false, sees: () => false }), null, form);
    if (form !== 'crescent') assert.equal(castFor(cast(form), { seesCaster: true, sees: left }).to, null, form);
  }
});

test('la fiche docs/SORTS.md nomme chaque brique et chaque modèle', () => {
  const page = require('node:fs').readFileSync(require('node:path').join(__dirname, '../docs/SORTS.md'), 'utf8');
  for (const all of [Parts.FORMS, Parts.MATTERS, Parts.ENDINGS]) for (const [key, value] of Object.entries(all)) if (key !== 'none') assert.ok(page.includes(`- ${value.name || value} (\`${key}\`) :`), key);
  for (const { name } of Parts.PRESETS.flatMap(([, spells]) => spells)) assert.ok(page.includes(`- ${name} : `), name);
});

test('les deux README annoncent le bon nombre de sorts, et nomment chaque brique', () => {
  const read = name => require('node:fs').readFileSync(require('node:path').join(__dirname, '..', name), 'utf8');
  const counts = [Parts.FORMS, Parts.MATTERS, Parts.ENDINGS].map(all => Object.keys(all).length), total = counts.reduce((a, b) => a * b);
  const lasting = Parts.LASTING.length, choices = ([min, max]) => max - min + 1;
  const variants = (counts[0] - lasting + lasting * choices(Parts.ROUNDS)) * counts[1] * counts[2] * choices(Parts.SIZE) * choices(Parts.DURATION);
  for (const [name, comma, point, language] of [['README.md', ' ', ',', 'fr'], ['README.en.md', ',', '.', 'en']]) {
    const page = read(name);
    assert.ok(page.includes(`<h2>${String(total).replace(/(\d)(\d{3})$/, `$1${comma}$2`)}</h2>`), `${name} : ${total}`);
    for (const count of counts) assert.ok(page.includes(`<h2>${count}</h2>`), `${name} : ${count}`);
    assert.ok(page.includes(`${(Math.round(variants / 1e5) / 10).toString().replace('.', point)} million`), `${name} : ${variants}`);
    if (language === 'fr') for (const all of [Parts.FORMS, Parts.MATTERS, Parts.ENDINGS]) for (const [key, value] of Object.entries(all)) if (key !== 'none') assert.ok(page.includes(value.name || value), value.name || value);
  }
});
