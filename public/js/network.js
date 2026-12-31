'use strict';

// Couche réseau : ce que le serveur envoie, et comment l'état local s'y aligne.
// Partage la portée globale d'app.js, chargé juste avant.

// ============================================================
// 5. ÉCOUTEURS D'ÉVÉNEMENTS SOCKET.IO
// ============================================================

socket.on('connect', () => {
  setConnectionStatus(true);

  // Restauration de la session de salle en cas de reconnexion
  if (CURRENT_ROOM && CURRENT_ROLE) {
    socket.emit('room:join', {
      roomId: CURRENT_ROOM,
      username: CURRENT_USER_NAME || (CURRENT_ROLE === 'mj' ? tr('Maître du Jeu') : tr('Joueur')),
      ...(SCREEN_VIEW && { view: 'screen' })
    }, (res) => {
      if (res?.success) { CURRENT_ROLE = res.user.role; CURRENT_EPOCH = res.epoch; setMySlots(res.ownSlots); applyRolePermissions(); applyCampaignOptions(res); window.onJoined?.(res); window.loadChatHistory?.(); }
      if (res?.characters) {
        updateCharactersGrid(res.characters);
      }
      if (res?.map && typeof updateTacticalMapState === 'function') {
        updateTacticalMapState(res.map);
      }
    });
  }

  // Synchronisation des 4 fiches de personnages uniquement si une salle est active
  if (CURRENT_ROOM) {
    socket.emit('char:get_all', { roomId: CURRENT_ROOM }, (response) => {
      if (response?.success && Array.isArray(response.characters)) {
        response.characters.forEach((char) => renderCharacter(char.slot, char));
      }
    });
  }
});

socket.on('disconnect', () => {
  setConnectionStatus(false);
});

// Réception des mises à jour des fiches
socket.on('char:vitals_updated', ({ slot, character }) => {
  renderCharacter(slot, character);
  if (typeof syncTokenVitals === 'function') {
    syncTokenVitals(slot, character);
  }
});

// Réception de la synchronisation complète de la liste des personnages (apparition/départ de joueurs)
socket.on('char:sync_all', ({ characters }) => {
  updateCharactersGrid(characters);
  if (typeof syncTokensFromCharacters === 'function') {
    syncTokensFromCharacters(characters);
  }
});

socket.on('room:user_joined', ({ room, characters }) => {
  applyCampaignOptions({ room });
  if (Array.isArray(characters)) {
    updateCharactersGrid(characters);
    if (typeof syncTokensFromCharacters === 'function') {
      syncTokensFromCharacters(characters);
    }
  }
});

socket.on('room:user_left', ({ room, characters }) => {
  applyCampaignOptions({ room });
  if (Array.isArray(characters)) {
    updateCharactersGrid(characters);
    if (typeof syncTokensFromCharacters === 'function') {
      syncTokensFromCharacters(characters);
    }
  }
});

// Événement déclenché lorsque le MJ quitte ou ferme la table
socket.on('room:closed_by_mj', ({ message }) => {
  notify(tr.server(message) || tr('Le MJ a fermé la table.'));
  // Réinitialiser l'état client et renvoyer à l'accueil
  CURRENT_ROOM = null;
  CURRENT_ROLE = null;
  charactersCache.clear();
  window.resetJournal();
  window.onShown(null);
  const currentRoomEl = document.getElementById('current-room');
  if (currentRoomEl) currentRoomEl.textContent = tr('Aucune');
  applyRolePermissions();
  document.querySelectorAll('dialog.dialog').forEach((box) => box.close());
  setConnectionStatus(socket.connected);
  switchView('home');
  window.refreshHomeCampaigns?.();
});

// Événement de confirmation de sauvegarde de la partie
socket.on('room:saved', ({ roomId, timestamp }) => {
  const timeStr = new Date(timestamp).toLocaleTimeString(LOCALE);
  const btnSaveRoom = document.getElementById('btn-save-room');
  if (btnSaveRoom) {
    btnSaveRoom.textContent = tr('Partie enregistrée');
    setTimeout(() => {
      btnSaveRoom.textContent = tr('Enregistrer la partie');
    }, 2500);
  }
  // Message de confirmation discret dans le chat si présent
  appendChatMessage({
    sender: tr('Table'),
    text: tr`Partie enregistrée à ${timeStr}.`,
    timestamp,
    color: '#10b981',
    isMJ: false
  });
});

// Réception des messages de chat
// Un tirage montré s'inscrit quand les rouleaux sont arrêtés, pas avant.
socket.on('chat:broadcast', (message) => window.afterSpin(message.spin, () => appendChatMessage(message)));

