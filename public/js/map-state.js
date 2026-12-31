'use strict';

// État de la carte, caméra, fonds et pions. Lu par les outils, la vision et le dessin.
// Partage la portée globale d'app.js.

let tacticalMapState = {
  backgroundUrl: null,
  fogEnabled: true,
  lightingMode: 'day', // 'day' ou 'night'
  lights: [],          // Sources de lumière fixes [{ id, x, y, radius, color, type, label, enabled }]
  tokens: [],
  fog: { tiles: {} }, // Grille des cases connues (voir shared/fog-mask.js)
  walls: [],
  zones: [],           // Terrains difficiles et zones de danger [{ id, name, type, subType, shape, x, y, w, h, r, color, effect }]
  traps: [],           // Pièges et découvertes dissimulées [{ id, name, type, subType, x, y, r, dc, damage, condition, revealed, triggered, disarmed }]
  teleporters: [],     // Téléporteurs et points de transition de scène [{ id, name, type, x, y, r, targetSceneId, targetX, targetY }]
  activeSceneId: 'scene_main',
  sceneName: tr('Rez-de-chaussée'),
  scenes: [],
  currentTurn: null
};

let mapCamera = {
  x: 0,
  y: 0,
  zoom: 1.0,
  minZoom: 0.05,
  maxZoom: 3.0
};

let mapActiveTool = 'select'; // 'select' | 'pan' | 'fog-rect' | 'fog-circle' | 'measure' | 'aoe-*' | 'wall' | 'wall-delete' | 'zone-*' | 'trap-*' | 'teleport' | 'teleport-delete'
let isMapPanning = false;
let panStart = { x: 0, y: 0 };
let cameraStart = { x: 0, y: 0 };

let draggedToken = null;
let dragIgnoresWalls = false; // MJ : Maj pressée pendant le glisser
let dragFree = false; // Alt : lâcher sans aimantation
let dragOffset = { x: 0, y: 0 };
let dragTokenInitialPos = { x: 0, y: 0 };
let dragWaypoints = []; // Points de passage pour le tracé du chemin (Ghost Pathing)
let lastMoveEmitTime = 0;

let fogDrawState = {
  isDrawing: false,
  startX: 0,
  startY: 0,
  currentX: 0,
  currentY: 0,
  points: []          // Sommets du polygone en cours
};
let fogHides = false; // Les outils de brouillard masquent au lieu de révéler

let measureState = {
  isMeasuring: false,
  startX: 0,
  startY: 0,
  currentX: 0,
  currentY: 0,
  type: 'measure' // 'measure' | 'aoe-circle' | 'aoe-cone' | 'aoe-line'
};

let lastLightRadius = 400; // portée reprise de la dernière lumière réglée
const isWallTool = (tool) => ['wall', 'door', 'window', 'chasm'].includes(tool);

const remoteMeasurements = new Map();
let measureTimer = null; // prochain envoi de la mesure en cours

// Variables pour le tracé et la gestion des Murs manuels
let wallDrawState = {
  isDrawing: false,
  startX: 0,
  startY: 0,
  currentX: 0,
  currentY: 0
};
let hoveredWall = null;
let wallCollisionActive = null;

// Variables pour le tracé des Terrains difficiles et Zones de danger (Feature 3)
let zoneDrawState = {
  isDrawing: false,
  subType: 'swamp',
  shape: 'rect', // 'rect' ou 'circle'
  startX: 0,
  startY: 0,
  currentX: 0,
  currentY: 0
};
let hoveredZone = null;

// Variables pour les Pièges et Découvertes dissimulées (Feature 4)
let hoveredTrap = null;

// Variables pour les Téléporteurs et Transitions de scène (Feature 6)
let hoveredTeleport = null;
let pendingTeleportCoords = { x: 500, y: 500 };

// Variables pour la Craie tactique et les Pings animés (Feature 2)
let chalkState = {
  isDrawing: false,
  color: '#f8fafc',
  width: 6,
  isEphemeral: true, // true = disparaît au bout de 5s, false = permanent
  currentPoints: []
};
let ephemeralDrawings = []; // Tracés éphémères [{ id, author, color, width, points, createdAt, maxAge: 5000 }]
let activePings = [];       // Halos lumineux de ping [{ id, x, y, color, author, createdAt, maxAge: 3500 }]
let hoveredDrawing = null;  // Tracé survolé en mode gomme

