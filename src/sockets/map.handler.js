const SheetRules = require('../../public/js/shared/sheet-rules');
const { templateFor } = require('../state/sheets');
const crypto = require('node:crypto');
const tactical = require('../rules/tactical');
const { projectMap } = require('../security/projections');
const { isDiscreet } = require('../security/discreet');
const { assertUnchanged } = require('../rules/conflicts');
const { isUserMJ, ownHero } = require('./context');
const { heroAt, heroOfToken } = require('../rules/party');
const Devices = require('../rules/devices');
const Puzzles = require('../rules/puzzles');
const { isDeepStrictEqual } = require('node:util');
const Loot = require('../rules/loot');
const Spoils = require('../rules/spoils');
const Dwellers = require('../../public/js/shared/dwellers');
const { languageOf } = require('../rules/srd');
const { entered } = require('../rules/triggers');
const { addImage, updateImage, removeImage } = require('../rules/sceneImages');
const { shiftOf } = require('../rules/groups');
const { landing } = require('../state/sceneSetup');
const { changeMood, sceneSummary } = require('../rules/scene');
const movements = new WeakMap();
const operations = new WeakMap();
const MEASURES = new Set(['measure', 'aoe-circle', 'aoe-cone', 'aoe-line']);

/**
 * Enregistre les gestionnaires d'événements de la carte tactique
 * @param {import('socket.io').Server} io 
 * @param {import('socket.io').Socket} socket 
 */