// Réception du renommage d'un aventurier : mise à jour instantanée de tous ses anciens messages dans le chat
socket.on('chat:rename_sender', ({ oldName, newName, color }) => {
  if (!tableLog || !oldName || !newName) return;

  // 1. Mettre à jour tous les messages envoyés avec l'ancien nom
  const messageElements = tableLog.querySelectorAll(`div[data-sender="${CSS.escape(oldName)}"]`);
  messageElements.forEach((msgEl) => {
    msgEl.setAttribute('data-sender', newName);
    const nameSpan = msgEl.querySelector('.msg-sender-name');
    if (nameSpan) {
      nameSpan.textContent = newName;
    }
    const swatch = msgEl.querySelector('.swatch');
    if (swatch && color) swatch.style.setProperty('--hero', color);
  });

  // 2. Mettre également à jour l'expéditeur courant si c'est ce joueur
  if (chatSenderInput && chatSenderInput.value === oldName) {
    chatSenderInput.value = newName;
  }
});

// Réception des résultats de dés
socket.on('dice:result', (result) => {
  appendDiceResult(result);
  // Dés 3D, sinon l'animation simple. Le bandeau ne doit pas devancer les dés.
  if (!window.showThrow(result)) triggerDiceSuspenseAnimation(result);
  if (!window.inThrow()) window.showDiceToast?.(result);
});

// Réception des mises à jour de l'inventaire en temps réel
socket.on('inv:updated', ({ slot, character, inventory }) => {
  if (character) {
    charactersCache.set(Number(slot), character);
  }
  const card = document.querySelector(`article[data-slot="${slot}"]`);
  if (card) {
    const items = inventory || character?.inventory || [];
    const invGrid = card.querySelector(`.char-inventory-grid[data-slot="${slot}"]`);
    if (invGrid) {
      invGrid.innerHTML = renderInventoryItemsHTML(slot, items);
    }
    const invCount = card.querySelector(`.char-inv-count[data-slot="${slot}"]`);
    if (invCount) {
      invCount.textContent = items.length;
    }
  }
});

// ============================================================
// 5.1 ÉCOUTEURS D'ÉVÉNEMENTS CARTE TACTIQUE (BATTLEMAP & FOG)
// ============================================================

// Mise à jour de l'image de fond de la Battlemap
socket.on('map:background_updated', ({ backgroundUrl }) => {
  tacticalMapState.backgroundUrl = backgroundUrl;
  loadBackgroundImage(backgroundUrl);
});

// Déplacement d'un pion émis par un autre joueur ou par le MJ
socket.on('map:token_moved', ({ tokenId, x, y }) => {
  const token = (tacticalMapState.tokens || []).find((t) => t.id === tokenId);
  if (token) {
    token.x = x;
    token.y = y;
    liveDrags.delete(tokenId);
    requestMapRender();
  }
});

// Ajout d'un nouveau pion (Monstre ou PNJ) par le MJ
socket.on('map:token_added', ({ token }) => {
  if (token && !tacticalMapState.tokens.some((t) => t.id === token.id)) {
    tacticalMapState.tokens.push(token);
    if (CURRENT_ROLE !== 'mj') {
      if (isMyPlayerToken(token)) exploreCurrentPosition();
    }
    updateMapSettingsUI();
    requestMapRender();
  }
});

// Suppression d'un pion de la carte par le MJ
socket.on('map:token_removed', ({ tokenId }) => {
  tacticalMapState.tokens = (tacticalMapState.tokens || []).filter((t) => t.id !== tokenId);
  if (hoveredToken && hoveredToken.id === tokenId) {
    hoveredToken = null;
    hideMapTooltip();
  }
  updateMapSettingsUI();
  requestMapRender();
});

// Mise à jour des réglages de la carte (brouillard)
socket.on('map:settings_updated', (settings) => {
  if (typeof settings.fogEnabled === 'boolean') tacticalMapState.fogEnabled = settings.fogEnabled;
  updateMapSettingsUI();
  requestMapRender();
});

// Réception du changement de tour de jeu (MJ ou système d'initiative autonome)
socket.on('turn:changed', ({ currentTurn, round, turnOrder }) => {
  tacticalMapState.currentTurn = currentTurn || null;
  if (typeof round === 'number') tacticalMapState.turnRound = round;
  tacticalMapState.turnSystem = { ...tacticalMapState.turnSystem, round, turnOrder: turnOrder || [], active: Boolean(currentTurn) };
  updateTurnDisplay(tacticalMapState.currentTurn);

  if (CURRENT_ROLE === 'player' && mySlots.includes(currentTurn?.slot)) {
    selectHero(currentTurn.slot);
    playTurnChime();
    showTurnNotificationAlert(currentTurn);
  } else {
    hideTurnNotificationAlert();
  }
  requestMapRender();
});

