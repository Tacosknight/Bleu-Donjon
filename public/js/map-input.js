// Gestes sur la carte : souris, stylet, doigts et clavier.
// Script classique : partage la portée d'app.js, qui appelle initMapInput().

let touchReach = 0;      // tolérance autour d'un élément, en unités de carte ; 0 à la souris
let doorUnderDrag = null; // porte visée en saisissant un pion collé : un clic sans glisser l'actionne
let chosenTokenId = null; // pion que les flèches déplacent, pour le MJ

/** Pion à cet endroit : celui du dessus à la souris, le plus proche au doigt. */
function tokenAt(worldX, worldY) {
  const near = (tacticalMapState.tokens || []).filter((t) =>
    Math.hypot(worldX - t.x, worldY - t.y) <= Math.max((t.size || 40) / 2 + 6, touchReach));
  if (!touchReach) return near.at(-1) || null;
  const distance = (t) => Math.hypot(worldX - t.x, worldY - t.y);
  return near.filter(isTokenVisibleToCurrentClient).sort((a, b) => distance(a) - distance(b))[0] || null;
}

function chooseToken(token) {
  if (chosenTokenId !== token.id) window.feelChoice(token.id);
  chosenTokenId = token.id;
  if (isMyPlayerToken(token)) selectHero(token.slot);
}

/** Pion déplacé au clavier : le mien, ou pour le MJ le dernier choisi. */
function keyboardToken() {
  if (CURRENT_ROLE !== 'mj') return getMyPlayerToken();
  return (tacticalMapState.tokens || []).find((t) => t.id === chosenTokenId) || null;
}

/** Porte visée derrière un pion collé à elle : plus près du doigt ou du curseur que le centre du pion. */
function doorBeside(x, y, token) {
  const door = findWallAtPoint(x, y, Math.max(18, touchReach));
  if (door?.wallType !== 'door') return null;
  const distance = (px, py) => distToSegment(px, py, door.x1, door.y1, door.x2, door.y2);
  // Un pion debout dans l'embrasure garde ses clics.
  return distance(token.x, token.y) >= (token.size || 40) / 4 && distance(x, y) < Math.hypot(x - token.x, y - token.y) ? door : null;
}

/** Ouvre ou ferme une porte, ou commence à la crocheter. */
function useDoor(door) {
  if (CURRENT_ROLE !== 'mj') {
    if (isSpectator()) return;
    if (getMyPlayerToken()) {
      const away = Math.min(...getMyPlayerTokens().map((t) => distToSegment(t.x, t.y, door.x1, door.y1, door.x2, door.y2)));
      if (away > 120) {
        notify(tr`Approchez-vous à moins de ${formatDistance(120)} de la porte.`);
        return;
      }
    }
    if (door.canPick) { window.pickLock({ doorId: door.id }); return; }
  }
  socket.emit('map:toggle_door', { roomId: CURRENT_ROOM, doorId: door.id, role: CURRENT_ROLE }, (res) => {
    if (res?.success && res.door) {
      const idx = (tacticalMapState.walls || []).findIndex((w) => w.id === res.door.id);
      if (idx !== -1) tacticalMapState.walls[idx] = res.door;
      requestMapRender();
    } else if (res?.locked) {
      notify(tr('La porte est verrouillée.'));
    } else if (res?.error) notify(res.error);
  });
}

/** Ouvre la fiche d'un objet, si l'un de mes héros en est assez proche. */
function inspectProp(prop) {
  const maxDist = window.reachOfProp(prop);
  if (CURRENT_ROLE !== 'mj' && getMyPlayerToken()) {
    const dist = Math.min(...getMyPlayerTokens().map((t) => Math.hypot(t.x - prop.x, t.y - prop.y)));
    if (dist > maxDist) {
      notify(tr`Trop loin de ${prop.name || tr('cet objet')} : ${formatDistance(dist)}. Approchez-vous à moins de ${formatDistance(maxDist)}.`);
      return;
    }
  }
  openPropDetailModal(prop);
}

/** Clic droit ou appui long du MJ : réglages de l'élément visé. Renvoie false si l'endroit est vide. */
function openMapContext(e) {
  const { x: worldX, y: worldY } = screenToWorld(e.clientX, e.clientY);

  // Clic droit par le MJ sur n'importe quel pion : édition (PV, nom, taille, image) ou retrait
  if (hoveredToken) {
    isMapPanning = false;
    window.openTokenEditor(hoveredToken.id);
    return true;
  }

  // Clic droit par le MJ sur un mécanisme : avant les murs, car le meuble en est entouré
  const mechanism = window.mechanismAt(worldX, worldY);
  if (mechanism) {
    isMapPanning = false;
    window.openMechanism(mechanism);
    return true;
  }

  // Clic droit par le MJ sur une lumière fixe : portée, extinction, retrait
  const clickedLight = findLightAtPoint(worldX, worldY, 22);
  if (clickedLight) {
    isMapPanning = false;
    window.openLightEditor(clickedLight);
    return true;
  }

  // Clic droit par le MJ sur un mur ou une porte
  const clickedWall = findWallAtPoint(worldX, worldY, Math.max(14, touchReach));
  if (clickedWall) {
    if (clickedWall.wallType === 'door') {
      isMapPanning = false;
      window.openDoorEditor(clickedWall);
      return true;
    }

    if (confirm(tr('Retirer ce mur ?'))) {
      socket.emit('map:remove_wall', { roomId: CURRENT_ROOM, wallId: clickedWall.id, role: CURRENT_ROLE }, (res) => {
        if (res?.success) {
          tacticalMapState.walls = (tacticalMapState.walls || []).filter((w) => w.id !== clickedWall.id);
          hoveredWall = null;
          requestMapRender();
        }
      });
    }
    return true;
  }

  // Clic droit par le MJ sur un objet interactif : ouvrir l'édition rapide
  const clickedPropRight = findPropAtPoint(worldX, worldY, 12);
  if (clickedPropRight) {
    openPropEditModal(clickedPropRight);
    return true;
  }

  const editable = findNoteAtPoint(worldX, worldY) || findTrapAtPoint(worldX, worldY, 30) || findZoneAtPoint(worldX, worldY);
  if (editable) {
    isMapPanning = false;
    window.openMapElementEditor(editable);
    return true;
  }
  return openPlacedSpell(worldX, worldY);
}

/** Sort posé sous ce point, si l'on peut le retirer. */
function openPlacedSpell(x, y) {
  if (window.openBossMark(x, y)) { isMapPanning = false; return true; }
  const spell = window.placedSpellAt(x, y);
  if (!spell) return false;
  isMapPanning = false;
  window.openPlacedSpells(spell.id);
  return true;
}