// Variables pour les Objets & PNJ Bac à Sable (Feature 3)
let hoveredProp = null;
let draggedProp = null;
let dragPropOffset = { x: 0, y: 0 };
let dragPropInitialPos = { x: 0, y: 0 };
let propEditPendingCoords = { x: 1200, y: 800 };
let selectedPropForDetail = null;
let selectedPropForEdit = null;
const propImageCache = new Map();

let hoveredToken = null;
let mapCanvas = null;
let mapCtx = null;
let mapContainer = null;
let bgImage = null;
let bgImageLoading = false;
let bgImageUrl = null;
let mapAnimationId = null;
let cameraInitialized = false;

const DEFAULT_MAP_WIDTH = 2400;
const DEFAULT_MAP_HEIGHT = 1600;

const TOOL_HINTS = {
  note: tr('Cliquez pour écrire une note. Les joueurs ne la voient pas.'),
  measure: tr('Glissez pour mesurer une distance.'),
  'aoe-circle': tr('Glissez depuis le centre pour régler le rayon.'),
  'aoe-cone': tr('Glissez depuis le lanceur pour orienter le cône.'),
  'aoe-line': tr('Glissez depuis le lanceur pour tracer la ligne.'),
  wall: tr('Glissez pour tracer un mur. Les extrémités s\'accrochent entre elles.'),
  chasm: tr('Glissez pour tracer un gouffre.'),
  door: tr('Glissez pour poser une porte.'),
  window: tr('Glissez pour poser une fenêtre : on voit au travers, on ne passe pas.'),
  'grid-fit': tr('Tracez un carré autour des cases indiquées, d’un coin à l’autre.'),
  light: tr('Cliquez pour poser un brasero.'),
  'wall-delete': tr('Cliquez sur un mur, une porte ou un gouffre pour le retirer.'),
  'zone-swamp': tr('Glissez pour tracer un marais.'),
  'zone-water': tr('Glissez pour tracer une étendue d\'eau.'),
  'zone-rubble': tr('Glissez pour tracer des gravats.'),
  'zone-web': tr('Glissez pour tracer des toiles d\'araignée.'),
  'zone-fire': tr('Glissez pour tracer des flammes.'),
  'zone-poison': tr('Glissez pour tracer une nappe de poison.'),
  'zone-acid': tr('Glissez pour tracer une flaque d\'acide.'),
  'zone-trigger': tr('Glissez pour tracer un déclencheur. Les joueurs ne le voient pas.'),
  'zone-delete': tr('Cliquez sur une zone pour la retirer.'),
  'trap-pit': tr('Cliquez pour poser une fosse.'),
  'trap-snare': tr('Cliquez pour poser des mâchoires.'),
  'trap-poison-dart': tr('Cliquez pour poser des fléchettes.'),
  'trap-secret-passage': tr('Cliquez pour poser un passage secret.'),
  'trap-delete': tr('Cliquez sur un piège pour le retirer.'),
  teleport: tr('Cliquez à l\'endroit du passage.'),
  'teleport-delete': tr('Cliquez sur un passage pour le retirer.'),
  prop: tr('Cliquez pour poser un objet.'),
  'prop-delete': tr('Cliquez sur un objet pour le retirer.'),
  chalk: '',
  ping: tr('Cliquez pour signaler un point à la table.'),
  'chalk-eraser': tr('Cliquez sur un trait pour le gommer.')
};

/**
 * Met à jour l'état complet de la carte tactique
 */
