'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const Shop = require('../public/js/shared/shop');
const { normalizeShops } = require('../src/rules/shops');
const { maskSecrets } = require('../src/security/discreet');
const { table, ok, refused, call, settle } = require('./support/table');

const items = language => new Map(JSON.parse(fs.readFileSync(path.join(__dirname, `../src/data/srd/${language}.json`))).items.map(entry => [entry.id, entry]));
const FR = items('fr'), EN = items('en');
const dice = seed => () => { seed = (seed * 48271) % 2147483647; return seed / 2147483647; };
const STOCK = { mode: 'near', buys: true, rate: 50, items: [{ id: 'rope', qty: 3, price: 100 }, { id: 'plate-armor', qty: 1, price: 150000 }, { name: 'Carte au trésor', qty: 1, price: 1250 }] };

test('les prix se lisent pareil dans les deux langues, et la monnaie se rend juste', () => {
  for (const [id, entry] of FR) assert.equal(Shop.priceOf(entry), Shop.priceOf(EN.get(id)), id);
  assert.deepEqual(['rope', 'plate-armor', 'torch', 'rations', 'potion-of-healing', 'spyglass'].map(id => Shop.priceOf(FR.get(id))), [100, 150000, 1, 50, 5000, 100000]);
  const unknown = [...FR.values()].filter(entry => Shop.priceOf(entry) === null);
  assert.ok(unknown.every(({ rarity }) => ['varies', 'artifact'].includes(rarity)), unknown.map(({ id }) => id).join());
  assert.deepEqual(['12', '12,5', '0.05', '1 500', '', 'x', '-1', '1,234'].map(Shop.read), [1200, 1250, 5, 150000, null, null, null, null]);
  let made = 0;
  const make = line => ({ id: `new${++made}`, ...line });
  const bag = [{ id: 'a', name: 'Corde', qty: 1 }, { id: 'b', name: 'Pièces d’or', type: 'coins', qty: 12 }, { id: 'c', name: "pièces d'argent", type: 'item', qty: 5 }];
  assert.equal(Shop.purseOf(bag), 1250);
  const after = Shop.withPurse(bag, 1199, make);
  assert.deepEqual(after.map(({ id, qty }) => [id, qty]), [['a', 1], ['b', 11], ['c', 9], ['new1', 9]]);
  for (const amount of [0, 7, 999, 2500000, 99990000]) assert.equal(Shop.purseOf(Shop.withPurse(bag, amount, make)), amount);
  assert.deepEqual(Shop.withPurse(bag, 0, make).map(({ id }) => id), ['a']);
});

test('chaque type de marchand propose un stock lisible, adapté au niveau', () => {
  const random = dice(11);
  for (const type of Object.keys(Shop.TYPES)) {
    for (const id of [...Shop.TYPES[type].always, ...Shop.TYPES[type].some]) assert.ok(FR.has(id), `${type} : ${id}`);
    for (const level of [1, 5, 11, 20]) for (let round = 0; round < 40; round++) {
      const list = Shop.stock({ type, catalogue: FR, levels: [level], random });
      assert.ok(list.length >= 4 && new Set(list.map(({ id }) => id)).size === list.length, type);
      assert.deepEqual(Shop.readShop({ ...STOCK, items: list }).items, list);
      const rarities = list.map(({ id }) => FR.get(id).rarity).filter(Boolean);
      assert.ok(!rarities.some(rarity => ['legendary', 'artifact', 'varies'].includes(rarity)));
      if (level === 1) assert.ok(!rarities.some(rarity => ['rare', 'very-rare'].includes(rarity)));
    }
  }
  assert.throws(() => Shop.readShop({ ...STOCK, items: [{ id: 'rope', qty: 1, price: null }] }), /prix/);
  assert.throws(() => Shop.readShop({ ...STOCK, items: [{ id: 'rope', qty: 0, price: 5 }] }), /exemplaires/);
});

