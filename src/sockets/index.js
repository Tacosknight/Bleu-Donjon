'use strict';
const { Server } = require('socket.io');
const registerRoomHandlers = require('./roomHandler');
const registerCharHandlers = require('./char.handler');
const registerChatHandlers = require('./chat.handler');
const registerInvHandlers = require('./inv.handler');
const registerMapHandlers = require('./map.handler');
const registerTurnHandlers = require('./turn.handler');
const registerTableHandlers = require('./table.handler');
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
  const outbound = createOutbound(io, services.roomManager, services.roomService, services.sessions);
  io.use((socket, next) => {
    const identityId = services.sessions.fromRequest(socket.request);
    if (!identityId) return next(new Error('Session requise. Rechargez la page.'));
    socket.data.identityId = identityId;
    socket.data.services = services;
    next();
  });
  const sync = createCampaignSync(io, services);
  // La table voit le résultat avant l'écriture du journal.
  function synchronize({ event, data, result, socket }) {
    if (!socket.data.roomId || data.preview) return;
    const room = services.roomManager.rooms.get(socket.data.roomId);
    if (!room) return;
    if (event === 'campaign:sync') return sync.reset(room, socket);
    const readOnly = /(:get|:get_all|:get_state|:get_conditions_catalogue|:list|:export)$/.test(event);
    if (readOnly || /^(chat:|dice:|map:(measure|clear_measure|ping|drag_token)$)/.test(event)) return;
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
    for (const register of [registerRoomHandlers, registerCharHandlers, registerChatHandlers, registerInvHandlers, registerMapHandlers, registerTurnHandlers, registerTableHandlers, registerTools]) register(outbound, guarded, services);
    guarded.on('campaign:sync', () => {});
    socket.on('error', error => console.error('[Socket error]', error.message));
  });
  services.roomManager.onPersistenceError = () => {
    for (const socket of io.sockets.sockets.values()) if (socket.data.user?.role === 'mj') socket.emit('room:save_error', { error: 'Échec de sauvegarde disque. Les dernières modifications ne sont pas garanties.' });
  };
  io.stopLatency = startLatencyMonitor(io, latency);
  return io;
}
module.exports = initSocketServer;
