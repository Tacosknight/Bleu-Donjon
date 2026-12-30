'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const Dwellers = require('../public/js/shared/dwellers');
const Spoils = require('../src/rules/spoils');
const { maskSecrets } = require('../src/security/discreet');
const { resetToken } = require('../src/services/campaignTools');
const { table, ok, refused, call, settle } = require('./support/table');

const data = JSON.parse(fs.readFileSync(path.join(__dirname, '../src/data/srd/en.json')));
const CREATURES = new Map(data.creatures.map(entry => [entry.id, entry])), ITEMS = new Map(data.items.map(entry => [entry.id, entry]));
const dice = seed => () => { seed = (seed * 48271) % 2147483647; return seed / 2147483647; };
const LIST = { coins: 12, items: [{ id: 'rope', qty: 2 }, { name: 'Clé rouillée', qty: 1 }] };

test('le butin suit la nature : équipés, morts-vivants, puis bêtes et vases qui ne laissent rien', () => {
  const random = dice(7), found = { full: 0, coins: 0 };
  for (const creature of CREATURES.values()) for (let round = 0; round < 40; round++) {
    const gear = creature.gear ? [{ id: 'dagger', qty: 3 }] : [], loot = Dwellers.drawSpoils({ creature, gear, catalogue: ITEMS, random });
    if (['beast', 'ooze', 'plant', 'construct', 'celestial'].includes(creature.kind)) assert.equal(loot, null, creature.id);
    if (!loot) continue;
    assert.ok(loot.coins || loot.items.length);
    assert.deepEqual(Dwellers.readLoot(loot), loot);
    if (creature.kind === 'undead') assert.equal(loot.items.length, 0, creature.id);
    for (const { id } of loot.items) { assert.ok(ITEMS.has(id), id); assert.ok(!['legendary', 'artifact'].includes(ITEMS.get(id).rarity)); }
    found.full++;
  }
  const share = id => Array.from({ length: 1000 }, () => Dwellers.drawSpoils({ creature: CREATURES.get(id), catalogue: ITEMS, random })).filter(Boolean).length / 1000;
  assert.ok(share('bandit') > 0.7 && share('bandit') < 0.9);
  assert.ok(share('zombie') > 0.25 && share('zombie') < 0.35);
  assert.equal(share('wolf') + share('gray-ooze') + share('troll-limb'), 0);
  const most = Math.max(...Array.from({ length: 500 }, () => Dwellers.drawSpoils({ creature: CREATURES.get('bandit'), catalogue: ITEMS, random })?.coins || 0));
  assert.ok(most <= 6);
});

const place = async (gm, id = 'bandit', x = 260, y = 200) => (await ok(gm, 'srd:place', { id, language: 'fr', x, y })).tokens[0].id;
// La proposition se tire juste après la réponse : un aller-retour l'attend.
const fell = async (gm, tokenId) => { await ok(gm, 'map:adjust_hp', { tokenId, change: -999 }); await settle(gm); };
const tokenOf = (room, id) => room.map.tokens.find(token => token.id === id);
const bagOf = (room, name) => room.characters.find(hero => hero.name === name).inventory.map(({ name: item, qty }) => [item, qty]);
const empty = room => { for (const hero of room.characters) hero.inventory = []; };

test('à 0 PV, le butin est proposé au MJ une seule fois ; les joueurs n’en savent rien', async t => {
  const { gm, ada, room } = await table(t), offers = [];
  for (let at = 0; at < 24; at++) {
    const id = await place(gm);
    assert.equal(tokenOf(room, id).spoils, undefined);
    await fell(gm, id);
    offers.push(tokenOf(room, id).spoils);
  }
  assert.ok(offers.every(({ state, loot }) => (loot ? state === 'offer' : state === 'none')));
  assert.ok(offers.some(({ state }) => state === 'offer'));
  const wolf = await place(gm, 'wolf');
  await fell(gm, wolf);
  assert.deepEqual(tokenOf(room, wolf).spoils, { state: 'none', loot: null });
  // Relevé puis abattu de nouveau : pas de second tirage.
  const again = room.map.tokens.find(token => token.spoils?.state === 'offer'), first = structuredClone(again.spoils);
  await ok(gm, 'map:adjust_hp', { tokenId: again.id, change: 5 });
  await fell(gm, again.id);
  assert.deepEqual(again.spoils, first);
  await settle(ada, gm);
  assert.ok(!/"spoils":[^t]/.test(JSON.stringify(ada.received)), 'butin reçu par un joueur');
  assert.ok(gm.view.state.map.tokens.some(token => token.spoils?.state === 'offer'));
  // Annuler le coup efface aussi la proposition.
  const last = await place(gm);
  await fell(gm, last);
  await ok(gm, 'map:undo');
  assert.equal(tokenOf(room, last).spoils, undefined);
  assert.ok(tokenOf(room, last).hp > 0);
});

