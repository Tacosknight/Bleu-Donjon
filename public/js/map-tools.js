'use strict';

// Outils de la carte : barre d’outils, brouillard, craie, et mise en route de l’ensemble.
// Partage la portée globale d'app.js.

/**
 * Met à jour l'outil actif dans l'interface
 */
function setMapTool(toolName) {
  mapActiveTool = toolName;
  document.querySelectorAll('.map-tool-btn').forEach((btn) => {
    const isCurrent = btn.getAttribute('data-map-tool') === toolName;
    btn.classList.toggle('active', isCurrent);
    btn.classList.toggle('is-active', isCurrent);
    btn.setAttribute('aria-pressed', String(isCurrent));
  });
  // Le bouton du rail reste marqué quand l'outil actif vient de son menu
  document.querySelectorAll('.tool-group').forEach((group) => {
    group.querySelector('.tool-trigger')?.classList.toggle('is-active', Boolean(group.querySelector(`.menu [data-map-tool="${toolName}"]`)));
  });

  document.getElementById('chalk-settings-bar')?.classList.toggle('hidden', toolName !== 'chalk');
  fogDrawState.isDrawing = false;
  fogDrawState.points = [];
  updateFogNotice();

  const measureNotice = document.getElementById('hud-measure-notice');
  if (measureNotice) {
    measureNotice.textContent = TOOL_HINTS[toolName] || '';
    measureNotice.classList.toggle('hidden', !TOOL_HINTS[toolName]);
  }

  window.spellAim.toolChanged(toolName);
  window.bossAim.toolChanged(toolName);
  window.monsterAim.toolChanged(toolName);
  window.roomsAim.toolChanged(toolName);
  window.groupUI.sync();
  if (!mapCanvas) return;
  if (toolName === 'pan') mapCanvas.style.cursor = 'grab';
  else if (toolName === 'select') mapCanvas.style.cursor = 'default';
  else mapCanvas.style.cursor = toolName.endsWith('-delete') || toolName === 'chalk-eraser' ? 'pointer' : 'crosshair';
  requestMapRender();
}

/** Consigne affichée pendant l'usage d'un outil de brouillard. */
function updateFogNotice() {
  const notice = document.getElementById('hud-fog-drawing-notice');
  if (!notice) return;
  const verb = fogHides ? tr('masquer') : tr('révéler');
  notice.textContent = mapActiveTool === 'fog-poly'
    ? tr`Cliquez chaque sommet de la zone à ${verb}. Entrée ou double-clic pour finir, Échap pour annuler.`
    : tr`Glissez sur la carte pour ${verb} une zone.`;
  notice.classList.toggle('hidden', !(mapActiveTool.startsWith('fog-') && CURRENT_ROLE === 'mj'));
}

/** Les trois formes de brouillard révèlent, ou masquent à nouveau. */
function setFogHides(hides) {
  fogHides = hides;
  document.querySelectorAll('[data-fog-mode]').forEach((button) => {
    const isCurrent = (button.dataset.fogMode === 'hide') === hides;
    button.classList.toggle('is-active', isCurrent);
    button.setAttribute('aria-pressed', String(isCurrent));
  });
  updateFogNotice();
  requestMapRender();
}

function sendFogArea(area) {
  if (CURRENT_ROLE !== 'mj' || !CURRENT_ROOM) return;
  socket.emit(fogHides ? 'map:hide_fog' : 'map:reveal_fog', { area }, (res) => {
    if (!res?.success) notify(res?.error || tr('Le brouillard n’a pas pu être modifié.'));
  });
}

function addFogPoint(x, y) {
  const { points } = fogDrawState;
  // Cliquer sur le premier sommet referme la forme
  if (points.length >= 3 && Math.hypot(points[0].x - x, points[0].y - y) <= 12 / mapCamera.zoom) return finishFogPolygon();
  points.push({ x: Math.round(x), y: Math.round(y) });
  Object.assign(fogDrawState, { isDrawing: true, currentX: x, currentY: y });
  requestMapRender();
}

function finishFogPolygon() {
  const { points } = fogDrawState;
  if (points.length < 3) return;
  sendFogArea({ type: 'polygon', points });
  cancelFogPolygon();
}

