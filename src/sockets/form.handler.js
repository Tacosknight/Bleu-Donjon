'use strict';
const srd = require('../rules/srd');
const { heroesOf, heroAt } = require('../rules/party');
const { readForm } = require('../rules/forms');

/** Métamorphoses : le MJ transforme tout pion, un joueur son héros dans une forme que le MJ lui a permise. */
function registerFormHandlers(_io, socket, { roomManager }) {
  const on = (event, action, { player = false } = {}) => socket.on(event, async (data, callback) => {
    try {
      const role = socket.data.user?.role, gm = role === 'mj', room = roomManager.getRoom(socket.data.roomId), target = data?.target;
      const own = player && role === 'player' && target?.tokenId === undefined && heroesOf(room, socket.data.identityId).some(hero => hero.slot === target?.slot);
      if (!gm && !own) throw new Error('Ce pion n’est pas le vôtre.');
      callback?.({ success: true, ...await action(room, data, gm) });
    } catch (error) { callback?.({ success: false, error: error.message }); }
  });
  /** Une créature 5E ou un PNJ du recueil, prêt à remplir la fenêtre. */
  on('form:get', async (room, { source, id, language }) => {
    const npc = source === 'npc' ? roomManager.findActor(room, { npcId: id }).actor : srd.creatureNpc(await srd.find('creatures', id, language), srd.languageOf(language));
    const { name, icon, color, size, maxHp } = npc;
    return { form: { name, icon, color, size, maxHp: maxHp || 0, imageUrl: npc.portraitUrl || null } };
  });
  on('form:take', (room, { target, form, formId, secret }, gm) => {
    const kept = formId === undefined ? null : heroAt(room, target.slot)?.forms?.find(item => item.id === formId);
    // Un joueur ne choisit que parmi les formes rangées sur sa fiche : rien de ce qu'il envoie d'autre n'est lu.
    if (!kept && (formId !== undefined || !gm)) throw new Error('Le MJ n’a pas permis cette forme.');
    roomManager.takeForm(room.id, target, kept ? { ...kept, hp: kept.maxHp } : readForm(form), { secret: gm && secret === true });
  }, { player: true });
  on('form:leave', (room, { target }) => { roomManager.leaveForm(room.id, target); }, { player: true });
  on('form:hp', (room, { target, hp }) => { roomManager.setFormHp(room.id, target, hp); });
  on('form:allow', (room, { target, form }) => { roomManager.allowForm(room.id, target?.slot, readForm(form)); });
  on('form:forbid', (room, { target, formId }) => { roomManager.forbidForm(room.id, target?.slot, formId); });
}
module.exports = registerFormHandlers;