test('le réglage coupe le tirage, pas ce que le MJ a préparé', async t => {
  const { gm, room } = await table(t), [plain, set] = [await place(gm), await place(gm)];
  await ok(gm, 'campaign:update_settings', { settings: { spoils: false } });
  await ok(gm, 'spoils:set', { tokenIds: [set], state: 'ready', loot: LIST });
  await fell(gm, plain);
  await fell(gm, set);
  assert.equal(tokenOf(room, plain).spoils, undefined);
  assert.deepEqual(tokenOf(room, set).spoils, { state: 'offer', loot: LIST });
});

test('laissé aux héros, le butin se prend une seule fois, de près, et disparaît si le monstre se relève', async t => {
  const { gm, ada, bob, room } = await table(t), id = await place(gm);
  await ok(gm, 'map:spawn_player_token', { slot: room.characters.find(hero => hero.name === 'Bob').slot, x: 300, y: 260 });
  empty(room);
  await ok(gm, 'spoils:set', { tokenIds: [id], state: 'ready', loot: LIST });
  await refused(gm, 'spoils:set', { tokenIds: [id], state: 'open' }, /debout/);
  await refused(ada, 'spoils:set', { tokenIds: [id], state: 'none' }, /MJ/);
  await fell(gm, id);
  await refused(ada, 'prop:take', { tokenId: id, key: 'all' }, /rien à prendre/);
  await refused(gm, 'spoils:set', { tokenIds: [id], state: 'ready', loot: LIST }, /vaincu/);
  await ok(gm, 'spoils:set', { tokenIds: [id], state: 'open', language: 'fr' });
  await settle(ada, bob);
  const { spoils } = bob.view.state.map.tokens.find(token => token.id === id);
  assert.deepEqual([spoils.coins, spoils.items.map(({ name, qty }) => [name, qty]), spoils.state], [12, [['Corde', 2], ['Clé rouillée', 1]], undefined]);
  const both = await Promise.all([ada, bob].map(who => call(who, 'prop:take', { tokenId: id, key: spoils.items[1].key })));
  assert.deepEqual(both.map(({ success }) => success).sort(), [false, true]);
  await ok(gm, 'map:adjust_hp', { tokenId: id, change: 3 });
  await refused(ada, 'prop:take', { tokenId: id, key: 'all' }, /relevé/);
  await settle(ada);
  assert.equal(ada.view.state.map.tokens.find(token => token.id === id).spoils, undefined);
  await fell(gm, id);
  await ok(gm, 'map:move_token', { tokenId: id, x: 700, y: 200 });
  await refused(ada, 'prop:take', { tokenId: id, key: 'all' }, /Approchez/);
  await ok(gm, 'map:move_token', { tokenId: id, x: 260, y: 200 });
  await ok(ada, 'prop:take', { tokenId: id, key: 'coins' });
  await ok(gm, 'prop:take', { tokenId: id, key: 'all' });
  assert.deepEqual([...bagOf(room, 'Ada'), ...bagOf(room, 'Bob')].map(([name]) => name).sort(), ['Clé rouillée', 'Corde', 'Pièces d’or']);
  await refused(ada, 'prop:take', { tokenId: id, key: 'all' }, /reste rien/);
  assert.ok(gm.received.some(({ event, payload }) => event === 'chat:broadcast' && payload.text === 'Ada a pris sur « Bandit » : Pièces d’or × 12.'));
  await ok(gm, 'map:undo');
  assert.equal(tokenOf(room, id).spoils.loot.items.length > 0, true);
});

test('le MJ corrige un butin déjà laissé, sauf si un héros s’est servi entre-temps', async t => {
  const { gm, ada, room } = await table(t), id = await place(gm);
  await ok(gm, 'spoils:set', { tokenIds: [id], state: 'ready', loot: LIST });
  await fell(gm, id);
  await ok(gm, 'spoils:set', { tokenIds: [id], state: 'open', loot: { coins: 5, items: LIST.items }, was: LIST });
  const was = { coins: 5, items: LIST.items };
  await ok(ada, 'prop:take', { tokenId: id, key: 'coins' });
  await refused(gm, 'spoils:set', { tokenIds: [id], state: 'open', loot: { coins: 50, items: [] }, was }, /changé/);
  await ok(gm, 'spoils:set', { tokenIds: [id], state: 'open', loot: { coins: 50, items: [] }, was: { ...was, coins: 0 } });
  assert.equal(tokenOf(room, id).spoils.loot.coins, 50);
  await refused(gm, 'spoils:set', { tokenIds: [id], state: 'open', loot: { coins: -1 } }, /pièces/);
  await ok(gm, 'spoils:set', { tokenIds: [id], state: 'none' });
  assert.equal(tokenOf(room, id).spoils.state, 'none');
});

