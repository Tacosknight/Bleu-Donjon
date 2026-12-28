'use strict';

// Vision et brouillard de la carte. Partage la portée globale d'app.js.

let lastExploredFrom = '';

/**
 * Calcule la portée de vision d'un pion en pixels (en fonction de la race / vision dans le noir / altérations)
 */
function getTokenVisionRadius(token) {
  if (!token) return 600;

  // Feature 5 : Aveuglé -> Réduit immédiatement le rayon de vision à 0 case (obscurité totale)
  if (hasTokenCondition(token, 'blinded')) {
    return 0;
  }

  if (typeof token.visionRadius === 'number' && token.visionRadius > 0) {
    return token.visionRadius;
  }

  // 1. En Mode Jour : vision de jour panoramique (30 mètres = 1000 pixels)
  if (tacticalMapState.lightingMode !== 'night') {
    return 1000;
  }

  // 2. En Mode Nuit :
  // Si le pion porte une torche allumée : illumination de 12 mètres (400px / 8 cases)
  let radius = token.hasTorch ? (token.torchRadius || 400) : 0;

  if (token.type === 'player') {
    const char = [...charactersCache.values()].find(
      (c) => c && (c.slot === token.slot || (token.name && c.name && c.name.toLowerCase() === token.name.toLowerCase()))
    );
    if (char) {
      // Vision dans le noir : 12 mètres (400px) dans l'obscurité
      if (HeroTraits.of(char).darkvision) {
        radius = Math.max(radius, 400); // 12 mètres
      } else {
        // Un Humain (ou race sans darkvision) est aveugle dans le noir sans torche/lumière
        if (!token.hasTorch) {
          radius = 25; // Contact corporel immédiat uniquement pour voir son propre pion
        }
      }
    }
  } else if (token.type === 'monster') {
    // Les créatures nocturnes et monstres ont une vision dans le noir de 12 mètres par défaut
    radius = Math.max(radius, 400);
  }

  return radius;
}

/**
 * Calcule l'intersection entre un rayon 2D partant de (px, py) et un segment de mur (x1, y1)-(x2, y2)
 */
function getRaySegmentIntersection(px, py, dx, dy, maxDist, x1, y1, x2, y2) {
  const r_dx = dx * maxDist;
  const r_dy = dy * maxDist;
  const s_dx = x2 - x1;
  const s_dy = y2 - y1;

  const denom = r_dx * s_dy - r_dy * s_dx;
  if (Math.abs(denom) < 1e-9) return null;

  const qx = x1 - px;
  const qy = y1 - py;

  const t = (qx * s_dy - qy * s_dx) / denom;
  const u = (qx * r_dy - qy * r_dx) / denom;

  if (t >= 0 && t <= 1 && u >= 0 && u <= 1) {
    return {
      x: px + t * r_dx,
      y: py + t * r_dy,
      dist: t * maxDist
    };
  }
  return null;
}

/**
 * Calcule le polygone de visibilité (Ligne de Vue) autour d'un point par lancer de rayons (2D Raycasting)
 * Les murs dont 'blocksLight !== false' arrêtent les rayons et projettent des ombres
 */
function computeVisibilityPolygon(originX, originY, maxRadius, walls) {
  const activeWalls = (walls || []).filter((w) => w.blocksLight !== false && distToSegment(originX, originY, w.x1, w.y1, w.x2, w.y2) <= maxRadius);
  const anglesSet = new Set();

  // 1. Rayons circulaires uniformes (48 rayons pour une rotondité parfaite en zone dégagée)
  const numCircleRays = 48;
  for (let i = 0; i < numCircleRays; i++) {
    anglesSet.add((i / numCircleRays) * Math.PI * 2 - Math.PI);
  }

  // 2. Rayons projetés vers les sommets des murs proches (+/- epsilon pour franchir les coins)
  for (let i = 0; i < activeWalls.length; i++) {
    const w = activeWalls[i];
    const d1 = Math.hypot(w.x1 - originX, w.y1 - originY);
    const d2 = Math.hypot(w.x2 - originX, w.y2 - originY);

    if (d1 <= maxRadius * 1.5 || d2 <= maxRadius * 1.5) {
      const a1 = Math.atan2(w.y1 - originY, w.x1 - originX);
      const a2 = Math.atan2(w.y2 - originY, w.x2 - originX);
      const eps = 0.0002;

      anglesSet.add(a1 - eps);
      anglesSet.add(a1);
      anglesSet.add(a1 + eps);

      anglesSet.add(a2 - eps);
      anglesSet.add(a2);
      anglesSet.add(a2 + eps);
    }
  }

  const angles = Array.from(anglesSet).sort((a, b) => a - b);
  const polygon = [];

  for (let i = 0; i < angles.length; i++) {
    const ang = angles[i];
    const dx = Math.cos(ang);
    const dy = Math.sin(ang);

    let closestDist = maxRadius;
    let hitX = originX + dx * maxRadius;
    let hitY = originY + dy * maxRadius;

    // Test d'occlusion avec chaque mur
    for (let j = 0; j < activeWalls.length; j++) {
      const w = activeWalls[j];
      const hit = getRaySegmentIntersection(originX, originY, dx, dy, maxRadius, w.x1, w.y1, w.x2, w.y2);
      if (hit && hit.dist < closestDist) {
        closestDist = hit.dist;
        hitX = hit.x;
        hitY = hit.y;
      }
    }

    polygon.push({ x: hitX, y: hitY, angle: ang });
  }

  return polygon;
}