function updateTacticalMapState(newMap) {
  if (!newMap) return;
  tacticalMapState = {
    ...tacticalMapState,
    ...newMap
  };
  if (!Array.isArray(tacticalMapState.tokens)) tacticalMapState.tokens = [];
  refreshCharacterConditions();
  if (!Array.isArray(tacticalMapState.walls)) tacticalMapState.walls = [];
  if (!Array.isArray(tacticalMapState.lights)) tacticalMapState.lights = [];
  if (!Array.isArray(tacticalMapState.zones)) tacticalMapState.zones = [];
  if (!Array.isArray(tacticalMapState.traps)) tacticalMapState.traps = [];
  if (!Array.isArray(tacticalMapState.teleporters)) tacticalMapState.teleporters = [];
  if (!Array.isArray(tacticalMapState.drawings)) tacticalMapState.drawings = [];
  if (!Array.isArray(tacticalMapState.props)) tacticalMapState.props = [];
  if (!Array.isArray(tacticalMapState.scenes)) tacticalMapState.scenes = [];
  if (newMap.activeSceneId) tacticalMapState.activeSceneId = newMap.activeSceneId;
  if (newMap.sceneName || newMap.name) tacticalMapState.sceneName = newMap.sceneName || newMap.name;
  if (!tacticalMapState.lightingMode) tacticalMapState.lightingMode = 'day';
  window.renderWeather?.();

  const hudSceneName = document.getElementById('hud-scene-name');
  if (hudSceneName && tacticalMapState.sceneName) {
    hudSceneName.textContent = tr.given(tacticalMapState.sceneName);
  }

  if (tacticalMapState.backgroundUrl) {
    loadBackgroundImage(tacticalMapState.backgroundUrl);
  } else {
    bgImage = null;
  }

  if (newMap.turnSystem && typeof newMap.turnSystem.round === 'number') {
    tacticalMapState.turnRound = newMap.turnSystem.round;
    tacticalMapState.turnOrder = newMap.turnSystem.turnOrder || [];
  }
  if (typeof updateTurnDisplay === 'function') {
    updateTurnDisplay(tacticalMapState.currentTurn);
  }

  refreshTrapsModalUI();
  refreshConditionsModalUI();
  updateMapSettingsUI();
  if (CURRENT_ROLE !== 'mj') {
    exploreCurrentPosition();
  }
  requestMapRender();
}

/**
 * Initialise ou rafraîchit la vue de la carte tactique
 */
function initOrRefreshTacticalMap() {
  resizeMapCanvas();

  if (CURRENT_ROOM && (!tacticalMapState.tokens || tacticalMapState.tokens.length === 0)) {
    socket.emit('map:get_state', { roomId: CURRENT_ROOM }, (res) => {
      if (res?.success && res.map) {
        updateTacticalMapState(res.map);
      }
    });
  }

  if (!cameraInitialized) {
    // La vue a pu s'ouvrir entre-temps, sur le héros : ne pas la remplacer
    setTimeout(() => { if (!cameraInitialized) openSceneView(); }, 60);
  } else {
    requestMapRender();
  }
}

/**
 * Convertit des coordonnées d'écran (CSS pixels relatifs au canvas) en coordonnées monde
 */
function screenToWorld(clientX, clientY) {
  if (!mapCanvas) return { x: 0, y: 0 };
  const rect = mapCanvas.getBoundingClientRect();
  const screenX = clientX - rect.left;
  const screenY = clientY - rect.top;
  return {
    x: (screenX - mapCamera.x) / mapCamera.zoom,
    y: (screenY - mapCamera.y) / mapCamera.zoom
  };
}

/** Placement de l'image dans le monde : une case y fait toujours 50 px. */
function mapBackground() {
  return tacticalMapState.background || { x: 0, y: 0, scale: 1 };
}
const mapGrid = () => tacticalMapState.grid || Grid.DEFAULT_GRID;
/** Distance entre deux points, selon la règle de mesure et l'unité de la scène. */
const mapDistance = (a, b) => Grid.distance(a, b, mapGrid().measure);
const formatDistance = (pixels, digits) => Grid.format(pixels, mapGrid(), digits);

/**
 * Point d'arrivée d'un pion lâché en (x, y). Scène aimantée : la case la plus proche que
 * le pion peut atteindre ; à défaut, l'endroit exact, et le serveur tranchera.
 */
function tokenLanding(token, start, x, y, free = false) {
  if (free || !mapGrid().snap) return { x, y };
  const target = Grid.snapToken({ x, y }, token.size);
  const radius = (token.size || 40) / 2;
  const reach = CURRENT_ROLE === 'mj' ? Infinity : getTokenSpeed(token, [start, { x, y }]).standardPx;
  const reachable = (p) => mapDistance(start, p) <= reach + 0.001 && (dragIgnoresWalls || !(tacticalMapState.walls || []).some((w) => w.blocksMovement !== false && (
    doSegmentsIntersect(start.x, start.y, p.x, p.y, w.x1, w.y1, w.x2, w.y2) || distToSegment(p.x, p.y, w.x1, w.y1, w.x2, w.y2) < radius)));
  const options = [];
  for (const dx of [0, -1, 1]) for (const dy of [0, -1, 1]) options.push({ x: target.x + dx * Grid.CELL, y: target.y + dy * Grid.CELL });
  options.sort((a, b) => Math.hypot(a.x - x, a.y - y) - Math.hypot(b.x - x, b.y - y));
  return options.find(reachable) || { x, y };
}