const slotOf = (room, name) => room.characters.find(hero => hero.name === name).slot;
const heroOf = (room, name) => room.characters.find(hero => hero.name === name);
const bagOf = (room, name) => heroOf(room, name).inventory.map(({ name: item, qty }) => [item, qty]);
const gold = (room, name, qty) => { heroOf(room, name).inventory = [{ id: `gold-${name}`, name: 'Pièces d’or', desc: '', type: 'coins', qty, icon: '💰' }]; };
/** Ada à côté du marchand, avec 20 po. */
async function market(t, shop = STOCK, options) {
  const all = await table(t, options), { gm, room } = all;
  gold(room, 'Ada', 20);
  heroOf(room, 'Bob').inventory = [];
  const { tokenId } = await ok(gm, 'shop:place', { name: 'Odo', x: 260, y: 200, shop });
  const token = () => room.map.tokens.find(item => item.id === tokenId), line = name => token().shop.items.find(item => item.name === name);
  const buy = (name, qty = 1, price = line(name).price) => ({ tokenId, slot: slotOf(room, 'Ada'), key: line(name).key, qty, price });
  return { ...all, tokenId, token, line, buy, slot: slotOf(room, 'Ada') };
}

test('acheter est immédiat : bourse, stock et sac bougent ensemble, ou pas du tout', async t => {
  const { gm, ada, bob, room, token, line, buy, slot } = await market(t);
  assert.equal(token().maxHp, 0);
  await ok(ada, 'shop:buy', buy('Corde', 2));
  assert.deepEqual(bagOf(room, 'Ada'), [['Pièces d’or', 18], ['Corde', 2]]);
  assert.equal(line('Corde').qty, 1);
  await refused(ada, 'shop:buy', buy('Corde', 2), /reste que 1/);
  await refused(ada, 'shop:buy', buy('Harnois'), /pas assez/);
  await refused(ada, 'shop:buy', buy('Corde', 1, 1), /prix vient de changer/);
  await refused(ada, 'shop:buy', { ...buy('Corde'), slot: slotOf(room, 'Bob') }, /pas le vôtre/);
  await refused(ada, 'shop:buy', { ...buy('Corde'), qty: -1 }, /Quantité/);
  const last = buy('Corde');
  await ok(ada, 'shop:buy', last);
  await refused(ada, 'shop:buy', last, /vient d’être vendu/);
  await ok(ada, 'shop:buy', buy('Carte au trésor'));
  assert.deepEqual(bagOf(room, 'Ada'), [['Pièces d’or', 4], ['Corde', 3], ['Pièces d’argent', 5], ['Carte au trésor', 1]]);
  // Sac plein : rien n'est payé.
  await ok(gm, 'shop:set', { tokenId: token().id, shop: { ...STOCK, items: [{ id: 'torch', qty: 5, price: 1 }] }, language: 'fr' });
  const hero = heroOf(room, 'Ada');
  hero.inventory = [hero.inventory[0], ...Array.from({ length: 199 }, (_, at) => ({ id: `x${at}`, name: `Objet ${at}`, desc: '', type: 'item', qty: 1 }))];
  const before = structuredClone(hero.inventory);
  await refused(ada, 'shop:buy', buy('Torche'), /200 objets/);
  assert.deepEqual(hero.inventory, before);
  assert.equal(line('Torche').qty, 5);
  // Deux acheteurs, un seul exemplaire.
  hero.inventory = [];
  gold(room, 'Ada', 5); gold(room, 'Bob', 5);
  await ok(gm, 'shop:set', { tokenId: token().id, shop: { ...STOCK, mode: 'all', items: [{ id: 'rope', qty: 1, price: 100 }] } });
  const wanted = buy('Corde'), both = await Promise.all([call(ada, 'shop:buy', wanted), call(bob, 'shop:buy', { ...wanted, slot: slotOf(room, 'Bob') })]);
  assert.equal(both.filter(({ success }) => success).length, 1);
  assert.equal(slot, slotOf(room, 'Ada'));
});