/**
 * Récupère le pion correspondant au joueur connecté
 */
function getMyPlayerToken() {
  const mine = getMyPlayerTokens();
  return mine.find((t) => t.slot === myAssignedSlot) || mine[0] || null;
}

/** Tous mes pions, si je joue plusieurs héros */
function getMyPlayerTokens() {
  return (tacticalMapState.tokens || []).filter(isMyPlayerToken);
}

/** Pions par lesquels je vois : les miens, ou tout le groupe pour le MJ et les spectateurs */
function getViewTokens() {
  return CURRENT_ROLE === 'player' ? getMyPlayerTokens() : (tacticalMapState.tokens || []).filter((t) => t.type === 'player');
}

/**
 * Vérifie si un point se trouve dans une zone éclairée par une source fixe ou une torche
 */
function isPointInAnyLight(px, py) {
  const walls = (tacticalMapState.walls || []).filter((w) => w.blocksLight !== false);

  // 1. Sources fixes (braseros, feux de camp...)
  const lights = tacticalMapState.lights || [];
  for (let i = 0; i < lights.length; i++) {
    const l = lights[i];
    if (l.enabled === false) continue;
    const r = l.radius || 400;
    const dist = Math.hypot(px - l.x, py - l.y);
    if (dist <= r) {
      let blocked = false;
      for (let j = 0; j < walls.length; j++) {
        if (doSegmentsIntersect(l.x, l.y, px, py, walls[j].x1, walls[j].y1, walls[j].x2, walls[j].y2)) {
          blocked = true;
          break;
        }
      }
      if (!blocked) return true;
    }
  }

  // 2. Torches portées par les pions
  const tokens = tacticalMapState.tokens || [];
  for (let i = 0; i < tokens.length; i++) {
    const t = tokens[i];
    if (t.hasTorch) {
      const r = t.torchRadius || 400;
      const dist = Math.hypot(px - t.x, py - t.y);
      if (dist <= r) {
        let blocked = false;
        for (let j = 0; j < walls.length; j++) {
          if (doSegmentsIntersect(t.x, t.y, px, py, walls[j].x1, walls[j].y1, walls[j].x2, walls[j].y2)) {
            blocked = true;
            break;
          }
        }
        if (!blocked) return true;
      }
    }
  }

  return false;
}

/**
 * Vérifie si un point se trouve dans le champ de vision actif direct du joueur connecté
 */
function isPointInMyLiveVision(px, py) {
  if (CURRENT_ROLE === 'mj') return true;
  if (!tacticalMapState.fogEnabled) return true;

  return getViewTokens().some((token) => isPointSeenBy(token, px, py));
}

function isPointSeenBy(myToken, px, py) {
  const walls = (tacticalMapState.walls || []).filter((w) => w.blocksLight !== false);

  // Vérifier si la ligne de vue directe est bloquée par un mur ou une porte fermée
  for (let i = 0; i < walls.length; i++) {
    const w = walls[i];
    if (doSegmentsIntersect(myToken.x, myToken.y, px, py, w.x1, w.y1, w.x2, w.y2)) {
      return false;
    }
  }

  // Si Mode Jour : vision panoramique (1000px)
  if (tacticalMapState.lightingMode !== 'night') {
    const dist = Math.hypot(px - myToken.x, py - myToken.y);
    return dist <= 1200;
  }

  // Si Mode Nuit :
  // A. Dans le rayon de vision nocturne (Darkvision) ou torche du joueur
  const visionRadius = getTokenVisionRadius(myToken);
  const dist = Math.hypot(px - myToken.x, py - myToken.y);
  if (visionRadius > 0 && dist <= visionRadius) {
    return true;
  }

  // B. Dans une zone éclairée par un brasero ou la torche d'un allié, sauf aveuglé
  if (visionRadius > 0 && isPointInAnyLight(px, py)) {
    return true;
  }

  return false;
}