/**
 * Dimensions du monde de la Battlemap (soit l'image naturelle, soit la taille par défaut)
 */
function getMapWorldDimensions() {
  if (bgImage && bgImage.complete && bgImage.naturalWidth > 0) {
    const { x, y, scale } = mapBackground();
    return { w: Math.round(x + bgImage.naturalWidth * scale), h: Math.round(y + bgImage.naturalHeight * scale) };
  }
  return {
    w: DEFAULT_MAP_WIDTH,
    h: DEFAULT_MAP_HEIGHT
  };
}

/**
 * Catalogue des 11 altérations d'état et bénédictions tactiques
 */
const RPG_CONDITIONS_CATALOGUE = [
  { id: 'blinded', name: tr('Aveuglé'), icon: '[x_x]', color: '#64748b', desc: tr('Ne voit plus rien.') },
  { id: 'prone', name: tr('À terre'), icon: '[v]', color: '#78716c', desc: tr('Se déplace deux fois moins vite.') },
  { id: 'restrained', name: tr('Entravé'), icon: '[#]', color: '#a8a29e', desc: tr('Ne peut pas se déplacer.') },
  { id: 'invisible', name: tr('Invisible'), icon: '[?]', color: '#38bdf8', desc: tr('Caché même à découvert.') },
  { id: 'burning', name: tr('Brûlé'), icon: '[♨]', color: '#f97316', desc: tr('Subit des brûlures.') },
  { id: 'poisoned', name: tr('Empoisonné'), icon: '[☣]', color: '#22c55e', desc: tr('Affaibli par le poison.') },
  { id: 'cursed', name: tr('Maudit'), icon: '[☠]', color: '#a855f7', desc: tr('Frappé d’une malédiction.') },
  { id: 'blessed', name: tr('Béni'), icon: '[✦]', color: '#eab308', desc: tr('Protégé par une bénédiction.') },
  { id: 'asleep', name: tr('Endormi'), icon: '[Zz]', color: '#6366f1', desc: tr('Ne peut ni agir ni bouger.') },
  { id: 'charmed', name: tr('Amoureux'), icon: '[<3]', color: '#ec4899', desc: tr('N’attaque plus celui qui l’a charmé.') },
  { id: 'confused', name: tr('Confus'), icon: '[~?]', color: '#e11d48', desc: tr('Désorienté.') },
  { id: 'frightened', name: tr('Effrayé'), icon: '[!]', color: '#7c3aed', desc: tr('N’ose plus approcher ce qui l’effraie.') },
  { id: 'paralyzed', name: tr('Paralysé'), icon: '[=]', color: '#0f766e', desc: tr('Ne peut ni agir ni bouger.') }
];

function hasTokenCondition(token, conditionId) {
  if (!token || !Array.isArray(token.conditions)) return false;
  return token.conditions.some((c) => c && c.id === conditionId);
}

function getTokenConditions(token) {
  if (!token || !Array.isArray(token.conditions)) return [];
  return LANGUAGE === 'fr' ? token.conditions : token.conditions.map((condition) => condition && { ...condition, name: tr.given(condition.name) });
}

/**
 * Ajoute un point de passage au déplacement actif (Ghost Pathing)
 */
function addDragWaypoint(x, y) {
  if (!draggedToken) return;
  const prev = dragWaypoints.length > 0 ? dragWaypoints[dragWaypoints.length - 1] : dragTokenInitialPos;
  if (!prev) return;
  const d = Math.hypot(x - prev.x, y - prev.y);
  if (d < 15) return;
  dragWaypoints.push({ x: Math.round(x), y: Math.round(y) });
  requestMapRender();
}

/**
 * Retire le dernier point de passage du déplacement actif
 */
function removeLastDragWaypoint() {
  if (dragWaypoints.length > 0) {
    dragWaypoints.pop();
    requestMapRender();
  }
}

// Cache mémoire RAM des images de scènes préchargées (sceneId -> { url, img, loaded, error })
const preloadedScenesCache = new Map();

