'use strict';

// Dessin de la carte et repérage des éléments sous le curseur. Partage la portée globale d'app.js.

// ------------------------------------------------------------
// HABILLAGE DE LA CARTE : plan imprimé, trait blanc cerné d'encre
// ------------------------------------------------------------
const MAP_THEME = {
  frame: '#17496c',
  ground: '#1f5f8b',
  grid: 'rgba(255, 255, 255, 0.17)',
  gridMajor: 'rgba(255, 255, 255, 0.36)',
  line: '#ffffff',
  ink: '#14242e',
  gm: '#e3b021',
  danger: '#b3282d',
  font: '600 13px "Hanken Grotesk", sans-serif'
};

const ZONE_STYLES = {
  swamp: { name: tr('Marais'), icon: 'swamp', fill: 'rgba(196, 214, 170, 0.8)', line: '#34502a' },
  water: { name: tr('Eau profonde'), icon: 'water', fill: 'rgba(150, 200, 226, 0.8)', line: '#17496c' },
  rubble: { name: tr('Gravats'), icon: 'rubble', fill: 'rgba(208, 212, 212, 0.8)', line: '#3f4d54' },
  web: { name: tr('Toiles d\'araignée'), icon: 'web', fill: 'rgba(255, 255, 255, 0.6)', line: '#4d626e' },
  fire: { name: tr('Flammes'), icon: 'fire', fill: 'rgba(246, 190, 170, 0.85)', line: '#b3282d' },
  poison: { name: tr('Poison'), icon: 'poison', fill: 'rgba(214, 196, 226, 0.85)', line: '#5b2c78' },
  acid: { name: tr('Acide'), icon: 'acid', fill: 'rgba(222, 226, 150, 0.85)', line: '#56590f' },
  trigger: { name: tr('Déclencheur'), icon: 'lever', fill: 'rgba(227, 176, 33, 0.28)', line: MAP_THEME.gm } // vu du MJ seul
};

const TRAP_ICONS = { pit: 'pit', snare: 'trap', poison_dart: 'dart', secret_passage: 'secret' };

const CONDITION_ICONS = {
  blinded: 'blinded', prone: 'pit', restrained: 'restrained', invisible: 'invisible', burning: 'fire', poisoned: 'poison',
  cursed: 'cursed', blessed: 'blessed', asleep: 'asleep', charmed: 'heart', confused: 'confused', frightened: 'ghost', paralyzed: 'chain'
};