/** Appui : souris, stylet, ou doigt dont le geste est reconnu. */
function pressMap(e) {
  window.gridFitGesture.press(e);
  const { x: worldX, y: worldY } = screenToWorld(e.clientX, e.clientY);

  // Pan caméra : Clic molette (1), clic droit (2), ou outil 'pan' avec clic gauche (0)
  if (e.button === 1 || e.button === 2 || (e.button === 0 && mapActiveTool === 'pan')) {
    isMapPanning = true;
    panStart = { x: e.clientX, y: e.clientY };
    cameraStart = { x: mapCamera.x, y: mapCamera.y };
    mapCanvas.style.cursor = 'grabbing';
    return;
  }

  if (e.button === 0 && mapAim()) return mapAim().press(worldX, worldY, touchReach > 0);

  if (e.button === 0) {
    // Raccourci universel Alt + Clic gauche : Signal d'attention lumineux (Ping)
    if (e.altKey) {
      sendMapPing(worldX, worldY);
      return;
    }

    // Outil Signal d'Attention (Ping)
    if (mapActiveTool === 'ping') {
      sendMapPing(worldX, worldY);
      return;
    }

    if (mapActiveTool === 'note' && CURRENT_ROLE === 'mj') {
      window.openNoteEditor({ x: Math.round(worldX), y: Math.round(worldY) });
      return;
    }

    // Outil Craie Tactique (Dessin libre)
    if (mapActiveTool === 'chalk') {
      chalkState.isDrawing = true;
      chalkState.currentPoints = [{ x: Math.round(worldX), y: Math.round(worldY) }];
      requestMapRender();
      return;
    }

    // Outil Gomme à Craie
    if (mapActiveTool === 'chalk-eraser') {
      const targetDrawing = findDrawingAtPoint(worldX, worldY, 15);
      if (targetDrawing && CURRENT_ROLE !== 'mj' && !targetDrawing.mine) {
        notify(tr('Vous ne pouvez gommer que vos propres traits.'));
        return;
      }
      if (targetDrawing && CURRENT_ROOM) {
        socket.emit('draw:erase', { roomId: CURRENT_ROOM, drawingId: targetDrawing.id });
        tacticalMapState.drawings = (tacticalMapState.drawings || []).filter((d) => d.id !== targetDrawing.id);
        hoveredDrawing = null;
        requestMapRender();
      }
      return;
    }

    // Outil de pose de Brasero / Source lumineuse fixe (MJ uniquement)
    if (mapActiveTool === 'light' && CURRENT_ROLE === 'mj') {
      const lightData = {
        x: Math.round(worldX),
        y: Math.round(worldY),
        radius: lastLightRadius,
        label: tr('Brasero')
      };
      socket.emit('map:add_light', { roomId: CURRENT_ROOM, role: CURRENT_ROLE, light: lightData }, (res) => {
        if (res?.success && res.light) {
          if (!Array.isArray(tacticalMapState.lights)) tacticalMapState.lights = [];
          tacticalMapState.lights.push(res.light);
          requestMapRender();
        }
      });
      return;
    }

    // Outils de tracé de murs, gouffres et portes (MJ uniquement)
    if (isWallTool(mapActiveTool) && CURRENT_ROLE === 'mj') {
      const snap = findSnapEndpoint(worldX, worldY);
      wallDrawState.isDrawing = true;
      wallDrawState.toolType = mapActiveTool;
      wallDrawState.startX = snap.x;
      wallDrawState.startY = snap.y;
      wallDrawState.currentX = snap.x;
      wallDrawState.currentY = snap.y;
      requestMapRender();
      return;
    }

    // Outil de démolition de mur (MJ uniquement)
    if (mapActiveTool === 'wall-delete' && CURRENT_ROLE === 'mj') {
      const targetWall = findWallAtPoint(worldX, worldY);
      if (targetWall && CURRENT_ROOM) {
        socket.emit('map:remove_wall', { roomId: CURRENT_ROOM, wallId: targetWall.id, role: CURRENT_ROLE }, (res) => {
          if (res?.success) {
            tacticalMapState.walls = (tacticalMapState.walls || []).filter((w) => w.id !== targetWall.id);
            hoveredWall = null;
            requestMapRender();
          }
        });
      }
      return;
    }

    // Outils de tracé de surfaces et zones de danger (MJ uniquement)
    if (mapActiveTool.startsWith('zone-') && mapActiveTool !== 'zone-delete' && CURRENT_ROLE === 'mj') {
      const subType = mapActiveTool.replace('zone-', '');
      zoneDrawState.isDrawing = true;
      zoneDrawState.subType = subType;
      zoneDrawState.shape = 'rect';
      zoneDrawState.startX = Math.round(worldX);
      zoneDrawState.startY = Math.round(worldY);
      zoneDrawState.currentX = Math.round(worldX);
      zoneDrawState.currentY = Math.round(worldY);
      requestMapRender();
      return;
    }

    // Outil de dissipation de zone (MJ uniquement)
    if (mapActiveTool === 'zone-delete' && CURRENT_ROLE === 'mj') {
      const targetZone = findZoneAtPoint(worldX, worldY);
      if (targetZone && CURRENT_ROOM) {
        socket.emit('map:remove_zone', { roomId: CURRENT_ROOM, zoneId: targetZone.id, role: CURRENT_ROLE }, (res) => {
          if (res?.success) {
            tacticalMapState.zones = (tacticalMapState.zones || []).filter((z) => z.id !== targetZone.id);
            hoveredZone = null;
            requestMapRender();
          }
        });
      }
      return;
    }

    // Outils de pose de pièges et mécanismes dissimulés (MJ uniquement)
    if (mapActiveTool.startsWith('trap-') && mapActiveTool !== 'trap-delete' && CURRENT_ROLE === 'mj') {
      const rawType = mapActiveTool.replace('trap-', '');
      const trapType = rawType.replace(/-/g, '_');
      const trapConfigs = {
        'pit': { label: tr('Fosse'), dc: 12, damage: 5, condition: 'prone', r: 25 },
        'snare': { label: tr('Piège à mâchoires'), dc: 13, damage: 6, condition: 'restrained', r: 25 },
        'poison_dart': { label: tr('Fléchettes empoisonnées'), dc: 14, damage: 4, condition: 'poisoned', r: 25 },
        'secret_passage': { label: tr('Passage secret'), dc: 13, damage: 0, condition: null, r: 30 }
      };
      const cfg = trapConfigs[trapType] || { label: tr('Mécanisme'), dc: 12, damage: 5, condition: null, r: 25 };
      const trapData = {
        x: Math.round(worldX),
        y: Math.round(worldY),
        r: cfg.r,
        subType: trapType,
        label: cfg.label,
        dc: cfg.dc,
        damage: cfg.damage,
        condition: cfg.condition,
        revealed: false,
        triggered: false,
        disarmed: false
      };
      socket.emit('map:add_trap', { roomId: CURRENT_ROOM, role: CURRENT_ROLE, trap: trapData }, (res) => {
        if (res?.success && res.trap) {
          if (!Array.isArray(tacticalMapState.traps)) tacticalMapState.traps = [];
          if (!tacticalMapState.traps.some((t) => t.id === res.trap.id)) {
            tacticalMapState.traps.push(res.trap);
          }
          requestMapRender();
          if (typeof refreshTrapsModalUI === 'function') refreshTrapsModalUI();
        }
      });
      return;
    }

    // Outil de démantèlement de piège (MJ uniquement)
    if (mapActiveTool === 'trap-delete' && CURRENT_ROLE === 'mj') {
      const targetTrap = findTrapAtPoint(worldX, worldY, 30);
      if (targetTrap && CURRENT_ROOM) {
        socket.emit('map:remove_trap', { roomId: CURRENT_ROOM, trapId: targetTrap.id, role: CURRENT_ROLE }, (res) => {
          if (res?.success) {
            tacticalMapState.traps = (tacticalMapState.traps || []).filter((t) => t.id !== targetTrap.id);
            hoveredTrap = null;
            requestMapRender();
            if (typeof refreshTrapsModalUI === 'function') refreshTrapsModalUI();
          }
        });
      }
      return;
    }

    // Outil de pose de téléporteur / transition de scène (MJ uniquement)
    if (mapActiveTool === 'teleport' && CURRENT_ROLE === 'mj') {
      openTeleportConfigModal(Math.round(worldX), Math.round(worldY));
      return;
    }

    // Outil de démantèlement de téléporteur (MJ uniquement)
    if (mapActiveTool === 'teleport-delete' && CURRENT_ROLE === 'mj') {
      const targetTp = findTeleporterAtPoint(worldX, worldY, 35);
      if (targetTp && CURRENT_ROOM) {
        socket.emit('scene:remove_teleporter', { roomId: CURRENT_ROOM, teleporterId: targetTp.id, role: CURRENT_ROLE });
      }
      return;
    }

    // Outil de pose d'Objet / PNJ Bac à Sable (MJ uniquement)
    if (mapActiveTool === 'prop' && CURRENT_ROLE === 'mj') {
      openPropEditModal(null, { x: Math.round(worldX), y: Math.round(worldY) });
      return;
    }

    // Outil de suppression d'Objet / PNJ (MJ uniquement)
    if (mapActiveTool === 'prop-delete' && CURRENT_ROLE === 'mj') {
      const targetProp = findPropAtPoint(worldX, worldY, 15);
      if (targetProp && CURRENT_ROOM) {
        if (confirm(tr`Retirer ${targetProp.name || tr('cet objet')} de la carte ?`)) {
          socket.emit('prop:remove', { roomId: CURRENT_ROOM, propId: targetProp.id, role: CURRENT_ROLE });
          tacticalMapState.props = (tacticalMapState.props || []).filter((p) => p.id !== targetProp.id);
          hoveredProp = null;
          requestMapRender();
        }
      }
      return;
    }

    // Outils de mesure et de gabarits de sorts AoE
    if (mapActiveTool === 'measure' || mapActiveTool === 'aoe-circle' || mapActiveTool === 'aoe-cone' || mapActiveTool === 'aoe-line') {
      measureState.isMeasuring = true;
      measureState.type = mapActiveTool;
      measureState.startX = worldX;
      measureState.startY = worldY;
      measureState.currentX = worldX;
      measureState.currentY = worldY;

      // Aimantation au centre d'un pion proche
      const tokens = tacticalMapState.tokens || [];
      for (let i = tokens.length - 1; i >= 0; i--) {
        const t = tokens[i];
        const radius = (t.size || 40) / 2;
        if (Math.hypot(worldX - t.x, worldY - t.y) <= radius + 12) {
          measureState.startX = t.x;
          measureState.startY = t.y;
          break;
        }
      }
      requestMapRender();
      return;
    }

    if (mapActiveTool === 'group') return void window.groupUI.press(worldX, worldY, e);

    // Outil Sélection / Déplacement de pions et Interaction avec les Portes
    if (mapActiveTool === 'select') {
      if (window.mapImages.pressHandle(worldX, worldY)) return;
      if (window.groupUI.press(worldX, worldY, e)) return;
      // Un bourgeon collé à un pion se touche quand même, au doigt.
      if (window.openBossMark(worldX, worldY, true)) return;
      const clickedToken = tokenAt(worldX, worldY);

      if (clickedToken) {
        if (!isTokenVisibleToCurrentClient(clickedToken) || isSpectator()) {
          return;
        }
        const door = !e.shiftKey && doorBeside(worldX, worldY, clickedToken);
        if (door && !canUserMoveToken(clickedToken)) return useDoor(door);
        chooseToken(clickedToken);
        if (canUserMoveToken(clickedToken)) {
          draggedToken = clickedToken;
          doorUnderDrag = door || null;
          dragIgnoresWalls = false;
          dragFree = false;
          dragTokenInitialPos = { x: clickedToken.x, y: clickedToken.y };
          dragOffset = { x: worldX - clickedToken.x, y: worldY - clickedToken.y };
          dragWaypoints = [];
          mapCanvas.style.cursor = 'grabbing';
          hideMapTooltip();
        } else {
          if (window.searchBody(clickedToken) || window.enterShop(clickedToken) || window.monsterClick(clickedToken)) return;
          if (clickedToken.locked) {
            notify(tr('Ce pion est verrouillé.'));
          } else if (CURRENT_ROLE !== 'mj' && campaignSettings.movementPaused) {
            notify(tr('Le MJ a suspendu les déplacements.'));
          } else if (hasTokenCondition(clickedToken, 'restrained')) {
            notify(tr('Ce pion est entravé, il ne peut pas bouger.'));
          } else if (hasTokenCondition(clickedToken, 'asleep')) {
            notify(tr('Ce pion est endormi, il ne peut pas bouger.'));
          } else {
            const isOwner = isMyPlayerToken(clickedToken);
            if (isOwner) {
              const activeTurnName = tacticalMapState.currentTurn?.name || tr('En attente');
              notify(tr`Ce n’est pas votre tour. C’est à ${activeTurnName} de jouer.`);
            } else {
              notify(tr('Vous ne pouvez déplacer que votre pion.'));
            }
          }
        }
        return;
      }

      if (window.openBossMark(worldX, worldY)) return;

      const clickedNote = CURRENT_ROLE === 'mj' && findNoteAtPoint(worldX, worldY);
      if (clickedNote) {
        window.openNoteEditor(clickedNote);
        return;
      }

      // Un meuble du plan reste à sa place : on l'actionne, on ne le glisse pas
      const furniture = window.mechanismAt(worldX, worldY);
      if (furniture?.look) return inspectProp(furniture);

      const clickedDoor = findWallAtPoint(worldX, worldY, Math.max(18, touchReach));
      if (clickedDoor?.wallType === 'door') return useDoor(clickedDoor);

      // Clic sur un objet ou PNJ interactif (Bac à sable)
      const clickedProp = findPropAtPoint(worldX, worldY, Math.max(12, touchReach / 2));
      if (clickedProp) {
        if (CURRENT_ROLE === 'mj') {
          draggedProp = clickedProp;
          dragPropInitialPos = { x: clickedProp.x, y: clickedProp.y };
          dragPropOffset = { x: worldX - clickedProp.x, y: worldY - clickedProp.y };
          mapCanvas.style.cursor = 'grabbing';
          hideMapTooltip();
        } else {
          inspectProp(clickedProp);
        }
        return;
      }
      window.mapImages.press(worldX, worldY);
    }

    // Outils Révélation du Brouillard (MJ uniquement)
    if (mapActiveTool === 'fog-poly' && CURRENT_ROLE === 'mj') {
      addFogPoint(worldX, worldY);
      return;
    }
    if ((mapActiveTool === 'fog-rect' || mapActiveTool === 'fog-circle') && CURRENT_ROLE === 'mj') {
      fogDrawState.isDrawing = true;
      fogDrawState.startX = worldX;
      fogDrawState.startY = worldY;
      fogDrawState.currentX = worldX;
      fogDrawState.currentY = worldY;
      requestMapRender();
    }
  }
}

