'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { MAX_FORMS, readForm, storedForm, absorb, plain, normalizeTokens } = require('../src/rules/forms');
const { normalizeHeroSheet } = require('../src/state/sheets');
const { projectMap } = require('../src/security/projections');
const { maskSecrets } = require('../src/security/discreet');
const { ok, call, refused, table, settle } = require('./support/table');

const BEAR = { name: 'Ours', icon: 'paw', color: '#7c4a1e', size: 80, maxHp: 34 };
const LOOK = ['name', 'icon', 'color', 'imageUrl', 'size', 'x', 'y'];
const lookOf = token => Object.fromEntries(LOOK.map(key => [key, token[key]]));
const image = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', picture = `/api/assets/${image}?roomId=table`;

test('une forme est bornée ; un PV de trop, une image d’ailleurs ou un nom vide sont refusés', () => {
  const form = readForm({ ...BEAR, poison: 1 });
  assert.deepEqual([form.hp, form.maxHp, form.imageUrl, 'poison' in form], [34, 34, null, false]);
  assert.equal(readForm({ name: 'Brume', size: 40 }).maxHp, 0);
  for (const bad of [{ name: ' ' }, { name: 'x'.repeat(61) }, { size: 19 }, { size: 401 }, { size: '40' }, { maxHp: -1 }, { maxHp: 10000 }, { hp: 35 }, { color: 'red' }, { icon: 'x'.repeat(17) }, { imageUrl: 'https://ailleurs.example/x.png' }]) assert.throws(() => readForm({ ...BEAR, ...bad }), undefined, JSON.stringify(bad));
  assert.equal(storedForm({ name: 'Ours' }), null);
  assert.equal(storedForm({ ...BEAR, id: '../x' }).id.length, 36);
});

test('les PV de forme encaissent d’abord ; le surplus passe, et à 0 la forme tombe', () => {
  const bearer = { form: readForm({ ...BEAR, maxHp: 10 }) };
  assert.equal(absorb(bearer, 4), 0);
  assert.equal(bearer.form.hp, 6);
  assert.equal(absorb(bearer, 9), 3);
  assert.equal(bearer.form, undefined);
  assert.equal(absorb(bearer, 9), 9);
  const exact = { form: readForm({ ...BEAR, maxHp: 10 }) };
  assert.deepEqual([absorb(exact, 10), exact.form], [0, undefined]);
  const look = { form: readForm({ name: 'Brume', size: 40 }) };
  assert.equal(absorb(look, 5), 5, 'une apparence seule n’encaisse rien');
  assert.ok(look.form);
});

test('archive importée : les formes d’un héros sont relues, les illisibles écartées', () => {
  const hero = normalizeHeroSheet({ slot: 0, form: { ...BEAR, hp: 5, poison: 1 }, forms: [{ ...BEAR, id: 'ours' }, { name: 'x' }, null] }, []);
  assert.deepEqual([hero.form.hp, 'poison' in hero.form, hero.forms.map(form => form.id)], [5, false, ['ours']]);
  assert.ok(!('form' in normalizeHeroSheet({ slot: 0, form: 'ours' }, [])));
});

test('une sauvegarde abîmée ne laisse pas un pion bloqué dans sa forme', () => {
  const before = { name: 'Baron', size: 40, color: '#111111' };
  const tokens = [{ id: 'a', name: 'Ours', size: 80, icon: 'paw', form: { poison: 1 }, before }, { id: 'b', name: 'Ours', size: 80, form: readForm(BEAR) }, { id: 'c', name: 'Rat', size: 40 }];
  normalizeTokens(tokens);
  assert.deepEqual(tokens[0], { id: 'a', ...before });
  assert.deepEqual([tokens[1].form, tokens[2]], [undefined, { id: 'c', name: 'Rat', size: 40 }]);
  assert.deepEqual(plain({ id: 'd', name: 'Ours', size: 80, form: {}, before: { ...before, from: { x: 1, y: 2 } } }), { id: 'd', ...before });
});

/** Table éclairée, avec un baron que tous voient. */
async function ready(t, fields = {}) {
  const all = await table(t), { gm, room } = all;
  room.assets = { [image]: { id: image, size: 1, createdAt: new Date().toISOString() } };
  await ok(gm, 'map:update_settings', { fogEnabled: false });
  await ok(gm, 'campaign:update_settings', { settings: { vision: false } });
  const { token } = await ok(gm, 'map:add_token', { token: { type: 'monster', name: 'Baron Vil', x: 420, y: 420, hp: 20, maxHp: 20, size: 40, ...fields } });
  const find = id => room.map.tokens.find(item => item.id === id);
  return { ...all, baron: () => find(token.id), heroToken: () => find(all.hero.id), heroOf: () => room.characters.find(c => c.slot === all.hero.slot), target: { tokenId: token.id }, mine: { slot: all.hero.slot } };
}