/**
 * Vérifie si un pion est visible pour le client actuellement connecté :
 * - Le MJ voit tous les pions sans restriction.
 * - Un joueur voit TOUJOURS son propre pion.
 * - Tout autre pion (monstre OU héros allié) n'est visible que s'il se trouve
 *   dans le champ de vision direct ou dans une zone éclairée par une torche / un brasero.
 */
function isTokenVisibleToCurrentClient(token) {
  if (!token) return false;

  const isInvis = hasTokenCondition(token, 'invisible');
  const isMyToken = isMyPlayerToken(token);

  // Feature 5 : Invisibilité
  // Le pion devient invisible même pour les ennemis ayant une ligne de vue directe.
  // Seuls le Maître du Jeu et le joueur propriétaire peuvent voir ce pion.
  if (isInvis) {
    if (CURRENT_ROLE === 'mj' || isMyToken) {
      return true;
    }
    return false;
  }

  if (CURRENT_ROLE === 'mj') return true;
  if (!tacticalMapState.fogEnabled) return true;
  if (isMyToken) return true;

  return isPointInMyLiveVision(token.x, token.y);
}

/**
 * Demande au serveur d'explorer depuis ma position : à l'arrivée sur une scène ou quand
 * ma portée change (torche, nuit). Pendant un déplacement, il le fait de lui-même.
 */
function exploreCurrentPosition() {
  if (CURRENT_ROLE === 'mj' || !CURRENT_ROOM) return;
  const mine = getMyPlayerTokens();
  if (!mine.length) return;
  const from = [tacticalMapState.id, ...mine.map((t) => `${t.id}:${getTokenVisionRadius(t)}`)].join('|');
  if (from === lastExploredFrom) return;
  lastExploredFrom = from;
  socket.emit('map:explore_fog', {});
}

// ------------------------------------------------------------
// VISION EN CACHE : un polygone n'est recalculé que si son point de vue ou les murs changent
// ------------------------------------------------------------
const visionCache = new Map();
let visionWalls = '';

/** Oublie les polygones calculés si un mur, une porte ou un gouffre a changé. */
function refreshVisionCache() {
  const walls = (tacticalMapState.walls || []).filter((w) => w.blocksLight !== false).map((w) => `${w.x1},${w.y1},${w.x2},${w.y2}`).join(';');
  if (walls === visionWalls && visionCache.size < 400) return;
  visionWalls = walls;
  visionCache.clear();
}

function cachedVision(x, y, radius) {
  const key = `${x},${y},${radius}`;
  let polygon = visionCache.get(key);
  if (!polygon) visionCache.set(key, polygon = computeVisibilityPolygon(x, y, radius, tacticalMapState.walls));
  return polygon;
}

function tracePolygon(ctx, points) {
  ctx.beginPath();
  points.forEach((p, i) => i ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y));
  ctx.closePath();
}

/** Points de vue actifs : héros (le sien, ou tous pour le MJ), lumières et torches. */
function activeViewpoints() {
  const tokens = tacticalMapState.tokens || [];
  return [
    ...getViewTokens().map((t) => [t.x, t.y, getTokenVisionRadius(t)]),
    ...(tacticalMapState.lights || []).filter((l) => l.enabled !== false).map((l) => [l.x, l.y, l.radius || 400]),
    ...tokens.filter((t) => t.hasTorch).map((t) => [t.x, t.y, t.torchRadius || 400])
  ];
}

/**
 * Dessine les contours de vision des joueurs pour le Maître du Jeu
 */
function drawPlayerVisionOutlines(ctx) {
  ctx.save();
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.55)';
  ctx.lineWidth = 1.5;
  ctx.setLineDash([6, 6]);
  (tacticalMapState.tokens || []).filter((t) => t.type === 'player').forEach((t) => {
    const polygon = cachedVision(t.x, t.y, getTokenVisionRadius(t));
    if (polygon.length < 3) return;
    tracePolygon(ctx, polygon);
    ctx.stroke();
  });
  ctx.restore();
}

