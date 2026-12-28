'use strict';
const { heroesOf } = require('../rules/party');
const { isDiscreet } = require('../security/discreet');

/** Fiches : un joueur remplit la sienne, le MJ s'occupe de toutes, des modèles et des PNJ. */
function registerSheetHandlers(_io, socket, { roomManager, assetService }) {
  const viewer = () => ({ role: socket.data.user?.role, identityId: socket.data.identityId });
  const on = (event, handler) => socket.on(event, (data, callback) => {
    try { callback?.({ success: true, ...handler(socket.data.roomId, data || {}) }); }
    catch (error) { callback?.({ success: false, error: error.message, ...(error.stale && { stale: true }) }); }
  });
  // Un ordinateur « discret » n'agit pas sur ce qu'il ne reçoit plus.
  const discreet = roomId => isDiscreet(socket, roomManager.getRoom(roomId));
  const seen = (roomId, { npcId }) => {
    if (npcId !== undefined && discreet(roomId) && !roomManager.findActor(roomManager.getRoom(roomId), { npcId }).actor.sheetShared) throw new Error('Ce PNJ est sur votre téléphone.');
  };
  const brief = ({ id, name }) => ({ id, name });
  const gm = handler => (roomId, data) => {
    if (viewer().role !== 'mj') throw new Error('Action réservée au Maître du Jeu.');
    seen(roomId, data.target || data);
    return handler(roomId, data);
  };
  const own = (roomId, target) => {
    const { role, identityId } = viewer(), room = roomManager.getRoom(roomId);
    if (role !== 'mj' && (role !== 'player' || target?.npcId !== undefined || !heroesOf(room, identityId).some(hero => hero.slot === target?.slot))) throw new Error('Cette fiche n’est pas la vôtre.');
    seen(roomId, target || {});
    return role === 'mj';
  };
  on('sheet:set', (roomId, { target, changes, expect }) => {
    const isGM = own(roomId, target);
    return roomManager.setSheetValues(roomId, target, { changes, expect }, { gm: isGM, secrets: isGM && !discreet(roomId), canUse: url => isGM || assetService.visible(roomManager.getRoom(roomId), viewer(), url) });
  });
  on('sheet:share', (roomId, { target, shared }) => { own(roomId, target); roomManager.shareSheet(roomId, target, shared); });
  on('sheet:assign', gm((roomId, { target, templateId }) => { roomManager.assignTemplate(roomId, target, templateId); }));
  on('sheet:save_template', gm((roomId, { template, create }) => ({ template: roomManager.saveTemplate(roomId, template, { create: create === true }) })));
  on('sheet:delete_template', gm((roomId, { templateId }) => { roomManager.deleteTemplate(roomId, templateId); }));
  on('sheet:offer', gm((roomId, { templateIds }) => { roomManager.offerTemplates(roomId, templateIds); }));
  on('npc:save', gm((roomId, data) => ({ npc: brief(roomManager.saveNpc(roomId, data)) })));
  on('npc:duplicate', gm((roomId, { npcId }) => ({ npc: brief(roomManager.duplicateNpc(roomId, npcId)) })));
  on('npc:delete', gm((roomId, { npcId }) => { roomManager.removeNpc(roomId, npcId); }));
  on('npc:place', gm((roomId, { npcId, ...where }) => ({ tokens: roomManager.placeNpcNear(roomId, npcId, where) })));
}
module.exports = registerSheetHandlers;