/**
 * Précharge en mémoire RAM l'image de fond d'une scène pour transition instantanée
 */
function preloadScene(scene) {
  if (!scene || !scene.backgroundUrl) return Promise.resolve(null);
  const sceneId = scene.id;
  const existing = preloadedScenesCache.get(sceneId);
  if (existing && existing.url === scene.backgroundUrl && existing.loaded && existing.img?.complete) {
    return Promise.resolve(existing.img);
  }

  return new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    const record = { url: scene.backgroundUrl, img, loaded: false, error: false };
    preloadedScenesCache.set(sceneId, record);

    img.onload = () => {
      record.loaded = true;
      resolve(img);
    };
    img.onerror = () => {
      record.error = true;
      console.warn('[Preload] Échec préchargement image pour la scène :', scene.name || sceneId);
      resolve(null);
    };
    img.src = scene.backgroundUrl;
  });
}

/**
 * Précharge l'ensemble des scènes enregistrées dans la salle
 */
async function preloadAllScenes(notify = false) {
  const scenes = tacticalMapState.scenes || [];
  const scenesWithBg = scenes.filter((s) => Boolean(s.backgroundUrl));
  const badge = document.getElementById('preload-scenes-badge');

  if (scenesWithBg.length === 0) {
    if (badge) {
      badge.textContent = tr('Aucun fond à charger');
    }
    if (notify) notify(tr('Aucune scène n’a d’image de fond.'));
    return;
  }

  if (badge) {
    badge.textContent = tr('Chargement');
  }

  const promises = scenesWithBg.map((s) => preloadScene(s));
  await Promise.allSettled(promises);

  let readyCount = 0;
  scenesWithBg.forEach((s) => {
    const cached = preloadedScenesCache.get(s.id);
    if (cached && cached.loaded && cached.img?.complete) readyCount++;
  });

  if (badge) {
    badge.textContent = tr`${readyCount}/${scenesWithBg.length} chargés`;
  }

  if (notify) {
    notify(tr`${readyCount} fonds sur ${scenesWithBg.length} sont chargés.`);
  }
}

/**
 * Charge l'image d'arrière-plan de la carte (avec utilisation prioritaire du cache de préchargement)
 */
function loadBackgroundImage(url) {
  if (url && url === bgImageUrl && (bgImage || bgImageLoading)) {
    if (bgImage && !cameraInitialized) openSceneView();
    requestMapRender();
    return;
  }
  bgImageUrl = url;
  if (!url) {
    bgImage = null;
    bgImageLoading = false;
    requestMapRender();
    return;
  }

  // 1. Vérifier si l'image est déjà disponible et prête dans le cache de préchargement
  const activeSceneId = tacticalMapState.activeSceneId || tacticalMapState.id;
  if (activeSceneId && preloadedScenesCache.has(activeSceneId)) {
    const cached = preloadedScenesCache.get(activeSceneId);
    if (cached && cached.url === url && cached.loaded && cached.img?.complete && cached.img.naturalWidth > 0) {
      bgImage = cached.img;
      bgImageLoading = false;
      if (!cameraInitialized) {
        openSceneView();
      }
      requestMapRender();
      return;
    }
  }

  // 2. Recherche par URL dans le cache si l'ID ne correspondait pas
  for (const [, cached] of preloadedScenesCache.entries()) {
    if (cached && cached.url === url && cached.loaded && cached.img?.complete && cached.img.naturalWidth > 0) {
      bgImage = cached.img;
      bgImageLoading = false;
      if (activeSceneId) preloadedScenesCache.set(activeSceneId, cached);
      if (!cameraInitialized) {
        openSceneView();
      }
      requestMapRender();
      return;
    }
  }

  // 3. Sinon, chargement asynchrone et mise en cache automatique
  bgImageLoading = true;
  const img = new Image();
  img.crossOrigin = 'anonymous';
  img.onload = () => {
    if (bgImageUrl !== url) return;
    bgImage = img;
    bgImageLoading = false;
    if (activeSceneId) {
      preloadedScenesCache.set(activeSceneId, { url, img, loaded: true, error: false });
    }
    if (!cameraInitialized) {
      openSceneView();
    }
    requestMapRender();
  };
  img.onerror = () => {
    if (bgImageUrl !== url) return;
    console.warn('[Battlemap] Impossible de charger l\'image de fond :', url);
    bgImage = null;
    bgImageLoading = false;
    if (!cameraInitialized) openSceneView();
    requestMapRender();
  };
  img.src = url;
}