// Pion modifié par le MJ (PV, nom, taille, image)
socket.on('map:token_updated', ({ token }) => {
  if (!token) return;
  const index = (tacticalMapState.tokens || []).findIndex((t) => t.id === token.id);
  if (index !== -1) tacticalMapState.tokens[index] = token;
  if (hoveredToken?.id === token.id) {
    hoveredToken = token;
    hideMapTooltip(); // rouverte à jour au prochain survol
  }
  requestMapRender();
});

// Règle ou gabarit de sort que trace un autre participant ; `end` l'efface
socket.on('map:measured', (measure) => {
  if (measure.end) remoteMeasurements.delete(measure.id);
  else remoteMeasurements.set(measure.id, measure);
  requestMapRender();
});

// Événements de synchronisation des Murs (rectilignes)
socket.on('map:wall_added', ({ wall }) => {
  if (wall) {
    if (!Array.isArray(tacticalMapState.walls)) tacticalMapState.walls = [];
    tacticalMapState.walls.push(wall);
    if (typeof requestMapRender === 'function') requestMapRender();
  }
});

socket.on('map:wall_removed', ({ wallId }) => {
  if (wallId && Array.isArray(tacticalMapState.walls)) {
    tacticalMapState.walls = tacticalMapState.walls.filter((w) => w.id !== wallId);
    if (hoveredWall && hoveredWall.id === wallId) hoveredWall = null;
    if (typeof requestMapRender === 'function') requestMapRender();
  }
});

socket.on('map:walls_cleared', () => {
  tacticalMapState.walls = [];
  hoveredWall = null;
  if (typeof requestMapRender === 'function') requestMapRender();
});

// Synchronisation dynamique d'une porte (ouverture / fermeture / verrouillage)
socket.on('map:door_updated', ({ door, action, isLocked }) => {
  if (door && Array.isArray(tacticalMapState.walls)) {
    const idx = tacticalMapState.walls.findIndex((w) => w.id === door.id);
    if (idx !== -1) {
      tacticalMapState.walls[idx] = door;
    } else {
      tacticalMapState.walls.push(door);
    }
    if (hoveredWall && hoveredWall.id === door.id) {
      hoveredWall = door;
    }
    // Avant la prochaine image : sinon la porte se montre ouverte, se referme, puis s'ouvre.
    window.followTokens();
    if (typeof requestMapRender === 'function') requestMapRender();
  }
});

// Synchronisation de l'ambiance lumineuse (Mode Jour / Nuit)
socket.on('map:lighting_updated', ({ lightingMode }) => {
  if (lightingMode) {
    tacticalMapState.lightingMode = lightingMode;
    if (typeof updateMapSettingsUI === 'function') updateMapSettingsUI();
    if (typeof requestMapRender === 'function') requestMapRender();
  }
});

// Synchronisation des sources de lumière fixes (Braseros)
socket.on('map:light_added', ({ light }) => {
  if (light) {
    if (!Array.isArray(tacticalMapState.lights)) tacticalMapState.lights = [];
    tacticalMapState.lights.push(light);
    if (typeof requestMapRender === 'function') requestMapRender();
  }
});

socket.on('map:light_removed', ({ lightId }) => {
  if (lightId && Array.isArray(tacticalMapState.lights)) {
    tacticalMapState.lights = tacticalMapState.lights.filter((l) => l.id !== lightId);
    if (typeof requestMapRender === 'function') requestMapRender();
  }
});

socket.on('map:lights_cleared', () => {
  tacticalMapState.lights = [];
  if (typeof requestMapRender === 'function') requestMapRender();
});

// Synchronisation de l'état de la torche d'un pion
socket.on('map:torch_toggled', ({ tokenId, hasTorch, torchRadius }) => {
  const token = (tacticalMapState.tokens || []).find((t) => t.id === tokenId);
  if (token) {
    token.hasTorch = Boolean(hasTorch);
    if (typeof torchRadius === 'number') token.torchRadius = torchRadius;
    if (typeof updateMapSettingsUI === 'function') updateMapSettingsUI();
    if (typeof requestMapRender === 'function') requestMapRender();
  }
});

socket.on('token:conditions_updated', ({ tokenId, token, condition, removedCondition, action }) => {
  const localTok = (tacticalMapState.tokens || []).find((t) => t.id === tokenId);
  if (localTok) {
    if (token && Array.isArray(token.conditions)) {
      localTok.conditions = token.conditions;
    }
    if (typeof requestMapRender === 'function') requestMapRender();
    if (typeof refreshConditionsModalUI === 'function') refreshConditionsModalUI();
  }
});

