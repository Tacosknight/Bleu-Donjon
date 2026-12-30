'use strict';
const { isUserMJ, heroesOfSocket } = require('./context');

/** Initiative et tours de combat. */
function registerTurnHandlers(io, socket, { roomManager }) {
  const say = (roomId, sender, text, color = '#f59e0b', isMJ = true) =>
    io.to(roomId).emit('chat:broadcast', { sender, text, color, isMJ, timestamp: new Date().toISOString() });

  function announce(roomId, result, { sender = 'Maître du Jeu', text } = {}) {
    if (!result) return;
    const { currentTurn, round, turnOrder, isNewRound, endedSpells = [] } = result;
    // Chacun n'apprend que la fin des sorts qu'il voit : la réponse à la commande n'en dit rien.
    delete result.endedSpells;
    for (const spell of endedSpells) io.to(roomId).emit('spell:ended', { spell });
    io.to(roomId).emit('turn:changed', { roomId, currentTurn, round, turnOrder, isNewRound });
    if (text) say(roomId, sender, text);
    else if (currentTurn && isNewRound) {
      const recap = turnOrder.map(p => `• ${p.name} : ${p.roll}`).join('\n');
      say(roomId, 'Arbitre d\'Initiative', `[Manche ${round} - Initiative]\n${recap}\nC'est au tour de ${currentTurn.name} d'agir.`);
    } else if (currentTurn) say(roomId, sender, `C'est au tour de ${currentTurn.name} d'agir !`);

    for (const condition of result.expiredConditions || []) say(roomId, 'Guérison Naturelle', `${condition.tokenName || 'Un combattant'} s'est libéré de l'effet [${condition.name}].`, '#10b981', false);
    for (const token of result.updatedTokens || []) io.to(roomId).emit('token:conditions_updated', { roomId, tokenId: token.id, token, action: 'tick' });
  }

  function on(event, handler) {
    socket.on(event, (data, callback) => {
      try {
        const result = handler(socket.data.roomId, data || {});
        callback?.({ success: true, result });
      } catch (err) {
        callback?.({ success: false, error: err.message });
      }
    });
  }
  const onMJ = (event, handler) => on(event, (roomId, data) => {
    if (!isUserMJ(socket, roomId)) throw new Error('Seul le Maître du Jeu dirige l\'initiative.');
    const result = handler(roomId, data);
    announce(roomId, result);
    return result;
  });

  onMJ('turn:next', roomId => roomManager.nextTurn(roomId));
  onMJ('turn:previous', roomId => roomManager.previousTurn(roomId));
  onMJ('turn:roll_initiative', roomId => {
    const result = roomManager.startNewRound(roomId);
    if (!result) throw new Error('Aucun combattant : forgez un héros ou placez une créature sur la carte.');
    return result;
  });
  onMJ('turn:set', (roomId, { id, slot }) => roomManager.setTurn(roomId, id ?? slot));

  on('turn:engage', (roomId, { squad }) => {
    if (!isUserMJ(socket, roomId)) throw new Error('Seul le Maître du Jeu dirige l\'initiative.');
    const before = roomManager.getRoom(roomId).map.currentTurn?.timestamp, result = roomManager.engageSquad(roomId, squad);
    if (!result) throw new Error('Aucun combattant : forgez un héros ou placez une créature sur la carte.');
    if (result.currentTurn?.timestamp !== before) announce(roomId, result);
    delete result.endedSpells;
    return result;
  });

  on('turn:edit', (roomId, { id, roll, move, remove }) => {
    if (!isUserMJ(socket, roomId)) throw new Error('Seul le Maître du Jeu dirige l\'initiative.');
    const before = roomManager.getRoom(roomId).map.currentTurn?.timestamp;
    const result = roomManager.editInitiative(roomId, id, { roll, move, remove });
    // Un simple réglage de l'ordre ne redonne pas le tour : pas de nouvelle annonce.
    if (result.currentTurn?.timestamp !== before) announce(roomId, result);
    delete result.endedSpells;
    return result;
  });
  on('turn:end_combat', roomId => {
    if (!isUserMJ(socket, roomId)) throw new Error('Seul le Maître du Jeu dirige l\'initiative.');
    const result = roomManager.endCombat(roomId);
    announce(roomId, result, { text: 'Le combat est terminé. Les héros peuvent explorer librement.' });
    return result;
  });

  // Fin de tour volontaire du joueur actif.
  on('turn:finish', roomId => {
    const turn = roomManager.getRoom(roomId).map.currentTurn;
    const name = turn?.name || 'Aventurier';
    if (!isUserMJ(socket, roomId)) {
      if (!turn || !heroesOfSocket(socket, roomId).some(c => c.slot === turn.slot)) throw new Error('Ce n\'est pas votre tour de jeu.');
    }
    const result = roomManager.nextTurn(roomId);
    announce(roomId, result, result && !result.isNewRound ? { sender: 'Arbitre de Tour', text: `${name} a conclu son tour. C'est au tour de ${result.currentTurn.name} d'agir !` } : {});
    return result;
  });
}
module.exports = registerTurnHandlers;