/**
 * Ajuste le zoom en restant centré sur les coordonnées spécifiées
 */
function setZoom(newZoom, centerX, centerY) {
  if (!mapCanvas) return;
  const clampedZoom = Math.min(mapCamera.maxZoom, Math.max(mapCamera.minZoom, newZoom));
  if (Math.abs(clampedZoom - mapCamera.zoom) < 0.001) return;

  const rect = mapCanvas.getBoundingClientRect();
  const screenX = typeof centerX === 'number' ? centerX : rect.width / 2;
  const screenY = typeof centerY === 'number' ? centerY : rect.height / 2;

  const worldX = (screenX - mapCamera.x) / mapCamera.zoom;
  const worldY = (screenY - mapCamera.y) / mapCamera.zoom;

  mapCamera.zoom = Math.round(clampedZoom * 100) / 100;
  mapCamera.x = screenX - worldX * mapCamera.zoom;
  mapCamera.y = screenY - worldY * mapCamera.zoom;

  updateZoomDisplay();
  requestMapRender();
}

/**
 * Met à jour le label de zoom dans la barre d'outils
 */
function updateZoomDisplay() {
  const zoomDisplay = document.getElementById('map-zoom-display');
  if (zoomDisplay) {
    zoomDisplay.textContent = `${Math.round(mapCamera.zoom * 100)}%`;
  }
}

/**
 * Recentre la vue sur la carte
 */
function centerMapCamera() {
  if (!mapCanvas) return;
  if (CURRENT_ROLE === 'screen') return window.fitScreenView();
  const { w, h } = getMapWorldDimensions();
  const rect = mapCanvas.getBoundingClientRect();
  if (rect.width <= 0 || rect.height <= 0) return;

  const zoomX = (rect.width * 0.9) / w;
  const zoomY = (rect.height * 0.9) / h;
  const targetZoom = Math.min(1.0, Math.max(mapCamera.minZoom, Math.min(zoomX, zoomY)));

  mapCamera.zoom = Math.floor(targetZoom * 20) / 20 || targetZoom;
  mapCamera.x = (rect.width - w * mapCamera.zoom) / 2;
  mapCamera.y = (rect.height - h * mapCamera.zoom) / 2;

  cameraInitialized = true;
  updateZoomDisplay();
  requestMapRender();
}

/** Vue à l'ouverture d'une scène : celle choisie par le MJ, sinon la carte entière. */
function openSceneView() {
  if (CURRENT_ROLE === 'screen') return window.fitScreenView();
  const { start } = tacticalMapState;
  const rect = mapCanvas?.getBoundingClientRect();
  if (!start || !rect?.width || !rect.height) return centerMapCamera();
  mapCamera.zoom = Math.min(mapCamera.maxZoom, Math.max(mapCamera.minZoom, start.zoom));
  cameraInitialized = true;
  updateZoomDisplay();
  centerCameraOnToken(start);
}

/**
 * Recentre la caméra sur un pion spécifique
 */
function centerCameraOnToken(token) {
  if (!mapCanvas || !token) return;
  const rect = mapCanvas.getBoundingClientRect();
  if (rect.width <= 0 || rect.height <= 0) return;
  mapCamera.x = (rect.width / 2) - (token.x * mapCamera.zoom);
  mapCamera.y = (rect.height / 2) - (token.y * mapCamera.zoom);
  requestMapRender();
}

/**
 * Adapte la taille interne du Canvas HTML5 à son conteneur CSS
 */
function resizeMapCanvas() {
  const container = document.getElementById('map-canvas-container');
  if (!container || !mapCanvas) return;
  const rect = container.getBoundingClientRect();
  const w = Math.floor(rect.width);
  const h = Math.floor(rect.height);
  const ratio = Math.min(window.devicePixelRatio || 1, 2);
  if (w > 0 && h > 0 && (mapCanvas.width !== Math.round(w * ratio) || mapCanvas.height !== Math.round(h * ratio))) {
    // Garder le même point au centre quand le panneau s'ouvre ou que l'écran change
    if (cameraInitialized) {
      mapCamera.x += (w - (parseFloat(mapCanvas.style.width) || w)) / 2;
      mapCamera.y += (h - (parseFloat(mapCanvas.style.height) || h)) / 2;
    }
    mapCanvas.style.width = `${w}px`;
    mapCanvas.style.height = `${h}px`;
    mapCanvas.width = Math.round(w * ratio);
    mapCanvas.height = Math.round(h * ratio);
    if (CURRENT_ROLE === 'screen' && cameraInitialized) window.fitScreenView();
    requestMapRender();
  }
}