// Synchronisation des surfaces et zones d'effet permanentes
socket.on('map:zone_added', ({ zone }) => {
  if (!zone) return;
  if (!Array.isArray(tacticalMapState.zones)) tacticalMapState.zones = [];
  const idx = tacticalMapState.zones.findIndex((z) => z.id === zone.id);
  if (idx !== -1) {
    tacticalMapState.zones[idx] = zone;
  } else {
    tacticalMapState.zones.push(zone);
  }
  if (typeof requestMapRender === 'function') requestMapRender();
});

socket.on('map:zone_removed', ({ zoneId }) => {
  if (!Array.isArray(tacticalMapState.zones)) return;
  tacticalMapState.zones = tacticalMapState.zones.filter((z) => z.id !== zoneId);
  if (typeof requestMapRender === 'function') requestMapRender();
});

socket.on('map:zones_cleared', () => {
  tacticalMapState.zones = [];
  if (typeof requestMapRender === 'function') requestMapRender();
});

// Synchronisation des pièges et mécanismes dissimulés
socket.on('map:trap_added', ({ trap }) => {
  if (!trap) return;
  if (!Array.isArray(tacticalMapState.traps)) tacticalMapState.traps = [];
  const idx = tacticalMapState.traps.findIndex((t) => t.id === trap.id);
  if (idx !== -1) {
    tacticalMapState.traps[idx] = trap;
  } else {
    tacticalMapState.traps.push(trap);
  }
  if (typeof requestMapRender === 'function') requestMapRender();
  if (typeof refreshTrapsModalUI === 'function') refreshTrapsModalUI();
});

socket.on('map:trap_removed', ({ trapId }) => {
  if (!Array.isArray(tacticalMapState.traps)) return;
  tacticalMapState.traps = tacticalMapState.traps.filter((t) => t.id !== trapId);
  if (typeof requestMapRender === 'function') requestMapRender();
  if (typeof refreshTrapsModalUI === 'function') refreshTrapsModalUI();
});

socket.on('map:traps_cleared', () => {
  tacticalMapState.traps = [];
  if (typeof requestMapRender === 'function') requestMapRender();
  if (typeof refreshTrapsModalUI === 'function') refreshTrapsModalUI();
});

socket.on('map:trap_triggered', ({ trapId, trap, token, damage, condition }) => {
  if (Array.isArray(tacticalMapState.traps)) {
    const localTrap = tacticalMapState.traps.find((t) => t.id === trapId);
    if (localTrap) {
      localTrap.triggered = true;
      localTrap.revealed = true;
    }
  }
  if (token) {
    const localTok = (tacticalMapState.tokens || []).find((t) => t.id === token.id);
    if (localTok) {
      localTok.x = token.x;
      localTok.y = token.y;
      localTok.hp = token.hp;
      if (Array.isArray(token.conditions)) localTok.conditions = token.conditions;
    }
  }
  if (typeof requestMapRender === 'function') requestMapRender();
  if (typeof refreshTrapsModalUI === 'function') refreshTrapsModalUI();
});

socket.on('map:trap_revealed', ({ trapId, trap, characterName, score, dc }) => {
  if (Array.isArray(tacticalMapState.traps)) {
    const localTrap = tacticalMapState.traps.find((t) => t.id === trapId);
    if (localTrap) {
      localTrap.revealed = true;
    }
  }
  if (typeof requestMapRender === 'function') requestMapRender();
  if (typeof refreshTrapsModalUI === 'function') refreshTrapsModalUI();
});

socket.on('map:trap_disarmed', ({ trapId, trap }) => {
  if (Array.isArray(tacticalMapState.traps)) {
    const localTrap = tacticalMapState.traps.find((t) => t.id === trapId);
    if (localTrap) {
      localTrap.disarmed = trap.disarmed;
      localTrap.revealed = true;
    }
  }
  if (typeof requestMapRender === 'function') requestMapRender();
  if (typeof refreshTrapsModalUI === 'function') refreshTrapsModalUI();
});

socket.on('map:hazard_triggered', ({ zoneId, tokenId, zone, token, damage, condition }) => {
  if (token) {
    const localTok = (tacticalMapState.tokens || []).find((t) => t.id === tokenId);
    if (localTok) {
      localTok.hp = token.hp;
      if (Array.isArray(token.conditions)) localTok.conditions = token.conditions;
    }
  }
  if (typeof requestMapRender === 'function') requestMapRender();
});

// ============================================================
// CRAIE TACTIQUE & SIGNAUX D'ATTENTION (PINGS) (FEATURE 2)
// ============================================================