function cancelFogPolygon() {
  fogDrawState.points = [];
  fogDrawState.isDrawing = false;
  requestMapRender();
}

/** Touches propres au polygone en cours ; renvoie true si la touche a servi. */
function handleFogPolygonKey(key) {
  if (mapActiveTool !== 'fog-poly' || !fogDrawState.points.length) return false;
  if (key === 'Enter') finishFogPolygon();
  else if (key === 'Escape') cancelFogPolygon();
  else if (key === 'Backspace') {
    fogDrawState.points.pop();
    if (!fogDrawState.points.length) cancelFogPolygon();
    requestMapRender();
  } else return false;
  return true;
}

/**
 * Initialise l'ouverture, fermeture et interaction des menus déroulants tactiques
 */
function initDropdowns() {
  const containers = document.querySelectorAll('.tool-group, .campaign');
  const setOpen = (container, isOpen) => {
    container.classList.toggle('open', isOpen);
    container.querySelector('[aria-expanded]')?.setAttribute('aria-expanded', String(isOpen));
  };
  const closeAll = () => containers.forEach((container) => {
    if (container.classList.contains('open') && container.id !== 'tactical-shortcuts-panel') setOpen(container, false);
  });

  document.querySelectorAll('.tool-trigger, #btn-campaign-menu').forEach((trigger) => {
    trigger.addEventListener('click', (e) => {
      e.stopPropagation();
      const container = trigger.closest('.tool-group, .campaign');
      const wasOpen = container.classList.contains('open');
      closeAll();
      setOpen(container, !wasOpen);
    });
  });

  // Choisir une action ou cliquer ailleurs referme le menu
  window.addEventListener('click', (e) => {
    if (e.target.closest('.menu-item') || !e.target.closest('.tool-group .menu, .campaign .menu')) closeAll();
  });
  window.addEventListener('keydown', (e) => {
    if (e.key !== 'Escape') return;
    const open = [...containers].find((container) => container.classList.contains('open') && container.contains(document.activeElement));
    closeAll();
    open?.querySelector('[aria-expanded]')?.focus();
  });
}

/**
 * Met à jour les libellés de paramètres HUD (brouillard, éclairage jour/nuit, torche)
 */
function updateMapSettingsUI() {
  const isNight = tacticalMapState.lightingMode === 'night';
  const setText = (id, text) => { const el = document.getElementById(id); if (el) el.textContent = text; };
  setText('hud-fog-status', tacticalMapState.fogEnabled ? tr('Brouillard') : tr('Sans brouillard'));
  setText('hud-lighting-status', isNight ? tr('Nuit') : tr('Jour'));
  setText('label-day-night-btn', isNight ? tr('Passer au jour') : tr('Passer à la nuit'));

  const myToken = getMyPlayerToken();
  document.getElementById('hud-no-token')?.classList.toggle('hidden', CURRENT_ROLE !== 'player' || !getMyCharacter()?.created || Boolean(myToken));
  const hasTorch = Boolean(myToken?.hasTorch);
  setText('torch-status-text', CURRENT_ROLE === 'mj' ? tr('Torche du pion survolé') : hasTorch ? tr('Éteindre ma torche') : tr('Allumer ma torche'));
  const torchBtn = document.getElementById('btn-toggle-my-torch');
  torchBtn?.classList.toggle('is-active', hasTorch);
  torchBtn?.setAttribute('aria-pressed', String(hasTorch));
}

/**
 * Initialise l'ensemble des interactions du moteur de carte et des modales
 */
