'use strict';
const { randomUUID } = require('node:crypto');
const { isDeepStrictEqual } = require('node:util');
const Shop = require('../../public/js/shared/shop');
const Shops = require('../rules/shops');
const { heroAt, heroesOf } = require('../rules/party');
const { languageOf } = require('../rules/srd');

/** Marchands : le MJ règle la boutique, un joueur achète aussitôt et propose ses ventes. */
function registerShopHandlers(io, socket, { roomManager, roomService }) {
  const on = (event, action, { gm = false } = {}) => socket.on(event, async (data, callback) => {
    try {
      if (gm && socket.data.user?.role !== 'mj') throw new Error('Action réservée au MJ.');
      callback?.({ success: true, ...await action(roomManager.getRoom(socket.data.roomId), data || {}) });
    } catch (error) { callback?.({ success: false, error: error.message }); }
  });
  const master = () => socket.data.user?.role === 'mj';
  const tell = (room, text, identities, to) => { if (identities.length) io.toIdentities(room.id, identities).emit('chat:broadcast', { id: `msg-${randomUUID()}`, roomId: room.id, sender: 'Récit', color: '#facc15', isMJ: true, text, timestamp: new Date().toISOString(), whisper: true, to }); };
  const masters = room => roomService.getRoom(room.id)?.users.filter(user => user.role === 'mj').map(user => user.identityId) || [];
  // Prix dits dans la langue du serveur : la traduction du navigateur garde les nombres.
  const say = amount => { const { coins, silver, copper } = Shop.split(amount); return [coins && `${coins} po`, silver && `${silver} pa`, copper && `${copper} pc`].filter(Boolean).join(' ') || '0 po'; };
  const many = ({ name, qty }) => (qty > 1 ? `${name} × ${qty}` : name);
  const shopkeeper = (room, tokenId) => { const token = (room.map.tokens || []).find(item => item.id === tokenId && item.type !== 'player'); if (!token) throw new Error('Pion introuvable.'); return token; };
  /** Qui achète ou vend : le héros du joueur, ou celui que choisit le MJ, sans distance. */
  function trade(room, data) {
    if (!master()) return Shops.approach(room, socket.data.identityId, data);
    const token = shopkeeper(room, data.tokenId), hero = heroAt(room, data.slot);
    if (!token.shop) throw new Error('Ce marchand n’est plus là.');
    if (!hero?.created) throw new Error('Héros introuvable.');
    return { token, hero };
  }

  /** Règle la boutique d'un pion, ou la retire (`shop: null`). `was` : ce que le MJ avait sous les yeux. */
  on('shop:set', async (room, { tokenId, shop, was, language }) => {
    const token = shopkeeper(room, tokenId), brief = value => (value ? value.items.map(({ key, qty, price }) => [key, qty, price]) : null);
    if (was !== undefined && !isDeepStrictEqual(brief(token.shop), was)) throw new Error('Ce stock a changé entre-temps. Rouvrez-le.');
    if (shop === null) delete token.shop; else token.shop = await Shops.fill(shop, languageOf(language), token.shop);
    roomManager._touch(room);
  }, { gm: true });
  /** Ouvre ou ferme sans toucher au stock. */
  on('shop:mode', (room, { tokenId, mode }) => {
    const token = shopkeeper(room, tokenId);
    if (!token.shop || !Shop.MODES.includes(mode)) throw new Error('Boutique invalide.');
    token.shop.mode = mode;
    roomManager._touch(room);
  }, { gm: true });
  /** Pose un marchand neuf avec sa boutique. */
  on('shop:place', async (room, { name, x, y, shop, language }) => {
    if (typeof name !== 'string' || !name.trim() || name.trim().length > 80) throw new Error('Donnez un nom au marchand.');
    if (![x, y].every(Number.isFinite)) throw new Error('Position invalide.');
    const ready = await Shops.fill(shop, languageOf(language)), token = roomManager.addToken(room.id, { name: name.trim(), icon: '💰', color: '#b45309', x, y, hp: 0, maxHp: 0 });
    token.shop = ready;
    roomManager._touch(room);
    return { tokenId: token.id };
  }, { gm: true });

  on('shop:buy', (room, data) => {
    const { token, hero } = trade(room, data), bought = roomManager.buyFrom(room.id, token, hero, data, languageOf(data.language));
    if (!master()) tell(room, `${hero.name} achète à ${token.name} : ${many(bought)}, ${say(bought.total)}.`, masters(room), 'Maître du Jeu');
    return { bought };
  });
  /** Une vente de joueur arrive ici une fois acceptée : le MJ la rejoue, avec son prix. */
  on('shop:sell', async (room, data) => {
    const { token, hero } = trade(room, data), { item, qty, price } = await Shops.quote(token, hero, data);
    const sold = roomManager.sellTo(room.id, token, hero, { item, qty, price: data.price ?? price, worth: await Shops.worthOf(token.shop, item) }, languageOf(data.language));
    return { sold };
  }, { gm: true });
  on('coins:give', (room, { slot, to, amount, language }) => {
    const from = heroAt(room, slot);
    if (!from?.created || (!master() && !heroesOf(room, socket.data.identityId).includes(from))) throw new Error('Ce héros n’est pas le vôtre.');
    const hero = roomManager.giveCoins(room.id, from, to, amount, languageOf(language)), text = `${from.name} donne ${say(amount)} à ${hero.name}.`;
    tell(room, text, [...new Set([...masters(room), hero.ownerId].filter(Boolean))], hero.name);
  });
}
module.exports = registerShopHandlers;
