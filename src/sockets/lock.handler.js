'use strict';
const { randomUUID } = require('node:crypto');
const { rollFormula } = require('../rules/dice');
const { readCast } = require('../rules/diceCast');

/** Crochetage : un joueur force une serrure ; le MJ règle la difficulté et redonne les essais. */
function registerLockHandlers(io, socket, { roomManager, locks }) {
  const on = (event, action, { gm = false } = {}) => socket.on(event, (data, callback) => {
    try {
      const role = socket.data.user?.role;
      if (role !== (gm ? 'mj' : 'player')) throw new Error(gm ? 'Action réservée au Maître du Jeu.' : 'Seul un joueur crochète une serrure.');
      callback?.({ success: true, ...action(roomManager.getRoom(socket.data.roomId), data || {}) });
    } catch (error) { callback?.({ success: false, error: error.message }); }
  });
  on('lock:begin', (room, { target }) => locks.begin(socket, room, target));
  on('lock:turn', (room, { angle }) => locks.turn(socket, room, angle));
  on('lock:release', room => locks.release(socket, room));
  on('lock:leave', () => { locks.leave(socket); });
  on('lock:roll', (room, { cast }) => {
    let result;
    const outcome = locks.roll(socket, room, (formula, hero) => {
      result = { id: `dice-${randomUUID()}`, roomId: room.id, sender: socket.data.user.username, color: hero.color || '#ef4444', target: null, isMJ: false, visibility: 'public', label: `${hero.name}, crochetage`,
        ...rollFormula(formula), by: socket.data.user.memberId, cast: readCast(cast), timestamp: new Date().toISOString() };
      result.outcome = result.natural === 20 ? 'crit_success' : result.natural === 1 ? 'crit_fail' : result.natural >= 10 ? 'success' : 'fail';
      return result;
    });
    io.to(room.id).emit('dice:result', result);
    return { ...outcome, total: result.total, formula: result.formula };
  });
  on('lock:status', (room, { target }) => locks.status(room, target), { gm: true });
  on('lock:restore', (room, { target }) => { locks.restore(room, target); }, { gm: true });
  on('lock:set', (room, { target, level, locked }) => { locks.setDoor(room, target, { level, locked }); }, { gm: true });
  socket.on('disconnect', () => locks.leave(socket));
}
module.exports = registerLockHandlers;