test('un pion caché ne révèle pas son butin ; retiré, il laisse un sac, et tout s’annule', async t => {
  const { gm, ada, room } = await table(t), id = await place(gm), second = await place(gm, 'bandit', 260, 260);
  empty(room);
  for (const one of [id, second]) { await ok(gm, 'spoils:set', { tokenIds: [one], state: 'ready', loot: LIST }); await fell(gm, one); }
  await ok(gm, 'group:hide', { tokenIds: [id], hidden: true });
  assert.equal((await ok(gm, 'spoils:set', { tokenIds: [id, second], state: 'open' })).count, 2);
  await refused(ada, 'prop:take', { tokenId: id, key: 'all' }, /inaccessible/);
  await ok(gm, 'map:remove_token', { tokenId: id });
  assert.equal(room.map.props?.length || 0, 0);
  await ok(gm, 'map:undo');
  assert.equal(tokenOf(room, id).spoils.state, 'open');
  const place2 = { ...tokenOf(room, second) };
  await ok(gm, 'group:remove', { tokenIds: [second] });
  assert.equal(tokenOf(room, second), undefined);
  await ok(gm, 'map:undo');
  assert.deepEqual([room.map.props.length, tokenOf(room, second).spoils.loot.coins], [0, 12]);
  await ok(gm, 'group:remove', { tokenIds: [second] });
  const [bag] = room.map.props;
  assert.deepEqual([bag.name, bag.x, bag.y], ['Butin', place2.x, place2.y]);
  assert.match(bag.description, /^Bandit/);
  await ok(ada, 'prop:take', { propId: bag.id, key: 'all' });
  assert.equal(bagOf(room, 'Ada').length, 3);
  // Rien d'accordé, rien au sol.
  const third = await place(gm);
  await ok(gm, 'spoils:set', { tokenIds: [third], state: 'ready', loot: LIST });
  await fell(gm, third);
  await ok(gm, 'map:remove_token', { tokenId: third });
  assert.equal(room.map.props.length, 1);
});

test('hors de son tour, fouiller demande une réaction', async t => {
  const { gm, ada, room } = await table(t, { asking: true }), id = await place(gm), slot = name => room.characters.find(hero => hero.name === name).slot;
  empty(room);
  await ok(gm, 'spoils:set', { tokenIds: [id], state: 'ready', loot: { coins: 7 } });
  await fell(gm, id);
  await ok(gm, 'spoils:set', { tokenIds: [id], state: 'open' });
  await ok(gm, 'map:spawn_player_token', { slot: slot('Bob'), x: 900, y: 900 });
  await ok(gm, 'turn:roll_initiative');
  await ok(gm, 'turn:set', { slot: slot('Bob') });
  const asked = await call(ada, 'prop:take', { tokenId: id, key: 'coins' });
  assert.equal(asked.pending, true, JSON.stringify(asked));
  await ok(gm, 'request:answer', { ids: [asked.requestId], accept: true });
  assert.deepEqual(bagOf(room, 'Ada'), [['Pièces d’or', 7]]);
});

test('copies, fichiers et ordinateur discret', async t => {
  const { gm, room } = await table(t), id = await place(gm);
  await ok(gm, 'spoils:set', { tokenIds: [id], state: 'ready', loot: LIST });
  const { tokens: [copy] } = await ok(gm, 'map:duplicate_token', { tokenId: id });
  assert.equal(tokenOf(room, copy.id).spoils.state, 'ready');
  await fell(gm, id);
  const fallen = structuredClone(tokenOf(room, id));
  assert.equal(resetToken(fallen).spoils, undefined);
  assert.equal(maskSecrets({ tokens: [fallen] }).tokens[0].spoils, undefined);
  const scene = { tokens: [{ id: 'a', spoils: { state: 'offer', loot: LIST } }, { id: 'b', spoils: { state: 'x' } }, { id: 'c', spoils: { state: 'offer', loot: { coins: 1e9 } } }, { id: 'd', spoils: null }] };
  Spoils.normalizeSpoils(scene);
  assert.deepEqual(scene.tokens.map(token => token.spoils), [{ state: 'offer', loot: LIST }, undefined, undefined, undefined]);
});
