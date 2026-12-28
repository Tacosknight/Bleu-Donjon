const { heroesOfSocket } = require('./context');
const { rollFormula } = require('../rules/dice');
const { readCast } = require('../rules/diceCast');
const { VISIBILITIES } = require('../state/tableOptions');
const HeroStrikes = require('../rules/heroStrikes');
const { isDiscreet, isPrivateEntry } = require('../security/discreet');

/**
 * Module Socket.io pour la gestion du Chat et du Lancer de Dés
 */

/**
 * Enregistre les gestionnaires d'événements Socket.io pour le chat et les dés
 * @param {import('socket.io').Server} io
 * @param {import('socket.io').Socket} socket
 */
function registerChatHandlers(io, socket, { roomManager, roomService, chatLog }) {
  const usersOf = roomId => roomService?.getRoom(roomId)?.users || [];
  const gameMasters = roomId => usersOf(roomId).filter(u => u.role === 'mj').map(u => u.identityId);
  const me = () => socket.data.identityId;


  /**
   * Envoi d'un message textuel classique
   * data: { roomId: string, sender: string, text: string, color?: string, isMJ?: boolean }
   */
  socket.on('chat:message', (data, callback) => {
    try {
      const { roomId = 'table-ronde', sender, text, color: clientColor } = data || {};

      if (!text || typeof text !== 'string' || !text.trim()) {
        throw new Error('Le message ne peut pas être vide.');
      }

      const cleanText = text.trim();
      const userRole = socket.data?.user?.role;
      const isMJ = userRole === 'mj';

      // Détermination du nom d'expéditeur et de sa couleur
      const roomObj = roomManager.getRoom(roomId);
      const playerChar = roomObj?.characters?.find(c => c.ownerId === me());
      
      let cleanSender = (sender && typeof sender === 'string' && sender.trim())
        ? sender.trim()
        : (isMJ ? 'Maître du Jeu' : (playerChar?.name || 'Aventurier'));

      let messageColor = '#ef4444';
      if (isMJ) {
        messageColor = '#facc15'; // Jaune / Or éclatant exclusivement réservé au MJ
      } else if (playerChar?.color) {
        messageColor = playerChar.color;
      } else if (clientColor && clientColor !== '#facc15' && clientColor !== '#eab308' && clientColor !== '#f59e0b') {
        messageColor = clientColor;
      }

      const messagePayload = {
        id: `msg-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
        roomId,
        sender: cleanSender,
        color: messageColor,
        isMJ: Boolean(isMJ),
        text: cleanText,
        timestamp: new Date().toISOString()
      };

      if (data.whisperTo) {
        // Seuls l'émetteur et le destinataire reçoivent un chuchotement, pas même le MJ s'il n'est ni l'un ni l'autre.
        const toGM = data.whisperTo === 'mj';
        const recipients = usersOf(roomId).filter(u => u.role !== 'screen').filter(u => toGM ? u.role === 'mj' : u.memberId === data.whisperTo);
        if (!recipients.length) throw new Error('Destinataire absent de la table.');
        messagePayload.whisper = true;
        messagePayload.to = toGM ? 'Maître du Jeu' : recipients[0].username;
        io.toIdentities(roomId, [me(), ...recipients.map(u => u.identityId)]).emit('chat:broadcast', messagePayload);
      } else io.to(roomId).emit('chat:broadcast', messagePayload);

      if (typeof callback === 'function') {
        callback({ success: true, message: messagePayload });
      }
    } catch (error) {
      console.error(`[ChatHandler Error] ${error.message}`);
      if (typeof callback === 'function') {
        callback({ success: false, error: error.message });
      }
    }
  });

  /** Relecture page par page : chacun ne retrouve que ce qu'il avait reçu. */
  socket.on('chat:history', async (data, callback) => {
    try { callback?.({ success: true, ...await chatLog.page(socket.data.roomId, me(), { before: data?.before, limit: data?.limit,
      ...(isDiscreet(socket, roomManager.getRoom(socket.data.roomId)) && { skip: isPrivateEntry }) }) }); }
    catch (error) { callback?.({ success: false, error: error.message }); }
  });
  socket.on('chat:clear', async (_data, callback) => {
    try {
      await chatLog.clear(socket.data.roomId);
      io.to(socket.data.roomId).emit('chat:cleared', {});
      callback?.({ success: true });
    } catch (error) { callback?.({ success: false, error: error.message }); }
  });

  /**
   * Demande de lancer de dés
   * data: { roomId: string, sender: string, formula: string }
   */
  socket.on('dice:roll', (data, callback) => {
    try {
      const isMJ = socket.data?.user?.role === 'mj';
      const { roomId = 'table-ronde', sender, formula, visibility = 'public' } = data || {};
      if (!VISIBILITIES.includes(visibility)) throw new Error('Visibilité inconnue.');
      const label = typeof data?.label === 'string' ? data.label.trim().slice(0, 60) : '';
      // Seul le MJ désigne un destinataire ; un joueur lance pour lui-même.
      const target = isMJ ? data?.target : null;
      const character = isMJ ? null : heroesOfSocket(socket, roomId)[0];

      const rollResult = rollFormula(formula);
      const cleanSender = (sender && typeof sender === 'string' && sender.trim())
        ? sender.trim()
        : (isMJ ? 'Maître du Jeu' : 'Aventurier');

      // Détermination du statut spécifique au d20
      let outcome = null;
      const { natural } = rollResult;
      if (natural === 1) outcome = 'crit_fail';
      else if (natural === 20) outcome = 'crit_success';
      else if (natural !== null) outcome = natural >= 10 ? 'success' : 'fail';

      const dicePayload = {
        id: `dice-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
        roomId,
        sender: cleanSender,
        color: isMJ ? '#facc15' : (character?.color || '#ef4444'),
        target: target || null, // ex: { slot: 0, name: 'Valeros' } ou null
        isMJ,
        outcome,
        visibility,
        label,
        ...rollResult,
        by: socket.data?.user?.memberId, // identifiant public : chacun reconnaît ses propres jets
        cast: readCast(data?.cast, { secret: visibility !== 'public' }),
        timestamp: new Date().toISOString()
      };

      let visible = dicePayload;
      if (visibility === 'public') {
        const targetStr = target ? ` pour ${target.name || `Slot ${target.slot}`}` : '';
        console.log(`[Dice Roll] [${isMJ ? 'MJ' : 'Joueur'}] ${cleanSender} a lancé ${rollResult.formula}${targetStr} -> Total: ${rollResult.total}`);
        io.to(roomId).emit('dice:result', dicePayload);
        // Un jet privé ou caché ne déclenche rien, même chez son auteur.
        if (natural === 20 && roomManager.getSettings(roomId).moments) io.to(roomId).emit('table:moment', { kind: 'critical', who: cleanSender });
      } else {
        // Jet privé : lanceur et MJ. Jet caché : MJ seul ; le lanceur sait seulement que le jet a eu lieu.
        const masters = gameMasters(roomId);
        if (!isMJ && !masters.length) throw new Error('Aucun MJ connecté pour recevoir ce jet secret.');
        const blind = visibility === 'blind' && !isMJ;
        io.toIdentities(roomId, blind ? masters : [me(), ...masters]).emit('dice:result', dicePayload);
        if (blind) {
          visible = { id: dicePayload.id, roomId, sender: cleanSender, color: dicePayload.color, target: null, isMJ, visibility, label, formula: rollResult.formula, blind: true, timestamp: dicePayload.timestamp };
          io.toIdentities(roomId, [me()]).emit('dice:result', visible);
        }
      }

      // Un héros qui attaque : l'ennemi et les PV à retirer attendent le MJ.
      const room = roomManager.getRoom(roomId), roller = !isMJ && socket.data?.user?.role === 'player' && (heroesOfSocket(socket, roomId).find(hero => label.startsWith(`${hero.name}, `)) || character);
      const attack = roller && visibility === 'public' && HeroStrikes.named(room, roller, { ...rollResult, label });
      if (attack) io.to(roomId).emit('hero:attack', attack);
      if (roller && HeroStrikes.rolled(room, roller, { ...rollResult, label })) roomManager._touch(room);

      if (typeof callback === 'function') {
        callback({ success: true, result: visible });
      }
    } catch (error) {
      console.error(`[DiceHandler Error] ${error.message}`);
      if (typeof callback === 'function') {
        callback({ success: false, error: error.message });
      }
    }
  });
}

module.exports = registerChatHandlers;