/** Montre la mesure en cours aux autres, 25 fois par seconde au plus ; la dernière position part toujours. */
function shareMeasure() {
  measureTimer ??= setTimeout(() => {
    measureTimer = null;
    if (!measureState.isMeasuring || !CURRENT_ROOM) return;
    const { type, startX, startY, currentX, currentY } = measureState;
    socket.emit('map:measure', { type, startX, startY, currentX, currentY });
  }, 40);
}

/** Déplacement du pointeur, bouton enfoncé ou non. */
function moveMap(e) {
  window.gridFitGesture.move(e);
  if (!mapCanvas) return;
  const { x: worldX, y: worldY } = screenToWorld(e.clientX, e.clientY);

  // Mise à jour des coordonnées HUD
  const hudCoords = document.getElementById('hud-coordinates');
  if (hudCoords) {
    hudCoords.textContent = `${Math.round(worldX)}, ${Math.round(worldY)}`;
  }

  // 1. Pan de caméra actif
  if (isMapPanning) {
    const dx = e.clientX - panStart.x;
    const dy = e.clientY - panStart.y;
    mapCamera.x = cameraStart.x + dx;
    mapCamera.y = cameraStart.y + dy;
    requestMapRender();
    return;
  }

  // La souris qui passe sur un bouton ne change pas la visée.
  if (mapAim()) return e.target instanceof Element && e.target !== mapCanvas ? undefined : mapAim().move(worldX, worldY);

  // 1b. Tracé de Craie Tactique libre en cours
  if (chalkState.isDrawing) {
    const pts = chalkState.currentPoints;
    const lastPt = pts[pts.length - 1];
    if (!lastPt || Math.hypot(worldX - lastPt.x, worldY - lastPt.y) >= 4) {
      pts.push({ x: Math.round(worldX), y: Math.round(worldY) });
      requestMapRender();
    }
    return;
  }

  // 1c. Déplacement d'un objet interactif en cours (MJ)
  if (window.groupUI.move(worldX, worldY)) return;
  if (window.mapImages.move(worldX, worldY)) return;
  if (draggedProp && CURRENT_ROLE === 'mj') {
    draggedProp.x = Math.round(worldX - dragPropOffset.x);
    draggedProp.y = Math.round(worldY - dragPropOffset.y);

    const now = Date.now();
    if (now - lastMoveEmitTime > 35 && CURRENT_ROOM) {
      lastMoveEmitTime = now;
      socket.emit('prop:move', {
        roomId: CURRENT_ROOM,
        propId: draggedProp.id,
        x: draggedProp.x,
        y: draggedProp.y,
        role: CURRENT_ROLE
      });
    }
    requestMapRender();
    return;
  }

  // 2. Déplacement d'un pion actif avec détection physique de collision contre les murs
  if (draggedToken) {
    let targetX = worldX - dragOffset.x;
    let targetY = worldY - dragOffset.y;
    const tokenRadius = (draggedToken.size || 40) / 2;
    const currentPath = [dragTokenInitialPos, { x: targetX, y: targetY }];
    const speed = getTokenSpeed(draggedToken, currentPath);

    // Restriction physique du déplacement à la zone de mouvement autorisée pour les joueurs
    if (CURRENT_ROLE !== 'mj') {
      const dX = targetX - dragTokenInitialPos.x;
      const dY = targetY - dragTokenInitialPos.y;
      const distFromStart = mapDistance(dragTokenInitialPos, { x: targetX, y: targetY });
      if (distFromStart > speed.standardPx) {
        targetX = dragTokenInitialPos.x + (dX / distFromStart) * speed.standardPx;
        targetY = dragTokenInitialPos.y + (dY / distFromStart) * speed.standardPx;
      }
    }

    // Détection de collision physique contre les murs (joueurs ET monstres bloqués)
    // Maj maintenue par le MJ : le pion traverse les murs.
    dragIgnoresWalls = CURRENT_ROLE === 'mj' && (dragIgnoresWalls || e.shiftKey);
    const collision = dragIgnoresWalls ? { collided: false } : checkWallCollision(draggedToken.x, draggedToken.y, targetX, targetY, tokenRadius);

    if (!collision.collided) {
      draggedToken.x = targetX;
      draggedToken.y = targetY;
    } else {
      // Glissement le long des parois (axe X)
      const slideX = checkWallCollision(draggedToken.x, draggedToken.y, targetX, draggedToken.y, tokenRadius);
      if (!slideX.collided) {
        draggedToken.x = targetX;
      } else {
        // Glissement le long des parois (axe Y)
        const slideY = checkWallCollision(draggedToken.x, draggedToken.y, draggedToken.x, targetY, tokenRadius);
        if (!slideY.collided) {
          draggedToken.y = targetY;
        } else {
          // Mouvement totalement bloqué par la paroi
          const isChasm = collision.wall?.wallType === 'chasm';
          const isDoor = collision.wall?.wallType === 'door', isLow = collision.wall?.wallType === 'low';
          wallCollisionActive = { x: targetX, y: targetY, time: Date.now(), isChasm, isDoor, isLow };
        }
      }
    }

    // Aperçu pour la table, une quinzaine de fois par seconde ; seul le lâcher compte
    const now = Date.now();
    if (now - lastMoveEmitTime > 65 && CURRENT_ROOM) {
      lastMoveEmitTime = now;
      socket.volatile.emit('map:drag_token', { tokenId: draggedToken.id, x: Math.round(draggedToken.x), y: Math.round(draggedToken.y) });
    }

    dragFree = e.altKey;
    requestMapRender();
    return;
  }

  // 3. Mesure ou Gabarit AoE actif
  if (measureState.isMeasuring) {
    measureState.currentX = worldX;
    measureState.currentY = worldY;

    shareMeasure();
    requestMapRender();
    return;
  }

  // 4. Tracé de brouillard actif (MJ)
  if (fogDrawState.isDrawing && CURRENT_ROLE === 'mj') {
    fogDrawState.currentX = worldX;
    fogDrawState.currentY = worldY;
    requestMapRender();
    return;
  }

  // 4b. Tracé de mur, gouffre ou porte actif (MJ)
  if (wallDrawState.isDrawing && CURRENT_ROLE === 'mj') {
    const snap = findSnapEndpoint(worldX, worldY, e.altKey);
    wallDrawState.currentX = snap.x;
    wallDrawState.currentY = snap.y;
    requestMapRender();
    return;
  }

  // 4c. Tracé de surface ou zone de danger actif (MJ)
  if (zoneDrawState.isDrawing && CURRENT_ROLE === 'mj') {
    zoneDrawState.currentX = worldX;
    zoneDrawState.currentY = worldY;
    requestMapRender();
    return;
  }

  // 5. Détection du survol d'éléments interactifs
  // A0. Survol en mode Gomme à Craie
  if (mapActiveTool === 'chalk-eraser') {
    const prevHoverDrawing = hoveredDrawing;
    hoveredDrawing = findDrawingAtPoint(worldX, worldY, 15);
    if (hoveredDrawing !== prevHoverDrawing) requestMapRender();
    mapCanvas.style.cursor = hoveredDrawing ? 'pointer' : 'crosshair';
    return;
  }

  // A. Survol en mode Détection / Démolition de Mur (MJ)
  if (CURRENT_ROLE === 'mj' && mapActiveTool === 'wall-delete') {
    const prevHover = hoveredWall;
    hoveredWall = findWallAtPoint(worldX, worldY);
    if (hoveredWall !== prevHover) requestMapRender();
    mapCanvas.style.cursor = hoveredWall ? 'pointer' : 'crosshair';
    return;
  }

  // A2. Survol en mode Dissipation de Zone (MJ)
  if (CURRENT_ROLE === 'mj' && mapActiveTool === 'zone-delete') {
    const prevHoverZone = hoveredZone;
    hoveredZone = findZoneAtPoint(worldX, worldY);
    if (hoveredZone !== prevHoverZone) requestMapRender();
    mapCanvas.style.cursor = hoveredZone ? 'pointer' : 'crosshair';
    return;
  }

  // A3. Survol en mode Démantèlement de Piège (MJ)
  if (CURRENT_ROLE === 'mj' && mapActiveTool === 'trap-delete') {
    const prevHoverTrap = hoveredTrap;
    hoveredTrap = findTrapAtPoint(worldX, worldY, 30);
    if (hoveredTrap !== prevHoverTrap) requestMapRender();
    mapCanvas.style.cursor = hoveredTrap ? 'pointer' : 'crosshair';
    return;
  }

  // A4. Survol en mode Démantèlement de Téléporteur (MJ)
  if (CURRENT_ROLE === 'mj' && mapActiveTool === 'teleport-delete') {
    const prevHoverTp = hoveredTeleport;
    hoveredTeleport = findTeleporterAtPoint(worldX, worldY, 35);
    if (hoveredTeleport !== prevHoverTp) requestMapRender();
    mapCanvas.style.cursor = hoveredTeleport ? 'pointer' : 'crosshair';
    return;
  }

  // A5. Survol en mode Suppression d'Objet (MJ)
  if (CURRENT_ROLE === 'mj' && mapActiveTool === 'prop-delete') {
    const prevHoverProp = hoveredProp;
    hoveredProp = findPropAtPoint(worldX, worldY, 15);
    if (hoveredProp !== prevHoverProp) requestMapRender();
    mapCanvas.style.cursor = hoveredProp ? 'pointer' : 'crosshair';
    return;
  }

  // Détection continue du survol d'un téléporteur
  const prevHoverTp = hoveredTeleport;
  hoveredTeleport = findTeleporterAtPoint(worldX, worldY, 35);
  if (hoveredTeleport !== prevHoverTp) requestMapRender();

  // B. Survol en mode Tracé de Mur, Gouffre ou Porte (MJ avec aimantation)
  if (CURRENT_ROLE === 'mj' && isWallTool(mapActiveTool)) {
    const snap = findSnapEndpoint(worldX, worldY);
    mapCanvas.style.cursor = snap.snapped ? 'copy' : 'crosshair';
  }

  // B2. Détection du survol de porte ou d'objet en mode Sélection (Joueurs et MJ)
  if (mapActiveTool === 'select') {
    const doorNear = findWallAtPoint(worldX, worldY, 18);
    if (doorNear && doorNear.wallType === 'door') {
      if (hoveredWall !== doorNear) {
        hoveredWall = doorNear;
        requestMapRender();
      }
      mapCanvas.style.cursor = 'pointer';
    } else if (hoveredWall && hoveredWall.wallType === 'door') {
      hoveredWall = null;
      requestMapRender();
    }

    // Détection continue du survol d'un objet interactif
    const propNear = findPropAtPoint(worldX, worldY, 12);
    if (propNear !== hoveredProp) {
      hoveredProp = propNear;
      requestMapRender();
    }
    if (hoveredProp) {
      mapCanvas.style.cursor = 'pointer';
    }
  }

  // C. Détection du survol de pion
  const rect = mapCanvas.getBoundingClientRect();
  if (e.clientX >= rect.left && e.clientX <= rect.right && e.clientY >= rect.top && e.clientY <= rect.bottom) {
    let foundToken = tokenAt(worldX, worldY);
    if (foundToken && !isTokenVisibleToCurrentClient(foundToken)) foundToken = null;

    if (foundToken) {
      hoveredToken = foundToken;
      if (
        mapActiveTool === 'measure' ||
        mapActiveTool.startsWith('aoe-') ||
        isWallTool(mapActiveTool) ||
        mapActiveTool === 'light' ||
        mapActiveTool === 'teleport' ||
        (mapActiveTool.startsWith('zone-') && mapActiveTool !== 'zone-delete') ||
        (mapActiveTool.startsWith('trap-') && mapActiveTool !== 'trap-delete')
      ) {
        mapCanvas.style.cursor = 'crosshair';
      } else {
        mapCanvas.style.cursor = canUserMoveToken(foundToken) ? 'grab' : 'pointer';
      }
      showMapTooltip(foundToken, e.clientX, e.clientY);
    } else {
      hoveredToken = null;
      hideMapTooltip();
      if (mapActiveTool === 'pan') {
        mapCanvas.style.cursor = 'grab';
      } else if (
        mapActiveTool.startsWith('fog-') ||
        mapActiveTool === 'measure' ||
        mapActiveTool.startsWith('aoe-') ||
        isWallTool(mapActiveTool) ||
        mapActiveTool === 'light' ||
        mapActiveTool === 'teleport' ||
        (mapActiveTool.startsWith('zone-') && mapActiveTool !== 'zone-delete') ||
        (mapActiveTool.startsWith('trap-') && mapActiveTool !== 'trap-delete')
      ) {
        mapCanvas.style.cursor = 'crosshair';
      } else if (mapActiveTool === 'wall-delete' || mapActiveTool === 'zone-delete' || mapActiveTool === 'trap-delete' || mapActiveTool === 'teleport-delete') {
        mapCanvas.style.cursor = 'pointer';
      } else {
        mapCanvas.style.cursor = hoveredTeleport ? 'pointer' : 'default';
      }
    }
    requestMapRender();
  }
}

