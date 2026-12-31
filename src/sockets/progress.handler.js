'use strict';
const { randomUUID } = require('node:crypto');
const { isDiscreet } = require('../security/discreet');

/** Expérience, niveaux et repos : le MJ décide, la table l'apprend dans le journal. */
function registerProgressHandlers(io, socket, { roomManager }) {
  const on = (event, action) => socket.on(event, (data, callback) => {
    try {
      if (socket.data.user?.role !== 'mj') throw new Error('Action réservée au MJ.');
      callback?.({ success: true, ...action(socket.data.roomId, data || {}) });
    } catch (error) { callback?.({ success: false, error: error.message }); }
  });
  const say = (roomId, text) => io.to(roomId).emit('chat:broadcast', { id: randomUUID(), sender: 'Récit', text, color: '#f59e0b', isMJ: true, timestamp: new Date().toISOString() });
  // Un ordinateur « discret » ne reçoit pas la liste des vaincus : il ne la partage pas non plus.
  const holds = roomId => { if (isDiscreet(socket, roomManager.getRoom(roomId))) throw new Error('L’expérience se partage depuis votre téléphone.'); };

  on('xp:share', (roomId, data) => {
    holds(roomId);
    const { each, heroes } = roomManager.shareXp(roomId, data);
    say(roomId, heroes.length > 1 ? `Expérience : ${each} PX chacun pour ${heroes.join(', ')}.` : `Expérience : ${each} PX pour ${heroes[0]}.`);
    return { each };
  });
  on('xp:drop', (roomId, data) => { holds(roomId); roomManager.dropFallen(roomId, data); });
  on('hero:level', (roomId, data) => {
    const { name, level } = roomManager.levelUp(roomId, data);
    say(roomId, `${name} passe au niveau ${level}.`);
    if (roomManager.getSettings(roomId).moments) io.to(roomId).emit('table:moment', { kind: 'level', who: name, level });
  });
  on('rest:short', (roomId, data) => {
    const healed = roomManager.restShort(roomId, data), rested = healed.filter(({ hp, dice }) => hp || dice);
    for (const { name, hp, dice } of rested) {
      const what = `Repos court : ${name} récupère ${hp} PV`;
      say(roomId, !dice ? `${what}.` : dice === 1 ? `${what} en dépensant 1 dé de vie.` : `${what} en dépensant ${dice} dés de vie.`);
    }
    if (!rested.length) say(roomId, 'Repos court terminé.');
    return { healed };
  });
  on('rest:long', (roomId, data) => { say(roomId, `Repos long terminé pour ${roomManager.restLong(roomId, data).join(', ')}.`); });
}
module.exports = registerProgressHandlers;
