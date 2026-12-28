'use strict';
const { heroesOf } = require('../rules/party');
const { createExample } = require('../state/example');
const { projectMap } = require('../security/projections');
function registerRoomHandlers(io, socket, services) {
  const { roomManager, roomService, chatLog, assetService, shareableOrigins = () => [] } = services;
  socket.on('room:create', async (data, callback) => {
    try {
      const roomId = String(data?.roomId || '').trim();
      await roomService.create(roomId, socket.data.identityId);
      callback?.({ success: true, roomId });
    } catch (error) { callback?.({ success: false, error: error.message }); }
  });
  socket.on('room:create_example', async (data, callback) => {
    try { callback?.({ success: true, roomId: await createExample(services, socket.data.identityId, data?.language, data?.scenario) }); }
    catch (error) { callback?.({ success: false, error: error.message }); }
  });
  socket.on('room:join', async (data, callback) => {
    try {
      const roomId = String(data?.roomId || '').trim();
      const username = String(data?.username || '').trim();
      if (!username || username.length > 80) throw new Error('Pseudo invalide.');
      const asScreen = data.view === 'screen';
      const known = roomService.membership(roomId, socket.data.identityId)?.role;
      if (asScreen && known && !['mj', 'screen'].includes(known)) throw new Error('Ce navigateur est déjà inscrit à cette table. Ouvrez l’écran dans un autre navigateur ou une fenêtre privée.');
      if (data.invitationCode) await roomService.accept(roomId, socket.data.identityId, data.invitationCode);
      if (!roomService.membership(roomId, socket.data.identityId)) throw new Error('Invitation requise, ou campagne historique à rattacher localement.');
      if (asScreen && !['mj', 'screen'].includes(roomService.membership(roomId, socket.data.identityId).role)) throw new Error('Cette invitation n’est pas celle d’un écran de table.');
      if (socket.data.roomId) { await socket.leave(socket.data.roomId); await roomService.removeUser(socket.id); }
      const { user } = await roomService.joinRoom(roomId, { socketId: socket.id, identityId: socket.data.identityId, username, role: asScreen ? 'screen' : undefined });
      services.openChats.set(roomId, await chatLog.open(roomId));
      await socket.join(roomId);
      socket.data.roomId = roomId;
      socket.data.asScreen = asScreen;
      socket.data.user = user;
      const game = roomManager.rooms.get(roomId);
      const heroes = heroesOf(game, user.identityId);
      for (const hero of heroes) hero.socketId = socket.id;
      const character = heroes[0] || null;
      const room = { id: roomId, users: roomService.getRoom(roomId).users.map(({ identityId, ...u }) => u) };
      const characters = roomManager.getCharacters(roomId);
      io.to(roomId).emit('room:user_joined', { room, user, characters, isSaved: game.isSaved });
      io.to(roomId).emit('char:sync_all', { roomId, characters });
      callback?.({ success: true, room, user, character, ownSlots: heroes.map(c => c.slot), frame: services.screenFrames.get(roomId) || null, characters, map: roomManager.getMapState(roomId), isSaved: game.isSaved, epoch: game.epoch, serverTime: Date.now(), owner: roomService.isOwner(roomId, user.identityId),
        settings: roomManager.getSettings(roomId), ...(user.role === 'mj' && { customConditions: game.customConditions || [], example: game.example || null }) });
    } catch (error) { callback?.({ success: false, error: error.message }); }
  });
  socket.on('room:save', async (data, callback) => {
    try {
      await roomManager.saveRoom(socket.data.roomId);
      io.to(socket.data.roomId).emit('room:saved', { roomId: socket.data.roomId, timestamp: new Date().toISOString() });
      callback?.({ success: true });
    } catch (error) { callback?.({ success: false, error: error.message }); }
  });
  socket.on('room:invite', async (data, callback) => {
    try { callback?.({ success: true, code: await roomService.invite(socket.data.roomId, socket.data.identityId, data?.characterId, data?.as, data?.replaces), origins: shareableOrigins(), internet: services.internet.shared }); }
    catch (error) { callback?.({ success: false, error: error.message }); }
  });
  const answer = action => async (data, callback) => {
    try { callback?.({ success: true, ...await action(data || {}, socket.data.roomId) }); }
    catch (error) { callback?.({ success: false, error: error.message }); }
  };
  const screensOf = roomId => roomService.getRoom(roomId).users.filter(u => u.role === 'screen').length;
  const announceUsers = roomId => io.to(roomId).emit('room:user_left', { room: { id: roomId, users: roomService.getRoom(roomId).users }, characters: roomManager.getCharacters(roomId) });
  socket.on('room:members:list', answer((_data, roomId) => ({
    ...roomService.members(roomId),
    media: { used: assetService.used(roomManager.rooms.get(roomId)), quota: assetService.quota }
  })));
  socket.on('room:set_role', answer(async ({ memberId, as }, roomId) => { // `role` est toujours effacé des données reçues
    await roomService.setRole(roomId, socket.data.identityId, memberId, as);
    announceUsers(roomId);
    return roomService.members(roomId);
  }));
  // Sans attendre la réponse du réseau : les commandes de la table passent l'une après l'autre.
  socket.on('room:check_link', (data, callback) => {
    services.checkLink(String(data?.address || '').trim().slice(0, 300), socket.handshake.headers.origin)
      .then(result => callback?.({ success: true, result }), () => callback?.({ success: false, error: 'Test impossible.' }));
  });
  // Cadrage de l'écran de table, en coordonnées du plateau : chaque écran l'adapte à ses dimensions.
  socket.on('screen:frame', answer((data, roomId) => {
    // Le téléphone demande à l'ordinateur du MJ de montrer ce qu'il a sous les yeux.
    if (data.fromComputer) {
      const [computer] = services.live.devicesOf(roomId, socket.data.identityId, false).filter(s => s.id !== socket.id).slice(-1);
      if (!computer) throw new Error('Votre ordinateur n’est pas ouvert à cette table.');
      computer.emit('screen:view_request', {});
      return { screens: screensOf(roomId) };
    }
    if (data.follow !== undefined) {
      const room = roomManager.getRoom(roomId);
      // « turn » suit le combattant dont c'est le tour ; sinon un pion que la table voit déjà.
      if (data.follow !== 'turn' && !projectMap(room, { role: 'screen' }).tokens.some(t => t.id === data.follow)) throw new Error('La table ne voit pas ce pion.');
      const followed = { follow: data.follow, sceneId: room.activeSceneId };
      services.screenFrames.set(roomId, followed);
      io.to(roomId).emit('screen:framed', { frame: followed });
      return { screens: screensOf(roomId) };
    }
    const frame = data.whole ? null : { sceneId: roomManager.getRoom(roomId).activeSceneId, x: data.x, y: data.y, w: data.w, h: data.h };
    if (frame && !['x', 'y', 'w', 'h'].every(key => Number.isFinite(frame[key]) && Math.abs(frame[key]) < 1e6) || frame?.w <= 0 || frame?.h <= 0) throw new Error('Cadrage invalide.');
    if (frame) services.screenFrames.set(roomId, frame); else services.screenFrames.delete(roomId);
    io.to(roomId).emit('screen:framed', { frame });
    return { screens: screensOf(roomId) };
  }));
  /** Garder messages privés, jets cachés et notes sur le téléphone lié, ou les réafficher partout. */
  socket.on('device:secrets', answer(({ onPhone }, roomId) => {
    const member = roomService.membership(roomId, socket.data.identityId);
    if (typeof onPhone !== 'boolean') throw new Error('Réglage invalide.');
    if (onPhone && !services.live.devicesOf(roomId, socket.data.identityId, true).length) throw new Error('Ouvrez d’abord la table sur un téléphone lié par QR code.');
    if (onPhone) member.secretsOnPhone = true; else delete member.secretsOnPhone;
    roomManager.triggerAutoSave(roomId);
  }));
  socket.on('room:assign', answer(async ({ memberId, characterIds }, roomId) => {
    await roomService.assign(roomId, memberId, characterIds);
    return roomService.members(roomId);
  }));
  socket.on('room:revoke', answer(async ({ memberId, invitations }, roomId) => {
    if (invitations) await roomService.cancelInvitations(roomId);
    if (memberId) {
      const identityId = await roomService.revoke(roomId, memberId, socket.data.identityId);
      await services.live.dismiss(roomId, identityId, 'Le MJ vous a retiré de cette table.');
      announceUsers(roomId);
    }
    return roomService.members(roomId);
  }));
  socket.on('disconnect', async () => {
    const result = await roomService.removeUser(socket.id);
    if (!result) return;
    io.to(result.roomId).emit('room:user_left', { user: result.user, room: { id: result.roomId, users: result.room.users }, characters: roomManager.getCharacters(result.roomId) });
  });
}
module.exports = registerRoomHandlers;