/** Fin d'un geste : c'est ici que le résultat part au serveur. */
function releaseMap(e) {
  const still = draggedToken && Math.hypot(draggedToken.x - dragTokenInitialPos.x, draggedToken.y - dragTokenInitialPos.y) * mapCamera.zoom < 5;
  if (window.groupUI.release(still, Boolean(e?.shiftKey)) && draggedToken) {
    Object.assign(draggedToken, dragTokenInitialPos);
    draggedToken = null;
  }
  const door = still && doorUnderDrag;
  doorUnderDrag = null;
  if (door && draggedToken) {
    Object.assign(draggedToken, dragTokenInitialPos);
    socket.emit('map:drag_token', { tokenId: draggedToken.id, end: true });
    draggedToken = null;
    mapCanvas.style.cursor = 'default';
    useDoor(door);
    requestMapRender();
  }
  // Un clic du MJ sur un monstre, sans le déplacer : sa fiche d'attaque, ou l'ennemi que vise un héros.
  if (still && draggedToken && window.monsterClick(draggedToken)) {
    Object.assign(draggedToken, dragTokenInitialPos);
    socket.emit('map:drag_token', { tokenId: draggedToken.id, end: true });
    draggedToken = null;
    mapCanvas.style.cursor = 'default';
    requestMapRender();
  }
  window.gridFitGesture.release();
  window.spellAim.release();
  window.monsterAim.release();
  window.bossAim.release();
  window.roomsAim.release();
  if (isMapPanning) {
    isMapPanning = false;
    mapCanvas.style.cursor = mapActiveTool === 'pan' ? 'grab' : 'default';
  }

  // Fin du tracé de Craie Tactique
  if (chalkState.isDrawing) {
    chalkState.isDrawing = false;
    const pts = chalkState.currentPoints;
    if (pts.length > 0 && CURRENT_ROOM) {
      const stroke = {
        id: `draw_${Date.now()}_${Math.random().toString(36).substr(2, 6)}`,
        author: CURRENT_USER_NAME || (CURRENT_ROLE === 'mj' ? tr('Maître du Jeu') : tr('Aventurier')),
        color: chalkState.color,
        width: chalkState.width,
        isEphemeral: chalkState.isEphemeral,
        points: pts,
        createdAt: Date.now()
      };

      if (stroke.isEphemeral) {
        ephemeralDrawings.push({ ...stroke, maxAge: 5000 });
      } else {
        if (!Array.isArray(tacticalMapState.drawings)) tacticalMapState.drawings = [];
        tacticalMapState.drawings.push({ ...stroke, mine: true });
      }

      socket.emit('draw:stroke', { roomId: CURRENT_ROOM, stroke });
    }
    chalkState.currentPoints = [];
    requestMapRender();
  }

  window.mapImages.release();

  // Fin du déplacement d'un objet interactif par le MJ
  if (draggedProp) {
    const movedDist = Math.hypot(draggedProp.x - dragPropInitialPos.x, draggedProp.y - dragPropInitialPos.y);
    if (CURRENT_ROOM) {
      socket.emit('prop:move', {
        roomId: CURRENT_ROOM,
        propId: draggedProp.id,
        x: draggedProp.x,
        y: draggedProp.y,
        role: CURRENT_ROLE
      });
    }
    // Si c'était un simple clic (< 5px), ouvrir la fiche d'inspection / interaction
    if (movedDist < 5) {
      openPropDetailModal(draggedProp);
    }
    draggedProp = null;
    mapCanvas.style.cursor = 'default';
    requestMapRender();
  }

  // Fin du tracé de mesure ou de gabarit AoE
  if (measureState.isMeasuring) {
    measureState.isMeasuring = false;
    if (CURRENT_ROOM) {
      socket.emit('map:clear_measure', {});
    }
    requestMapRender();
  }

  // Fin du tracé de mur, gouffre ou porte par le MJ
  if (wallDrawState.isDrawing && CURRENT_ROLE === 'mj') {
    wallDrawState.isDrawing = false;
    const len = Math.hypot(wallDrawState.currentX - wallDrawState.startX, wallDrawState.currentY - wallDrawState.startY);
    if (len >= 15 && CURRENT_ROOM) {
      const wallData = {
        x1: Math.round(wallDrawState.startX),
        y1: Math.round(wallDrawState.startY),
        x2: Math.round(wallDrawState.currentX),
        y2: Math.round(wallDrawState.currentY),
        wallType: wallDrawState.toolType
      };
      socket.emit('map:add_wall', { roomId: CURRENT_ROOM, role: CURRENT_ROLE, wall: wallData }, (res) => {
        if (res?.success && res.wall) {
          if (!Array.isArray(tacticalMapState.walls)) tacticalMapState.walls = [];
          if (!tacticalMapState.walls.some((w) => w.id === res.wall.id)) {
            tacticalMapState.walls.push(res.wall);
          }
          requestMapRender();
        }
      });
    }
    requestMapRender();
  }

  // Fin du tracé de surface ou zone de danger par le MJ
  if (zoneDrawState.isDrawing && CURRENT_ROLE === 'mj') {
    zoneDrawState.isDrawing = false;
    const minX = Math.min(zoneDrawState.startX, zoneDrawState.currentX);
    const minY = Math.min(zoneDrawState.startY, zoneDrawState.currentY);
    const w = Math.abs(zoneDrawState.currentX - zoneDrawState.startX);
    const h = Math.abs(zoneDrawState.currentY - zoneDrawState.startY);

    if (w >= 15 && h >= 15 && CURRENT_ROOM) {
      const subType = zoneDrawState.subType || 'swamp';
      const isHazard = ['fire', 'poison', 'acid'].includes(subType);
      const type = isHazard ? 'hazard' : 'difficult';
      const zoneLabels = {
        'swamp': tr('Marais'),
        'water': tr('Eau profonde'),
        'rubble': tr('Gravats'),
        'web': tr('Toiles d’araignée'),
        'fire': tr('Flammes'),
        'poison': tr('Poison'),
        'acid': tr('Acide')
      };
      const damages = { 'fire': 4, 'poison': 3, 'acid': 5 };
      const conditions = { 'fire': 'burning', 'poison': 'poisoned' };

      const zoneData = {
        type,
        subType,
        shape: 'rect',
        x: Math.round(minX),
        y: Math.round(minY),
        w: Math.round(w),
        h: Math.round(h),
        label: zoneLabels[subType],
        damage: damages[subType] || 0,
        condition: conditions[subType] || null,
        slowFactor: 0.5
      };

      socket.emit('map:add_zone', { roomId: CURRENT_ROOM, role: CURRENT_ROLE, zone: zoneData }, (res) => {
        if (res?.success && res.zone) {
          if (!Array.isArray(tacticalMapState.zones)) tacticalMapState.zones = [];
          if (!tacticalMapState.zones.some((z) => z.id === res.zone.id)) {
            tacticalMapState.zones.push(res.zone);
          }
          requestMapRender();
          if (subType === 'trigger') { setMapTool('select'); window.openMapElementEditor(res.zone); }
        }
      });
    }
    requestMapRender();
  }

  if (draggedToken) {
    // Preview remains local; the server alone accepts movement and applies traps/hazards.
    const movedTokenId = draggedToken.id;
    Object.assign(draggedToken, tokenLanding(draggedToken, dragTokenInitialPos, draggedToken.x, draggedToken.y, dragFree));
    if (CURRENT_ROOM) {
      socket.emit('map:move_token', {
        operationId: newOperationId(),
        roomId: CURRENT_ROOM,
        tokenId: movedTokenId,
        x: draggedToken.x,
        y: draggedToken.y,
        ignoreWalls: dragIgnoresWalls
      }, (response) => {
        if (response?.success && response.token) {
          const index = tacticalMapState.tokens.findIndex(t => t.id === movedTokenId);
          if (index !== -1) tacticalMapState.tokens[index] = response.token;
        } else if (response?.error) {
          notify(response.error);
          socket.emit('map:drag_token', { tokenId: movedTokenId, end: true });
        }
        requestMapRender();
      });
    }

    dragWaypoints = [];
    draggedToken = null;
    mapCanvas.style.cursor = 'default';
    requestMapRender();
  }

  if (fogDrawState.isDrawing && mapActiveTool !== 'fog-poly' && CURRENT_ROLE === 'mj') {
    fogDrawState.isDrawing = false;
    let area = null;

    if (mapActiveTool === 'fog-rect') {
      const x = Math.min(fogDrawState.startX, fogDrawState.currentX);
      const y = Math.min(fogDrawState.startY, fogDrawState.currentY);
      const w = Math.abs(fogDrawState.currentX - fogDrawState.startX);
      const h = Math.abs(fogDrawState.currentY - fogDrawState.startY);
      if (w >= 10 && h >= 10) {
        area = { type: 'rect', x, y, w, h };
      }
    } else if (mapActiveTool === 'fog-circle') {
      const dx = fogDrawState.currentX - fogDrawState.startX;
      const dy = fogDrawState.currentY - fogDrawState.startY;
      const r = Math.round(Math.hypot(dx, dy));
      if (r >= 10) {
        area = { type: 'circle', x: fogDrawState.startX, y: fogDrawState.startY, r };
      }
    }

    if (area) sendFogArea(area);
    requestMapRender();
  }
}

