'use strict';
const srd = require('../rules/srd');
const { heroesOf, heroAt } = require('../rules/party');
const Rules = require('../../public/js/shared/sheet-rules');
const Encounters = require('../../public/js/shared/encounters');

// Listes de la fiche 5E, présentes aussi dans les modèles qui en sont copiés.
const SPELLS = 'sorts', ATTACKS = 'attaques', WORN = 'protections';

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
    return { npc: { id: npc.id, name: npc.name }, tokens: roomManager.placeNpcNear(roomId, npc.id, { x, y, count }) };
  });
  on('encounter:place', async (roomId, { creatures, x, y, hidden, language }) => {
    if (socket.data.user?.role !== 'mj') throw new Error('Action réservée au MJ.');
    const lang = srd.languageOf(language);
    const group = await Promise.all(Encounters.read(creatures).map(async ({ id, count }) => ({ ready: srd.creatureNpc(await srd.find('creatures', id, lang), lang), count })));
    return { tokens: roomManager.placeEncounter(roomId, group, { x, y, hidden: hidden === true }) };
  });
  on('srd:give', async (roomId, { slot, kind, id, language }) => {
    if (!['spells', 'items'].includes(kind)) throw new Error('Contenu 5E introuvable.');
    const entry = await srd.find(kind, id, language), room = roomManager.getRoom(roomId), hero = heroAt(room, slot);
    if (!hero) throw new Error('Héros introuvable.');
    if (socket.data.user?.role !== 'mj' && !heroesOf(room, socket.data.identityId).includes(hero)) throw new Error('Ce héros n’est pas le vôtre.');
    const template = Rules.templateFor(room.sheets?.templates, hero), lang = srd.languageOf(language);
    const number = key => { try { return Rules.numberOf(template, hero, key); } catch { return null; } };
    const list = Rules.fieldAt(template, kind === 'items' ? ATTACKS : SPELLS), fits = list?.type === 'list' && list.rolls;
    const better = number('mod_dex') > number('mod_for') ? 'dex' : 'for';
    // Un modèle copié peut avoir perdu des champs : une ligne qui les cite ne se lancerait pas.
    const usable = row => Rules.refsIn(row.roll).every(key => number(key) !== null);
    const made = kind === 'items' ? srd.itemRows(entry, lang, better) : srd.spellRows(entry, lang, number('niveau') !== null);
    const before = list?.type === 'list' ? Rules.stored(list, hero) : [], known = before.some(row => row.name === entry.name);
    const add = rows => roomManager.setSheetValues(roomId, { slot }, { changes: { [list.key]: [...before, ...rows] } }, { gm: true });
    const armor = kind === 'items' && srd.armorRow(entry), rack = armor && Rules.fieldAt(template, WORN);
    if (rack?.armor) {
      const held = Rules.stored(rack, hero), have = held.some(row => row.name === entry.name), suit = item => ['light', 'medium', 'heavy'].includes(item.kind) ? 'suit' : item.kind;
      // Une armure ordinaire s'enfile si la place est libre ; un objet magique attend que son porteur le coche.
      armor.worn = entry.category === 'armor' && !held.some(row => row.worn && suit(row) === suit(armor));
      if (!have) roomManager.setSheetValues(roomId, { slot }, { changes: { [WORN]: [...held, armor] } }, { gm: true });
      roomManager.addItemToInventory(roomId, slot, srd.inventoryItem(entry));
      return { hero: hero.name, where: have ? 'bag' : 'both' };
    }
    if (kind === 'items') {
      // Un second exemplaire va dans le sac ; ses jets sont déjà sur la fiche.
      const rows = fits && !known ? made.filter(usable) : [];
      if (rows.length) add(rows);
      roomManager.addItemToInventory(roomId, slot, srd.inventoryItem(entry));
      return { hero: hero.name, where: rows.length ? 'both' : 'bag' };
    }
    if (list?.type !== 'list') { roomManager.addItemToInventory(roomId, slot, { name: made[0].name, desc: made[0].note, type: 'spell', icon: '📜' }); return { hero: hero.name, where: 'bag' }; }
    const ready = fits ? made.filter((row, at) => !at || usable(row)).map(row => (usable(row) ? row : { ...row, roll: '' })) : made.slice(0, 1).map(({ name, note }) => ({ name, note }));
    if (known) {
      // Ligne d'avant la v2.11, sans son niveau : elle est remplacée sur place.
      const old = before.findIndex(row => row.name === entry.name), names = made.map(row => row.name);
      if (!fits || !entry.level || before[old].level) throw new Error(`« ${entry.name} » est déjà sur cette fiche.`);
      const rest = before.filter(row => !names.includes(row.name));
      rest.splice(old, 0, ...ready);
      roomManager.setSheetValues(roomId, { slot }, { changes: { [list.key]: rest } }, { gm: true });
    } else add(ready);
    return { hero: hero.name, where: 'sheet' };
  });
}
module.exports = registerSrdHandlers;