// Réception d'un tracé de craie émis par un participant
socket.on('draw:stroke', ({ stroke }) => {
  if (!stroke || !Array.isArray(stroke.points) || stroke.points.length === 0) return;

  if (stroke.isEphemeral) {
    ephemeralDrawings.push({
      ...stroke,
      createdAt: stroke.createdAt || Date.now(),
      maxAge: 5000
    });
  } else {
    if (!Array.isArray(tacticalMapState.drawings)) tacticalMapState.drawings = [];
    const idx = tacticalMapState.drawings.findIndex((d) => d.id === stroke.id);
    if (idx !== -1) {
      tacticalMapState.drawings[idx] = stroke;
    } else {
      tacticalMapState.drawings.push(stroke);
    }
  }
  if (typeof requestMapRender === 'function') requestMapRender();
});

// Effacement d'un tracé permanent spécifique
socket.on('draw:erased', ({ drawingId }) => {
  if (!drawingId || !Array.isArray(tacticalMapState.drawings)) return;
  tacticalMapState.drawings = tacticalMapState.drawings.filter((d) => d.id !== drawingId);
  if (hoveredDrawing && hoveredDrawing.id === drawingId) hoveredDrawing = null;
  if (typeof requestMapRender === 'function') requestMapRender();
});

// Effacement groupé des tracés (par auteur ou global)
socket.on('draw:cleared', ({ author, all }) => {
  if (!Array.isArray(tacticalMapState.drawings)) return;
  if (all) {
    tacticalMapState.drawings = [];
    ephemeralDrawings = [];
  } else if (author) {
    tacticalMapState.drawings = tacticalMapState.drawings.filter((d) => d.author !== author);
    ephemeralDrawings = ephemeralDrawings.filter((d) => d.author !== author);
  }
  if (typeof requestMapRender === 'function') requestMapRender();
});

// Réception d'un signal d'attention lumineux (Ping animé)
['map:token_added', 'map:token_removed', 'token:conditions_updated', 'map:trap_triggered', 'map:hazard_triggered'].forEach((event) => socket.on(event, refreshCharacterConditions));

/** Cercles qui attirent l'œil sur un point, sur cet appareil seulement. */
function addMapPing(x, y) {
  activePings.push({ id: `ping_${Date.now()}`, x, y, color: MAP_THEME.line, author: '', createdAt: Date.now(), maxAge: 3500 });
  requestMapRender();
}

socket.on('map:ping', ({ ping }) => {
  if (!ping) return;
  activePings.push({
    id: ping.id || `ping_${Date.now()}_${Math.random().toString(36).substr(2, 6)}`,
    x: Number(ping.x) || 0,
    y: Number(ping.y) || 0,
    color: ping.color || MAP_THEME.line,
    author: ping.author || tr('Aventurier'),
    createdAt: Date.now(),
    maxAge: 3500
  });
  playPingSound();
  if (typeof requestMapRender === 'function') requestMapRender();
});

// ============================================================
// OBJETS & ÉLÉMENTS INTERACTIFS BAC À SABLE (FEATURE 3)
// ============================================================

// Ajout d'un objet interactif
socket.on('prop:added', ({ prop }) => {
  if (!prop) return;
  if (!Array.isArray(tacticalMapState.props)) tacticalMapState.props = [];
  const idx = tacticalMapState.props.findIndex((p) => p.id === prop.id);
  if (idx !== -1) {
    tacticalMapState.props[idx] = prop;
  } else {
    tacticalMapState.props.push(prop);
  }
  if (typeof requestMapRender === 'function') requestMapRender();
});

// Mise à jour d'un objet interactif
socket.on('prop:updated', ({ prop }) => {
  if (!prop || !Array.isArray(tacticalMapState.props)) return;
  const idx = tacticalMapState.props.findIndex((p) => p.id === prop.id);
  if (idx !== -1) {
    tacticalMapState.props[idx] = prop;
    if (selectedPropForDetail && selectedPropForDetail.id === prop.id) {
      selectedPropForDetail = prop;
      openPropDetailModal(prop);
    }
  }
  if (typeof requestMapRender === 'function') requestMapRender();
});

// Déplacement d'un objet
socket.on('prop:moved', ({ propId, x, y }) => {
  if (!propId || !Array.isArray(tacticalMapState.props)) return;
  const prop = tacticalMapState.props.find((p) => p.id === propId);
  if (prop) {
    prop.x = x;
    prop.y = y;
    if (typeof requestMapRender === 'function') requestMapRender();
  }
});