/** Abandonne le geste en cours sans rien envoyer : second doigt posé, ou geste repris par le système. */
function cancelMapGesture() {
  window.spellAim.release(true);
  window.monsterAim.release(true);
  window.bossAim.release();
  window.roomsAim.release();
  isMapPanning = false;
  window.mapImages.cancel();
  window.groupUI.cancel();
  if (draggedToken) {
    Object.assign(draggedToken, dragTokenInitialPos);
    socket.emit('map:drag_token', { tokenId: draggedToken.id, end: true });
    draggedToken = null;
    dragWaypoints = [];
  }
  if (draggedProp) {
    Object.assign(draggedProp, dragPropInitialPos);
    socket.emit('prop:move', { roomId: CURRENT_ROOM, propId: draggedProp.id, ...dragPropInitialPos });
    draggedProp = null;
  }
  if (measureState.isMeasuring) {
    measureState.isMeasuring = false;
    socket.emit('map:clear_measure', {});
  }
  chalkState.isDrawing = false;
  chalkState.currentPoints = [];
  wallDrawState.isDrawing = false;
  zoneDrawState.isDrawing = false;
  if (mapActiveTool !== 'fog-poly') fogDrawState.isDrawing = false;
  window.gridFitGesture.cancel();
  requestMapRender();
}

