'use strict';
// Boutique d'un pion, rangée dans `token.shop` : { mode, buys, rate, items: [{ key, name, desc, icon, qty, price, srd, imgUrl }] }.
// Prix en pièces de cuivre. Un joueur ne reçoit la boutique que si elle est ouverte et qu'il peut y entrer.
const { randomUUID } = require('node:crypto');
const Shop = require('../../public/js/shared/shop');
const { distance } = require('./tactical');
const { heroesOf, tokenOfHero } = require('./party');
const { defeated } = require('./forms');
const srd = require('./srd');

const REACH = 120;
const reachOf = token => REACH + Math.max(0, (Number(token.size) || 40) - 50) / 2;
const text = (value, max) => (typeof value === 'string' ? value.trim().slice(0, max) : '');
const whole = (n, min, max) => Number.isInteger(n) && n >= min && n <= max;
const plain = value => String(value ?? '').trim().toLowerCase();

/** Boutique écrite par le MJ. Une ligne citée par sa clé garde ce qu'elle était ; les autres prennent les mots du SRD. */
async function fill(input, language, former = null) {
  const shop = Shop.readShop(input), old = new Map((former?.items || []).map(item => [item.key, item]));
  const items = await Promise.all(shop.items.map(async ({ key, id, name, qty, price }) => {
    if (key !== undefined) {
      if (!old.has(key)) throw new Error('Ce stock a changé entre-temps. Rouvrez-le.');
      return { ...old.get(key), qty, price };
    }
    const { name: word, desc, icon } = id ? srd.inventoryItem(await srd.find('items', id, language)) : { name, desc: '', icon: '' };
    return { key: randomUUID(), name: word, desc, icon, qty, price, ...(id && { srd: id }) };
  }));
  if (new Set(items.map(item => item.key)).size !== items.length) throw new Error('Boutique invalide.');
  return { ...shop, items };
}
/** Lu d'un fichier : une boutique illisible est oubliée, une ligne illisible aussi. */
function normalizeShops(scene) {
  for (const token of scene.tokens || []) {
    if (token.shop === undefined) continue;
    const { mode, buys, rate, items } = token.shop || {};
    if (token.type === 'player' || !Shop.MODES.includes(mode)) { delete token.shop; continue; }
    const keys = new Set();
    token.shop = { mode, buys: buys === true, rate: whole(rate, 0, 100) ? rate : Shop.RATE, items: (Array.isArray(items) ? items : []).filter(item => {
      const sound = typeof item?.key === 'string' && /^[a-zA-Z0-9_-]{1,80}$/.test(item.key) && !keys.has(item.key) && text(item.name, 120) && whole(item.qty, 1, Shop.MAX_QTY) && whole(item.price, 0, Shop.MAX_PRICE);
      if (sound) keys.add(item.key);
      return sound;
    }).slice(0, Shop.MAX_LINES).map(({ key, name, desc, icon, qty, price, srd: id, imgUrl }) => ({ key, name: text(name, 120), desc: text(desc, 2000), icon: text(icon, 16), qty, price, ...(typeof id === 'string' && /^[a-z0-9-]{1,80}$/.test(id) && { srd: id }), ...(text(imgUrl, 500) && { imgUrl: text(imgUrl, 500) }) })) };
  }
}
const isShop = token => Boolean(token?.shop) && token.type !== 'player';
const isOpen = token => isShop(token) && token.shop.mode !== 'closed' && !defeated(token);
/** Ce qu'un joueur lit d'une boutique ouverte. */
const shopFor = ({ mode, buys, rate, items }) => ({ mode, buys, rate, items: items.map(({ key, name, desc, icon, qty, price, imgUrl }) => ({ key, name, desc, icon, qty, price, ...(imgUrl && { imgUrl }) })) });
/** Boutiques ouvertes à toute la table, même quand leur pion est hors de vue. */
const everywhere = map => (map.tokens || []).filter(token => isOpen(token) && token.shop.mode === 'all').map(token => ({ id: token.id, name: token.name, shop: shopFor(token.shop) }));

/** Pourquoi on ne peut rien acheter ni vendre ici, ou null. */
const barred = token => (!isShop(token) ? 'Ce marchand n’est plus là.' : defeated(token) ? 'Ce marchand est à terre.' : token.shop.mode === 'closed' ? 'La boutique est fermée.' : null);
/** Le héros d'un joueur, assez près du marchand sauf si la boutique est ouverte à toute la table. */
function approach(room, identityId, { tokenId, slot }) {
  const { projectMap } = require('../security/projections');
  const token = (room.map.tokens || []).find(item => item.id === tokenId), why = barred(token);
  if (why) throw new Error(why);
  const near = token.shop.mode !== 'all';
  if (near && !projectMap(room, { role: 'player', identityId }).tokens.some(item => item.id === tokenId)) throw new Error('Ce marchand n’est plus là.');
  const hero = heroesOf(room, identityId).find(item => item.slot === slot);
  if (!hero) throw new Error('Ce héros n’est pas le vôtre.');
  if (room.map.currentTurn) throw new Error('La boutique attend la fin du combat.');
  if (near) {
    const here = tokenOfHero(room.map, hero);
    if (!here || distance(here, token) > reachOf(token)) throw new Error('Approchez-vous du marchand.');
  }
  return { token, hero };
}

/** Valeur d'un objet du sac : le prix du marchand, sinon celui du SRD. null si personne ne la connaît. */
async function worthOf(shop, item) {
  const name = plain(item.name), here = shop.items.find(line => plain(line.name) === name);
  if (here) return here.price;
  for (const language of srd.LANGUAGES) for (const entry of (await srd.index(language)).items.values()) if (plain(entry.name) === name) return Shop.priceOf(entry);
  return null;
}
/** La vente que propose un joueur, vérifiée : elle attend toujours le MJ, qui peut changer le prix. */
async function saleOf(room, identityId, data) {
  const { token, hero } = approach(room, identityId, data);
  return { token, hero, ...await quote(token, hero, data) };
}
async function quote(token, hero, { itemId, qty }) {
  if (!token.shop.buys) throw new Error('Ce marchand n’achète rien.');
  const item = (hero.inventory || []).find(entry => String(entry.id) === String(itemId));
  if (!item || Shop.coinOf(item)) throw new Error('Cet objet n’est plus dans le sac.');
  if (!whole(qty, 1, Shop.countOf(item))) throw new Error('Quantité invalide.');
  const each = Shop.offerFor(await worthOf(token.shop, item), token.shop.rate);
  return { item, qty, price: each === null ? null : Math.min(Shop.MAX_PRICE, each * qty) };
}
/** Pourquoi une vente proposée ne tient plus, ou null. */
function lapsed(room, { slot, data }) {
  const token = (room.map.tokens || []).find(item => item.id === data.tokenId), why = barred(token);
  if (why) return why;
  const item = (room.characters.find(hero => hero.slot === slot)?.inventory || []).find(entry => String(entry.id) === String(data.itemId));
  return !item || Shop.countOf(item) < data.qty ? 'Cet objet n’est plus dans le sac.' : null;
}
module.exports = { fill, normalizeShops, isShop, isOpen, shopFor, everywhere, barred, approach, worthOf, saleOf, quote, lapsed, reachOf };