test('créature : elle prend la forme, puis retrouve exactement son apparence, sa place et ses PV', async t => {
  const { gm, baron, target } = await ready(t), before = structuredClone(baron());
  await ok(gm, 'form:take', { target, form: { ...BEAR, imageUrl: picture } });
  assert.deepEqual([baron().name, baron().size, baron().imageUrl, baron().hp, baron().form.hp], ['Ours (Baron Vil)', 80, picture, 20, 34]);
  await ok(gm, 'form:take', { target, form: { ...BEAR, name: 'Rat', size: 40 } });
  assert.equal(baron().name, 'Rat (Baron Vil)', 'une forme en remplace une autre, sans s’empiler');
  await ok(gm, 'form:leave', { target });
  assert.deepEqual(baron(), before);
  await refused(gm, 'form:leave', { target });
  await ok(gm, 'map:undo');
  assert.equal(baron().name, 'Rat (Baron Vil)');
  await ok(gm, 'map:undo');
  await ok(gm, 'map:undo');
  assert.deepEqual(baron(), before);
});

test('les cinq chemins de dégâts passent par la forme ; un soin ne la touche pas', async t => {
  const { gm, app, room, baron, heroToken, heroOf, target, mine } = await ready(t), manager = app.services.roomManager;
  room.map.traps.push({ id: 'trap', name: 'Fosse', x: 0, y: 0, damage: 12 });
  room.map.zones.push({ id: 'zone', type: 'hazard', name: 'Feu', x: 0, y: 0, w: 1, h: 1, effect: { damage: 12 } });
  const hero = heroOf(), full = (hero.hp = hero.maxHp = 30);
  const hits = {
    'map:adjust_hp': () => ok(gm, 'map:adjust_hp', { ...target, change: -12 }), 'group:adjust_hp': () => ok(gm, 'group:adjust_hp', { tokenIds: [target.tokenId], change: -12 }),
    piège: () => manager.triggerTrap('table', 'trap', target.tokenId), zone: () => manager.applyHazardZone('table', 'zone', target.tokenId)
  };
  for (const [name, hit] of Object.entries(hits)) {
    baron().hp = 20;
    await ok(gm, 'form:take', { target, form: { ...BEAR, maxHp: 15 } });
    await hit();
    assert.deepEqual([baron().form.hp, baron().hp], [3, 20], name);
    await hit();
    assert.deepEqual([baron().form, baron().name, baron().hp, baron().size], [undefined, 'Baron Vil', 11, 40], name);
  }
  const onHero = {
    fiche: () => ok(gm, 'char:update_vitals', { ...mine, hpChange: -12 }), groupe: () => ok(gm, 'group:adjust_hp', { tokenIds: [heroToken().id], change: -12 }),
    piège: () => manager.triggerTrap('table', 'trap', heroToken().id), zone: () => manager.applyHazardZone('table', 'zone', heroToken().id)
  };
  for (const [name, hit] of Object.entries(onHero)) {
    hero.hp = full;
    await ok(gm, 'form:take', { target: mine, form: { ...BEAR, maxHp: 15 } });
    await hit();
    assert.deepEqual([hero.form.hp, heroToken().form.hp, hero.hp], [3, 3, full], name);
    await hit();
    assert.deepEqual([hero.form, heroToken().form, heroToken().name, hero.hp, heroToken().hp], [undefined, undefined, 'Ada', full - 9, full - 9], name);
  }
  await ok(gm, 'form:take', { target: mine, form: BEAR });
  await ok(gm, 'char:update_vitals', { ...mine, hpChange: 4 });
  assert.deepEqual([hero.hp, hero.form.hp], [full - 5, 34]);
  await ok(gm, 'form:hp', { target: mine, hp: 7 });
  assert.equal(heroToken().form.hp, 7);
  await refused(gm, 'form:hp', { target: mine, hp: 35 });
  await ok(gm, 'form:hp', { target: mine, hp: 0 });
  assert.equal(heroToken().name, 'Ada');
  await ok(gm, 'map:undo');
  assert.deepEqual([hero.form.hp, heroToken().name], [7, 'Ours (Ada)']);
});