/** Pictogramme d'un état ; les états personnalisés gardent le symbole choisi par le MJ. */
const conditionIcon = (condition) => CONDITION_ICONS[condition.id] || condition.icon || 'cursed';
/** Encre ou blanc, selon ce qui se lit le mieux sur la couleur d'un pion. */
function readableOn(hex) {
  const value = /^#([0-9a-f]{6})$/i.exec(hex || '');
  if (!value) return MAP_THEME.line;
  const [r, g, b] = [16, 8, 0].map((shift) => {
    const c = ((parseInt(value[1], 16) >> shift) & 255) / 255;
    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b > 0.3 ? MAP_THEME.ink : MAP_THEME.line;
}
/**
 * Planifie le rendu du canvas sur la prochaine frame d'animation
 */
function requestMapRender() {
  if (mapAnimationId) return;
  mapAnimationId = requestAnimationFrame(() => {
    mapAnimationId = null;
    renderTacticalMap();
    window.mapImages.drawFrame(mapCtx);
    window.drawSpellAim(mapCtx);
    window.drawBossHeads(mapCtx);
    window.drawBossAim(mapCtx);
    window.drawMonsterAim(mapCtx);
    window.roomsAim.draw(mapCtx);
    window.onMapDrawn();
  });
}

// Au premier affichage, la vue d'un joueur s'ouvre sur son héros
let ownTokenFocused = false;
function focusOwnTokenOnce() {
  if (ownTokenFocused || !cameraInitialized || CURRENT_ROLE === 'mj') return;
  const token = getMyPlayerToken();
  // Carte masquée par un autre écran : attendre qu'elle ait une taille
  if (!token || !mapCanvas.clientWidth) return;
  ownTokenFocused = true;
  mapCamera.zoom = Math.max(mapCamera.zoom, 0.8);
  updateZoomDisplay();
  centerCameraOnToken(token);
}

/** Grille par-dessus l'image : trait sombre doublé de clair, lisible sur tout fond. */
function drawGridLines(ctx, w, h) {
  ctx.beginPath();
  for (let x = Grid.CELL; x < w; x += Grid.CELL) { ctx.moveTo(x, 0); ctx.lineTo(x, h); }
  for (let y = Grid.CELL; y < h; y += Grid.CELL) { ctx.moveTo(0, y); ctx.lineTo(w, y); }
  [[2.5, 'rgba(255, 255, 255, 0.28)'], [1, 'rgba(20, 36, 46, 0.6)']].forEach(([width, color]) => {
    ctx.lineWidth = width / mapCamera.zoom;
    ctx.strokeStyle = color;
    ctx.stroke();
  });
}

// Noms déjà posés sur l'image en cours, pour éviter les chevauchements
const tokenLabelBoxes = [];

/**
 * Dessine l'intégralité du plateau tactique sur le Canvas
 */
function renderTacticalMap() {
  if (!mapCanvas || !mapCtx) return;

  // Dessin en pixels CSS, mis à l'échelle de l'écran pour rester net
  const ratio = Math.min(window.devicePixelRatio || 1, 2);
  const cw = mapCanvas.width / ratio;
  const ch = mapCanvas.height / ratio;
  if (cw <= 0 || ch <= 0) return;
  focusOwnTokenOnce();
  mapCtx.setTransform(ratio, 0, 0, ratio, 0, 0);
  tokenLabelBoxes.length = 0;

  mapCtx.clearRect(0, 0, cw, ch);

  mapCtx.fillStyle = MAP_THEME.frame;
  mapCtx.fillRect(0, 0, cw, ch);

  const { w: worldW, h: worldH } = getMapWorldDimensions();

  mapCtx.save();
  // Application de la transformation caméra (Pan & Zoom)
  const shaken = GameFeel.shakeOffset(performance.now());
  mapCtx.translate(mapCamera.x + shaken.x, mapCamera.y + shaken.y);
  mapCtx.scale(mapCamera.zoom, mapCamera.zoom);
  if (shaken.x || shaken.y) requestAnimationFrame(requestMapRender);

  // 1. Fond : image du MJ, sinon plan bleu quadrillé (1 case = 50 px)
  if (bgImage && bgImage.complete && bgImage.naturalWidth > 0) {
    const { x, y, scale } = mapBackground();
    if (x || y) { mapCtx.fillStyle = MAP_THEME.ground; mapCtx.fillRect(0, 0, worldW, worldH); }
    mapCtx.drawImage(bgImage, x, y, bgImage.naturalWidth * scale, bgImage.naturalHeight * scale);
    window.mapImages.draw(mapCtx, worldW, worldH);
    if (mapGrid().show) drawGridLines(mapCtx, worldW, worldH);
  } else {
    mapCtx.fillStyle = MAP_THEME.ground;
    mapCtx.fillRect(0, 0, worldW, worldH);
    window.mapImages.draw(mapCtx, worldW, worldH);
    [false, true].forEach((major) => {
      mapCtx.beginPath();
      for (let px = 50; px < worldW; px += 50) if ((px % 250 === 0) === major) { mapCtx.moveTo(px, 0); mapCtx.lineTo(px, worldH); }
      for (let py = 50; py < worldH; py += 50) if ((py % 250 === 0) === major) { mapCtx.moveTo(0, py); mapCtx.lineTo(worldW, py); }
      mapCtx.strokeStyle = major ? MAP_THEME.gridMajor : MAP_THEME.grid;
      mapCtx.lineWidth = 1 / mapCamera.zoom;
      mapCtx.stroke();
    });
  }

  // 2. Bordure du plateau de jeu
  mapCtx.strokeStyle = MAP_THEME.line;
  mapCtx.lineWidth = 4;
  mapCtx.strokeRect(0, 0, worldW, worldH);

  // Rien ne déborde du plateau
  mapCtx.beginPath();
  mapCtx.rect(-2, -2, worldW + 4, worldH + 4);
  mapCtx.clip();

  // 2b. Terrains et dangers, sous les murs
  drawZones(mapCtx, tacticalMapState.zones);

  // 2c. Murs et portes
  drawWalls(mapCtx, tacticalMapState.walls, CURRENT_ROLE === 'mj');

  // 2c bis. Zones annoncées, refuges et garde d'un boss
  window.drawBoss(mapCtx);
  window.drawCharges(mapCtx);

  // 2d. Sources de lumière fixes (braseros, feux de camp...)
  drawLights(mapCtx, tacticalMapState.lights);

  // 2e. Pièges et découvertes dissimulées (Feature 4)
  drawTraps(mapCtx, tacticalMapState.traps, CURRENT_ROLE === 'mj');

  // 2f. Téléporteurs et points de transition de scène (Feature 6)
  drawTeleporters(mapCtx, tacticalMapState.teleporters, CURRENT_ROLE === 'mj');

  // 2g. Objets et Éléments interactifs Bac à Sable (Feature 3)
  drawProps(mapCtx, tacticalMapState.props, CURRENT_ROLE === 'mj');

  // 3. Rayon d'action et portée de déplacement (Halo tactique sous les pions)
  if (draggedToken) {
    drawMovementHalo(mapCtx, draggedToken, false, true, dragTokenInitialPos);
  } else if (hoveredToken && mapActiveTool === 'select') {
    drawMovementHalo(mapCtx, hoveredToken, true, false, null);
  }

  // 3b. Nuit : voile léger pour le MJ, sous les pions pour qu'ils restent nets
  if (CURRENT_ROLE === 'mj' && tacticalMapState.lightingMode === 'night') drawNightVeil(mapCtx, worldW, worldH);

  // 4. Pions (Tokens)
  const tokens = tacticalMapState.tokens || [];
  const sortedTokens = [...tokens].sort((a, b) => {
    if (draggedToken && a.id === draggedToken.id) return 1;
    if (draggedToken && b.id === draggedToken.id) return -1;
    if (hoveredToken && a.id === hoveredToken.id) return 1;
    if (hoveredToken && b.id === hoveredToken.id) return -1;
    return 0;
  });

  sortedTokens.forEach((token) => {
    // Règle de visibilité stricte : un joueur ne voit que son propre pion et les entités (monstres ET alliés) dans son champ de vision direct
    if (!isTokenVisibleToCurrentClient(token)) {
      return;
    }
    const isHovered = hoveredToken && hoveredToken.id === token.id;
    const isDragged = draggedToken && draggedToken.id === token.id;
    const placed = window.groupUI.placed(token);
    drawToken(mapCtx, window.glideToken(placed, isDragged || placed !== token), isHovered, isDragged);
  });
  drawLiveDrags(mapCtx);
  window.groupUI.draw(mapCtx);

  // 5. Calque de Brouillard de Guerre dynamique (occulté par les murs)
  if (tacticalMapState.fogEnabled) {
    drawFog(mapCtx, worldW, worldH);
    // Pour le MJ : contours arcaniques du champ de vision des joueurs
    if (CURRENT_ROLE === 'mj') {
      drawPlayerVisionOutlines(mapCtx);
    }
  }

  // Par-dessus le brouillard : une statue est entourée de murs, et un rayon se voit de loin
  window.puzzles.drawAbove(mapCtx);

  // 5b. Notes de préparation : le serveur ne les transmet qu'au MJ
  drawGmNotes(mapCtx, tacticalMapState.notes);

  // 6. Prévisualisation en direct lors du tracé de brouillard par le MJ
  if (fogDrawState.isDrawing && CURRENT_ROLE === 'mj') drawFogPreview(mapCtx);

  // 6b. Prévisualisation en direct lors du tracé d'un mur, gouffre ou porte par le MJ
  if (wallDrawState.isDrawing && CURRENT_ROLE === 'mj') {
    mapCtx.save();
    const { startX, startY, currentX, currentY } = wallDrawState;
    mapCtx.lineCap = 'round';
    [[10, MAP_THEME.ink], [6, MAP_THEME.line]].forEach(([width, color]) => {
      mapCtx.beginPath();
      mapCtx.moveTo(startX, startY);
      mapCtx.lineTo(currentX, currentY);
      mapCtx.lineWidth = width;
      mapCtx.strokeStyle = color;
      mapCtx.stroke();
    });
    const label = { chasm: tr('Gouffre'), door: tr('Porte'), window: tr('Fenêtre') }[wallDrawState.toolType] || tr('Mur');
    drawMapBadge(mapCtx, (startX + currentX) / 2, (startY + currentY) / 2 - 24, `${label}, ${formatDistance(Math.hypot(currentX - startX, currentY - startY))}`);
    mapCtx.restore();
  }

  // 6c. Prévisualisation en direct lors du tracé d'une surface ou zone de danger par le MJ
  if (zoneDrawState.isDrawing && CURRENT_ROLE === 'mj') {
    drawZonePreview(mapCtx, zoneDrawState);
  }

  // 6d. Cadre de calage de la grille
  if (mapActiveTool === 'grid-fit') window.drawGridFit(mapCtx);

  // 7. Mesures et Gabarits de Sorts de Zone (AoE) - Visibilité tactique intégrale au premier plan
  // A. Mesures distantes synchronisées des autres participants
  remoteMeasurements.forEach((meas) => {
    if (!meas) return;
    if (meas.type === 'measure') {
      drawMeasureLine(mapCtx, meas.startX, meas.startY, meas.currentX, meas.currentY, true, meas.sender);
    } else {
      drawAoETemplate(mapCtx, meas.type, meas.startX, meas.startY, meas.currentX, meas.currentY, true, meas.sender);
    }
  });

  // B. Mesure ou Gabarit AoE local actif
  if (measureState.isMeasuring) {
    if (measureState.type === 'measure') {
      drawMeasureLine(mapCtx, measureState.startX, measureState.startY, measureState.currentX, measureState.currentY);
    } else {
      drawAoETemplate(mapCtx, measureState.type, measureState.startX, measureState.startY, measureState.currentX, measureState.currentY, false, null);
    }
  }

  // 8. Tracés de Craie Tactique (Permanents, Éphémères et Aperçu) & Pings Animés (Feature 2)
  const now = Date.now();

  // A. Tracés permanents
  const permanentDrawings = tacticalMapState.drawings || [];
  permanentDrawings.forEach((stroke) => {
    drawChalkStroke(mapCtx, stroke, false, null);
  });

  // B. Tracés éphémères (décroissance d'opacité sur 5s)
  ephemeralDrawings = ephemeralDrawings.filter((s) => now - s.createdAt < (s.maxAge || 5000));
  ephemeralDrawings.forEach((stroke) => {
    const elapsed = now - stroke.createdAt;
    const maxAge = stroke.maxAge || 5000;
    const remaining = maxAge - elapsed;
    const alpha = remaining < 1500 ? Math.max(0, (remaining / 1500) * 0.95) : 0.95;
    drawChalkStroke(mapCtx, stroke, false, alpha);
  });

  // C. Tracé en cours par l'utilisateur
  if (chalkState.isDrawing && chalkState.currentPoints.length > 0) {
    drawChalkStroke(mapCtx, {
      points: chalkState.currentPoints,
      color: chalkState.color,
      width: chalkState.width,
      author: CURRENT_USER_NAME || (CURRENT_ROLE === 'mj' ? tr('MJ') : tr('Joueur'))
    }, true, 0.9);
  }

  // D. Signaux d'attention animés (Pings)
  drawAnimatedPings(mapCtx, now);

  // Maintien de la boucle d'animation si des éléments visuels temporaires sont actifs
  if (ephemeralDrawings.length > 0 || activePings.length > 0) {
    requestMapRender();
  }

  mapCtx.restore();
}

/**
 * Rendu graphique d'un tracé de craie à main levée
 */
function drawChalkStroke(ctx, stroke, isPreview = false, alphaOverride = null) {
  if (!stroke || !Array.isArray(stroke.points) || stroke.points.length === 0) return;

  const points = stroke.points;
  const color = stroke.color || '#f8fafc';
  const width = Number(stroke.width) || 6;
  const isHovered = !isPreview && hoveredDrawing && hoveredDrawing.id === stroke.id;

  ctx.save();
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.lineWidth = width;

  if (typeof alphaOverride === 'number') {
    ctx.globalAlpha = Math.max(0, Math.min(1, alphaOverride));
  } else {
    ctx.globalAlpha = isPreview ? 0.85 : 0.95;
  }

  // Effet craie texturée : discret halo de pigment

  if (isHovered) {
  }

  ctx.strokeStyle = isHovered ? MAP_THEME.danger : color;
  ctx.fillStyle = isHovered ? MAP_THEME.danger : color;

  if (points.length === 1) {
    ctx.beginPath();
    ctx.arc(points[0].x, points[0].y, width / 2, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
    return;
  }

  ctx.beginPath();
  ctx.moveTo(points[0].x, points[0].y);

  if (points.length === 2) {
    ctx.lineTo(points[1].x, points[1].y);
  } else {
    // Lissage par courbes de Bézier quadratiques entre points milieux
    for (let i = 1; i < points.length - 1; i++) {
      const xc = (points[i].x + points[i + 1].x) / 2;
      const yc = (points[i].y + points[i + 1].y) / 2;
      ctx.quadraticCurveTo(points[i].x, points[i].y, xc, yc);
    }
    ctx.lineTo(points[points.length - 1].x, points[points.length - 1].y);
  }

  ctx.stroke();

  // Si survolé en mode gomme, afficher indicateur de gommage
  if (isHovered && points.length > 0) {
    const midPoint = points[Math.floor(points.length / 2)];
    drawMapBadge(ctx, midPoint.x, midPoint.y - 12, tr`Gommer le trait de ${stroke.author || tr('la table')}`);
  }

  ctx.restore();
}

/**
 * Recherche le tracé permanent sous le curseur pour la gomme à craie
 */
function findDrawingAtPoint(worldX, worldY, threshold = 14) {
  const drawings = tacticalMapState.drawings || [];
  for (let i = drawings.length - 1; i >= 0; i--) {
    const d = drawings[i];
    const points = d.points || [];
    if (points.length === 0) continue;

    if (points.length === 1) {
      if (Math.hypot(worldX - points[0].x, worldY - points[0].y) <= (d.width || 6) + threshold) {
        return d;
      }
    } else {
      for (let j = 0; j < points.length - 1; j++) {
        const dist = distToSegment(worldX, worldY, points[j].x, points[j].y, points[j + 1].x, points[j + 1].y);
        if (dist <= ((d.width || 6) / 2) + threshold) {
          return d;
        }
      }
    }
  }
  return null;
}

/**
 * Rendu des signaux d'attention animés (Pings) avec ondes concentriques et balise
 */
function drawAnimatedPings(ctx, now) {
  if (!Array.isArray(activePings) || activePings.length === 0) return;

  activePings = activePings.filter((p) => now - p.createdAt < (p.maxAge || 3500));

  activePings.forEach((ping) => {
    const elapsed = now - ping.createdAt;
    const maxAge = ping.maxAge || 3500;
    const progress = Math.min(1, elapsed / maxAge);
    const globalAlpha = Math.min(1, (1 - progress) * 4);

    ctx.save();
    ctx.translate(ping.x, ping.y);

    const baseColor = ping.color || MAP_THEME.line;

    // 1. Ondes concentriques au départ, puis un repère fixe. Sans animation : seulement le repère.
    const moving = window.motionAllowed();
    for (let rIdx = 0; moving && rIdx < 2; rIdx++) {
      const ringProgress = GameFeel.clamp((elapsed - rIdx * 140) / 500);
      if (ringProgress <= 0 || ringProgress >= 1) continue;
      const radius = 8 + GameFeel.ease.out(ringProgress) * 70;
      const ringAlpha = 1 - ringProgress;

      ctx.save();
      ctx.beginPath();
      ctx.arc(0, 0, radius, 0, Math.PI * 2);
      ctx.strokeStyle = baseColor;
      ctx.lineWidth = 5 * (1 - ringProgress);
      ctx.globalAlpha = ringAlpha * 0.9;
      ctx.stroke();
      ctx.restore();
    }

    // 2. Balise centrale en losange : elle se pose, puis ne bouge plus
    const pulseScale = moving ? Math.max(0.2, GameFeel.ease.settle(elapsed / 350)) : 1;
    const diamondSize = 9 * pulseScale;

    ctx.save();
    ctx.globalAlpha = globalAlpha;
    ctx.beginPath();
    ctx.moveTo(0, -diamondSize);
    ctx.lineTo(diamondSize, 0);
    ctx.lineTo(0, diamondSize);
    ctx.lineTo(-diamondSize, 0);
    ctx.closePath();
    ctx.fillStyle = '#ffffff';
    ctx.fill();

    ctx.strokeStyle = baseColor;
    ctx.lineWidth = 2.5;
    ctx.stroke();

    // 3. 4 rayons cardinaux de visée
    ctx.strokeStyle = baseColor;
    ctx.lineWidth = 2;
    const rayLen = 14;
    ctx.beginPath(); ctx.moveTo(0, -diamondSize - 2); ctx.lineTo(0, -diamondSize - rayLen); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(0, diamondSize + 2); ctx.lineTo(0, diamondSize + rayLen); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(-diamondSize - 2, 0); ctx.lineTo(-diamondSize - rayLen, 0); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(diamondSize + 2, 0); ctx.lineTo(diamondSize + rayLen, 0); ctx.stroke();
    ctx.restore();

    // 4. Pastille nominative avec l'auteur du signal
    const authorLabel = ping.author || tr('Signal');
    drawMapBadge(ctx, 0, -diamondSize - rayLen - 8, authorLabel);

    ctx.restore();
  });
}

/**
 * Émet un signal d'attention (Ping) à des coordonnées mondiales
 */
function sendMapPing(worldX, worldY) {
  if (!CURRENT_ROOM) return;
  const authorName = CURRENT_USER_NAME || (CURRENT_ROLE === 'mj' ? tr('Maître du Jeu') : tr('Aventurier'));
  const pingColor = chalkState.color || (MAP_THEME.line);

  // Affichage immédiat local
  activePings.push({
    id: `ping_${Date.now()}_${Math.random().toString(36).substr(2, 6)}`,
    x: Math.round(worldX),
    y: Math.round(worldY),
    color: pingColor,
    author: authorName,
    createdAt: Date.now(),
    maxAge: 3500
  });

  socket.emit('map:ping', {
    roomId: CURRENT_ROOM,
    x: Math.round(worldX),
    y: Math.round(worldY),
    color: pingColor,
    author: authorName,
    role: CURRENT_ROLE
  });

  requestMapRender();
}

/**
 * Vérifie si un point (px, py) se trouve à l'intérieur d'une zone (rectangle ou cercle)
 */
function isPointInZone(px, py, zone) {
  if (!zone) return false;
  if (zone.shape === 'circle') {
    return Math.hypot(px - zone.x, py - zone.y) <= (zone.r || 50);
  }
  const minX = Math.min(zone.x, zone.x + zone.w);
  const maxX = Math.max(zone.x, zone.x + zone.w);
  const minY = Math.min(zone.y, zone.y + zone.h);
  const maxY = Math.max(zone.y, zone.y + zone.h);
  return px >= minX && px <= maxX && py >= minY && py <= maxY;
}

/**
 * Vérifie si un segment de déplacement (p1 -> p2) traverse ou touche une zone
 */
function doesSegmentIntersectZone(p1, p2, zone) {
  if (!zone) return false;
  if (isPointInZone(p1.x, p1.y, zone) || isPointInZone(p2.x, p2.y, zone)) return true;

  if (zone.shape === 'circle') {
    return distToSegment(zone.x, zone.y, p1.x, p1.y, p2.x, p2.y) <= (zone.r || 50);
  }

  const minX = Math.min(zone.x, zone.x + zone.w);
  const maxX = Math.max(zone.x, zone.x + zone.w);
  const minY = Math.min(zone.y, zone.y + zone.h);
  const maxY = Math.max(zone.y, zone.y + zone.h);

  // Test avec les 4 segments du rectangle
  if (doSegmentsIntersect(p1.x, p1.y, p2.x, p2.y, minX, minY, maxX, minY)) return true;
  if (doSegmentsIntersect(p1.x, p1.y, p2.x, p2.y, maxX, minY, maxX, maxY)) return true;
  if (doSegmentsIntersect(p1.x, p1.y, p2.x, p2.y, maxX, maxY, minX, maxY)) return true;
  if (doSegmentsIntersect(p1.x, p1.y, p2.x, p2.y, minX, maxY, minX, minY)) return true;

  return false;
}

/**
 * Vérifie si une trajectoire complète traverse au moins une zone de terrain difficile
 */
function isPathCrossingDifficultTerrain(path, token = null) {
  if (!Array.isArray(path) || path.length < 1) return false;
  // Un sort posé peut ralentir aussi : même calcul que le serveur.
  for (const spell of token?.type === 'player' ? tacticalMapState.spells || [] : []) {
    if (!SpellParts.slowsHero(spell, token)) continue;
    const at = (!SpellParts.needsAim(spell.form) && (tacticalMapState.tokens || []).find((t) => t.id === spell.tokenId)) || spell;
    if (path.some((point, i) => SpellParts.covers(spell, { ...point, size: token.size }, { from: path[i - 1] || point, at }))) return true;
  }
  const diffZones = (tacticalMapState.zones || []).filter((z) => z.type === 'difficult');
  if (diffZones.length === 0) return false;

  for (const zone of diffZones) {
    for (let i = 0; i < path.length; i++) {
      if (isPointInZone(path[i].x, path[i].y, zone)) return true;
      if (i < path.length - 1) {
        if (doesSegmentIntersectZone(path[i], path[i + 1], zone)) return true;
      }
    }
  }
  return false;
}

/**
 * Recherche une zone située sous le curseur (x, y)
 */
function findNoteAtPoint(x, y) {
  return (tacticalMapState.notes || []).findLast((note) => Math.hypot(note.x - x, note.y - y) <= 18) || null;
}

function drawGmNotes(ctx, notes) {
  (notes || []).forEach((note) => {
    ctx.save();
    ctx.fillStyle = MAP_THEME.gm;
    ctx.strokeStyle = MAP_THEME.ink;
    ctx.lineWidth = 2;
    ctx.fillRect(note.x - 13, note.y - 13, 26, 26);
    ctx.strokeRect(note.x - 13, note.y - 13, 26, 26);
    Icons.draw(ctx, 'note', note.x, note.y, 18, MAP_THEME.ink);
    ctx.restore();
    const title = note.text.split('\n')[0];
    drawMapBadge(ctx, note.x, note.y + 26, title.length > 28 ? `${title.slice(0, 27)}…` : title);
  });
}

function findZoneAtPoint(x, y) {
  const zones = tacticalMapState.zones || [];
  for (let i = zones.length - 1; i >= 0; i--) {
    if (isPointInZone(x, y, zones[i])) return zones[i];
  }
  return null;
}

/**
 * Recherche une zone de danger actif sous le point (x, y)
 */
function findHazardZoneAtPoint(x, y) {
  const hazards = (tacticalMapState.zones || []).filter((z) => z.type === 'hazard');
  for (let i = hazards.length - 1; i >= 0; i--) {
    if (isPointInZone(x, y, hazards[i])) return hazards[i];
  }
  return null;
}

/**
 * Recherche un piège sous le point (x, y)
 */
function findTrapAtPoint(x, y, radius = 25) {
  const traps = tacticalMapState.traps || [];
  for (let i = traps.length - 1; i >= 0; i--) {
    const t = traps[i];
    const d = Math.hypot(x - t.x, y - t.y);
    if (d <= (t.r || radius)) return t;
  }
  return null;
}

/**
 * Recherche si un segment ou une trajectoire de pion marche sur un piège actif
 */
function findTriggeredTrapAlongPath(path, tokenRadius = 20) {
  if (!Array.isArray(path) || path.length < 2) return null;
  const traps = (tacticalMapState.traps || []).filter((t) => !t.triggered && !t.disarmed);
  if (traps.length === 0) return null;

  for (let i = 0; i < path.length - 1; i++) {
    const p1 = path[i];
    const p2 = path[i + 1];
    for (const trap of traps) {
      const triggerRadius = (trap.r || 25) + tokenRadius * 0.4;
      const d = distToSegment(trap.x, trap.y, p1.x, p1.y, p2.x, p2.y);
      if (d <= triggerRadius) {
        return trap;
      }
    }
  }
  return null;
}

/**
 * Calcule la vitesse tactique d'un pion en pixels
 * Intègre la réduction automatique de 50% si le pion démarre ou traverse un terrain difficile (Feature 3)
 */
function getTokenSpeed(token, checkPath = null) {
  if (!token) return { standardPx: 300, isSlowed: false };
  let standardPx = 300; // 9m (6 cases) par défaut
  if (token.type === 'player') {
    const char = [...charactersCache.values()].find(
      (c) => c && (c.slot === token.slot || (token.name && c.name && c.name.toLowerCase() === token.name.toLowerCase()))
    );
    if (char) {
      standardPx = HeroTraits.of(char).speed;
    }
  } else if (token.type === 'monster') {
    if ((token.size || 40) > 60) standardPx = 400; // 12m pour les grands monstres
  }

  // Feature 5 : Entravé ou Endormi -> Déplacement bloqué (0)
  if (hasTokenCondition(token, 'restrained') || hasTokenCondition(token, 'asleep')) {
    standardPx = 0;
  } else if (hasTokenCondition(token, 'prone')) {
    // Feature 5 : À terre (Prone) -> Vitesse divisée par deux
    standardPx = Math.floor(standardPx / 2);
  }

  // Feature 3 : Surfaces ralentissantes (Marais, Eau profonde, Gravats, Toiles d'araignée)
  // Réduction automatique de 50% de la vitesse quand le pion démarre ou traverse la zone
  let isSlowed = false;
  const pathToCheck = Array.isArray(checkPath) && checkPath.length > 0
    ? checkPath
    : [{ x: token.x, y: token.y }];

  if (isPathCrossingDifficultTerrain(pathToCheck, token)) {
    isSlowed = true;
    standardPx = Math.floor(standardPx * 0.5);
  }

  // Limite coupée par le MJ : les états bloquants gardent leur effet.
  if (!campaignSettings.speedLimit && standardPx > 0) standardPx = Infinity;

  return { standardPx, isSlowed };
}

/**
 * Dessine un badge informatif orné sur le canvas
 */
function drawMapBadge(ctx, x, y, text, tone = 'ink') {
  const scale = Math.min(1.8, Math.max(0.7, 1 / mapCamera.zoom));
  ctx.save();
  ctx.translate(x, y - (scale - 1) * 11);
  ctx.scale(scale, scale);
  ctx.setLineDash([]);
  ctx.font = MAP_THEME.font;
  const w = ctx.measureText(text).width + 14;
  ctx.fillStyle = tone === 'danger' ? MAP_THEME.danger : MAP_THEME.ink;
  ctx.fillRect(-w / 2, -11, w, 22);
  ctx.fillStyle = MAP_THEME.line;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(text, 0, 1);
  ctx.restore();
}

/** Contour de ce qui est à portée : cercle, carré ou octogone selon la règle de mesure. */
function traceReach(ctx, center, radius) {
  const outline = Grid.outline(radius, mapGrid().measure);
  if (outline) return tracePolygon(ctx, outline.map((p) => ({ x: center.x + p.x, y: center.y + p.y })));
  ctx.beginPath();
  ctx.arc(center.x, center.y, radius, 0, Math.PI * 2);
}

/**
 * Dessine le halo de portée de déplacement (au survol ou lors du glisser-déposer)
 */
function drawMovementHalo(ctx, token, isHover, isDrag, dragStart) {
  if (!token) return;
  const fullPath = isDrag && dragStart ? [dragStart, { x: token.x, y: token.y }] : [{ x: token.x, y: token.y }];
  const speed = getTokenSpeed(token, fullPath);
  ctx.save();

  if (isHover && !isDrag) {
    if (!Number.isFinite(speed.standardPx)) { ctx.restore(); return; }
    traceReach(ctx, token, speed.standardPx);
    ctx.fillStyle = 'rgba(255, 255, 255, 0.12)';
    ctx.fill();
    ctx.strokeStyle = MAP_THEME.line;
    ctx.lineWidth = 2;
    ctx.setLineDash([8, 6]);
    ctx.stroke();
    ctx.setLineDash([]);
    drawMapBadge(ctx, token.x, token.y - speed.standardPx - 15, tr`${formatDistance(speed.standardPx)}, ${speed.standardPx / Grid.CELL} cases`);
  } else if (isDrag && dragStart) {
    const tokenRadius = (token.size || 40) / 2;

    // 1. Cercle fantôme de départ
    ctx.beginPath();
    ctx.arc(dragStart.x, dragStart.y, tokenRadius, 0, Math.PI * 2);
    ctx.strokeStyle = MAP_THEME.line;
    ctx.lineWidth = 2;
    ctx.setLineDash([4, 4]);
    ctx.stroke();
    ctx.setLineDash([]);

    // 2. Périmètre de déplacement autorisé (Zone Bleue délimitée)
    if (Number.isFinite(speed.standardPx)) {
      traceReach(ctx, dragStart, speed.standardPx);
      ctx.fillStyle = 'rgba(255, 255, 255, 0.16)';
      ctx.fill();
      ctx.strokeStyle = MAP_THEME.line;
      ctx.lineWidth = 2;
      ctx.setLineDash([6, 5]);
      ctx.stroke();
      ctx.setLineDash([]);
    }

    // 3. Tracé du Chemin direct de déplacement
    const p1 = dragStart;
    const p2 = tokenLanding(token, dragStart, token.x, token.y, dragFree);
    const segDist = Math.hypot(p2.x - p1.x, p2.y - p1.y);
    let anyCollision = false;
    let blockingWall = null;

    if (segDist >= 1) {
      // Détection d'obstacle (mur ou gouffre) sur ce déplacement
      const col = dragIgnoresWalls ? { collided: false } : checkWallCollision(p1.x, p1.y, p2.x, p2.y, tokenRadius);
      if (col.collided) {
        anyCollision = true;
        blockingWall = col.wall;
      }

      // Couleur de trajectoire contextuelle
      let segColor = MAP_THEME.line;
      let segWidth = 2.5;
      if (col.collided) {
        segColor = MAP_THEME.danger; // Alerte collision rouge vive
        segWidth = 3.5;
      }

      // Ligne pointillée
      ctx.beginPath();
      ctx.moveTo(p1.x, p1.y);
      ctx.lineTo(p2.x, p2.y);
      ctx.strokeStyle = segColor;
      ctx.lineWidth = segWidth;
      ctx.setLineDash([7, 5]);
      if (col.collided) {
      }
      ctx.stroke();
      ctx.setLineDash([]);

      // Graduations tactiques case par case (1 case = 50 px)
      if (segDist >= 25) {
        const ux = (p2.x - p1.x) / segDist;
        const uy = (p2.y - p1.y) / segDist;
        const nx = -uy;
        const ny = ux;

        for (let d = 50; d < segDist; d += 50) {
          const tx = p1.x + ux * d;
          const ty = p1.y + uy * d;
          ctx.beginPath();
          ctx.moveTo(tx - nx * 6, ty - ny * 6);
          ctx.lineTo(tx + nx * 6, ty + ny * 6);
          ctx.strokeStyle = col.collided ? MAP_THEME.danger : MAP_THEME.line;
          ctx.lineWidth = 1.5;
          ctx.stroke();
        }
      }
    }

    // C. Silhouette du Pion Fantôme (Ghost Token) au point de destination
    ctx.save();
    ctx.beginPath();
    ctx.arc(p2.x, p2.y, tokenRadius + 2, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(255, 255, 255, 0.2)';
    ctx.fill();
    ctx.strokeStyle = anyCollision ? MAP_THEME.danger : MAP_THEME.line;
    ctx.lineWidth = 2;
    ctx.setLineDash([4, 4]);
    ctx.stroke();
    ctx.restore();

    // D. Badge récapitulatif global au-dessus du point d'arrivée
    const travelled = mapDistance(p1, p2);
    let label = Number.isFinite(speed.standardPx) ? tr`${formatDistance(travelled)} sur ${formatDistance(speed.standardPx)}` : formatDistance(travelled);
    if (anyCollision) {
      const isChasm = blockingWall?.wallType === 'chasm';
      label = isChasm ? tr('Gouffre infranchissable') : blockingWall?.wallType === 'low' ? tr('Obstacle bas') : tr('Passage bloqué');
    } else if (travelled >= speed.standardPx - 1) {
      label += tr(', déplacement maximal');
    } else if (speed.isSlowed) {
      label += tr(', ralenti');
    }
    drawMapBadge(ctx, token.x, token.y - tokenRadius - 24, label, anyCollision ? 'danger' : 'ink');
  }

  ctx.restore();
}

/**
 * Dessine la réglette de mesure avec graduations et portée numérique
 */
function drawMeasureLine(ctx, startX, startY, endX, endY, isRemote = false, senderName = '') {
  const distPx = Math.hypot(endX - startX, endY - startY);
  if (distPx < 3) return;

  const measured = mapDistance({ x: startX, y: startY }, { x: endX, y: endY });
  const ux = (endX - startX) / distPx;
  const uy = (endY - startY) / distPx;

  ctx.save();
  [[7, MAP_THEME.ink], [3, MAP_THEME.line]].forEach(([width, color]) => {
    ctx.lineWidth = width;
    ctx.strokeStyle = color;
    ctx.beginPath();
    ctx.moveTo(startX, startY);
    ctx.lineTo(endX, endY);
    // Une graduation par case, plus longue toutes les cinq cases
    for (let s = 0, n = 0; s <= distPx; s += 50, n++) {
      const tick = n % 5 === 0 ? 12 : 6;
      const px = startX + ux * s;
      const py = startY + uy * s;
      ctx.moveTo(px + uy * tick, py - ux * tick);
      ctx.lineTo(px - uy * tick, py + ux * tick);
    }
    ctx.stroke();
  });
  ctx.restore();

  const author = isRemote && senderName ? tr`${senderName} : ` : '';
  drawMapBadge(ctx, (startX + endX) / 2, (startY + endY) / 2 - 28, tr`${author}${formatDistance(measured)}, ${(measured / Grid.CELL).toFixed(1)} cases`);
}

/**
 * Vérifie si un pion est dans un cercle AoE
 */
function isTokenInCircle(token, cx, cy, radius) {
  const tokenRadius = (token.size || 40) / 2;
  const dist = Math.hypot(token.x - cx, token.y - cy);
  return dist <= radius + tokenRadius;
}

/**
 * Vérifie si un pion est dans un cône AoE (angle standard de 53°)
 */
function isTokenInCone(token, ox, oy, tx, ty) {
  const length = Math.hypot(tx - ox, ty - oy);
  if (length < 5) return false;
  const tokenRadius = (token.size || 40) / 2;
  const dist = Math.hypot(token.x - ox, token.y - oy);
  if (dist > length + tokenRadius) return false;
  if (dist <= tokenRadius) return true;

  const halfSpread = 0.4636; // 26.565°
  const aimAngle = Math.atan2(ty - oy, tx - ox);
  const tokenAngle = Math.atan2(token.y - oy, token.x - ox);

  let diff = Math.abs(aimAngle - tokenAngle);
  while (diff > Math.PI) diff = Math.abs(diff - Math.PI * 2);

  const angleMargin = Math.asin(Math.min(1, tokenRadius / dist));
  return diff <= halfSpread + angleMargin;
}

/**
 * Vérifie si un pion est dans une ligne AoE
 */
function isTokenInBeam(token, x1, y1, x2, y2, beamWidth = 50) {
  const tokenRadius = (token.size || 40) / 2;
  const halfW = beamWidth / 2;
  const dx = x2 - x1;
  const dy = y2 - y1;
  const lenSq = dx * dx + dy * dy;
  if (lenSq < 1) return Math.hypot(token.x - x1, token.y - y1) <= halfW + tokenRadius;

  const t = Math.max(0, Math.min(1, ((token.x - x1) * dx + (token.y - y1) * dy) / lenSq));
  const projX = x1 + t * dx;
  const projY = y1 + t * dy;
  const dist = Math.hypot(token.x - projX, token.y - projY);

  return dist <= halfW + tokenRadius;
}

/**
 * Dessine un réticule de ciblage animé sur un pion pris dans une zone de sortilège
 */
function drawAoETargetReticle(ctx, token) {
  const radius = (token.size || 40) / 2;
  ctx.save();
  ctx.beginPath();
  ctx.arc(token.x, token.y, radius + 6, 0, Math.PI * 2);
  ctx.lineWidth = 7;
  ctx.strokeStyle = MAP_THEME.line;
  ctx.stroke();
  ctx.lineWidth = 4;
  ctx.strokeStyle = MAP_THEME.danger;
  ctx.stroke();
  ctx.restore();
}

/**
 * Dessine un gabarit de sortilège de zone (AoE) avec détection et marquage des cibles
 */
function drawAoETemplate(ctx, type, startX, startY, endX, endY, isRemote = false, senderName = '') {
  const distPx = Math.hypot(endX - startX, endY - startY);
  if (distPx < 5) return;

  const angle = Math.atan2(endY - startY, endX - startX);
  const beamWidth = 50; // une case
  const shapes = {
    'aoe-circle': {
      label: tr('Rayon'), x: startX, y: startY - distPx - 18,
      hits: (t) => isTokenInCircle(t, startX, startY, distPx),
      path: () => ctx.arc(startX, startY, distPx, 0, Math.PI * 2)
    },
    'aoe-cone': {
      label: tr('Cône'), x: endX, y: endY - 24,
      hits: (t) => isTokenInCone(t, startX, startY, endX, endY),
      path: () => { ctx.moveTo(startX, startY); ctx.arc(startX, startY, distPx, angle - 0.4636, angle + 0.4636); ctx.closePath(); }
    },
    'aoe-line': {
      label: tr('Ligne'), x: (startX + endX) / 2, y: (startY + endY) / 2 - 44,
      hits: (t) => isTokenInBeam(t, startX, startY, endX, endY, beamWidth),
      path: () => {
        const nx = -Math.sin(angle) * beamWidth / 2;
        const ny = Math.cos(angle) * beamWidth / 2;
        ctx.moveTo(startX + nx, startY + ny);
        ctx.lineTo(endX + nx, endY + ny);
        ctx.lineTo(endX - nx, endY - ny);
        ctx.lineTo(startX - nx, startY - ny);
        ctx.closePath();
      }
    }
  };
  const shape = shapes[type];
  if (!shape) return;

  ctx.save();
  ctx.beginPath();
  shape.path();
  ctx.fillStyle = 'rgba(179, 40, 45, 0.32)';
  ctx.fill();
  ctx.lineWidth = 6;
  ctx.strokeStyle = MAP_THEME.line;
  ctx.stroke();
  ctx.lineWidth = 3;
  ctx.strokeStyle = MAP_THEME.danger;
  ctx.stroke();
  ctx.restore();

  const targets = (tacticalMapState.tokens || []).filter((t) => isTokenVisibleToCurrentClient(t) && shape.hits(t));
  targets.forEach((token) => drawAoETargetReticle(ctx, token));

  const author = isRemote && senderName ? tr`${senderName} : ` : '';
  const count = targets.length ? tr`, ${targets.length} cible${targets.length > 1 ? 's' : ''}` : '';
  drawMapBadge(ctx, shape.x, shape.y, `${author}${shape.label} ${formatDistance(distPx)}${count}`, targets.length ? 'danger' : 'ink');
}

/**
 * Dessine un pion individuel sur le Canvas
 */
function drawToken(ctx, real, isHovered, isDragged) {
  const token = window.shapedToken(real);
  const radius = (token.size || 40) / 2;
  const isMonster = token.type === 'monster';
  const baseColor = token.color || (isMonster ? MAP_THEME.danger : MAP_THEME.ground);

  ctx.save();
  // Un pion invisible n'est transmis qu'au MJ et à son propriétaire
  if (hasTokenCondition(token, 'invisible')) ctx.globalAlpha = 0.45;
  ctx.globalAlpha *= window.revealOf(token.id);

  // Tour actif : large anneau moutarde
  const isCurrentTurn = isTurnOfToken(tacticalMapState.currentTurn, token);
  if (isCurrentTurn) {
    ctx.save();
    window.poseToken(ctx, token); // l'anneau suit le pion qui s'élance
    ctx.beginPath();
    ctx.arc(token.x, token.y, radius + 9, 0, Math.PI * 2);
    ctx.fillStyle = MAP_THEME.gm;
    ctx.strokeStyle = MAP_THEME.ink;
    ctx.lineWidth = 2;
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  }

  // Pion que les flèches déplacent, tant que la carte a le clavier
  if (document.activeElement === mapCanvas && keyboardToken()?.id === token.id) {
    ctx.beginPath();
    ctx.arc(token.x, token.y, radius + 14, 0, Math.PI * 2);
    ctx.lineWidth = 3;
    ctx.strokeStyle = MAP_THEME.line;
    ctx.setLineDash([10, 6]);
    ctx.stroke();
    ctx.setLineDash([]);
  }

  ctx.save();
  window.poseToken(ctx, token);
  // Socle : liseré blanc pour les héros, encre pour les monstres
  ctx.beginPath();
  ctx.arc(token.x, token.y, radius, 0, Math.PI * 2);
  ctx.fillStyle = baseColor;
  ctx.fill();
  ctx.lineWidth = isDragged || isHovered ? 7 : 5;
  ctx.strokeStyle = MAP_THEME.ink;
  ctx.stroke();
  ctx.lineWidth = isDragged || isHovered ? 4 : 2.5;
  ctx.strokeStyle = isMonster && !isHovered && !isDragged ? MAP_THEME.ink : MAP_THEME.line;
  ctx.stroke();

  // Portrait, pictogramme ou initiale
  let portrait = token.imageUrl && propImageCache.get(token.imageUrl);
  if (token.imageUrl && !portrait) {
    portrait = new Image();
    portrait.onload = requestMapRender;
    portrait.src = token.imageUrl;
    propImageCache.set(token.imageUrl, portrait);
  }
  if (portrait?.complete && portrait.naturalWidth > 0) {
    ctx.save();
    ctx.beginPath();
    ctx.arc(token.x, token.y, Math.max(2, radius - 2), 0, Math.PI * 2);
    ctx.clip();
    ctx.drawImage(portrait, token.x - radius, token.y - radius, radius * 2, radius * 2);
    ctx.restore();
  } else {
    const color = readableOn(baseColor);
    const hero = isMonster ? null : Array.from(charactersCache.values()).find((c) => c.slot === token.slot);
    const icon = token.icon || hero?.classIcon || hero?.raceIcon || (token.name ? token.name[0].toUpperCase() : '?');
    if (!Icons.draw(ctx, icon, token.x, token.y, radius * 1.35, color)) {
      ctx.fillStyle = color;
      ctx.font = `600 ${Math.round(radius)}px "Hanken Grotesk", sans-serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(icon, token.x, token.y + 1);
    }
  }

  window.shadeToken(ctx, token, radius);
  ctx.restore();
  window.drawTokenLife(ctx, token, radius);

  // États : pastilles autour du socle, avec le nombre de tours restants
  const conditions = getTokenConditions(token).filter((c) => c && c.id !== 'invisible').slice(0, 7);
  conditions.forEach((cond, index) => {
    const angle = -Math.PI * 0.85 + index * 0.62;
    const bx = token.x + Math.cos(angle) * (radius + 5);
    const by = token.y + Math.sin(angle) * (radius + 5);
    ctx.beginPath();
    ctx.arc(bx, by, 10, 0, Math.PI * 2);
    // Un état personnalisé porte la couleur choisie par le MJ
    const fill = CONDITION_ICONS[cond.id] ? MAP_THEME.line : cond.color || MAP_THEME.line;
    const ink = fill === MAP_THEME.line ? MAP_THEME.ink : readableOn(fill);
    ctx.fillStyle = fill;
    ctx.strokeStyle = MAP_THEME.ink;
    ctx.lineWidth = 1.5;
    ctx.fill();
    ctx.stroke();
    if (!Icons.draw(ctx, conditionIcon(cond), bx, by, 14, ink)) {
      ctx.fillStyle = ink;
      ctx.font = '700 12px "Hanken Grotesk", sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText([...conditionIcon(cond)].slice(0, 2).join(''), bx, by + 1);
    }
    if (typeof cond.duration === 'number' && cond.duration > 0) {
      ctx.fillStyle = MAP_THEME.ink;
      ctx.fillRect(bx + 3, by + 3, 11, 11);
      ctx.fillStyle = MAP_THEME.line;
      ctx.font = '700 9px "Hanken Grotesk", sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(`${cond.duration}`, bx + 8.5, by + 9);
    }
  });

  if (token.hasTorch) {
    const tx = token.x + radius * 0.85;
    const ty = token.y + radius * 0.6;
    ctx.beginPath();
    ctx.arc(tx, ty, 11, 0, Math.PI * 2);
    ctx.fillStyle = MAP_THEME.ink;
    ctx.fill();
    Icons.draw(ctx, 'torch', tx, ty, 16, MAP_THEME.line);
  }
  // Concentration, page du journal liée, et pour le MJ pion réservé à certains joueurs ou déguisé
  const badges = [isConcentrating(real) && 'orb', window.hasPages?.(token.id) && 'book', (real.visibleTo || real.form?.secret) && 'mask'].filter(Boolean);
  badges.forEach((icon, index) => {
    const bx = token.x + radius * 0.85, by = token.y + radius * 0.6 - index * 22;
    ctx.beginPath();
    ctx.arc(bx, by, 11, 0, Math.PI * 2);
    ctx.fillStyle = MAP_THEME.ink;
    ctx.fill();
    Icons.draw(ctx, icon, bx, by, 14, MAP_THEME.line);
  });
  if (token.locked) {
    const lx = token.x - radius * 0.85;
    const ly = token.y + radius * 0.6;
    ctx.beginPath();
    ctx.arc(lx, ly, 11, 0, Math.PI * 2);
    ctx.fillStyle = MAP_THEME.ink;
    ctx.fill();
    Icons.draw(ctx, 'lock', lx, ly, 14, MAP_THEME.line);
  }

  const scale = Math.min(1.8, Math.max(0.7, 1 / mapCamera.zoom));
  const vitals = vitalsOf(token);
  const hasHpBar = campaignSettings.hpBars && vitals.maxHp > 0 && typeof vitals.hp === 'number';
  const label = token.name || (isMonster ? tr('Monstre') : tr('Joueur'));
  ctx.font = MAP_THEME.font;
  const box = { x: token.x, y: token.y + radius + (isCurrentTurn ? 14 : 8) + 11 * scale, w: (ctx.measureText(label).width + 14) * scale, h: (hasHpBar ? 30 : 22) * scale };
  const overlap = (o) => Math.abs(o.x - box.x) < (o.w + box.w) / 2 && Math.abs(o.y - box.y) < box.h;
  for (let hit = tokenLabelBoxes.find(overlap); hit; hit = tokenLabelBoxes.find(overlap)) box.y = hit.y + box.h + 1;
  tokenLabelBoxes.push(box);
  drawMapBadge(ctx, box.x, box.y + (scale - 1) * 11, label);
  if (hasHpBar) {
    // Jauge de PV collée sous le nom, aux couleurs de celles du panneau
    const left = box.x - box.w / 2;
    const top = box.y + 11 * scale;
    ctx.fillStyle = MAP_THEME.ink;
    ctx.fillRect(left, top, box.w, 8 * scale);
    ctx.fillStyle = MAP_THEME.line;
    ctx.fillRect(left + scale, top + scale, box.w - 2 * scale, 6 * scale);
    ctx.fillStyle = MAP_THEME.danger;
    ctx.fillRect(left + scale, top + scale, (box.w - 2 * scale) * Math.max(0, Math.min(1, vitals.hp / vitals.maxHp)), 6 * scale);
  }
  ctx.restore();
}

/**
 * Teste si trois points forment un virage dans le sens trigonométrique
 */
function ccw(ax, ay, bx, by, cx, cy) {
  return (cy - ay) * (bx - ax) > (by - ay) * (cx - ax);
}

/**
 * Teste si deux segments de droite (x1, y1)-(x2, y2) et (x3, y3)-(x4, y4) se coupent
 */
function doSegmentsIntersect(x1, y1, x2, y2, x3, y3, x4, y4) {
  return (
    ccw(x1, y1, x3, y3, x4, y4) !== ccw(x2, y2, x3, y3, x4, y4) &&
    ccw(x1, y1, x2, y2, x3, y3) !== ccw(x1, y1, x2, y2, x4, y4)
  );
}

/**
 * Calcule la distance orthogonale euclidienne entre un point et un segment
 */
function distToSegment(px, py, x1, y1, x2, y2) {
  const dx = x2 - x1;
  const dy = y2 - y1;
  const l2 = dx * dx + dy * dy;
  if (l2 === 0) return Math.hypot(px - x1, py - y1);
  let t = ((px - x1) * dx + (py - y1) * dy) / l2;
  t = Math.max(0, Math.min(1, t));
  return Math.hypot(px - (x1 + t * dx), py - (y1 + t * dy));
}

/**
 * Vérifie si une trajectoire de pion entre (fromX, fromY) et (toX, toY) heurte un mur
 * Bloque à la fois le franchissement direct et la pénétration du rayon du pion
 */
function checkWallCollision(fromX, fromY, toX, toY, tokenRadius = 20) {
  const walls = tacticalMapState.walls || [];
  if (!walls.length) return { collided: false };

  const minClearance = Math.max(8, tokenRadius * 0.7);

  for (let i = 0; i < walls.length; i++) {
    const w = walls[i];
    if (w.blocksMovement === false) continue;

    // 1. Intersection géométrique de trajectoire
    if (doSegmentsIntersect(fromX, fromY, toX, toY, w.x1, w.y1, w.x2, w.y2)) {
      return { collided: true, wall: w };
    }

    // 2. Collision par proximité (rayon du pion touchant le mur à l'arrivée)
    const distDest = distToSegment(toX, toY, w.x1, w.y1, w.x2, w.y2);
    if (distDest < minClearance) {
      return { collided: true, wall: w };
    }
  }

  return { collided: false };
}

/**
 * Recherche une extrémité de mur existante pour l'aimantation magnétique (snap)
 */
function findSnapEndpoint(x, y, free = false) {
  const threshold = 18;
  const walls = tacticalMapState.walls || [];
  let best = null;
  let minDist = threshold;

  for (let i = 0; i < walls.length; i++) {
    const w = walls[i];
    const d1 = Math.hypot(x - w.x1, y - w.y1);
    if (d1 < minDist) {
      minDist = d1;
      best = { x: w.x1, y: w.y1 };
    }
    const d2 = Math.hypot(x - w.x2, y - w.y2);
    if (d2 < minDist) {
      minDist = d2;
      best = { x: w.x2, y: w.y2 };
    }
  }

  if (best) {
    return { x: best.x, y: best.y, snapped: true };
  }
  if (mapGrid().snap && !free) return { ...Grid.snapCorner({ x, y }), snapped: true };
  return { x: Math.round(x), y: Math.round(y), snapped: false };
}

/**
 * Trouve le mur le plus proche d'un point (pour la sélection / démolition)
 */
function findWallAtPoint(x, y, threshold = 14) {
  const walls = tacticalMapState.walls || [];
  let closest = null;
  let minDist = threshold;

  for (let i = 0; i < walls.length; i++) {
    const w = walls[i];
    const d = distToSegment(x, y, w.x1, w.y1, w.x2, w.y2);
    if (d < minDist) {
      minDist = d;
      closest = w;
    }
  }

  return closest;
}

/**
 * Trouve la source de lumière fixe la plus proche d'un point (pour la détection / suppression par le MJ)
 */
function findLightAtPoint(x, y, threshold = 22) {
  const lights = tacticalMapState.lights || [];
  let closest = null;
  let minDist = threshold;
  for (let i = 0; i < lights.length; i++) {
    const l = lights[i];
    const d = Math.hypot(x - l.x, y - l.y);
    if (d < minDist) {
      minDist = d;
      closest = l;
    }
  }
  return closest;
}

/**
 * Dessine l'ensemble des murs du donjon sur le canvas
 */
function drawWalls(ctx, walls, isGM) {
  if (!walls || !walls.length) return;

  const segment = (w, width, color, dash = []) => {
    ctx.beginPath();
    ctx.moveTo(w.x1, w.y1);
    ctx.lineTo(w.x2, w.y2);
    ctx.lineWidth = width;
    ctx.strokeStyle = color;
    ctx.setLineDash(dash);
    ctx.stroke();
    ctx.setLineDash([]);
  };

  const isWindow = (w) => w.wallType === 'window';
  const isLow = (w) => w.wallType === 'low';
  const isChasm = (w) => w.wallType !== 'door' && !isWindow(w) && !isLow(w) && (w.wallType === 'chasm' || w.blocksLight === false);
  const isHovered = (w) => Boolean(hoveredWall && hoveredWall.id === w.id);
  // Murs déjà peints sur l'image : tracé fin pour le MJ, rien pour les joueurs. Les portes restent visibles.
  const discreet = tacticalMapState.showWalls === false;
  if (discreet && !isGM) walls = walls.filter((w) => w.wallType === 'door');
  const thick = discreet ? 0.5 : 1;
  const solid = walls.filter((w) => w.wallType !== 'door' && !isWindow(w) && !isChasm(w) && !isLow(w));

  ctx.save();
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  // Gouffres : bord à l'encre et hachures, comme sur un relevé de falaise
  walls.filter(isChasm).forEach((w) => {
    const color = isHovered(w) ? MAP_THEME.danger : MAP_THEME.ink;
    const len = Math.hypot(w.x2 - w.x1, w.y2 - w.y1) || 1;
    const ux = (w.x2 - w.x1) / len;
    const uy = (w.y2 - w.y1) / len;
    segment(w, 9, MAP_THEME.line);
    segment(w, 5, color);
    for (let d = 6, i = 0; d < len; d += 11, i++) {
      const reach = i % 2 ? 13 : 22;
      const px = w.x1 + ux * d;
      const py = w.y1 + uy * d;
      ctx.beginPath();
      ctx.moveTo(px, py);
      ctx.lineTo(px - uy * reach, py + ux * reach);
      ctx.lineWidth = 3;
      ctx.strokeStyle = color;
      ctx.stroke();
    }
  });

  // Obstacles bas (table, tombe, eau) : tirets fins pour le MJ, le meuble est déjà dessiné sur le fond
  if (isGM) walls.filter(isLow).forEach((w) => {
    segment(w, 5 * thick, MAP_THEME.line);
    segment(w, 3 * thick, isHovered(w) ? MAP_THEME.danger : MAP_THEME.ink, [8, 6]);
  });

  // Murs : tous les contours d'abord, pour que les angles se rejoignent sans couture
  solid.forEach((w) => segment(w, 12 * thick, MAP_THEME.ink));
  solid.forEach((w) => segment(w, 7 * thick, isHovered(w) ? MAP_THEME.danger : MAP_THEME.line));

  // Fenêtres : double trait, comme sur un plan d'architecte
  walls.filter(isWindow).forEach((w) => {
    segment(w, 14 * thick, MAP_THEME.ink);
    segment(w, 9 * thick, isHovered(w) ? MAP_THEME.danger : MAP_THEME.line);
    segment(w, 3 * thick, MAP_THEME.ink);
  });

  walls.filter((w) => w.wallType === 'door').forEach((w) => {
    const hovered = isHovered(w);
    const isOpen = Boolean(w.isOpen);
    const isLocked = Boolean(w.isLocked);
    const len = Math.hypot(w.x2 - w.x1, w.y2 - w.y1);
    const midX = (w.x1 + w.x2) / 2;
    const midY = (w.y1 + w.y2) / 2;

    ctx.save();
    ctx.translate(w.x1, w.y1);
    ctx.rotate(Math.atan2(w.y2 - w.y1, w.x2 - w.x1));
    ctx.strokeStyle = MAP_THEME.ink;
    ctx.fillStyle = hovered ? MAP_THEME.danger : (isLocked && !isOpen ? MAP_THEME.ink : MAP_THEME.line);
    ctx.lineWidth = 3;
    // Le battant tourne jusqu'à sa nouvelle place ; la porte, elle, a déjà changé.
    const swing = window.doorSwing(w);
    if (swing > 0) {
      const leaf = Math.min(len * 0.9, 48);
      ctx.save();
      ctx.strokeStyle = MAP_THEME.line;
      ctx.lineWidth = 2;
      ctx.setLineDash([4, 5]);
      ctx.beginPath();
      ctx.arc(0, 0, leaf, 0, Math.PI * 0.42);
      ctx.stroke();
      ctx.restore();
      ctx.rotate(Math.PI * 0.42 * swing);
      ctx.beginPath();
      ctx.rect(0, -5, leaf, 10);
      ctx.fill();
      ctx.stroke();
    } else {
      if (isLocked) { ctx.lineWidth = 7; ctx.strokeStyle = MAP_THEME.line; ctx.strokeRect(0, -8, len, 16); ctx.strokeStyle = MAP_THEME.ink; ctx.lineWidth = 3; }
      ctx.beginPath();
      ctx.rect(0, -8, len, 16);
      ctx.fill();
      ctx.stroke();
      if (isLocked) {
        ctx.beginPath();
        ctx.arc(len / 2, 0, 4, 0, Math.PI * 2);
        ctx.fillStyle = MAP_THEME.line;
        ctx.fill();
      }
    }
    ctx.restore();

    if (hovered) {
      const state = isOpen ? tr('Porte ouverte') : isLocked ? tr('Porte verrouillée') : tr('Porte fermée');
      const help = isGM
        ? tr`. Clic : ${isOpen ? tr('fermer') : tr('ouvrir')}. Clic droit : serrure`
        : (isLocked && !isOpen ? (w.canPick ? tr('. Clic : crocheter') : '') : tr`. Clic : ${isOpen ? tr('fermer') : tr('ouvrir')}`);
      drawMapBadge(ctx, midX, midY - 26, state + help);
    }
  });

  // Point d'impact lors d'une collision
  if (wallCollisionActive && Date.now() - wallCollisionActive.time < 500) {
    const { x, y } = wallCollisionActive;
    ctx.beginPath();
    ctx.moveTo(x - 9, y - 9);
    ctx.lineTo(x + 9, y + 9);
    ctx.moveTo(x + 9, y - 9);
    ctx.lineTo(x - 9, y + 9);
    ctx.lineWidth = 9;
    ctx.strokeStyle = MAP_THEME.line;
    ctx.stroke();
    ctx.lineWidth = 5;
    ctx.strokeStyle = MAP_THEME.danger;
    ctx.stroke();
    drawMapBadge(ctx, x, y - 26, wallCollisionActive.isDoor ? tr('Porte fermée') : (wallCollisionActive.isLow ? tr('Obstacle bas') : wallCollisionActive.isChasm ? tr('Gouffre') : tr('Mur')), 'danger');
  }

  ctx.restore();
}

/**
 * Dessine les sources de lumière fixes (braseros, feux de camp...) posées par le MJ
 */
function drawLights(ctx, lights) {
  if (!lights || !lights.length) return;

  lights.forEach((l) => {
    const off = l.enabled === false;
    if (off && CURRENT_ROLE !== 'mj') return;
    ctx.save();
    if (off) ctx.globalAlpha = 0.45; // éteinte : le MJ la voit encore, pour la rallumer
    ctx.beginPath();
    ctx.arc(l.x, l.y, off ? 0 : l.radius || 400, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(255, 255, 255, 0.07)';
    ctx.fill();
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.5)';
    ctx.lineWidth = 1.5;
    ctx.setLineDash([3, 7]);
    ctx.stroke();
    ctx.setLineDash([]);

    ctx.beginPath();
    ctx.arc(l.x, l.y, 17, 0, Math.PI * 2);
    ctx.fillStyle = MAP_THEME.line;
    ctx.strokeStyle = MAP_THEME.ink;
    ctx.lineWidth = 2.5;
    ctx.fill();
    ctx.stroke();
    Icons.draw(ctx, 'brazier', l.x, l.y, 24, MAP_THEME.ink);
    ctx.restore();
  });
}

/**
 * Dessine les surfaces ralentissantes et zones de danger permanent sur la Battlemap (Feature 3)
 */
function drawZones(ctx, zones) {
  if (!Array.isArray(zones) || zones.length === 0) return;

  zones.forEach((z) => {
    const isHazard = z.type === 'hazard';
    const style = ZONE_STYLES[z.subType] || ZONE_STYLES.swamp;
    const isHovered = hoveredZone && hoveredZone.id === z.id;
    const isCircle = z.shape === 'circle';
    const minX = isCircle ? z.x - (z.r || 50) : Math.min(z.x, z.x + (z.w || 100));
    const minY = isCircle ? z.y - (z.r || 50) : Math.min(z.y, z.y + (z.h || 100));
    const w = isCircle ? (z.r || 50) * 2 : Math.abs(z.w || 100);
    const h = isCircle ? (z.r || 50) * 2 : Math.abs(z.h || 100);

    ctx.save();
    ctx.beginPath();
    if (isCircle) ctx.arc(z.x, z.y, z.r || 50, 0, Math.PI * 2);
    else ctx.rect(minX, minY, w, h);
    ctx.fillStyle = style.fill;
    ctx.fill();
    ctx.lineWidth = isHovered ? 5 : 3;
    ctx.strokeStyle = style.line;
    ctx.setLineDash(isHazard ? [] : [9, 6]);
    ctx.stroke();
    ctx.setLineDash([]);

    // Semis de pictogrammes, comme les symboles de terrain d'un plan imprimé
    ctx.clip();
    for (let row = 0, py = minY + 28; py < minY + h; py += 56, row++) {
      for (let px = minX + (row % 2 ? 56 : 28); px < minX + w; px += 56) {
        Icons.draw(ctx, style.icon, px, py, 24, style.line);
      }
    }
    ctx.restore();

    if (isHovered || z.trigger) drawMapBadge(ctx, minX + w / 2, minY + h / 2, tr.given(z.name) || style.name, isHazard ? 'danger' : 'ink');
  });
}

/**
 * Prévisualisation en direct lors du tracé d'une surface ou zone de danger par le MJ
 */
function drawZonePreview(ctx, state) {
  if (!state || !state.isDrawing) return;

  const minX = Math.min(state.startX, state.currentX);
  const minY = Math.min(state.startY, state.currentY);
  const w = Math.abs(state.currentX - state.startX);
  const h = Math.abs(state.currentY - state.startY);
  const style = ZONE_STYLES[state.subType] || ZONE_STYLES.swamp;

  ctx.save();
  ctx.fillStyle = style.fill;
  ctx.fillRect(minX, minY, w, h);
  ctx.strokeStyle = style.line;
  ctx.lineWidth = 3;
  ctx.setLineDash([9, 6]);
  ctx.strokeRect(minX, minY, w, h);
  ctx.restore();

  drawMapBadge(ctx, minX + w / 2, minY + h / 2, `${style.name}, ${formatDistance(w)} × ${formatDistance(h)}`);
}

/**
 * Dessine les pièges et découvertes dissimulées sur la Battlemap (Feature 4)
 * - Masqué totalement pour les joueurs tant qu'il n'est pas révélé ou déclenché
 * - Visible pour le MJ avec contour translucide et seuil de perception passive (DD)
 */
function drawTraps(ctx, traps, isGM) {
  if (!Array.isArray(traps) || traps.length === 0) return;

  traps.forEach((t) => {
    // Règle d'invisibilité stricte pour les joueurs
    if (!isGM && !t.revealed && !t.triggered) return;

    const r = t.r || 25;
    const isSecretPassage = t.subType === 'secret_passage';
    const isHidden = !t.triggered && !t.disarmed && !t.revealed;
    const color = isSecretPassage || t.disarmed ? MAP_THEME.ink : MAP_THEME.danger;
    const isHovered = hoveredTrap && hoveredTrap.id === t.id;

    ctx.save();
    ctx.globalAlpha *= window.revealOf(`trap:${t.id}`);
    ctx.beginPath();
    ctx.arc(t.x, t.y, r, 0, Math.PI * 2);
    ctx.fillStyle = t.triggered ? color : (isHidden ? 'rgba(255, 255, 255, 0.65)' : MAP_THEME.line);
    ctx.fill();
    ctx.strokeStyle = color;
    ctx.lineWidth = 3;
    ctx.setLineDash(isHidden ? [6, 5] : []);
    ctx.stroke();
    ctx.setLineDash([]);
    Icons.draw(ctx, TRAP_ICONS[t.subType] || 'trap', t.x, t.y, r * 1.3, t.triggered ? MAP_THEME.line : color);
    if (t.disarmed) {
      ctx.beginPath();
      ctx.moveTo(t.x - r * 0.7, t.y + r * 0.7);
      ctx.lineTo(t.x + r * 0.7, t.y - r * 0.7);
      ctx.lineWidth = 4;
      ctx.stroke();
    }
    ctx.restore();

    const state = t.triggered ? tr('déclenché') : t.disarmed ? tr('désamorcé') : isHidden ? tr`caché, DD ${t.dc}` : t.dc == null ? tr('révélé') : tr`DD ${t.dc}`;
    if (isHovered || !isHidden) drawMapBadge(ctx, t.x, t.y - r - 14, `${tr.given(t.name)}, ${state}`, t.triggered ? 'danger' : 'ink');
  });
}

/**
 * Dessine les téléporteurs et points de transition de scène (Feature 6)
 */
function drawTeleporters(ctx, teleporters, isGM) {
  if (!Array.isArray(teleporters) || teleporters.length === 0) return;

  teleporters.forEach((tp) => {
    const r = tp.r || 30;
    const isHovered = hoveredTeleport && hoveredTeleport.id === tp.id;
    const type = tp.type || 'stairs_down';

    ctx.save();
    ctx.fillStyle = MAP_THEME.line;
    ctx.strokeStyle = MAP_THEME.ink;
    ctx.lineWidth = isHovered ? 5 : 3;
    ctx.fillRect(tp.x - r, tp.y - r, r * 2, r * 2);
    ctx.strokeRect(tp.x - r, tp.y - r, r * 2, r * 2);
    if (type === 'portal' || type === 'ladder') {
      Icons.draw(ctx, type, tp.x, tp.y, r * 1.5, MAP_THEME.ink);
    } else {
      // Escalier de plan : les marches se resserrent vers le bas
      ctx.lineWidth = 3;
      for (let i = 0; i < 6; i++) {
        const half = (r - 6) * (1 - i * 0.14);
        const y = tp.y + (type === 'stairs_up' ? 1 : -1) * (r - 8 - i * ((r * 2 - 16) / 5));
        ctx.beginPath();
        ctx.moveTo(tp.x - half, y);
        ctx.lineTo(tp.x + half, y);
        ctx.stroke();
      }
    }
    ctx.restore();

    drawMapBadge(ctx, tp.x, tp.y - r - 14, tr.given(tp.name) || tr('Passage'));
    if (isGM && isHovered && tp.targetSceneId) {
      drawMapBadge(ctx, tp.x, tp.y + r + 26, tr`Arrivée en ${tp.targetX ?? 500}, ${tp.targetY ?? 500}`);
    }
  });
}

/**
 * Recherche un téléporteur à proximité d'un point
 */
function findTeleporterAtPoint(x, y, maxDist = 35) {
  const teleporters = tacticalMapState.teleporters || [];
  for (const tp of teleporters) {
    const dist = Math.hypot(x - tp.x, y - tp.y);
    const radius = tp.r || 30;
    if (dist <= Math.max(radius, maxDist)) {
      return tp;
    }
  }
  return null;
}

/**
 * Rendu des Objets et Éléments interactifs "Bac à Sable" (Props)
 */
function drawProps(ctx, props, isGM) {
  if (!Array.isArray(props) || props.length === 0) return;

  props.forEach((prop) => {
    if (!prop || typeof prop.x !== 'number' || typeof prop.y !== 'number') return;

    const { x, y } = prop;
    const size = prop.size || 44;
    const half = size / 2;
    const isActive = (hoveredProp && hoveredProp.id === prop.id) || (draggedProp && draggedProp.id === prop.id);

    ctx.save();
    ctx.globalAlpha *= window.revealOf(`prop:${prop.id}`);
    if (isActive) {
      ctx.beginPath();
      ctx.arc(x, y, window.reachOfProp(prop), 0, Math.PI * 2);
      ctx.strokeStyle = MAP_THEME.line;
      ctx.lineWidth = 1.5;
      ctx.setLineDash([4, 6]);
      ctx.stroke();
      ctx.setLineDash([]);
    }

    // Meuble du plan : la carte le montre déjà, on n'ajoute que son état
    if (prop.look) {
      window.drawMechanism(ctx, prop, isActive);
      ctx.restore();
      if (isActive) drawMapBadge(ctx, x, y - (Math.max(prop.look.w, prop.look.h) * Grid.CELL) / 2 - 18, [tr.given(prop.name), window.mechanismState(prop)].filter(Boolean).join(', '));
      return;
    }

    // Les objets sont carrés, les pions sont ronds
    ctx.fillStyle = MAP_THEME.line;
    ctx.fillRect(x - half, y - half, size, size);

    let image = prop.imageUrl && propImageCache.get(prop.imageUrl);
    if (prop.imageUrl && !image) {
      image = new Image();
      image.onload = requestMapRender;
      image.src = prop.imageUrl;
      propImageCache.set(prop.imageUrl, image);
    }
    if (image?.complete && image.naturalWidth > 0) {
      ctx.drawImage(image, x - half, y - half, size, size);
    } else if (!Icons.draw(ctx, prop.icon || 'chest', x, y, size * 0.76, MAP_THEME.ink)) {
      ctx.fillStyle = MAP_THEME.ink;
      ctx.font = `600 ${Math.round(size * 0.42)}px "Hanken Grotesk", sans-serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(prop.icon, x, y);
    }

    ctx.strokeStyle = MAP_THEME.ink;
    ctx.lineWidth = isActive ? 5 : 3;
    ctx.strokeRect(x - half, y - half, size, size);

    // Document joint : plein s'il est révélé, contour s'il est encore secret
    if (prop.isDocRevealed || (isGM && prop.revealedDoc)) {
      ctx.beginPath();
      ctx.arc(x + half, y - half, 11, 0, Math.PI * 2);
      ctx.fillStyle = prop.isDocRevealed ? MAP_THEME.ink : MAP_THEME.line;
      ctx.lineWidth = 2;
      ctx.fill();
      ctx.stroke();
      Icons.draw(ctx, 'scroll', x + half, y - half, 14, prop.isDocRevealed ? MAP_THEME.line : MAP_THEME.ink);
    }
    ctx.restore();

    if (isActive) {
      drawMapBadge(ctx, x, y - half - 18, `${tr.given(prop.name) || tr('Objet')}${window.mechanismState(prop) ? `, ${window.mechanismState(prop)}` : ''}`);
    }
  });
}

/**
 * Recherche l'objet interactif présent à des coordonnées précises
 */
function findPropAtPoint(worldX, worldY, padding = 8) {
  const props = tacticalMapState.props || [];
  for (let i = props.length - 1; i >= 0; i--) {
    const p = props[i];
    const radius = (p.size || 44) / 2 + padding;
    if (Math.hypot(worldX - p.x, worldY - p.y) <= radius) {
      return p;
    }
  }
  return null;
}
