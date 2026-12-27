'use strict';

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
  const role = identity && typeof service?.membership === 'function'
    ? service.membership(roomId, identity)?.role
    : socket.data?.user?.role;
  return role === 'mj' || role === 'gm';
}

/**
 * Récupère le personnage associé au joueur appelant
 * @param {import('socket.io').Socket} socket 
 * @param {string} roomId 
 */
function getPlayerCharacter(socket, roomId) {
  const room = socket.data.services.roomManager.getRoom(roomId);
  if (!room || !Array.isArray(room.characters)) return null;
  const identity = socket.data?.identityId;
  return room.characters.find((c) => identity ? c.ownerId === identity : c.socketId === socket.id) || null;
}

module.exports = { isUserMJ, getPlayerCharacter };
