'use strict';
const { isDiscreet } = require('../security/discreet');
const Monsters = require('../rules/monsterAttacks');
const { languageOf } = require('../rules/srd');

/** Attaques des monstres. Réservé au MJ ; un ordinateur sans secrets ne les mène pas. */
function registerMonsterHandlers(io, socket, { roomManager }) {
  const on = (event, action) => socket.on(event, async (data, callback) => {
    try {
      if (socket.data.user?.role !== 'mj') throw new Error('Action réservée au MJ.');
      const room = roomManager.getRoom(socket.data.roomId);
      if (isDiscreet(socket, room)) throw new Error('Les attaques des monstres se dirigent depuis votre téléphone.');
      callback?.({ success: true, ...await action(room.id, data || {}) });
    } catch (error) { callback?.({ success: false, error: error.message, ...(error.why && { why: error.why }) }); }
  });
  const tell = (roomId, note) => io.to(roomId).emit('monster:event', note);
  on('monster:sheet', async (roomId, { tokenId, language }) => {
    const { token, hand, body, might, multi, force, attacks } = await roomManager.monsterAttacks(roomId, tokenId, language);
    return { tokenId: token.id, hand, multi, force, attacks, ...(hand && { body, might, bodies: Monsters.bodies(languageOf(language)) }) };
  });
  on('monster:body', (roomId, data) => { roomManager.setMonsterBody(roomId, data); });
  on('monster:own', (roomId, data) => ({ attack: roomManager.setOwnAttack(roomId, data) }));
  on('monster:own:remove', (roomId, data) => { roomManager.removeOwnAttack(roomId, data); });
  on('monster:attack', async (roomId, { tokenId, attackId, language, targetId, aim, force }) => {
    const found = await roomManager.monsterAttacks(roomId, tokenId, language), attack = found.attacks.find(item => item.id === attackId);
    if (!attack) throw new Error('Attaque inconnue.');
    const note = roomManager.monsterStrike(roomId, found, attack, { targetId, aim, force });
    tell(roomId, note);
    return note.type === 'charge' ? { charging: true } : { results: note.targets.map(({ tokenId: id, die, natural, total, dc, out }) => ({ tokenId: id, die, natural, total, dc, out })) };
  });
  on('monster:release', (roomId, { chargeId }) => { tell(roomId, roomManager.releaseMonster(roomId, chargeId)); });
  on('monster:cancel', (roomId, { chargeId }) => { tell(roomId, roomManager.cancelMonster(roomId, chargeId)); });
  on('monster:resolve', (roomId, data) => { for (const { boss, part } of roomManager.resolveMonster(roomId, data)?.cuts || []) io.to(roomId).emit('boss:event', { type: 'head', boss, head: part, state: 'cut' }); });
}
module.exports = registerMonsterHandlers;
