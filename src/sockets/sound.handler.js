'use strict';

/** Musiques et bruitages : tout se commande depuis un appareil du MJ. */
function registerSoundHandlers(io, socket, { roomManager, roomService, sounds }) {
  const on = (event, action) => socket.on(event, async (data, callback) => {
    try {
      if (socket.data.user?.role !== 'mj') throw new Error('Action réservée au Maître du Jeu.');
      callback?.({ success: true, ...await action(roomManager.getRoom(socket.data.roomId), data || {}) });
    } catch (error) { callback?.({ success: false, error: error.message }); }
  });
  const noScreen = room => sounds.of(room).output === 'screen' && !roomService.getRoom(room.id).users.some(user => user.role === 'screen');

  on('sound:play', (room, { soundId }) => {
    const effect = sounds.play(room, soundId);
    if (effect) io.to(room.id).emit('sound:effect', effect);
    return { noScreen: noScreen(room) };
  });
  on('sound:stop', (room, { all }) => {
    sounds.stop(room);
    if (all) io.to(room.id).emit('sound:hush', {});
  });
  on('sound:configure', (room, data) => { sounds.configure(room, data); return { noScreen: noScreen(room) }; });
  on('sound:update', (room, { soundId, fields }) => { sounds.update(room, soundId, fields || {}); });
  on('sound:delete', async (room, { soundId }) => { await sounds.remove(room, soundId); });
}
module.exports = registerSoundHandlers;