function initTacticalMapUI() {
  mapCanvas = document.getElementById('tactical-map-canvas');
  mapContainer = document.getElementById('map-canvas-container');
  if (!mapCanvas || !mapContainer) return;
  mapCtx = mapCanvas.getContext('2d');

  resizeMapCanvas();
  new ResizeObserver(resizeMapCanvas).observe(mapContainer);

  // Initialisation des menus déroulants par catégorie
  initDropdowns();

  // 1. Outils de la barre supérieure
  document.querySelectorAll('.map-tool-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      const tool = btn.getAttribute('data-map-tool');
      if (tool) setMapTool(tool);
    });
  });

  // Zoom buttons
  const btnZoomIn = document.getElementById('btn-map-zoom-in');
  if (btnZoomIn) {
    btnZoomIn.addEventListener('click', () => setZoom(mapCamera.zoom + 0.25));
  }

  const btnZoomOut = document.getElementById('btn-map-zoom-out');
  if (btnZoomOut) {
    btnZoomOut.addEventListener('click', () => setZoom(mapCamera.zoom - 0.25));
  }

  const btnCenter = document.getElementById('btn-map-center');
  if (btnCenter) {
    btnCenter.addEventListener('click', centerMapCamera);
  }

  // Réinitialiser le brouillard (MJ)
  document.querySelectorAll('[data-fog-mode]').forEach((button) => button.addEventListener('click', () => setFogHides(button.dataset.fogMode === 'hide')));
  mapCanvas.addEventListener('dblclick', () => {
    if (mapActiveTool !== 'fog-poly' || !fogDrawState.points.length) return;
    // Le second clic du double-clic a déjà ajouté un sommet au même endroit
    fogDrawState.points.pop();
    finishFogPolygon();
  });
  const btnResetFog = document.getElementById('btn-reset-fog');
  if (btnResetFog) {
    btnResetFog.addEventListener('click', () => {
      if (CURRENT_ROLE !== 'mj' || !CURRENT_ROOM) return;
      if (confirm(tr('Recouvrir toute la carte de brouillard pour les joueurs ?'))) {
        socket.emit('map:reset_fog', {});
      }
    });
  }

  // Réinitialiser les murs (MJ)
  const btnClearWalls = document.getElementById('btn-clear-walls');
  if (btnClearWalls) {
    btnClearWalls.addEventListener('click', () => {
      if (CURRENT_ROLE !== 'mj' || !CURRENT_ROOM) return;
      if (confirm(tr('Retirer tous les murs de la carte ?'))) {
        socket.emit('map:clear_walls', { roomId: CURRENT_ROOM, role: CURRENT_ROLE }, (res) => {
          if (res?.success) {
            tacticalMapState.walls = [];
            hoveredWall = null;
            requestMapRender();
          }
        });
      }
    });
  }

  // Basculer Mode Jour / Mode Nuit (MJ)
  const btnToggleDayNight = document.getElementById('btn-toggle-day-night');
  if (btnToggleDayNight) {
    btnToggleDayNight.addEventListener('click', () => {
      if (CURRENT_ROLE !== 'mj' || !CURRENT_ROOM) return;
      const nextMode = tacticalMapState.lightingMode === 'night' ? 'day' : 'night';
      socket.emit('map:set_lighting_mode', { roomId: CURRENT_ROOM, role: CURRENT_ROLE, mode: nextMode }, (res) => {
        if (res?.success) {
          tacticalMapState.lightingMode = res.lightingMode;
          updateMapSettingsUI();
          requestMapRender();
        }
      });
    });
  }

  // Effacer les lumières fixes (MJ)
  const btnClearLights = document.getElementById('btn-clear-lights');
  if (btnClearLights) {
    btnClearLights.addEventListener('click', () => {
      if (CURRENT_ROLE !== 'mj' || !CURRENT_ROOM) return;
      if (confirm(tr('Retirer tous les braseros de la carte ?'))) {
        socket.emit('map:clear_lights', { roomId: CURRENT_ROOM, role: CURRENT_ROLE }, (res) => {
          if (res?.success) {
            tacticalMapState.lights = [];
            requestMapRender();
          }
        });
      }
    });
  }

  // Allumer / éteindre sa torche personnelle (Joueur ou MJ)
  const btnToggleTorch = document.getElementById('btn-toggle-my-torch');
  if (btnToggleTorch) {
    btnToggleTorch.addEventListener('click', () => {
      let targetToken = getMyPlayerToken();
      if (CURRENT_ROLE === 'mj' && hoveredToken) {
        targetToken = hoveredToken;
      }
      if (!targetToken) {
        if (CURRENT_ROLE === 'mj') {
          notify(tr('Survolez un pion, puis appuyez sur T pour sa torche.'));
        } else {
          notify(tr('Votre pion n’est pas sur la carte.'));
        }
        return;
      }
      socket.emit('map:toggle_torch', { roomId: CURRENT_ROOM, tokenId: targetToken.id, role: CURRENT_ROLE }, (res) => {
        if (res?.success) {
          targetToken.hasTorch = res.hasTorch;
          updateMapSettingsUI();
          requestMapRender();
        } else if (res?.error) notify(res.error);
      });
    });
  }

  // 2. Souris, doigts, stylet et clavier sur la carte : map-input.js
  initMapInput();

  // 3. Modale d'ajout de Monstre (MJ)
  initMonsterModalUI();

  // 4. Modale de changement de fond de Battlemap (MJ)
  initMapBgModalUI();

  // 5. Modale d'invocation des Pions Joueurs (MJ)
  initPlayerTokensModalUI();

  // 6. Contrôles de Tour de Jeu
  initTurnControlsUI();

  // 7. Modale des Altérations d'État & Conditions
  initConditionsModalUI();

  // 8. Modale de gestion des Pièges & Mécanismes (MJ)
  initTrapsModalUI();

  // 9. Modales de gestion des Scènes et Téléporteurs (MJ)
  initSceneManagerModalUI();
  initTeleportConfigModalUI();

  // 10. Panneau ancré des raccourcis clavier tactiques
  initTacticalShortcutsUI();

  // 11. Carnet d'Enquête & Mur de Détective Collaboratif
  initInvestigationUI();

  // 12. Craie Tactique & Signaux d'Attention (Pings)
  initChalkUI();

  // 13. Fiches de PNJ & Objets Personnalisables "Bac à Sable"
  initPropsUI();

  if (tacticalMapState.currentTurn) {
    updateTurnDisplay(tacticalMapState.currentTurn);
  }

  updateMapSettingsUI();
}

