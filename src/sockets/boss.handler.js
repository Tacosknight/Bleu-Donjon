'use strict';
const path = require('node:path');
const { isDiscreet } = require('../security/discreet');
const { BOSSES, OWN, centerOf } = require('../../public/js/shared/bosses');
const { lookOf } = require('../rules/bosses');
const { memberIdOf } = require('../rules/members');
const { heroesOf } = require('../rules/party');
const { projectMap } = require('../security/projections');

/** Combat de boss. Sauf `boss:destroy`, ces commandes sont réservées au MJ ; un ordinateur sans secrets ne le mène pas. */
function registerBossHandlers(io, socket, { roomManager, assetService, library, live }) {
  const on = (event, action) => socket.on(event, async (data, callback) => {
    try {
      if (socket.data.user?.role !== 'mj') throw new Error('Action réservée au MJ.');
      const room = roomManager.getRoom(socket.data.roomId);
      if (isDiscreet(socket, room)) throw new Error('Le boss se dirige depuis votre téléphone.');
      callback?.({ success: true, ...await action(room.id, data || {}) });
    } catch (error) { callback?.({ success: false, error: error.message }); }
  });
  /** Boss choisi dans la bibliothèque du MJ : sa définition vient du serveur, jamais de la demande. */
  const withOwn = async (roomId, { own: _own, ...data }) => (data.key === OWN ? { ...data, own: await library.boss(socket.data.identityId, roomManager.getRoom(roomId), data.modelId) } : data);
  on('boss:place', async (roomId, input) => { const data = await withOwn(roomId, input), { boss, token } = roomManager.placeBoss(roomId, data); return { bossId: boss.id, tokenId: token.id }; });
  on('boss:scene', async (roomId, input) => {
    const place = input.key === OWN ? input.arena : input.key;
    if (!Object.hasOwn(BOSSES, place)) throw new Error(input.key === OWN ? 'Arène inconnue.' : 'Boss inconnu.');
    const data = { ...await withOwn(roomId, input), arena: place }, room = roomManager.getRoom(roomId), { name } = BOSSES[place].map;
    const image = await assetService.addFile(room, path.join(__dirname, '../data/bosses', `${place}.webp`), { name, by: memberIdOf(room.id, socket.data.identityId) });
    if (!image) throw new Error('La carte de l’arène est introuvable.');
    let scene;
    try { scene = roomManager.addBossScene(roomId, data, { name, backgroundUrl: assetService.urlOf(roomId, image.id) }); }
    catch (error) { delete room.assets[image.id]; await assetService.removeFiles([image.id]); throw error; }
    live.sceneAdded(roomId, scene);
    return { sceneId: scene.id, name };
  });
  on('boss:end', (roomId, { bossId }) => { roomManager.endBoss(roomId, bossId); });
  on('boss:refuge', (roomId, { bossId, ...data }) => { roomManager.setRefuge(roomId, bossId, data); });
  on('boss:post', (roomId, { bossId, ...data }) => { roomManager.setPost(roomId, bossId, data); });
  on('boss:steady', (roomId, { bossId }) => { roomManager.steadyBoss(roomId, bossId); });
  on('boss:seal', (roomId, data) => { const { boss } = roomManager.sealHead(roomId, data); io.to(roomId).emit('boss:event', { type: 'head', boss, head: data.head, state: 'sealed' }); });
  on('boss:arena', (roomId, { bossId, at }) => { roomManager.centerArena(roomId, bossId, at); });
  on('boss:announce', (roomId, data) => { roomManager.announceBoss(roomId, data); });
  on('boss:cancel', (roomId, { bossId }) => {
    const { boss, attack, look, cells } = roomManager.cancelBoss(roomId, bossId);
    io.to(roomId).emit('boss:event', { type: 'cancelled', boss, attack, look, pendingCells: cells, why: 'gm' });
  });
  on('boss:strike', (roomId, data) => {
    const { boss, token, attack, cells, safe, aim, angle, targets, rolls, echo, spots, post } = roomManager.strikeBoss(roomId, data);
    io.to(roomId).emit('boss:event', { type: 'strike', boss, attack: attack.id, ...lookOf(boss, attack.id), targets: rolls, cells, safe, from: { x: token.x, y: token.y, size: token.size }, aim, angle, ...(spots && { spots }), ...(post && { post }) });
    return { touched: targets.length, ...(echo !== null && { echo }), ...(post && { post }) };
  });
  on('boss:sow', (roomId, data) => {
    const { boss, token, attack, cells } = roomManager.sowBoss(roomId, data);
    io.to(roomId).emit('boss:event', { type: 'strike', boss, attack: attack.id, ...lookOf(boss, attack.id), targets: [], cells, safe: [], from: { x: token.x, y: token.y, size: token.size }, aim: centerOf(cells[0]), angle: 0 });
  });
  on('boss:burst', (roomId, data) => {
    const { boss, token, attack, cells, targets, rolls, spots } = roomManager.burstBoss(roomId, data);
    io.to(roomId).emit('boss:event', { type: 'strike', boss, attack: attack.id, ...lookOf(boss, attack.id), targets: rolls, cells, safe: [], spots, from: { x: token.x, y: token.y, size: token.size }, aim: null, angle: 0 });
    return { touched: targets.length };
  });
  on('boss:defer', (roomId, data) => { roomManager.deferBoss(roomId, data); });
  on('boss:anchor', (roomId, data) => { roomManager.anchorBoss(roomId, data); });
  on('boss:cut', (roomId, data) => {
    const { boss, gone } = roomManager.cutBoss(roomId, data);
    for (const { kind, cell } of gone) io.to(roomId).emit('boss:event', { type: 'cut', boss, kind, cell });
  });
  // Seule commande d'un joueur : son héros, voisin de l'objet, y passe son action.
  socket.on('boss:destroy', (data, callback) => {
    try {
      const room = roomManager.getRoom(socket.data.roomId), slot = Number(data?.slot), role = socket.data.user?.role, viewer = { role, identityId: socket.data.identityId };
      if (!heroesOf(room, socket.data.identityId).some(hero => hero.slot === slot)) throw new Error('Ce héros n’est pas le vôtre.');
      // Un objet jamais vu n'existe pas pour ce joueur.
      if (role !== 'mj' && !projectMap(room, viewer).bosses.some(({ marks = [] }) => marks.some(mark => mark.id === data.markId && mark.cell))) throw new Error('Cet objet n’est plus là.');
      const { boss, gone: [{ kind, cell }], hero } = roomManager.cutBoss(room.id, { bossId: room.map.bosses[0]?.id, markId: data.markId }, slot);
      io.to(room.id).emit('boss:event', { type: 'cut', boss, kind, cell, name: hero.name });
      callback?.({ success: true });
    } catch (error) { callback?.({ success: false, error: error.message }); }
  });
  on('boss:hurt', (roomId, data) => {
    const { boss, ...done } = roomManager.hurtBoss(roomId, data);
    if (done.cut) io.to(roomId).emit('boss:event', { type: 'head', boss, head: done.part, state: 'cut' });
    return done;
  });
  // L'hydre : un joueur choisit la partie que vise son héros, ou neutralise un moignon à côté de lui.
  const byPlayer = (event, action) => socket.on(event, (data, callback) => {
    try {
      const room = roomManager.getRoom(socket.data.roomId), slot = Number(data?.slot), role = socket.data.user?.role, viewer = { role, identityId: socket.data.identityId };
      if (!heroesOf(room, socket.data.identityId).some(hero => hero.slot === slot)) throw new Error('Ce héros n’est pas le vôtre.');
      if (role !== 'mj' && !projectMap(room, viewer).bosses.some(({ heads }) => heads)) throw new Error('Ce boss n’a pas de têtes à viser.');
      action(room, { bossId: room.map.bosses[0]?.id, head: data.head ?? null, slot });
      callback?.({ success: true });
    } catch (error) { callback?.({ success: false, error: error.message }); }
  });
  byPlayer('boss:aim', (room, data) => roomManager.aimHead(room.id, data));
  byPlayer('boss:close', (room, { slot, ...data }) => {
    const { boss, hero } = roomManager.sealHead(room.id, data, slot);
    io.to(room.id).emit('boss:event', { type: 'head', boss, head: data.head, state: 'sealed', name: hero.name });
  });
}
module.exports = registerBossHandlers;