// ------------------------------------------------------------
// DOIGTS
// Un doigt : pion, tracé de l'outil, ou vue. Deux doigts : zoom et vue. Appui long : signal ou réglages.
// ------------------------------------------------------------
const TOUCH_SLOP = 8;          // px avant qu'un appui devienne un glissement
const TOUCH_RADIUS = 24;       // px visés autour d'un élément
const LONG_PRESS = 500;        // ms
const TOUCH_HINT_KEY = 'vtt-touch-hint';

const mapTouches = new Map();  // doigts posés : identifiant → position
let touchStart = null;         // premier doigt, tant que son geste n'est pas reconnu
let longPressTimer = null;
let pinch = null;

const fingerAt = (e) => ({ clientX: e.clientX, clientY: e.clientY, button: 0, altKey: false, shiftKey: false });
/** Visée en cours sur la carte : un sort, l'attaque d'un boss, ou des salles à ajouter. */
function mapAim() { return [window.spellAim, window.bossAim, window.monsterAim, window.roomsAim].find((aim) => aim.active()); }
const isTracingTool = (tool) => isWallTool(tool) || ['measure', 'chalk', 'fog-rect', 'fog-circle', 'grid-fit', 'spell', 'boss', 'monster', 'rooms'].includes(tool)
  || tool.startsWith('aoe-') || (tool.startsWith('zone-') && tool !== 'zone-delete');