test('héros : la forme le suit de scène en scène, dans le tour, et survit à une sauvegarde', async t => {
  const { gm, app, room, heroToken, heroOf, mine } = await ready(t), manager = app.services.roomManager;
  await ok(gm, 'map:update_token', { tokenId: heroToken().id, fields: { imageUrl: picture, size: 50 } });
  await ok(gm, 'form:take', { target: mine, form: BEAR });
  await ok(gm, 'turn:roll_initiative');
  assert.ok(room.map.turnSystem.turnOrder.some(entry => entry.name === 'Ours (Ada)'));
  heroOf().name = 'Ada la Vive';
  manager.getMapState('table');
  assert.equal(heroToken().name, 'Ours (Ada la Vive)');
  const { scene } = await ok(gm, 'scene:create', { name: 'Cave' });
  await ok(gm, 'scene:switch', { sceneId: scene.id, targetSceneId: scene.id, transportPlayers: true });
  assert.deepEqual([room.activeSceneId, heroToken().name, heroToken().size], [scene.id, 'Ours (Ada la Vive)', 80]);
  const copy = JSON.parse(JSON.stringify(manager._durable(room)));
  manager.rooms.delete('table');
  const again = manager.adopt('table', copy);
  manager.leaveForm('table', mine);
  const token = again.map.tokens.find(item => item.slot === mine.slot);
  assert.deepEqual([token.name, token.size, token.imageUrl, token.form, token.before], ['Ada la Vive', 50, picture, undefined, undefined]);
});

test('hors combat ou retiré : un héros replacé garde sa forme', async t => {
  const { gm, heroToken, mine } = await ready(t);
  await ok(gm, 'form:take', { target: mine, form: BEAR });
  await ok(gm, 'map:remove_token', { tokenId: heroToken().id });
  await ok(gm, 'map:spawn_player_token', { ...mine, x: 300, y: 300 });
  assert.deepEqual([heroToken().name, heroToken().size], ['Ours (Ada)', 80]);
  await ok(gm, 'map:spawn_player_token', { ...mine, x: 100, y: 100 });
  await ok(gm, 'form:leave', { target: mine });
  assert.deepEqual([heroToken().name, heroToken().size], ['Ada', 40]);
});

test('une forme plus grande sort des murs, puis le pion revient à sa place', async t => {
  const { gm, room, baron, target } = await ready(t);
  room.map.walls.push({ id: 'm', x1: 445, y1: 0, x2: 445, y2: 900, blocksMovement: true });
  const place = [baron().x, baron().y];
  await ok(gm, 'form:take', { target, form: { ...BEAR, size: 120 } });
  assert.ok(445 - baron().x >= 60, `trop près du mur : ${baron().x}`);
  await ok(gm, 'form:leave', { target });
  assert.deepEqual([baron().x, baron().y], place);
});

test('droits : un joueur ne prend que les formes permises à son héros', async t => {
  const { gm, ada, bob, heroOf, target, mine } = await ready(t);
  await ok(gm, 'form:allow', { target: mine, form: BEAR });
  await refused(gm, 'form:allow', { target: mine, form: BEAR });
  const [{ id: formId }] = heroOf().forms;
  for (const [socket, data] of [[ada, { target, formId }], [ada, { target: { tokenId: heroOf().slot }, formId }], [ada, { target: mine, form: BEAR }], [ada, { target: mine, form: BEAR, formId: 'autre' }], [ada, { target: mine }], [bob, { target: mine, formId }]]) await refused(socket, 'form:take', data);
  for (const event of ['form:allow', 'form:hp', 'form:forbid', 'form:get']) await refused(ada, event, { target: mine, form: { ...BEAR, name: 'Dragon' }, hp: 34, formId, id: 'x' });
  await ok(ada, 'form:take', { target: mine, formId, form: { ...BEAR, maxHp: 9999 }, secret: true });
  assert.deepEqual([heroOf().form.maxHp, heroOf().form.secret], [34, undefined], 'rien de ce que le joueur envoie d’autre n’est lu');
  await refused(bob, 'form:leave', { target: mine });
  await ok(ada, 'form:leave', { target: mine });
  await ok(gm, 'form:forbid', { target: mine, formId });
  await refused(ada, 'form:take', { target: mine, formId });
  for (let i = 0; i < MAX_FORMS; i++) await ok(gm, 'form:allow', { target: mine, form: { ...BEAR, name: `F${i}` } });
  await refused(gm, 'form:allow', { target: mine, form: { ...BEAR, name: 'De trop' } });
});

test('chacun reçoit sa part : les formes permises ne vont qu’au joueur du héros', async t => {
  const { gm, ada, bob, mine } = await ready(t);
  await ok(gm, 'form:allow', { target: mine, form: { ...BEAR, name: 'Forme rare' } });
  await ok(gm, 'form:take', { target: mine, form: BEAR });
  await settle(gm, ada, bob);
  const of = socket => socket.view.state.characters.find(c => c.slot === mine.slot), seen = socket => socket.view.state.map.tokens.find(c => c.slot === mine.slot);
  assert.deepEqual([of(ada).forms.length, of(ada).form.hp, seen(ada).form, seen(bob).form], [1, 34, { hp: 34, maxHp: 34 }, { hp: 34, maxHp: 34 }]);
  assert.equal(seen(bob).name, 'Ours (Ada)');
  assert.deepEqual(['forms' in of(bob), 'form' in of(bob)], [false, false]);
  for (const socket of [ada, bob]) assert.ok(!('before' in seen(socket)));
  assert.doesNotMatch(JSON.stringify(bob.received), /Forme rare/);
});