/**
 * Vérifie si le client connecté a le droit de déplacer ce pion
 */
function canUserMoveToken(token) {
  if (!token || token.locked) return false;

  // Le MJ a un contrôle absolu sur tous les pions
  if (CURRENT_ROLE === 'mj') return true;
  if (campaignSettings.movementPaused) return false;

  // Feature 5 : Entravé ou Endormi -> Incapable de se déplacer
  if (hasTokenCondition(token, 'restrained') || hasTokenCondition(token, 'asleep')) {
    return false;
  }

  // Un joueur ne déplace que son propre pion : librement hors combat, à son tour en combat
  if (token.type === 'player') {
    const isOwner = isMyPlayerToken(token);

    if (!isOwner) return false;

    if (!tacticalMapState.currentTurn) return true;
    return tacticalMapState.currentTurn.slot === token.slot;
  }

  return false;
}

/** PV à montrer pour un pion : ceux de sa forme s'il est métamorphosé, sinon ceux du héros ou du pion. */
const vitalsOf = (token, hero) => (token?.form?.maxHp > 0 ? token.form : hero || token);

/** Ce pion se concentre-t-il sur un sort posé ? Un joueur l'apprend du serveur ; le MJ le lit dans les sorts. */
const isConcentrating = token => Boolean(token && (token.concentrating || (tacticalMapState.spells || []).some(({ concentration, by, tokenId }) => concentration && by && (by.slot !== undefined ? token.type === 'player' && token.slot === by.slot : token.id === tokenId))));

/**
 * Affiche l'infobulle d'informations tactiques d'un pion
 */
function showMapTooltip(token, clientX, clientY) {
  const tooltip = document.getElementById('map-token-tooltip');
  if (!tooltip || !mapContainer) return;

  document.getElementById('tooltip-token-icon').innerHTML = Icons.html(token.icon || 'pawn');
  document.getElementById('tooltip-token-name').textContent = token.name || tr('Pion');
  document.getElementById('tooltip-token-type').textContent = token.type === 'monster' ? tr('Monstre ou PNJ') : tr('Héros');

  const { hp, maxHp } = vitalsOf(token), hasHp = typeof hp === 'number' && maxHp > 0;
  document.getElementById('tooltip-token-hp-container').classList.toggle('hidden', !hasHp);
  if (hasHp) {
    const pct = Math.max(0, Math.min(100, Math.round((hp / maxHp) * 100)));
    document.getElementById('tooltip-token-hp-val').textContent = `${hp} / ${maxHp}`;
    document.getElementById('tooltip-token-hp-bar').style.width = `${pct}%`;
  }

  const conditions = getTokenConditions(token).map((c) => `${c.name}${typeof c.duration === 'number' ? tr` (${c.duration} tours)` : ''}`);
  if (isConcentrating(token)) conditions.push(tr('Concentré'));
  if (window.canSearch(token)) conditions.push(tr('À fouiller'));
  if (window.hasShop(token)) conditions.push(tr('Boutique ouverte'));
  document.getElementById('tooltip-token-conditions-container').classList.toggle('hidden', !conditions.length);
  document.getElementById('tooltip-token-conditions-list').textContent = conditions.join(', ');

  tooltip.classList.remove('hidden');
  const frame = mapContainer.getBoundingClientRect();
  let left = clientX - frame.left + 18;
  let top = clientY - frame.top + 18;
  if (left + tooltip.offsetWidth > frame.width) left = clientX - frame.left - tooltip.offsetWidth - 14;
  if (top + tooltip.offsetHeight > frame.height) top = clientY - frame.top - tooltip.offsetHeight - 14;
  tooltip.style.left = `${Math.max(8, left)}px`;
  tooltip.style.top = `${Math.max(8, top)}px`;
}

/**
 * Masque l'infobulle tactique
 */
function hideMapTooltip() {
  const tooltip = document.getElementById('map-token-tooltip');
  if (tooltip) tooltip.classList.add('hidden');
}
