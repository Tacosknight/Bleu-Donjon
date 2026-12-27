'use strict';
const { randomInt, randomUUID } = require('node:crypto');
const { draw } = require('../rules/randomTables');
const { key } = require('../../public/js/shared/random-tables');
const { isDiscreet } = require('../security/discreet');

const KEEP = 20;

/** Tables aléatoires du MJ. Un tirage reste secret tant que le MJ ne le montre pas. */
function registerRandomTableHandlers(io, socket, { roomManager, library, draws }) {
  const me = () => socket.data.identityId;
  const on = (event, action) => socket.on(event, (data, callback) => {
    try {
      if (socket.data.user?.role !== 'mj') throw new Error('Action réservée au MJ.');
      callback?.({ success: true, ...action(roomManager.getRoom(socket.data.roomId), data || {}) });
    } catch (error) { callback?.({ success: false, error: error.message }); }
  });
  const drawsOf = room => draws.get(room.id) || draws.set(room.id, []).get(room.id);
  // Secrets gardés sur le téléphone : l'ordinateur sait qu'il a tiré, pas quoi.
  const forMe = (room, { by, ...item }) => {
    if (!isDiscreet(socket, room) || item.shown) return item;
    const { text, number, ...rest } = item;
    return { ...rest, away: true };
  };

  on('table:list', room => ({
    tables: library.tables(me()).map(({ source, ...table }) => table),
    draws: drawsOf(room).filter(item => item.by === me()).map(item => forMe(room, item)).reverse()
  }));
  on('table:roll', (room, { id }) => {
    const tables = library.tables(me()), table = tables.find(item => item.id === id);
    if (!table) throw new Error('Table introuvable.');
    const named = new Map(tables.map(item => [key(item.name), item]));
    const item = { id: randomUUID(), tableId: table.id, name: table.name, ...draw(table, { find: name => named.get(name) }), shown: false, by: me() };
    const list = drawsOf(room);
    list.push(item);
    if (list.length > KEEP) list.shift();
    // Sans identifiant, cette ligne du journal ne va qu'au MJ.
    io.toIdentities(room.id, [me()]).emit('chat:broadcast', { sender: `Tirage secret, ${table.name}`, text: `${item.number} : ${item.text}`, color: '#facc15', isMJ: true, timestamp: new Date().toISOString() });
    return { draw: forMe(room, item) };
  });
  on('table:show', (room, { id, hideName }) => {
    const item = drawsOf(room).find(one => one.id === id && one.by === me());
    if (!item) throw new Error('Ce tirage n’est plus en mémoire. Refaites-en un.');
    if (item.shown) throw new Error('Ce tirage a déjà été montré.');
    item.shown = true;
    const title = hideName === true ? 'Tirage du MJ' : item.name, { first, last, number, text } = item;
    // Les rouleaux ne portent que des nombres : les autres résultats de la table restent secrets.
    io.to(room.id).emit('table:spin', { id, title, first, last, number, text, seed: randomInt(1, 2 ** 31) });
    io.to(room.id).emit('chat:broadcast', { id: `msg-${randomUUID()}`, roomId: room.id, sender: title, text, spin: id, color: '#facc15', isMJ: true, timestamp: new Date().toISOString() });
    return { draw: forMe(room, item) };
  });
}
module.exports = registerRandomTableHandlers;