// Suppression d'un objet
socket.on('prop:removed', ({ propId }) => {
  if (!propId || !Array.isArray(tacticalMapState.props)) return;
  tacticalMapState.props = tacticalMapState.props.filter((p) => p.id !== propId);
  if (hoveredProp && hoveredProp.id === propId) hoveredProp = null;
  if (selectedPropForDetail && selectedPropForDetail.id === propId) {
    document.getElementById('modal-prop-detail')?.classList.add('hidden');
    selectedPropForDetail = null;
  }
  if (typeof requestMapRender === 'function') requestMapRender();
});

// ------------------------------------------------------------
// GESTIONNAIRE DE SCÈNES ET DONJONS MULTI-NIVEAUX (FEATURE 6)
// ------------------------------------------------------------

/** Cadre la scène dès que son image est là : avant, ses dimensions sont inconnues. */
function frameNewScene() {
  cameraInitialized = false;
  if (!bgImageLoading) openSceneView();
}

socket.on('scene:switched', ({ scene, scenes, activeSceneId, transportedTokens }) => {
  // D'abord : le fondu part de la scène qu'on quitte.
  if (scene) window.sceneTransition(scene);
  if (scene) {
    updateTacticalMapState(scene);
    tacticalMapState.activeSceneId = activeSceneId || scene.id;
    tacticalMapState.sceneName = scene.name;
  }
  if (Array.isArray(scenes)) {
    tacticalMapState.scenes = scenes;
  }

  // Préchargement automatique en tâche de fond des cartes en RAM
  if (typeof preloadAllScenes === 'function') {
    preloadAllScenes(false);
  }

  const hudSceneName = document.getElementById('hud-scene-name');
  if (hudSceneName && scene?.name) {
    hudSceneName.textContent = tr.given(scene.name);
  }

  if (CURRENT_ROLE !== 'mj') {
    if (typeof exploreCurrentPosition === 'function') exploreCurrentPosition();
    const myTok = getMyPlayerToken();
    if (myTok && typeof centerCameraOnToken === 'function') {
      centerCameraOnToken(myTok);
    } else frameNewScene();
  } else frameNewScene();

  if (typeof refreshSceneManagerModalUI === 'function') refreshSceneManagerModalUI();
  if (typeof requestMapRender === 'function') requestMapRender();
});

socket.on('scene:created', ({ scene, scenes }) => {
  if (Array.isArray(scenes)) {
    tacticalMapState.scenes = scenes;
  }
  if (typeof preloadAllScenes === 'function') {
    preloadAllScenes(false);
  }
  if (typeof refreshSceneManagerModalUI === 'function') refreshSceneManagerModalUI();
});

socket.on('scene:updated', ({ scene, scenes }) => {
  if (Array.isArray(scenes)) {
    tacticalMapState.scenes = scenes;
  }
  if (typeof preloadAllScenes === 'function') {
    preloadAllScenes(false);
  }
  if (scene && scene.id === tacticalMapState.activeSceneId) {
    if (scene.name) {
      tacticalMapState.sceneName = scene.name;
      const hudSceneName = document.getElementById('hud-scene-name');
      if (hudSceneName) hudSceneName.textContent = tr.given(scene.name);
    }
    if (scene.backgroundUrl !== undefined) {
      tacticalMapState.backgroundUrl = scene.backgroundUrl;
      loadBackgroundImage(scene.backgroundUrl);
    }
  }
  if (typeof refreshSceneManagerModalUI === 'function') refreshSceneManagerModalUI();
  if (typeof requestMapRender === 'function') requestMapRender();
});

socket.on('scene:deleted', ({ sceneId, scenes }) => {
  if (Array.isArray(scenes)) {
    tacticalMapState.scenes = scenes;
  }
  if (preloadedScenesCache && preloadedScenesCache.has(sceneId)) {
    preloadedScenesCache.delete(sceneId);
  }
  if (typeof refreshSceneManagerModalUI === 'function') refreshSceneManagerModalUI();
});

socket.on('scene:teleporter_added', ({ teleporter }) => {
  if (!teleporter) return;
  if (!Array.isArray(tacticalMapState.teleporters)) tacticalMapState.teleporters = [];
  const existingIdx = tacticalMapState.teleporters.findIndex((t) => t.id === teleporter.id);
  if (existingIdx >= 0) {
    tacticalMapState.teleporters[existingIdx] = teleporter;
  } else {
    tacticalMapState.teleporters.push(teleporter);
  }
  if (typeof requestMapRender === 'function') requestMapRender();
});

socket.on('scene:teleporter_removed', ({ teleporterId }) => {
  if (!teleporterId) return;
  tacticalMapState.teleporters = (tacticalMapState.teleporters || []).filter((t) => t.id !== teleporterId);
  if (typeof requestMapRender === 'function') requestMapRender();
});