function pinchShape() {
  const [a, b] = [...mapTouches.values()];
  const rect = mapCanvas.getBoundingClientRect();
  return {
    x: (a.clientX + b.clientX) / 2 - rect.left,
    y: (a.clientY + b.clientY) / 2 - rect.top,
    spread: Math.max(1, Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY))
  };
}

function forgetTouchStart() {
  clearTimeout(longPressTimer);
  touchStart = null;
}

function touchDown(e) {
  touchReach = TOUCH_RADIUS / mapCamera.zoom;
  mapTouches.set(e.pointerId, fingerAt(e));
  hideMapTooltip();
  if (mapTouches.size === 1) {
    touchStart = fingerAt(e);
    longPressTimer = setTimeout(longPressMap, LONG_PRESS);
    if (!mapAim() && !localStorage.getItem(TOUCH_HINT_KEY)) {
      localStorage.setItem(TOUCH_HINT_KEY, 'vu');
      notify(tr('Un doigt déplace un pion ou la vue, deux doigts zooment, un appui long signale un point.'));
    }
  } else if (mapTouches.size === 2) {
    forgetTouchStart();
    cancelMapGesture();
    const { x, y, spread } = pinchShape();
    pinch = { spread, zoom: mapCamera.zoom, worldX: (x - mapCamera.x) / mapCamera.zoom, worldY: (y - mapCamera.y) / mapCamera.zoom };
  }
}

/** Le doigt a bougé assez pour savoir ce qu'il fait. */
function beginTouchDrag() {
  const start = touchStart;
  forgetTouchStart();
  const { x, y } = screenToWorld(start.clientX, start.clientY);
  let grabs = isTracingTool(mapActiveTool) || mapActiveTool === 'group';
  if (mapActiveTool === 'select' && !isSpectator()) {
    if (window.mapImages.handleAt(x, y)) return pressMap(start);
    const token = tokenAt(x, y);
    // Mon pion bloqué : l'appui dit pourquoi, au lieu de déplacer la vue
    grabs = token ? canUserMoveToken(token) || isMyPlayerToken(token) : CURRENT_ROLE === 'mj' && (Boolean(findPropAtPoint(x, y, Math.max(12, touchReach / 2))) || window.mapImages.selectedAt(x, y));
  }
  if (grabs) return pressMap(start);
  isMapPanning = true;
  panStart = { x: start.clientX, y: start.clientY };
  cameraStart = { x: mapCamera.x, y: mapCamera.y };
}

function touchMove(e) {
  if (!mapTouches.has(e.pointerId)) return;
  mapTouches.set(e.pointerId, fingerAt(e));
  if (pinch) {
    if (mapTouches.size < 2) return;
    const { x, y, spread } = pinchShape();
    mapCamera.zoom = Math.min(mapCamera.maxZoom, Math.max(mapCamera.minZoom, pinch.zoom * spread / pinch.spread));
    mapCamera.x = x - pinch.worldX * mapCamera.zoom;
    mapCamera.y = y - pinch.worldY * mapCamera.zoom;
    updateZoomDisplay();
    requestMapRender();
    return;
  }
  if (touchStart) {
    if (Math.hypot(e.clientX - touchStart.clientX, e.clientY - touchStart.clientY) < TOUCH_SLOP) return;
    beginTouchDrag();
  }
  if (isMapPanning || draggedToken || draggedProp || window.groupUI.busy() || window.mapImages.busy() || isTracingTool(mapActiveTool)) moveMap(fingerAt(e));
}

