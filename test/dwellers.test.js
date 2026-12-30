'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const Dwellers = require('../public/js/shared/dwellers');
const Encounters = require('../public/js/shared/encounters');
const Rooms = require('../public/js/shared/rooms');
const { duplicateScene } = require('../src/services/campaignTools');
const { normalizeLoot } = require('../src/rules/loot');
const { table, ok, refused, call, settle } = require('./support/table');

const data = JSON.parse(fs.readFileSync(path.join(__dirname, '../src/data/srd/fr.json')));
const CREATURES = new Map(data.creatures.map(entry => [entry.id, entry])), ITEMS = new Map(data.items.map(entry => [entry.id, entry]));
/** Hasard répétable. */
const dice = seed => () => { seed = (seed * 48271) % 2147483647; return seed / 2147483647; };
const count = list => list.reduce((sum, item) => sum + item.count, 0);

test('chaque famille cite des créatures du SRD', () => {
  for (const [name, ids] of Object.entries(Dwellers.FAMILIES)) for (const id of ids) assert.ok(CREATURES.has(id), `${name} : ${id}`);
  for (const room of Object.values(Rooms.ROOMS)) for (const name of Dwellers.familiesOf(room)) assert.ok(Dwellers.FAMILIES[name], room.id);
});
test('un tirage tient dans le budget, au niveau du groupe, et presque toujours dans la difficulté voulue', () => {
  const random = dice(11);
  let drawn = 0, exact = 0;
  for (let level = 1; level <= 20; level++) for (const category of 'ABCDEFGHIJK') for (const difficulty of Encounters.LEVELS) for (const heroes of [1, 4, 6]) for (let round = 0; round < 2; round++) {
    const levels = Array(heroes).fill(level), group = Dwellers.draw({ room: { category }, catalogue: CREATURES, levels, difficulty, random });
    assert.ok(group, `${category} ${level} ${difficulty} ${heroes}`);
    const xp = Dwellers.xpOf(group, CREATURES);
    assert.ok(xp > 0 && xp <= Encounters.budget(levels)[Encounters.LEVELS.indexOf(difficulty)]);
    assert.ok(count(group) <= 8 && group.length <= 3);
    for (const { id } of group) { const { cr } = CREATURES.get(id); assert.ok(cr.includes('/') || Number(cr) <= level, `${id} au niveau ${level}`); }
    drawn++;
    if (Encounters.rate(xp, levels) === difficulty) exact++;
  }
  assert.ok(exact / drawn > 0.98, `${exact} sur ${drawn}`);
});
test('un groupe trop grand pour la salle n’est pas proposé', () => {
  const group = Dwellers.draw({ room: { category: 'D' }, catalogue: CREATURES, levels: [12, 12, 12, 12], difficulty: 'high', random: dice(3), fits: spans => spans.every(span => span === 1) });
  assert.ok(Dwellers.sizesOf(group, CREATURES).every(span => span === 1));
  assert.equal(Dwellers.draw({ room: { category: 'D' }, catalogue: CREATURES, levels: [3], difficulty: 'low', fits: () => false }), null);
  assert.equal(Dwellers.draw({ room: { category: 'D' }, catalogue: CREATURES, levels: [], difficulty: 'low' }), null);
});
test('dans chaque salle et chaque sens, les pions restent sur le sol, sans se chevaucher ni couvrir un mécanisme', () => {
  const random = dice(5);
  for (const id of Object.keys(Rooms.ROOMS)) for (const turn of [0, 1, 2, 3]) {
    const map = Rooms.build(Rooms.single(id, turn)), [placed] = map.rooms;
    for (const spans of [Array(12).fill(1), [3, 1, 1, 1], [1, 2, 2, 2, 1]]) {
      assert.ok(Rooms.fits(placed.room, spans), id);
      const seen = new Set(), places = Rooms.settle(map, placed, spans, { random }), pieces = [...map.devices, ...map.puzzles.flatMap(({ parts }) => parts.map(({ look }) => look))];
      places.forEach(({ x, y }, at) => {
        const half = spans[at] / 2;
        for (let cy = y - half; cy < y + half; cy++) for (let cx = x - half; cx < x + half; cx++) {
          assert.equal(map.grid[cy]?.[cx], '.', `${id} ${turn} ${cx},${cy}`);
          assert.ok(!seen.has(`${cx},${cy}`), `${id} : deux pions`);
          seen.add(`${cx},${cy}`);
          for (const piece of pieces) { const [w, h] = piece.turn % 2 ? [piece.h, piece.w] : [piece.w, piece.h]; assert.ok(Math.abs(cx + 0.5 - piece.x) > w / 2 || Math.abs(cy + 0.5 - piece.y) > h / 2, `${id} : sur ${piece.kind}`); }
        }
      });
    }
  }
});
test('le butin suit le niveau, sans objet maudit, légendaire ni artefact', () => {
  const random = dice(9), magic = {};
  for (const level of [1, 5, 11, 17]) {
    let found = 0;
    magic[level] = new Set();
    for (let round = 0; round < 1000; round++) {
      const loot = Dwellers.drawLoot({ catalogue: ITEMS, levels: [level], random });
      assert.deepEqual(Dwellers.readLoot(loot), loot);
      assert.ok(loot.coins > 0 && loot.items.length);
      for (const { id } of loot.items) { const { rarity } = ITEMS.get(id); if (rarity) { found++; magic[level].add(rarity); } }
    }
    assert.ok(found > 140 && found < 260, `${found} objets magiques sur 1000 au niveau ${level}`);
  }
  assert.deepEqual(Object.values(magic).map(set => [...set].sort()), [['uncommon'], ['rare', 'uncommon'], ['rare', 'very-rare'], ['very-rare']]);
});
test('un plan garde habitants et butin ; illisibles, ils le font refuser', () => {
  const chest = [...Rooms.devicesOf(Rooms.ROOMS.J02).keys()].find(key => Rooms.deviceOf(key) === 'chest');
  const plan = more => ({ rooms: [{ id: 'J02', x: 0, y: 0, turn: 2, ...more }], gates: {} });
  const good = { dwellers: { creatures: [{ id: 'skeleton', count: 2 }], ambush: true }, devices: { [chest]: { loot: { coins: 12, items: [{ id: 'rope', qty: 1 }, { name: 'Clé de la crypte', qty: 1 }] } } } };
  assert.deepEqual(Rooms.readBoard(plan(good)).rooms[0], { id: 'J02', x: 0, y: 0, turn: 2, ...good });
  assert.equal(Rooms.readBoard(plan({ dwellers: { creatures: [], ambush: true } })).rooms[0].dwellers, undefined);
  for (const bad of [{ dwellers: 'x' }, { dwellers: { creatures: [{ id: 'skeleton', count: 13 }] } }, { dwellers: { creatures: [{ id: '<b>', count: 1 }] } }, { devices: { [chest]: { loot: { coins: -1 } } } },
    { devices: { [chest]: { loot: { coins: 1, items: [{ name: '', qty: 1 }] } } } }, { devices: { [chest]: { loot: { items: Array(13).fill({ name: 'a', qty: 1 }) } } } }]) assert.equal(Rooms.readBoard(plan(bad)), null, JSON.stringify(bad));
});

