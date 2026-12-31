'use strict';
// Échanges avec un marchand. Un sac trop plein ou une bourse trop légère ne laissent rien à moitié fait.
const { randomUUID } = require('node:crypto');
const Shop = require('../../public/js/shared/shop');
const { heroAt } = require('../rules/party');

const shopMethods = {
  /** Fait `action` sur le sac de ces héros, ou le rend tel qu'il était. */
  _barter(room, heroes, action) {
    const before = heroes.map(hero => hero.inventory);
    for (const hero of heroes) hero.inventory = structuredClone(Array.isArray(hero.inventory) ? hero.inventory : []);
    try { return action(); }
    catch (error) { heroes.forEach((hero, at) => { hero.inventory = before[at]; }); throw error; }
    finally { this._touch(room); }
  },
  /** Ajoute `amount` pièces de cuivre à la bourse d'un héros, ou les retire. */
  _pay(hero, amount, language) {
    const purse = Shop.purseOf(hero.inventory) + amount;
    if (purse < 0) throw new Error(`${hero.name} n’a pas assez de pièces.`);
    hero.inventory = Shop.withPurse(hero.inventory, purse, line => ({ id: `item_${randomUUID()}`, ...this.readItem(line), createdAt: new Date().toISOString() }), language);
    this.checkBag(hero);
  },
  buyFrom(roomId, token, hero, { key, qty, price }, language) {
    const room = this.getRoom(roomId), line = token.shop.items.find(item => item.key === key);
    if (!line) throw new Error('Cet objet vient d’être vendu.');
    if (!Number.isInteger(qty) || qty < 1) throw new Error('Quantité invalide.');
    if (qty > line.qty) throw new Error(`Il n’en reste que ${line.qty}.`);
    // Le MJ a pu changer le prix pendant que le joueur le lisait.
    if (price !== line.price) throw new Error('Le prix vient de changer.');
    const total = line.price * qty;
    this._barter(room, [hero], () => {
      this._pay(hero, -total, language);
      this.stowItem(roomId, hero.slot, { name: line.name, desc: line.desc, icon: line.icon, imgUrl: line.imgUrl, qty });
    });
    if (line.qty > qty) line.qty -= qty; else token.shop.items = token.shop.items.filter(item => item !== line);
    return { name: line.name, qty, total };
  },
  /** `price` : le total accepté par le MJ ; `worth` : la valeur d'un exemplaire, null si elle est inconnue. */
  sellTo(roomId, token, hero, { item, qty, price, worth }, language) {
    const room = this.getRoom(roomId), { shop } = token;
    if (!Number.isInteger(price) || price < 0 || price > Shop.MAX_PRICE) throw new Error(`Donnez un prix à « ${item.name} ».`);
    this._barter(room, [hero], () => {
      const mine = hero.inventory.find(entry => entry.id === item.id), left = Shop.countOf(mine) - qty;
      if (left > 0) mine.qty = left; else hero.inventory = hero.inventory.filter(entry => entry !== mine);
      this._pay(hero, price, language);
    });
    // Le marchand le remet en vente, s'il a la place.
    const same = shop.items.find(line => line.name === item.name && line.desc === (item.desc || ''));
    if (same) same.qty = Math.min(Shop.MAX_QTY, same.qty + qty);
    else if (shop.items.length < Shop.MAX_LINES) shop.items.push({ key: randomUUID(), name: item.name, desc: item.desc || '', icon: item.icon || '', qty: Math.min(Shop.MAX_QTY, qty), price: worth ?? Math.min(Shop.MAX_PRICE, Math.ceil(price * 2 / qty)), ...(item.imgUrl && { imgUrl: item.imgUrl }) });
    return { name: item.name, qty, total: price };
  },
  giveCoins(roomId, from, slot, amount, language) {
    const room = this.getRoom(roomId), to = heroAt(room, slot);
    if (!to?.created || to === from) throw new Error('Choisissez un autre héros.');
    if (!Number.isInteger(amount) || amount < 1 || amount > Shop.MAX_PRICE) throw new Error('Montant invalide.');
    this._barter(room, [from, to], () => { this._pay(from, -amount, language); this._pay(to, amount, language); });
    return to;
  }
};
module.exports = { shopMethods };