/**
 * Initialise les contrôles et boutons de la Craie Tactique et des Pings
 */
function initChalkUI() {
  const chalkBar = document.getElementById('chalk-settings-bar');
  const authorName = () => CURRENT_USER_NAME || (CURRENT_ROLE === 'mj' ? tr('Maître du Jeu') : tr('Aventurier'));

  // Un clic sur la palette ne doit rien tracer sur la carte
  ['pointerdown', 'mousedown', 'click'].forEach((type) => chalkBar?.addEventListener(type, (e) => e.stopPropagation()));

  document.getElementById('chalk-permanent')?.addEventListener('change', (e) => {
    chalkState.isEphemeral = !e.target.checked;
  });

  const bindChoice = (selector, apply) => {
    const buttons = document.querySelectorAll(selector);
    buttons.forEach((btn) => btn.addEventListener('click', () => {
      apply(btn);
      buttons.forEach((other) => {
        other.classList.toggle('is-active', other === btn);
        other.setAttribute('aria-pressed', String(other === btn));
      });
    }));
  };
  bindChoice('.chalk-color-btn', (btn) => { chalkState.color = btn.dataset.color || '#f8fafc'; });
  bindChoice('.chalk-width-btn', (btn) => { chalkState.width = Number(btn.dataset.width) || 6; });

  document.getElementById('btn-close-chalk-bar')?.addEventListener('click', () => setMapTool('select'));

  document.getElementById('btn-clear-my-chalk')?.addEventListener('click', () => {
    if (!CURRENT_ROOM) return;
    const author = authorName();
    socket.emit('draw:clear', { roomId: CURRENT_ROOM, all: false }, (res) => {
      if (!res?.success) return;
      // Les tracés permanents sont retirés par la mise à jour du serveur.
      ephemeralDrawings = ephemeralDrawings.filter((d) => d.author !== author);
      requestMapRender();
    });
  });

  document.getElementById('btn-clear-all-chalk')?.addEventListener('click', () => {
    if (!CURRENT_ROOM || !confirm(tr('Effacer tous les traits de craie de la carte ?'))) return;
    socket.emit('draw:clear', { roomId: CURRENT_ROOM, all: true, role: CURRENT_ROLE }, (res) => {
      if (!res?.success) return;
      tacticalMapState.drawings = [];
      ephemeralDrawings = [];
      requestMapRender();
    });
  });
}
