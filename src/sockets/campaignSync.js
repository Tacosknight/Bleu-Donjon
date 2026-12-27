'use strict';
// Synchronisation de référence : chaque participant reçoit une fois l'état complet
// qui le concerne, puis seulement ce qui y a changé.
const { diff } = require('../../public/js/shared/state-patch');
const { settingsOf } = require('../rules/settings');
const { project } = require('../security/outbound');

function createCampaignSync(io, services) {
  const { roomManager, roomService, sessions } = services;
  const sent = new WeakMap(); // socket → { key, seq, state }, dernier état transmis

  function stateFor(room, viewer, role) {
    const own = room.characters.find(c => c.ownerId === viewer.data.identityId);
    return project({
      epoch: room.epoch, ownCharacterId: own?.id ?? null, ownSlot: own?.slot ?? null,
      characters: room.characters, map: roomManager.getMapState(room.id), investigation: room.investigation,
      settings: settingsOf(room), ...(role === 'mj' && { customConditions: room.customConditions || [] })
    }, viewer, roomManager, 'campaign:authoritative');
  }

  /** `always` : répondre même sans changement, pour annuler un déplacement affiché par avance. */
  function send(room, viewer, always) {
    if (!viewer.rooms.has(room.id) || sessions.fromRequest(viewer.request) !== viewer.data.identityId) return;
    const member = roomService.membership(room.id, viewer.data.identityId);
    if (!member) return;
    viewer.data.user.role = member.role;
    const state = stateFor(room, viewer, member.role);
    const previous = sent.get(viewer);
    // Restauration, changement de scène ou de rôle : repartir d'un état complet.
    const key = [room.id, room.epoch, room.activeSceneId, member.role].join('|');
    const seq = (previous?.seq || 0) + 1;
    if (previous?.key !== key) {
      sent.set(viewer, { key, seq, state });
      viewer.emit('campaign:authoritative', { ...state, seq });
      return;
    }
    const patch = diff(previous.state, state);
    if (!patch && !always) return;
    sent.set(viewer, { key, seq, state });
    viewer.emit('campaign:patch', { seq, ...(patch && { patch }) });
  }

  return {
    push(room, author) {
      for (const viewer of io.sockets.sockets.values()) send(room, viewer, viewer === author);
    },
    /** Un client qui a perdu le fil redemande tout. */
    reset(room, viewer) {
      const previous = sent.get(viewer);
      if (previous) sent.set(viewer, { ...previous, key: null });
      send(room, viewer, true);
    }
  };
}
module.exports = { createCampaignSync };
