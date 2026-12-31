'use strict';
const { heroesOf, heroAt } = require('../rules/party');
const { settingsOf } = require('../rules/settings');
const { replay } = require('../security/authorization');
const Requests = require('../rules/requests');
const Puzzles = require('../rules/puzzles');
const TurnActions = require('../rules/turnActions');
const { MAX_PRICE } = require('../../public/js/shared/shop');

/** Demandes des joueurs : le MJ répond, le joueur peut se raviser. Un accord rejoue la commande d'origine. */
function registerRequestHandlers(io, socket, services) {
  const { roomManager } = services;
  const on = (event, action, { gm = false } = {}) => socket.on(event, async (data, callback) => {
    try {
      if (gm && socket.data.user?.role !== 'mj') throw new Error('Action réservée au MJ.');
      callback?.({ success: true, ...await action(roomManager.getRoom(socket.data.roomId), data || {}) });
    } catch (error) { callback?.({ success: false, error: error.message }); }
  });
  const heroFor = (room, slot) => { const hero = heroAt(room, slot); if (!hero) throw new Error('Héros introuvable.'); return hero; };
  const ownHero = (room, slot) => { const hero = heroesOf(room, socket.data.identityId).find(item => item.slot === slot); if (!hero) throw new Error('Ce héros n’est pas le vôtre.'); return hero; };

  async function grant(room, item) {
    const hero = heroAt(room, item.slot), why = Requests.lapsed(room, item);
    if (why) throw new Error(why);
    if (item.what === 'sheet') { delete hero.sheetOpen; return; }
    // Un gain se donne même sans le joueur ; une action part de chez lui.
    const doer = item.kind === 'gain' ? socket : services.live.playerSocket(room.id, item.ownerId);
    if (!doer) throw new Error('Ce joueur n’est plus connecté.');
    // Un seul accord par énigme : ce héros y touche ensuite librement.
    if (item.what === 'puzzle') Puzzles.allow(room.map, item.key, item.slot);
    const result = await replay(doer, item.event, structuredClone(item.data));
    if (result?.success !== true) throw new Error(result?.error || 'Action impossible.');
    if (item.kind === 'action' && item.reason !== 'ask' && room.map.currentTurn?.timestamp === item.turn) TurnActions.pay(room.map, hero, item.act, item.reason);
  }
  on('request:answer', async (room, { ids, accept, price }) => {
    if (!Array.isArray(ids) || !ids.length || ids.length > 200 || typeof accept !== 'boolean') throw new Error('Réponse invalide.');
    // Une vente sans prix reste en attente : l'accepter la perdrait.
    const sales = (room.requests || []).filter(item => ids.includes(item.id) && item.what === 'sale');
    if (accept && price !== undefined) {
      if (ids.length > 1 || sales.length !== 1 || !Number.isInteger(price) || price < 0 || price > MAX_PRICE) throw new Error('Montant invalide.');
      sales[0].data.price = price;
    }
    const open = accept && sales.find(item => item.data.price === null);
    if (open) throw new Error(`Donnez un prix à « ${open.title} ».`);
    const failed = [];
    let done = 0;
    for (const id of ids) {
      // Deux MJ répondent parfois en même temps : la seconde réponse ne trouve plus rien.
      const item = Requests.take(room, id);
      if (!item) continue;
      let why = null;
      if (accept) try { await grant(room, item); } catch (error) { why = error.message; }
      if (why) failed.push(why); else done++;
      services.live.requestAnswered(room.id, item, accept && !why, why);
    }
    if (!done && !failed.length) throw new Error('Cette demande n’attend plus de réponse.');
    roomManager._touch(room);
    if (failed.length) throw new Error(failed[0]);
  }, { gm: true });
  on('request:cancel', (room, { id }) => {
    const item = (room.requests || []).find(entry => entry.id === id && entry.ownerId === socket.data.identityId);
    if (!item) throw new Error('Cette demande n’attend plus de réponse.');
    Requests.take(room, id);
    roomManager._touch(room);
  });

  // --- Fiche neuve, ouverte jusqu'à l'accord du MJ ------------------------------------------
  on('sheet:submit', (room, { slot }) => {
    const hero = ownHero(room, slot);
    if (!settingsOf(room).approvals || hero.sheetOpen !== true) throw new Error('La fiche est déjà verrouillée.');
    Requests.file(room, { kind: 'gain', event: 'sheet:submit', what: 'sheet', key: 'sheet', slot, data: {} }, { identityId: socket.data.identityId, name: socket.data.user.username });
    roomManager._touch(room);
  });
  on('sheet:lock', (room, { slot, locked }) => {
    const hero = heroFor(room, slot);
    if (typeof locked !== 'boolean') throw new Error('Choix invalide.');
    if (locked) delete hero.sheetOpen; else hero.sheetOpen = true;
    roomManager._touch(room);
  }, { gm: true });

  // --- Actions du tour ----------------------------------------------------------------------
  on('turn:give', (room, { slot, what }) => { TurnActions.toggle(room.map, heroFor(room, slot), what); roomManager._touch(room); }, { gm: true });
  on('turn:attacks', (room, { slot, count }) => {
    const hero = heroFor(room, slot);
    if (!Number.isInteger(count) || count < 1 || count > TurnActions.MAX_ATTACKS) throw new Error(`Choisissez de 1 à ${TurnActions.MAX_ATTACKS} attaques.`);
    if (count === 1) delete hero.attacks; else hero.attacks = count;
    roomManager._touch(room);
  }, { gm: true });
}
module.exports = registerRequestHandlers;
