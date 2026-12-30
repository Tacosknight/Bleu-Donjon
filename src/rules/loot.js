'use strict';
// Butin d'un coffre : { coins, items: [{ key, name, desc, icon, qty, srd }] }, rangé dans `prop.loot`. Un joueur ne le reçoit qu'une fois le coffre ouvert.
const { randomUUID } = require('node:crypto');
const Dwellers = require('../../public/js/shared/dwellers');
const srd = require('./srd');

const isId = value => typeof value === 'string' && /^[a-zA-Z0-9_-]{1,80}$/.test(value);
const text = (value, max) => (typeof value === 'string' ? value.trim().slice(0, max) : '');
/** Liste choisie par le MJ, avec les mots du SRD dans sa langue. Rend null si elle est vide. */
async function fill(input, language) {
  const loot = Dwellers.readLoot(input);
  if (!loot) return null;
  const items = await Promise.all(loot.items.map(async ({ id, name, qty }) => {
    const { name: word, desc, icon } = id ? srd.inventoryItem(await srd.find('items', id, language)) : { name, desc: '', icon: '' };
    return { key: randomUUID(), name: word, desc, icon, qty, ...(id && { srd: id }) };
  }));
  return { coins: loot.coins, items };
}
/** Lu d'un fichier : une ligne illisible est oubliée. */
function normalizeLoot(input) {
  if (!input || typeof input !== 'object') return null;
  const whole = (n, max) => Number.isInteger(n) && n > 0 && n <= max;
  const items = (Array.isArray(input.items) ? input.items : []).filter(item => isId(item?.key) && text(item.name, 120) && whole(item.qty, Dwellers.MAX_QTY)).slice(0, Dwellers.MAX_LINES)
    .map(({ key, name, desc, icon, qty, srd: id }) => ({ key, name: text(name, 120), desc: text(desc, 2000), icon: text(icon, 16), qty, ...(isId(id) && { srd: id }) }));
  return { coins: whole(input.coins, Dwellers.MAX_COINS) ? input.coins : 0, items };
}
/** Le contraire de `fill` : la même liste, telle que le MJ l'écrit. */
const draft = loot => (isFull(loot) ? { coins: loot.coins, items: loot.items.map(({ srd: id, name, qty }) => (id ? { id, qty } : { name, qty })) } : null);
const isFull = loot => Boolean(loot && (loot.coins || loot.items.length));
/** Ce qu'un joueur lit d'un coffre ouvert. */
const lootFor = ({ coins, items }) => ({ coins, items: items.map(({ key, name, desc, icon, qty }) => ({ key, name, desc, icon, qty })) });
module.exports = { fill, normalizeLoot, isFull, lootFor, draft };