test('secret : un pion déguisé passe pour un pion ordinaire, pour tous et partout', async t => {
  const { gm, ada, bob, room, baron, target } = await ready(t, { visibleTo: [] });
  await ok(gm, 'map:update_token', { ...target, fields: { imageUrl: picture, visibleTo: [] } });
  await settle(gm, ada, bob);
  for (const socket of [ada, bob]) socket.received.length = 0;
  await ok(gm, 'form:take', { target, form: { ...BEAR, name: 'Chat', maxHp: 3, size: 40 }, secret: true });
  await ok(gm, 'map:update_token', { ...target, fields: { visibleTo: null } });
  await ok(gm, 'turn:roll_initiative');
  await ok(gm, 'token:set_condition', { ...target, conditionId: 'prone', duration: 2 });
  await ok(gm, 'map:adjust_hp', { ...target, change: -1 });
  await settle(gm, ada, bob);
  const seen = ada.view.state.map.tokens.find(item => item.id === target.tokenId);
  assert.deepEqual([seen.name, seen.hp, seen.maxHp, 'form' in seen, 'before' in seen], ['Chat', 2, 3, false, false]);
  for (const viewer of [{ role: 'observer' }, { role: 'screen' }]) assert.doesNotMatch(JSON.stringify(projectMap(room, viewer)), /Baron|"before"|"secret"|"form"/);
  for (const socket of [ada, bob]) assert.deepEqual(socket.received.filter(item => /Baron|"before"|"secret":true|aaaaaaaa/.test(JSON.stringify(item))), []);
  // Sans PV de forme, montrer les vrais trahirait un baron sous un chat.
  await ok(gm, 'form:take', { target, form: { ...BEAR, name: 'Chat', maxHp: 0 }, secret: true });
  assert.ok(!('hp' in projectMap(room, { role: 'observer' }).tokens.find(item => item.id === target.tokenId)));
  // L'ordinateur du MJ, quand il a gardé ses secrets sur son téléphone.
  assert.doesNotMatch(JSON.stringify(maskSecrets(structuredClone(baron()))), /Baron|aaaaaaaa|secret/);
  await ok(gm, 'form:leave', { target });
  await ok(gm, 'map:undo');
  await settle(gm, ada);
  assert.equal(baron().name, 'Chat');
  assert.doesNotMatch(JSON.stringify(ada.view.state.map), /Baron/, 'annuler le retour remet aussi le déguisement dans l’ordre du tour');
});

test('PV des créatures masqués : ceux de leur forme aussi', async t => {
  const { gm, ada, room, target } = await ready(t);
  await ok(gm, 'campaign:update_settings', { settings: { vision: false, monsterHp: false } });
  await ok(gm, 'form:take', { target, form: BEAR });
  await settle(gm, ada);
  const seen = ada.view.state.map.tokens.find(item => item.id === target.tokenId);
  assert.deepEqual([seen.form, 'hp' in seen], [{}, false]);
  assert.ok(room.map.tokens.some(token => token.form));
});

test('copier un pion transformé copie la créature d’origine', async t => {
  const { gm, room, baron, target } = await ready(t);
  await ok(gm, 'form:take', { target, form: BEAR });
  await ok(gm, 'map:duplicate_token', { ...target, count: 1 });
  await ok(gm, 'group:copy', { tokenIds: [target.tokenId] });
  await ok(gm, 'group:paste', { center: { x: 700, y: 700 } });
  const copies = room.map.tokens.filter(token => token.type === 'monster' && token !== baron());
  assert.deepEqual(copies.map(token => [token.size, 'form' in token, 'before' in token, /^Baron Vil/.test(token.name)]), [[40, false, false, true], [40, false, false, true]]);
});

test('formes toutes prêtes : créature 5E et PNJ du recueil', async t => {
  const { gm } = await ready(t);
  const { form } = await ok(gm, 'form:get', { source: 'creature', id: 'brown-bear', language: 'fr' });
  assert.deepEqual([form.name, form.size, form.maxHp > 0], ['Ours brun', 90, true]);
  const { npc } = await ok(gm, 'srd:recruit', { id: 'wolf', language: 'fr' });
  assert.equal((await ok(gm, 'form:get', { source: 'npc', id: npc.id })).form.name, 'Loup');
  assert.equal((await call(gm, 'form:get', { source: 'npc', id: 'rien' })).success, false);
});
