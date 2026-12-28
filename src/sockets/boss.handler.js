'use strict';
const path = require('node:path');
const { isDiscreet } = require('../security/discreet');
const { BOSSES } = require('../../public/js/shared/bosses');
const { memberIdOf } = require('../rules/members');

/** Combat de boss. Toutes ces commandes sont réservées au MJ ; un ordinateur sans secrets ne le mène pas. */
function registerBossHandlers(io, socket, { roomManager, assetService, live }) {
  const on = (event, action) => socket.on(event, async (data, callback) => {
    try {
      if (socket.data.user?.role !== 'mj') throw new Error('Action réservée au MJ.');
      const room = roomManager.getRoom(socket.data.roomId);
      if (isDiscreet(socket, room)) throw new Error('Le boss se dirige depuis votre téléphone.');
      callback?.({ success: true, ...await action(room.id, data || {}) });
    } catch (error) { callback?.({ success: false, error: error.message }); }
  });
  on('boss:place', (roomId, data) => { const { boss, token } = roomManager.placeBoss(roomId, data); return { bossId: boss.id, tokenId: token.id }; });
  on('boss:scene', async (roomId, data) => {
    if (!Object.hasOwn(BOSSES, data.key)) throw new Error('Boss inconnu.');
    const room = roomManager.getRoom(roomId), { name } = BOSSES[data.key].map;
    const image = await assetService.addFile(room, path.join(__dirname, '../data/bosses', `${data.key}.webp`), { name, by: memberIdOf(room.id, socket.data.identityId) });
    if (!image) throw new Error('La carte de l’arène est introuvable.');
    let scene;
    try { scene = roomManager.addBossScene(roomId, data, { name, backgroundUrl: assetService.urlOf(roomId, image.id) }); }
    catch (error) { delete room.assets[image.id]; await assetService.removeFiles([image.id]); throw error; }
    live.sceneAdded(roomId, scene);
    return { sceneId: scene.id, name };
  });
  on('boss:end', (roomId, { bossId }) => { roomManager.endBoss(roomId, bossId); });
  on('boss:refuge', (roomId, { bossId, ...data }) => { roomManager.setRefuge(roomId, bossId, data); });
  on('boss:arena', (roomId, { bossId, at }) => { roomManager.centerArena(roomId, bossId, at); });
  on('boss:announce', (roomId, data) => { roomManager.announceBoss(roomId, data); });
  on('boss:cancel', (roomId, { bossId }) => {
    const { boss, attack, cells } = roomManager.cancelBoss(roomId, bossId);
    if (attack) io.to(roomId).emit('boss:event', { type: 'cancelled', boss, attack, pendingCells: cells, why: 'gm' });
  });
  on('boss:strike', (roomId, data) => {
    const { boss, token, attack, cells, safe, aim, angle, targets } = roomManager.strikeBoss(roomId, data);
    io.to(roomId).emit('boss:event', { type: 'strike', boss, attack: attack.id, cells, safe, from: { x: token.x, y: token.y, size: token.size }, aim, angle });
    return { touched: targets.length };
  });
  on('boss:resolve', (roomId, data) => { roomManager.resolveBoss(roomId, data); });
  on('boss:hurt', (roomId, data) => roomManager.hurtBoss(roomId, data));
}
module.exports = registerBossHandlers;
