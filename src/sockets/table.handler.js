'use strict';
const { isUserMJ } = require('./context');

/** Réglages de campagne et outils de préparation du MJ. */
function registerTableHandlers(io, socket, { roomManager, undo }) {
  function on(event, handler, { gm = true } = {}) {
    socket.on(event, (data, callback) => {
      try {
        const roomId = socket.data.roomId;
        if (gm && !isUserMJ(socket, roomId)) throw new Error('Action réservée au Maître du Jeu.');
        callback?.({ success: true, ...handler(roomId, data || {}) });
      } catch (err) { callback?.({ success: false, error: err.message }); }
    });
  }

  on('campaign:update_settings', (roomId, { settings }) => {
    const updated = roomManager.updateSettings(roomId, settings);
    io.to(roomId).emit('campaign:settings_updated', { settings: updated });
    return { settings: updated };
  });
  on('condition:create', (roomId, { condition }) => ({ condition: roomManager.addCustomCondition(roomId, condition) }));
  on('condition:delete', (roomId, { conditionId }) => { roomManager.removeCustomCondition(roomId, conditionId); });

  on('map:duplicate_token', (roomId, { tokenId, count }) => {
    const tokens = roomManager.duplicateToken(roomId, tokenId, count ?? 1);
    for (const token of tokens) io.to(roomId).emit('map:token_added', { roomId, token });
    return { tokens };
  });
  // La carte complète suit chaque commande : aucun événement propre n'est diffusé,
  // et une note du MJ ne quitte donc jamais sa projection.
  on('map:update_trap', (roomId, { trapId, fields }) => ({ trap: roomManager.updateTrap(roomId, trapId, fields) }));
  on('map:update_zone', (roomId, { zoneId, fields }) => ({ zone: roomManager.updateZone(roomId, zoneId, fields) }));
  on('map:update_light', (roomId, { lightId, fields }) => ({ light: roomManager.updateLight(roomId, lightId, fields) }));
  on('scene:configure', (roomId, { sceneId, ...changes }) => {
    const { grid, background, start, showWalls } = roomManager.configureScene(roomId, sceneId || roomManager.getRoom(roomId).activeSceneId, changes);
    return { grid, background, start, showWalls };
  });
  on('map:undo', roomId => undo.undo(roomId, socket.data.identityId));
  on('note:add', (roomId, { note }) => ({ note: roomManager.addNote(roomId, note) }));
  on('note:update', (roomId, { noteId, fields }) => ({ note: roomManager.updateNote(roomId, noteId, fields) }));
  on('note:remove', (roomId, { noteId }) => { roomManager.removeNote(roomId, noteId); });

  const personal = { gm: false };
  // Carte X : la table est prévenue, jamais de qui. Ni journal, ni nom, ni trace.
  on('safety:raise', roomId => {
    const now = Date.now();
    if (now - (socket.data.safetyRaised || 0) < 30000) throw new Error('La table vient d’être prévenue.');
    socket.data.safetyRaised = now;
    io.to(roomId).emit('safety:raised', {});
  }, personal);
  on('dice:saved_list', roomId => ({ rolls: roomManager.getSavedRolls(roomId, socket.data.identityId) }), personal);
  on('dice:save', (roomId, { roll }) => ({ rolls: roomManager.saveRoll(roomId, socket.data.identityId, roll) }), personal);
  on('dice:delete', (roomId, { rollId }) => ({ rolls: roomManager.deleteRoll(roomId, socket.data.identityId, rollId) }), personal);
}
module.exports = registerTableHandlers;