test('près du pion ou ouverte à toute la table ; fermée, elle ne se devine pas', async t => {
  const { app, gm, ada, bob, room, tokenId, token, buy } = await market(t), { projectMap } = require('../src/security/projections');
  const seen = who => projectMap(room, { role: 'player', identityId: heroOf(room, who).ownerId });
  gold(room, 'Bob', 20);
  const forBob = { ...buy('Corde'), slot: slotOf(room, 'Bob') };
  await refused(bob, 'shop:buy', forBob, /n’est plus là|Approchez/);
  assert.deepEqual(seen('Ada').shops, []);
  assert.equal(seen('Ada').tokens.find(item => item.id === tokenId).shop.items.length, 3);
  assert.ok(!JSON.stringify(seen('Ada')).includes('"srd"'));
  await ok(gm, 'shop:mode', { tokenId, mode: 'all' });
  assert.equal(seen('Bob').shops[0].name, 'Odo');
  await ok(bob, 'shop:buy', forBob);
  await refused(ada, 'shop:mode', { tokenId, mode: 'closed' }, /MJ/);
  await refused(ada, 'shop:set', { tokenId, shop: null }, /MJ/);
  await ok(gm, 'shop:mode', { tokenId, mode: 'closed' });
  assert.ok(!JSON.stringify(seen('Ada')).includes('Harnois'));
  assert.equal(maskSecrets(structuredClone(token())).shop, undefined);
  await refused(ada, 'shop:buy', buy('Corde'), /fermée/);
  await ok(gm, 'shop:mode', { tokenId, mode: 'near' });
  await ok(gm, 'map:move_token', { tokenId, x: 600, y: 200 });
  await refused(ada, 'shop:buy', buy('Corde'), /Approchez|n’est plus là/);
  await ok(gm, 'map:move_token', { tokenId, x: 260, y: 200 });
  // En combat, la boutique attend.
  await ok(gm, 'turn:roll_initiative');
  await refused(ada, 'shop:buy', buy('Corde'), /fin du combat/);
  assert.ok(app);
});

test('vendre attend le MJ, même sans les autres demandes : il change le prix, puis l’objet est remis en vente', async t => {
  const { gm, ada, room, tokenId, token, line, slot } = await market(t), hero = heroOf(room, 'Ada');
  hero.inventory.push({ id: 'sword', name: 'Épée longue', desc: 'Lame', type: 'item', qty: 2 }, { id: 'odd', name: 'Chose étrange', desc: '', type: 'item', qty: 1 });
  const offer = async (itemId, qty = 1) => { const result = await call(ada, 'shop:sell', { tokenId, slot, itemId, qty }); assert.equal(result.pending, true, result.error); return room.requests.at(-1); };
  const request = await offer('sword', 2);
  assert.equal(request.data.price, 1500);
  assert.equal(bagOf(room, 'Ada').length, 3);
  await refused(ada, 'shop:sell', { tokenId, slot, itemId: 'gold-Ada', qty: 1 }, /plus dans le sac/);
  await refused(ada, 'shop:sell', { tokenId, slot, itemId: 'sword', qty: 3 }, /Quantité/);
  await settle(gm, ada);
  assert.deepEqual((({ what, shop, price, count }) => ({ what, shop, price, count }))(gm.view.state.requests[0]), { what: 'sale', shop: 'Odo', price: 1500, count: 2 });
  await ok(gm, 'request:answer', { ids: [request.id], accept: true, price: 2050 });
  assert.deepEqual(bagOf(room, 'Ada'), [['Pièces d’or', 40], ['Chose étrange', 1], ['Pièces d’argent', 5]]);
  assert.deepEqual((({ qty, price, desc }) => ({ qty, price, desc }))(line('Épée longue')), { qty: 2, price: 1500, desc: 'Lame' });
  await ok(gm, 'map:undo');
  assert.deepEqual(bagOf(room, 'Ada'), [['Pièces d’or', 20], ['Épée longue', 2], ['Chose étrange', 1]]);
  assert.equal(line('Épée longue'), undefined);
  // Sans prix connu : la demande attend un montant, elle ne se perd pas.
  const odd = await offer('odd');
  assert.equal(odd.data.price, null);
  await refused(gm, 'request:answer', { ids: [odd.id], accept: true }, /Donnez un prix/);
  assert.equal(room.requests.length, 1);
  await refused(gm, 'request:answer', { ids: [odd.id], accept: true, price: -5 }, /Montant/);
  await ok(gm, 'request:answer', { ids: [odd.id], accept: true, price: 300 });
  assert.equal(line('Chose étrange').price, 600);
  // Le marchand n'achète rien, ou s'en va : la demande tombe.
  heroOf(room, 'Ada').inventory.push({ id: 'last', name: 'Corde', desc: '', type: 'item', qty: 1 });
  await offer('last');
  await ok(gm, 'map:remove_token', { tokenId });
  assert.equal(room.requests.length, 0);
  assert.equal(token(), undefined);
});

