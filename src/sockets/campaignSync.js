'use strict';
// Synchronisation de référence : chaque participant reçoit une fois l'état complet
// qui le concerne, puis seulement ce qui y a changé.
const { diff } = require('../../public/js/shared/state-patch');
const { settingsOf } = require('../rules/settings');
const { project } = require('../security/outbound');
const { heroesOf } = require('../rules/party');
const { journalSummary } = require('../state/journal');
const { sheetsFor } = require('../state/sheets');
const { requestsFor } = require('../rules/requests');
const { isDiscreet, maskSecrets } = require('../security/discreet');

function createCampaignSync(io, services) {
  const { roomManager, roomService, sessions, shown, sounds } = services;
  const sent = new WeakMap(); // socket → { key, seq, state }, dernier état transmis

  const tokenOf = socket => sessions.tokenFromRequest(socket.request);
  const screenBeside = (room, viewer) => [...io.sockets.sockets.values()].some(s => s.data.asScreen && s.data.roomId === room.id && tokenOf(s) === tokenOf(viewer));

  function stateFor(room, viewer, role) {
    const state = project({
      epoch: room.epoch, role, ownSlots: heroesOf(room, viewer.data.identityId).map(c => c.slot),
      characters: room.characters, map: roomManager.getMapState(room.id), ...(role !== 'screen' && { investigation: room.investigation }),
      settings: settingsOf(room), ...(role === 'mj' && { customConditions: room.customConditions || [] })
    }, viewer, roomManager, 'campaign:authoritative');
    // Déjà réduits à ce que ce participant peut lire.
    const who = { role, identityId: viewer.data.identityId };
    const tokens = new Set(state.map.tokens.map(token => token.id));
    const sound = sounds.for(room, role);
    // L'écran de table ouvert dans ce même navigateur joue déjà le son : deux fois ferait un écho.
    if (role !== 'screen' && screenBeside(room, viewer)) sound.elsewhere = true;
    const rest = { sound, sheets: sheetsFor(room, who, role === 'mj' && isDiscreet(viewer, room)), shown: shown.for(room, who), requests: requestsFor(room, who), ...(role !== 'screen' && { journal: journalSummary(room, who, id => tokens.has(id)) }) };
    if (role !== 'mj') return { ...state, ...rest };
    const secrets = { onPhone: Boolean(room.access.members[viewer.data.identityId]?.secretsOnPhone), linked: Boolean(viewer.data.linked), phone: sessions.devices(viewer.data.identityId).some(device => device.linked) };
    if (!isDiscreet(viewer, room)) return { ...state, ...rest, secrets };
    // Un titre de page réservée en dit déjà trop.
    return { ...state, ...maskSecrets(rest), journal: rest.journal.filter(page => page.shared === 'all'), secrets };
  }

  /** `always` : répondre même sans changement, pour annuler un déplacement affiché par avance. */
  function send(room, viewer, always) {
    if (!viewer.rooms.has(room.id) || sessions.fromRequest(viewer.request) !== viewer.data.identityId) return;
    const role = roomService.roleOf(viewer);
    if (!role) return;
    viewer.data.user.role = role;
    const state = stateFor(room, viewer, role);
    const previous = sent.get(viewer);
    // Restauration, changement de scène ou de rôle : repartir d'un état complet.
    const key = [room.id, room.epoch, room.activeSceneId, role, isDiscreet(viewer, room)].join('|');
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
