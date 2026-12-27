'use strict';
const srd = require('../rules/srd');
const { heroesOf, heroAt } = require('../rules/party');
const Rules = require('../../public/js/shared/sheet-rules');

const SPELLS = 'sorts'; // liste des sorts, dans la fiche 5E et dans les modèles qui en sont copiés

/** Contenu 5E : le MJ pose une créature, chacun range un sort ou un objet chez son héros. */
function registerSrdHandlers(_io, socket, { roomManager }) {
  const on = (event, action) => socket.on(event, async (data, callback) => {
    try { callback?.({ success: true, ...await action(socket.data.roomId, data || {}) }); }
    catch (error) { callback?.({ success: false, error: error.message }); }
  });
  /** Une créature déjà dans le recueil n'y entre pas deux fois : ses pions partagent sa fiche. */
  const recruit = async (roomId, { id, language }) => {
    if (socket.data.user?.role !== 'mj') throw new Error('Action réservée au MJ.');
    const creature = await srd.find('creatures', id, language);
    return roomManager.recruitNpc(roomId, srd.creatureNpc(creature, srd.languageOf(language)));
  };
  on('srd:recruit', async (roomId, data) => { const { npc, known } = await recruit(roomId, data); return { npc: { id: npc.id, name: npc.name }, known }; });
  on('srd:place', async (roomId, { x, y, count = 1, ...data }) => {
    roomManager.checkPlace({ x, y, count });
    const { npc } = await recruit(roomId, data);
    return { npc: { id: npc.id, name: npc.name }, tokens: roomManager.placeNpc(roomId, npc.id, { x, y, count }) };
  });
  on('srd:give', async (roomId, { slot, kind, id, language }) => {
    if (!['spells', 'items'].includes(kind)) throw new Error('Contenu 5E introuvable.');
    const entry = await srd.find(kind, id, language), room = roomManager.getRoom(roomId), hero = heroAt(room, slot);
    if (!hero) throw new Error('Héros introuvable.');
    if (socket.data.user?.role !== 'mj' && !heroesOf(room, socket.data.identityId).includes(hero)) throw new Error('Ce héros n’est pas le vôtre.');
    if (kind === 'items') { roomManager.addItemToInventory(roomId, slot, srd.inventoryItem(entry)); return { hero: hero.name, where: 'bag' }; }
    const row = srd.spellRow(entry), list = Rules.fieldAt(Rules.templateFor(room.sheets?.templates, hero), SPELLS);
    if (list?.type !== 'list') { roomManager.addItemToInventory(roomId, slot, { name: row.name, desc: row.note, type: 'spell', icon: '📜' }); return { hero: hero.name, where: 'bag' }; }
    const rows = Rules.stored(list, hero);
    if (rows.some(known => known.name === row.name)) throw new Error(`« ${row.name} » est déjà sur cette fiche.`);
    roomManager.setSheetValues(roomId, { slot }, { changes: { [SPELLS]: [...rows, row] } }, { gm: true });
    return { hero: hero.name, where: 'sheet' };
  });
}
module.exports = registerSrdHandlers;