// ------------------------------------------------------------
// BROUILLARD : grille des cases connues, puis vision du moment
// ------------------------------------------------------------
const FOG_VEIL = 0.42;
const createLayer = () => { const canvas = document.createElement('canvas'); return { canvas, ctx: canvas.getContext('2d') }; };
let knownLayer = null;     // Un pixel par case connue
let softLayer = null;      // La même, aux bords adoucis pour l'affichage
let knownTiles = {};       // Tuiles déjà dessinées dans knownLayer
let knownSource = null;
let knownVersion = 0;
let fogLayer = null;       // Brouillard composé, aux dimensions du plateau
let fogSignature = '';

/** Redessine dans knownLayer les seules tuiles qui ont changé. */
function refreshKnownLayer(w, h) {
  const { CELL, SIDE, ROW_BYTES, decode } = FogMask;
  const columns = Math.ceil(w / CELL), rows = Math.ceil(h / CELL);
  knownLayer ||= createLayer();
  const { canvas, ctx } = knownLayer;
  if (canvas.width !== columns || canvas.height !== rows) {
    canvas.width = columns;
    canvas.height = rows;
    knownTiles = {};
    knownSource = null;
    knownVersion++;
  }
  const tiles = tacticalMapState.fog?.tiles || {};
  if (tiles === knownSource) return;
  knownSource = tiles;
  for (const key of new Set([...Object.keys(tiles), ...Object.keys(knownTiles)])) {
    if (tiles[key] === knownTiles[key]) continue;
    const [tx, ty] = key.split(',').map(Number);
    const image = ctx.createImageData(SIDE, SIDE);
    const bytes = decode(tiles[key]);
    for (let i = 0; i < SIDE * SIDE; i++) {
      const column = i % SIDE, row = (i - column) / SIDE;
      if (bytes[row * ROW_BYTES + (column >> 3)] & (128 >> (column % 8))) image.data[i * 4 + 3] = 255;
    }
    ctx.putImageData(image, tx * SIDE, ty * SIDE);
    knownVersion++;
  }
  knownTiles = tiles;
  // Adoucir à cette échelle ne coûte rien. Le débord évite d'assombrir le bord du plateau.
  softLayer ||= createLayer();
  softLayer.canvas.width = columns;
  softLayer.canvas.height = rows;
  softLayer.ctx.filter = 'blur(0.9px)';
  softLayer.ctx.drawImage(canvas, -2, -2, columns + 4, rows + 4);
  softLayer.ctx.clearRect(2, 2, columns - 4, rows - 4);
  softLayer.ctx.drawImage(canvas, 0, 0);
}

/**
 * Pose le brouillard sur la carte. Joueur : inconnu opaque, exploré voilé, visible clair.
 * MJ : seul l'inconnu est voilé. Rien n'est recomposé tant que rien n'a bougé.
 */
function drawFog(ctx, w, h) {
  refreshVisionCache();
  refreshKnownLayer(w, h);
  const isMJ = CURRENT_ROLE === 'mj';
  const viewpoints = activeViewpoints();
  const signature = [w, h, isMJ, knownVersion, visionWalls, viewpoints.join(';')].join('|');
  fogLayer ||= createLayer();
  if (signature !== fogSignature) {
    fogSignature = signature;
    const layer = fogLayer.ctx;
    if (fogLayer.canvas.width !== w || fogLayer.canvas.height !== h) {
      fogLayer.canvas.width = w;
      fogLayer.canvas.height = h;
    }
    layer.globalCompositeOperation = 'copy';
    layer.fillStyle = isMJ ? `rgba(20, 36, 46, ${FOG_VEIL})` : '#14242e';
    layer.fillRect(0, 0, w, h);
    layer.globalCompositeOperation = 'destination-out';
    const { canvas } = softLayer;
    layer.globalAlpha = isMJ ? 1 : 1 - FOG_VEIL;
    layer.drawImage(canvas, 0, 0, canvas.width * FogMask.CELL, canvas.height * FogMask.CELL);
    layer.globalAlpha = 1;
    layer.fillStyle = '#000000';
    for (const [x, y, radius] of viewpoints) {
      const polygon = cachedVision(x, y, radius);
      if (polygon.length < 3) continue;
      tracePolygon(layer, polygon);
      layer.fill();
    }
  }
  ctx.drawImage(fogLayer.canvas, 0, 0, w, h);
}

