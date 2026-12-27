'use strict';
const { heroesOf } = require('../rules/party');

/**
 * Vérifie si le socket appelant est le Maître du Jeu (MJ/GM)
 * @param {import('socket.io').Socket} socket 
 * @param {string} roomId 
 * @param {string} [roleHint] 
 * @returns {boolean}
 */
function isUserMJ(socket, roomId, roleHint) {
  if (!roomId || socket.data?.roomId !== roomId) return false;
  const service = socket.data?.services?.roomService;
  const identity = socket.data?.identityId;
  const role = identity && typeof service?.roleOf === 'function' ? service.roleOf(socket) : socket.data?.user?.role;
  return role === 'mj' || role === 'gm';
}

/** Héros de ce participant. */
function heroesOfSocket(socket, roomId) {
  return heroesOf(socket.data.services.roomManager.getRoom(roomId), socket.data.identityId);
}
/** Héros de ce participant que représente ce pion, ou undefined. */
function ownHero(socket, roomId, token) {
  return token?.type === 'player' ? heroesOfSocket(socket, roomId).find((c) => c.slot === token.slot) : undefined;
}

module.exports = { isUserMJ, heroesOfSocket, ownHero };
