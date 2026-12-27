'use strict';

// Vision et brouillard de la carte. Partage la portée globale d'app.js.

let offscreenFogCanvas = null;
let offscreenFogCtx = null;
let offscreenShroudCanvas = null;
let offscreenShroudCtx = null;
let lastExploredPos = { x: -9999, y: -9999 };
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
      const race = (char.race || '').toLowerCase();
      // Vision dans le noir (Darkvision) : Un Elfe ou un Nain voit à 12 mètres (400px) dans l'obscurité
      if (
        race.includes('elfe') ||
        race.includes('nain') ||
        race.includes('orc') ||
        race.includes('tieffelin') ||
        race.includes('gnome') ||
        race.includes('gobelin')
      ) {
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
  const activeWalls = (walls || []).filter((w) => w.blocksLight !== false);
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
  const tokens = tacticalMapState.tokens || [];
  return tokens.find(isMyPlayerToken) || null;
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

  const myToken = getMyPlayerToken();
  if (!myToken) return false;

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

  // B. Dans une zone éclairée par un brasero ou la torche d'un allié
  if (isPointInAnyLight(px, py)) {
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
 * Déclenche l'exploration automatique de la position courante du joueur connecté
 * et partage la zone révélée avec toute la table
 */
function exploreCurrentPosition() {
  if (CURRENT_ROLE === 'mj') return;
  if (!CURRENT_ROOM) return;

  const myToken = getMyPlayerToken();
  if (!myToken) return;

  const visionRadius = getTokenVisionRadius(myToken);
  if (visionRadius <= 30) return; // Un aventurier aveugle dans le noir n'explore pas la carte à distance

  const d = Math.hypot(myToken.x - lastExploredPos.x, myToken.y - lastExploredPos.y);
  if (d < 35) return;

  lastExploredPos = { x: myToken.x, y: myToken.y };

  const walls = tacticalMapState.walls || [];
  const poly = computeVisibilityPolygon(myToken.x, myToken.y, visionRadius, walls);
  if (!poly || poly.length < 3) return;

  const points = poly.map((pt) => ({ x: Math.round(pt.x), y: Math.round(pt.y) }));
  socket.emit('map:explore_fog', {
    roomId: CURRENT_ROOM,
    area: {
      type: 'polygon',
      points
    }
  });

  // Feature 4 : Détection automatique des pièges dissimulés lors de l'exploration
  checkPassivePerceptionForTraps();
}

/**
 * Dessine les contours arcaniques de vision des joueurs pour le Maître du Jeu
 */
function drawPlayerVisionOutlines(ctx) {
  const playerTokens = (tacticalMapState.tokens || []).filter((t) => t.type === 'player');
  if (!playerTokens.length) return;

  const walls = tacticalMapState.walls || [];

  ctx.save();
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.55)';
  ctx.lineWidth = 1.5;
  ctx.setLineDash([6, 6]);
  playerTokens.forEach((pToken) => {
    const poly = computeVisibilityPolygon(pToken.x, pToken.y, getTokenVisionRadius(pToken), walls);
    if (poly.length < 3) return;
    ctx.beginPath();
    ctx.moveTo(poly[0].x, poly[0].y);
    for (let i = 1; i < poly.length; i++) ctx.lineTo(poly[i].x, poly[i].y);
    ctx.closePath();
    ctx.stroke();
  });
  ctx.restore();
}

/**
 * Reconstruit le canvas de brouillard de guerre hors-champ (Offscreen Canvas)
 * L'obscurité totale couvre l'inconnu. Les zones visitées communes et le champ de vision individuel sont percés.
 */
function rebuildFogCanvas() {
  if (!offscreenFogCanvas) {
    offscreenFogCanvas = document.createElement('canvas');
    offscreenFogCtx = offscreenFogCanvas.getContext('2d');
  }

  const { w, h } = getMapWorldDimensions();
  if (offscreenFogCanvas.width !== w || offscreenFogCanvas.height !== h) {
    offscreenFogCanvas.width = w;
    offscreenFogCanvas.height = h;
  }

  offscreenFogCtx.clearRect(0, 0, w, h);

  if (!tacticalMapState.fogEnabled) return;

  const isMJ = CURRENT_ROLE === 'mj';
  offscreenFogCtx.fillStyle = isMJ ? 'rgba(20, 36, 46, 0.42)' : '#14242e';
  offscreenFogCtx.fillRect(0, 0, w, h);

  offscreenFogCtx.save();
  offscreenFogCtx.globalCompositeOperation = 'destination-out';
  offscreenFogCtx.fillStyle = '#000000';

  // 1. Découpe des zones explorées / révélées communes (sauvegardées sur le serveur)
  (tacticalMapState.revealedAreas || []).forEach((area) => {
    if (area.type === 'circle') {
      offscreenFogCtx.beginPath();
      offscreenFogCtx.arc(area.x, area.y, Math.max(5, area.r || 50), 0, Math.PI * 2);
      offscreenFogCtx.fill();
    } else if (area.type === 'polygon' && Array.isArray(area.points) && area.points.length >= 3) {
      offscreenFogCtx.beginPath();
      offscreenFogCtx.moveTo(area.points[0].x, area.points[0].y);
      for (let i = 1; i < area.points.length; i++) {
        offscreenFogCtx.lineTo(area.points[i].x, area.points[i].y);
      }
      offscreenFogCtx.closePath();
      offscreenFogCtx.fill();
    } else {
      offscreenFogCtx.fillRect(area.x, area.y, area.w, area.h);
    }
  });

  // 2. Découpe du champ de vision actif direct :
  // Le MJ voit la vision combinée ; un Joueur ne voit que SON PROPRE champ de vision
  const walls = tacticalMapState.walls || [];
  if (isMJ) {
    const playerTokens = (tacticalMapState.tokens || []).filter((t) => t.type === 'player');
    playerTokens.forEach((pToken) => {
      const visionRadius = getTokenVisionRadius(pToken);
      const poly = computeVisibilityPolygon(pToken.x, pToken.y, visionRadius, walls);
      if (poly.length >= 3) {
        offscreenFogCtx.beginPath();
        offscreenFogCtx.moveTo(poly[0].x, poly[0].y);
        for (let i = 1; i < poly.length; i++) {
          offscreenFogCtx.lineTo(poly[i].x, poly[i].y);
        }
        offscreenFogCtx.closePath();
        offscreenFogCtx.fill();
      }
    });
  } else {
    const myToken = getMyPlayerToken();
    if (myToken) {
      const visionRadius = getTokenVisionRadius(myToken);
      const poly = computeVisibilityPolygon(myToken.x, myToken.y, visionRadius, walls);
      if (poly.length >= 3) {
        offscreenFogCtx.beginPath();
        offscreenFogCtx.moveTo(poly[0].x, poly[0].y);
        for (let i = 1; i < poly.length; i++) {
          offscreenFogCtx.lineTo(poly[i].x, poly[i].y);
        }
        offscreenFogCtx.closePath();
        offscreenFogCtx.fill();
      }
    }
  }

  // 3. Découpe des sources de lumières fixes (braseros, feux de camp posés par le MJ perçant le brouillard)
  (tacticalMapState.lights || []).forEach((light) => {
    if (light.enabled === false) return;
    const r = light.radius || 400;
    const poly = computeVisibilityPolygon(light.x, light.y, r, walls);
    if (poly.length >= 3) {
      offscreenFogCtx.beginPath();
      offscreenFogCtx.moveTo(poly[0].x, poly[0].y);
      for (let i = 1; i < poly.length; i++) {
        offscreenFogCtx.lineTo(poly[i].x, poly[i].y);
      }
      offscreenFogCtx.closePath();
      offscreenFogCtx.fill();
    }
  });

  // 4. Découpe des torches portées par les héros (rayon 12 mètres pour tout le groupe)
  (tacticalMapState.tokens || []).forEach((t) => {
    if (t.hasTorch) {
      const r = t.torchRadius || 400;
      const poly = computeVisibilityPolygon(t.x, t.y, r, walls);
      if (poly.length >= 3) {
        offscreenFogCtx.beginPath();
        offscreenFogCtx.moveTo(poly[0].x, poly[0].y);
        for (let i = 1; i < poly.length; i++) {
          offscreenFogCtx.lineTo(poly[i].x, poly[i].y);
        }
        offscreenFogCtx.closePath();
        offscreenFogCtx.fill();
      }
    }
  });

  offscreenFogCtx.restore();
}

/**
 * Dessine un voile d'obscurité semi-transparent (55%) sur les zones explorées mais non visibles actuellement
 */
function drawPlayerExplorationShroud(ctx, w, h) {
  if (!offscreenShroudCanvas) {
    offscreenShroudCanvas = document.createElement('canvas');
    offscreenShroudCtx = offscreenShroudCanvas.getContext('2d');
  }
  if (offscreenShroudCanvas.width !== w || offscreenShroudCanvas.height !== h) {
    offscreenShroudCanvas.width = w;
    offscreenShroudCanvas.height = h;
  }

  offscreenShroudCtx.clearRect(0, 0, w, h);

  // 1. Voile sombre posé sur chaque zone explorée
  (tacticalMapState.revealedAreas || []).forEach((area) => {
    offscreenShroudCtx.fillStyle = 'rgba(20, 36, 46, 0.42)';
    if (area.type === 'circle') {
      offscreenShroudCtx.beginPath();
      offscreenShroudCtx.arc(area.x, area.y, Math.max(5, area.r || 50), 0, Math.PI * 2);
      offscreenShroudCtx.fill();
    } else if (area.type === 'polygon' && Array.isArray(area.points) && area.points.length >= 3) {
      offscreenShroudCtx.beginPath();
      offscreenShroudCtx.moveTo(area.points[0].x, area.points[0].y);
      for (let i = 1; i < area.points.length; i++) {
        offscreenShroudCtx.lineTo(area.points[i].x, area.points[i].y);
      }
      offscreenShroudCtx.closePath();
      offscreenShroudCtx.fill();
    } else {
      offscreenShroudCtx.fillRect(area.x, area.y, area.w, area.h);
    }
  });

  // 2. Découpe complète du champ de vision actif direct (transparence à 100%)
  const walls = tacticalMapState.walls || [];
  const myToken = getMyPlayerToken();
  if (myToken) {
    const visionRadius = getTokenVisionRadius(myToken);
    const poly = computeVisibilityPolygon(myToken.x, myToken.y, visionRadius, walls);
    if (poly && poly.length >= 3) {
      offscreenShroudCtx.save();
      offscreenShroudCtx.globalCompositeOperation = 'destination-out';
      offscreenShroudCtx.fillStyle = '#000000';
      offscreenShroudCtx.beginPath();
      offscreenShroudCtx.moveTo(poly[0].x, poly[0].y);
      for (let i = 1; i < poly.length; i++) {
        offscreenShroudCtx.lineTo(poly[i].x, poly[i].y);
      }
      offscreenShroudCtx.closePath();
      offscreenShroudCtx.fill();
      offscreenShroudCtx.restore();
    }
  }

  // 3. Découpe des sources fixes de lumière (braseros) et torches actives (clarté à 100%)
  (tacticalMapState.lights || []).forEach((light) => {
    if (light.enabled === false) return;
    const r = light.radius || 400;
    const poly = computeVisibilityPolygon(light.x, light.y, r, walls);
    if (poly && poly.length >= 3) {
      offscreenShroudCtx.save();
      offscreenShroudCtx.globalCompositeOperation = 'destination-out';
      offscreenShroudCtx.fillStyle = '#000000';
      offscreenShroudCtx.beginPath();
      offscreenShroudCtx.moveTo(poly[0].x, poly[0].y);
      for (let i = 1; i < poly.length; i++) {
        offscreenShroudCtx.lineTo(poly[i].x, poly[i].y);
      }
      offscreenShroudCtx.closePath();
      offscreenShroudCtx.fill();
      offscreenShroudCtx.restore();
    }
  });

  (tacticalMapState.tokens || []).forEach((t) => {
    if (t.hasTorch) {
      const r = t.torchRadius || 400;
      const poly = computeVisibilityPolygon(t.x, t.y, r, walls);
      if (poly && poly.length >= 3) {
        offscreenShroudCtx.save();
        offscreenShroudCtx.globalCompositeOperation = 'destination-out';
        offscreenShroudCtx.fillStyle = '#000000';
        offscreenShroudCtx.beginPath();
        offscreenShroudCtx.moveTo(poly[0].x, poly[0].y);
        for (let i = 1; i < poly.length; i++) {
          offscreenShroudCtx.lineTo(poly[i].x, poly[i].y);
        }
        offscreenShroudCtx.closePath();
        offscreenShroudCtx.fill();
        offscreenShroudCtx.restore();
      }
    }
  });

  ctx.drawImage(offscreenShroudCanvas, 0, 0, w, h);
}