/**
 * Synchronise les jauges de vie d'un pion joueur quand sa fiche change
 */
function syncTokenVitals(slot, character) {
  if (!character) return;
  const token = (tacticalMapState.tokens || []).find((t) => t.type === 'player' && t.slot === Number(slot));
  if (token) {
    token.hp = character.hp;
    token.maxHp = character.maxHp;
    // En métamorphose, le pion garde l'apparence de sa forme.
    if (character.name && !token.form) token.name = character.name;
    if (character.color && !token.form) token.color = character.color;
    requestMapRender();
  }
}

/**
 * Synchronise tous les pions joueurs avec la liste des personnages connectés
 */
function syncTokensFromCharacters(characters) {
  if (!Array.isArray(characters)) return;
  characters.forEach((char) => {
    if (!char || !char.created) return;
    let token = (tacticalMapState.tokens || []).find((t) => t.type === 'player' && t.slot === char.slot);
    if (!token && char.name) {
      token = (tacticalMapState.tokens || []).find((t) => t.type === 'player' && t.name && t.name.toLowerCase() === char.name.toLowerCase());
    }
    if (token) {
      if (!token.form) {
        token.name = char.name;
        token.color = char.color || token.color;
        token.icon = char.classIcon || char.raceIcon || token.icon;
      }
      token.hp = char.hp;
      token.maxHp = char.maxHp;
    }
  });
  requestMapRender();
}

// ============================================================
// 5.2 ÉTAT DE RÉFÉRENCE : COMPLET UNE FOIS, PUIS PAR DIFFÉRENCES
// ============================================================

/**
 * Commandes datées : époque de la campagne et scène affichée. Le serveur refuse
 * celles qui visaient un état remplacé pendant leur trajet.
 */
const emitRaw = socket.emit.bind(socket);
socket.emit = (event, data, ...rest) => {
  if (typeof event === 'string' && event.includes(':') && !BOOTSTRAP_EVENTS.has(event) && data && typeof data === 'object') {
    data = { ...data, epoch: data.epoch ?? CURRENT_EPOCH ?? undefined };
    if (SCENE_EVENTS.test(event)) data.onScene = tacticalMapState.id;
  }
  return emitRaw(event, data, ...rest);
};
const BOOTSTRAP_EVENTS = new Set(['room:create', 'room:create_example', 'room:join', 'map:get_state', 'char:get_all']);
const SCENE_EVENTS = /^(map|token|draw|prop|turn|note):/;

// Copie fidèle du dernier état envoyé par le serveur. L'état affiché en est une copie de
// travail : ce que l'interface y change par avance s'efface à la différence suivante.
let campaignMirror = null;
let mirrorSeq = 0;

/** Copie de travail de la carte. Le brouillard, jamais modifié sur place, reste partagé. */
function workingMap({ fog, ...map }) {
  return { ...structuredClone(map), fog };
}

socket.on('campaign:authoritative', ({ seq, ...state }) => {
  campaignMirror = state;
  mirrorSeq = seq;
  replaceCampaignState({ ...structuredClone({ ...state, map: undefined }), map: workingMap(state.map) });
});

socket.on('campaign:patch', ({ seq, patch }) => {
  if (!campaignMirror || seq !== mirrorSeq + 1) {
    // Une différence manque : repartir d'un état complet
    campaignMirror = null;
    socket.emit('campaign:sync', {});
    return;
  }
  mirrorSeq = seq;
  campaignMirror = StatePatch.apply(campaignMirror, patch);
  const changed = { ...patch?.o };
  for (const key of Object.keys(changed)) changed[key] = key === 'map' ? undefined : structuredClone(campaignMirror[key]);
  // La carte est toujours réalignée : un déplacement refusé n'y change rien côté serveur
  replaceCampaignState({ ...changed, map: workingMap(campaignMirror.map) });
});

/** Le propriétaire vient de changer mon rôle : l'état complet reçu avec suit le nouveau. */
function changeRole(role) {
  CURRENT_ROLE = role;
  document.querySelectorAll('dialog.dialog').forEach((box) => box.close());
  setMapTool('select');
  applyRolePermissions();
  setConnectionStatus(socket.connected);
  if (!['player', 'mj'].includes(role) && document.body.dataset.view === 'create-char') switchView('map');
  if (role === 'screen') centerMapCamera();
  else notify(tr`Votre rôle à cette table : ${ROLE_LABELS[role]}.`);
  window.dispatchEvent(new Event('campaign-options'));
}