// --- Côté serveur ----------------------------------------------------------------------------------
const post = async (socket, body) => {
  const response = await fetch(`${socket.url}/api/scenes/rooms?roomId=table`, { method: 'POST', headers: { Cookie: socket.cookie, 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  return { status: response.status, ...await response.json() };
};
const living = (creatures, ambush) => ({ creatures, ...(ambush && { ambush: true }) });
const PLAN = { rooms: [{ id: 'A01', x: 0, y: 0, turn: 0, dwellers: living([{ id: 'goblin-warrior', count: 3 }]) }, { id: 'D01', x: 1, y: 0, turn: 1, dwellers: living([{ id: 'ogre-zombie', count: 1 }, { id: 'skeleton', count: 2 }], true) }], gates: { 'v:0:0': 'open', 'v:1:0': 'door' } };

test('un lieu se crée avec ses monstres ; une embuscade n’est vue que du MJ', async t => {
  const { gm, ada, room } = await table(t);
  const bad = await post(gm, { board: { ...PLAN, rooms: [PLAN.rooms[0], { ...PLAN.rooms[1], dwellers: living([{ id: 'inconnu', count: 1 }]) }] } });
  assert.equal(bad.status, 400);
  assert.deepEqual([room.scenes.length, room.sheets?.npcs?.length || 0, Object.keys(room.assets || {}).length], [1, 0, 0]);
  const { sceneId, error } = await post(gm, { board: PLAN, language: 'fr' }), scene = room.scenes.find(item => item.id === sceneId);
  assert.ok(scene, error);
  assert.deepEqual(scene.tokens.map(token => [token.name, token.size, token.visibleTo]), [...Array(3).fill(['Gobelin combattant', 40, undefined]), ['Zombi ogre', 90, []], ...Array(2).fill(['Squelette', 40, []])].map(([name, size, to], at) => [scene.tokens[at].name, size, to]));
  assert.equal(new Set(scene.tokens.map(token => token.squad)).size, 2);
  assert.equal(new Set(scene.tokens.map(token => token.id)).size, 6);
  assert.equal(room.sheets.npcs.length, 3);
  assert.ok(scene.tokens.every(token => room.sheets.npcs.some(npc => npc.id === token.npcId) && token.hp > 0));
  ada.received.length = 0;
  await ok(gm, 'scene:switch', { sceneId });
  await settle(ada, gm);
  assert.doesNotMatch(JSON.stringify(ada.received), /squad_|dwellers|ogre/i);
  const squad = scene.tokens[3].squad, tokenIds = scene.tokens.filter(token => token.squad === squad).map(token => token.id);
  await ok(gm, 'group:hide', { tokenIds, hidden: false });
  assert.ok(room.map.tokens.filter(token => token.squad === squad).every(token => token.visibleTo === null));
  assert.equal(duplicateScene(scene).tokens.filter(token => token.squad).length, 6);
});
test('l’initiative ne prend que les salles vues ; une salle engagée rejoint le combat en cours', async t => {
  const { gm, ada, room } = await table(t);
  const { sceneId } = await post(gm, { board: PLAN, language: 'fr' });
  await ok(gm, 'scene:switch', { sceneId });
  const { map } = room, [first, , , second] = map.tokens.filter(token => token.squad), slot = room.characters.find(hero => hero.name === 'Ada').slot;
  const inFight = () => map.turnSystem.turnOrder.filter(entry => entry.tokenId && entry.type === 'monster').map(entry => map.tokens.find(token => token.id === entry.tokenId).squad);
  await ok(gm, 'map:spawn_player_token', { slot, x: 20, y: 20 });
  const hero = map.tokens.find(token => token.type === 'player');
  Object.assign(hero, { x: -9000, y: -9000 });
  await ok(gm, 'turn:roll_initiative');
  assert.deepEqual(inFight(), []);
  Object.assign(hero, { x: first.x, y: first.y });
  for (const { round } = map.turnSystem; map.turnSystem.round === round;) await ok(gm, 'turn:next');
  assert.deepEqual(new Set(inFight()), new Set([first.squad]), 'vue pendant la manche, elle entre à la suivante');
  await refused(ada, 'turn:engage', { squad: second.squad }, /MJ/);
  const turn = map.currentTurn.id;
  await ok(gm, 'turn:engage', { squad: second.squad });
  assert.equal(map.currentTurn.id, turn);
  assert.equal(inFight().filter(squad => squad === second.squad).length, 3);
  await refused(gm, 'turn:engage', { squad: second.squad }, /déjà en combat/);
  await refused(gm, 'turn:engage', { squad: 'squad_autre' }, /plus d’habitants/);
  await settle(ada, gm);
  assert.doesNotMatch(JSON.stringify(ada.view.state.map.tokens), /squad|awake/);
  await ok(gm, 'turn:end_combat');
  assert.ok(map.tokens.every(token => !token.awake));
  await ok(gm, 'turn:engage', { squad: second.squad });
  assert.ok(map.currentTurn && inFight().includes(second.squad));
});
test('sans vision des joueurs, tout le monde est en embuscade ; un ajout s’annule en entier', async t => {
  const { gm, room } = await table(t);
  await ok(gm, 'campaign:update_settings', { settings: { vision: false } });
  const before = structuredClone(room.map.tokens);
  const { error } = await post(gm, { board: PLAN, add: { x: 0, y: 1000 }, sceneId: room.activeSceneId });
  assert.equal(error, undefined);
  const added = room.map.tokens.filter(token => token.squad);
  assert.equal(added.length, 6);
  assert.ok(added.every(token => token.visibleTo.length === 0 && token.y > 1000));
  await ok(gm, 'map:undo');
  assert.deepEqual([room.map.tokens, room.sheets.npcs, room.map.walls], [before, [], []]);
});

const fill = async ({ gm }, loot, more = {}) => {
  const { prop } = await ok(gm, 'prop:add', { propData: { name: 'Coffre', x: 260, y: 200, device: { kind: 'chest', who: 'free' }, ...more } });
  await ok(gm, 'prop:loot', { propId: prop.id, loot, language: 'fr' });
  return prop.id;
};
const bagOf = (room, name) => room.characters.find(hero => hero.name === name).inventory.map(({ name: item, qty }) => [item, qty]);

test('un coffre rempli s’ouvre, se vide ligne par ligne, et chaque objet n’est pris qu’une fois', async t => {
  const game = await table(t), { gm, ada, bob, room } = game, id = await fill(game, { coins: 40, items: [{ id: 'rope', qty: 2 }, { name: 'Clé rouillée', qty: 1 }] });
  await ok(gm, 'map:spawn_player_token', { slot: room.characters.find(hero => hero.name === 'Bob').slot, x: 300, y: 260 });
  for (const hero of room.characters) hero.inventory = [];
  await settle(ada);
  assert.doesNotMatch(JSON.stringify(ada.received), /Clé rouillée|loot/);
  await refused(ada, 'prop:take', { propId: id, key: 'coins' }, /fermé/);
  await refused(ada, 'prop:loot', { propId: id, loot: null }, /MJ/);
  await ok(ada, 'prop:use', { propId: id });
  await settle(ada, bob);
  const { loot } = bob.view.state.map.props[0], key = loot.items[1].key;
  assert.deepEqual([loot.coins, loot.items.map(({ name, qty }) => [name, qty])], [40, [['Corde', 2], ['Clé rouillée', 1]]]);
  const both = await Promise.all([call(ada, 'prop:take', { propId: id, key }), call(bob, 'prop:take', { propId: id, key })]);
  assert.deepEqual(both.map(({ success }) => success).sort(), [false, true]);
  assert.match(both.find(({ success }) => !success).error, /déjà pris/);
  await ok(ada, 'prop:take', { propId: id, key: 'coins' });
  const all = await ok(ada, 'prop:take', { propId: id, key: 'all' });
  assert.equal(all.taken.left, 0);
  assert.deepEqual(bagOf(room, 'Ada').filter(([name]) => name !== 'Clé rouillée'), [['Pièces d’or', 40], ['Corde', 2]]);
  await refused(bob, 'prop:take', { propId: id, key: 'all' }, /vide/);
  await settle(gm, bob);
  assert.deepEqual(bob.view.state.map.props[0].loot, { coins: 0, items: [] });
  assert.ok(gm.received.some(({ event, payload }) => event === 'chat:broadcast' && payload.text === 'Ada a pris dans « Coffre » : Corde × 2.'));
  // D'autres pièces rejoignent les premières.
  await ok(gm, 'prop:loot', { propId: id, loot: { coins: 5 } });
  await ok(ada, 'prop:take', { propId: id, key: 'coins' });
  assert.deepEqual(bagOf(room, 'Ada').find(([name]) => name === 'Pièces d’or'), ['Pièces d’or', 45]);
});
test('trop loin, hors de vue ou sac plein : rien ne se perd ; le MJ annule ce qu’il prend pour un héros', async t => {
  const game = await table(t), { gm, ada, bob, room } = game, id = await fill(game, { coins: 3, items: [{ name: 'Rubis', qty: 1 }] }), hero = room.characters.find(item => item.name === 'Ada');
  await ok(ada, 'prop:use', { propId: id });
  await refused(bob, 'prop:take', { propId: id, key: 'all' }, /inaccessible/);
  await ok(gm, 'prop:move', { propId: id, x: 420, y: 200 });
  await refused(ada, 'prop:take', { propId: id, key: 'all' }, /Approchez/);
  await ok(gm, 'prop:move', { propId: id, x: 260, y: 200 });
  hero.inventory = Array.from({ length: 200 }, (_, at) => ({ id: `x${at}`, name: `Caillou ${at}`, desc: '', qty: 1, type: 'item' }));
  await refused(ada, 'prop:take', { propId: id, key: 'all' }, /200 objets/);
  assert.deepEqual([room.map.props[0].loot.coins, room.map.props[0].loot.items.length], [3, 1]);
  hero.inventory.pop();
  assert.equal((await ok(ada, 'prop:take', { propId: id, key: 'all' })).taken.left, 1);
  assert.deepEqual([room.map.props[0].loot.coins, room.map.props[0].loot.items.length], [0, 1]);
  hero.inventory = [];
  await ok(gm, 'prop:take', { propId: id, key: 'all' });
  assert.deepEqual(bagOf(room, 'Ada'), [['Rubis', 1]]);
  await ok(gm, 'map:undo');
  assert.deepEqual([bagOf(room, 'Ada'), room.map.props[0].loot.items.length], [[], 1]);
});
test('en combat, prendre hors de son tour demande une réaction ; le MJ l’accorde et l’objet arrive', async t => {
  const game = await table(t, { asking: true }), { gm, ada, room } = game, id = await fill(game, { coins: 7 });
  room.characters.find(hero => hero.name === 'Ada').inventory = [];
  await ok(ada, 'prop:use', { propId: id });
  await ok(gm, 'map:spawn_player_token', { slot: room.characters.find(hero => hero.name === 'Bob').slot, x: 900, y: 900 });
  await ok(gm, 'turn:roll_initiative');
  await ok(gm, 'turn:set', { slot: room.characters.find(hero => hero.name === 'Bob').slot });
  const asked = await call(ada, 'prop:take', { propId: id, key: 'coins' });
  assert.equal(asked.pending, true, JSON.stringify(asked));
  assert.equal(room.requests[0].what, 'loot');
  await ok(gm, 'request:answer', { ids: [asked.requestId], accept: true });
  assert.deepEqual(bagOf(room, 'Ada'), [['Pièces d’or', 7]]);
});
test('un butin lu d’un fichier est nettoyé', () => {
  assert.equal(normalizeLoot('x'), null);
  assert.deepEqual(normalizeLoot({ coins: 1e9, items: [{ key: 'a', name: 'Or', qty: 1, desc: 4, onclick: 'x' }, { key: '<', name: 'b', qty: 1 }, { key: 'c', name: '', qty: 1 }, { key: 'd', name: 'd', qty: 0 }] }), { coins: 0, items: [{ key: 'a', name: 'Or', desc: '', icon: '', qty: 1 }] });
});