function touchUp(e) {
  if (!mapTouches.delete(e.pointerId)) return;
  if (pinch) {
    // Lever un doigt après un zoom ne déclenche rien : on attend que les deux soient levés
    if (!mapTouches.size) pinch = null;
    return;
  }
  if (touchStart) {
    const point = touchStart;
    forgetTouchStart();
    tapMap(point);
  } else releaseMap();
}

function tapMap(point) {
  const { x, y } = screenToWorld(point.clientX, point.clientY);
  if (mapActiveTool === 'select') {
    if (window.openBossMark(x, y, true)) return;
    const token = tokenAt(x, y), door = token && !isSpectator() && doorBeside(x, y, token);
    if (door) return useDoor(door);
    hoveredToken = token;
    if (token) {
      chooseToken(token);
      if (window.searchBody(token) || window.enterShop(token) || window.monsterClick(token)) return;
      showMapTooltip(token, point.clientX, point.clientY);
      requestMapRender();
      return;
    }
  }
  pressMap(point);
  releaseMap();
}

function longPressMap() {
  const point = touchStart;
  touchStart = null;
  if (mapAim()) return pressMap(point); // le doigt reste posé : il vise
  if (isSpectator()) return;
  navigator.vibrate?.(15);
  const { x, y } = screenToWorld(point.clientX, point.clientY);
  hoveredToken = tokenAt(x, y);
  if (CURRENT_ROLE === 'mj' ? openMapContext(point) : (hoveredToken && window.openTokenPages(hoveredToken.id)) || openPlacedSpell(x, y)) return;
  sendMapPing(x, y);
}

// ------------------------------------------------------------
// CLAVIER
// ------------------------------------------------------------
const STEP_KEYS = {
  ArrowUp: [0, -1], ArrowDown: [0, 1], ArrowLeft: [-1, 0], ArrowRight: [1, 0],
  Numpad1: [-1, 1], Numpad2: [0, 1], Numpad3: [1, 1], Numpad4: [-1, 0], Numpad6: [1, 0], Numpad7: [-1, -1], Numpad8: [0, -1], Numpad9: [1, -1]
};
let stepPending = false;

/** Colonne et ligne d'un point, comptées à partir de 1. */
const cellOf = ({ x, y }) => tr`colonne ${Math.floor(x / Grid.CELL) + 1}, ligne ${Math.floor(y / Grid.CELL) + 1}`;

/** Garde un point à l'écran, avec une marge. */
function keepInView({ x, y }) {
  const rect = mapCanvas.getBoundingClientRect();
  const sx = x * mapCamera.zoom + mapCamera.x, sy = y * mapCamera.zoom + mapCamera.y, margin = Math.min(80, rect.width / 5);
  if (sx < margin || sy < margin || sx > rect.width - margin || sy > rect.height - margin) centerCameraOnToken({ x, y });
}

/** Avance d'une case. Le serveur applique les mêmes règles qu'au glissement. */
function stepToken(token, [dx, dy]) {
  if (stepPending) return;
  if (token.locked) return notify(tr('Ce pion est verrouillé.'));
  if (!canUserMoveToken(token)) {
    if (campaignSettings.movementPaused) return notify(tr('Le MJ a suspendu les déplacements.'));
    return notify(tacticalMapState.currentTurn && !isTurnOfToken(tacticalMapState.currentTurn, token) ? tr('Ce n’est pas votre tour.') : tr('Ce pion ne peut pas bouger.'));
  }
  const from = mapGrid().snap ? Grid.snapToken(token, token.size) : token;
  const target = { x: from.x + dx * Grid.CELL, y: from.y + dy * Grid.CELL };
  stepPending = true;
  // Sans réponse (coupure), la touche redevient utilisable
  socket.timeout(5000).emit('map:move_token', { operationId: newOperationId(), roomId: CURRENT_ROOM, tokenId: token.id, ...target }, (lost, response) => {
    stepPending = false;
    if (lost) return notify(tr('Le serveur ne répond pas.'));
    if (!response?.success) return notify(response?.error || tr('Déplacement impossible.'));
    const index = tacticalMapState.tokens.findIndex((t) => t.id === token.id);
    if (index !== -1) tacticalMapState.tokens[index] = response.token;
    keepInView(response.token);
    window.announce(`${token.name}, ${cellOf(response.token)}.`);
    requestMapRender();
  });
}

function handleMapArrows(e) {
  const step = STEP_KEYS[e.code];
  if (!step || !isTacticalMapActive() || isAnyModalOpen() || e.ctrlKey || e.altKey || e.metaKey || e.defaultPrevented) return;
  if (document.activeElement !== document.body && document.activeElement !== mapCanvas) return;
  e.preventDefault();
  if (mapAim()) return mapAim().step(step);
  if (!e.shiftKey && window.groupUI.step(step)) return;
  const token = !e.shiftKey && !isSpectator() && keyboardToken();
  if (token) return stepToken(token, step);
  mapCamera.x -= step[0] * 80;
  mapCamera.y -= step[1] * 80;
  requestMapRender();
}

/** Branche les gestes sur le canevas ; appelée une fois par app.js. */
function initMapInput() {
  mapCanvas.addEventListener('pointerdown', (e) => {
    if (e.pointerType === 'touch') return touchDown(e);
    touchReach = 0;
    pressMap(e);
  });
  window.addEventListener('pointermove', (e) => {
    if (e.pointerType === 'touch') return touchMove(e);
    touchReach = 0;
    moveMap(e);
  });
  window.addEventListener('pointerup', (e) => {
    if (e.pointerType === 'touch') return touchUp(e);
    releaseMap(e);
  });
  window.addEventListener('pointercancel', (e) => {
    if (!mapTouches.delete(e.pointerId)) return;
    forgetTouchStart();
    if (!mapTouches.size) pinch = null;
    cancelMapGesture();
  });

  let lastPointer = 'mouse';
  window.addEventListener('pointerdown', (e) => { lastPointer = e.pointerType; }, true);
  mapCanvas.addEventListener('contextmenu', (e) => {
    e.preventDefault();
    // Au doigt, l'appui long est déjà traité. Sous Windows, ce menu suit aussi un glisser de caméra au bouton droit.
    if (lastPointer === 'touch' || Math.hypot(e.clientX - panStart.x, e.clientY - panStart.y) > 5) return;
    if (CURRENT_ROLE === 'mj') openMapContext(e);
    else if (!isSpectator() && !(hoveredToken && window.openTokenPages(hoveredToken.id))) { const { x, y } = screenToWorld(e.clientX, e.clientY); openPlacedSpell(x, y); }
    else if (isSpectator() && hoveredToken) window.openTokenPages(hoveredToken.id);
  });

  // Zoom à la molette ou au pavé tactile, centré sur le curseur
  mapCanvas.addEventListener('wheel', (e) => {
    e.preventDefault();
    const rect = mapCanvas.getBoundingClientRect();
    setZoom(mapCamera.zoom * (e.deltaY < 0 ? 1.15 : 0.87), e.clientX - rect.left, e.clientY - rect.top);
  }, { passive: false });

  window.addEventListener('keydown', handleMapArrows);
  mapCanvas.addEventListener('focus', requestMapRender);
  mapCanvas.addEventListener('blur', requestMapRender);
}