function registerMapHandlers(io, socket, { roomManager, roomService } = {}) {
  socket.data ||= {};
  roomManager ||= socket.data.services?.roomManager;
  roomService ||= socket.data.services?.roomService;
  if (!roomManager || !roomService) throw new Error('Map services are required');
  socket.data.services = { ...socket.data.services, roomManager, roomService };
  /**
   * Bascule la table vers la scène liée au téléporteur et prévient les joueurs.
   */
  function useTeleporter(roomId, teleporterId, tokenId) {
    return announceCrossing(roomId, roomManager.triggerTeleporter(roomId, teleporterId, tokenId));
  }
  function announceCrossing(roomId, res) {
    if (res?.triggered) {
      const room = roomManager.getRoom(roomId);
      io.to(roomId).emit('scene:switched', {
        activeSceneId: res.activeSceneId,
        scene: res.scene,
        transportedTokens: res.transportedTokens,
        viaTeleporter: res.teleporter,
        scenes: room.scenes.map(sceneSummary)
      });

      io.to(roomId).emit('chat:broadcast', {
        sender: 'Téléportation',
        text: `[Transition de Groupe] Le groupe franchit [${res.teleporter.name}] -> Arrivée dans [${res.scene.name}] !`,
        timestamp: new Date().toISOString(),
        color: '#818cf8',
        isMJ: true
      });
    }
    return res;
  }

  /**
   * Un héros qui entre dans la zone d'un téléporteur l'emprunte. Les joueurs ne
   * reçoivent pas la position des téléporteurs : seul le serveur peut décider.
   * Un pion déjà dans la zone doit en sortir avant de pouvoir la réemprunter.
   */
  function enterTeleporter(roomId, map, tokenId, from, to) {
    const inside = (point, portal) => tactical.distance(point, portal) <= (Number(portal.r) || 35);
    const portal = (map.teleporters || []).find((p) => p.active !== false && p.targetSceneId && inside(to, p) && !inside(from, p));
    if (!portal) return;
    try { useTeleporter(roomId, portal.id, tokenId); }
    catch (err) { console.error('[MapHandler Error] téléporteur :', err.message); }
  }

  const mastersOf = roomId => roomService.getRoom(roomId)?.users.filter((u) => u.role === 'mj').map((u) => u.identityId) || [];
  const say = (roomId, text, target, extra = {}) => target.emit('chat:broadcast', { id: `msg-${crypto.randomUUID()}`, roomId, sender: 'Récit', color: '#facc15', isMJ: true, text, timestamp: new Date().toISOString(), ...extra });
  const tellMasters = (roomId, text, masters = mastersOf(roomId)) => { if (masters.length) say(roomId, text, io.toIdentities(roomId, masters), { whisper: true, to: 'Maître du Jeu' }); };
  /** Messages d'un déclencheur ou d'un mécanisme, à ceux que le MJ a choisis. */
  function tell(roomId, messages, token, masters = mastersOf(roomId)) {
    const owner = token?.type === 'player' ? heroOfToken(roomManager.getRoom(roomId), token)?.ownerId : null;
    for (const { text, to: audience } of messages) {
      if (audience === 'all') say(roomId, text, io.to(roomId));
      else say(roomId, text, io.toIdentities(roomId, audience === 'hero' && owner ? [owner, ...masters] : masters), { whisper: true, to: audience === 'hero' && owner ? token.name : 'Maître du Jeu' });
    }
  }

  /** Déclencheurs franchis par ce déplacement. Rend vrai si le pion a été téléporté : il ne va alors pas plus loin. */
  function runTriggers(roomId, map, token, from, to) {
    const masters = mastersOf(roomId);
    for (const zone of entered(map, token, from, to)) {
      const { messages, moved } = roomManager.runTrigger(roomId, zone.id, token.id);
      tell(roomId, messages, token, masters);
      if (!messages.length) tellMasters(roomId, `${token.name} a activé « ${zone.name} ».`, masters);
      if (moved) return true;
    }
    return false;
  }

  /**
   * Pion que ce participant a le droit de déplacer maintenant, sinon une erreur.
   * Vaut pour le déplacement lui-même et pour son aperçu en direct.
   */
  function movable(roomId, tokenId) {
    const isMJ = isUserMJ(socket, roomId);
    const room = roomManager.getRoom(roomId);
    const mapState = roomManager.getMapState(roomId);
    const token = mapState.tokens.find((t) => t.id === tokenId);
    if (!token) throw new Error(`Pion introuvable : ${tokenId}`);
    if (token.locked) throw new Error('Pion verrouillé.');
    const settings = roomManager.getSettings(roomId);
    if (!isMJ) {
      if (settings.movementPaused) throw new Error('Le MJ a suspendu les déplacements.');
      // Un joueur ne déplace que ses propres pions, chacun pendant son tour
      if (!ownHero(socket, roomId, token)) throw new Error('Action refusée : vous ne pouvez déplacer que votre propre pion.');
      const currentTurn = mapState.currentTurn;
      if (currentTurn && currentTurn.slot !== token.slot) {
        throw new Error(`Ce n'est pas votre tour d'agir ! (Tour actif : ${projectMap(room, { role: 'player', identityId: socket.data.identityId }).currentTurn?.name || 'autre combattant'})`);
      }
    }
    return { isMJ, room, mapState, token, settings };
  }

  /** Révèle à la table ce que voit ce héros, si son joueur est connecté. */
  function exploreFrom(roomId, tokenId) {
    const map = roomManager.getMapState(roomId);
    const token = map.tokens.find((t) => t.id === tokenId && t.type === 'player');
    const character = token && heroAt(roomManager.getRoom(roomId), token.slot);
    if (!character?.ownerId) return false;
    const online = [...(socket.nsp?.sockets?.values() || [])].some((s) => s.data.roomId === roomId && s.data.identityId === character.ownerId);
    const area = online && tactical.explorationPolygon(token, character, map);
    return area ? roomManager.paintFog(roomId, area) : false;
  }

  /**
   * Récupération de l'état de la carte (map:get_state)
   */
  socket.on('map:get_state', (data, callback) => {
    try {
      const roomId = data?.roomId || socket.data?.roomId || 'table-ronde';
      const mapState = roomManager.getMapState(roomId);
      if (typeof callback === 'function') {
        const room = roomManager.getRoom(roomId);
        callback({ success: true, map: projectMap({ ...room, map: mapState }, { role: socket.data.user.role, identityId: socket.data.identityId }) });
      }
    } catch (err) {
      console.error('[MapHandler Error] map:get_state :', err.message);
      if (typeof callback === 'function') {
        callback({ success: false, error: err.message });
      }
    }
  });

  /**
   * Changement de l'image de fond de la Battlemap (map:set_background) - Réservé au MJ
   */
  socket.on('map:set_background', (data, callback) => {
    try {
      const roomId = data?.roomId || socket.data?.roomId || 'table-ronde';
      const { backgroundUrl, role } = data || {};

      if (!isUserMJ(socket, roomId, role)) {
        throw new Error('Seul le Maître du Jeu peut changer le fond de la carte.');
      }

      const updatedUrl = roomManager.updateMapBackground(roomId, backgroundUrl || null);

      // Notification globale à tous les clients connectés
      io.to(roomId).emit('map:background_updated', {
        roomId,
        backgroundUrl: updatedUrl
      });

      console.log(`[MapHandler] 🗺️ Fond de carte mis à jour pour "${roomId}" : ${updatedUrl || 'Par défaut'}`);

      if (typeof callback === 'function') {
        callback({ success: true, backgroundUrl: updatedUrl });
      }
    } catch (err) {
      console.error('[MapHandler Error] map:set_background :', err.message);
      if (typeof callback === 'function') {
        callback({ success: false, error: err.message });
      }
    }
  });

  /**
   * Déplacement d'un pion sur la carte (map:move_token)
   * Broadcast aux autres clients avec socket.to(roomId) pour éviter l'écho chez l'émetteur
   */
  socket.on('map:move_token', (data, callback) => {
    try {
      const roomId = data?.roomId || socket.data?.roomId || 'table-ronde';
      const { tokenId, x, y } = data || {};

      if (!tokenId) {
        throw new Error('Identifiant de pion manquant.');
      }
      if (typeof x !== 'number' || typeof y !== 'number') {
        throw new Error('Coordonnées de pion invalides.');
      }

      const { isMJ, room, mapState, token, settings } = movable(roomId, tokenId);

      let byRoom = movements.get(roomManager);
      if (!byRoom) movements.set(roomManager, byRoom = new Map());
      let cache = operations.get(roomManager);
      if (!cache) operations.set(roomManager, cache = new Map());
      const opKey = data?.operationId && `${roomId}:${room.epoch}:${socket.data.identityId || socket.id}:${data.operationId}`;
      if (opKey && !data?.preview && cache.has(opKey)) {
        const entry = cache.get(opKey);
        if (entry.tokenId !== tokenId || entry.x !== x || entry.y !== y) throw new Error('Identifiant d’opération déjà utilisé.');
        if (typeof callback === 'function') callback(entry.response);
        return;
      }
      const turn = mapState.currentTurn;
      const turnKey = turn ? `${room.epoch}:${room.activeSceneId}:${turn.id || turn.slot}:${turn.round}:${turn.timestamp}` : null;
      const movementKey = `${roomId}:${tokenId}`;
      const previous = byRoom.get(movementKey);
      const spent = turnKey && previous?.turnKey === turnKey ? previous.spent : 0;
      const character = heroOfToken(room, token);
      const move = tactical.validateMove({ map: mapState, token, character, x, y, free: isMJ, ignoreWalls: isMJ && data?.ignoreWalls === true, speedLimit: settings.speedLimit, traps: settings.traps, spent, previouslySlowed: previous?.turnKey === turnKey && previous?.slowed });
      if (data?.preview) { if (typeof callback === 'function') callback({ success: true, preview: true, x: move.x, y: move.y, length: move.length }); return; }
      const origin = { x: token.x, y: token.y };
      const updatedToken = roomManager.moveToken(roomId, tokenId, move.x, move.y);
      if (!isMJ && turnKey) byRoom.set(movementKey, { turnKey, spent: spent + move.length, slowed: move.slowed });
      if (move.trap && !isMJ) {
        const result = roomManager.triggerTrap(roomId, move.trap.id, tokenId, { effects: settings.damage });
        io.to(roomId).emit('map:trap_triggered', { roomId, trapId: move.trap.id, ...result });
      }
      for (const zone of mapState.zones || []) if (!isMJ && settings.damage && zone.type === 'hazard' && tactical.pointInZone(updatedToken, zone)) {
        const result = roomManager.applyHazardZone(roomId, zone.id, tokenId);
        io.to(roomId).emit('map:hazard_triggered', { roomId, zoneId: zone.id, tokenId, ...result });
      }
      const passive = tactical.passivePerception(character, updatedToken, character && SheetRules.amount(templateFor(room, character), character, 'perception'));
      if (settings.traps) for (const trap of mapState.traps || []) if (!trap.revealed && !trap.triggered && !trap.disarmed && passive >= (trap.dc || 12) && tactical.distance(updatedToken, trap) <= Math.min(200, tactical.visionRadius(updatedToken, character, mapState)) && tactical.lineOfSight(updatedToken, trap, mapState.walls || [])) {
        const result = roomManager.revealTrap(roomId, trap.id, character?.name, passive, trap.dc);
        io.to(roomId).emit('map:trap_revealed', { roomId, trapId: trap.id, ...result });
      }
      const teleported = runTriggers(roomId, mapState, updatedToken, origin, { x: updatedToken.x, y: updatedToken.y });
      socket.to(roomId).emit('map:token_moved', { roomId, tokenId, x: updatedToken.x, y: updatedToken.y });
      const response = { success: true, token: { ...updatedToken } };
      if (token.type === 'player') {
        if (!teleported) enterTeleporter(roomId, mapState, tokenId, origin, updatedToken);
        exploreFrom(roomId, tokenId);
      }
      if (opKey) { cache.set(opKey, { tokenId, x, y, response }); if (cache.size > 5000) cache.delete(cache.keys().next().value); }
      if (typeof callback === 'function') callback(response);
    } catch (err) {
      console.error('[MapHandler Error] map:move_token :', err.message);
      if (typeof callback === 'function') {
        callback({ success: false, error: err.message });
      }
    }
  });

  /**
   * Déplacement d'un groupe par le MJ (group:move). Tous avancent d'autant, ou aucun.
   */
  socket.on('group:move', (data, callback) => {
    try {
      const { roomId } = socket.data, { tokenIds, dx, dy, ignoreWalls } = data || {};
      if (!isUserMJ(socket, roomId)) throw new Error('Action réservée au Maître du Jeu.');
      if (!Number.isFinite(dx) || !Number.isFinite(dy)) throw new Error('Déplacement invalide.');
      const all = roomManager.groupOf(roomId, tokenIds), tokens = all.filter((t) => !t.locked);
      if (!tokens.length) throw new Error('Ces pions sont verrouillés.');
      const map = roomManager.getRoom(roomId).map, by = shiftOf(map, { x: dx, y: dy });
      const moves = tokens.map((token) => {
        const from = { x: token.x, y: token.y }, to = landing(map, token.x + by.x, token.y + by.y, token.size);
        try { tactical.validateMove({ map, token, ...to, free: true, ignoreWalls: ignoreWalls === true }); }
        catch { throw new Error(`${token.name} est arrêté par un mur : le groupe n’a pas bougé.`); }
        return { token, from, to };
      });
      for (const { token, to } of moves) roomManager.moveToken(roomId, token.id, to.x, to.y);
      for (const { token, from, to } of moves) {
        const teleported = runTriggers(roomId, map, token, from, to);
        if (token.type !== 'player') continue;
        if (!teleported) enterTeleporter(roomId, map, token.id, from, token);
        if (roomManager.getRoom(roomId).map !== map) break; // un passage a emmené la table ailleurs
        exploreFrom(roomId, token.id);
      }
      callback?.({ success: true, count: tokens.length, locked: all.length - tokens.length });
    } catch (err) { callback?.({ success: false, error: err.message }); }
  });

  /**
   * Ajout d'un pion Monstre / PNJ par le MJ (map:add_token)
   */
  socket.on('map:add_token', (data, callback) => {
    try {
      const roomId = data?.roomId || socket.data?.roomId || 'table-ronde';
      const { token: tokenData, role } = data || {};

      if (!isUserMJ(socket, roomId, role)) {
        throw new Error('Seul le Maître du Jeu peut ajouter des monstres sur la carte.');
      }

      if (!tokenData || !tokenData.name) {
        throw new Error('Données de pion invalides.');
      }

      const newToken = roomManager.addToken(roomId, tokenData);

      io.to(roomId).emit('map:token_added', {
        roomId,
        token: newToken
      });

      console.log(`[MapHandler] 👹 Pion monstre ajouté "${newToken.name}" dans "${roomId}" à (${newToken.x}, ${newToken.y})`);

      if (typeof callback === 'function') {
        callback({ success: true, token: newToken });
      }
    } catch (err) {
      console.error('[MapHandler Error] map:add_token :', err.message);
      if (typeof callback === 'function') {
        callback({ success: false, error: err.message });
      }
    }
  });

  /**
   * Modification d'un pion par le MJ : PV, nom, taille, image, etc. (map:update_token)
   */
  socket.on('map:update_token', (data, callback) => {
    try {
      const roomId = socket.data.roomId;
      if (!isUserMJ(socket, roomId)) throw new Error('Seul le Maître du Jeu peut modifier un pion.');
      assertUnchanged(roomManager.getMapState(roomId).tokens.find((t) => t.id === data?.tokenId), data?.expect);
      const token = roomManager.updateToken(roomId, data?.tokenId, data?.fields);
      io.to(roomId).emit('map:token_updated', { roomId, tokenId: token.id, token });
      callback?.({ success: true, token });
    } catch (err) {
      callback?.({ success: false, error: err.message, ...(err.current && { current: err.current }) });
    }
  });

  /**
   * Suppression d'un pion par le MJ (map:remove_token)
   */
  socket.on('map:remove_token', (data, callback) => {
    try {
      const roomId = data?.roomId || socket.data?.roomId || 'table-ronde';
      const { tokenId, role } = data || {};

      if (!isUserMJ(socket, roomId, role)) {
        throw new Error('Seul le Maître du Jeu peut retirer des pions de la carte.');
      }

      if (!tokenId) {
        throw new Error('Identifiant de pion manquant.');
      }

      const removed = roomManager.removeToken(roomId, tokenId);

      if (removed) {
        io.to(roomId).emit('map:token_removed', {
          roomId,
          tokenId
        });
        console.log(`[MapHandler] 🗑️ Pion retiré "${tokenId}" dans "${roomId}"`);
      }

      if (typeof callback === 'function') {
        callback({ success: true, tokenId });
      }
    } catch (err) {
      console.error('[MapHandler Error] map:remove_token :', err.message);
      if (typeof callback === 'function') {
        callback({ success: false, error: err.message });
      }
    }
  });

  /**
   * Aperçu d'un pion en cours de glissement (map:drag_token). Rien n'est modifié :
   * seuls les participants qui voient cet endroit en reçoivent la position.
   */
  socket.on('map:drag_token', (data) => {
    const { roomId } = socket.data;
    const { tokenId, x, y, end } = data || {};
    try {
      movable(roomId, tokenId);
      if (end) socket.to(roomId).emit('map:token_dragged', { tokenId, end: true });
      else if (Number.isFinite(x) && Number.isFinite(y)) socket.to(roomId).emit('map:token_dragged', { tokenId, x: Math.round(x), y: Math.round(y), by: socket.data.user?.username });
    } catch { /* L'aperçu est facultatif : le refus viendra du déplacement réel. */ }
  });

  /**
   * Brouillard manuel du MJ : révéler (map:reveal_fog) ou masquer à nouveau (map:hide_fog)
   * un rectangle, un cercle ou un polygone. La table reçoit les seules tuiles modifiées.
   */
  for (const [event, reveal] of [['map:reveal_fog', true], ['map:hide_fog', false]]) {
    socket.on(event, (data, callback) => {
      try {
        const { roomId } = socket.data;
        if (!isUserMJ(socket, roomId)) throw new Error('Seul le Maître du Jeu peut modifier le brouillard.');
        callback?.({ success: true, changed: roomManager.paintFog(roomId, data?.area, reveal) });
      } catch (err) {
        callback?.({ success: false, error: err.message });
      }
    });
  }

  /**
   * Exploration depuis la position du joueur (map:explore_fog) : à l'arrivée sur une
   * scène ou quand sa lumière change. Les déplacements explorent d'eux-mêmes.
   */
  socket.on('map:explore_fog', (data, callback) => {
    try {
      const { roomId } = socket.data;
      const tokens = roomManager.getMapState(roomId).tokens.filter(t => ownHero(socket, roomId, t));
      if (!tokens.length) throw new Error('Pion joueur requis.');
      callback?.({ success: true, changed: tokens.map(t => exploreFrom(roomId, t.id)).some(Boolean) });
    } catch (err) {
      callback?.({ success: false, error: err.message });
    }
  });

  /**
   * Réinitialisation complète du brouillard de guerre par le MJ (map:reset_fog)
   */
  socket.on('map:reset_fog', (data, callback) => {
    try {
      const { roomId } = socket.data;
      if (!isUserMJ(socket, roomId)) throw new Error('Seul le Maître du Jeu peut réinitialiser le brouillard de guerre.');
      roomManager.resetFog(roomId);
      callback?.({ success: true });
    } catch (err) {
      callback?.({ success: false, error: err.message });
    }
  });

  /**
   * Mise à jour des paramètres de carte (activation du brouillard) (map:update_settings)
   */
  socket.on('map:update_settings', (data, callback) => {
    try {
      const roomId = data?.roomId || socket.data?.roomId || 'table-ronde';
      const { settings, role } = data || {};

      if (!isUserMJ(socket, roomId, role)) {
        throw new Error('Seul le Maître du Jeu peut modifier les réglages de la carte.');
      }

      const updatedMap = roomManager.updateMapSettings(roomId, settings);

      io.to(roomId).emit('map:settings_updated', {
        roomId,
        fogEnabled: updatedMap.fogEnabled
      });

      if (typeof callback === 'function') {
        callback({ success: true, map: updatedMap });
      }
    } catch (err) {
      console.error('[MapHandler Error] map:update_settings :', err.message);
      if (typeof callback === 'function') {
        callback({ success: false, error: err.message });
      }
    }
  });

  /**
   * Invocation / Placement d'un pion joueur par le MJ (map:spawn_player_token)
   */
  socket.on('map:spawn_player_token', (data, callback) => {
    try {
      const roomId = data?.roomId || socket.data?.roomId || 'table-ronde';
      const { slot, x, y, role } = data || {};

      if (!isUserMJ(socket, roomId, role)) {
        throw new Error('Seul le Maître du Jeu peut invoquer des pions de joueurs.');
      }

      const token = roomManager.spawnPlayerToken(roomId, slot, x, y);

      io.to(roomId).emit('map:token_added', {
        roomId,
        token
      });

      console.log(`[MapHandler] 🧙 Pion joueur invoqué : "${token.name}" (Slot #${slot}) à (${token.x}, ${token.y})`);

      if (typeof callback === 'function') {
        callback({ success: true, token });
      }
    } catch (err) {
      console.error('[MapHandler Error] map:spawn_player_token :', err.message);
      if (typeof callback === 'function') {
        callback({ success: false, error: err.message });
      }
    }
  });

  /**
   * Invocation groupée de tous les joueurs sur la carte (map:spawn_all_players)
   */
  socket.on('map:spawn_all_players', (data, callback) => {
    try {
      const roomId = data?.roomId || socket.data?.roomId || 'table-ronde';
      const { startX, startY, role } = data || {};

      if (!isUserMJ(socket, roomId, role)) {
        throw new Error('Seul le Maître du Jeu peut invoquer les pions de joueurs.');
      }

      const spawnedTokens = roomManager.spawnAllPlayerTokens(roomId, startX, startY);

      spawnedTokens.forEach((token) => {
        io.to(roomId).emit('map:token_added', {
          roomId,
          token
        });
      });

      console.log(`[MapHandler] 🧙 Tous les pions joueurs invoqués (${spawnedTokens.length})`);

      if (typeof callback === 'function') {
        callback({ success: true, tokens: spawnedTokens });
      }
    } catch (err) {
      console.error('[MapHandler Error] map:spawn_all_players :', err.message);
      if (typeof callback === 'function') {
        callback({ success: false, error: err.message });
      }
    }
  });

  /**
   * Règle ou gabarit de sort en cours de tracé (map:measure). Rien n'est enregistré :
   * seuls les participants qui en voient les deux bouts le reçoivent (voir project()).
   */
  let measuring = null; // identifiant du tracé en cours, propre à cet appareil
  const stopMeasure = () => {
    if (measuring && socket.data.roomId) socket.to(socket.data.roomId).emit('map:measured', { id: measuring, end: true });
    measuring = null;
  };
  socket.on('map:measure', (data) => {
    const { type, startX, startY, currentX, currentY } = data || {};
    if (!MEASURES.has(type) || ![startX, startY, currentX, currentY].every(value => Number.isFinite(value) && Math.abs(value) <= 1e5)) return;
    measuring ??= crypto.randomUUID();
    socket.to(socket.data.roomId).emit('map:measured', { id: measuring, type, startX, startY, currentX, currentY, sender: socket.data.user?.username });
  });
  socket.on('map:clear_measure', stopMeasure);
  socket.on('disconnecting', stopMeasure);

  /**
   * Ajout d'un segment de mur manuel (map:add_wall) - Réservé au MJ
   */
  socket.on('map:add_wall', (data, callback) => {
    try {
      const roomId = data?.roomId || socket.data?.roomId || 'table-ronde';
      const { wall, role } = data || {};

      if (!isUserMJ(socket, roomId, role)) {
        throw new Error('Seul le Maître du Jeu peut ériger des murs sur la carte.');
      }
      if (!wall || typeof wall.x1 !== 'number' || typeof wall.x2 !== 'number') {
        throw new Error('Coordonnées de mur invalides.');
      }

      const newWall = roomManager.addWall(roomId, wall);

      io.to(roomId).emit('map:wall_added', {
        roomId,
        wall: newWall
      });

      if (typeof callback === 'function') {
        callback({ success: true, wall: newWall });
      }
    } catch (err) {
      console.error('[MapHandler Error] map:add_wall :', err.message);
      if (typeof callback === 'function') {
        callback({ success: false, error: err.message });
      }
    }
  });

  /**
   * Suppression d'un segment de mur (map:remove_wall) - Réservé au MJ
   */
  socket.on('map:remove_wall', (data, callback) => {
    try {
      const roomId = data?.roomId || socket.data?.roomId || 'table-ronde';
      const { wallId, role } = data || {};

      if (!isUserMJ(socket, roomId, role)) {
        throw new Error('Seul le Maître du Jeu peut démolir des murs sur la carte.');
      }
      if (!wallId) {
        throw new Error('Identifiant de mur manquant.');
      }

      const removed = roomManager.removeWall(roomId, wallId);

      if (removed) {
        io.to(roomId).emit('map:wall_removed', {
          roomId,
          wallId
        });
      }

      if (typeof callback === 'function') {
        callback({ success: true, wallId });
      }
    } catch (err) {
      console.error('[MapHandler Error] map:remove_wall :', err.message);
      if (typeof callback === 'function') {
        callback({ success: false, error: err.message });
      }
    }
  });

  /**
   * Effacement de tous les murs (map:clear_walls) - Réservé au MJ
   */
  socket.on('map:clear_walls', (data, callback) => {
    try {
      const roomId = data?.roomId || socket.data?.roomId || 'table-ronde';
      const { role } = data || {};

      if (!isUserMJ(socket, roomId, role)) {
        throw new Error('Seul le Maître du Jeu peut réinitialiser les murs.');
      }

      roomManager.clearWalls(roomId);

      io.to(roomId).emit('map:walls_cleared', { roomId });

      if (typeof callback === 'function') {
        callback({ success: true });
      }
    } catch (err) {
      console.error('[MapHandler Error] map:clear_walls :', err.message);
      if (typeof callback === 'function') {
        callback({ success: false, error: err.message });
      }
    }
  });

  /**
   * Bascule l'état d'une porte (ouvrir / fermer) (map:toggle_door)
   */
  socket.on('map:toggle_door', (data, callback) => {
    try {
      const roomId = data?.roomId || socket.data?.roomId || 'table-ronde';
      const { doorId, role } = data || {};
      const isMJ = isUserMJ(socket, roomId, role);
      let myChar = null;
      if (!isMJ) {
        // Le plus proche de ses héros actionne la porte.
        const map = roomManager.getMapState(roomId);
        const door = (map.walls || []).find(w => w.id === doorId);
        const reach = t => tactical.distanceToSegment(t, {x:door.x1,y:door.y1}, {x:door.x2,y:door.y2});
        const [token] = door ? map.tokens.filter(t => ownHero(socket, roomId, t)).sort((a, b) => reach(a) - reach(b)) : [];
        if (!token || reach(token) > 120) throw new Error('Porte inaccessible.');
        myChar = ownHero(socket, roomId, token);
      }

      const result = roomManager.toggleDoor(
        roomId,
        doorId,
        isMJ ? 'mj' : 'player',
        myChar?.slot,
        myChar?.name
      );

      const actorName = isMJ ? 'Le Maître du Jeu' : (myChar?.name || 'Un aventurier');

      if (!result.success && result.locked) {
        io.to(roomId).emit('chat:broadcast', {
          sender: 'Mécanisme de Porte',
          text: `${actorName} tente d'ouvrir une porte, mais elle est verrouillée à clé !`,
          timestamp: new Date().toISOString(),
          color: '#ef4444',
          isMJ: false
        });

        if (typeof callback === 'function') {
          callback({ success: false, locked: true, message: result.message });
        }
        return;
      }

      io.to(roomId).emit('map:door_updated', {
        roomId,
        door: result.door,
        action: result.action
      });

      const actionText = result.action === 'opened' ? 'a ouvert une porte.' : 'a refermé une porte.';
      io.to(roomId).emit('chat:broadcast', {
        sender: 'Mécanisme de Porte',
        text: `${actorName} ${actionText}`,
        timestamp: new Date().toISOString(),
        color: '#f59e0b',
        isMJ: false
      });

      if (typeof callback === 'function') {
        callback({ success: true, door: result.door, action: result.action });
      }
    } catch (err) {
      console.error('[MapHandler Error] map:toggle_door :', err.message);
      if (typeof callback === 'function') {
        callback({ success: false, error: err.message });
      }
    }
  });

  /**
   * Verrouillage / déverrouillage d'une porte à clé (map:lock_door) - Réservé au MJ
   */
  socket.on('map:lock_door', (data, callback) => {
    try {
      const roomId = data?.roomId || socket.data?.roomId || 'table-ronde';
      const { doorId, role } = data || {};

      if (!isUserMJ(socket, roomId, role)) {
        throw new Error('Seul le Maître du Jeu peut verrouiller des portes.');
      }

      const result = roomManager.toggleDoorLock(roomId, doorId);

      io.to(roomId).emit('map:door_updated', {
        roomId,
        door: result.door,
        isLocked: result.isLocked
      });

      const lockText = result.isLocked
        ? 'Le Maître du Jeu a verrouillé une porte à clé.'
        : 'Le Maître du Jeu a déverrouillé une porte.';
      io.to(roomId).emit('chat:broadcast', {
        sender: 'Mécanisme de Porte',
        text: lockText,
        timestamp: new Date().toISOString(),
        color: '#d97706',
        isMJ: true
      });

      if (typeof callback === 'function') {
        callback({ success: true, door: result.door, isLocked: result.isLocked });
      }
    } catch (err) {
      console.error('[MapHandler Error] map:lock_door :', err.message);
      if (typeof callback === 'function') {
        callback({ success: false, error: err.message });
      }
    }
  });

  /**
   * Bascule du mode d'éclairage ambiant (Jour / Nuit) (map:set_lighting_mode) - Réservé au MJ
   */
  socket.on('map:set_lighting_mode', (data, callback) => {
    try {
      const roomId = data?.roomId || socket.data?.roomId || 'table-ronde';
      const { mode, role } = data || {};

      if (!isUserMJ(socket, roomId, role)) {
        throw new Error('Seul le Maître du Jeu peut modifier l\'éclairage de la carte.');
      }

      const newMode = roomManager.setLightingMode(roomId, mode);

      io.to(roomId).emit('map:lighting_updated', {
        roomId,
        lightingMode: newMode
      });

      const modeLabel = newMode === 'night' ? 'Nuit Obscure' : 'Plein Jour';
      io.to(roomId).emit('chat:broadcast', {
        sender: 'Ambiance du Donjon',
        text: `Le Maître du Jeu a instauré le mode [${modeLabel}] sur la carte.`,
        timestamp: new Date().toISOString(),
        color: newMode === 'night' ? '#818cf8' : '#f59e0b',
        isMJ: true
      });

      if (typeof callback === 'function') {
        callback({ success: true, lightingMode: newMode });
      }
    } catch (err) {
      console.error('[MapHandler Error] map:set_lighting_mode :', err.message);
      if (typeof callback === 'function') {
        callback({ success: false, error: err.message });
      }
    }
  });

  /**
   * Ajout d'une source de lumière fixe (brasero, chandelier...) (map:add_light) - Réservé au MJ
   */
  socket.on('map:add_light', (data, callback) => {
    try {
      const roomId = data?.roomId || socket.data?.roomId || 'table-ronde';
      const { light, role } = data || {};

      if (!isUserMJ(socket, roomId, role)) {
        throw new Error('Seul le Maître du Jeu peut placer des sources de lumière fixes.');
      }

      const newLight = roomManager.addLight(roomId, light);

      io.to(roomId).emit('map:light_added', {
        roomId,
        light: newLight
      });

      if (typeof callback === 'function') {
        callback({ success: true, light: newLight });
      }
    } catch (err) {
      console.error('[MapHandler Error] map:add_light :', err.message);
      if (typeof callback === 'function') {
        callback({ success: false, error: err.message });
      }
    }
  });

  /**
   * Suppression d'une source de lumière fixe (map:remove_light) - Réservé au MJ
   */
  socket.on('map:remove_light', (data, callback) => {
    try {
      const roomId = data?.roomId || socket.data?.roomId || 'table-ronde';
      const { lightId, role } = data || {};

      if (!isUserMJ(socket, roomId, role)) {
        throw new Error('Seul le Maître du Jeu peut retirer des sources lumineuses.');
      }

      const removed = roomManager.removeLight(roomId, lightId);

      if (removed) {
        io.to(roomId).emit('map:light_removed', {
          roomId,
          lightId
        });
      }

      if (typeof callback === 'function') {
        callback({ success: true, lightId });
      }
    } catch (err) {
      console.error('[MapHandler Error] map:remove_light :', err.message);
      if (typeof callback === 'function') {
        callback({ success: false, error: err.message });
      }
    }
  });

  /**
   * Suppression de toutes les sources de lumière fixes (map:clear_lights) - Réservé au MJ
   */
  socket.on('map:clear_lights', (data, callback) => {
    try {
      const roomId = data?.roomId || socket.data?.roomId || 'table-ronde';
      const { role } = data || {};

      if (!isUserMJ(socket, roomId, role)) {
        throw new Error('Seul le Maître du Jeu peut supprimer les lumières.');
      }

      roomManager.clearLights(roomId);

      io.to(roomId).emit('map:lights_cleared', { roomId });

      if (typeof callback === 'function') {
        callback({ success: true });
      }
    } catch (err) {
      console.error('[MapHandler Error] map:clear_lights :', err.message);
      if (typeof callback === 'function') {
        callback({ success: false, error: err.message });
      }
    }
  });

  /**
   * Allumer ou éteindre la torche d'un pion (map:toggle_torch)
   */
  socket.on('map:toggle_torch', (data, callback) => {
    try {
      const roomId = data?.roomId || socket.data?.roomId || 'table-ronde';
      const { tokenId, role } = data || {};
      const isMJ = isUserMJ(socket, roomId, role);
      if (!isMJ) {
        const token = roomManager.getMapState(roomId).tokens.find(t => t.id === tokenId);
        if (!ownHero(socket, roomId, token)) throw new Error('Pion non autorisé.');
      }

      const result = roomManager.toggleTokenTorch(roomId, tokenId);

      io.to(roomId).emit('map:torch_toggled', {
        roomId,
        tokenId,
        hasTorch: result.hasTorch,
        torchRadius: result.token.torchRadius
      });

      const tokenName = result.token.name || 'Un aventurier';
      const torchStateText = result.hasTorch
        ? `${tokenName} a allumé une torche (rayon 12 mètres pour le groupe).`
        : `${tokenName} a éteint sa torche.`;

      io.to(roomId).emit('chat:broadcast', {
        sender: 'Lumière & Feu',
        text: torchStateText,
        timestamp: new Date().toISOString(),
        color: '#f59e0b',
        isMJ: false
      });

      if (typeof callback === 'function') {
        callback({ success: true, hasTorch: result.hasTorch });
      }
    } catch (err) {
      console.error('[MapHandler Error] map:toggle_torch :', err.message);
      if (typeof callback === 'function') {
        callback({ success: false, error: err.message });
      }
    }
  });

  /**
   * Applique ou actualise une altération d'état sur un pion (token:set_condition)
   */
  socket.on('token:set_condition', (data, callback) => {
    try {
      const roomId = data?.roomId || socket.data?.roomId || 'table-ronde';
      const { tokenId, conditionId, duration, role } = data || {};
      const isMJ = isUserMJ(socket, roomId, role);
      const room = roomManager.getRoom(roomId);
      const token = (room.map?.tokens || []).find((t) => t.id === tokenId);
      if (!token) throw new Error('Pion introuvable sur la carte.');

      if (!isMJ && !ownHero(socket, roomId, token)) throw new Error('Seul le Maître du Jeu peut appliquer des altérations sur d\'autres pions.');


      const result = roomManager.setTokenCondition(roomId, tokenId, conditionId, duration);

      io.to(roomId).emit('token:conditions_updated', {
        roomId,
        tokenId,
        token: result.token,
        condition: result.condition,
        action: 'set'
      });

      io.to(roomId).emit('chat:broadcast', {
        sender: 'Altération d\'État',
        text: `${result.token.name || 'Un combattant'} est désormais sous l'effet [${result.condition.name}]${result.condition.duration ? ` (${result.condition.duration} tours)` : ''}.`,
        timestamp: new Date().toISOString(),
        color: result.condition.color || '#f59e0b',
        isMJ: isMJ
      });

      if (typeof callback === 'function') {
        callback({ success: true, token: result.token, condition: result.condition });
      }
    } catch (err) {
      console.error('[MapHandler Error] token:set_condition :', err.message);
      if (typeof callback === 'function') {
        callback({ success: false, error: err.message });
      }
    }
  });

  /**
   * Supprime une altération d'état d'un pion (token:remove_condition)
   */
  socket.on('token:remove_condition', (data, callback) => {
    try {
      const roomId = data?.roomId || socket.data?.roomId || 'table-ronde';
      const { tokenId, conditionId, role } = data || {};
      const isMJ = isUserMJ(socket, roomId, role);
      const room = roomManager.getRoom(roomId);
      const token = (room.map?.tokens || []).find((t) => t.id === tokenId);
      if (!token) throw new Error('Pion introuvable sur la carte.');

      if (!isMJ && !ownHero(socket, roomId, token)) throw new Error('Seul le Maître du Jeu peut soigner les altérations d\'autres pions.');


      const result = roomManager.removeTokenCondition(roomId, tokenId, conditionId);

      io.to(roomId).emit('token:conditions_updated', {
        roomId,
        tokenId,
        token: result.token,
        removedCondition: result.removed,
        action: 'removed'
      });

      if (result.removed) {
        io.to(roomId).emit('chat:broadcast', {
          sender: 'Guérison',
          text: `${result.token.name || 'Un combattant'} n'est plus affecté par [${result.removed.name}].`,
          timestamp: new Date().toISOString(),
          color: '#10b981',
          isMJ: isMJ
        });
      }

      if (typeof callback === 'function') {
        callback({ success: true, token: result.token, removed: result.removed });
      }
    } catch (err) {
      console.error('[MapHandler Error] token:remove_condition :', err.message);
      if (typeof callback === 'function') {
        callback({ success: false, error: err.message });
      }
    }
  });

  /**
   * Purifie toutes les altérations d'état d'un pion (token:clear_conditions)
   */
  socket.on('token:clear_conditions', (data, callback) => {
    try {
      const roomId = data?.roomId || socket.data?.roomId || 'table-ronde';
      const { tokenId, role } = data || {};
      const isMJ = isUserMJ(socket, roomId, role);
      const room = roomManager.getRoom(roomId);
      const token = (room.map?.tokens || []).find((t) => t.id === tokenId);
      if (!token) throw new Error('Pion introuvable sur la carte.');

      if (!isMJ && !ownHero(socket, roomId, token)) throw new Error('Seul le Maître du Jeu peut purifier d\'autres pions.');


      const result = roomManager.clearTokenConditions(roomId, tokenId);

      io.to(roomId).emit('token:conditions_updated', {
        roomId,
        tokenId,
        token: result.token,
        clearedCount: result.clearedCount,
        action: 'cleared'
      });

      io.to(roomId).emit('chat:broadcast', {
        sender: 'Purification',
        text: `Toutes les altérations d'état affectant ${result.token.name || 'le combattant'} ont été dissipées.`,
        timestamp: new Date().toISOString(),
        color: '#38bdf8',
        isMJ: isMJ
      });

      if (typeof callback === 'function') {
        callback({ success: true, token: result.token, clearedCount: result.clearedCount });
      }
    } catch (err) {
      console.error('[MapHandler Error] token:clear_conditions :', err.message);
      if (typeof callback === 'function') {
        callback({ success: false, error: err.message });
      }
    }
  });

  /**
   * Obtention du catalogue des altérations d'état disponibles (token:get_conditions_catalogue)
   */
  socket.on('token:get_conditions_catalogue', (data, callback) => {
    try {
      const cb = typeof data === 'function' ? data : callback;
      const list = roomManager.getConditionsList(isUserMJ(socket, socket.data?.roomId) ? socket.data.roomId : null);
      if (typeof cb === 'function') {
        cb({ success: true, conditions: list });
      }
    } catch (err) {
      console.error('[MapHandler Error] token:get_conditions_catalogue :', err.message);
      const cb = typeof data === 'function' ? data : callback;
      if (typeof cb === 'function') {
        cb({ success: false, error: err.message });
      }
    }
  });

  /**
   * Ajout d'une zone d'effet ou terrain difficile (map:add_zone) - Réservé au MJ
   */
  socket.on('map:add_zone', (data, callback) => {
    try {
      const roomId = data?.roomId || socket.data?.roomId || 'table-ronde';
      const { zone, role } = data || {};

      if (!isUserMJ(socket, roomId, role)) {
        throw new Error('Seul le Maître du Jeu peut tracer des zones et terrains.');
      }
      if (!zone) {
        throw new Error('Données de zone invalides.');
      }

      const newZone = roomManager.addZone(roomId, zone);

      io.to(roomId).emit('map:zone_added', {
        roomId,
        zone: newZone
      });

      if (newZone.type !== 'trigger') io.to(roomId).emit('chat:broadcast', {
        sender: 'Architecture Tactique',
        text: newZone.type === 'hazard' ? `Nouvelle zone de danger : [${newZone.name}].` : `Nouveau terrain difficile : [${newZone.name}].`,
        timestamp: new Date().toISOString(),
        color: newZone.color || '#f59e0b',
        isMJ: true
      });

      if (typeof callback === 'function') {
        callback({ success: true, zone: newZone });
      }
    } catch (err) {
      console.error('[MapHandler Error] map:add_zone :', err.message);
      if (typeof callback === 'function') {
        callback({ success: false, error: err.message });
      }
    }
  });

  /**
   * Suppression d'une zone d'effet (map:remove_zone) - Réservé au MJ
   */
  socket.on('map:remove_zone', (data, callback) => {
    try {
      const roomId = data?.roomId || socket.data?.roomId || 'table-ronde';
      const { zoneId, role } = data || {};

      if (!isUserMJ(socket, roomId, role)) {
        throw new Error('Seul le Maître du Jeu peut supprimer des zones.');
      }

      const removed = roomManager.removeZone(roomId, zoneId);

      if (removed) {
        io.to(roomId).emit('map:zone_removed', {
          roomId,
          zoneId
        });
      }

      if (typeof callback === 'function') {
        callback({ success: true, zoneId });
      }
    } catch (err) {
      console.error('[MapHandler Error] map:remove_zone :', err.message);
      if (typeof callback === 'function') {
        callback({ success: false, error: err.message });
      }
    }
  });

  /**
   * Effacement de toutes les zones (map:clear_zones) - Réservé au MJ
   */
  socket.on('map:clear_zones', (data, callback) => {
    try {
      const roomId = data?.roomId || socket.data?.roomId || 'table-ronde';
      const { role } = data || {};

      if (!isUserMJ(socket, roomId, role)) {
        throw new Error('Seul le Maître du Jeu peut réinitialiser les zones.');
      }

      roomManager.clearZones(roomId);

      io.to(roomId).emit('map:zones_cleared', { roomId });

      if (typeof callback === 'function') {
        callback({ success: true });
      }
    } catch (err) {
      console.error('[MapHandler Error] map:clear_zones :', err.message);
      if (typeof callback === 'function') {
        callback({ success: false, error: err.message });
      }
    }
  });

  /**
   * Ajout d'un piège ou passage secret dissimulé (map:add_trap) - Réservé au MJ
   */
  socket.on('map:add_trap', (data, callback) => {
    try {
      const roomId = data?.roomId || socket.data?.roomId || 'table-ronde';
      const { trap, role } = data || {};

      if (!isUserMJ(socket, roomId, role)) {
        throw new Error('Seul le Maître du Jeu peut poser des pièges.');
      }
      if (!trap) {
        throw new Error('Données de piège invalides.');
      }

      const newTrap = roomManager.addTrap(roomId, trap);

      io.to(roomId).emit('map:trap_added', {
        roomId,
        trap: newTrap
      });

      if (typeof callback === 'function') {
        callback({ success: true, trap: newTrap });
      }
    } catch (err) {
      console.error('[MapHandler Error] map:add_trap :', err.message);
      if (typeof callback === 'function') {
        callback({ success: false, error: err.message });
      }
    }
  });

  /**
   * Suppression d'un piège (map:remove_trap) - Réservé au MJ
   */
  socket.on('map:remove_trap', (data, callback) => {
    try {
      const roomId = data?.roomId || socket.data?.roomId || 'table-ronde';
      const { trapId, role } = data || {};

      if (!isUserMJ(socket, roomId, role)) {
        throw new Error('Seul le Maître du Jeu peut supprimer des pièges.');
      }

      const removed = roomManager.removeTrap(roomId, trapId);

      if (removed) {
        io.to(roomId).emit('map:trap_removed', {
          roomId,
          trapId
        });
      }

      if (typeof callback === 'function') {
        callback({ success: true, trapId });
      }
    } catch (err) {
      console.error('[MapHandler Error] map:remove_trap :', err.message);
      if (typeof callback === 'function') {
        callback({ success: false, error: err.message });
      }
    }
  });

  /**
   * Effacement de tous les pièges (map:clear_traps) - Réservé au MJ
   */
  socket.on('map:clear_traps', (data, callback) => {
    try {
      const roomId = data?.roomId || socket.data?.roomId || 'table-ronde';
      const { role } = data || {};

      if (!isUserMJ(socket, roomId, role)) {
        throw new Error('Seul le Maître du Jeu peut réinitialiser les pièges.');
      }

      roomManager.clearTraps(roomId);

      io.to(roomId).emit('map:traps_cleared', { roomId });

      if (typeof callback === 'function') {
        callback({ success: true });
      }
    } catch (err) {
      console.error('[MapHandler Error] map:clear_traps :', err.message);
      if (typeof callback === 'function') {
        callback({ success: false, error: err.message });
      }
    }
  });

  /**
   * Déclenchement d'un piège (map:trigger_trap) :
   * Arrêt forcé du mouvement, dégâts immédiats et application d'altération d'état
   */
  socket.on('map:trigger_trap', (data, callback) => {
    try {
      if (!isUserMJ(socket, data?.roomId || socket.data?.roomId)) throw new Error('Action réservée au serveur ou au MJ.');
      const roomId = data?.roomId || socket.data?.roomId || 'table-ronde';
      const { trapId, tokenId } = data || {};

      if (!trapId) throw new Error('Identifiant de piège manquant.');

      const result = roomManager.triggerTrap(roomId, trapId, tokenId);

      // Notification globale de déclenchement du piège
      io.to(roomId).emit('map:trap_triggered', {
        roomId,
        trapId,
        trap: result.trap,
        token: result.token,
        damage: result.damage,
        condition: result.condition
      });

      // Synchronisation des PV et conditions si un pion a été touché
      if (result.token) {
        io.to(roomId).emit('map:token_moved', {
          roomId,
          tokenId: result.token.id,
          x: result.token.x,
          y: result.token.y,
          token: result.token
        });

        if (result.condition) {
          io.to(roomId).emit('token:conditions_updated', {
            roomId,
            tokenId: result.token.id,
            token: result.token,
            condition: result.condition,
            action: 'set'
          });
        }
      }

      // Annonce dramatique dans le journal de taverne
      const victimName = result.token?.name || 'Un combattant';
      const condText = result.condition ? ` Altération subie : [${result.condition.name}].` : '';
      const dmgText = result.damage > 0 ? ` Subit ${result.damage} dégâts !` : '';

      io.to(roomId).emit('chat:broadcast', {
        sender: 'Piège Déclenché',
        text: `CLAC ! ${victimName} a marché sur [${result.trap.name}] ! Mouvement stoppé net !${dmgText}${condText}`,
        timestamp: new Date().toISOString(),
        color: '#ef4444',
        isMJ: true
      });

      if (typeof callback === 'function') {
        callback({ success: true, result });
      }
    } catch (err) {
      console.error('[MapHandler Error] map:trigger_trap :', err.message);
      if (typeof callback === 'function') {
        callback({ success: false, error: err.message });
      }
    }
  });

  /**
   * Révélation d'un piège par Perception Passive (map:reveal_trap)
   */
  socket.on('map:reveal_trap', (data, callback) => {
    try {
      if (!isUserMJ(socket, data?.roomId || socket.data?.roomId)) throw new Error('Action réservée au serveur ou au MJ.');
      const roomId = data?.roomId || socket.data?.roomId || 'table-ronde';
      const { trapId, characterName, score, dc } = data || {};

      if (!trapId) throw new Error('Identifiant de piège manquant.');

      const result = roomManager.revealTrap(roomId, trapId, characterName, score, dc);

      io.to(roomId).emit('map:trap_revealed', {
        roomId,
        trapId,
        trap: result.trap,
        characterName: result.characterName,
        score: result.score,
        dc: result.dc
      });

      io.to(roomId).emit('chat:broadcast', {
        sender: 'Perception Passive',
        text: `[Vigilance] ${result.characterName} a décelé un mécanisme caché : [${result.trap.name}] (Perception ${result.score} >= DD ${result.dc}) !`,
        timestamp: new Date().toISOString(),
        color: '#eab308',
        isMJ: false
      });

      if (typeof callback === 'function') {
        callback({ success: true, result });
      }
    } catch (err) {
      console.error('[MapHandler Error] map:reveal_trap :', err.message);
      if (typeof callback === 'function') {
        callback({ success: false, error: err.message });
      }
    }
  });

  /**
   * Désamorçage ou réarmement d'un piège (map:disarm_trap)
   */
  socket.on('map:disarm_trap', (data, callback) => {
    try {
      const roomId = data?.roomId || socket.data?.roomId || 'table-ronde';
      const { trapId, isDisarmed } = data || {};

      if (!trapId) throw new Error('Identifiant de piège manquant.');

      const result = roomManager.disarmTrap(roomId, trapId, isDisarmed !== false);

      io.to(roomId).emit('map:trap_disarmed', {
        roomId,
        trapId,
        trap: result.trap
      });

      const stateLabel = result.trap.disarmed ? 'désamorcé et neutralisé' : 'réarmé';
      io.to(roomId).emit('chat:broadcast', {
        sender: 'Mécanismes & Pièges',
        text: `Le piège [${result.trap.name}] a été ${stateLabel}.`,
        timestamp: new Date().toISOString(),
        color: result.trap.disarmed ? '#10b981' : '#f59e0b',
        isMJ: false
      });

      if (typeof callback === 'function') {
        callback({ success: true, trap: result.trap });
      }
    } catch (err) {
      console.error('[MapHandler Error] map:disarm_trap :', err.message);
      if (typeof callback === 'function') {
        callback({ success: false, error: err.message });
      }
    }
  });

  /**
   * Déclenchement d'une zone de danger permanent lorsqu'un pion s'y arrête (map:hazard_damage)
   */
  socket.on('map:hazard_damage', (data, callback) => {
    try {
      if (!isUserMJ(socket, data?.roomId || socket.data?.roomId)) throw new Error('Action réservée au serveur ou au MJ.');
      const roomId = data?.roomId || socket.data?.roomId || 'table-ronde';
      const { zoneId, tokenId } = data || {};

      if (!zoneId || !tokenId) throw new Error('Identifiant de zone ou pion manquant.');

      const result = roomManager.applyHazardZone(roomId, zoneId, tokenId);

      io.to(roomId).emit('map:hazard_triggered', {
        roomId,
        zoneId,
        tokenId,
        zone: result.zone,
        token: result.token,
        damage: result.damage,
        condition: result.condition
      });

      if (result.condition) {
        io.to(roomId).emit('token:conditions_updated', {
          roomId,
          tokenId: result.token.id,
          token: result.token,
          condition: result.condition,
          action: 'set'
        });
      }

      const victimName = result.token.name || 'Un combattant';
      const condText = result.condition ? ` et subit l'altération [${result.condition.name}].` : '.';
      const dmgText = result.damage > 0 ? ` Subit ${result.damage} dégâts` : '';

      io.to(roomId).emit('chat:broadcast', {
        sender: 'Zone de Danger',
        text: `[Danger Actif] ${victimName} s'est arrêté dans [${result.zone.name}] !${dmgText}${condText}`,
        timestamp: new Date().toISOString(),
        color: result.zone.color || '#ea580c',
        isMJ: true
      });

      if (typeof callback === 'function') {
        callback({ success: true, result });
      }
    } catch (err) {
      console.error('[MapHandler Error] map:hazard_damage :', err.message);
      if (typeof callback === 'function') {
        callback({ success: false, error: err.message });
      }
    }
  });

  /**
   * Récupération des scènes existantes (scene:list)
   */
  socket.on('scene:list', (data, callback) => {
    try {
      const roomId = data?.roomId || socket.data?.roomId || 'table-ronde';
      const result = roomManager.getScenes(roomId);
      if (typeof callback === 'function') {
        callback({ success: true, ...result });
      }
    } catch (err) {
      console.error('[MapHandler Error] scene:list :', err.message);
      if (typeof callback === 'function') {
        callback({ success: false, error: err.message });
      }
    }
  });

  /**
   * Création d'une nouvelle scène de jeu (scene:create) - Réservé au MJ
   */
  socket.on('scene:create', (data, callback) => {
    try {
      const roomId = data?.roomId || socket.data?.roomId || 'table-ronde';
      const { scene, role } = data || {};

      if (!isUserMJ(socket, roomId, role)) {
        throw new Error('Action réservée au Maître du Jeu.');
      }

      const newScene = roomManager.createScene(roomId, scene || {});
      const room = roomManager.getRoom(roomId);

      io.to(roomId).emit('scene:created', {
        scene: newScene,
        activeSceneId: room.activeSceneId,
        scenes: room.scenes.map(sceneSummary)
      });

      io.to(roomId).emit('chat:broadcast', {
        sender: 'Maître du Jeu',
        text: `[Scènes] Nouvelle carte préparée : "${newScene.name}".`,
        timestamp: new Date().toISOString(),
        color: '#f59e0b',
        isMJ: true
      });

      if (typeof callback === 'function') {
        callback({ success: true, scene: newScene });
      }
    } catch (err) {
      console.error('[MapHandler Error] scene:create :', err.message);
      if (typeof callback === 'function') {
        callback({ success: false, error: err.message });
      }
    }
  });

  /**
   * Changement de la scène active pour toute la salle (scene:switch) - Réservé au MJ
   */
  socket.on('scene:switch', (data, callback) => {
    try {
      const roomId = data?.roomId || socket.data?.roomId || 'table-ronde';
      const { sceneId, targetSceneId, transportPlayers = true, targetX = null, targetY = null, role } = data || {};
      const finalSceneId = sceneId || targetSceneId;

      if (!isUserMJ(socket, roomId, role)) {
        throw new Error('Action réservée au Maître du Jeu.');
      }

      const res = roomManager.switchScene(roomId, finalSceneId, transportPlayers, targetX, targetY);
      const room = roomManager.getRoom(roomId);

      io.to(roomId).emit('scene:switched', {
        activeSceneId: res.activeSceneId,
        scene: res.scene,
        transportedTokens: res.transportedTokens,
        scenes: room.scenes.map(sceneSummary)
      });

      io.to(roomId).emit('chat:broadcast', {
        sender: 'Maître du Jeu',
        text: `[Transition] La table passe à la scène : [${res.scene.name}].`,
        timestamp: new Date().toISOString(),
        color: '#f59e0b',
        isMJ: true
      });

      if (typeof callback === 'function') {
        callback({ success: true, ...res });
      }
    } catch (err) {
      console.error('[MapHandler Error] scene:switch :', err.message);
      if (typeof callback === 'function') {
        callback({ success: false, error: err.message });
      }
    }
  });

  /** Commande réservée au MJ, dont l'effet passe par la synchronisation d'état. */
  const byMaster = (event, action) => socket.on(event, (data, callback) => {
    try {
      const { roomId } = socket.data;
      if (!isUserMJ(socket, roomId)) throw new Error('Action réservée au Maître du Jeu.');
      const result = action(roomManager.getRoom(roomId), data || {});
      roomManager.triggerAutoSave(roomId);
      callback?.({ success: true, ...result });
    } catch (error) { callback?.({ success: false, error: error.message }); }
  });
  byMaster('scene:set_mood', (room, { sceneId, ambience, weather }) => {
    const scene = room.scenes.find(s => s.id === sceneId);
    if (!scene) throw new Error('Scène introuvable.');
    const { music } = ambience || {};
    if (music && !['keep', 'silence'].includes(music) && !room.sounds?.playlists?.some(p => p.id === music)) throw new Error('Liste de lecture introuvable.');
    changeMood(scene, { ambience, weather });
  });
  // Images posées sur la scène en cours. La table les reçoit par la synchronisation d'état.
  byMaster('image:add', (room, { image }) => ({ imageId: addImage(room, image || {}).id }));
  byMaster('image:update', (room, { imageId, fields }) => { updateImage(room, imageId, fields); });
  byMaster('image:remove', (room, { imageId }) => { removeImage(room, imageId); });
  byMaster('scene:play_ambience', room => roomManager.enterScene(room, true));

  /**
   * Mise à jour des réglages d'une scène (scene:update) - Réservé au MJ
   */
  socket.on('scene:update', (data, callback) => {
    try {
      const roomId = data?.roomId || socket.data?.roomId || 'table-ronde';
      const { sceneId, updates, role } = data || {};

      if (!isUserMJ(socket, roomId, role)) {
        throw new Error('Action réservée au Maître du Jeu.');
      }

      const updatedScene = roomManager.updateScene(roomId, sceneId, updates || {});
      const room = roomManager.getRoom(roomId);

      io.to(roomId).emit('scene:updated', {
        scene: updatedScene,
        activeSceneId: room.activeSceneId,
        scenes: room.scenes.map(sceneSummary)
      });

      // Si c'est la scène active qui a été modifiée, re-synchroniser les clients
      if (room.activeSceneId === sceneId) {
        io.to(roomId).emit('map:sync', { map: updatedScene });
      }

      if (typeof callback === 'function') {
        callback({ success: true, scene: updatedScene });
      }
    } catch (err) {
      console.error('[MapHandler Error] scene:update :', err.message);
      if (typeof callback === 'function') {
        callback({ success: false, error: err.message });
      }
    }
  });

  /**
   * Suppression d'une scène (scene:delete) - Réservé au MJ
   */
  socket.on('scene:delete', (data, callback) => {
    try {
      const roomId = data?.roomId || socket.data?.roomId || 'table-ronde';
      const { sceneId, role } = data || {};

      if (!isUserMJ(socket, roomId, role)) {
        throw new Error('Action réservée au Maître du Jeu.');
      }

      const res = roomManager.deleteScene(roomId, sceneId);
      const room = roomManager.getRoom(roomId);

      io.to(roomId).emit('scene:deleted', {
        deletedSceneId: res.deletedSceneId,
        newActiveScene: res.newActiveScene,
        scenes: room.scenes.map(sceneSummary)
      });

      if (res.newActiveScene) {
        io.to(roomId).emit('scene:switched', {
          activeSceneId: res.newActiveScene.id,
          scene: res.newActiveScene,
          transportedTokens: [],
          scenes: room.scenes
        });
      }

      if (typeof callback === 'function') {
        callback({ success: true, ...res });
      }
    } catch (err) {
      console.error('[MapHandler Error] scene:delete :', err.message);
      if (typeof callback === 'function') {
        callback({ success: false, error: err.message });
      }
    }
  });

  /**
   * Ajout d'un téléporteur / point de passage (scene:add_teleporter) - Réservé au MJ
   */
  socket.on('scene:add_teleporter', (data, callback) => {
    try {
      const roomId = data?.roomId || socket.data?.roomId || 'table-ronde';
      const { teleporter, role } = data || {};

      if (!isUserMJ(socket, roomId, role)) {
        throw new Error('Action réservée au Maître du Jeu.');
      }

      const newTeleporter = roomManager.addTeleporter(roomId, teleporter || {});
      io.to(roomId).emit('scene:teleporter_added', { teleporter: newTeleporter });

      io.to(roomId).emit('chat:broadcast', {
        sender: 'Maître du Jeu',
        text: `[Transition] Nouveau point de passage installé : "${newTeleporter.name}".`,
        timestamp: new Date().toISOString(),
        color: '#6366f1',
        isMJ: true
      });

      if (typeof callback === 'function') {
        callback({ success: true, teleporter: newTeleporter });
      }
    } catch (err) {
      console.error('[MapHandler Error] scene:add_teleporter :', err.message);
      if (typeof callback === 'function') {
        callback({ success: false, error: err.message });
      }
    }
  });

  /**
   * Suppression d'un téléporteur (scene:remove_teleporter) - Réservé au MJ
   */
  socket.on('scene:remove_teleporter', (data, callback) => {
    try {
      const roomId = data?.roomId || socket.data?.roomId || 'table-ronde';
      const { teleporterId, role } = data || {};

      if (!isUserMJ(socket, roomId, role)) {
        throw new Error('Action réservée au Maître du Jeu.');
      }

      const removed = roomManager.removeTeleporter(roomId, teleporterId);
      if (removed) {
        io.to(roomId).emit('scene:teleporter_removed', { teleporterId });
      }

      if (typeof callback === 'function') {
        callback({ success: true, removed });
      }
    } catch (err) {
      console.error('[MapHandler Error] scene:remove_teleporter :', err.message);
      if (typeof callback === 'function') {
        callback({ success: false, error: err.message });
      }
    }
  });

  /**
   * Déclenchement d'un téléporteur lorsqu'un pion marche dessus (scene:trigger_teleporter)
   * Téléporte tout le groupe vers la scène liée à l'emplacement précis fixé par le MJ
   */
  socket.on('scene:trigger_teleporter', (data, callback) => {
    try {
      const roomId = data?.roomId || socket.data?.roomId || 'table-ronde';
      const { teleporterId, tokenId } = data || {};
      if (!isUserMJ(socket, roomId)) {
        if (roomManager.getSettings(roomId).movementPaused) throw new Error('Le MJ a suspendu les déplacements.');
        const map = roomManager.getMapState(roomId);
        const token = (map.tokens || []).find(t => t.id === tokenId);
        const portal = (map.teleporters || []).find(t => t.id === teleporterId);
        if (map.currentTurn && map.currentTurn.slot !== token?.slot) throw new Error('Ce n\'est pas votre tour d\'agir !');
        if (!ownHero(socket, roomId, token) || !portal || tactical.distance(token, portal) > (portal.r || 25) + (token.size || 40) / 2) throw new Error('Téléporteur inaccessible.');
      }

      const res = useTeleporter(roomId, teleporterId, tokenId);

      if (typeof callback === 'function') {
        callback({ success: true, ...res });
      }
    } catch (err) {
      console.error('[MapHandler Error] scene:trigger_teleporter :', err.message);
      if (typeof callback === 'function') {
        callback({ success: false, error: err.message });
      }
    }
  });

  // ------------------------------------------------------------
  // GESTIONNAIRES DU CARNET D'ENQUÊTE & MUR DE DÉTECTIVE
  // ------------------------------------------------------------

  /**
   * Récupère l'état complet du carnet d'enquête (investigation:get)
   */
  socket.on('investigation:get', (data, callback) => {
    try {
      const roomId = data?.roomId || socket.data?.roomId || 'table-ronde';
      const investigation = roomManager.getInvestigation(roomId);
      if (typeof callback === 'function') {
        callback({ success: true, investigation });
      }
    } catch (err) {
      console.error('[MapHandler Error] investigation:get :', err.message);
      if (typeof callback === 'function') {
        callback({ success: false, error: err.message });
      }
    }
  });

  /**
   * Ajoute un nouvel indice, rumeur, portrait ou document (investigation:add_clue)
   */
  socket.on('investigation:add_clue', (data, callback) => {
    try {
      const roomId = data?.roomId || socket.data?.roomId || 'table-ronde';
      const { clue } = data || {};

      const newClue = roomManager.addClue(roomId, clue);
      if (newClue) {
        io.to(roomId).emit('investigation:clue_added', { clue: newClue });
        io.to(roomId).emit('chat:broadcast', {
          sender: 'Carnet d\'Enquête',
          text: `[Nouvel Indice] "${newClue.title}" a été épinglé sur le mur d'enquête par ${newClue.author}.`,
          timestamp: new Date().toISOString(),
          color: '#f59e0b',
          isMJ: false
        });
      }

      if (typeof callback === 'function') {
        callback({ success: Boolean(newClue), clue: newClue });
      }
    } catch (err) {
      console.error('[MapHandler Error] investigation:add_clue :', err.message);
      if (typeof callback === 'function') {
        callback({ success: false, error: err.message });
      }
    }
  });

  /**
   * Met à jour les détails d'un indice (investigation:update_clue)
   */
  socket.on('investigation:update_clue', (data, callback) => {
    try {
      const roomId = data?.roomId || socket.data?.roomId || 'table-ronde';
      const { clueId, updates } = data || {};

      const updatedClue = roomManager.updateClue(roomId, clueId, updates);
      if (updatedClue) {
        io.to(roomId).emit('investigation:clue_updated', { clue: updatedClue });
      }

      if (typeof callback === 'function') {
        callback({ success: Boolean(updatedClue), clue: updatedClue });
      }
    } catch (err) {
      console.error('[MapHandler Error] investigation:update_clue :', err.message);
      if (typeof callback === 'function') {
        callback({ success: false, error: err.message });
      }
    }
  });

  /**
   * Déplace un indice sur le tableau en temps réel (investigation:move_clue)
   */
  socket.on('investigation:move_clue', (data) => {
    try {
      const roomId = data?.roomId || socket.data?.roomId || 'table-ronde';
      const { clueId, x, y } = data || {};
      if (!clueId || typeof x !== 'number' || typeof y !== 'number') return;

      const movedClue = roomManager.moveClue(roomId, clueId, x, y);
      if (movedClue) {
        // Broadcast à tous les autres clients pour fluidité
        socket.to(roomId).emit('investigation:clue_moved', { clueId, x, y });
      }
    } catch (err) {
      console.error('[MapHandler Error] investigation:move_clue :', err.message);
    }
  });

  /**
   * Supprime un indice et ses liens associés (investigation:delete_clue)
   */
  socket.on('investigation:delete_clue', (data, callback) => {
    try {
      const roomId = data?.roomId || socket.data?.roomId || 'table-ronde';
      const { clueId } = data || {};

      const success = roomManager.deleteClue(roomId, clueId);
      if (success) {
        io.to(roomId).emit('investigation:clue_deleted', { clueId });
      }

      if (typeof callback === 'function') {
        callback({ success });
      }
    } catch (err) {
      console.error('[MapHandler Error] investigation:delete_clue :', err.message);
      if (typeof callback === 'function') {
        callback({ success: false, error: err.message });
      }
    }
  });

  /**
   * Brise le sceau de cire d'une lettre scellée (investigation:unseal)
   */
  socket.on('investigation:unseal', (data, callback) => {
    try {
      const roomId = data?.roomId || socket.data?.roomId || 'table-ronde';
      const { clueId, unsealedBy } = data || {};

      const clue = roomManager.unsealClue(roomId, clueId, unsealedBy || 'Aventurier');
      if (clue) {
        io.to(roomId).emit('investigation:clue_unsealed', { clue });
        io.to(roomId).emit('chat:broadcast', {
          sender: 'Révélation Secrète',
          text: `[Sceau Brisé] Le cachet de cire de "${clue.title}" a été rompu par ${clue.unsealedBy} ! Son contenu est désormais révélé.`,
          timestamp: new Date().toISOString(),
          color: '#ef4444',
          isMJ: false
        });
      }

      if (typeof callback === 'function') {
        callback({ success: Boolean(clue), clue });
      }
    } catch (err) {
      console.error('[MapHandler Error] investigation:unseal :', err.message);
      if (typeof callback === 'function') {
        callback({ success: false, error: err.message });
      }
    }
  });

  /**
   * Ajoute une hypothèse / déduction collective (investigation:add_deduction)
   */
  socket.on('investigation:add_deduction', (data, callback) => {
    try {
      const roomId = data?.roomId || socket.data?.roomId || 'table-ronde';
      const { clueId, deduction } = data || {};

      const res = roomManager.addClueDeduction(roomId, clueId, deduction);
      if (res?.deduction) {
        io.to(roomId).emit('investigation:deduction_added', {
          clueId,
          deduction: res.deduction
        });
      }

      if (typeof callback === 'function') {
        callback({ success: Boolean(res?.deduction), deduction: res?.deduction });
      }
    } catch (err) {
      console.error('[MapHandler Error] investigation:add_deduction :', err.message);
      if (typeof callback === 'function') {
        callback({ success: false, error: err.message });
      }
    }
  });

  /**
   * Relie deux indices avec une ficelle rouge (investigation:add_link)
   */
  socket.on('investigation:add_link', (data, callback) => {
    try {
      const roomId = data?.roomId || socket.data?.roomId || 'table-ronde';
      const { link } = data || {};

      const newLink = roomManager.addInvestigationLink(roomId, link);
      if (newLink) {
        io.to(roomId).emit('investigation:link_added', { link: newLink });
      }

      if (typeof callback === 'function') {
        callback({ success: Boolean(newLink), link: newLink });
      }
    } catch (err) {
      console.error('[MapHandler Error] investigation:add_link :', err.message);
      if (typeof callback === 'function') {
        callback({ success: false, error: err.message });
      }
    }
  });

  /**
   * Coupe / supprime une ficelle de liaison (investigation:delete_link)
   */
  socket.on('investigation:delete_link', (data, callback) => {
    try {
      const roomId = data?.roomId || socket.data?.roomId || 'table-ronde';
      const { linkId } = data || {};

      const success = roomManager.deleteInvestigationLink(roomId, linkId);
      if (success) {
        io.to(roomId).emit('investigation:link_deleted', { linkId });
      }

      if (typeof callback === 'function') {
        callback({ success });
      }
    } catch (err) {
      console.error('[MapHandler Error] investigation:delete_link :', err.message);
      if (typeof callback === 'function') {
        callback({ success: false, error: err.message });
      }
    }
  });

  /**
   * Nettoie tout le tableau d'enquête (investigation:clear_all) - Réservé MJ
   */
  socket.on('investigation:clear_all', (data, callback) => {
    try {
      const roomId = data?.roomId || socket.data?.roomId || 'table-ronde';
      const { role } = data || {};

      if (!isUserMJ(socket, roomId, role)) {
        return callback?.({ success: false, error: 'Seul le Maître du Jeu peut réinitialiser le tableau.' });
      }

      const success = roomManager.clearInvestigation(roomId);
      if (success) {
        io.to(roomId).emit('investigation:cleared');
      }

      if (typeof callback === 'function') {
        callback({ success });
      }
    } catch (err) {
      console.error('[MapHandler Error] investigation:clear_all :', err.message);
      if (typeof callback === 'function') {
        callback({ success: false, error: err.message });
      }
    }
  });

  /**
   * Diffusion et enregistrement des traces de craie libre (draw:stroke)
   */
  socket.on('draw:stroke', (data, callback) => {
    try {
      const roomId = data?.roomId || socket.data?.roomId || 'table-ronde';
      const stroke = data?.stroke;

      if (!stroke || !Array.isArray(stroke.points) || stroke.points.length === 0) {
        if (typeof callback === 'function') callback({ success: false, error: 'Trace invalide' });
        return;
      }

      if (stroke.isEphemeral) {
        // Trace ephemere : diffusion immediate a tous les autres clients dans la salle sans ecriture disque
        socket.to(roomId).emit('draw:stroke', { stroke: { ...stroke, author: socket.data.user?.username } });
        if (typeof callback === 'function') callback({ success: true, stroke });
      } else {
        // Trace permanent : sauvegarde dans la scene active et diffusion aux autres clients
        const savedStroke = roomManager.addDrawing(roomId, { ...stroke, author: socket.data.user?.username }, socket.data.identityId);
        if (savedStroke) {
          socket.to(roomId).emit('draw:stroke', { stroke: savedStroke });
          if (typeof callback === 'function') callback({ success: true, stroke: savedStroke });
        } else {
          if (typeof callback === 'function') callback({ success: false, error: 'Echec enregistrement trace' });
        }
      }
    } catch (err) {
      console.error('[MapHandler Error] draw:stroke :', err.message);
      if (typeof callback === 'function') callback({ success: false, error: err.message });
    }
  });

  /**
   * Effacement d'un trace de craie permanent cible (draw:erase)
   */
  socket.on('draw:erase', (data, callback) => {
    try {
      const roomId = data?.roomId || socket.data?.roomId || 'table-ronde';
      const { drawingId } = data || {};

      if (!drawingId) {
        if (typeof callback === 'function') callback({ success: false, error: 'Identifiant de trace manquant' });
        return;
      }

      // Un joueur n'efface que ses propres tracés.
      const success = roomManager.deleteDrawing(roomId, drawingId, isUserMJ(socket, roomId) ? null : socket.data.identityId);
      if (success) {
        io.to(roomId).emit('draw:erased', { drawingId });
      }

      if (typeof callback === 'function') callback(success ? { success } : { success, error: 'Ce tracé ne vous appartient pas.' });
    } catch (err) {
      console.error('[MapHandler Error] draw:erase :', err.message);
      if (typeof callback === 'function') callback({ success: false, error: err.message });
    }
  });

  /**
   * Effacement des traces de craie (draw:clear) - par auteur ou global (MJ)
   */
  socket.on('draw:clear', (data, callback) => {
    try {
      const roomId = data?.roomId || socket.data?.roomId || 'table-ronde';
      const { all, role } = data || {};

      if (all && !isUserMJ(socket, roomId, role)) {
        if (typeof callback === 'function') {
          callback({ success: false, error: 'Seul le Maitre du Jeu peut effacer l\'ardoise complete.' });
        }
        return;
      }

      const success = roomManager.clearDrawings(roomId, { ownerId: socket.data.identityId, all: Boolean(all) });
      if (success) {
        io.to(roomId).emit('draw:cleared', { all: Boolean(all) });
      }

      if (typeof callback === 'function') callback({ success });
    } catch (err) {
      console.error('[MapHandler Error] draw:clear :', err.message);
      if (typeof callback === 'function') callback({ success: false, error: err.message });
    }
  });

  /**
   * Signal d'attention anime / Ping lumineux (map:ping)
   */
  socket.on('map:ping', (data) => {
    try {
      const roomId = data?.roomId || socket.data?.roomId || 'table-ronde';
      const author = socket.data.user?.username || 'Aventurier';
      const ping = {
        id: `ping_${Date.now()}_${Math.random().toString(36).substr(2, 6)}`,
        x: Number(data?.x) || 0,
        y: Number(data?.y) || 0,
        color: data?.color || '#f59e0b',
        author,
        createdAt: Date.now()
      };

      io.to(roomId).emit('map:ping', { ping });
    } catch (err) {
      console.error('[MapHandler Error] map:ping :', err.message);
    }
  });

  // ============================================================
  // OBJETS & ELEMENTS INTERACTIFS BAC A SABLE (FEATURE 3)
  // ============================================================

  /**
   * Ajout d'un nouvel objet interactif par le MJ
   */
  socket.on('prop:add', (data, callback) => {
    try {
      const roomId = data?.roomId || socket.data?.roomId || 'table-ronde';
      const { propData, role } = data || {};

      if (!isUserMJ(socket, roomId, role)) {
        if (typeof callback === 'function') {
          callback({ success: false, error: 'Seul le Maitre du Jeu peut deposer des objets interactifs.' });
        }
        return;
      }

      const prop = roomManager.addProp(roomId, propData);
      if (prop) {
        io.to(roomId).emit('prop:added', { prop });
        if (typeof callback === 'function') callback({ success: true, prop });
      } else {
        if (typeof callback === 'function') callback({ success: false, error: 'Echec de creation de l\'objet.' });
      }
    } catch (err) {
      console.error('[MapHandler Error] prop:add :', err.message);
      if (typeof callback === 'function') callback({ success: false, error: err.message });
    }
  });

  /**
   * Mise a jour d'un objet interactif par le MJ
   */
  socket.on('prop:update', (data, callback) => {
    try {
      const roomId = data?.roomId || socket.data?.roomId || 'table-ronde';
      const { propId, updates, role } = data || {};

      if (!isUserMJ(socket, roomId, role)) {
        if (typeof callback === 'function') {
          callback({ success: false, error: 'Seul le Maitre du Jeu peut modifier cet objet.' });
        }
        return;
      }

      // Les notes ne sont pas montrées à l'ordinateur discret : un champ vide ne doit pas les effacer.
      if (updates && isDiscreet(socket, roomManager.getRoom(roomId))) delete updates.secretNotes;
      const prop = roomManager.updateProp(roomId, propId, updates);
      if (prop) {
        io.to(roomId).emit('prop:updated', { prop });
        if (typeof callback === 'function') callback({ success: true, prop });
      } else {
        if (typeof callback === 'function') callback({ success: false, error: 'Objet introuvable.' });
      }
    } catch (err) {
      console.error('[MapHandler Error] prop:update :', err.message);
      if (typeof callback === 'function') callback({ success: false, error: err.message });
    }
  });

  /**
   * Deplacement d'un objet interactif
   */
  socket.on('prop:move', (data, callback) => {
    try {
      const roomId = data?.roomId || socket.data?.roomId || 'table-ronde';
      const { propId, x, y, role } = data || {};

      if (!isUserMJ(socket, roomId, role)) {
        if (typeof callback === 'function') {
          callback({ success: false, error: 'Seul le Maitre du Jeu peut deplacer des objets.' });
        }
        return;
      }

      const prop = roomManager.updateProp(roomId, propId, { x, y });
      if (prop) {
        io.to(roomId).emit('prop:moved', { propId, x: prop.x, y: prop.y });
        if (typeof callback === 'function') callback({ success: true, prop });
      } else {
        if (typeof callback === 'function') callback({ success: false });
      }
    } catch (err) {
      console.error('[MapHandler Error] prop:move :', err.message);
      if (typeof callback === 'function') callback({ success: false, error: err.message });
    }
  });

  /**
   * Suppression d'un objet interactif par le MJ
   */
  socket.on('prop:remove', (data, callback) => {
    try {
      const roomId = data?.roomId || socket.data?.roomId || 'table-ronde';
      const { propId, role } = data || {};

      if (!isUserMJ(socket, roomId, role)) {
        if (typeof callback === 'function') {
          callback({ success: false, error: 'Seul le Maitre du Jeu peut supprimer un objet.' });
        }
        return;
      }

      const success = roomManager.removeProp(roomId, propId);
      if (success) {
        io.to(roomId).emit('prop:removed', { propId });
      }
      if (typeof callback === 'function') callback({ success });
    } catch (err) {
      console.error('[MapHandler Error] prop:remove :', err.message);
      if (typeof callback === 'function') callback({ success: false, error: err.message });
    }
  });

  /**
   * Actionne un mécanisme : coffre, levier, trappe ou portail. La demande au MJ, s'il en faut une, est déjà passée.
   */
  socket.on('prop:use', (data, callback) => {
    try {
      const { roomId } = socket.data, room = roomManager.getRoom(roomId), isMJ = isUserMJ(socket, roomId), { propId, tokenId } = data || {};
      let prop, token = null, hero = null;
      if (isMJ) {
        prop = (room.map.props || []).find((p) => p.id === propId);
        if (!prop?.device) throw new Error('Mécanisme introuvable.');
        if (!Devices.isReady(room, prop) && !prop.device.on) throw new Error('Ce mécanisme n’est relié à rien. Réglez-le d’abord.');
        const near = (t) => tactical.distance(t, prop);
        token = tokenId ? room.map.tokens.find((t) => t.id === tokenId) || null : room.map.tokens.filter((t) => t.type === 'player' && near(t) <= Devices.reachOf(prop)).sort((a, b) => near(a) - near(b))[0] || null;
      } else ({ prop, token, hero } = Devices.approach(room, socket.data.identityId, data || {}));
      const { device } = prop, { kind } = device, travels = Devices.leads(room, device), moves = device.actions.some((action) => action.type === 'teleport');
      if (!isMJ && (travels || moves) && roomManager.getSettings(roomId).movementPaused) throw new Error('Le MJ a suspendu les déplacements.');
      if (isMJ && moves && !travels && !token) throw new Error('Aucun héros n’est assez près. Choisissez un pion, puis actionnez.');
      const used = { name: prop.name, hero: hero?.name || token?.name || null };
      // Un coffre ouvert que le MJ actionne se referme, et reprend son secret.
      if (kind === 'chest' && device.on) {
        Object.assign(prop, { isDocRevealed: false, stateLabel: 'Fermé' });
        device.on = false;
        roomManager._touch(room);
        callback?.({ success: true, used: { ...used, on: false } });
        return;
      }
      device.on = kind === 'lever' ? !device.on : true;
      if (kind === 'chest') { Object.assign(prop, { isDocRevealed: Boolean(prop.revealedDoc), stateLabel: 'Ouvert' }); if (prop.lock) prop.lock.locked = false; }
      const { messages, moved } = roomManager.runActions(roomId, device.actions, token, { spread: true });
      tell(roomId, messages, token);
      if (!isMJ) tellMasters(roomId, `${hero.name} a actionné « ${prop.name} ».`);
      if (moved && token.type === 'player') exploreFrom(roomId, token.id);
      if (travels) announceCrossing(roomId, { triggered: true, teleporter: { name: prop.name }, ...roomManager.switchScene(roomId, device.scene) });
      callback?.({ success: true, used: { ...used, on: device.on } });
    } catch (err) { callback?.({ success: false, error: err.message }); }
  });

  // --- Butin ---------------------------------------------------------------------------------
  /** Le MJ remplit un coffre : { propId, loot: { coins, items: [{ id | name, qty }] } }. */
  socket.on('prop:loot', async (data, callback) => {
    try {
      const { roomId } = socket.data, chest = () => (roomManager.getRoom(roomId).map.props || []).find((p) => p.id === data?.propId && p.device?.kind === 'chest');
      if (!isUserMJ(socket, roomId)) throw new Error('Action réservée au MJ.');
      if (!chest()) throw new Error('Mécanisme introuvable.');
      chest().loot = await Loot.fill(data.loot, languageOf(data.language));
      roomManager._touch(roomManager.getRoom(roomId));
      callback?.({ success: true });
    } catch (err) { callback?.({ success: false, error: err.message }); }
  });
  /** Un héros prend une ligne du coffre (`key`), les pièces ('coins') ou tout ('all'). */
  socket.on('prop:take', (data, callback) => {
    try {
      const { roomId } = socket.data, room = roomManager.getRoom(roomId), { propId, tokenId, key } = data || {}, onBody = tokenId !== undefined;
      let prop, body, hero;
      if (onBody && isUserMJ(socket, roomId)) {
        body = room.map.tokens.find((t) => t.id === tokenId);
        const why = Spoils.barred(body);
        if (why) throw new Error(why);
        const near = (t) => tactical.distance(t, body), token = room.map.tokens.filter((t) => t.type === 'player' && near(t) <= Spoils.reachOf(body)).sort((a, b) => near(a) - near(b))[0];
        hero = token && heroOfToken(room, token);
        if (!hero) throw new Error('Aucun héros n’est assez près.');
      } else if (onBody) ({ body, hero } = Spoils.approach(room, socket.data.identityId, data));
      else if (isUserMJ(socket, roomId)) {
        prop = (room.map.props || []).find((p) => p.id === propId);
        const why = Devices.emptyFor(room, prop);
        if (why) throw new Error(why);
        const near = (t) => tactical.distance(t, prop), token = room.map.tokens.filter((t) => t.type === 'player' && near(t) <= Devices.reachOf(prop)).sort((a, b) => near(a) - near(b))[0];
        hero = token && heroOfToken(room, token);
        if (!hero) throw new Error('Aucun héros n’est assez près du coffre.');
      } else ({ prop, hero } = Devices.approach(room, socket.data.identityId, data || {}, Devices.emptyFor));
      const from = body || prop, loot = body ? body.spoils.loot : prop.loot, coins = { key: 'coins', name: languageOf(data.language) === 'en' ? 'Gold pieces' : 'Pièces d’or', desc: '', icon: '💰', type: 'coins', qty: loot.coins };
      const wanted = [...(loot.coins ? [coins] : []), ...loot.items].filter((item) => key === 'all' || item.key === key);
      if (!wanted.length) throw new Error('Quelqu’un l’a déjà pris.');
      const taken = [];
      for (const item of wanted) {
        // Sac plein : ce qui est déjà pris le reste, le reste attend dans le coffre.
        try { roomManager.stowItem(roomId, hero.slot, item); } catch (error) { if (taken.length) break; throw error; }
        if (item === coins) loot.coins = 0; else loot.items = loot.items.filter((other) => other !== item);
        taken.push({ name: item.name, qty: item.qty });
      }
      roomManager._touch(room);
      const list = taken.map(({ name, qty }) => (qty > 1 ? `${name} × ${qty}` : name)).join(', ');
      if (!isUserMJ(socket, roomId)) tellMasters(roomId, body ? `${hero.name} a pris sur « ${body.name} » : ${list}.` : `${hero.name} a pris dans « ${prop.name} » : ${list}.`);
      callback?.({ success: true, taken: { name: from.name, hero: hero.name, count: taken.length, left: wanted.length - taken.length, list: taken } });
    } catch (err) { callback?.({ success: false, error: err.message }); }
  });

  /**
   * Butin de monstres : { tokenIds, state, loot, language }. `auto` : tirage à la chute ; `ready` : préparé ; `open` : laissé aux héros ; `none` : rien.
   * Sans `loot`, chacun garde sa liste ; avec, un seul monstre à la fois.
   */
  socket.on('spoils:set', async (data, callback) => {
    try {
      const { roomId } = socket.data, { tokenIds, state } = data || {}, given = data?.loot !== undefined;
      if (!isUserMJ(socket, roomId)) throw new Error('Action réservée au MJ.');
      if (!Array.isArray(tokenIds) || !tokenIds.length || tokenIds.length > 200 || !['auto', 'ready', 'open', 'none'].includes(state) || (given && tokenIds.length > 1)) throw new Error('Butin invalide.');
      const room = roomManager.getRoom(roomId), language = languageOf(data.language), bodies = room.map.tokens.filter((t) => tokenIds.includes(t.id) && t.type !== 'player');
      if (!bodies.length) throw new Error('Pion introuvable.');
      if (bodies.some((token) => Spoils.isDown(token) !== (state === 'open') && state !== 'none')) throw new Error(state === 'open' ? 'Ce monstre est encore debout.' : 'Ce monstre est déjà vaincu.');
      // Un héros a pu se servir pendant que le MJ écrivait : ne rien rendre qui soit déjà pris.
      const now = ({ spoils }) => (spoils?.state === 'open' ? Loot.draft(spoils.loot) : spoils?.loot) || null;
      if (given && data.was !== undefined && !isDeepStrictEqual(now(bodies[0]), data.was)) throw new Error('Ce butin a changé entre-temps. Rouvrez-le.');
      const next = await Promise.all(bodies.map(async (token) => {
        if (state === 'auto') return undefined;
        const list = given ? data.loot : now(token);
        if (state === 'open') { const loot = await Loot.fill(list, language); return { state: loot ? 'open' : 'none', loot }; }
        return { state, loot: state === 'none' ? null : Dwellers.readLoot(list) };
      }));
      bodies.forEach((token, at) => { if (next[at]) token.spoils = next[at]; else delete token.spoils; });
      roomManager._touch(room);
      callback?.({ success: true, count: bodies.length });
    } catch (err) { callback?.({ success: false, error: err.message }); }
  });

  // --- Énigmes ------------------------------------------------------------------------------
  const puzzleIn = (roomId, id) => { const puzzle = (roomManager.getRoom(roomId).map.puzzles || []).find((item) => item.id === id); if (!puzzle) throw new Error('Énigme introuvable.'); return puzzle; };
  /** L'énigme vient d'être résolue : ses effets, et ce que le MJ en apprend. */
  function solved(roomId, puzzle, hero) {
    const room = roomManager.getRoom(roomId);
    tell(roomId, roomManager.runActions(roomId, puzzle.actions, null).messages, hero ? room.map.tokens.find((t) => t.type === 'player' && t.slot === hero.slot) : null);
    if (hero) tellMasters(roomId, `${hero.name} a résolu l’énigme « ${puzzle.name} ».`);
    if (!Puzzles.isLinked(room, puzzle)) tellMasters(roomId, `L’énigme « ${puzzle.name} » n’est reliée à rien : choisissez son effet.`);
  }
  const onPuzzle = (event, action) => socket.on(event, (data, callback) => {
    try {
      const { roomId } = socket.data;
      if (event !== 'puzzle:play' && !isUserMJ(socket, roomId)) throw new Error('Action réservée au MJ.');
      const result = action(roomId, data || {}, roomManager.getRoom(roomId));
      roomManager._touch(roomManager.getRoom(roomId));
      callback?.({ success: true, ...result });
    } catch (err) { callback?.({ success: false, error: err.message }); }
  });
  onPuzzle('puzzle:play', (roomId, data, room) => {
    let prop, puzzle, hero = null;
    if (isUserMJ(socket, roomId)) {
      prop = (room.map.props || []).find((p) => p.id === data.propId);
      puzzle = Puzzles.puzzleOf(room.map, prop);
      if (!puzzle) throw new Error('Énigme introuvable.');
      const why = Puzzles.blockedFor(room, prop, { gm: true });
      if (why) throw new Error(why);
    } else ({ prop, puzzle, hero } = Puzzles.approach(room, socket.data.identityId, data));
    const outcome = Puzzles.play(room.map, puzzle, prop, data);
    if (outcome === 'solved') solved(roomId, puzzle, hero);
    if (outcome === 'wrong') tell(roomId, roomManager.runActions(roomId, puzzle.wrong, null).messages, hero ? room.map.tokens.find((t) => t.type === 'player' && t.slot === hero.slot) : null);
    return { outcome, ...(outcome === 'solved' && { solved: { name: puzzle.name, hero: hero?.name || null } }) };
  });
  onPuzzle('puzzle:update', (roomId, { puzzleId, fields }, room) => Puzzles.update(room.map, puzzleIn(roomId, puzzleId), fields));
  onPuzzle('puzzle:reset', (roomId, { puzzleId, redraw }, room) => (redraw === true ? Puzzles.redraw : Puzzles.restart)(room.map, puzzleIn(roomId, puzzleId)));
  onPuzzle('puzzle:solve', (roomId, { puzzleId }) => {
    const puzzle = puzzleIn(roomId, puzzleId);
    if (puzzle.solved) throw new Error('Cette énigme est déjà résolue.');
    Puzzles.finish(puzzle);
    solved(roomId, puzzle, null);
    return { solved: { name: puzzle.name, hero: null } };
  });

  /**
   * Declenchement de la porte liee a un objet (ex: levier qui ouvre une herse)
   */
  socket.on('prop:trigger_door', (data, callback) => {
    try {
      const roomId = data?.roomId || socket.data?.roomId || 'table-ronde';
      const { propId, role } = data || {};

      if (!isUserMJ(socket, roomId, role)) {
        if (typeof callback === 'function') {
          callback({ success: false, error: 'Action reservee au Maitre du Jeu.' });
        }
        return;
      }

      const room = roomManager.getRoom(roomId);
      const scene = room?.map || room?.scenes?.find((s) => s.id === room.activeSceneId);
      const prop = scene?.props?.find((p) => p.id === propId);

      if (!prop || !prop.linkedDoorId) {
        if (typeof callback === 'function') callback({ success: false, error: 'Aucune porte liee a cet objet.' });
        return;
      }

      const door = (scene.walls || []).find((w) => w.id === prop.linkedDoorId);
      if (!door) {
        if (typeof callback === 'function') callback({ success: false, error: 'Porte liee introuvable sur la carte.' });
        return;
      }

      door.isOpen = !door.isOpen;
      door.blocksLight = !door.isOpen;
      door.blocksMovement = !door.isOpen;
      door.isLocked = false; // Le mécanisme déverrouille aussi la porte
      roomManager.triggerAutoSave(roomId);

      io.to(roomId).emit('map:door_updated', { doorId: door.id, door });
      if (typeof callback === 'function') callback({ success: true, door, isOpen: door.isOpen });
    } catch (err) {
      console.error('[MapHandler Error] prop:trigger_door :', err.message);
      if (typeof callback === 'function') callback({ success: false, error: err.message });
    }
  });

  /**
   * Exportation d'un document ou description d'objet vers le carnet d'enquete
   */
  socket.on('prop:export_investigation', (data, callback) => {
    try {
      const roomId = data?.roomId || socket.data?.roomId || 'table-ronde';
      const { propId, author } = data || {};

      const clue = roomManager.exportPropToInvestigation(roomId, propId, author || 'Maitre du Jeu');
      if (clue) {
        io.to(roomId).emit('investigation:clue_added', { clue });
        if (typeof callback === 'function') callback({ success: true, clue });
      } else {
        if (typeof callback === 'function') callback({ success: false, error: 'Impossible d\'exporter l\'objet.' });
      }
    } catch (err) {
      console.error('[MapHandler Error] prop:export_investigation :', err.message);
      if (typeof callback === 'function') callback({ success: false, error: err.message });
    }
  });
}

module.exports = registerMapHandlers;