const NIGHT_VEIL = 0.3;
let nightLayer = null;
let nightSignature = '';
/** Nuit vue par le MJ : la carte s'assombrit un peu là où aucune lumière ni torche n'éclaire. */
function drawNightVeil(ctx, w, h) {
  refreshVisionCache();
  const sources = [
    ...(tacticalMapState.lights || []).filter((l) => l.enabled !== false).map((l) => [l.x, l.y, l.radius || 400]),
    ...(tacticalMapState.tokens || []).filter((t) => t.hasTorch).map((t) => [t.x, t.y, t.torchRadius || 400])
  ];
  const signature = [w, h, visionWalls, sources.join(';')].join('|');
  nightLayer ||= createLayer();
  if (signature !== nightSignature) {
    nightSignature = signature;
    const { canvas, ctx: layer } = nightLayer;
    if (canvas.width !== w || canvas.height !== h) Object.assign(canvas, { width: w, height: h });
    layer.globalCompositeOperation = 'copy';
    layer.fillStyle = `rgba(20, 36, 46, ${NIGHT_VEIL})`;
    layer.fillRect(0, 0, w, h);
    layer.globalCompositeOperation = 'destination-out';
    layer.fillStyle = '#000000';
    for (const [x, y, radius] of sources) {
      const polygon = cachedVision(x, y, radius);
      if (polygon.length < 3) continue;
      tracePolygon(layer, polygon);
      layer.fill();
    }
  }
  ctx.drawImage(nightLayer.canvas, 0, 0, w, h);
}

/** Aperçu de la zone de brouillard en cours de tracé : trait plein pour révéler, encre pour masquer. */
function drawFogPreview(ctx) {
  const { startX, startY, currentX, currentY, points } = fogDrawState;
  ctx.save();
  ctx.strokeStyle = MAP_THEME.line;
  ctx.fillStyle = fogHides ? 'rgba(20, 36, 46, 0.6)' : 'rgba(255, 255, 255, 0.3)';
  ctx.lineWidth = 2 / mapCamera.zoom;
  ctx.setLineDash([6 / mapCamera.zoom, 4 / mapCamera.zoom]);
  if (mapActiveTool === 'fog-circle') {
    ctx.beginPath();
    ctx.arc(startX, startY, Math.hypot(currentX - startX, currentY - startY), 0, Math.PI * 2);
  } else if (mapActiveTool === 'fog-poly') tracePolygon(ctx, [...points, { x: currentX, y: currentY }]);
  else {
    ctx.beginPath();
    ctx.rect(Math.min(startX, currentX), Math.min(startY, currentY), Math.abs(currentX - startX), Math.abs(currentY - startY));
  }
  ctx.fill();
  ctx.stroke();
  ctx.setLineDash([]);
  points.forEach((p, i) => {
    ctx.beginPath();
    ctx.arc(p.x, p.y, (i ? 4 : 7) / mapCamera.zoom, 0, Math.PI * 2);
    ctx.fillStyle = MAP_THEME.line;
    ctx.fill();
  });
  ctx.restore();
}

/** Pions glissés par d'autres : trajet en pointillés et pion fantôme à sa position du moment. */
function drawLiveDrags(ctx) {
  liveDrags.forEach((drag, tokenId) => {
    const token = (tacticalMapState.tokens || []).find((t) => t.id === tokenId);
    if (!token || !isTokenVisibleToCurrentClient(token)) return;
    ctx.save();
    ctx.strokeStyle = MAP_THEME.line;
    ctx.lineWidth = 3;
    ctx.setLineDash([8, 6]);
    ctx.beginPath();
    ctx.moveTo(token.x, token.y);
    ctx.lineTo(drag.x, drag.y);
    ctx.stroke();
    ctx.globalAlpha = 0.6;
    ctx.beginPath();
    ctx.arc(drag.x, drag.y, (token.size || 40) / 2, 0, Math.PI * 2);
    ctx.fillStyle = token.color || MAP_THEME.danger;
    ctx.fill();
    ctx.setLineDash([]);
    ctx.stroke();
    ctx.globalAlpha = 1;
    drawMapBadge(ctx, drag.x, drag.y - (token.size || 40) / 2 - 18, formatDistance(mapDistance(token, drag)));
    ctx.restore();
  });
}