/** Remplace l'état affiché par celui du serveur, sans interrompre un glissement en cours. */
function replaceCampaignState(state, { resetView = false } = {}) {
  CURRENT_EPOCH = state.epoch || CURRENT_EPOCH;
  if (state.secrets) { window.onSecrets(state.secrets); window.refreshSheets(); }
  if (state.sound || state.secrets) window.onSound(state.sound, state.secrets?.linked);
  if (state.settings || state.customConditions) applyCampaignOptions(state);
  if (state.role && state.role !== CURRENT_ROLE) changeRole(state.role);
  if (state.ownSlots) setMySlots(state.ownSlots);
  if (state.sheets) window.onSheets(state.sheets);
  if (state.characters) updateCharactersGrid(state.characters);
  if (state.requests) window.onRequests(state.requests);
  // Le MJ vient de confier un héros à ce joueur : inutile d'en créer un
  if (state.ownSlots?.length && CURRENT_ROLE === 'player') {
    updateForgeModeUI();
    if (document.body.dataset.view === 'create-char' && getMyCharacter()?.created && !forgingAnother) switchView('map');
  } else if (state.ownSlots) updateForgeModeUI();
  if (state.map) {
    const changedScene = tacticalMapState.id !== state.map.id;
    const dragged = draggedToken;
    const { scenes } = tacticalMapState;
    tacticalMapState = { ...state.map };
    if (!state.map.scenes && scenes) tacticalMapState.scenes = scenes;
    if (resetView || changedScene) {
      if (resetView) preloadedScenesCache.clear();
      bgImage = null;
      bgImageUrl = null;
      cameraInitialized = false;
      liveDrags.clear();
    }
    if (dragged) {
      draggedToken = state.map.tokens.find((token) => token.id === dragged.id) || null;
      if (draggedToken) Object.assign(draggedToken, { x: dragged.x, y: dragged.y });
    }
    if (draggedProp) {
      const { x, y, id } = draggedProp;
      draggedProp = (state.map.props || []).find((prop) => prop.id === id) || null;
      if (draggedProp) Object.assign(draggedProp, { x, y });
    }
    if (hoveredToken) {
      hoveredToken = state.map.tokens.find((token) => token.id === hoveredToken.id) || null;
      if (!hoveredToken) hideMapTooltip();
    }
    updateTacticalMapState(state.map);
    window.groupUI.sync();
    if (!cameraInitialized && !state.map.backgroundUrl) openSceneView();
  }
  if (state.journal) window.onJournal(state.journal);
  if (state.shown !== undefined) window.onShown(state.shown);
  if (state.investigation) {
    investigationState = state.investigation;
    refreshInvestigationBoardUI();
  }
  window.renderScenes();
  window.mapImages.refresh();
  window.noticeFalls();
  window.followSpells();
  window.followBoss();
  window.followMonsters();
  window.followRooms();
  window.followMechanisms();
  window.followSpoils();
  window.followShops();
  window.followProgress();
  window.followTokens();
  window.dispatchEvent(new Event('locks'));
}
socket.on('room:restored', state => replaceCampaignState(state, { resetView: true }));
socket.on('campaign:settings_updated', ({ settings }) => { applyCampaignOptions({ settings }); requestMapRender(); });
socket.on('map:authoritative', state => replaceCampaignState({ map: state.map }));
socket.on('room:save_error', data => notify(tr.server(data.error)));

// ============================================================
// 5.3 GLISSEMENTS EN DIRECT ET LATENCE
// ============================================================

// Pions que d'autres participants sont en train de glisser : tokenId → { x, y, by, at }
const liveDrags = new Map();
const LIVE_DRAG_LIFETIME = 3000;

socket.on('map:token_dragged', ({ tokenId, x, y, by, end }) => {
  if (end) liveDrags.delete(tokenId);
  else {
    const at = Date.now();
    liveDrags.set(tokenId, { x, y, by, at });
    // Sans nouvelle (onglet fermé, réseau coupé), l'aperçu s'efface seul
    setTimeout(() => { if (liveDrags.get(tokenId)?.at === at) { liveDrags.delete(tokenId); requestMapRender(); } }, LIVE_DRAG_LIFETIME);
  }
  requestMapRender();
});

// Le serveur mesure l'aller-retour ; seul le MJ reçoit le résultat
socket.on('net:ping', (reply) => reply());
socket.on('net:latency', ({ players }) => {
  const box = document.getElementById('latency-list');
  if (!box) return;
  box.replaceChildren(...players.map(({ username, ms }) => {
    const item = document.createElement('span');
    item.className = ms === null || ms > 300 ? 'is-slow' : '';
    item.append(`${username} `);
    const value = document.createElement('strong');
    value.textContent = ms === null ? tr('sans réponse') : `${ms} ms`;
    item.append(value);
    return item;
  }));
});
