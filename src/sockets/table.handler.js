'use strict';
const { isUserMJ } = require('./context');
const { isDiscreet } = require('../security/discreet');

/** Réglages de campagne et outils de préparation du MJ. */
function registerTableHandlers(io, socket, { roomManager, undo, copied }) {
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
  /** PV d'une créature, en plus ou en moins : deux appuis rapides, ou deux appareils, s'additionnent. */
  on('map:adjust_hp', (roomId, { tokenId, change }) => {
    const token = roomManager.getMapState(roomId).tokens.find(t => t.id === tokenId);
    if (!token) throw new Error('Pion introuvable.');
    if (!Number.isInteger(change) || Math.abs(change) > 9999) throw new Error('Changement de PV invalide.');
    return { token: roomManager.updateToken(roomId, tokenId, { hp: Math.max(0, Math.min(token.maxHp > 0 ? token.maxHp : 9999, (Number(token.hp) || 0) + change)) }) };
  });
  // Actions sur plusieurs pions : une seule commande, donc une seule annulation.
  on('group:adjust_hp', (roomId, { tokenIds, change }) => ({ count: roomManager.adjustGroup(roomId, tokenIds, change), change }));
  on('group:hide', (roomId, { tokenIds, hidden }) => ({ count: roomManager.hideGroup(roomId, tokenIds, hidden === true) }));
  on('group:set_condition', (roomId, { tokenIds, conditionId, duration = 3 }) => ({ count: roomManager.markGroup(roomId, tokenIds, conditionId, duration) }));
  on('group:remove_condition', (roomId, { tokenIds, conditionId }) => ({ count: roomManager.markGroup(roomId, tokenIds, conditionId) }));
  on('group:remove', (roomId, { tokenIds }) => ({ count: roomManager.removeGroup(roomId, tokenIds) }));
  on('group:copy', (roomId, { tokenIds }) => {
    const tokens = roomManager.copyGroup(roomId, tokenIds);
    if (!copied.has(roomId)) copied.set(roomId, new Map());
    copied.get(roomId).set(socket.data.identityId, tokens);
    return { count: tokens.length };
  });
  on('group:paste', (roomId, { center }) => {
    const tokens = copied.get(roomId)?.get(socket.data.identityId);
    if (!tokens) throw new Error('Copiez d’abord des pions.');
    return { tokenIds: roomManager.pasteGroup(roomId, tokens, center).map(t => t.id) };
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
  const notesHere = roomId => { if (isDiscreet(socket, roomManager.getRoom(roomId))) throw new Error('Vos notes sont sur votre téléphone.'); };
  on('note:add', (roomId, { note }) => (notesHere(roomId), { note: roomManager.addNote(roomId, note) }));
  on('note:update', (roomId, { noteId, fields }) => (notesHere(roomId), { note: roomManager.updateNote(roomId, noteId, fields) }));
  on('note:remove', (roomId, { noteId }) => { notesHere(roomId); roomManager.removeNote(roomId, noteId); });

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
