'use strict';
const { Server } = require('socket.io');
const registerRoomHandlers = require('./roomHandler');
const registerCharHandlers = require('./char.handler');
const registerChatHandlers = require('./chat.handler');
const registerInvHandlers = require('./inv.handler');
const registerMapHandlers = require('./map.handler');
const registerTurnHandlers = require('./turn.handler');
const registerTableHandlers = require('./table.handler');
const registerJournalHandlers = require('./journal.handler');
const registerSoundHandlers = require('./sound.handler');
const registerSheetHandlers = require('./sheet.handler');
const registerSrdHandlers = require('./srd.handler');
const registerSpellHandlers = require('./spell.handler');
const registerLockHandlers = require('./lock.handler');
const registerBossHandlers = require('./boss.handler');
const registerMonsterHandlers = require('./monster.handler');
const registerFormHandlers = require('./form.handler');
const registerRandomTableHandlers = require('./randomTable.handler');
const registerRequestHandlers = require('./request.handler');
const registerProgressHandlers = require('./progress.handler');
const registerShopHandlers = require('./shop.handler');
const registerTools = require('./tools.handler');
const { installGuard } = require('../security/authorization');
const { createCampaignSync } = require('./campaignSync');
const { startLatencyMonitor } = require('./latency');
const { recordCommand } = require('../security/commandJournal');
const { createOutbound, project } = require('../security/outbound');