test('le MJ règle le stock sans écraser une vente faite entre-temps, et annule', async t => {
  const { gm, ada, room, tokenId, token, buy } = await market(t);
  const brief = () => token().shop.items.map(({ key, qty, price }) => [key, qty, price]), was = brief();
  await ok(ada, 'shop:buy', buy('Corde'));
  const lines = was.map(([key, qty, price]) => ({ key, qty, price: price + 100 }));
  await refused(gm, 'shop:set', { tokenId, was, shop: { ...STOCK, items: lines } }, /changé entre-temps/);
  await ok(gm, 'shop:set', { tokenId, was: brief(), shop: { ...STOCK, items: [lines[0], { id: 'torch', qty: 2, price: 1 }] }, language: 'en' });
  assert.deepEqual(token().shop.items.map(({ name, price }) => [name, price]), [['Corde', 200], ['Torch', 1]]);
  await ok(gm, 'map:undo');
  assert.equal(token().shop.items.length, 3);
  await ok(gm, 'shop:set', { tokenId, shop: null });
  assert.equal(token().shop, undefined);
  assert.ok(room);
});

test('des pièces passent d’un héros à l’autre, jamais plus qu’il n’en a', async t => {
  const { ada, gm, room, slot } = await market(t), to = slotOf(room, 'Bob');
  await ok(ada, 'coins:give', { slot, to, amount: 1250 });
  assert.deepEqual([bagOf(room, 'Ada'), bagOf(room, 'Bob')], [[['Pièces d’or', 7], ['Pièces d’argent', 5]], [['Pièces d’or', 12], ['Pièces d’argent', 5]]]);
  await refused(ada, 'coins:give', { slot, to, amount: 751 }, /pas assez/);
  await refused(ada, 'coins:give', { slot: to, to: slot, amount: 5 }, /pas le vôtre/);
  await refused(ada, 'coins:give', { slot, to: slot, amount: 5 }, /autre héros/);
  await refused(ada, 'coins:give', { slot, to, amount: 0.5 }, /Montant/);
  await ok(gm, 'coins:give', { slot: to, to: slot, amount: 1250 });
  assert.deepEqual(bagOf(room, 'Bob'), []);
});

test('relue d’un fichier, une boutique abîmée perd ses lignes illisibles', () => {
  const good = { key: 'k1', name: 'Corde', desc: '', icon: '', qty: 1, price: 100 };
  const scene = { tokens: [{ id: 'a', type: 'monster', shop: { mode: 'near', buys: true, rate: 900, items: [good, good, { ...good, key: 'k2', price: -1 }, null] } }, { id: 'b', type: 'player', shop: { mode: 'near' } }, { id: 'c', shop: 'x' }] };
  normalizeShops(scene);
  assert.deepEqual(scene.tokens[0].shop, { mode: 'near', buys: true, rate: 50, items: [good] });
  assert.ok(!scene.tokens[1].shop && !scene.tokens[2].shop);
});
