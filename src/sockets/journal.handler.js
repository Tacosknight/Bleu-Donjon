'use strict';
const { randomUUID } = require('node:crypto');
const { isMemberId } = require('../rules/members');
const { assetIds } = require('../services/imageUrls');
const { isDiscreet } = require('../security/discreet');
const { pagesOf } = require('../state/journal');

/** Journal partagé, et image montrée à la table. */
function registerJournalHandlers(_io, socket, { roomManager, assetService, shown }) {
  const on = (event, handler) => socket.on(event, (data, callback) => {
    try {
      const viewer = { role: socket.data.user?.role, identityId: socket.data.identityId };
      callback?.({ success: true, ...handler(socket.data.roomId, data || {}, viewer) });
    } catch (error) { callback?.({ success: false, error: error.message, ...(error.stale && { stale: true }) }); }
  });
  const gm = handler => (roomId, data, viewer) => {
    if (viewer.role !== 'mj') throw new Error('Action réservée au Maître du Jeu.');
    return handler(roomId, data, viewer);
  };
  /** Sur l'ordinateur discret, une page réservée se lit et s'écrit seulement depuis le téléphone. */
  const discreet = (roomId, pageId) => {
    const room = roomManager.getRoom(roomId);
    if (!isDiscreet(socket, room)) return false;
    if (pagesOf(room).find(page => page.id === pageId)?.rights.default === 'none') throw new Error('Cette page est réservée : ouvrez-la sur votre téléphone.');
    return true;
  };
  on('journal:read', (roomId, { pageId }, viewer) => { discreet(roomId, pageId); return { page: roomManager.readPage(roomId, viewer, pageId) }; });
  on('journal:save', (roomId, data, viewer) => {
    // Ses notes privées ne lui sont pas montrées : il ne peut donc pas les réécrire.
    if (discreet(roomId, data.pageId)) delete data.fields?.gmNotes;
    return { page: roomManager.savePage(roomId, viewer, data, {
    author: String(socket.data.user?.username || '').slice(0, 60),
    canUse: url => viewer.role === 'mj' || assetService.visible(roomManager.getRoom(roomId), viewer, url)
    }) };
  });
  on('journal:delete', gm((roomId, { pageId }) => { roomManager.removePage(roomId, pageId); }));

  // Gardée en mémoire : après un redémarrage, l'image n'est simplement plus affichée.
  on('image:show', gm((roomId, { url, title = '', to = null }) => {
    const id = typeof url === 'string' && [...assetIds(url)][0];
    if (!id || !Object.hasOwn(roomManager.getRoom(roomId).assets || {}, id)) throw new Error('Image introuvable.');
    if (typeof title !== 'string' || title.length > 120) throw new Error('Titre : 120 caractères maximum.');
    if (to !== null && (!Array.isArray(to) || !to.length || to.length > 40 || !to.every(isMemberId))) throw new Error('Choisissez au moins un participant.');
    shown.set(roomId, { id: randomUUID(), url, title: title.trim(), to });
  }));
  on('image:hide', gm(roomId => { shown.delete(roomId); }));
}
module.exports = registerJournalHandlers;