function initSocketServer(httpServer, services, { isAllowedOrigin = origin => !origin, latency } = {}) {
  const io = new Server(httpServer, {
    maxHttpBufferSize: 6 * 1024 * 1024,
    allowRequest: (req, callback) => callback(null, isAllowedOrigin(req.headers.origin, req.headers.host))
  });
  // Tout message ou jet diffusé est conservé avec ses destinataires. Le journal est ouvert dès l'arrivée à la table.
  const record = (roomId, event, payload, identities) => {
    const log = services.openChats.get(roomId);
    if (!log || (event !== 'chat:broadcast' && event !== 'dice:result')) return payload;
    // Une annonce sans identifiant ne concerne que le MJ (voir project()).
    const masters = () => Object.entries(services.roomManager.rooms.get(roomId).access.members).filter(([, m]) => m.role === 'mj').map(([id]) => id);
    const to = identities || (event === 'chat:broadcast' && !payload.id ? masters() : null);
    return { ...payload, seq: services.chatLog.append(log, roomId, event, payload, to) };
  };
  const outbound = createOutbound(io, services.roomManager, services.roomService, services.sessions, record);
  io.use((socket, next) => {
    const identityId = services.sessions.fromRequest(socket.request);
    if (!identityId) return next(new Error('Session requise. Rechargez la page.'));
    socket.data.identityId = identityId;
    socket.data.linked = services.sessions.isLinked(services.sessions.tokenFromRequest(socket.request));
    socket.data.services = services;
    next();
  });
  const sync = createCampaignSync(io, services);
  // La table voit le résultat avant l'écriture du journal.
  const settled = new WeakMap(); // PV en attente du MJ, tels que déjà envoyés
  function synchronize({ event, data, result, socket }) {
    if (!socket.data.roomId || data.preview) return;
    const room = services.roomManager.rooms.get(socket.data.roomId);
    if (!room) return;
    if (event === 'campaign:sync') return sync.reset(room, socket);
    // Un jet ou un sort bref ne change pas la carte, sauf s'il laisse des PV à régler au MJ.
    const waiting = JSON.stringify([room.map.blows || [], room.requests || [], room.map.currentTurn?.used, room.map.turnSystem?.reactions]), due = waiting !== (settled.get(room) || '[[],[],null,null]');
    settled.set(room, waiting);
    if (due) return sync.push(room, socket);
    if (event === 'spell:cast' && !result?.stays) return; // un sort bref ne laisse rien sur la carte
    const readOnly = /(:get|:read|:get_all|:get_state|:get_conditions_catalogue|:list|:export)$/.test(event);
    if (readOnly || /^(chat:|dice:|safety:|table:|group:copy$|lock:(?!set|restore)|map:(measure|clear_measure|ping|drag_token)$)/.test(event)) return;
    // Un déplacement refusé est aussi confirmé, pour annuler la position affichée par avance.
    if (result?.success === false && event !== 'map:move_token') return;
    sync.push(room, socket);
  }
  io.on('connection', socket => {
    installGuard(socket, services, (value, viewer) => project(value, viewer, services.roomManager), async ({ event, data, result, before }) => {
      synchronize({ event, data, result, socket });
      try { await recordCommand({ event, data, result, before, socket, services }); }
      catch (error) {
        services.roomManager.lastPersistenceError = error;
        services.roomManager.onPersistenceError(error);
      }
    });
    const guarded = outbound.socketFor(socket);
    for (const register of [registerRoomHandlers, registerRequestHandlers, registerCharHandlers, registerChatHandlers, registerInvHandlers, registerMapHandlers, registerTurnHandlers, registerTableHandlers, registerJournalHandlers, registerSoundHandlers, registerSheetHandlers, registerSrdHandlers, registerSpellHandlers, registerLockHandlers, registerFormHandlers, registerBossHandlers, registerMonsterHandlers, registerRandomTableHandlers, registerProgressHandlers, registerShopHandlers, registerTools]) register(outbound, guarded, services);
    guarded.on('campaign:sync', () => {});
    // Écran fermé : l'ordinateur qui l'affichait reprend le son.
    socket.on('disconnect', () => { if (socket.data.asScreen) services.live.refresh(socket.data.roomId); });
    socket.on('error', error => console.error('[Socket error]', error.message));
  });
  /** Fait quitter la table à un participant, ou à tous. */
  async function dismiss(roomId, message, concerns = () => true) {
    for (const socket of io.sockets.sockets.values()) {
      if (socket.data.roomId !== roomId || !concerns(socket)) continue;
      socket.data.roomId = null;
      socket.data.user = null;
      await socket.leave(roomId);
      await services.roomService.removeUser(socket.id);
      socket.emit('room:closed_by_mj', { message });
    }
  }
  services.live = {
    refresh(roomId) { const room = services.roomManager.rooms.get(roomId); if (room) sync.push(room); },
    restored(roomId, result) {
      outbound.to(roomId).emit('room:restored', { roomId, ...result });
      sync.push(services.roomManager.rooms.get(roomId));
    },
    /** La réponse du MJ, ou l'abandon d'une demande, ne va qu'à son auteur. */
    requestAnswered(roomId, { ownerId, what, title, reason, lines, data }, accepted, why = null) {
      outbound.toIdentities(roomId, [ownerId]).emit('request:answered', { accepted, what, ...(title && { title }), ...(what === 'sale' && accepted && { price: data.price }), ...(reason && { reason }), ...(lines && { labels: lines.map(line => line.label) }), ...(why && { why }) });
    },
    playerSocket: (roomId, identityId) => [...io.sockets.sockets.values()].find(s => s.data.roomId === roomId && s.data.identityId === identityId && services.roomService.roleOf(s) === 'player') || null,
    monsterEvent(roomId, note) { outbound.to(roomId).emit('monster:event', note); },
    bossEvent(roomId, note) { outbound.to(roomId).emit('boss:event', note); },
    spellEnded(roomId, spell) { outbound.to(roomId).emit('spell:ended', { spell }); },
    /** Scène importée par HTTP : même suite que pour une scène créée à la table. */
    sceneAdded(roomId, scene) {
      outbound.to(roomId).emit('scene:created', { scene, ...services.roomManager.getScenes(roomId) });
      sync.push(services.roomManager.rooms.get(roomId));
    },
    async close(roomId, message) {
      services.screenFrames.delete(roomId);
      services.shown.delete(roomId);
      services.draws.delete(roomId);
      services.copied.delete(roomId);
      services.casts.close(roomId);
      services.sounds.close(roomId);
      services.openChats.delete(roomId);
      await dismiss(roomId, message);
      await services.roomService.deleteRoom(roomId);
    },
    /** Un appareil vient d'être lié ou retiré : les autres navigateurs de cette identité l'apprennent. */
    devicesChanged(identityId) {
      const rooms = new Set([...io.sockets.sockets.values()].filter(s => s.data.identityId === identityId && s.data.roomId).map(s => s.data.roomId));
      for (const roomId of rooms) services.live.refresh(roomId);
    },
    /** Coupe aussitôt les connexions dont la session vient d'être retirée. */
    dropRevoked() {
      for (const socket of io.sockets.sockets.values()) if (!services.sessions.fromRequest(socket.request)) { socket.emit('session:revoked'); socket.disconnect(true); }
    },
    tell(identityId, event, payload) {
      for (const socket of io.sockets.sockets.values()) if (socket.data.identityId === identityId) socket.emit(event, payload);
    },
    /** Navigateurs du MJ ouverts à cette table : l'ordinateur, ou les appareils liés. */
    devicesOf: (roomId, identityId, linked) => [...io.sockets.sockets.values()].filter(s => s.data.roomId === roomId && s.data.identityId === identityId && !s.data.asScreen && Boolean(s.data.linked) === linked),
    dismiss: (roomId, identityId, message) => dismiss(roomId, message, socket => socket.data.identityId === identityId)
  };
  services.internet.onChange = state => {
    for (const socket of io.sockets.sockets.values()) if (services.roomService.roleOf(socket) === 'mj') socket.emit('internet:state', state);
  };
  services.locks.services = services;
  services.locks.onOpen = (room, text) => {
    // Sans identifiant, l'annonce ne va qu'au MJ : les autres voient la porte s'ouvrir s'ils la voient.
    outbound.to(room.id).emit('chat:broadcast', { sender: 'Serrure', text, color: '#f59e0b', isMJ: false, timestamp: new Date().toISOString() });
    services.live.refresh(room.id);
  };
  services.roomManager.onPersistenceError = (_error, roomId) => {
    for (const socket of io.sockets.sockets.values()) if (services.roomService.roleOf(socket) === 'mj' && (!roomId || socket.data.roomId === roomId)) socket.emit('room:save_error', { error: 'Échec de sauvegarde disque. Les dernières modifications ne sont pas garanties.' });
  };
  io.stopLatency = startLatencyMonitor(io, latency);
  return io;
}
module.exports = initSocketServer;
